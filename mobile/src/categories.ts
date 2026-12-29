// Les filtres de la liste des concours.
// Provisoire : la base n'a pas encore de catégorie, on la déduit du nom et de l'organisme.
// Un concours non reconnu reste visible dans « Tous ». À remplacer par un champ de l'API quand il existera.
import type { ConcoursResume } from '@pass-concours/shared';
import { sansAccents } from './format';

export const FILTRES = ['Tous', 'Défense et sécurité', 'Fonction publique'] as const;
export type Filtre = (typeof FILTRES)[number];

const REGLES: [Exclude<Filtre, 'Tous'>, RegExp][] = [
  ['Défense et sécurité', /\b(police|armees?|militaires?|gendarmerie|pompiers?)\b/],
  ['Fonction publique', /\b(fonctionnaires?|douanes?|justice|greffiers?|forets)\b/],
];

export function dansFiltre(c: ConcoursResume, filtre: Filtre): boolean {
  if (filtre === 'Tous') return true;
  const texte = sansAccents(`${c.nom} ${c.organisme}`);
  return REGLES.find(([, mots]) => mots.test(texte))?.[0] === filtre; // la première règle qui convient
}
