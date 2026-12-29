// Mise en forme des textes montrés au candidat : dates, durées, montants, âges.
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** '2026-07-18' → '18 juillet 2026'. On découpe le texte : new Date() pourrait décaler d'un jour selon le fuseau. */
export function dateFr(iso: string): string {
  const [annee, mois, jour] = iso.split('-').map(Number);
  return `${jour === 1 ? '1er' : jour} ${MOIS[mois - 1]} ${annee}`;
}

/** Une période, dont l'une ou l'autre date peut manquer ; null si aucune n'est connue */
export function periode(debut: string | null, fin: string | null): string | null {
  if (debut && fin && debut !== fin) return `Du ${dateFr(debut)} au ${dateFr(fin)}`;
  if (debut) return `Le ${dateFr(debut)}`;
  if (fin) return `Jusqu’au ${dateFr(fin)}`;
  return null;
}

/** 180 → '3 h', 90 → '1 h 30', 45 → '45 min' */
export function duree(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** 1500 → '1 500' (espace insécable) */
export const nombre = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00A0');

/** Pour la recherche : « Forêts » → « forets » */
export const sansAccents = (texte: string) => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const pluriel = (n: number, mot: string) => `${nombre(n)} ${mot}${n > 1 ? 's' : ''}`;

export function age(min: number | null, max: number | null): string | null {
  if (min != null && max != null) return `${min} à ${max} ans`;
  if (max != null) return `${max} ans au plus`;
  if (min != null) return `${min} ans au moins`;
  return null;
}
