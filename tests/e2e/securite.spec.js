// Sécurité des comptes : appareils connectés (déconnexion à distance) et clés d'accès (passkeys, WebAuthn)
const { test, expect } = require('./fixtures');
const { request } = require('@playwright/test');

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

test('appareils connectés : chaque session est listée et peut être déconnectée à distance', async ({ srv, openAs }) => {
  const zoe = await srv.user('zoe', 'Zoé Lambert');
  // une deuxième session, depuis un « téléphone »
  const phone = await request.newContext({ baseURL: srv.url, extraHTTPHeaders: { 'x-isomesh': '1' }, userAgent: IPHONE });
  expect((await phone.post('/api/login', { data: { username: 'zoe', password: zoe.password } })).ok()).toBe(true);
  const page = await openAs(zoe);
  await page.evaluate(() => NET.openAccount());
  await page.click('[data-ptab="appareils"]');
  const box = page.locator('#sessBox');
  await expect(box.locator('.ditem')).toHaveCount(2);
  await expect(box.locator('.ditem.cur')).toContainText('cet appareil');
  await expect(box).toContainText('Safari · iPhone');
  // la session en cours ne se ferme pas d'ici
  const list = await (await zoe.api.get('/api/me/sessions')).json();
  const cur = list.find(s => s.current);
  expect((await zoe.api.delete('/api/me/sessions/' + cur.id)).status()).toBe(400);
  await box.locator('[data-sessdel]').click();
  await expect(box.locator('.ditem')).toHaveCount(1);
  expect((await phone.get('/api/diagrams')).status()).toBe(401);
  expect((await zoe.api.get('/api/diagrams')).status()).toBe(200);
  const audit = await (await srv.admin.api.get('/api/audit?limit=50')).json();
  expect(audit.some(e => e.by === 'zoe' && e.a === 'session.revocation')).toBe(true);
  await phone.dispose();
});

test('« Déconnecter tous les autres appareils » ne garde que la session en cours', async ({ srv }) => {
  const max = await srv.user('max', 'Max Girard');
  const others = [];
  for (let i = 0; i < 2; i++) {
    const c = await request.newContext({ baseURL: srv.url, extraHTTPHeaders: { 'x-isomesh': '1' } });
    expect((await c.post('/api/login', { data: { username: 'max', password: max.password } })).ok()).toBe(true);
    others.push(c);
  }
  expect((await (await max.api.get('/api/me/sessions')).json()).length).toBe(3);
  expect((await (await max.api.post('/api/me/sessions/others', { data: {} })).json()).closed).toBe(2);
  for (const c of others) { expect((await c.get('/api/diagrams')).status()).toBe(401); await c.dispose(); }
  expect((await max.api.get('/api/diagrams')).status()).toBe(200);
});

test('clé d\'accès : ajout depuis « Mon compte », puis connexion sans mot de passe', async ({ srv, browser }) => {
  const lea = await srv.user('lea', 'Léa Moreau');
  const ctx = await browser.newContext(), page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  // authentificateur virtuel de Chromium : il joue le rôle de Touch ID / Windows Hello
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  // WebAuthn exige un nom de domaine (pas une adresse IP) : localhost
  const url = srv.url.replace('127.0.0.1', 'localhost');
  await page.goto(url + '/');
  // le formulaire place le curseur dans « Identifiant » juste après son affichage : on attend ce moment avant de saisir
  await page.waitForFunction(() => document.activeElement && document.activeElement.name === 'username');
  // les deux champs remplis d'un coup : le placement automatique du curseur ne peut plus mélanger la saisie
  await page.evaluate(pw => { const f = document.querySelector('#fLogin'); f.username.value = 'lea'; f.password.value = pw; f.requestSubmit(); }, lea.password);
  await page.waitForFunction(() => NET.me && NET.me.username === 'lea');
  await page.evaluate(() => NET.openAccount());
  await page.click('[data-ptab="securite"]');
  await page.click('#pkBox [data-pkadd]');
  await page.fill('#uiDlgIn', 'Portable de test'); await page.click('#uiDlg [data-dlg="1"]');
  await page.fill('#uiDlgIn', lea.password); await page.click('#uiDlg [data-dlg="1"]');
  await expect(page.locator('#pkBox .ditem')).toContainText('Portable de test');
  // déconnexion, puis connexion avec la clé : aucun mot de passe saisi
  await page.evaluate(() => NET.api('/api/logout', 'POST', {}));
  await page.reload();
  await page.click('[data-pk]');
  await page.waitForFunction(() => NET.me && NET.me.username === 'lea');
  const audit = await (await srv.admin.api.get('/api/audit?limit=80')).json();
  expect(audit.some(e => e.by === 'lea' && e.a === 'passkey.ajout' && e.d === 'Portable de test')).toBe(true);
  expect(audit.some(e => e.by === 'lea' && e.a === 'connexion' && /clé d'accès/.test(e.d))).toBe(true);
  // la session ouverte par la clé est signalée comme telle
  const s = await page.evaluate(() => NET.api('/api/me/sessions'));
  expect(s.find(x => x.current).how).toBe('passkey');
  expect(errs).toEqual([]);
  await ctx.close();
});

test('clé d\'accès : une réponse forgée ou un défi rejoué sont refusés', async ({ srv }) => {
  const api = await request.newContext({ baseURL: srv.url, extraHTTPHeaders: { 'x-isomesh': '1' } });
  const { challenge } = await (await api.post('/api/login/passkey/start', { data: {} })).json();
  expect(challenge).toMatch(/^[\w-]{43}$/);
  const cd = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const forged = { id: 'AAAA', clientDataJSON: cd({ type: 'webauthn.get', challenge, origin: srv.url }), authenticatorData: Buffer.alloc(37).toString('base64url'), signature: 'AAAA' };
  // 127.0.0.1 en http n'est pas une origine acceptée (HTTPS ou localhost seulement)
  expect((await api.post('/api/login/passkey', { data: forged })).status()).toBe(401);
  // même avec une origine valable, le défi est à usage unique et la clé inconnue
  const host = new URL(srv.url).host;
  const again = { ...forged, clientDataJSON: cd({ type: 'webauthn.get', challenge, origin: 'http://localhost:' + host.split(':')[1] }) };
  const r = await api.post('/api/login/passkey', { data: again, headers: { host: 'localhost:' + host.split(':')[1] } });
  expect(r.status()).toBe(401);
  expect((await api.get('/api/diagrams')).status()).toBe(401);
  await api.dispose();
});
