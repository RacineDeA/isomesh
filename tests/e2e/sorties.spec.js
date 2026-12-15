// Import de sorties d'équipements : CDP, LLDP, ARP et table MAC collés tels quels,
// comparés au schéma puis appliqués après validation (voisins, liaisons avec leurs ports, adresses MAC).
const { test, expect } = require('./fixtures');

const serverDoc = async (u, id) => (await u.api.get('/api/diagrams/' + id)).json();
const ready = (page, id) => page.waitForFunction(i => NET.diag === i && !NET.first && S.doc && !HOME.isOpen(), id);
const nodes = d => d.pages.flatMap(p => p.items.filter(i => i.kind === 'node'));
const conns = d => d.pages.flatMap(p => p.items.filter(i => i.kind === 'conn'));

const SORTIES = `SW-CORE#show cdp neighbors detail
-------------------------
Device ID: SW-ETAGE1.lab.local
Entry address(es):
  IP address: 10.0.10.2
Platform: cisco WS-C2960X-48TS-L,  Capabilities: Switch IGMP
Interface: GigabitEthernet1/0/1,  Port ID (outgoing port): GigabitEthernet1/0/49
Holdtime : 152 sec
-------------------------
Device ID: AP-HALL
Entry address(es):
  IP address: 10.0.10.30
Platform: cisco AIR-AP2802I-E-K9,  Capabilities: Router Trans-Bridge
Interface: GigabitEthernet1/0/12,  Port ID (outgoing port): GigabitEthernet0

SW-CORE#show lldp neighbors
Capability codes:
    (R) Router, (B) Bridge, (T) Telephone, (C) DOCSIS Cable Device
    (W) WLAN Access Point, (P) Repeater, (S) Station, (O) Other

Device ID           Local Intf     Hold-time  Capability      Port ID
FW-01               Gi1/0/24       120        R               port1

Total entries displayed: 1

SW-CORE#show ip arp
Protocol  Address          Age (min)  Hardware Addr   Type   Interface
Internet  10.0.10.20             12   0050.56aa.0020  ARPA   Vlan10
Internet  10.0.10.50              3   0050.56aa.0050  ARPA   Vlan10

SW-CORE#show mac address-table
          Mac Address Table
-------------------------------------------
Vlan    Mac Address       Type        Ports
----    -----------       --------    -----
  10    0050.56aa.0050    DYNAMIC     Gi1/0/7
  10    0050.56aa.0020    DYNAMIC     Gi1/0/8
  10    0050.56aa.0101    DYNAMIC     Gi1/0/1
  10    0050.56aa.0102    DYNAMIC     Gi1/0/1
  10    0050.56aa.0103    DYNAMIC     Gi1/0/1
  10    0050.56aa.0104    DYNAMIC     Gi1/0/1
`;

test('sorties CDP, LLDP, ARP et table MAC : voisins, liaisons avec ports et adresses MAC, après validation', async ({ srv, openAs }) => {
  // schéma de départ : le switch de cœur (24 ports) et un serveur déjà dessiné, sans adresse MAC ni liaison
  const doc = { v: 1, title: 'Siège', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
    { kind: 'zone', id: 'z1', x: 0, y: 0, w: 20, h: 14, label: 'Serveurs', cidr: '10.0.10.0/24', color: '#4f7cf7', opacity: .14 },
    { kind: 'node', id: 'sw', icon: 'switch', x: 2, y: 2, label: 'SW-CORE', info: { hostname: 'SW-CORE', ports: 24 } },
    { kind: 'node', id: 'srv', icon: 'server', x: 8, y: 2, label: 'SRV-PAIE', info: { ip: '10.0.10.20' } } ] }] };
  const r = await srv.admin.api.post('/api/diagrams', { data: { title: 'Siège', doc } }); const id = (await r.json()).id;
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);

  // l'analyse seule : formats reconnus et nom de l'équipement lu dans l'invite « SW-CORE# »
  const parsed = await page.evaluate(t => DEVOUT.parse(t), SORTIES);
  expect(parsed.host).toBe('SW-CORE');
  expect(parsed.neigh.map(n => [n.name, n.lport, n.rport])).toEqual([['SW-ETAGE1.lab.local', 'Gi1/0/1', 'Gi1/0/49'], ['AP-HALL', 'Gi1/0/12', 'Gi0'], ['FW-01', 'Gi1/0/24', 'port1']]);
  expect(parsed.arp.length).toBe(2); expect(parsed.mac.length).toBe(6);

  // collage dans la fenêtre d'import : l'équipement d'origine est reconnu d'après l'invite
  await page.evaluate(() => DEVOUT.open());
  await page.fill('#doText', SORTIES);
  await expect(page.locator('#doDet')).toContainText('SW-CORE');
  await page.click('[data-dogo]');
  const panel = page.locator('#cmpPanel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.chip.mod')).toContainText('~0'); // SRV-PAIE est relié (port 8) et complété dans la même ligne
  await expect(panel).toContainText('SW-ETAGE1');
  await expect(panel).toContainText('Gi1/0/1 ↔ Gi1/0/49');
  await expect(panel).toContainText('10.0.10.50');
  await panel.locator('[data-cmpok]').click();
  await expect(panel).toBeHidden();

  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).length).toBe(6); // 2 au départ + 3 voisins + 1 machine
  const d = await serverDoc(srv.admin, id), N = nodes(d), C = conns(d), by = l => N.find(n => n.label === l);
  // type deviné d'après les capacités annoncées
  expect(by('SW-ETAGE1.lab.local').icon).toBe('switch');
  expect(by('AP-HALL').icon).toBe('wifi');
  expect(by('FW-01').icon).toBe('firewall'); // annoncé « R » en LLDP, mais son nom le désigne comme pare-feu
  // liaison CDP avec les deux ports, et le port 1 du switch de cœur occupé sur sa façade
  const up = C.find(c => c.to.id === by('SW-ETAGE1.lab.local').id);
  expect(up.from.id).toBe('sw'); expect(up.label).toBe('Gi1/0/1 ↔ Gi1/0/49'); expect(up.pa).toBe(1);
  // SRV-PAIE : adresse MAC trouvée par l'ARP, branché sur le port 8 d'après la table MAC
  expect((by('SRV-PAIE').custom || []).find(c => c[0] === 'MAC')[1]).toBe('00:50:56:aa:00:20');
  expect(C.find(c => c.to.id === 'srv').pa).toBe(8);
  // nouvelle machine 10.0.10.50 : créée dans la zone de son sous-réseau, reliée au port 7
  const h = N.find(n => (n.info || {}).ip === '10.0.10.50');
  expect(h).toBeTruthy(); expect(C.find(c => c.to.id === h.id).pa).toBe(7);
  // le port 1 porte 4 adresses MAC : c'est une liaison montante, pas des machines branchées là
  expect(N.some(n => (n.custom || []).some(c => c[1] === '00:50:56:aa:01:01'))).toBe(false);

  // la même sortie collée une seconde fois : plus rien à ajouter
  await page.evaluate(t => DEVOUT.compare(DEVOUT.parse(t), DEVOUT.source(DEVOUT.parse(t), '')), SORTIES);
  await expect(panel).toContainText('Rien de nouveau');
});

test('table MAC des anciens IOS et des modules switch (NM-16ESW) : MAC, type, VLAN, port', async ({ localPage: page }) => {
  // sortie réelle d'un c3725 + NM-16ESW (tabulations comprises) ; les adresses « Self » du switch sont ignorées
  const t = 'SW-ETAGE1#show mac-address-table\nDestination Address  Address Type  VLAN  Destination Port\n'
    + '-------------------  ------------  ----  --------------------\n'
    + 'c205.3b13.0000\t\tSelf\t      1\t    Vlan1\t\n'
    + 'c203.3adb.0000\t\tDynamic\t     10\t    FastEthernet1/0\t\n'
    + '0242.0a00.0a6b\t\tDynamic\t     10\t    FastEthernet1/3\t\n'
    + '0000.0c07.ac0a\t\tStatic\t     10\t    FastEthernet1/0\t\n';
  const r = await page.evaluate(x => DEVOUT.parse(x), t);
  expect(r.host).toBe('SW-ETAGE1');
  expect(r.mac).toEqual([
    { vlan: '10', mac: 'c2033adb0000', port: 'Fa1/0' },
    { vlan: '10', mac: '02420a000a6b', port: 'Fa1/3' },
    { vlan: '10', mac: '00000c07ac0a', port: 'Fa1/0' }]);
});

test('sorties : la liaison réelle remplace la liaison devinée, un port vers un switch n\'est pas un port d\'accès, une seule liaison par machine', async ({ srv, openAs }) => {
  // plan généré par un scan : le PC est rattaché par défaut au switch de cœur (liaison devinée)
  const doc = { v: 1, title: 'Atelier', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
    { kind: 'zone', id: 'z1', x: 0, y: 0, w: 30, h: 16, label: 'Postes', cidr: '10.0.10.0/24', color: '#4f7cf7', opacity: .14 },
    { kind: 'node', id: 'core', icon: 'switch', x: 2, y: 2, label: 'sw-core1', info: { hostname: 'sw-core1.lab.local', ip: '10.0.99.2' } },
    { kind: 'node', id: 'et', icon: 'switch', x: 10, y: 2, label: 'sw-etage1', info: { hostname: 'sw-etage1.lab.local', ip: '10.0.99.11' } },
    { kind: 'node', id: 'pc', icon: 'desktop', x: 10, y: 8, label: 'PC-RH-01', info: { hostname: 'PC-RH-01', ip: '10.0.10.107' } },
    { kind: 'conn', id: 'g1', from: { id: 'pc' }, to: { id: 'core' }, guess: true, label: '' } ] }] };
  const r = await srv.admin.api.post('/api/diagrams', { data: { title: 'Atelier', doc } }); const id = (await r.json()).id;
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  const run = t => page.evaluate(t => { const r = DEVOUT.parse(t), src = DEVOUT.source(r, ''), rows = DEVOUT.diff(r, src);
    DEVOUT.apply(rows.filter(x => x.t !== 'same' && x.on), src, r); return rows.map(x => x.t + ':' + (x.k || '') + ':' + (x.n ? nodeName(x.n) : x.x.ip || x.x.name)); }, t);
  // cœur : le PC n'est vu que derrière la liaison montante vers SW-ETAGE1 (2 adresses seulement sur ce port) ; « - » = sa propre adresse
  const coeur = await run(`SW-CORE1#show cdp neighbors detail
-------------------------
Device ID: SW-ETAGE1.lab.local
  IP address: 10.0.99.11
Platform: Cisco 3725,  Capabilities: Router Switch IGMP
Interface: FastEthernet1/2,  Port ID (outgoing port): FastEthernet1/0
SW-CORE1#show mac-address-table
Destination Address  Address Type  VLAN  Destination Port
0242.3e43.1200\t\tDynamic\t     10\t    FastEthernet1/2\t
c205.3b13.0000\t\tDynamic\t     99\t    FastEthernet1/2\t
SW-CORE1#show ip arp
Protocol  Address          Age (min)  Hardware Addr   Type   Interface
Internet  10.0.10.2               -   c203.3adb.0000  ARPA   Vlan10
Internet  10.0.10.107             0   0242.3e43.1200  ARPA   Vlan10
`);
  expect(coeur).toContain('link:neigh:sw-etage1');
  expect(coeur).toContain('mod::PC-RH-01');
  expect(coeur.some(x => /10\.0\.10\.2$/.test(x))).toBe(false);
  // étage : CDP et table MAC voient tous deux le PC sur Fa1/3 → une seule liaison, et la liaison devinée vers le cœur disparaît
  await run(`SW-ETAGE1#show cdp neighbors detail
-------------------------
Device ID: PC-RH-01
  IP address: 10.0.10.107
Platform: Linux,  Capabilities: Router Host
Interface: FastEthernet1/3,  Port ID (outgoing port): eth0
SW-ETAGE1#show mac-address-table
Destination Address  Address Type  VLAN  Destination Port
0242.3e43.1200\t\tDynamic\t     10\t    FastEthernet1/3\t
`);
  await expect.poll(async () => conns(await serverDoc(srv.admin, id)).filter(c => c.from.id === 'pc' || c.to.id === 'pc').length).toBe(1);
  const d = await serverDoc(srv.admin, id), c = conns(d).find(c => c.from.id === 'pc' || c.to.id === 'pc');
  expect([c.from.id, c.to.id].sort()).toEqual(['et', 'pc']);
  expect(c.guess).toBeFalsy();
  expect(c.label).toBe('Fa1/3 ↔ Eth0');
  expect(nodes(d).find(n => n.id === 'pc').custom).toEqual([['MAC', '02:42:3e:43:12:00']]);
  expect(nodes(d).length).toBe(3);
});

test('sorties : un switch de niveau 3 (même MAC sur toutes ses interfaces VLAN) ne reçoit pas l\'IP d\'un autre équipement', async ({ srv, openAs }) => {
  // le scan a vu chaque interface du cœur comme un équipement : sw-core1 (10.0.99.2) et sw-core1-transit (10.0.254.2)
  const doc = { v: 1, title: 'Cœur', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
    { kind: 'node', id: 'c2', icon: 'switch', x: 0, y: 0, label: 'sw-core2', info: { hostname: 'sw-core2.lab.local', ip: '10.0.99.3' } },
    { kind: 'node', id: 'c1', icon: 'switch', x: 6, y: 0, label: 'sw-core1', info: { hostname: 'sw-core1.lab.local', ip: '10.0.99.2' } },
    { kind: 'node', id: 'c1t', icon: 'switch', x: 12, y: 0, label: 'sw-core1-transit', info: { hostname: 'sw-core1-transit.lab.local', ip: '10.0.254.2' } } ] }] };
  const r = await srv.admin.api.post('/api/diagrams', { data: { title: 'Cœur', doc } }); const id = (await r.json()).id;
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  const rows = await page.evaluate(t => { const r = DEVOUT.parse(t), src = DEVOUT.source(r, ''), rows = DEVOUT.diff(r, src);
    DEVOUT.apply(rows.filter(x => x.t !== 'same' && x.on), src, r); return rows.filter(x => x.f).flatMap(x => x.f.filter(f => f.k === 'ip').map(f => nodeName(x.n) + ' ' + f.new)); }, `SW-CORE2#show ip arp
Protocol  Address          Age (min)  Hardware Addr   Type   Interface
Internet  10.0.99.2               0   c203.3adb.0000  ARPA   Vlan99
Internet  10.0.99.3               -   c204.3af7.0000  ARPA   Vlan99
Internet  10.0.254.2              0   c203.3adb.0000  ARPA   Vlan254
`);
  expect(rows).toEqual([]);
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).find(n => n.id === 'c1t').custom).toEqual([['MAC', 'c2:03:3a:db:00:00']]);
  const d = await serverDoc(srv.admin, id);
  expect(nodes(d).find(n => n.id === 'c1').info.ip).toBe('10.0.99.2');
  expect(nodes(d).length).toBe(3);
});

test('sorties : une machine Linux vue par CDP (« Router Host ») reste un poste ou un serveur, placé dans la zone de son IP', async ({ srv, openAs }) => {
  const doc = { v: 1, title: 'Invités', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
    { kind: 'zone', id: 'zi', x: 20, y: 0, w: 10, h: 10, label: 'Invités', cidr: '10.0.40.0/24', color: '#a855f7', opacity: .14 },
    { kind: 'node', id: 'et', icon: 'switch', x: 2, y: 2, label: 'sw-etage2', info: { hostname: 'sw-etage2.lab.local' } } ] }] };
  const r = await srv.admin.api.post('/api/diagrams', { data: { title: 'Invités', doc } }); const id = (await r.json()).id;
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  await page.evaluate(t => { const r = DEVOUT.parse(t), src = DEVOUT.source(r, ''); DEVOUT.apply(DEVOUT.diff(r, src).filter(x => x.t !== 'same' && x.on), src, r); }, `SW-ETAGE2#show cdp neighbors detail
-------------------------
Device ID: INVITE-01
  IP address: 10.0.40.191
Platform: Linux,  Capabilities: Router Host
Interface: FastEthernet1/3,  Port ID (outgoing port): eth0
-------------------------
Device ID: SRV-IMPRESSION
  IP address: 10.0.40.20
Platform: Linux,  Capabilities: Router Host
Interface: FastEthernet1/4,  Port ID (outgoing port): eth0
`);
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).length).toBe(3);
  const all = nodes(await serverDoc(srv.admin, id)), inv = all.find(n => n.label === 'INVITE-01'), srvI = all.find(n => n.label === 'SRV-IMPRESSION');
  expect(inv.icon).toBe('desktop');
  expect(srvI.icon).toBe('server');
  for (const n of [inv, srvI]) { expect(n.x).toBeGreaterThanOrEqual(20); expect(n.x).toBeLessThan(30); expect(n.y).toBeLessThan(12); }
});

test('sorties : depuis des fichiers (bouton, PuTTY en UTF-16) et par le bouton Importer, sans copier-coller', async ({ srv, openAs }) => {
  const path = require('path'), fs = require('fs'), os = require('os');
  const doc = { v: 1, title: 'Fichiers', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
    { kind: 'node', id: 'sw', icon: 'switch', x: 2, y: 2, label: 'SW-CORE', info: { hostname: 'SW-CORE', ports: 24 } }] }] };
  const r = await srv.admin.api.post('/api/diagrams', { data: { title: 'Fichiers', doc } }); const id = (await r.json()).id;
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  const ex = fs.readFileSync(path.join(__dirname, '../../exemples/sorties-equipements-fictives.txt'), 'utf8');
  const cut = ex.indexOf('SW-CORE#show ip arp');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sorties-'));
  const f1 = path.join(dir, 'cdp-lldp.log'), f2 = path.join(dir, 'arp-mac.txt');
  fs.writeFileSync(f1, ex.slice(0, cut));
  fs.writeFileSync(f2, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(ex.slice(cut).replace(/\n/g, '\r\n'), 'utf16le')])); // capture PowerShell / PuTTY
  // deux fichiers choisis d'un coup par le bouton de la fenêtre : textes mis bout à bout
  await page.evaluate(() => DEVOUT.open());
  const fc = page.waitForEvent('filechooser');
  await page.click('[data-dofile]');
  await (await fc).setFiles([f1, f2]);
  await expect(page.locator('#doFiles')).toContainText('cdp-lldp.log, arp-mac.txt');
  await expect(page.locator('#doDet')).toContainText('3 voisin(s)');
  await expect(page.locator('#doDet')).toContainText('2 entrée(s) ARP');
  await expect(page.locator('#doDet')).toContainText('6 adresse(s) de la table MAC');
  await expect(page.locator('#doDet')).toContainText('SW-CORE');
  expect(await page.inputValue('#doText')).not.toContain('\r');
  await page.evaluate(() => closeModals());
  // le même fichier ouvert par Importer (ou glissé sur le schéma) ouvre la fenêtre, déjà remplie
  await page.locator('#fAny').setInputFiles(path.join(__dirname, '../../exemples/sorties-equipements-fictives.txt'));
  await expect(page.locator('#doFiles')).toContainText('sorties-equipements-fictives.txt');
  await expect(page.locator('#doDet')).toContainText('3 voisin(s)');
  await page.click('[data-dogo]');
  await expect(page.locator('#cmpPanel')).toContainText('SW-ETAGE1');
});


test('sorties d\'autres constructeurs : D-Link (DGS-1520, show fdb, show arp, LLDP), HPE/Aruba, Huawei, Juniper', async ({ localPage: page }) => {
  const F = {
 "fdb": "DGS-3120-24TC:admin#show fdb\nCommand: show fdb\n\nUnicast MAC Address Aging Time  = 300\n\nVID  VLAN Name                        MAC Address       Port Type\n---- -------------------------------- ----------------- ---- ---------------\n1    default                          00-01-02-03-04-00 CPU  Self\n10   serveurs                         00-50-56-AA-00-20 1:5  Dynamic\n10   serveurs                         00-50-56-AA-00-21 2:5  Dynamic\n\nTotal Entries: 3\n",
 "aruba": "SW-HP# show mac-address\n\n Status and Counters - Port Address Table\n\n  MAC Address   Port  VLAN\n  ------------- ----- ----\n  005056-aa0020 23    10\n  005056-aa0021 A1    1\n",
 "huawei": "<HUAWEI>display mac-address\nMAC address table of slot 0:\n-------------------------------------------------------------------------------\nMAC Address    VLAN/       PEVLAN CEVLAN Port            Type      LSP/LSR-ID\n               VSI/SI                                              MAC-Tunnel\n-------------------------------------------------------------------------------\n0050-56aa-0020 10          -      -      GE0/0/1         dynamic   0/-\n-------------------------------------------------------------------------------\n",
 "junos": "user@ex> show ethernet-switching table\nEthernet-switching table: 2 entries, 1 learned\n  VLAN              MAC address       Type         Age Interfaces\n  default           00:50:56:aa:00:20 Learn          0 ge-0/0/1.0\n  default           *                 Flood          - All-members\n",
 "legacyarp": "DGS-3120-24TC:admin#show arpentry\nInterface   IP Address      MAC Address         Type\n----------- --------------- ------------------- ---------------\nSystem      10.0.10.0       FF-FF-FF-FF-FF-FF   Local/Broadcast\nSystem      10.0.10.2       00-01-02-03-04-00   Local\nSystem      10.0.10.20      00-50-56-AA-00-20   Dynamic\n"
};
  const P = t => page.evaluate(x => { const r = DEVOUT.parse(x); return { host: r.host, n: r.neigh.map(v => [v.name, v.ip, v.lport, v.rport]), arp: r.arp.map(a => [a.ip, a.mac]), mac: r.mac.map(m => [m.vlan, m.mac, m.port]) }; }, t);
  // fichier d'exemple D-Link DGS-1520 (syntaxe standard) : table MAC, ARP et LLDP ; l'entrée CPU et l'IP du switch lui-même sont ignorées
  const dl = await P(require('fs').readFileSync(require('path').join(__dirname, '../../exemples/sorties-dlink-fictives.txt'), 'utf8'));
  expect(dl.host).toBe('SW-ATELIER');
  expect(dl.mac).toEqual([['10', '005056aa0020', 'Eth1/0/8'], ['10', '005056aa0050', 'Eth2/0/7'], ['20', 'f01faf123456', 'Eth1/0/12']]);
  expect(dl.arp).toEqual([['10.0.10.20', '005056aa0020']]);
  expect(dl.n).toEqual([['SW-ETAGE2', '10.0.10.3', '25', '1/25']]);
  // un port d'un autre membre de la pile n'est pas placé sur la façade du premier
  expect(await page.evaluate(() => ['Eth2/0/7', 'Eth1/0/8', '2:5', '1:5'].map(x => DEVOUT.portNo(x)))).toEqual([0, 8, 0, 5]);
  // anciens D-Link (show fdb, show arpentry, invite « :admin# »)
  const fdb = await P(F.fdb);
  expect(fdb.host).toBe('DGS-3120-24TC');
  expect(fdb.mac).toEqual([['10', '005056aa0020', '1:5'], ['10', '005056aa0021', '2:5']]);
  expect((await P(F.legacyarp)).arp).toEqual([['10.0.10.20', '005056aa0020']]);
  // HPE/Aruba (port avant le VLAN), Huawei, Juniper
  expect((await P(F.aruba)).mac).toEqual([['10', '005056aa0020', '23'], ['1', '005056aa0021', 'A1']]);
  expect((await P(F.huawei)).mac).toEqual([['10', '005056aa0020', 'GE0/0/1']]);
  expect((await P(F.junos)).mac).toEqual([['', '005056aa0020', 'ge-0/0/1.0']]);
});

test('sorties : 24 machines d\'une table MAC rangées en grille compacte, pas sur une longue file', async ({ localPage: page }) => {
  let t = 'SW-ATELIER#show mac-address-table\n\nVLAN     MAC Address         Type      Ports\n-------  ------------------  --------  ------------------------\n';
  for (let i = 1; i <= 24; i++) t += `50       00-50-56-AA-01-${String(i).padStart(2, '0')}   Dynamic   eth1/0/${i}\n`;
  const box = await page.evaluate(x => {
    S.doc.pages[S.cur].items = [mkNode('switch', 0, 0, { label: 'SW-ATELIER', info: { hostname: 'SW-ATELIER', ports: 28 } })]; commit();
    const r = DEVOUT.parse(x), src = DEVOUT.source(r, ''); DEVOUT.apply(DEVOUT.diff(r, src).filter(y => y.t !== 'same'), src, r);
    const n = page().items.filter(i => i.kind === 'node' && i.icon !== 'switch'), xs = n.map(i => i.x), ys = n.map(i => i.y);
    return { n: n.length, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), free: n.every((a, i) => n.every((b, j) => i === j || Math.abs(a.x - b.x) >= 3 || Math.abs(a.y - b.y) >= 3)) };
  }, t);
  expect(box.n).toBe(24);
  expect(box.w).toBeLessThanOrEqual(28); // 8 colonnes au plus (une file aurait fait 115 cases)
  expect(box.h).toBeGreaterThan(0);
  expect(box.free).toBe(true);
});

test('sorties : zone par VLAN de la table MAC, type d\'appareil d\'après le fabricant, puis noms et IP complétés par un inventaire CSV avec MAC (baux DHCP)', async ({ localPage: page }) => {
  let t = 'SW-ATELIER#show mac-address-table\n\nVLAN     MAC Address         Type      Ports\n-------  ------------------  --------  ------------------------\n';
  for (let i = 1; i <= 6; i++) t += `50       F0-1F-AF-AA-01-0${i}   Dynamic   eth1/0/${i}\n`;
  t += '20       00-15-65-11-22-33   Dynamic   eth1/0/15\n30       AC-CC-8E-01-02-03   Dynamic   eth1/0/17\n30       30-05-5C-01-02-03   Dynamic   eth1/0/18\n';
  const z = await page.evaluate(x => {
    S.doc.pages[S.cur].items = [mkNode('switch', 0, 0, { label: 'SW-ATELIER', info: { hostname: 'SW-ATELIER', ports: 28 } }),
      mkZone(-30, 20, 6, 6, { label: 'VLAN 50 — Bureaux', color: '#4f7cf7' })]; commit();
    const r = DEVOUT.parse(x), src = DEVOUT.source(r, ''); DEVOUT.apply(DEVOUT.diff(r, src).filter(y => y.t !== 'same'), src, r);
    return page().items.filter(i => i.kind === 'zone').map(zz => [zz.label, page().items.filter(i => i.kind === 'node' && inZone(i, zz)).map(n => n.icon + (n.sub ? ':' + n.sub : '')).sort()]).sort();
  }, t);
  // la zone « VLAN 50 » existante est réutilisée (élargie car vide), les VLAN 20 et 30 sont créés
  expect(z).toEqual([
    ['VLAN 20', ['voip:Yealink']],
    ['VLAN 30', ['camera:Axis', 'printer:Brother']],
    ['VLAN 50 — Bureaux', Array(6).fill('desktop')]]);
  // inventaire CSV issu de l'AD et des baux DHCP : rapproché par la MAC, il donne nom, IP et OS aux postes « MAC seule »
  const csv = 'Nom;Type;Hostname;IP;MAC;OS\nPC-COMPTA-01;Poste;pc-compta-01.lab.local;10.0.50.11;F0:1F:AF:AA:01:01;Windows 11 Pro\n';
  await page.evaluate(c => importCSV(c, 'ad-isomesh.csv', true), csv);
  await expect(page.locator('#cmpPanel')).toContainText('PC-COMPTA-01');
  await page.locator('#cmpPanel [data-cmpok]').click();
  const n = await page.evaluate(() => { const x = page().items.find(i => i.kind === 'node' && i.label === 'PC-COMPTA-01'); return x && [x.info.ip, x.info.hostname, x.info.os, (x.custom || []).find(c => c[0] === 'MAC')[1]]; });
  expect(n).toEqual(['10.0.50.11', 'pc-compta-01.lab.local', 'Windows 11 Pro', 'f0:1f:af:aa:01:01']);
});

test('sorties : plusieurs tables MAC choisies d\'un coup, chaque fichier rattaché tout seul à son switch (nom du fichier, invite, adresse du switch)', async ({ srv, openAs }) => {
  const path = require('path'), fs = require('fs'), os = require('os');
  const sw = (id, label, ip, x) => ({ kind: 'node', id, icon: 'switch', x, y: 2, label, info: { hostname: label, ip, ports: 28 } });
  const doc = { v: 1, title: 'Trois switchs', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
    sw('s1', 'BAT-NORD-SWI-001', '10.60.99.21', 0), sw('s2', 'BAT-NORD-SWI-002', '10.60.99.22', 12), sw('s4', 'BAT-NORD-SWI-004', '10.60.99.24', 24),
    { kind: 'node', id: 'pc', icon: 'desktop', x: 40, y: 20, label: 'PC-001' }] }] };
  const r = await srv.admin.api.post('/api/diagrams', { data: { title: 'Trois switchs', doc } }); const id = (await r.json()).id;
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  const tbl = (vl, a, b) => 'VLAN     MAC Address         Type      Ports\n-------  ------------------  --------  ------------------------\n'
    + [a, b].map((m, i) => `${vl}       00-50-56-AA-0${vl[0]}-0${m}   Dynamic   eth1/0/${i + 3}`).join('\n') + '\n\nTotal Entries: 2\n';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tables-'));
  const f = n => path.join(dir, n);
  fs.writeFileSync(f('mac BAT-NORD-SWI-001.txt'), tbl('50', 1, 2)); // nom complet dans le nom du fichier, sans invite
  fs.writeFileSync(f('SWI-002.log'), tbl('60', 3, 4)); // fin du nom seulement
  fs.writeFileSync(f('table3.txt'), 'show arp\nInterface   IP Address      MAC Address         Type\nSystem      10.60.99.24     00-01-02-03-04-24   Local\n\n' + tbl('70', 5, 6)); // l'adresse du switch lui-même
  await page.evaluate(() => DEVOUT.open());
  const fc = page.waitForEvent('filechooser');
  await page.click('[data-dofile]');
  await (await fc).setFiles([f('mac BAT-NORD-SWI-001.txt'), f('SWI-002.log'), f('table3.txt')]);
  await expect(page.locator('#doDet')).toContainText('Équipements détectés');
  for (const n of ['BAT-NORD-SWI-001', 'BAT-NORD-SWI-002', 'BAT-NORD-SWI-004']) await expect(page.locator('#doDet')).toContainText(n);
  await expect(page.locator('[data-dogo]')).toBeEnabled();
  await page.click('[data-dogo]');
  for (const [k, n] of [[1, '001'], [2, '002'], [3, '004']]) {
    await expect(page.locator('#cmpPanel')).toContainText(`BAT-NORD-SWI-${n} (${k}/3)`);
    await page.locator('#cmpPanel [data-cmpok]').click();
  }
  await expect(page.locator('#cmpPanel')).toBeHidden();
  // chaque machine est reliée au switch dont vient sa table
  const by = await page.evaluate(() => { const it = page().items, o = {};
    for (const c of it.filter(i => i.kind === 'conn')) { const a = it.find(i => i.id === c.from.id), b = it.find(i => i.id === c.to.id); const s = [a, b].find(x => x.icon === 'switch'), h = [a, b].find(x => x.icon !== 'switch'); if (s && h) (o[s.label] = o[s.label] || []).push((h.custom.find(x => x[0] === 'MAC') || [])[1]); }
    return o; });
  expect(Object.keys(by).sort()).toEqual(['BAT-NORD-SWI-001', 'BAT-NORD-SWI-002', 'BAT-NORD-SWI-004']);
  expect(by['BAT-NORD-SWI-001'].sort()).toEqual(['00:50:56:aa:05:01', '00:50:56:aa:05:02']);
  expect(by['BAT-NORD-SWI-002'].sort()).toEqual(['00:50:56:aa:06:03', '00:50:56:aa:06:04']);
  expect(by['BAT-NORD-SWI-004'].sort()).toEqual(['00:50:56:aa:07:05', '00:50:56:aa:07:06']);
  // un fichier sans indice : signalé, le bouton attend le choix de l'équipement
  await page.evaluate(() => DEVOUT.open());
  await page.fill('#doText', '### fichier : inconnu.txt\nVLAN     MAC Address         Type      Ports\n50       00-50-56-AA-09-01   Dynamic   eth1/0/9\n### fichier : SWI-002.txt\nVLAN     MAC Address         Type      Ports\n60       00-50-56-AA-09-02   Dynamic   eth1/0/9\n');
  await expect(page.locator('#doDet')).toContainText('Équipement introuvable pour inconnu.txt');
  await expect(page.locator('[data-dogo]')).toBeDisabled();
});
