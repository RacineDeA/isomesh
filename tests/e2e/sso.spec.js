// Connexion d'entreprise (SSO OpenID Connect) face à un faux fournisseur d'identité :
// création des comptes, rôles tirés des groupes, liaison d'un compte existant, et refus des jetons piégés
const { test: base, expect } = require('./fixtures');
const { request } = require('@playwright/test');
const { startOidcMock } = require('./oidc-mock');
const fs = require('fs'), path = require('path');

const test = base.extend({
  mock: [async ({}, use) => { const m = await startOidcMock(); await use(m); await m.stop(); }, { scope: 'worker' }],
});

// une connexion réussie remet à zéro le compteur anti-force brute de l'adresse (les tests provoquent beaucoup d'échecs volontaires)
const resetFails = async srv => expect((await srv.admin.api.post('/api/login', { data: { username: srv.admin.username, password: srv.admin.password } })).ok()).toBe(true);
// réglages de la connexion d'entreprise, par l'administrateur
async function configure(srv, mock, extra = {}) {
  mock.next = null; mock.deny = false; mock.tamper = null; await resetFails(srv);
  const r = await srv.admin.api.put('/api/settings', { data: { oidc: {
    on: true, label: 'Corp', issuer: mock.url, clientId: mock.clientId, secret: mock.secret, groupsClaim: 'groups',
    adminGroups: ['isomesh-admins'], memberGroups: ['infra'], viewerGroups: ['support'], defaultRole: 'none', autoCreate: true, ...extra } } });
  expect(r.ok(), await r.text()).toBe(true);
  return r.json();
}
// parcours complet sans navigateur : départ, fournisseur, retour ; renvoie le contexte (cookies) et l'adresse finale
async function ssoFlow(srv, { ctx, link = false } = {}) {
  ctx = ctx || await request.newContext({ baseURL: srv.url, extraHTTPHeaders: { 'x-isomesh': '1' } });
  const start = await ctx.get('/api/oidc/start' + (link ? '?link=1' : ''), { maxRedirects: 0 });
  const toIdp = start.headers().location;
  if (!/\/authorize\?/.test(toIdp)) return { ctx, final: toIdp };
  const idp = await ctx.get(toIdp, { maxRedirects: 0 }), cb = idp.headers().location;
  const done = await ctx.get(cb, { maxRedirects: 0 });
  const final = ((await done.text()).match(/url=\/([^"]*)"/) || [])[1];
  return { ctx, final, cb };
}
const me = async ctx => (await (await ctx.get('/api/status')).json()).user;

test('première connexion par le compte d\'entreprise : compte créé, rôle tiré des groupes, session courte', async ({ srv, mock, browser }) => {
  const cfg = await configure(srv, mock);
  expect(cfg.oidc.hasSecret).toBe(true);
  expect(cfg.oidc.secret).toBeUndefined(); // le secret ne repart jamais vers le navigateur
  expect(cfg.oidc.redirectUri).toBe(srv.url + '/api/oidc/callback');
  if (process.platform !== 'win32') expect(fs.statSync(path.join(srv.dir, 'reglages.json')).mode & 0o777).toBe(0o600);
  mock.next = { sub: 'u-claire', preferred_username: 'claire.petit', name: 'Claire Petit', email: 'claire@corp.test', groups: ['isomesh-admins', 'staff'] };
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(srv.url + '/');
  await expect(page.locator('[data-sso]')).toContainText('Se connecter avec Corp');
  await page.click('[data-sso]');
  await page.waitForFunction(() => NET.me && NET.me.username === 'claire.petit');
  const u = await page.evaluate(() => NET.me);
  expect(u).toMatchObject({ name: 'Claire Petit', role: 'admin', sso: true, ssoOnly: true });
  const s = (await page.evaluate(() => NET.api('/api/me/sessions'))).find(x => x.current);
  expect(s.how).toBe('oidc');
  // le cookie de session ne dure que 12 heures
  const ck = (await ctx.cookies()).find(c => c.name === 'isomesh_sid');
  expect(ck.expires * 1000 - Date.now()).toBeLessThan(12.1 * 3600e3);
  expect((await ctx.cookies()).some(c => c.name === 'isomesh_oidc')).toBe(false);
  const audit = await (await srv.admin.api.get('/api/audit?limit=60')).json();
  expect(audit.some(e => e.by === 'claire.petit' && e.a === 'connexion' && /compte d'entreprise/.test(e.d))).toBe(true);
  await ctx.close();
});

test('sans groupe autorisé : connexion refusée avec un message clair, aucun compte créé', async ({ srv, mock, browser }) => {
  await configure(srv, mock);
  mock.next = { sub: 'u-intrus', preferred_username: 'intrus', groups: ['marketing'] };
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(srv.url + '/');
  await page.click('[data-sso]');
  await expect(page.locator('#fLogin .err')).toContainText('aucun groupe autorisé');
  expect(await page.evaluate(() => location.hash)).toBe('');
  const users = await (await srv.admin.api.get('/api/users')).json();
  expect(users.some(u => u.username === 'intrus')).toBe(false);
  await ctx.close();
});

test('homonyme d\'un compte existant : jamais connecté à sa place ; le rôle suit les groupes à chaque connexion', async ({ srv, mock }) => {
  await configure(srv, mock);
  // « alex » est l'administrateur local : un compte d'entreprise du même nom obtient un autre identifiant
  mock.next = { sub: 'u-alex-corp', preferred_username: 'alex', groups: ['infra'] };
  let { ctx } = await ssoFlow(srv);
  let u = await me(ctx);
  expect(u.username).toBe('alex-2');
  expect(u.role).toBe('member');
  expect(u.id).not.toBe(srv.admin.id);
  // ses groupes changent chez le fournisseur : son rôle aussi, à la connexion suivante
  mock.next = { sub: 'u-alex-corp', preferred_username: 'alex', groups: ['support'] };
  ({ ctx } = await ssoFlow(srv));
  expect((await me(ctx)).role).toBe('viewer');
  // plus aucun groupe : accès refusé, même pour un compte déjà créé
  mock.next = { sub: 'u-alex-corp', preferred_username: 'alex', groups: [] };
  const r = await ssoFlow(srv);
  expect(r.final).toBe('#sso-erreur=sans-acces');
  expect(await me(r.ctx)).toBeNull();
});

test('jetons piégés, état volé et code rejoué : tout est refusé', async ({ srv, mock }) => {
  await configure(srv, mock);
  mock.next = { sub: 'u-pirate', preferred_username: 'pirate', groups: ['infra'] };
  const traps = {
    'autre destinataire': ({ payload }) => ({ payload: { ...payload, aud: 'une-autre-app' } }),
    'autre émetteur': ({ payload }) => ({ payload: { ...payload, iss: 'https://faux-fournisseur.test' } }),
    'nonce différent': ({ payload }) => ({ payload: { ...payload, nonce: 'rejoue' } }),
    'jeton expiré': ({ payload }) => ({ payload: { ...payload, exp: Math.floor(Date.now() / 1000) - 3600 } }),
    'sans signature (alg none)': ({ header }) => ({ header: { ...header, alg: 'none' } }),
    'secret partagé (HS256)': ({ header }) => ({ header: { ...header, alg: 'HS256' } }),
    'signé par une autre clé': ({ other }) => ({ key: other }),
  };
  for (const [name, t] of Object.entries(traps)) {
    mock.tamper = t;
    const r = await ssoFlow(srv);
    expect(r.final, name).toBe('#sso-erreur=erreur');
    expect(await me(r.ctx), name).toBeNull();
    await r.ctx.dispose();
  }
  mock.tamper = null; await resetFails(srv);
  // le fournisseur refuse : rien ne se passe
  mock.deny = true; expect((await ssoFlow(srv)).final).toBe('#sso-erreur=refus'); mock.deny = false;
  // retour du fournisseur ouvert dans un autre navigateur (sans le cookie d'état) : refusé
  const a = await request.newContext({ baseURL: srv.url });
  const st = await a.get('/api/oidc/start', { maxRedirects: 0 }), idp = await a.get(st.headers().location, { maxRedirects: 0 });
  const thief = await request.newContext({ baseURL: srv.url });
  const stolen = await thief.get(idp.headers().location, { maxRedirects: 0 });
  expect(await stolen.text()).toContain('#sso-erreur=etat');
  expect(await me(thief)).toBeNull();
  // le même retour rejoué ensuite par le bon navigateur : l'état a déjà servi
  expect(await (await a.get(idp.headers().location, { maxRedirects: 0 })).text()).toContain('#sso-erreur=etat');
  const audit = await (await srv.admin.api.get('/api/audit?limit=100')).json();
  for (const why of ['autre application', 'autre fournisseur', 'nonce', 'expiré', 'Algorithme de signature refusé : none', 'Algorithme de signature refusé : HS256', 'Signature du jeton']) expect(audit.some(e => e.a === 'oidc.echec' && e.d.includes(why)), why).toBe(true);
  await a.dispose(); await thief.dispose();
});

test('un compte local se lie à son compte d\'entreprise depuis « Mon compte », puis s\'y connecte', async ({ srv, mock, openAs, browser }) => {
  await configure(srv, mock, { autoCreate: false });
  const lina = await srv.user('lina', 'Lina Robert');
  mock.next = { sub: 'u-lina', preferred_username: 'l.robert', email: 'lina@corp.test', groups: ['infra'] };
  const page = await openAs(lina);
  await page.evaluate(() => NET.openAccount('securite'));
  await page.click('#ssoBox [data-ssolink]');
  await page.waitForFunction(() => NET.me && NET.me.sso === true);
  await expect(page.locator('#ssoBox')).toContainText('Lié');
  // nouvelle connexion, sans mot de passe : c'est bien le compte de Lina
  const ctx = await browser.newContext(), p2 = await ctx.newPage();
  await p2.goto(srv.url + '/');
  await p2.click('[data-sso]');
  await p2.waitForFunction(() => NET.me);
  expect(await p2.evaluate(() => NET.me.id)).toBe(lina.id);
  // un compte d'entreprise inconnu, sans création automatique : refusé
  mock.next = { sub: 'u-inconnu', preferred_username: 'inconnu', groups: ['infra'] };
  expect((await ssoFlow(srv)).final).toBe('#sso-erreur=inconnu');
  // délier demande le mot de passe Isomesh
  expect((await lina.api.post('/api/me/oidc/unlink', { data: { password: 'faux-mot-de-passe' } })).status()).toBe(403);
  expect((await (await lina.api.post('/api/me/oidc/unlink', { data: { password: lina.password } })).json()).sso).toBe(false);
  await ctx.close();
});

test('connexion d\'entreprise désactivée : pas de bouton, et l\'adresse de départ renvoie à la connexion', async ({ srv, mock, browser }) => {
  await configure(srv, mock, { on: false });
  expect((await (await srv.admin.api.get('/api/status')).json()).sso).toBeNull();
  const ctx = await browser.newContext(), page = await ctx.newPage();
  await page.goto(srv.url + '/');
  await expect(page.locator('#fLogin')).toBeVisible();
  await expect(page.locator('[data-sso]')).toHaveCount(0);
  const api = await request.newContext({ baseURL: srv.url });
  expect((await api.get('/api/oidc/start', { maxRedirects: 0 })).headers().location).toBe('/#sso-erreur=off');
  // une adresse d'émetteur en http (hors machine locale) est refusée
  const bad = await srv.admin.api.put('/api/settings', { data: { oidc: { on: true, issuer: 'http://idp.exemple.fr', clientId: 'x' } } });
  expect(bad.status()).toBe(400);
  await api.dispose(); await ctx.close();
});
