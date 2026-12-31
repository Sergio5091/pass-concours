// Back-office Pass Concours : connexion, menu, et la page choisie.
// Chaque page du menu vit dans src/pages/ (Concours.tsx d'abord ; communiqués, questions… sur le même modèle).
import { useEffect, useState, type FormEvent } from 'react';
import type { Admin } from '@pass-concours/shared';
import { PageCommuniques } from './pages/Communiques';
import { PageConcours } from './pages/Concours';
import { PageQcmExercices, PageSujets } from './pages/Contenu';
import { PageMatieres } from './pages/Matieres';
import { PageQuiz } from './pages/Quiz';
import { PageTableauDeBord } from './pages/TableauDeBord';
import { PageSignalements } from './pages/Signalements';
import { PagePaiements } from './pages/Paiements';
import { PageCodesPromo } from './pages/CodesPromo';
import { connexion, deconnexion, estConnecte, moi, surDeconnexion } from './api';

const MENU = ['Tableau de bord', 'Concours', 'Communiqués', 'Matières', 'Questions (QCM)', 'Quiz et tests de niveau', 'Sujets de rédaction', 'Signalements', 'Paiements', 'Codes promo'];
const ADMIN_SEULEMENT = ['Paiements', 'Codes promo']; // l'argent : les rédacteurs ne voient pas ces pages

// Sans session valide, on montre l'écran de connexion ; sinon le back-office.
export default function App() {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [verification, setVerification] = useState(estConnecte());

  useEffect(() => {
    surDeconnexion(() => setAdmin(null)); // session expirée ou fermée à distance
    if (!estConnecte()) return;
    moi().then(setAdmin).catch(() => {}).finally(() => setVerification(false));
  }, []);

  if (verification) return <p className="muet attente">Chargement…</p>;
  if (!admin) return <Connexion onConnecte={setAdmin} />;
  return <BackOffice admin={admin} onDeconnecte={() => setAdmin(null)} />;
}

function Connexion({ onConnecte }: { onConnecte: (a: Admin) => void }) {
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    setErreur('');
    setEnvoi(true);
    try {
      onConnecte(await connexion(email, motDePasse));
    } catch (err) {
      const message = (err as Error).message;
      setErreur(message === 'Failed to fetch' ? "L'API ne répond pas. Est-elle lancée (npm run api) ?" : message);
      setEnvoi(false);
    }
  };

  return (
    <main className="page-connexion">
      <form className="carte connexion" onSubmit={envoyer}>
        <div className="marque sombre"><span className="pc">PC</span>Pass Concours · admin</div>
        <h1>Connexion</h1>
        <label>E-mail
          <input type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>Mot de passe
          <input type="password" autoComplete="current-password" required value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} />
        </label>
        {erreur && <p className="erreur" role="alert">{erreur}</p>}
        <button className="bouton" disabled={envoi}>{envoi ? 'Connexion…' : 'Se connecter'}</button>
        <p className="muet petit">Pas de compte ? Demande à un administrateur de lancer <code>npm run admin:creer</code>.</p>
      </form>
    </main>
  );
}

function BackOffice({ admin, onDeconnecte }: { admin: Admin; onDeconnecte: () => void }) {
  const [page, setPage] = useState('Tableau de bord');
  const [questionOuverte, setQuestionOuverte] = useState<number | null>(null); // question ouverte depuis un signalement
  const menu = MENU.filter((m) => admin.role === 'admin' || !ADMIN_SEULEMENT.includes(m));
  const aller = (p: string) => { setPage(p); setConcoursCommuniques(null); setQuestionOuverte(null); };
  const [concoursCommuniques, setConcoursCommuniques] = useState<number | null>(null); // concours ouvert depuis sa fiche
  const ouvrirCommuniques = (id: number) => { setConcoursCommuniques(id); setPage('Communiqués'); };
  const seDeconnecter = () => deconnexion().finally(onDeconnecte);
  return (
    <div className="cadre">
      <aside className="menu">
        <div className="marque"><span className="pc">PC</span>Pass Concours · admin</div>
        <nav aria-label="Menu du back-office">
          {menu.map((m) => (
            <button key={m} className={m === page ? 'actif' : ''} aria-current={m === page ? 'page' : undefined}
              onClick={() => aller(m)}>{m}</button>
          ))}
        </nav>
        <div className="compte">
          <b>{admin.nom}</b>
          <span>{admin.role === 'admin' ? 'Administrateur' : 'Rédacteur'}</span>
          <button onClick={seDeconnecter}>Se déconnecter</button>
        </div>
      </aside>
      <main className="contenu">
        {page === 'Tableau de bord' ? <PageTableauDeBord admin={admin} onAller={aller} />
          : page === 'Concours' ? <PageConcours admin={admin} onCommuniques={ouvrirCommuniques} />
          : page === 'Communiqués' ? <PageCommuniques concoursInitial={concoursCommuniques} />
          : page === 'Matières' ? <PageMatieres admin={admin} />
          : page === 'Questions (QCM)' ? <PageQcmExercices key={questionOuverte ?? 'liste'} ouvrir={questionOuverte} />
          : page === 'Quiz et tests de niveau' ? <PageQuiz />
          : page === 'Sujets de rédaction' ? <PageSujets />
          : page === 'Signalements' ? <PageSignalements onOuvrirQuestion={(id) => { setQuestionOuverte(id); setPage('Questions (QCM)'); }} />
          : page === 'Paiements' && admin.role === 'admin' ? <PagePaiements />
          : page === 'Codes promo' && admin.role === 'admin' ? <PageCodesPromo />
          : <><h1>{page}</h1><p className="muet">Page à construire (voir la maquette dans le fichier des maquettes).</p></>}
      </main>
    </div>
  );
}
