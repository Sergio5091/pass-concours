// B5 et B8 du cahier des charges — Paiements et pass (administrateurs seulement).
//   - Paiements : la liste, la recherche par numéro ou référence, et les deux gestes de secours :
//     confirmer à la main un paiement que le prestataire n'a pas confirmé, marquer un paiement remboursé.
//   - Candidats : retrouver un candidat par son numéro, voir ses pass et paiements, offrir ou prolonger un pass.
import { useCallback, useEffect, useState } from 'react';
import {
  LIBELLE_STATUT_PAIEMENT, LIBELLE_TYPE_PASS, STATUTS_PAIEMENT, TYPES_PASS,
  type CandidatAdmin, type ConcoursAdminResume, type ListePaiements, type PaiementAdmin, type PassAdmin, type StatutPaiement,
} from '@pass-concours/shared';
import { chercherCandidats, confirmerPaiement, creer, ficheCandidat, listeConcours, listePaiements, modifier, paiementRembourse } from '../api';
import { Formulaire, type ChampForm, type Choix } from '../composants/Formulaire';
import { raccourcisseur } from '../noms';

const momentFr = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const jourFr = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;
const PAR_PAGE = 50;
const TYPES: Choix[] = TYPES_PASS.map((t) => ({ valeur: t, libelle: LIBELLE_TYPE_PASS[t] }));

const champsPass = (concours: Choix[], texte: { nom: string; libelle: string; aide: string }): ChampForm[] => [
  { nom: 'type', libelle: 'Type de pass', type: 'choix', requis: true, choix: TYPES },
  { nom: 'expire_le', libelle: 'Fin du pass', type: 'date', requis: true, aide: 'D’habitude : la dernière épreuve écrite + 7 jours' },
  { nom: 'concours_ids', libelle: 'Concours couverts', type: 'multi', choix: concours, aide: '1 concours, ou jusqu’à 3 pour un pass 3 concours' },
  { nom: texte.nom, libelle: texte.libelle, type: 'long', requis: true, aide: texte.aide },
];

export function PagePaiements() {
  const [onglet, setOnglet] = useState<'paiements' | 'candidats'>('paiements');
  const [concours, setConcours] = useState<ConcoursAdminResume[]>([]);
  const [candidat, setCandidat] = useState<number | null>(null);
  useEffect(() => { listeConcours().then(setConcours).catch(() => {}); }, []);
  const court = raccourcisseur(concours.map((c) => c.nom));
  const choixConcours = concours.map((c) => ({ valeur: c.id, libelle: court(c.nom) }));
  const voirCandidat = (id: number) => { setCandidat(id); setOnglet('candidats'); };

  return (
    <>
      <h1>Paiements et pass</h1>
      <div className="onglets" role="tablist">
        <button role="tab" aria-selected={onglet === 'paiements'} className={onglet === 'paiements' ? 'actif' : ''} onClick={() => setOnglet('paiements')}>Paiements</button>
        <button role="tab" aria-selected={onglet === 'candidats'} className={onglet === 'candidats' ? 'actif' : ''} onClick={() => setOnglet('candidats')}>Candidats</button>
      </div>
      {onglet === 'paiements'
        ? <Paiements concours={choixConcours} onCandidat={voirCandidat} />
        : <Candidats concours={choixConcours} initial={candidat} court={court} />}
    </>
  );
}

// ─────────────────────────────────────────────
function Paiements({ concours, onCandidat }: { concours: Choix[]; onCandidat: (id: number) => void }) {
  const [statut, setStatut] = useState<StatutPaiement | 'tous'>('tous');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [liste, setListe] = useState<ListePaiements | null>(null);
  const [erreur, setErreur] = useState('');
  const [ouvert, setOuvert] = useState<number | null>(null);

  const recharger = useCallback(() => listePaiements(statut, q, page).then((l) => { setListe(l); setErreur(''); }).catch((e) => setErreur(e.message)), [statut, q, page]);
  useEffect(() => { const t = setTimeout(recharger, 250); return () => clearTimeout(t); }, [recharger]);
  const pages = liste ? Math.max(1, Math.ceil(liste.total / PAR_PAGE)) : 1;
  const p = liste?.elements.find((x) => x.id === ouvert);

  return (
    <>
      <p className="muet">
        Un pass s’active tout seul quand le prestataire confirme le paiement. Si un candidat a payé et que rien n’arrive,
        vérifie le paiement sur le tableau de bord du prestataire, puis confirme-le ici.
      </p>
      <div className="filtres">
        {(['tous', ...STATUTS_PAIEMENT] as const).map((s) => (
          <button key={s} className={`puce ${s === statut ? 'actif' : ''}`} aria-pressed={s === statut} onClick={() => { setStatut(s); setPage(1); }}>
            {s === 'tous' ? 'Tous' : LIBELLE_STATUT_PAIEMENT[s]} · {liste?.compte[s] ?? '…'}
          </button>
        ))}
        <input type="search" aria-label="Rechercher un paiement" placeholder="Numéro du candidat ou référence…" value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>
      {erreur && <p className="erreur">{erreur}</p>}
      <div className="deux-colonnes">
        <div className="carte table">
          <table>
            <thead><tr><th>Date</th><th>Candidat</th><th>Montant</th><th>État</th></tr></thead>
            <tbody>
              {liste?.elements.map((x) => (
                <tr key={x.id} className={x.id === ouvert ? 'choisi' : ''} onClick={() => setOuvert(x.id)}>
                  <td><button className="lien">{momentFr(x.cree_le)}</button></td>
                  <td>{x.telephone}{x.candidat_nom ? <span className="muet petit"> · {x.candidat_nom}</span> : ''}</td>
                  <td className="nombre">{fcfa(x.montant)}</td>
                  <td><span className={`badge ${x.statut}`}>{LIBELLE_STATUT_PAIEMENT[x.statut]}</span></td>
                </tr>
              ))}
              {liste && !liste.elements.length && <tr><td colSpan={4} className="muet">Aucun paiement{q || statut !== 'tous' ? ' pour ce filtre' : ' pour l’instant'}.</td></tr>}
              {!liste && !erreur && <tr><td colSpan={4} className="muet">Chargement…</td></tr>}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="pagination">
              <button className="bouton secondaire petit" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Précédents</button>
              <span className="muet petit">Page {page} / {pages}</span>
              <button className="bouton secondaire petit" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivants →</button>
            </div>
          )}
        </div>
        <div>
          {p ? <FichePaiement key={p.id} p={p} concours={concours} onChange={recharger} onCandidat={onCandidat} onFerme={() => setOuvert(null)} />
            : <p className="muet carte vide">Choisis un paiement pour le voir.</p>}
        </div>
      </div>
    </>
  );
}

function FichePaiement({ p, concours, onChange, onCandidat, onFerme }: {
  p: PaiementAdmin; concours: Choix[]; onChange: () => void; onCandidat: (id: number) => void; onFerme: () => void;
}) {
  return (
    <section className="carte fiche-candidat">
      <div className="entete">
        <h2>{fcfa(p.montant)} <span className={`badge ${p.statut}`}>{LIBELLE_STATUT_PAIEMENT[p.statut]}</span></h2>
        <button className="bouton secondaire" onClick={onFerme}>Fermer</button>
      </div>
      <div className="ligne-infos petit">
        <span><b>Candidat :</b> <button className="lien souligne" onClick={() => onCandidat(p.candidat_id)}>{p.telephone}</button>{p.candidat_nom ? ` (${p.candidat_nom})` : ''}</span>
        <span><b>Prestataire :</b> {p.prestataire}{p.operateur ? `, ${p.operateur}` : ''}</span>
        <span><b>Référence :</b> <code>{p.reference_externe}</code></span>
        <span><b>Créé le :</b> {momentFr(p.cree_le)}</span>
        {p.confirme_le && <span><b>Confirmé le :</b> {momentFr(p.confirme_le)}{p.confirme_par_nom ? ` par ${p.confirme_par_nom}` : ''}</span>}
        {p.code_promo && <span><b>Code promo :</b> {p.code_promo}</span>}
        <span><b>Pass :</b> {p.pass_id ? `n° ${p.pass_id}` : 'aucun'}</span>
      </div>
      {p.note_admin && <p className="petit"><b>Note :</b> {p.note_admin}</p>}

      {(p.statut === 'en_attente' || p.statut === 'echoue') && !p.pass_id && (
        <details className="bloc ajout">
          <summary>Confirmer ce paiement à la main et activer le pass</summary>
          <Formulaire creation libelleBouton="Confirmer et activer le pass"
            champs={champsPass(concours, { nom: 'note', libelle: 'Comment tu as vérifié le paiement', aide: 'Ex. « Vu réussi sur le tableau de bord FedaPay le 28/12 »' })}
            valeurs={{ type: 'un_concours' }}
            onEnregistrer={async (d) => { await confirmerPaiement(p.id, d); onChange(); }} />
        </details>
      )}
      {p.statut === 'reussi' && (
        <details className="bloc ajout">
          <summary>Marquer remboursé</summary>
          <Formulaire creation libelleBouton="Marquer remboursé (le pass s’arrête)"
            champs={[{ nom: 'note', libelle: 'Note sur le remboursement', type: 'long', requis: true, aide: 'Le remboursement se fait chez le prestataire ; ici, on le note et on arrête le pass.' }]}
            onEnregistrer={async (d) => { await paiementRembourse(p.id, String(d.note ?? '')); onChange(); }} />
        </details>
      )}
    </section>
  );
}

// ─────────────────────────────────────────────
function Candidats({ concours, initial, court }: { concours: Choix[]; initial: number | null; court: (nom: string) => string }) {
  const [q, setQ] = useState('');
  const [resultats, setResultats] = useState<CandidatAdmin[] | null>(null);
  const [erreur, setErreur] = useState('');

  const chercher = useCallback(async () => {
    setErreur('');
    try {
      setResultats(await chercherCandidats(q));
    } catch (e) {
      setErreur((e as Error).message);
    }
  }, [q]);
  useEffect(() => {
    if (initial) ficheCandidat(initial).then((c) => setResultats([c])).catch((e) => setErreur(e.message));
  }, [initial]);
  const recharger = (id: number) => ficheCandidat(id).then((c) => setResultats((r) => (r ?? []).map((x) => (x.id === id ? c : x))));

  return (
    <>
      <form className="filtres" onSubmit={(e) => { e.preventDefault(); chercher(); }}>
        <input type="search" aria-label="Rechercher un candidat" placeholder="Numéro de téléphone (ex. 97 12 34 56) ou nom…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="bouton petit">Chercher</button>
      </form>
      {erreur && <p className="erreur">{erreur}</p>}
      {resultats && !resultats.length && <p className="muet carte vide">Aucun candidat trouvé.</p>}
      {resultats?.map((c) => <FicheCandidat key={c.id} c={c} concours={concours} court={court} onChange={() => recharger(c.id)} />)}
    </>
  );
}

function FicheCandidat({ c, concours, court, onChange }: { c: CandidatAdmin; concours: Choix[]; court: (nom: string) => string; onChange: () => void }) {
  return (
    <section className="carte fiche-candidat">
      <h2>{c.telephone} {c.nom && <span className="muet petit">{c.nom}</span>}</h2>
      <div className="ligne-infos petit">
        <span><b>Inscrit le :</b> {jourFr(c.cree_le)}</span>
        <span><b>Pays :</b> {c.pays}</span>
        <span><b>Suit :</b> {c.concours_suivis.length ? c.concours_suivis.map(court).join(', ') : 'aucun concours'}</span>
      </div>

      <h3 className="sous-titre">Pass ({c.pass.length})</h3>
      {!c.pass.length && <p className="muet petit">Aucun pass.</p>}
      {c.pass.map((p) => <Pass key={p.id} p={p} court={court} onChange={onChange} />)}

      <details className="bloc ajout">
        <summary>+ Offrir un pass (sans paiement)</summary>
        <Formulaire creation libelleBouton="Activer le pass"
          champs={champsPass(concours, { nom: 'motif', libelle: 'Motif', aide: 'Ex. « Gagnant du jeu WhatsApp », « Paiement fait deux fois » : il reste dans l’historique' })}
          valeurs={{ type: 'un_concours' }}
          onEnregistrer={async (d) => { await creer(`/admin/candidats/${c.id}/pass`, d); onChange(); }} />
      </details>

      <h3 className="sous-titre">Paiements ({c.paiements.length})</h3>
      {!c.paiements.length && <p className="muet petit">Aucun paiement.</p>}
      {c.paiements.length > 0 && (
        <div className="table">
          <table>
            <tbody>
              {c.paiements.map((p) => (
                <tr key={p.id}>
                  <td>{momentFr(p.cree_le)}</td><td className="nombre">{fcfa(p.montant)}</td>
                  <td className="muet">{p.prestataire} · <code>{p.reference_externe}</code></td>
                  <td><span className={`badge ${p.statut}`}>{LIBELLE_STATUT_PAIEMENT[p.statut]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Pass({ p, court, onChange }: { p: PassAdmin; court: (nom: string) => string; onChange: () => void }) {
  return (
    <details className="bloc">
      <summary>
        {LIBELLE_TYPE_PASS[p.type]} · {p.concours.map((x) => court(x.nom)).join(', ')} ·{' '}
        {p.actif ? <span className="badge oui">Actif jusqu’au {jourFr(p.expire_le)}</span> : <span className="badge">Fini le {jourFr(p.expire_le)}</span>}
        {' '}<span className="muet petit">{p.paiement_id ? `payé (paiement n° ${p.paiement_id})` : `offert${p.active_par_nom ? ` par ${p.active_par_nom}` : ''}`}</span>
      </summary>
      <div className="sous-blocs">
        {p.motif && <p className="muet petit">{p.motif}</p>}
        <Formulaire creation libelleBouton="Changer la fin du pass"
          champs={[
            { nom: 'expire_le', libelle: 'Nouvelle fin du pass', type: 'date', requis: true },
            { nom: 'motif', libelle: 'Motif', type: 'texte', requis: true, large: true, aide: 'Ex. « Concours reporté au 15 mars »' },
          ]}
          valeurs={{ expire_le: p.expire_le.slice(0, 10) }}
          onEnregistrer={async (d) => { await modifier(`/admin/pass/${p.id}`, d); onChange(); }} />
      </div>
    </details>
  );
}
