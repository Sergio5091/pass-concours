// B3 — Le contenu d'entraînement : QCM (questions), exercices corrigés, sujets de rédaction.
// Monté dans /admin après le garde : toutes ces routes demandent d'être connecté.
//
// Circuit du cahier des charges : un contenu est rédigé (« brouillon »), relu (« à relire »), puis publié (« en ligne »).
//   - on ne publie que depuis « à relire » : chaque contenu passe par la relecture ;
//   - « retiré » = plus visible dans l'application, mais gardé (historique des candidats, épreuves blanches) ;
//   - un contenu en ligne ne se supprime pas : on le retire.
// Les lots écrits à l'avance (20 à 50 contenus) s'importent d'un fichier CSV ; ils arrivent « à relire ».
import { Router, type Request } from 'express';
import type { PoolClient } from 'pg';
import {
  STATUTS_CONTENU, TYPES_REDACTION,
  type FiltreContenu, type ListeContenu, type ResultatImport, type StatutContenu,
} from '@pass-concours/shared';
import { pool } from '../db';
import { adminDe } from './garde';
import { ErreurCsv, lireCsv, normaliser } from './csv';
import { ErreurSaisie, Introuvable, idDe, inserer, lireSaisie, modifier, transaction, type Schema } from './saisie';

export const adminContenu = Router();

const PAR_PAGE = 50;
const MAX_LIGNES_IMPORT = 500;

// ─────────────────────────────────────────────
// Ce qui change d'un type de contenu à l'autre
// ─────────────────────────────────────────────
type Corps = Record<string, unknown>;
interface Genre {
  chemin: 'questions' | 'exercices' | 'sujets';
  table: 'questions' | 'exercices' | 'sujets_redaction';
  nom: string;                       // pour les messages : « Cette question »…
  pronom: 'la' | 'le';               // « retire-la », « retire-le »
  schema: Schema;
  texte: 'enonce' | 'sujet';         // la colonne montrée dans la liste et utilisée pour la recherche
  gratuit: 'gratuite' | 'gratuit';
  extras: string[];                  // champs lus à part (réponses d'un QCM, grille d'un sujet)
  /** Vérifie et convertit les champs à part ; renvoie ce qui va directement dans la table */
  lireExtras?: (corps: Corps, creation: boolean) => Corps;
  /** Écrit ce qui va dans d'autres tables (les réponses d'un QCM) */
  ecrireExtras?: (db: PoolClient, id: number, corps: Corps, creation: boolean) => Promise<void>;
  /** Ce qu'il faut en plus pour être en ligne (ex. un sujet : copie modèle et grille sur 20) */
  pretAPublier?: (db: PoolClient, id: number) => Promise<void>;
  /** Pourquoi on ne peut pas le supprimer (ex. des candidats y ont déjà répondu), ou null */
  utilise?: (db: PoolClient, id: number) => Promise<string | null>;
  detail?: (db: PoolClient, id: number) => Promise<Corps>;
  /** Import CSV : colonnes reconnues (titre normalisé → rôle) et fabrication du corps d'une ligne */
  importer?: { colonnes: string[]; obligatoires: string[]; versCorps: (v: (col: string) => string) => Corps };
}

const COMMUN: Schema = {
  matiere_id: { type: 'entier', libelle: 'Matière', requis: true },
  theme_id: { type: 'entier', libelle: 'Thème' },
  source: { type: 'texte', libelle: 'Source' },
};

// ── Les réponses d'un QCM : 3 ou 4, une seule bonne ──
function lireReponses(v: unknown): { id?: number; texte: string; correcte: boolean }[] {
  if (!Array.isArray(v)) throw new ErreurSaisie('« Réponses » : liste attendue');
  const reponses = v.map((r, i) => {
    if (!r || typeof r !== 'object') throw new ErreurSaisie(`Réponse ${i + 1} : mal formée`);
    const { id, texte, correcte, ...reste } = r as Corps;
    if (Object.keys(reste).length) throw new ErreurSaisie(`Réponse ${i + 1} : champ inconnu ${Object.keys(reste)[0]}`);
    if (typeof texte !== 'string' || !texte.trim()) throw new ErreurSaisie(`Réponse ${i + 1} : le texte est vide`);
    if (typeof correcte !== 'boolean') throw new ErreurSaisie(`Réponse ${i + 1} : « bonne réponse » doit être oui ou non`);
    if (id !== undefined && id !== null && !(Number.isInteger(id) && (id as number) > 0)) throw new ErreurSaisie(`Réponse ${i + 1} : identifiant invalide`);
    return { id: (id ?? undefined) as number | undefined, texte: texte.trim(), correcte };
  });
  if (reponses.length < 3 || reponses.length > 4) throw new ErreurSaisie(`Un QCM a 3 ou 4 réponses (ici ${reponses.length})`);
  const bonnes = reponses.filter((r) => r.correcte).length;
  if (bonnes !== 1) throw new ErreurSaisie(bonnes ? 'Une seule bonne réponse par QCM' : 'Indique la bonne réponse');
  if (new Set(reponses.map((r) => r.texte.toLowerCase())).size !== reponses.length) throw new ErreurSaisie('Deux réponses sont identiques');
  return reponses;
}

async function ecrireReponses(db: PoolClient, questionId: number, corps: Corps, creation: boolean) {
  if (!('reponses' in corps)) {
    if (creation) throw new ErreurSaisie('« Réponses » est obligatoire');
    return;
  }
  const reponses = lireReponses(corps.reponses);
  // On garde les réponses existantes (par leur id) : l'historique des candidats y est rattaché.
  const { rows } = await db.query('SELECT id FROM reponses WHERE question_id = $1', [questionId]);
  const existantes = new Set(rows.map((r) => r.id as number));
  const gardees = reponses.filter((r) => r.id !== undefined).map((r) => r.id as number);
  if (gardees.some((id) => !existantes.has(id))) throw new ErreurSaisie("Une réponse envoyée n'appartient pas à cette question");
  await db.query('DELETE FROM reponses WHERE question_id = $1 AND NOT (id = ANY($2::int[]))', [questionId, gardees]);
  for (const [ordre, r] of reponses.entries()) {
    if (r.id) await db.query('UPDATE reponses SET texte = $2, correcte = $3, ordre = $4 WHERE id = $1', [r.id, r.texte, r.correcte, ordre]);
    else await db.query('INSERT INTO reponses (question_id, texte, correcte, ordre) VALUES ($1, $2, $3, $4)', [questionId, r.texte, r.correcte, ordre]);
  }
}

// ── La grille d'auto-évaluation d'un sujet : des critères notés, 20 points en tout pour être en ligne ──
function lireGrille(v: unknown): { critere: string; points: number }[] {
  if (!Array.isArray(v)) throw new ErreurSaisie('« Grille » : liste de critères attendue');
  if (v.length > 15) throw new ErreurSaisie('« Grille » : 15 critères au plus');
  return v.map((c, i) => {
    const { critere, points, ...reste } = (c ?? {}) as Corps;
    if (Object.keys(reste).length) throw new ErreurSaisie(`Critère ${i + 1} : champ inconnu ${Object.keys(reste)[0]}`);
    if (typeof critere !== 'string' || !critere.trim()) throw new ErreurSaisie(`Critère ${i + 1} : le nom est vide`);
    const p = Number(typeof points === 'string' ? points.replace(',', '.') : points);
    if (!Number.isFinite(p) || p <= 0 || p > 20) throw new ErreurSaisie(`Critère ${i + 1} : des points entre 0 et 20`);
    return { critere: critere.trim(), points: Math.round(p * 100) / 100 };
  });
}

/** Une case à cocher venue d'un tableur : « oui », « x », « 1 »… */
function ouiNon(v: string, libelle: string): boolean | undefined {
  const n = normaliser(v);
  if (!n) return undefined;
  if (['oui', 'o', 'x', '1', 'vrai', 'true', 'yes'].includes(n)) return true;
  if (['non', 'n', '0', 'faux', 'false', 'no'].includes(n)) return false;
  throw new ErreurSaisie(`« ${libelle} » : oui ou non attendu (pas « ${v} »)`);
}
function niveau(v: string): number | undefined {
  const n = normaliser(v);
  if (!n) return undefined;
  const nombre = { '1': 1, '2': 2, '3': 3, facile: 1, moyen: 2, difficile: 3 }[n];
  if (!nombre) throw new ErreurSaisie(`« Difficulté » : 1, 2, 3 (ou facile, moyen, difficile), pas « ${v} »`);
  return nombre;
}
const vide = (s: string) => (s.trim() === '' ? undefined : s);

const GENRES: Genre[] = [
  {
    chemin: 'questions', table: 'questions', nom: 'Cette question', pronom: 'la', texte: 'enonce', gratuit: 'gratuite',
    schema: {
      ...COMMUN,
      enonce: { type: 'texte', libelle: 'Question', requis: true },
      explication: { type: 'texte', libelle: 'Explication', requis: true },
      difficulte: { type: 'entier', libelle: 'Difficulté', nonNul: true, min: 1, max: 3 },
      gratuite: { type: 'bool', libelle: 'Gratuite' },
    },
    extras: ['reponses'],
    lireExtras: (corps, creation) => {
      if ('reponses' in corps) lireReponses(corps.reponses); // vérifiées avant toute écriture
      else if (creation) throw new ErreurSaisie('« Réponses » est obligatoire');
      return {};
    },
    ecrireExtras: ecrireReponses,
    utilise: async (db, id) => {
      const { rows } = await db.query(
        `SELECT (SELECT count(*) FROM tentatives WHERE question_id = $1)::int AS reponses,
                (SELECT count(*) FROM concours_blanc_questions WHERE question_id = $1)::int AS blancs,
                (SELECT string_agg(q.titre, ', ' ORDER BY q.titre) FROM quiz_questions qq JOIN quiz q ON q.id = qq.quiz_id
                  WHERE qq.question_id = $1) AS quiz`, [id]);
      if (rows[0].reponses) return `des candidats y ont déjà répondu (${rows[0].reponses} fois) : retire-la plutôt`;
      if (rows[0].blancs) return 'elle sert dans une épreuve blanche : retire-la plutôt';
      if (rows[0].quiz) return `elle sert dans un quiz ou un test de niveau (${rows[0].quiz}) : enlève-la du quiz d'abord`;
      return null;
    },
    detail: async (db, id) => {
      const [reponses, signalements] = await Promise.all([
        db.query('SELECT id, texte, correcte FROM reponses WHERE question_id = $1 ORDER BY ordre, id', [id]),
        db.query('SELECT id, message, cree_le FROM signalements WHERE question_id = $1 AND NOT traite ORDER BY cree_le', [id]),
      ]);
      return { reponses: reponses.rows, signalements: signalements.rows };
    },
    importer: {
      colonnes: ['matiere', 'theme', 'question', 'reponse_1', 'reponse_2', 'reponse_3', 'reponse_4', 'bonne_reponse', 'explication', 'source', 'difficulte', 'gratuite'],
      obligatoires: ['matiere', 'question', 'reponse_1', 'reponse_2', 'reponse_3', 'bonne_reponse', 'explication'],
      versCorps: (v) => {
        const textes = [v('reponse_1'), v('reponse_2'), v('reponse_3'), v('reponse_4')];
        const b = normaliser(v('bonne_reponse'));
        const bonne = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 }[b];
        if (bonne === undefined) throw new ErreurSaisie(`« Bonne réponse » : 1, 2, 3 ou 4 (ou A, B, C, D), pas « ${v('bonne_reponse')} »`);
        if (!textes[bonne]?.trim()) throw new ErreurSaisie(`« Bonne réponse » : la réponse ${bonne + 1} est vide`);
        // une 4e réponse vide = un QCM à 3 réponses ; une réponse vide au milieu reste une erreur
        const reponses = textes.map((texte, i) => ({ texte, correcte: i === bonne })).filter((r, i) => i < 3 || r.texte.trim());
        return {
          enonce: v('question'), explication: v('explication'), source: vide(v('source')),
          difficulte: niveau(v('difficulte')), gratuite: ouiNon(v('gratuite'), 'Gratuite'), reponses,
        };
      },
    },
  },
  {
    chemin: 'exercices', table: 'exercices', nom: 'Cet exercice', pronom: 'le', texte: 'enonce', gratuit: 'gratuit',
    schema: {
      ...COMMUN,
      enonce: { type: 'texte', libelle: 'Énoncé', requis: true },
      correction: { type: 'texte', libelle: 'Correction pas à pas', requis: true },
      resultat: { type: 'texte', libelle: 'Résultat final' },
      difficulte: { type: 'entier', libelle: 'Difficulté', nonNul: true, min: 1, max: 3 },
      gratuit: { type: 'bool', libelle: 'Gratuit' },
    },
    extras: [],
    importer: {
      colonnes: ['matiere', 'theme', 'enonce', 'correction', 'resultat', 'source', 'difficulte', 'gratuit'],
      obligatoires: ['matiere', 'enonce', 'correction'],
      versCorps: (v) => ({
        enonce: v('enonce'), correction: v('correction'), resultat: vide(v('resultat')), source: vide(v('source')),
        difficulte: niveau(v('difficulte')), gratuit: ouiNon(v('gratuit'), 'Gratuit'),
      }),
    },
  },
  {
    chemin: 'sujets', table: 'sujets_redaction', nom: 'Ce sujet', pronom: 'le', texte: 'sujet', gratuit: 'gratuit',
    schema: {
      ...COMMUN,
      type: { type: TYPES_REDACTION, libelle: 'Type', requis: true },
      sujet: { type: 'texte', libelle: 'Sujet', requis: true },
      plan_corrige: { type: 'texte', libelle: 'Plan corrigé', requis: true },
      copie_modele: { type: 'texte', libelle: 'Copie modèle' },
      duree_minutes: { type: 'entier', libelle: 'Durée conseillée (minutes)', min: 10, max: 600 },
      gratuit: { type: 'bool', libelle: 'Gratuit' },
    },
    extras: ['grille_criteres'],
    lireExtras: (corps) => ('grille_criteres' in corps ? { grille_criteres: JSON.stringify(lireGrille(corps.grille_criteres)) } : {}),
    pretAPublier: async (db, id) => {
      const { rows } = await db.query('SELECT copie_modele, grille_criteres FROM sujets_redaction WHERE id = $1', [id]);
      const s = rows[0];
      if (!s.copie_modele?.trim()) throw new ErreurSaisie('Pour être en ligne, un sujet a besoin de sa copie modèle');
      const grille = s.grille_criteres as { points: number }[];
      const total = grille.reduce((t, c) => t + Number(c.points), 0);
      if (grille.length < 2 || Math.abs(total - 20) > 0.001) {
        throw new ErreurSaisie(`Pour être en ligne, la grille doit avoir au moins 2 critères et faire 20 points (ici ${grille.length} critère(s), ${total} points)`);
      }
    },
  },
];

// ─────────────────────────────────────────────
// Les routes, les mêmes pour chaque type
// ─────────────────────────────────────────────
/** Le thème doit appartenir à la matière (on ne range pas un QCM de maths dans un thème d'histoire). */
async function verifierTheme(db: PoolClient, matiereId: number, themeId: unknown) {
  if (themeId === null || themeId === undefined) return;
  const { rows } = await db.query('SELECT matiere_id FROM themes WHERE id = $1', [themeId]);
  if (!rows[0]) throw new ErreurSaisie("Le thème choisi n'existe pas");
  if (rows[0].matiere_id !== matiereId) throw new ErreurSaisie("Le thème choisi n'appartient pas à cette matière");
}

function lireContenu(g: Genre, corps: unknown, creation: boolean): Corps {
  const valeurs = lireSaisie(corps, g.schema, creation, g.extras);
  return { ...valeurs, ...(g.lireExtras?.(corps as Corps, creation) ?? {}) };
}

/** Crée un contenu (formulaire ou ligne d'import) et renvoie son id */
async function creerContenu(db: PoolClient, g: Genre, corps: Corps, valeurs: Corps, auteur: number, statut: StatutContenu) {
  await verifierTheme(db, valeurs.matiere_id as number, valeurs.theme_id);
  const id = await inserer(db, g.table, { ...valeurs, statut, cree_par: auteur });
  await g.ecrireExtras?.(db, id, corps, true);
  return id;
}

function filtres(req: Request) {
  const statut = String(req.query.statut ?? 'toutes') as FiltreContenu;
  if (!['toutes', 'signalees', ...STATUTS_CONTENU].includes(statut)) throw new ErreurSaisie('Filtre inconnu');
  const entier = (v: unknown) => {
    if (v === undefined || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n <= 0) throw new ErreurSaisie('Filtre invalide');
    return n;
  };
  const q = String(req.query.q ?? '').trim();
  return {
    statut,
    matiere: entier(req.query.matiere_id),
    theme: entier(req.query.theme_id),
    // les caractères % et _ cherchés tels quels
    motif: q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null,
    page: entier(req.query.page) ?? 1,
  };
}

for (const g of GENRES) {
  const base = `/${g.chemin}`;
  const signalements = g.table === 'questions'
    ? '(SELECT count(*) FROM signalements s WHERE s.question_id = t.id AND NOT s.traite)::int'
    : '0';

  // GET /admin/questions?statut=a_relire&matiere_id=2&q=douane&page=1 → une page de la liste, et le nombre par état
  adminContenu.get(base, async (req, res) => {
    const f = filtres(req);
    const choisis = `WITH choisis AS (
        SELECT t.*, ${signalements} AS signalements FROM ${g.table} t
         WHERE ($1::int IS NULL OR t.matiere_id = $1) AND ($2::int IS NULL OR t.theme_id = $2)
           AND ($3::text IS NULL OR t.${g.texte} ILIKE $3))`;
    const parametres = [f.matiere, f.theme, f.motif];
    const [comptes, elements] = await Promise.all([
      pool.query(`${choisis}
        SELECT count(*)::int AS toutes, (count(*) FILTER (WHERE signalements > 0))::int AS signalees,
               ${STATUTS_CONTENU.map((s) => `(count(*) FILTER (WHERE statut = '${s}'))::int AS ${s}`).join(', ')}
          FROM choisis`, parametres),
      pool.query(`${choisis}
        SELECT c.id, c.matiere_id, m.nom AS matiere, c.theme_id, th.nom AS theme, left(c.${g.texte}, 160) AS extrait,
               c.statut, ${g.table === 'sujets_redaction' ? 'NULL::int' : 'c.difficulte'} AS difficulte,
               ${g.table === 'sujets_redaction' ? 'c.type' : 'NULL'} AS type, c.${g.gratuit} AS gratuit,
               c.signalements, c.modifie_le
          FROM choisis c JOIN matieres m ON m.id = c.matiere_id LEFT JOIN themes th ON th.id = c.theme_id
         WHERE ($4::text = 'toutes' OR ($4 = 'signalees' AND c.signalements > 0) OR c.statut::text = $4)
         ORDER BY c.modifie_le DESC, c.id DESC
         LIMIT ${PAR_PAGE} OFFSET $5`, [...parametres, f.statut, (f.page - 1) * PAR_PAGE]),
    ]);
    const compte = comptes.rows[0];
    const reponse: ListeContenu = { elements: elements.rows, total: compte[f.statut], compte };
    res.json(reponse);
  });

  // GET /admin/questions/12 → tout le contenu, pour le modifier
  adminContenu.get(`${base}/:id`, async (req, res) => {
    const id = idDe(req);
    const db = await pool.connect();
    try {
      const { rows } = await db.query(
        `SELECT t.*, ca.nom AS cree_par_nom, pa.nom AS publie_par_nom
           FROM ${g.table} t LEFT JOIN admins ca ON ca.id = t.cree_par LEFT JOIN admins pa ON pa.id = t.publie_par
          WHERE t.id = $1`, [id]);
      if (!rows[0]) throw new Introuvable();
      res.json({ ...rows[0], ...(await g.detail?.(db, id)) });
    } finally {
      db.release();
    }
  });

  // POST /admin/questions → nouveau contenu, en brouillon
  adminContenu.post(base, async (req, res) => {
    const valeurs = lireContenu(g, req.body, true);
    const id = await transaction((db) => creerContenu(db, g, req.body, valeurs, adminDe(res).id, 'brouillon'));
    res.status(201).json({ id });
  });

  // PATCH /admin/questions/12 → modifie les champs envoyés (l'état ne change pas : voir /statut)
  adminContenu.patch(`${base}/:id`, async (req, res) => {
    const id = idDe(req);
    const valeurs = lireContenu(g, req.body, false);
    await transaction(async (db) => {
      const { rows } = await db.query(`SELECT matiere_id, theme_id, statut FROM ${g.table} WHERE id = $1 FOR UPDATE`, [id]);
      const avant = rows[0];
      if (!avant) throw new Introuvable();
      const matiere = (valeurs.matiere_id ?? avant.matiere_id) as number;
      // changement de matière sans thème choisi : l'ancien thème (d'une autre matière) est enlevé
      if (matiere !== avant.matiere_id && !('theme_id' in valeurs)) valeurs.theme_id = null;
      await verifierTheme(db, matiere, 'theme_id' in valeurs ? valeurs.theme_id : avant.theme_id);
      await modifier(db, g.table, id, { ...valeurs, modifie_le: new Date() });
      await g.ecrireExtras?.(db, id, req.body, false);
      // un contenu en ligne doit le rester correctement (ex. on n'enlève pas la copie modèle d'un sujet publié)
      if (avant.statut === 'publiee') await g.pretAPublier?.(db, id);
    });
    res.status(204).end();
  });

  // POST /admin/questions/12/statut { statut } → brouillon, à relire, en ligne, retiré
  adminContenu.post(`${base}/:id/statut`, async (req, res) => {
    const id = idDe(req);
    const statut = req.body?.statut as StatutContenu;
    if (!STATUTS_CONTENU.includes(statut)) throw new ErreurSaisie(`« Statut » : ${STATUTS_CONTENU.join(', ')}`);
    await transaction(async (db) => {
      const { rows } = await db.query(`SELECT statut FROM ${g.table} WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0]) throw new Introuvable();
      const avant = rows[0].statut as StatutContenu;
      if (avant === statut) throw new ErreurSaisie('Il est déjà dans cet état');
      if (statut === 'publiee') {
        if (avant === 'brouillon') {
          throw new ErreurSaisie(`Envoie-${g.pronom} d'abord en relecture (« À relire ») : chaque contenu est relu avant d'être en ligne`);
        }
        await g.pretAPublier?.(db, id);
        await db.query(`UPDATE ${g.table} SET statut = 'publiee', publie_par = $2, publie_le = now() WHERE id = $1`, [id, adminDe(res).id]);
      } else {
        await db.query(`UPDATE ${g.table} SET statut = $2 WHERE id = $1`, [id, statut]);
      }
    });
    res.status(204).end();
  });

  // DELETE /admin/questions/12 → pas s'il est en ligne (on le retire), ni s'il a déjà servi
  adminContenu.delete(`${base}/:id`, async (req, res) => {
    const id = idDe(req);
    await transaction(async (db) => {
      const { rows } = await db.query(`SELECT statut FROM ${g.table} WHERE id = $1 FOR UPDATE`, [id]);
      if (!rows[0]) throw new Introuvable();
      if (rows[0].statut === 'publiee') throw new ErreurSaisie(`${g.nom} est en ligne : retire-${g.pronom} d'abord (bouton « Retirer »)`);
      const raison = await g.utilise?.(db, id);
      if (raison) throw new ErreurSaisie(`Suppression impossible : ${raison}`);
      await db.query(`DELETE FROM ${g.table} WHERE id = $1`, [id]);
    });
    res.status(204).end();
  });

  // POST /admin/questions/import { csv, essai } → vérifie tout le fichier ; si essai = false et aucune erreur,
  // importe toutes les lignes (« à relire »), sinon rien. Les thèmes inconnus sont créés.
  const imp = g.importer;
  if (imp) {
    adminContenu.post(`${base}/import`, async (req, res) => {
      const { csv, essai } = req.body ?? {};
      if (typeof csv !== 'string' || !csv.trim()) throw new ErreurSaisie('Fichier vide');
      if (typeof essai !== 'boolean') throw new ErreurSaisie('« essai » : oui ou non attendu');
      const resultat = await importer(g, imp, csv, essai, adminDe(res).id);
      res.json(resultat);
    });
  }
}

async function importer(g: Genre, imp: NonNullable<Genre['importer']>, csv: string, essai: boolean, auteur: number): Promise<ResultatImport> {
  let lignes;
  try {
    lignes = lireCsv(csv);
  } catch (e) {
    if (e instanceof ErreurCsv) throw new ErreurSaisie(e.message);
    throw e;
  }
  const [entete, ...contenu] = lignes;
  if (!entete) throw new ErreurSaisie('Fichier vide');
  const titres = entete.cellules.map(normaliser);
  const inconnues = titres.filter((t) => t && !imp.colonnes.includes(t));
  if (inconnues.length) throw new ErreurSaisie(`Colonnes inconnues : ${inconnues.join(', ')}. Colonnes possibles : ${imp.colonnes.join(', ')}`);
  const manquantes = imp.obligatoires.filter((c) => !titres.includes(c));
  if (manquantes.length) throw new ErreurSaisie(`Colonnes manquantes : ${manquantes.join(', ')}`);
  if (!contenu.length) throw new ErreurSaisie('Aucune ligne de contenu sous les titres');
  if (contenu.length > MAX_LIGNES_IMPORT) throw new ErreurSaisie(`${contenu.length} lignes : ${MAX_LIGNES_IMPORT} au plus par fichier`);

  const matieres = (await pool.query('SELECT id, nom, slug FROM matieres')).rows;
  const themes = (await pool.query('SELECT id, matiere_id, nom FROM themes')).rows;
  const matiereDe = new Map<string, { id: number; nom: string }>();
  for (const m of matieres) { matiereDe.set(normaliser(m.nom), m); matiereDe.set(normaliser(m.slug), m); }
  const themeDe = new Map(themes.map((t) => [`${t.matiere_id}|${normaliser(t.nom)}`, t.id as number]));
  // pour repérer un contenu déjà dans la base (ex. le même fichier importé deux fois)
  const deja = new Map((await pool.query(`SELECT id, matiere_id, ${g.texte} AS texte FROM ${g.table}`)).rows
    .map((r) => [`${r.matiere_id}|${normaliser(r.texte)}`, r.id as number]));

  const resultat: ResultatImport = { lignes: contenu.length, importes: 0, erreurs: [], themes_crees: [] };
  const aCreer = new Map<string, { matiere_id: number; nom: string }>(); // thèmes à créer
  const prets: { corps: Corps; valeurs: Corps; theme?: string }[] = [];
  const dansLeFichier = new Map<string, number>();

  for (const { ligne, cellules } of contenu) {
    try {
      const v = (col: string) => {
        const i = titres.indexOf(col);
        return i < 0 ? '' : (cellules[i] ?? '').trim();
      };
      if (cellules.length > titres.length && cellules.slice(titres.length).some((c) => c.trim())) {
        throw new ErreurSaisie('plus de cases que de titres de colonnes (un « ; » ou une « , » dans un texte sans guillemets ?)');
      }
      const m = matiereDe.get(normaliser(v('matiere')));
      if (!m) throw new ErreurSaisie(v('matiere') ? `matière inconnue « ${v('matiere')} » (voir la page Matières)` : 'matière vide');
      const corps: Corps = { ...imp.versCorps(v), matiere_id: m.id };
      for (const k of Object.keys(corps)) if (corps[k] === undefined) delete corps[k];

      let cleTheme: string | undefined;
      if (v('theme')) {
        cleTheme = `${m.id}|${normaliser(v('theme'))}`;
        const existant = themeDe.get(cleTheme);
        if (existant) corps.theme_id = existant;
        else if (!aCreer.has(cleTheme)) aCreer.set(cleTheme, { matiere_id: m.id, nom: v('theme') });
      }
      const valeurs = lireContenu(g, corps, true);

      const cle = `${m.id}|${normaliser(String(valeurs[g.texte]))}`;
      if (deja.has(cle)) throw new ErreurSaisie(`déjà dans la base (n° ${deja.get(cle)})`);
      if (dansLeFichier.has(cle)) throw new ErreurSaisie(`en double avec la ligne ${dansLeFichier.get(cle)}`);
      dansLeFichier.set(cle, ligne);
      prets.push({ corps, valeurs, theme: cleTheme && !themeDe.has(cleTheme) ? cleTheme : undefined });
    } catch (e) {
      if (!(e instanceof ErreurSaisie)) throw e;
      resultat.erreurs.push({ ligne, message: e.message });
    }
  }
  const nomMatiere = new Map(matieres.map((m) => [m.id as number, m.nom as string]));
  resultat.themes_crees = [...aCreer.values()].map((t) => `${nomMatiere.get(t.matiere_id)} › ${t.nom}`);
  if (essai || resultat.erreurs.length) return resultat;

  // Tout ou rien : une seule transaction
  await transaction(async (db) => {
    const nouveaux = new Map<string, number>();
    for (const [cle, t] of aCreer) {
      const { rows } = await db.query(
        `INSERT INTO themes (matiere_id, nom, ordre)
         VALUES ($1, $2, (SELECT COALESCE(MAX(ordre), 0) + 1 FROM themes WHERE matiere_id = $1)) RETURNING id`, [t.matiere_id, t.nom]);
      nouveaux.set(cle, rows[0].id);
    }
    for (const p of prets) {
      if (p.theme) { p.valeurs.theme_id = nouveaux.get(p.theme); p.corps.theme_id = p.valeurs.theme_id; }
      await creerContenu(db, g, p.corps, p.valeurs, auteur, 'a_relire');
    }
  });
  resultat.importes = prets.length;
  return resultat;
}
