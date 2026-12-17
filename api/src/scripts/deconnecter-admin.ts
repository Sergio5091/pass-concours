// Déconnecte quelqu'un du back-office à distance : ferme toutes ses sessions.
// Lancer avec : npm run admin:deconnecter -- sergio@exemple.com
//               npm run admin:deconnecter -- sergio@exemple.com --bloquer   (bloque aussi le compte)
// Pour débloquer un compte : npm run admin:creer (avec un nouveau mot de passe).
import { pool } from '../db';

async function main() {
  const [email, option] = process.argv.slice(2);
  if (!email?.includes('@')) throw new Error('Utilisation : npm run admin:deconnecter -- e-mail [--bloquer]');
  const bloquer = option === '--bloquer';

  const { rows } = await pool.query(
    `UPDATE admins SET actif = CASE WHEN $2 THEN FALSE ELSE actif END
      WHERE lower(email) = lower($1) RETURNING id`,
    [email.trim(), bloquer]
  );
  if (!rows[0]) throw new Error(`Aucun compte avec l'e-mail ${email}`);
  const { rowCount } = await pool.query('DELETE FROM sessions WHERE admin_id = $1', [rows[0].id]);
  console.log(`✔ ${email} : ${rowCount} session(s) fermée(s)${bloquer ? ', compte bloqué' : ''}`);
}

main()
  .catch((e) => {
    console.error('Erreur :', e.message || e.code || String(e));
    process.exitCode = 1;
  })
  .finally(() => pool.end());
