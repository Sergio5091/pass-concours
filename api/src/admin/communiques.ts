// B2 — Communiqués officiels d'un concours, et alerte aux candidats qui le suivent.
// Monté dans /admin après le garde : toutes ces routes demandent d'être connecté.
//
// Un communiqué est visible dans l'application dès qu'il est enregistré (si le concours est publié).
// L'alerte est une action à part : POST /admin/communiques/:id/alerter.
// ⚠ Pour l'instant, l'alerte est seulement ENREGISTRÉE : aucune notification ni aucun message WhatsApp
// n'est envoyé (ça viendra avec Expo Notifications et WhatsApp, semaine 3 du planning).
import { Router, type Request, type Response } from 'express';
import type { PoolClient } from 'pg';
import type { CommuniqueAdmin, ReponseAlerte } from '@pass-concours/shared';
import { pool } from '../db';
import { adminDe } from './garde';
import { ErreurSaisie, Introuvable, idDe, inserer, lireSaisie, modifier, transaction, type Schema } from './saisie';

export const adminCommuniques = Router();

const COMMUNIQUE: Schema = {
  numero: { type: 'texte', libelle: 'Numéro' },                     // ex. « 453-C/DBP/DAFL/DRH/SP »
  titre: { type: 'texte', libelle: 'Titre', requis: true },
  date_publication: { type: 'date', libelle: 'Date de publication' }, // vide si pas encore connue
  url: { type: 'url', libelle: 'Lien vers le communiqué' },          // le PDF ou la page officielle
  resume: { type: 'texte', libelle: 'Résumé pour les candidats', requis: true },
};

const COLONNES = `id, numero, titre, date_publication, url, resume,
                  alerte_envoyee, alerte_le, alerte_destinataires`;

const toucher = (db: PoolClient, concoursId: number) =>
  db.query('UPDATE concours SET modifie_le = now() WHERE id = $1', [concoursId]);

/** Le communiqué (verrouillé jusqu'à la fin de la transaction) ; 404 s'il n'existe pas. */
async function communiqueDe(db: PoolClient, id: number) {
  const { rows } = await db.query(
    'SELECT id, concours_id, alerte_envoyee, alerte_le FROM communiques WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw new Introuvable();
  return rows[0] as { id: number; concours_id: number; alerte_envoyee: boolean; alerte_le: Date | null };
}

// GET /admin/concours/7/communiques → les communiqués du concours, les plus récents d'abord
// (ceux sans date à la fin : leur date n'est pas encore connue)
adminCommuniques.get('/concours/:id/communiques', async (req, res) => {
  const concoursId = idDe(req);
  const existe = await pool.query('SELECT 1 FROM concours WHERE id = $1', [concoursId]);
  if (!existe.rowCount) throw new Introuvable();
  const { rows } = await pool.query<CommuniqueAdmin>(
    `SELECT ${COLONNES} FROM communiques
      WHERE concours_id = $1
      ORDER BY date_publication DESC NULLS LAST, id DESC`, [concoursId]);
  res.json(rows);
});

// POST /admin/concours/7/communiques → crée un communiqué (sans alerte : l'alerte est une action à part)
adminCommuniques.post('/concours/:id/communiques', async (req, res) => {
  const concoursId = idDe(req);
  const valeurs = lireSaisie(req.body, COMMUNIQUE, true);
  const id = await transaction(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM concours WHERE id = $1', [concoursId]);
    if (!rowCount) throw new Introuvable();
    const nouveau = await inserer(db, 'communiques', { ...valeurs, concours_id: concoursId });
    await toucher(db, concoursId);
    return nouveau;
  });
  res.status(201).json({ id });
});

// PUT /admin/communiques/12 → modifie les champs envoyés (PATCH accepté aussi, comme pour les concours).
// Possible même après l'alerte (ex. corriger une faute) ; l'alerte n'est pas renvoyée.
const modifierCommunique = async (req: Request, res: Response) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, COMMUNIQUE, false);
  await transaction(async (db) => {
    const c = await communiqueDe(db, id);
    await modifier(db, 'communiques', id, valeurs);
    await toucher(db, c.concours_id);
  });
  res.status(204).end();
};
adminCommuniques.put('/communiques/:id', modifierCommunique);
adminCommuniques.patch('/communiques/:id', modifierCommunique);

// DELETE /admin/communiques/12 → seulement si l'alerte n'a pas encore été envoyée
// (les candidats prévenus doivent pouvoir retrouver le communiqué dans l'application)
adminCommuniques.delete('/communiques/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const c = await communiqueDe(db, id);
    if (c.alerte_envoyee) {
      throw new ErreurSaisie('Alerte déjà envoyée : ce communiqué ne peut plus être supprimé (corrige-le plutôt)');
    }
    await db.query('DELETE FROM communiques WHERE id = $1', [id]);
    await toucher(db, c.concours_id);
  });
  res.status(204).end();
});

// POST /admin/communiques/12/alerter → enregistre que l'alerte est demandée,
// et renvoie le nombre de candidats qui suivent le concours (ceux qui seront prévenus).
adminCommuniques.post('/communiques/:id/alerter', async (req, res) => {
  const id = idDe(req);
  const reponse = await transaction<ReponseAlerte>(async (db) => {
    const c = await communiqueDe(db, id); // verrouillé : deux clics en même temps ne font qu'une alerte
    if (c.alerte_envoyee) {
      const quand = c.alerte_le ? ` le ${c.alerte_le.toLocaleDateString('fr-FR')}` : '';
      throw new ErreurSaisie(`L'alerte a déjà été envoyée${quand} : elle ne part qu'une fois`);
    }
    const concours = await db.query('SELECT publie FROM concours WHERE id = $1', [c.concours_id]);
    if (!concours.rows[0].publie) {
      throw new ErreurSaisie("Ce concours n'est pas publié : les candidats ne le voient pas encore. Publie-le d'abord.");
    }
    const { rows } = await db.query(
      'SELECT count(*)::int AS n FROM candidat_concours WHERE concours_id = $1', [c.concours_id]);
    const destinataires: number = rows[0].n;
    await db.query(
      `UPDATE communiques
          SET alerte_envoyee = true, alerte_le = now(), alerte_destinataires = $2, alerte_par = $3
        WHERE id = $1`, [id, destinataires, adminDe(res).id]);
    // TODO semaine 3 : envoyer ici la notification (Expo) et le message WhatsApp à ces candidats.
    return { destinataires, envoi_reel: false };
  });
  res.json(reponse);
});
