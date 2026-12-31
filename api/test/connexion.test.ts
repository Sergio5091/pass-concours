// Tests de la connexion du candidat par code SMS (POST /auth/code, /auth/verifier, /auth/deconnexion) et du profil (/moi).
// Lancer avec : TEST_DATABASE_URL="postgresql://postgres:MOT_DE_PASSE@localhost:5432/passconcours_test" npm test -w api
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { arreter, client, compte, pool, preparer, un } from './aide';

const anonyme = client('');
let dernierSms: (tel: string) => string | undefined;

before(async () => {
  await preparer();
  ({ dernierSms } = await import('../src/sms/simulation'));
});
after(arreter);
beforeEach(async () => {
  const { oublierLimitesIp } = await import('../src/candidat/securite');
  oublierLimitesIp();
});

/** Le code à 6 chiffres du dernier SMS simulé envoyé à ce numéro */
const codeRecu = (tel: string) => /(\d{6})/.exec(dernierSms(tel) ?? '')?.[1] ?? '';
/** Permet de redemander un code tout de suite (sinon il faut attendre 60 s) */
const vieillirCodes = (tel: string) =>
  pool.query(`UPDATE codes_connexion SET cree_le = cree_le - interval '2 minutes' WHERE telephone = $1`, [tel]);

async function connecter(numero: string) {
  const demande = await anonyme('POST', '/auth/code', { telephone: numero });
  assert.equal(demande.statut, 200, JSON.stringify(demande.corps));
  const tel = demande.corps.telephone;
  const r = await anonyme('POST', '/auth/verifier', { telephone: numero, code: codeRecu(tel) });
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  return r.corps;
}

// ─────────────────────────────────────────────
test('numéro : formats béninois acceptés, le reste refusé', async () => {
  for (const mauvais of ['97000000', '02 97 00 00 00', '01 97 00 00', '+33 6 12 34 56 78', '', 'abc']) {
    const r = await anonyme('POST', '/auth/code', { telephone: mauvais });
    assert.equal(r.statut, 400, mauvais);
    assert.match(r.corps.erreur, /commence par 01/);
  }
  const r = await anonyme('POST', '/auth/code', { telephone: '+229 01 61 00 00 01' });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { telephone: '+2290161000001', expire_dans_s: 600, renvoi_dans_s: 60 });
  // le SMS est court et contient le code, la base n'en garde que l'empreinte
  const sms = dernierSms('+2290161000001') ?? '';
  assert.ok(sms.length <= 160);
  const ligne = await un(`SELECT code_hash FROM codes_connexion WHERE telephone = '+2290161000001'`);
  assert.ok(!ligne.code_hash.includes(codeRecu('+2290161000001')));
});

test('parcours complet : code, jeton, compte créé, /moi', async () => {
  const { jeton, candidat, nouveau } = await connecter('0161000002');
  assert.equal(nouveau, true);
  assert.equal(candidat.telephone, '+2290161000002');
  assert.equal(candidat.profil_complet, false);
  assert.ok(jeton.length >= 40);

  const moi = await client(jeton)('GET', '/moi');
  assert.equal(moi.statut, 200);
  assert.equal(moi.corps.id, candidat.id);

  // sans jeton, ou avec un faux jeton : 401
  assert.equal((await anonyme('GET', '/moi')).statut, 401);
  assert.equal((await client('faux')('GET', '/moi')).statut, 401);
  // un jeton du back-office n'ouvre pas les routes du candidat
  const admin = await compte('admin@exemple.bj', 'Admin', 'admin');
  assert.equal((await admin('GET', '/admin/moi')).statut, 200);
  assert.equal((await admin('GET', '/moi')).statut, 401);
});

test('un code se redemande après 60 secondes, et le nouveau remplace l’ancien', async () => {
  const tel = '+2290161000003';
  assert.equal((await anonyme('POST', '/auth/code', { telephone: tel })).statut, 200);
  const ancien = codeRecu(tel);
  const tropTot = await anonyme('POST', '/auth/code', { telephone: tel });
  assert.equal(tropTot.statut, 429);
  assert.ok(tropTot.corps.renvoi_dans_s > 0 && tropTot.corps.renvoi_dans_s <= 60);

  await vieillirCodes(tel);
  assert.equal((await anonyme('POST', '/auth/code', { telephone: tel })).statut, 200);
  const nouveau = codeRecu(tel);
  if (ancien !== nouveau) {
    const r = await anonyme('POST', '/auth/verifier', { telephone: tel, code: ancien });
    assert.equal(r.statut, 400); // l'ancien ne vaut plus rien
  }
  const ok = await anonyme('POST', '/auth/verifier', { telephone: tel, code: nouveau });
  assert.equal(ok.statut, 200);
  // un code ne sert qu'une fois
  const encore = await anonyme('POST', '/auth/verifier', { telephone: tel, code: nouveau });
  assert.equal(encore.statut, 400);
  assert.match(encore.corps.erreur, /expiré/);
});

test('au plus 5 codes par heure pour un numéro', async () => {
  const tel = '+2290161000004';
  for (let i = 0; i < 5; i++) {
    assert.equal((await anonyme('POST', '/auth/code', { telephone: tel })).statut, 200);
    await vieillirCodes(tel);
    await pool.query(`UPDATE codes_connexion SET cree_le = now() - interval '50 minutes' WHERE telephone = $1`, [tel]);
  }
  const r = await anonyme('POST', '/auth/code', { telephone: tel });
  assert.equal(r.statut, 429);
  assert.match(r.corps.erreur, /une heure/);
});

test('3 codes faux : le numéro est bloqué 15 minutes, même avec le bon code', async () => {
  const tel = '+2290161000005';
  await anonyme('POST', '/auth/code', { telephone: tel });
  const bon = codeRecu(tel);
  const faux = bon === '000000' ? '111111' : '000000';

  const r1 = await anonyme('POST', '/auth/verifier', { telephone: tel, code: faux });
  assert.equal(r1.statut, 400);
  assert.equal(r1.corps.essais_restants, 2);
  const r2 = await anonyme('POST', '/auth/verifier', { telephone: tel, code: faux });
  assert.equal(r2.corps.essais_restants, 1);
  const r3 = await anonyme('POST', '/auth/verifier', { telephone: tel, code: faux });
  assert.equal(r3.statut, 429);
  assert.match(r3.corps.erreur, /15 minutes/);

  assert.equal((await anonyme('POST', '/auth/verifier', { telephone: tel, code: bon })).statut, 429);
  await vieillirCodes(tel);
  assert.equal((await anonyme('POST', '/auth/code', { telephone: tel })).statut, 429); // pas de nouveau SMS non plus
  assert.equal(await un(`SELECT count(*)::int AS n FROM candidats WHERE telephone = $1`, [tel]).then((x) => x.n), 0);
});

test('code expiré, code mal formé', async () => {
  const tel = '+2290161000006';
  await anonyme('POST', '/auth/code', { telephone: tel });
  assert.equal((await anonyme('POST', '/auth/verifier', { telephone: tel, code: '123' })).statut, 400);
  await pool.query(`UPDATE codes_connexion SET expire_le = now() - interval '1 second' WHERE telephone = $1`, [tel]);
  const r = await anonyme('POST', '/auth/verifier', { telephone: tel, code: codeRecu(tel) });
  assert.equal(r.statut, 400);
  assert.match(r.corps.erreur, /expiré/);
});

test('si le SMS ne part pas : erreur claire, et on peut redemander tout de suite', async () => {
  const tel = '+2290161000007';
  process.env.SMS_FOURNISSEUR = 'inconnu';
  try {
    const r = await anonyme('POST', '/auth/code', { telephone: tel });
    assert.equal(r.statut, 502);
  } finally {
    delete process.env.SMS_FOURNISSEUR;
  }
  assert.equal(await un(`SELECT count(*)::int AS n FROM codes_connexion WHERE telephone = $1`, [tel]).then((x) => x.n), 0);
  assert.equal((await anonyme('POST', '/auth/code', { telephone: tel })).statut, 200);
});

test('profil de départ : PATCH /moi, refus des saisies impossibles', async () => {
  const { jeton } = await connecter('0161000008');
  const api = client(jeton);

  const ok = await api('PATCH', '/moi', {
    prenom: 'Aïcha', nom: 'Dossou', date_naissance: '2003-05-14', diplome: 'bac', temps_revision_min: 45, heure_rappel: '19:30',
  });
  assert.equal(ok.statut, 200, JSON.stringify(ok.corps));
  assert.equal(ok.corps.profil_complet, true);
  assert.equal(ok.corps.heure_rappel, '19:30');
  assert.equal(ok.corps.date_naissance, '2003-05-14');

  const refus: [object, RegExp][] = [
    [{ date_naissance: '2003-02-30' }, /n'existe pas/],
    [{ date_naissance: '2099-01-01' }, /futur/],
    [{ date_naissance: '1900-01-01' }, /âge/],
    [{ diplome: 'doctorat' }, /non permise/],
    [{ heure_rappel: '25:00' }, /HH:MM/],
    [{ prenom: '' }, /vide/],
    [{ prenom: 'x'.repeat(61) }, /60 caractères/],
    [{ temps_revision_min: 2 }, /au moins 5/],
    [{ telephone: '+2290100000000' }, /Champ inconnu/],
    [{}, /Rien à modifier/],
  ];
  for (const [corps, message] of refus) {
    const r = await api('PATCH', '/moi', corps);
    assert.equal(r.statut, 400, JSON.stringify(corps));
    assert.match(r.corps.erreur, message, JSON.stringify(corps));
  }
  // rien n'a changé après les refus
  assert.equal((await api('GET', '/moi')).corps.prenom, 'Aïcha');

  // à la connexion suivante, le profil est complet : pas de A3
  await vieillirCodes('+2290161000008');
  const ensuite = await connecter('0161000008');
  assert.equal(ensuite.nouveau, false);
  assert.equal(ensuite.candidat.prenom, 'Aïcha');
});

test('déconnexion : le jeton ne sert plus, les autres téléphones restent connectés', async () => {
  const premier = await connecter('0161000009');
  await vieillirCodes('+2290161000009');
  const second = await connecter('0161000009');
  assert.equal((await client(premier.jeton)('POST', '/auth/deconnexion')).statut, 204);
  assert.equal((await client(premier.jeton)('GET', '/moi')).statut, 401);
  assert.equal((await client(second.jeton)('GET', '/moi')).statut, 200);
});
