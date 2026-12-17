// B3 — Pages QCM, exercices et sujets du back-office (maquettes B5 « QCM et exercices » et B6 « Sujets de rédaction »).
// Le même écran pour les trois : filtres par état, liste à gauche, contenu à modifier à droite.
// Circuit : brouillon → à relire → en ligne (→ retiré). Les lots préparés à l'avance s'importent d'un fichier CSV.
import { useCallback, useEffect, useState } from 'react';
import {
  LIBELLE_DIFFICULTE, LIBELLE_STATUT_CONTENU, LIBELLE_TYPE_REDACTION, TYPES_REDACTION,
  type ContenuResume, type FiltreContenu, type ListeContenu, type MatiereAdmin, type ResultatImport,
  type StatutContenu, type SuiviContenu,
} from '@pass-concours/shared';
import {
  changerStatut, creer, ficheContenu, importer, listeContenu, matieresDetail, modifier, supprimer, type CheminContenu,
} from '../api';
import { Formulaire, type ChampForm, type Choix } from '../composants/Formulaire';

const momentFr = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const PAR_PAGE = 50;

// ── Ce qui change d'un type de contenu à l'autre ──
interface Genre {
  chemin: CheminContenu;
  onglet: string;      // « QCM », « Exercices »
  un: string;          // « Nouvelle question »
  colonne: string;     // titre de la 1re colonne
  champs: (matieres: Choix[], themes: Record<string, Choix[]>) => ChampForm[];
  /** Modèle de fichier pour l'import (titres + une ligne d'exemple), ou rien si pas d'import */
  modele?: string[][];
}

const DIFFICULTES: Choix[] = [1, 2, 3].map((n) => ({ valeur: n, libelle: LIBELLE_DIFFICULTE[n] }));
const matiereEtTheme = (matieres: Choix[], themes: Record<string, Choix[]>): ChampForm[] => [
  { nom: 'matiere_id', libelle: 'Matière', type: 'choix', requis: true, choix: matieres },
  { nom: 'theme_id', libelle: 'Thème', type: 'choix', vide: 'Sans thème', choixSelon: { champ: 'matiere_id', choix: themes } },
];

const QCM: Genre = {
  chemin: 'questions', onglet: 'QCM', un: 'Nouvelle question', colonne: 'Question',
  champs: (m, t) => [
    ...matiereEtTheme(m, t),
    { nom: 'difficulte', libelle: 'Niveau', type: 'choix', choix: DIFFICULTES },
    { nom: 'gratuite', libelle: 'Gratuite (visible sans pass)', type: 'bool' },
    { nom: 'enonce', libelle: 'Question', type: 'long', requis: true },
    { nom: 'reponses', libelle: 'Réponses (3 ou 4, coche la bonne)', type: 'reponses', requis: true },
    { nom: 'explication', libelle: 'Explication', type: 'long', requis: true, aide: 'Pourquoi la bonne réponse est la bonne' },
    { nom: 'source', libelle: 'Source', type: 'texte', large: true, aide: 'D’où vient le fait : texte officiel, lien…' },
  ],
  modele: [
    ['matiere', 'theme', 'question', 'reponse_1', 'reponse_2', 'reponse_3', 'reponse_4', 'bonne_reponse', 'explication', 'source', 'difficulte', 'gratuite'],
    ['Culture générale', 'Institutions', 'Quelle est la capitale officielle du Bénin ?', 'Cotonou', 'Porto-Novo', 'Parakou', '', '2',
      'Porto-Novo est la capitale officielle ; Cotonou est la capitale économique.', 'Constitution du Bénin', 'facile', 'oui'],
  ],
};

const EXERCICES: Genre = {
  chemin: 'exercices', onglet: 'Exercices', un: 'Nouvel exercice', colonne: 'Exercice',
  champs: (m, t) => [
    ...matiereEtTheme(m, t),
    { nom: 'difficulte', libelle: 'Niveau', type: 'choix', choix: DIFFICULTES },
    { nom: 'gratuit', libelle: 'Gratuit (visible sans pass)', type: 'bool' },
    { nom: 'enonce', libelle: 'Énoncé', type: 'long', requis: true },
    { nom: 'correction', libelle: 'Correction pas à pas', type: 'long', requis: true },
    { nom: 'resultat', libelle: 'Résultat final', type: 'texte', large: true, aide: 'Pour vérifier vite (ex. 3 000 FCFA)' },
    { nom: 'source', libelle: 'Source', type: 'texte', large: true },
  ],
  modele: [
    ['matiere', 'theme', 'enonce', 'correction', 'resultat', 'source', 'difficulte', 'gratuit'],
    ['Mathématiques', 'Pourcentages', 'Après une remise de 20 %, un article coûte 12 000 FCFA. Quel était son prix ?',
      'Prix × 0,8 = 12 000, donc prix = 12 000 ÷ 0,8 = 15 000.', '15 000 FCFA', '', 'moyen', 'non'],
  ],
};

const SUJETS: Genre = {
  chemin: 'sujets', onglet: 'Sujets', un: 'Nouveau sujet', colonne: 'Sujet',
  champs: (m, t) => [
    ...matiereEtTheme(m, t),
    { nom: 'type', libelle: 'Type', type: 'choix', requis: true, choix: TYPES_REDACTION.map((x) => ({ valeur: x, libelle: LIBELLE_TYPE_REDACTION[x] })) },
    { nom: 'duree_minutes', libelle: 'Durée conseillée (minutes)', type: 'entier' },
    { nom: 'gratuit', libelle: 'Gratuit (visible sans pass)', type: 'bool' },
    { nom: 'sujet', libelle: 'Sujet', type: 'long', requis: true },
    { nom: 'plan_corrige', libelle: 'Plan corrigé', type: 'long', requis: true },
    { nom: 'copie_modele', libelle: 'Copie modèle', type: 'long', aide: 'Obligatoire pour mettre le sujet en ligne' },
    { nom: 'grille_criteres', libelle: "Grille d'auto-évaluation", type: 'grille', aide: 'Au moins 2 critères, 20 points en tout, pour mettre le sujet en ligne' },
    { nom: 'source', libelle: 'Source', type: 'texte', large: true },
  ],
};

// Les boutons d'état proposés selon l'état actuel
const ACTIONS: Record<StatutContenu, { vers: StatutContenu; libelle: string; principal?: boolean }[]> = {
  brouillon: [{ vers: 'a_relire', libelle: 'Envoyer en relecture', principal: true }],
  a_relire: [{ vers: 'publiee', libelle: 'Relu : mettre en ligne', principal: true }, { vers: 'brouillon', libelle: 'Remettre en brouillon' }],
  publiee: [{ vers: 'retiree', libelle: 'Retirer' }],
  retiree: [{ vers: 'publiee', libelle: 'Remettre en ligne' }, { vers: 'brouillon', libelle: 'Remettre en brouillon' }],
};
const CLASSE_STATUT: Record<StatutContenu, string> = { brouillon: '', a_relire: 'a_venir', publiee: 'oui', retiree: '' };
const FILTRES: FiltreContenu[] = ['toutes', 'brouillon', 'a_relire', 'publiee', 'retiree', 'signalees'];
const LIBELLE_FILTRE: Record<FiltreContenu, string> = { toutes: 'Tous', signalees: 'Signalés', ...LIBELLE_STATUT_CONTENU };

export function BadgeStatut({ statut }: { statut: StatutContenu }) {
  return <span className={`badge ${CLASSE_STATUT[statut]}`}>{LIBELLE_STATUT_CONTENU[statut]}</span>;
}

// ─────────────────────────────────────────────
export const PageQcmExercices = () => <PageContenu titre="QCM et exercices" genres={[QCM, EXERCICES]} />;
export const PageSujets = () => <PageContenu titre="Sujets de rédaction" genres={[SUJETS]} />;

function PageContenu({ titre, genres }: { titre: string; genres: Genre[] }) {
  const [genre, setGenre] = useState(genres[0]);
  const [matieres, setMatieres] = useState<MatiereAdmin[]>([]);
  const [filtre, setFiltre] = useState<FiltreContenu>('toutes');
  const [matiere, setMatiere] = useState<number | null>(null);
  const [recherche, setRecherche] = useState('');
  const [page, setPage] = useState(1);
  const [liste, setListe] = useState<ListeContenu | null>(null);
  const [erreur, setErreur] = useState('');
  // à droite : un contenu ouvert, un nouveau, l'import, ou rien
  const [panneau, setPanneau] = useState<{ quoi: 'ouvert'; id: number } | { quoi: 'nouveau' | 'import' } | null>(null);

  useEffect(() => { matieresDetail().then(setMatieres).catch((e) => setErreur(e.message)); }, []);
  const recharger = useCallback(
    () => listeContenu(genre.chemin, { statut: filtre, matiere_id: matiere, q: recherche, page })
      .then((l) => { setListe(l); setErreur(''); })
      .catch((e) => setErreur(e.message)),
    [genre, filtre, matiere, recherche, page]);
  useEffect(() => {
    const t = setTimeout(recharger, 250); // attend la fin de la frappe dans la recherche
    return () => clearTimeout(t);
  }, [recharger]);

  const choisirGenre = (g: Genre) => { setGenre(g); setFiltre('toutes'); setPage(1); setPanneau(null); setListe(null); };
  const filtrer = (f: () => void) => { f(); setPage(1); };

  const choixMatieres: Choix[] = matieres.map((m) => ({ valeur: m.id, libelle: m.nom }));
  const choixThemes = Object.fromEntries(matieres.map((m) => [String(m.id), m.themes.map((t) => ({ valeur: t.id, libelle: t.nom }))]));
  const champs = genre.champs(choixMatieres, choixThemes);
  const pages = liste ? Math.max(1, Math.ceil(liste.total / PAR_PAGE)) : 1;

  return (
    <>
      <div className="entete">
        <h1>{titre}</h1>
        <div className="actions">
          <button className="bouton" onClick={() => setPanneau({ quoi: 'nouveau' })}>{genre.un}</button>
          {genre.modele && <button className="bouton secondaire" onClick={() => setPanneau({ quoi: 'import' })}>Importer un fichier</button>}
        </div>
      </div>

      {genres.length > 1 && (
        <div className="onglets" role="tablist">
          {genres.map((g) => (
            <button key={g.chemin} role="tab" aria-selected={g === genre} className={g === genre ? 'actif' : ''} onClick={() => choisirGenre(g)}>
              {g.onglet}
            </button>
          ))}
        </div>
      )}

      <div className="filtres">
        {FILTRES.map((f) => (
          <button key={f} className={`puce ${f} ${f === filtre ? 'actif' : ''}`} aria-pressed={f === filtre} onClick={() => filtrer(() => setFiltre(f))}>
            {LIBELLE_FILTRE[f]} · {liste?.compte[f] ?? '…'}
          </button>
        ))}
        <select aria-label="Matière" value={matiere ?? ''} onChange={(e) => filtrer(() => setMatiere(e.target.value ? Number(e.target.value) : null))}>
          <option value="">Toutes les matières</option>
          {matieres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
        </select>
        <input type="search" aria-label="Rechercher" placeholder="Rechercher dans le texte…" value={recherche}
          onChange={(e) => filtrer(() => setRecherche(e.target.value))} />
      </div>

      {erreur && <p className="erreur">{erreur}</p>}

      <div className="deux-colonnes">
        <div className="carte table">
          <table>
            <thead><tr><th>{genre.colonne}</th><th>Matière</th><th>{genre.chemin === 'sujets' ? 'Type' : 'Niveau'}</th><th>État</th></tr></thead>
            <tbody>
              {liste?.elements.map((c) => (
                <Ligne key={c.id} c={c} choisi={panneau?.quoi === 'ouvert' && panneau.id === c.id}
                  onClick={() => setPanneau({ quoi: 'ouvert', id: c.id })} />
              ))}
              {liste && !liste.elements.length && (
                <tr><td colSpan={4} className="muet">Rien ici. {filtre !== 'toutes' || matiere || recherche ? 'Essaie un autre filtre.' : `Commence par « ${genre.un} »${genre.modele ? ' ou importe un fichier' : ''}.`}</td></tr>
              )}
              {!liste && !erreur && <tr><td colSpan={4} className="muet">Chargement…</td></tr>}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="pagination">
              <button className="bouton secondaire petit" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Précédents</button>
              <span className="muet petit">Page {page} / {pages} · {liste?.total} en tout</span>
              <button className="bouton secondaire petit" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivants →</button>
            </div>
          )}
        </div>

        <div>
          {panneau?.quoi === 'nouveau' && (
            <section className="carte">
              <div className="entete"><h2>{genre.un}</h2><button className="bouton secondaire" onClick={() => setPanneau(null)}>Fermer</button></div>
              <p className="muet petit">Il commence en brouillon. Envoie-le ensuite en relecture : un autre membre de l’équipe le relit avant de le mettre en ligne.</p>
              <Formulaire key={genre.chemin} creation champs={champs}
                valeurs={{ matiere_id: matiere ?? '', difficulte: genre.chemin === 'sujets' ? undefined : 1, type: genre.chemin === 'sujets' ? 'dissertation' : undefined }}
                onEnregistrer={async (d) => {
                  const { id } = await creer(`/admin/${genre.chemin}`, d);
                  await recharger();
                  setPanneau({ quoi: 'ouvert', id });
                }} />
            </section>
          )}
          {panneau?.quoi === 'ouvert' && (
            <Editeur key={`${genre.chemin}-${panneau.id}`} genre={genre} id={panneau.id} champs={champs}
              onChange={recharger} onFerme={() => setPanneau(null)} />
          )}
          {panneau?.quoi === 'import' && genre.modele && (
            <Import key={genre.chemin} genre={genre} onImporte={() => { setFiltre('a_relire'); setPage(1); recharger(); }} onFerme={() => setPanneau(null)} />
          )}
          {!panneau && <p className="muet carte vide">Choisis un élément dans la liste pour le relire ou le modifier.</p>}
        </div>
      </div>
    </>
  );
}

function Ligne({ c, choisi, onClick }: { c: ContenuResume; choisi: boolean; onClick: () => void }) {
  return (
    <tr className={choisi ? 'choisi' : ''} onClick={onClick}>
      <td><button className="lien" aria-current={choisi || undefined}>{c.extrait}{c.extrait.length >= 160 ? '…' : ''}</button></td>
      <td className="muet">{c.matiere}{c.theme ? ` › ${c.theme}` : ''}</td>
      <td>{c.type ? LIBELLE_TYPE_REDACTION[c.type] : c.difficulte ? LIBELLE_DIFFICULTE[c.difficulte] : '—'}</td>
      <td>
        {c.signalements > 0 ? <span className="badge non" title={`${c.signalements} signalement(s) à traiter`}>Signalé · {c.signalements}</span> : <BadgeStatut statut={c.statut} />}
      </td>
    </tr>
  );
}

// ── Le contenu ouvert : le modifier, changer son état, le supprimer ──
type Fiche = SuiviContenu & { id: number; signalements?: { id: number; message: string; cree_le: string }[] } & Record<string, unknown>;

function Editeur({ genre, id, champs, onChange, onFerme }: {
  genre: Genre; id: number; champs: ChampForm[]; onChange: () => void; onFerme: () => void;
}) {
  const [f, setF] = useState<Fiche | null>(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  const recharger = useCallback(() => ficheContenu<Fiche>(genre.chemin, id).then(setF).catch((e) => setErreur(e.message)), [genre, id]);
  useEffect(() => { recharger(); }, [recharger]);
  const apres = () => { onChange(); return recharger(); };

  const statut = async (vers: StatutContenu, libelle: string) => {
    if (vers === 'retiree' && !confirm('Retirer ce contenu ? Il ne sera plus visible dans l’application.')) return;
    setMessage(null);
    try {
      await changerStatut(genre.chemin, id, vers);
      setMessage({ ok: true, texte: `${libelle} ✓` });
      await apres();
    } catch (e) {
      setMessage({ ok: false, texte: (e as Error).message });
    }
  };

  if (erreur) return <section className="carte"><p className="erreur">{erreur}</p></section>;
  if (!f) return <section className="carte"><p className="muet">Chargement…</p></section>;

  return (
    <section className="carte">
      <div className="entete">
        <h2>Modifier <span className="muet petit">n° {f.id}</span></h2>
        <button className="bouton secondaire" onClick={onFerme}>Fermer</button>
      </div>

      <div className="etat">
        <BadgeStatut statut={f.statut} />
        <span className="muet petit">
          Écrit{f.cree_par_nom ? ` par ${f.cree_par_nom}` : ''} le {momentFr(f.cree_le)}
          {f.statut === 'publiee' && f.publie_le ? ` · mis en ligne${f.publie_par_nom ? ` par ${f.publie_par_nom}` : ''} le ${momentFr(f.publie_le)}` : ''}
        </span>
        <div className="actions">
          {ACTIONS[f.statut].map((a) => (
            <button key={a.vers} className={`bouton ${a.principal ? '' : 'secondaire'} petit`} onClick={() => statut(a.vers, a.libelle)}>{a.libelle}</button>
          ))}
        </div>
        {message && <span role="status" className={message.ok ? 'succes' : 'erreur'}>{message.texte}</span>}
      </div>

      {f.statut === 'publiee' && <p className="muet petit">En ligne : une correction enregistrée est visible tout de suite par les candidats.</p>}

      {!!f.signalements?.length && (
        <div className="signalements">
          <b>{f.signalements.length} signalement(s) de candidats à traiter</b>
          <ul>{f.signalements.map((s) => <li key={s.id}>« {s.message} » <span className="muet petit">({momentFr(s.cree_le)})</span></li>)}</ul>
        </div>
      )}

      <Formulaire champs={champs} valeurs={f}
        onEnregistrer={(d) => modifier(`/admin/${genre.chemin}/${id}`, d).then(apres)}
        onSupprimer={f.statut === 'publiee' ? undefined : () => supprimer(`/admin/${genre.chemin}/${id}`).then(() => { onChange(); onFerme(); })}
        confirmationSuppression="Supprimer définitivement ce contenu ?" />
    </section>
  );
}

// ── Import d'un fichier CSV : vérifier, puis importer ──
function Import({ genre, onImporte, onFerme }: { genre: Genre; onImporte: () => void; onFerme: () => void }) {
  const [texte, setTexte] = useState('');
  const [nomFichier, setNomFichier] = useState('');
  const [verifie, setVerifie] = useState<{ texte: string; r: ResultatImport } | null>(null);
  const [fait, setFait] = useState<ResultatImport | null>(null);
  const [erreur, setErreur] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const lancer = async (essai: boolean) => {
    setErreur('');
    setEnvoi(true);
    try {
      const r = await importer(genre.chemin, texte, essai);
      if (essai) setVerifie({ texte, r });
      else if (r.erreurs.length) setVerifie({ texte, r }); // le fichier a changé entre-temps
      else { setFait(r); setVerifie(null); setTexte(''); setNomFichier(''); onImporte(); }
    } catch (e) {
      setErreur((e as Error).message);
      setVerifie(null);
    } finally {
      setEnvoi(false);
    }
  };

  const lireFichier = async (fichier: File | undefined) => {
    if (!fichier) return;
    const octets = await fichier.arrayBuffer();
    // Excel enregistre souvent en « Windows-1252 » : si ce n'est pas de l'UTF-8 valide, on relit avec cet encodage
    let t: string;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(octets); } catch { t = new TextDecoder('windows-1252').decode(octets); }
    setTexte(t);
    setNomFichier(fichier.name);
    setVerifie(null);
    setFait(null);
  };

  const telechargerModele = () => {
    const cellule = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const csv = '\uFEFF' + (genre.modele ?? []).map((l) => l.map(cellule).join(';')).join('\r\n') + '\r\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `modele-${genre.chemin}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const pret = verifie && verifie.texte === texte && !verifie.r.erreurs.length;

  return (
    <section className="carte import">
      <div className="entete"><h2>Importer un fichier</h2><button className="bouton secondaire" onClick={onFerme}>Fermer</button></div>
      <ol className="muet petit etapes">
        <li>Télécharge le modèle, remplis-le dans Excel ou Google Sheets (une ligne par {genre.chemin === 'questions' ? 'QCM' : 'exercice'}), enregistre en CSV.</li>
        <li>Choisis le fichier (ou colle son contenu), puis « Vérifier » : rien n’est écrit, les erreurs s’affichent avec leur numéro de ligne.</li>
        <li>Quand tout est bon, « Importer » : les contenus arrivent « À relire ». S’il reste une seule erreur, rien n’est importé.</li>
      </ol>
      <div className="actions">
        <button type="button" className="bouton secondaire petit" onClick={telechargerModele}>Télécharger le modèle</button>
        <label className="bouton secondaire petit fichier">
          Choisir un fichier…
          <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={(e) => { lireFichier(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {nomFichier && <span className="muet petit">{nomFichier}</span>}
      </div>
      <label>Contenu du fichier
        <textarea rows={8} value={texte} spellCheck={false} className="csv"
          placeholder={(genre.modele ?? []).map((l) => l.join(';')).join('\n')}
          onChange={(e) => { setTexte(e.target.value); setFait(null); }} />
      </label>
      <div className="actions">
        <button className="bouton secondaire" disabled={envoi || !texte.trim()} onClick={() => lancer(true)}>Vérifier</button>
        <button className="bouton" disabled={envoi || !pret} onClick={() => lancer(false)}>
          {pret ? `Importer ${verifie.r.lignes} ligne${verifie.r.lignes > 1 ? 's' : ''}` : 'Importer'}
        </button>
        {envoi && <span className="muet petit">…</span>}
      </div>

      {erreur && <p className="erreur" role="alert">{erreur}</p>}
      {verifie && verifie.texte !== texte && <p className="muet petit">Le texte a changé : vérifie-le à nouveau.</p>}
      {verifie && verifie.texte === texte && (
        verifie.r.erreurs.length ? (
          <div className="annonce carte pas-ok" role="status">
            <b>{verifie.r.erreurs.length} ligne(s) à corriger sur {verifie.r.lignes} — rien ne sera importé tant qu’il en reste.</b>
            <ul className="erreurs-import">
              {verifie.r.erreurs.map((e, i) => <li key={i}><b>Ligne {e.ligne}</b> : {e.message}</li>)}
            </ul>
          </div>
        ) : (
          <div className="annonce carte ok" role="status">
            <b>{verifie.r.lignes} ligne(s) prêtes à importer.</b>
            {verifie.r.themes_crees.length > 0 && <p className="petit">Thèmes qui seront créés : {verifie.r.themes_crees.join(', ')}</p>}
          </div>
        )
      )}
      {fait && (
        <div className="annonce carte ok" role="status">
          <b>{fait.importes} contenu(s) importé(s), « À relire ».</b>
          {fait.themes_crees.length > 0 && <p className="petit">Thèmes créés : {fait.themes_crees.join(', ')}</p>}
          <p className="petit">La liste montre maintenant les contenus à relire.</p>
        </div>
      )}
    </section>
  );
}
