// Bénin — Douanes : recrutement de 150 fonctionnaires au titre de 2024.
// Sources : communiqués officiels n°453-C du 31/07/2025, n°204-C du 13/05/2026 et n°306-C du 02/07/2026.

// Spécialistes sur titre : [profil, diplôme, places, épreuve de spécialité]
const SPECIALISTES = [
  ['Spécialiste des ressources humaines', 'Master en gestion des ressources humaines', 2, 'Droit du travail'],
  ['Analyste programmeur', 'Licence en informatique de gestion', 3, 'Modélisation et programmation informatique'],
  ['Technicien supérieur de planification', 'Licence de technicien supérieur en planification', 1, 'Technique de planification'],
  ['Administrateur web / communicant', 'Licence en informatique option web/communicant', 1, 'Langages HTML et PHP et contrôle de gestion'],
  ['Archiviste', 'Licence en informatique et archivage numérique', 1, 'Gestion de bases de données et plateformes (SharePoint, Drupal)'],
  ['Gestionnaire des risques', 'Master en audit, finances ou contrôle de gestion', 2, 'Audit et contrôle de gestion'],
  ['Administrateur de bases de données', 'Licence en informatique de gestion option bases de données', 1, 'Gestion de bases de données avancées'],
  ['Sécurité informatique', 'Licence en réseaux et sécurité informatique', 1, "Sécurité des systèmes d'information"],
  ['Spécialiste réseau et système', 'Licence en réseau et système', 1, 'Réseau et système'],
  ['Administrateur des finances (marchés publics)', 'Master en gestion des marchés publics', 1, 'Analyse financière et finance des marchés publics'],
  ['Juriste', 'Master en droit et pratique des juridictions', 1, 'Droit administratif'],
  ['Analyste de données', 'Licence professionnelle en science des données ou DTS/ingénieur en statistique', 1, 'Analyse de données multidimensionnelle'],
  ['Statisticien', 'Licence professionnelle en statistiques ou DTS/ingénieur en statistiques', 2, 'Statistique inférentielle'],
  ['Économètre', 'Licence professionnelle en économétrie ou ingénieur des travaux statistiques', 1, 'Économétrie'],
  ['Administrateur du Trésor', 'Master en administration du Trésor ou en finances et contrôle de gestion', 1, "Comptabilité de l'État"],
];

module.exports = async ({ insere, matiere, lie, efface }) => {
await efface('BJ', 'Direction générale des Douanes', 2024);

  const cultureGenerale = await matiere('Culture générale');
  const maths = await matiere('Mathématiques');
  const compta = await matiere('Comptabilité');
  const financesPubliques = await matiere('Finances publiques');
  const psychotechnique = await matiere('Tests psychotechniques');

  // ── Le concours ──
  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Douanes — recrutement de 150 fonctionnaires',
    organisme: 'Direction générale des Douanes',
    annee_titre: 2024,
    description: '120 élèves préposés et 10 élèves contrôleurs par concours direct, et 20 spécialistes recrutés sur titre.',
    statut: 'termine',
    url_inscription: 'https://concours.douanes.gouv.bj/',
    date_debut_dossier: '2025-07-31',
    date_fin_dossier: '2025-08-13',
    publie: true,
  });

  const communiques = [
    ['453-C/DBP/DAFL/DRH/SP', 'Lancement du concours', '2025-07-31', 'https://www.gouv.bj/opportunite/137/'],
    ['204-C', 'Candidats retenus après les tests psychotechniques', '2026-05-13',
      'https://douanes.gouv.bj/wp-content/uploads/2026/05/COMMUNIQUE-204-C-DU-13-05-2026-PORTANT-DELIBERATION-EPREUVES-PSYCHOTECHNIQUES-_CONCOURS-RECRUTEMENT-150-FD-AU-TITRE-ANNEE-2024_0001.pdf'],
    ['306-C/DGD/DBP/DRH/SP', 'Convocation aux épreuves écrites du 18 juillet 2026', '2026-07-02', 'https://www.gouv.bj/doc/1004/download'],
  ];
  for (const [numero, titre, date_publication, url] of communiques) {
    await insere('communiques', { concours_id: concours, numero, titre, date_publication, url, alerte_envoyee: true });
  }

  // ── Les profils ──
  const preposes = await insere('profils', {
    concours_id: concours, nom: 'Élèves préposés des Douanes', diplome_requis: 'Baccalauréat ou diplôme équivalent',
    age_min: 18, age_max: 25, date_reference_age: '2024-12-31', places: 120, frais_inscription: 5000,
  });
  const controleurs = await insere('profils', {
    concours_id: concours, nom: 'Élèves contrôleurs des Douanes',
    diplome_requis: 'Licence en droit ou en sciences économiques, ou diplôme équivalent',
    age_min: 18, age_max: 30, date_reference_age: '2024-12-31', places: 10, frais_inscription: 10000,
  });
  const specialistes = [];
  for (const [nom, diplome, places] of SPECIALISTES) {
    specialistes.push(await insere('profils', {
      concours_id: concours, nom, mode_recrutement: 'sur titre', diplome_requis: `${diplome}, ou diplôme équivalent`,
      age_max: 40, date_reference_age: '2024-12-31', places, frais_inscription: 10000,
    }));
  }
  const directs = [preposes, controleurs];
  const tous = [...directs, ...specialistes];

  // ── Les phases ──
  // Dates du communiqué de lancement ; l'écrit a été reporté au 18/07/2026 (communiqué 306-C).
  const sport = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'sport', nom: 'Épreuves sportives',
    date_debut: '2025-09-01', date_fin: '2025-09-02', lieu: 'Un centre par département',
  });
  const psycho = await insere('phases', {
    concours_id: concours, ordre: 2, type: 'psychotechnique', nom: 'Test psychotechnique',
    description: 'Prévu les 5 et 6 septembre 2025, puis reporté (voir les communiqués).',
  });
  const ecrit = await insere('phases', {
    concours_id: concours, ordre: 3, type: 'ecrit', nom: 'Épreuves écrites',
    date_debut: '2026-07-18', date_fin: '2026-07-18', lieu: 'CEG Sainte Rita, Cotonou (centre unique)',
  });
  await lie('profil_phases', 'profil_id', 'phase_id', [
    ...directs.map((p) => [p, sport]), // les spécialistes sur titre ne passent pas le sport
    ...tous.map((p) => [p, psycho]),
    ...tous.map((p) => [p, ecrit]),
  ]);

  // ── Les épreuves ──
  await insere('epreuves', { phase_id: sport, intitule: 'Endurance', format: 'sportive', details: '1 000 mètres', ordre: 1 });
  await insere('epreuves', { phase_id: sport, intitule: 'Vitesse', format: 'sportive', details: '100 m hommes / 80 m femmes', ordre: 2 });
  await insere('epreuves', { phase_id: sport, intitule: 'Grimper de corde', format: 'sportive', ordre: 3 });

  const testPsycho = await insere('epreuves', { phase_id: psycho, intitule: 'Test psychotechnique', format: 'psychotechnique' });
  await lie('epreuve_matieres', 'epreuve_id', 'matiere_id', [[testPsycho, psychotechnique]]);

  const ecrite = async (profil, intitule, minutes, coefficient, ordre, matieres) => {
    const id = await insere('epreuves', {
      phase_id: ecrit, profil_id: profil, intitule, format: 'redaction', duree_minutes: minutes, coefficient, ordre,
    });
    await lie('epreuve_matieres', 'epreuve_id', 'matiere_id', matieres.map((m) => [id, m]));
  };
  await ecrite(preposes, 'Culture générale', 180, 1, 1, [cultureGenerale]);
  await ecrite(preposes, 'Mathématiques ou Comptabilité', 180, 3, 2, [maths, compta]);
  await ecrite(controleurs, 'Culture générale', 180, 1, 1, [cultureGenerale]);
  await ecrite(controleurs, 'Finances publiques ou Comptabilité générale', 180, 3, 2, [financesPubliques, compta]);
  for (let i = 0; i < SPECIALISTES.length; i++) {
    const specialite = SPECIALISTES[i][3];
    await ecrite(specialistes[i], 'Culture générale', 120, 1, 1, [cultureGenerale]);
    await ecrite(specialistes[i], specialite, 180, 3, 2, [await matiere(specialite)]);
  }

  // ── Les pièces du dossier ──
  // profil vide = demandée à tous ; sinon propre à un profil
  const pieces = [
    ['Formulaire d’inscription en ligne', null],
    ['Extrait d’acte de naissance sécurisé ou pièce en tenant lieu', null],
    ['Extrait de casier judiciaire de moins de 3 mois', null],
    ['Copie d’une pièce d’identité valide (CIP, carte biométrique, CNI ou passeport légalisés)', null],
    ['Copie légalisée du baccalauréat ou diplôme équivalent', preposes],
    ['Droits d’inscription de 5 000 FCFA payés en ligne', preposes],
    ['Copie légalisée de la licence en droit ou en sciences économiques', controleurs],
    ['Droits d’inscription de 10 000 FCFA payés en ligne', controleurs],
    ...directs.map((p) => ['Certificat médical d’aptitude aux épreuves sportives (médecin inscrit à l’Ordre)', p]),
    ...specialistes.flatMap((p) => [
      ['Copie légalisée du diplôme de licence ou de master demandé', p],
      ['Certificat médical d’aptitude physique (médecin inscrit à l’Ordre)', p],
      ['Droits d’inscription de 10 000 FCFA payés en ligne', p],
    ]),
  ];
  for (let i = 0; i < pieces.length; i++) {
    await insere('pieces_dossier', { concours_id: concours, profil_id: pieces[i][1], libelle: pieces[i][0], ordre: i + 1 });
  }

  return `Douanes 2024 : ${tous.length} profils, 3 phases`;
};
