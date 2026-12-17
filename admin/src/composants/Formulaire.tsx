// Un formulaire réutilisable : décrit par une liste de champs, il sert pour un concours, un profil,
// une étape, une épreuve ou une pièce.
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
  type: 'texte' | 'long' | 'entier' | 'nombre' | 'date' | 'url' | 'bool' | 'choix' | 'multi';
  choix?: Choix[];
  vide?: string;     // pour « choix » : libellé du choix vide (ex. « Tous les profils ») ; absent = pas de choix vide
  requis?: boolean;
  large?: boolean;   // prend toute la largeur
  aide?: string;
}

type Donnees = Record<string, unknown>;
type Etat = string | boolean | string[];

// Ce que l'API renvoie → ce que les champs affichent
function versEtat(c: ChampForm, v: unknown): Etat {
  if (c.type === 'bool') return Boolean(v);
  if (c.type === 'multi') return ((v as unknown[] | null) ?? []).map(String).sort();
  return v === null || v === undefined ? '' : String(v);
}
// Ce que les champs affichent → ce qu'on envoie à l'API (« vide » devient null)
function versEnvoi(c: ChampForm, e: Etat): unknown {
  if (c.type === 'multi') return (e as string[]).map(Number);
  if (typeof e === 'boolean') return e;
  return (e as string).trim() === '' ? null : e;
}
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
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const idForm = useId();

  const modifies = champs.filter((c) => !pareil(etat[c.nom], initial[c.nom]));
  const changer = (nom: string, v: Etat) => {
    setEtat((e) => ({ ...e, [nom]: v }));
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
          <Saisie key={c.nom} id={`${idForm}-${c.nom}`} champ={c} valeur={etat[c.nom]} onChange={(v) => changer(c.nom, v)} />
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

function Saisie({ id, champ: c, valeur, onChange }: { id: string; champ: ChampForm; valeur: Etat; onChange: (v: Etat) => void }) {
  const classe = `champ ${c.large || c.type === 'long' || c.type === 'multi' ? 'large' : ''}`;
  const libelle = <>{c.libelle}{c.requis && <span className="requis" aria-hidden="true"> *</span>}</>;
  const aide = c.aide && <small className="muet">{c.aide}</small>;

  if (c.type === 'bool') {
    return (
      <label className={`${classe} case`}>
        <input type="checkbox" checked={valeur as boolean} onChange={(e) => onChange(e.target.checked)} /> {c.libelle}
      </label>
    );
  }
  if (c.type === 'multi') {
    const coches = valeur as string[];
    return (
      <fieldset className={`${classe} multi`}>
        <legend>{libelle}</legend>
        {aide}
        <div className="cases">
          {(c.choix ?? []).map((o) => {
            const v = String(o.valeur);
            return (
              <label key={v} className="case">
                <input type="checkbox" checked={coches.includes(v)}
                  onChange={(e) => onChange(e.target.checked ? [...coches, v].sort() : coches.filter((x) => x !== v))} />
                {o.libelle}
              </label>
            );
          })}
          {!c.choix?.length && <span className="muet">Aucun choix possible pour l'instant.</span>}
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
        {(c.choix ?? []).map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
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
