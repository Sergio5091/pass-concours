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
