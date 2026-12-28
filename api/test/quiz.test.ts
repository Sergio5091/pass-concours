// Tests des quiz et des tests de niveau (back-office), sur une base de test effacée puis remplie à chaque lancement.
// Lancer avec : TEST_DATABASE_URL="postgresql://postgres:MOT_DE_PASSE@localhost:5432/passconcours_test" npm test -w api
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DB, arreter, compte, lancer, pool, preparer, un } from './aide';

let api: Awaited<ReturnType<typeof compte>>;
before(async () => {
  await preparer();
  api = await compte('test@exemple.bj', 'Testeur', 'admin');
});
after(arreter);

// ─────────────────────────────────────────────
test('le contenu de départ est là, à relire, et le relancer ne double rien', async () => {
  const qcm = await un(`SELECT count(*)::int AS n, (count(*) FILTER (WHERE statut = 'a_relire'))::int AS a_relire FROM questions`);
  assert.equal(qcm.n, 142);
  assert.equal(qcm.a_relire, 142);
  // chaque QCM a 3 ou 4 réponses et une seule bonne
  const mauvais = await un(`SELECT count(*)::int AS n FROM (
      SELECT q.id FROM questions q JOIN reponses r ON r.question_id = q.id
       GROUP BY q.id HAVING count(*) NOT BETWEEN 3 AND 4 OR count(*) FILTER (WHERE r.correcte) <> 1) t`);
  assert.equal(mauvais.n, 0);
  // les bonnes réponses ne sont pas toutes en position A
  const positions = await un(`SELECT count(DISTINCT ordre)::int AS n FROM reponses WHERE correcte`);
  assert.ok(positions.n >= 3);

  lancer('contenu-depart.js');
  assert.equal((await un('SELECT count(*)::int AS n FROM questions')).n, 142);
  assert.equal((await un('SELECT count(*)::int AS n FROM quiz')).n, 23);
});

test('la liste des tests de niveau : 7 tests de 20 questions', async () => {
  const r = await api('GET', '/admin/quiz?type=test_niveau');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.length, 7);
  for (const t of r.corps) {
    assert.equal(t.questions, 20);
    assert.equal(t.questions_en_ligne, 0);
    assert.equal(t.statut, 'a_relire');
  }
  assert.ok(r.corps.some((t: { concours: string | null }) => t.concours === null), 'un test général');
  assert.equal((await api('GET', '/admin/quiz?type=autre')).statut, 400);
});

test('la fiche d’un test donne ses questions et les matières de son concours', async () => {
  const { id } = await un(`SELECT id FROM quiz WHERE titre = 'Test de niveau : Douanes'`);
  const r = await api('GET', `/admin/quiz/${id}`);
  assert.equal(r.statut, 200);
  assert.equal(r.corps.questions.length, 20);
  assert.deepEqual(r.corps.niveaux.map((n: { min: number }) => n.min), [0, 50, 75]);
  const noms = r.corps.matieres_concours.map((m: { nom: string }) => m.nom);
  for (const m of ['Culture générale', 'Mathématiques', 'Comptabilité', 'Tests psychotechniques']) assert.ok(noms.includes(m), m);
  assert.equal((await api('GET', '/admin/quiz/999999')).statut, 404);
});

test('un seul test de niveau par concours, et un seul test général', async () => {
  const douanes = await un(`SELECT id FROM concours WHERE organisme = 'Direction générale des Douanes'`);
  let r = await api('POST', '/admin/quiz', { type: 'test_niveau', titre: 'Autre test Douanes', concours_id: douanes.id });
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /déjà un test de niveau/);
  r = await api('POST', '/admin/quiz', { type: 'test_niveau', titre: 'Autre test général' });
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /test de niveau général/);
  // un concours sans test : accepté, avec les niveaux par défaut
  const ecoles = await un(`SELECT id FROM concours WHERE organisme LIKE 'Ministère de l%Enseignement supérieur%'`);
  r = await api('POST', '/admin/quiz', { type: 'test_niveau', titre: 'Test de niveau : écoles des universités', concours_id: ecoles.id });
  assert.equal(r.statut, 201);
  const t = await api('GET', `/admin/quiz/${r.corps.id}`);
  assert.equal(t.corps.niveaux.length, 3);
  assert.equal(t.corps.statut, 'brouillon');
});

test('les niveaux sont vérifiés', async () => {
  const { id } = await un(`SELECT id FROM quiz WHERE titre = 'Test de niveau général'`);
  const essais: [unknown, RegExp][] = [
    [[{ nom: 'Seul', min: 0 }], /2 à 5 niveaux/],
    [[{ nom: 'A', min: 10 }, { nom: 'B', min: 50 }], /commence à 0/],
    [[{ nom: 'A', min: 0 }, { nom: 'B', min: 50 }, { nom: 'C', min: 40 }], /doivent monter/],
    [[{ nom: 'A', min: 0 }, { nom: 'a', min: 50 }], /même nom/],
    [[{ nom: 'A', min: 0 }, { nom: 'B', min: 100 }], /entre 0 et 99/],
  ];
  for (const [niveaux, attendu] of essais) {
    const r = await api('PATCH', `/admin/quiz/${id}`, { niveaux });
    assert.equal(r.statut, 400, JSON.stringify(niveaux));
    assert.match(r.corps.erreur, attendu);
  }
  assert.equal((await api('PATCH', `/admin/quiz/${id}`, { niveaux: [{ nom: 'Débutant', min: 0 }, { nom: 'Avancé', min: 60 }] })).statut, 204);
  // pas de niveaux pour un simple quiz, et le type ne change pas
  const quiz = await un(`SELECT id FROM quiz WHERE type = 'quiz' LIMIT 1`);
  assert.equal((await api('PATCH', `/admin/quiz/${quiz.id}`, { niveaux: [] })).statut, 400);
  assert.equal((await api('PATCH', `/admin/quiz/${quiz.id}`, { type: 'test_niveau' })).statut, 400);
});

test('un quiz : création, questions, tirage au hasard, circuit de publication', async () => {
  const maths = await un(`SELECT id FROM matieres WHERE nom = 'Mathématiques'`);
  const francais = await un(`SELECT id FROM matieres WHERE nom = 'Français'`);
  let r = await api('POST', '/admin/quiz', {
    type: 'quiz', titre: 'Maths express', matiere_id: maths.id, duree_minutes: 5, points_faute: '-0,25', gratuit: true,
  });
  assert.equal(r.statut, 201);
  const id = r.corps.id;
  assert.equal((await api('POST', '/admin/quiz', { type: 'quiz', titre: 'x', points_faute: 1 })).statut, 400); // pénalité positive
  assert.equal((await api('POST', '/admin/quiz', { type: 'quiz', titre: 'x', inconnu: 1 })).statut, 400);

  // tirage : 4 QCM de maths
  r = await api('POST', `/admin/quiz/${id}/tirage`, { repartition: [{ matiere_id: maths.id, nombre: 4 }] });
  assert.equal(r.statut, 200);
  assert.equal(r.corps.ajoutees, 4);
  // un quiz d'une seule matière refuse le français
  r = await api('POST', `/admin/quiz/${id}/tirage`, { repartition: [{ matiere_id: francais.id, nombre: 2 }] });
  assert.equal(r.statut, 400);
  // demander plus qu'il n'y en a : on prend tout ce qui reste et on le dit
  r = await api('POST', `/admin/quiz/${id}/tirage`, { repartition: [{ matiere_id: maths.id, nombre: 50 }] });
  assert.equal(r.corps.ajoutees, 12);
  assert.deepEqual(r.corps.manques, [{ matiere: 'Mathématiques', demandees: 50, trouvees: 12 }]);

  let fiche = (await api('GET', `/admin/quiz/${id}`)).corps;
  assert.equal(fiche.questions.length, 16);
  assert.equal(new Set(fiche.questions.map((q: { id: number }) => q.id)).size, 16, 'pas de doublon');
  assert.equal(fiche.points_faute, -0.25);

  // réordonner et garder 6 questions
  const six = fiche.questions.slice(0, 6).map((q: { id: number }) => q.id).reverse();
  assert.equal((await api('PUT', `/admin/quiz/${id}/questions`, { question_ids: six })).statut, 204);
  fiche = (await api('GET', `/admin/quiz/${id}`)).corps;
  assert.deepEqual(fiche.questions.map((q: { id: number }) => q.id), six);
  assert.equal((await api('PUT', `/admin/quiz/${id}/questions`, { question_ids: [six[0], six[0]] })).statut, 400);
  const qFr = await un('SELECT id FROM questions WHERE matiere_id = $1 LIMIT 1', [francais.id]);
  assert.equal((await api('PUT', `/admin/quiz/${id}/questions`, { question_ids: [...six, qFr.id] })).statut, 400);

  // circuit : pas en ligne depuis le brouillon, ni avec des questions pas en ligne
  r = await api('POST', `/admin/quiz/${id}/statut`, { statut: 'publiee' });
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /relecture/);
  assert.equal((await api('POST', `/admin/quiz/${id}/statut`, { statut: 'a_relire' })).statut, 204);
  r = await api('POST', `/admin/quiz/${id}/statut`, { statut: 'publiee' });
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /6 question\(s\) du quiz ne sont pas en ligne/);
  for (const q of six) assert.equal((await api('POST', `/admin/questions/${q}/statut`, { statut: 'publiee' })).statut, 204);
  assert.equal((await api('POST', `/admin/quiz/${id}/statut`, { statut: 'publiee' })).statut, 204);
  fiche = (await api('GET', `/admin/quiz/${id}`)).corps;
  assert.equal(fiche.statut, 'publiee');
  assert.equal(fiche.publie_par_nom, 'Testeur');

  // en ligne : on ne descend pas sous 5 questions, on ne supprime pas
  r = await api('PUT', `/admin/quiz/${id}/questions`, { question_ids: six.slice(0, 4) });
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /au moins 5 questions/);
  assert.equal((await api('DELETE', `/admin/quiz/${id}`)).statut, 400);
  assert.equal((await api('POST', `/admin/quiz/${id}/statut`, { statut: 'retiree' })).statut, 204);
  assert.equal((await api('DELETE', `/admin/quiz/${id}`)).statut, 204);
});

test('une question utilisée dans un quiz ne se supprime pas', async () => {
  const q = await un(`SELECT qq.question_id AS id FROM quiz_questions qq JOIN quiz z ON z.id = qq.quiz_id
                       WHERE z.titre = 'Comptabilité : les bases du SYSCOHADA' LIMIT 1`);
  await pool.query(`UPDATE questions SET statut = 'brouillon' WHERE id = $1`, [q.id]);
  const r = await api('DELETE', `/admin/questions/${q.id}`);
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /Comptabilité : les bases du SYSCOHADA/);
});

test('une matière utilisée par un quiz ne se supprime pas', async () => {
  const m = await un(`SELECT id FROM matieres WHERE nom = 'Droit constitutionnel et administratif'`);
  const r = await api('DELETE', `/admin/matieres/${m.id}`);
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /quiz/);
});

test('un test retiré libère sa place, mais ne revient pas s’il y en a un autre', async () => {
  const general = await un(`SELECT id FROM quiz WHERE titre = 'Test de niveau général'`);
  assert.equal((await api('POST', `/admin/quiz/${general.id}/statut`, { statut: 'retiree' })).statut, 204);
  const r = await api('POST', '/admin/quiz', { type: 'test_niveau', titre: 'Nouveau test général' });
  assert.equal(r.statut, 201);
  const retour = await api('POST', `/admin/quiz/${general.id}/statut`, { statut: 'a_relire' });
  assert.equal(retour.statut, 400);
  assert.match(retour.corps.erreur, /test de niveau général/);
});

test('un concours qui a un test de niveau ne se supprime pas', async () => {
  const c = await un(`SELECT concours_id AS id FROM quiz WHERE titre = 'Test de niveau : Police républicaine'`);
  const r = await api('DELETE', `/admin/concours/${c.id}`);
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /test de niveau/);
});

test('relancer npm run seed garde les tests de niveau, rattachés au concours réécrit', async () => {
  const avant = await un(`SELECT concours_id FROM quiz WHERE titre = 'Test de niveau : Douanes'`);
  lancer('seed.js', 'bj-douanes');
  const apres = await un(`SELECT q.concours_id, c.organisme FROM quiz q JOIN concours c ON c.id = q.concours_id WHERE q.titre = 'Test de niveau : Douanes'`);
  assert.ok(apres, 'le test est toujours là');
  assert.notEqual(apres.concours_id, avant.concours_id);
  assert.equal(apres.organisme, 'Direction générale des Douanes');
});

test('le fichier de migration ne supprime rien', () => {
  const sql = readFileSync(path.join(DB, 'migrations', '004-quiz-et-test-de-niveau.sql'), 'utf8');
  assert.doesNotMatch(sql, /\bDROP\b|\bDELETE\s+FROM\b|\bTRUNCATE\b/i);
});
