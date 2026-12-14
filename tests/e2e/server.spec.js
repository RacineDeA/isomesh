// Mode serveur : accueil, création, synchronisation et persistance, imports (bouton et glisser-déposer)
const { test, expect, EX, tileXY, dropFile, lastToast } = require('./fixtures');

const blank = title => ({ v: 1, title, pages: [{ id: 'p1', name: 'Page 1', items: [] }], customIcons: [] });
async function createDiagram(u, title, doc = blank(title)) {
  const r = await u.api.post('/api/diagrams', { data: { title, doc } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).id;
}
const listTitles = async u => (await (await u.api.get('/api/diagrams')).json()).map(d => d.title);
const serverDoc = async (u, id) => (await u.api.get('/api/diagrams/' + id)).json();
const ready = (page, id) => page.waitForFunction(i => NET.diag && (!i || NET.diag === i) && !NET.first && S.doc && !HOME.isOpen(), id);

test('accueil : connexion, salutation et actions de création', async ({ openAs }) => {
  const page = await openAs();
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('#home')).toContainText(/Bon(jour|soir) Alex/);
  await expect(page.locator('[data-hm="new"]').first()).toBeVisible();
  await expect(page.locator('[data-hm="import"]')).toBeVisible();
});

test('la grande tuile « Nouveau schéma » n\'apparaît que tant qu\'il n\'y a aucun schéma', async ({ openAs, srv }) => {
  const thomas = await srv.user('thomas', 'Thomas Roy');
  const page = await openAs(thomas);
  await expect(page.locator('#home .hm-new')).toBeVisible();
  await createDiagram(thomas, 'Premier schéma');
  await page.reload();
  await page.waitForFunction(() => typeof NET !== 'undefined' && NET.me && HOME.isOpen());
  await expect(page.locator('#home')).toContainText('Premier schéma');
  await expect(page.locator('#home .hm-new')).toHaveCount(0);
  await expect(page.locator('[data-hm="new"]')).toHaveCount(1);
});

test('créer un schéma vierge depuis l\'accueil', async ({ openAs, srv }) => {
  const page = await openAs();
  await page.click('[data-hm="new"]');
  await page.click('[data-tnew="blank"]');
  await ready(page);
  const id = await page.evaluate(() => NET.diag);
  expect((await (await srv.admin.api.get('/api/diagrams')).json()).some(d => d.id === id)).toBe(true);
});

test('une modification est synchronisée sur le serveur et retrouvée après rechargement', async ({ openAs, srv }) => {
  const id = await createDiagram(srv.admin, 'Persistance');
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  await page.click('#lib .tile[data-icon="firewall"]');
  const [x, y] = await tileXY(page, 1, 1);
  await page.mouse.click(x, y);
  await expect.poll(async () => (await serverDoc(srv.admin, id)).pages[0].items.filter(i => i.icon === 'firewall').length).toBe(1);
  await page.reload();
  await ready(page, id);
  expect(await page.evaluate(() => page().items.some(i => i.icon === 'firewall' && i.x === 1 && i.y === 1))).toBe(true);
});

for (const [kind, file, title] of [
  ['json', 'demo-isomesh.json', /Démo Isomesh/],
  ['csv', 'inventaire-fictif.csv', /inventaire-fictif/],
  ['nmap', 'scan-nmap-fictif.xml', /Scan réseau/],
  ['visio', 'schema-visio-fictif.vsdx', /schema-visio-fictif/],
]) {
  test(`import ${kind.toUpperCase()} depuis le bouton « Importer » de l'accueil`, async ({ openAs, srv }) => {
    const page = await openAs();
    await page.click('[data-hm="import"]');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(`[data-imp="${kind}"]`)]);
    await chooser.setFiles(EX(file));
    await ready(page);
    const id = await page.evaluate(() => NET.diag);
    expect(await page.evaluate(() => S.doc.title)).toMatch(title);
    const doc = await serverDoc(srv.admin, id);
    expect(doc.pages.reduce((n, p) => n + p.items.filter(i => i.kind === 'node').length, 0)).toBeGreaterThan(2);
  });

  test(`import ${kind.toUpperCase()} par glisser-déposer sur l'accueil`, async ({ openAs, srv }) => {
    const page = await openAs();
    const before = (await listTitles(srv.admin)).length;
    expect((await dropFile(page, '#home', EX(file))).accepted).toBe(true);
    await ready(page);
    expect(await page.evaluate(() => S.doc.title)).toMatch(title);
    await expect.poll(async () => (await listTitles(srv.admin)).length).toBe(before + 1);
  });
}

test('un fichier non pris en charge déposé sur l\'accueil est refusé sans quitter la page', async ({ openAs, srv }) => {
  const page = await openAs();
  const before = (await listTitles(srv.admin)).length;
  expect((await dropFile(page, '#home', require('path').join(__dirname, '../../docs/banner.svg'))).accepted).toBe(true);
  await expect.poll(() => lastToast(page)).toMatch(/Formats acceptés/);
  expect(await page.evaluate(() => HOME.isOpen())).toBe(true);
  expect((await listTitles(srv.admin)).length).toBe(before);
});

test('un inventaire CSV déposé sur le canevas d\'un schéma ouvert le complète', async ({ openAs, srv }) => {
  const id = await createDiagram(srv.admin, 'Canevas');
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  await dropFile(page, '#svg', EX('inventaire-fictif.csv'));
  await expect.poll(async () => (await serverDoc(srv.admin, id)).pages.reduce((n, p) => n + p.items.filter(i => i.kind === 'node').length, 0)).toBeGreaterThan(5);
  expect(await page.evaluate(() => NET.diag)).toBe(id);
});
