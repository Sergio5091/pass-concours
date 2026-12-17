// Bénin — Concours d'entrée en 1re année des écoles et instituts des universités publiques, 2026-2027.
// Source : communiqué du Ministère de l'Enseignement supérieur (gouv.bj, article 3619) et La Nouvelle Tribune.
// Les matières par école sont dans le communiqué PDF : À COMPLÉTER.

const ORGANISME = 'Ministère de l’Enseignement supérieur et de la Recherche scientifique';

const ECOLES = [
  // [sigle, nom complet si connu, épreuves le 10 (instituts) ou le 11 septembre (ENS)]
  ['INMeS', 'Institut national médico-sanitaire', 10],
  ['IFSIO', 'Institut de formation en soins infirmiers et obstétricaux', 10],
  ['ENSPD', null, 10],
  ['ENSTIC', null, 10],
  ['ENEAM', 'École nationale d’économie appliquée et de management', 10],
  ['INSPEI', null, 10],
  ['INJEPS', 'Institut national de la jeunesse, de l’éducation physique et du sport', 10],
  ['IUEP-MA (Djougou)', null, 10],
  ['ENS Natitingou', 'École normale supérieure de Natitingou', 11],
  ['ENS Porto-Novo', 'École normale supérieure de Porto-Novo', 11],
  ['ENSET Lokossa', 'École normale supérieure de l’enseignement technique de Lokossa', 11],
];

module.exports = async ({ insere, lie, efface }) => {
  await efface('BJ', ORGANISME, 2026);

  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Concours d’entrée dans les écoles et instituts des universités publiques',
    organisme: ORGANISME,
    annee_titre: 2026,
    description: 'Préinscription en ligne puis dépôt du dossier physique dans un centre. Personnes handicapées : 5 ans de plus sur l’âge et un quart de temps en plus aux épreuves.',
    statut: 'termine',
    url_inscription: 'https://www.concours.enseignementsuperieur.gouv.bj',
    date_debut_dossier: '2026-08-03',
    date_fin_dossier: '2026-08-17',
    publie: true,
  });
  const communiques = [
    ['Ouverture des inscriptions', '2026-08-03', 'https://www.gouv.bj/article/3619/concours-entree-dans-ecoles-instituts-universites-publiques-benin-inscriptions-ouvertes/'],
    ['Report de la clôture au 4 septembre 2026 à 17 h', null, 'https://beninwebtv.bj/benin-prorogation-de-la-date-dinscription-pour-les-concours-dentree-dans-les-ecoles-universitaires-publiques/'],
  ];
  for (const [titre, date_publication, url] of communiques) {
    await insere('communiques', { concours_id: concours, titre, date_publication, url, alerte_envoyee: true });
  }

  const dossier = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'dossier', nom: 'Préinscription en ligne et dépôt du dossier',
    date_debut: '2026-08-03', date_fin: '2026-09-04',
    lieu: 'ENS Natitingou, IFSIO Parakou, ENSET Lokossa, INSPEI Abomey, INMeS Cotonou, ENS Porto-Novo',
    description: 'Clôture prévue le 17 août 2026, reportée au 4 septembre 2026 à 17 h.',
  });
  const ecrit10 = await insere('phases', {
    concours_id: concours, ordre: 2, type: 'ecrit', nom: 'Épreuves écrites (instituts)', date_debut: '2026-09-10',
    lieu: 'Cotonou, Abomey, Parakou, Lokossa, Natitingou, Porto-Novo',
  });
  const ecrit11 = await insere('phases', {
    concours_id: concours, ordre: 3, type: 'ecrit', nom: 'Épreuves écrites (ENS et ENSET)', date_debut: '2026-09-11',
    lieu: 'Cotonou, Abomey, Parakou, Lokossa, Natitingou, Porto-Novo',
  });

  for (const [sigle, nomComplet, jour] of ECOLES) {
    const profil = await insere('profils', {
      concours_id: concours, nom: nomComplet ? `${sigle} — ${nomComplet}` : sigle,
      diplome_requis: 'Baccalauréat 2026 (ou équivalent) avec au moins la mention Assez-Bien',
      age_max: 21, date_reference_age: '2026-12-31', frais_inscription: 5000,
      conditions_autres: 'Nationalité béninoise. Matières de l’écrit propres à chaque école : à relever sur le communiqué.',
    });
    await lie('profil_phases', 'profil_id', 'phase_id', [[profil, dossier], [profil, jour === 10 ? ecrit10 : ecrit11]]);
  }

  const pieces = [
    'Fiche de préinscription imprimée',
    'Fiche d’inscription (à retirer au centre de dépôt)',
    'Récépissé du paiement de 5 000 FCFA au Trésor public (au profit de la Direction des Examens et Concours)',
  ];
  for (let i = 0; i < pieces.length; i++) await insere('pieces_dossier', { concours_id: concours, libelle: pieces[i], ordre: i + 1 });

  return `Écoles des universités 2026 : ${ECOLES.length} écoles, 3 phases`;
};
