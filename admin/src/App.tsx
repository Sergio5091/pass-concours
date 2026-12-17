// Back-office Pass Concours — première page : la liste des concours et leur fiche.
// Les autres pages du menu (communiqués, questions…) se construisent sur le même modèle.
import { useEffect, useState, type FormEvent } from 'react';
import { LIBELLE_STATUT, type Admin, type ConcoursResume, type ConcoursDetail } from '@pass-concours/shared';
import { listeConcours, ficheConcours, connexion, deconnexion, estConnecte, moi, surDeconnexion } from './api';

const MENU = ['Tableau de bord', 'Concours', 'Communiqués', 'Matières', 'Questions (QCM)', 'Sujets de rédaction', 'Signalements', 'Paiements', 'Codes promo'];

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
  const [page, setPage] = useState('Concours');
  const seDeconnecter = () => deconnexion().finally(onDeconnecte);
  return (
    <div className="cadre">
      <aside className="menu">
        <div className="marque"><span className="pc">PC</span>Pass Concours · admin</div>
        <nav aria-label="Menu du back-office">
          {MENU.map((m) => (
            <button key={m} className={m === page ? 'actif' : ''} aria-current={m === page ? 'page' : undefined} onClick={() => setPage(m)}>{m}</button>
          ))}
        </nav>
        <div className="compte">
          <b>{admin.nom}</b>
          <span>{admin.role === 'admin' ? 'Administrateur' : 'Rédacteur'}</span>
          <button onClick={seDeconnecter}>Se déconnecter</button>
        </div>
      </aside>
      <main className="contenu">
        {page === 'Concours' ? <PageConcours /> : <><h1>{page}</h1><p className="muet">Page à construire (voir la maquette dans le fichier des maquettes).</p></>}
      </main>
    </div>
  );
}

function PageConcours() {
  const [liste, setListe] = useState<ConcoursResume[] | null>(null);
  const [erreur, setErreur] = useState('');
  const [choisi, setChoisi] = useState<ConcoursDetail | null>(null);

  useEffect(() => {
    listeConcours().then(setListe).catch((e) => setErreur(e.message));
  }, []);

  const ouvrir = (id: number) => ficheConcours(id).then(setChoisi).catch((e) => setErreur(e.message));

  return (
    <>
      <h1>Concours</h1>
      {erreur && <p className="erreur">{erreur}. L'API est-elle lancée ?</p>}
      {!liste && !erreur && <p className="muet">Chargement…</p>}
      {liste && (
        <div className="carte table">
          <table>
            <thead><tr><th>Concours</th><th>Session</th><th>Profils</th><th>Places</th><th>Statut</th><th>Clôture</th></tr></thead>
            <tbody>
              {liste.map((c) => (
                <tr key={c.id} onClick={() => ouvrir(c.id)} className={choisi?.id === c.id ? 'choisi' : ''}>
                  <td><button className="lien" onClick={() => ouvrir(c.id)}>{c.nom}</button></td>
                  <td>{c.annee_titre ?? '—'}</td>
                  <td>{c.nb_profils}</td>
                  <td>{c.places ?? '—'}</td>
                  <td><span className={`badge ${c.statut}`}>{LIBELLE_STATUT[c.statut]}</span></td>
                  <td>{c.date_fin_dossier ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {choisi && <Fiche c={choisi} />}
    </>
  );
}

function Fiche({ c }: { c: ConcoursDetail }) {
  return (
    <section className="carte">
      <h2>{c.nom}</h2>
      <p className="muet">{c.organisme}</p>
      <h3>Profils</h3>
      <ul>{c.profils.map((p) => <li key={p.id}><b>{p.nom}</b> · {p.diplome_requis}{p.age_max ? ` · ${p.age_min ?? '?'} à ${p.age_max} ans` : ''}{p.places ? ` · ${p.places} places` : ''}</li>)}</ul>
      <h3>Étapes</h3>
      <ol>{c.phases.map((ph) => (
        <li key={ph.id}><b>{ph.nom}</b>{ph.date_debut ? ` · ${ph.date_debut}` : ''}
          {ph.epreuves.length > 0 && <ul>{ph.epreuves.map((e) => <li key={e.id}>{e.intitule}{e.duree_minutes ? ` · ${e.duree_minutes} min` : ''}{e.coefficient ? ` · coef. ${e.coefficient}` : ''}</li>)}</ul>}
        </li>
      ))}</ol>
      <h3>Pièces du dossier ({c.pieces.length})</h3>
      <ul>{c.pieces.map((p) => <li key={p.id}>{p.libelle}</li>)}</ul>
    </section>
  );
}
