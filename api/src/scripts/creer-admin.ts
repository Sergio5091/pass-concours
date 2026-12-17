// Crée un compte du back-office, ou change son mot de passe s'il existe déjà.
// Lancer avec : npm run admin:creer -- sergio@exemple.com "Sergio" admin
//               (rôle : admin ou redacteur ; redacteur si on ne met rien)
// Le mot de passe est demandé au clavier : il n'apparaît ni à l'écran ni dans l'historique des commandes.
// Changer le mot de passe ferme toutes les sessions ouvertes de ce compte.
import readline from 'node:readline';
import type { RoleAdmin } from '@pass-concours/shared';
import { pool } from '../db';
import { hacherMotDePasse, LONGUEUR_MIN_MOT_DE_PASSE } from '../admin/securite';

const ROLES: RoleAdmin[] = ['admin', 'redacteur'];

/** Pose une question sans afficher ce qui est tapé. */
function demanderCache(question: string): Promise<string> {
  return new Promise((ok) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (r) => {
      rl.close();
      process.stdout.write('\n');
      ok(r);
    });
    // à partir d'ici, ce qui est tapé n'est plus affiché
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => {};
  });
}

/** Si la commande ne vient pas d'un clavier (ex. echo … |), on lit la première ligne reçue. */
async function lirePremiereLigne(): Promise<string> {
  let texte = '';
  for await (const morceau of process.stdin) texte += morceau;
  return texte.split(/\r?\n/)[0];
}

async function main() {
  const [email, nom, role = 'redacteur'] = process.argv.slice(2);
  if (!email?.includes('@') || !nom) {
    throw new Error('Utilisation : npm run admin:creer -- e-mail "Nom" [admin|redacteur]');
  }
  if (!ROLES.includes(role as RoleAdmin)) throw new Error(`Rôle inconnu « ${role} » : admin ou redacteur`);

  let motDePasse: string;
  if (process.stdin.isTTY) {
    motDePasse = await demanderCache(`Mot de passe pour ${email} (${LONGUEUR_MIN_MOT_DE_PASSE} caractères minimum) : `);
    if (motDePasse.length >= LONGUEUR_MIN_MOT_DE_PASSE && (await demanderCache('Encore une fois : ')) !== motDePasse) {
      throw new Error('Les deux mots de passe sont différents');
    }
  } else {
    motDePasse = await lirePremiereLigne();
  }
  if (motDePasse.length < LONGUEUR_MIN_MOT_DE_PASSE) {
    throw new Error(`Mot de passe trop court : ${LONGUEUR_MIN_MOT_DE_PASSE} caractères minimum`);
  }

  const hache = await hacherMotDePasse(motDePasse);
  const { rows } = await pool.query(
    `INSERT INTO admins (email, nom, role, mot_de_passe) VALUES ($1, $2, $3, $4)
     ON CONFLICT ((lower(email))) DO UPDATE
        SET nom = EXCLUDED.nom, role = EXCLUDED.role, mot_de_passe = EXCLUDED.mot_de_passe, actif = TRUE
     RETURNING id, (xmax = 0) AS nouveau`,
    [email.trim(), nom.trim(), role, hache]
  );
  if (rows[0].nouveau) {
    console.log(`✔ Compte créé : ${email} (${role})`);
  } else {
    const { rowCount } = await pool.query('DELETE FROM sessions WHERE admin_id = $1', [rows[0].id]);
    console.log(`✔ Compte mis à jour : ${email} (${role}), nouveau mot de passe ; ${rowCount} session(s) fermée(s)`);
  }
}

main()
  .catch((e) => {
    console.error('Erreur :', e.message || e.code || String(e));
    process.exitCode = 1;
  })
  .finally(() => pool.end());
