#!/usr/bin/env node
// Réenregistre les GIFs du README et de la page GitHub Pages à partir de l'application réelle.
// Lance un serveur Isomesh jetable (comptes et schémas fictifs), pilote Chromium avec Playwright,
// filme l'écran (screencast CDP, souris dessinée) puis encode en GIF 880 px avec ffmpeg (palette optimisée).
//
//   node docs/gifs/enregistrer.cjs                 → tous les GIFs, en français, dans docs/gifs/
//   node docs/gifs/enregistrer.cjs hero racks      → seulement ceux-là
//   LANG_GIF=en node docs/gifs/enregistrer.cjs     → versions anglaises (fichiers *-en.gif)
//   GARDER=1 …                                     → garde le serveur ouvert à la fin (pour explorer)
//
// Prérequis : npm install (Playwright), ffmpeg dans le PATH.
const { chromium, request } = require('@playwright/test');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), crypto = require('crypto'), http = require('http');

const ROOT = path.resolve(__dirname, '../..');
const OUT = process.env.OUT_GIF || path.join(ROOT, 'docs/gifs');
const LANG = process.env.LANG_GIF === 'en' ? 'en' : 'fr';
const SUF = LANG === 'en' ? '-en' : '';
const VW = 1360, VH = 808;            // 880 × 523 une fois réduit (même rapport que les anciens GIFs)
const GW = 880, FPS = 10;
const HDR = { 'x-isomesh': '1' };
const T = (fr, en) => LANG === 'en' ? en : fr;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const pw = () => 'Gif-' + crypto.randomBytes(12).toString('hex');

/* ---------- serveur jetable ---------- */
async function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isomesh-gifs-')), port = Number(process.env.PORT_GIF) || await freePort(), url = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, [path.join(ROOT, 'server/server.js')], {
    env: { ...process.env, ISOMESH_DATA: dir, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '0', PUBLIC_URL: url, NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = ''; proc.stdout.on('data', d => { log += d; }); proc.stderr.on('data', d => { log += d; });
  for (let i = 0; ; i++) {
    try { if ((await fetch(url + '/api/status')).ok) break; } catch { }
    if (i > 150) throw new Error('Le serveur ne démarre pas :\n' + log);
    await sleep(100);
  }
  const code = fs.readFileSync(path.join(dir, 'code-installation.txt'), 'utf8').match(/:\s*(\S+)/)[1];
  const alex = { username: 'alex', name: 'Alex Martin', password: pw() };
  alex.api = await request.newContext({ baseURL: url, extraHTTPHeaders: HDR });
  let r = await alex.api.post('/api/setup', { data: { code, ...alex, api: undefined } });
  if (!r.ok()) throw new Error('Installation : ' + await r.text());
  alex.id = (await r.json()).id;
  const sam = { username: 'sam', name: 'Sam Leroy', password: pw() };
  r = await alex.api.post('/api/users', { data: { username: sam.username, name: sam.name, password: sam.password, role: 'member' } });
  if (!r.ok()) throw new Error('Compte Sam : ' + await r.text());
  sam.id = (await r.json()).id;
  sam.api = await request.newContext({ baseURL: url, extraHTTPHeaders: HDR });
  r = await sam.api.post('/api/login', { data: { username: sam.username, password: sam.password } });
  if (!r.ok()) throw new Error('Connexion Sam : ' + await r.text());
  return { url, dir, proc, alex, sam, log: () => log,
    async stop() { await alex.api.dispose(); await sam.api.dispose(); proc.kill(); await new Promise(r => proc.exitCode !== null ? r() : proc.once('exit', r)); fs.rmSync(dir, { recursive: true, force: true }); } };
}

/* ---------- souris dessinée (le screencast ne montre pas le vrai curseur) ---------- */
const CURSOR = () => {
  const mk = () => {
    if (document.getElementById('__cur')) return;
    const c = document.createElement('div'); c.id = '__cur';
    c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);will-change:transform';
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.55))"><path d="M3 2l14 9.5-6.2 1.1 3.6 6.6-2.6 1.4-3.6-6.7L3 18.3z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg>';
    const ring = document.createElement('div'); ring.id = '__ring';
    ring.style.cssText = 'position:fixed;left:-17px;top:-17px;width:34px;height:34px;border-radius:50%;border:2.5px solid rgba(140,160,255,.95);background:rgba(79,110,247,.18);z-index:2147483646;pointer-events:none;opacity:0;transform:translate(-100px,-100px) scale(.4)';
    (document.body || document.documentElement).append(ring, c);
  };
  let x = -100, y = -100;
  addEventListener('mousemove', e => { x = e.clientX; y = e.clientY; mk(); const c = document.getElementById('__cur'); c.style.transform = `translate(${x - 3}px,${y - 2}px)`; }, true);
  addEventListener('mousedown', e => { mk(); const r = document.getElementById('__ring'); r.animate([{ opacity: 1, transform: `translate(${e.clientX}px,${e.clientY}px) scale(.4)` }, { opacity: 0, transform: `translate(${e.clientX}px,${e.clientY}px) scale(1.25)` }], { duration: 480, easing: 'ease-out' }); }, true);
  window.__hideCursor = () => { const c = document.getElementById('__cur'); if (c) c.style.transform = 'translate(-100px,-100px)'; };
  // garder la souris au-dessus de tout, même des fenêtres ajoutées après coup
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => { const c = document.getElementById('__cur'), r = document.getElementById('__ring'); if (c && c.nextSibling) document.body.append(r, c); }).observe(document.body, { childList: true }));
};

/* ---------- mouvements de souris naturels ---------- */
function mouse(page) {
  const st = { x: VW / 2, y: VH / 2 };
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const m = {
    async to(x, y, ms = 550) {
      const x0 = st.x, y0 = st.y, n = Math.max(2, Math.round(ms / 16));
      for (let i = 1; i <= n; i++) { const k = ease(i / n); await page.mouse.move(x0 + (x - x0) * k, y0 + (y - y0) * k); await sleep(ms / n * .6); }
      st.x = x; st.y = y;
    },
    async click(x, y, o = {}) { if (x != null) await m.to(x, y, o.ms); await sleep(o.pause ?? 140); await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(o.after ?? 250); },
    async dbl(x, y, o = {}) { if (x != null) await m.to(x, y, o.ms); await sleep(140); await page.mouse.dblclick(st.x, st.y); await sleep(250); },
    async drag(x0, y0, x1, y1, ms = 900) { await m.to(x0, y0); await sleep(120); await page.mouse.down(); await sleep(120); await m.to(x1, y1, ms); await sleep(120); await page.mouse.up(); await sleep(200); },
    async on(sel, o = {}) { const b = await box(page, sel); return m.click(b.x + b.width * (o.fx ?? .5), b.y + b.height * (o.fy ?? .5), o); },
    async over(sel, o = {}) { const b = await box(page, sel); return m.to(b.x + b.width * (o.fx ?? .5), b.y + b.height * (o.fy ?? .5), o.ms); },
    pos: () => ({ ...st }),
    set(x, y) { st.x = x; st.y = y; },
  };
  return m;
}
async function box(page, sel) {
  const l = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await l.waitFor({ state: 'visible', timeout: 8000 });
  await l.scrollIntoViewIfNeeded().catch(() => { });
  return l.boundingBox();
}
// Saisie au clavier à un rythme humain
async function typeText(page, text, cps = 22) { for (const ch of text) { if (ch === '\n') await page.keyboard.press('Enter'); else await page.keyboard.type(ch); await sleep(1000 / cps * (0.6 + Math.random() * 0.8)); } }

/* ---------- enregistrement : screencast CDP → images horodatées ---------- */
async function startRec(page, name, w = VW, h = VH) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gif-' + name + '-'));
  const cdp = await page.context().newCDPSession(page);
  const frames = []; let n = 0;
  cdp.on('Page.screencastFrame', async f => {
    const file = path.join(dir, String(n++).padStart(5, '0') + '.jpg');
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp, w: Math.round(f.metadata.deviceWidth), h: Math.round(f.metadata.deviceHeight) });
    try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch { }
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: w, maxHeight: h, everyNthFrame: 1 });
  const t0 = Date.now() / 1000;
  return {
    async stop() {
      await sleep(150);
      const tEnd = Date.now() / 1000;
      await cdp.send('Page.stopScreencast'); await cdp.detach().catch(() => { });
      // garde-fou : une image filmée plus petite que la page serait ensuite étirée (GIF « écrasé »)
      const bad = frames.find(f => f.w !== w || f.h !== h);
      if (bad) throw new Error(`Images filmées en ${bad.w}×${bad.h} au lieu de ${w}×${h} : taille de fenêtre du navigateur à vérifier`);
      return { dir, frames, t0, tEnd };
    },
  };
}
function encode(rec, out, { trimStart = 0, fps = FPS, w = VW, h = VH, colors = 256 } = {}) {
  const fr = rec.frames.filter((f, i, a) => i === a.length - 1 || a[i + 1].t > rec.t0 + trimStart);
  if (!fr.length) throw new Error('Aucune image enregistrée pour ' + out);
  let list = '';
  fr.forEach((f, i) => { const next = i + 1 < fr.length ? fr[i + 1].t : rec.tEnd; const start = Math.max(f.t, rec.t0 + trimStart); list += `file '${f.file}'\nduration ${Math.max(0.001, next - start).toFixed(4)}\n`; });
  list += `file '${fr[fr.length - 1].file}'\n`;
  const lf = path.join(rec.dir, 'liste.txt'); fs.writeFileSync(lf, list);
  const vf = `fps=${fps},scale=${GW}:${Math.round(GW * h / w)}:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lf, '-vf', vf, '-loop', '0', out], { stdio: 'inherit' });
  fs.rmSync(rec.dir, { recursive: true, force: true });
  const st = fs.statSync(out); console.log(`  → ${path.relative(ROOT, out)}  ${(st.size / 1e6).toFixed(1)} Mo`);
}

/* ---------- navigateur ---------- */
const LAST = { page: null };
async function openApp(browser, srv, user, hash = '') {
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1, locale: LANG === 'en' ? 'en-US' : 'fr-FR', storageState: await user.api.storageState(), bypassCSP: false, reducedMotion: 'no-preference' });
  await ctx.addInitScript(l => { try { localStorage.setItem('isomesh.lang', l); localStorage.setItem('isomesh.tour', '1'); } catch { } }, LANG);
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage(); LAST.page = page;
  page.on('pageerror', e => console.log('  [erreur page]', e.message));
  await page.goto(srv.url + '/' + hash);
  await page.waitForFunction(() => typeof NET !== 'undefined' && NET.me);
  await sleep(400);
  return page;
}

/* ---------- données de démonstration ---------- */
async function seed(browser, srv) {
  const demo = JSON.parse(fs.readFileSync(path.join(ROOT, 'exemples/demo-isomesh.json'), 'utf8'));
  const page = await openApp(browser, srv, srv.alex);
  // schémas créés depuis les modèles de l'application (dans la langue choisie), puis la démo complète en dernier (= la plus récente)
  const ids = await page.evaluate(async ([demo]) => {
    const mk = async (title, doc) => (await NET.api('/api/diagrams', 'POST', { title, doc })).id;
    const fromTpl = async id => { const tp = TEMPLATES.find(x => x.id === id); if (!tp) return null; let doc; if (tp.doc) doc = tp.doc(); else { const pg = tp.build(); pg.name = CT(tp.name); doc = { v: 1, title: CT(tp.name), pages: [pg], customIcons: [] }; } return mk(doc.title, doc); };
    const out = {};
    for (const id of ['tuto', 'home', 'ad', 'k8s', 'soc', 'lan']) { try { out[id] = await fromTpl(id); } catch (e) { out[id] = 'ERR ' + e.message; } await new Promise(r => setTimeout(r, 120)); }
    out.demo = await mk(demo.title, demo);
    // vignettes de la page d'accueil (faites par le navigateur, comme dans l'usage normal)
    for (const id of Object.values(out)) {
      NET.join(id);
      for (let i = 0; i < 100 && !(NET.diag === id && S.doc && S.doc.pages.length && document.querySelector('#svg g')); i++) await new Promise(r => setTimeout(r, 100));
      await new Promise(r => setTimeout(r, 900)); fit(); await new Promise(r => setTimeout(r, 300));
      clearTimeout(THUMB.t); await THUMB.make(true);
    }
    return out;
  }, [demo]);
  await page.context().close();
  // Sam (collègue) a accès en modification à la démo
  await srv.alex.api.put(`/api/diagrams/${ids.demo}/access`, { data: { team: 'read', users: { [srv.sam.id]: 'edit' } } });
  return ids;
}

/* ---------- scénarios ---------- */
const SCEN = {};
module.exports = { SCEN, mouse, box, typeText, sleep, T, VW, VH };

async function main() {
  const want = process.argv.slice(2);
  const srv = await startServer();
  console.log('Serveur :', srv.url);
  const browser = await chromium.launch({ channel: 'chromium', args: ['--disable-gpu', '--hide-scrollbars', `--window-size=${VW},${VH}`] });
  try {
    const ids = await seed(browser, srv);
    console.log('Schémas :', ids);
    const names = want.length ? want : Object.keys(SCEN);
    for (const n of names) {
      if (!SCEN[n]) { console.log('Scénario inconnu :', n); continue; }
      console.log('● ' + n);
      try { await SCEN[n]({ browser, srv, ids, out: path.join(OUT, n + SUF + '.gif') }); }
      catch (e) { console.log('  ✗ ' + n + ' : ' + e.message.split('\n')[0]); const f = path.join(os.tmpdir(), 'gif-erreur-' + n + '.png'); try { await LAST.page.screenshot({ path: f }); console.log('    capture : ' + f); } catch { } process.exitCode = 1; }
      for (const c of browser.contexts()) await c.close().catch(() => { });
    }
    if (process.env.GARDER) { console.log('GARDER=1 : serveur ouvert sur', srv.url, '(Ctrl+C pour arrêter)'); fs.writeFileSync(path.join(os.tmpdir(), 'isomesh-gifs-srv.json'), JSON.stringify({ url: srv.url, ids, alex: await srv.alex.api.storageState(), sam: await srv.sam.api.storageState() })); await new Promise(() => { }); }
  } finally {
    await browser.close();
    if (!process.env.GARDER) await srv.stop();
  }
}
module.exports.helpers = { startRec, encode, openApp, LAST, CURSOR, startServer, seed };
if (require.main === module) {
  require('./scenarios.cjs');
  main().then(() => process.exit(process.exitCode || 0), e => { console.error(e); process.exit(1); });
}
