// B7 du cahier des charges — Signalements : les erreurs signalées par les candidats sur un QCM.
// On ouvre la question pour la corriger (ou la retirer), puis on marque le signalement traité, avec ce qu'on a fait.
import { useCallback, useEffect, useState } from 'react';
import type { ListeSignalements, SignalementAdmin } from '@pass-concours/shared';
import { listeSignalements, rouvrirSignalement, traiterSignalement, type EtatSignalements } from '../api';
import { BadgeStatut } from './Contenu';

const momentFr = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const PAR_PAGE = 50;

export function PageSignalements({ onOuvrirQuestion }: { onOuvrirQuestion: (id: number) => void }) {
  const [etat, setEtat] = useState<EtatSignalements>('a_traiter');
  const [page, setPage] = useState(1);
  const [liste, setListe] = useState<ListeSignalements | null>(null);
  const [erreur, setErreur] = useState('');

  const recharger = useCallback(() => listeSignalements(etat, page).then((l) => { setListe(l); setErreur(''); }).catch((e) => setErreur(e.message)), [etat, page]);
  useEffect(() => { recharger(); }, [recharger]);
  const pages = liste ? Math.max(1, Math.ceil(liste.total / PAR_PAGE)) : 1;
  const filtres: [EtatSignalements, string, number | undefined][] = [
    ['a_traiter', 'À traiter', liste?.a_traiter], ['traites', 'Traités', liste?.traites],
    ['tous', 'Tous', liste ? liste.a_traiter + liste.traites : undefined],
  ];

  return (
    <>
      <h1>Signalements</h1>
      <p className="muet">
        Les erreurs que les candidats signalent sur un QCM (bouton « Signaler une erreur » de l’application). Le cahier des charges
        prévoit de les corriger sous 48 h : ouvre la question, corrige-la ou retire-la, puis marque le signalement traité.
      </p>
      <div className="filtres">
        {filtres.map(([f, libelle, n]) => (
          <button key={f} className={`puce ${f === etat ? 'actif' : ''}`} aria-pressed={f === etat} onClick={() => { setEtat(f); setPage(1); }}>
            {libelle} · {n ?? '…'}
          </button>
        ))}
      </div>
      {erreur && <p className="erreur">{erreur}</p>}
      {!liste && !erreur && <p className="muet">Chargement…</p>}
      {liste && !liste.elements.length && <p className="muet carte vide">{etat === 'a_traiter' ? 'Aucun signalement à traiter.' : 'Rien ici.'}</p>}
      {liste?.elements.map((s) => <Signalement key={s.id} s={s} onChange={recharger} onOuvrirQuestion={onOuvrirQuestion} />)}
      {pages > 1 && (
        <div className="pagination">
          <button className="bouton secondaire petit" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Précédents</button>
          <span className="muet petit">Page {page} / {pages}</span>
          <button className="bouton secondaire petit" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivants →</button>
        </div>
      )}
    </>
  );
}

function Signalement({ s, onChange, onOuvrirQuestion }: { s: SignalementAdmin; onChange: () => void; onOuvrirQuestion: (id: number) => void }) {
  const [reponse, setReponse] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const lancer = async (action: () => Promise<unknown>) => {
    setMessage(null);
    try { await action(); onChange(); } catch (e) { setMessage({ ok: false, texte: (e as Error).message }); }
  };

  return (
    <section className="carte signalement">
      <div className="entete">
        <div>
          <b>{s.question}{s.question.length >= 160 ? '…' : ''}</b>
          <p className="muet petit">{s.matiere} · QCM n° {s.question_id} · <BadgeStatut statut={s.statut_question} /></p>
        </div>
        <button className="bouton secondaire petit" onClick={() => onOuvrirQuestion(s.question_id)}>Ouvrir la question</button>
      </div>
      <blockquote>« {s.message} »</blockquote>
      <p className="muet petit">Signalé le {momentFr(s.cree_le)}{s.candidat ? ` par le candidat ${s.candidat}` : ''}</p>
      {s.traite ? (
        <div className="actions">
          <span className="badge oui">Traité</span>
          <span className="muet petit">
            {s.traite_le ? `le ${momentFr(s.traite_le)}` : ''}{s.traite_par_nom ? ` par ${s.traite_par_nom}` : ''}{s.reponse ? ` : ${s.reponse}` : ''}
          </span>
          <button className="bouton secondaire petit" onClick={() => lancer(() => rouvrirSignalement(s.id))}>Rouvrir</button>
        </div>
      ) : (
        <div className="actions">
          <input aria-label="Ce que tu as fait" placeholder="Ce que tu as fait (ex. explication corrigée, la réponse était juste)"
            value={reponse} onChange={(e) => setReponse(e.target.value)} style={{ flex: '1 1 280px' }} />
          <button className="bouton petit" onClick={() => lancer(() => traiterSignalement(s.id, reponse))}>Marquer traité</button>
        </div>
      )}
      {message && <span role="status" className={message.ok ? 'succes' : 'erreur'}>{message.texte}</span>}
    </section>
  );
}
