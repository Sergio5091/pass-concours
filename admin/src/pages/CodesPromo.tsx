// B9 du cahier des charges — Codes promo (administrateurs seulement) : création, suivi des utilisations.
// Une réduction en % OU en FCFA ; un code qui a servi ne change plus de nom et ne se supprime pas (on le désactive).
import { useCallback, useEffect, useState } from 'react';
import type { CodePromoAdmin, ConcoursAdminResume } from '@pass-concours/shared';
import { creer, listeCodesPromo, listeConcours, modifier, supprimer } from '../api';
import { Formulaire, type ChampForm, type Choix } from '../composants/Formulaire';
import { raccourcisseur } from '../noms';

const jourFr = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;

const champs = (concours: Choix[]): ChampForm[] => [
  { nom: 'code', libelle: 'Code', type: 'texte', requis: true, aide: 'Lettres et chiffres, ex. RENTREE26 (mis en majuscules)' },
  { nom: 'actif', libelle: 'Actif', type: 'bool' },
  { nom: 'reduction_pourcent', libelle: 'Réduction en %', type: 'entier', aide: 'Remplis ce champ OU le suivant' },
  { nom: 'reduction_fcfa', libelle: 'Réduction en FCFA', type: 'entier' },
  { nom: 'concours_id', libelle: 'Concours', type: 'choix', choix: concours, vide: 'Tous les concours' },
  { nom: 'utilisations_max', libelle: "Nombre maximal d'utilisations", type: 'entier', aide: 'Vide = sans limite' },
  { nom: 'valable_jusqu_au', libelle: "Valable jusqu'au (inclus)", type: 'date', aide: 'Vide = sans date de fin' },
];

const reduction = (c: CodePromoAdmin) => (c.reduction_pourcent ? `−${c.reduction_pourcent} %` : c.reduction_fcfa ? `−${fcfa(c.reduction_fcfa)}` : '—');
function etat(c: CodePromoAdmin) {
  if (!c.actif) return <span className="badge">Désactivé</span>;
  if (c.valable_jusqu_au && new Date(c.valable_jusqu_au) < new Date()) return <span className="badge">Expiré</span>;
  if (c.utilisations_max && c.utilisations >= c.utilisations_max) return <span className="badge">Épuisé</span>;
  return <span className="badge oui">Actif</span>;
}

export function PageCodesPromo() {
  const [liste, setListe] = useState<CodePromoAdmin[] | null>(null);
  const [concours, setConcours] = useState<ConcoursAdminResume[]>([]);
  const [erreur, setErreur] = useState('');
  const [panneau, setPanneau] = useState<number | 'nouveau' | null>(null);

  const recharger = useCallback(() => listeCodesPromo().then((l) => { setListe(l); setErreur(''); }).catch((e) => setErreur(e.message)), []);
  useEffect(() => { recharger(); listeConcours().then(setConcours).catch(() => {}); }, [recharger]);
  const court = raccourcisseur(concours.map((c) => c.nom));
  const choix = concours.map((c) => ({ valeur: c.id, libelle: court(c.nom) }));
  const c = typeof panneau === 'number' ? liste?.find((x) => x.id === panneau) : undefined;

  return (
    <>
      <div className="entete">
        <h1>Codes promo</h1>
        <button className="bouton" onClick={() => setPanneau('nouveau')}>Nouveau code</button>
      </div>
      <p className="muet">Le candidat tape le code au moment de payer son pass. Ici, tu vois combien de fois chaque code a servi et ce qu’il a rapporté.</p>
      {erreur && <p className="erreur">{erreur}</p>}
      <div className="deux-colonnes">
        <div className="carte table">
          <table>
            <thead><tr><th>Code</th><th>Réduction</th><th>Utilisations</th><th>Ventes</th><th>État</th></tr></thead>
            <tbody>
              {liste?.map((x) => (
                <tr key={x.id} className={x.id === panneau ? 'choisi' : ''} onClick={() => setPanneau(x.id)}>
                  <td><button className="lien"><code>{x.code}</code></button>{x.concours && <span className="muet petit"> · {court(x.concours)}</span>}</td>
                  <td>{reduction(x)}</td>
                  <td className="nombre">{x.utilisations}{x.utilisations_max ? ` / ${x.utilisations_max}` : ''}</td>
                  <td className="nombre">{x.ventes ? `${x.ventes} · ${fcfa(x.montant_fcfa)}` : '—'}</td>
                  <td>{etat(x)}</td>
                </tr>
              ))}
              {liste && !liste.length && <tr><td colSpan={5} className="muet">Aucun code pour l’instant.</td></tr>}
              {!liste && !erreur && <tr><td colSpan={5} className="muet">Chargement…</td></tr>}
            </tbody>
          </table>
        </div>
        <div>
          {panneau === 'nouveau' && (
            <section className="carte">
              <div className="entete"><h2>Nouveau code</h2><button className="bouton secondaire" onClick={() => setPanneau(null)}>Fermer</button></div>
              <Formulaire creation champs={champs(choix)} valeurs={{ actif: true }}
                onEnregistrer={async (d) => { const { id } = await creer('/admin/codes-promo', d); await recharger(); setPanneau(id); }} />
            </section>
          )}
          {c && (
            <section className="carte">
              <div className="entete"><h2><code>{c.code}</code> {etat(c)}</h2><button className="bouton secondaire" onClick={() => setPanneau(null)}>Fermer</button></div>
              <p className="muet petit">
                Créé le {jourFr(c.cree_le)} · utilisé {c.utilisations} fois{c.ventes ? ` · ${c.ventes} pass vendus, ${fcfa(c.montant_fcfa)}` : ''}.
                {c.utilisations > 0 && ' Il a déjà servi : son nom ne change plus, et pour l’arrêter, décoche « Actif ».'}
              </p>
              <Formulaire champs={champs(choix)}
                valeurs={{ ...c, valable_jusqu_au: c.valable_jusqu_au?.slice(0, 10) ?? null } as unknown as Record<string, unknown>}
                onEnregistrer={(d) => modifier(`/admin/codes-promo/${c.id}`, d).then(recharger)}
                onSupprimer={c.utilisations === 0 && c.ventes === 0 ? () => supprimer(`/admin/codes-promo/${c.id}`).then(() => { setPanneau(null); return recharger(); }) : undefined}
                confirmationSuppression={`Supprimer le code ${c.code} ?`} />
            </section>
          )}
          {panneau === null && <p className="muet carte vide">Choisis un code pour le modifier.</p>}
        </div>
      </div>
    </>
  );
}
