-- B2 : quand une alerte est demandée pour un communiqué, on garde la date, le nombre de candidats
-- prévenus et qui l'a demandée. « alerte_envoyee » (déjà dans la table) reste le oui / non.
-- Les communiqués saisis avant cette migration gardent ces colonnes vides : on ne sait pas quand ils ont été envoyés.
ALTER TABLE communiques
  ADD COLUMN alerte_le            TIMESTAMPTZ,
  ADD COLUMN alerte_destinataires INT CHECK (alerte_destinataires >= 0),
  ADD COLUMN alerte_par           INT REFERENCES admins(id) ON DELETE SET NULL;
