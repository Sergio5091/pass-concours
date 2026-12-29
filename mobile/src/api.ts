// Lecture de l'API : un seul endroit pour l'adresse, les erreurs et le chargement d'un écran.
import { useCallback, useEffect, useRef, useState } from 'react';

const API = (process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3000').replace(/\/+$/, '');
const DELAI_MAX = 15_000; // réseau lent : au-delà, on propose de réessayer
// Pendant le développement, on montre l'adresse utilisée : c'est presque toujours elle le problème.
const AIDE = __DEV__ ? `\n\n(Développement : adresse ${API}, à vérifier avec ${API}/sante)` : '';

/** GET sur l'API. En cas de problème, l'erreur porte un message que le candidat peut lire. */
export async function lireApi<T>(chemin: string, signal?: AbortSignal): Promise<T> {
  let reponse: Response;
  try {
    reponse = await fetch(`${API}${chemin}`, { signal });
  } catch {
    throw new Error(`Connexion impossible. Vérifie ton accès à internet, puis réessaie.${AIDE}`);
  }
  const corps = await reponse.json().catch(() => null);
  if (!reponse.ok) throw new Error(corps?.erreur ?? 'Le serveur a un problème. Réessaie dans un moment.');
  if (corps === null) throw new Error('Réponse illisible du serveur. Réessaie dans un moment.');
  return corps as T;
}

interface Etat<T> { chemin: string; donnees: T | null; erreur: string | null; enCours: boolean }

/** Charge une adresse de l'API pour un écran. « recharger » garde à l'écran ce qui est déjà affiché. */
export function useApi<T>(chemin: string) {
  const vide: Etat<T> = { chemin, donnees: null, erreur: null, enCours: true };
  const [enregistre, setEtat] = useState<Etat<T>>(vide);
  const etat = enregistre.chemin === chemin ? enregistre : vide; // autre adresse : on repart de zéro
  const requete = useRef<AbortController | null>(null);

  const lancer = useCallback(() => {
    requete.current?.abort(); // une seule demande à la fois : la dernière gagne
    const moi = new AbortController();
    requete.current = moi;
    const minuteur = setTimeout(() => moi.abort(), DELAI_MAX);
    lireApi<T>(chemin, moi.signal)
      .then((donnees) => {
        if (requete.current === moi) setEtat({ chemin, donnees, erreur: null, enCours: false });
      })
      .catch((e: Error) => {
        if (requete.current !== moi) return;
        setEtat((avant) => ({ chemin, donnees: avant.chemin === chemin ? avant.donnees : null, erreur: e.message, enCours: false }));
      })
      .finally(() => clearTimeout(minuteur));
  }, [chemin]);

  useEffect(() => {
    lancer();
    return () => {
      const derniere = requete.current;
      requete.current = null; // l'écran est fermé : on ignore la réponse
      derniere?.abort();
    };
  }, [lancer]);

  const recharger = () => {
    setEtat({ ...etat, erreur: null, enCours: true });
    lancer();
  };

  return { donnees: etat.donnees, erreur: etat.erreur, enCours: etat.enCours, recharger };
}
