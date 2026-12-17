// Bénin — Eaux, Forêts et Chasse : recrutement de 135 fonctionnaires au titre de 2025 (organisé en 2026).
// Sources : communiqué de la DGEFC (27/07/2026) repris par setondji.org ; report du dépôt (10/08/2026),
// phase sportive et écrite (Benin Web TV) ; admissibles et visite médicale (11/11/2026).

const ORGANISME = 'Direction générale des Eaux, Forêts et Chasse';

module.exports = async ({ insere, matiere, lie, efface }) => {
  await efface('BJ', ORGANISME, 2025);
  const francais = await matiere('Français');
  const foresterie = await matiere('Foresterie');

  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Eaux, Forêts et Chasse — recrutement de 135 fonctionnaires',
    organisme: ORGANISME,
    annee_titre: 2025,
    description: '95 gardes forestiers, 25 contrôleurs et 15 conservateurs. Diplômes étrangers : demande d’équivalence à la CNEED.',
    statut: 'en_cours',
    url_inscription: 'https://www.concours.dgefc.bj',
    date_debut_dossier: '2026-07-27',
    date_fin_dossier: '2026-08-09',
    publie: true,
  });
  const communiques = [
    ['Lancement du concours', '2026-07-27', 'https://www.setondji.org/explore/opportunites/c_concours-eaux-forets-chasse-benin-2026'],
    ['Report de la date limite de dépôt', '2026-08-10', 'https://beninwebtv.bj/eaux-forets-et-chasse-prorogation-du-delai-de-candidature-pour-le-recrutement-de-135-fonctionnaires/'],
    ['Réouverture du dépôt du 9 au 15 septembre 2026', null, 'https://lanouvelletribune.info/2026/09/benin-le-depot-des-dossiers-relance-pour-le-recrutement-de-135-agents-des-eaux-et-forets/'],
    ['Liste des admissibles et visite médicale du 16 au 18 novembre', '2026-11-11', 'https://beninwebtv.bj/concours-eaux-et-forets-au-benin-les-admissibles-convoques-a-la-visite-medicale-du-16-au-18-novembre/'],
  ];
  for (const [titre, date_publication, url] of communiques) {
    await insere('communiques', { concours_id: concours, titre, date_publication, url, alerte_envoyee: true });
  }

  const commun = { concours_id: concours, date_reference_age: '2026-12-31', age_min: 18, frais_inscription: 10000 };
  const gardes = await insere('profils', { ...commun, nom: 'Gardes forestiers', places: 95, age_max: 25,
    diplome_requis: 'BEAT option Eaux, Forêts et Chasse, ou équivalent' });
  const controleurs = await insere('profils', { ...commun, nom: 'Contrôleurs des Eaux, Forêts et Chasse', places: 25, age_max: 30,
    diplome_requis: 'DEAT option Foresterie, ou équivalent' });
  const conservateurs = await insere('profils', { ...commun, nom: 'Conservateurs des Eaux, Forêts et Chasse', places: 15, age_max: 30,
    diplome_requis: 'Ingénieur ou ingénieur des travaux des Eaux, Forêts et Chasse, ou Licence et Master en EFC, ou équivalent' });
  const profils = [gardes, controleurs, conservateurs];

  const sport = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'sport', nom: 'Épreuves sportives', date_debut: '2026-09-19',
    lieu: 'Akassato, Bohicon, Parakou, Natitingou',
    description: 'Prévues d’abord le 15 août 2026, puis tenues le 19 septembre après le report du dépôt.',
  });
  const ecrit = await insere('phases', {
    concours_id: concours, ordre: 2, type: 'ecrit', nom: 'Épreuves écrites', date_debut: '2026-09-26',
    lieu: 'Parakou (Nord), Dassa-Zoumè (Centre), Akassato (Sud)',
  });
  const medical = await insere('phases', {
    concours_id: concours, ordre: 3, type: 'visite_medicale', nom: 'Visite médicale', date_debut: '2026-11-16', date_fin: '2026-11-18',
    lieu: 'Cotonou',
  });
  for (const ph of [sport, ecrit, medical]) await lie('profil_phases', 'profil_id', 'phase_id', profils.map((p) => [p, ph]));

  await insere('epreuves', { phase_id: sport, intitule: 'Vitesse', format: 'sportive', details: '100 m hommes / 80 m femmes', ordre: 1 });
  await insere('epreuves', { phase_id: sport, intitule: 'Endurance', format: 'sportive', details: '1 000 m hommes / 800 m femmes', ordre: 2 });
  await insere('epreuves', { phase_id: sport, intitule: 'Grimper', format: 'sportive', details: '2 montées de 5 m hommes / 1 montée femmes', ordre: 3 });
  const compo = await insere('epreuves', { phase_id: ecrit, intitule: 'Composition française', format: 'redaction', ordre: 1, details: 'Durée et coefficient non publiés' });
  const fores = await insere('epreuves', { phase_id: ecrit, intitule: 'Foresterie', format: 'redaction', ordre: 2, details: 'Durée et coefficient non publiés' });
  await lie('epreuve_matieres', 'epreuve_id', 'matiere_id', [[compo, francais], [fores, foresterie]]);

  const pieces = [
    'Formulaire d’inscription rempli en ligne',
    'Extrait d’acte de naissance sécurisé',
    'Copie légalisée du certificat de nationalité',
    'Extrait de casier judiciaire de moins de 3 mois',
    'Copies légalisées des diplômes exigés',
    'Certificat médical d’aptitude physique',
    'Copie légalisée de la CIP, de la carte biométrique ou du passeport valide',
    'Quittance des droits de 10 000 FCFA payés en ligne',
  ];
  for (let i = 0; i < pieces.length; i++) await insere('pieces_dossier', { concours_id: concours, libelle: pieces[i], ordre: i + 1 });
  await insere('pieces_dossier', { concours_id: concours, libelle: 'Certificat de position militaire (candidats démobilisés)', obligatoire: false, ordre: 9 });

  return 'Eaux, Forêts et Chasse 2025 : 3 profils, 3 phases';
};
