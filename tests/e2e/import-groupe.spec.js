// Import groupé « Dossier client complet » : tous les fichiers d'un client déposés d'un coup (configurations, CSV AD/DHCP,
// table MAC, CSV de flux) sont reconnus, montrés dans un récapitulatif, puis appliqués dans l'ordre sur une seule page.
// Fichiers entièrement fictifs : configurations de exemples/configs-fictives, le reste fabriqué ici.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect, EX } = require('./fixtures');

const SIEGE = ['FW-01-fortigate.conf', 'SW-CORE-ios-xe.txt', 'SW-ETAGE1-ios.txt', 'SW-ETAGE2-dlink.cfg'].map(f => EX('configs-fictives/' + f));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bulk-'));
const W = (n, t) => { const p = path.join(tmp, n); fs.writeFileSync(p, t); return p; };
// export AD + DHCP du récapitulatif (séparateur ;, colonnes Nom, Type, Hostname, IP, MAC, OS)
const DHCP = W('postes-isomesh.csv', '\ufeff"Nom";"Type";"Hostname";"IP";"MAC";"OS"\n' +
  '"PC-COMPTA-01";"Poste";"pc-compta-01.siege.local";"10.0.10.21";"00-1a-2b-3c-4d-01";"Windows 11 Pro"\n' +
  '"PC-COMPTA-02";"Poste";"pc-compta-02.siege.local";"10.0.10.22";"00-1a-2b-3c-4d-02";"Windows 11 Pro"\n' +
  '"PC-ACCUEIL";"Poste";"pc-accueil.siege.local";"10.0.10.23";"00-1a-2b-3c-4d-03";"Windows 10 Pro"\n' +
  '"SRV-AD01";"Serveur";"srv-ad01.siege.local";"10.0.20.10";"00-1a-2b-3c-4d-10";"Windows Server 2022"\n');
// table MAC copiée sans invite : le switch est reconnu par le nom du fichier
const MAC = W('SW-ETAGE1-mac.txt', [
  '          Mac Address Table', '-------------------------------------------', '',
  'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----',
  '  10    001a.2b3c.4d01    DYNAMIC     Gi0/1', '  10    001a.2b3c.4d02    DYNAMIC     Gi0/2', '  10    001a.2b3c.4d03    DYNAMIC     Gi0/3',
  ...[1, 2, 3, 4, 5, 6].map(i => `  20    0050.56aa.00${String(i).padStart(2, '0')}    DYNAMIC     Gi0/25`),
  'Total Mac Addresses for this criterion: 9', ''].join('\n'));
const FLUX = EX('flux-fictifs.csv');
const JUNK = W('photo-baie.png', 'pas une image');
const NOTE = W('notes-client.txt', 'Rappeler le client lundi.\nPrévoir un créneau.\n');
const ALL = [...SIEGE, DHCP, MAC, FLUX, JUNK, NOTE];

const pick = async (page, files) => {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => BULK.pick())]);
  await fc.setFiles(files);
  await page.waitForSelector('[data-bgo]');
  // présentation en une page ; celle en deux pages a ses propres tests (import-propre.spec.js)
  if (await page.locator('[data-btidy]').count()) await page.locator('[data-btidy]').uncheck();
};
const recap = page => page.evaluate(() => [...document.querySelectorAll('.blk-l h5')].map(h => {
  const out = [h.textContent.split(' — ')[0]];
  for (let e = h.nextElementSibling; e && e.tagName !== 'H5'; e = e.nextElementSibling) out.push(e.querySelector('b').textContent + (e.querySelector('input').checked ? '' : ' (non)'));
  return out;
}));

test('dossier client : récapitulatif, ordre d\'application, une seule page, un seul ⌘Z', async ({ localPage: page }) => {
  const before = await page.evaluate(() => ({ pages: S.doc.pages.length, flows: (S.doc.flows || []).length }));
  await pick(page, ALL);
  // chaque fichier est rangé dans son étape, dans l'ordre configs → postes → MAC → flux ; le reste est montré mais décoché
  expect(await recap(page)).toEqual([
    ['1. Configurations', 'FW-01-fortigate.conf', 'SW-CORE-ios-xe.txt', 'SW-ETAGE1-ios.txt', 'SW-ETAGE2-dlink.cfg'],
    ['2. Postes et serveurs', 'postes-isomesh.csv'],
    ['3. Tables MAC, LLDP, CDP, ARP', 'SW-ETAGE1-mac.txt'],
    ['4. Flux', 'flux-fictifs.csv'],
    ['Non repris', 'photo-baie.png (non)', 'notes-client.txt (non)'],
  ]);
  await expect(page.locator('[data-bgo]')).toHaveText('Importer (7)');
  await page.locator('[data-bgo]').click();
  await page.waitForSelector('text=Import terminé');

  const d = await page.evaluate(() => {
    const p = page(), by = id => p.items.find(i => i.id === id);
    return {
      pages: S.doc.pages.length, flows: S.doc.flows.length,
      zones: p.items.filter(i => i.kind === 'zone').map(z => z.cidr).filter(Boolean),
      nodes: p.items.filter(i => i.kind === 'node').map(n => n.label),
      pcs: p.items.filter(i => i.kind === 'conn').map(c => [by(c.from.id), by(c.to.id)]).filter(([a, b]) => a && b && /PC-/.test(a.label + b.label))
        .map(([a, b]) => [a.label, b.label].sort().join(' — ')),
      ad: (p.items.find(i => i.label === 'SRV-AD01') || {}).info,
      report: document.querySelector('.modal .blk-l').innerText,
    };
  });
  expect(d.pages).toBe(before.pages + 1);                                   // une seule page ajoutée pour tout l'import
  expect(new Set(d.zones).size).toBe(d.zones.length);                       // aucun réseau en double
  expect(d.nodes).toEqual(expect.arrayContaining(['FW-01', 'SW-CORE', 'SW-ETAGE1', 'SW-ETAGE2', 'PC-COMPTA-01', 'PC-COMPTA-02', 'PC-ACCUEIL']));
  expect(d.nodes.filter(n => n === 'SRV-AD01')).toHaveLength(1);           // déjà connu par la config : complété, pas recréé
  expect(d.ad).toMatchObject({ os: 'Windows Server 2022' });
  expect(d.pcs.sort()).toEqual(['PC-ACCUEIL — SW-ETAGE1', 'PC-COMPTA-01 — SW-ETAGE1', 'PC-COMPTA-02 — SW-ETAGE1']); // reliés au switch par la table MAC
  expect(d.flows).toBeGreaterThan(before.flows + 13);                       // règles du pare-feu + tableau de flux
  expect(d.report).toMatch(/4 équipement\(s\)/);
  expect(d.report).toMatch(/SW-ETAGE1 : 0 machine\(s\), 3 liaison\(s\)/);
  expect(d.report).toMatch(/flux ajouté/);

  // un seul ⌘Z défait tout l'import
  await page.evaluate(() => closeModals());
  await page.evaluate(() => undo());
  expect(await page.evaluate(() => ({ pages: S.doc.pages.length, flows: (S.doc.flows || []).length }))).toEqual(before);
});

test('dossier client sans configurations : postes et flux sur la page courante', async ({ localPage: page }) => {
  await page.evaluate(() => { S.doc.pages.push({ id: uid(), name: 'Vide', items: [] }); commit(); goPage(S.doc.pages.length - 1); });
  const n = await page.evaluate(() => S.doc.pages.length);
  await pick(page, [DHCP]);
  await page.locator('[data-bgo]').click();
  await page.waitForSelector('text=Import terminé');
  expect(await page.evaluate(() => ({ pages: S.doc.pages.length, nodes: page().items.filter(i => i.kind === 'node').map(x => x.label) })))
    .toEqual({ pages: n, nodes: expect.arrayContaining(['PC-COMPTA-01', 'SRV-AD01']) });
});

test('serveur : dossier client déposé sur l\'accueil, un seul schéma créé', async ({ openAs, srv }) => {
  const page = await openAs();
  await page.waitForFunction(() => HOME.isOpen());
  const n0 = (await (await srv.admin.api.get('/api/diagrams')).json()).length;
  await pick(page, ALL);
  await page.locator('#blkTitle').fill('Client fictif');
  await page.locator('[data-bgo]').click();
  await page.waitForFunction(() => NET.diag && S.doc && !HOME.isOpen() && S.doc.title === 'Client fictif');
  await page.waitForSelector('text=Import terminé');
  const id = await page.evaluate(() => NET.diag);
  expect((await (await srv.admin.api.get('/api/diagrams')).json()).length).toBe(n0 + 1);
  const r = await (await srv.admin.api.get('/api/diagrams/' + id)).json(), doc = r.doc || r;
  expect(doc.pages).toHaveLength(1);
  const labels = doc.pages[0].items.filter(i => i.kind === 'node').map(x => x.label);
  expect(labels).toEqual(expect.arrayContaining(['FW-01', 'SW-ETAGE1', 'PC-COMPTA-01']));
  expect(doc.flows.length).toBeGreaterThan(13);
  const z = doc.pages[0].items.filter(i => i.kind === 'zone').map(x => x.cidr).filter(Boolean);
  expect(new Set(z).size).toBe(z.length);
});

test('« Compacter » : zones rangées sans chevauchement, chaque équipement reste dans sa zone, plus petit, un seul ⌘Z', async ({ localPage: page }) => {
  const files = ['FW-01-fortigate.conf', 'SW-CORE-ios-xe.txt', 'SW-ETAGE1-ios.txt', 'SW-ETAGE2-dlink.cfg', 'FW-DC-asa.txt', 'SW-DC-nxos.txt', 'RT-AGENCE-ios.txt', 'SW-AGENCE-dgs1510.txt']
    .map(f => ({ name: f, text: fs.readFileSync(EX('configs-fictives/' + f), 'utf8') }));
  // page dessinée par l'ancienne disposition (en escalier), sans compaction
  await page.evaluate(fl => { const r = CFGIMP.build(fl.map(f => CFGIMP.parse(f.text, f.name)).filter(Boolean)); S.doc.pages.push(r.page); commit(); goPage(S.doc.pages.length - 1); }, files);
  const snap = () => page.evaluate(() => {
    const p = page(), zs = p.items.filter(i => i.kind === 'zone');
    return {
      box: pageBox(p), json: JSON.stringify(p.items.filter(i => i.kind !== 'conn').map(i => [i.id, i.x, i.y, i.w, i.h])),
      home: Object.fromEntries(p.items.filter(i => i.kind === 'node').map(n => [n.id, (zs.filter(z => inZone(n, z)).sort((x, y) => x.w * x.h - y.w * y.h)[0] || {}).id])),
      overlap: zs.some((a, i) => zs.some((b, j) => j > i && !inZone(a, b) && !inZone(b, a) && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)),
    };
  });
  const a = await snap();
  await page.locator('[data-act="compact"]').click();
  const b = await snap();
  expect(await page.evaluate(() => $('#toast').textContent)).toMatch(/Page compactée/);
  expect(Math.max(b.box.w / 1.414, b.box.h)).toBeLessThan(Math.max(a.box.w / 1.414, a.box.h) * 0.8); // au moins 20 % plus grand sur une feuille paysage
  expect(b.overlap).toBe(false);
  expect(b.home).toEqual(a.home);                                                                      // chaque équipement reste dans sa zone (la plus petite qui le contient)
  await page.locator('[data-act="compact"]').click();
  expect(await page.evaluate(() => $('#toast').textContent)).toMatch(/déjà compacte/);
  await page.evaluate(() => undo());
  expect((await snap()).json).toBe(a.json);
});
