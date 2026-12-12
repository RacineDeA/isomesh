// Captures des nouveautés pour la page GitHub Pages, prises dans la démo (mode local), en FR et en EN.
// 1. bash site/build.sh, puis servir _site sous /isomesh/ (configuration « site-pages » de .claude/launch.json)
// 2. node site/captures.cjs [dossier de sortie] [adresse de la démo]   → site/img/{scan,version,flux}-{fr,en}.jpg
const { chromium } = require(require('path').join(__dirname, '..', 'node_modules', 'playwright'));
const fs = require('fs');
const XML = fs.readFileSync(require('path').join(__dirname, '..', 'exemples', 'scan-nmap-fictif.xml'), 'utf8');
const OUT = process.argv[2] || require('path').join(__dirname, 'img'), BASE = process.argv[3] || 'http://localhost:8799/isomesh/demo/';

const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ channel: 'chromium', args: ['--disable-gpu'] });
  for (const lang of ['fr', 'en']) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1.5, locale: lang === 'fr' ? 'fr-FR' : 'en-US' });
    const p = await ctx.newPage();
    p.on('pageerror', e => console.log('ERR', lang, e.message));
    await p.addInitScript(l => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('isomesh.lang', l); sessionStorage.setItem('init', '1') } }, lang);
    await p.goto(BASE); await wait(2500);
    const shot = async name => { await wait(900); await p.screenshot({ path: `${OUT}/${name}-${lang}.jpg`, type: 'jpeg', quality: 82 }); console.log('ok', name, lang) };


    // 2. Plan généré depuis le scan, puis un nouveau scan qui diffère : une IP changée, deux hôtes disparus, un nouveau
    await p.evaluate(async () => { const x = await (await fetch('../exemples/scan-nmap-fictif.xml')).text(); S.doc.pages.push(autoNetPage(nmapHosts(x), 'Scan')); commit(); goPage(S.doc.pages.length - 1); fit() }); await wait(1500);
    const hosts = XML.split('<host ').slice(1).map(h => '<host ' + h.split('</host>')[0] + '</host>');
    let xml2 = XML.replace(hosts[3], '').replace(hosts[7], '');
    const neo = hosts[5].replace(/10\.20\.\d+\.\d+/, '10.20.2.77').replace(/addr="[0-9A-F:]{17}"/, 'addr="00:11:32:AA:BB:CC"').replace(/name="[^"]+\.labo\.local"/, 'name="nas-sauvegarde.labo.local"');
    xml2 = xml2.replace('</nmaprun>', neo + '</nmaprun>').replace(hosts[2], hosts[2].replace(/(addr=")10\.20\.(\d+)\.(\d+)(" addrtype="ipv4")/, (m, a, x, y, z) => `${a}10.20.${x}.${+y + 100}${z}`));
    await p.evaluate(() => { window.__old = normDoc(clone(S.doc)) });
    await p.evaluate(xml => importNmap(xml, 'scan-janvier.xml', true), xml2); await shot('scan');

    // 3. Appliquer, puis comparer avec la version d'avant
    await p.evaluate(() => document.querySelector('[data-cmpok]').click()); await wait(800);
    await p.evaluate(() => startCompare(window.__old, Date.now() - 3 * 3600e3)); await wait(4500); await shot('version');
    await p.evaluate(() => { stopCompare && stopCompare() }).catch(() => {});
    await p.evaluate(() => { for (const k of ['doc', 'versions', 'prefs']) localStorage.removeItem('isomesh:' + k) });
    await p.goto(BASE); await wait(2500);
    await p.evaluate(() => { goPage(0); CMDX.flows() }); await shot('flux');
    await ctx.close();
  }
  await b.close();
})();
