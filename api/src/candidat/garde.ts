// Le « garde » des routes du candidat : laisse passer seulement un jeton de session de l'application valide.
import type { Request, Response, NextFunction } from 'express';
import { pool } from '../db';
import { hacherJeton } from '../admin/securite';
import { DUREE_SESSION } from './securite';

export interface CandidatConnecte {
  id: number;
  session_id: number;
}

/** Le candidat connecté, rempli par exigerCandidat. */
export const candidatDe = (res: Response) => res.locals.candidat as CandidatConnecte;

/** Vérifie « Authorization: Bearer <jeton> » et repousse l'expiration de la session (60 jours). */
export async function exigerCandidat(req: Request, res: Response, next: NextFunction) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '');
  if (!m) return res.status(401).json({ erreur: 'Connexion requise' });

  const { rows } = await pool.query<CandidatConnecte>(
    `UPDATE sessions_candidat
        SET derniere_activite = now(), expire_le = now() + $2::interval
      WHERE jeton_hash = $1 AND expire_le > now()
  RETURNING id AS session_id, candidat_id AS id`,
    [hacherJeton(m[1]), DUREE_SESSION]
  );
  if (!rows[0]) return res.status(401).json({ erreur: 'Session expirée : reconnecte-toi avec ton numéro' });

  res.locals.candidat = rows[0];
  next();
}
