// Petites fonctions pour appeler l'API depuis le back-office
import type {
  Admin, CommuniqueAdmin, ConcoursAdminDetail, ConcoursAdminResume, DemandeTirage, FiltreContenu, ListeContenu, Matiere, MatiereAdmin,
  QuizAdmin, QuizResume, ReponseAlerte, ReponseConnexion, ResultatImport, ResultatTirage, StatutContenu, TypeQuiz,
} from '@pass-concours/shared';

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

// ── Concours (back-office : publiés et non publiés) ──
export const listeConcours = (pays = 'BJ') => appeler<ConcoursAdminResume[]>(`/admin/concours?pays=${pays}`);
export const ficheConcours = (id: number) => appeler<ConcoursAdminDetail>(`/admin/concours/${id}`);
export const listeMatieres = () => appeler<Matiere[]>('/admin/matieres');

// ── Écriture : créer, modifier, supprimer (ex. creer('/admin/concours/7/profils', {...})) ──
const envoyer = <T,>(method: string, chemin: string, corps?: unknown) =>
  appeler<T>(chemin, { method, body: corps === undefined ? undefined : JSON.stringify(corps) });
export const creer = (chemin: string, donnees: unknown) => envoyer<{ id: number }>('POST', chemin, donnees);
export const modifier = (chemin: string, donnees: unknown) => envoyer<null>('PATCH', chemin, donnees);
export const supprimer = (chemin: string) => envoyer<null>('DELETE', chemin);

// ── Communiqués (B2) ──
export const listeCommuniques = (concoursId: number) => appeler<CommuniqueAdmin[]>(`/admin/concours/${concoursId}/communiques`);
export const modifierCommunique = (id: number, donnees: unknown) => envoyer<null>('PUT', `/admin/communiques/${id}`, donnees);
/** Enregistre l'alerte ; renvoie le nombre de candidats qui suivent le concours. */
export const alerter = (id: number) => envoyer<ReponseAlerte>('POST', `/admin/communiques/${id}/alerter`);

// ── Contenu (B3) : matières, QCM (questions), exercices, sujets ──
export type CheminContenu = 'questions' | 'exercices' | 'sujets';
export const matieresDetail = () => appeler<MatiereAdmin[]>('/admin/matieres/detail');

export interface FiltresContenu { statut: FiltreContenu; matiere_id?: number | null; q?: string; page?: number }
export function listeContenu(chemin: CheminContenu, f: FiltresContenu) {
  const p = new URLSearchParams({ statut: f.statut, page: String(f.page ?? 1) });
  if (f.matiere_id) p.set('matiere_id', String(f.matiere_id));
  if (f.q?.trim()) p.set('q', f.q.trim());
  return appeler<ListeContenu>(`/admin/${chemin}?${p}`);
}
export const ficheContenu = <T,>(chemin: CheminContenu, id: number) => appeler<T>(`/admin/${chemin}/${id}`);
export const changerStatut = (chemin: CheminContenu, id: number, statut: StatutContenu) =>
  envoyer<null>('POST', `/admin/${chemin}/${id}/statut`, { statut });
/** essai = true : vérifie seulement ; false : importe tout (s'il n'y a aucune erreur) */
export const importer = (chemin: CheminContenu, csv: string, essai: boolean) =>
  envoyer<ResultatImport>('POST', `/admin/${chemin}/import`, { csv, essai });

// ── Quiz et tests de niveau (faits de QCM déjà saisis) ──
export const listeQuiz = (type: TypeQuiz) => appeler<QuizResume[]>(`/admin/quiz?type=${type}`);
export const ficheQuiz = (id: number) => appeler<QuizAdmin>(`/admin/quiz/${id}`);
export const changerStatutQuiz = (id: number, statut: StatutContenu) => envoyer<null>('POST', `/admin/quiz/${id}/statut`, { statut });
/** Remplace la liste des questions du quiz, dans cet ordre */
export const ecrireQuestionsQuiz = (id: number, questionIds: number[]) =>
  envoyer<null>('PUT', `/admin/quiz/${id}/questions`, { question_ids: questionIds });
/** Ajoute à la fin des QCM tirés au hasard */
export const tirerQuestions = (id: number, demande: DemandeTirage) => envoyer<ResultatTirage>('POST', `/admin/quiz/${id}/tirage`, demande);
