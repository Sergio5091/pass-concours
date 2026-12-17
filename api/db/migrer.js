// Applique les migrations de db/migrations/ qui ne sont pas encore passées. N'efface jamais rien.
// Lancer avec : npm run db:migrer   (sans risque, sur ta base comme sur la base en ligne)
//
// Pour changer la base plus tard : crée un nouveau fichier db/migrations/002-ce-qui-change.sql,
// puis lance npm run db:migrer. Ne modifie jamais un fichier de migration déjà appliqué.
const fs = require('fs');
const path = require('path');

const DOSSIER = path.join(__dirname, 'migrations');
const VERROU = 4242; // empêche deux migrations de tourner en même temps

async function appliquerMigrations(pool) {
  const db = await pool.connect();
  try {
    await db.query('SELECT pg_advisory_lock($1)', [VERROU]);
    await db.query(`CREATE TABLE IF NOT EXISTS migrations (
      nom          TEXT PRIMARY KEY,
      appliquee_le TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
    const { rows } = await db.query('SELECT nom FROM migrations');
    const dejaFaites = new Set(rows.map((r) => r.nom));
    const aFaire = fs
      .readdirSync(DOSSIER)
      .filter((f) => /^\d{3}-.+\.sql$/.test(f) && !dejaFaites.has(f))
      .sort();

    for (const fichier of aFaire) {
      const sql = fs.readFileSync(path.join(DOSSIER, fichier), 'utf8');
      try {
        await db.query('BEGIN'); // tout ou rien pour chaque migration
        await db.query(sql);
        await db.query('INSERT INTO migrations (nom) VALUES ($1)', [fichier]);
        await db.query('COMMIT');
      } catch (e) {
        await db.query('ROLLBACK');
        throw new Error(`${fichier} : ${e.message}`);
      }
      console.log(`✔ Migration appliquée : ${fichier}`);
    }
    return aFaire;
  } finally {
    await db.query('SELECT pg_advisory_unlock($1)', [VERROU]).catch(() => {});
    db.release();
  }
}

module.exports = { appliquerMigrations };

// Lancé directement (npm run db:migrer)
if (require.main === module) {
  const pool = require('./index');
  appliquerMigrations(pool)
    .then(async (faites) => {
      const { rows } = await pool.query(
        "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'"
      );
      console.log(faites.length ? `✔ Base à jour : ${rows[0].n} tables.` : `Rien à faire : la base est déjà à jour (${rows[0].n} tables).`);
    })
    .catch((e) => {
      // une base arrêtée donne une erreur sans message : on affiche alors son code (ex. ECONNREFUSED)
      console.error('Erreur :', e.message || e.code || String(e));
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
