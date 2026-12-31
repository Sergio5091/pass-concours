// Tests du tableau de bord, des signalements, des paiements et pass, et des codes promo (back-office).
// Lancer avec : TEST_DATABASE_URL="postgresql://postgres:MOT_DE_PASSE@localhost:5432/passconcours_test" npm test -w api
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { arreter, compte, pool, preparer, un } from './aide';

let admin: Awaited<ReturnType<typeof compte>>;
let redacteur: Awaited<ReturnType<typeof compte>>;
const ids: Record<string, number> = {};
const dans = (jours: number) => new Date(Date.now() + jours * 86_400_000).toISOString().slice(0, 10);

before(async () => {
  await preparer();
  admin = await compte('admin@exemple.bj', 'Awa', 'admin');
  redacteur = await compte('redac@exemple.bj', 'Koffi', 'redacteur');
  // deux candidats, des réponses, des paiements et un signalement, comme l'application en créera
  ids.douanes = (await un(`SELECT id FROM concours WHERE organisme = 'Direction générale des Douanes'`)).id;
  ids.police = (await un(`SELECT id FROM concours WHERE organisme = 'Direction générale de la Police républicaine'`)).id;
  ids.justice = (await un(`SELECT id FROM concours WHERE organisme = 'Ministère de la Justice et de la Législation'`)).id;
  ids.c1 = (await un(`INSERT INTO candidats (telephone, nom) VALUES ('+2290197123456', 'Bio Adjovi') RETURNING id`)).id;
  ids.c2 = (await un(`INSERT INTO candidats (telephone, nom, cree_le) VALUES ('+2290166554433', 'Mariam', now() - interval '30 days') RETURNING id`)).id;
  await pool.query('INSERT INTO candidat_concours (candidat_id, concours_id) VALUES ($1, $2), ($3, $2)', [ids.c1, ids.douanes, ids.c2]);
  const q = await un(`SELECT q.id, r.id AS r FROM questions q JOIN reponses r ON r.question_id = q.id AND r.correcte LIMIT 1`);
  ids.question = q.id;
  await pool.query('INSERT INTO tentatives (candidat_id, question_id, reponse_id, correcte) VALUES ($1, $2, $3, true)', [ids.c1, q.id, q.r]);
  ids.sig = (await un(`INSERT INTO signalements (question_id, candidat_id, message) VALUES ($1, $2, 'La réponse B me semble aussi juste') RETURNING id`, [q.id, ids.c1])).id;
  ids.attente = (await un(`INSERT INTO paiements (candidat_id, montant, operateur, prestataire, reference_externe)
                            VALUES ($1, 3000, 'MTN', 'fedapay', 'FDP-0001') RETURNING id`, [ids.c1])).id;
  ids.reussi = (await un(`INSERT INTO paiements (candidat_id, montant, operateur, prestataire, reference_externe, statut, confirme_le)
                           VALUES ($1, 3000, 'Moov', 'fedapay', 'FDP-0002', 'reussi', now()) RETURNING id`, [ids.c2])).id;
  ids.passReussi = (await un(`INSERT INTO pass (candidat_id, type, expire_le, paiement_id) VALUES ($1, 'un_concours', now() + interval '60 days', $2) RETURNING id`, [ids.c2, ids.reussi])).id;
  await pool.query('INSERT INTO pass_concours (pass_id, concours_id) VALUES ($1, $2)', [ids.passReussi, ids.douanes]);
});
after(arreter);

test('tableau de bord : candidats, ventes, contenu, signalements, concours', async () => {
  const vu = await redacteur('GET', '/admin/tableau-de-bord');
  assert.equal(vu.statut, 200);
  assert.equal(vu.corps.ventes, null, 'un rédacteur ne voit pas les ventes');
  assert.ok(vu.corps.concours.every((c: { pass_vendus: number | null }) => c.pass_vendus === null));
  const r = await admin('GET', '/admin/tableau-de-bord');
  assert.deepEqual(r.corps.candidats, { total: 2, nouveaux_7j: 1, actifs_7j: 1 });
  assert.equal(r.corps.ventes.pass_vendus, 1);
  assert.equal(r.corps.ventes.montant_fcfa, 3000);
  assert.equal(r.corps.ventes.paiements_en_attente, 1);
  assert.equal(r.corps.signalements_a_traiter, 1);
  const qcm = r.corps.contenu.find((c: { type: string }) => c.type === 'QCM');
  assert.equal(qcm.a_relire, 142);
  const douanes = r.corps.concours.find((c: { id: number }) => c.id === ids.douanes);
  assert.equal(douanes.suiveurs, 2);
  assert.equal(douanes.pass_vendus, 1);
  assert.equal(douanes.test_niveau, true);
});

test('signalements : liste, numéro masqué, traiter, rouvrir', async () => {
  let r = await redacteur('GET', '/admin/signalements');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.a_traiter, 1);
  assert.equal(r.corps.elements[0].candidat, '+229 •• •• •• 34 56');
  assert.doesNotMatch(JSON.stringify(r.corps), /0197123456/);
  assert.equal((await redacteur('POST', `/admin/signalements/${ids.sig}/traiter`, { reponse: 'Vérifié : seule la réponse A est juste', autre: 1 })).statut, 400);
  assert.equal((await redacteur('POST', `/admin/signalements/${ids.sig}/traiter`, { reponse: 'Vérifié : seule la réponse A est juste' })).statut, 204);
  assert.equal((await redacteur('POST', `/admin/signalements/${ids.sig}/traiter`, {})).statut, 400); // déjà traité
  r = await redacteur('GET', '/admin/signalements?etat=traites');
  assert.equal(r.corps.elements[0].traite_par_nom, 'Koffi');
  assert.equal(r.corps.elements[0].reponse, 'Vérifié : seule la réponse A est juste');
  assert.equal((await redacteur('POST', `/admin/signalements/${ids.sig}/rouvrir`)).statut, 204);
  assert.equal((await redacteur('GET', '/admin/signalements')).corps.a_traiter, 1);
  assert.equal((await redacteur('GET', '/admin/signalements?etat=x')).statut, 400);
});

test('paiements, candidats et codes promo : réservés aux administrateurs', async () => {
  for (const chemin of ['/admin/paiements', '/admin/candidats?q=0197', '/admin/codes-promo']) {
    assert.equal((await redacteur('GET', chemin)).statut, 403, chemin);
  }
  assert.equal((await redacteur('POST', `/admin/candidats/${ids.c1}/pass`, {})).statut, 403);
});

test('paiements : liste, filtre et recherche par numéro ou référence', async () => {
  let r = await admin('GET', '/admin/paiements');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.compte.tous, 2);
  assert.equal(r.corps.compte.en_attente, 1);
  r = await admin('GET', '/admin/paiements?statut=en_attente');
  assert.deepEqual(r.corps.elements.map((p: { id: number }) => p.id), [ids.attente]);
  r = await admin('GET', `/admin/paiements?q=${encodeURIComponent('01 66 55')}`);
  assert.deepEqual(r.corps.elements.map((p: { id: number }) => p.id), [ids.reussi]);
  r = await admin('GET', '/admin/paiements?q=FDP-0001');
  assert.deepEqual(r.corps.elements.map((p: { id: number }) => p.id), [ids.attente]);
  assert.equal((await admin('GET', '/admin/paiements?statut=paye')).statut, 400);
});

test('confirmer un paiement à la main active le pass, une seule fois', async () => {
  const base = { type: 'un_concours', concours_ids: [ids.douanes], expire_le: dans(90) };
  let r = await admin('POST', `/admin/paiements/${ids.attente}/confirmer`, base);
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /vérifié/);
  r = await admin('POST', `/admin/paiements/${ids.attente}/confirmer`, { ...base, note: 'Vu sur FedaPay', concours_ids: [ids.douanes, ids.police] });
  assert.match(r.corps.erreur, /exactement 1 concours/);
  r = await admin('POST', `/admin/paiements/${ids.attente}/confirmer`, { ...base, note: 'Vu sur FedaPay', expire_le: '2020-01-01' });
  assert.match(r.corps.erreur, /futur/);
  r = await admin('POST', `/admin/paiements/${ids.attente}/confirmer`, { ...base, note: 'Vu sur le tableau de bord FedaPay' });
  assert.equal(r.statut, 201);
  const p = await un('SELECT statut, note_admin FROM paiements WHERE id = $1', [ids.attente]);
  assert.equal(p.statut, 'reussi');
  const pass = await un('SELECT candidat_id, paiement_id, motif, expire_le FROM pass WHERE id = $1', [r.corps.pass_id]);
  assert.equal(pass.candidat_id, ids.c1);
  assert.equal(pass.paiement_id, ids.attente);
  assert.match(pass.motif, /FedaPay/);
  assert.equal((await admin('POST', `/admin/paiements/${ids.attente}/confirmer`, { ...base, note: 'Encore une fois' })).statut, 400);
});

test('marquer remboursé arrête le pass', async () => {
  assert.equal((await admin('POST', `/admin/paiements/${ids.reussi}/rembourse`, { note: 'x' })).statut, 400);
  assert.equal((await admin('POST', `/admin/paiements/${ids.reussi}/rembourse`, { note: 'Remboursé par MoMo le 28/12' })).statut, 204);
  const pass = await un('SELECT expire_le <= now() AS fini FROM pass WHERE id = $1', [ids.passReussi]);
  assert.equal(pass.fini, true);
  assert.equal((await admin('POST', `/admin/paiements/${ids.reussi}/rembourse`, { note: 'Remboursé deux fois ?' })).statut, 400);
});

test('candidats : recherche, pass offert avec motif, prolongation', async () => {
  let r = await admin('GET', '/admin/candidats?q=97 12 34');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.length, 1);
  assert.equal(r.corps[0].nom, 'Bio Adjovi');
  assert.equal(r.corps[0].pass.length, 1);
  assert.equal((await admin('GET', '/admin/candidats?q=ab')).statut, 400);
  assert.equal((await admin('GET', '/admin/candidats?q=Mariam')).corps[0].id, ids.c2);

  const offert = { type: 'trois_concours', concours_ids: [ids.douanes, ids.police, ids.justice], expire_le: dans(120) };
  assert.equal((await admin('POST', `/admin/candidats/${ids.c2}/pass`, offert)).statut, 400); // pas de motif
  r = await admin('POST', `/admin/candidats/${ids.c2}/pass`, { ...offert, motif: 'Gagnant du jeu WhatsApp' });
  assert.equal(r.statut, 201);
  const fiche = (await admin('GET', `/admin/candidats/${ids.c2}`)).corps;
  const nouveau = fiche.pass.find((p: { id: number }) => p.id === r.corps.id);
  assert.equal(nouveau.concours.length, 3);
  assert.equal(nouveau.active_par_nom, 'Awa');
  assert.equal(nouveau.actif, true);

  assert.equal((await admin('PATCH', `/admin/pass/${r.corps.id}`, { expire_le: dans(200), motif: 'Concours reporté' })).statut, 204);
  const prolonge = await un(`SELECT to_char(expire_le AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') AS fin, motif FROM pass WHERE id = $1`, [r.corps.id]);
  assert.equal(prolonge.fin, `${dans(200)} 23:59`);
  assert.match(prolonge.motif, /Gagnant du jeu WhatsApp · .*Awa : fin au .* \(Concours reporté\)/);
});

test('codes promo : création, une seule réduction, modification, suppression', async () => {
  let r = await admin('POST', '/admin/codes-promo', { code: 'rentree 26', reduction_pourcent: 20, valable_jusqu_au: dans(30) });
  assert.equal(r.statut, 201);
  const id = r.corps.id;
  assert.equal((await un('SELECT code FROM codes_promo WHERE id = $1', [id])).code, 'RENTREE26');
  assert.equal((await admin('POST', '/admin/codes-promo', { code: 'RENTREE26', reduction_fcfa: 500 })).statut, 400); // en double
  assert.equal((await admin('POST', '/admin/codes-promo', { code: 'DEUX', reduction_pourcent: 10, reduction_fcfa: 500 })).statut, 400);
  assert.equal((await admin('POST', '/admin/codes-promo', { code: 'AUCUNE' })).statut, 400);
  assert.equal((await admin('POST', '/admin/codes-promo', { code: 'é!', reduction_fcfa: 500 })).statut, 400);
  // passer de 20 % à 500 FCFA
  assert.equal((await admin('PATCH', `/admin/codes-promo/${id}`, { reduction_pourcent: null, reduction_fcfa: 500 })).statut, 204);
  assert.equal((await admin('PATCH', `/admin/codes-promo/${id}`, { reduction_pourcent: 10 })).statut, 400); // les deux à la fois
  r = await admin('GET', '/admin/codes-promo');
  assert.equal(r.corps[0].reduction_fcfa, 500);
  assert.equal(r.corps[0].reduction_pourcent, null);

  // un code qui a servi : pas de nouveau nom, pas de suppression
  await pool.query('UPDATE codes_promo SET utilisations = 1 WHERE id = $1', [id]);
  assert.equal((await admin('PATCH', `/admin/codes-promo/${id}`, { code: 'AUTRE' })).statut, 400);
  assert.equal((await admin('DELETE', `/admin/codes-promo/${id}`)).statut, 400);
  assert.equal((await admin('PATCH', `/admin/codes-promo/${id}`, { actif: false })).statut, 204);
  // un code jamais servi se supprime
  const neuf = (await admin('POST', '/admin/codes-promo', { code: 'ESSAI', reduction_fcfa: 1000, concours_id: ids.justice })).corps.id;
  assert.equal((await admin('DELETE', `/admin/codes-promo/${neuf}`)).statut, 204);
});
