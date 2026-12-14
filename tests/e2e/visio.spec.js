// Import d'un dessin Microsoft Visio (.vsdx) : le plan est redessiné, une page Isomesh par page Visio.
// Fichier d'exemple : exemples/schema-visio-fictif.vsdx (fabriqué par tests/visio/fabriquer-vsdx-fictif.py, comme Visio l'enregistre)
const fs = require('fs');
const { test, expect, EX } = require('./fixtures');

const importer = async (page, file) => {
  await page.locator('#fAny').setInputFiles(file);
  await page.waitForFunction(() => /Visio/.test($('#toast').textContent));
};
const dump = page => page.evaluate(() => S.doc.pages.filter(p => !/web|VPN/.test(p.name)).map(p => {
  const by = id => p.items.find(i => i.id === id);
  return {
    name: p.name,
    nodes: Object.fromEntries(p.items.filter(i => i.kind === 'node').map(n => [n.label, { icon: n.icon, x: n.x, y: n.y, sub: n.sub, desc: n.desc, info: n.info, custom: n.custom }])),
    zones: p.items.filter(i => i.kind === 'zone').map(z => ({ label: z.label, cidr: z.cidr, x: z.x, y: z.y, w: z.w, h: z.h, dashed: z.dashed })),
    texts: p.items.filter(i => i.kind === 'text').map(t => t.text),
    conns: p.items.filter(i => i.kind === 'conn').map(c => ({ a: by(c.from.id).label, b: by(c.to.id).label, media: c.media, arrow: c.arrow, label: c.label, bw: c.bw })),
  };
}));

test('dessin Visio : équipements, données de forme, liaisons, zones et pages', async ({ localPage: page }) => {
  await importer(page, EX('schema-visio-fictif.vsdx'));
  expect(await page.evaluate(() => $('#toast').textContent)).toBe('Import Visio : 2 page(s), 17 équipement(s), 16 liaison(s), 2 zone(s)');
  const [siege, agence, ...reste] = await dump(page);
  expect(reste).toEqual([]);                       // la page d'arrière-plan n'est pas importée
  expect(siege.name).toBe('Siège Lyon');
  expect(agence.name).toBe('Agence Grenoble');
  expect(await page.evaluate(() => page().name)).toBe('Siège Lyon');   // on arrive sur la première page importée

  const N = siege.nodes;
  // icône : d'après le gabarit, précisée par le texte (serveur « Active Directory », nuage « Internet »)
  expect(Object.fromEntries(Object.entries(N).map(([k, v]) => [k, v.icon]))).toEqual({
    'Internet': 'globe', 'FW-01': 'firewall', 'SW-CORE': 'switch', 'SRV-AD01': 'ad', 'SRV-SQL01': 'database', 'SRV-FIC01': 'server', 'ERP': 'block',
    'PC-COMPTA-01': 'desktop', 'PORTABLE-DIR': 'laptop', 'AP-ETAGE1': 'wifi', 'IMP-ETAGE1': 'printer', 'PC-ACCUEIL': 'desktop',
  });
  // noms de gabarits du modèle « Diagramme de réseau - Simple » de Visio
  expect(await page.evaluate(() => ['Virtual PC', 'LCD Monitor', 'PDA'].map(n => VISIO.iconFrom(n)))).toEqual(['vm', 'desktop', 'mobile']);
  // données de forme Visio → fiche de l'équipement
  expect(N['FW-01'].info).toEqual({ ip: '10.0.0.254', model: 'FortiGate 60F' });
  expect(N['FW-01'].custom).toEqual([['Constructeur', 'Fortinet']]);
  expect(N['SRV-SQL01'].info).toEqual({ ip: '10.0.10.20', os: 'Windows Server 2019' });
  expect(N['SRV-SQL01'].custom).toEqual([['MAC', '00:15:5D:0A:14:20']]);
  // texte de la forme : nom, adresse IP reconnue, deuxième ligne en sous-titre
  expect(N['SW-CORE'].info.ip).toBe('10.0.0.2');
  expect(N['SW-CORE'].sub).toBe('{ip}');
  expect(N['SRV-AD01'].sub).toBe('Active Directory');
  // une étiquette posée sous une forme sans texte devient son nom (SRV-FIC01), un groupe fait à la main est ouvert (PC-ACCUEIL)
  expect(N['SRV-FIC01'].info.ip).toBe('10.0.10.30');
  expect(siege.texts).toEqual(['Réseau du siège — Lyon']);

  // disposition conservée : même ordre de gauche à droite et de haut en bas que dans Visio, sans chevauchement
  expect(N['Internet'].y).toBeLessThan(N['FW-01'].y);
  expect(N['FW-01'].y).toBeLessThan(N['SW-CORE'].y);
  expect(N['SRV-AD01'].x).toBeLessThan(N['SRV-SQL01'].x);
  expect(N['SRV-AD01'].y).toBe(N['SRV-SQL01'].y);
  expect(N['SRV-AD01'].y).toBeLessThan(N['SRV-FIC01'].y);
  expect(N['PC-COMPTA-01'].x).toBeLessThan(N['PORTABLE-DIR'].x);
  const pos = Object.values(N);
  for (const a of pos) for (const b of pos) if (a !== b) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual(2);

  // zones : conteneur Visio et cadre en pointillés, chacune autour de ses équipements
  const [z10, z20] = siege.zones;
  expect(z10).toMatchObject({ label: 'VLAN 10 — Serveurs (10.0.10.0/24)', cidr: '10.0.10.0/24', dashed: false });
  expect(z20).toMatchObject({ label: 'VLAN 20 — Postes', dashed: true });
  const dans = (z, n) => n.x >= z.x && n.x < z.x + z.w && n.y >= z.y && n.y < z.y + z.h;
  for (const k of ['SRV-AD01', 'SRV-SQL01', 'SRV-FIC01', 'ERP']) expect(dans(z10, N[k]), k).toBe(true);
  for (const k of ['PC-COMPTA-01', 'PORTABLE-DIR', 'AP-ETAGE1', 'IMP-ETAGE1', 'PC-ACCUEIL']) expect(dans(z20, N[k]), k).toBe(true);
  expect(dans(z10, N['SW-CORE']) || dans(z20, N['SW-CORE'])).toBe(false);

  // liaisons : connecteurs collés (même sur une forme dans un groupe), ligne simple non collée, type deviné, flèche et débit
  const C = siege.conns, find = (a, b) => C.find(c => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  expect(C.length).toBe(12);
  expect(find('Internet', 'FW-01')).toMatchObject({ media: 'fibre', label: 'Fibre', bw: '1 Gb/s', arrow: 'none' });
  expect(find('AP-ETAGE1', 'PORTABLE-DIR')).toMatchObject({ media: 'wifi' });
  expect(find('SW-CORE', 'ERP')).toMatchObject({ a: 'SW-CORE', b: 'ERP', arrow: 'end', label: 'HTTPS' });
  expect(find('SRV-SQL01', 'ERP')).toMatchObject({ label: 'ODBC', media: 'ethernet' });
  expect(find('SW-CORE', 'PC-ACCUEIL')).toBeTruthy();
  expect(find('R-GRE', 'Réseau MPLS opérateur')).toBeUndefined();
  expect(agence.conns.find(c => c.b === 'Réseau MPLS opérateur')).toMatchObject({ a: 'R-GRE', media: 'wan', label: 'Lien MPLS', bw: '100 Mb/s' });
  expect(agence.nodes['R-GRE']).toMatchObject({ icon: 'router', info: { ip: '10.1.0.1', model: 'ISR 1111' } });
  expect(Object.keys(agence.nodes).length).toBe(5);

  // le schéma importé s'affiche et passe les contrôles sans erreur
  await expect(page.locator('#gNodes [data-id]')).toHaveCount(12);
});

test('dessin Visio : anciens formats et fichiers abîmés refusés avec un message clair', async ({ localPage: page }) => {
  const tmp = require('os').tmpdir(), path = require('path'), before = await page.evaluate(() => S.doc.pages.length);
  const essai = async (nom, octets, attendu) => {
    const f = path.join(tmp, nom); fs.writeFileSync(f, octets);
    await page.evaluate(() => { $('#toast').textContent = '' });
    await page.locator('#fAny').setInputFiles(f);
    await expect.poll(() => page.evaluate(() => $('#toast').textContent)).toMatch(attendu);
  };
  await essai('ancien.vsd', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0]), /Ancien format Visio.*\.vsdx/);
  await essai('gabarit.vssx', Buffer.from('PK'), /gabarit ou un modèle Visio/);
  await essai('abime.vsdx', Buffer.from('ceci n\'est pas un zip'), /pas un dessin Visio lisible/);
  const vrai = fs.readFileSync(EX('schema-visio-fictif.vsdx'));
  await essai('coupe.vsdx', vrai.subarray(0, vrai.length >> 1), /pas un dessin Visio lisible/);
  // un document Word (.docx, même format d'archive) renommé : pas de pages Visio
  const docx = Buffer.from(vrai); for (let i = docx.indexOf('visio/'); i >= 0; i = docx.indexOf('visio/', i + 1)) docx.write('word/', i);
  await essai('word.vsdx', docx, /pas un dessin Visio lisible|Aucune forme/);
  expect(await page.evaluate(() => S.doc.pages.length)).toBe(before);
});
