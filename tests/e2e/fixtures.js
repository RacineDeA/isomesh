// Fixtures communes des tests de non-régression (Playwright + Chromium headless).
// - localPage : l'application ouverte en fichier local (file://), sans serveur, stockage du navigateur vierge
// - srv       : un serveur Isomesh jetable par worker (port libre, dossier de données temporaire supprimé à la fin),
//               avec un compte administrateur fictif créé par le code de première installation
// - errors    : les erreurs JavaScript de la page, vérifiées à la fin de chaque test
const { test: base, expect, request } = require('@playwright/test');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), crypto = require('crypto');

const ROOT = path.resolve(__dirname, '../..');
const APP = 'file://' + path.join(ROOT, 'app/index.html');
const EX = f => path.join(ROOT, 'exemples', f);
const HDR = { 'x-isomesh': '1' };

const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const testPw = () => 'E2e-' + crypto.randomBytes(12).toString('hex');

async function startServer(extraEnv = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isomesh-e2e-')), port = await freePort(), url = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, [path.join(ROOT, 'server/server.js')], {
    env: { ...process.env, ISOMESH_DATA: dir, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '0', PUBLIC_URL: url, NODE_ENV: 'test', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = ''; proc.stdout.on('data', d => { log += d; }); proc.stderr.on('data', d => { log += d; });
  for (let i = 0; ; i++) {
    try { if ((await fetch(url + '/api/status')).ok) break; } catch { }
    if (i > 150) throw new Error('Le serveur de test ne démarre pas :\n' + log);
    await new Promise(r => setTimeout(r, 100));
  }
  const codeFile = path.join(dir, 'code-installation.txt');
  const code = fs.readFileSync(codeFile, 'utf8').match(/:\s*(\S+)/)[1];
  const admin = { username: 'alex', name: 'Alex Martin', password: testPw() };
  const api = await request.newContext({ baseURL: url, extraHTTPHeaders: HDR });
  const r = await api.post('/api/setup', { data: { code, ...admin } });
  if (!r.ok()) throw new Error('Première installation impossible : ' + (await r.text()));
  admin.id = (await r.json()).id; admin.api = api;
  const users = { alex: admin };
  return {
    url, dir, admin, users, log: () => log,
    // crée (une seule fois) un compte fictif et renvoie { id, username, password, api }
    async user(username, name, role = 'member') {
      if (users[username]) return users[username];
      const u = { username, name, password: testPw() };
      const c = await admin.api.post('/api/users', { data: { ...u, role } });
      if (!c.ok()) throw new Error('Création du compte ' + username + ' : ' + (await c.text()));
      u.id = (await c.json()).id;
      u.api = await request.newContext({ baseURL: url, extraHTTPHeaders: HDR });
      const l = await u.api.post('/api/login', { data: { username, password: u.password } });
      if (!l.ok()) throw new Error('Connexion de ' + username + ' : ' + (await l.text()));
      return (users[username] = u);
    },
    async stop() {
      for (const u of Object.values(users)) await u.api.dispose();
      proc.kill();
      await new Promise(r => proc.exitCode !== null ? r() : proc.once('exit', r));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

// Coordonnées écran d'une case de la grille (au centre de la case), quelle que soit la vue (ISO ou 2D) et le zoom
// (on attend d'abord que la vue soit immobile : elle se recadre en douceur après certains ajouts)
async function settle(page) {
  await page.waitForFunction(() => new Promise(r => { const a = JSON.stringify(S.view); setTimeout(() => r(JSON.stringify(S.view) === a), 120); }), null, { polling: 50 });
}
async function tileXY(page, x, y) {
  await settle(page);
  return page.evaluate(([a, b]) => { const r = svg.getBoundingClientRect(), [wx, wy] = W(a, b); return [r.left + S.view.x + wx * S.view.k, r.top + S.view.y + wy * S.view.k]; }, [x, y]);
}
// Glisser d'une case à une autre avec la souris (création de liaison, de zone, déplacement)
async function dragTiles(page, from, to, { release = true } = {}) {
  const [ax, ay] = await tileXY(page, ...from), [bx, by] = await tileXY(page, ...to);
  await page.mouse.move(ax, ay); await page.mouse.down();
  await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 5 }); await page.mouse.move(bx, by, { steps: 5 });
  if (release) await page.mouse.up();
}
// Dépose un fichier (comme un glisser depuis le bureau) sur un élément de la page
async function dropFile(page, selector, file) {
  const name = path.basename(file), b64 = fs.readFileSync(file).toString('base64'); // octets bruts : texte ou binaire (.vsdx)
  return page.evaluate(([sel, n, b]) => {
    const el = document.querySelector(sel), dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n));
    const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new DragEvent('dragenter', o)); const over = new DragEvent('dragover', o); el.dispatchEvent(over);
    const drop = new DragEvent('drop', o); el.dispatchEvent(drop); return { accepted: over.defaultPrevented && drop.defaultPrevented };
  }, [selector, name, b64]);
}
const lastToast = page => page.evaluate(() => $('#toast').textContent);

const test = base.extend({
  errors: async ({ page }, use) => {
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errs.push(m.text()); });
    await use(errs);
    expect(errs, 'erreurs JavaScript dans la page').toEqual([]);
  },
  localPage: async ({ page, errors }, use) => {
    await page.goto(APP);
    await page.waitForFunction(() => typeof S !== 'undefined' && S.doc && S.doc.pages.length > 0);
    await page.keyboard.press('Escape');
    await use(page);
  },
  srv: [async ({}, use) => { const s = await startServer(); await use(s); await s.stop(); }, { scope: 'worker' }],
  // ouvre une page de l'application connectée avec le compte demandé (par défaut l'administrateur)
  openAs: async ({ browser, srv }, use) => {
    const ctxs = [];
    await use(async (u = srv.admin, hash = '') => {
      const ctx = await browser.newContext({ storageState: await u.api.storageState() }); ctxs.push(ctx);
      const p = await ctx.newPage(); p._errs = [];
      p.on('pageerror', e => p._errs.push(e.message));
      await p.goto(srv.url + '/' + hash);
      await p.waitForFunction(() => typeof NET !== 'undefined' && NET.me);
      return p;
    });
    for (const c of ctxs) { for (const p of c.pages()) expect(p._errs || [], 'erreurs JavaScript dans la page').toEqual([]); await c.close(); }
  },
});

module.exports = { test, expect, EX, APP, ROOT, settle, tileXY, dragTiles, dropFile, lastToast, startServer };
