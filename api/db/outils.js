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
  // efface(pays, organisme, annee) → supprime l'ancienne version d'un concours avant de le réécrire.
  // Les quiz et tests de niveau du back-office liés à ce concours ne sont pas effacés : relier() les rattache ensuite
  // au concours réécrit (le contrôle du lien attend la fin de la transaction).
  const effaces = [];
  const efface = async (pays, organisme, annee) => {
    const { rows } = await db.query('SELECT id FROM concours WHERE pays = $1 AND organisme = $2 AND annee_titre = $3', [pays, organisme, annee]);
    if (rows.length) {
      await db.query('SET CONSTRAINTS quiz_concours_fk DEFERRED');
      effaces.push({ pays, organisme, annee, anciens: rows.map((r) => r.id) });
    }
    return db.query('DELETE FROM concours WHERE pays = $1 AND organisme = $2 AND annee_titre = $3', [pays, organisme, annee]);
  };
  // relier() → à appeler après le fichier du concours : les quiz liés à l'ancienne version passent à la nouvelle
  const relier = async () => {
    for (const e of effaces) {
      const { rows } = await db.query('SELECT id FROM concours WHERE pays = $1 AND organisme = $2 AND annee_titre = $3', [e.pays, e.organisme, e.annee]);
      if (!rows[0]) continue; // le concours n'a pas été réécrit : la fin de la transaction refusera, et rien ne sera effacé
      await db.query('UPDATE quiz SET concours_id = $1 WHERE concours_id = ANY($2::int[])', [rows[0].id, e.anciens]);
    }
  };
  return { db, insere, matiere, lie, efface, relier };
}

module.exports = { outils, slugify };
