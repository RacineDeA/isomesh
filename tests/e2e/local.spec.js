// Mode local (fichier ouvert sans serveur) : édition, annulation, vues, exports, sauvegarde automatique, contrôles
const { test, expect, tileXY, dragTiles } = require('./fixtures');

const items = (page, kind) => page.evaluate(k => page().items.filter(i => !k || i.kind === k).map(i => ({ ...i })), kind);
async function blankPage(page) {
  await page.click('#addPage');
  await expect.poll(() => page.evaluate(() => page().items.length)).toBe(0);
}
async function place(page, icon, x, y) {
  await page.click(`#lib .tile[data-icon="${icon}"]`);
  const [cx, cy] = await tileXY(page, x, y);
  await page.mouse.click(cx, cy);
}

test('démarre sur le schéma de démonstration, sans erreur', async ({ localPage: page }) => {
  await expect(page).toHaveTitle(/Isomesh/);
  const n = await page.evaluate(() => ({ pages: S.doc.pages.length, nodes: page().items.filter(i => i.kind === 'node').length }));
  expect(n.pages).toBeGreaterThan(0);
  expect(n.nodes).toBeGreaterThan(3);
  await expect(page.locator('#gNodes > *').first()).toBeVisible();
  await expect(page.locator('#lib .tile[data-icon="server"]')).toBeVisible();
});

test('ajouter un équipement depuis la bibliothèque, annuler, rétablir', async ({ localPage: page }) => {
  await blankPage(page);
  await place(page, 'server', 3, 3);
  let nodes = await items(page, 'node');
  expect(nodes).toHaveLength(1);
  expect(nodes[0]).toMatchObject({ icon: 'server', x: 3, y: 3 });
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => items(page, 'node').then(l => l.length)).toBe(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => items(page, 'node').then(l => l.length)).toBe(1);
});

test('relier deux équipements et dessiner une zone', async ({ localPage: page }) => {
  await blankPage(page);
  // cases choisies loin de la mini-carte (en bas à droite), qui déplace la vue quand on clique dessus
  await place(page, 'router', 0, 2);
  await place(page, 'switch', 4, 0);
  const [a, b] = await items(page, 'node');
  await page.keyboard.press('c');
  await dragTiles(page, [0, 2], [4, 0]);
  const conns = await items(page, 'conn');
  expect(conns).toHaveLength(1);
  expect([conns[0].from.id, conns[0].to.id].sort()).toEqual([a.id, b.id].sort());

  await page.keyboard.press('z');
  await dragTiles(page, [-2, 3], [3, 7]);
  const zones = await items(page, 'zone');
  expect(zones).toHaveLength(1);
  expect(zones[0].w).toBeGreaterThan(2);
  expect(zones[0].h).toBeGreaterThan(2);
});

test('bascule ISO / 2D sans perdre les éléments', async ({ localPage: page }) => {
  const before = (await items(page)).length;
  await page.click('[data-cmd="view2d"]');
  await expect.poll(() => page.evaluate(() => FLAT())).toBe(true);
  await expect(page.locator('#gNodes > *').first()).toBeVisible();
  expect((await items(page)).length).toBe(before);
  await page.click('[data-cmd="viewiso"]');
  await expect.poll(() => page.evaluate(() => FLAT())).toBe(false);
});

test('export SVG : document complet, sans script', async ({ localPage: page }) => {
  const out = await page.evaluate(() => exportSVG('#ffffff', false).svg);
  expect(out).toContain('<svg');
  expect(out).not.toMatch(/<script/i);
  expect(out.length).toBeGreaterThan(2000);
});

test('sauvegarde automatique : le schéma survit au rechargement', async ({ localPage: page }) => {
  await blankPage(page);
  await place(page, 'database', 4, 4);
  await page.reload();
  await page.waitForFunction(() => typeof S !== 'undefined' && S.doc);
  const found = await page.evaluate(() => S.doc.pages.some(p => p.items.some(i => i.kind === 'node' && i.icon === 'database' && i.x === 4 && i.y === 4)));
  expect(found).toBe(true);
});

test('contrôles : IP invalide signalée en erreur, pastille ronde', async ({ localPage: page }) => {
  await blankPage(page);
  await place(page, 'server', 3, 3);
  await page.evaluate(() => { const n = page().items.find(i => i.kind === 'node'); n.info = { ...(n.info || {}), ip: '999.1.1.1' }; commit(); render(); });
  const l = await page.evaluate(() => runChecks().filter(x => x.sev === 'err').map(x => x.msg));
  expect(l.join(' ')).toMatch(/adresse IP invalide/);
  await page.evaluate(() => openInventory('chk'));
  const dot = page.locator('.sev.err').first();
  await expect(dot).toBeVisible();
  const box = await dot.boundingBox();
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(1);
});

test('documentation : brouillon de runbook déduit du schéma', async ({ localPage: page }) => {
  await page.evaluate(() => { S.doc.wiki = ''; DOCS.open(); });
  await page.click('[data-dc="draft"]');
  const md = await page.inputValue('#dcSrc');
  // ce que le schéma sait déjà : zones avec adressage, équipements, points critiques ; le reste est marqué ✏️
  expect(md).toMatch(/^# Runbook — /);
  expect(md).toContain('VLAN 10 · 10.0.1.0/24');
  expect(md).toContain('[[Web 01]]');
  expect(md).toMatch(/### Si \[\[.+\]\] tombe/);
  expect(md).toContain('✏️');
  // chaque référence renvoie vers un équipement réel, homonymes compris
  await expect(page.locator('#dcPrev .dref').first()).toBeVisible();
  await expect(page.locator('#dcPrev .dref.miss')).toHaveCount(0);
  expect(await page.evaluate(() => S.doc.wiki)).toBe(md);
  // une seconde génération s'ajoute à la fin sans effacer ce qui a été écrit
  await page.fill('#dcSrc', 'Notes perso');
  await page.click('[data-dc="draft"]');
  const md2 = await page.inputValue('#dcSrc');
  expect(md2.startsWith('Notes perso\n\n---\n\n# Runbook')).toBe(true);
});
