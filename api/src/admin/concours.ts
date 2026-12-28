// B1 — Saisie des concours dans le back-office : concours, profils, étapes (phases), épreuves, pièces.
// Monté dans /admin après le garde : toutes ces routes demandent d'être connecté.
// Après chaque changement, la date « modifie_le » du concours est mise à jour (affichée comme date de mise à jour).
import { Router } from 'express';
import type { PoolClient } from 'pg';
import {
  FORMATS_EPREUVE, STATUTS_CONCOURS, TYPES_PHASE,
  type ConcoursAdminDetail, type ConcoursAdminResume, type Matiere,
} from '@pass-concours/shared';
import { pool } from '../db';
import { exigerRole } from './garde';
import { ErreurSaisie, Introuvable, idDe, inserer, lireSaisie, listeIds, modifier, transaction, type Schema } from './saisie';

export const adminConcours = Router();

// ── Les champs permis pour chaque table ──
const CONCOURS: Schema = {
  pays: { type: 'pays', libelle: 'Pays', requis: true },
  nom: { type: 'texte', libelle: 'Nom', requis: true },
  organisme: { type: 'texte', libelle: 'Organisme', requis: true },
  annee_titre: { type: 'entier', libelle: 'Année (au titre de)', min: 2000, max: 2100 },
  description: { type: 'texte', libelle: 'Description' },
  statut: { type: STATUTS_CONCOURS, libelle: 'Statut', nonNul: true },
  url_inscription: { type: 'url', libelle: "Lien d'inscription" },
  date_debut_dossier: { type: 'date', libelle: 'Début du dépôt' },
  date_fin_dossier: { type: 'date', libelle: 'Fin du dépôt' },
  publie: { type: 'bool', libelle: 'Publié' },
};
const PROFIL: Schema = {
  nom: { type: 'texte', libelle: 'Nom du profil', requis: true },
  mode_recrutement: { type: 'texte', libelle: 'Mode de recrutement', nonNul: true },
  diplome_requis: { type: 'texte', libelle: 'Diplôme requis', requis: true },
  age_min: { type: 'entier', libelle: 'Âge minimum', min: 10, max: 99 },
  age_max: { type: 'entier', libelle: 'Âge maximum', min: 10, max: 99 },
  date_reference_age: { type: 'date', libelle: "Date de calcul de l'âge" },
  places: { type: 'entier', libelle: 'Places', min: 0 },
  frais_inscription: { type: 'entier', libelle: "Frais d'inscription", min: 0 },
  conditions_autres: { type: 'texte', libelle: 'Autres conditions' },
};
const PHASE: Schema = {
  ordre: { type: 'entier', libelle: 'Numéro', nonNul: true, min: 1, max: 99 },
  type: { type: TYPES_PHASE, libelle: 'Type', requis: true },
  nom: { type: 'texte', libelle: 'Nom', requis: true },
  eliminatoire: { type: 'bool', libelle: 'Éliminatoire' },
  date_debut: { type: 'date', libelle: 'Début' },
  date_fin: { type: 'date', libelle: 'Fin' },
  lieu: { type: 'texte', libelle: 'Lieu' },
  description: { type: 'texte', libelle: 'Description' },
};
const EPREUVE: Schema = {
  profil_id: { type: 'entier', libelle: 'Profil' }, // vide = tous les profils
  intitule: { type: 'texte', libelle: 'Intitulé', requis: true },
  format: { type: FORMATS_EPREUVE, libelle: 'Format', requis: true },
  duree_minutes: { type: 'entier', libelle: 'Durée (minutes)', min: 1, max: 1440 },
  coefficient: { type: 'nombre', libelle: 'Coefficient', min: 0, max: 99.99 },
  note_eliminatoire: { type: 'nombre', libelle: 'Note éliminatoire', min: 0, max: 20 },
  details: { type: 'texte', libelle: 'Détails' },
  ordre: { type: 'entier', libelle: 'Ordre', nonNul: true, min: 0 },
};
const PIECE: Schema = {
  profil_id: { type: 'entier', libelle: 'Profil' }, // vide = tous les profils
  libelle: { type: 'texte', libelle: 'Pièce', requis: true },
  obligatoire: { type: 'bool', libelle: 'Obligatoire' },
  ordre: { type: 'entier', libelle: 'Ordre', nonNul: true, min: 0 },
};

// ── Petits outils ──
const toucher = (db: PoolClient, concoursId: number) =>
  db.query('UPDATE concours SET modifie_le = now() WHERE id = $1', [concoursId]);

/** Le concours d'une ligne (profil, phase, pièce, épreuve) ; erreur 404 si elle n'existe pas. */
async function concoursDe(db: PoolClient, table: 'profils' | 'phases' | 'pieces_dossier' | 'epreuves', id: number) {
  const sql = table === 'epreuves'
    ? 'SELECT ph.concours_id FROM epreuves e JOIN phases ph ON ph.id = e.phase_id WHERE e.id = $1'
    : `SELECT concours_id FROM ${table} WHERE id = $1`;
  const { rows } = await db.query(sql, [id]);
  if (!rows[0]) throw new Introuvable();
  return rows[0].concours_id as number;
}

async function verifierConcours(db: PoolClient, id: number) {
  const { rowCount } = await db.query('SELECT 1 FROM concours WHERE id = $1', [id]);
  if (!rowCount) throw new Introuvable();
}

/** Un profil choisi doit appartenir au même concours (ex. on ne lie pas une épreuve des Douanes à un profil Police). */
async function verifierProfils(db: PoolClient, concoursId: number, ids: (number | null | undefined)[]) {
  const liste = ids.filter((x): x is number => typeof x === 'number');
  if (!liste.length) return;
  const { rows } = await db.query(
    'SELECT count(*)::int AS n FROM profils WHERE concours_id = $1 AND id = ANY($2)', [concoursId, liste]);
  if (rows[0].n !== new Set(liste).size) throw new ErreurSaisie("Un des profils choisis n'appartient pas à ce concours");
}

async function remplacerProfilsDePhase(db: PoolClient, concoursId: number, phaseId: number, brut: unknown) {
  const ids = listeIds(brut, 'Profils concernés');
  await verifierProfils(db, concoursId, ids);
  await db.query('DELETE FROM profil_phases WHERE phase_id = $1', [phaseId]);
  if (ids.length) {
    await db.query('INSERT INTO profil_phases (profil_id, phase_id) SELECT unnest($1::int[]), $2', [ids, phaseId]);
  }
}

async function remplacerMatieresDEpreuve(db: PoolClient, epreuveId: number, brut: unknown) {
  const ids = listeIds(brut, 'Matières');
  await db.query('DELETE FROM epreuve_matieres WHERE epreuve_id = $1', [epreuveId]);
  if (ids.length) {
    await db.query('INSERT INTO epreuve_matieres (epreuve_id, matiere_id) SELECT $1, unnest($2::int[])', [epreuveId, ids]);
  }
}

/** Un concours publié doit être complet : au moins un profil et une étape. */
async function verifierPublication(db: PoolClient, concoursId: number) {
  const { rows } = await db.query(
    `SELECT (SELECT count(*) FROM profils WHERE concours_id = $1)::int AS profils,
            (SELECT count(*) FROM phases  WHERE concours_id = $1)::int AS phases`, [concoursId]);
  if (!rows[0].profils || !rows[0].phases) {
    throw new ErreurSaisie('Pour publier, il faut au moins un profil et une étape');
  }
}

// ─────────────────────────────────────────────
// LECTURE
// ─────────────────────────────────────────────
// GET /admin/matieres → toutes les matières (pour cocher celles d'une épreuve)
adminConcours.get('/matieres', async (_req, res) => {
  const { rows } = await pool.query<Matiere>('SELECT id, nom FROM matieres ORDER BY nom');
  res.json(rows);
});

// GET /admin/concours?pays=BJ → tous les concours du pays, publiés ou non, les derniers modifiés d'abord
adminConcours.get('/concours', async (req, res) => {
  const pays = String(req.query.pays ?? 'BJ').toUpperCase();
  const { rows } = await pool.query<ConcoursAdminResume>(
    `SELECT c.id, c.pays, c.nom, c.organisme, c.annee_titre, c.statut, c.date_fin_dossier, c.publie, c.modifie_le,
            SUM(p.places)::int AS places, COUNT(p.id)::int AS nb_profils,
            (SELECT count(*)::int FROM candidat_concours cc WHERE cc.concours_id = c.id) AS nb_suiveurs
       FROM concours c LEFT JOIN profils p ON p.concours_id = c.id
      WHERE c.pays = $1
      GROUP BY c.id
      ORDER BY c.modifie_le DESC`,
    [pays]
  );
  res.json(rows);
});

// GET /admin/concours/7 → la fiche complète, publiée ou non, avec tous les champs modifiables
adminConcours.get('/concours/:id', async (req, res) => {
  const id = idDe(req);
  const base = await pool.query(
    `SELECT c.*, SUM(p.places)::int AS places, COUNT(p.id)::int AS nb_profils,
            (SELECT count(*)::int FROM candidat_concours cc WHERE cc.concours_id = c.id) AS nb_suiveurs
       FROM concours c LEFT JOIN profils p ON p.concours_id = c.id
      WHERE c.id = $1 GROUP BY c.id`, [id]);
  if (!base.rowCount) throw new Introuvable();

  const [profils, phases, epreuves, pieces, communiques] = await Promise.all([
    pool.query(
      `SELECT id, nom, mode_recrutement, diplome_requis, age_min, age_max, date_reference_age, places,
              frais_inscription, conditions_autres
         FROM profils WHERE concours_id = $1 ORDER BY id`, [id]),
    pool.query(
      `SELECT ph.id, ph.ordre, ph.type, ph.nom, ph.eliminatoire, ph.date_debut, ph.date_fin, ph.lieu, ph.description,
              COALESCE(array_agg(pp.profil_id ORDER BY pp.profil_id) FILTER (WHERE pp.profil_id IS NOT NULL), '{}') AS profil_ids
         FROM phases ph LEFT JOIN profil_phases pp ON pp.phase_id = ph.id
        WHERE ph.concours_id = $1 GROUP BY ph.id ORDER BY ph.ordre`, [id]),
    pool.query(
      `SELECT e.id, e.phase_id, e.profil_id, e.intitule, e.format, e.duree_minutes, e.coefficient,
              e.note_eliminatoire, e.details, e.ordre,
              COALESCE(array_agg(m.nom ORDER BY m.nom) FILTER (WHERE m.id IS NOT NULL), '{}') AS matieres,
              COALESCE(array_agg(m.id ORDER BY m.nom) FILTER (WHERE m.id IS NOT NULL), '{}') AS matiere_ids
         FROM epreuves e JOIN phases ph ON ph.id = e.phase_id
         LEFT JOIN epreuve_matieres em ON em.epreuve_id = e.id
         LEFT JOIN matieres m ON m.id = em.matiere_id
        WHERE ph.concours_id = $1 GROUP BY e.id ORDER BY e.ordre, e.id`, [id]),
    pool.query(
      `SELECT id, libelle, obligatoire, profil_id, ordre FROM pieces_dossier
        WHERE concours_id = $1 ORDER BY ordre, id`, [id]),
    pool.query(
      `SELECT id, titre, date_publication, url, resume FROM communiques
        WHERE concours_id = $1 ORDER BY date_publication DESC NULLS LAST`, [id]),
  ]);

  const c = base.rows[0];
  const fiche: ConcoursAdminDetail = {
    id: c.id, pays: c.pays, nom: c.nom, organisme: c.organisme, annee_titre: c.annee_titre, statut: c.statut,
    date_fin_dossier: c.date_fin_dossier, places: c.places, nb_profils: c.nb_profils, nb_suiveurs: c.nb_suiveurs, publie: c.publie,
    modifie_le: c.modifie_le, description: c.description, url_inscription: c.url_inscription,
    date_debut_dossier: c.date_debut_dossier,
    profils: profils.rows,
    phases: phases.rows.map((ph) => ({
      ...ph,
      epreuves: epreuves.rows.filter((e) => e.phase_id === ph.id).map(({ phase_id, ...e }) => e),
    })),
    pieces: pieces.rows,
    communiques: communiques.rows,
  };
  res.json(fiche);
});

// ─────────────────────────────────────────────
// CONCOURS
// ─────────────────────────────────────────────
// POST /admin/concours → crée un concours (jamais publié à la création : on le complète d'abord)
adminConcours.post('/concours', async (req, res) => {
  const valeurs = lireSaisie(req.body, CONCOURS, true);
  if (valeurs.publie) throw new ErreurSaisie("Un nouveau concours ne peut pas être publié tout de suite : ajoute d'abord ses profils et ses étapes");
  const id = await transaction((db) => inserer(db, 'concours', valeurs));
  res.status(201).json({ id });
});

// PATCH /admin/concours/7 → modifie les champs envoyés (dont « publie » pour publier / dépublier)
adminConcours.patch('/concours/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, CONCOURS, false);
  await transaction(async (db) => {
    await verifierConcours(db, id);
    if (valeurs.publie === true) await verifierPublication(db, id);
    await modifier(db, 'concours', id, { ...valeurs, modifie_le: new Date() });
  });
  res.status(204).end();
});

// DELETE /admin/concours/7 → réservé aux administrateurs, et refusé si des candidats l'utilisent
adminConcours.delete('/concours/:id', exigerRole('admin'), async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    await verifierConcours(db, id);
    const { rows } = await db.query(
      `SELECT (SELECT count(*) FROM candidat_concours WHERE concours_id = $1)
            + (SELECT count(*) FROM pass_concours     WHERE concours_id = $1) AS n`, [id]);
    if (Number(rows[0].n) > 0) {
      throw new ErreurSaisie('Des candidats suivent ce concours ou ont un pass : dépublie-le au lieu de le supprimer');
    }
    const { rows: quiz } = await db.query('SELECT titre FROM quiz WHERE concours_id = $1 ORDER BY titre', [id]);
    if (quiz.length) {
      throw new ErreurSaisie(`Ce concours a un test de niveau ou un quiz (${quiz.map((q) => q.titre).join(', ')}) : supprime-le ou rattache-le à un autre concours d'abord`);
    }
    await db.query('DELETE FROM concours WHERE id = $1', [id]);
  });
  res.status(204).end();
});

// ─────────────────────────────────────────────
// PROFILS
// ─────────────────────────────────────────────
adminConcours.post('/concours/:id/profils', async (req, res) => {
  const concoursId = idDe(req);
  const valeurs = lireSaisie(req.body, PROFIL, true);
  const id = await transaction(async (db) => {
    await verifierConcours(db, concoursId);
    const nouveau = await inserer(db, 'profils', { ...valeurs, concours_id: concoursId });
    await toucher(db, concoursId);
    return nouveau;
  });
  res.status(201).json({ id });
});

adminConcours.patch('/profils/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, PROFIL, false);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'profils', id);
    await modifier(db, 'profils', id, valeurs);
    await toucher(db, concoursId);
  });
  res.status(204).end();
});

adminConcours.delete('/profils/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'profils', id);
    await db.query('DELETE FROM profils WHERE id = $1', [id]);
    await toucher(db, concoursId);
  });
  res.status(204).end();
});

// ─────────────────────────────────────────────
// ÉTAPES (phases) — avec « profil_ids » : les profils qui passent cette étape
// ─────────────────────────────────────────────
adminConcours.post('/concours/:id/phases', async (req, res) => {
  const concoursId = idDe(req);
  const valeurs = lireSaisie(req.body, PHASE, true, ['profil_ids']);
  const id = await transaction(async (db) => {
    await verifierConcours(db, concoursId);
    if (valeurs.ordre === undefined) { // à la suite des autres étapes
      const { rows } = await db.query('SELECT COALESCE(MAX(ordre), 0) + 1 AS n FROM phases WHERE concours_id = $1', [concoursId]);
      valeurs.ordre = rows[0].n;
    }
    const nouveau = await inserer(db, 'phases', { ...valeurs, concours_id: concoursId });
    // par défaut, une nouvelle étape concerne tous les profils du concours
    const profils = req.body.profil_ids ??
      (await db.query('SELECT id FROM profils WHERE concours_id = $1', [concoursId])).rows.map((r) => r.id);
    await remplacerProfilsDePhase(db, concoursId, nouveau, profils);
    await toucher(db, concoursId);
    return nouveau;
  });
  res.status(201).json({ id });
});

adminConcours.patch('/phases/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, PHASE, false, ['profil_ids']);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'phases', id);
    await modifier(db, 'phases', id, valeurs);
    if ('profil_ids' in req.body) await remplacerProfilsDePhase(db, concoursId, id, req.body.profil_ids);
    await toucher(db, concoursId);
  });
  res.status(204).end();
});

adminConcours.delete('/phases/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'phases', id);
    await db.query('DELETE FROM phases WHERE id = $1', [id]); // ses épreuves partent avec elle
    await toucher(db, concoursId);
  });
  res.status(204).end();
});

// ─────────────────────────────────────────────
// ÉPREUVES — dans une étape ; avec « matiere_ids » : les matières qui y préparent
// ─────────────────────────────────────────────
adminConcours.post('/phases/:id/epreuves', async (req, res) => {
  const phaseId = idDe(req);
  const valeurs = lireSaisie(req.body, EPREUVE, true, ['matiere_ids']);
  const id = await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'phases', phaseId);
    await verifierProfils(db, concoursId, [valeurs.profil_id as number | null]);
    if (valeurs.ordre === undefined) {
      const { rows } = await db.query('SELECT COALESCE(MAX(ordre), 0) + 1 AS n FROM epreuves WHERE phase_id = $1', [phaseId]);
      valeurs.ordre = rows[0].n;
    }
    const nouveau = await inserer(db, 'epreuves', { ...valeurs, phase_id: phaseId });
    if ('matiere_ids' in req.body) await remplacerMatieresDEpreuve(db, nouveau, req.body.matiere_ids);
    await toucher(db, concoursId);
    return nouveau;
  });
  res.status(201).json({ id });
});

adminConcours.patch('/epreuves/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, EPREUVE, false, ['matiere_ids']);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'epreuves', id);
    if ('profil_id' in valeurs) await verifierProfils(db, concoursId, [valeurs.profil_id as number | null]);
    await modifier(db, 'epreuves', id, valeurs);
    if ('matiere_ids' in req.body) await remplacerMatieresDEpreuve(db, id, req.body.matiere_ids);
    await toucher(db, concoursId);
  });
  res.status(204).end();
});

adminConcours.delete('/epreuves/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'epreuves', id);
    await db.query('DELETE FROM epreuves WHERE id = $1', [id]);
    await toucher(db, concoursId);
  });
  res.status(204).end();
});

// ─────────────────────────────────────────────
// PIÈCES DU DOSSIER
// ─────────────────────────────────────────────
adminConcours.post('/concours/:id/pieces', async (req, res) => {
  const concoursId = idDe(req);
  const valeurs = lireSaisie(req.body, PIECE, true);
  const id = await transaction(async (db) => {
    await verifierConcours(db, concoursId);
    await verifierProfils(db, concoursId, [valeurs.profil_id as number | null]);
    if (valeurs.ordre === undefined) {
      const { rows } = await db.query('SELECT COALESCE(MAX(ordre), 0) + 1 AS n FROM pieces_dossier WHERE concours_id = $1', [concoursId]);
      valeurs.ordre = rows[0].n;
    }
    const nouveau = await inserer(db, 'pieces_dossier', { ...valeurs, concours_id: concoursId });
    await toucher(db, concoursId);
    return nouveau;
  });
  res.status(201).json({ id });
});

adminConcours.patch('/pieces/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, PIECE, false);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'pieces_dossier', id);
    if ('profil_id' in valeurs) await verifierProfils(db, concoursId, [valeurs.profil_id as number | null]);
    await modifier(db, 'pieces_dossier', id, valeurs);
    await toucher(db, concoursId);
  });
  res.status(204).end();
});

adminConcours.delete('/pieces/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const concoursId = await concoursDe(db, 'pieces_dossier', id);
    await db.query('DELETE FROM pieces_dossier WHERE id = $1', [id]);
    await toucher(db, concoursId);
  });
  res.status(204).end();
});
