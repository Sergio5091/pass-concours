-- B3 (back-office) : qui a écrit chaque contenu, qui l'a publié et quand.
-- Sert au circuit « rédigé → relu → publié » du cahier des charges.
-- Les colonnes restent vides pour les contenus sans auteur connu (ex. import d'un compte supprimé).
ALTER TABLE questions
  ADD COLUMN cree_par   INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN publie_par INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN publie_le  TIMESTAMPTZ;
ALTER TABLE exercices
  ADD COLUMN cree_par   INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN publie_par INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN publie_le  TIMESTAMPTZ;
ALTER TABLE sujets_redaction
  ADD COLUMN cree_par   INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN publie_par INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN publie_le  TIMESTAMPTZ;

-- La liste du back-office filtre par statut et par matière
CREATE INDEX ON exercices (matiere_id, statut);
CREATE INDEX ON sujets_redaction (matiere_id, statut);
CREATE INDEX ON signalements (question_id) WHERE NOT traite; -- filtre « Signalées »
