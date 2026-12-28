-- B3 (suite) : les quiz et les tests de niveau, faits de QCM déjà saisis.
--   - un quiz : une série courte de QCM (ex. « Culture générale : le Bénin, 10 questions »), d'une matière ou de plusieurs ;
--   - un test de niveau : le test de positionnement du début (20 questions sur les matières du concours),
--     qui donne au candidat un niveau par matière (ex. « À renforcer », « Moyen », « Bon »).
-- Un test de niveau par concours au plus, et un seul test « général » (sans concours) pour les concours qui n'en ont pas.
-- Même circuit que le reste du contenu : brouillon → à relire → en ligne (→ retiré).
-- N'efface rien.

CREATE TYPE type_quiz AS ENUM ('quiz', 'test_niveau');

CREATE TABLE quiz (
  id            SERIAL PRIMARY KEY,
  type          type_quiz NOT NULL DEFAULT 'quiz',
  titre         TEXT NOT NULL,
  description   TEXT,                                      -- montrée au candidat avant de commencer
  concours_id   INT,                                       -- vide = pour tous les concours (lien plus bas)
  matiere_id    INT REFERENCES matieres(id),               -- quiz d'une seule matière ; vide = plusieurs matières
  duree_minutes INT CHECK (duree_minutes BETWEEN 1 AND 600), -- vide = sans chronomètre
  points_bonne  NUMERIC(4,2) NOT NULL DEFAULT 1 CHECK (points_bonne > 0),
  points_faute  NUMERIC(4,2) NOT NULL DEFAULT 0 CHECK (points_faute <= 0), -- ex. -0,25 par mauvaise réponse ; « Passer » = 0
  melanger      BOOLEAN NOT NULL DEFAULT TRUE,             -- l'application mélange l'ordre des questions
  -- test de niveau : les niveaux selon le pourcentage de bonnes réponses dans chaque matière,
  -- ex. [{"nom": "À renforcer", "min": 0}, {"nom": "Moyen", "min": 50}, {"nom": "Bon", "min": 75}]
  niveaux       JSONB NOT NULL DEFAULT '[]',
  gratuit       BOOLEAN NOT NULL DEFAULT FALSE,            -- visible sans pass
  statut        statut_question NOT NULL DEFAULT 'brouillon',
  cree_par      INT REFERENCES admins(id) ON DELETE SET NULL,
  publie_par    INT REFERENCES admins(id) ON DELETE SET NULL,
  publie_le     TIMESTAMPTZ,
  cree_le       TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le    TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Pas de suppression en cascade : on ne perd pas un test de niveau en supprimant un concours (refusé tant qu'il est lié).
  -- « DEFERRABLE » : npm run seed, qui efface puis réécrit un concours, peut rattacher le test au concours réécrit.
  CONSTRAINT quiz_concours_fk FOREIGN KEY (concours_id) REFERENCES concours(id) DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX ON quiz (type, statut);
CREATE INDEX ON quiz (concours_id);
-- un seul test de niveau par concours, et un seul test général (concours vide) ; un test retiré ne compte plus
CREATE UNIQUE INDEX quiz_un_test_par_concours ON quiz ((COALESCE(concours_id, 0))) WHERE type = 'test_niveau' AND statut <> 'retiree';

-- Les QCM d'un quiz, dans l'ordre. Une question sert dans plusieurs quiz.
CREATE TABLE quiz_questions (
  quiz_id     INT NOT NULL REFERENCES quiz(id) ON DELETE CASCADE,
  question_id INT NOT NULL REFERENCES questions(id),       -- pas de suppression d'une question utilisée
  ordre       INT NOT NULL,
  PRIMARY KEY (quiz_id, question_id)
);
CREATE INDEX ON quiz_questions (question_id);
