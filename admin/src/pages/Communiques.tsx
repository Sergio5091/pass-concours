// B2 — Page Communiqués du back-office (maquette B3 « Communiqués »).
// On choisit un concours, on voit ses communiqués, on en publie un nouveau avec ou sans alerte.
// ⚠ L'alerte est seulement enregistrée pour l'instant : aucune notification ni aucun WhatsApp ne part
// (l'envoi réel arrive en semaine 3). L'écran le dit clairement, sans faire semblant.
import { useCallback, useEffect, useState } from 'react';
import type { CommuniqueAdmin, ConcoursAdminResume } from '@pass-concours/shared';
import { alerter, creer, listeCommuniques, listeConcours, modifierCommunique, supprimer } from '../api';
import { Formulaire, type ChampForm } from '../composants/Formulaire';

const dateFr = (d: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
const momentFr = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const candidats = (n: number) => `${n} candidat${n > 1 ? 's' : ''}`;
const PAS_D_ENVOI_REEL =
  "Pour l'instant, l'alerte est seulement enregistrée : aucune notification ni aucun message WhatsApp ne part encore (prévu en semaine 3).";

const CHAMPS: ChampForm[] = [
  { nom: 'titre', libelle: 'Titre', type: 'texte', requis: true, large: true, aide: 'Ex. Liste des admissibles et visite médicale' },
  { nom: 'numero', libelle: 'Numéro', type: 'texte', aide: 'Ex. 453-C/DBP/DAFL/DRH/SP' },
  { nom: 'date_publication', libelle: 'Date de publication', type: 'date', aide: 'Vide si pas encore connue' },
  { nom: 'url', libelle: 'Lien (PDF ou page officielle)', type: 'url', large: true },
  { nom: 'resume', libelle: 'Résumé pour les candidats', type: 'long', requis: true, aide: "Visible dans l'application : l'essentiel en 2 ou 3 phrases" },
];

type Annonce = { ok: boolean; texte: string; detail?: string } | null;

export function PageCommuniques({ concoursInitial }: { concoursInitial?: number | null }) {
  const [concours, setConcours] = useState<ConcoursAdminResume[] | null>(null);
  const [choisi, setChoisi] = useState<number | null>(concoursInitial ?? null);
  const [liste, setListe] = useState<CommuniqueAdmin[] | null>(null);
  const [erreur, setErreur] = useState('');
  const [annonce, setAnnonce] = useState<Annonce | null>(null);
  const [ouvert, setOuvert] = useState<number | null>(null); // le communiqué en cours de modification

  useEffect(() => {
    listeConcours().then(setConcours).catch((e) => setErreur(e.message));
  }, []);

  const recharger = useCallback(() => {
    if (choisi === null) return Promise.resolve();
    return listeCommuniques(choisi).then(setListe).catch((e) => setErreur(e.message));
  }, [choisi]);
  useEffect(() => {
    recharger();
  }, [recharger]);

  // Un autre concours : on repart d'un écran propre
  const changerConcours = (id: number | null) => {
    setChoisi(id);
    setListe(null);
    setAnnonce(null);
    setOuvert(null);
  };

  const c = concours?.find((x) => x.id === choisi) ?? null;

  return (
    <>
      <div className="entete">
        <h1>Communiqués</h1>
      </div>

      <div className="carte selecteur">
        <label htmlFor="choix-concours">Concours</label>
        <select id="choix-concours" value={choisi ?? ''} onChange={(e) => changerConcours(e.target.value ? Number(e.target.value) : null)}>
          <option value="">— choisir un concours —</option>
          {concours?.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nom}{x.annee_titre ? ` ${x.annee_titre}` : ''}{x.publie ? '' : ' (non publié)'}
            </option>
          ))}
        </select>
        {c && (
          <p className="muet petit">
            {c.publie ? 'Publié' : 'Non publié : les candidats ne le voient pas, aucune alerte possible'}
            {' · '}{candidats(c.nb_suiveurs)} {c.nb_suiveurs > 1 ? 'le suivent' : 'le suit'}
          </p>
        )}
      </div>

      {erreur && <p className="erreur">{erreur}</p>}
      {!concours && !erreur && <p className="muet">Chargement…</p>}

      {c && (
        <NouveauCommunique key={c.id} c={c} onFait={(a) => { setAnnonce(a); recharger(); }} />
      )}

      {annonce && (
        <div key={annonce.texte} className={`carte annonce ${annonce.ok ? 'ok' : 'pas-ok'}`} role="status">
          <b>{annonce.texte}</b>
          {annonce.detail && <p className="muet petit">{annonce.detail}</p>}
        </div>
      )}

      {c && liste && (
        <div className="carte table">
          <table>
            <thead><tr><th>Date</th><th>Titre</th><th>Numéro</th><th>Alerte</th></tr></thead>
            <tbody>
              {liste.map((k) => (
                <tr key={k.id} className={k.id === ouvert ? 'choisi' : ''} onClick={() => setOuvert(k.id === ouvert ? null : k.id)}>
                  <td>{dateFr(k.date_publication)}</td>
                  <td><button className="lien" aria-expanded={k.id === ouvert}>{k.titre}</button></td>
                  <td className="muet">{k.numero ?? '—'}</td>
                  <td><BadgeAlerte k={k} /></td>
                </tr>
              ))}
              {!liste.length && <tr><td colSpan={4} className="muet">Aucun communiqué pour ce concours.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {c && liste?.filter((k) => k.id === ouvert).map((k) => (
        <ModifierCommunique key={k.id} k={k} c={c} onFait={setAnnonce} recharger={recharger} onFerme={() => setOuvert(null)} />
      ))}
    </>
  );
}

function BadgeAlerte({ k }: { k: CommuniqueAdmin }) {
  if (!k.alerte_envoyee) return <span className="badge">Pas envoyée</span>;
  return (
    <span className="badge oui" title={k.alerte_le ? `Le ${momentFr(k.alerte_le)}` : 'Saisi avant le back-office'}>
      Envoyée{k.alerte_destinataires !== null ? ` · ${k.alerte_destinataires}` : ''}
    </span>
  );
}

/** Ce qu'on affiche après une alerte : le vrai nombre, même 0, et le fait que rien ne part encore. */
function annonceAlerte(n: number, enregistre: string): Annonce {
  return {
    ok: true,
    texte: [enregistre, `Alerte envoyée à ${candidats(n)}.`].filter(Boolean).join(' '),
    detail: (n === 0 ? 'Personne ne suit encore ce concours dans l’application. ' : '') + PAS_D_ENVOI_REEL,
  };
}

function NouveauCommunique({ c, onFait }: { c: ConcoursAdminResume; onFait: (a: Annonce) => void }) {
  const [avecAlerte, setAvecAlerte] = useState(c.publie);

  const publier = async (d: Record<string, unknown>) => {
    onFait(null); // on efface le message précédent : il ne concerne plus ce qu'on envoie
    const { id } = await creer(`/admin/concours/${c.id}/communiques`, d); // une erreur ici s'affiche sous le bouton
    setAvecAlerte(c.publie); // pour le suivant, la case est de nouveau cochée : on n'oublie pas l'alerte par mégarde
    if (!avecAlerte) {
      onFait({ ok: true, texte: 'Communiqué publié, sans alerte.', detail: 'Tu pourras alerter plus tard depuis la liste.' });
      return;
    }
    try {
      const r = await alerter(id);
      onFait(annonceAlerte(r.destinataires, 'Communiqué publié.'));
    } catch (e) {
      // le communiqué est bien enregistré : on ne le recrée pas, on dit seulement que l'alerte n'est pas partie
      onFait({ ok: false, texte: `Communiqué publié, mais l'alerte n'est pas partie : ${(e as Error).message}`, detail: 'Tu peux la relancer depuis la liste.' });
    }
  };

  return (
    <section className="carte">
      <h2>Nouveau communiqué</h2>
      <Formulaire creation champs={CHAMPS} onEnregistrer={publier}
        libelleBouton={avecAlerte ? 'Publier et alerter' : 'Publier'}
        avantBoutons={
          <div>
            <label className="case alerte">
              <input type="checkbox" checked={avecAlerte} disabled={!c.publie} onChange={(e) => setAvecAlerte(e.target.checked)} />
              {c.publie
                ? `Envoyer une alerte (application + WhatsApp) ${c.nb_suiveurs ? `aux ${candidats(c.nb_suiveurs)} qui suivent ce concours` : '— personne ne suit encore ce concours'}`
                : 'Alerte impossible : publie d’abord le concours (page Concours)'}
            </label>
            {avecAlerte && <p className="muet petit">{PAS_D_ENVOI_REEL}</p>}
          </div>
        } />
    </section>
  );
}

function ModifierCommunique({ k, c, onFait, recharger, onFerme }: {
  k: CommuniqueAdmin; c: ConcoursAdminResume; onFait: (a: Annonce) => void;
  recharger: () => Promise<unknown>; onFerme: () => void;
}) {
  const [envoi, setEnvoi] = useState(false);

  const alerterMaintenant = async () => {
    if (!confirm(`Envoyer l'alerte pour « ${k.titre} » ? Elle ne part qu'une fois.`)) return;
    setEnvoi(true);
    try {
      const r = await alerter(k.id);
      onFait(annonceAlerte(r.destinataires, ''));
    } catch (e) {
      onFait({ ok: false, texte: `L'alerte n'est pas partie : ${(e as Error).message}` });
    } finally {
      setEnvoi(false);
      recharger();
    }
  };

  return (
    <section className="carte">
      <div className="entete">
        <h2>Modifier le communiqué</h2>
        <button className="bouton secondaire" onClick={onFerme}>Fermer</button>
      </div>
      <p className="muet petit">
        {k.alerte_envoyee
          ? `Alerte envoyée${k.alerte_le ? ` le ${momentFr(k.alerte_le)}` : ''}${k.alerte_destinataires !== null ? ` à ${candidats(k.alerte_destinataires)}` : ''}. Tu peux encore corriger le texte, mais l'alerte ne repart pas et le communiqué ne peut plus être supprimé.`
          : "Pas encore d'alerte pour ce communiqué."}
      </p>
      <Formulaire champs={CHAMPS} valeurs={k as unknown as Record<string, unknown>}
        onEnregistrer={(d) => modifierCommunique(k.id, d).then(recharger)}
        onSupprimer={k.alerte_envoyee ? undefined : () => supprimer(`/admin/communiques/${k.id}`).then(() => { onFerme(); return recharger(); })}
        confirmationSuppression={`Supprimer le communiqué « ${k.titre} » ?`}>
        {!k.alerte_envoyee && (
          <div className="actions">
            <button type="button" className="bouton" disabled={envoi || !c.publie} onClick={alerterMaintenant}>
              {envoi ? 'Envoi…' : 'Alerter maintenant'}
            </button>
            {!c.publie && <span className="muet petit">Publie d’abord le concours pour pouvoir alerter.</span>}
          </div>
        )}
      </Formulaire>
    </section>
  );
}
