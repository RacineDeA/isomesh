// Dossier client de plusieurs sites (FortiGate, Cisco, pfSense, D-Link, ASA) : une vue d'ensemble, deux pages par site, les VPN entre sites
// et la documentation des anomalies, sans rien saisir. Dossier entièrement fictif : exemples/dossier-multisite-fictif.
const fs = require('fs');
const path = require('path');
const { test, expect, EX } = require('./fixtures');

const DIR = EX('dossier-multisite-fictif');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name === 'LISEZMOI.md' ? [] : [path.join(d, e.name)]);
const FILES = walk(DIR).map(f => ({ name: path.basename(f), path: 'Client/' + path.relative(DIR, f).split(path.sep).join('/'), text: fs.readFileSync(f, 'utf8') }));
const go = async (page, files) => {
  await page.evaluate(async l => {
    S.doc = normDoc({ v: 1, title: 'Client', pages: [{ id: uid(), name: 'Page 1', items: [] }], flows: [], customIcons: [] }); S.base = clone(S.doc); S.cur = 0; refreshAll();
    await BULK.open(l.map(x => { const f = new File([x.text], x.name); f.relPath = x.path; return f; }));
  }, files);
  await page.locator('[data-bgo]').click();
  await page.waitForSelector('text=Import terminé');
  return page.locator('.modal.open').innerText();
};

test('plusieurs sites : vue d\'ensemble, VPN, pages par site, même réseau local sur deux sites', async ({ localPage: page }) => {
  expect(await go(page, FILES)).toContain('3 sites (SIEGE, DEPOT, LYON)');
  const d = await page.evaluate(() => {
    const P = n => S.doc.pages.find(p => p.name === n).items, o = P('Vue d\'ensemble'), by = id => o.find(i => i.id === id), N = o.filter(i => i.kind === 'node');
    return {
      pages: S.doc.pages.map(p => p.name), cur: S.cur, zones: o.filter(i => i.kind === 'zone').map(z => z.label).sort(),
      vpn: o.filter(c => c.media === 'vpn').map(c => [by(c.from.id).label, by(c.to.id).label].sort()), labels: N.map(n => n.label), ip: N.some(n => (n.info || {}).ip),
      over: N.some((a, i) => N.some((b, j) => j > i && Math.abs(a.x - b.x) < 1.5 && Math.abs(a.y - b.y) < 1.5)),
      net: P('SIEGE · Réseaux et VLAN').filter(i => i.kind === 'node').map(n => n.label + (n.sub ? ' | ' + n.sub : '')), phys: P('SIEGE · Câblage physique').filter(i => i.kind === 'node').map(n => n.label + (n.sub ? ' | ' + n.sub : '')),
      sql: S.doc.flows.filter(f => f.name === 'Lyon vers serveurs').map(f => [FLOWS.eName(f.src), FLOWS.eName(f.dst)]), off: S.doc.flows.filter(f => f.name === 'Ancien acces').length,
      rows: new Set(FLOWS.zones().filter(({ z }) => z.cidr === '192.168.1.0/24').map(({ z }) => FLOWS.cz(z.id))).size, checks: runChecks().map(x => x.msg), all: JSON.stringify(S.doc),
    };
  });
  expect(d.pages).toEqual(['Vue d\'ensemble', 'SIEGE · Câblage physique', 'SIEGE · Réseaux et VLAN', 'DEPOT · Réseaux et VLAN', 'LYON · Câblage physique', 'LYON · Réseaux et VLAN']);
  expect(d.cur).toBe(0);
  expect(d.zones).toEqual(['DEPOT', 'LYON', 'SIEGE']);
  expect(d.vpn.sort()).toEqual([['FW-DEPOT', 'FW-SIEGE'], ['FW-SIEGE', 'fw-lyon']]);
  expect(d.labels).toEqual(expect.arrayContaining(['Fibre FTTO', 'Secours 4G', '2 switchs Cisco', 'ESX-SIEGE-01', 'VPN-PRESTA']));
  expect(d.ip).toBe(false);
  expect(d.over).toBe(false);
  // plages DHCP et sites distants sur la page des réseaux ; deux ports du même hyperviseur réunis sur celle du câblage
  expect(d.net).toEqual(expect.arrayContaining(['Clients DHCP | .50 à .150', 'Clients DHCP | .10 à .200', 'Site LYON | VPN IPsec', 'Site DEPOT | VPN IPsec', 'VPN-PRESTA | 172.31.9.0/24']));
  expect(d.phys).toEqual(expect.arrayContaining(['ESX-SIEGE-01 | Gi1/0/1, Gi1/0/2', '2 ports d\'accès | VLAN 1']));
  // la règle du siège vers Lyon mène au réseau de Lyon, pas à celui du dépôt, qui a la même adresse
  expect(d.sql).toEqual([[expect.stringMatching(/^LYON · /), 'SRV-SQL-01']]);
  expect(d.rows).toBe(2);
  expect(d.off).toBe(0);
  expect(d.checks.filter(m => /en double|aucun chemin|Même réseau/.test(m))).toEqual([]);
  expect(d.all).not.toContain('SECRET-FICTIF');
  await page.evaluate(() => { closeModals(); undo(); });
  expect(await page.evaluate(() => [S.doc.pages.length, S.doc.pages[0].items.length, S.doc.flows.length, S.doc.wiki || ''])).toEqual([1, 0, 0, '']);
});

test('documentation écrite à l\'import : accès ouverts, incohérences, ce qui manque', async ({ localPage: page }) => {
  await go(page, [...FILES, { name: 'secret.cfg', path: 'Client/LYON/secret.cfg', text: 'DNC\u0001\u0002 illisible' }]);
  const w = await page.evaluate(() => S.doc.wiki);
  for (const t of ['administration de FW-SIEGE joignable depuis tout Internet** : HTTPS, SSH sur wan1', '172.20.5.20/32 (TCP 3389)',
    'VLAN 30 sur le port Gi1/0/3, mais la liaison vers SW-SIEGE-01 (Gi1/0/24 ↔ Gi1/0/23) ne le transporte pas', 'VIP-ANCIENNE', 'ANCIEN-SRV (10.99.1.5)',
    'FW-SIEGE annonce 10.10.0.0/16, fw-lyon attend 10.10.20.0/24', 'même réseau sur plusieurs sites** : 192.168.1.0/24', '1 désactivée(s)', 'fichiers illisibles** : secret.cfg', 'exports AD et DHCP']) expect(w).toContain(t);
  // la redirection qui a sa règle n'est pas signalée
  expect(w).not.toMatch(/sans règle.*VIP-WEB/);
});

test('sans sous-dossiers : les sites sont retrouvés par les adresses, les VPN et les noms', async ({ localPage: page }) => {
  await go(page, FILES.filter(f => !/DEPOT/.test(f.path)).map(f => ({ ...f, path: '' })));
  const d = await page.evaluate(() => S.doc.pages.map(p => p.name));
  expect(d[0]).toBe('Vue d\'ensemble');
  expect(d).toHaveLength(5);
  expect(d).toContain('fw-lyon · Câblage physique');
});

test('règles automatiques SonicWall laissées de côté, VPN et DHCP lus', async ({ localPage: page }) => {
  const d = await page.evaluate(() => {
    const kv = { firewallName: 'FW-T', shortProdName: 'TZ 370', serialNumber: '00005E20B000', haPrimaryMacAddr: '00005E20A000', haBackupMacAddr: '00005E20B000', zoneObjId_0: 'LAN', zoneObjId_1: 'WAN',
      iface_name_0: 'X0', interface_Zone_0: 'LAN', iface_lan_ip_0: '192.168.80.1', iface_lan_mask_0: '255.255.255.0', iface_name_1: 'X1', interface_Zone_1: 'WAN', iface_static_ip_1: '203.0.113.9', iface_static_mask_1: '255.255.255.0', iface_static_gateway_1: '203.0.113.1',
      addrObjId_0: 'LAN Nord', addrObjType_0: '4', addrObjIp1_0: '192.168.90.0', addrObjIp2_0: '255.255.255.0', addrObjZone_0: 'VPN', addrObjId_1: 'X1 IP', addrObjType_1: '1', addrObjIp1_1: '203.0.113.9', addrObjIp2_1: '255.255.255.255', addrObjZone_1: 'WAN',
      ipsecName_0: 'WAN GroupVPN', ipsecClientPolicy_0: 'on', ipsecName_1: 'Vers Nord', ipsecGwAddr_1: '203.0.113.77', ipsecRemoteNetwork_1: 'LAN Nord', ipsecSaDisabled_1: 'off',
      prefs_dhdynstart_0: '192.168.80.50', prefs_dhdynend_0: '192.168.80.99', prefs_dhdynscopeactive_0: 'on', SslvpnsPPPStartIp: '192.168.80.200', SslvpnsPPPEndIp: '192.168.80.210',
      svcObjId_0: 'SSH', svcObjType_0: '1', svcObjIpType_0: '6', svcObjPort1_0: '22', svcObjPort2_0: '22', svcObjId_1: 'HTTPS', svcObjType_1: '1', svcObjIpType_1: '6', svcObjPort1_1: '443', svcObjPort2_1: '443',
      policyName_0: 'Default Access Rule', policyComment_0: 'Auto-added management rule', policySrcZone_0: 'WAN', policyDstZone_0: 'WAN', policyDstNet_0: 'X1 IP', policyDstSvc_0: 'SSH', policyAction_0: '2', policyEnabled_0: '1',
      policyName_1: 'Sortie', policySrcZone_1: 'LAN', policyDstZone_1: 'WAN', policyDstSvc_1: 'HTTPS', policyAction_1: '2', policyEnabled_1: '1' };
    const t = btoa(Object.entries(kv).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&')) + '&&\n', x = BULK.item({ name: 'fw.exp', text: t }), D = x.dev;
    S.doc = normDoc({ v: 1, title: 'T', pages: [{ id: uid(), name: 'Page 1', items: [] }], flows: [], customIcons: [] }); S.cur = 0; BULK.steps([x], 'T');
    return { vpn: D.vpn.map(v => [v.name, v.peers, v.remote, v.on]), pools: D.pools.map(p => [p.a, p.b]), ssl: D.ssl, flows: S.doc.flows.map(f => f.name), wiki: S.doc.wiki, labels: S.doc.pages.flatMap(p => p.items).filter(i => i.kind === 'node').map(n => n.label) };
  });
  expect(d.vpn).toEqual([['Vers Nord', ['203.0.113.77'], ['192.168.90.0/24'], true]]);
  expect(d.pools).toEqual([['192.168.80.50', '192.168.80.99']]);
  expect(d.ssl).toEqual({ a: '192.168.80.200', b: '192.168.80.210' });
  expect(d.flows).toEqual(['Sortie']);
  expect(d.wiki).toContain('joignable depuis tout Internet** : SSH sur X1 IP');
  expect(d.wiki).toContain('boîtier de secours actif');
  expect(d.labels).toEqual(expect.arrayContaining(['Vers Nord', 'Clients DHCP', 'Nomades (VPN SSL)']));
});

test('réseau joint par un VPN et par une route statique : dessiné une seule fois, les flux gardent leur extrémité', async ({ localPage: page }) => {
  const add = `
config vpn ipsec phase1-interface
    edit "VPN-ROUTE"
        set interface "wan1"
        set remote-gw 203.0.113.222
    next
end
config firewall address
    edit "NET-PRESTA"
        set subnet 172.31.9.0 255.255.255.0
    next
end
config router static
    edit 91
        set dst 172.31.9.0 255.255.255.0
        set device "VPN-PRESTA"
    next
    edit 92
        set dst 172.31.44.0 255.255.255.0
        set device "VPN-ROUTE"
    next
end
config firewall policy
    edit 901
        set name "Vers prestataire"
        set srcintf "lan"
        set dstintf "VPN-PRESTA"
        set srcaddr "all"
        set dstaddr "NET-PRESTA"
        set action accept
        set schedule "always"
        set service "HTTPS"
    next
end
`;
  await go(page, FILES.filter(f => /SIEGE/.test(f.path)).map(f => f.name === 'FW-SIEGE.conf' ? { ...f, text: f.text + add } : f));
  const d = await page.evaluate(() => {
    const I = S.doc.pages.flatMap(p => p.items), ids = new Set(I.map(i => i.id)), n = I.filter(i => i.kind === 'node' && /^(cloud|building)$/.test(i.icon)), ends = I.filter(i => i.kind === 'conn').flatMap(c => [c.from.id, c.to.id]).filter(Boolean), f = S.doc.flows.find(f => f.name === 'Vers prestataire');
    return { far: n.map(x => [x.icon, x.label, x.sub]).sort((a, b) => a[1].localeCompare(b[1])), vpn: I.filter(i => i.media === 'vpn').length, lost: ends.filter(i => !ids.has(i)).length, dup: I.length - ids.size, dst: f && FLOWS.eName(f.dst), checks: runChecks().map(x => x.msg).filter(m => /aucun chemin|en double/.test(m)), zones: S.doc.pages.flatMap(p => p.items.filter(z => z.kind === 'zone' && /distant/.test(z.label)).map(z => [z.label, p.items.filter(n => n.kind === 'node' && zoneOfNode(n, p) === z).map(n => n.label)])), dead: S.doc.flows.flatMap(f => [f.src, f.dst]).filter(e => e && e.id && !ids.has(e.id)).length };
  });
  expect(d.far).toEqual([['building', 'VPN-DEPOT', '172.20.5.0/24'], ['building', 'VPN-LYON', '192.168.1.0/24'], ['building', 'VPN-PRESTA', '172.31.9.0/24'], ['building', 'VPN-ROUTE', '172.31.44.0/24']]);
  expect(d.vpn).toBe(4);
  expect([d.lost, d.dup, d.dead]).toEqual([0, 0, 0]);
  // la zone du réseau distant ne reste que si un flux s'en sert : elle contient alors le site
  expect(d.dst).toBe('Réseau distant 172.31.9.0/24 (172.31.9.0/24)');
  expect(d.zones).toEqual([['Réseau distant 172.31.9.0/24', ['VPN-PRESTA']]]);
  expect(d.checks).toEqual([]);
});
