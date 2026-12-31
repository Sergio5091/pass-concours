// Routes /admin : connexion de l'équipe et gestion des sessions.
// Toutes les routes ajoutées ici APRÈS « admin.use(exigerAdmin) » demandent d'être connecté.
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { ReponseConnexion, SessionAdmin } from '@pass-concours/shared';
import { pool } from '../db';
import { adminDe, exigerAdmin } from './garde';
import { adminCommuniques } from './communiques';
import { adminConcours } from './concours';
import { adminContenu } from './contenu';
import { adminMatieres } from './matieres';
import { adminQuiz } from './quiz';
import { adminSuivi } from './suivi';
import { adminVentes } from './ventes';
import { ErreurSaisie, Introuvable } from './saisie';
import {
  DUREE_SESSION, hacherJeton, hachageFactice, noterEchec, nouveauJeton, oublierEchecs, tropDEssais, verifierMotDePasse,
} from './securite';

export const admin = Router();

// POST /admin/connexion  { email, mot_de_passe } → { jeton, admin }
admin.post('/connexion', async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const motDePasse = String(req.body?.mot_de_passe ?? '');
  if (!email || !motDePasse) return res.status(400).json({ erreur: 'E-mail et mot de passe obligatoires' });

  const cle = `${req.ip}|${email}`;
  if (tropDEssais(cle)) return res.status(429).json({ erreur: "Trop d'essais. Réessaie dans 15 minutes." });

  const { rows } = await pool.query(
    'SELECT id, email, nom, role, actif, mot_de_passe FROM admins WHERE lower(email) = $1', [email]);
  const compte = rows[0];
  const bon = await verifierMotDePasse(motDePasse, compte?.mot_de_passe ?? (await hachageFactice()));
  if (!compte || !bon || !compte.actif) {
    noterEchec(cle);
    return res.status(401).json({ erreur: 'E-mail ou mot de passe incorrect' }); // même message dans tous les cas
  }
  oublierEchecs(cle);

  const jeton = nouveauJeton();
  await pool.query('DELETE FROM sessions WHERE expire_le < now()'); // ménage des vieilles sessions
  await pool.query(
    `INSERT INTO sessions (admin_id, jeton_hash, expire_le, adresse_ip, navigateur)
     VALUES ($1, $2, now() + $3::interval, $4, $5)`,
    [compte.id, hacherJeton(jeton), DUREE_SESSION, req.ip ?? null, req.get('user-agent')?.slice(0, 300) ?? null]
  );
  await pool.query('UPDATE admins SET derniere_connexion = now() WHERE id = $1', [compte.id]);

  const reponse: ReponseConnexion = {
    jeton, // donné une seule fois : la base n'en garde que l'empreinte
    admin: { id: compte.id, email: compte.email, nom: compte.nom, role: compte.role },
  };
  res.json(reponse);
});

// ───────── À partir d'ici : connexion obligatoire ─────────
admin.use(exigerAdmin);

// GET /admin/moi → le compte connecté
admin.get('/moi', (_req, res) => {
  const { session_id, ...moi } = adminDe(res);
  res.json(moi);
});

// POST /admin/deconnexion → ferme la session en cours
admin.post('/deconnexion', async (_req, res) => {
  await pool.query('DELETE FROM sessions WHERE id = $1', [adminDe(res).session_id]);
  res.status(204).end();
});

// GET /admin/sessions → les sessions ouvertes (toutes pour un admin, les siennes pour un rédacteur)
admin.get('/sessions', async (_req, res) => {
  const moi = adminDe(res);
  const { rows } = await pool.query<SessionAdmin>(
    `SELECT s.id, a.id AS admin_id, a.nom AS admin_nom, a.email AS admin_email,
            s.cree_le, s.derniere_activite, s.expire_le, s.adresse_ip, s.navigateur,
            (s.id = $1) AS actuelle
       FROM sessions s JOIN admins a ON a.id = s.admin_id
      WHERE s.expire_le > now() AND ($2 OR s.admin_id = $3)
      ORDER BY s.derniere_activite DESC`,
    [moi.session_id, moi.role === 'admin', moi.id]
  );
  res.json(rows);
});

// DELETE /admin/sessions/12 → déconnecte cette session à distance
// (un admin peut fermer toutes les sessions ; un rédacteur seulement les siennes)
admin.delete('/sessions/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ erreur: 'Identifiant invalide' });
  const moi = adminDe(res);
  const { rowCount } = await pool.query(
    'DELETE FROM sessions WHERE id = $1 AND ($2 OR admin_id = $3)', [id, moi.role === 'admin', moi.id]);
  if (!rowCount) return res.status(404).json({ erreur: 'Session introuvable' });
  res.status(204).end();
});

// ───────── Saisie des concours (B1), des communiqués (B2) et du contenu (B3 : matières, QCM, exercices, sujets, quiz, tests de niveau) ─────────
admin.use(adminConcours);
admin.use(adminCommuniques);
admin.use(adminMatieres);
admin.use(adminContenu);
admin.use(adminQuiz); // quiz et tests de niveau, faits de QCM
admin.use(adminSuivi); // tableau de bord, signalements
admin.use(adminVentes); // paiements, pass, candidats, codes promo (administrateurs seulement)

// ───────── Erreurs : un message clair pour le back-office au lieu de « Erreur du serveur » ─────────
admin.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (err instanceof ErreurSaisie) return res.status(400).json({ erreur: err.message });
  if (err instanceof Introuvable) return res.status(404).json({ erreur: 'Élément introuvable (déjà supprimé ?)' });
  switch ((err as { code?: string })?.code) {
    case '23505': // valeur en double
      return res.status(409).json({ erreur: 'Cette valeur existe déjà (ex. une étape porte déjà ce numéro)' });
    case '23503': // lien vers une ligne absente, ou ligne encore utilisée ailleurs
      return res.status(409).json({
        erreur: req.method === 'DELETE'
          ? 'Impossible de supprimer : cet élément est encore utilisé (candidats, épreuves blanches…)'
          : 'Un élément choisi (matière, profil…) n’existe pas',
      });
    case '23514': // règle de la base non respectée
    case '22003': // nombre trop grand
      return res.status(400).json({ erreur: 'Valeur refusée : vérifie les nombres saisis' });
  }
  next(err); // erreur imprévue : « Erreur du serveur », et le détail dans le terminal de l’API
});
