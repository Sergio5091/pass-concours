// Un formulaire réutilisable : décrit par une liste de champs, il sert pour un concours, un profil,
// une étape, une épreuve, une pièce, un communiqué, un QCM (avec ses réponses), un sujet (avec sa grille)…
// - en modification : n'envoie que les champs changés ; « Enregistrer » est grisé tant que rien ne change ;
// - en création : envoie les champs remplis, puis se vide.
// L'erreur renvoyée par l'API (ex. « « Nom » est obligatoire ») s'affiche sous les boutons.
import { useId, useState, type FormEvent, type ReactNode } from 'react';

export interface Choix {
  valeur: string | number;
  libelle: string;
}

export interface ChampForm {
  nom: string;
  libelle: string;
  type: 'texte' | 'long' | 'entier' | 'nombre' | 'date' | 'url' | 'bool' | 'choix' | 'multi' | 'reponses' | 'grille' | 'niveaux';
  choix?: Choix[];
  /** Pour « choix » : les choix dépendent d'un autre champ (ex. les thèmes de la matière choisie) */
  choixSelon?: { champ: string; choix: Record<string, Choix[]> };
  vide?: string;     // pour « choix » : libellé du choix vide (ex. « Tous les profils ») ; absent = pas de choix vide
  requis?: boolean;
  large?: boolean;   // prend toute la largeur
  aide?: string;
}

type Donnees = Record<string, unknown>;
interface LigneReponse { id?: number; texte: string; correcte: boolean }
interface LigneCritere { critere: string; points: string }
interface LigneNiveau { nom: string; min: string }
type Etat = string | boolean | string[] | LigneReponse[] | LigneCritere[] | LigneNiveau[];
const NB_REPONSES = 4; // un QCM a 3 ou 4 réponses : la 4e ligne peut rester vide

// Ce que l'API renvoie → ce que les champs affichent
function versEtat(c: ChampForm, v: unknown): Etat {
  if (c.type === 'bool') return Boolean(v);
  if (c.type === 'multi') return ((v as unknown[] | null) ?? []).map(String).sort();
  if (c.type === 'reponses') {
    const r: LigneReponse[] = ((v as LigneReponse[] | null) ?? []).map(({ id, texte, correcte }) => ({ id, texte, correcte }));
    while (r.length < NB_REPONSES) r.push({ texte: '', correcte: false });
    return r;
  }
  if (c.type === 'grille') return ((v as { critere: string; points: number }[] | null) ?? []).map((g) => ({ critere: g.critere, points: String(g.points) }));
  if (c.type === 'niveaux') return ((v as { nom: string; min: number }[] | null) ?? []).map((n) => ({ nom: n.nom, min: String(n.min) }));
  return v === null || v === undefined ? '' : String(v);
}
// Ce que les champs affichent → ce qu'on envoie à l'API (« vide » devient null)
function versEnvoi(c: ChampForm, e: Etat): unknown {
  if (c.type === 'multi') return (e as string[]).map(Number);
  if (c.type === 'reponses') return (e as LigneReponse[]).filter((r) => r.texte.trim() !== '');
  if (c.type === 'grille') return (e as LigneCritere[]).filter((g) => g.critere.trim() !== '' || g.points.trim() !== '');
  if (c.type === 'niveaux') return (e as LigneNiveau[]).filter((n) => n.nom.trim() !== '' || n.min.trim() !== '').map((n) => ({ nom: n.nom, min: n.min.trim() === '' ? n.min : Number(n.min) }));
  if (typeof e === 'boolean') return e;
  return (e as string).trim() === '' ? null : e;
}
const choixDe = (c: ChampForm, etat: Record<string, Etat>) =>
  c.choixSelon ? c.choixSelon.choix[String(etat[c.choixSelon.champ])] ?? [] : c.choix ?? [];
const pareil = (a: Etat, b: Etat) => JSON.stringify(a) === JSON.stringify(b);

interface Props {
  champs: ChampForm[];
  valeurs?: Donnees;              // valeurs actuelles (modification) ou de départ (création)
  creation?: boolean;
  onEnregistrer: (donnees: Donnees) => Promise<unknown>;
  onSupprimer?: () => Promise<unknown>;
  confirmationSuppression?: string;
  children?: ReactNode;           // contenu affiché sous les boutons (ex. les épreuves d'une étape)
  avantBoutons?: ReactNode;       // contenu entre les champs et les boutons (ex. la case « envoyer une alerte »)
  libelleBouton?: string;         // à la place de « Ajouter » / « Enregistrer »
}

export function Formulaire({
  champs, valeurs = {}, creation, onEnregistrer, onSupprimer, confirmationSuppression, children, avantBoutons, libelleBouton,
}: Props) {
  const initial = Object.fromEntries(champs.map((c) => [c.nom, versEtat(c, valeurs[c.nom])]));
  const [etat, setEtat] = useState<Record<string, Etat>>(initial);
  // Les valeurs ont changé dans l'API (ex. après « Enregistrer ») : le formulaire repart de ce qui est en base
  const cleInitial = JSON.stringify(initial);
  const [base, setBase] = useState(cleInitial);
  if (base !== cleInitial) {
    setBase(cleInitial);
    if (!creation) setEtat(initial);
  }
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const idForm = useId();

  const modifies = champs.filter((c) => !pareil(etat[c.nom], initial[c.nom]));
  const changer = (nom: string, v: Etat) => {
    setEtat((e) => {
      const suite = { ...e, [nom]: v };
      // un choix qui dépend de ce champ (ex. le thème quand la matière change) n'est plus valable : on le vide
      for (const c of champs) {
        if (c.choixSelon?.champ === nom && !choixDe(c, suite).some((o) => String(o.valeur) === suite[c.nom])) suite[c.nom] = '';
      }
      return suite;
    });
    setMessage(null);
  };

  const lancer = async (action: () => Promise<unknown>, reussite: string) => {
    setEnvoi(true);
    setMessage(null);
    try {
      await action();
      setMessage({ ok: true, texte: reussite });
      return true;
    } catch (e) {
      setMessage({ ok: false, texte: (e as Error).message });
      return false;
    } finally {
      setEnvoi(false);
    }
  };

  const envoyer = async (ev: FormEvent) => {
    ev.preventDefault();
    const aEnvoyer = creation
      ? champs.filter((c) => etat[c.nom] !== '') // en création : tous les champs remplis
      : modifies;
    const donnees = Object.fromEntries(aEnvoyer.map((c) => [c.nom, versEnvoi(c, etat[c.nom])]));
    const ok = await lancer(() => onEnregistrer(donnees), creation ? 'Ajouté ✓' : 'Enregistré ✓');
    if (ok && creation) setEtat(initial);
  };

  const supprimer = () => {
    if (onSupprimer && confirm(confirmationSuppression ?? 'Supprimer ?')) lancer(onSupprimer, 'Supprimé ✓');
  };

  return (
    <form className="formulaire" onSubmit={envoyer}>
      <div className="champs">
        {champs.map((c) => (
          <Saisie key={c.nom} id={`${idForm}-${c.nom}`} champ={c} choix={choixDe(c, etat)} valeur={etat[c.nom]} onChange={(v) => changer(c.nom, v)} />
        ))}
      </div>
      {avantBoutons}
      <div className="actions">
        <button className="bouton" disabled={envoi || (!creation && !modifies.length)}>
          {libelleBouton ?? (creation ? 'Ajouter' : 'Enregistrer')}
        </button>
        {!creation && modifies.length > 0 && (
          <button type="button" className="bouton secondaire" onClick={() => { setEtat(initial); setMessage(null); }}>
            Annuler les changements
          </button>
        )}
        {onSupprimer && (
          <button type="button" className="bouton danger" disabled={envoi} onClick={supprimer}>Supprimer</button>
        )}
        {message && <span role="status" className={message.ok ? 'succes' : 'erreur'}>{message.texte}</span>}
      </div>
      {children}
    </form>
  );
}

function Saisie({ id, champ: c, choix, valeur, onChange }: {
  id: string; champ: ChampForm; choix: Choix[]; valeur: Etat; onChange: (v: Etat) => void;
}) {
  const classe = `champ ${c.large || ['long', 'multi', 'reponses', 'grille', 'niveaux'].includes(c.type) ? 'large' : ''}`;
  const libelle = <>{c.libelle}{c.requis && <span className="requis" aria-hidden="true"> *</span>}</>;
  const aide = c.aide && <small className="muet">{c.aide}</small>;

  if (c.type === 'bool') {
    return (
      <label className={`${classe} case`}>
        <input type="checkbox" checked={valeur as boolean} onChange={(e) => onChange(e.target.checked)} /> {c.libelle}
      </label>
    );
  }
  if (c.type === 'reponses') {
    const lignes = valeur as LigneReponse[];
    const changerLigne = (i: number, l: Partial<LigneReponse>) =>
      onChange(lignes.map((r, j) => (j === i ? { ...r, ...l } : l.correcte ? { ...r, correcte: false } : r)));
    return (
      <fieldset className={`${classe} multi reponses`}>
        <legend>{libelle}</legend>
        {aide}
        <div className="lignes-reponses">
          {lignes.map((r, i) => (
            <div key={i} className={`reponse ${r.correcte ? 'bonne' : ''}`}>
              <label className="case" title="Bonne réponse">
                <input type="radio" name={id} checked={r.correcte} onChange={() => changerLigne(i, { correcte: true })} />
                {String.fromCharCode(65 + i)}{r.correcte ? ' · bonne réponse' : ''}
              </label>
              <input aria-label={`Réponse ${String.fromCharCode(65 + i)}`} value={r.texte}
                placeholder={i === NB_REPONSES - 1 ? 'Facultative (QCM à 3 réponses)' : ''}
                onChange={(e) => changerLigne(i, { texte: e.target.value })} />
            </div>
          ))}
        </div>
      </fieldset>
    );
  }
  if (c.type === 'grille') {
    const lignes = valeur as LigneCritere[];
    const total = lignes.reduce((t, g) => t + (Number(g.points.replace(',', '.')) || 0), 0);
    const changerLigne = (i: number, l: Partial<LigneCritere>) => onChange(lignes.map((g, j) => (j === i ? { ...g, ...l } : g)));
    return (
      <fieldset className={`${classe} multi grille`}>
        <legend>{libelle}</legend>
        {aide}
        {lignes.map((g, i) => (
          <div key={i} className="critere">
            <input aria-label={`Critère ${i + 1}`} placeholder="Critère (ex. Introduction)" value={g.critere} onChange={(e) => changerLigne(i, { critere: e.target.value })} />
            <input aria-label={`Points du critère ${i + 1}`} placeholder="Points" inputMode="decimal" value={g.points} onChange={(e) => changerLigne(i, { points: e.target.value })} />
            <button type="button" className="bouton secondaire petit" onClick={() => onChange(lignes.filter((_, j) => j !== i))}>Enlever</button>
          </div>
        ))}
        <div className="actions">
          <button type="button" className="bouton secondaire petit" onClick={() => onChange([...lignes, { critere: '', points: '' }])}>+ Ajouter un critère</button>
          <span className={total === 20 ? 'succes' : 'muet'}>Total : {Math.round(total * 100) / 100} / 20 points</span>
        </div>
      </fieldset>
    );
  }
  if (c.type === 'niveaux') {
    const lignes = valeur as LigneNiveau[];
    const changerLigne = (i: number, l: Partial<LigneNiveau>) => onChange(lignes.map((n, j) => (j === i ? { ...n, ...l } : n)));
    return (
      <fieldset className={`${classe} multi grille`}>
        <legend>{libelle}</legend>
        {aide}
        {lignes.map((n, i) => (
          <div key={i} className="critere">
            <input aria-label={`Nom du niveau ${i + 1}`} placeholder="Nom (ex. Moyen)" value={n.nom} onChange={(e) => changerLigne(i, { nom: e.target.value })} />
            <input aria-label={`Seuil du niveau ${i + 1} en %`} placeholder="à partir de … %" inputMode="numeric" value={n.min} onChange={(e) => changerLigne(i, { min: e.target.value })} />
            <button type="button" className="bouton secondaire petit" onClick={() => onChange(lignes.filter((_, j) => j !== i))}>Enlever</button>
          </div>
        ))}
        <div className="actions">
          <button type="button" className="bouton secondaire petit" disabled={lignes.length >= 5} onClick={() => onChange([...lignes, { nom: '', min: '' }])}>+ Ajouter un niveau</button>
        </div>
      </fieldset>
    );
  }
  if (c.type === 'multi') {
    const coches = valeur as string[];
    return (
      <fieldset className={`${classe} multi`}>
        <legend>{libelle}</legend>
        {aide}
        <div className="cases">
          {choix.map((o) => {
            const v = String(o.valeur);
            return (
              <label key={v} className="case">
                <input type="checkbox" checked={coches.includes(v)}
                  onChange={(e) => onChange(e.target.checked ? [...coches, v].sort() : coches.filter((x) => x !== v))} />
                {o.libelle}
              </label>
            );
          })}
          {!choix.length && <span className="muet">Aucun choix possible pour l'instant.</span>}
        </div>
      </fieldset>
    );
  }

  const commun = { id, required: c.requis, value: valeur as string };
  let saisie: ReactNode;
  if (c.type === 'long') {
    saisie = <textarea {...commun} rows={3} onChange={(e) => onChange(e.target.value)} />;
  } else if (c.type === 'choix') {
    saisie = (
      <select {...commun} onChange={(e) => onChange(e.target.value)}>
        {(c.vide !== undefined || valeur === '') && <option value="">{c.vide ?? '— choisir —'}</option>}
        {choix.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
      </select>
    );
  } else {
    const type = { texte: 'text', url: 'url', entier: 'number', nombre: 'text', date: 'date' }[c.type];
    saisie = (
      <input {...commun} type={type} step={c.type === 'entier' ? 1 : undefined}
        inputMode={c.type === 'nombre' ? 'decimal' : undefined} onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <div className={classe}>
      <label htmlFor={id}>{libelle}</label>
      {saisie}
      {aide}
    </div>
  );
}
