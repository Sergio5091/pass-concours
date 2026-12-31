// Fournisseur « simulation » : aucun SMS ne part. Le texte est écrit dans le terminal de l'API.
// Sert au développement et aux tests. À remplacer avant de donner l'application à de vrais candidats.
import type { FournisseurSms } from './index';

const derniers = new Map<string, string>(); // dernier texte par numéro, lu par les tests

export const simulation: FournisseurSms = {
  nom: 'simulation',
  async envoyer(telephone, texte) {
    derniers.set(telephone, texte);
    if (process.env.NODE_ENV !== 'test') console.log(`[SMS simulé] ${telephone} : ${texte}`);
  },
};

/** Pour les tests : le dernier SMS « envoyé » à ce numéro. */
export const dernierSms = (telephone: string) => derniers.get(telephone);
