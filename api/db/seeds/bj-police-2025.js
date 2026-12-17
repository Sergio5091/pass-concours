// Bénin — Police républicaine : recrutement de 715 élèves agents de police au titre de 2025.
// Sources : communiqué de lancement (14/11/2025), communiqué radio-télévisé n°026/MISP/DC/SGM/DGPR/SA du 10/12/2025
// (phase sportive), communiqué sur la phase écrite (presse, à vérifier sur dgpr.bj).

const ORGANISME = 'Direction générale de la Police républicaine';

module.exports = async ({ insere, matiere, lie, efface }) => {
  await efface('BJ', ORGANISME, 2025);
  const cultureGenerale = await matiere('Culture générale');

  // ── Le concours ──
  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Police républicaine — recrutement de 715 élèves agents de police',
    organisme: ORGANISME,
    annee_titre: 2025,
    description: 'Concours direct, 715 places. Les candidatures féminines sont vivement souhaitées.',
    statut: 'termine',
    url_inscription: 'https://concours.dgpr.easyiteam.bj',
    date_debut_dossier: '2025-11-17',
    date_fin_dossier: '2025-11-28',
    publie: true,
  });

  const communiques = [
    ['Lancement du concours', '2025-11-14',
      'https://www.banouto.bj/societe/article/20251115-concours-de-recrutement-de-715-eleves-agents-de-police-republicaine-conditions-pieces-a-fournir-et-date-d-inscription', null],
    ['Phase sportive des 12 et 13 décembre 2025', '2025-12-10',
      'https://www.dgpr.bj/phase-sportive-du-concours-de-recrutement-de-sept-cent-quinze-715-eleves-agents-de-police-au-titre-de-lannee-2025/',
      '026/MISP/DC/SGM/DGPR/SA'],
  ];
  for (const [titre, date_publication, url, numero] of communiques) {
    await insere('communiques', { concours_id: concours, numero, titre, date_publication, url, alerte_envoyee: true });
  }

  // ── Les profils ── (mêmes épreuves, seul l'âge change)
  const commun = {
    concours_id: concours,
    diplome_requis: 'Baccalauréat ou diplôme équivalent',
    date_reference_age: '2025-12-31',
    frais_inscription: 10000,
    conditions_autres:
      'Taille minimale : 1,70 m (hommes), 1,65 m (femmes). Ne pas être agent de l’État. ' +
      'N’avoir jamais été poursuivi, incarcéré ni condamné, même avec sursis.',
  };
  const civils = await insere('profils', { ...commun, nom: 'Élèves agents de police (civils)', age_min: 18, age_max: 25, places: 715 });
  const demobilises = await insere('profils', { ...commun, nom: 'Élèves agents de police (militaires démobilisés)', age_min: 18, age_max: 26 });
  const profils = [civils, demobilises];

  // ── Les phases ──
  const dossier = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'dossier', nom: 'Étude des dossiers',
    date_debut: '2025-12-09', description: 'Listes des retenus affichées dans les 12 Directions départementales et en ligne.',
  });
  const sport = await insere('phases', {
    concours_id: concours, ordre: 2, type: 'sport', nom: 'Phase sportive',
    date_debut: '2025-12-12', date_fin: '2025-12-13', lieu: 'Directions départementales de la Police républicaine',
    description: 'Se présenter à 6 h précises avec toutes les pièces du dossier.',
  });
  const ecrit = await insere('phases', {
    concours_id: concours, ordre: 3, type: 'ecrit', nom: 'Phase écrite', date_debut: '2025-12-27',
  });
  const medical = await insere('phases', {
    concours_id: concours, ordre: 4, type: 'visite_medicale', nom: 'Visite médicale d’aptitude',
    lieu: 'Centre de santé de la Police républicaine, Vêdoko (Cotonou)',
    description: 'Pour les admissibles de l’écrit, selon le chronogramme publié avec les résultats.',
  });
  for (const ph of [dossier, sport, ecrit, medical]) await lie('profil_phases', 'profil_id', 'phase_id', profils.map((p) => [p, ph]));

  // ── Les épreuves ── (communes aux deux profils)
  await insere('epreuves', { phase_id: sport, intitule: 'Endurance', format: 'sportive', details: '4 000 m hommes / 2 000 m femmes', ordre: 1 });
  const dissertation = await insere('epreuves', {
    phase_id: ecrit, intitule: 'Dissertation de culture générale', format: 'redaction', duree_minutes: 180, ordre: 1,
  });
  await lie('epreuve_matieres', 'epreuve_id', 'matiere_id', [[dissertation, cultureGenerale]]);

  // ── Les pièces du dossier ──
  const pieces = [
    'Formulaire d’inscription rempli en ligne',
    'Copie d’acte de naissance sécurisé',
    'Copie légalisée du certificat de nationalité',
    'Extrait de casier judiciaire de moins de 3 mois',
    'Copie légalisée du baccalauréat ou équivalent (ou attestation d’équivalence pour un diplôme étranger)',
    'Photocopie de la CIP, de la carte d’identité biométrique ou du passeport en cours de validité',
    'Droits d’inscription de 10 000 FCFA payés en ligne sur la plateforme du concours',
  ];
  for (let i = 0; i < pieces.length; i++) {
    await insere('pieces_dossier', { concours_id: concours, libelle: pieces[i], ordre: i + 1 });
  }

  return `Police 2025 : ${profils.length} profils, 4 phases`;
};
