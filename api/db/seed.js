// Enregistre tous les concours décrits dans db/seeds/ (un fichier par concours).
// Lancer avec : npm run seed              → tous les concours
//               npm run seed -- bj-police → seulement les fichiers dont le nom contient « bj-police »
// On peut le relancer sans risque : chaque concours est effacé puis réécrit (ses quiz et tests de niveau restent, rattachés au concours réécrit).
const fs = require('fs');
const path = require('path');
const pool = require('./index');
const { outils } = require('./outils');

async function main() {
  const filtre = process.argv[2] || '';
  const dossier = path.join(__dirname, 'seeds');
  const fichiers = fs.readdirSync(dossier).filter((f) => f.endsWith('.js') && f.includes(filtre)).sort();
  if (!fichiers.length) throw new Error(`Aucun fichier de concours ne correspond à « ${filtre} »`);

  for (const fichier of fichiers) {
    const db = await pool.connect();
    try {
      await db.query('BEGIN'); // tout ou rien pour chaque concours
      const o = outils(db);
      const resume = await require(path.join(dossier, fichier))(o);
      await o.relier(); // les quiz et tests de niveau du concours suivent le concours réécrit
      await db.query('COMMIT');
      console.log(`✔ ${resume}`);
    } catch (e) {
      await db.query('ROLLBACK');
      throw new Error(`${fichier} : ${e.message}`);
    } finally {
      db.release();
    }
  }
}

main()
  .catch((e) => {
    console.error('Erreur :', e.message);
    process.exit(1);
  })
  .finally(() => pool.end());
