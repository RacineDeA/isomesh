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
