-- Pass Concours — base de données (PostgreSQL)
-- Chaque concours est décrit par des données (profils, phases, épreuves), pas par du code :
-- ajouter un concours = remplir des lignes, sans toucher à l'application.
-- Ce fichier efface et recrée toutes les tables : à n'utiliser qu'au démarrage du projet.

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

-- ─────────────────────────────────────────────
-- Listes de valeurs
-- ─────────────────────────────────────────────
CREATE TYPE statut_concours AS ENUM ('a_venir', 'inscriptions_ouvertes', 'en_cours', 'termine');
CREATE TYPE type_phase      AS ENUM ('dossier', 'sport', 'psychotechnique', 'ecrit', 'oral', 'entretien', 'pratique', 'visite_medicale');
CREATE TYPE format_epreuve  AS ENUM ('qcm', 'redaction', 'sportive', 'pratique', 'orale', 'psychotechnique');
CREATE TYPE statut_question AS ENUM ('brouillon', 'a_relire', 'publiee', 'retiree');
CREATE TYPE type_pass       AS ENUM ('un_concours', 'trois_concours');
CREATE TYPE statut_paiement AS ENUM ('en_attente', 'reussi', 'echoue', 'rembourse');

-- ─────────────────────────────────────────────
-- 1. LES CONCOURS
-- ─────────────────────────────────────────────
CREATE TABLE concours (
  id                 SERIAL PRIMARY KEY,
  pays               CHAR(2) NOT NULL,              -- code du pays : BJ, TG, BF, CI, NE
  nom                TEXT NOT NULL,
  organisme          TEXT NOT NULL,                 -- ex. « Direction générale des Douanes »
  annee_titre        INT,                           -- « au titre de l'année 2024 »
  description        TEXT,
  statut             statut_concours NOT NULL DEFAULT 'a_venir',
  url_inscription    TEXT,
  date_debut_dossier DATE,
  date_fin_dossier   DATE,
  publie             BOOLEAN NOT NULL DEFAULT FALSE, -- visible dans l'application
  cree_le            TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON concours (pays, statut);

-- Chaque communiqué officiel est gardé : c'est la source, et chaque nouveau communiqué déclenche une alerte.
CREATE TABLE communiques (
  id               SERIAL PRIMARY KEY,
  concours_id      INT NOT NULL REFERENCES concours(id) ON DELETE CASCADE,
  numero           TEXT,                            -- ex. « 453-C/DBP/DAFL/DRH/SP »
  titre            TEXT NOT NULL,
  date_publication DATE,                           -- vide si la date exacte n'est pas connue
  url              TEXT,
  resume           TEXT,
  alerte_envoyee   BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX ON communiques (concours_id);

-- Un concours peut recruter plusieurs profils (préposés, contrôleurs, spécialistes…)
CREATE TABLE profils (
  id                 SERIAL PRIMARY KEY,
  concours_id        INT NOT NULL REFERENCES concours(id) ON DELETE CASCADE,
  nom                TEXT NOT NULL,
  mode_recrutement   TEXT NOT NULL DEFAULT 'concours direct', -- ou « sur titre »
  diplome_requis     TEXT NOT NULL,
  age_min            INT,
  age_max            INT,
  date_reference_age DATE,                          -- l'âge est calculé à cette date
  places             INT,
  frais_inscription  INT,                           -- en FCFA
  conditions_autres  TEXT                           -- ex. taille minimale, ne pas être agent de l'État
);
CREATE INDEX ON profils (concours_id);

CREATE TABLE phases (
  id           SERIAL PRIMARY KEY,
  concours_id  INT NOT NULL REFERENCES concours(id) ON DELETE CASCADE,
  ordre        INT NOT NULL,
  type         type_phase NOT NULL,
  nom          TEXT NOT NULL,
  eliminatoire BOOLEAN NOT NULL DEFAULT TRUE,
  date_debut   DATE,
  date_fin     DATE,
  lieu         TEXT,
  description  TEXT,
  UNIQUE (concours_id, ordre)
);

-- Quelles phases passe chaque profil (ex. les spécialistes sur titre ne passent pas le sport)
CREATE TABLE profil_phases (
  profil_id INT NOT NULL REFERENCES profils(id) ON DELETE CASCADE,
  phase_id  INT NOT NULL REFERENCES phases(id)  ON DELETE CASCADE,
  PRIMARY KEY (profil_id, phase_id)
);

-- ─────────────────────────────────────────────
-- 2. LE CONTENU : MATIÈRES, THÈMES, QUESTIONS
-- ─────────────────────────────────────────────
-- Une matière sert à plusieurs concours (tronc commun) : la culture générale est écrite une seule fois.
CREATE TABLE matieres (
  id   SERIAL PRIMARY KEY,
  nom  TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE
);

CREATE TABLE themes (
  id         SERIAL PRIMARY KEY,
  matiere_id INT NOT NULL REFERENCES matieres(id) ON DELETE CASCADE,
  nom        TEXT NOT NULL,
  ordre      INT NOT NULL DEFAULT 0,
  UNIQUE (matiere_id, nom)
);

-- Une épreuve dans une phase. profil_id vide = commune à tous les profils de la phase (ex. le sport).
CREATE TABLE epreuves (
  id                SERIAL PRIMARY KEY,
  phase_id          INT NOT NULL REFERENCES phases(id) ON DELETE CASCADE,
  profil_id         INT REFERENCES profils(id) ON DELETE CASCADE,
  intitule          TEXT NOT NULL,                  -- ex. « Mathématiques ou Comptabilité »
  format            format_epreuve NOT NULL,
  duree_minutes     INT,
  coefficient       NUMERIC(4,2),
  note_eliminatoire NUMERIC(4,2),                   -- ex. 8 (sur 20)
  details           TEXT,                           -- ex. « 100 m hommes / 80 m femmes »
  ordre             INT NOT NULL DEFAULT 0
);
CREATE INDEX ON epreuves (phase_id);
CREATE INDEX ON epreuves (profil_id);

-- Les matières qui préparent à une épreuve (« Maths ou Comptabilité » = 2 matières)
CREATE TABLE epreuve_matieres (
  epreuve_id INT NOT NULL REFERENCES epreuves(id) ON DELETE CASCADE,
  matiere_id INT NOT NULL REFERENCES matieres(id) ON DELETE CASCADE,
  PRIMARY KEY (epreuve_id, matiere_id)
);

CREATE TABLE pieces_dossier (
  id          SERIAL PRIMARY KEY,
  concours_id INT NOT NULL REFERENCES concours(id) ON DELETE CASCADE,
  profil_id   INT REFERENCES profils(id) ON DELETE CASCADE, -- vide = pièce demandée à tous
  libelle     TEXT NOT NULL,
  obligatoire BOOLEAN NOT NULL DEFAULT TRUE,
  ordre       INT NOT NULL DEFAULT 0
);
CREATE INDEX ON pieces_dossier (concours_id);

CREATE TABLE questions (
  id          SERIAL PRIMARY KEY,
  matiere_id  INT NOT NULL REFERENCES matieres(id),
  theme_id    INT REFERENCES themes(id),
  enonce      TEXT NOT NULL,
  explication TEXT NOT NULL,                        -- la correction expliquée
  difficulte  INT NOT NULL DEFAULT 1 CHECK (difficulte BETWEEN 1 AND 3),
  source      TEXT,                                 -- d'où vient le fait (lien, texte officiel)
  statut      statut_question NOT NULL DEFAULT 'brouillon',
  gratuite    BOOLEAN NOT NULL DEFAULT FALSE,       -- visible sans pass
  cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON questions (matiere_id, statut);

CREATE TABLE reponses (
  id          SERIAL PRIMARY KEY,
  question_id INT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  texte       TEXT NOT NULL,
  correcte    BOOLEAN NOT NULL DEFAULT FALSE,
  ordre       INT NOT NULL DEFAULT 0
);
CREATE INDEX ON reponses (question_id);

-- ─────────────────────────────────────────────
-- 3. LES CANDIDATS ET LEUR PROGRESSION
-- ─────────────────────────────────────────────
CREATE TABLE candidats (
  id             SERIAL PRIMARY KEY,
  telephone      TEXT NOT NULL UNIQUE,              -- connexion par code SMS, au format international (+229…)
  pays           CHAR(2) NOT NULL DEFAULT 'BJ',     -- l'application montre d'abord les concours de ce pays
  nom            TEXT,
  date_naissance DATE,
  diplome        TEXT,
  cree_le        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Le concours (et le profil) que le candidat prépare
CREATE TABLE candidat_concours (
  candidat_id INT NOT NULL REFERENCES candidats(id) ON DELETE CASCADE,
  concours_id INT NOT NULL REFERENCES concours(id)  ON DELETE CASCADE,
  profil_id   INT REFERENCES profils(id),
  ajoute_le   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (candidat_id, concours_id)
);

-- Chaque réponse donnée à l'entraînement : sert à calculer les progrès par matière
CREATE TABLE tentatives (
  id          SERIAL PRIMARY KEY,
  candidat_id INT NOT NULL REFERENCES candidats(id) ON DELETE CASCADE,
  question_id INT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  reponse_id  INT NOT NULL REFERENCES reponses(id)  ON DELETE CASCADE,
  correcte    BOOLEAN NOT NULL,
  faite_le    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON tentatives (candidat_id, faite_le);


-- ─────────────────────────────────────────────
-- 4. LES CONCOURS BLANCS
-- ─────────────────────────────────────────────
CREATE TABLE concours_blancs (
  id            SERIAL PRIMARY KEY,
  concours_id   INT NOT NULL REFERENCES concours(id) ON DELETE CASCADE,
  profil_id     INT REFERENCES profils(id),
  titre         TEXT NOT NULL,
  duree_minutes INT NOT NULL,
  gratuit       BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE concours_blanc_questions (
  concours_blanc_id INT NOT NULL REFERENCES concours_blancs(id) ON DELETE CASCADE,
  question_id       INT NOT NULL REFERENCES questions(id)       ON DELETE CASCADE,
  ordre             INT NOT NULL,
  PRIMARY KEY (concours_blanc_id, question_id)
);

CREATE TABLE sessions_blanc (
  id                SERIAL PRIMARY KEY,
  candidat_id       INT NOT NULL REFERENCES candidats(id)       ON DELETE CASCADE,
  concours_blanc_id INT NOT NULL REFERENCES concours_blancs(id) ON DELETE CASCADE,
  commence_le       TIMESTAMPTZ NOT NULL DEFAULT now(),
  termine_le        TIMESTAMPTZ,
  note_sur_20       NUMERIC(4,2)
);
CREATE INDEX ON sessions_blanc (concours_blanc_id, note_sur_20); -- pour le classement

-- ─────────────────────────────────────────────
-- 5. LES PASS ET LES PAIEMENTS
-- ─────────────────────────────────────────────
CREATE TABLE paiements (
  id                SERIAL PRIMARY KEY,
  candidat_id       INT NOT NULL REFERENCES candidats(id) ON DELETE CASCADE,
  montant           INT NOT NULL,                   -- en FCFA
  operateur         TEXT,                           -- MTN, Moov, Celtiis
  prestataire       TEXT NOT NULL,                  -- « fedapay » ou « kkiapay »
  reference_externe TEXT NOT NULL UNIQUE,           -- empêche de traiter deux fois le même paiement
  statut            statut_paiement NOT NULL DEFAULT 'en_attente',
  cree_le           TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirme_le       TIMESTAMPTZ
);

CREATE TABLE pass (
  id          SERIAL PRIMARY KEY,
  candidat_id INT NOT NULL REFERENCES candidats(id) ON DELETE CASCADE,
  type        type_pass NOT NULL,                   -- 3 000 ou 6 000 FCFA
  expire_le   TIMESTAMPTZ NOT NULL,                 -- date de l'épreuve + 7 jours
  paiement_id INT UNIQUE REFERENCES paiements(id),
  cree_le     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON pass (candidat_id);

-- Les concours couverts par un pass (1 ou 3)
CREATE TABLE pass_concours (
  pass_id     INT NOT NULL REFERENCES pass(id)     ON DELETE CASCADE,
  concours_id INT NOT NULL REFERENCES concours(id) ON DELETE CASCADE,
  PRIMARY KEY (pass_id, concours_id)
);

-- Bouton « signaler une erreur » sur une question
CREATE TABLE signalements (
  id          SERIAL PRIMARY KEY,
  question_id INT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  candidat_id INT REFERENCES candidats(id) ON DELETE SET NULL,
  message     TEXT NOT NULL,
  traite      BOOLEAN NOT NULL DEFAULT FALSE,
  cree_le     TIMESTAMPTZ NOT NULL DEFAULT now()
);
