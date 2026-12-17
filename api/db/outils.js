// Outils partagés par les fichiers de db/seeds/ : chaque fichier décrit un concours.
const slugify = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// Donne à un fichier de concours ses outils, liés à une connexion ouverte dans une transaction.
function outils(db) {
  // insere('table', {colonne: valeur, …}) → renvoie l'id de la ligne créée
  const insere = async (table, data) => {
    const cols = Object.keys(data);
    const { rows } = await db.query(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(data)
    );
    return rows[0].id;
  };
  // matiere('Culture générale') → id ; la crée si elle n'existe pas encore (matières partagées entre concours)
  const matiere = async (nom) => {
    const { rows } = await db.query(
      `INSERT INTO matieres (nom, slug) VALUES ($1, $2)
       ON CONFLICT (nom) DO UPDATE SET nom = EXCLUDED.nom RETURNING id`,
      [nom, slugify(nom)]
    );
    return rows[0].id;
  };
  // lie('profil_phases', 'profil_id', 'phase_id', [[1, 2], …]) → remplit une table de liaison
  const lie = async (table, a, b, valeurs) => {
    for (const [x, y] of valeurs) await db.query(`INSERT INTO ${table} (${a}, ${b}) VALUES ($1, $2)`, [x, y]);
  };
  // efface(pays, organisme, annee) → supprime l'ancienne version d'un concours avant de le réécrire
  const efface = (pays, organisme, annee) =>
    db.query('DELETE FROM concours WHERE pays = $1 AND organisme = $2 AND annee_titre = $3', [pays, organisme, annee]);
  return { db, insere, matiere, lie, efface };
}

module.exports = { outils, slugify };
