// Routes des concours : la liste et la fiche complète.
import { Router } from 'express';
import type { ConcoursResume, ConcoursDetail } from '@pass-concours/shared';
import { pool } from '../db';

export const concours = Router();

// GET /concours?pays=BJ → la liste des concours publiés
concours.get('/', async (req, res) => {
  const pays = String(req.query.pays ?? 'BJ').toUpperCase();
  const { rows } = await pool.query<ConcoursResume>(
    `SELECT c.id, c.pays, c.nom, c.organisme, c.annee_titre, c.statut, c.date_fin_dossier,
            SUM(p.places)::int AS places, COUNT(p.id)::int AS nb_profils
       FROM concours c LEFT JOIN profils p ON p.concours_id = c.id
      WHERE c.publie AND c.pays = $1
      GROUP BY c.id
      ORDER BY (c.statut = 'inscriptions_ouvertes') DESC, c.date_fin_dossier NULLS LAST, c.nom`,
    [pays]
  );
  res.json(rows);
});

// GET /concours/12 → la fiche complète : profils, phases, épreuves, pièces, communiqués
concours.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ erreur: 'Identifiant invalide' });

  const base = await pool.query(
    `SELECT c.*, SUM(p.places)::int AS places, COUNT(p.id)::int AS nb_profils
       FROM concours c LEFT JOIN profils p ON p.concours_id = c.id
      WHERE c.id = $1 AND c.publie GROUP BY c.id`,
    [id]
  );
  if (!base.rowCount) return res.status(404).json({ erreur: 'Concours introuvable' });

  const [profils, phases, epreuves, pieces, communiques] = await Promise.all([
    pool.query(
      `SELECT id, nom, mode_recrutement, diplome_requis, age_min, age_max, places, frais_inscription, conditions_autres
         FROM profils WHERE concours_id = $1 ORDER BY id`, [id]),
    pool.query(
      `SELECT ph.id, ph.ordre, ph.type, ph.nom, ph.eliminatoire, ph.date_debut, ph.date_fin,
              COALESCE(array_agg(pp.profil_id ORDER BY pp.profil_id) FILTER (WHERE pp.profil_id IS NOT NULL), '{}') AS profil_ids
         FROM phases ph LEFT JOIN profil_phases pp ON pp.phase_id = ph.id
        WHERE ph.concours_id = $1 GROUP BY ph.id ORDER BY ph.ordre`, [id]),
    pool.query(
      `SELECT e.id, e.phase_id, e.profil_id, e.intitule, e.format, e.duree_minutes, e.coefficient,
              e.note_eliminatoire, e.details,
              COALESCE(array_agg(m.nom ORDER BY m.nom) FILTER (WHERE m.nom IS NOT NULL), '{}') AS matieres
         FROM epreuves e JOIN phases ph ON ph.id = e.phase_id
         LEFT JOIN epreuve_matieres em ON em.epreuve_id = e.id
         LEFT JOIN matieres m ON m.id = em.matiere_id
        WHERE ph.concours_id = $1 GROUP BY e.id ORDER BY e.ordre, e.id`, [id]),
    pool.query(
      `SELECT id, libelle, obligatoire, profil_id FROM pieces_dossier WHERE concours_id = $1 ORDER BY ordre, id`, [id]),
    pool.query(
      `SELECT id, titre, date_publication, url, resume FROM communiques
        WHERE concours_id = $1 ORDER BY date_publication DESC NULLS LAST`, [id]),
  ]);

  const c = base.rows[0];
  const fiche: ConcoursDetail = {
    id: c.id, pays: c.pays, nom: c.nom, organisme: c.organisme, annee_titre: c.annee_titre,
    statut: c.statut, date_fin_dossier: c.date_fin_dossier, places: c.places, nb_profils: c.nb_profils,
    description: c.description, url_inscription: c.url_inscription, date_debut_dossier: c.date_debut_dossier,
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
