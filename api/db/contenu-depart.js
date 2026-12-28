// Ajoute le contenu de départ : matières, thèmes, QCM, quiz et tests de niveau (fichiers de db/contenu/).
// Lancer avec : npm run seed:contenu   (après npm run seed, pour que les tests de niveau trouvent leurs concours)
//
// - On peut le relancer sans risque : ce qui existe déjà (même matière et même question, même titre de quiz) est gardé
//   tel quel, jamais écrasé. Les corrections faites dans le back-office ne sont donc pas perdues.
// - Les QCM, quiz et tests arrivent « à relire » : rien n'est en ligne tant qu'un membre de l'équipe ne l'a pas relu et publié.
// - Tout ou rien : une seule transaction.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pool = require('./index');
const { outils } = require('./outils');

const DOSSIER = path.join(__dirname, 'contenu');
const normaliser = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Mélange les réponses toujours de la même façon pour une question (la bonne n'est pas toujours « A ») */
function melanger(cle, reponses) {
  const graine = crypto.createHash('sha256').update(cle).digest();
  const r = reponses.map((texte, i) => ({ texte, i }));
  for (let i = r.length - 1; i > 0; i--) {
    const j = graine[i] % (i + 1);
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

async function main() {
  const db = await pool.connect();
  const bilan = { matieres: 0, themes: 0, qcm: 0, qcmGardes: 0, quiz: 0, quizGardes: 0, avertissements: [] };
  try {
    await db.query('BEGIN');
    const { matiere } = outils(db);
    const idDeCle = new Map(); // clé de la question → id dans la base

    const fichiers = fs.readdirSync(DOSSIER).filter((f) => f.endsWith('.js') && f !== 'quiz.js').sort();
    for (const fichier of fichiers) {
      const { matiere: nomMatiere, themes, questions } = require(path.join(DOSSIER, fichier));
      const avant = await db.query('SELECT 1 FROM matieres WHERE nom = $1', [nomMatiere]);
      const matiereId = await matiere(nomMatiere);
      if (!avant.rowCount) bilan.matieres++;

      const themeDe = new Map();
      for (const [ordre, nom] of themes.entries()) {
        const { rows } = await db.query(
          `INSERT INTO themes (matiere_id, nom, ordre) VALUES ($1, $2, $3)
           ON CONFLICT (matiere_id, nom) DO NOTHING RETURNING id`, [matiereId, nom, ordre + 1]);
        if (rows[0]) { bilan.themes++; themeDe.set(nom, rows[0].id); }
        else themeDe.set(nom, (await db.query('SELECT id FROM themes WHERE matiere_id = $1 AND nom = $2', [matiereId, nom])).rows[0].id);
      }

      const existantes = new Map((await db.query('SELECT id, enonce FROM questions WHERE matiere_id = $1', [matiereId])).rows
        .map((r) => [normaliser(r.enonce), r.id]));
      for (const [cle, theme, enonce, reponses, bonne, explication, o = {}] of questions) {
        if (idDeCle.has(cle)) throw new Error(`${fichier} : la clé ${cle} existe deux fois`);
        if (!themeDe.has(theme)) throw new Error(`${fichier} : ${cle} a un thème inconnu « ${theme} »`);
        if (reponses.length < 3 || reponses.length > 4 || !reponses[bonne]) throw new Error(`${fichier} : ${cle} doit avoir 3 ou 4 réponses et une bonne`);
        const deja = existantes.get(normaliser(enonce));
        if (deja) { idDeCle.set(cle, deja); bilan.qcmGardes++; continue; }
        const { rows } = await db.query(
          `INSERT INTO questions (matiere_id, theme_id, enonce, explication, difficulte, source, gratuite, statut)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'a_relire') RETURNING id`,
          [matiereId, themeDe.get(theme), enonce, explication, o.d ?? 1, o.s ?? null, o.g ?? false]);
        for (const [ordre, r] of melanger(cle, reponses).entries()) {
          await db.query('INSERT INTO reponses (question_id, texte, correcte, ordre) VALUES ($1, $2, $3, $4)',
            [rows[0].id, r.texte, r.i === bonne, ordre]);
        }
        idDeCle.set(cle, rows[0].id);
        bilan.qcm++;
      }
    }

    const { quiz, tests } = require(path.join(DOSSIER, 'quiz.js'));
    const ecrire = async (type, q, concoursId) => {
      const titre = q.titre;
      const existe = await db.query('SELECT 1 FROM quiz WHERE type = $1 AND titre = $2', [type, titre]);
      if (existe.rowCount) { bilan.quizGardes++; return; }
      if (type === 'test_niveau') {
        const autre = await db.query(
          `SELECT titre FROM quiz WHERE type = 'test_niveau' AND statut <> 'retiree' AND COALESCE(concours_id, 0) = COALESCE($1::int, 0)`, [concoursId]);
        if (autre.rowCount) {
          bilan.avertissements.push(`« ${titre} » pas ajouté : ce concours a déjà le test « ${autre.rows[0].titre} »`);
          return;
        }
      }
      const ids = q.questions.map((cle) => {
        if (!idDeCle.has(cle)) throw new Error(`quiz.js : « ${titre} » cite une question inconnue (${cle})`);
        return idDeCle.get(cle);
      });
      const matiereId = q.matiere ? (await db.query('SELECT id FROM matieres WHERE nom = $1', [q.matiere])).rows[0]?.id : null;
      if (q.matiere && !matiereId) throw new Error(`quiz.js : « ${titre} » cite une matière inconnue (${q.matiere})`);
      const { rows } = await db.query(
        `INSERT INTO quiz (type, titre, description, concours_id, matiere_id, duree_minutes, niveaux, gratuit, statut)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'a_relire') RETURNING id`,
        [type, titre, q.description ?? null, concoursId, matiereId ?? null, q.duree_minutes ?? null,
          JSON.stringify(q.niveaux ?? []), q.gratuit ?? (type === 'test_niveau')]); // le test de niveau est gratuit (cahier des charges)
      await db.query(
        'INSERT INTO quiz_questions (quiz_id, question_id, ordre) SELECT $1, q, o FROM unnest($2::int[]) WITH ORDINALITY AS t(q, o)',
        [rows[0].id, ids]);
      bilan.quiz++;
    };
    for (const q of quiz) await ecrire('quiz', q, null);
    for (const t of tests) {
      let concoursId = null;
      if (t.concours) {
        const { rows } = await db.query('SELECT id FROM concours WHERE organisme = $1 ORDER BY annee_titre DESC NULLS LAST, id DESC LIMIT 1', [t.concours]);
        if (!rows[0]) { bilan.avertissements.push(`« ${t.titre} » pas ajouté : concours introuvable (${t.concours}). Lance d'abord npm run seed.`); continue; }
        concoursId = rows[0].id;
      }
      await ecrire('test_niveau', t, concoursId);
    }

    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }

  console.log(`✔ Matières : ${bilan.matieres} ajoutée(s) · thèmes : ${bilan.themes} ajouté(s)`);
  console.log(`✔ QCM : ${bilan.qcm} ajouté(s), « à relire »${bilan.qcmGardes ? ` · ${bilan.qcmGardes} déjà dans la base, gardé(s) tels quels` : ''}`);
  console.log(`✔ Quiz et tests de niveau : ${bilan.quiz} ajouté(s), « à relire »${bilan.quizGardes ? ` · ${bilan.quizGardes} déjà là` : ''}`);
  for (const a of bilan.avertissements) console.log(`⚠ ${a}`);
  console.log('→ Relis-les dans le back-office (Questions, puis Quiz et tests), puis mets-les en ligne.');
}

main()
  .catch((e) => {
    console.error('Erreur :', e.message || e.code || String(e));
    process.exitCode = 1;
  })
  .finally(() => pool.end());
