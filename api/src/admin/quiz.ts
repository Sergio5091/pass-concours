// B3 (suite) — Les quiz et les tests de niveau : des séries de QCM déjà saisis.
// Monté dans /admin après le garde : toutes ces routes demandent d'être connecté.
//
//   - un quiz : une série courte (ex. 10 QCM de culture générale), d'une matière ou de plusieurs ;
//   - un test de niveau : le test de positionnement du début (souvent 20 QCM sur les matières du concours) ;
//     l'application en tire un niveau par matière, d'après le % de bonnes réponses et les « niveaux » du test.
//     Un test par concours au plus, et un test « général » (sans concours) pour les concours qui n'en ont pas.
//
// Même circuit que les QCM : brouillon → à relire → en ligne (→ retiré). Pour être en ligne, un quiz a assez de
// questions (5, ou 10 pour un test de niveau) et toutes ses questions sont elles-mêmes en ligne.
import { Router } from 'express';
import type { PoolClient } from 'pg';
import {
  MAX_QUESTIONS, MIN_QUESTIONS, NIVEAUX_PAR_DEFAUT, STATUTS_CONTENU, TYPES_QUIZ,
  type DemandeTirage, type NiveauTest, type QuizResume, type ResultatTirage, type StatutContenu, type TypeQuiz,
} from '@pass-concours/shared';
import { pool } from '../db';
import { adminDe } from './garde';
import { ErreurSaisie, Introuvable, idDe, inserer, lireSaisie, listeIds, modifier, transaction, type Schema } from './saisie';

export const adminQuiz = Router();

const QUIZ: Schema = {
  type: { type: TYPES_QUIZ, libelle: 'Type', requis: true },
  titre: { type: 'texte', libelle: 'Titre', requis: true },
  description: { type: 'texte', libelle: 'Description' },
  concours_id: { type: 'entier', libelle: 'Concours' },
  matiere_id: { type: 'entier', libelle: 'Matière' },
  duree_minutes: { type: 'entier', libelle: 'Durée (minutes)', min: 1, max: 600 },
  points_bonne: { type: 'nombre', libelle: 'Points par bonne réponse', nonNul: true, min: 0.25, max: 10 },
  points_faute: { type: 'nombre', libelle: 'Points par mauvaise réponse', nonNul: true, min: -10, max: 0 },
  melanger: { type: 'bool', libelle: 'Mélanger les questions' },
  gratuit: { type: 'bool', libelle: 'Gratuit' },
};

// ── Les niveaux d'un test : 2 à 5, le premier à 0 %, puis des seuils qui montent ──
function lireNiveaux(v: unknown): NiveauTest[] {
  if (!Array.isArray(v)) throw new ErreurSaisie('« Niveaux » : liste attendue');
  const niveaux = v.map((n, i) => {
    const { nom, min, ...reste } = (n ?? {}) as Record<string, unknown>;
    if (Object.keys(reste).length) throw new ErreurSaisie(`Niveau ${i + 1} : champ inconnu ${Object.keys(reste)[0]}`);
    if (typeof nom !== 'string' || !nom.trim()) throw new ErreurSaisie(`Niveau ${i + 1} : le nom est vide`);
    const m = Number(typeof min === 'string' ? min.replace(',', '.') : min);
    if (!Number.isInteger(m) || m < 0 || m > 99) throw new ErreurSaisie(`Niveau ${i + 1} : un seuil entier entre 0 et 99 %`);
    return { nom: nom.trim(), min: m };
  });
  if (niveaux.length < 2 || niveaux.length > 5) throw new ErreurSaisie(`Un test de niveau a 2 à 5 niveaux (ici ${niveaux.length})`);
  if (niveaux[0].min !== 0) throw new ErreurSaisie('Le premier niveau commence à 0 %');
  for (let i = 1; i < niveaux.length; i++) {
    if (niveaux[i].min <= niveaux[i - 1].min) throw new ErreurSaisie('Les seuils des niveaux doivent monter (ex. 0, 50, 75)');
  }
  if (new Set(niveaux.map((n) => n.nom.toLowerCase())).size !== niveaux.length) throw new ErreurSaisie('Deux niveaux ont le même nom');
  return niveaux;
}

/** Le concours et la matière choisis doivent exister (message clair plutôt qu'une erreur de la base) */
async function verifierLiens(db: PoolClient, v: { concours_id?: unknown; matiere_id?: unknown }) {
  if (v.concours_id !== null && v.concours_id !== undefined) {
    const { rowCount } = await db.query('SELECT 1 FROM concours WHERE id = $1', [v.concours_id]);
    if (!rowCount) throw new ErreurSaisie("Le concours choisi n'existe pas");
  }
  if (v.matiere_id !== null && v.matiere_id !== undefined) {
    const { rowCount } = await db.query('SELECT 1 FROM matieres WHERE id = $1', [v.matiere_id]);
    if (!rowCount) throw new ErreurSaisie("La matière choisie n'existe pas");
  }
}

/** Un seul test de niveau par concours (et un seul test général) : message clair avant l'index unique de la base */
async function verifierTestUnique(db: PoolClient, id: number | null, concoursId: unknown) {
  const { rows } = await db.query(
    `SELECT id, titre FROM quiz
      WHERE type = 'test_niveau' AND statut <> 'retiree' AND COALESCE(concours_id, 0) = COALESCE($1::int, 0)
        AND ($2::int IS NULL OR id <> $2)`, [concoursId ?? null, id]);
  if (rows[0]) {
    throw new ErreurSaisie(concoursId
      ? `Ce concours a déjà un test de niveau (« ${rows[0].titre} ») : modifie-le, ou retire-le d'abord`
      : `Il y a déjà un test de niveau général (« ${rows[0].titre} ») : modifie-le, ou retire-le d'abord`);
  }
}

/** Ce qu'il faut pour être en ligne */
async function pretAPublier(db: PoolClient, id: number) {
  const { rows } = await db.query(
    `SELECT q.type, q.matiere_id, q.niveaux, count(qq.question_id)::int AS total,
            (count(*) FILTER (WHERE qu.statut <> 'publiee'))::int AS pas_en_ligne,
            (count(*) FILTER (WHERE q.matiere_id IS NOT NULL AND qu.matiere_id <> q.matiere_id))::int AS autre_matiere
       FROM quiz q LEFT JOIN quiz_questions qq ON qq.quiz_id = q.id LEFT JOIN questions qu ON qu.id = qq.question_id
      WHERE q.id = $1 GROUP BY q.id`, [id]);
  const q = rows[0];
  const min = MIN_QUESTIONS[q.type as TypeQuiz];
  const nom = q.type === 'test_niveau' ? 'un test de niveau' : 'un quiz';
  if (q.total < min) throw new ErreurSaisie(`Pour être en ligne, ${nom} a au moins ${min} questions (ici ${q.total})`);
  if (q.pas_en_ligne) {
    throw new ErreurSaisie(`${q.pas_en_ligne} question(s) du quiz ne sont pas en ligne : publie-les d'abord (page Questions), ou enlève-les`);
  }
  if (q.autre_matiere) throw new ErreurSaisie(`${q.autre_matiere} question(s) ne sont pas de la matière du quiz : enlève-les, ou vide la matière`);
  if (q.type === 'test_niveau') lireNiveaux(q.niveaux);
}

// ─────────────────────────────────────────────
// Liste et fiche
// ─────────────────────────────────────────────
// GET /admin/quiz?type=test_niveau → tous les quiz du type, les plus récents d'abord
adminQuiz.get('/quiz', async (req, res) => {
  const type = String(req.query.type ?? 'quiz');
  if (!TYPES_QUIZ.includes(type as TypeQuiz)) throw new ErreurSaisie(`« type » : ${TYPES_QUIZ.join(', ')}`);
  const { rows } = await pool.query<QuizResume>(
    `SELECT q.id, q.type, q.titre, q.concours_id, c.nom AS concours, q.matiere_id, m.nom AS matiere,
            q.statut, q.gratuit, q.duree_minutes, q.modifie_le,
            (SELECT count(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id)::int AS questions,
            (SELECT count(*) FROM quiz_questions qq JOIN questions qu ON qu.id = qq.question_id
              WHERE qq.quiz_id = q.id AND qu.statut = 'publiee')::int AS questions_en_ligne
       FROM quiz q LEFT JOIN concours c ON c.id = q.concours_id LEFT JOIN matieres m ON m.id = q.matiere_id
      WHERE q.type = $1
      ORDER BY q.modifie_le DESC, q.id DESC`, [type]);
  res.json(rows);
});

async function lireFiche(db: PoolClient, id: number) {
  const { rows } = await db.query(
    `SELECT q.*, ca.nom AS cree_par_nom, pa.nom AS publie_par_nom
       FROM quiz q LEFT JOIN admins ca ON ca.id = q.cree_par LEFT JOIN admins pa ON pa.id = q.publie_par
      WHERE q.id = $1`, [id]);
  if (!rows[0]) throw new Introuvable();
  const [questions, matieres] = await Promise.all([
    db.query(
      `SELECT qu.id, qu.matiere_id, m.nom AS matiere, th.nom AS theme, left(qu.enonce, 160) AS extrait, qu.difficulte, qu.statut
         FROM quiz_questions qq JOIN questions qu ON qu.id = qq.question_id
         JOIN matieres m ON m.id = qu.matiere_id LEFT JOIN themes th ON th.id = qu.theme_id
        WHERE qq.quiz_id = $1 ORDER BY qq.ordre, qu.id`, [id]),
    // les matières des épreuves écrites (QCM ou rédaction) du concours : la répartition conseillée d'un test de niveau
    db.query(
      `SELECT DISTINCT m.id, m.nom
         FROM phases ph JOIN epreuves e ON e.phase_id = ph.id
         JOIN epreuve_matieres em ON em.epreuve_id = e.id JOIN matieres m ON m.id = em.matiere_id
        WHERE ph.concours_id = $1 AND e.format IN ('qcm', 'redaction', 'psychotechnique')
        ORDER BY m.nom`, [rows[0].concours_id]),
  ]);
  return { ...rows[0], questions: questions.rows, matieres_concours: matieres.rows };
}

// GET /admin/quiz/4 → le quiz, ses questions dans l'ordre, et les matières de son concours
adminQuiz.get('/quiz/:id', async (req, res) => {
  const id = idDe(req);
  const db = await pool.connect();
  try {
    res.json(await lireFiche(db, id));
  } finally {
    db.release();
  }
});

// ─────────────────────────────────────────────
// Créer, modifier, supprimer
// ─────────────────────────────────────────────
// POST /admin/quiz { type, titre, …, niveaux? } → en brouillon ; un test de niveau reçoit des niveaux par défaut
adminQuiz.post('/quiz', async (req, res) => {
  const valeurs = lireSaisie(req.body, QUIZ, true, ['niveaux']);
  const type = valeurs.type as TypeQuiz;
  let niveaux: NiveauTest[] = [];
  if (type === 'test_niveau') niveaux = 'niveaux' in req.body ? lireNiveaux(req.body.niveaux) : NIVEAUX_PAR_DEFAUT;
  else if ('niveaux' in req.body) throw new ErreurSaisie('Les niveaux sont pour un test de niveau seulement');
  const id = await transaction(async (db) => {
    await verifierLiens(db, valeurs);
    if (type === 'test_niveau') await verifierTestUnique(db, null, valeurs.concours_id);
    return inserer(db, 'quiz', { ...valeurs, niveaux: JSON.stringify(niveaux), statut: 'brouillon', cree_par: adminDe(res).id });
  });
  res.status(201).json({ id });
});

// PATCH /admin/quiz/4 → les champs envoyés (le type ne change pas ; l'état : voir /statut)
adminQuiz.patch('/quiz/:id', async (req, res) => {
  const id = idDe(req);
  const valeurs = lireSaisie(req.body, QUIZ, false, ['niveaux']);
  if ('type' in valeurs) throw new ErreurSaisie("Le type ne change pas : crée un nouveau quiz ou test");
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT type, statut, concours_id FROM quiz WHERE id = $1 FOR UPDATE', [id]);
    const avant = rows[0];
    if (!avant) throw new Introuvable();
    if ('niveaux' in req.body) {
      if (avant.type !== 'test_niveau') throw new ErreurSaisie('Les niveaux sont pour un test de niveau seulement');
      valeurs.niveaux = JSON.stringify(lireNiveaux(req.body.niveaux));
    }
    await verifierLiens(db, valeurs);
    if (avant.type === 'test_niveau' && 'concours_id' in valeurs && avant.statut !== 'retiree') {
      await verifierTestUnique(db, id, valeurs.concours_id);
    }
    await modifier(db, 'quiz', id, { ...valeurs, modifie_le: new Date() });
    if (avant.statut === 'publiee') await pretAPublier(db, id); // un quiz en ligne doit rester correct
  });
  res.status(204).end();
});

// DELETE /admin/quiz/4 → pas s'il est en ligne : on le retire
adminQuiz.delete('/quiz/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT statut FROM quiz WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    if (rows[0].statut === 'publiee') throw new ErreurSaisie("Ce quiz est en ligne : retire-le d'abord (bouton « Retirer »)");
    await db.query('DELETE FROM quiz WHERE id = $1', [id]); // ses lignes quiz_questions partent avec lui
  });
  res.status(204).end();
});

// POST /admin/quiz/4/statut { statut } → même circuit que les QCM
adminQuiz.post('/quiz/:id/statut', async (req, res) => {
  const id = idDe(req);
  const statut = req.body?.statut as StatutContenu;
  if (!STATUTS_CONTENU.includes(statut)) throw new ErreurSaisie(`« Statut » : ${STATUTS_CONTENU.join(', ')}`);
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT type, statut, concours_id FROM quiz WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    const avant = rows[0].statut as StatutContenu;
    if (avant === statut) throw new ErreurSaisie('Il est déjà dans cet état');
    // un test retiré qui revient : il ne doit pas y en avoir un autre pour le même concours entre-temps
    if (avant === 'retiree' && rows[0].type === 'test_niveau') await verifierTestUnique(db, id, rows[0].concours_id);
    if (statut === 'publiee') {
      if (avant === 'brouillon') throw new ErreurSaisie("Envoie-le d'abord en relecture (« À relire ») : chaque contenu est relu avant d'être en ligne");
      await pretAPublier(db, id);
      await db.query(`UPDATE quiz SET statut = 'publiee', publie_par = $2, publie_le = now() WHERE id = $1`, [id, adminDe(res).id]);
    } else {
      await db.query('UPDATE quiz SET statut = $2 WHERE id = $1', [id, statut]);
    }
  });
  res.status(204).end();
});

// ─────────────────────────────────────────────
// Les questions du quiz
// ─────────────────────────────────────────────
/** Réécrit la liste des questions, dans l'ordre donné, et vérifie qu'un quiz en ligne reste correct */
async function ecrireQuestions(db: PoolClient, id: number, ids: number[]) {
  if (ids.length > MAX_QUESTIONS) throw new ErreurSaisie(`${MAX_QUESTIONS} questions au plus par quiz (ici ${ids.length})`);
  const { rows } = await db.query('SELECT id, statut, matiere_id FROM questions WHERE id = ANY($1::int[])', [ids]);
  if (rows.length !== ids.length) throw new ErreurSaisie("Une question choisie n'existe pas (supprimée ?)");
  if (rows.some((r) => r.statut === 'retiree')) throw new ErreurSaisie('Une question choisie est retirée : remets-la en ligne ou choisis-en une autre');
  const { rows: q } = await db.query('SELECT matiere_id FROM quiz WHERE id = $1', [id]);
  if (q[0].matiere_id && rows.some((r) => r.matiere_id !== q[0].matiere_id)) {
    throw new ErreurSaisie("Ce quiz est réservé à une seule matière : une question choisie est d'une autre matière");
  }
  await db.query('DELETE FROM quiz_questions WHERE quiz_id = $1', [id]);
  await db.query(
    'INSERT INTO quiz_questions (quiz_id, question_id, ordre) SELECT $1, q, o FROM unnest($2::int[]) WITH ORDINALITY AS t(q, o)',
    [id, ids]);
  await db.query('UPDATE quiz SET modifie_le = now() WHERE id = $1', [id]);
  const { rows: s } = await db.query('SELECT statut FROM quiz WHERE id = $1', [id]);
  if (s[0].statut === 'publiee') await pretAPublier(db, id);
}

// PUT /admin/quiz/4/questions { question_ids: [12, 7, 30] } → remplace la liste (ajouter, enlever, changer l'ordre)
adminQuiz.put('/quiz/:id/questions', async (req, res) => {
  const id = idDe(req);
  const ids = listeIds(req.body?.question_ids ?? null, 'Questions');
  if (Array.isArray(req.body?.question_ids) && ids.length !== req.body.question_ids.length) {
    throw new ErreurSaisie('Une question est en double dans la liste');
  }
  await transaction(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM quiz WHERE id = $1 FOR UPDATE', [id]);
    if (!rowCount) throw new Introuvable();
    await ecrireQuestions(db, id, ids);
  });
  res.status(204).end();
});

// POST /admin/quiz/4/tirage { repartition: [{ matiere_id, nombre, theme_id? }], difficulte?, seulement_en_ligne? }
// → ajoute à la fin des QCM tirés au hasard, pas déjà dans le quiz, ni retirés. Dit ce qui manque.
adminQuiz.post('/quiz/:id/tirage', async (req, res) => {
  const id = idDe(req);
  const d = (req.body ?? {}) as DemandeTirage;
  const inconnus = Object.keys(d).filter((k) => !['repartition', 'difficulte', 'seulement_en_ligne'].includes(k));
  if (inconnus.length) throw new ErreurSaisie(`Champ inconnu : ${inconnus[0]}`);
  if (!Array.isArray(d.repartition) || !d.repartition.length) throw new ErreurSaisie('Choisis au moins une matière et un nombre de questions');
  const lignes = d.repartition.map((r, i) => {
    const { matiere_id, nombre, theme_id, ...reste } = (r ?? {}) as Record<string, unknown>;
    if (Object.keys(reste).length) throw new ErreurSaisie(`Ligne ${i + 1} : champ inconnu ${Object.keys(reste)[0]}`);
    const m = Number(matiere_id), n = Number(nombre);
    const t = theme_id === undefined || theme_id === null || theme_id === '' ? null : Number(theme_id);
    if (!Number.isInteger(m) || m <= 0) throw new ErreurSaisie(`Ligne ${i + 1} : choisis une matière`);
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUESTIONS) throw new ErreurSaisie(`Ligne ${i + 1} : un nombre de questions entre 1 et ${MAX_QUESTIONS}`);
    if (t !== null && (!Number.isInteger(t) || t <= 0)) throw new ErreurSaisie(`Ligne ${i + 1} : thème invalide`);
    return { matiere: m, nombre: n, theme: t };
  });
  const difficulte = d.difficulte === undefined || d.difficulte === null ? null : Number(d.difficulte);
  if (difficulte !== null && ![1, 2, 3].includes(difficulte)) throw new ErreurSaisie('« Difficulté » : 1, 2 ou 3');
  if (d.seulement_en_ligne !== undefined && typeof d.seulement_en_ligne !== 'boolean') throw new ErreurSaisie('« Seulement en ligne » : oui ou non');

  const resultat = await transaction(async (db) => {
    const { rows } = await db.query('SELECT matiere_id FROM quiz WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    const matiereQuiz = rows[0].matiere_id as number | null;
    const deja = (await db.query('SELECT question_id FROM quiz_questions WHERE quiz_id = $1 ORDER BY ordre', [id])).rows
      .map((r) => r.question_id as number);
    const r: ResultatTirage = { ajoutees: 0, manques: [] };
    const nouvelles: number[] = [];
    for (const l of lignes) {
      const { rows: m } = await db.query('SELECT nom FROM matieres WHERE id = $1', [l.matiere]);
      if (!m[0]) throw new ErreurSaisie("Une matière choisie n'existe pas");
      if (matiereQuiz && l.matiere !== matiereQuiz) throw new ErreurSaisie(`Ce quiz est réservé à une seule matière : « ${m[0].nom} » n'en est pas`);
      if (l.theme) {
        const { rows: t } = await db.query('SELECT matiere_id FROM themes WHERE id = $1', [l.theme]);
        if (!t[0] || t[0].matiere_id !== l.matiere) throw new ErreurSaisie(`Le thème choisi n'appartient pas à « ${m[0].nom} »`);
      }
      const { rows: tirees } = await db.query(
        `SELECT id FROM questions
          WHERE matiere_id = $1 AND ($2::int IS NULL OR theme_id = $2) AND ($3::int IS NULL OR difficulte = $3)
            AND (CASE WHEN $4 THEN statut = 'publiee' ELSE statut <> 'retiree' END)
            AND NOT (id = ANY($5::int[]))
          ORDER BY random() LIMIT $6`,
        [l.matiere, l.theme, difficulte, d.seulement_en_ligne === true, [...deja, ...nouvelles], l.nombre]);
      nouvelles.push(...tirees.map((t) => t.id as number));
      if (tirees.length < l.nombre) r.manques.push({ matiere: m[0].nom, demandees: l.nombre, trouvees: tirees.length });
    }
    if (nouvelles.length) await ecrireQuestions(db, id, [...deja, ...nouvelles]);
    r.ajoutees = nouvelles.length;
    return r;
  });
  res.json(resultat);
});
