// Les « formes » des données, écrites une seule fois et utilisées par l'API, le back-office et l'application.
// Si tu ajoutes un champ ici, TypeScript te montre tous les endroits à mettre à jour.

export type StatutConcours = 'a_venir' | 'inscriptions_ouvertes' | 'en_cours' | 'termine';
export type TypePhase = 'dossier' | 'sport' | 'psychotechnique' | 'ecrit' | 'oral' | 'entretien' | 'pratique' | 'visite_medicale';
export type FormatEpreuve = 'qcm' | 'redaction' | 'sportive' | 'pratique' | 'orale' | 'psychotechnique';

/** Un concours dans la liste (écran Catalogue, site web) */
export interface ConcoursResume {
  id: number;
  pays: string;            // 'BJ'
  nom: string;
  organisme: string;
  annee_titre: number | null;
  statut: StatutConcours;
  date_fin_dossier: string | null; // '2025-11-28'
  places: number | null;           // total de tous les profils
  nb_profils: number;
}

export interface Epreuve {
  id: number;
  profil_id: number | null; // vide = commune à tous les profils
  intitule: string;
  format: FormatEpreuve;
  duree_minutes: number | null;
  coefficient: number | null;
  note_eliminatoire: number | null;
  details: string | null;
  matieres: string[];
}

export interface Phase {
  id: number;
  ordre: number;
  type: TypePhase;
  nom: string;
  eliminatoire: boolean;
  profil_ids: number[];     // les profils qui passent cette phase
  date_debut: string | null;
  date_fin: string | null;
  epreuves: Epreuve[];
}

export interface Profil {
  id: number;
  nom: string;
  mode_recrutement: string;
  diplome_requis: string;
  age_min: number | null;
  age_max: number | null;
  places: number | null;
  frais_inscription: number | null;
  conditions_autres: string | null;
}

export interface Piece {
  id: number;
  libelle: string;
  obligatoire: boolean;
  profil_id: number | null; // vide = pour tous les profils
}

export interface Communique {
  id: number;
  titre: string;
  date_publication: string | null;
  url: string | null;
  resume: string | null;
}

/** La fiche complète d'un concours (écran Fiche du concours) */
export interface ConcoursDetail extends ConcoursResume {
  description: string | null;
  url_inscription: string | null;
  date_debut_dossier: string | null;
  profils: Profil[];
  phases: Phase[];
  pieces: Piece[];
  communiques: Communique[];
}

export const LIBELLE_STATUT: Record<StatutConcours, string> = {
  a_venir: 'Annoncé',
  inscriptions_ouvertes: 'Inscriptions ouvertes',
  en_cours: 'En cours',
  termine: 'Terminé',
};

// ─────────────────────────────────────────────
// Back-office : les comptes de l'équipe
// ─────────────────────────────────────────────
/** admin : tout, y compris les comptes et les sessions des autres ; redacteur : le contenu */
export type RoleAdmin = 'admin' | 'redacteur';

export interface Admin {
  id: number;
  email: string;
  nom: string;
  role: RoleAdmin;
}

/** Réponse de POST /admin/connexion */
export interface ReponseConnexion {
  jeton: string; // à envoyer ensuite dans l'en-tête « Authorization: Bearer <jeton> »
  admin: Admin;
}

/** Une connexion ouverte au back-office (GET /admin/sessions) */
export interface SessionAdmin {
  id: number;
  admin_id: number;
  admin_nom: string;
  admin_email: string;
  cree_le: string;
  derniere_activite: string;
  expire_le: string;
  adresse_ip: string | null;
  navigateur: string | null;
  actuelle: boolean; // la session de celui qui demande
}

// ─────────────────────────────────────────────
// Back-office : saisie des concours (B1)
// ─────────────────────────────────────────────
export const LIBELLE_TYPE_PHASE: Record<TypePhase, string> = {
  dossier: 'Dépôt des dossiers',
  sport: 'Épreuves sportives',
  psychotechnique: 'Test psychotechnique',
  ecrit: 'Épreuves écrites',
  oral: 'Oral',
  entretien: 'Entretien',
  pratique: 'Épreuve pratique',
  visite_medicale: 'Visite médicale',
};

export const LIBELLE_FORMAT: Record<FormatEpreuve, string> = {
  qcm: 'QCM',
  redaction: 'Rédaction',
  sportive: 'Sportive',
  pratique: 'Pratique',
  orale: 'Orale',
  psychotechnique: 'Psychotechnique',
};

// Les valeurs permises, dans l'ordre d'affichage (servent aussi à l'API pour vérifier la saisie)
export const STATUTS_CONCOURS = Object.keys(LIBELLE_STATUT) as StatutConcours[];
export const TYPES_PHASE = Object.keys(LIBELLE_TYPE_PHASE) as TypePhase[];
export const FORMATS_EPREUVE = Object.keys(LIBELLE_FORMAT) as FormatEpreuve[];

/** Un concours dans la liste du back-office : publiés et non publiés */
export interface ConcoursAdminResume extends ConcoursResume {
  publie: boolean;
  modifie_le: string;
  nb_suiveurs: number; // candidats qui suivent ce concours (ceux qu'une alerte préviendrait)
}

export interface ProfilAdmin extends Profil {
  date_reference_age: string | null;
}

export interface EpreuveAdmin extends Epreuve {
  ordre: number;
  matiere_ids: number[];
}

export interface PhaseAdmin extends Omit<Phase, 'epreuves'> {
  lieu: string | null;
  description: string | null;
  epreuves: EpreuveAdmin[];
}

export interface PieceAdmin extends Piece {
  ordre: number;
}

/** La fiche complète, telle que le back-office la modifie (GET /admin/concours/:id) */
export interface ConcoursAdminDetail extends ConcoursAdminResume {
  description: string | null;
  url_inscription: string | null;
  date_debut_dossier: string | null;
  profils: ProfilAdmin[];
  phases: PhaseAdmin[];
  pieces: PieceAdmin[];
  communiques: Communique[];
}

export interface Matiere {
  id: number;
  nom: string;
}

// ─────────────────────────────────────────────
// Back-office : les communiqués (B2)
// ─────────────────────────────────────────────
/** Un communiqué tel que le back-office le gère (GET /admin/concours/:id/communiques) */
export interface CommuniqueAdmin extends Communique {
  numero: string | null;
  alerte_envoyee: boolean;
  alerte_le: string | null;            // vide pour les communiqués saisis avant le back-office
  alerte_destinataires: number | null; // nombre de candidats prévenus
}

/** Réponse de POST /admin/communiques/:id/alerter */
export interface ReponseAlerte {
  destinataires: number;
  /** false tant que les notifications (Expo, WhatsApp) ne sont pas branchées : l'alerte est seulement enregistrée */
  envoi_reel: boolean;
}

// ─────────────────────────────────────────────
// Back-office : le contenu (B3) — QCM, exercices, sujets de rédaction, matières et thèmes
// ─────────────────────────────────────────────
/** Circuit du cahier des charges : rédigé (brouillon) → relu (à relire) → publié. « Retiré » = plus visible, gardé pour l'historique. */
export type StatutContenu = 'brouillon' | 'a_relire' | 'publiee' | 'retiree';
export const LIBELLE_STATUT_CONTENU: Record<StatutContenu, string> = {
  brouillon: 'Brouillon',
  a_relire: 'À relire',
  publiee: 'En ligne',
  retiree: 'Retiré',
};
export const STATUTS_CONTENU = Object.keys(LIBELLE_STATUT_CONTENU) as StatutContenu[];

export type TypeRedaction = 'dissertation' | 'composition' | 'cas_pratique';
export const LIBELLE_TYPE_REDACTION: Record<TypeRedaction, string> = {
  dissertation: 'Dissertation',
  composition: 'Composition',
  cas_pratique: 'Cas pratique',
};
export const TYPES_REDACTION = Object.keys(LIBELLE_TYPE_REDACTION) as TypeRedaction[];

export const LIBELLE_DIFFICULTE: Record<number, string> = { 1: 'Facile', 2: 'Moyen', 3: 'Difficile' };

export interface Theme {
  id: number;
  matiere_id: number;
  nom: string;
  ordre: number;
}

/** Compteur d'un type de contenu dans une matière */
export interface CompteContenu {
  total: number;
  en_ligne: number;
}

/** Une matière dans la page Matières (B4) */
export interface MatiereAdmin extends Matiere {
  slug: string;
  themes: Theme[];
  concours: string[]; // les concours dont une épreuve utilise cette matière
  qcm: CompteContenu;
  exercices: CompteContenu;
  sujets: CompteContenu;
}

/** Une ligne des listes QCM / exercices / sujets */
export interface ContenuResume {
  id: number;
  matiere_id: number;
  matiere: string;
  theme_id: number | null;
  theme: string | null;
  extrait: string;      // le début de l'énoncé (ou du sujet)
  statut: StatutContenu;
  difficulte: number | null; // vide pour les sujets
  type: TypeRedaction | null; // sujets seulement
  gratuit: boolean;
  signalements: number; // signalements pas encore traités (QCM seulement)
  modifie_le: string;
}

export type FiltreContenu = StatutContenu | 'toutes' | 'signalees';

/** GET /admin/questions (ou exercices, sujets) */
export interface ListeContenu {
  elements: ContenuResume[];
  total: number; // nombre d'éléments qui correspondent au filtre (la liste est coupée par pages)
  compte: Record<FiltreContenu, number>;
}

/** Le suivi commun à tout contenu */
export interface SuiviContenu {
  statut: StatutContenu;
  cree_le: string;
  modifie_le: string;
  cree_par_nom: string | null;
  publie_par_nom: string | null;
  publie_le: string | null;
}

export interface ReponseQcm {
  id?: number;
  texte: string;
  correcte: boolean;
}

export interface QuestionAdmin extends SuiviContenu {
  id: number;
  matiere_id: number;
  theme_id: number | null;
  enonce: string;
  explication: string;
  difficulte: number;
  source: string | null;
  gratuite: boolean;
  reponses: ReponseQcm[];
  signalements: { id: number; message: string; cree_le: string }[]; // pas encore traités
}

export interface ExerciceAdmin extends SuiviContenu {
  id: number;
  matiere_id: number;
  theme_id: number | null;
  enonce: string;
  correction: string;
  resultat: string | null;
  difficulte: number;
  source: string | null;
  gratuit: boolean;
}

export interface CritereGrille {
  critere: string;
  points: number;
}

export interface SujetAdmin extends SuiviContenu {
  id: number;
  matiere_id: number;
  theme_id: number | null;
  type: TypeRedaction;
  sujet: string;
  plan_corrige: string;
  copie_modele: string | null;
  grille_criteres: CritereGrille[];
  duree_minutes: number | null;
  source: string | null;
  gratuit: boolean;
}

/** POST /admin/questions/import (ou exercices) : vérification seule (essai) ou import réel */
export interface ResultatImport {
  lignes: number;                          // lignes de contenu lues dans le fichier
  importes: number;                        // 0 tant que c'est un essai ou s'il y a des erreurs
  erreurs: { ligne: number; message: string }[];
  themes_crees: string[];                  // « Matière › Thème » créés (ou à créer) par l'import
}

// ─────────────────────────────────────────────
// Back-office : les quiz et les tests de niveau (faits de QCM déjà saisis)
// ─────────────────────────────────────────────
/** Un quiz = une série courte de QCM ; un test de niveau = le test de positionnement du début (niveau par matière). */
export type TypeQuiz = 'quiz' | 'test_niveau';
export const LIBELLE_TYPE_QUIZ: Record<TypeQuiz, string> = { quiz: 'Quiz', test_niveau: 'Test de niveau' };
export const TYPES_QUIZ = Object.keys(LIBELLE_TYPE_QUIZ) as TypeQuiz[];

/** Règles de mise en ligne (vérifiées par l'API, affichées par le back-office) */
export const MIN_QUESTIONS: Record<TypeQuiz, number> = { quiz: 5, test_niveau: 10 };
export const MAX_QUESTIONS = 100;

/** Un niveau d'un test : atteint à partir de « min » % de bonnes réponses dans une matière */
export interface NiveauTest {
  nom: string;
  min: number;
}
/** Les niveaux proposés à la création d'un test de niveau */
export const NIVEAUX_PAR_DEFAUT: NiveauTest[] = [
  { nom: 'À renforcer', min: 0 },
  { nom: 'Moyen', min: 50 },
  { nom: 'Bon', min: 75 },
];

/** Une ligne de la liste des quiz (GET /admin/quiz?type=quiz) */
export interface QuizResume {
  id: number;
  type: TypeQuiz;
  titre: string;
  concours_id: number | null;
  concours: string | null;   // vide = pour tous les concours
  matiere_id: number | null;
  matiere: string | null;    // vide = plusieurs matières
  statut: StatutContenu;
  gratuit: boolean;
  duree_minutes: number | null;
  questions: number;         // nombre de QCM dans le quiz
  questions_en_ligne: number; // dont en ligne (il faut qu'elles le soient toutes pour publier le quiz)
  modifie_le: string;
}

/** Un QCM tel qu'il apparaît dans un quiz */
export interface QuestionDuQuiz {
  id: number;
  matiere_id: number;
  matiere: string;
  theme: string | null;
  extrait: string;
  difficulte: number;
  statut: StatutContenu;
}

/** GET /admin/quiz/:id */
export interface QuizAdmin extends SuiviContenu {
  id: number;
  type: TypeQuiz;
  titre: string;
  description: string | null;
  concours_id: number | null;
  matiere_id: number | null;
  duree_minutes: number | null;
  points_bonne: number;
  points_faute: number;
  melanger: boolean;
  niveaux: NiveauTest[];
  gratuit: boolean;
  questions: QuestionDuQuiz[];
  /** Les matières des épreuves écrites du concours choisi : la répartition conseillée d'un test de niveau */
  matieres_concours: { id: number; nom: string }[];
}

/** POST /admin/quiz/:id/tirage : ajouter au hasard des QCM d'une ou plusieurs matières */
export interface DemandeTirage {
  repartition: { matiere_id: number; nombre: number; theme_id?: number | null }[];
  difficulte?: number | null;        // seulement ce niveau
  seulement_en_ligne?: boolean;      // seulement des QCM déjà en ligne
}
export interface ResultatTirage {
  ajoutees: number;
  manques: { matiere: string; demandees: number; trouvees: number }[]; // pas assez de QCM disponibles
}

// ─────────────────────────────────────────────
// Back-office : tableau de bord, signalements, paiements et pass, codes promo
// ─────────────────────────────────────────────
/** GET /admin/tableau-de-bord */
export interface TableauDeBord {
  candidats: { total: number; nouveaux_7j: number; actifs_7j: number };
  /** Vide pour un rédacteur : l'argent est réservé aux administrateurs */
  ventes: { pass_vendus: number; montant_fcfa: number; ce_mois_fcfa: number; paiements_en_attente: number; paiements_echoues_7j: number } | null;
  contenu: { type: string; brouillon: number; a_relire: number; publiee: number; retiree: number }[]; // QCM, exercices, sujets, quiz
  signalements_a_traiter: number;
  /** Par concours publié : les candidats qui le suivent, les pass vendus, le contenu en ligne de ses matières */
  concours: {
    id: number; nom: string; statut: StatutConcours; date_fin_dossier: string | null;
    suiveurs: number; pass_vendus: number | null; qcm_en_ligne: number; test_niveau: boolean; // pass_vendus : vide pour un rédacteur
  }[];
}

/** Une ligne de la page Signalements */
export interface SignalementAdmin {
  id: number;
  question_id: number;
  question: string;      // le début de l'énoncé
  matiere: string;
  statut_question: StatutContenu;
  message: string;       // ce que le candidat a écrit
  candidat: string | null; // téléphone masqué (+229 •• •• 12 34)
  cree_le: string;
  traite: boolean;
  traite_le: string | null;
  traite_par_nom: string | null;
  reponse: string | null;
}
export interface ListeSignalements {
  elements: SignalementAdmin[];
  total: number;
  a_traiter: number;
  traites: number;
}

export type TypePass = 'un_concours' | 'trois_concours';
export const LIBELLE_TYPE_PASS: Record<TypePass, string> = { un_concours: 'Pass 1 concours', trois_concours: 'Pass 3 concours' };
export const TYPES_PASS = Object.keys(LIBELLE_TYPE_PASS) as TypePass[];
export const CONCOURS_PAR_PASS: Record<TypePass, number> = { un_concours: 1, trois_concours: 3 };

export type StatutPaiement = 'en_attente' | 'reussi' | 'echoue' | 'rembourse';
export const LIBELLE_STATUT_PAIEMENT: Record<StatutPaiement, string> = {
  en_attente: 'En attente', reussi: 'Réussi', echoue: 'Échoué', rembourse: 'Remboursé',
};
export const STATUTS_PAIEMENT = Object.keys(LIBELLE_STATUT_PAIEMENT) as StatutPaiement[];

/** Une ligne de la page Paiements */
export interface PaiementAdmin {
  id: number;
  candidat_id: number;
  telephone: string;
  candidat_nom: string | null;
  montant: number;
  operateur: string | null;
  prestataire: string;
  reference_externe: string;
  statut: StatutPaiement;
  code_promo: string | null;
  cree_le: string;
  confirme_le: string | null;
  confirme_par_nom: string | null;
  note_admin: string | null;
  pass_id: number | null;  // le pass activé par ce paiement, s'il y en a un
}
export interface ListePaiements {
  elements: PaiementAdmin[];
  total: number;
  compte: Record<StatutPaiement | 'tous', number>;
}

export interface PassAdmin {
  id: number;
  type: TypePass;
  concours: { id: number; nom: string }[];
  expire_le: string;
  cree_le: string;
  paiement_id: number | null;
  active_par_nom: string | null; // vide = acheté normalement
  motif: string | null;
  actif: boolean;                // pas encore expiré
}

/** GET /admin/candidats?q=… : la fiche d'un candidat, pour l'aider (paiement bloqué, pass) */
export interface CandidatAdmin {
  id: number;
  telephone: string;
  nom: string | null;
  pays: string;
  cree_le: string;
  concours_suivis: string[];
  pass: PassAdmin[];
  paiements: PaiementAdmin[];
}

/** Un code promo (page Codes promo) */
export interface CodePromoAdmin {
  id: number;
  code: string;
  reduction_pourcent: number | null;
  reduction_fcfa: number | null;
  concours_id: number | null;
  concours: string | null;       // vide = tous les concours
  utilisations_max: number | null; // vide = sans limite
  utilisations: number;
  valable_jusqu_au: string | null;
  actif: boolean;
  cree_le: string;
  ventes: number;                // paiements réussis avec ce code
  montant_fcfa: number;          // ce qu'ils ont rapporté
}

// ─────────────────────────────────────────────
// Le candidat : connexion par code SMS et profil (écrans A2, A3, A18)
// ─────────────────────────────────────────────

/** Les diplômes proposés dans le profil de départ (A3), du plus bas au plus haut */
export const DIPLOMES = [
  { code: 'bepc', libelle: 'BEPC' },
  { code: 'bac', libelle: 'BAC' },
  { code: 'bts_dut', libelle: 'BTS / DUT' },
  { code: 'licence', libelle: 'Licence' },
  { code: 'master', libelle: 'Master' },
] as const;
export type CodeDiplome = (typeof DIPLOMES)[number]['code'];

/** Réponse de POST /auth/code */
export interface ReponseCode {
  telephone: string;     // le numéro tel que le serveur l'a compris : +2290197000000
  expire_dans_s: number; // le code vaut 600 secondes
  renvoi_dans_s: number; // « Renvoyer dans 0:59 » : on peut redemander un code après ce délai
}

/** Le candidat connecté : GET /moi, PATCH /moi, et dans la réponse de POST /auth/verifier */
export interface Candidat {
  id: number;
  telephone: string;
  pays: string;
  prenom: string | null;
  nom: string | null;
  date_naissance: string | null;    // AAAA-MM-JJ
  diplome: CodeDiplome | null;
  temps_revision_min: number | null; // temps de révision visé par jour
  heure_rappel: string | null;      // HH:MM
  cree_le: string;
  profil_complet: boolean;          // prénom, nom, date de naissance et diplôme remplis
}

/** Réponse de POST /auth/verifier */
export interface ReponseVerification {
  jeton: string;      // à garder dans le téléphone, puis « Authorization: Bearer <jeton> » sur chaque appel
  candidat: Candidat;
  nouveau: boolean;   // vrai : le profil de départ (A3) n'est pas encore rempli
}

/** Ce que l'application envoie à PATCH /moi (tous les champs sont facultatifs) */
export interface ProfilSaisie {
  prenom?: string;
  nom?: string;
  date_naissance?: string;
  diplome?: CodeDiplome;
  temps_revision_min?: number | null;
  heure_rappel?: string | null;
  pays?: string;
}
