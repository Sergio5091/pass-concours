// Page « Quiz et tests de niveau » du back-office : des séries faites de QCM déjà saisis (page Questions).
//   - Quiz : une série courte d'entraînement (ex. 10 QCM de culture générale), d'une matière ou de plusieurs.
//   - Test de niveau : le test de positionnement que le candidat passe au début (souvent 20 QCM sur les matières
//     de son concours). L'application lui donne un niveau par matière, selon les « niveaux » du test.
// Même circuit que le reste du contenu : brouillon → à relire → en ligne (→ retiré).
import { useCallback, useEffect, useState } from 'react';
import {
  LIBELLE_DIFFICULTE, LIBELLE_TYPE_QUIZ, MIN_QUESTIONS, NIVEAUX_PAR_DEFAUT,
  type ConcoursAdminResume, type ContenuResume, type MatiereAdmin, type QuizAdmin, type QuizResume,
  type QuestionDuQuiz, type StatutContenu, type TypeQuiz,
} from '@pass-concours/shared';
import {
  changerStatutQuiz, creer, ecrireQuestionsQuiz, ficheQuiz, listeConcours, listeContenu, listeQuiz, matieresDetail,
  modifier, supprimer, tirerQuestions,
} from '../api';
import { Formulaire, type ChampForm, type Choix } from '../composants/Formulaire';
import { ACTIONS } from '../statuts';
import { BadgeStatut } from './Contenu';

const momentFr = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
/** « Douanes — recrutement de 150 fonctionnaires » → « Douanes » */
const court = (nom: string) => nom.split(' — ')[0];

const TEXTE: Record<TypeQuiz, { nouveau: string; aide: string }> = {
  quiz: {
    nouveau: 'Nouveau quiz',
    aide: `Une série courte de QCM pour s'entraîner, d'une matière ou de plusieurs. Pour être en ligne : au moins ${MIN_QUESTIONS.quiz} questions, toutes en ligne.`,
  },
  test_niveau: {
    nouveau: 'Nouveau test de niveau',
    aide: `Le test que le candidat passe au début : il lui donne un niveau par matière. Un test par concours, et un test général pour les concours qui n'en ont pas. Pour être en ligne : au moins ${MIN_QUESTIONS.test_niveau} questions, toutes en ligne.`,
  },
};

function champs(type: TypeQuiz, concours: Choix[], matieres: Choix[]): ChampForm[] {
  return [
    { nom: 'titre', libelle: 'Titre', type: 'texte', requis: true, large: true },
    { nom: 'description', libelle: 'Description', type: 'long', aide: 'Montrée au candidat avant de commencer' },
    { nom: 'concours_id', libelle: 'Concours', type: 'choix', choix: concours,
      vide: type === 'test_niveau' ? 'Test général (pour tous les concours)' : 'Tous les concours' },
    ...(type === 'quiz'
      ? [{ nom: 'matiere_id', libelle: 'Matière', type: 'choix', choix: matieres, vide: 'Plusieurs matières' } as ChampForm]
      : []),
    { nom: 'duree_minutes', libelle: 'Durée (minutes)', type: 'entier', aide: 'Vide = sans chronomètre' },
    { nom: 'points_bonne', libelle: 'Points par bonne réponse', type: 'nombre', aide: '1 par défaut' },
    { nom: 'points_faute', libelle: 'Points par mauvaise réponse', type: 'nombre', aide: '0 par défaut, ex. -0,25 comme à l’écrit. « Passer » ne coûte rien.' },
    { nom: 'melanger', libelle: 'Mélanger l’ordre des questions', type: 'bool' },
    { nom: 'gratuit', libelle: 'Gratuit (visible sans pass)', type: 'bool' },
    ...(type === 'test_niveau'
      ? [{ nom: 'niveaux', libelle: 'Niveaux par matière', type: 'niveaux',
          aide: '2 à 5 niveaux. Le seuil est le % de bonnes réponses dans la matière (le premier commence à 0 %).' } as ChampForm]
      : []),
  ];
}

export function PageQuiz() {
  const [type, setType] = useState<TypeQuiz>('quiz');
  const [liste, setListe] = useState<QuizResume[] | null>(null);
  const [concours, setConcours] = useState<ConcoursAdminResume[]>([]);
  const [matieres, setMatieres] = useState<MatiereAdmin[]>([]);
  const [erreur, setErreur] = useState('');
  const [panneau, setPanneau] = useState<{ quoi: 'ouvert'; id: number } | { quoi: 'nouveau' } | null>(null);

  useEffect(() => {
    listeConcours().then(setConcours).catch((e) => setErreur(e.message));
    matieresDetail().then(setMatieres).catch((e) => setErreur(e.message));
  }, []);
  const recharger = useCallback(() => listeQuiz(type).then((l) => { setListe(l); setErreur(''); }).catch((e) => setErreur(e.message)), [type]);
  useEffect(() => { recharger(); }, [recharger]);

  const choisirType = (t: TypeQuiz) => { setType(t); setListe(null); setPanneau(null); };
  const choixConcours = concours.map((c) => ({ valeur: c.id, libelle: court(c.nom) + (c.publie ? '' : ' (non publié)') }));
  const choixMatieres = matieres.map((m) => ({ valeur: m.id, libelle: m.nom }));
  const lesChamps = champs(type, choixConcours, choixMatieres);
  // les concours qui n'ont pas encore de test de niveau (pour s'y retrouver)
  const sansTest = type === 'test_niveau' && liste
    ? concours.filter((c) => c.publie && !liste.some((t) => t.concours_id === c.id && t.statut !== 'retiree'))
    : [];

  return (
    <>
      <div className="entete">
        <h1>Quiz et tests de niveau</h1>
        <button className="bouton" onClick={() => setPanneau({ quoi: 'nouveau' })}>{TEXTE[type].nouveau}</button>
      </div>

      <div className="onglets" role="tablist">
        {(['quiz', 'test_niveau'] as TypeQuiz[]).map((t) => (
          <button key={t} role="tab" aria-selected={t === type} className={t === type ? 'actif' : ''} onClick={() => choisirType(t)}>
            {t === 'quiz' ? 'Quiz' : 'Tests de niveau'}
          </button>
        ))}
      </div>
      <p className="muet">{TEXTE[type].aide} Les questions se choisissent parmi les QCM de la page « Questions (QCM) ».</p>
      {sansTest.length > 0 && (
        <p className="muet petit">Concours publiés sans test de niveau (ils utiliseront le test général) : {sansTest.map((c) => court(c.nom)).join(', ')}.</p>
      )}

      {erreur && <p className="erreur">{erreur}</p>}

      <div className="deux-colonnes">
        <div className="carte table">
          <table>
            <thead><tr><th>Titre</th><th>{type === 'quiz' ? 'Matière' : 'Concours'}</th><th>Questions</th><th>État</th></tr></thead>
            <tbody>
              {liste?.map((q) => {
                const choisi = panneau?.quoi === 'ouvert' && panneau.id === q.id;
                const pasEnLigne = q.questions - q.questions_en_ligne;
                return (
                  <tr key={q.id} className={choisi ? 'choisi' : ''} onClick={() => setPanneau({ quoi: 'ouvert', id: q.id })}>
                    <td><button className="lien" aria-current={choisi || undefined}>{q.titre}</button></td>
                    <td className="muet">{type === 'quiz' ? (q.matiere ?? 'Plusieurs matières') : (q.concours ? court(q.concours) : 'Test général')}</td>
                    <td className="nombre" title={pasEnLigne ? `${pasEnLigne} question(s) pas encore en ligne` : 'Toutes en ligne'}>
                      {q.questions}{pasEnLigne > 0 && <span className="muet petit"> · {pasEnLigne} pas en ligne</span>}
                    </td>
                    <td><BadgeStatut statut={q.statut} /></td>
                  </tr>
                );
              })}
              {liste && !liste.length && <tr><td colSpan={4} className="muet">Rien ici. Commence par « {TEXTE[type].nouveau} ».</td></tr>}
              {!liste && !erreur && <tr><td colSpan={4} className="muet">Chargement…</td></tr>}
            </tbody>
          </table>
        </div>

        <div>
          {panneau?.quoi === 'nouveau' && (
            <section className="carte">
              <div className="entete"><h2>{TEXTE[type].nouveau}</h2><button className="bouton secondaire" onClick={() => setPanneau(null)}>Fermer</button></div>
              <p className="muet petit">Il commence en brouillon. Ajoute ensuite ses questions, puis envoie-le en relecture.</p>
              <Formulaire key={type} creation champs={lesChamps}
                valeurs={{ melanger: true, niveaux: type === 'test_niveau' ? NIVEAUX_PAR_DEFAUT : undefined, gratuit: type === 'test_niveau' }}
                onEnregistrer={async (d) => {
                  const { id } = await creer('/admin/quiz', { ...d, type });
                  await recharger();
                  setPanneau({ quoi: 'ouvert', id });
                }} />
            </section>
          )}
          {panneau?.quoi === 'ouvert' && (
            <EditeurQuiz key={panneau.id} id={panneau.id} champs={lesChamps} matieres={matieres}
              onChange={recharger} onFerme={() => setPanneau(null)} />
          )}
          {!panneau && <p className="muet carte vide">Choisis un {type === 'quiz' ? 'quiz' : 'test'} dans la liste pour le modifier.</p>}
        </div>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────
// Le quiz ouvert : ses réglages, son état, ses questions
// ─────────────────────────────────────────────
function EditeurQuiz({ id, champs, matieres, onChange, onFerme }: {
  id: number; champs: ChampForm[]; matieres: MatiereAdmin[]; onChange: () => void; onFerme: () => void;
}) {
  const [q, setQ] = useState<QuizAdmin | null>(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  const recharger = useCallback(() => ficheQuiz(id).then(setQ).catch((e) => setErreur(e.message)), [id]);
  useEffect(() => { recharger(); }, [recharger]);
  const apres = () => { onChange(); return recharger(); };

  /** Une action qui affiche son résultat sous l'état (changer d'état, modifier la liste des questions) */
  const lancer = async (action: () => Promise<unknown>, reussite: string) => {
    setMessage(null);
    try {
      await action();
      setMessage({ ok: true, texte: reussite });
      await apres();
      return true;
    } catch (e) {
      setMessage({ ok: false, texte: (e as Error).message });
      return false;
    }
  };

  if (erreur) return <section className="carte"><p className="erreur">{erreur}</p></section>;
  if (!q) return <section className="carte"><p className="muet">Chargement…</p></section>;

  const statut = (vers: StatutContenu, libelle: string) => {
    if (vers === 'retiree' && !confirm('Retirer ce quiz ? Il ne sera plus visible dans l’application.')) return;
    lancer(() => changerStatutQuiz(id, vers), `${libelle} ✓`);
  };
  const ids = q.questions.map((x) => x.id);
  const ecrire = (nouveaux: number[], reussite: string) => lancer(() => ecrireQuestionsQuiz(id, nouveaux), reussite);
  const pasEnLigne = q.questions.filter((x) => x.statut !== 'publiee').length;

  return (
    <section className="carte">
      <div className="entete">
        <h2>{q.titre} <span className="muet petit">{LIBELLE_TYPE_QUIZ[q.type]} n° {q.id}</span></h2>
        <button className="bouton secondaire" onClick={onFerme}>Fermer</button>
      </div>

      <div className="etat">
        <BadgeStatut statut={q.statut} />
        <span className="muet petit">
          Créé{q.cree_par_nom ? ` par ${q.cree_par_nom}` : ''} le {momentFr(q.cree_le)}
          {q.statut === 'publiee' && q.publie_le ? ` · mis en ligne${q.publie_par_nom ? ` par ${q.publie_par_nom}` : ''} le ${momentFr(q.publie_le)}` : ''}
        </span>
        <div className="actions">
          {ACTIONS[q.statut].map((a) => (
            <button key={a.vers} className={`bouton ${a.principal ? '' : 'secondaire'} petit`} onClick={() => statut(a.vers, a.libelle)}>{a.libelle}</button>
          ))}
        </div>
        {message && <span role="status" className={message.ok ? 'succes' : 'erreur'}>{message.texte}</span>}
      </div>
      {pasEnLigne > 0 && (
        <p className="muet petit">
          {pasEnLigne} question(s) ne sont pas encore en ligne : relis-les et publie-les dans « Questions (QCM) » avant de mettre ce {q.type === 'quiz' ? 'quiz' : 'test'} en ligne.
          {q.statut === 'publiee' && ' En attendant, l’application les saute.'}
        </p>
      )}

      <Formulaire champs={champs} valeurs={q as unknown as Record<string, unknown>}
        onEnregistrer={(d) => modifier(`/admin/quiz/${id}`, d).then(apres)}
        onSupprimer={q.statut === 'publiee' ? undefined : () => supprimer(`/admin/quiz/${id}`).then(() => { onChange(); onFerme(); })}
        confirmationSuppression="Supprimer ce quiz ? Ses questions restent dans la page Questions." />

      <h3 className="sous-titre">Questions ({q.questions.length})</h3>
      <Repartition questions={q.questions} />
      <ListeQuestions questions={q.questions}
        onDeplacer={(i, sens) => {
          const n = [...ids];
          [n[i], n[i + sens]] = [n[i + sens], n[i]];
          ecrire(n, 'Ordre enregistré ✓');
        }}
        onEnlever={(i) => ecrire(ids.filter((_, j) => j !== i), 'Question enlevée ✓')} />

      <Tirage quiz={q} matieres={matieres} onTire={lancer} />
      <ChoixManuel quiz={q} matieres={matieres} onAjoute={(qid) => ecrire([...ids, qid], 'Question ajoutée ✓')} />
    </section>
  );
}

/** « Français 5 · Mathématiques 5 · … » : ce que le test mesure */
function Repartition({ questions }: { questions: QuestionDuQuiz[] }) {
  if (!questions.length) return <p className="muet petit">Aucune question pour l’instant : tire-en au hasard ou choisis-les plus bas.</p>;
  const parMatiere = new Map<string, number>();
  for (const x of questions) parMatiere.set(x.matiere, (parMatiere.get(x.matiere) ?? 0) + 1);
  return <p className="muet petit">{[...parMatiere].map(([m, n]) => `${m} ${n}`).join(' · ')}</p>;
}

function ListeQuestions({ questions, onDeplacer, onEnlever }: {
  questions: QuestionDuQuiz[]; onDeplacer: (i: number, sens: -1 | 1) => void; onEnlever: (i: number) => void;
}) {
  if (!questions.length) return null;
  return (
    <div className="table">
      <table>
        <thead><tr><th>#</th><th>Question</th><th>Matière</th><th>État</th><th><span className="visuellement-cache">Actions</span></th></tr></thead>
        <tbody>
          {questions.map((x, i) => (
            <tr key={x.id}>
              <td className="nombre muet">{i + 1}</td>
              <td>{x.extrait}{x.extrait.length >= 160 ? '…' : ''} <span className="muet petit">({LIBELLE_DIFFICULTE[x.difficulte]})</span></td>
              <td className="muet">{x.matiere}{x.theme ? ` › ${x.theme}` : ''}</td>
              <td><BadgeStatut statut={x.statut} /></td>
              <td className="actions">
                <button className="bouton secondaire petit" disabled={i === 0} aria-label={`Monter la question ${i + 1}`} onClick={() => onDeplacer(i, -1)}>↑</button>
                <button className="bouton secondaire petit" disabled={i === questions.length - 1} aria-label={`Descendre la question ${i + 1}`} onClick={() => onDeplacer(i, 1)}>↓</button>
                <button className="bouton secondaire petit" onClick={() => onEnlever(i)}>Enlever</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Tirage au hasard : X questions de telle matière (et répartition conseillée pour un test de niveau) ──
interface LigneTirage { matiere_id: string; nombre: string }

function Tirage({ quiz, matieres, onTire }: {
  quiz: QuizAdmin; matieres: MatiereAdmin[]; onTire: (action: () => Promise<unknown>, reussite: string) => Promise<boolean>;
}) {
  const depart = (): LigneTirage[] => [{ matiere_id: quiz.matiere_id ? String(quiz.matiere_id) : '', nombre: '5' }];
  const [lignes, setLignes] = useState<LigneTirage[]>(depart);
  const [difficulte, setDifficulte] = useState('');
  const [enLigne, setEnLigne] = useState(false);
  const [manques, setManques] = useState<string>('');

  /** Test de niveau : les matières du concours, 20 questions en tout réparties au mieux */
  const selonConcours = () => {
    const ms = quiz.matieres_concours;
    const total = Math.max(0, 20 - quiz.questions.length);
    if (!ms.length || !total) return;
    setLignes(ms.map((m, i) => ({
      matiere_id: String(m.id),
      nombre: String(Math.floor(total / ms.length) + (i < total % ms.length ? 1 : 0)),
    })).filter((l) => l.nombre !== '0'));
  };

  const tirer = async () => {
    setManques('');
    let resultat: Awaited<ReturnType<typeof tirerQuestions>> | null = null;
    const ok = await onTire(async () => {
      resultat = await tirerQuestions(quiz.id, {
        repartition: lignes.filter((l) => l.matiere_id).map((l) => ({ matiere_id: Number(l.matiere_id), nombre: Number(l.nombre) })),
        difficulte: difficulte ? Number(difficulte) : null,
        seulement_en_ligne: enLigne,
      });
    }, 'Questions ajoutées ✓');
    const r = resultat as Awaited<ReturnType<typeof tirerQuestions>> | null;
    if (ok && r) {
      setManques(r.manques.length
        ? `${r.ajoutees} ajoutée(s). Pas assez de QCM disponibles : ${r.manques.map((m) => `${m.matiere} (${m.trouvees} sur ${m.demandees})`).join(', ')}. Écris-en d'autres dans « Questions (QCM) ».`
        : `${r.ajoutees} question(s) ajoutée(s) à la fin.`);
      setLignes(depart());
    }
  };

  const changer = (i: number, l: Partial<LigneTirage>) => setLignes(lignes.map((x, j) => (j === i ? { ...x, ...l } : x)));
  const choix = quiz.matiere_id ? matieres.filter((m) => m.id === quiz.matiere_id) : matieres;

  return (
    <details className="bloc ajout">
      <summary>+ Tirer des questions au hasard</summary>
      <div className="sous-blocs">
      <p className="muet petit">Ajoute à la fin des QCM de la matière choisie, pas déjà dans ce {quiz.type === 'quiz' ? 'quiz' : 'test'}, ni retirés.</p>
      {quiz.type === 'test_niveau' && quiz.matieres_concours.length > 0 && (
        <p className="petit">
          <button type="button" className="bouton secondaire petit" onClick={selonConcours}>Répartir 20 questions selon le concours</button>{' '}
          <span className="muet">({quiz.matieres_concours.map((m) => m.nom).join(', ')})</span>
        </p>
      )}
      {lignes.map((l, i) => (
        <div key={i} className="critere">
          <select aria-label={`Matière ${i + 1}`} value={l.matiere_id} onChange={(e) => changer(i, { matiere_id: e.target.value })}>
            <option value="">— matière —</option>
            {choix.map((m) => <option key={m.id} value={m.id}>{m.nom} ({m.qcm.total} QCM)</option>)}
          </select>
          <input aria-label={`Nombre de questions ${i + 1}`} inputMode="numeric" value={l.nombre} onChange={(e) => changer(i, { nombre: e.target.value })} />
          <button type="button" className="bouton secondaire petit" disabled={lignes.length === 1} onClick={() => setLignes(lignes.filter((_, j) => j !== i))}>Enlever</button>
        </div>
      ))}
      <div className="actions">
        {!quiz.matiere_id && (
          <button type="button" className="bouton secondaire petit" onClick={() => setLignes([...lignes, { matiere_id: '', nombre: '5' }])}>+ Une autre matière</button>
        )}
        <select aria-label="Niveau des questions" value={difficulte} onChange={(e) => setDifficulte(e.target.value)}>
          <option value="">Tous les niveaux</option>
          {[1, 2, 3].map((n) => <option key={n} value={n}>{LIBELLE_DIFFICULTE[n]}</option>)}
        </select>
        <label className="case"><input type="checkbox" checked={enLigne} onChange={(e) => setEnLigne(e.target.checked)} /> Seulement des QCM déjà en ligne</label>
        <button type="button" className="bouton petit" disabled={!lignes.some((l) => l.matiere_id)} onClick={tirer}>Tirer</button>
      </div>
      {manques && <p className="muet petit" role="status">{manques}</p>}
      </div>
    </details>
  );
}

// ── Choisir une question à la main : recherche dans les QCM ──
function ChoixManuel({ quiz, matieres, onAjoute }: { quiz: QuizAdmin; matieres: MatiereAdmin[]; onAjoute: (id: number) => void }) {
  const [matiere, setMatiere] = useState<number | null>(quiz.matiere_id);
  const [recherche, setRecherche] = useState('');
  const [resultats, setResultats] = useState<ContenuResume[] | null>(null);
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    if (!ouvert) return;
    const t = setTimeout(() => {
      listeContenu('questions', { statut: 'toutes', matiere_id: matiere, q: recherche })
        .then((l) => setResultats(l.elements)).catch(() => setResultats([]));
    }, 250);
    return () => clearTimeout(t);
  }, [ouvert, matiere, recherche]);

  const deja = new Set(quiz.questions.map((x) => x.id));
  const choix = quiz.matiere_id ? matieres.filter((m) => m.id === quiz.matiere_id) : matieres;

  return (
    <details className="bloc ajout" onToggle={(e) => setOuvert((e.target as HTMLDetailsElement).open)}>
      <summary>+ Choisir des questions à la main</summary>
      <div className="sous-blocs">
      <div className="filtres">
        <select aria-label="Matière" value={matiere ?? ''} disabled={!!quiz.matiere_id}
          onChange={(e) => setMatiere(e.target.value ? Number(e.target.value) : null)}>
          {!quiz.matiere_id && <option value="">Toutes les matières</option>}
          {choix.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
        </select>
        <input type="search" aria-label="Rechercher une question" placeholder="Rechercher dans les questions…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </div>
      <div className="table">
        <table>
          <tbody>
            {resultats?.map((c) => (
              <tr key={c.id}>
                <td>{c.extrait}{c.extrait.length >= 160 ? '…' : ''}</td>
                <td className="muet">{c.matiere}</td>
                <td><BadgeStatut statut={c.statut} /></td>
                <td>
                  {deja.has(c.id) ? <span className="muet petit">Déjà dans le quiz</span>
                    : c.statut === 'retiree' ? <span className="muet petit">Retirée</span>
                    : <button className="bouton secondaire petit" onClick={() => onAjoute(c.id)}>Ajouter</button>}
                </td>
              </tr>
            ))}
            {resultats && !resultats.length && <tr><td className="muet">Aucune question trouvée.</td></tr>}
            {!resultats && <tr><td className="muet">Chargement…</td></tr>}
          </tbody>
        </table>
      </div>
      {resultats && resultats.length >= 50 && <p className="muet petit">Seules les 50 plus récentes s’affichent : précise la recherche.</p>}
      </div>
    </details>
  );
}
