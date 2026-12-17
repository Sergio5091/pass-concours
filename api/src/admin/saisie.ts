// Vérifie ce que le back-office envoie avant de l'écrire en base.
// Chaque table décrit ses champs une fois (un « schéma ») ; tout champ inconnu ou mal formé est refusé
// avec un message clair. Les noms de colonnes viennent toujours du schéma, jamais de la requête.
import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { pool } from '../db';

/** Une erreur de saisie : l'API répond 400 avec ce message. */
export class ErreurSaisie extends Error {}

type TypeChamp = 'texte' | 'url' | 'entier' | 'nombre' | 'date' | 'bool' | 'pays' | readonly string[];
export interface Champ {
  type: TypeChamp;
  libelle: string;   // pour les messages d'erreur
  requis?: boolean;  // obligatoire à la création, et ne peut pas être vidé
  nonNul?: boolean;  // peut être absent à la création (valeur par défaut de la base), mais pas vidé
  min?: number;
  max?: number;
}
export type Schema = Record<string, Champ>;

/**
 * Lit le corps de la requête selon le schéma.
 * creation = true : les champs « requis » doivent être là. Sinon (modification) : seulement les champs envoyés.
 * extras : champs acceptés en plus, traités à part par la route (ex. profil_ids).
 */
export function lireSaisie(corps: unknown, schema: Schema, creation: boolean, extras: string[] = []) {
  if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw new ErreurSaisie('Données manquantes');
  const entree = corps as Record<string, unknown>;
  for (const cle of Object.keys(entree)) {
    if (!(cle in schema) && !extras.includes(cle)) throw new ErreurSaisie(`Champ inconnu : ${cle}`);
  }
  const valeurs: Record<string, unknown> = {};
  for (const [cle, champ] of Object.entries(schema)) {
    if (cle in entree) valeurs[cle] = convertir(entree[cle], champ);
    else if (creation && champ.requis) throw new ErreurSaisie(`« ${champ.libelle} » est obligatoire`);
  }
  if (!creation && !Object.keys(valeurs).length && !extras.some((e) => e in entree)) {
    throw new ErreurSaisie('Rien à modifier');
  }
  return valeurs;
}

function convertir(v: unknown, c: Champ): unknown {
  const vide = v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
  if (vide) {
    if (c.requis || c.nonNul || c.type === 'bool') throw new ErreurSaisie(`« ${c.libelle} » ne peut pas être vide`);
    return null;
  }
  const faux = (attendu: string) => new ErreurSaisie(`« ${c.libelle} » : ${attendu}`);

  if (Array.isArray(c.type)) {
    if (!c.type.includes(String(v))) throw faux(`valeur non permise (${c.type.join(', ')})`);
    return String(v);
  }
  switch (c.type) {
    case 'bool':
      if (typeof v !== 'boolean') throw faux('oui ou non attendu');
      return v;
    case 'texte':
    case 'url': {
      if (typeof v !== 'string' && typeof v !== 'number') throw faux('texte attendu');
      const t = String(v).trim();
      if (c.type === 'url' && !/^https?:\/\/\S+$/i.test(t)) throw faux('adresse web attendue (https://…)');
      return t;
    }
    case 'pays': {
      const p = String(v).trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(p)) throw faux('code pays à 2 lettres attendu (BJ, TG…)');
      return p;
    }
    case 'date': {
      const d = String(v);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw faux('date attendue (AAAA-MM-JJ)');
      // le jour doit exister : JavaScript accepte « 2026-02-30 », mais pas PostgreSQL
      const jour = new Date(`${d}T00:00:00Z`);
      if (Number.isNaN(jour.getTime()) || jour.toISOString().slice(0, 10) !== d) throw faux("ce jour n'existe pas");
      return d;
    }
    case 'entier':
    case 'nombre': {
      const n = Number(typeof v === 'string' ? v.replace(',', '.').trim() : v);
      if (!Number.isFinite(n) || (c.type === 'entier' && !Number.isInteger(n))) {
        throw faux(c.type === 'entier' ? 'nombre entier attendu' : 'nombre attendu');
      }
      if (c.min !== undefined && n < c.min) throw faux(`au moins ${c.min}`);
      if (c.max !== undefined && n > c.max) throw faux(`au plus ${c.max}`);
      return n;
    }
  }
}

/** L'identifiant dans l'adresse (ex. /admin/profils/12). */
export function idDe(req: Request, nom = 'id'): number {
  const id = Number(req.params[nom]);
  if (!Number.isInteger(id) || id <= 0) throw new ErreurSaisie('Identifiant invalide');
  return id;
}

/** Une liste d'identifiants envoyée par le back-office (ex. profil_ids), sans doublons. */
export function listeIds(v: unknown, libelle: string): number[] {
  if (!Array.isArray(v) || !v.every((x) => Number.isInteger(Number(x)) && Number(x) > 0)) {
    throw new ErreurSaisie(`« ${libelle} » : liste d'identifiants attendue`);
  }
  return [...new Set(v.map(Number))];
}

// ── Écriture ──
/** INSERT avec les colonnes vérifiées ; renvoie l'id créé. */
export async function inserer(db: PoolClient, table: string, valeurs: Record<string, unknown>): Promise<number> {
  const cols = Object.keys(valeurs);
  const { rows } = await db.query(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    Object.values(valeurs)
  );
  return rows[0].id;
}

/** UPDATE des colonnes vérifiées. Ne fait rien si aucune colonne. */
export async function modifier(db: PoolClient, table: string, id: number, valeurs: Record<string, unknown>) {
  const cols = Object.keys(valeurs);
  if (!cols.length) return;
  await db.query(
    `UPDATE ${table} SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
    [id, ...Object.values(valeurs)]
  );
}

/** Tout ou rien : si une étape échoue, rien n'est écrit. */
export async function transaction<T>(f: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const resultat = await f(db);
    await db.query('COMMIT');
    return resultat;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}

/** Erreur « introuvable » : l'API répond 404. */
export class Introuvable extends Error {}
