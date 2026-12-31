-- B4, B5, B9 (back-office) : qui a traité un signalement, qui a activé un pass à la main, et pourquoi.
-- Sert aux pages Signalements, Paiements et pass, Codes promo. N'efface rien.

-- Un signalement traité garde qui l'a traité, quand, et la réponse de l'équipe
ALTER TABLE signalements
  ADD COLUMN traite_par INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN traite_le  TIMESTAMPTZ,
  ADD COLUMN reponse    TEXT;                       -- ex. « Explication corrigée », « La réponse était juste »

-- Un pass activé à la main (paiement bloqué, geste commercial) : qui, pourquoi. Vide = pass acheté normalement.
ALTER TABLE pass
  ADD COLUMN active_par INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN motif      TEXT;

-- Un paiement confirmé à la main garde la trace de la vérification
ALTER TABLE paiements
  ADD COLUMN confirme_par INT REFERENCES admins(id) ON DELETE SET NULL,
  ADD COLUMN note_admin   TEXT;

-- Le code promo utilisé pour un paiement (pour suivre ce que rapporte chaque code)
ALTER TABLE paiements
  ADD COLUMN code_promo_id INT REFERENCES codes_promo(id) ON DELETE SET NULL;

CREATE INDEX ON paiements (statut, cree_le);
CREATE INDEX ON paiements (code_promo_id);
