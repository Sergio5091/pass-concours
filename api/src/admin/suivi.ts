// B1 et B7 du cahier des charges — Tableau de bord et signalements (erreurs signalées par les candidats).
// Monté dans /admin après le garde : toutes ces routes demandent d'être connecté (admin ou rédacteur).
import { Router } from 'express';
import type { ListeSignalements, TableauDeBord } from '@pass-concours/shared';
import { pool } from '../db';
import { adminDe } from './garde';
import { ErreurSaisie, Introuvable, idDe, transaction } from './saisie';

export const adminSuivi = Router();

const PAR_PAGE = 50;

/** « +2290197123456 » → « +229 •• •• •• 34 56 » : l'équipe reconnaît le candidat sans voir tout son numéro */
export const masquer = (tel: string | null) =>
  tel ? `${tel.slice(0, 4)} •• •• •• ${tel.slice(-4, -2)} ${tel.slice(-2)}` : null;

// GET /admin/tableau-de-bord → les chiffres de la page d'accueil du back-office
adminSuivi.get('/tableau-de-bord', async (_req, res) => {
  const argent = adminDe(res).role === 'admin'; // les ventes : administrateurs seulement
  const statuts = (table: string, nom: string) => `
    SELECT '${nom}' AS type,
           (count(*) FILTER (WHERE statut = 'brouillon'))::int AS brouillon, (count(*) FILTER (WHERE statut = 'a_relire'))::int AS a_relire,
           (count(*) FILTER (WHERE statut = 'publiee'))::int AS publiee, (count(*) FILTER (WHERE statut = 'retiree'))::int AS retiree
      FROM ${table}`;
  const [candidats, ventes, contenu, signalements, concours] = await Promise.all([
    pool.query(`SELECT count(*)::int AS total,
                       (count(*) FILTER (WHERE cree_le > now() - interval '7 days'))::int AS nouveaux_7j,
                       (SELECT count(DISTINCT candidat_id) FROM tentatives WHERE faite_le > now() - interval '7 days')::int AS actifs_7j
                  FROM candidats`),
    pool.query(`SELECT (count(*) FILTER (WHERE statut = 'reussi'))::int AS pass_vendus,
                       COALESCE(sum(montant) FILTER (WHERE statut = 'reussi'), 0)::int AS montant_fcfa,
                       COALESCE(sum(montant) FILTER (WHERE statut = 'reussi' AND confirme_le >= date_trunc('month', now())), 0)::int AS ce_mois_fcfa,
                       (count(*) FILTER (WHERE statut = 'en_attente'))::int AS paiements_en_attente,
                       (count(*) FILTER (WHERE statut = 'echoue' AND cree_le > now() - interval '7 days'))::int AS paiements_echoues_7j
                  FROM paiements`),
    pool.query(`${statuts('questions', 'QCM')} UNION ALL ${statuts('exercices', 'Exercices')}
                UNION ALL ${statuts('sujets_redaction', 'Sujets de rédaction')}
                UNION ALL ${statuts("quiz WHERE type = 'quiz'", 'Quiz')}
                UNION ALL ${statuts("quiz WHERE type = 'test_niveau'", 'Tests de niveau')}`),
    pool.query('SELECT count(*)::int AS n FROM signalements WHERE NOT traite'),
    pool.query(`SELECT c.id, c.nom, c.statut, c.date_fin_dossier,
                       (SELECT count(*) FROM candidat_concours cc WHERE cc.concours_id = c.id)::int AS suiveurs,
                       (SELECT count(*) FROM pass_concours pc JOIN pass p ON p.id = pc.pass_id WHERE pc.concours_id = c.id)::int AS pass_vendus,
                       (SELECT count(DISTINCT q.id) FROM questions q
                          WHERE q.statut = 'publiee' AND q.matiere_id IN (
                            SELECT em.matiere_id FROM phases ph JOIN epreuves e ON e.phase_id = ph.id
                              JOIN epreuve_matieres em ON em.epreuve_id = e.id WHERE ph.concours_id = c.id))::int AS qcm_en_ligne,
                       EXISTS (SELECT 1 FROM quiz z WHERE z.type = 'test_niveau' AND z.concours_id = c.id AND z.statut <> 'retiree') AS test_niveau
                  FROM concours c WHERE c.publie ORDER BY c.nom`),
  ]);
  const reponse: TableauDeBord = {
    candidats: candidats.rows[0],
    ventes: argent ? ventes.rows[0] : null,
    contenu: contenu.rows,
    signalements_a_traiter: signalements.rows[0].n,
    concours: concours.rows.map((c) => (argent ? c : { ...c, pass_vendus: null })),
  };
  res.json(reponse);
});

// GET /admin/signalements?etat=a_traiter|traites|tous&page=1 → les erreurs signalées, les plus anciennes à traiter d'abord
adminSuivi.get('/signalements', async (req, res) => {
  const etat = String(req.query.etat ?? 'a_traiter');
  if (!['a_traiter', 'traites', 'tous'].includes(etat)) throw new ErreurSaisie('Filtre inconnu');
  const page = Math.max(1, Number(req.query.page) || 1);
  const [comptes, elements] = await Promise.all([
    pool.query(`SELECT (count(*) FILTER (WHERE NOT traite))::int AS a_traiter, (count(*) FILTER (WHERE traite))::int AS traites FROM signalements`),
    pool.query(
      `SELECT s.id, s.question_id, left(q.enonce, 160) AS question, m.nom AS matiere, q.statut AS statut_question,
              s.message, c.telephone, s.cree_le, s.traite, s.traite_le, a.nom AS traite_par_nom, s.reponse
         FROM signalements s JOIN questions q ON q.id = s.question_id JOIN matieres m ON m.id = q.matiere_id
         LEFT JOIN candidats c ON c.id = s.candidat_id LEFT JOIN admins a ON a.id = s.traite_par
        WHERE ($1 = 'tous' OR ($1 = 'a_traiter' AND NOT s.traite) OR ($1 = 'traites' AND s.traite))
        ORDER BY ${etat === 'a_traiter' ? 's.cree_le ASC' : 'COALESCE(s.traite_le, s.cree_le) DESC'}, s.id
        LIMIT ${PAR_PAGE} OFFSET $2`, [etat, (page - 1) * PAR_PAGE]),
  ]);
  const c = comptes.rows[0];
  const reponse: ListeSignalements = {
    elements: elements.rows.map(({ telephone, ...s }) => ({ ...s, candidat: masquer(telephone) })),
    total: etat === 'tous' ? c.a_traiter + c.traites : etat === 'a_traiter' ? c.a_traiter : c.traites,
    a_traiter: c.a_traiter,
    traites: c.traites,
  };
  res.json(reponse);
});

// POST /admin/signalements/4/traiter { reponse? } → marqué traité, avec ce que l'équipe a fait
// (corriger la question se fait dans la page Questions ; ici on ferme le signalement)
adminSuivi.post('/signalements/:id/traiter', async (req, res) => {
  const id = idDe(req);
  const reponse = req.body?.reponse;
  if (reponse !== undefined && reponse !== null && typeof reponse !== 'string') throw new ErreurSaisie('« Réponse » : texte attendu');
  const inconnus = Object.keys(req.body ?? {}).filter((k) => k !== 'reponse');
  if (inconnus.length) throw new ErreurSaisie(`Champ inconnu : ${inconnus[0]}`);
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT traite FROM signalements WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    if (rows[0].traite) throw new ErreurSaisie('Ce signalement est déjà traité');
    await db.query('UPDATE signalements SET traite = true, traite_le = now(), traite_par = $2, reponse = $3 WHERE id = $1',
      [id, adminDe(res).id, typeof reponse === 'string' && reponse.trim() ? reponse.trim() : null]);
  });
  res.status(204).end();
});

// POST /admin/signalements/4/rouvrir → de nouveau à traiter (traité par erreur)
adminSuivi.post('/signalements/:id/rouvrir', async (req, res) => {
  const id = idDe(req);
  const { rowCount } = await pool.query(
    'UPDATE signalements SET traite = false, traite_le = NULL, traite_par = NULL WHERE id = $1 AND traite', [id]);
  if (!rowCount) {
    const existe = await pool.query('SELECT 1 FROM signalements WHERE id = $1', [id]);
    if (!existe.rowCount) throw new Introuvable();
    throw new ErreurSaisie("Ce signalement n'est pas traité");
  }
  res.status(204).end();
});
