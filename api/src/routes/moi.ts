// F1.2, F1.3 : le profil du candidat connecté (écrans A3 et A18).
//   GET   /moi → le profil
//   PATCH /moi { prenom?, nom?, date_naissance?, diplome?, temps_revision_min?, heure_rappel?, pays? } → le profil à jour
import { Router } from 'express';
import { pool } from '../db';
import { candidatDe, exigerCandidat } from '../candidat/garde';
import { erreursCandidat } from '../candidat/erreurs';
import { lireCandidat, lireProfil } from '../candidat/profil';

export const moi = Router();
moi.use(exigerCandidat);

moi.get('/', async (_req, res) => {
  res.json(await lireCandidat(candidatDe(res).id));
});

moi.patch('/', async (req, res) => {
  const valeurs = lireProfil(req.body);
  const cols = Object.keys(valeurs); // noms de colonnes venant du schéma, jamais de la requête
  if (cols.length) {
    await pool.query(
      `UPDATE candidats SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
      [candidatDe(res).id, ...Object.values(valeurs)]);
  }
  res.json(await lireCandidat(candidatDe(res).id));
});

moi.use(erreursCandidat);
