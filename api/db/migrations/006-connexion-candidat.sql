-- F1.1 à F1.3 : connexion du candidat par code SMS, sessions de l'application et profil de départ (écrans A2, A3).
-- N'efface rien.

-- Le profil de départ (A3)
ALTER TABLE candidats
  ADD COLUMN prenom             TEXT,
  ADD COLUMN temps_revision_min INT CHECK (temps_revision_min BETWEEN 5 AND 480), -- temps de révision visé par jour
  ADD COLUMN heure_rappel       TIME,                                             -- heure du rappel quotidien
  ADD COLUMN derniere_activite  TIMESTAMPTZ;

-- Les codes à 6 chiffres envoyés par SMS. On garde seulement leur empreinte, jamais le code.
CREATE TABLE codes_connexion (
  id              SERIAL PRIMARY KEY,
  telephone       TEXT NOT NULL,                   -- au format +229…
  code_hash       TEXT NOT NULL,
  cree_le         TIMESTAMPTZ NOT NULL DEFAULT now(),
  expire_le       TIMESTAMPTZ NOT NULL,
  essais          INT NOT NULL DEFAULT 0,          -- codes faux tapés pour ce code
  utilise_le      TIMESTAMPTZ,                     -- rempli quand le bon code a été tapé
  bloque_jusqu_au TIMESTAMPTZ,                     -- trop de codes faux : numéro bloqué jusqu'à cette heure
  adresse_ip      TEXT
);
CREATE INDEX ON codes_connexion (telephone, cree_le DESC);

-- Les sessions de l'application (une par téléphone connecté). Séparées des sessions du back-office.
CREATE TABLE sessions_candidat (
  id                SERIAL PRIMARY KEY,
  candidat_id       INT NOT NULL REFERENCES candidats(id) ON DELETE CASCADE,
  jeton_hash        TEXT NOT NULL UNIQUE,          -- empreinte du jeton : le jeton lui-même n'est gardé que sur le téléphone
  cree_le           TIMESTAMPTZ NOT NULL DEFAULT now(),
  derniere_activite TIMESTAMPTZ NOT NULL DEFAULT now(),
  expire_le         TIMESTAMPTZ NOT NULL
);
CREATE INDEX ON sessions_candidat (candidat_id);
