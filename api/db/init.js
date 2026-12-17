// Crée toutes les tables à partir de db/schema.sql (efface ce qui existe déjà).
// Lancer avec : npm run db:init
const fs = require('fs');
const path = require('path');
const pool = require('./index');

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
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
