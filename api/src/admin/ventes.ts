// B5 et B6 du cahier des charges — Paiements et pass, candidats, codes promo.
// Monté dans /admin après le garde. Tout ce qui touche à l'argent est réservé aux administrateurs ;
// un rédacteur ne voit pas ces pages.
//
// Règles :
//   - un pass n'est activé qu'après un paiement confirmé par le prestataire (webhook, plus tard) ;
//   - en cas de problème (le candidat a payé, le webhook n'est pas arrivé), un administrateur peut confirmer le
//     paiement à la main, avec une note qui dit comment il l'a vérifié (ex. « vu sur le tableau de bord FedaPay ») ;
//   - un pass offert (sans paiement) demande un motif ; on garde qui l'a activé.
import { Router } from 'express';
import type { PoolClient } from 'pg';
import {
  CONCOURS_PAR_PASS, STATUTS_PAIEMENT, TYPES_PASS,
  type CandidatAdmin, type CodePromoAdmin, type ListePaiements, type StatutPaiement, type TypePass,
} from '@pass-concours/shared';
import { pool } from '../db';
import { adminDe, exigerRole } from './garde';
import { ErreurSaisie, Introuvable, idDe, inserer, lireSaisie, listeIds, modifier, transaction, type Schema } from './saisie';

export const adminVentes = Router();
adminVentes.use(['/paiements', '/candidats', '/pass', '/codes-promo'], exigerRole('admin'));

const PAR_PAGE = 50;

const SELECT_PAIEMENT = `
  SELECT p.id, p.candidat_id, c.telephone, c.nom AS candidat_nom, p.montant, p.operateur, p.prestataire, p.reference_externe,
         p.statut, cp.code AS code_promo, p.cree_le, p.confirme_le, a.nom AS confirme_par_nom, p.note_admin,
         (SELECT id FROM pass WHERE paiement_id = p.id) AS pass_id
    FROM paiements p JOIN candidats c ON c.id = p.candidat_id
    LEFT JOIN codes_promo cp ON cp.id = p.code_promo_id LEFT JOIN admins a ON a.id = p.confirme_par`;

/** « 01 97 12 34 56 » ou « +229… » → les chiffres seulement, pour chercher un numéro tapé n'importe comment */
const chiffres = (s: string) => s.replace(/\D/g, '');

// ─────────────────────────────────────────────
// Paiements
// ─────────────────────────────────────────────
// GET /admin/paiements?statut=en_attente&q=97123456&page=1 → les paiements, les plus récents d'abord
adminVentes.get('/paiements', async (req, res) => {
  const statut = String(req.query.statut ?? 'tous');
  if (statut !== 'tous' && !STATUTS_PAIEMENT.includes(statut as StatutPaiement)) throw new ErreurSaisie('Filtre inconnu');
  const q = String(req.query.q ?? '').trim();
  const page = Math.max(1, Number(req.query.page) || 1);
  // recherche : la référence du prestataire, ou les chiffres du numéro de téléphone
  const filtre = `($1::text IS NULL OR p.reference_externe ILIKE $1 OR ($2::text <> '' AND regexp_replace(c.telephone, '\\D', '', 'g') LIKE $2))`;
  const params = [q ? `%${q.replace(/[\\%_]/g, '\\$&')}%` : null, chiffres(q) ? `%${chiffres(q)}%` : ''];
  const [comptes, elements] = await Promise.all([
    pool.query(`SELECT count(*)::int AS tous, ${STATUTS_PAIEMENT.map((s) => `(count(*) FILTER (WHERE p.statut = '${s}'))::int AS ${s}`).join(', ')}
                  FROM paiements p JOIN candidats c ON c.id = p.candidat_id WHERE ${filtre}`, params),
    pool.query(`${SELECT_PAIEMENT} WHERE ${filtre} AND ($3 = 'tous' OR p.statut::text = $3)
                 ORDER BY p.cree_le DESC, p.id DESC LIMIT ${PAR_PAGE} OFFSET $4`, [...params, statut, (page - 1) * PAR_PAGE]),
  ]);
  const reponse: ListePaiements = { elements: elements.rows, total: comptes.rows[0][statut], compte: comptes.rows[0] };
  res.json(reponse);
});

/** Lit et vérifie un pass à créer : type, concours (1 ou 3 au plus), date de fin */
async function lirePass(db: PoolClient, corps: Record<string, unknown>) {
  const type = corps.type as TypePass;
  if (!TYPES_PASS.includes(type)) throw new ErreurSaisie(`« Type de pass » : ${TYPES_PASS.join(', ')}`);
  const concours = listeIds(corps.concours_ids, 'Concours');
  const max = CONCOURS_PAR_PASS[type];
  if (!concours.length || concours.length > max) {
    throw new ErreurSaisie(type === 'un_concours' ? 'Un pass 1 concours couvre exactement 1 concours' : 'Un pass 3 concours couvre de 1 à 3 concours');
  }
  const { rows } = await db.query('SELECT count(*)::int AS n FROM concours WHERE id = ANY($1::int[])', [concours]);
  if (rows[0].n !== concours.length) throw new ErreurSaisie("Un concours choisi n'existe pas");
  const fin = String(corps.expire_le ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fin) || Number.isNaN(new Date(`${fin}T00:00:00Z`).getTime())) {
    throw new ErreurSaisie('« Fin du pass » : date attendue (AAAA-MM-JJ)');
  }
  if (new Date(`${fin}T23:59:59Z`) <= new Date()) throw new ErreurSaisie('« Fin du pass » : la date doit être dans le futur');
  return { type, concours, fin };
}

async function creerPass(db: PoolClient, candidatId: number, p: Awaited<ReturnType<typeof lirePass>>, extra: Record<string, unknown>) {
  // le pass dure jusqu'à la fin du jour choisi
  const id = await inserer(db, 'pass', { candidat_id: candidatId, type: p.type, expire_le: `${p.fin}T23:59:59Z`, ...extra });
  await db.query('INSERT INTO pass_concours (pass_id, concours_id) SELECT $1, unnest($2::int[])', [id, p.concours]);
  return id;
}

const texteObligatoire = (v: unknown, libelle: string) => {
  if (typeof v !== 'string' || v.trim().length < 5) throw new ErreurSaisie(`« ${libelle} » est obligatoire (5 caractères au moins)`);
  return v.trim();
};
const champsPermis = (corps: unknown, permis: string[]) => {
  const c = (corps ?? {}) as Record<string, unknown>;
  const inconnu = Object.keys(c).find((k) => !permis.includes(k));
  if (inconnu) throw new ErreurSaisie(`Champ inconnu : ${inconnu}`);
  return c;
};

// POST /admin/paiements/12/confirmer { note, type, concours_ids, expire_le }
// → le candidat a payé mais la confirmation du prestataire n'est pas arrivée : on confirme à la main et on active son pass
adminVentes.post('/paiements/:id/confirmer', async (req, res) => {
  const id = idDe(req);
  const corps = champsPermis(req.body, ['note', 'type', 'concours_ids', 'expire_le']);
  const note = texteObligatoire(corps.note, 'Comment tu as vérifié le paiement');
  const passId = await transaction(async (db) => {
    const { rows } = await db.query('SELECT candidat_id, statut FROM paiements WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    if (!['en_attente', 'echoue'].includes(rows[0].statut)) throw new ErreurSaisie('Seul un paiement en attente ou échoué se confirme à la main');
    const deja = await db.query('SELECT 1 FROM pass WHERE paiement_id = $1', [id]);
    if (deja.rowCount) throw new ErreurSaisie('Ce paiement a déjà un pass');
    const p = await lirePass(db, corps);
    await db.query(`UPDATE paiements SET statut = 'reussi', confirme_le = now(), confirme_par = $2, note_admin = $3 WHERE id = $1`,
      [id, adminDe(res).id, note]);
    return creerPass(db, rows[0].candidat_id, p, { paiement_id: id, active_par: adminDe(res).id, motif: `Paiement confirmé à la main : ${note}` });
  });
  res.status(201).json({ pass_id: passId });
});

// POST /admin/paiements/12/rembourse { note } → le candidat a été remboursé (chez le prestataire) : son pass s'arrête
adminVentes.post('/paiements/:id/rembourse', async (req, res) => {
  const id = idDe(req);
  const note = texteObligatoire(champsPermis(req.body, ['note']).note, 'Note sur le remboursement');
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT statut FROM paiements WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    if (rows[0].statut !== 'reussi') throw new ErreurSaisie('Seul un paiement réussi peut être marqué remboursé');
    await db.query(`UPDATE paiements SET statut = 'rembourse', note_admin = $2, confirme_par = $3 WHERE id = $1`, [id, note, adminDe(res).id]);
    await db.query('UPDATE pass SET expire_le = LEAST(expire_le, now()) WHERE paiement_id = $1', [id]);
  });
  res.status(204).end();
});

// ─────────────────────────────────────────────
// Candidats et pass
// ─────────────────────────────────────────────
async function ficheCandidats(ids: number[]): Promise<CandidatAdmin[]> {
  if (!ids.length) return [];
  const [candidats, pass, paiements] = await Promise.all([
    pool.query(`SELECT c.id, c.telephone, c.nom, c.pays, c.cree_le,
                       COALESCE((SELECT array_agg(co.nom ORDER BY co.nom) FROM candidat_concours cc JOIN concours co ON co.id = cc.concours_id
                                  WHERE cc.candidat_id = c.id), '{}') AS concours_suivis
                  FROM candidats c WHERE c.id = ANY($1::int[]) ORDER BY c.cree_le DESC`, [ids]),
    pool.query(`SELECT p.id, p.candidat_id, p.type, p.expire_le, p.cree_le, p.paiement_id, a.nom AS active_par_nom, p.motif,
                       (p.expire_le > now()) AS actif,
                       COALESCE((SELECT json_agg(json_build_object('id', co.id, 'nom', co.nom) ORDER BY co.nom)
                                   FROM pass_concours pc JOIN concours co ON co.id = pc.concours_id WHERE pc.pass_id = p.id), '[]') AS concours
                  FROM pass p LEFT JOIN admins a ON a.id = p.active_par
                 WHERE p.candidat_id = ANY($1::int[]) ORDER BY p.cree_le DESC`, [ids]),
    pool.query(`${SELECT_PAIEMENT} WHERE p.candidat_id = ANY($1::int[]) ORDER BY p.cree_le DESC`, [ids]),
  ]);
  return candidats.rows.map((c) => ({
    ...c,
    pass: pass.rows.filter((p) => p.candidat_id === c.id).map(({ candidat_id, ...p }) => p),
    paiements: paiements.rows.filter((p) => p.candidat_id === c.id),
  }));
}

// GET /admin/candidats?q=97123456 → les candidats dont le numéro contient ces chiffres (ou dont le nom correspond)
adminVentes.get('/candidats', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 3) throw new ErreurSaisie('Tape au moins 3 caractères du numéro ou du nom');
  const { rows } = await pool.query(
    `SELECT id FROM candidats
      WHERE ($1 <> '' AND regexp_replace(telephone, '\\D', '', 'g') LIKE $1) OR nom ILIKE $2
      ORDER BY cree_le DESC LIMIT 20`,
    [chiffres(q).length >= 3 ? `%${chiffres(q)}%` : '', `%${q.replace(/[\\%_]/g, '\\$&')}%`]);
  res.json(await ficheCandidats(rows.map((r) => r.id)));
});

// GET /admin/candidats/5 → un candidat, ses pass et ses paiements
adminVentes.get('/candidats/:id', async (req, res) => {
  const [c] = await ficheCandidats([idDe(req)]);
  if (!c) throw new Introuvable();
  res.json(c);
});

// POST /admin/candidats/5/pass { type, concours_ids, expire_le, motif } → pass offert, sans paiement (motif obligatoire)
adminVentes.post('/candidats/:id/pass', async (req, res) => {
  const candidatId = idDe(req);
  const corps = champsPermis(req.body, ['type', 'concours_ids', 'expire_le', 'motif']);
  const motif = texteObligatoire(corps.motif, 'Motif');
  const id = await transaction(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM candidats WHERE id = $1', [candidatId]);
    if (!rowCount) throw new Introuvable();
    const p = await lirePass(db, corps);
    return creerPass(db, candidatId, p, { active_par: adminDe(res).id, motif });
  });
  res.status(201).json({ id });
});

// PATCH /admin/pass/8 { expire_le, motif } → prolonger (ou arrêter) un pass, ex. le concours a été reporté
adminVentes.patch('/pass/:id', async (req, res) => {
  const id = idDe(req);
  const corps = champsPermis(req.body, ['expire_le', 'motif']);
  const motif = texteObligatoire(corps.motif, 'Motif');
  const fin = String(corps.expire_le ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fin) || Number.isNaN(new Date(`${fin}T00:00:00Z`).getTime())) {
    throw new ErreurSaisie('« Fin du pass » : date attendue (AAAA-MM-JJ)');
  }
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT motif FROM pass WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    const historique = [rows[0].motif, `${new Date().toISOString().slice(0, 10)}, ${adminDe(res).nom} : fin au ${fin} (${motif})`]
      .filter(Boolean).join(' · ');
    await db.query(`UPDATE pass SET expire_le = ($2::date + time '23:59:59') AT TIME ZONE 'UTC', motif = $3 WHERE id = $1`, [id, fin, historique]);
  });
  res.status(204).end();
});

// ─────────────────────────────────────────────
// Codes promo
// ─────────────────────────────────────────────
const CODE: Schema = {
  code: { type: 'texte', libelle: 'Code', requis: true },
  reduction_pourcent: { type: 'entier', libelle: 'Réduction en %', min: 1, max: 100 },
  reduction_fcfa: { type: 'entier', libelle: 'Réduction en FCFA', min: 1, max: 1_000_000 },
  concours_id: { type: 'entier', libelle: 'Concours' },
  utilisations_max: { type: 'entier', libelle: "Nombre maximal d'utilisations", min: 1 },
  valable_jusqu_au: { type: 'date', libelle: "Valable jusqu'au" },
  actif: { type: 'bool', libelle: 'Actif' },
};

function verifierCode(v: Record<string, unknown>) {
  if ('code' in v) {
    const code = String(v.code).toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) throw new ErreurSaisie('« Code » : 3 à 20 lettres, chiffres, - ou _ (ex. RENTREE26)');
    v.code = code;
  }
  // « valable jusqu'au 31 janvier » = jusqu'à la fin de ce jour
  if (typeof v.valable_jusqu_au === 'string') v.valable_jusqu_au = `${v.valable_jusqu_au}T23:59:59Z`;
}

async function verifierReduction(db: PoolClient, id: number) {
  const { rows } = await db.query('SELECT reduction_pourcent, reduction_fcfa, concours_id FROM codes_promo WHERE id = $1', [id]);
  const c = rows[0];
  if ((c.reduction_pourcent === null) === (c.reduction_fcfa === null)) {
    throw new ErreurSaisie('Choisis une seule réduction : en % ou en FCFA');
  }
  if (c.concours_id !== null) {
    const { rowCount } = await db.query('SELECT 1 FROM concours WHERE id = $1', [c.concours_id]);
    if (!rowCount) throw new ErreurSaisie("Le concours choisi n'existe pas");
  }
}

// GET /admin/codes-promo → tous les codes, avec ce qu'ils ont rapporté
adminVentes.get('/codes-promo', async (_req, res) => {
  const { rows } = await pool.query<CodePromoAdmin>(
    `SELECT cp.id, cp.code, cp.reduction_pourcent, cp.reduction_fcfa, cp.concours_id, co.nom AS concours,
            cp.utilisations_max, cp.utilisations, cp.valable_jusqu_au, cp.actif, cp.cree_le,
            (SELECT count(*) FROM paiements p WHERE p.code_promo_id = cp.id AND p.statut = 'reussi')::int AS ventes,
            (SELECT COALESCE(sum(montant), 0) FROM paiements p WHERE p.code_promo_id = cp.id AND p.statut = 'reussi')::int AS montant_fcfa
       FROM codes_promo cp LEFT JOIN concours co ON co.id = cp.concours_id
      ORDER BY cp.actif DESC, cp.cree_le DESC`);
  res.json(rows);
});

adminVentes.post('/codes-promo', async (req, res) => {
  const v = lireSaisie(req.body, CODE, true);
  verifierCode(v);
  const id = await transaction(async (db) => {
    const { rowCount } = await db.query('SELECT 1 FROM codes_promo WHERE code = $1', [v.code]);
    if (rowCount) throw new ErreurSaisie(`Le code ${v.code} existe déjà`);
    if ((v.reduction_pourcent ?? null) === null && (v.reduction_fcfa ?? null) === null) throw new ErreurSaisie('Choisis une réduction : en % ou en FCFA');
    if (v.reduction_pourcent != null && v.reduction_fcfa != null) throw new ErreurSaisie('Choisis une seule réduction : en % ou en FCFA');
    const nouveau = await inserer(db, 'codes_promo', v);
    await verifierReduction(db, nouveau);
    return nouveau;
  });
  res.status(201).json({ id });
});

// PATCH /admin/codes-promo/3 → modifier ; le code lui-même ne change plus une fois utilisé
adminVentes.patch('/codes-promo/:id', async (req, res) => {
  const id = idDe(req);
  const v = lireSaisie(req.body, CODE, false);
  verifierCode(v);
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT code, utilisations FROM codes_promo WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new Introuvable();
    if ('code' in v && v.code !== rows[0].code) {
      if (rows[0].utilisations > 0) throw new ErreurSaisie('Ce code a déjà servi : il ne change plus de nom (crée un nouveau code)');
      const { rowCount } = await db.query('SELECT 1 FROM codes_promo WHERE code = $1', [v.code]);
      if (rowCount) throw new ErreurSaisie(`Le code ${v.code} existe déjà`);
    }
    await modifier(db, 'codes_promo', id, v);
    await verifierReduction(db, id);
  });
  res.status(204).end();
});

// DELETE /admin/codes-promo/3 → seulement s'il n'a jamais servi ; sinon on le désactive
adminVentes.delete('/codes-promo/:id', async (req, res) => {
  const id = idDe(req);
  await transaction(async (db) => {
    const { rows } = await db.query(
      `SELECT utilisations, (SELECT count(*) FROM paiements WHERE code_promo_id = $1)::int AS paiements FROM codes_promo WHERE id = $1 FOR UPDATE`, [id]);
    if (!rows[0]) throw new Introuvable();
    if (rows[0].utilisations > 0 || rows[0].paiements > 0) throw new ErreurSaisie('Ce code a déjà servi : décoche « Actif » au lieu de le supprimer');
    await db.query('DELETE FROM codes_promo WHERE id = $1', [id]);
  });
  res.status(204).end();
});
