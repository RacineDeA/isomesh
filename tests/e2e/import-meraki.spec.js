// Import d'exports Meraki (JSON de l'API ou CSV) avec un pare-feu SonicWall en haute disponibilité et un switch D-Link.
// Dossier entièrement fictif : exemples/dossier-meraki-fictif.
const fs = require('fs');
const path = require('path');
const { test, expect, EX } = require('./fixtures');

const DIR = EX('dossier-meraki-fictif');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name === 'LISEZMOI.md' ? [] : [path.join(d, e.name)]);
const go = async (page, files, tidy = true) => {
  await page.evaluate(() => { S.doc = normDoc({ v: 1, title: 'Orme', pages: [{ id: uid(), name: 'Page 1', items: [] }], flows: [], customIcons: [] }); S.base = clone(S.doc); S.cur = 0; refreshAll(); });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { BULK.pick(); })]);
  await fc.setFiles(files);
  await page.waitForSelector('[data-bgo]');
  if (!tidy) await page.locator('[data-btidy]').uncheck();
  await page.locator('[data-bgo]').click();
  await page.waitForSelector('text=Import terminé');
  return page.locator('.modal.open').innerText();
};
const flows = page => page.evaluate(() => {
  const by = new Map(S.doc.pages.flatMap(p => p.items).map(i => [i.id, i])), n = e => e.t === 'internet' ? 'Internet' : e.v || (by.get(e.id) || {}).label || e.t;
  return S.doc.flows.map(f => [f.name, n(f.src), n(f.dst), f.proto + (f.ports ? ' ' + f.ports : ''), f.why]);
});

test('Meraki : switchs, ports, piles, bornes et voisins ; D-Link reconnu sans nom de fichier', async ({ localPage: page }) => {
  const rep = await go(page, walk(DIR));
  expect(rep).toContain('ignoré(s) (données de simulation ?) : SW-ORME');
  expect(rep).toContain('qu\'aucun switch ne voit : ORM-WIF-003');
  expect(rep).toContain('attribué à ORM-SWI-QUAI');
  const d = await page.evaluate(() => {
    const p = S.doc.pages[0], by = id => p.items.find(i => i.id === id), N = p.items.filter(i => i.kind === 'node');
    return { pages: S.doc.pages.map(x => x.name), links: p.items.filter(c => c.kind === 'conn' && c.label).map(c => [by(c.from.id).label, by(c.to.id).label, c.label]), labels: N.map(n => n.label),
      zones: S.doc.pages[1].items.filter(i => i.kind === 'zone').length, sw: S.doc.pages[1].items.filter(i => i.kind === 'node' && /^(ORM-SWI|PILE)/.test(i.label)).map(n => [n.label, (n.info || {}).ip || '', (n.info || {}).model]) };
  });
  expect(d.pages).toEqual(['Câblage physique', 'Réseaux et VLAN']);
  expect(d.links).toEqual(expect.arrayContaining([
    // la pile est un seul équipement, ses ports sont numérotés « membre/port »
    ['PILE-COEUR', 'ORM-SWI-ATELIER', '1/M7 ↔ 28'],
    ['ORM-SWI-ATELIER', 'ORM-SWI-QUAI', '27 ↔ 1/0/24'],
    ['FW-ORME', 'PILE-COEUR', 'X0 ↔ 1/1']]));
  expect(d.labels).toEqual(expect.arrayContaining(['ORM-WIF-001', 'ORM-WIF-002', 'ORM-PFW-004', 'ORM-PFW-021', '2 téléphones', 'ESX-ORM-01', 'NAS-ORM']));
  // le pare-feu n'est dessiné qu'une fois, un champ LLDP vide n'avale pas la ligne suivante, le port coupé ne donne rien
  expect(d.labels.filter(l => /sonicwall|^System|ancien poste/i.test(l))).toEqual([]);
  // « 1-1000 » autorisés sur un trunk ne créent pas mille zones ; la pile garde l'adresse de son membre actif
  expect(d.zones).toBeLessThan(8);
  expect(d.sw).toEqual(expect.arrayContaining([['PILE-COEUR', '10.60.99.10', 'MS390-24'], ['ORM-SWI-ATELIER', '10.60.99.12', 'MS125-24P']]));
});

test('SonicWall : ce que la matrice dit venir d\'Internet en vient vraiment, avec ses limites', async ({ localPage: page }) => {
  await go(page, [path.join(DIR, 'pare-feu-sonicwall.exp')], false);
  const F = await flows(page), of = n => F.filter(f => f[0] === n);
  // objet par adresse MAC d'une zone interne : la zone, pas Internet
  expect(of('Tablette vers administration')).toEqual([['Tablette vers administration', expect.stringContaining('Wi-Fi'), expect.stringContaining('Administration'), 'TCP 443', expect.stringContaining('limité à TABLETTE-ATELIER')]]);
  expect(of('Sauvegarde')).toEqual([['Sauvegarde', expect.stringContaining('LAN bureaux'), 'Internet', 'TCP 443', 'limité à PLAGE-POSTES (192.168.60.100-192.168.60.120), SAUVEGARDE-EXTERNE']]);
  // la règle ouverte à tous reste visible à côté de celle, plus large, limitée au prestataire
  expect(of('Maintenance ouverte')).toEqual([['Maintenance ouverte', 'Internet', 'AUTOMATE-01', 'TCP 8080', 'NAT TCP 198.51.100.77:8080 → 192.168.60.40:80']]);
  const pr = of('Prestataire');
  expect(pr.map(f => [f[2], f[3]])).toEqual([['AUTOMATE-01', 'TCP 2121, 8080'], ['SRV-CAM', 'TCP 8000-8005'], ['SRV-CAM', 'UDP 8000']]);
  expect(pr.every(f => f[4].startsWith('limité à PRESTA-MAINT (198.51.100.200)'))).toBe(true);
  expect(of('Cameras').map(f => f[3])).toEqual(['TCP 8000-8005', 'UDP 8000']);
  // objets vides (0.0.0.0) ou IPv6 : aucun flux inventé
  expect([...of('GMS'), ...of('IPv6 seul')]).toEqual([]);
  const d = await page.evaluate(() => { const N = page_().filter(i => i.kind === 'node'), fw = N.find(n => n.label === 'FW-ORME'); return { labels: N.map(n => n.label), ip: fw.info.ip, custom: fw.custom, all: JSON.stringify(S.doc) }; function page_() { return S.doc.pages.flatMap(p => p.items); } });
  // WAN en PPPoE : l'adresse en service, pas l'ancienne adresse fixe ; les adresses de la paire ne sont pas des serveurs
  expect(d.ip).toContain('198.51.100.77');
  expect(d.all).not.toContain('203.0.113.5');
  expect(d.all).not.toContain('SECRET-FICTIF');
  expect(d.labels.filter(l => /^HF /.test(l))).toEqual([]);
  expect(d.custom.find(c => c[0] === 'Haute disponibilité')[1]).toContain('192.168.60.253 (secours)');
  // réimporter les mêmes règles n'ajoute rien
  const again = await page.evaluate(t => { const n = S.doc.flows.length; CFGIMP.rulesInto([{ name: 'fw.exp', text: t }]); return S.doc.flows.length - n; }, fs.readFileSync(path.join(DIR, 'pare-feu-sonicwall.exp'), 'utf8'));
  expect(again).toBe(0);
});

test('Meraki : CSV à défaut du JSON, fichiers étrangers et abîmés refusés sans erreur', async ({ localPage: page }) => {
  const r = await page.evaluate(() => {
    const k = (name, text) => { const x = BULK.item({ name, text }); return [x.k, x.mk ? x.mk.t : x.why]; };
    const inv = '"name";"serial";"model";"mac";"lanIp";"firmware";"productType";"networkId"\n"SW-A";"QAAA-0001-AAAA";"MS125-24";"00:00:5e:10:00:01";"10.1.1.2";"f";"switch";"N"', ports = '"Switch";"Serie";"Port";"Description";"Actif";"Type";"VLAN";"Voix";"VLANautorises";"PoE";"Profil"\n"SW-A";"QAAA-0001-AAAA";"1";"\'=compta";"False";"access";"20";;"all";"True";""';
    const files = [['i.csv', inv], ['p.csv', ports]].map(([name, text]) => BULK.item({ name, text })), m = MERAKI.devs(files, []);
    const bad = ['[]', '{', 'null', '[null]', '[{"portId":null,"type":3}]', '[{"serial":5,"model":{}}]', '{"ports":{"1":null,"2":{"lldp":5}}}', '{"ports":{"1":{"lldp":{"chassisId":{},"systemName":[1]}}}}', '[{"switchPorts":[null]}]', '[{"id":1,"serials":[null]}]'];
    let thrown = 0;
    for (const t of bad) { try { const x = BULK.item({ name: 'Ports-QAAA-0001-AAAA.json', text: t }); if (x.mk) MERAKI.devs([x, ...files], []); } catch (e) { thrown++; } }
    return { doc: k('schema.json', '{"v":1,"pages":[]}'), other: k('x.json', '{"a":1}'), empty: k('Stacks.json', '\uFEFF[\n\n]'), inv: k('Inventaire.csv', inv), ports: k('Ports.csv', ports), dev: m.devs.map(d => [d.host, d.model, d.ifs.map(i => [i.name, i.desc, i.down, i.access || ''])]), notes: m.notes, thrown };
  });
  expect(r.doc[0]).toBe('skip');
  expect(r.other).toEqual(['skip', 'format non pris en charge']);
  expect(r.empty).toEqual(['skip', 'liste vide']);
  expect(r.inv).toEqual(['config', 'inv']);
  expect(r.ports).toEqual(['config', 'ports']);
  expect(r.dev).toEqual([['SW-A', 'MS125-24', [['Port 1', '=compta', true, '20'], ['Mgmt', '', false, '']]]]);
  expect(r.notes.join()).toContain('masque /24 supposé');
  expect(r.thrown).toBe(0);
});

test('dossier glissé : les sous-dossiers sont parcourus', async ({ localPage: page }) => {
  const n = await page.evaluate(async () => {
    const file = (name, text) => ({ isFile: true, name, file: ok => ok(new File([text], name)) }), dir = (name, kids) => ({ isDirectory: true, name, createReader: () => { let d = false; return { readEntries: ok => { const l = d ? [] : kids; d = true; ok(l); } }; } });
    const root = dir('Client', [dir('Meraki', [file('Inventaire.json', '[{"serial":"QAAA-0001-AAAA","model":"MS125-24","name":"SW-A"}]')]), file('collecte.ps1', 'x')]);
    await BULK.openDirs(BULK.dropDirs({ items: [{ webkitGetAsEntry: () => root }] }));
    return BULK.items.map(x => [x.name, x.k]);
  });
  expect(n).toEqual([['Meraki/Inventaire.json', 'config'], ['collecte.ps1', 'skip']]);
});

test('deux pare-feu : chaque port « Secondary » va au bon, les accès Internet ne se recouvrent pas', async ({ localPage: page }) => {
  // second site : même export, autres noms, adresses et MAC, et trois accès Internet
  const t = Buffer.from(fs.readFileSync(path.join(DIR, 'pare-feu-sonicwall.exp'), 'latin1').replace(/&+\s*$/, ''), 'base64').toString()
    .replace(/FW-ORME/g, 'FW-FRENE').replace(/00005E20/g, '00005E30').replace(/192\.168\.60\./g, '192.168.70.').replace(/10\.60\./g, '10.70.')
    .replace(/(interface_Zone_[23]|iface_zone_[23])=\w+/gi, '$1=WAN');
  const files = walk(DIR).map(f => ({ name: path.relative(DIR, f).replace(/\//g, '_'), mimeType: 'text/plain', buffer: fs.readFileSync(f) }));
  await go(page, [...files, { name: 'pare-feu-frene.exp', mimeType: 'text/plain', buffer: Buffer.from(Buffer.from(t).toString('base64') + '&&\n') }]);
  const d = await page.evaluate(() => {
    const at = n => S.doc.pages.find(p => p.name === n), over = at('Vue d\'ensemble').items, ph = S.doc.pages.find(p => /Câblage/.test(p.name)).items, by = id => ph.find(i => i.id === id) || {};
    return { pages: S.doc.pages.map(p => p.name), fw: over.filter(i => i.kind === 'node' && i.icon === 'firewall').map(n => n.label).sort(), wans: over.filter(i => i.kind === 'node' && /^(globe|ont|antenna)$/.test(i.icon)).map(n => n.x).sort((a, b) => a - b),
      links: ph.filter(c => c.kind === 'conn' && c.label).map(c => [by(c.from.id).label, by(c.to.id).label, c.label, c.desc || '']) };
  });
  // aucun réseau commun entre les deux : deux sites, une vue d'ensemble
  expect(d.pages[0]).toBe('Vue d\'ensemble');
  expect(d.fw).toEqual(['FW-FRENE', 'FW-ORME']);
  expect(d.links).toContainEqual(['FW-ORME', 'PILE-COEUR', 'X0 ↔ 1/1', expect.stringContaining('X0 (2e boîtier) ↔ 2/1')]);
  expect(d.wans.length).toBe(4);
  expect(Math.min(...d.wans.slice(1).map((x, i) => x - d.wans[i]))).toBeGreaterThanOrEqual(1.99);
});
