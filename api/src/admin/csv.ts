// Lecture d'un fichier CSV (export d'Excel ou de Google Sheets) pour l'import de contenu par lot.
// - séparateur reconnu tout seul : « ; » (Excel en français), « , » (Google Sheets) ou tabulation ;
// - textes entre guillemets, avec retours à la ligne et guillemets doublés ("") à l'intérieur ;
// - lignes vides ignorées ; le numéro de ligne du fichier est gardé pour les messages d'erreur.

export interface LigneCsv {
  ligne: number;     // numéro de la ligne dans le fichier (1 = la ligne des titres)
  cellules: string[];
}

export class ErreurCsv extends Error {}

function separateur(premiereLigne: string): string {
  const compte = (c: string) => premiereLigne.split(c).length - 1;
  return [';', '\t', ','].reduce((a, b) => (compte(b) > compte(a) ? b : a));
}

export function lireCsv(texte: string): LigneCsv[] {
  const t = texte.replace(/^\uFEFF/, ''); // la marque « BOM » qu'Excel ajoute au début
  const sep = separateur(t.split(/\r?\n/, 1)[0] ?? '');
  const lignes: LigneCsv[] = [];
  let cellules: string[] = [];
  let cellule = '';
  let guillemets = false;
  let numero = 1;      // ligne du fichier en cours de lecture
  let debut = 1;       // ligne où a commencé l'enregistrement en cours

  const finirCellule = () => { cellules.push(cellule); cellule = ''; };
  const finirLigne = () => {
    finirCellule();
    if (cellules.some((c) => c.trim() !== '')) lignes.push({ ligne: debut, cellules });
    cellules = [];
    debut = numero;
  };

  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (guillemets) {
      if (c === '"' && t[i + 1] === '"') { cellule += '"'; i++; }
      else if (c === '"') guillemets = false;
      else if (c === '\r' && t[i + 1] === '\n') continue; // retour à la ligne Windows dans un texte : gardé en simple « \n »
      else {
        if (c === '\n') numero++;
        cellule += c;
      }
    } else if (c === '"' && cellule.trim() === '') {
      cellule = '';
      guillemets = true;
    } else if (c === sep) {
      finirCellule();
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      numero++;
      finirLigne();
    } else {
      cellule += c;
    }
  }
  if (guillemets) throw new ErreurCsv(`Ligne ${debut} : un guillemet ouvert n'est jamais fermé`);
  finirLigne();
  return lignes;
}

/** « Bonne réponse » → « bonne_reponse » : pour reconnaître les titres de colonnes quelle que soit leur écriture. */
export const normaliser = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
