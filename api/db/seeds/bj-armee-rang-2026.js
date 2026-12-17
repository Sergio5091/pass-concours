// Bénin — Forces armées béninoises : 850 militaires du rang au titre de 2026
// (750 en recrutement normal + 100 spécialistes sur titre).
// Sources : communiqués du Chef d'État-Major général publiés sur gouv.bj (19/01/2026 et 03/03/2026) ;
// détail des conditions et des pièces d'après La Nouvelle Tribune (communiqués PDF non lisibles en texte).

const ORGANISME = 'Forces armées béninoises — militaires du rang';

const SPECIALITES = [
  // [profil, places, diplôme, épreuve pratique]
  ['Mécanicien automobile', 40, 'CQM, CQP ou CAP en mécanique automobile', 'Épreuve pratique de mécanique automobile'],
  ['Conducteur de véhicules légers et lourds', 40, 'Permis B ou C selon le cas', 'Épreuve pratique de conduite'],
  ['Électricien automobile', 10, 'CQM, CQP ou CAP en électricité automobile', 'Épreuve pratique d’électricité automobile'],
  ['Maintenancier de groupe électrogène et d’installation solaire', 10, 'CQM, CQP ou CAP dans la spécialité', 'Épreuve pratique de maintenance'],
];

module.exports = async ({ insere, matiere, lie, efface }) => {
  await efface('BJ', ORGANISME, 2026);
  const francais = await matiere('Français');
  const maths = await matiere('Mathématiques');

  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Forces armées — recrutement de 850 militaires du rang',
    organisme: ORGANISME,
    annee_titre: 2026,
    description: '750 jeunes en recrutement normal (niveau BEPC) et 100 spécialistes recrutés sur titre. Aucun frais d’inscription mentionné.',
    statut: 'termine',
    date_debut_dossier: '2026-01-19',
    date_fin_dossier: '2026-02-06',
    publie: true,
  });

  const communiques = [
    ['Lancement du recrutement de 750 jeunes', '2026-01-19', 'https://www.gouv.bj/article/3411/concours-recrutement-titre-annee-2026-jeunes-appeles-rejoindre-forces-armees-beninoises/'],
    ['Lancement du recrutement de 100 spécialistes sur titre', '2026-01-19', 'https://www.gouv.bj/article/3412/forces-armees-beninoises-appel-candidatures-recrutement-specialistes/'],
    ['Épreuves écrite, pratique et entretien du 7 mars 2026', '2026-03-03', 'https://www.gouv.bj/article/3460/recrutement-militaire-2026-epreuves-concours-prevues-samedi-mars/'],
  ];
  for (const [titre, date_publication, url] of communiques) {
    await insere('communiques', { concours_id: concours, titre, date_publication, url, alerte_envoyee: true });
  }

  const conditionsCommunes =
    'Ne pas être agent de l’État ni ancien militaire radié. Bonne constitution physique et aptitude médicale.';
  const normal = await insere('profils', {
    concours_id: concours, nom: 'Militaires du rang (recrutement normal)',
    diplome_requis: 'BEPC ou diplôme reconnu équivalent au Bénin',
    age_min: 18, age_max: 25, date_reference_age: '2026-01-01', places: 750,
    conditions_autres: `Taille minimale : 1,65 m (garçons), 1,60 m (filles). 18 ans au moins au 31/12/2026. ${conditionsCommunes}`,
  });
  const specialistes = [];
  for (const [nom, places, diplome] of SPECIALITES) {
    specialistes.push(await insere('profils', {
      concours_id: concours, nom: `Spécialiste : ${nom}`, mode_recrutement: 'sur titre', diplome_requis: diplome,
      age_min: 18, age_max: 30, date_reference_age: '2026-01-01', places,
      conditions_autres: `30 ans au plus au 01/01/2026 (32 ans pour les démobilisés de la classe 2015). ${conditionsCommunes}`,
    }));
  }
  const tous = [normal, ...specialistes];

  const dossier = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'dossier', nom: 'Dépôt et étude des dossiers',
    date_debut: '2026-01-19', date_fin: '2026-02-06', lieu: 'Les 12 préfectures du Bénin',
  });
  const pratique = await insere('phases', {
    concours_id: concours, ordre: 2, type: 'pratique', nom: 'Épreuve pratique de spécialité', date_debut: '2026-03-07',
    lieu: 'Cotonou, Porto-Novo, Lokossa, Abomey, Parakou, Natitingou',
  });
  const sport = await insere('phases', {
    concours_id: concours, ordre: 3, type: 'sport', nom: 'Épreuve sportive',
    lieu: 'Chefs-lieux des 12 départements',
    description: 'Date non publiée dans les sources consultées. Le 7 mars 2026, les candidats étaient convoqués en tenue de sport.',
  });
  const ecrit = await insere('phases', {
    concours_id: concours, ordre: 4, type: 'ecrit', nom: 'Épreuve écrite', date_debut: '2026-03-07',
    description: 'Se présenter à 6 h avec une pièce d’identité valide et un stylo bleu.',
  });
  const entretien = await insere('phases', {
    concours_id: concours, ordre: 5, type: 'entretien', nom: 'Entretien de recrutement', date_debut: '2026-03-07',
  });
  const medical = await insere('phases', {
    concours_id: concours, ordre: 6, type: 'visite_medicale', nom: 'Visite médicale d’aptitude',
    lieu: 'Centres médico-sociaux des garnisons',
  });
  await lie('profil_phases', 'profil_id', 'phase_id', [
    ...tous.map((p) => [p, dossier]),
    ...specialistes.map((p) => [p, pratique]),
    ...tous.map((p) => [p, sport]),
    [normal, ecrit],
    ...tous.map((p) => [p, entretien]),
    ...tous.map((p) => [p, medical]),
  ]);

  await insere('epreuves', { phase_id: sport, intitule: 'Course d’endurance', format: 'sportive', details: '6 km garçons / 4 km filles' });
  const combinee = await insere('epreuves', {
    phase_id: ecrit, profil_id: normal, intitule: 'Épreuve combinée de français et de mathématiques', format: 'redaction',
    details: 'Format (QCM ou rédaction), durée et barème non publiés',
  });
  await lie('epreuve_matieres', 'epreuve_id', 'matiere_id', [[combinee, francais], [combinee, maths]]);
  for (let i = 0; i < SPECIALITES.length; i++) {
    await insere('epreuves', { phase_id: pratique, profil_id: specialistes[i], intitule: SPECIALITES[i][3], format: 'pratique' });
  }
  await insere('epreuves', { phase_id: entretien, intitule: 'Entretien', format: 'orale', details: 'Séance de sensibilisation puis questions-réponses' });

  const communes = [
    'Fiche individuelle de renseignements (à retirer dans les centres d’inscription)',
    'Copie de l’acte de naissance sécurisé',
    'Copie de la CIP, de la carte d’identité biométrique ou du passeport valide (récépissés refusés)',
    'Copie du certificat de nationalité',
    'Extrait de casier judiciaire de moins de 3 mois',
    'Certificat de résidence',
    'Certificat médical d’aptitude physique (médecin inscrit à l’Ordre)',
    'Certificat ou attestation de position militaire (à retirer dans les centres d’inscription)',
  ];
  let ordre = 1;
  for (const libelle of communes) await insere('pieces_dossier', { concours_id: concours, libelle, ordre: ordre++ });
  await insere('pieces_dossier', { concours_id: concours, profil_id: normal, libelle: 'Copie du BEPC ou de l’attestation (ou équivalent)', ordre: ordre++ });
  for (let i = 0; i < SPECIALITES.length; i++) {
    const libelle = i === 1 ? 'Copie du permis de conduire B ou C' : 'Copie du diplôme professionnel exigé (CQM, CQP ou CAP)';
    await insere('pieces_dossier', { concours_id: concours, profil_id: specialistes[i], libelle, ordre: ordre++ });
  }

  return `Armée (rang) 2026 : ${tous.length} profils, 6 phases`;
};
