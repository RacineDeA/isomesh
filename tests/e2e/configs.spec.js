// Import de configurations d'équipements (Cisco IOS / NX-OS / ASA, FortiOS, pfSense, Junos, SonicOS, D-Link) :
// schéma dessiné d'un coup (équipements, VLAN, adresses, liaisons) et règles de filtrage reprises dans la matrice des flux.
// Configurations entièrement fictives : exemples/configs-fictives/ (elles contiennent de faux secrets qui ne doivent jamais apparaître dans le schéma).
const fs = require('fs');
const path = require('path');
const { test, expect, EX } = require('./fixtures');

const DIR = EX('configs-fictives');
const CFG = f => path.join(DIR, f);
const SIEGE = ['FW-01-fortigate.conf', 'SW-CORE-ios-xe.txt', 'SW-ETAGE1-ios.txt', 'SW-ETAGE2-dlink.cfg'];
const SECRETS = /SECRET|COMMUNAUTE|PASSWORD-DLINK|ENC SH2|\$9\$|\$6\$|\$2y\$|\$1\$/;

const choisir = async (page, files) => {
  await page.evaluate(() => { $('#toast').textContent = ''; });
  await page.evaluate(() => CMDX.import());
  await page.locator('[data-imp="config"]').click();
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-cfgf]').click()]);
  await fc.setFiles(files.map(CFG));
  await page.waitForFunction(() => /configurations/.test($('#toast').textContent));
};
const dump = page => page.evaluate(() => {
  const p = S.doc.pages[S.cur], by = id => p.items.find(i => i.id === id), nm = e => e.t === 'zone' || e.t === 'node' ? (by(e.id) || {}).label : e.t === 'net' ? e.v : e.t;
  return {
    toast: $('#toast').textContent,
    nodes: Object.fromEntries(p.items.filter(i => i.kind === 'node').map(n => [n.label, { icon: n.icon, info: n.info, x: n.x, y: n.y, sub: n.sub }])),
    zones: p.items.filter(i => i.kind === 'zone').map(z => ({ label: z.label, cidr: z.cidr, vlan: z.vlan })),
    conns: p.items.filter(i => i.kind === 'conn').map(c => ({ a: by(c.from.id).label, b: by(c.to.id).label, media: c.media, guess: !!c.guess, pa: c.pa || 0, pb: c.pb || 0, desc: c.desc || '' })),
    flows: (S.doc.flows || []).filter(f => f.via && by(f.via)).map(f => `${f.on === false ? '[off] ' : ''}${f.act} ${nm(f.src)} → ${nm(f.dst)} ${f.proto}${f.ports ? ' ' + f.ports : ''} via ${by(f.via).label}`),
    json: JSON.stringify(S.doc),
  };
});

test('siège : FortiGate + Cisco IOS-XE + Cisco IOS + D-Link, schéma complet et matrice des flux', async ({ localPage: page }) => {
  await page.evaluate(() => { S.doc.flows = []; });
  await choisir(page, SIEGE);
  const d = await dump(page);
  // la route 10.0.0.0/8 du FortiGate vers SW-CORE résume des réseaux déjà dessinés : pas de zone « réseau distant » en plus
  expect(d.toast).toBe('Import des configurations : 4 équipement(s), 5 réseau(x), 4 machine(s), 8 liaison(s), 13 flux (1 route(s) statique(s), 1 règle(s) NAT)');
  expect(d.json).not.toMatch(SECRETS);                                   // aucun mot de passe, clé ni communauté SNMP
  const N = d.nodes;
  expect(Object.fromEntries(Object.entries(N).map(([k, v]) => [k, v.icon]))).toEqual({
    'Internet': 'globe', 'FW-01': 'firewall', 'SW-CORE': 'switch', 'SW-ETAGE1': 'switch', 'SW-ETAGE2': 'switch',
    'IMP-ETAGE1': 'printer', 'SRV-AD01': 'server', 'SRV-FIC01': 'server', 'SRV-WEB01': 'server',
  });
  expect(N['FW-01'].info).toMatchObject({ hostname: 'FW-01', os: 'FortiOS 7.2.5', model: 'FortiGate 60F', role: 'Pare-feu', ports: 4 });
  expect(N['SW-CORE'].info).toMatchObject({ os: 'Cisco IOS 17.9', model: 'C9300-24T', vlan: '10, 20, 30, 99', ports: 17, sfp: 2, role: 'Switch de cœur (niveau 3)' });
  expect(N['SW-ETAGE2'].info).toMatchObject({ model: 'DGS-1210-28', ip: '10.0.99.12' });
  // étages : Internet, puis pare-feu, cœur, accès, et les réseaux en dessous
  const depth = n => N[n].x + N[n].y;
  expect(depth('Internet')).toBeLessThan(depth('FW-01'));
  expect(depth('FW-01')).toBeLessThan(depth('SW-CORE'));
  expect(depth('SW-CORE')).toBeLessThan(depth('SW-ETAGE1'));
  expect(depth('SW-ETAGE1')).toBeLessThan(depth('SRV-AD01'));

  expect(d.zones.sort((a, b) => a.cidr.localeCompare(b.cidr, 'en', { numeric: true }))).toEqual([
    { label: 'VLAN 10 — USERS', cidr: '10.0.10.0/24', vlan: '10' },
    { label: 'VLAN 20 — SERVEURS', cidr: '10.0.20.0/24', vlan: '20' },
    { label: 'VLAN 30 — VOIP', cidr: '10.0.30.0/24', vlan: '30' },
    { label: 'DMZ', cidr: '10.0.50.0/24', vlan: undefined },
    { label: 'VLAN 99 — MGMT', cidr: '10.0.99.0/24', vlan: '99' },
  ]);
  // liaisons : descriptions d'interfaces (ports des deux côtés), sous-réseau de transit, Internet, machines au port qui les nomme
  const C = d.conns, find = (a, b) => C.find(c => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  expect(C.length).toBe(8);
  expect(find('FW-01', 'SW-CORE')).toMatchObject({ pa: 2, pb: 17, guess: false, desc: 'FW-01 internal1 ↔ SW-CORE GigabitEthernet1/0/24' });
  expect(find('SW-CORE', 'SW-ETAGE1')).toMatchObject({ pa: 1, pb: 25, guess: false });
  expect(find('SW-CORE', 'SW-ETAGE2')).toMatchObject({ pa: 2, pb: 25, guess: false });
  expect(find('FW-01', 'Internet')).toMatchObject({ media: 'wan' });
  expect(find('SRV-AD01', 'SW-CORE')).toMatchObject({ guess: false, pb: 3 });
  expect(find('IMP-ETAGE1', 'SW-ETAGE2') || find('IMP-ETAGE1', 'SW-ETAGE1')).toMatchObject({ guess: true });
  expect(find('SRV-WEB01', 'FW-01')).toMatchObject({ guess: true });

  // règles du FortiGate et ACL appliquée sur le cœur → matrice des flux
  expect(d.flows).toEqual([
    'allow VLAN 10 — USERS → internet TCP 53, 80, 443 via FW-01',
    'allow VLAN 10 — USERS → internet UDP 53 via FW-01',
    'allow VLAN 20 — SERVEURS → internet TCP 53, 80, 443 via FW-01',
    'allow VLAN 20 — SERVEURS → internet UDP 53 via FW-01',
    'allow internet → SRV-WEB01 TCP 443 via FW-01',
    'allow SRV-WEB01 → SRV-AD01 TCP 636 via FW-01',
    '[off] allow VLAN 99 — MGMT → DMZ TCP 22 via FW-01',
    'deny DMZ → VLAN 10 — USERS IP via FW-01',
    'deny DMZ → VLAN 20 — SERVEURS IP via FW-01',
    'allow VLAN 10 — USERS → SRV-AD01 UDP 53 via SW-CORE',
    'allow VLAN 10 — USERS → SRV-FIC01 TCP 445 via SW-CORE',
    'deny VLAN 10 — USERS → VLAN 99 — MGMT IP via SW-CORE',
    'allow VLAN 10 — USERS → any IP via SW-CORE',
  ]);
  // la matrice s'ouvre sans erreur et voit les zones du schéma importé
  await page.evaluate(() => openInventory('flux'));
  await expect(page.locator('td[data-flc]').first()).toBeVisible();
});

test('autres constructeurs : pfSense, Cisco ASA + NX-OS, Junos, SonicWall', async ({ localPage: page }) => {
  const parse = f => page.evaluate(([t, n]) => {
    const d = CFGIMP.parse(t, n); return { fmt: d.fmt, host: d.host, kind: d.kind, ifs: d.ifs.filter(i => i.addrs.length).map(i => i.name + ' ' + i.addrs.map(a => a.ip + '/' + a.len).join(' ')), rules: d.rules.length, hosts: d.hosts.map(h => h.name) };
  }, [fs.readFileSync(CFG(f), 'utf8'), f]);
  expect(await parse('FW-AGENCE-pfsense.xml')).toEqual({ fmt: 'pfsense', host: 'FW-AGENCE', kind: 'firewall', ifs: ['igb1 10.1.0.254/24', 'igb1.20 10.1.20.254/24'], rules: 5, hosts: ['NAS-AGENCE', 'IMP-AGENCE'] });
  expect(await parse('SW-AGENCE-dgs1510.txt')).toMatchObject({ fmt: 'ios', host: 'SW-AGENCE', kind: 'switch', ifs: ['vlan1 10.1.0.2/24'] });
  expect(await parse('FW-DC-asa.txt')).toMatchObject({ fmt: 'asa', host: 'FW-DC', kind: 'firewall', rules: 3, hosts: ['SRV-APP01'] });
  expect(await parse('SW-DC-nxos.txt')).toMatchObject({ fmt: 'nxos', host: 'SW-DC', kind: 'switch', ifs: ['Vlan10 10.20.10.2/24', 'mgmt0 192.168.255.10/24'] });
  expect(await parse('FW-JUNIPER-srx.conf')).toMatchObject({ fmt: 'junos', host: 'FW-SRX', kind: 'firewall', ifs: ['ge-0/0/0 192.0.2.2/30', 'ge-0/0/1 10.30.1.1/24', 'ge-0/0/2 10.30.2.1/24'], rules: 2 });
  expect(await parse('FW-SONICWALL.txt')).toMatchObject({ fmt: 'sonicos', host: 'FW-TZ', kind: 'firewall', rules: 3 });
  // Junos au format « display set » : même résultat que le format à accolades
  const set = await page.evaluate(() => {
    const d = CFGIMP.parse(['set system host-name FW-SET', 'set interfaces ge-0/0/1 unit 0 family inet address 10.9.1.1/24', 'set security zones security-zone trust interfaces ge-0/0/1.0',
      'set security policies from-zone trust to-zone untrust policy web match source-address any', 'set security policies from-zone trust to-zone untrust policy web match destination-address any',
      'set security policies from-zone trust to-zone untrust policy web match application junos-https', 'set security policies from-zone trust to-zone untrust policy web then permit'].join('\n'), 'x');
    return { host: d.host, ip: d.ifs[0].addrs[0].ip, zone: d.ifs[0].zone, rule: d.rules[0] && d.rules[0].svc[0] };
  });
  expect(set).toEqual({ host: 'FW-SET', ip: '10.9.1.1', zone: 'trust', rule: { p: 'TCP', ports: ['443'] } });

  // agence : pfSense + switch D-Link, alias et réservations DHCP, interface en face citée dans la description
  await page.evaluate(() => { S.doc.flows = []; });
  await choisir(page, ['FW-AGENCE-pfsense.xml', 'SW-AGENCE-dgs1510.txt']);
  let d = await dump(page);
  expect(d.json).not.toMatch(SECRETS);
  expect(d.conns.find(c => c.a === 'SW-AGENCE' && c.b === 'FW-AGENCE')).toMatchObject({ pa: 6, pb: 2, desc: 'SW-AGENCE ethernet1/0/28 ↔ FW-AGENCE igb1' });
  expect(d.nodes['NAS-AGENCE']).toMatchObject({ icon: 'storage', info: { ip: '10.1.0.10' } });
  expect(d.flows).toEqual([
    'allow VLAN 1 — LAN → 10.0.20.0/24 TCP 445 via FW-AGENCE',
    'allow VLAN 1 — LAN → any IP via FW-AGENCE',
    'deny VLAN 20 — INVITES → VLAN 1 — LAN IP via FW-AGENCE',
    'allow VLAN 20 — INVITES → any TCP 80, 443 via FW-AGENCE',
    '[off] allow internet → NAS-AGENCE TCP 22 via FW-AGENCE',
  ]);
  // ASA + NX-OS : objets, groupes de services, noms, ACL appliquées aux interfaces
  await page.evaluate(() => { S.doc.flows = []; });
  await choisir(page, ['FW-DC-asa.txt', 'SW-DC-nxos.txt']);
  d = await dump(page);
  expect(d.json).not.toMatch(SECRETS);
  expect(d.flows).toEqual(['allow internet → SRV-WEB-DMZ TCP 80, 443 via FW-DC', 'allow SRV-WEB-DMZ → SRV-APP01 TCP 8443 via FW-DC', 'deny dmz → any IP via FW-DC']);
  expect(d.conns.find(c => c.a === 'SW-DC' && c.b === 'FW-DC')).toMatchObject({ pa: 1, pb: 2 });
  // SonicWall : zones, VLAN, groupes de services, règle désactivée
  await page.evaluate(() => { S.doc.flows = []; });
  await choisir(page, ['FW-SONICWALL.txt']);
  d = await dump(page);
  expect(d.json).not.toMatch(SECRETS);
  expect(d.nodes['FW-TZ'].info).toMatchObject({ ports: 3, sfp: 0 });
  expect(d.flows).toEqual([
    'allow internet → SRV-MAIL TCP 25 via FW-TZ',
    'allow LAN siege → SRV-MAIL TCP 25, 587 via FW-TZ',
    'allow VLAN 30 — Telephonie → SRV-MAIL TCP 25, 587 via FW-TZ',
    '[off] deny VLAN 30 — Telephonie → internet IP via FW-TZ',
  ]);
});

test('SonicWall : la sauvegarde .exp (base64 de clé=valeur) donne le même schéma que « show current-config », sans aucun secret', async ({ localPage: page }) => {
  const d0 = await page.evaluate(t => { const d = CFGIMP.parse(t, 'FW-SONICWALL-export.exp'); return { fmt: d.fmt, host: d.host, model: d.model, ifs: d.ifs.map(i => i.name + ' ' + i.zone + ' ' + i.addrs.map(a => a.ip + '/' + a.len).join(' ')), gw: d.gw, rules: d.rules.length, json: JSON.stringify(d) }; },
    fs.readFileSync(CFG('FW-SONICWALL-export.exp'), 'utf8'));
  expect(d0).toMatchObject({ fmt: 'sonicos', host: 'FW-TZ-EXP', model: 'SonicWall TZ 370', gw: ['203.0.113.49'], rules: 3,
    ifs: ['X0 LAN 10.40.0.1/24', 'X1 WAN 203.0.113.50/29', 'X2 DMZ 10.40.50.1/24', 'X0:V30 LAN 10.40.30.1/24', 'X5  '] });
  expect(d0.json).not.toMatch(SECRETS);
  // variantes vues sur de vrais exports : lignes de 76 caractères, « && » final, alphabet URL, en clair
  const variants = await page.evaluate(t => {
    const b = t.trim(), plain = atob(b);
    return [b.replace(/(.{76})/g, '$1\r\n') + '\r\n', b + '&&', b.replace(/\+/g, '-').replace(/\//g, '_'), plain].map(x => { const d = CFGIMP.parse(x, 'x.exp'); return d ? d.host + ' ' + d.rules.length : null; });
  }, fs.readFileSync(CFG('FW-SONICWALL-export.exp'), 'utf8'));
  expect(variants).toEqual(Array(4).fill('FW-TZ-EXP 3'));
  await page.evaluate(() => { S.doc.flows = []; });
  await choisir(page, ['FW-SONICWALL-export.exp']);
  const d = await dump(page);
  expect(d.json).not.toMatch(SECRETS);
  expect(d.flows).toEqual([
    'allow internet → SRV-MAIL TCP 25 via FW-TZ-EXP',
    'allow LAN siege → SRV-MAIL TCP 25, 587 via FW-TZ-EXP',
    'allow VLAN 30 — Telephonie → SRV-MAIL TCP 25, 587 via FW-TZ-EXP',
    '[off] deny VLAN 30 — Telephonie → internet IP via FW-TZ-EXP',
  ]);
});

test('règles de pare-feu ajoutées à la matrice d\'un schéma existant, sans doublon', async ({ localPage: page }) => {
  await choisir(page, SIEGE);
  await page.evaluate(() => { S.doc.flows = []; commit(); openInventory('flux'); });
  const importer = async () => {
    await page.evaluate(() => { $('#toast').textContent = ''; });
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-fla="cfg"]').click()]);
    await fc.setFiles([CFG('FW-01-fortigate.conf')]);
    await page.waitForFunction(() => /flux ajouté|déjà dans la matrice/.test($('#toast').textContent));
    return page.evaluate(() => $('#toast').textContent);
  };
  expect(await importer()).toBe('9 flux ajouté(s) depuis FW-01');
  const d = await dump(page);
  expect(d.flows[0]).toBe('allow VLAN 10 — USERS → internet TCP 53, 80, 443 via FW-01');   // rattaché aux zones et au pare-feu déjà dessinés
  expect(d.flows).toContain('allow SRV-WEB01 → SRV-AD01 TCP 636 via FW-01');
  await expect(page.locator('.fl-form, [data-fle]').first()).toBeVisible();                  // la liste des flux est réaffichée
  expect(await importer()).toBe('Ces règles sont déjà dans la matrice');
  expect(await page.evaluate(() => S.doc.flows.length)).toBe(9);
});

// groupes d'adresses et de services qui se citent tous entre eux : sans garde, le nombre de chemins explose et la page reste figée
test('FortiGate : des groupes qui se citent en boucle ne figent pas l\'import, chaque membre est repris une fois', async ({ localPage: page }) => {
  const N = 40, G = [...Array(N).keys()], ed = (n, l) => `    edit "${n}"\n        set ${l}\n    next`, bloc = (n, l) => `config ${n}\n${l.join('\n')}\nend`;
  const conf = ['#config-version=FGT60F-7.2.5-FW-build1517', 'config system global\n    set hostname "FW-BOUCLE"\nend',
    bloc('system interface', [ed('internal1', 'ip 10.0.2.1 255.255.255.0'), ed('wan1', 'ip 203.0.113.2 255.255.255.0')]),
    bloc('firewall address', G.map(i => ed('HOTE-' + i, `subnet 10.0.9.${i + 1} 255.255.255.255`))),
    bloc('firewall addrgrp', G.map(i => ed('GRP-' + i, `member "HOTE-${i}" ${G.map(j => `"GRP-${j}"`).join(' ')}`))),
    bloc('firewall service custom', G.map(i => ed('SVC-' + i, `tcp-portrange ${8000 + i}`))),
    bloc('firewall service group', G.map(i => ed('GSVC-' + i, `member "SVC-${i}" ${G.map(j => `"GSVC-${j}"`).join(' ')}`))),
    bloc('firewall policy', [ed('1', 'name "Boucle"\n        set srcintf "internal1"\n        set dstintf "wan1"\n        set action accept\n        set srcaddr "GRP-0"\n        set dstaddr "all"\n        set service "GSVC-0"')])].join('\n');
  const r = await page.evaluate(t => { S.doc.flows = []; const t0 = performance.now(), d = CFGIMP.parse(t); CFGIMP.run([{ name: 'FW-BOUCLE.conf', text: t }]);
    return { ms: performance.now() - t0, src: d.rules[0].src.map(x => x.cidr), ports: d.rules[0].svc.flatMap(x => x.ports), flux: S.doc.flows.length }; }, conf);
  expect(r.src).toEqual(G.map(i => `10.0.9.${i + 1}/32`));
  expect(r.ports).toEqual(G.map(i => String(8000 + i)));
  expect(r.flux).toBe(N);
  expect(r.ms).toBeLessThan(5000);
});

test('un fichier de configuration ouvert ou glissé seul est reconnu ; un texte quelconque ne l\'est pas', async ({ localPage: page }) => {
  await page.locator('#fAny').setInputFiles(CFG('SW-ETAGE1-ios.txt'));
  await page.waitForFunction(() => /configurations/.test($('#toast').textContent));
  // switch seul : sa passerelle par défaut (absente des fichiers) est ajoutée comme routeur déduit, relié par son port montant
  expect(await page.evaluate(() => page().items.filter(i => i.kind === 'node').map(n => n.label))).toEqual(['Passerelle 10.0.99.1', 'SW-ETAGE1']);
  expect(await page.evaluate(() => page().items.filter(i => i.kind === 'conn').map(c => [c.guess, c.pa]))).toEqual([[true, 25]]);
  expect(await page.evaluate(() => ['Internet -> FW -> LAN', 'hello\nworld', '<nmaprun></nmaprun>'].map(t => CFGIMP.detect(t)))).toEqual([null, null, null]);
});

test('serveur : l\'import depuis l\'accueil crée un schéma avec ses flux', async ({ openAs, srv }) => {
  const page = await openAs();
  await page.waitForFunction(() => HOME.isOpen());
  const files = SIEGE.map(f => ({ name: f, text: fs.readFileSync(CFG(f), 'utf8') }));
  await page.evaluate(files => CFGIMP.run(files), files);
  await page.waitForFunction(() => NET.diag && S.doc && !HOME.isOpen());
  const id = await page.evaluate(() => NET.diag);
  const r = await (await srv.admin.api.get('/api/diagrams/' + id)).json(), doc = r.doc || r;
  expect(doc.flows.length).toBe(13);
  expect(JSON.stringify(doc)).not.toMatch(SECRETS);
});

test('fichiers venus de Windows : UTF-16 (PowerShell « > »), copie PuTTY avec « --More-- », sauvegardes chiffrées expliquées', async ({ localPage: page }) => {
  const ios = fs.readFileSync(CFG('SW-ETAGE1-ios.txt'), 'utf8');
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cfg-'));
  const u16 = path.join(tmp, 'SW-ETAGE1-utf16.txt');
  fs.writeFileSync(u16, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(ios.replace(/\n/g, '\r\n'), 'utf16le')]));
  const putty = path.join(tmp, 'putty.log');
  fs.writeFileSync(putty, '=~=~=~=~=~=~=~=~=~=~=~= PuTTY log 2026.12.15 =~=~=~=~=~=~=~=~=~=~=~=\r\nSW-ETAGE1#show running-config\r\n' +
    ios.replace('interface GigabitEthernet0/25', ' --More-- \b\b\b\b\b\b\b\b\b\b          \b\b\b\b\b\b\b\b\b\binterface GigabitEthernet0/25').replace(/\n/g, '\r\n'));
  const chiffre = path.join(tmp, 'FW-chiffre.conf');
  fs.writeFileSync(chiffre, Buffer.concat([Buffer.from('#FGBK'), Buffer.from(Array.from({ length: 400 }, (_, i) => (i * 37) % 256))]));
  for (const f of [u16, putty]) {
    await page.evaluate(() => { S.doc.pages.push({ id: uid(), name: 'vide', items: [] }); goPage(S.doc.pages.length - 1); $('#toast').textContent = ''; });
    await page.locator('#fAny').setInputFiles(f);
    await page.waitForFunction(() => /configurations/.test($('#toast').textContent));
    const n = await page.evaluate(() => { const p = S.doc.pages[S.doc.pages.length - 1]; const sw = p.items.find(i => i.label === 'SW-ETAGE1'); return sw && { ip: sw.info.ip, desc: /Uplink SW-CORE/.test(sw.desc) }; });
    expect(n, f).toEqual({ ip: '10.0.99.11', desc: true });
  }
  await page.evaluate(() => { $('#toast').textContent = ''; });
  await page.locator('#fAny').setInputFiles(chiffre);
  await page.waitForFunction(() => /Aucune configuration/.test($('#toast').textContent));
  expect(await page.evaluate(() => $('#toast').textContent)).toMatch(/FW-chiffre\.conf : sauvegarde binaire ou chiffrée/);
  expect(await page.evaluate(() => [CFGIMP.why('sysname CORE\n#\ninterface Vlanif10'), CFGIMP.why('---- BEGIN config.xml ----\nabc')]))
    .toEqual(['format Huawei / H3C, pas encore pris en charge', 'sauvegarde pfSense chiffrée : refaites-la sans cocher « Encrypt this configuration file »']);
});

test('D-Link DGS-1210 : la sauvegarde config.bin de la page web (en clair ou compressée) donne le même switch ; une sauvegarde chiffrée est expliquée', async ({ localPage: page }) => {
  const ref = async files => { await choisir(page, files); return dump(page); };
  const txt = await ref(['SW-ETAGE2-dlink.cfg']);
  for (const f of ['SW-ETAGE2-dlink-web.bin', 'SW-ETAGE2-dlink-gzip.bin']) {
    const d = await ref([f]);
    expect(d.toast).toMatch(/^Import des configurations : 1 équipement/);
    expect(d.json).not.toMatch(SECRETS);
    expect(d.nodes['SW-ETAGE2']).toMatchObject({ icon: 'switch', info: txt.nodes['SW-ETAGE2'].info });
    expect(d.zones).toEqual(txt.zones);
  }
  // chiffré (octets pseudo-aléatoires) : refusé avec l'en-tête, sans rien d'autre du contenu
  const tmp = path.join(require('os').tmpdir(), 'config-chiffre.bin');
  let x = 12345; fs.writeFileSync(tmp, Buffer.from(Array.from({ length: 8192 }, () => (x = (x * 1103515245 + 12345) >>> 0) >>> 24)));
  await page.evaluate(() => { $('#toast').textContent = ''; });
  await page.locator('#fAny').setInputFiles(tmp);
  await page.waitForFunction(() => /Aucune configuration/.test($('#toast').textContent));
  expect(await page.evaluate(() => $('#toast').textContent)).toMatch(/config-chiffre\.bin : sauvegarde binaire ou chiffrée.*chiffrée ou compressée, en-tête [0-9a-f]{2}( [0-9a-f]{2}){7}\).*show config current_config/);
  // un fichier texte avec des retours arrière PuTTY n'est pas pris pour du binaire
  expect(await page.evaluate(() => CFGIMP.isBin(new TextEncoder().encode('show run\n' + ' --More-- \b\b\b\b\b\b\b\b\b\b'.repeat(50) + 'hostname X\n')))).toBe(false);
});

test('D-Link DGS-1210 : config.bin en valeurs SNMP (OID ⇥ type ⇥ valeur), deux copies, listes de ports binaires ; diagnostic masqué', async ({ localPage: page }) => {
  await choisir(page, ['SW-ATELIER-dgs1210-snmp.bin']);
  const d = await dump(page);
  expect(d.toast).toMatch(/^Import des configurations : 1 équipement/);
  expect(d.json).not.toMatch(SECRETS);
  expect(d.nodes['SW-ATELIER-1210']).toMatchObject({ icon: 'switch', info: { hostname: 'SW-ATELIER-1210', ip: '10.20.0.5', model: 'DGS-1210-26', os: 'D-Link 4.00.012' } });
  const bin = [...fs.readFileSync(CFG('SW-ATELIER-dgs1210-snmp.bin'))];
  const cli = await page.evaluate(async a => (await CFGIMP.unbin(new Uint8Array(a))).text, bin);
  expect(cli).toContain('config snmp system_name "SW-ATELIER-1210"');
  expect(cli).toContain('create vlan POSTES tag 20');
  expect(cli).toContain('config vlan vlanid 20 add untagged 2-23');
  expect(cli).toContain('config vlan vlanid 20 add tagged 1,26');
  expect(cli).toContain('config vlan vlanid 30 add tagged 5,7');          // octet 0x0a (saut de ligne) dans la liste de ports
  expect(cli).toContain('config ipif System ipaddress 10.20.0.5/255.255.255.0');
  expect(cli).toContain('create iproute default 10.20.0.254');
  expect(cli).toContain('config ports 1 description "Uplink FW-01 X2"');
  expect(cli).not.toMatch(/100M|SECRET/);
  // diagnostic : forme des données seulement
  const diag = await page.evaluate(a => CFGIMP.diag(new Uint8Array(a)), bin);
  expect(diag).toMatch(/flux zlib à l'octet 32/);
  expect(diag).toMatch(/VLAN 20 « AAAAAA » : non marqués 2,3/);
  expect(diag).not.toMatch(/ATELIER|10\.20|POSTES|Uplink|SECRET/);
});

test('D-Link DGS-1520 empilé (syntaxe standard, nom dans « snmp-server name », sans ligne hostname)', async ({ localPage: page }) => {
  await page.evaluate(() => { S.doc.pages.push({ id: uid(), name: 'vide', items: [] }); goPage(S.doc.pages.length - 1); });
  await choisir(page, ['SW-ATELIER-dgs1520.txt']);
  const d = await dump(page);
  expect(d.json).not.toMatch(SECRETS);
  expect(d.nodes['SW-ATELIER']).toMatchObject({ icon: 'switch', info: { hostname: 'SW-ATELIER', ip: '10.50.40.21', model: 'DGS-1520-28', os: 'D-Link 1.00.029', vlan: '40, 41, 200', ports: 9 } });
  expect(d.zones).toEqual([{ label: 'VLAN 40 — ADMIN', cidr: '10.50.40.0/24', vlan: '40' }, { label: 'VLAN 41 — ADMIN-WIFI', cidr: '', vlan: '41' }, { label: 'VLAN 200 — WIFI-PUBLIC', cidr: '', vlan: '200' }]); // VLAN sans IP : zone aussi
  expect(d.conns).toEqual([expect.objectContaining({ a: 'SW-ATELIER', b: 'Passerelle 10.50.40.1', guess: true, pa: 1 })]);
  expect(d.nodes['fr.pool.ntp.org']).toBeUndefined();          // « ip host » hors des réseaux de l'équipement : pas de machine
});

test('matrice des flux : import d\'un CSV de règles (colonnes françaises) et réimport de l\'export CSV de la matrice', async ({ localPage: page }) => {
  await choisir(page, SIEGE);
  await page.evaluate(() => { S.doc.flows = []; commit(); openInventory('flux'); });
  const csv = async (file) => {
    await page.evaluate(() => { $('#toast').textContent = ''; });
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-fla="csvin"]').click()]);
    await fc.setFiles([file]);
    await page.waitForFunction(() => /flux importé|déjà dans la matrice|Aucun flux/.test($('#toast').textContent));
    return page.evaluate(() => $('#toast').textContent);
  };
  expect(await csv(EX('flux-fictifs.csv'))).toBe('7 flux importé(s) depuis flux-fictifs.csv · ligne 9 : inconnu(e) « Comptabilité »');
  const d = await dump(page);
  expect(d.flows).toEqual([
    'allow VLAN 10 — USERS → internet TCP 80, 443 via FW-01',
    'allow VLAN 10 — USERS → SRV-AD01 TCP/UDP 53 via SW-CORE',
    'allow VLAN 10 — USERS → SRV-FIC01 TCP 445 via SW-CORE',
    'allow any → SRV-WEB01 TCP 443 via FW-01',
    '[off] deny internet → SW-ETAGE1 TCP 23 via FW-01',
    'deny DMZ → VLAN 10 — USERS IP via FW-01',
  ]);   // la supervision n'a pas de pare-feu : absente de ce résumé
  const f = await page.evaluate(() => S.doc.flows.map(f => [f.name, f.review, f.owner]));
  expect(f[0]).toEqual(['Postes vers Internet', '2027-06-30', 'Équipe réseau']);
  expect(f[3]).toEqual(['Publication du site', '2027-03-01', 'Communication']);
  expect(f.length).toBe(7);
  // réimport du même fichier : rien en double
  expect(await csv(EX('flux-fictifs.csv'))).toMatch(/^Ces flux sont déjà dans la matrice/);
  // l'export CSV de la matrice se réimporte tel quel sur un schéma vidé de ses flux
  const exp = await page.evaluate(() => new Promise(res => { const orig = window.download; window.download = (n, b) => { window.download = orig; b.text().then(res); }; FLOWS.csv(); }));
  expect(exp.split('\n')[0]).toMatch(/^﻿?name;source_zone;source_ip_range/);
  const tmp = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'flux-')), 'export.csv');
  fs.writeFileSync(tmp, exp);
  await page.evaluate(() => { S.doc.flows = []; commit(); FLOWS.st.view = 'list'; openInventory('flux'); });
  const t2 = await csv(tmp);
  const d2 = await dump(page);
  expect(t2).toBe('7 flux importé(s) depuis export.csv');
  expect(d2.flows).toEqual(d.flows);
  // un CSV de flux déposé par le bouton Importer va aussi dans la matrice, pas dans l'inventaire
  await page.evaluate(() => { S.doc.flows = []; commit(); closeModals(); $('#toast').textContent = ''; });
  await page.locator('#fAny').setInputFiles(EX('flux-fictifs.csv'));
  await page.waitForFunction(() => /flux importé/.test($('#toast').textContent));
  expect(await page.evaluate(() => S.doc.flows.length)).toBe(7);
  // en-têtes après une ligne « sep=; » d'Excel, un titre et une ligne vide : trouvés quand même
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'flux-'));
  const titre = path.join(dir, 'titre.csv');
  fs.writeFileSync(titre, 'sep=;\nMatrice des flux — siège;;;\n;;;\n' + fs.readFileSync(EX('flux-fictifs.csv'), 'utf8'));
  await page.evaluate(() => { S.doc.flows = []; commit(); openInventory('flux'); });
  expect(await csv(titre)).toBe('7 flux importé(s) depuis titre.csv · ligne 12 : inconnu(e) « Comptabilité »');
  // sans colonnes Source / Destination : le message cite les colonnes lues
  const autre = path.join(dir, 'autre.csv');
  fs.writeFileSync(autre, 'Origine;Cible;Port\nA;B;443\n');
  await page.evaluate(() => { $('#toast').textContent = ''; });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-fla="csvin"]').click()]);
  await fc.setFiles([autre]);
  await page.waitForFunction(() => /introuvables/.test($('#toast').textContent));
  expect(await page.evaluate(() => $('#toast').textContent)).toContain('colonnes lues : Origine, Cible, Port');
});

test('le réseau d\'administration (MGMT) entoure les switchs et leur passerelle au lieu d\'être une zone vide à part', async ({ localPage: page }) => {
  const rd = f => ({ name: f, text: fs.readFileSync(EX('configs-fictives/' + f), 'utf8') });
  const zs = files => page.evaluate(f => { closeModals(); CFGIMP.run(f); const pg = page(); return Object.fromEntries(pg.items.filter(i => i.kind === 'zone').map(z => [z.label, pg.items.filter(i => i.kind === 'node' && inZone(i, z)).map(n => n.label).sort()])); }, files);
  // un switch seul (adresse de gestion dans le VLAN 40 « ADMIN ») : lui et sa passerelle déduite sont dans la zone
  expect((await zs([rd('SW-ATELIER-dgs1520.txt')]))['VLAN 40 — ADMIN']).toEqual(['Passerelle 10.50.40.1', 'SW-ATELIER']);
  // le siège : la zone MGMT entoure les trois switchs, les autres zones gardent leurs machines et ne la chevauchent pas
  const s = await zs(['FW-01-fortigate.conf', 'SW-CORE-ios-xe.txt', 'SW-ETAGE1-ios.txt', 'SW-ETAGE2-dlink.cfg'].map(rd));
  expect(s['VLAN 99 — MGMT']).toEqual(['SW-CORE', 'SW-ETAGE1', 'SW-ETAGE2']);
  expect(s['VLAN 20 — SERVEURS']).toEqual(['SRV-AD01', 'SRV-FIC01']);
  expect(await page.evaluate(() => { const z = page().items.filter(i => i.kind === 'zone'), m = z.find(x => /MGMT/.test(x.label));
    return z.filter(x => x !== m).some(x => x.x < m.x + m.w && m.x < x.x + x.w && x.y < m.y + m.h && m.y < x.y + x.h); })).toBe(false);
});

test('les VLAN déclarés sans adresse IP (Wi-Fi, invités) ont aussi leur zone', async ({ localPage: page }) => {
  const f = { name: 'SW-WIFI-dgs1520.txt', text: fs.readFileSync(EX('configs-fictives/SW-WIFI-dgs1520.txt'), 'utf8') };
  const z = await page.evaluate(x => { closeModals(); CFGIMP.run([x]); const pg = page(); return pg.items.filter(i => i.kind === 'zone').map(zz => [zz.label, String(zz.vlan || ''), pg.items.filter(i => i.kind === 'node' && inZone(i, zz)).map(n => n.label).sort()]); }, f);
  expect(z).toEqual([
    ['VLAN 40 — ADMIN', '40', ['Passerelle 10.50.40.1', 'SW-WIFI-04']],
    ['VLAN 30 — ADMIN-WIFI', '30', []],
    ['VLAN 60 — WIFI-STAFF', '60', []],
    ['VLAN 65 — WIFI-GUEST', '65', []]]);
});

test('inventaire CSV (AD + DHCP) importé sur le schéma des configurations : une zone par réseau sans zone, switchs jamais « disparus »', async ({ localPage: page }) => {
  let csv = 'Nom;Type;Hostname;IP;MAC;OS\n';
  for (let i = 1; i <= 12; i++) csv += `PC-${i};Poste;pc-${i}.lab.local;10.50.150.${10 + i};F0:1F:AF:AA:01:${String(i).padStart(2, '0')};Windows 11\n`;
  for (let i = 1; i <= 3; i++) csv += `SRV-${i};Serveur;srv-${i}.lab.local;10.50.20.${10 + i};;Windows Server 2022\n`;
  csv += 'PC-ADMIN;Poste;;10.50.40.50;;Windows 11\n';
  const f = { name: 'SW-WIFI-dgs1520.txt', text: fs.readFileSync(EX('configs-fictives/SW-WIFI-dgs1520.txt'), 'utf8') };
  // un copieur à adresse fixe (repris d'un objet du pare-feu) n'est ni dans l'AD ni dans le DHCP
  await page.evaluate(([x, c]) => { closeModals(); CFGIMP.run([x]); page().items.push(mkNode('printer', -80, -80, { label: 'COPIEUR', info: { ip: '10.50.150.200' } })); importCSV(c, 'dhcp.csv', true); }, [f, csv]);
  await expect(page.locator('#cmpPanel .chip.del')).toContainText('−1'); // le switch et sa passerelle (même réseau que PC-ADMIN) ne sont pas « disparus »
  expect(await page.locator('#cmpPanel .cmp-row.del input[type=checkbox]').evaluateAll(l => l.map(c => c.checked))).toEqual([false]); // proposé, mais décoché
  await page.locator('#cmpPanel [data-cmpok]').click();
  const z = await page.evaluate(() => { const pg = page(); return Object.fromEntries(pg.items.filter(i => i.kind === 'zone').map(zz => [zz.label, pg.items.filter(i => i.kind === 'node' && inZone(i, zz)).length])); });
  expect(z['Réseau 10.50.150.0/24']).toBe(12);
  expect(z['Réseau 10.50.20.0/24']).toBe(3);
  expect(z['VLAN 40 — ADMIN']).toBe(3);
  expect(await page.evaluate(() => page().items.filter(i => i.kind === 'node' && i.info && i.info.status === 'down').length)).toBe(0);
});

test('beaucoup de machines dans une zone (CSV puis table MAC) : la zone s\'élargit au lieu de devenir une longue bande', async ({ localPage: page }) => {
  await page.evaluate(() => { S.doc.pages.push({ id: uid(), name: 'vide', items: [] }); goPage(S.doc.pages.length - 1); });
  let csv = 'Nom;Type;Hostname;IP;OS\n';
  for (let i = 1; i <= 80; i++) csv += `PC-${i};Poste;pc-${i}.lab.local;10.50.150.${10 + i};Windows 11\n`;
  const f = { name: 'SW-WIFI-dgs1520.txt', text: fs.readFileSync(EX('configs-fictives/SW-WIFI-dgs1520.txt'), 'utf8') };
  await page.evaluate(([x, c]) => { closeModals(); CFGIMP.run([x]); page().items.push(mkZone(0, 40, 13, 6, { label: 'Postes', cidr: '10.50.150.0/24' })); page().items.push(mkNode('server', 20, 42, { label: 'A-DROITE' })); importCSV(c, 'ad.csv', true); }, [f, csv]);
  await page.locator('#cmpPanel [data-cmpok]').click();
  const r = await page.evaluate(() => { const z = page().items.find(i => i.kind === 'zone' && i.label === 'Postes'), n = page().items.filter(i => i.kind === 'node' && inZone(i, z)); const d = page().items.find(i => i.label === 'A-DROITE');
    return { w: z.w, h: z.h, n: n.length, right: d.x >= z.x + z.w }; });
  expect(r.n).toBe(80);
  expect(r.h / r.w).toBeLessThan(2);      // avant : 13 de large, plus de 60 de haut
  expect(r.right).toBe(true);             // ce qui était à droite de la zone reste à sa droite
});

// ---- routes statiques et NAT ----
test('routes statiques et NAT : réseaux distants dessinés derrière leur passerelle, NAT dans la fiche et la matrice (Cisco IOS, FortiGate)', async ({ localPage: page }) => {
  await page.evaluate(() => { S.doc.flows = []; });
  await choisir(page, ['RT-AGENCE-ios.txt']);
  let d = await dump(page);
  expect(d.toast).toBe('Import des configurations : 1 équipement(s), 3 réseau(x), 3 machine(s), 7 liaison(s), 2 flux (2 route(s) statique(s), 3 règle(s) NAT)');
  expect(d.json).not.toMatch(SECRETS);
  expect(d.zones.map(z => z.label + ' ' + z.cidr).sort()).toEqual(['ENTREPOT (distant) 10.31.0.0/16', 'LAN agence 10.30.0.0/24', 'SITE-PARTENAIRE (distant) 172.16.50.0/24']);
  expect(d.nodes['ENTREPOT']).toMatchObject({ icon: 'cloud', sub: '10.31.0.0/16' });
  expect(d.nodes['Routeur 10.30.0.250']).toMatchObject({ icon: 'router', sub: 'déduit' });
  let C = d.conns, find = (a, b) => C.find(c => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  expect(find('RT-AGENCE', 'Routeur 10.30.0.250')).toMatchObject({ guess: true, media: 'ethernet' });   // passerelle de la route, absente des fichiers
  expect(find('Routeur 10.30.0.250', 'ENTREPOT')).toMatchObject({ guess: true });
  expect(find('RT-AGENCE', 'SITE-PARTENAIRE')).toMatchObject({ media: 'vpn' });                        // route vers l'interface Tunnel1
  expect(find('NAS-ENTREPOT', 'ENTREPOT')).toBeTruthy();                                              // « ip host » du réseau distant, rangé dans sa zone
  expect(C.some(c => /192\.0\.2\.128/.test(c.a + c.b))).toBe(false);                                   // route vers Null0 ignorée
  const rt = await page.evaluate(() => page().items.find(i => i.label === 'RT-AGENCE'));
  expect(rt.desc).toContain('Routes statiques :\n10.31.0.0/16 via 10.30.0.250 « ENTREPOT »\n172.16.50.0/24 (Tunnel1) « SITE-PARTENAIRE »');
  expect(rt.desc).toContain('NAT :\nSortant · sources 10.30.0.0/24 → adresse de l\'interface (sortie GigabitEthernet0/0/0)\nRedirection · TCP 203.0.113.34:443 → 10.30.0.10:443 (sur GigabitEthernet0/0/0)\nStatique · 203.0.113.35 → 10.30.0.20 (1:1)');
  expect(rt.custom).toEqual(expect.arrayContaining([['Routes statiques', '2'], ['NAT', '2 redirection(s) / 1:1, 1 sortant(s)']]));
  // routeur sans règle de filtrage : chaque redirection ouvre un accès depuis Internet, à vérifier
  expect(d.flows).toEqual(['allow internet → SRV-WEB-AG TCP 443 via RT-AGENCE', 'allow internet → 10.30.0.20 IP via RT-AGENCE']);
  expect(await page.evaluate(() => S.doc.flows.map(f => f.why))).toEqual([
    'NAT TCP 203.0.113.34:443 → 10.30.0.10:443 (sur GigabitEthernet0/0/0) — aucune règle de filtrage lue sur cet équipement : à vérifier',
    'NAT 203.0.113.35 → 10.30.0.20 (1:1) — aucune règle de filtrage lue sur cet équipement : à vérifier']);

  await page.evaluate(() => { S.doc.flows = []; });
  await choisir(page, ['FW-NAT-fortigate.conf']);
  d = await dump(page);
  expect(d.json).not.toMatch(SECRETS);
  expect(d.zones.map(z => z.label + ' ' + z.cidr).sort()).toEqual(['DMZ 10.41.0.0/24', 'LAN 10.40.0.0/24', 'Laboratoire (derriere le routeur 10.40.0.254) (distant) 10.60.0.0/16', 'Site de Paris (distant) 192.168.200.0/24']);
  C = d.conns;
  expect(find('FW-NAT', 'Site de Paris')).toMatchObject({ media: 'vpn' });                              // interface de type tunnel (IPsec)
  expect(find('Routeur 10.40.0.254', 'Laboratoire (derriere le routeur 10.40.0.254)')).toBeTruthy();   // route vers un objet d'adresse
  // IP virtuelles : la règle qui vise la VIP vise le serveur interne, la traduction est dans la justification
  expect(d.flows).toEqual(['allow internet → SRV-WEB-DMZ TCP 443 via FW-NAT', 'allow internet → VIP-MAIL TCP 25 via FW-NAT', 'allow LAN → internet IP via FW-NAT']);
  expect(await page.evaluate(() => S.doc.flows.map(f => f.why))).toEqual(['NAT TCP 203.0.113.51:443 → 10.41.0.10:8443 (sur wan)', 'NAT 203.0.113.52 → 10.41.0.20 (1:1) (sur wan)', '']);
  const fw = await page.evaluate(() => page().items.find(i => i.label === 'FW-NAT').desc);
  expect(fw).toContain('Sortant · sources LAN-NET → 203.0.113.53 (sortie wan)');
});

const ASA = `ASA Version 9.18(3)
hostname FW-ASA
interface GigabitEthernet0/0
 nameif outside
 security-level 0
 ip address 198.51.100.2 255.255.255.248
interface GigabitEthernet0/1
 nameif inside
 security-level 100
 ip address 10.70.0.1 255.255.255.0
object network SRV-WEB
 host 10.70.0.10
object network LAN-NET
 subnet 10.70.0.0 255.255.255.0
object network PUB-WEB
 host 198.51.100.3
object network SRV-WEB
 nat (inside,outside) static PUB-WEB service tcp https https
object network LAN-NET
 nat (inside,outside) dynamic interface
access-list OUTSIDE-IN extended permit tcp any object SRV-WEB eq https
access-group OUTSIDE-IN in interface outside
route outside 0.0.0.0 0.0.0.0 198.51.100.1 1
route inside 10.80.0.0 255.255.0.0 10.70.0.254 1
`;
const PF = `<?xml version="1.0"?><pfsense><system><hostname>FW-PF</hostname></system>
<interfaces><wan><enable/><if>igb0</if><descr>WAN</descr><ipaddr>192.0.2.10</ipaddr><subnet>28</subnet></wan><lan><enable/><if>igb1</if><descr>LAN</descr><ipaddr>10.90.0.1</ipaddr><subnet>24</subnet></lan></interfaces>
<gateways><gateway_item><interface>wan</interface><gateway>192.0.2.1</gateway><name>WAN_GW</name></gateway_item><gateway_item><interface>lan</interface><gateway>10.90.0.253</gateway><name>GW_ATELIER</name></gateway_item></gateways>
<staticroutes><route><network>10.91.0.0/16</network><gateway>GW_ATELIER</gateway><descr>Atelier</descr></route></staticroutes>
<nat><outbound><mode>hybrid</mode></outbound><rule><interface>wan</interface><protocol>tcp</protocol><target>10.90.0.20</target><local-port>3389</local-port><destination><network>wanip</network><port>33890</port></destination><descr>RDP serveur</descr></rule>
<onetoone><external>192.0.2.11</external><interface>wan</interface><source><address>10.90.0.30</address></source><descr>Caméras</descr></onetoone></nat>
<filter><rule><type>pass</type><interface>wan</interface><protocol>tcp</protocol><source><any/></source><destination><address>10.90.0.20</address><port>3389</port></destination><descr>NAT RDP serveur</descr></rule></filter>
</pfsense>`;
const JUN = [
 'set system host-name FW-SRX', 'set interfaces ge-0/0/0 unit 0 family inet address 192.0.2.40/29', 'set interfaces ge-0/0/1 unit 0 family inet address 10.95.0.1/24',
 'set security zones security-zone untrust interfaces ge-0/0/0.0', 'set security zones security-zone trust interfaces ge-0/0/1.0',
 'set routing-options static route 0.0.0.0/0 next-hop 192.0.2.41', 'set routing-options static route 10.96.0.0/16 next-hop 10.95.0.254', 'set routing-options static route 172.20.0.0/16 next-hop st0.1',
 'set security nat source rule-set SORTIE from zone trust', 'set security nat source rule-set SORTIE to zone untrust', 'set security nat source rule-set SORTIE rule R1 match source-address 10.95.0.0/24', 'set security nat source rule-set SORTIE rule R1 then source-nat interface',
 'set security nat destination pool P-WEB address 10.95.0.10/32 port 8080', 'set security nat destination rule-set ENTREE from zone untrust', 'set security nat destination rule-set ENTREE rule WEB match destination-address 192.0.2.42/32',
 'set security nat destination rule-set ENTREE rule WEB match destination-port 80', 'set security nat destination rule-set ENTREE rule WEB then destination-nat pool P-WEB',
 'set security nat static rule-set S1 from zone untrust', 'set security nat static rule-set S1 rule CAM match destination-address 192.0.2.43/32', 'set security nat static rule-set S1 rule CAM then static-nat prefix 10.95.0.30/32',
 'set security address-book global address SRV-WEB 10.95.0.10/32',
 'set security policies from-zone untrust to-zone trust policy WEB match source-address any', 'set security policies from-zone untrust to-zone trust policy WEB match destination-address SRV-WEB',
 'set security policies from-zone untrust to-zone trust policy WEB match application junos-http', 'set security policies from-zone untrust to-zone trust policy WEB then permit'].join('\n');
const SW = `firewall-name FW-SONIC
interface X0
    ip-assignment LAN static
        ip 10.97.0.1
        netmask 255.255.255.0
    exit
exit
interface X1
    ip-assignment WAN static
        ip 203.0.113.70
        netmask 255.255.255.248
        gateway 203.0.113.65
    exit
exit
address-object ipv4 "SRV-WEB" host 10.97.0.10 zone LAN
address-object ipv4 "NET-ENTREPOT" network 10.98.0.0 255.255.0.0 zone LAN
access-rule ipv4 from WAN to LAN action allow source address any service name HTTPS destination address name "X1 IP"
nat-policy inbound X1 outbound any source any translated-source original destination name "X1 IP" translated-destination name "SRV-WEB" service name HTTPS translated-service original
nat-policy inbound X0 outbound X1 source any translated-source name "X1 IP" destination any translated-destination original service any translated-service original
routing
    policy ipv4 interface X0 metric 1 source any destination name "NET-ENTREPOT" service any gateway host 10.97.0.254 comment "Entrepot"
exit
`;
const DL = `#  DGS-1210-28 Gigabit Ethernet Switch Configuration
config snmp system_name SW-DL
create vlan v10 tag 10
create ipif System ipaddress 10.99.0.2/255.255.255.0 vlan default
create iproute default 10.99.0.1 1
create iproute 10.100.0.0/255.255.0.0 10.99.0.250 1 primary
`;
test('routes statiques et NAT des autres formats : ASA, pfSense, Junos, SonicWall (console et .exp), D-Link, NX-OS', async ({ localPage: page }) => {
  const one = (t, n) => page.evaluate(([t, n]) => { const d = CFGIMP.parse(t, n); return { fmt: d.fmt, routes: d.routes.map(r => [r.cidr, r.gw, r.ifn, r.desc].join(' | ')), nat: d.nat.map(x => x.type + ' ' + CFGIMP.natTxt(x)) }; }, [t, n]);
  expect(await one(ASA, 'asa.txt')).toEqual({ fmt: 'asa', routes: ['10.80.0.0/16 | 10.70.0.254 | GigabitEthernet0/1 | '],
    nat: ['dnat TCP 198.51.100.3:443 → 10.70.0.10:443 (sur outside)', 'snat sources 10.70.0.0/24 → adresse de l\'interface (sortie outside)'] });
  expect(await one(PF, 'pf.xml')).toEqual({ fmt: 'pfsense', routes: ['10.91.0.0/16 | 10.90.0.253 | igb1 | Atelier'],
    nat: ['dnat TCP 192.0.2.10:33890 → 10.90.0.20:3389 (sur WAN)', 'static 192.0.2.11 → 10.90.0.30 (1:1) (sur WAN)', 'snat sources réseaux internes → adresse de l\'interface (sortie WAN)'] });
  expect(await one(JUN, 'srx.set')).toEqual({ fmt: 'junos', routes: ['10.96.0.0/16 | 10.95.0.254 |  | ', '172.20.0.0/16 |  | st0.1 | '],
    nat: ['snat sources 10.95.0.0/24 → adresse de l\'interface (sortie untrust)', 'dnat TCP 192.0.2.42:80 → 10.95.0.10:8080 (sur untrust)', 'static 192.0.2.43 → 10.95.0.30 (1:1) (sur untrust)'] });
  expect(await one(SW, 'sonic.txt')).toEqual({ fmt: 'sonicos', routes: ['10.98.0.0/16 | 10.97.0.254 | X0 | Entrepot'],
    nat: ['dnat TCP 203.0.113.70:443 → 10.97.0.10:443 (sur X1)', 'snat sources toutes → 203.0.113.70 (sortie X1)'] });
  expect(await one(DL, 'dl.cfg')).toEqual({ fmt: 'dlink', routes: ['10.100.0.0/16 | 10.99.0.250 |  | '], nat: [] });
  expect((await one('hostname SW-NX\nfeature interface-vlan\ninterface Vlan10\n  ip address 10.20.10.2/24\nip route 0.0.0.0/0 10.20.10.1\nip route 10.21.0.0/16 Vlan10 10.20.10.254 name LAB\n', 'nx.txt')).routes).toEqual(['10.21.0.0/16 | 10.20.10.254 | Vlan10 | LAB']);
  // .exp SonicWall : politiques NAT (natPolicy…_N, interfaces par numéro) et de routage (pbrObj…_N)
  const exp = ['iface_name_0=X0', 'interface_Zone_0=LAN', 'iface_lan_ip_0=10.97.0.1', 'iface_lan_mask_0=255.255.255.0', 'iface_name_1=X1', 'interface_Zone_1=WAN', 'iface_static_ip_1=203.0.113.70', 'iface_static_mask_1=255.255.255.248',
    'addrObjId_0=SRV-WEB', 'addrObjType_0=1', 'addrObjIp1_0=10.97.0.10', 'addrObjZone_0=LAN', 'addrObjId_1=X1 IP', 'addrObjType_1=1', 'addrObjIp1_1=203.0.113.70', 'addrObjId_2=NET-ENTREPOT', 'addrObjType_2=4', 'addrObjIp1_2=10.98.0.0', 'addrObjIp2_2=255.255.0.0',
    'svcObjId_0=HTTPS', 'svcObjType_0=1', 'svcObjIpType_0=6', 'svcObjPort1_0=443', 'svcObjPort2_0=443',
    'natPolicyOrigSrc_0=', 'natPolicyOrigDst_0=X1 IP', 'natPolicyOrigSvc_0=HTTPS', 'natPolicyTransSrc_0=', 'natPolicyTransDst_0=SRV-WEB', 'natPolicyTransSvc_0=', 'natPolicySrcIface_0=1', 'natPolicyDstIface_0=-1', 'natPolicyEnabled_0=1', 'natPolicyComment_0=Publication web',
    'natPolicyOrigSrc_1=', 'natPolicyOrigDst_1=', 'natPolicyOrigSvc_1=', 'natPolicyTransSrc_1=X1 IP', 'natPolicyTransDst_1=', 'natPolicyTransSvc_1=', 'natPolicySrcIface_1=0', 'natPolicyDstIface_1=1', 'natPolicyEnabled_1=1', 'natPolicyComment_1=Auto-added outbound NAT Policy for X1 WAN',
    'natPolicyOrigSrc_2=', 'natPolicyOrigDst_2=X1 IP', 'natPolicyOrigSvc_2=', 'natPolicyTransSrc_2=', 'natPolicyTransDst_2=', 'natPolicyTransSvc_2=', 'natPolicySrcIface_2=0', 'natPolicyDstIface_2=-1', 'natPolicyEnabled_2=1',
    'pbrObjDst_0=NET-ENTREPOT', 'pbrObjGw_0=10.97.0.254', 'pbrObjIface_0=0', 'pbrObjComment_0=Entrepot'].map(x => x.replace(/ /g, '+')).join('&');
  expect(await one(exp, 'fw.exp')).toEqual({ fmt: 'sonicos', routes: ['10.98.0.0/16 | 10.97.0.254 | X0 | Entrepot'],
    nat: ['dnat TCP 203.0.113.70:443 → 10.97.0.10:443 (sur X1)', 'snat sources toutes → 203.0.113.70 (sortie X1)'] });
  // matrice : la règle SonicWall qui vise « X1 IP » vise le serveur publié
  await page.evaluate(() => { S.doc.flows = []; });
  await page.evaluate(t => CFGIMP.run([{ name: 'sonic.txt', text: t }]), SW);
  expect(await page.evaluate(() => S.doc.flows.map(f => (page().items.find(i => i.id === f.dst.id) || {}).label + ' ' + f.ports + ' | ' + f.why))).toEqual(['SRV-WEB 443 | NAT TCP 203.0.113.70:443 → 10.97.0.10:443 (sur X1)']);
});
