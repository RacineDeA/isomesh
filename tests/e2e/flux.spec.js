// Matrice des flux entre zones : brouillon depuis le schéma, contrôles inspirés des recommandations de l'ANSSI
// (flux justifiés, restreints, revus, chiffrés, exposition via une DMZ), enregistrement avec le schéma et export CSV.
const { test, expect } = require('./fixtures');
const fs = require('fs');

const ready = (page, id) => page.waitForFunction(i => NET.diag === i && !NET.first && S.doc && !HOME.isOpen(), id);
const serverDoc = async (u, id) => (await u.api.get('/api/diagrams/' + id)).json();

// Internet — pare-feu — DMZ (web) — pare-feu interne — LAN (base de données)
const DOC = { v: 1, title: 'Flux', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items: [
  { kind: 'zone', id: 'dmz', x: 6, y: 0, w: 6, h: 6, label: 'DMZ', cidr: '10.0.1.0/24' },
  { kind: 'zone', id: 'lan', x: 16, y: 0, w: 6, h: 6, label: 'LAN', cidr: '10.0.2.0/24' },
  { kind: 'node', id: 'net', icon: 'globe', x: 0, y: 2, label: 'Internet' },
  { kind: 'node', id: 'fw1', icon: 'firewall', x: 3, y: 2, label: 'FW-EXT' },
  { kind: 'node', id: 'web', icon: 'server', x: 8, y: 2, label: 'WEB-01', info: { ip: '10.0.1.10' } },
  { kind: 'node', id: 'fw2', icon: 'firewall', x: 13, y: 2, label: 'FW-INT' },
  { kind: 'node', id: 'db', icon: 'database', x: 18, y: 2, label: 'BDD-01', info: { ip: '10.0.2.20' } },
  { kind: 'conn', id: 'c1', from: { id: 'net' }, to: { id: 'fw1' } }, { kind: 'conn', id: 'c2', from: { id: 'fw1' }, to: { id: 'web' } },
  { kind: 'conn', id: 'c3', from: { id: 'web' }, to: { id: 'fw2' } }, { kind: 'conn', id: 'c4', from: { id: 'fw2' }, to: { id: 'db' } } ] }] };

test('matrice des flux : brouillon depuis le schéma, contrôles ANSSI, enregistrée avec le schéma, export CSV', async ({ srv, openAs }) => {
  const r = await srv.admin.api.post('/api/diagrams', { data: { title: 'Flux', doc: DOC } }); const id = (await r.json()).id;
  let page = await openAs(srv.admin, '#d=' + id);
  await ready(page, id);

  // zones voisines sur le schéma, et par quel équipement
  const reach = await page.evaluate(() => [...FLOWS.reach().values()].map(x => [FLOWS.zName(x.a), FLOWS.zName(x.b), x.via.join(',')]).sort());
  expect(reach).toEqual([['DMZ', 'LAN', 'FW-INT'], ['Internet', 'DMZ', 'FW-EXT']].sort());

  // brouillon : une ligne par paire de zones reliées, avec le pare-feu trouvé sur le chemin
  await page.evaluate(() => openInventory('flux'));
  await page.click('[data-fla="draft"]');
  await expect(page.locator('.fl-t tbody tr')).toHaveCount(2); // 2 flux, chacun sous sa zone source
  await expect(page.locator('.fl-grp h4')).toHaveText(['Depuis Internet', 'Depuis DMZ']); // de la zone la moins sûre à la plus sensible
  await expect(page.locator('.fl-final')).toContainText('Tout flux non listé ci-dessus est interdit');
  let fl = await page.evaluate(() => S.doc.flows.map(f => [f.name, f.via]));
  expect(fl.map(x => x[1]).sort()).toEqual(['fw1', 'fw2']);

  // les brouillons sont signalés : sans justification et sans port
  let ck = await page.evaluate(() => FLOWS.checks().map(c => c.msg).join('\n'));
  expect(ck).toContain('pas de justification'); expect(ck).toContain('ports « any »');

  // compléter un flux par le formulaire : Internet → DMZ en HTTPS, justifié
  await page.click('[data-flv="list"]');
  await page.locator('[data-fle]').first().click();
  await page.fill('[data-ff="ports"]', '443');
  await page.selectOption('[data-ff="enc"]', 'oui');
  await page.fill('[data-ff="why"]', 'Site public de commande');
  await page.click('[data-ffok]');
  // un flux risqué : Telnet depuis Internet directement vers le LAN, revue dépassée
  await page.evaluate(() => { const l = clone(S.doc.flows); l.push({ id: 'bad', name: 'Telnet admin', src: { t: 'internet' }, dst: { t: 'node', id: 'db' }, proto: 'TCP', ports: '23', act: 'allow', why: 'Prestataire', review: '2020-01-01', on: true }); FLOWS.save(l); });
  ck = await page.evaluate(() => FLOWS.checks().filter(c => c.flow === 'bad').map(c => c.msg).join('\n'));
  expect(ck).toContain('protocole en clair (Telnet)');
  expect(ck).toContain('placé en DMZ');
  expect(ck).toContain('date de revue dépassée');
  expect(ck).not.toContain('aucun chemin dessiné'); // Internet → DMZ → LAN : chemin existant, même en traversant la DMZ
  // les contrôles du schéma les reprennent
  expect(await page.evaluate(() => runChecks().some(c => /Telnet admin/.test(c.msg)))).toBe(true);

  // matrice : Internet → DMZ autorisé (1), DMZ ↔ LAN encore à compléter
  await page.click('[data-flv="matrix"]');
  await expect(page.locator('[data-flc="internet|dmz"]')).toHaveClass(/ok/);
  // matrice interactive : un clic sur la case ouvre ses flux à droite, un double-clic sur une case vide ouvre un nouveau flux
  await page.click('[data-flc="internet|dmz"]');
  await expect(page.locator('#flDet')).toContainText('Internet → DMZ');
  await expect(page.locator('#flDet .fl-card')).toContainText('Site public de commande');
  await page.dblclick('[data-flc="lan|internet"]');
  await expect(page.locator('[data-ff="src"]')).toHaveValue('zone:lan');
  await expect(page.locator('[data-ff="dst"]')).toHaveValue('internet');
  await page.click('[data-ffx]');
  await expect(page.locator('.fl-m')).toBeVisible(); // « Annuler » ramène à la matrice

  // enregistré avec le schéma, et toujours là quand le serveur le relit depuis le disque
  await expect.poll(async () => ((await serverDoc(srv.admin, id)).flows || []).length).toBe(3);
  await page.close();
  await new Promise(r => setTimeout(r, 300));
  page = await openAs(srv.admin, '#d=' + id); await ready(page, id);
  expect(await page.evaluate(() => S.doc.flows.find(f => f.ports === '443').why)).toBe('Site public de commande');

  // export CSV : colonnes des flux logiques de Mercator, et la règle finale
  await page.evaluate(() => openInventory('flux'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-fla="csv"]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  expect(csv).toContain('name;source_zone;source_ip_range;dest_zone;dest_ip_range;protocol;dest_port;action');
  expect(csv).toContain('Internet;0.0.0.0/0;DMZ;10.0.1.0/24;TCP;443;permit');
  expect(csv).toMatch(/Règle finale;\*;0\.0\.0\.0\/0;\*;0\.0\.0\.0\/0;IP;;deny/);
});

test('matrice des flux : neuf zones aux noms longs se voient en entier, sans défilement horizontal, cases à leur taille', async ({ localPage: page }) => {
  const names = ['Siège · Postes de travail', 'Siège · Serveurs', 'DMZ · Services publiés', 'Siège · Invités (accès Internet seul)', 'Siège · Administration réseau',
    'Liaison cœurs → pare-feu', 'Agence · Postes de travail', 'Liaison pare-feu → routeur Internet'];
  const items = names.map((label, i) => ({ kind: 'zone', id: 'z' + i, x: i * 8, y: 0, w: 6, h: 6, label, cidr: `10.0.${i}.0/24` }));
  items.push({ kind: 'node', id: 'net', icon: 'globe', x: 0, y: 10, label: 'Internet' });
  await page.evaluate(d => loadDoc(d), { v: 1, title: 'Lab', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items }] });
  await page.evaluate(() => openInventory('flux'));
  await expect(page.locator('.fl-m thead th.fl-h')).toHaveCount(9);
  const m = await page.evaluate(() => { const g = document.querySelector('.fl-grid'); return { over: g.scrollWidth - g.clientWidth, cell: document.querySelector('.fl-c').getBoundingClientRect().width }; });
  expect(m.over).toBeLessThanOrEqual(1);
  expect(m.cell).toBeGreaterThanOrEqual(118); // les cases gardent leur taille : ce sont les en-têtes qui passent à la ligne
  await expect(page.locator('.fl-wrap')).toHaveClass(/stack/); // la vue d'ensemble passe sous la matrice
  // une case choisie : son détail s'affiche sous la matrice
  await page.locator('td[data-flc="z0|z1"]').click();
  await expect(page.locator('#flDet')).toContainText('Siège · Serveurs');
});

test('matrice des flux : sur une petite matrice, le détail d\'une case s\'affiche à droite du tableau', async ({ localPage: page }) => {
  const items = ['Utilisateurs', 'Serveurs', 'DMZ'].map((label, i) => ({ kind: 'zone', id: 'z' + i, x: i * 8, y: 0, w: 6, h: 6, label, cidr: `10.0.${i}.0/24` }));
  await page.evaluate(d => loadDoc(d), { v: 1, title: 'Lab', customIcons: [], pages: [{ id: 'p1', name: 'Page 1', items }] });
  await page.evaluate(() => openInventory('flux'));
  await page.locator('td[data-flc="z0|z1"]').click();
  await expect(page.locator('#flDet')).toContainText('Serveurs');
  await expect(page.locator('.fl-wrap')).not.toHaveClass(/stack/);
  const t = await page.locator('.fl-m').boundingBox(), d = await page.locator('#flDet').boundingBox();
  expect(d.x).toBeGreaterThanOrEqual(t.x + t.width);
  expect(Math.abs(d.y - t.y)).toBeLessThan(20);
});

test('matrice des flux : un « any → any » autorisé apparaît dans chaque case, la règle « Implicit Deny » d\'un CSV n\'est pas importée', async ({ localPage: page }) => {
  await page.evaluate(d => loadDoc(d), DOC);
  const fs = require('fs'), os = require('os'), path = require('path');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flux-')), 'regles.csv');
  fs.writeFileSync(f, 'Export pare-feu\nName;Source;Destination;Service;Action\nTout ouvert;all;all;ALL;ACCEPT\nImplicit Deny;all;all;ALL;DENY\n');
  await page.evaluate(() => { S.doc.flows = []; commit(); openInventory('flux'); $('#toast').textContent = ''; });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-fla="csvin"]').click()]);
  await fc.setFiles([f]);
  await page.waitForFunction(() => /flux importé/.test($('#toast').textContent));
  expect(await page.evaluate(() => S.doc.flows.map(f => [f.name, f.act, f.src.t, f.dst.t]))).toEqual([['Tout ouvert', 'allow', 'any', 'any']]);
  await page.click('[data-flv="matrix"]');
  // DMZ, LAN, Internet : 9 cases, toutes autorisées, aucune « à documenter »
  await expect(page.locator('td.fl-c.ok')).toHaveCount(9);
  await expect(page.locator('td.fl-c.gap')).toHaveCount(0);
});

test('matrice des flux : export CSV de politique FortiGate, objets et services résolus avec les sections du fichier', async ({ localPage: page }) => {
  await page.evaluate(d => loadDoc(d), DOC);
  await page.evaluate(() => { S.doc.flows = []; commit(); openInventory('flux'); $('#toast').textContent = ''; });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-fla="csvin"]').click()]);
  await fc.setFiles([require('path').join(__dirname, '../../exemples/fortigate-politique-fictive.csv')]);
  await page.waitForFunction(() => /flux importé/.test($('#toast').textContent));
  expect(await page.evaluate(() => $('#toast').textContent)).toContain('9 flux importé(s)');
  expect(await page.evaluate(() => $('#toast').textContent)).toContain('zones créées pour les interfaces sans zone : « INVITES »');
  const got = await page.evaluate(() => S.doc.flows.map(f => [f.name, f.act, FLOWS.eName(f.src), FLOWS.eName(f.dst), f.proto, f.ports]));
  expect(got).toEqual([
    ['LAN > WAN Web', 'allow', 'LAN (10.0.2.0/24)', 'Internet', 'TCP', '80, 443'],
    ['LAN > WAN DNS NTP', 'allow', 'LAN (10.0.2.0/24)', 'Internet', 'TCP/UDP', '53, 123'],
    ['Téléphonie sortante', 'allow', '10.0.2.30/32', 'Internet', 'TCP/UDP', '5070'],
    ['Téléphonie entrante', 'allow', 'Internet', '10.0.2.30/32', 'UDP', '5070'],
    ['Supervision', 'allow', 'LAN (10.0.2.0/24)', 'Internet', 'TCP', '9443'],
    ['DMZ > LAN base', 'allow', 'WEB-01', 'BDD-01', 'TCP', '3306'],
    ['VPN vers LAN', 'allow', '10.212.134.192/27', 'LAN (10.0.2.0/24)', 'TCP', '445, 3389'],
    ['Invités > WAN', 'allow', 'INVITES', 'Internet', 'IP', ''],
    ['Politique par défaut', 'deny', 'LAN (10.0.2.0/24)', 'Internet', 'IP', '']]);
  // la zone de l'interface est sur le schéma, en pointillés ; « lan » ne se rattache pas à une zone « VLAN … » par erreur
  expect(await page.evaluate(() => page().items.filter(i => i.kind === 'zone').map(z => [z.label, !!z.dashed]))).toEqual([['INVITES', true], ['DMZ', false], ['LAN', false]]);
});

test('matrice des flux : export CSV FortiGate dont les groupes se citent en boucle, repris sans figer la page', async ({ localPage: page }) => {
  const N = 40, G = [...Array(N).keys()], L = c => c.map(x => `"${x}"`).join(',');
  const csv = [L(['#', 'Name', 'From', 'To', 'Source', 'Destination', 'Service', 'Action']), L(['1', 'Boucle', 'lan', 'wan1', 'GRP-0', 'all', 'GSVC-0', 'Accept']), '',
    L(['Address']), L(['', 'Name', 'Type', 'Details']), ...G.map(i => L(['', 'HOTE-' + i, 'Address', `IP/MASK:10.0.9.${i + 1}/255.255.255.255`])),
    ...G.map(i => L(['', 'GRP-' + i, 'Address Group', ['HOTE-' + i, ...G.map(j => 'GRP-' + j)].join(', ')])), '',
    L(['Service']), L(['', 'Name', 'Type', 'Details']), ...G.map(i => L(['', 'SVC-' + i, 'Service', 'TCP/' + (8000 + i)])),
    ...G.map(i => L(['', 'GSVC-' + i, 'Firewall Group', ['SVC-' + i, ...G.map(j => 'GSVC-' + j)].join(', ')]))].join('\n');
  const r = await page.evaluate(t => { S.doc.flows = []; const t0 = performance.now(); FLOWCSV.apply(parseCSV(t), 'boucle.csv');
    return { ms: performance.now() - t0, src: S.doc.flows.map(f => FLOWS.eName(f.src)), ports: [...new Set(S.doc.flows.map(f => f.ports))] }; }, csv);
  expect(r.src).toEqual(G.map(i => `10.0.9.${i + 1}/32`));
  expect(r.ports).toEqual([G.map(i => 8000 + i).join(', ')]);
  expect(r.ms).toBeLessThan(5000);
});

test('matrice des flux : un bouton supprime d\'un coup tous les flux de la liste (ou ceux de la case filtrée), annulable', async ({ localPage: page }) => {
  await page.evaluate(d => loadDoc(d), DOC);
  await page.evaluate(() => { S.doc.flows = []; commit(); openInventory('flux'); $('#toast').textContent = ''; });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-fla="csvin"]').click()]);
  await fc.setFiles([require('path').join(__dirname, '../../exemples/fortigate-politique-fictive.csv')]);
  await page.waitForFunction(() => /flux importé/.test($('#toast').textContent));
  await expect(page.locator('[data-fla="clear"]')).toHaveText('🗑 Supprimer tous les flux (9)');
  // « Annuler » ne supprime rien
  await page.click('[data-fla="clear"]');
  await page.click('#uiDlg [data-dlg="0"]');
  expect(await page.evaluate(() => S.doc.flows.length)).toBe(9);
  await page.click('[data-fla="clear"]');
  await page.click('#uiDlg [data-dlg="1"]');
  await expect.poll(() => page.evaluate(() => S.doc.flows.length)).toBe(0);
  await expect(page.locator('[data-fla="clear"]')).toHaveCount(0);
  // Ctrl+Z les ramène
  await page.evaluate(() => undo());
  expect(await page.evaluate(() => S.doc.flows.length)).toBe(9);
});

test('matrice des flux épurée : un même réseau dans deux zones ne fait qu\'une ligne, les règles « Tout » sont listées une fois au-dessus', async ({ localPage: page }) => {
  // le même réseau importé deux fois (pare-feu sur une page, switchs sur une autre) : deux zones, une seule ligne
  const doc = JSON.parse(JSON.stringify(DOC));
  doc.pages.push({ id: 'p2', name: 'Switchs', items: [
    { kind: 'zone', id: 'lan2', x: 0, y: 0, w: 6, h: 6, label: 'VLAN 1 — default', cidr: '10.0.2.0/24', color: '#22c55e' },
    { kind: 'node', id: 'pc', icon: 'pc', x: 2, y: 2, label: 'PC-01', info: { ip: '10.0.2.50' } }] });
  doc.flows = [
    { id: 'f1', name: 'Web', src: { t: 'zone', id: 'lan2' }, dst: { t: 'internet' }, proto: 'TCP', ports: '443', act: 'allow', why: 'Navigation', on: true },
    { id: 'f2', name: 'Admin', src: { t: 'node', id: 'pc' }, dst: { t: 'zone', id: 'dmz' }, proto: 'TCP', ports: '22', act: 'allow', why: 'Admin', on: true },
    { id: 'g1', name: 'DMZ → LAN', src: { t: 'any' }, dst: { t: 'zone', id: 'lan' }, proto: 'IP', ports: '', act: 'deny', on: true },
    { id: 'g2', name: 'Interdit', src: { t: 'any' }, dst: { t: 'any' }, proto: 'IP', ports: '', act: 'deny', on: true }];
  await page.evaluate(d => loadDoc(d), doc);
  await page.evaluate(() => openInventory('flux'));
  await expect(page.locator('.fl-m thead th.fl-h')).toHaveCount(3); // DMZ, LAN (+ VLAN 1 — default), Internet
  await expect(page.locator('.fl-m thead th[data-flh="lan"]')).toHaveAttribute('title', /VLAN 1 — default/);
  // les flux de l'autre zone et de sa machine tombent dans la ligne commune
  await expect(page.locator('[data-flc="lan|internet"] .fl-s')).toHaveText('HTTPS');
  await expect(page.locator('[data-flc="lan|dmz"] .fl-s')).toHaveText('SSH');
  // les interdictions « Tout » ne s'affichent pas dans chaque case : une seule mention au-dessus
  await expect(page.locator('.fl-c .fl-x')).toHaveCount(0);
  await expect(page.locator('.fl-glob')).toContainText('2 interdiction(s) « any »');
  // les contrôles signalent les deux zones du même réseau
  expect(await page.evaluate(() => FLOWS.checks().some(c => /Même réseau 10\.0\.2\.0\/24/.test(c.msg) && /VLAN 1 — default/.test(c.msg)))).toBe(true);
});

test('import SonicWall : les règles d\'une zone sans interface ne deviennent pas « Tout »', async ({ localPage: page }) => {
  const r = await page.evaluate(() => {
    const d = { host: 'FW', ifs: [{ name: 'X0', zone: 'LAN', addrs: [{ ip: '10.0.2.1', len: 24 }] }], wanIf: new Set(), rules: [
      { name: 'DMZ → LAN', zfrom: 'DMZ', zto: 'LAN', from: [], to: ['X0'], src: [{ any: true }], dst: [{ any: true }], svc: [{ p: 'IP', ports: [] }], act: 'deny' },
      { name: 'LAN → WAN', zfrom: 'LAN', zto: 'WAN', from: ['X0'], to: [], toWan: true, src: [{ any: true }], dst: [{ any: true }], svc: [{ p: 'TCP', ports: ['443'] }], act: 'allow' }] };
    const x = CFGIMP.flowsFor([d], { zones: [{ id: 'z', cidr: '10.0.2.0/24' }], nodeOf: () => null, via: () => '' });
    return { n: x.flows.length, any: x.flows.some(f => f.src.t === 'any' || f.dst.t === 'any'), idle: x.idle };
  });
  expect(r).toEqual({ n: 1, any: false, idle: ['DMZ'] });
});

test('matrice des flux lisible : zones rangées par niveau de confiance, services dans les cases, liste groupée par source ou destination', async ({ localPage: page }) => {
  const doc = JSON.parse(JSON.stringify(DOC));
  doc.pages[0].items.push(
    { kind: 'zone', id: 'adm', x: 26, y: 0, w: 6, h: 6, label: 'Administration', cidr: '10.0.99.0/24' },
    { kind: 'zone', id: 'wifi', x: 34, y: 0, w: 6, h: 6, label: 'Wi-Fi invités', cidr: '10.0.90.0/24' });
  doc.flows = [
    { id: 'a', name: 'Web', src: { t: 'internet' }, dst: { t: 'zone', id: 'dmz' }, proto: 'TCP', ports: '443', act: 'allow', enc: 'oui', why: 'Site public', on: true },
    { id: 'b', name: 'Dépôt', src: { t: 'internet' }, dst: { t: 'zone', id: 'dmz' }, proto: 'TCP', ports: '21', act: 'allow', enc: 'non', why: 'Dépôt de fichiers des partenaires', on: true },
    { id: 'c', name: 'Annuaire', src: { t: 'node', id: 'web' }, dst: { t: 'zone', id: 'lan' }, proto: 'TCP', ports: '389 445 3389 22', act: 'allow', enc: 'oui', why: 'AD', on: true },
    { id: 'd', name: 'Isolement', src: { t: 'zone', id: 'wifi' }, dst: { t: 'zone', id: 'lan' }, proto: 'IP', ports: '', act: 'deny', on: true },
    { id: 'e', name: 'Admin', src: { t: 'zone', id: 'adm' }, dst: { t: 'any' }, proto: 'TCP', ports: '22', act: 'allow', enc: 'oui', why: 'Administration', on: true }];
  await page.evaluate(d => loadDoc(d), doc);
  await page.evaluate(() => openInventory('flux'));
  // Internet, puis les zones exposées (DMZ, invités), puis l'interne, puis l'administration
  await expect(page.locator('.fl-m thead th.fl-h b')).toHaveText(['🌐 Internet', 'DMZ', 'Wi-Fi invités', 'LAN', 'Administration']);
  await expect(page.locator('.fl-m thead th.fl-h .fl-tier')).toHaveText(['Extérieur', 'Exposé', 'Exposé', 'Interne', 'Sensible']);
  // les services se lisent dans la case ; FTP en clair est orange
  await expect(page.locator('[data-flc="internet|dmz"] .fl-s')).toHaveText(['HTTPS', 'FTP']);
  await expect(page.locator('[data-flc="internet|dmz"] .fl-s.w')).toHaveText('FTP');
  await expect(page.locator('[data-flc="dmz|lan"] .fl-s')).toHaveText(['LDAP', 'SMB', 'RDP', '+1']);
  await expect(page.locator('[data-flc="wifi|lan"] .fl-deny')).toHaveText('Interdit');
  // la règle « Tout » de l'administration : pastilles en pointillé dans sa ligne
  await expect(page.locator('[data-flc="adm|lan"] .fl-s.g')).toHaveText('SSH');
  await expect(page.locator('[data-flc="lan|lan"] .fl-intra')).toHaveCount(1);

  // liste : un tableau par zone source, la machine précise sous sa zone, les alertes sous la justification
  await page.click('[data-flv="list"]');
  await expect(page.locator('.fl-grp h4')).toHaveText(['Depuis Internet', 'Depuis DMZ', 'Depuis Wi-Fi invités', 'Depuis Administration']);
  await expect(page.locator('.fl-grp').nth(1)).toContainText('depuis WEB-01');
  await expect(page.locator('.fl-grp').nth(0).locator('.fl-act.w')).toHaveCount(1);
  await expect(page.locator('.fl-grp').nth(0)).toContainText('protocole en clair (FTP)');
  await expect(page.locator('.fl-grp').nth(3)).toContainText('any');
  await expect(page.locator('.fl-final')).toContainText('Tout flux non listé ci-dessus est interdit');
  // filtre « À vérifier », puis groupement par destination
  await page.click('[data-fllf="deny"]');
  await expect(page.locator('.fl-t tbody tr')).toHaveCount(1);
  await expect(page.locator('[data-fla="clear"]')).toHaveText('🗑 Supprimer ces 1 flux');
  await page.click('[data-fllf="all"]');
  await page.click('[data-flby="dst"]');
  await expect(page.locator('.fl-grp h4')).toHaveText(['Vers DMZ', 'Vers LAN', 'Vers any']);
});
