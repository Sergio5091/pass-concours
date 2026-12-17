// Bénin — Forces armées béninoises : concours de formation initiale d'officiers, 2026.
// Les lauréats obtiennent des bourses de formation (école nationale ou à l'étranger), selon leur rang.
// Source : La Nouvelle Tribune, mars 2026 (communiqué officiel à retrouver).

const ORGANISME = 'Forces armées béninoises — officiers';

module.exports = async ({ insere, matiere, lie, efface }) => {
  await efface('BJ', ORGANISME, 2026);
  const m = {
    francais: await matiere('Français'),
    cg: await matiere('Culture générale'),
    anglais: await matiere('Anglais'),
    maths: await matiere('Mathématiques'),
    histoire: await matiere('Histoire'),
  };

  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Forces armées — concours de formation initiale d’officiers',
    organisme: ORGANISME,
    annee_titre: 2026,
    description: 'Ouvert aux militaires, anciens enfants de troupe et civils des deux sexes. Nombre de places non publié : les admissions suivent le classement et les bourses disponibles.',
    statut: 'termine',
    date_fin_dossier: '2026-03-20',
    publie: true,
  });
  await insere('communiques', {
    concours_id: concours, titre: 'Lancement du concours d’officiers 2026 (article de presse)',
    url: 'https://lanouvelletribune.info/2026/03/benin-larmee-recrute-ses-futurs-officiers-pour-2026/',
    resume: 'Communiqué officiel et sa date à retrouver.', alerte_envoyee: true,
  });

  const commun = {
    concours_id: concours, date_reference_age: '2026-12-31', frais_inscription: 5000,
    conditions_autres: 'Taille minimale : 1,65 m (garçons), 1,60 m (filles). Moralité irréprochable. Aptitude médicale et physique.',
  };
  const bac = await insere('profils', { ...commun, nom: 'Élèves officiers — niveau Baccalauréat', diplome_requis: 'Baccalauréat', age_max: 22 });
  const licence = await insere('profils', { ...commun, nom: 'Élèves officiers — niveau Licence', diplome_requis: 'Licence', age_max: 24 });
  const profils = [bac, licence];

  const dossier = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'dossier', nom: 'Dépôt des dossiers', date_fin: '2026-03-20',
    lieu: 'Direction des Écoles et des Sports (Gbégamey, Cotonou) ou Camp Séro Kpéra (Parakou)',
  });
  const sport = await insere('phases', {
    concours_id: concours, ordre: 2, type: 'sport', nom: 'Épreuves sportives', date_debut: '2026-04-15', date_fin: '2026-04-17',
  });
  const ecrit = await insere('phases', {
    concours_id: concours, ordre: 3, type: 'ecrit', nom: 'Épreuves écrites', date_debut: '2026-04-18', date_fin: '2026-04-19',
  });
  for (const ph of [dossier, sport, ecrit]) await lie('profil_phases', 'profil_id', 'phase_id', profils.map((p) => [p, ph]));

  await insere('epreuves', { phase_id: sport, intitule: 'Test de Cooper', format: 'sportive', details: 'Distance maximale courue en 12 minutes', ordre: 1 });
  await insere('epreuves', { phase_id: sport, intitule: 'Grimper', format: 'sportive', ordre: 2 });
  await insere('epreuves', { phase_id: sport, intitule: 'Abdominaux', format: 'sportive', ordre: 3 });

  const ecrites = [
    ['Composition française', [m.francais]],
    ['Culture générale', [m.cg]],
    ['Anglais', [m.anglais]],
    ['Mathématiques ou Histoire (au choix)', [m.maths, m.histoire]],
  ];
  for (let i = 0; i < ecrites.length; i++) {
    const id = await insere('epreuves', {
      phase_id: ecrit, intitule: ecrites[i][0], format: 'redaction', ordre: i + 1, details: 'Durée et coefficient non publiés',
    });
    await lie('epreuve_matieres', 'epreuve_id', 'matiere_id', ecrites[i][1].map((x) => [id, x]));
  }

  await insere('pieces_dossier', {
    concours_id: concours, ordre: 1,
    libelle: 'Certificat médical d’aptitude délivré par un médecin militaire ou un médecin-chef d’hôpital de zone',
  });
  await insere('pieces_dossier', { concours_id: concours, ordre: 2, libelle: 'Droits de participation de 5 000 FCFA' });
  await insere('pieces_dossier', {
    concours_id: concours, ordre: 3, obligatoire: false,
    libelle: 'Autres pièces : liste complète à relever sur le communiqué officiel',
  });

  return 'Armée (officiers) 2026 : 2 profils, 3 phases';
};
