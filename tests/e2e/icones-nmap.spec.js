// Icônes devinées à l'import d'un scan Nmap : cas relevés sur un vrai réseau (lab GNS3, Cisco et conteneurs Linux)
const { test, expect } = require('./fixtures');

const p = (...ports) => ports.map(port => ({ port, proto: 'tcp', name: '', product: '' }));
const CAS = [
  // [nom d'hôte, OS deviné par Nmap, ports ouverts, icône attendue]
  ['r-edge.lab.local', 'Cisco Aironet 1250 WAP (IOS 12.4)', p(23), 'router'],          // le nom passe avant l'OS deviné
  ['r-agence.lab.local', 'Cisco IOS 12.4 or IOS-XE 15.0', p(23), 'router'],
  ['', 'Cisco 836, 890, 1751, 1841, 2800, or 2900 router (IOS 12.4 - 15.1)', p(23), 'router'], // passerelle HSRP
  ['sw-core1.lab.local', 'Cisco 836, 890, 1751, 1841, 2800, or 2900 router (IOS 12.4 - 15.1)', p(23), 'switch'],
  ['', 'Cisco IOS 15', p(23), 'switch'],
  ['fw-01.lab.local', 'Linux 3.8', p(22), 'firewall'],
  ['file01.lab.local', 'Sony X75CH-series Android TV (Android 5.0)', p(22, 139, 445), 'server'], // pas un téléphone
  ['web01.lab.local', 'HP P2000 G3 NAS device', p(22, 80), 'server'],                  // pas un NAS
  ['mail01.lab.local', 'HP P2000 G3 NAS device', p(22, 25), 'mail'],
  ['db01.lab.local', 'QNAP QTS 4.0 - 4.2', p(22, 5432), 'database'],
  ['sauv01.lab.local', 'QNAP QTS 4.0 - 4.2', p(22, 873), 'storage'],
  ['imp-etage1.lab.local', 'Sony X75CH-series Android TV (Android 5.0)', p(22, 80, 631, 9100), 'printer'],
  ['tel-direction', 'Apple iOS 16', p(62078), 'mobile'],                                // un vrai téléphone reste un téléphone
  ['nas01', 'Synology DiskStation Manager 7', p(139, 445, 5000), 'storage'],
  ['pc-compta-01.lab.local', '', [], 'desktop'],
];

test('icônes devinées : le nom d\'hôte et les ports passent avant un OS mal deviné', async ({ localPage: page }) => {
  const got = await page.evaluate(cas => cas.map(([host, os, ports]) => guessIcon({ host, os, vendor: '', ports })), CAS);
  CAS.forEach(([host, os, , attendu], i) => expect(got[i], `${host || '(sans nom)'} — ${os}`).toBe(attendu));
});
