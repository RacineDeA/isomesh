// Câbles côte à côte : deux câbles ne doivent jamais se confondre en un seul trait
const { test, expect } = require('./fixtures');

// paires de câbles dont deux tronçons sont sur la même ligne et se chevauchent (ou se touchent) sur plus d'une pointe
const superposes = page => page.evaluate(() => {
  const segs = [];
  for (const c of page().items.filter(i => i.kind === 'conn')) { const p = connGeom(c).pts; for (let i = 1; i < p.length; i++) segs.push({ id: c.id, a: p[i - 1], b: p[i] }) }
  const out = new Set();
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) { const s = segs[i], t = segs[j]; if (s.id === t.id) continue;
    for (const k of [0, 1]) { const o = 1 - k; if ([s, t].every(x => Math.abs(x.a[k] - x.b[k]) < 1e-6) && Math.abs(s.a[k] - t.a[k]) < 1e-6) {
      const lo = Math.max(Math.min(s.a[o], s.b[o]), Math.min(t.a[o], t.b[o])), hi = Math.min(Math.max(s.a[o], s.b[o]), Math.max(t.a[o], t.b[o])); if (hi - lo > .02) out.add(s.id + '|' + t.id) } } }
  return out.size });

test('câbles : ceux qui suivent le même tronçon ont chacun leur voie, les câbles en double entre deux équipements se distinguent', async ({ localPage: page }) => {
  // un switch d'étage et quatre postes à sa gauche (tracés en L : tous partent sur la même ligne), deux câbles entre deux cœurs
  const n = (id, icon, x, y) => ({ kind: 'node', id, icon, x, y, label: id });
  const c = (id, a, b, o = {}) => ({ kind: 'conn', id, from: { id: a }, to: { id: b }, route: 'xy', media: 'ethernet', ...o });
  const doc = { v: 1, title: 'Câbles', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', flat: true, items: [
    n('sw', 'switch', 20, 10), n('pc1', 'desktop', 2, 2), n('pc2', 'desktop', 5, 2), n('pc3', 'desktop', 2, 5), n('pc4', 'desktop', 5, 5),
    n('c1', 'switch', 30, 2), n('c2', 'switch', 26, 6),
    c('l1', 'sw', 'pc1'), c('l2', 'sw', 'pc2'), c('l3', 'sw', 'pc3'), c('l4', 'sw', 'pc4'),
    c('u1', 'c2', 'c1', { label: 'Fa1/0 ↔ Fa1/0' }), c('u2', 'c2', 'c1', { label: 'Fa1/1 ↔ Fa1/1' }), c('u3', 'sw', 'c1') ] }] };
  await page.evaluate(d => loadDoc(d), doc);
  expect(await superposes(page)).toBe(0);
  // les câbles restent orthogonaux, et chacun finit sur son équipement (à moins d'une demi-case du centre)
  const g = await page.evaluate(() => page().items.filter(i => i.kind === 'conn').map(c => { const p = connGeom(c).pts, a = byId(c.from.id), b = byId(c.to.id);
    return { ortho: p.every((q, i) => !i || Math.abs(q[0] - p[i - 1][0]) < 1e-6 || Math.abs(q[1] - p[i - 1][1]) < 1e-6),
      ends: Math.hypot(p[0][0] - a.x, p[0][1] - a.y) < .5 && Math.hypot(p[p.length - 1][0] - b.x, p[p.length - 1][1] - b.y) < .5 } }));
  expect(g.every(x => x.ortho && x.ends)).toBe(true);
  // un câble seul n'est pas décalé
  await page.evaluate(() => { page().items = page().items.filter(i => i.kind !== 'conn' || i.id === 'u3'); render(); });
  expect(await page.evaluate(() => { const p = connGeom(byId('u3')).pts; return p[0][1] === 10 && p[0][0] === 20; })).toBe(true);
});

test('câbles : les poignées de coude sont sur le câble dessiné, un câble coudé à la main garde son tracé', async ({ localPage: page }) => {
  const n = (id, x, y) => ({ kind: 'node', id, icon: id === 'sw' ? 'switch' : 'desktop', x, y, label: id });
  const c = (id, b, o = {}) => ({ kind: 'conn', id, from: { id: 'sw' }, to: { id: b }, route: 'xy', media: 'ethernet', ...o });
  const doc = { v: 1, title: 'Coudes', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', flat: true, items: [
    n('sw', 20, 10), n('pc1', 2, 2), n('pc2', 5, 2), n('pc3', 8, 2),
    c('l1', 'pc1'), c('l2', 'pc2'), c('l3', 'pc3', { via: [[2, 10]] }) ] }] };
  await page.evaluate(d => loadDoc(d), doc);
  await page.getByRole('button', { name: '2D', exact: true }).click();
  // le câble coudé à la main (l3) garde exactement son tracé ; les deux autres se rangent à côté
  expect(await page.evaluate(() => connGeom(byId('l3')).pts)).toEqual([[20, 10], [2, 10], [8, 2]]);
  for (const id of ['l1', 'l2']) expect(await page.evaluate(id => connGeom(byId(id)).pts[0][1], id)).not.toBe(10);
  // poignées d'ajout de coude d'un câble rangé sur une voie : posées sur le trait dessiné
  const ecart = await page.evaluate(() => { S.sel = new Set(['l1']); render(); const sp = connGeom(byId('l1')).pts.map(p => W(p[0], p[1]));
    return [...document.querySelectorAll('[data-handle="vianew"] circle')].map(h => { const x = +h.getAttribute('cx'), y = +h.getAttribute('cy');
      return Math.min(...sp.slice(1).map((q, i) => { const a = sp[i], dx = q[0] - a[0], dy = q[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) })) }); });
  expect(ecart.length).toBeGreaterThan(0);
  expect(Math.max(...ecart)).toBeLessThan(.5);
});

test('câbles : cliquer sur « + » pour couder un câble d\'un faisceau ne déplace ni lui ni ses voisins', async ({ localPage: page }) => {
  const n = (id, x, y) => ({ kind: 'node', id, icon: id === 'sw' ? 'switch' : 'desktop', x, y, label: id });
  const c = (id, b) => ({ kind: 'conn', id, from: { id: 'sw' }, to: { id: b }, route: 'xy', media: 'ethernet' });
  const doc = { v: 1, title: 'Faisceau', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', flat: true, items: [
    n('sw', 14, 6), n('pc1', 2, 2), n('pc2', 4, 2), n('pc3', 6, 2), n('pc4', 8, 2), c('l1', 'pc1'), c('l2', 'pc2'), c('l3', 'pc3'), c('l4', 'pc4') ] }] };
  await page.evaluate(d => loadDoc(d), doc);
  await page.getByRole('button', { name: '2D', exact: true }).click();
  const snap = () => page.evaluate(() => Object.fromEntries(['l1', 'l2', 'l3', 'l4'].map(id => [id, connGeom(byId(id)).pts])));
  const avant = await snap();
  await page.evaluate(() => { const P = shownPath(byId('l2')), [x, y] = W((P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2); animView(x, y, 1.3); S.sel = new Set(['l2']); render(); });
  await page.waitForTimeout(600);
  const h = await page.locator('[data-handle="vianew"]').first().boundingBox();
  await page.mouse.click(h.x + h.width / 2, h.y + h.height / 2);
  expect((await page.evaluate(() => byId('l2').via)).length).toBeGreaterThan(0);
  const apres = await snap();
  // les voisins n'ont pas bougé ; le câble coudé passe par tous ses anciens points (plus ses ancrages sous les équipements)
  for (const id of ['l1', 'l3', 'l4']) expect(apres[id]).toEqual(avant[id]);
  const on = (q, P) => P.slice(1).some((b, i) => { const a = P[i]; return Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) < 1e-6 && Math.min(a[0], b[0]) - 1e-6 <= q[0] && q[0] <= Math.max(a[0], b[0]) + 1e-6 && Math.min(a[1], b[1]) - 1e-6 <= q[1] && q[1] <= Math.max(a[1], b[1]) + 1e-6 });
  expect(avant.l2.every(q => on(q, apres.l2))).toBe(true);
});

test('câbles : un coude (point blanc) entre deux lignes de la grille ne saute pas quand on le saisit, et se déplace par demi-cases', async ({ localPage: page }) => {
  const doc = { v: 1, title: 'Coude', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', flat: true, items: [
    { kind: 'node', id: 'a', icon: 'switch', x: 2, y: 2, label: 'a' }, { kind: 'node', id: 'b', icon: 'desktop', x: 10, y: 8, label: 'b' },
    { kind: 'conn', id: 'c', from: { id: 'a' }, to: { id: 'b' }, media: 'ethernet', via: [[2, 2.27], [6.4, 2.27], [6.4, 8]] } ] }] };
  await page.evaluate(d => loadDoc(d), doc);
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.evaluate(() => { const [x, y] = W(6.4, 2.27); animView(x, y, 1.3); S.sel = new Set(['c']); render(); });
  await page.waitForTimeout(600);
  const h = await page.locator('[data-handle="via"][data-i="1"]').boundingBox(), x = h.x + h.width / 2, y = h.y + h.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 3, y + 2, { steps: 2 }); await page.mouse.up();
  expect(await page.evaluate(() => byId('c').via[1])).toEqual([6.4, 2.27]);
  await page.waitForTimeout(500);
  const d1 = await page.evaluate(() => { const [x0, y0] = W(0, 0), [x1, y1] = W(1, 0); return [(x1 - x0) * S.view.k, (y1 - y0) * S.view.k]; });
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + d1[0], y + d1[1], { steps: 6 }); await page.mouse.up();
  expect(await page.evaluate(() => byId('c').via[1].map(v => +v.toFixed(3)))).toEqual([7.4, 2.27]);
});

test('câbles : un coude se déplace au dixième de case et s\'aimante sur l\'alignement des points voisins', async ({ localPage: page }) => {
  const doc = { v: 1, title: 'Aimant', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', flat: true, items: [
    { kind: 'node', id: 'a', icon: 'switch', x: 2, y: 2, label: 'a' }, { kind: 'node', id: 'b', icon: 'desktop', x: 10, y: 8, label: 'b' },
    { kind: 'conn', id: 'c', from: { id: 'a' }, to: { id: 'b' }, media: 'ethernet', via: [[6, 2], [6, 8]] } ] }] };
  await page.evaluate(d => loadDoc(d), doc);
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.evaluate(() => { const [x, y] = W(6, 2); animView(x, y, 1); S.sel = new Set(['c']); render(); });
  await page.waitForTimeout(600);
  const h = await page.locator('[data-handle="via"][data-i="0"]').boundingBox(), x = h.x + h.width / 2, y = h.y + h.height / 2;
  const u = await page.evaluate(() => { const [x0, y0] = W(0, 0), [x1, y1] = W(1, 0), [x2, y2] = W(0, 1); return { x: [(x1 - x0) * S.view.k, (y1 - y0) * S.view.k], y: [(x2 - x0) * S.view.k, (y2 - y0) * S.view.k] }; });
  // 1,3 case en x et 0,12 case en y : le coude avance de 1,3 et reste sur l'horizontale du switch (y = 2)
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + u.x[0] * 1.3 + u.y[0] * .12, y + u.x[1] * 1.3 + u.y[1] * .12, { steps: 8 }); await page.mouse.up();
  expect(await page.evaluate(() => byId('c').via[0])).toEqual([7.3, 2]);
});

test('câbles : sur un schéma chargé, les câbles d\'un switch vers une même zone sont regroupés en un seul (affichage seulement)', async ({ localPage: page }) => {
  // sw1 relié à 6 postes de la zone (regroupés), sw2 à 2 postes (pas assez pour regrouper), 14 postes hors zone : 22 câbles en tout
  const n = (id, icon, x, y) => ({ kind: 'node', id, icon, x, y, label: id });
  const c = (id, a, b) => ({ kind: 'conn', id, from: { id: a }, to: { id: b }, route: 'xy', media: 'ethernet', label: 'Gi1/0/' + id });
  const its = [{ kind: 'zone', id: 'z', label: 'VLAN 151', x: 10, y: 10, w: 10, h: 6 }, n('sw1', 'switch', 2, 2), n('sw2', 'switch', 2, 6)];
  for (let i = 0; i < 8; i++) { its.push(n('pc' + i, 'desktop', 11 + (i % 4) * 2, 11 + Math.floor(i / 4) * 2)); its.push(c('l' + i, i < 6 ? 'sw1' : 'sw2', 'pc' + i)) }
  for (let i = 0; i < 14; i++) { its.push(n('h' + i, 'desktop', 30 + i * 2, 4)); its.push(c('m' + i, 'sw2', 'h' + i)) }
  await page.evaluate(d => loadDoc(d), { v: 1, title: 'Faisceaux', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', flat: true, items: its }] });
  const vus = () => page.evaluate(() => ({ cables: [...document.querySelectorAll('#gConns [data-kind="conn"]')].map(e => e.dataset.id),
    faisceaux: [...document.querySelectorAll('#gConns [data-kind="bundle"]')].length, pastilles: [...document.querySelectorAll('#gPills [data-kind="bundle"]')].map(e => e.textContent) }));
  let v = await vus();
  expect(v.faisceaux).toBe(1);
  expect(v.pastilles).toEqual(['6 liaisons']);
  for (let i = 0; i < 6; i++) expect(v.cables).not.toContain('l' + i);
  expect(v.cables).toEqual(expect.arrayContaining(['l6', 'l7', 'm0']));
  // le câble regroupé part du switch et s'arrête au bord de la zone
  const p = await page.evaluate(() => { const its = page().items, b = bundleConns(its.filter(i => i.kind === 'conn'), its).bundles[0]; return connGeom(b).pts });
  expect(p[0]).toEqual([2, 2]);
  expect(p[p.length - 1][1]).toBe(9.5);
  // les câbles restent dans le schéma
  expect(await page.evaluate(() => page().items.filter(i => i.kind === 'conn').length)).toBe(22);
  // sélectionner le switch (ou un poste) : ses câbles réapparaissent un par un
  await page.evaluate(() => { S.sel = new Set(['sw1']); render(); });
  v = await vus();
  expect(v.faisceaux).toBe(0);
  for (let i = 0; i < 6; i++) expect(v.cables).toContain('l' + i);
  await page.evaluate(() => { S.sel = new Set(['pc2']); render(); });
  v = await vus();
  expect(v.cables).toContain('l2');
  expect(v.faisceaux).toBe(1);
  expect(v.pastilles).toEqual(['5 liaisons']);
  // bouton de la barre du bas : tout afficher
  await page.evaluate(() => { S.sel = new Set(); render(); });
  await page.locator('#bBundle').click();
  v = await vus();
  expect(v.faisceaux).toBe(0);
  expect(v.cables.length).toBe(22);
  await page.locator('#bBundle').click();
  expect((await vus()).faisceaux).toBe(1);
  // petit schéma (moins de 20 câbles) : rien n'est regroupé
  await page.evaluate(() => { page().items = page().items.filter(i => !/^m/.test(i.id) && !/^h\d/.test(i.id)); render(); });
  v = await vus();
  expect(v.faisceaux).toBe(0);
  expect(v.cables.length).toBe(8);
});
