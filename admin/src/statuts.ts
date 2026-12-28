// Les boutons d'état d'un contenu (QCM, exercice, sujet, quiz), partagés par les pages du back-office.
import type { StatutContenu } from '@pass-concours/shared';

// Les boutons proposés selon l'état actuel
export const ACTIONS: Record<StatutContenu, { vers: StatutContenu; libelle: string; principal?: boolean }[]> = {
  brouillon: [{ vers: 'a_relire', libelle: 'Envoyer en relecture', principal: true }],
  a_relire: [{ vers: 'publiee', libelle: 'Relu : mettre en ligne', principal: true }, { vers: 'brouillon', libelle: 'Remettre en brouillon' }],
  publiee: [{ vers: 'retiree', libelle: 'Retirer' }],
  retiree: [{ vers: 'publiee', libelle: 'Remettre en ligne' }, { vers: 'brouillon', libelle: 'Remettre en brouillon' }],
};
