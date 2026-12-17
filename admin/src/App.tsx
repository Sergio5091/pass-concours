// Back-office Pass Concours — première page : la liste des concours et leur fiche.
// Les autres pages du menu (communiqués, questions…) se construisent sur le même modèle.
import { useEffect, useState } from 'react';
import { LIBELLE_STATUT, type ConcoursResume, type ConcoursDetail } from '@pass-concours/shared';
import { listeConcours, ficheConcours } from './api';

const MENU = ['Tableau de bord', 'Concours', 'Communiqués', 'Matières', 'Questions (QCM)', 'Sujets de rédaction', 'Signalements', 'Paiements', 'Codes promo'];

export default function App() {
  const [page, setPage] = useState('Concours');
  return (
    <div className="cadre">
      <aside className="menu">
        <div className="marque"><span className="pc">PC</span>Pass Concours · admin</div>
        <nav aria-label="Menu du back-office">
          {MENU.map((m) => (
            <button key={m} className={m === page ? 'actif' : ''} aria-current={m === page ? 'page' : undefined} onClick={() => setPage(m)}>{m}</button>
          ))}
        </nav>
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
