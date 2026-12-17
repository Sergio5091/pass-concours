// Bénin — Police municipale : première vague de 1 500 agents spéciaux (CDD) pour dix communes
// de l'Alibori, de l'Atacora et du Borgou, au titre de 2026.
// Source : offre n°166 sur gouv.bj. Les conditions et la sélection sont dans le communiqué PDF MISP/MDGL :
// À COMPLÉTER avant publication dans l'application.

const ORGANISME = 'Ministère de l’Intérieur (MISP) et Ministère de la Décentralisation (MDGL)';

module.exports = async ({ insere, lie, efface }) => {
  await efface('BJ', ORGANISME, 2026);

  const concours = await insere('concours', {
    pays: 'BJ',
    nom: 'Police municipale — 1 500 agents spéciaux (Alibori, Atacora, Borgou)',
    organisme: ORGANISME,
    annee_titre: 2026,
    description: 'Contrat à durée déterminée. Dix communes du nord. Conditions et sélection à relever sur le communiqué officiel.',
    statut: 'termine',
    date_debut_dossier: '2026-04-10',
    date_fin_dossier: '2026-04-20',
    publie: false, // incomplet : à compléter avant de l'afficher
  });
  await insere('communiques', {
    concours_id: concours, titre: 'Recrutement d’agents spéciaux de Police municipale',
    url: 'https://www.gouv.bj/opportunite/166/recrutement-agents-speciaux-police-municipale-profit-communes/',
    alerte_envoyee: true,
  });

  const agents = await insere('profils', {
    concours_id: concours, nom: 'Agents spéciaux de Police municipale', mode_recrutement: 'contrat (CDD)', places: 1500,
    diplome_requis: 'Non précisé dans les sources consultées',
    conditions_autres: 'Préciser sa localité de résidence. Âge, diplôme et taille à relever sur le communiqué.',
  });
  const dossier = await insere('phases', {
    concours_id: concours, ordre: 1, type: 'dossier', nom: 'Dépôt des dossiers', date_debut: '2026-04-10', date_fin: '2026-04-20',
    lieu: 'Commissariat de police d’arrondissement, ou par WhatsApp : 01 99 69 06 06 (Alibori), 01 54 48 36 48 (Atacora), 01 95 01 70 08 (Borgou)',
  });
  await lie('profil_phases', 'profil_id', 'phase_id', [[agents, dossier]]);

  await insere('pieces_dossier', { concours_id: concours, ordre: 1, libelle: 'Copie de la carte nationale d’identité ou du CIP' });

  return 'Police municipale 2026 : 1 profil, 1 phase (incomplet, non publié)';
};
