// B4 — Matières et thèmes : l'arborescence du contenu.
// Une matière est partagée : une question de culture générale sert à tous les concours qui ont cette matière.
// Monté dans /admin après le garde : toutes ces routes demandent d'être connecté.
import { Router } from 'express';
import type { MatiereAdmin } from '@pass-concours/shared';
import { pool } from '../db';
import { exigerRole } from './garde';
import { normaliser } from './csv';
import { ErreurSaisie, Introuvable, idDe, inserer, lireSaisie, modifier, transaction, type Schema } from './saisie';

export const adminMatieres = Router();

const MATIERE: Schema = { nom: { type: 'texte', libelle: 'Nom de la matière', requis: true } };
const THEME: Schema = {
  nom: { type: 'texte', libelle: 'Nom du thème', requis: true },
  ordre: { type: 'entier', libelle: 'Ordre', nonNul: true, min: 0 },
};

/** « Droit pénal général » → « droit-penal-general » (même règle que les fichiers de concours) */
const slug = (nom: string) => normaliser(nom).replace(/_/g, '-');

// GET /admin/matieres/detail → les matières, leurs thèmes, les concours qui les utilisent, et combien de contenus
adminMatieres.get('/matieres/detail', async (_req, res) => {
  const compte = (table: string) =>
    `(SELECT json_build_object('total', count(*)::int, 'en_ligne', (count(*) FILTER (WHERE statut = 'publiee'))::int)
        FROM ${table} WHERE matiere_id = m.id)`;
  const { rows } = await pool.query<MatiereAdmin>(
    `SELECT m.id, m.nom, m.slug,
            COALESCE((SELECT json_agg(t ORDER BY t.ordre, t.nom) FROM themes t WHERE t.matiere_id = m.id), '[]') AS themes,
            COALESCE((SELECT array_agg(DISTINCT c.nom ORDER BY c.nom)
                        FROM epreuve_matieres em
                        JOIN epreuves e ON e.id = em.epreuve_id
                        JOIN phases ph ON ph.id = e.phase_id
                        JOIN concours c ON c.id = ph.concours_id
                       WHERE em.matiere_id = m.id), '{}') AS concours,
            ${compte('questions')} AS qcm, ${compte('exercices')} AS exercices, ${compte('sujets_redaction')} AS sujets
       FROM matieres m ORDER BY m.nom`);
  res.json(rows);
});

// POST /admin/matieres { nom } → nouvelle matière (son « slug » est fabriqué à partir du nom)
adminMatieres.post('/matieres', async (req, res) => {
  const valeurs = lireSaisie(req.body, MATIERE, true);
  const s = slug(valeurs.nom as string);
  if (!s) throw new ErreurSaisie('« Nom de la matière » : il faut au moins une lettre ou un chiffre');
  const id = await transaction((db) => inserer(db, 'matieres', { ...valeurs, slug: s }));
  res.status(201).json({ id });
});

// PATCH /admin/matieres/3 { nom } → renommer (le slug ne change pas : l'application peut s'en servir)
adminMatieres.patch('/matieres/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, MATIERE, false);
  await transaction(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM matieres WHERE id = $1', [id]);
    if (!rowCount) throw new Introuvable();
    await modifier(db, 'matieres', id, valeurs);
  });
  res.status(204).end();
});

// DELETE /admin/matieres/3 → administrateurs seulement, et seulement si rien ne l'utilise
adminMatieres.delete('/matieres/:id', exigerRole('admin'), async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT (SELECT count(*) FROM matieres WHERE id = $1)::int AS existe,
              (SELECT count(*) FROM questions WHERE matiere_id = $1)::int AS qcm,
              (SELECT count(*) FROM exercices WHERE matiere_id = $1)::int AS exercices,
              (SELECT count(*) FROM sujets_redaction WHERE matiere_id = $1)::int AS sujets,
              (SELECT count(*) FROM epreuve_matieres WHERE matiere_id = $1)::int AS epreuves,
              (SELECT count(*) FROM quiz WHERE matiere_id = $1)::int AS quiz`, [id]);
    const n = rows[0];
    if (!n.existe) throw new Introuvable();
    const usages = [[n.qcm, 'QCM'], [n.exercices, 'exercice(s)'], [n.sujets, 'sujet(s)'], [n.epreuves, 'épreuve(s)'], [n.quiz, 'quiz']]
      .filter(([k]) => k > 0).map(([k, mot]) => `${k} ${mot}`);
    if (usages.length) throw new ErreurSaisie(`Matière encore utilisée : ${usages.join(', ')}`);
    await db.query('DELETE FROM matieres WHERE id = $1', [id]); // ses thèmes partent avec elle
  });
  res.status(204).end();
});

// POST /admin/matieres/3/themes { nom, ordre? } → nouveau thème (à la fin si pas d'ordre)
adminMatieres.post('/matieres/:id/themes', async (req, res) => {
  const matiereId = idDe(req);
  const valeurs = lireSaisie(req.body, THEME, true);
  const id = await transaction(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM matieres WHERE id = $1', [matiereId]);
    if (!rowCount) throw new Introuvable();
    if (valeurs.ordre === undefined) {
      const { rows } = await db.query('SELECT COALESCE(MAX(ordre), 0) + 1 AS n FROM themes WHERE matiere_id = $1', [matiereId]);
      valeurs.ordre = rows[0].n;
    }
    return inserer(db, 'themes', { ...valeurs, matiere_id: matiereId });
  });
  res.status(201).json({ id });
});

adminMatieres.patch('/themes/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, THEME, false);
  await transaction(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM themes WHERE id = $1', [id]);
    if (!rowCount) throw new Introuvable();
    await modifier(db, 'themes', id, valeurs);
  });
  res.status(204).end();
});

// DELETE /admin/themes/7 → seulement si aucun contenu n'est rangé dans ce thème
adminMatieres.delete('/themes/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT (SELECT count(*) FROM themes WHERE id = $1)::int AS existe,
              ((SELECT count(*) FROM questions WHERE theme_id = $1) + (SELECT count(*) FROM exercices WHERE theme_id = $1)
               + (SELECT count(*) FROM sujets_redaction WHERE theme_id = $1))::int AS contenus`, [id]);
    if (!rows[0].existe) throw new Introuvable();
    if (rows[0].contenus) throw new ErreurSaisie(`Thème encore utilisé par ${rows[0].contenus} contenu(s) : change-les de thème d'abord`);
    await db.query('DELETE FROM themes WHERE id = $1', [id]);
  });
  res.status(204).end();
});
