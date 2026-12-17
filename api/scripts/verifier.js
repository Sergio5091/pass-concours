// Affiche le parcours d'un profil, comme l'application le montrera au candidat.
// Lancer avec : npm run verifier
// Autre profil : npm run verifier -- "Élèves contrôleurs des Douanes"
const pool = require('../db');

const nomProfil = process.argv[2] || 'Élèves préposés des Douanes'; // nom exact d'un profil
const fmt = (d) => (d ? d.split('-').reverse().join('/') : 'date à venir'); // "2026-07-18" → "18/07/2026"
const fcfa = (n) => (n ? `${n.toLocaleString('fr-FR')} FCFA` : 'non précisés');

async function main() {
  const { rows: [p] } = await pool.query(
    `SELECT p.*, c.nom AS concours, c.url_inscription, c.date_debut_dossier, c.date_fin_dossier, c.id AS cid
       FROM profils p JOIN concours c ON c.id = p.concours_id WHERE p.nom = $1`,
    [nomProfil]
  );
  if (!p) throw new Error(`Profil introuvable : « ${nomProfil} ». Lance d'abord : npm run seed`);

  console.log(`\n${p.concours}\nProfil : ${p.nom}${p.places ? ` — ${p.places.toLocaleString('fr-FR')} place${p.places > 1 ? 's' : ''}` : ''}`);
  const age = p.age_min && p.age_max ? `${p.age_min} à ${p.age_max} ans` : p.age_max ? `${p.age_max} ans au plus` : 'âge non précisé';
  console.log(`Conditions : ${p.diplome_requis} ; ${age} ; frais ${fcfa(p.frais_inscription)}`);
  if (p.conditions_autres) console.log(`            ${p.conditions_autres}`);
  const periode = p.date_debut_dossier ? `du ${fmt(p.date_debut_dossier)} au ${fmt(p.date_fin_dossier)}` : `jusqu'au ${fmt(p.date_fin_dossier)}`;
  console.log(`Dossier : ${periode}${p.url_inscription ? ` sur ${p.url_inscription}` : ''}`);

  const { rows: pieces } = await pool.query(
    'SELECT libelle FROM pieces_dossier WHERE concours_id = $1 AND (profil_id IS NULL OR profil_id = $2) ORDER BY ordre',
    [p.cid, p.id]
  );
  console.log('\nPièces à fournir :');
  pieces.forEach((x) => console.log(`  [ ] ${x.libelle}`));

  const { rows: phases } = await pool.query(
    `SELECT ph.* FROM phases ph JOIN profil_phases pp ON pp.phase_id = ph.id
      WHERE pp.profil_id = $1 ORDER BY ph.ordre`,
    [p.id]
  );
  console.log('\nÉtapes :');
  const ecrites = [];
  for (const [i, ph] of phases.entries()) {
    console.log(`  ${i + 1}. ${ph.nom} (${fmt(ph.date_debut)})${ph.eliminatoire ? ' — éliminatoire' : ''}`);
    const { rows: epreuves } = await pool.query(
      'SELECT * FROM epreuves WHERE phase_id = $1 AND (profil_id IS NULL OR profil_id = $2) ORDER BY ordre',
      [ph.id, p.id]
    );
    for (const e of epreuves) {
      const infos = [e.details, e.duree_minutes && `${e.duree_minutes / 60} h`, e.coefficient && `coef ${Number(e.coefficient)}`]
        .filter(Boolean).join(', ');
      console.log(`       • ${e.intitule}${infos ? ` (${infos})` : ''}`);
      if (ph.type === 'ecrit') ecrites.push(e);
    }
  }

  const total = ecrites.reduce((s, e) => s + Number(e.coefficient || 0), 0);
  console.log('\nPoids de chaque matière à l’écrit (pour le plan de révision) :');
  if (!phases.some((ph) => ph.type === 'ecrit')) console.log('  pas d’épreuve écrite pour ce profil');
  else if (!ecrites.length) console.log('  matières non encore publiées');
  else if (ecrites.length === 1) console.log(`  ${ecrites[0].intitule} : 100 % (épreuve unique)`);
  else if (!total) ecrites.forEach((e) => console.log(`  ${e.intitule} : coefficient non publié`));
  else ecrites.forEach((e) => console.log(`  ${e.intitule} : ${Math.round((Number(e.coefficient) / total) * 100)} %`));
}

main()
  .catch((e) => {
    console.error('Erreur :', e.message);
    process.exit(1);
  })
  .finally(() => pool.end());
