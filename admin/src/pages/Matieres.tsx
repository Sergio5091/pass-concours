// B4 — Page Matières du back-office (maquette B4 « Matières et thèmes »).
// Une matière est partagée entre les concours ; ses thèmes rangent les QCM, exercices et sujets.
import { useCallback, useEffect, useState } from 'react';
import type { Admin, CompteContenu, MatiereAdmin } from '@pass-concours/shared';
import { creer, matieresDetail, modifier, supprimer } from '../api';
import { Formulaire, type ChampForm } from '../composants/Formulaire';

const CHAMPS_MATIERE: ChampForm[] = [{ nom: 'nom', libelle: 'Nom de la matière', type: 'texte', requis: true, large: true }];
const CHAMPS_THEME: ChampForm[] = [
  { nom: 'nom', libelle: 'Nom du thème', type: 'texte', requis: true, large: true },
  { nom: 'ordre', libelle: 'Ordre', type: 'entier', aide: 'Vide = à la fin' },
];

/** « 38 » ou « 12 / 40 » (en ligne / total) */
const compte = (c: CompteContenu) => (!c.total ? '—' : c.en_ligne === c.total ? String(c.total) : `${c.en_ligne} / ${c.total}`);

export function PageMatieres({ admin }: { admin: Admin }) {
  const [liste, setListe] = useState<MatiereAdmin[] | null>(null);
  const [erreur, setErreur] = useState('');
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [nouvelle, setNouvelle] = useState(false);

  const recharger = useCallback(() => matieresDetail().then(setListe).catch((e) => setErreur(e.message)), []);
  useEffect(() => { recharger(); }, [recharger]);

  const m = liste?.find((x) => x.id === ouverte);

  return (
    <>
      <div className="entete">
        <h1>Matières</h1>
        <button className="bouton" onClick={() => setNouvelle(!nouvelle)} aria-expanded={nouvelle}>
          {nouvelle ? 'Fermer' : 'Nouvelle matière'}
        </button>
      </div>
      <p className="muet">
        Une matière est partagée : une question de culture générale sert dans tous les concours qui ont cette matière.
        Les chiffres comptent les contenus en ligne / tous les contenus (brouillons et à relire compris).
      </p>

      {nouvelle && (
        <section className="carte">
          <h2>Nouvelle matière</h2>
          <Formulaire creation champs={CHAMPS_MATIERE}
            onEnregistrer={async (d) => { const { id } = await creer('/admin/matieres', d); await recharger(); setOuverte(id); setNouvelle(false); }} />
        </section>
      )}

      {erreur && <p className="erreur">{erreur}</p>}
      {!liste && !erreur && <p className="muet">Chargement…</p>}

      {m && (
        <section className="carte">
          <div className="entete">
            <h2>{m.nom}</h2>
            <button className="bouton secondaire" onClick={() => setOuverte(null)}>Fermer</button>
          </div>
          <Formulaire champs={CHAMPS_MATIERE} valeurs={m as unknown as Record<string, unknown>}
            onEnregistrer={(d) => modifier(`/admin/matieres/${m.id}`, d).then(recharger)}
            onSupprimer={admin.role === 'admin'
              ? () => supprimer(`/admin/matieres/${m.id}`).then(() => { setOuverte(null); return recharger(); })
              : undefined}
            confirmationSuppression={`Supprimer la matière « ${m.nom} » ? (Refusé si un contenu ou une épreuve l’utilise.)`} />

          <h3 className="sous-titre">Thèmes ({m.themes.length})</h3>
          <p className="muet petit">Ils rangent les QCM, exercices et sujets de la matière (ex. Géographie, Institutions…).</p>
          {m.themes.map((t) => (
            <details key={t.id} className="bloc">
              <summary>{t.nom}</summary>
              <Formulaire champs={CHAMPS_THEME} valeurs={t as unknown as Record<string, unknown>}
                onEnregistrer={(d) => modifier(`/admin/themes/${t.id}`, d).then(recharger)}
                onSupprimer={() => supprimer(`/admin/themes/${t.id}`).then(recharger)}
                confirmationSuppression={`Supprimer le thème « ${t.nom} » ?`} />
            </details>
          ))}
          <details className="bloc ajout">
            <summary>+ Ajouter un thème</summary>
            <Formulaire creation champs={CHAMPS_THEME} onEnregistrer={(d) => creer(`/admin/matieres/${m.id}/themes`, d).then(recharger)} />
          </details>
        </section>
      )}

      {liste && (
        <div className="carte table">
          <table>
            <thead><tr><th>Matière</th><th>Concours qui l'utilisent</th><th>Thèmes</th><th>QCM</th><th>Exercices</th><th>Sujets</th></tr></thead>
            <tbody>
              {liste.map((x) => (
                <tr key={x.id} className={x.id === ouverte ? 'choisi' : ''} onClick={() => setOuverte(x.id === ouverte ? null : x.id)}>
                  <td><button className="lien" aria-expanded={x.id === ouverte}>{x.nom}</button></td>
                  <td className="muet">{x.concours.length ? [...new Set(x.concours.map(court))].join(', ') : '—'}</td>
                  <td className="nombre">{x.themes.length || '—'}</td>
                  <td className="nombre">{compte(x.qcm)}</td>
                  <td className="nombre">{compte(x.exercices)}</td>
                  <td className="nombre">{compte(x.sujets)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** « Douanes — recrutement de 150 fonctionnaires » → « Douanes » */
const court = (nom: string) => nom.split(' — ')[0];
