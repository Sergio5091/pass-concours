// Bénin — Ministère de la Justice : 50 auditeurs de justice et 50 élèves greffiers (avis 2026).
// Source officielle : avis n°004/MTFP/DC/SGM/DGFP/DRAE/STCD/SA sur gouv.bj.

const ORGANISME = 'Ministère de la Justice et de la Législation';

module.exports = async ({ insere, matiere, lie, efface }) => {
  await efface('BJ', ORGANISME, 2026);
  const cg = await matiere('Culture générale');
  const procPenale = await matiere('Procédure pénale');
  const procCivile = await matiere('Procédure civile');
  const droitPenal = await matiere('Droit pénal général');

  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Justice — recrutement de 50 auditeurs de justice et 50 élèves greffiers',
    organisme: ORGANISME,
    annee_titre: 2026,
    description: 'Dépôt en personne dans les Directions départementales du Travail et de la Fonction publique, après paiement en ligne des frais. Personnes handicapées : 5 ans de plus sur la limite d’âge.',
    statut: 'termine',
    url_inscription: 'https://www.travail.gouv.bj',
    date_debut_dossier: '2026-04-27',
    date_fin_dossier: '2026-05-11',
    publie: true,
  });
  await insere('communiques', {
    concours_id: concours, numero: '004/MTFP/DC/SGM/DGFP/DRAE/STCD/SA', titre: 'Avis de recrutement',
    url: 'https://www.gouv.bj/opportunite/169/avis-recrutement-cent-auditeurs-justice-eleves-greffiers-profit-ministere-justice-legislation/',
    alerte_envoyee: true,
  });

  const auditeurs = await insere('profils', {
    concours_id: concours, nom: 'Auditeurs de justice', places: 50, frais_inscription: 5000,
    diplome_requis: 'Maîtrise ou master en droit, ou titre équivalent',
    age_min: 21, age_max: 35, date_reference_age: '2026-01-01',
    conditions_autres: '45 places ouvertes à tous, 5 réservées aux greffiers, officiers de justice, officiers ministériels, enseignants et avocats (5 ans d’exercice). 2 places pour personnes handicapées. Limite d’âge prorogeable jusqu’à 40 ans (service militaire, enfants à charge).',
  });
  const greffiers = await insere('profils', {
    concours_id: concours, nom: 'Élèves greffiers', places: 50, frais_inscription: 5000,
    diplome_requis: 'Licence en droit',
    age_min: 18, age_max: 38, date_reference_age: '2026-12-31',
    conditions_autres: '35 places pour les non-fonctionnaires, 15 pour les secrétaires et assistants des services judiciaires fonctionnaires (3 ans d’ancienneté). 3 places pour personnes handicapées.',
  });

  const dossier = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'dossier', nom: 'Dépôt des dossiers', date_debut: '2026-04-27', date_fin: '2026-05-11',
    lieu: 'Directions départementales du Travail et de la Fonction publique (12 départements)',
  });
  const ecrit = await insere('phases', {
    concours_id: concours, ordre: 2, type: 'ecrit', nom: 'Épreuves écrites', date_debut: '2026-06-20', date_fin: '2026-06-21',
    lieu: 'Auditeurs : Littoral. Greffiers : Atacora, Borgou, Littoral, Mono, Ouémé, Zou.',
    description: 'Auditeurs admis avec une moyenne d’au moins 12/20, dans la limite des places.',
  });
  for (const ph of [dossier, ecrit]) await lie('profil_phases', 'profil_id', 'phase_id', [[auditeurs, ph], [greffiers, ph]]);

  const epreuves = [
    [auditeurs, 'Culture générale', 1, 8, cg],
    [auditeurs, 'Procédure pénale', 2, 8, procPenale],
    [auditeurs, 'Procédure civile', 2, 8, procCivile],
    [greffiers, 'Culture générale', 1, 5, cg],
    [greffiers, 'Droit pénal général', 2, 5, droitPenal],
  ];
  for (let i = 0; i < epreuves.length; i++) {
    const [profil, intitule, coefficient, note, mat] = epreuves[i];
    const id = await insere('epreuves', {
      phase_id: ecrit, profil_id: profil, intitule, format: 'redaction', duree_minutes: 180, coefficient,
      note_eliminatoire: note, ordre: i + 1,
    });
    await lie('epreuve_matieres', 'epreuve_id', 'matiere_id', [[id, mat]]);
  }

  const pieces = [
    ['Fiche d’inscription remplie, datée et signée (sur place ou sur travail.gouv.bj)', null, true],
    ['Photocopie de l’acte de naissance sécurisé', null, true],
    ['Photocopie du diplôme exigé', null, true],
    ['Photocopie du certificat de nationalité', null, true],
    ['Extrait de casier judiciaire de moins de 3 mois', null, true],
    ['Certificat médical d’aptitude de moins de 3 mois (médecin inscrit à l’Ordre)', null, true],
    ['Quittance de 5 000 FCFA payée en ligne sur paiement.tresorbenin.bj', null, true],
    ['Attestation d’équivalence (diplôme étranger)', null, false],
    ['Certificat d’individualité (si les noms diffèrent selon les pièces)', null, false],
    ['Certificat médical précisant le handicap, ou carte d’égalité des chances (personnes handicapées)', null, false],
    ['Pièce attestant la qualité professionnelle et 5 ans d’exercice (places réservées)', auditeurs, false],
    ['Arrêté de titularisation et acte du dernier grade (fonctionnaires)', greffiers, false],
  ];
  for (let i = 0; i < pieces.length; i++) {
    const [libelle, profil_id, obligatoire] = pieces[i];
    await insere('pieces_dossier', { concours_id: concours, profil_id, libelle, obligatoire, ordre: i + 1 });
  }

  return 'Justice 2026 : 2 profils, 2 phases';
};
