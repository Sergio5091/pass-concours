// Envoi des SMS (code de connexion). Le fournisseur se choisit avec la variable SMS_FOURNISSEUR dans api/.env.
//
// Pour l'instant, un seul fournisseur existe : « simulation ». Il n'envoie rien : il écrit le code dans le
// terminal de l'API (et le garde pour les tests). Pour brancher un vrai fournisseur :
//   1. créer api/src/sms/<nom>.ts qui exporte un objet FournisseurSms (voir simulation.ts) ;
//   2. l'ajouter dans FOURNISSEURS ci-dessous ;
//   3. mettre SMS_FOURNISSEUR=<nom> et ses clés dans api/.env (jamais sur GitHub).
import { simulation } from './simulation';

export interface FournisseurSms {
  nom: string;
  /** Envoie le texte au numéro (format +229…). Lève une erreur si l'envoi échoue. */
  envoyer(telephone: string, texte: string): Promise<void>;
}

const FOURNISSEURS: Record<string, FournisseurSms> = { simulation };

export function fournisseurSms(): FournisseurSms {
  const nom = (process.env.SMS_FOURNISSEUR || 'simulation').trim();
  const f = FOURNISSEURS[nom];
  if (!f) throw new Error(`SMS_FOURNISSEUR=${nom} : fournisseur inconnu (connus : ${Object.keys(FOURNISSEURS).join(', ')})`);
  return f;
}
