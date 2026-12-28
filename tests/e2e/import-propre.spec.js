// Import d'un dossier client avec « Présentation propre, en deux pages » : câblage déduit des tables MAC et des descriptions,
// regroupement des postes, réseaux autour du pare-feu, et lecture du CSV des règles SonicWall.
// Dossier entièrement fictif : exemples/dossier-client-fictif.
const fs = require('fs');
const { test, expect, EX } = require('./fixtures');

const DIR = EX('dossier-client-fictif');
const FILES = fs.readdirSync(DIR).filter(f => f !== 'LISEZMOI.md').map(f => EX('dossier-client-fictif/' + f));
const pick = async (page, files) => {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { BULK.pick(); })]);
  await fc.setFiles(files);
  await page.waitForSelector('[data-bgo]');
};
const empty = page => page.evaluate(() => { S.doc = normDoc({ v: 1, title: 'Valmont', pages: [{ id: uid(), name: 'Page 1', items: [] }], flows: [], customIcons: [] }); S.base = clone(S.doc); S.cur = 0; refreshAll(); });
const go = async (page, files) => {
  await empty(page);
  await pick(page, files);
  await page.locator('[data-bgo]').click();
  await page.waitForSelector('text=Import terminé');
};

test('deux pages : câblage déduit des tables MAC et des descriptions de ports', async ({ localPage: page }) => {
  await go(page, FILES);
  const d = await page.evaluate(() => {
    const p = S.doc.pages[0], by = id => p.items.find(i => i.id === id), N = p.items.filter(i => i.kind === 'node'), zs = p.items.filter(i => i.kind === 'zone');
    return {
      pages: S.doc.pages.map(x => [x.name, !!x.flat]), cur: S.cur,
      nodes: Object.fromEntries(N.map(n => [n.label + (n.sub ? ' | ' + n.sub : ''), (zones => zones[0] ? zones[0].label : '')(zs.filter(z => inZone(n, z)))])),
      links: p.items.filter(c => c.kind === 'conn' && c.label).map(c => [by(c.from.id).label, by(c.to.id).label, c.label]),
      under: Object.fromEntries(['SWD-004 atelier', 'Borne accueil'].map(l => [l, p.items.filter(c => c.kind === 'conn' && by(c.from.id).label === l).map(c => by(c.to.id).label).sort()])),
      hv: N.find(n => n.label === 'SRV-HV01').desc, posts: N.find(n => n.label === '9 postes').desc,
      ip: N.some(n => (n.info || {}).ip), wiki: S.doc.wiki,
      overlap: zs.some((a, i) => zs.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)),
      close: N.some((a, i) => N.some((b, j) => j > i && Math.abs(a.x - b.x) < 1.2 && Math.abs(a.y - b.y) < 1.2)),
    };
  });
  expect(d.pages).toEqual([['Câblage physique', true], ['Réseaux et VLAN', true]]);
  expect(d.cur).toBe(0);
  // liaisons entre switchs et vers le pare-feu, avec les ports des deux côtés ; pas de fausse liaison 002 ↔ 003 (elle passe par 001)
  expect(d.links).toEqual(expect.arrayContaining([
    ['FW-VALMONT', 'VAL-SWI-001', 'X0 ↔ 1/0/27'],
    ['VAL-SWI-001', 'VAL-SWI-002', 'Po1 (1/0/25, 2/0/25) ↔ Po1 (1/0/49, 1/0/50)'],
    ['VAL-SWI-001', 'VAL-SWI-003', '1/0/28 ↔ Gi0/24'],
    ['FW-VALMONT', 'Fibre principale', 'X1'], ['FW-VALMONT', 'Secours 4G', 'X2']]));
  expect(d.links).toHaveLength(5);
  // carte iLO et port de données réunis, VM comptées derrière leur hyperviseur, chacun dans le cadre de son switch
  expect(d.nodes).toMatchObject({
    'SRV-HV01 | 1/0/17, 1/0/21 · 4 VM': 'Local serveurs · VAL-SWI-001', 'NAS-SAUVEGARDE | 1/0/24': 'Local serveurs · VAL-SWI-001', 'Onduleur baie serveurs | 1/0/20': 'Local serveurs · VAL-SWI-001',
    '9 postes': 'Local serveurs · VAL-SWI-001', '18 postes': 'Etage 1 · VAL-SWI-002', '7 téléphones': 'Etage 1 · VAL-SWI-002',
    'Borne Wi-Fi | 1/0/41': 'Etage 1 · VAL-SWI-002', 'SWD-005 reserve | 1/0/46': 'Etage 1 · VAL-SWI-002', 'COPIEUR-3 | Gi0/12': 'Accueil · VAL-SWI-003',
  });
  expect(d.under).toEqual({ 'SWD-004 atelier': ['5 postes'], 'Borne accueil': ['3 non identifiés', '7 postes'] });
  expect(d.hv).toContain('VSRV-AD01');
  expect(d.posts).toContain('1/0/1 : PC-001 · 10.20.30.20');
  expect(d.ip).toBe(false);                    // copies sans adresse : aucune fausse alerte « IP en double »
  expect(d.wiki).toContain('1/0/41 : borne Wi-Fi');
  expect(d.overlap).toBe(false);
  expect(d.close).toBe(false);
});

test('page des réseaux : serveurs, groupes, flux et contrôles', async ({ localPage: page }) => {
  await go(page, FILES);
  const d = await page.evaluate(() => {
    const p = S.doc.pages[1], zs = p.items.filter(i => i.kind === 'zone'), N = p.items.filter(i => i.kind === 'node');
    return {
      zones: Object.fromEntries(zs.map(z => [z.label, N.filter(n => inZone(n, z)).length])),
      nodes: N.map(n => n.label), hv: N.find(n => n.label === 'SRV-HV01').icon,
      flows: S.doc.flows.map(f => [f.name, f.act, f.on !== false, f.why]), lost: S.doc.flows.filter(f => [f.src, f.dst].some(e => e.id && !findItem(e.id))).length,
      msgs: runChecks().map(x => x.msg), matrix: FLOWS.zones().map(({ z }) => z.label), report: document.querySelector('.modal .blk-l').innerText,
    };
  });
  expect(d.zones['VLAN 20 — Serveurs']).toBe(11);
  expect(d.zones['VLAN 30 — Postes']).toBe(1);
  expect(d.nodes).toEqual(expect.arrayContaining(['39 postes', '14 téléphones', 'VSRV-SQL', 'FW-VALMONT', 'Borne accueil', 'Onduleur baie serveurs']));
  expect(d.nodes.filter(n => /unknown|^([0-9a-f]{2}:){5}/i.test(n))).toEqual([]);
  expect(d.hv).toBe('hypervisor');
  expect(d.lost).toBe(0);
  // le CSV des mêmes règles n'est pas ajouté une seconde fois ; un nom de domaine est signalé dans la justification
  expect(d.report).toMatch(/déjà lues dans pare-feu-sonicwall\.exp/);
  expect(d.flows.filter(f => f[0] === 'Invites bloques vers le LAN').every(f => f[1] === 'deny')).toBe(true);
  expect(d.flows.find(f => f[0] === 'Mises a jour serveurs')[3]).toContain('limité à maj.editeur.example');
  // câbles arrêtés au bord des zones : chemins et machines comptés comme reliés ; les cadres de locaux ne sont pas des réseaux
  expect(d.msgs.filter(m => /aucun chemin|relié à aucun|en double|différent du VLAN/.test(m))).toEqual([]);
  expect(d.matrix.filter(l => /VAL-SWI/.test(l))).toEqual([]);
  await page.evaluate(() => { closeModals(); undo(); });
  expect(await page.evaluate(() => [S.doc.pages.length, S.doc.pages[0].items.length, S.doc.flows.length])).toEqual([1, 0, 0]);
});

test('case décochée : une seule page, une icône par machine', async ({ localPage: page }) => {
  await empty(page);
  await pick(page, FILES);
  await page.locator('[data-btidy]').uncheck();
  await page.locator('[data-bgo]').click();
  await page.waitForSelector('text=Import terminé');
  const d = await page.evaluate(() => [S.doc.pages.length, page().items.filter(i => /^PC-0/.test(i.label || '')).length]);
  expect(d).toEqual([1, 34]);
});

test('CSV des règles SonicWall seul : deny reste deny, règle désactivée, « LAN » n\'est pas un VLAN au hasard', async ({ localPage: page }) => {
  await empty(page);
  const d = await page.evaluate(csv => {
    const z = (label, cidr, x) => mkZone(x, 0, 4, 4, { label, cidr });
    S.doc.pages[0].items.push(z('GUEST', '10.20.52.0/24', 0), z('VLAN 151 — LAN_PC', '10.20.30.0/24', 6), z('VLAN 1 — LAN', '10.20.1.0/24', 12));
    const rows = parseCSV(csv), r = FLOWCSV.merge(rows, FLOWCSV.headAt(rows)), nm = e => FLOWS.eName(e);
    return r.flows.map(f => [f.name, f.act, f.on, nm(f.src), nm(f.dst)]);
  }, fs.readFileSync(DIR + '/access-rules.csv', 'utf8'));
  expect(d).toContainEqual(['Invites bloques vers le LAN', 'deny', true, 'GUEST (10.20.52.0/24)', 'VLAN 1 — LAN (10.20.1.0/24)']);
  expect(d.filter(f => /LAN_PC/.test(f[3] + f[4]))).toEqual([]);
  expect(d.filter(f => f[0] === 'Ancienne regle FTP').every(f => f[2] === false)).toBe(true);
});
