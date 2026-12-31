// Erreurs des routes du candidat : un message clair que l'application peut afficher tel quel.
import type { NextFunction, Request, Response } from 'express';
import { ErreurSaisie } from '../admin/saisie';

export function erreursCandidat(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (err instanceof ErreurSaisie) return res.status(400).json({ erreur: err.message });
  if ((err as { code?: string })?.code === '23514') return res.status(400).json({ erreur: 'Valeur refusée : vérifie ta saisie' });
  next(err);
}
