// Une extension de sécurité peut retirer le mot de passe du formulaire (page en HTTP) : le message doit le dire, pas « trop court »
const { test, expect } = require('./fixtures');
const PW = 'abcdefghij1234567890XY'; // 22 caractères

// Affiche le formulaire de première installation sur un serveur déjà configuré : /api/status est simulé
async function openSetup(browser, srv, locale, block) {
  const ctx = await browser.newContext({ baseURL: srv.url, locale }), page = await ctx.newPage(), sent = [];
  await page.route('**/api/status', r => r.fulfill({ json: { server: true, setup: true, user: null, sso: null } }));
  await page.route('**/api/setup', r => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 400, json: { error: 'réponse simulée' } }); });
  if (block) await page.addInitScript(() => addEventListener('formdata', e => e.formData.delete('password'), true));
  await page.goto('/');
  await page.fill('#fLogin [name=code]', '2BBCA611');
  await page.fill('#fLogin [name=username]', 'virgil');
  await page.fill('#fLogin [name=password]', PW);
  await page.click('#fLogin .btn.pri');
  return { ctx, page, sent, err: page.locator('#fLogin .err') };
}

for (const [locale, re] of [['fr-FR', /extension.*bloqué.*HTTP.*navigation privée/], ['en-US', /extension blocked.*HTTP.*private window/]])
  test(`première installation : mot de passe bloqué par une extension, message clair (${locale})`, async ({ browser, srv }) => {
    const { ctx, sent, err } = await openSetup(browser, srv, locale, true);
    await expect(err).toHaveText(re);
    expect(sent).toHaveLength(0);
    await ctx.close();
  });

test('première installation : sans extension, le mot de passe est transmis et le formulaire est en POST', async ({ browser, srv }) => {
  const { ctx, page, sent, err } = await openSetup(browser, srv, 'fr-FR', false);
  await expect(err).toHaveText('réponse simulée');
  expect(sent[0].password).toBe(PW);
  expect(await page.locator('#fLogin').evaluate(f => f.method)).toBe('post');
  await ctx.close();
});

test('serveur : mot de passe absent, trop court et trop long ont chacun leur message', async ({ srv }) => {
  for (const [password, re] of [[undefined, /non reçu/], ['', /non reçu/], ['court', /trop court \(12/], ['x'.repeat(201), /trop long \(200/]]) {
    const r = await srv.admin.api.post('/api/users', { data: { username: 'nouveau', name: 'Nouveau', password, role: 'member' } });
    expect(r.status()).toBe(400);
    expect((await r.json()).error).toMatch(re);
  }
});
