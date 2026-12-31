// Le profil du candidat : lecture commune à /moi et /auth/verifier, et règles de saisie (écran A3).
import type { Candidat } from '@pass-concours/shared';
import { DIPLOMES } from '@pass-concours/shared';
import { pool } from '../db';
import { ErreurSaisie, lireSaisie, type Schema } from '../admin/saisie';

export async function lireCandidat(id: number): Promise<Candidat> {
  const { rows } = await pool.query<Candidat>(
    `SELECT id, telephone, pays, prenom, nom, date_naissance, diplome, temps_revision_min,
            to_char(heure_rappel, 'HH24:MI') AS heure_rappel, cree_le,
            (prenom IS NOT NULL AND nom IS NOT NULL AND date_naissance IS NOT NULL AND diplome IS NOT NULL) AS profil_complet
       FROM candidats WHERE id = $1`, [id]);
  return rows[0];
}

const SCHEMA_PROFIL: Schema = {
  prenom: { type: 'texte', libelle: 'Prénom', nonNul: true },
  nom: { type: 'texte', libelle: 'Nom', nonNul: true },
  date_naissance: { type: 'date', libelle: 'Date de naissance', nonNul: true },
  diplome: { type: DIPLOMES.map((d) => d.code), libelle: 'Plus haut diplôme', nonNul: true },
  temps_revision_min: { type: 'entier', libelle: 'Temps de révision par jour (minutes)', min: 5, max: 480 },
  pays: { type: 'pays', libelle: 'Pays', nonNul: true },
};
const AGE_MIN = 12;
const AGE_MAX = 80;

/** Lit et vérifie un PATCH /moi. Renvoie les colonnes à écrire. */
export function lireProfil(corps: unknown): Record<string, unknown> {
  const valeurs = lireSaisie(corps, SCHEMA_PROFIL, false, ['heure_rappel']);
  for (const cle of ['prenom', 'nom'] as const) {
    const t = valeurs[cle] as string | undefined;
    if (t !== undefined && t.length > 60) throw new ErreurSaisie(`« ${SCHEMA_PROFIL[cle].libelle} » : 60 caractères au plus`);
  }
  const naissance = valeurs.date_naissance as string | undefined;
  if (naissance) {
    const aujourdhui = new Date().toISOString().slice(0, 10);
    const age = Number(aujourdhui.slice(0, 4)) - Number(naissance.slice(0, 4)) - (aujourdhui.slice(5) < naissance.slice(5) ? 1 : 0);
    if (naissance > aujourdhui) throw new ErreurSaisie('« Date de naissance » : elle est dans le futur');
    if (age < AGE_MIN || age > AGE_MAX) throw new ErreurSaisie(`« Date de naissance » : âge entre ${AGE_MIN} et ${AGE_MAX} ans attendu`);
  }
  const heure = (corps as Record<string, unknown>).heure_rappel;
  if (heure !== undefined) {
    if (heure === null || heure === '') valeurs.heure_rappel = null;
    else if (typeof heure === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) valeurs.heure_rappel = heure;
    else throw new ErreurSaisie('« Heure du rappel » : heure attendue (HH:MM, ex. 19:30)');
  }
  return valeurs;
}
