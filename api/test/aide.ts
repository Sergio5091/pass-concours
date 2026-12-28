// Préparation commune des tests : une base de test neuve (schéma, migrations, concours, contenu de départ),
// un compte administrateur connecté et l'API lancée sur un port libre.
// ⚠️ La base de test est entièrement effacée : jamais la vraie base. Le nom de la base doit contenir « test ».
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { Pool } from 'pg';

export const URL_TEST = process.env.TEST_DATABASE_URL ?? '';
if (!/\/[^/]*test[^/]*$/.test(URL_TEST)) {
  throw new Error('Donne TEST_DATABASE_URL, une base dont le nom contient « test » (elle sera effacée)');
}
process.env.DATABASE_URL = URL_TEST;

export const DB = path.join(__dirname, '..', 'db');
export const lancer = (script: string, ...args: string[]) =>
  execFileSync('node', [path.join(DB, script), ...args], { env: { ...process.env, DATABASE_URL: URL_TEST }, stdio: 'pipe' });

let serveur: Server;
let adresse = '';
export let pool: Pool;

/** Un client de l'API connecté avec ce jeton */
export const client = (jeton: string) => async (methode: string, chemin: string, corps?: unknown) => {
  const r = await fetch(adresse + chemin, {
    method: methode,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}` },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  const texte = await r.text();
  return { statut: r.status, corps: texte ? JSON.parse(texte) : null };
};
export const un = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];

/** Crée un compte et une session ouverte ; renvoie un client de l'API connecté */
export async function compte(email: string, nom: string, role: 'admin' | 'redacteur') {
  const { hacherJeton, nouveauJeton } = await import('../src/admin/securite');
  const { id } = await un(`INSERT INTO admins (email, nom, mot_de_passe, role) VALUES ($1, $2, 'x', $3) RETURNING id`, [email, nom, role]);
  const jeton = nouveauJeton();
  await pool.query(`INSERT INTO sessions (admin_id, jeton_hash, expire_le) VALUES ($1, $2, now() + interval '1 day')`, [id, hacherJeton(jeton)]);
  return client(jeton);
}

export async function preparer() {
  lancer('init.js');
  lancer('seed.js');
  lancer('contenu-depart.js');
  ({ pool } = await import('../src/db'));
  const { app } = await import('../src/app');
  serveur = app.listen(0);
  adresse = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
}

export async function arreter() {
  serveur?.close();
  await pool?.end();
}
