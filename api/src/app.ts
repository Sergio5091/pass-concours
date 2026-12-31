// L'application Express (routes et erreurs), sans démarrer le serveur : index.ts la lance, les tests l'utilisent directement.
import express from 'express';
import cors from 'cors';
import { pool } from './db';
import { concours } from './routes/concours';
import { admin } from './admin/routes';
import { auth } from './routes/auth';
import { moi } from './routes/moi';

export const app = express();
// Derrière Nginx ou Cloudflare : TRUST_PROXY=1 pour que la limite par adresse IP voie la vraie adresse du candidat
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use(cors());           // le back-office (autre adresse) peut appeler l'API
app.use(express.json({ limit: '2mb' })); // 2 Mo : un import de 500 QCM avec leurs explications tient dedans

// Pour vérifier que le serveur et la base répondent
app.get('/sante', async (_req, res) => {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM concours');
  res.json({ ok: true, concours: rows[0].n });
});

app.use('/concours', concours);
app.use('/auth', auth);   // application : connexion par code SMS
app.use('/moi', moi);     // application : profil du candidat connecté
app.use('/admin', admin); // back-office : connexion obligatoire (sauf /admin/connexion)

// Adresse qui n'existe pas : un message lisible par le back-office (pas une page HTML)
app.use((_req, res) => {
  res.status(404).json({ erreur: 'Adresse inconnue' });
});

// Toute erreur non prévue : on la note et on répond proprement
app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err.status === 413) return res.status(413).json({ erreur: 'Envoi trop gros (2 Mo au plus) : coupe le fichier en plusieurs' });
  // erreur venant de la requête elle-même (ex. JSON mal formé) : 400, pas « erreur du serveur »
  if (err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ erreur: 'Requête mal formée' });
  }
  console.error(err);
  res.status(500).json({ erreur: 'Erreur du serveur' });
});

