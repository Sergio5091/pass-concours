// Règles de la connexion du candidat : numéro, code à 6 chiffres, durées et limites.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { ErreurSaisie } from '../admin/saisie';

export const DUREE_CODE_MIN = 10;          // un code vaut 10 minutes
export const ATTENTE_RENVOI_S = 60;        // « Renvoyer dans 0:59 » : un nouveau code au plus chaque minute
export const CODES_PAR_HEURE = 5;          // au plus 5 codes par heure pour un même numéro (le coût des SMS)
export const ESSAIS_MAX = 3;               // 3 codes faux : le numéro est bloqué
export const BLOCAGE_MIN = 15;             // … pendant 15 minutes
export const DUREE_SESSION = '60 days';    // l'application reste connectée 60 jours après la dernière ouverture

/**
 * Numéro béninois : 10 chiffres qui commencent par 01 (numérotation depuis le 30 novembre 2024).
 * « 01 97 00 00 00 », « 0197000000 », « +229 01 97 00 00 00 », « 00229… » → « +2290197000000 »
 */
export function normaliserTelephone(brut: unknown): string {
  let t = String(brut ?? '').replace(/[\s.\-()]/g, '');
  if (t.startsWith('00229')) t = `+${t.slice(2)}`;
  if (t.startsWith('+229')) t = t.slice(4);
  if (!/^01\d{8}$/.test(t)) {
    throw new ErreurSaisie('Numéro invalide : il faut un numéro béninois à 10 chiffres qui commence par 01 (ex. 01 97 00 00 00)');
  }
  return `+229${t}`;
}

/** Un code à 6 chiffres, tiré au hasard de façon sûre (000000 à 999999). */
export const nouveauCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** L'empreinte du code (gardée en base). Le numéro entre dans le calcul : un code ne vaut que pour son numéro. */
export const hacherCode = (telephone: string, code: string) =>
  createHash('sha256').update(`${telephone}:${code}`).digest('hex');

/** Compare deux empreintes à temps constant. */
export function memeEmpreinte(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Le texte du SMS. Court (1 SMS = 160 caractères), sans accent pour éviter les SMS coupés en deux. */
export const texteSms = (code: string) =>
  `Pass Concours : ton code est ${code}. Il expire dans ${DUREE_CODE_MIN} minutes. Ne le donne a personne.`;

// Limite par adresse IP, en mémoire : 20 demandes de code par heure (contre un robot qui viderait le crédit SMS).
const PAR_IP = 20;
const parIp = new Map<string, { n: number; depuis: number }>();
export function tropDeDemandes(ip: string): boolean {
  const maintenant = Date.now();
  const e = parIp.get(ip);
  if (!e || maintenant - e.depuis > 3_600_000) {
    parIp.set(ip, { n: 1, depuis: maintenant });
    return false;
  }
  e.n++;
  return e.n > PAR_IP;
}
/** Pour les tests */
export const oublierLimitesIp = () => parIp.clear();
