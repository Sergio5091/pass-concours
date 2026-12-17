// Petites fonctions pour appeler l'API depuis le back-office
import type { ConcoursResume, ConcoursDetail } from '@pass-concours/shared';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

async function lire<T>(chemin: string): Promise<T> {
  const r = await fetch(API + chemin);
  if (!r.ok) throw new Error(`Erreur ${r.status} sur ${chemin}`);
  return r.json() as Promise<T>;
}

export const listeConcours = (pays = 'BJ') => lire<ConcoursResume[]>(`/concours?pays=${pays}`);
export const ficheConcours = (id: number) => lire<ConcoursDetail>(`/concours/${id}`);
