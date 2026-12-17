// B1 — Page Concours du back-office : la liste, la création, et l'éditeur complet d'un concours
// (informations, profils, étapes avec leurs épreuves, pièces du dossier).
// Après chaque changement, la fiche est rechargée depuis l'API : l'écran montre toujours ce qui est en base.
import { useCallback, useEffect, useState } from 'react';
import {
  FORMATS_EPREUVE, LIBELLE_FORMAT, LIBELLE_STATUT, LIBELLE_TYPE_PHASE, STATUTS_CONCOURS, TYPES_PHASE,
  type Admin, type ConcoursAdminDetail, type ConcoursAdminResume, type Matiere, type PhaseAdmin,
} from '@pass-concours/shared';
import { creer, ficheConcours, listeConcours, listeMatieres, modifier, supprimer } from '../api';
import { Formulaire, type ChampForm, type Choix } from '../composants/Formulaire';

// ── Petits outils d'affichage ──
const dateFr = (d: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const momentFr = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// ── Les champs de chaque formulaire ──
const CHAMPS_CONCOURS: ChampForm[] = [
  { nom: 'nom', libelle: 'Nom du concours', type: 'texte', requis: true, large: true },
  { nom: 'organisme', libelle: 'Organisme', type: 'texte', requis: true, large: true },
  { nom: 'pays', libelle: 'Pays', type: 'texte', requis: true, aide: '2 lettres : BJ, TG…' },
  { nom: 'annee_titre', libelle: 'Au titre de l’année', type: 'entier' },
  { nom: 'statut', libelle: 'Statut', type: 'choix', requis: true, choix: STATUTS_CONCOURS.map((s) => ({ valeur: s, libelle: LIBELLE_STATUT[s] })) },
  { nom: 'date_debut_dossier', libelle: 'Début du dépôt', type: 'date' },
  { nom: 'date_fin_dossier', libelle: 'Fin du dépôt', type: 'date' },
  { nom: 'url_inscription', libelle: 'Lien d’inscription', type: 'url', large: true },
  { nom: 'description', libelle: 'Description', type: 'long' },
];
const CHAMPS_PROFIL: ChampForm[] = [
  { nom: 'nom', libelle: 'Nom du profil', type: 'texte', requis: true, large: true, aide: 'Ex. Élèves préposés des Douanes' },
  { nom: 'diplome_requis', libelle: 'Diplôme requis', type: 'texte', requis: true, large: true },
  { nom: 'mode_recrutement', libelle: 'Mode de recrutement', type: 'texte', aide: 'concours direct, sur titre…' },
  { nom: 'places', libelle: 'Places', type: 'entier' },
  { nom: 'frais_inscription', libelle: 'Frais (FCFA)', type: 'entier' },
  { nom: 'age_min', libelle: 'Âge minimum', type: 'entier' },
  { nom: 'age_max', libelle: 'Âge maximum', type: 'entier' },
  { nom: 'date_reference_age', libelle: 'Âge calculé au', type: 'date' },
  { nom: 'conditions_autres', libelle: 'Autres conditions', type: 'long' },
];
const champsPhase = (profils: Choix[]): ChampForm[] => [
  { nom: 'ordre', libelle: 'N°', type: 'entier', aide: 'Vide = à la suite' },
  { nom: 'type', libelle: 'Type', type: 'choix', requis: true, choix: TYPES_PHASE.map((t) => ({ valeur: t, libelle: LIBELLE_TYPE_PHASE[t] })) },
  { nom: 'nom', libelle: 'Nom de l’étape', type: 'texte', requis: true, large: true },
  { nom: 'date_debut', libelle: 'Début', type: 'date' },
  { nom: 'date_fin', libelle: 'Fin', type: 'date' },
  { nom: 'eliminatoire', libelle: 'Éliminatoire', type: 'bool' },
  { nom: 'lieu', libelle: 'Lieu', type: 'texte', large: true },
  { nom: 'description', libelle: 'Description', type: 'long' },
  { nom: 'profil_ids', libelle: 'Profils qui passent cette étape', type: 'multi', choix: profils },
];
const champsEpreuve = (profils: Choix[], matieres: Choix[]): ChampForm[] => [
  { nom: 'intitule', libelle: 'Intitulé', type: 'texte', requis: true, large: true },
  { nom: 'format', libelle: 'Format', type: 'choix', requis: true, choix: FORMATS_EPREUVE.map((f) => ({ valeur: f, libelle: LIBELLE_FORMAT[f] })) },
  { nom: 'profil_id', libelle: 'Profil', type: 'choix', vide: 'Tous les profils', choix: profils },
  { nom: 'duree_minutes', libelle: 'Durée (minutes)', type: 'entier' },
  { nom: 'coefficient', libelle: 'Coefficient', type: 'nombre' },
  { nom: 'note_eliminatoire', libelle: 'Note éliminatoire (/20)', type: 'nombre' },
  { nom: 'ordre', libelle: 'Ordre', type: 'entier', aide: 'Vide = à la suite' },
  { nom: 'details', libelle: 'Détails', type: 'long' },
  { nom: 'matiere_ids', libelle: 'Matières qui préparent à cette épreuve', type: 'multi', choix: matieres },
];
const champsPiece = (profils: Choix[]): ChampForm[] => [
  { nom: 'libelle', libelle: 'Pièce à fournir', type: 'texte', requis: true, large: true },
  { nom: 'profil_id', libelle: 'Profil', type: 'choix', vide: 'Tous les profils', choix: profils },
  { nom: 'ordre', libelle: 'Ordre', type: 'entier', aide: 'Vide = à la fin' },
  { nom: 'obligatoire', libelle: 'Obligatoire', type: 'bool' },
];

// ─────────────────────────────────────────────
export function PageConcours({ admin, onCommuniques }: { admin: Admin; onCommuniques: (id: number) => void }) {
  const [ouvert, setOuvert] = useState<number | null>(null);
  return ouvert === null
    ? <ListeConcours onOuvrir={setOuvert} />
    : <EditeurConcours id={ouvert} admin={admin} onRetour={() => setOuvert(null)} onCommuniques={onCommuniques} />;
}

function ListeConcours({ onOuvrir }: { onOuvrir: (id: number) => void }) {
  const [liste, setListe] = useState<ConcoursAdminResume[] | null>(null);
  const [erreur, setErreur] = useState('');
  const [nouveau, setNouveau] = useState(false);

  useEffect(() => {
    listeConcours().then(setListe).catch((e) => setErreur(e.message));
  }, []);

  return (
    <>
      <div className="entete">
        <h1>Concours</h1>
        <button className="bouton" onClick={() => setNouveau(!nouveau)} aria-expanded={nouveau}>
          {nouveau ? 'Fermer' : '+ Nouveau concours'}
        </button>
      </div>
      {nouveau && (
        <section className="carte">
          <h2>Nouveau concours</h2>
          <p className="muet">Il reste en brouillon : ajoute ses profils et ses étapes, puis publie-le.</p>
          <Formulaire creation champs={CHAMPS_CONCOURS.filter((c) => c.nom !== 'description')}
            valeurs={{ pays: 'BJ', statut: 'a_venir' }}
            onEnregistrer={async (d) => onOuvrir((await creer('/admin/concours', d)).id)} />
        </section>
      )}
      {erreur && <p className="erreur">{erreur}. L'API est-elle lancée ?</p>}
      {!liste && !erreur && <p className="muet">Chargement…</p>}
      {liste && (
        <div className="carte table">
          <table>
            <thead><tr><th>Concours</th><th>Session</th><th>Profils</th><th>Places</th><th>Statut</th><th>Visible</th><th>Modifié le</th></tr></thead>
            <tbody>
              {liste.map((c) => (
                <tr key={c.id} onClick={() => onOuvrir(c.id)}>
                  <td><button className="lien" onClick={() => onOuvrir(c.id)}>{c.nom}</button></td>
                  <td>{c.annee_titre ?? '—'}</td>
                  <td>{c.nb_profils}</td>
                  <td>{c.places ?? '—'}</td>
                  <td><span className={`badge ${c.statut}`}>{LIBELLE_STATUT[c.statut]}</span></td>
                  <td><span className={`badge ${c.publie ? 'oui' : 'non'}`}>{c.publie ? 'Oui' : 'Non'}</span></td>
                  <td>{momentFr(c.modifie_le)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ─────────────────────────────────────────────
function EditeurConcours({ id, admin, onRetour, onCommuniques }: {
  id: number; admin: Admin; onRetour: () => void; onCommuniques: (id: number) => void;
}) {
  const [c, setC] = useState<ConcoursAdminDetail | null>(null);
  const [matieres, setMatieres] = useState<Matiere[]>([]);
  const [erreur, setErreur] = useState('');

  const recharger = useCallback(
    () => ficheConcours(id).then(setC).catch((e) => setErreur(e.message)),
    [id]
  );
  useEffect(() => {
    recharger();
    listeMatieres().then(setMatieres).catch(() => {});
  }, [recharger]);

  // Chaque action : on l'envoie à l'API, puis on recharge la fiche. Une erreur remonte au formulaire.
  const puis = (p: Promise<unknown>) => p.then(recharger);

  if (erreur) return <><button className="lien retour" onClick={onRetour}>← Tous les concours</button><p className="erreur">{erreur}</p></>;
  if (!c) return <p className="muet">Chargement…</p>;

  const profils: Choix[] = c.profils.map((p) => ({ valeur: p.id, libelle: p.nom }));
  const choixMatieres: Choix[] = matieres.map((m) => ({ valeur: m.id, libelle: m.nom }));
  const nomProfil = (pid: number | null) => (pid === null ? 'tous les profils' : c.profils.find((p) => p.id === pid)?.nom ?? '?');

  return (
    <>
      <button className="lien retour" onClick={onRetour}>← Tous les concours</button>
      <div className="entete">
        <div>
          <h1>{c.nom}</h1>
          <p className="muet">
            <span className={`badge ${c.publie ? 'publie' : 'brouillon'}`}>{c.publie ? 'Publié' : 'Brouillon'}</span>{' '}
            <span className={`badge ${c.statut}`}>{LIBELLE_STATUT[c.statut]}</span> · modifié le {momentFr(c.modifie_le)}
          </p>
        </div>
        <Publication c={c} onChange={recharger} />
      </div>

      <section className="carte">
        <h2>Informations générales</h2>
        <Formulaire key={`c${c.id}`} champs={CHAMPS_CONCOURS} valeurs={c as unknown as Record<string, unknown>}
          onEnregistrer={(d) => puis(modifier(`/admin/concours/${c.id}`, d))} />
      </section>

      <section className="carte">
        <h2>Profils ({c.profils.length})</h2>
        <p className="muet">Les postes recrutés, chacun avec ses conditions.</p>
        {c.profils.map((p) => (
          <details key={p.id} className="bloc">
            <summary><b>{p.nom}</b> · {p.diplome_requis}{p.places ? ` · ${p.places} places` : ''}</summary>
            <Formulaire champs={CHAMPS_PROFIL} valeurs={p as unknown as Record<string, unknown>}
              onEnregistrer={(d) => puis(modifier(`/admin/profils/${p.id}`, d))}
              onSupprimer={() => puis(supprimer(`/admin/profils/${p.id}`))}
              confirmationSuppression={`Supprimer le profil « ${p.nom} » ? Ses épreuves et ses pièces propres seront supprimées aussi.`} />
          </details>
        ))}
        <details className="bloc ajout">
          <summary>+ Ajouter un profil</summary>
          <Formulaire creation champs={CHAMPS_PROFIL} valeurs={{ mode_recrutement: 'concours direct' }}
            onEnregistrer={(d) => puis(creer(`/admin/concours/${c.id}/profils`, d))} />
        </details>
      </section>

      <section className="carte">
        <h2>Étapes ({c.phases.length})</h2>
        <p className="muet">Dans l’ordre du concours : dossier, sport, écrit, entretien… Chaque étape contient ses épreuves.</p>
        {c.phases.map((ph) => (
          <Etape key={ph.id} ph={ph} profils={profils} matieres={choixMatieres} nomProfil={nomProfil} puis={puis} />
        ))}
        <details className="bloc ajout">
          <summary>+ Ajouter une étape</summary>
          <Formulaire creation champs={champsPhase(profils)}
            valeurs={{ eliminatoire: true, profil_ids: c.profils.map((p) => p.id) }}
            onEnregistrer={(d) => puis(creer(`/admin/concours/${c.id}/phases`, d))} />
        </details>
      </section>

      <section className="carte">
        <h2>Pièces du dossier ({c.pieces.length})</h2>
        {c.pieces.map((p) => (
          <details key={p.id} className="bloc">
            <summary>{p.libelle}<span className="muet"> · {nomProfil(p.profil_id)}{p.obligatoire ? '' : ' · facultative'}</span></summary>
            <Formulaire champs={champsPiece(profils)} valeurs={p as unknown as Record<string, unknown>}
              onEnregistrer={(d) => puis(modifier(`/admin/pieces/${p.id}`, d))}
              onSupprimer={() => puis(supprimer(`/admin/pieces/${p.id}`))}
              confirmationSuppression={`Supprimer la pièce « ${p.libelle} » ?`} />
          </details>
        ))}
        <details className="bloc ajout">
          <summary>+ Ajouter une pièce</summary>
          <Formulaire creation champs={champsPiece(profils)} valeurs={{ obligatoire: true }}
            onEnregistrer={(d) => puis(creer(`/admin/concours/${c.id}/pieces`, d))} />
        </details>
      </section>

      <section className="carte">
        <h2>Communiqués ({c.communiques.length})</h2>
        <ul>{c.communiques.map((m) => <li key={m.id}>{m.titre}{m.date_publication ? ` · ${dateFr(m.date_publication)}` : ''}</li>)}</ul>
        <button className="bouton secondaire" onClick={() => onCommuniques(c.id)}>Ajouter ou modifier un communiqué</button>
      </section>

      {admin.role === 'admin' && <Suppression c={c} onSupprime={onRetour} />}
    </>
  );
}

function Etape({ ph, profils, matieres, nomProfil, puis }: {
  ph: PhaseAdmin; profils: Choix[]; matieres: Choix[];
  nomProfil: (id: number | null) => string; puis: (p: Promise<unknown>) => Promise<unknown>;
}) {
  const dates = [dateFr(ph.date_debut), dateFr(ph.date_fin)].filter(Boolean);
  return (
    <details className="bloc">
      <summary>
        <b>{ph.ordre}. {ph.nom}</b>
        <span className="muet"> · {LIBELLE_TYPE_PHASE[ph.type]}{dates.length ? ` · ${[...new Set(dates)].join(' → ')}` : ''} · {pluriel(ph.epreuves.length, 'épreuve')}</span>
      </summary>
      <Formulaire champs={champsPhase(profils)} valeurs={ph as unknown as Record<string, unknown>}
        onEnregistrer={(d) => puis(modifier(`/admin/phases/${ph.id}`, d))}
        onSupprimer={() => puis(supprimer(`/admin/phases/${ph.id}`))}
        confirmationSuppression={`Supprimer l’étape « ${ph.nom} » et ses ${ph.epreuves.length} épreuve(s) ?`} />

      <div className="sous-blocs">
        <h3>Épreuves de cette étape</h3>
        {ph.epreuves.map((e) => (
          <details key={e.id} className="bloc">
            <summary>
              {e.intitule}
              <span className="muet"> · {LIBELLE_FORMAT[e.format]}{e.duree_minutes ? ` · ${e.duree_minutes} min` : ''}{e.coefficient !== null ? ` · coef. ${e.coefficient}` : ''} · {nomProfil(e.profil_id)}</span>
            </summary>
            <Formulaire champs={champsEpreuve(profils, matieres)} valeurs={e as unknown as Record<string, unknown>}
              onEnregistrer={(d) => puis(modifier(`/admin/epreuves/${e.id}`, d))}
              onSupprimer={() => puis(supprimer(`/admin/epreuves/${e.id}`))}
              confirmationSuppression={`Supprimer l’épreuve « ${e.intitule} » ?`} />
          </details>
        ))}
        <details className="bloc ajout">
          <summary>+ Ajouter une épreuve</summary>
          <Formulaire creation champs={champsEpreuve(profils, matieres)}
            valeurs={{ format: ph.type === 'sport' ? 'sportive' : ph.type === 'psychotechnique' ? 'psychotechnique' : 'redaction' }}
            onEnregistrer={(d) => puis(creer(`/admin/phases/${ph.id}/epreuves`, d))} />
        </details>
      </div>
    </details>
  );
}

function Publication({ c, onChange }: { c: ConcoursAdminDetail; onChange: () => void }) {
  const [erreur, setErreur] = useState('');
  const basculer = () => {
    if (c.publie && !confirm('Dépublier ? Le concours disparaîtra de l’application des candidats.')) return;
    setErreur('');
    modifier(`/admin/concours/${c.id}`, { publie: !c.publie }).then(onChange).catch((e) => setErreur(e.message));
  };
  return (
    <div className="publication">
      <button className={`bouton ${c.publie ? 'secondaire' : ''}`} onClick={basculer}>
        {c.publie ? 'Dépublier' : 'Publier dans l’application'}
      </button>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
    </div>
  );
}

function Suppression({ c, onSupprime }: { c: ConcoursAdminDetail; onSupprime: () => void }) {
  const [erreur, setErreur] = useState('');
  const effacer = () => {
    const saisi = prompt(`Supprimer définitivement « ${c.nom} », ses profils, étapes, épreuves, pièces et communiqués ?\nTape SUPPRIMER pour confirmer.`);
    if (saisi !== 'SUPPRIMER') return;
    supprimer(`/admin/concours/${c.id}`).then(onSupprime).catch((e) => setErreur(e.message));
  };
  return (
    <section className="carte zone-danger">
      <h2>Supprimer ce concours</h2>
      <p className="muet">Réservé aux administrateurs. Refusé si des candidats le suivent : dépublie-le plutôt.</p>
      <button className="bouton danger" onClick={effacer}>Supprimer le concours</button>
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
    </section>
  );
}
