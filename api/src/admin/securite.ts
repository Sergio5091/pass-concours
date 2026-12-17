// Mots de passe et codes de session du back-office.
// Tout utilise le module crypto de Node : aucun module en plus à installer.
import { randomBytes, scrypt, createHash, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// Une session reste ouverte 7 jours après la dernière action, puis il faut se reconnecter.
export const DUREE_SESSION = '7 days';
export const LONGUEUR_MIN_MOT_DE_PASSE = 10;

// scrypt est volontairement lent : essayer des millions de mots de passe coûterait trop cher.
const PARAMS = { N: 32768, r: 8, p: 1 };
const TAILLE = 64;

function deriver(motDePasse: string, sel: Buffer, o: ScryptOptions & { N: number }): Promise<Buffer> {
  return new Promise((ok, ko) =>
    scrypt(motDePasse, sel, TAILLE, { ...o, maxmem: 128 * o.N * (o.r ?? 8) * 2 }, (e, cle) => (e ? ko(e) : ok(cle)))
  );
}

/** Chiffre un mot de passe pour la base. Résultat : « scrypt$N$r$p$sel$empreinte » */
export async function hacherMotDePasse(motDePasse: string): Promise<string> {
  const sel = randomBytes(16);
  const cle = await deriver(motDePasse, sel, PARAMS);
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, sel.toString('base64'), cle.toString('base64')].join('$');
}

/** Vrai si le mot de passe correspond à ce qui est enregistré. */
export async function verifierMotDePasse(motDePasse: string, enregistre: string): Promise<boolean> {
  const [algo, N, r, p, sel, empreinte] = enregistre.split('$');
  if (algo !== 'scrypt' || !empreinte) return false;
  const attendu = Buffer.from(empreinte, 'base64');
  const cle = await deriver(motDePasse, Buffer.from(sel, 'base64'), { N: +N, r: +r, p: +p });
  return cle.length === attendu.length && timingSafeEqual(cle, attendu); // comparaison à temps constant
}

// Quand l'e-mail n'existe pas, on vérifie quand même un faux mot de passe :
// la réponse prend le même temps, et on ne peut pas deviner quels e-mails ont un compte.
let factice: Promise<string> | undefined;
export const hachageFactice = () => (factice ??= hacherMotDePasse(randomBytes(16).toString('hex')));

/** Un nouveau code de session : 32 octets aléatoires, donnés une seule fois au navigateur. */
export const nouveauJeton = () => randomBytes(32).toString('base64url');

/** L'empreinte du code, seule chose gardée en base. */
export const hacherJeton = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

// ── Limite des essais de connexion : 5 échecs en 15 minutes pour un même e-mail depuis une même adresse ──
const ESSAIS_MAX = 5;
const FENETRE_MS = 15 * 60 * 1000;
const echecs = new Map<string, { n: number; depuis: number }>();

export function tropDEssais(cle: string): boolean {
  const e = echecs.get(cle);
  if (e && Date.now() - e.depuis > FENETRE_MS) echecs.delete(cle);
  return (echecs.get(cle)?.n ?? 0) >= ESSAIS_MAX;
}
export function noterEchec(cle: string) {
  const e = echecs.get(cle);
  if (e) e.n++;
  else echecs.set(cle, { n: 1, depuis: Date.now() });
}
export const oublierEchecs = (cle: string) => echecs.delete(cle);
