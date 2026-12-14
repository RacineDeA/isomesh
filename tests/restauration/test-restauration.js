#!/usr/bin/env node
/*
 * Isomesh — test de restauration complète depuis une sauvegarde chiffrée (.isobak)
 *
 * Rejoue une reprise après sinistre sur un serveur JETABLE (dossier temporaire ou conteneur Docker neuf,
 * joignable seulement depuis 127.0.0.1), sans jamais contacter le serveur de production : le script ne lit
 * que le fichier .isobak qu'on lui donne. Tout est effacé à la fin (sauf --garder).
 *
 *   node tests/restauration/test-restauration.js <fichier.isobak>             serveur Node local
 *   node tests/restauration/test-restauration.js <fichier.isobak> --docker    conteneur verrouillé (comme docker-compose.yml)
 *   node tests/restauration/test-restauration.js --demo [--docker]            sauvegarde fictive fabriquée pour l'occasion
 *
 * Options :
 *   --docker            restaurer dans un conteneur (image : --image, sinon isomesh:restauration-test construite depuis ce dépôt)
 *   --image <nom>       image à tester, par exemple ghcr.io/racinedea/isomesh:2.2.0 (même version que la production)
 *   --garder            laisser le serveur restauré allumé pour s'y connecter avec un vrai compte ; Ctrl+C l'efface
 *   --rapport <f.md>    écrire le compte rendu dans un fichier Markdown
 *
 * Phrase secrète : variable ISOMESH_PHRASE, sinon demandée au clavier (masquée).
 * Code de sortie : 0 si tous les contrôles passent, 1 sinon.
 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), zlib = require('zlib'), net = require('net');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const SERVER = path.join(ROOT, 'server/server.js');
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const DEMO = args.includes('--demo'), DOCKER = args.includes('--docker'), KEEP = args.includes('--garder');
const REPORT = opt('--rapport');
const FILE = args.find((a, i) => !a.startsWith('--') && !['--image', '--rapport'].includes(args[i - 1]));
const HDR = { 'x-isomesh': '1', 'content-type': 'application/json' };
const UPLOAD_MAX = 18e6; // au-delà, l'interface refuse l'envoi par le navigateur (limite du corps de requête : 25 Mo en base64)
const TMP_LOGIN = 'verif-restauration';

/* ---------- compte rendu ---------- */
const results = []; let section = '';
const head = t => { section = t; console.log('\n== ' + t); };
const ok = (t, d = '') => { results.push({ section, s: 'ok', t, d }); console.log('  ✓ ' + t + (d ? ' — ' + d : '')); };
const warn = (t, d = '') => { results.push({ section, s: 'warn', t, d }); console.log('  ! ' + t + (d ? ' — ' + d : '')); };
const ko = (t, d = '') => { results.push({ section, s: 'ko', t, d }); console.log('  ✗ ' + t + (d ? ' — ' + d : '')); };
const check = (cond, t, d) => (cond ? ok : ko)(t, d);
class Stop extends Error { }
const fatal = (t, d) => { ko(t, d); throw new Stop(t); };

/* ---------- petits outils ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const randPw = () => 'Rt-' + crypto.randomBytes(15).toString('base64url');
const fmtDate = t => t ? new Date(t).toLocaleString('fr-FR') : '—';
const ko_ = n => (n / 1024).toFixed(0) + ' Ko';
function sh(cmd, a, o = {}) {
  const r = spawnSync(cmd, a, { encoding: o.buffer ? null : 'utf8', maxBuffer: 1 << 30, ...o });
  if (r.error) throw r.error;
  if (r.status !== 0 && !o.allowFail) throw new Error(`${cmd} ${a.join(' ')} : ${(r.stderr || '').toString().trim().slice(0, 400)}`);
  return r;
}

/* client HTTP avec cookie de session */
function client(base) {
  let cookie = '';
  const call = async (p, method = 'GET', body) => {
    const r = await fetch(base + p, { method, headers: { ...HDR, ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const txt = await r.text(); let json = null; try { json = JSON.parse(txt); } catch { }
    return { status: r.status, ok: r.ok, json, txt };
  };
  return { call, reset: () => { cookie = ''; } };
}

/* TOTP (RFC 6238), pour le cas où la double authentification est exigée dans la sauvegarde */
function totp(secret) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const out = [];
  for (const c of secret.toUpperCase()) { const i = A.indexOf(c); if (i < 0) continue; val = ((val << 5) | i) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30e3)));
  const h = crypto.createHmac('sha1', Buffer.from(out)).update(msg).digest(), o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
async function login(c, username, password) {
  let r = await c.call('/api/login', 'POST', { username, password });
  if (!r.ok) return r;
  if (r.json && r.json.mfa === 'setup') { // politique « double authentification obligatoire » restaurée : on l'active pour ce compte temporaire
    const s = await c.call('/api/login/mfa/setup', 'POST', { ticket: r.json.ticket });
    r = await c.call('/api/login/mfa', 'POST', { ticket: r.json.ticket, code: totp(s.json.secret) });
    if (r.ok) r.mfa = true;
  }
  return r;
}

async function askHidden(q) {
  if (process.env.ISOMESH_PHRASE) return process.env.ISOMESH_PHRASE;
  if (!process.stdin.isTTY) throw new Error('Phrase secrète manquante : définissez ISOMESH_PHRASE');
  process.stdout.write(q);
  return new Promise(res => {
    let s = ''; process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    const on = ch => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', on); process.stdout.write('\n'); res(s); }
      else if (ch === '\u0003') process.exit(130);
      else if (ch === '\u007f') s = s.slice(0, -1);
      else s += ch;
    };
    process.stdin.on('data', on);
  });
}

/* ---------- lecture indépendante du fichier .isobak (même format que server.js, réécrit ici pour contrôler le serveur) ---------- */
const MAGIC = Buffer.from('ISOMESH-SAUVEGARDE-1\n');
function readHeader(buf) {
  if (buf.length < MAGIC.length + 20 || !buf.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('ce fichier n\'est pas une sauvegarde Isomesh');
  const hl = buf.readUInt32BE(MAGIC.length), hb = buf.subarray(MAGIC.length + 4, MAGIC.length + 4 + hl);
  return { hdr: JSON.parse(hb.toString('utf8')), hb, ct: buf.subarray(MAGIC.length + 4 + hl, buf.length - 16), tag: buf.subarray(buf.length - 16) };
}
function decrypt(buf, pass) {
  const { hdr, hb, ct, tag } = readHeader(buf), k = hdr.kdf;
  const key = crypto.scryptSync(String(pass).normalize('NFC'), Buffer.from(k.salt, 'base64'), 32, { N: k.N, r: k.r, p: k.p, maxmem: 128 * 1024 * 1024 });
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(hdr.iv, 'base64')); d.setAAD(hb); d.setAuthTag(tag);
  const plain = zlib.gunzipSync(Buffer.concat([d.update(ct), d.final()]), { maxOutputLength: 2 ** 31 - 1 });
  let o = 4; const n = plain.readUInt32BE(0), files = [];
  for (let i = 0; i < n; i++) {
    const pl = plain.readUInt16BE(o); o += 2; const rel = plain.toString('utf8', o, o + pl); o += pl;
    const sz = plain.readUInt32BE(o); o += 4; files.push({ rel, buf: plain.subarray(o, o + sz) }); o += sz;
  }
  return files;
}

/* ---------- serveurs jetables : Node local ou conteneur Docker ---------- */
async function waitUp(url, logs) {
  for (let i = 0; i < 300; i++) { try { if ((await fetch(url + '/api/status')).ok) return; } catch { } await sleep(100); }
  throw new Error('le serveur jetable ne démarre pas :\n' + logs());
}
function localServer(dir, port) {
  let proc = null, log = '';
  const url = `http://127.0.0.1:${port}`;
  return {
    kind: 'local', url, dataDir: dir,
    async start() {
      log = '';
      proc = spawn(process.execPath, [SERVER], { env: { ...process.env, ISOMESH_DATA: dir, ISOMESH_BACKUP_DIR: '', PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '0', PUBLIC_URL: url }, stdio: ['ignore', 'pipe', 'pipe'] });
      proc.stdout.on('data', d => { log += d; }); proc.stderr.on('data', d => { log += d; });
      await waitUp(url, () => log);
    },
    setupCode: () => fs.readFileSync(path.join(dir, 'code-installation.txt'), 'utf8').match(/:\s*(\S+)/)[1],
    async stop() { if (!proc || proc.exitCode !== null) return; proc.kill('SIGTERM'); await new Promise(r => proc.exitCode !== null ? r() : proc.once('exit', r)); },
    putBackup(name, buf) { const d = path.join(dir, 'sauvegardes'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, name), buf, { mode: 0o600 }); },
    snapshot: () => dir,
    writeUsers(json) { fs.writeFileSync(path.join(dir, 'users.json'), json, { mode: 0o600 }); },
    logs: () => log,
    async destroy() { await this.stop(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
function dockerServer(image, port, work) {
  const name = 'isomesh-restauration-' + process.pid, vol = name, url = `http://127.0.0.1:${port}`;
  /* petit conteneur Node éphémère, même image, même utilisateur (UID 1000), sur le même volume : pour déposer ou réécrire un fichier */
  const helper = (script, input) => sh('docker', ['run', '--rm', '-i', '--network', 'none', '-v', `${vol}:/data`, image, '-e', script], { input });
  return {
    kind: 'docker', url, name, vol,
    async start() {
      if (sh('docker', ['ps', '-aq', '-f', 'name=^' + name + '$']).stdout.trim()) sh('docker', ['start', name]);
      else {
        sh('docker', ['volume', 'create', vol]);
        sh('docker', ['run', '-d', '--name', name, '-p', `127.0.0.1:${port}:8080`, '--read-only', '--tmpfs', '/tmp:size=16m', '--cap-drop', 'ALL',
          '--security-opt', 'no-new-privileges', '--pids-limit', '128', '--memory', '512m', '-e', 'PUBLIC_URL=' + url, '-v', `${vol}:/data`, image]);
      }
      await waitUp(url, () => this.logs());
    },
    setupCode() { const m = this.logs().match(/code ([A-Z0-9-]{6,})\)/); if (!m) throw new Error('code d\'installation introuvable dans les journaux du conteneur'); return m[1]; },
    async stop() { sh('docker', ['stop', '-t', '10', name], { allowFail: true }); },
    putBackup(name_, buf) { helper(`const c=[];process.stdin.on('data',d=>c.push(d)).on('end',()=>require('fs').writeFileSync('/data/sauvegardes/${name_}',Buffer.concat(c),{mode:0o600}))`, buf); },
    snapshot() { const d = path.join(work, 'copie-data'); fs.rmSync(d, { recursive: true, force: true }); sh('docker', ['cp', name + ':/data', d]); return d; },
    writeUsers(json) { helper(`const c=[];process.stdin.on('data',d=>c.push(d)).on('end',()=>require('fs').writeFileSync('/data/users.json',Buffer.concat(c),{mode:0o600}))`, Buffer.from(json)); },
    logs: () => { const r = sh('docker', ['logs', name], { allowFail: true }); return (r.stdout || '') + (r.stderr || ''); },
    async destroy() { sh('docker', ['rm', '-f', name], { allowFail: true }); sh('docker', ['volume', 'rm', vol], { allowFail: true }); },
  };
}

/* ---------- mode --demo : fabrique une vraie sauvegarde sur un premier serveur jetable ---------- */
const PHRASE_DEMO = 'demo-restauration-' + crypto.randomBytes(6).toString('hex');
async function makeDemoBackup(work) {
  head('Préparation : sauvegarde fictive (--demo)');
  const port = await freePort(), src = localServer(fs.mkdtempSync(path.join(work, 'source-')), port);
  await src.start();
  try {
    const c = client(src.url), admin = { username: 'alex', name: 'Alex Martin', password: randPw() };
    let r = await c.call('/api/setup', 'POST', { code: src.setupCode(), ...admin }); if (!r.ok) throw new Error(r.txt);
    const nina = { username: 'nina', name: 'Nina Faure', password: randPw(), role: 'member' };
    await c.call('/api/users', 'POST', nina);
    const doc = (title, n) => ({ title, pages: [{ id: 'p1', name: 'Page 1', items: Array.from({ length: n }, (_, i) => ({ kind: 'node', id: 'n' + i, icon: 'server', x: i * 2, y: 1, label: 'SRV-' + (i + 1) })) }] });
    const ids = [];
    for (const [t, n] of [['Réseau du siège', 6], ['Agence de Lyon', 3], ['Salle serveurs', 4], ['Ancien schéma', 1]]) { r = await c.call('/api/diagrams', 'POST', { title: t, doc: doc(t, n) }); ids.push(r.json.id); }
    await c.call('/api/diagrams/' + ids[3], 'DELETE'); // un schéma à la corbeille : il doit revenir dans la corbeille
    r = await c.call('/api/backups', 'PUT', { on: false, passphrase: PHRASE_DEMO }); if (!r.ok) throw new Error(r.txt);
    r = await c.call('/api/backups/run', 'POST', {}); if (!r.ok) throw new Error(r.txt);
    const name = r.json.list[0].name, f = path.join(work, name);
    fs.copyFileSync(path.join(src.dataDir, 'sauvegardes', name), f);
    ok('Serveur source jetable', `2 comptes, 3 schémas, 1 à la corbeille → ${name}`);
    return { file: f, phrase: PHRASE_DEMO, accounts: [admin, nina] };
  } finally { await src.destroy(); }
}

/* ---------- déroulé ---------- */
async function main() {
  const t0 = Date.now(), work = fs.mkdtempSync(path.join(os.tmpdir(), 'isomesh-restauration-'));
  let srv = null, demo = null, info = {};
  const cleanup = async () => { if (srv) await srv.destroy().catch(() => { }); fs.rmSync(work, { recursive: true, force: true }); };
  try {
    if (!DEMO && !FILE) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 20).map(l => l.replace(/^ \*\s?/, '')).join('\n')); process.exitCode = 2; return; }
    if (DEMO) demo = await makeDemoBackup(work);
    const file = demo ? demo.file : path.resolve(FILE);

    /* 1. l'archive elle-même, sans le serveur */
    head('1. Archive');
    if (!fs.existsSync(file)) fatal('Fichier introuvable', file);
    const buf = fs.readFileSync(file), st = fs.statSync(file);
    let H; try { H = readHeader(buf); } catch (e) { fatal('En-tête lisible', e.message); }
    const hdr = H.hdr; info = { file: path.basename(file), size: st.size, created: hdr.created, kind: hdr.kind };
    ok('En-tête lisible', `sauvegarde ${hdr.kind} du ${fmtDate(hdr.created)} · ${hdr.diagrams} schéma(s), ${hdr.users} compte(s), ${hdr.files} fichier(s) · ${ko_(st.size)}`);
    check(hdr.cipher === 'aes-256-gcm' && hdr.kdf && hdr.kdf.alg === 'scrypt', 'Chiffrement', `${hdr.cipher}, clé scrypt N=${hdr.kdf && hdr.kdf.N}`);
    const ageDays = (Date.now() - hdr.created) / 864e5;
    (ageDays <= 8 ? ok : warn)('Fraîcheur', `${ageDays.toFixed(1)} jour(s)` + (ageDays > 8 ? ' : plus vieille qu\'une semaine, les sauvegardes planifiées tournent-elles ?' : ''));
    (st.size <= UPLOAD_MAX ? ok : warn)('Taille compatible avec « Restaurer depuis un fichier » dans le navigateur', st.size <= UPLOAD_MAX ? '≤ 18 Mo' : 'plus de 18 Mo : il faudra déposer le fichier dans le dossier des sauvegardes du serveur neuf');
    const phrase = demo ? demo.phrase : await askHidden('Phrase secrète de la sauvegarde : ');
    let files; try { files = decrypt(buf, phrase); } catch (e) { fatal('Déchiffrement hors serveur', /auth|unsupported state/i.test(e.message) ? 'phrase incorrecte, ou fichier modifié ou abîmé' : e.message); }
    const diagFiles = files.filter(f => /^diagrams\/[^/]+\.json$/.test(f.rel)), usersF = files.find(f => f.rel === 'users.json');
    let archUsers = []; try { archUsers = JSON.parse(usersF.buf.toString('utf8')); } catch { }
    ok('Déchiffrement hors serveur (contrôle indépendant)', `${files.length} fichier(s), ${ko_(files.reduce((a, f) => a + f.buf.length, 0))} une fois décompressés`);
    check(files.length === hdr.files && diagFiles.length === hdr.diagrams && archUsers.length === hdr.users, 'Contenu conforme à l\'en-tête', `${diagFiles.length} schéma(s), ${archUsers.length} compte(s)`);
    check(!!usersF && archUsers.some(u => u.role === 'admin' || u.admin), 'Au moins un compte administrateur dans la sauvegarde', archUsers.filter(u => u.role === 'admin' || u.admin).map(u => u.username).join(', '));
    const badJson = files.filter(f => /\.json$/.test(f.rel)).filter(f => { try { JSON.parse(f.buf.toString('utf8')); return false; } catch { return true; } });
    check(!badJson.length, 'Tous les fichiers JSON se relisent', badJson.length ? badJson.map(f => f.rel).slice(0, 5).join(', ') : `${files.filter(f => /\.json$/.test(f.rel)).length} fichier(s)`);
    const archTitles = new Map(diagFiles.map(f => { const d = JSON.parse(f.buf.toString('utf8')); return [f.rel.slice(9, -5), (d.doc || {}).title || '(sans titre)']; }));
    const trashN = files.filter(f => /^corbeille\/[^/]+\.json$/.test(f.rel)).length;
    info.archive = { files: files.length, diagrams: diagFiles.length, users: archUsers.length, trash: trashN };

    /* 2. serveur neuf, isolé */
    head('2. Serveur neuf jetable' + (DOCKER ? ' (Docker)' : ' (Node local)'));
    const port = await freePort();
    if (DOCKER) {
      let image = opt('--image');
      if (!image) { image = 'isomesh:restauration-test'; console.log('  … construction de l\'image depuis ce dépôt'); sh('docker', ['build', '-q', '-t', image, ROOT]); }
      srv = dockerServer(image, port, work); info.image = image;
    } else srv = localServer(fs.mkdtempSync(path.join(work, 'data-')), port);
    await srv.start();
    ok('Démarré, joignable seulement en local', srv.url + (DOCKER ? ` · conteneur ${srv.name} en lecture seule, sans capacités` : ''));
    const c = client(srv.url), tmp = { username: 'installation-jetable', name: 'Installation jetable', password: randPw() };
    let r = await c.call('/api/setup', 'POST', { code: srv.setupCode(), ...tmp });
    if (!r.ok) fatal('Première installation', r.txt);
    ok('Première installation (compte jetable, remplacé par la restauration)');

    /* 3. vérifier puis restaurer, comme depuis l'interface */
    head('3. Restauration');
    let src;
    if (st.size <= UPLOAD_MAX) src = { data: buf.toString('base64'), fileName: path.basename(file) };
    else { const nm = `isomesh-${new Date().toISOString().replace(/\D/g, '').slice(0, 8)}-${new Date().toISOString().replace(/\D/g, '').slice(8, 14)}-manuelle.isobak`; srv.putBackup(nm, buf); src = { name: nm }; }
    r = await c.call('/api/backups/check', 'POST', { ...src, passphrase: phrase });
    if (!r.ok) fatal('« Vérifier » accepte l\'archive', r.txt);
    check(r.json.diagrams === hdr.diagrams && r.json.users === hdr.users, '« Vérifier » accepte l\'archive', `${r.json.diagrams} schéma(s), ${r.json.users} compte(s)`);
    const tr = Date.now();
    r = await c.call('/api/backups/restore', 'POST', { ...src, passphrase: phrase, confirm: true });
    if (!r.ok) fatal('Restauration', r.txt);
    ok('Restauration terminée', `${((Date.now() - tr) / 1000).toFixed(1)} s · état précédent mis de côté : ${r.json.safety}`);
    check(r.json.stillIn === false, 'Le compte jetable n\'existe plus (comptes remplacés par ceux de la sauvegarde)');

    /* 4. les fichiers sur le disque sont exactement ceux de l'archive */
    head('4. Fichiers restaurés');
    await srv.stop();
    const data = srv.snapshot();
    const isJ = rel => /\.json$/.test(rel), same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
    let identical = 0; const diff = [];
    for (const f of files) {
      let disk; try { disk = fs.readFileSync(path.join(data, f.rel)); } catch { diff.push(f.rel + ' (absent)'); continue; }
      if (disk.equals(f.buf)) { identical++; continue; }
      if (/^audit\.log$/.test(f.rel) && disk.subarray(0, f.buf.length).equals(f.buf)) { identical++; continue; } // + lignes de la restauration
      if (isJ(f.rel)) { try { if (same(JSON.parse(disk), JSON.parse(f.buf))) { identical++; continue; } } catch { } }
      diff.push(f.rel);
    }
    // reglages.json est réécrit à la restauration (ordre des clés) : on compare le contenu
    check(!diff.length, 'Chaque fichier de l\'archive est revenu à l\'identique', diff.length ? diff.slice(0, 8).join(', ') : `${identical}/${files.length}`);
    const arch = new Set(files.map(f => f.rel)), extra = [];
    for (const d of ['diagrams', 'versions', 'thumbs', 'corbeille']) walk(path.join(data, d), d).forEach(rel => { if (!arch.has(rel)) extra.push(rel); });
    check(!extra.length, 'Aucun fichier en trop (rien ne reste du serveur d\'avant)', extra.slice(0, 5).join(', '));

    /* 5. l'application fonctionne sur les données restaurées */
    head('5. Contrôles fonctionnels');
    // compte administrateur temporaire, ajouté seulement à cette copie jetable (la sauvegarde ne contient pas de mot de passe en clair)
    const verif = { username: TMP_LOGIN, password: randPw() }, salt = crypto.randomBytes(16).toString('hex');
    const users2 = JSON.parse(fs.readFileSync(path.join(data, 'users.json'), 'utf8')).filter(u => u.username !== TMP_LOGIN);
    users2.push({ id: 'verif' + crypto.randomBytes(4).toString('hex'), username: TMP_LOGIN, name: 'Vérification restauration', role: 'admin', color: '#0ea5e9', created: Date.now(), salt, hash: crypto.scryptSync(verif.password, salt, 64).toString('hex') });
    srv.writeUsers(JSON.stringify(users2));
    await srv.start();
    ok('Le serveur redémarre sur les données restaurées');
    c.reset(); r = await login(c, verif.username, verif.password);
    if (!r.ok) fatal('Connexion d\'un administrateur', r.txt);
    ok('Connexion d\'un administrateur', r.mfa ? 'double authentification exigée par la sauvegarde : activée pour ce compte temporaire' : '');
    if (demo) { // en démo on connaît les vrais mots de passe : les comptes d'origine se reconnectent
      for (const a of demo.accounts) { const cc = client(srv.url), rr = await login(cc, a.username, a.password); check(rr.ok, `Compte d'origine « ${a.username} » : connexion avec son mot de passe d'origine`); }
    }
    r = await c.call('/api/users'); const names = (r.json || []).map(u => u.username).filter(u => u !== TMP_LOGIN);
    check(names.length === archUsers.length, 'Comptes', `${names.length} : ${names.join(', ')}`);
    r = await c.call('/api/diagrams'); const list = r.json || [];
    (list.length === archTitles.size ? ok : warn)('Schémas visibles par un administrateur', `${list.length}/${archTitles.size}` + (list.length < archTitles.size ? ' (les autres sont dans des dossiers réservés)' : ''));
    let opened = 0, items = 0; const broken = [];
    for (const [id, title] of archTitles) {
      const d = await c.call('/api/diagrams/' + id);
      if (d.status === 404 && !list.some(x => x.id === id)) continue; // dossier réservé
      if (d.ok && d.json && Array.isArray(d.json.pages)) { opened++; items += d.json.pages.reduce((a, p) => a + ((p.items || []).length), 0); }
      else broken.push(title);
    }
    check(!broken.length, 'Chaque schéma visible s\'ouvre', broken.length ? broken.join(', ') : `${opened} schéma(s), ${items} élément(s)`);
    r = await c.call('/api/trash');
    check(r.ok && (r.json || []).length <= trashN, 'Corbeille', `${(r.json || []).length} schéma(s) (${trashN} dans l'archive)`);
    r = await c.call('/api/audit/verify');
    check(r.ok && r.json.ok, 'Journal d\'audit intègre', r.json ? `${r.json.chained} ligne(s) scellée(s)` + (r.json.ok ? '' : ` · ${r.json.brokenCount} anomalie(s)`) : r.txt);
    const auditTxt = fs.readFileSync(path.join(data, 'audit.log'), 'utf8');
    check(!hdr.auditHead || auditTxt.includes('"h":"' + hdr.auditHead + '"'), 'L\'empreinte du journal notée dans l\'en-tête s\'y retrouve', hdr.auditHead ? hdr.auditHead.slice(0, 16) + '…' : 'pas d\'empreinte dans l\'en-tête');
    r = await c.call('/api/backups');
    (r.json && r.json.hasKey ? ok : warn)('Réglages de sauvegarde restaurés', r.json && r.json.hasKey ? `phrase enregistrée · ${r.json.on ? 'planifiées chaque ' + r.json.every + ' à ' + r.json.hour + ' h' : 'planification désactivée'}` : 'aucune phrase enregistrée : à choisir de nouveau après une vraie reprise');

    if (KEEP) {
      head('Serveur restauré laissé allumé (--garder)');
      console.log(`  ${srv.url}\n  Connectez-vous avec un vrai compte de la sauvegarde, ou avec ${TMP_LOGIN} / ${verif.password}\n  Ctrl+C pour tout effacer.`);
      await new Promise(res => process.once('SIGINT', res));
    }
  } catch (e) {
    if (!(e instanceof Stop)) ko('Erreur inattendue', e.message);
  } finally {
    await cleanup();
    if (results.length) {
      const nKo = results.filter(x => x.s === 'ko').length, nW = results.filter(x => x.s === 'warn').length;
      console.log(`\n${nKo ? '✗ ÉCHEC' : '✓ RESTAURATION VALIDÉE'} — ${results.filter(x => x.s === 'ok').length} contrôle(s) réussi(s), ${nW} avertissement(s), ${nKo} échec(s) · ${((Date.now() - t0) / 1000).toFixed(0)} s · serveur jetable effacé`);
      if (REPORT) writeReport(REPORT, info, nKo, t0);
      process.exitCode = nKo ? 1 : 0;
    }
  }
}
function sortKeys(v) { return Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v; }
function walk(abs, rel) { let out = []; let es = []; try { es = fs.readdirSync(abs, { withFileTypes: true }); } catch { return out; } for (const e of es) { if (e.isDirectory()) out = out.concat(walk(path.join(abs, e.name), rel + '/' + e.name)); else out.push(rel + '/' + e.name); } return out; }
function writeReport(f, info, nKo, t0) {
  const icon = { ok: '✅', warn: '⚠️', ko: '❌' }, secs = [...new Set(results.map(r => r.section))];
  const md = [`# Test de restauration Isomesh — ${new Date().toLocaleString('fr-FR')}`, '',
    `**Résultat : ${nKo ? 'ÉCHEC' : 'restauration validée'}** · durée ${((Date.now() - t0) / 1000).toFixed(0)} s · ${DOCKER ? 'Docker (' + (info.image || '') + ')' : 'serveur Node local'}${DEMO ? ' · sauvegarde fictive (--demo)' : ''}`, '',
    info.file ? `Archive : \`${info.file}\` (${ko_(info.size)}, sauvegarde ${info.kind} du ${fmtDate(info.created)})` : '', '',
    ...secs.flatMap(s => ['## ' + s, '', ...results.filter(r => r.section === s).map(r => `- ${icon[r.s]} ${r.t}${r.d ? ' — ' + r.d : ''}`), '']),
    'Le serveur de production n\'a pas été contacté. Le serveur jetable et ses données ont été effacés.', ''];
  fs.writeFileSync(f, md.join('\n')); console.log('Compte rendu : ' + path.resolve(f));
}

main();
