// Le « garde » des routes /admin : laisse passer seulement une session ouverte et valide.
import type { Request, Response, NextFunction } from 'express';
import type { Admin, RoleAdmin } from '@pass-concours/shared';
import { pool } from '../db';
import { DUREE_SESSION, hacherJeton } from './securite';

export interface AdminConnecte extends Admin {
  session_id: number;
}

/** L'admin connecté, rempli par exigerAdmin. */
export const adminDe = (res: Response) => res.locals.admin as AdminConnecte;

/**
 * Vérifie l'en-tête « Authorization: Bearer <code> ».
 * En une seule requête : la session existe, n'a pas expiré, le compte est actif ;
 * et on repousse l'expiration (7 jours après la dernière action).
 */
export async function exigerAdmin(req: Request, res: Response, next: NextFunction) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '');
  if (!m) return res.status(401).json({ erreur: 'Connexion requise' });

  const { rows } = await pool.query<AdminConnecte>(
    `UPDATE sessions s
        SET derniere_activite = now(), expire_le = now() + $2::interval
       FROM admins a
      WHERE s.jeton_hash = $1 AND s.expire_le > now() AND a.id = s.admin_id AND a.actif
  RETURNING s.id AS session_id, a.id, a.email, a.nom, a.role`,
    [hacherJeton(m[1]), DUREE_SESSION]
  );
  if (!rows[0]) return res.status(401).json({ erreur: 'Session expirée ou fermée : reconnecte-toi' });

  res.locals.admin = rows[0];
  next();
}

/** À placer après exigerAdmin : réserve une route à certains rôles. */
export const exigerRole =
  (...roles: RoleAdmin[]) =>
  (_req: Request, res: Response, next: NextFunction) =>
    roles.includes(adminDe(res).role) ? next() : res.status(403).json({ erreur: 'Action réservée à un administrateur' });
