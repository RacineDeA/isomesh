// Import des configurations HPE Aruba : ArubaOS-Switch / ProCurve et AOS-CX.
// Fichiers fictifs (exemples/dossier-aruba-fictif), écrits d'après la documentation HPE : non validés sur un équipement réel.
const fs = require('fs');
const { test, expect, EX } = require('./fixtures');

const DIR = 'dossier-aruba-fictif/', NAMES = ['SW-COEUR-A.txt', 'SW-COEUR-B.txt', 'SW-ETAGE1.cfg', 'SW-ATELIER.cfg'];
const read = f => fs.readFileSync(EX(f), 'utf8');
const parse = (page, text, name = 'x.cfg') => page.evaluate(([t, n]) => {
  const d = CFGIMP.parse(t, n); if (!d) return null;
  const I = Object.fromEntries(d.ifs.map(i => [i.name, { desc: i.desc, ip: i.addrs.map(a => a.ip + '/' + a.len), vips: i.vips || [], vlan: i.vlan, access: i.access, native: i.native || '', trunk: i.trunk, po: i.poN || '', down: i.down, phys: i.phys, fibre: i.fibre }]));
  return { fmt: d.fmt, vendor: d.vendor, kind: d.kind, l3: d.l3, host: d.host, os: d.os, model: d.model, gw: d.gw, vlans: d.vlans, hosts: d.hosts, routes: d.routes, pools: d.pools, macs: d.macs || [], peer: d.peer || '', loc: d.loc,
    rules: d.rules.map(r => [r.act, r.from.join(), r.src.map(x => x.any ? 'any' : x.cidr || x.unknown).join(), r.dst.map(x => x.any ? 'any' : x.cidr || x.unknown).join(), r.svc.map(x => x.p + ' ' + x.ports.join()).join().trim()].join(' ')), I };
}, [text, name]);
const SECRETS = /SECRET|COMMUNAUTE|ciphertext/;

test('ArubaOS-Switch : pile, agrégat Trk1, VLAN et ports', async ({ localPage: page }) => {
  const d = await parse(page, read(DIR + 'SW-ETAGE1.cfg'));
  expect(d).toMatchObject({ fmt: 'aoss', vendor: 'HPE Aruba', kind: 'switch', l3: false, host: 'SW-ETAGE1', os: 'ArubaOS-Switch WC.16.11.0012', model: 'JL321A ×2', loc: 'Etage 1', gw: ['10.50.99.1'], macs: ['00005e005301', '00005e005302'] });
  expect(d.vlans).toMatchObject({ 10: 'Bureautique 1er', 30: 'TELEPHONIE', 40: 'WIFI-INVITES', 99: 'ADMIN' });
  expect(Object.values(d.I).filter(i => i.phys)).toHaveLength(104);
  expect(d.I['Port 1/1']).toMatchObject({ desc: 'Accueil', access: '10', trunk: ['30'], fibre: false });
  expect(d.I['Port 2/48']).toMatchObject({ down: true, access: '1' });
  expect(d.I['Port 1/49']).toMatchObject({ po: 'Trk1', fibre: true });
  expect(d.I.Trk1).toMatchObject({ desc: 'Vers SW-COEUR-A 1/1/25', access: '1', trunk: ['10', '30', '40', '99'], phys: false });
  expect(d.I.Vlan99.ip).toEqual(['10.50.99.11/24']);
});

test('ProCurve qui route : ports à lettre, VRRP, ACL, routes et DHCP', async ({ localPage: page }) => {
  const d = await parse(page, read('configs-fictives/SW-DEPOT-procurve.cfg'));
  // avec « ip routing », la passerelle est la route par défaut, pas « ip default-gateway » ; blackhole n'est pas un réseau distant
  expect(d).toMatchObject({ fmt: 'aoss', l3: true, model: 'J8693A', gw: ['10.60.20.254'] });
  expect(d.routes.map(r => r.cidr + ' ' + r.gw)).toEqual(['10.70.0.0/16 10.60.20.253']);
  expect(d.I['Port A1']).toMatchObject({ desc: 'SRV-DEPOT', phys: true });
  expect(d.I.Vlan10).toMatchObject({ ip: ['10.60.10.2/24'], vips: ['10.60.10.1'] });
  expect(d.rules).toEqual(['allow Vlan10 10.60.10.0/24 10.60.20.5/32 TCP 443', 'deny Vlan10 any any IP']);
  expect(d.pools).toEqual([{ a: '10.60.10.100', b: '10.60.10.150', desc: 'ATELIER', on: true }]);
  expect(d.hosts).toEqual([{ name: 'Reserve scanner', ip: '10.60.10.30', mac: '00:00:5e:00:53:30' }]);
  // « ip route » sans « ip routing » : route inactive, « ip default-gateway » sert
  expect(await parse(page, read('configs-fictives/SW-DEPOT-procurve.cfg').replace(/^ip routing\n/m, ''))).toMatchObject({ l3: false, gw: ['10.60.99.1'], routes: [] });
});

test('AOS-CX : agrégats, passerelles virtuelles, VSX, ACL avec groupes, routes', async ({ localPage: page }) => {
  const d = await parse(page, read(DIR + 'SW-COEUR-A.txt'));
  expect(d).toMatchObject({ fmt: 'aoscx', vendor: 'HPE Aruba', kind: 'switch', l3: true, host: 'SW-COEUR-A', os: 'AOS-CX FL.10.13.1000', model: 'JL658A', peer: '192.168.250.3', gw: ['10.50.99.254'], loc: 'Local technique RDC' });
  expect(d.routes.map(r => r.cidr + ' ' + r.gw)).toEqual(['10.60.0.0/16 10.50.99.253']);       // ni nullroute, ni route du VRF mgmt
  expect(d.I['Port 1/1/2'].down).toBe(true);
  expect(d.I['Port 1/1/25']).toMatchObject({ po: 'lag1', fibre: true });
  expect(d.I.lag1).toMatchObject({ native: '1', trunk: ['10', '30', '40', '99'] });
  expect(d.I.lag256.trunk).toBe('all');
  expect(d.I.mgmt.ip).toEqual(['192.168.250.2/24']);
  expect(d.I.Vlan10).toMatchObject({ ip: ['10.50.10.2/24'], vips: ['10.50.10.1'] });
  expect(d.I.Vlan30).toMatchObject({ vips: ['10.50.30.1'], down: false });                      // « shutdown » du groupe VRRP, pas de l'interface
  expect(d.rules).toEqual(['allow Vlan10 10.50.10.0/24 10.50.20.10/32,10.50.20.11/32 UDP 53', 'allow Vlan10 10.50.10.0/24 10.50.20.0/24 TCP 80,443', 'deny Vlan10 10.50.10.0/24 10.50.99.0/24 IP', 'allow Vlan10 any any IP']);
  // port routé, « vlan trunk native » seul (tous les VLAN), sous-interface, port de gestion en DHCP
  const e = await parse(page, '!Version ArubaOS-CX GL.10.10.1000\nhostname CX2\ninterface mgmt\n    no shutdown\n    ip dhcp\ninterface 1/1/1\n    no shutdown\n    routing\n    ip address 192.0.2.1/31\ninterface 1/1/1.110\n    encapsulation dot1q 110\n    ip address 192.0.2.9/30\ninterface 1/1/2\n    no shutdown\n    no routing\n    vlan trunk native 20\n');
  expect(e.I['Port 1/1/1'].ip).toEqual(['192.0.2.1/31']);
  expect(e.I['1/1/1.110']).toMatchObject({ vlan: '110', phys: false });
  expect(e.I['Port 1/1/2']).toMatchObject({ native: '20', trunk: 'all' });
  // groupe de ports : protocole de la règle ; groupe absent du fichier : signalé, pas « tous les ports »
  const g = await page.evaluate(() => CFGIMP.parse('!Version ArubaOS-CX GL.10.10.1000\nhostname CX3\nobject-group port DNS\n    10 eq 53\naccess-list ip A\n    10 permit udp any any group DNS\n    20 permit tcp any any group ABSENT\ninterface vlan 5\n    ip address 10.5.0.1/24\n    apply access-list ip A routed-in\n', 'x').rules.map(r => r.svc));
  expect(g).toEqual([[{ p: 'UDP', ports: ['53'] }], [{ unres: 'ABSENT' }]]);
  // les Cisco restent des Cisco
  expect(await page.evaluate(l => l.map(t => CFGIMP.detect(t)), ['SW-CORE-ios-xe.txt', 'SW-ETAGE1-ios.txt', 'SW-DC-nxos.txt', 'SW-AGENCE-dgs1510.txt', 'SW-ETAGE2-dlink.cfg'].map(f => read('configs-fictives/' + f)))).toEqual(['ios', 'ios', 'nxos', 'ios', 'dlink']);
});

test('dossier HPE Aruba : câblage par agrégats, paire VSX, passerelle virtuelle, aucun secret', async ({ localPage: page }) => {
  await page.evaluate(() => { S.doc = normDoc({ v: 1, title: 'Aruba', pages: [{ id: uid(), name: 'Page 1', items: [] }], flows: [], customIcons: [] }); S.base = clone(S.doc); S.cur = 0; refreshAll(); });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { BULK.pick(); })]);
  await fc.setFiles(NAMES.map(f => EX(DIR + f)));
  await page.waitForSelector('[data-bgo]');
  await page.locator('[data-bgo]').click();
  await page.waitForSelector('text=Import terminé');
  const d = await page.evaluate(() => ({ pages: S.doc.pages.map(p => p.name), json: JSON.stringify(S.doc), flows: S.doc.flows.length,
    links: S.doc.pages[0].items.filter(c => c.kind === 'conn' && c.label).map(c => { const by = id => S.doc.pages[0].items.find(i => i.id === id).label; return [by(c.from.id), by(c.to.id), c.label].join(' | '); }).sort(),
    nodes: S.doc.pages.flatMap(p => p.items.filter(i => i.kind === 'node').map(n => n.label)), texts: S.doc.pages[1].items.filter(i => i.kind === 'text').map(t => t.text) }));
  expect(d.pages).toEqual(['Câblage physique', 'Réseaux et VLAN']);
  expect(d.links).toEqual([
    'SW-COEUR-A | SW-ATELIER | lag2 (1/1/26) ↔ ?',
    'SW-COEUR-A | SW-COEUR-B | lag256 (1/1/27, 1/1/28) ↔ lag256 (1/1/27, 1/1/28)',
    'SW-COEUR-A | SW-ETAGE1 | lag1 (1/1/25) ↔ Trk1 (1/49, 2/49)',
    'SW-COEUR-B | SW-ATELIER | lag2 (1/1/26) ↔ ?',
    'SW-COEUR-B | SW-ETAGE1 | lag1 (1/1/25) ↔ ?',
  ]);
  expect(d.nodes).not.toContain('Lien VSX');                         // la description de l'agrégat VSX n'est pas une machine
  expect(d.nodes).not.toContain('Passerelle 10.50.99.1');            // adresse virtuelle des cœurs, pas un routeur inconnu
  expect(d.texts).toContain('Passerelle 10.50.99.1 (virtuelle) · SW-COEUR-A 10.50.99.2 · SW-COEUR-B 10.50.99.3');
  expect(d.flows).toBe(5);
  expect(d.json).not.toMatch(SECRETS);
});

test('table MAC d\'un AOS-CX et d\'un ArubaOS-Switch : rangée sur les bons agrégats', async ({ localPage: page }) => {
  const r = await page.evaluate(() => ({
    cx: DEVOUT.parse('SW-COEUR-A# show mac-address-table\nMAC age-time            : 300 seconds\nNumber of MAC addresses : 2\n\nMAC Address          VLAN     Type                      Port\n--------------------------------------------------------------\n00:00:5e:00:53:01    10       dynamic                   lag1\n00:00:5e:00:53:02    20       dynamic                   1/1/3\n').mac,
    k: ['lag1', 'Trk1', 'Port-channel1', 'Port 1/A1', '1/A1'].map(x => TIDY.pk(x)) }));
  expect(r.cx).toEqual([{ vlan: '10', mac: '00005e005301', port: 'lag1' }, { vlan: '20', mac: '00005e005302', port: '1/1/3' }]);
  expect(r.k).toEqual(['po1', 'po1', 'po1', '1/a1', '1/a1']);
});
