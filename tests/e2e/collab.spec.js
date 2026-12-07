// Collaboration en direct (deux navigateurs), droits des comptes et liens de consultation
const { test, expect, tileXY } = require('./fixtures');
const { request } = require('@playwright/test');

const node = (id, icon, x, y, label) => ({ kind: 'node', id, icon, x, y, label, sub: '', desc: '', color: null, scale: 1, labelH: 16, showLabel: true, flip: false, tag: '' });
async function shared(srv, title, items, access) {
  const doc = { v: 1, title, pages: [{ id: 'p1', name: 'Page 1', items }], customIcons: [] };
  const r = await srv.admin.api.post('/api/diagrams', { data: { title, doc } });
  expect(r.status()).toBe(201);
  const id = (await r.json()).id;
  if (access) expect((await srv.admin.api.put(`/api/diagrams/${id}/access`, { data: { team: 'none', users: access } })).ok()).toBe(true);
  return id;
}
const ready = (page, id) => page.waitForFunction(i => NET.diag === i && !NET.first && S.doc && !HOME.isOpen(), id);
const nodeAt = (page, id) => page.evaluate(i => { const n = page().items.find(x => x.id === i); return n && [n.x, n.y]; }, id);

test('deux personnes sur le même schéma : présence, « modifie cet élément », aperçu du déplacement', async ({ srv, openAs }) => {
  const sam = await srv.user('sam', 'Sam Leroy');
  const id = await shared(srv, 'Collaboration', [node('n1', 'server', 0, 2, 'Serveur web'), node('n2', 'router', 4, 0, 'Routeur')], { [sam.id]: 'edit' });
  const alex = await openAs(srv.admin, '#d=' + id), sp = await openAs(sam, '#d=' + id);
  await ready(alex, id); await ready(sp, id);

  // présence : chacun voit l'avatar de l'autre
  await expect(alex.locator('#avatars .av[title^="Sam Leroy"]')).toBeVisible();
  await expect(sp.locator('#avatars .av[title^="Alex Martin"]')).toBeVisible();

  // Sam sélectionne le serveur ; Alex le sélectionne aussi et voit le bandeau
  const [sx, sy] = await tileXY(sp, 0, 2); await sp.mouse.click(sx, sy);
  await expect.poll(() => sp.evaluate(() => [...S.sel])).toEqual(['n1']);
  const [ax, ay] = await tileXY(alex, 0, 2); await alex.mouse.click(ax, ay);
  await expect(alex.locator('#peerEdit')).toContainText('Sam Leroy');
  await expect(alex.locator('#peerEdit')).toContainText('modifie cet élément');

  // Sam fait glisser le serveur sans relâcher : Alex voit l'aperçu du déplacement en direct
  const ghostBefore = await alex.evaluate(() => $('#gPeers').innerHTML.length);
  const [bx, by] = await tileXY(sp, 2, 2);
  await sp.mouse.move(sx, sy); await sp.mouse.down();
  await sp.mouse.move((sx + bx) / 2, (sy + by) / 2, { steps: 4 }); await sp.mouse.move(bx, by, { steps: 4 });
  await expect.poll(() => alex.evaluate(() => [...NET.peers.values()].some(p => Array.isArray(p.drag) && (p.drag[0] || p.drag[1])))).toBe(true);
  await expect.poll(() => alex.evaluate(() => $('#gPeers').innerHTML.length)).toBeGreaterThan(ghostBefore);
  expect(await nodeAt(alex, 'n1')).toEqual([0, 2]); // rien n'est encore enregistré
  await sp.mouse.up();

  // au relâchement, la nouvelle position arrive chez Alex et sur le serveur
  await expect.poll(() => nodeAt(alex, 'n1')).toEqual([2, 2]);
  const doc = await (await srv.admin.api.get('/api/diagrams/' + id)).json();
  expect(doc.pages[0].items.find(i => i.id === 'n1')).toMatchObject({ x: 2, y: 2 });
});

test('compte en lecture seule : aucune création ni modification possible', async ({ srv, openAs }) => {
  const nora = await srv.user('nora', 'Nora Diallo', 'viewer');
  const id = await shared(srv, 'Lecture seule', [node('n1', 'server', 1, 1, 'Serveur')], { [nora.id]: 'read' });
  expect((await nora.api.post('/api/diagrams', { data: { title: 'Interdit' } })).status()).toBe(403);

  const page = await openAs(nora, '#d=' + id);
  await ready(page, id);
  expect(await page.evaluate(() => S.ro)).toBe(true);
  await page.evaluate(() => addNode('database', [3, 3]));
  expect(await page.evaluate(() => page().items.length)).toBe(1);
  const doc = await (await srv.admin.api.get('/api/diagrams/' + id)).json();
  expect(doc.pages[0].items).toHaveLength(1);

  await page.evaluate(() => HOME.show());
  await expect(page.locator('#home')).toBeVisible();
  await expect(page.locator('[data-hm="import"]')).toHaveCount(0);
});

test('un schéma privé reste invisible pour les autres membres', async ({ srv }) => {
  const hugo = await srv.user('hugo', 'Hugo Lambert');
  const id = await shared(srv, 'Privé', [node('n1', 'server', 1, 1, 'Serveur')]);
  expect((await hugo.api.get('/api/diagrams/' + id)).status()).toBe(404);
  expect((await (await hugo.api.get('/api/diagrams')).json()).some(d => d.id === id)).toBe(false);
});

test('lien de consultation : accessible sans compte, sans les commentaires de l\'équipe', async ({ srv }) => {
  const comment = { kind: 'comment', id: 'c1', x: 2, y: 2, text: 'Note interne à ne pas diffuser', by: srv.admin.id, name: 'Alex Martin', at: Date.now(), replies: [] };
  const id = await shared(srv, 'Partage', [node('n1', 'server', 1, 1, 'Serveur public'), comment]);
  // l'équipe voit bien le commentaire (sinon le test ci-dessous ne prouverait rien)
  expect(JSON.stringify(await (await srv.admin.api.get('/api/diagrams/' + id)).json())).toContain('Note interne');
  const r = await srv.admin.api.post(`/api/diagrams/${id}/shares`, { data: { hours: 1, label: 'Test' } });
  expect(r.status()).toBe(201);
  const { token } = await r.json();

  const anon = await request.newContext({ baseURL: srv.url });
  const v = await anon.get('/api/share/' + token);
  expect(v.status()).toBe(200);
  const body = JSON.stringify(await v.json());
  expect(body).toContain('Serveur public');
  expect(body).not.toContain('Note interne');
  expect(body).not.toMatch(/"kind":"comment"/);
  expect((await anon.get('/api/diagrams/' + id)).status()).toBeGreaterThanOrEqual(400);
  await anon.dispose();
});
