// Crée toutes les tables : db/schema.sql (efface ce qui existe déjà), puis toutes les migrations.
// Lancer avec : npm run db:init — JAMAIS sur la base en ligne. Pour mettre une base à jour : npm run db:migrer
const fs = require('fs');
const path = require('path');
const pool = require('./index');
const { appliquerMigrations } = require('./migrer');

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
  await appliquerMigrations(pool);
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'"
  );
  console.log(`✔ Base créée : ${rows[0].n} tables.`);
}

main()
  .catch((e) => {
    console.error('Erreur :', e.message);
    process.exit(1);
  })
  .finally(() => pool.end());
