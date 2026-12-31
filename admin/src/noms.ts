// Noms courts des concours dans les listes du back-office.
// « Douanes — recrutement de 150 fonctionnaires » → « Douanes ». Si deux concours ont le même début
// (ex. les deux concours des Forces armées), on garde le nom entier pour ne pas les confondre.
const prefixe = (nom: string) => nom.split(' — ')[0];

export function raccourcisseur(noms: string[]) {
  const compte = new Map<string, number>();
  for (const n of new Set(noms)) compte.set(prefixe(n), (compte.get(prefixe(n)) ?? 0) + 1);
  return (nom: string) => ((compte.get(prefixe(nom)) ?? 0) > 1 ? nom : prefixe(nom));
}
