-- Migration 001 — les tables de la version 1 (cahier des charges) et les comptes de l'équipe.
-- Ajoute : exercices, sujets_redaction, appareils, pieces_cochees, codes_promo, admins, sessions.
-- N'efface rien : les concours et les questions déjà saisis sont gardés.

CREATE TYPE type_redaction AS ENUM ('dissertation', 'composition', 'cas_pratique');
CREATE TYPE role_admin     AS ENUM ('admin', 'redacteur'); -- admin : tout, y compris les comptes ; rédacteur : le contenu

-- ─────────────────────────────────────────────
-- LE CONTENU
-- ─────────────────────────────────────────────
-- Exercice corrigé pas à pas (maths, comptabilité, logique)
CREATE TABLE exercices (
  id          SERIAL PRIMARY KEY,
  matiere_id  INT NOT NULL REFERENCES matieres(id),
  theme_id    INT REFERENCES themes(id),
  enonce      TEXT NOT NULL,
  correction  TEXT NOT NULL,                        -- la correction pas à pas
  resultat    TEXT,                                 -- le résultat final, pour vérifier vite
  difficulte  INT NOT NULL DEFAULT 1 CHECK (difficulte BETWEEN 1 AND 3),
  source      TEXT,
  statut      statut_question NOT NULL DEFAULT 'brouillon',
  gratuit     BOOLEAN NOT NULL DEFAULT FALSE,       -- visible sans pass
  cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON exercices (matiere_id, statut);

-- Sujet de dissertation, de composition ou cas pratique, avec son corrigé
CREATE TABLE sujets_redaction (
  id              SERIAL PRIMARY KEY,
  matiere_id      INT NOT NULL REFERENCES matieres(id),
  theme_id        INT REFERENCES themes(id),
  type            type_redaction NOT NULL,
  sujet           TEXT NOT NULL,
  plan_corrige    TEXT NOT NULL,
  copie_modele    TEXT,
  grille_criteres JSONB NOT NULL DEFAULT '[]',      -- ex. [{"critere": "Introduction", "points": 3}, …]
  duree_minutes   INT,                              -- durée conseillée, si différente de l'épreuve
  source          TEXT,
  statut          statut_question NOT NULL DEFAULT 'brouillon',
  gratuit         BOOLEAN NOT NULL DEFAULT FALSE,
  cree_le         TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON sujets_redaction (matiere_id, statut);

-- ─────────────────────────────────────────────
-- LES CANDIDATS
-- ─────────────────────────────────────────────
-- Le jeton de notification (Expo Push) de chaque téléphone du candidat
CREATE TABLE appareils (
  id          SERIAL PRIMARY KEY,
  candidat_id INT NOT NULL REFERENCES candidats(id) ON DELETE CASCADE,
  jeton_push  TEXT NOT NULL UNIQUE,
  plateforme  TEXT NOT NULL DEFAULT 'android',
  cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
  vu_le       TIMESTAMPTZ NOT NULL DEFAULT now()    -- dernière fois que l'application a répondu
);
CREATE INDEX ON appareils (candidat_id);

-- Les pièces du dossier que le candidat a déjà prêtes
CREATE TABLE pieces_cochees (
  candidat_id INT NOT NULL REFERENCES candidats(id)      ON DELETE CASCADE,
  piece_id    INT NOT NULL REFERENCES pieces_dossier(id) ON DELETE CASCADE,
  cochee_le   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (candidat_id, piece_id)
);

-- ─────────────────────────────────────────────
-- L'ARGENT
-- ─────────────────────────────────────────────
CREATE TABLE codes_promo (
  id                SERIAL PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,           -- en majuscules, ex. « RENTREE26 »
  reduction_pourcent INT CHECK (reduction_pourcent BETWEEN 1 AND 100),
  reduction_fcfa    INT CHECK (reduction_fcfa > 0),
  concours_id       INT REFERENCES concours(id) ON DELETE CASCADE, -- vide = valable pour tous les concours
  utilisations_max  INT CHECK (utilisations_max > 0),              -- vide = sans limite
  utilisations      INT NOT NULL DEFAULT 0,
  valable_jusqu_au  TIMESTAMPTZ,
  actif             BOOLEAN NOT NULL DEFAULT TRUE,
  cree_le           TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- une seule sorte de réduction : en pourcentage OU en FCFA
  CHECK ((reduction_pourcent IS NULL) <> (reduction_fcfa IS NULL))
);

-- ─────────────────────────────────────────────
-- L'ÉQUIPE (back-office)
-- ─────────────────────────────────────────────
CREATE TABLE admins (
  id                 SERIAL PRIMARY KEY,
  email              TEXT NOT NULL,
  nom                TEXT NOT NULL,
  mot_de_passe       TEXT NOT NULL,                 -- chiffré (scrypt), jamais en clair
  role               role_admin NOT NULL DEFAULT 'redacteur',
  actif              BOOLEAN NOT NULL DEFAULT TRUE, -- FALSE = compte bloqué, sans le supprimer
  cree_le            TIMESTAMPTZ NOT NULL DEFAULT now(),
  derniere_connexion TIMESTAMPTZ
);
CREATE UNIQUE INDEX admins_email_unique ON admins (lower(email)); -- « Sergio@… » et « sergio@… » = le même compte

-- Une ligne par connexion au back-office. Supprimer la ligne = déconnecter la personne immédiatement.
-- On garde seulement l'empreinte (SHA-256) du code de connexion : une copie de la base ne permet pas de se connecter.
CREATE TABLE sessions (
  id                SERIAL PRIMARY KEY,
  admin_id          INT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  jeton_hash        TEXT NOT NULL UNIQUE,
  cree_le           TIMESTAMPTZ NOT NULL DEFAULT now(),
  derniere_activite TIMESTAMPTZ NOT NULL DEFAULT now(),
  expire_le         TIMESTAMPTZ NOT NULL,           -- repoussée à chaque utilisation
  adresse_ip        TEXT,
  navigateur        TEXT
);
CREATE INDEX ON sessions (admin_id);
