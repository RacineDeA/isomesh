// Comparaisons : un nouveau scan Nmap (ou un inventaire CSV) face au schéma ouvert, et deux versions d'un même schéma
const { test, expect } = require('./fixtures');

const blank = title => ({ v: 1, title, pages: [{ id: 'p1', name: 'Page 1', items: [] }], customIcons: [] });
async function createDiagram(u, title, doc = blank(title)) {
  const r = await u.api.post('/api/diagrams', { data: { title, doc } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()).id;
}
const serverDoc = async (u, id) => (await u.api.get('/api/diagrams/' + id)).json();
const ready = (page, id) => page.waitForFunction(i => NET.diag === i && !NET.first && S.doc && !HOME.isOpen(), id);
const nodes = d => d.pages.flatMap(p => p.items.filter(i => i.kind === 'node'));

// scan Nmap minimal : [ip, nom d'hôte, OS]
const nmap = hosts => `<?xml version="1.0"?><nmaprun scanner="nmap" args="nmap -sn 10.0.10.0/24">${hosts.map(([ip, hn, os]) =>
  `<host><status state="up"/><address addr="${ip}" addrtype="ipv4"/><hostnames>${hn ? `<hostname name="${hn}"/>` : ''}</hostnames>${os ? `<os><osmatch name="${os}" accuracy="95"/></os>` : ''}</host>`).join('')}</nmaprun>`;

test('nouveau scan Nmap : nouveaux, changés et disparus, appliqués après validation', async ({ srv, openAs }) => {
  const id = await createDiagram(srv.admin, 'Réseau du labo');
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  // premier scan : le plan est généré
  await page.evaluate(x => importNmap(x, 'scan-1.xml'), nmap([['10.0.10.1', 'gw.lab', ''], ['10.0.10.10', 'srv-a.lab', 'Debian 11'], ['10.0.10.11', 'srv-b.lab', 'Debian 12'], ['10.0.20.5', 'pc-1.lab', '']]));
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).filter(n => /srv-/.test(n.label)).length).toBe(2);
  // second scan : srv-a a changé d'IP et d'OS, srv-b a disparu, srv-c est nouveau ; pc-1 est hors des sous-réseaux scannés
  await page.evaluate(x => importNmap(x, 'scan-2.xml'), nmap([['10.0.10.1', 'gw.lab', ''], ['10.0.10.20', 'srv-a.lab', 'Debian 12'], ['10.0.10.12', 'srv-c.lab', '']]));
  const panel = page.locator('#cmpPanel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.chip.add')).toContainText('+1');
  await expect(panel.locator('.chip.mod')).toContainText('~1');
  await expect(panel.locator('.chip.del')).toContainText('−1');
  await expect(panel.locator('.cmp-row.mod')).toContainText('10.0.10.10');
  await expect(panel.locator('.cmp-row.mod')).toContainText('10.0.10.20');
  await expect(panel).not.toContainText('pc-1');
  // repères sur le schéma : orange pour srv-a, rouge pour srv-b
  expect(await page.evaluate(() => [...S.mark.values()].sort().join(','))).toBe('del,mod');
  await expect(page.locator('#gContent .mk-mod').first()).toBeAttached();
  await panel.locator('[data-cmpok]').click();
  await expect(panel).toBeHidden();
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).some(n => n.label === 'srv-c')).toBe(true);
  const d = await serverDoc(srv.admin, id), all = nodes(d), by = l => all.find(n => n.label === l);
  expect(by('srv-a').info.ip).toBe('10.0.10.20');
  expect(by('srv-a').info.os).toBe('Debian 12');
  expect(by('srv-b').info.status).toBe('down');
  expect(by('pc-1').info.status || '').not.toBe('down');
  const srvBid = by('srv-b').id;
  // srv-c est relié au switch de sa zone
  const sw = d.pages.flatMap(p => p.items).find(i => i.kind === 'conn' && i.from.id === by('srv-c').id);
  expect(all.find(n => n.id === sw.to.id).icon).toBe('switch');
  expect(await page.evaluate(() => S.mark)).toBeNull();
  // troisième scan : srv-b répond de nouveau, il repasse en service
  await page.evaluate(x => importNmap(x, 'scan-3.xml'), nmap([['10.0.10.1', 'gw.lab', ''], ['10.0.10.20', 'srv-a.lab', 'Debian 12'], ['10.0.10.12', 'srv-c.lab', ''], ['10.0.10.11', 'srv-b.lab', 'Debian 12']]));
  await expect(panel.locator('.cmp-row.mod')).toContainText('Hors service');
  await panel.locator('[data-cmpok]').click();
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).find(n => n.id === srvBid).info.status).toBe('ok');
});

test('comparaison de scan : on peut refuser une ligne, retirer les disparus, ou revenir à l\'import sur une nouvelle page', async ({ srv, openAs }) => {
  const id = await createDiagram(srv.admin, 'Réseau 2');
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  await page.evaluate(x => importNmap(x, 'a.xml'), nmap([['10.0.30.1', 'gw', ''], ['10.0.30.10', 'nas.lab', ''], ['10.0.30.11', 'cam.lab', '']]));
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).some(n => n.label === 'cam')).toBe(true);
  await page.evaluate(x => importNmap(x, 'b.xml'), nmap([['10.0.30.1', 'gw', ''], ['10.0.30.12', 'printer.lab', '']]));
  const panel = page.locator('#cmpPanel');
  await expect(panel.locator('.cmp-row')).toHaveCount(3);
  // on refuse le nouvel équipement, on retire les disparus du schéma
  await panel.locator('.cmp-row.add input[type=checkbox]').uncheck();
  await panel.locator('[data-delmode]').selectOption('rm');
  await expect(panel.locator('[data-cmpok]')).toContainText('(2)');
  await panel.locator('[data-cmpok]').click();
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).some(n => n.label === 'nas')).toBe(false);
  const d = await serverDoc(srv.admin, id);
  expect(nodes(d).some(n => n.label === 'cam' || n.label === 'printer')).toBe(false);
  // plus aucune liaison ne pointe vers un équipement retiré
  const ids = new Set(nodes(d).map(n => n.id));
  expect(d.pages.flatMap(p => p.items).filter(i => i.kind === 'conn').every(c => ids.has(c.from.id) && ids.has(c.to.id))).toBe(true);
  // « Nouvelle page » : l'ancien comportement (plan généré à côté)
  const pages = d.pages.length;
  await page.evaluate(x => importNmap(x, 'c.xml'), nmap([['10.0.30.1', 'gw', ''], ['10.0.30.13', 'nvr.lab', '']]));
  await panel.locator('[data-cmpnew]').click();
  await expect.poll(async () => (await serverDoc(srv.admin, id)).pages.length).toBe(pages + 1);
});

test('comparer une version : ajouts, modifications, suppressions et leurs auteurs', async ({ srv, openAs }) => {
  const nina = await srv.user('nina', 'Nina Faure');
  const doc = blank('Versions');
  doc.pages[0].items = [
    { kind: 'node', id: 'na', icon: 'server', x: 0, y: 0, label: 'SRV-A', info: { ip: '10.0.0.10' } },
    { kind: 'node', id: 'nb', icon: 'server', x: 3, y: 0, label: 'SRV-B' },
  ];
  const id = await createDiagram(srv.admin, 'Versions', doc);
  expect((await srv.admin.api.put(`/api/diagrams/${id}/access`, { data: { team: 'none', users: { [nina.id]: 'edit' } } })).ok()).toBe(true);
  const v1 = await (await srv.admin.api.post(`/api/diagrams/${id}/versions`, { data: { name: 'Avant travaux' } })).json();
  // Nina modifie le schéma depuis son navigateur
  const page = await openAs(nina, '#d=' + id);
  await ready(page, id);
  await page.evaluate(() => { const p = page(); p.items.find(i => i.id === 'na').info.ip = '10.0.0.20'; p.items = p.items.filter(i => i.id !== 'nb'); p.items.push(mkNode('firewall', 6, 0, { label: 'FW-01' })); commit(); render(); });
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).length).toBe(2);
  // l'administrateur compare la version « Avant travaux » avec l'état actuel
  const adm = await openAs(srv.admin, '#d=' + id);
  await ready(adm, id);
  await adm.evaluate(() => openVersions());
  await adm.click(`[data-vcmp="${v1.t}"]`);
  const panel = adm.locator('#cmpPanel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.cmp-row.add')).toContainText('FW-01');
  await expect(panel.locator('.cmp-row.mod')).toContainText('SRV-A');
  await expect(panel.locator('.cmp-row.mod')).toContainText('10.0.0.20');
  await expect(panel.locator('.cmp-row.del')).toContainText('SRV-B');
  await expect(panel.locator('.cmp-who')).toContainText('Nina Faure');
  await expect(panel.locator('.cmp-row.mod .cmp-by')).toContainText('Nina Faure');
  // l'élément supprimé est montré en fantôme, en lecture seule ; rien n'est modifié sur le serveur
  expect(await adm.evaluate(() => S.ro && S.doc.pages[0].items.some(i => i.id === 'nb'))).toBe(true);
  await expect(adm.locator('#gContent .mk-del')).not.toHaveCount(0);
  await panel.locator('[data-cmpx]').first().click();
  await expect(panel).toBeHidden();
  expect(await adm.evaluate(() => !S.preview && !S.doc.pages[0].items.some(i => i.id === 'nb'))).toBe(true);
  expect(nodes(await serverDoc(srv.admin, id)).map(n => n.label).sort()).toEqual(['FW-01', 'SRV-A']);
});

test('nouveau scan Nmap : le nom d\'hôte remplace un libellé resté en IP, jamais un libellé choisi à la main', async ({ srv, openAs }) => {
  const id = await createDiagram(srv.admin, 'Réseau 3');
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  // premier scan sans DNS inverse : les libellés sont des IP
  await page.evaluate(x => importNmap(x, 'a.xml'), nmap([['10.0.40.1', '', ''], ['10.0.40.2', '', ''], ['10.0.40.3', '', '']]));
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).some(n => n.label === '10.0.40.3')).toBe(true);
  // l'utilisateur renomme une machine à la main, et en écrit une autre en majuscules
  await page.evaluate(() => { const n = allNodes().find(x => x.n.label === '10.0.40.3').n; n.label = 'Borne accueil'; commit(); render(); });
  await page.evaluate(x => importNmap(x, 'b.xml'), nmap([['10.0.40.1', 'gw-invites.lab.local', ''], ['10.0.40.2', 'sw-core1-invites.lab.local', ''], ['10.0.40.3', 'borne-01.lab.local', '']]));
  const panel = page.locator('#cmpPanel');
  await expect(panel.locator('.cmp-row.mod')).toHaveCount(3);
  await panel.locator('[data-cmpok]').click();
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).some(n => n.label === 'gw-invites')).toBe(true);
  const all = nodes(await serverDoc(srv.admin, id)), labels = all.map(n => n.label);
  expect(labels).toContain('sw-core1-invites');
  expect(labels).toContain('Borne accueil');
  expect(labels).not.toContain('borne-01');
  expect(all.find(n => n.label === 'Borne accueil').info.hostname).toBe('borne-01.lab.local');
  // un libellé qui ne diffère du nom d'hôte que par la casse n'est pas touché
  await page.evaluate(() => { const n = allNodes().find(x => x.n.label === 'gw-invites').n; n.label = 'GW-INVITES'; commit(); render(); });
  const rows = await page.evaluate(x => scanDiff(nmapHosts(x), 'nmap').filter(r => r.f && r.f.some(f => f.k === 'label')).length, nmap([['10.0.40.1', 'gw-invites.lab.local', '']]));
  expect(rows).toBe(0);
});

test('serveurs nommés VSRV… : machines virtuelles à l\'import CSV, au scan Nmap et en comparaison', async ({ srv, openAs }) => {
  const id = await createDiagram(srv.admin, 'Réseau VM');
  const page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);
  // schéma déjà rempli avec un VSRV en « Serveur » (import d'avant la règle)
  await page.evaluate(() => { page().items.push(mkNode('server', 0, 0, { label: 'VSRVAD01', info: { ip: '10.0.50.10', hostname: 'VSRVAD01.corp.local' } })); commit(); render(); });
  const csv = 'Nom;Type;Hostname;IP;OS\nVSRVAD01;Serveur;VSRVAD01.corp.local;10.0.50.10;Windows Server 2022\nVSRV-FIC;Serveur;VSRV-FIC.corp.local;10.0.50.11;Windows Server 2022\nSRVPHYS01;Serveur;SRVPHYS01.corp.local;10.0.50.12;Windows Server 2022\nPC-01;Poste;PC-01.corp.local;10.0.50.100;Windows 11';
  await page.evaluate(c => importCSV(c, 'ad.csv', true), csv);
  const panel = page.locator('#cmpPanel');
  await expect(panel.locator('.cmp-row.mod')).toContainText('VSRVAD01');
  await expect(panel.locator('.cmp-row.mod')).toContainText('Machine virtuelle');
  await panel.locator('[data-cmpok]').click();
  await expect.poll(async () => nodes(await serverDoc(srv.admin, id)).length).toBe(4);
  const icon = async l => nodes(await serverDoc(srv.admin, id)).find(n => n.label === l).icon;
  expect(await icon('VSRVAD01')).toBe('vm');
  expect(await icon('VSRV-FIC')).toBe('vm');
  expect(await icon('SRVPHYS01')).toBe('server');
  expect(await icon('PC-01')).toBe('desktop');
  // scan Nmap et objets de pare-feu : même règle sur le nom
  expect(await page.evaluate(() => [guessIcon({ host: 'vsrv-web.corp.local', os: 'Microsoft Windows Server 2019', vendor: '', ports: [{ port: 443, name: 'https', product: '' }] }), VISIO.iconFrom('VSRVSQL', true), VISIO.iconFrom('SRV-SQL', true)])).toEqual(['vm', 'vm', 'server']);
});
