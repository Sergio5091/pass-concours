// Petites fonctions pour appeler l'API depuis le back-office
import type { Admin, ConcoursResume, ConcoursDetail, ReponseConnexion } from '@pass-concours/shared';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

// Le code de session est gardé dans le navigateur jusqu'à la déconnexion.
const CLE_JETON = 'pass-concours-admin-jeton';
export const estConnecte = () => localStorage.getItem(CLE_JETON) !== null;

// Appelée quand l'API répond 401 (session expirée ou fermée à distance) : App revient à l'écran de connexion.
let quandDeconnecte = () => {};
export const surDeconnexion = (f: () => void) => { quandDeconnecte = f; };

async function appeler<T>(chemin: string, options: RequestInit = {}): Promise<T> {
  const jeton = localStorage.getItem(CLE_JETON);
  const r = await fetch(API + chemin, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}),
      ...options.headers,
    },
  });
  if (r.status === 401 && jeton && chemin !== '/admin/connexion') {
    localStorage.removeItem(CLE_JETON);
    quandDeconnecte();
  }
  const corps = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw new Error(corps?.erreur ?? `Erreur ${r.status} sur ${chemin}`);
  return corps as T;
}

// ── Connexion ──
export async function connexion(email: string, motDePasse: string): Promise<Admin> {
  const r = await appeler<ReponseConnexion>('/admin/connexion', {
    method: 'POST',
    body: JSON.stringify({ email, mot_de_passe: motDePasse }),
  });
  localStorage.setItem(CLE_JETON, r.jeton);
  return r.admin;
}
export const moi = () => appeler<Admin>('/admin/moi');
export async function deconnexion() {
  try {
    await appeler<null>('/admin/deconnexion', { method: 'POST' });
  } finally {
    localStorage.removeItem(CLE_JETON); // même si l'API ne répond pas
  }
}

// ── Concours ──
export const listeConcours = (pays = 'BJ') => appeler<ConcoursResume[]>(`/concours?pays=${pays}`);
export const ficheConcours = (id: number) => appeler<ConcoursDetail>(`/concours/${id}`);
