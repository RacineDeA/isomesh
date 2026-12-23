// Mode local (fichier ouvert sans serveur) : édition, annulation, vues, exports, sauvegarde automatique, contrôles
const { test, expect, tileXY, dragTiles } = require('./fixtures');
const fs = require('fs');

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

test('bulles : étiquettes des équipements et des liaisons ne se recouvrent jamais, sur tous les modèles, en ISO et en 2D', async ({ localPage: page }) => {
  const bad = await page.evaluate(() => {
    closeModals(); const out = [];
    for (const tp of TEMPLATES) {
      if (tp.id === 'blank') continue;
      const doc = tp.doc ? tp.doc() : tp.id === '3tiers' ? sampleDoc() : { v: 1, title: tp.name, pages: [tp.build()], customIcons: [] };
      for (const flat of [false, true]) {
        S.doc = JSON.parse(JSON.stringify(doc));
        S.doc.pages.forEach((pg, pi) => {
          if (flat) pg.flat = true; else delete pg.flat;
          S.cur = pi; render();
          const b = [...document.querySelectorAll('#gLabels rect[rx="6"], #gConns rect[rx="10"]')].map(r => r.getBBox());
          for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
            const x = b[i], y = b[j];
            if (x.x < y.x + y.width - 1 && y.x < x.x + x.width - 1 && x.y < y.y + y.height - 1 && y.y < x.y + x.height - 1) out.push(`${tp.id} p${pi} ${flat ? '2D' : 'ISO'}`);
          }
        });
      }
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test('câble : coudes libres ajoutés en 2D, identiques en ISO, retirés par double-clic, annulables', async ({ localPage: page }) => {
  await page.getByRole('button', { name: '2D', exact: true }).click();
  const cid = await page.evaluate(() => {
    const c = page().items.find(i => i.kind === 'conn' && i.from.id && i.to.id && !i.via);
    const [x, y] = itemCenter(c); animView(x, y, 1.4); S.sel = new Set([c.id]); render(); return c.id;
  });
  await page.waitForTimeout(600);
  const plus = page.locator('[data-handle="vianew"]').first();
  const b = await plus.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  await page.mouse.move(b.x - 120, b.y - 80, { steps: 8 }); await page.mouse.up();
  const via = await page.evaluate(id => byId(id).via, cid);
  expect(via.length).toBeGreaterThan(0);
  await expect(page.locator('[data-field="route"]')).toHaveValue('free');
  // le tracé est stocké en cases de la grille : le même en ISO
  await page.getByRole('button', { name: 'ISO', exact: true }).click();
  expect(await page.evaluate(id => connPath(byId(id)).length, cid)).toBe(via.length + 2);
  // double-clic sur un coude : retiré ; Ctrl+Z : revient
  await page.evaluate(id => { const [x, y] = itemCenter(byId(id)); animView(x, y, 1.4); }, cid);
  await page.waitForTimeout(600);
  const h = await page.locator('[data-handle="via"]').first().boundingBox();
  await page.mouse.dblclick(h.x + h.width / 2, h.y + h.height / 2);
  expect(await page.evaluate(id => (byId(id).via || []).length, cid)).toBe(via.length - 1);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await page.evaluate(id => byId(id).via.length, cid)).toBe(via.length);
  // revenir à un tracé automatique efface les coudes
  await page.evaluate(id => { S.sel = new Set([id]); S.panelKey = null; render(); }, cid);
  await page.evaluate(() => { const el = document.querySelector('[data-field="route"]'); el.value = 'direct'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(await page.evaluate(id => byId(id).via, cid)).toBeUndefined();
});

test('zone : une passerelle hors du sous-réseau est signalée dès la saisie et dans les contrôles', async ({ localPage: page }) => {
  await page.evaluate(() => { const z = mkZone(30, 30, 3, 3); z.label = 'TEST'; z.cidr = '10.0.4.0/24'; page().items.unshift(z); S.sel = new Set([z.id]); S.panelKey = null; render(); });
  const gw = page.locator('[data-field="gw"]');
  await gw.fill('10.0.3.1');
  await expect(page.locator('[data-gwerr]')).toContainText('10.0.4.1');
  expect(await page.evaluate(() => runChecks().some(c => c.sev === 'err' && /10\.0\.3\.1/.test(c.msg)))).toBe(true);
  await gw.fill('10.0.4.255');
  await expect(page.locator('[data-gwerr]')).toContainText('broadcast');
  await gw.fill('10.0.4.1');
  await expect(page.locator('[data-gwerr]')).toHaveCount(0);
});

test('masquer et réafficher la bibliothèque d\'icônes, sans décaler le schéma', async ({ localPage: page }) => {
  const stageW = () => page.evaluate(() => document.getElementById('stage').getBoundingClientRect().width);
  const nodeX = () => page.evaluate(() => document.querySelector('#gNodes > *').getBoundingClientRect().x);
  const w0 = await stageW(), x0 = await nodeX();
  await page.click('#libHead [data-cmd=libtoggle]');
  await expect(page.locator('#left')).toBeHidden();
  await expect(page.locator('#tools .lib-show')).toBeVisible();
  expect(await stageW()).toBeGreaterThan(w0 + 200);
  expect(Math.abs(await nodeX() - x0)).toBeLessThan(2);
  // le choix est retenu au rechargement
  await page.reload();
  await expect(page.locator('#left')).toBeHidden();
  await page.keyboard.press('b');
  await expect(page.locator('#left')).toBeVisible();
  await expect(page.locator('#tools .lib-show')).toBeHidden();
  await page.click('#tools [data-tool=select]');
  await page.click('#libHead [data-cmd=libtoggle]');
  await page.click('#tools .lib-show');
  await expect(page.locator('#lib .tile[data-icon="server"]')).toBeVisible();
});

test('noms piégés : une page, une baie ou un calque contenant du HTML reste du texte dans la fiche d\'un équipement', async ({ localPage: page }) => {
  const P = '</option></select><img src=x onerror="window.__piege=1">';
  await page.evaluate(d => loadDoc(d), { v: 1, title: 'Lab', customIcons: [], pages: [{ id: 'p1', name: 'Page ' + P,
    layers: [{ id: 'base', name: 'Principal', visible: true }, { id: 'c2', name: 'Calque ' + P, visible: true }],
    items: [{ kind: 'node', id: 'r1', icon: 'rack', x: 6, y: 1, label: 'Baie ' + P }, { kind: 'node', id: 'n1', icon: 'server', x: 1, y: 1, label: 'SRV' }] }] });
  await page.evaluate(() => { S.sel = new Set(['n1']); render(); });
  // les noms s'affichent tels quels dans les listes déroulantes
  await expect(page.locator('#props [data-field="info.rack"] option').nth(1)).toHaveText(`Baie ${P} · Page ${P}`);
  await expect(page.locator('#props [data-field="layer"] option').nth(1)).toHaveText('Calque ' + P);
  await expect(page.locator('#props img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__piege)).toBeUndefined();
});

test('exports draw.io, Mermaid et Markdown : un nom contenant « < » et « > » garde tout son texte', async ({ localPage: page }) => {
  await page.evaluate(d => loadDoc(d), { v: 1, title: 'Lab', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
    { kind: 'zone', id: 'z1', x: 0, y: 0, w: 5, h: 5, label: 'Serveurs <prod> & R&D', cidr: '10.0.0.0/24' },
    { kind: 'node', id: 'n1', icon: 'server', x: 1, y: 1, label: 'SRV <web>' }, { kind: 'node', id: 'n2', icon: 'switch', x: 7, y: 1, label: 'SW' },
    { kind: 'conn', id: 'c1', from: { id: 'n1' }, to: { id: 'n2' }, label: 'Lien <principal>' }] }] });
  const lire = async format => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(f => EXPORTX[f](), format)]);
    return fs.readFileSync(await dl.path(), 'utf8');
  };
  // draw.io affiche ces libellés comme du HTML : le texte affiché doit être celui du schéma
  const affiches = await page.evaluate(x => [...new DOMParser().parseFromString(x, 'application/xml').querySelectorAll('mxCell[value]')]
    .map(c => new DOMParser().parseFromString(c.getAttribute('value'), 'text/html').body.textContent), await lire('drawio'));
  expect(affiches).toEqual(expect.arrayContaining(['Serveurs <prod> & R&D  ·  10.0.0.0/24', 'SRV <web>', 'Lien <principal>']));
  const mermaid = await lire('mermaid');
  for (const t of ['Serveurs #lt;prod#gt; #amp; R#amp;D', 'SRV #lt;web#gt;', 'Lien #lt;principal#gt;']) expect(mermaid).toContain(t);
  const md = await lire('md');
  for (const t of ['Serveurs \\<prod> & R&D', 'SRV \\<web>', 'Lien \\<principal>']) expect(md).toContain(t);
});
