// F1.1 : connexion du candidat par numéro de téléphone et code à 6 chiffres reçu par SMS (écran A2).
//   POST /auth/code         { telephone }        → envoie le code
//   POST /auth/verifier     { telephone, code }  → { jeton, candidat, nouveau }
//   POST /auth/deconnexion  (jeton)              → ferme la session de ce téléphone
import { Router } from 'express';
import type { ReponseCode, ReponseVerification } from '@pass-concours/shared';
import { pool } from '../db';
import { hacherJeton, nouveauJeton } from '../admin/securite';
import { transaction } from '../admin/saisie';
import { candidatDe, exigerCandidat } from '../candidat/garde';
import { erreursCandidat } from '../candidat/erreurs';
import { lireCandidat } from '../candidat/profil';
import {
  ATTENTE_RENVOI_S, BLOCAGE_MIN, CODES_PAR_HEURE, DUREE_CODE_MIN, DUREE_SESSION, ESSAIS_MAX,
  hacherCode, memeEmpreinte, normaliserTelephone, nouveauCode, texteSms, tropDeDemandes,
} from '../candidat/securite';
import { fournisseurSms } from '../sms';

export const auth = Router();

/** Minutes restantes si le numéro est bloqué (trop de codes faux), sinon 0. */
async function minutesDeBlocage(telephone: string): Promise<number> {
  const { rows } = await pool.query(
    `SELECT ceil(extract(epoch FROM max(bloque_jusqu_au) - now()) / 60)::int AS min
       FROM codes_connexion WHERE telephone = $1 AND bloque_jusqu_au > now()`, [telephone]);
  return rows[0]?.min ?? 0;
}
const messageBlocage = (min: number) =>
  `Trop de codes faux. Réessaie dans ${min} minute${min > 1 ? 's' : ''}.`;

// POST /auth/code { telephone } → { telephone, expire_dans_s, renvoi_dans_s }
auth.post('/code', async (req, res) => {
  const telephone = normaliserTelephone(req.body?.telephone);
  if (tropDeDemandes(req.ip ?? '')) return res.status(429).json({ erreur: 'Trop de demandes. Réessaie dans une heure.' });

  const bloque = await minutesDeBlocage(telephone);
  if (bloque) return res.status(429).json({ erreur: messageBlocage(bloque) });

  // Un verrou par numéro : deux demandes en même temps ne créent pas deux codes
  const refus = await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [telephone]);
    const { rows } = await db.query(
      `SELECT ceil(extract(epoch FROM max(cree_le) + make_interval(secs => $2) - now()))::int AS attente,
              (count(*) FILTER (WHERE cree_le > now() - interval '1 hour'))::int AS derniere_heure
         FROM codes_connexion WHERE telephone = $1`, [telephone, ATTENTE_RENVOI_S]);
    const { attente, derniere_heure } = rows[0];
    if (attente > 0) {
      return { statut: 429, corps: { erreur: `Attends ${attente} secondes avant de demander un nouveau code.`, renvoi_dans_s: attente } };
    }
    if (derniere_heure >= CODES_PAR_HEURE) {
      return { statut: 429, corps: { erreur: 'Trop de codes demandés pour ce numéro. Réessaie dans une heure.' } };
    }
    // L'ancien code ne vaut plus rien dès qu'un nouveau est demandé
    await db.query(`UPDATE codes_connexion SET expire_le = now() WHERE telephone = $1 AND utilise_le IS NULL AND expire_le > now()`, [telephone]);
    return null;
  });
  if (refus) return res.status(refus.statut).json(refus.corps);

  const code = nouveauCode();
  const { rows } = await pool.query(
    `INSERT INTO codes_connexion (telephone, code_hash, expire_le, adresse_ip)
     VALUES ($1, $2, now() + make_interval(mins => $3), $4) RETURNING id`,
    [telephone, hacherCode(telephone, code), DUREE_CODE_MIN, req.ip ?? null]);
  try {
    await fournisseurSms().envoyer(telephone, texteSms(code));
  } catch (e) {
    await pool.query('DELETE FROM codes_connexion WHERE id = $1', [rows[0].id]); // pas de SMS : on peut redemander tout de suite
    console.error('Envoi du SMS impossible :', e);
    return res.status(502).json({ erreur: "Le SMS n'a pas pu partir. Réessaie dans un moment." });
  }
  await pool.query(`DELETE FROM codes_connexion WHERE cree_le < now() - interval '2 days'`); // ménage

  const reponse: ReponseCode = { telephone, expire_dans_s: DUREE_CODE_MIN * 60, renvoi_dans_s: ATTENTE_RENVOI_S };
  res.json(reponse);
});

// POST /auth/verifier { telephone, code } → { jeton, candidat, nouveau }
auth.post('/verifier', async (req, res) => {
  const telephone = normaliserTelephone(req.body?.telephone);
  const code = String(req.body?.code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ erreur: 'Le code a 6 chiffres' });

  const bloque = await minutesDeBlocage(telephone);
  if (bloque) return res.status(429).json({ erreur: messageBlocage(bloque) });

  type Resultat = { ok: false; statut: number; corps: object } | { ok: true; jeton: string; candidatId: number };
  const resultat = await transaction(async (db): Promise<Resultat> => {
    const { rows } = await db.query(
      `SELECT id, code_hash, essais FROM codes_connexion
        WHERE telephone = $1 AND utilise_le IS NULL AND expire_le > now()
        ORDER BY cree_le DESC LIMIT 1 FOR UPDATE`, [telephone]);
    const attendu = rows[0];
    if (!attendu) return { ok: false, statut: 400, corps: { erreur: 'Code expiré : demande un nouveau code.' } };

    if (!memeEmpreinte(hacherCode(telephone, code), attendu.code_hash)) {
      const essais = attendu.essais + 1;
      if (essais >= ESSAIS_MAX) {
        await db.query(
          `UPDATE codes_connexion SET essais = $2, expire_le = now(), bloque_jusqu_au = now() + make_interval(mins => $3) WHERE id = $1`,
          [attendu.id, essais, BLOCAGE_MIN]);
        return { ok: false, statut: 429, corps: { erreur: messageBlocage(BLOCAGE_MIN) } };
      }
      await db.query('UPDATE codes_connexion SET essais = $2 WHERE id = $1', [attendu.id, essais]);
      const restants = ESSAIS_MAX - essais;
      return { ok: false, statut: 400, corps: { erreur: `Code incorrect. Encore ${restants} essai${restants > 1 ? 's' : ''}.`, essais_restants: restants } };
    }

    // Bon code : il ne servira plus, le compte est créé s'il n'existe pas, une session est ouverte
    await db.query('UPDATE codes_connexion SET utilise_le = now() WHERE id = $1', [attendu.id]);
    const compte = await db.query(
      `INSERT INTO candidats (telephone, derniere_activite) VALUES ($1, now())
       ON CONFLICT (telephone) DO UPDATE SET derniere_activite = now() RETURNING id`, [telephone]);
    const jeton = nouveauJeton();
    await db.query(
      `INSERT INTO sessions_candidat (candidat_id, jeton_hash, expire_le) VALUES ($1, $2, now() + $3::interval)`,
      [compte.rows[0].id, hacherJeton(jeton), DUREE_SESSION]);
    await db.query('DELETE FROM sessions_candidat WHERE expire_le < now()'); // ménage
    return { ok: true, jeton, candidatId: compte.rows[0].id as number };
  });

  if (!resultat.ok) return res.status(resultat.statut).json(resultat.corps);
  const candidat = await lireCandidat(resultat.candidatId);
  const reponse: ReponseVerification = {
    jeton: resultat.jeton, // donné une seule fois : à garder dans le téléphone (expo-secure-store)
    candidat,
    nouveau: !candidat.profil_complet, // vrai → afficher le profil de départ (A3)
  };
  res.json(reponse);
});

// POST /auth/deconnexion → ferme la session de ce téléphone
auth.post('/deconnexion', exigerCandidat, async (_req, res) => {
  await pool.query('DELETE FROM sessions_candidat WHERE id = $1', [candidatDe(res).session_id]);
  res.status(204).end();
});

auth.use(erreursCandidat);
