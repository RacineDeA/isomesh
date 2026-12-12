// Scénarios des GIFs (chargés par enregistrer.cjs). Chaque scénario ouvre son propre navigateur,
// filme une démonstration courte puis écrit le GIF.
const { SCEN, mouse, box, typeText, sleep, T, VW, VH, helpers } = require('./enregistrer.cjs');
const { startRec, encode, openApp } = helpers;

// Position à l'écran d'un équipement de la page affichée (repéré par son libellé)
async function nodeXY(page, label, dy = -14) {
  const p = await page.evaluate(([l, dy]) => {
    const it = S.doc.pages[S.cur].items.find(i => i.kind === 'node' && i.label === l);
    if (!it) return null;
    const r = svg.getBoundingClientRect(), [wx, wy] = W(it.x, it.y);
    return [r.left + S.view.x + wx * S.view.k, r.top + S.view.y + (wy + dy) * S.view.k];
  }, [label, dy]);
  if (!p) throw new Error('Équipement introuvable : ' + label);
  return p;
}
async function settle(page) {
  await page.waitForFunction(() => new Promise(r => { const a = JSON.stringify(S.view); setTimeout(() => r(JSON.stringify(S.view) === a), 150); }), null, { polling: 60, timeout: 8000 }).catch(() => { });
}
async function openDiagram(page, id) {
  await page.evaluate(id => NET.join(id), id);
  await page.waitForFunction(id => NET.diag === id && S.doc && S.doc.pages.length > 0, id);
  await sleep(700); await settle(page);
}
// Zoom (Ctrl + molette, comme un pincement du pavé tactile) centré sur un point, en douceur
async function zoomAt(page, m, x, y, steps, dy = -8) {
  await m.to(x, y, 600); await page.keyboard.down('Control');
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy); await sleep(45); }
  await page.keyboard.up('Control'); await settle(page);
}
// Position à l'écran d'une case décalée par rapport à un équipement
async function nearXY(page, label, dx, dy) {
  return page.evaluate(([l, dx, dy]) => {
    const it = S.doc.pages[S.cur].items.find(i => i.kind === 'node' && i.label === l);
    const r = svg.getBoundingClientRect(), [wx, wy] = W(it.x + dx, it.y + dy);
    return [r.left + S.view.x + wx * S.view.k, r.top + S.view.y + wy * S.view.k];
  }, [label, dx, dy]);
}
async function goPageN(page, m, i) {
  await m.on(`#pages .ptab[data-i="${i}"]`, { after: 500 });
  await settle(page);
}

/* 1. Accueil, recherche, ouverture de la démo et tour des pages */
SCEN.hero = async ({ browser, srv, ids, out }) => {
  const page = await openApp(browser, srv, srv.alex, '#accueil');
  await page.waitForSelector('.hm-card img'); await sleep(800);
  const m = mouse(page); m.set(VW * .62, VH * .3); await page.mouse.move(VW * .62, VH * .3);
  const rec = await startRec(page, 'hero');
  await sleep(900);
  await m.over(`.hm-card[data-open="${ids.lan}"]`, { fy: .35, ms: 700 }); await sleep(600);
  await m.over(`.hm-card[data-open="${ids.soc}"]`, { fy: .35, ms: 500 }); await sleep(500);
  await m.on('#homeQ', { fx: .25 }); await typeText(page, 'démo', 9); await sleep(900);
  await m.on(`.hm-card[data-open="${ids.demo}"]`, { fy: .4, after: 300 });
  await page.waitForFunction(id => NET.diag === id && S.doc && S.doc.pages.length > 0, ids.demo); await sleep(1200); await settle(page);
  let [x, y] = await nodeXY(page, 'Load balancer'); await m.to(x, y, 800); await sleep(1300);
  [x, y] = await nodeXY(page, 'PostgreSQL'); await m.to(x, y, 700); await sleep(1200);
  await goPageN(page, m, 1); await sleep(1300);
  [x, y] = await nodeXY(page, 'Switch cœur'); await m.to(x, y, 700); await sleep(1300);
  await goPageN(page, m, 4); await sleep(1500);
  await goPageN(page, m, 5); await sleep(900);
  [x, y] = await nodeXY(page, 'NAS-01'); await m.to(x, y, 800); await sleep(2200);
  const r = await rec.stop(); await page.context().close();
  encode(r, out);
};

/* 2. Vue ISO ↔ 2D sur le LAN d'entreprise, déplacement d'un switch en 2D */
SCEN['vue-2d'] = async ({ browser, srv, ids, out }) => {
  const page = await openApp(browser, srv, srv.alex, '#d=' + ids.demo);
  await page.waitForFunction(id => NET.diag === id && S.doc.pages.length, ids.demo);
  await page.evaluate(() => { goPage(1); fit(); }); await sleep(900); await settle(page);
  const m = mouse(page); m.set(VW * .55, VH * .55); await page.mouse.move(VW * .55, VH * .55);
  const rec = await startRec(page, 'vue2d');
  await sleep(800);
  let [x, y] = await nodeXY(page, 'Switch cœur'); await m.to(x, y, 800); await sleep(1400);
  await m.on('#viewToggle [data-cmd="view2d"]', { after: 900 }); await settle(page); await sleep(1300);
  [x, y] = await nodeXY(page, 'Switch serveurs', 0);
  await zoomAt(page, m, x + 60, y, 12); await sleep(900);
  [x, y] = await nodeXY(page, 'Switch serveurs', 0); await m.to(x, y, 700); await sleep(1000);
  const [x2, y2] = await nearXY(page, 'Switch serveurs', 0, 2);
  await m.drag(x, y, x2, y2, 1200); await sleep(1600);
  await m.to(x2 + 160, y2 + 60, 600); await sleep(900);
  await m.on('#viewToggle [data-cmd="viewiso"]', { after: 900 }); await settle(page); await sleep(2200);
  const r = await rec.stop(); encode(r, out);
};

/* 3. Collaboration : le curseur de Sam bouge et déplace un équipement, Alex voit tout en direct */
SCEN.collab = async ({ browser, srv, ids, out }) => {
  const sam = await openApp(browser, srv, srv.sam, '#d=' + ids.demo);
  await sam.waitForFunction(id => NET.diag === id && S.doc.pages.length, ids.demo);
  await sam.evaluate(() => { goPage(0); fit(); }); await sleep(600);
  const page = await openApp(browser, srv, srv.alex, '#d=' + ids.demo);
  await page.waitForFunction(id => NET.diag === id && S.doc.pages.length, ids.demo);
  await page.evaluate(() => { goPage(0); fit(); }); await sleep(1200); await settle(page);
  const m = mouse(page), ms = mouse(sam);
  m.set(VW * .3, VH * .7); await page.mouse.move(VW * .3, VH * .7);
  const rec = await startRec(page, 'collab');
  await sleep(700);
  let [x, y] = await nodeXY(sam, 'Utilisateurs'); await ms.to(x, y, 900); await sleep(400);
  [x, y] = await nodeXY(sam, 'Web 02'); await ms.to(x, y, 1100); await sleep(600);
  [x, y] = await nodeXY(sam, 'App 02'); await ms.to(x, y, 900); await sleep(500);
  [x, y] = await nodeXY(sam, 'Redis'); await ms.to(x, y, 700); await sleep(300);
  const k = await sam.evaluate(() => S.view.k);
  await ms.drag(x, y + 10, x - 64 * k, y + 10 + 37 * k, 1300); await sleep(900);
  [x, y] = await nodeXY(page, 'Redis'); await m.to(x, y, 900); await m.click(null, null, { after: 1400 });
  [x, y] = await nodeXY(sam, 'Load balancer'); await ms.to(x, y, 900); await sleep(1200);
  await ms.to(x - 120, y + 120, 800); await sleep(1500);
  const r = await rec.stop(); encode(r, out);
};

/* 4. Vue baies : élévation d'une baie, carte des ports d'un switch, seconde baie */
SCEN.racks = async ({ browser, srv, ids, out }) => {
  const page = await openApp(browser, srv, srv.alex, '#d=' + ids.demo);
  await page.waitForFunction(id => NET.diag === id && S.doc.pages.length, ids.demo);
  await page.evaluate(() => { goPage(5); fit(); }); await sleep(900); await settle(page);
  const m = mouse(page); m.set(VW * .5, VH * .6); await page.mouse.move(VW * .5, VH * .6);
  const rec = await startRec(page, 'racks');
  await sleep(900);
  await m.on('.hm:has(.mi[data-cmd="racks"]) > [data-menu]', { after: 600 });
  await m.on('.mi[data-cmd="racks"]', { after: 1200 });
  await m.over('.rk-svg .dev', { ms: 700 }); await sleep(900);
  await m.on('.rk-row:has-text("CORE-SW1") [data-rkports]', { after: 1500, fx: .3 });
  await m.over('.pf-face [data-port="1"]', { ms: 900 }); await sleep(1300);
  await m.over('.pf-face [data-port="23"]', { ms: 700 }); await sleep(1300);
  await m.over('.pf-face [data-port="49"]', { ms: 700 }).catch(() => { }); await sleep(1500);
  const back = page.locator('button:has-text("Voir la baie")');
  if (await back.count()) await m.on(back, { after: 1000 }); else await page.keyboard.press('Escape');
  await sleep(600);
  await m.on('[data-rkt]:nth-child(2)', { after: 1400 });
  await m.over('.rk-svg .dev >> nth=1', { ms: 700 }); await sleep(1600);
  await m.on('button[data-close]:visible', { after: 1200 });
  const r = await rec.stop(); encode(r, out);
};

/* 5. Documentation liée : écriture d'un runbook avec des [[références]] cliquables */
SCEN.documentation = async ({ browser, srv, ids, out }) => {
  const page = await openApp(browser, srv, srv.alex, '#d=' + ids.demo);
  await page.waitForFunction(id => NET.diag === id && S.doc.pages.length, ids.demo);
  await page.evaluate(() => { goPage(5); fit(); }); await sleep(900); await settle(page);
  const m = mouse(page); m.set(VW * .5, VH * .6); await page.mouse.move(VW * .5, VH * .6);
  const rec = await startRec(page, 'docs');
  await sleep(800);
  await m.on('.hm:has(.mi[data-cmd="docs"]) > [data-menu]', { after: 600 });
  await m.on('.mi[data-cmd="docs"]', { after: 1200 });
  await m.on('#dcSrc', { fy: .9, after: 300 });
  await page.evaluate(() => { const t = $('#dcSrc'); t.selectionStart = t.selectionEnd = t.value.length; t.scrollTop = t.scrollHeight; });
  await typeText(page, '\n\n## Astreinte réseau\n- Cœur de réseau : [[CORE-SW2]]\n- Liens fibre : **10 Gb/s** entre les baies', 24);
  await sleep(1500);
  await page.evaluate(() => { const p = $('#dcPrev'); p.scrollTop = p.scrollHeight; }); await sleep(600);
  await m.on('#dcPrev .dref >> text=CORE-SW2', { after: 2400 });
  const r = await rec.stop(); encode(r, out);
};

/* 6. Icônes : recherche « kube », placement d'un Deployment, import d'une icône depuis un lien */
SCEN.icones = async ({ browser, srv, ids, out }) => {
  const page = await openApp(browser, srv, srv.alex, '#d=' + ids.demo);
  await page.waitForFunction(id => NET.diag === id && S.doc.pages.length, ids.demo);
  await page.evaluate(() => { goPage(4); fit(); }); await sleep(900); await settle(page);
  const m = mouse(page); m.set(VW * .5, VH * .5); await page.mouse.move(VW * .5, VH * .5);
  const rec = await startRec(page, 'icones');
  await sleep(700);
  await m.on('#search', { after: 200 }); await typeText(page, 'kube', 8); await sleep(900);
  await m.on('#lib .tile >> nth=1', { after: 500 });
  const [gx, gy] = await page.evaluate(() => { const r = svg.getBoundingClientRect(), [wx, wy] = W(6, 6); return [r.left + S.view.x + wx * S.view.k, r.top + S.view.y + wy * S.view.k]; });
  await m.click(gx, gy, { ms: 900, after: 300 }); await page.keyboard.press('Escape'); await sleep(1300);
  await page.fill('#search', ''); await page.evaluate(() => buildLib()); await sleep(300);
  await m.on('[data-iconurl]', { after: 800 });
  await typeText(page, 'https://raw.githubusercontent.com/jdecked/twemoji/main/assets/svg/1f5c4.svg', 55); await sleep(500);
  await page.keyboard.press('Enter'); await sleep(2200);
  await m.on('#lib .tile[data-icon^="custom:"] >> nth=-1', { after: 500 });
  const [hx, hy] = await page.evaluate(() => { const r = svg.getBoundingClientRect(), [wx, wy] = W(8, 4); return [r.left + S.view.x + wx * S.view.k, r.top + S.view.y + wy * S.view.k]; });
  await m.click(hx, hy, { ms: 1000, after: 300 }); await page.keyboard.press('Escape'); await sleep(2000);
  const r = await rec.stop(); encode(r, out);
};

/* 7. Présentation scène par scène */
SCEN.presentation = async ({ browser, srv, ids, out }) => {
  const page = await openApp(browser, srv, srv.alex, '#d=' + ids.demo);
  await page.waitForFunction(id => NET.diag === id && S.doc.pages.length, ids.demo);
  await page.evaluate(() => { goPage(0); fit(); }); await sleep(900); await settle(page);
  const m = mouse(page); m.set(VW * .6, VH * .4); await page.mouse.move(VW * .6, VH * .4);
  const rec = await startRec(page, 'pres');
  await sleep(700);
  await m.on('[data-cmd="present"]', { after: 1800 });
  const start = page.locator('button:has-text("Commencer")');
  if (await start.count()) await m.on(start, { after: 2300 });
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await sleep(2400); }
  await page.keyboard.press('l'); await sleep(300);
  await m.to(VW * .45, VH * .5, 700); await m.to(VW * .6, VH * .4, 700); await m.to(VW * .52, VH * .55, 700); await sleep(500);
  await page.keyboard.press('l'); await page.keyboard.press('ArrowRight'); await sleep(2600);
  const r = await rec.stop(); encode(r, out, { fps: 8 });
};

/* 8. Intégration : le schéma dans une page de wiki (lien de consultation en iframe) */
SCEN.integration = async ({ browser, srv, ids, out }) => {
  const http = require('http');
  const r0 = await srv.alex.api.post(`/api/diagrams/${ids.demo}/shares`, { data: { label: 'Wiki IT', hours: 24 * 30 } });
  if (!r0.ok()) throw new Error('Lien de consultation : ' + await r0.text());
  const { token } = await r0.json();
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Wiki IT</title><style>
    body{margin:0;font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;background:#f6f7f9;color:#1f2937}
    .top{display:flex;align-items:center;gap:10px;padding:12px 28px;background:#fff;border-bottom:1px solid #e5e7eb;font-size:14px;color:#6b7280}
    .top b{color:#111827}.lg{width:22px;height:22px;border-radius:6px;background:#4f6ef7}
    main{max-width:1180px;margin:0 auto;padding:26px 28px}h1{font-size:30px;margin:6px 0 4px;color:#111827}.meta{color:#6b7280;font-size:13px;margin-bottom:14px}
    .note{margin-top:14px;padding:10px 14px;border-left:4px solid #4f6ef7;background:#eef1ff;border-radius:6px;font-size:14px}</style></head><body>
    <div class="top"><span class="lg"></span><b>Wiki IT</b> / Réseau / Architecture</div>
    <main><h1>Architecture de production</h1><div class="meta">Mis à jour automatiquement depuis Isomesh</div>
    <p>Le schéma ci-dessous est toujours à jour : il est intégré directement depuis Isomesh, en lecture seule.</p>
    <iframe src="${srv.url}/e/${token}" width="100%" height="540" style="border:0;border-radius:12px;box-shadow:0 6px 24px rgba(15,23,42,.18)" title="Schéma Isomesh"></iframe>
    <div class="note">💡 Faites glisser pour vous déplacer, molette pour zoomer, onglet pour changer de page.</div></main></body></html>`;
  const wiki = http.createServer((q, s) => { s.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); s.end(html); });
  await new Promise(r => wiki.listen(0, '127.0.0.1', r)); wiki.unref();
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1, locale: 'fr-FR' });
  await ctx.addInitScript(helpers.CURSOR);
  const page = await ctx.newPage(); helpers.LAST.page = page;
  await page.goto(`http://127.0.0.1:${wiki.address().port}/`);
  const fr = page.frameLocator('iframe');
  await fr.locator('#svg').waitFor(); await sleep(1800);
  const m = mouse(page); m.set(VW * .7, VH * .2); await page.mouse.move(VW * .7, VH * .2);
  const rec = await startRec(page, 'integ');
  await sleep(900);
  const ib = await box(page, 'iframe');
  await m.drag(ib.x + ib.width * .3, ib.y + ib.height * .82, ib.x + ib.width * .42, ib.y + ib.height * .7, 1100); await sleep(500);
  await zoomAt(page, m, ib.x + ib.width * .5, ib.y + ib.height * .52, 14); await sleep(1400);
  await zoomAt(page, m, ib.x + ib.width * .5, ib.y + ib.height * .52, 14, 8); await sleep(700);
  const sel = fr.locator('select:visible').first(), sb = await sel.boundingBox();
  await m.to(sb.x + sb.width / 2, sb.y + sb.height / 2, 800); await sleep(300); await page.mouse.down(); await page.mouse.up();
  await sel.selectOption({ index: 1 }); await sleep(1600);
  await m.to(ib.x + ib.width * .6, ib.y + ib.height * .6, 900); await sleep(1500);
  const r = await rec.stop(); encode(r, out);
  wiki.close();
};

/* 9. Installation : docker run puis lien de première installation (terminal reconstitué d'après la sortie réelle du serveur) */
SCEN.installation = async ({ browser, out }) => {
  const IW = VW, IH = VH;
  const ctx = await browser.newContext({ viewport: { width: IW, height: IH }, deviceScaleFactor: 1 });
  const page = await ctx.newPage(); helpers.LAST.page = page;
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%}body{background:radial-gradient(1200px 700px at 30% 0%,#26206a 0%,#141a3a 45%,#0b1020 100%);display:flex;align-items:flex-start;justify-content:center;padding-top:34px;box-sizing:border-box;font-family:"SF Mono",Menlo,Consolas,monospace}
    .win{display:flex;flex-direction:column;width:1200px;height:730px;box-sizing:border-box;border-radius:14px;background:#0d1117;box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.07);overflow:hidden}
    .bar{height:40px;display:flex;align-items:center;gap:8px;padding:0 16px;background:#161b22;border-bottom:1px solid #222936;color:#8b949e;font:13px -apple-system,BlinkMacSystemFont,sans-serif}
    .d{width:13px;height:13px;border-radius:50%}.t{margin-left:14px}
    pre{flex:1;overflow:hidden;margin:0;padding:16px 22px;font-size:16.5px;line-height:1.52;color:#c9d1d9;white-space:pre-wrap;overflow-wrap:anywhere}
    .p{color:#7ee787}.c{color:#e6edf3}.g{color:#8b949e}.ok{color:#7ee787}.b{color:#a5b4fc;font-weight:700}.y{color:#f2cc60}.u{color:#79c0ff;text-decoration:underline}.h{color:#7ee787;background:rgba(126,231,135,.13);border-radius:3px}
    .cur{display:inline-block;width:10px;height:20px;background:#c9d1d9;vertical-align:-3px;animation:bl 1s steps(1) infinite}@keyframes bl{50%{opacity:0}}
  </style></head><body><div class="win"><div class="bar"><span class="d" style="background:#ff5f57"></span><span class="d" style="background:#febc2e"></span><span class="d" style="background:#28c840"></span><span class="t">Terminal — isomesh</span></div><pre id="o"></pre></div></body></html>`);
  const add = h => page.evaluate(h => { const o = document.getElementById('o'); o.querySelector('.cur')?.remove(); o.insertAdjacentHTML('beforeend', h + '<span class="cur"></span>'); o.scrollTop = o.scrollHeight; }, h);
  const type = async (txt, cps = 26) => { for (const ch of txt) { await add(`<span class="c">${ch.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`); await sleep(1000 / cps * (0.6 + Math.random() * 0.8)); } };
  const rec = await startRec(page, 'install', IW, IH);
  await add(''); await sleep(700);
  // 1. vérifier la signature de l'image (cosign, sans clé : Sigstore) — commande du README, section « Mettre à jour »
  const DIG = 'sha256:5e0b9a41c7d3f8e26a1b4c90d7f35e8a2b6c1d4f9e07a3b5c8d2e6f1a4b7c9d0';
  await add('<span class="p">$ </span>'); await type('cosign verify ghcr.io/racinedea/isomesh:latest \\', 30); await add('\n  ');
  await type("--certificate-identity-regexp '^https://github.com/RacineDeA/isomesh/\\.github/workflows/docker\\.yml@' \\", 48); await add('\n  ');
  await type('--certificate-oidc-issuer https://token.actions.githubusercontent.com', 40); await sleep(400); await add('\n'); await sleep(900);
  await add('\n<span class="c">Verification for ghcr.io/racinedea/isomesh:latest --</span>\n<span class="c">The following checks were performed on each of these signatures:</span>\n'); await sleep(350);
  for (const l of ['The cosign claims were validated', 'Existence of the claims in the transparency log was verified offline', 'The code-signing certificate was verified using trusted certificate authority certificates']) { await add(`  <span class="ok">✔</span> <span class="c">${l}</span>\n`); await sleep(420); }
  await add(`\n<span class="g">[{"critical":{"identity":{"docker-reference":"ghcr.io/racinedea/isomesh"},"image":{"docker-manifest-digest":"</span><span class="h">${DIG}</span><span class="g">"},"type":"cosign container image signature"},"optional":{"Issuer":"https://token.actions.githubusercontent.com","Subject":"https://github.com/RacineDeA/isomesh/.github/workflows/docker.yml@refs/heads/main"}}]</span>\n\n`);
  await sleep(3200);
  // 2. lancer l'image vérifiée
  await add('<span class="p">$ </span>'); await type('docker run -d --name isomesh -p 8080:8080 \\', 30); await add('\n  ');
  await type('--read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \\', 34); await add('\n  ');
  await type('-v isomesh-data:/data ghcr.io/racinedea/isomesh', 30); await sleep(400); await add('\n');
  await sleep(500); await add(`<span class="g">Unable to find image 'ghcr.io/racinedea/isomesh:latest' locally</span>\n`); await sleep(400);
  await add('<span class="g">latest: Pulling from racinedea/isomesh</span>\n'); await sleep(900);
  for (const l of ['4f4fb700ef54', '9d1c3a2e7b60', 'c38e51f0a9d2']) { await add(`<span class="g">${l}: Pull complete</span>\n`); await sleep(260); }
  await add(`<span class="g">Digest: </span><span class="h">${DIG}</span>\n`); await sleep(1600);
  await add('<span class="g">Status: Downloaded newer image for ghcr.io/racinedea/isomesh:latest</span>\n'); await sleep(350);
  await add('<span class="g">8c1f4e27b0d95a3e6f12c7d48b9e0a5f3c6d2e71a4b8f09c5d3e6a7b1c2f4d8e</span>\n'); await sleep(700);
  await add('<span class="p">$ </span>'); await type('docker logs isomesh'); await sleep(300); await add('\n'); await sleep(500);
  await add(`\n  <span class="b">◆ Isomesh</span> <span class="g">— serveur de collaboration / collaboration server</span>\n  <span class="g">http://localhost:8080</span>\n  <span class="g">Données / Data : /data</span>\n\n`); await sleep(600);
  await add(`  <span class="y">➜ Première installation : ouvrez ce lien pour créer le compte administrateur</span>\n    <span class="g">First install: open this link to create the administrator account</span>\n\n`); await sleep(500);
  await add(`      <span class="u">http://localhost:8080/#setup=7F3A91C2</span>\n\n`); await sleep(400);
  await add('<span class="p">$ </span>'); await sleep(3500);
  const r = await rec.stop(); encode(r, out, { w: IW, h: IH });
};
