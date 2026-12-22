#!/usr/bin/env node
/*
 * Isomesh — serveur de collaboration (sans dépendance, Node.js >= 18)
 *
 *   node server/server.js                       démarre le serveur
 *   node server/server.js adduser <login> [--admin|--viewer]   crée un compte
 *   node server/server.js passwd <login>        change un mot de passe
 *   node server/server.js users                 liste les comptes
 *
 * Variables d'environnement : PORT (8080), HOST (0.0.0.0), ISOMESH_DATA (server/data),
 *   TLS_CERT + TLS_KEY (chemins PEM pour activer HTTPS), COOKIE_SECURE=1 (derrière un proxy HTTPS),
 *   TRUST_PROXY=1 (lire l'IP cliente dans X-Forwarded-For, uniquement derrière un proxy de confiance)
 */
'use strict';
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path');
const crypto = require('crypto'), readline = require('readline'), { EventEmitter } = require('events'), dns = require('dns'), net = require('net');

const APP_FILE = path.join(__dirname, '..', 'app', 'index.html');
const NOT_FOUND_FILE = path.join(__dirname, '..', 'app', '404.html');
const DATA = path.resolve((process.env.ISOMESH_DATA || process.env.ISOMESH_DATA) || path.join(__dirname, 'data'));
const DIAG_DIR = path.join(DATA, 'diagrams');
const PORT = +process.env.PORT || 8080, HOST = process.env.HOST || '0.0.0.0';
const TLS = process.env.TLS_CERT && process.env.TLS_KEY;
const COOKIE_SECURE = TLS || process.env.COOKIE_SECURE === '1';
const SESSION_DAYS = 14, MAX_BODY = 25 * 1024 * 1024, MAX_WS_MSG = 25 * 1024 * 1024;
const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#0ea5e9'];
fs.mkdirSync(DIAG_DIR, { recursive: true });

/* ---------- stockage ---------- */
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
// Écriture atomique (fichier temporaire puis renommage). Sous Windows, un antivirus peut verrouiller le fichier
// quelques millisecondes : on réessaie, puis on écrit directement. Ne lève jamais d'exception (sinon le serveur s'arrêterait).
const writeJSON = (f, o) => {
  const d = JSON.stringify(o), t = f + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(t, d);
    for (let i = 0; ; i++) {
      try { fs.renameSync(t, f); return; }
      catch (e) { if (i >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; const w = Date.now() + 25 * (i + 1); while (Date.now() < w); }
    }
  } catch (e) {
    try { fs.writeFileSync(f, d); } catch (e2) { console.error('Écriture impossible : ' + f + ' (' + (e2.code || e2.message) + ')'); }
    try { fs.rmSync(t, { force: true }); } catch { }
  }
};
const USERS_F = path.join(DATA, 'users.json'), SESS_F = path.join(DATA, 'sessions.json');
let users = readJSON(USERS_F, []);
let sessions = readJSON(SESS_F, {}); // sha256(token) -> { uid, exp }
const saveUsers = () => writeJSON(USERS_F, users);
let sessTimer = null;
const saveSessions = () => { clearTimeout(sessTimer); sessTimer = setTimeout(() => writeJSON(SESS_F, sessions), 300); };
const uid = (n = 9) => crypto.randomBytes(n).toString('base64url');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const ACC_ROLES = ['admin', 'member', 'viewer'];
const accRole = u => ACC_ROLES.includes(u.role) ? u.role : (u.admin ? 'admin' : 'member');
/* droit de décider si un dossier est personnel ou d'équipe : toujours pour un administrateur, sur décision d'un administrateur pour un membre, jamais pour un lecteur */
const canShareF = u => accRole(u) === 'admin' || (accRole(u) === 'member' && u.shareFolders === true);
const publicUser = u => ({ id: u.id, username: u.username, name: u.name, role: accRole(u), admin: accRole(u) === 'admin', shareFolders: canShareF(u), color: u.color, mfa: mfaOn(u), mfaRequired: mfaRequired(u), sso: !!u.oidc, ssoOnly: !!u.ssoOnly });
/* Droits sur un schéma : none < read < edit < manage (le plus élevé s'applique) */
const RIGHTS = ['none', 'read', 'edit', 'manage'], rank = r => Math.max(0, RIGHTS.indexOf(r));
function rightOn(u, meta) {
  const ar = accRole(u); if (ar === 'admin') return 'manage';
  let r = meta.createdBy === u.id ? 'manage' : 'none';
  const a = meta.access || {}, ur = a.users && a.users[u.id], g = meta.id ? govOf(meta.id) : null;
  /* schéma rangé dans un dossier réservé : seuls ses membres y ont accès (en plus du créateur et des accès individuels) */
  const tr = g ? (g.members[u.id] || 'none') : (a.team || 'none');
  if (rank(ur) > rank(r)) r = ur; if (rank(tr) > rank(r)) r = tr;
  if (ar === 'viewer' && rank(r) > 1) r = 'read';
  return RIGHTS.includes(r) ? r : 'none';
}
const admins = () => users.filter(u => accRole(u) === 'admin');

function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') }; }
function checkPw(u, pw) { try { return crypto.timingSafeEqual(crypto.scryptSync(String(pw), u.salt, 64), Buffer.from(u.hash, 'hex')); } catch { return false; } }
const validLogin = s => typeof s === 'string' && /^[a-zA-Z0-9._-]{2,32}$/.test(s);
const validPw = s => typeof s === 'string' && s.length >= 12 && s.length <= 200;
// Mot de passe absent = champ vidé en route (extension du navigateur), à ne pas confondre avec un mot de passe trop court
const pwError = (s, short) => validPw(s) ? '' : typeof s !== 'string' || !s ? 'Mot de passe non reçu par le serveur : une extension du navigateur l\'a peut-être bloqué' : s.length > 200 ? 'Mot de passe trop long (200 caractères maximum)' : short || 'Mot de passe trop court (12 caractères minimum)';
function createUser({ username, name, password, admin, role }) {
  if (!validLogin(username)) throw new Error('Identifiant invalide (2–32 caractères : lettres, chiffres, . _ -)');
  if (!validPw(password)) throw new Error(pwError(password));
  if (users.some(u => u.username.toLowerCase() === username.toLowerCase())) throw new Error('Cet identifiant existe déjà');
  const u = { id: uid(), username, name: String(name || username).slice(0, 60), role: ACC_ROLES.includes(role) ? role : (admin ? 'admin' : 'member'), color: COLORS[users.length % COLORS.length], created: Date.now(), ...hashPw(password) };
  users.push(u); saveUsers(); return u;
}

/* ---------- double authentification (TOTP, RFC 6238) ----------
   Facultative par défaut : chacun l'active dans « Mon compte ». Un administrateur peut l'exiger
   pour les administrateurs ou pour tous (data/reglages.json). Codes de secours stockés hachés. */
const SET_F = path.join(DATA, 'reglages.json'), MFA_POL = ['facultative', 'admins', 'tous'];
const SETTINGS = Object.assign({ mfa: 'facultative' }, readJSON(SET_F, {}));
if (!MFA_POL.includes(SETTINGS.mfa)) SETTINGS.mfa = 'facultative';
const saveSettings = () => { writeJSON(SET_F, SETTINGS); try { fs.chmodSync(SET_F, 0o600); } catch { } }; // contient le secret client OIDC
const mfaOn = u => !!(u && u.mfa && u.mfa.on && u.mfa.secret);
const mfaRequired = u => SETTINGS.mfa === 'tous' || (SETTINGS.mfa === 'admins' && accRole(u) === 'admin');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32enc(buf) { let bits = 0, val = 0, out = ''; for (const b of buf) { val = ((val << 8) | b) & 0xffff; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(val << (5 - bits)) & 31]; return out; }
function b32dec(s) { let bits = 0, val = 0; const out = []; for (const c of String(s).toUpperCase()) { const i = B32.indexOf(c); if (i < 0) continue; val = ((val << 5) | i) & 0xffff; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
function totpAt(secret, counter) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', b32dec(secret)).update(msg).digest(), o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
/* code à 6 chiffres accepté sur ±30 s ; un code déjà utilisé est refusé (rejeu) */
function totpCheck(secret, code, last) {
  code = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code)) return null;
  const c0 = Math.floor(Date.now() / 30e3);
  for (const c of [c0 - 1, c0, c0 + 1]) if (c > (last || 0) && crypto.timingSafeEqual(Buffer.from(totpAt(secret, c)), Buffer.from(code))) return c;
  return null;
}
const newSecret = () => b32enc(crypto.randomBytes(20));
const otpUri = (u, secret) => `otpauth://totp/${encodeURIComponent('Isomesh:' + u.username)}?secret=${secret}&issuer=Isomesh`;
const normCode = c => String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function newRecovery(u) { const codes = Array.from({ length: 10 }, () => { const h = crypto.randomBytes(5).toString('hex'); return h.slice(0, 5) + '-' + h.slice(5); }); u.mfa.codes = codes.map(c => sha(normCode(c))); return codes; }
/* vérifie un code (6 chiffres ou code de secours) ; renvoie 'totp', 'secours' ou null */
function mfaVerify(u, code) {
  const c = totpCheck(u.mfa.secret, code, u.mfa.last); if (c != null) { u.mfa.last = c; saveUsers(); return 'totp'; }
  const h = sha(normCode(code)), i = normCode(code).length === 10 ? (u.mfa.codes || []).indexOf(h) : -1;
  if (i >= 0) { u.mfa.codes.splice(i, 1); saveUsers(); return 'secours'; }
  return null;
}
function mfaEnable(u, secret, counter) { u.mfa = { on: true, secret, since: Date.now(), last: counter }; delete u.mfaPending; const codes = newRecovery(u); saveUsers(); return codes; }
/* étape intermédiaire de connexion : mot de passe correct, code attendu (5 minutes, 5 essais) */
const MFA_T = new Map();
function mfaTicket(u) { for (const [k, t] of MFA_T) if (t.exp < Date.now()) MFA_T.delete(k); const t = crypto.randomBytes(24).toString('base64url'); MFA_T.set(sha(t), { uid: u.id, exp: Date.now() + 5 * 60e3, tries: 0 }); return t; }

/* ---------- clés d'accès (passkeys, WebAuthn) ----------
   Connexion sans mot de passe, résistante à l'hameçonnage : la clé privée reste dans l'appareil (Touch ID, Windows Hello,
   téléphone, clé USB) et ne signe que pour l'adresse exacte d'Isomesh. Le serveur ne garde que la clé publique.
   Vérification faite ici, sans dépendance : CBOR minimal, clé COSE convertie en JWK, signature vérifiée par node:crypto. */
function cborDecode(buf) {
  let o = 0;
  const need = n => { if (n < 0 || o + n > buf.length) throw new Error('CBOR'); };
  const len = ai => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); return buf[o++]; }
    if (ai === 25) { need(2); const v = buf.readUInt16BE(o); o += 2; return v; }
    if (ai === 26) { need(4); const v = buf.readUInt32BE(o); o += 4; return v; }
    throw new Error('CBOR');
  };
  const item = depth => {
    if (depth > 8) throw new Error('CBOR'); need(1);
    const b = buf[o++], mt = b >> 5, ai = b & 31;
    if (mt === 7) { if (ai === 20) return false; if (ai === 21) return true; if (ai === 22 || ai === 23) return null; throw new Error('CBOR'); }
    const n = len(ai);
    if (mt === 0) return n;
    if (mt === 1) return -1 - n;
    if (mt === 2 || mt === 3) { need(n); const v = buf.subarray(o, o + n); o += n; return mt === 2 ? v : v.toString('utf8'); }
    if (mt === 4) { if (n > 64) throw new Error('CBOR'); const a = []; for (let i = 0; i < n; i++) a.push(item(depth + 1)); return a; }
    if (mt === 5) { if (n > 64) throw new Error('CBOR'); const m = new Map(); for (let i = 0; i < n; i++) { const k = item(depth + 1); m.set(k, item(depth + 1)); } return m; }
    throw new Error('CBOR');
  };
  const v = item(0); return { v, end: o };
}
/* clé publique COSE → JWK : ES256 (P-256), RS256 et Ed25519, les seuls algorithmes proposés au navigateur */
function coseToKey(m) {
  if (!(m instanceof Map)) throw new Error('Clé illisible');
  const kty = m.get(1), alg = m.get(3), b = k => { const v = m.get(k); if (!Buffer.isBuffer(v)) throw new Error('Clé illisible'); return v.toString('base64url'); };
  let jwk;
  if (kty === 2 && alg === -7 && m.get(-1) === 1) jwk = { kty: 'EC', crv: 'P-256', x: b(-2), y: b(-3) };
  else if (kty === 3 && alg === -257) jwk = { kty: 'RSA', n: b(-1), e: b(-2) };
  else if (kty === 1 && alg === -8 && m.get(-1) === 6) jwk = { kty: 'OKP', crv: 'Ed25519', x: b(-2) };
  else throw new Error('Type de clé non pris en charge');
  crypto.createPublicKey({ key: jwk, format: 'jwk' }); // clé invalide → exception
  return { alg, jwk };
}
const PK_UP = 0x01, PK_UV = 0x04, PK_AT = 0x40;
function parseAuthData(ad) {
  if (!Buffer.isBuffer(ad) || ad.length < 37 || ad.length > 4096) throw new Error('Données d\'authentification invalides');
  const r = { rpIdHash: ad.subarray(0, 32), flags: ad[32], count: ad.readUInt32BE(33) };
  if (r.flags & PK_AT) {
    if (ad.length < 55) throw new Error('Données d\'authentification invalides');
    const l = ad.readUInt16BE(53); if (l < 16 || l > 1023 || ad.length < 55 + l) throw new Error('Identifiant de clé invalide');
    r.credId = ad.subarray(55, 55 + l); r.cose = cborDecode(ad.subarray(55 + l)).v;
  }
  return r;
}
/* clientDataJSON : type attendu, origine = l'adresse d'Isomesh (HTTPS, ou localhost en local), jamais depuis une iframe */
function clientData(req, b64, type) {
  const raw = Buffer.from(String(b64 || ''), 'base64url'); if (!raw.length || raw.length > 4096) throw new Error('Réponse de l\'appareil invalide');
  let c; try { c = JSON.parse(raw.toString('utf8')); } catch { throw new Error('Réponse de l\'appareil invalide'); }
  if (!c || c.type !== type || typeof c.challenge !== 'string' || c.crossOrigin === true) throw new Error('Réponse de l\'appareil invalide');
  let o; try { o = new URL(String(c.origin)); } catch { throw new Error('Origine invalide'); }
  const local = o.hostname === 'localhost' || o.hostname.endsWith('.localhost');
  if (o.host !== String(req.headers.host || '') || !(o.protocol === 'https:' || (o.protocol === 'http:' && local))) throw new Error('Origine invalide');
  return { c, raw, rpId: o.hostname };
}
const PK_CH = new Map(); // défi (base64url) -> { kind, uid, exp } : à usage unique, 2 minutes
function pkChallenge(kind, uid_) {
  const n = Date.now(); for (const [k, v] of PK_CH) if (v.exp < n) PK_CH.delete(k);
  if (PK_CH.size > 2000) PK_CH.delete(PK_CH.keys().next().value);
  const ch = crypto.randomBytes(32).toString('base64url'); PK_CH.set(ch, { kind, uid: uid_ || null, exp: n + 2 * 60e3 }); return ch;
}
function takeChallenge(ch, kind, uid_) { const v = PK_CH.get(ch); PK_CH.delete(ch); return !!(v && v.kind === kind && v.exp >= Date.now() && (!uid_ || v.uid === uid_)); }
const PK_ALGS = [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }];
const pkList = u => (u.passkeys || []).map(k => ({ id: k.id, name: k.name, created: k.created, last: k.last || null }));
function pkVerify(k, adRaw, cdRaw, sig) {
  const key = crypto.createPublicKey({ key: k.jwk, format: 'jwk' }), data = Buffer.concat([adRaw, crypto.createHash('sha256').update(cdRaw).digest()]);
  try { return k.alg === -8 ? crypto.verify(null, data, key, sig) : crypto.verify('sha256', data, key, sig); } catch { return false; }
}

/* ---------- connexion d'entreprise (SSO OpenID Connect) ----------
   Flux « authorization code » avec PKCE : le navigateur va se connecter chez le fournisseur d'identité de l'entreprise
   (Entra ID, Google Workspace, Keycloak, Authentik…), qui le renvoie ici avec un code ; le serveur échange ce code contre
   un jeton d'identité signé et en vérifie la signature, l'émetteur, le destinataire, l'expiration et le nonce.
   Aucune porte d'entrée pour d'autres programmes : seul Isomesh contacte le fournisseur. Le compte local de secours reste. */
const OIDC_DEF = { on: false, label: '', issuer: '', clientId: '', secret: '', scopes: 'openid profile email', groupsClaim: 'groups', adminGroups: [], memberGroups: [], viewerGroups: [], defaultRole: 'member', autoCreate: true };
const oidcCfg = () => ({ ...OIDC_DEF, ...(SETTINGS.oidc || {}) });
const oidcReady = () => { const c = oidcCfg(); return !!(c.on && c.issuer && c.clientId); };
const SSO_HOURS = 12; // une session SSO est courte : un compte désactivé chez le fournisseur perd vite l'accès
const trimSlash = s => String(s || '').replace(/\/+$/, '');
/* HTTPS obligatoire pour parler au fournisseur ; http seulement en local (tests, fournisseur sur la même machine) */
function okEndpoint(u) { let x; try { x = new URL(u); } catch { return false; } if (x.username || x.password) return false; return x.protocol === 'https:' || (x.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname)); }
async function getJSON(u, opts = {}) {
  if (!okEndpoint(u)) throw new Error('Adresse refusée (HTTPS obligatoire) : ' + String(u || '—').slice(0, 120));
  let r; try { r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(10000), ...opts }); } catch (e) { throw new Error('Fournisseur injoignable : ' + new URL(u).host); }
  const t = await r.text(); if (t.length > 1e6) throw new Error('Réponse trop volumineuse');
  let j; try { j = JSON.parse(t); } catch { throw new Error('Réponse illisible de ' + new URL(u).host + ' (' + r.status + ')'); }
  if (!r.ok) throw new Error(String((j && (j.error_description || j.error)) || 'Erreur ' + r.status).slice(0, 200));
  return j;
}
const OIDC_C = { key: '', conf: null, at: 0, jwks: null, jwksAt: 0 };
async function oidcConf(force) {
  const iss = trimSlash(oidcCfg().issuer);
  if (!force && OIDC_C.key === iss && OIDC_C.conf && Date.now() - OIDC_C.at < 3600e3) return OIDC_C.conf;
  const d = await getJSON(iss + '/.well-known/openid-configuration');
  if (trimSlash(d.issuer) !== iss) throw new Error('L\'émetteur annoncé (' + String(d.issuer).slice(0, 120) + ') ne correspond pas à l\'adresse configurée');
  for (const k of ['authorization_endpoint', 'token_endpoint', 'jwks_uri']) if (!okEndpoint(d[k])) throw new Error('Point d\'accès « ' + k + ' » absent ou non HTTPS');
  Object.assign(OIDC_C, { key: iss, conf: d, at: Date.now(), jwks: null, jwksAt: 0 }); return d;
}
async function oidcKeys(kid, force) {
  const d = await oidcConf();
  if (force || !OIDC_C.jwks || Date.now() - OIDC_C.jwksAt > 3600e3) { const j = await getJSON(d.jwks_uri); OIDC_C.jwks = Array.isArray(j.keys) ? j.keys.slice(0, 50) : []; OIDC_C.jwksAt = Date.now(); }
  return OIDC_C.jwks.filter(k => k && (!kid || k.kid === kid));
}
/* algorithmes asymétriques uniquement : « none » et HS256 (secret partagé) sont refusés */
const JWT_ALGS = { RS256: ['sha256', 'RSA'], RS384: ['sha384', 'RSA'], RS512: ['sha512', 'RSA'], PS256: ['sha256', 'RSA', 1], PS384: ['sha384', 'RSA', 1], ES256: ['sha256', 'EC'], ES384: ['sha384', 'EC'], EdDSA: [null, 'OKP'] };
const jwkPub = k => k.kty === 'RSA' ? { kty: 'RSA', n: k.n, e: k.e } : k.kty === 'EC' ? { kty: 'EC', crv: k.crv, x: k.x, y: k.y } : { kty: 'OKP', crv: k.crv, x: k.x };
async function verifyIdToken(tok, nonce) {
  const c = oidcCfg(), p = String(tok || '').split('.');
  if (p.length !== 3 || tok.length > 16384) throw new Error('Jeton d\'identité absent ou invalide');
  let h, pl; try { h = JSON.parse(Buffer.from(p[0], 'base64url')); pl = JSON.parse(Buffer.from(p[1], 'base64url')); } catch { throw new Error('Jeton d\'identité illisible'); }
  const a = JWT_ALGS[h && h.alg]; if (!a) throw new Error('Algorithme de signature refusé : ' + String(h && h.alg).slice(0, 20));
  const data = Buffer.from(p[0] + '.' + p[1]), sig = Buffer.from(p[2], 'base64url');
  const check = keys => keys.some(k => {
    try {
      if (k.kty !== a[1] || (k.use && k.use !== 'sig') || (k.alg && k.alg !== h.alg)) return false;
      const key = crypto.createPublicKey({ key: jwkPub(k), format: 'jwk' });
      const o = a[1] === 'EC' ? { key, dsaEncoding: 'ieee-p1363' } : a[2] ? { key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST } : key;
      return crypto.verify(a[0], data, o, sig);
    } catch { return false; }
  });
  /* clé inconnue : le fournisseur a peut-être changé de clé, on recharge la liste une fois */
  if (!check(await oidcKeys(h.kid)) && !check(await oidcKeys(h.kid, true))) throw new Error('Signature du jeton d\'identité invalide');
  const now = Date.now() / 1000, aud = Array.isArray(pl.aud) ? pl.aud : [pl.aud];
  if (trimSlash(pl.iss) !== trimSlash(c.issuer)) throw new Error('Jeton émis par un autre fournisseur');
  if (!aud.includes(c.clientId) || (aud.length > 1 && pl.azp && pl.azp !== c.clientId)) throw new Error('Jeton destiné à une autre application');
  if (!(typeof pl.exp === 'number' && pl.exp > now - 60)) throw new Error('Jeton expiré');
  if (typeof pl.iat === 'number' && pl.iat > now + 300) throw new Error('Jeton daté du futur : vérifiez l\'heure du serveur');
  if (!nonce || pl.nonce !== nonce) throw new Error('Jeton rejoué ou détourné (nonce)');
  if (typeof pl.sub !== 'string' || !pl.sub || pl.sub.length > 255) throw new Error('Identifiant de l\'utilisateur absent du jeton');
  return pl;
}
async function oidcToken(code, verifier, redirectUri) {
  const c = oidcCfg(), d = await oidcConf();
  const body = new URLSearchParams({ grant_type: 'authorization_code', code: String(code).slice(0, 2048), redirect_uri: redirectUri, code_verifier: verifier, client_id: c.clientId });
  const headers = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
  const meth = Array.isArray(d.token_endpoint_auth_methods_supported) ? d.token_endpoint_auth_methods_supported : ['client_secret_basic'];
  if (c.secret) { if (meth.includes('client_secret_basic')) headers.authorization = 'Basic ' + Buffer.from(encodeURIComponent(c.clientId) + ':' + encodeURIComponent(c.secret)).toString('base64'); else body.set('client_secret', c.secret); }
  return getJSON(d.token_endpoint, { method: 'POST', headers, body: body.toString() });
}
/* groupes lus dans le jeton : nom de champ réglable, chemin pointé possible (ex. realm_access.roles pour Keycloak) */
function claimGroups(pl) {
  let v = pl; for (const k of String(oidcCfg().groupsClaim || 'groups').split('.')) v = v && typeof v === 'object' ? v[k] : undefined;
  return (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\s]+/) : []).map(g => String(g).replace(/^\//, '').trim().toLowerCase()).filter(Boolean).slice(0, 500);
}
const oidcMapped = () => { const c = oidcCfg(); return [c.adminGroups, c.memberGroups, c.viewerGroups].some(l => (l || []).length); };
/* rôle d'après les groupes (le plus élevé l'emporte) ; null : aucun groupe reconnu */
function roleFromGroups(gs) {
  const c = oidcCfg(), has = l => (l || []).some(g => gs.includes(String(g).replace(/^\//, '').toLowerCase()));
  return has(c.adminGroups) ? 'admin' : has(c.memberGroups) ? 'member' : has(c.viewerGroups) ? 'viewer' : null;
}
/* identifiant Isomesh tiré du compte d'entreprise, jamais celui d'un compte existant (pas de prise de contrôle par homonymie) */
function ssoUsername(pl) {
  let b = String(pl.preferred_username || (pl.email || '').split('@')[0] || 'sso').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 28) || 'sso';
  if (b.length < 2) b += '-sso';
  let u = b, i = 2; while (users.some(x => x.username.toLowerCase() === u.toLowerCase())) u = b + '-' + i++;
  return u;
}
const reqOrigin = req => {
  const fp = TRUST_PROXY ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() : '', host = String(req.headers.host || '');
  if (!/^[a-z0-9.\-]+(:\d{1,5})?$|^\[[0-9a-f:]+\](:\d{1,5})?$/i.test(host)) return null;
  return (TLS || COOKIE_SECURE || fp === 'https' ? 'https' : 'http') + '://' + host;
};
const OIDC_ST = new Map(); // état (aléatoire, lié au navigateur par un cookie) -> { verifier, nonce, redirectUri, exp, link }
const oidcCookie = (v, age) => `isomesh_oidc=${v}; Path=/api/oidc; HttpOnly; SameSite=Lax; Max-Age=${age}${COOKIE_SECURE ? '; Secure' : ''}`;
/* fin du retour du fournisseur : petite page qui renvoie vers l'app (sans recopier le code dans un en-tête Referer) */
function ssoDone(res, hash, cookies) {
  send(res, 200, `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url=/${hash}"><title>Isomesh</title><p>Connexion… <a href="/${hash}">continuer</a></p>`,
    { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': [oidcCookie('', 0), ...(cookies || [])] });
}

/* ---------- sessions : appareils connectés ---------- */
const UA_MAX = 300;
const sessKeyOf = req => sha(parseCookies(req.headers.cookie).isomesh_sid || '');
/* ferme des sessions et coupe tout de suite les connexions temps réel qui en dépendent */
function dropSessions(pred) {
  const gone = new Set(); for (const k in sessions) if (pred(sessions[k], k)) { delete sessions[k]; gone.add(k); }
  if (!gone.size) return 0; saveSessions();
  for (const r of loaded.values()) for (const c of r.clients.values()) if (gone.has(c.sk)) c.ws.close();
  return gone.size;
}

/* ---------- schémas ---------- */
const diagPath = id => path.join(DIAG_DIR, id + '.json');
const THUMB_DIR = path.join(DATA, 'thumbs'); fs.mkdirSync(THUMB_DIR, { recursive: true });
const thumbPath = id => path.join(THUMB_DIR, id + '.jpg');
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(id);
const loaded = new Map(); // id -> room
/* Historique des versions : data/versions/<schéma>/<horodatage>.json + index.json */
const VER_DIR = path.join(DATA, 'versions'), SNAP_MS = 10 * 60e3, MAX_AUTO_VERSIONS = 60;
const verDir = id => path.join(VER_DIR, id);
/* Corbeille : un schéma supprimé y reste 30 jours (fichier, historique et aperçu), puis il est effacé pour de bon */
const TRASH_DIR = path.join(DATA, 'corbeille'), TRASH_DAYS = 30; fs.mkdirSync(TRASH_DIR, { recursive: true });
const trashPath = id => path.join(TRASH_DIR, id + '.json'), trashVer = id => path.join(TRASH_DIR, id + '.versions'), trashThumb = id => path.join(TRASH_DIR, id + '.jpg');
const mvIf = (a, b) => { if (fs.existsSync(a)) fs.renameSync(a, b); };
/* Dossiers d'équipe : data/dossiers-equipe.json */
const TEAMF_F = path.join(DATA, 'dossiers-equipe.json');
const TEAMF = (() => { const t = readJSON(TEAMF_F, {}); return { folders: Array.isArray(t.folders) ? t.folders : [], place: t.place && typeof t.place === 'object' ? t.place : {} }; })();
const saveTeamF = () => writeJSON(TEAMF_F, TEAMF);
/* Arbre de dossiers : un parent invalide, une boucle ou plus de 8 niveaux ramènent le dossier à la racine */
function fixTree(list) {
  const by = new Map(list.map(f => [f.id, f]));
  for (const f of list) if (!f.parent || !by.has(f.parent) || f.parent === f.id) f.parent = null;
  for (const f of list) { const seen = new Set([f.id]); let c = f, d = 0; while (c.parent) { if (seen.has(c.parent) || ++d > 8) { f.parent = null; break; } seen.add(c.parent); c = by.get(c.parent); } }
  return list;
}
const subtree = (list, id) => { const out = new Set([id]); let grew = true; while (grew) { grew = false; for (const f of list) if (f.parent && out.has(f.parent) && !out.has(f.id)) { out.add(f.id); grew = true; } } return out; };
/* Dossiers réservés (par exemple un dossier par client) : un dossier d'équipe qui a une liste de membres n'est visible que d'eux
   (et des admins), sous-dossiers compris. Le dossier réservé le plus proche décide : ses membres ont sur les schémas rangés dedans
   le droit indiqué (lecture, modification, gestion) et l'accès « équipe » de ces schémas ne s'applique plus. */
const FOLDER_RIGHTS = ['read', 'edit', 'manage'];
const isRestricted = f => !!(f && f.members && typeof f.members === 'object' && !Array.isArray(f.members));
function govFolder(fid) {
  if (!fid) return null; const by = new Map(TEAMF.folders.map(f => [f.id, f])); let f = by.get(fid), d = 0;
  while (f && d++ < 12) { if (isRestricted(f)) return f; f = f.parent ? by.get(f.parent) : null; }
  return null;
}
const govOf = diagId => Object.prototype.hasOwnProperty.call(TEAMF.place, diagId) ? govFolder(TEAMF.place[diagId]) : null;
/* droit d'un compte dans un dossier réservé (null = dossier non réservé) */
function folderRight(u, g) {
  if (!g) return null; if (accRole(u) === 'admin') return 'manage';
  const r = g.members[u.id]; if (!FOLDER_RIGHTS.includes(r)) return 'none';
  return accRole(u) === 'viewer' ? 'read' : r;
}
/* peut renommer, déplacer, supprimer ce dossier d'équipe : un dossier réservé se gère avec « Gestion » ; son créateur garde la main sur un simple sous-dossier s'il peut encore y écrire */
function canEditTeamF(u, f) {
  if (accRole(u) === 'admin') return true; const g = govFolder(f.id), fr = folderRight(u, g);
  return fr === 'manage' || (f.by === u.id && (!g || (g !== f && rank(fr) >= 2)));
}
const canSeeTeamF = (u, f) => { const g = govFolder(f.id); return !g || rank(folderRight(u, g)) >= 1; };
/* peut ranger ou créer quelque chose dans ce dossier d'équipe (null = racine) */
const canFillTeamF = (u, fid) => { const g = govFolder(fid); return !g || rank(folderRight(u, g)) >= 2; };
/* un schéma qui entre dans un dossier réservé perd son accès « équipe » : il ne redevient pas visible de tous s'il en sort */
function privatize(ids) {
  for (const d of ids) { const mt = getMeta(d); if (mt && mt.access && mt.access.team && mt.access.team !== 'none') { mt.access = { ...mt.access, team: 'none' }; saveMeta(d, mt); } }
}
const cleanName = v => String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
function purgeForever(id) { if (TEAMF.place[id]) { delete TEAMF.place[id]; saveTeamF(); } fs.rmSync(trashPath(id), { force: true }); fs.rmSync(trashVer(id), { recursive: true, force: true }); fs.rmSync(trashThumb(id), { force: true }); }
function purgeTrash() {
  const lim = Date.now() - TRASH_DAYS * 864e5;
  for (const f of fs.readdirSync(TRASH_DIR).filter(f => f.endsWith('.json'))) {
    const id = f.slice(0, -5), d = readJSON(trashPath(id), null);
    if (!d || !d.deleted || d.deleted.at < lim) purgeForever(id);
  }
}
const verIndex = id => readJSON(path.join(verDir(id), 'index.json'), []);
function snapshot(room, name, user) {
  if (room.gone) return null; /* schéma mis à la corbeille : plus rien n'est écrit */
  const dir = verDir(room.id); fs.mkdirSync(dir, { recursive: true });
  const idx = verIndex(room.id); let t = Date.now(); while (idx.some(v => v.t === t)) t++;
  writeJSON(path.join(dir, t + '.json'), room.doc);
  const eds = [...(room.eds || [])]; room.eds = new Set();
  idx.unshift({ t, name: String(name || '').slice(0, 80), by: user ? user.id : room.meta.updatedBy, ...(eds.length ? { eds } : {}) });
  let autos = 0; const keep = [];
  for (const v of idx) { if (v.name || ++autos <= MAX_AUTO_VERSIONS) keep.push(v); else { try { fs.unlinkSync(path.join(dir, v.t + '.json')); } catch {} } }
  writeJSON(path.join(dir, 'index.json'), keep); room.lastSnap = Date.now(); room.snapDirty = false; return t;
}
/* Sécurité : les valeurs de couleur et d'image d'un document finissent dans des attributs HTML/SVG.
   On n'accepte que des formats sûrs (anti-injection / XSS stockée entre collaborateurs). */
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,24}|(rgb|hsl)a?\([\d.,%\s]+\)|none|transparent|currentColor)$/i;
const SAFE_SRC = /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i;
// Identifiants et champs numériques : jamais de texte libre (ils sont insérés tels quels dans le SVG des clients)
const SAFE_ID = /^[\w.:-]{1,80}$/, NUM_KEYS = new Set(['x', 'y', 'w', 'h', 'scale', 'size', 'width', 'labelH', 'opacity', 'i']);
function secDeep(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 14) return o;
  for (const k of Object.keys(o)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') { delete o[k]; continue; }
    const v = o[k];
    if (typeof v === 'string') {
      if (/colou?r|fill|stroke|^col$|^bg$/i.test(k) && !SAFE_COLOR.test(v.trim())) delete o[k];
      else if ((k === 'src' || k === 'href') && !SAFE_SRC.test(v)) delete o[k];
      else if (k === 'id' && !SAFE_ID.test(v)) delete o[k];
      else if (NUM_KEYS.has(k)) { const n = Number(v); if (v.trim() !== '' && Number.isFinite(n)) o[k] = n; else delete o[k]; }
    } else if (v && typeof v === 'object') secDeep(v, depth + 1);
  }
  return o;
}
function blankDoc(title) { return { v: 1, title: title || 'Nouveau schéma', pages: [{ id: uid(6), name: 'Page 1', items: [] }], customIcons: [] }; }
/* Remise en forme d'un schéma reçu (fichier, serveur, sauvegarde) : chaque champ connu reprend le type attendu,
   ce qui est irrécupérable est retiré. Un fichier abîmé ou piégé s'ouvre ainsi sans faire planter l'affichage. */
const SHAPE_STR=new Set(['kind','label','sub','desc','icon','name','title','text','note','layer','media','style','arrow','route','cidr','font','align','url','shape']),
  isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v),
  toStr=v=>typeof v==='string'?v:typeof v==='number'||typeof v==='boolean'?String(v):undefined;
function shapeItem(i){if(!isObj(i)||typeof i.id!=='string')return null;
  for(const k of Object.keys(i)){const v=i[k];
    if(SHAPE_STR.has(k)){const s=toStr(v);if(s===undefined)delete i[k];else i[k]=s}
    else if(NUM_KEYS.has(k)||k==='pa'||k==='pb'){if(typeof v!=='number'||!Number.isFinite(v))delete i[k];else i[k]=Math.max(-1e5,Math.min(1e5,v))}}
  /* bornes : coordonnées et tailles restent dans la grille, sinon le dessin calcule des points à l'infini */
  if(i.kind!=='conn')for(const k of['x','y'])if(typeof i[k]!=='number')i[k]=0;
  if(i.kind==='zone')for(const k of['w','h'])i[k]=typeof i[k]==='number'?Math.max(1,Math.min(2000,i[k])):4;
  for(const k of['scale','size','width','labelH'])if(typeof i[k]==='number')i[k]=Math.max(0,Math.min(k==='size'?400:k==='labelH'?400:50,i[k]));
  if(typeof i.opacity==='number')i.opacity=Math.max(0,Math.min(1,i.opacity));
  if('info' in i){if(!isObj(i.info))delete i.info;else for(const k of Object.keys(i.info)){const s=toStr(i.info[k]);if(s===undefined)delete i.info[k];else i.info[k]=s}}
  if('custom' in i){if(!Array.isArray(i.custom))delete i.custom;else i.custom=i.custom.filter(Array.isArray).map(c=>[toStr(c[0])||'',toStr(c[1])||''])}
  if('tags' in i&&!Array.isArray(i.tags))delete i.tags;else if(i.tags)i.tags=i.tags.map(toStr).filter(Boolean);
  if(i.kind==='conn'){for(const e of['from','to']){const p=i[e];if(!isObj(p))return null;if(typeof p.id!=='string'){delete p.id;if(typeof p.x!=='number'||typeof p.y!=='number')return null}}
    if('pts' in i&&!Array.isArray(i.pts))delete i.pts}
  if(i.kind==='comment'){i.replies=Array.isArray(i.replies)?i.replies.filter(isObj):[];if('author' in i&&!isObj(i.author)&&typeof i.author!=='string')delete i.author}
  return i}
function shapeDoc(d){d.title=toStr(d.title)||'';
  d.customIcons=Array.isArray(d.customIcons)?d.customIcons.filter(c=>isObj(c)&&typeof c.id==='string'&&typeof c.src==='string').map(c=>({...c,name:toStr(c.name)||c.id})):[];
  for(const k of['scenes','flows','layers'])if(k in d&&!Array.isArray(d[k]))delete d[k];
  if(Array.isArray(d.scenes))d.scenes=d.scenes.filter(isObj);if(Array.isArray(d.flows))d.flows=d.flows.filter(f=>isObj(f)&&typeof f.id==='string').slice(0,2000);
  if('settings' in d&&!isObj(d.settings))delete d.settings;if('wiki' in d&&typeof d.wiki!=='string')delete d.wiki;
  d.pages=d.pages.filter(isObj).map(p=>{p.id=typeof p.id==='string'&&p.id?p.id:uid(6);p.name=toStr(p.name)||'Page';
    if('layers' in p&&!Array.isArray(p.layers))delete p.layers;else if(p.layers)p.layers=p.layers.filter(isObj);
    p.items=(Array.isArray(p.items)?p.items:[]).map(shapeItem).filter(Boolean);return p});
  if(!d.pages.length)d.pages=[{id:uid(6),name:'Page 1',items:[]}];return d}

function sanitizeDoc(d, title) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.pages) || !d.pages.length) return blankDoc(title);
  secDeep(d); shapeDoc(d);
  return { v: 1, title: String(d.title || title || 'Schéma').slice(0, 120), customIcons: Array.isArray(d.customIcons) ? d.customIcons : [],
    scenes: Array.isArray(d.scenes) ? d.scenes : undefined, settings: d.settings && typeof d.settings === 'object' ? d.settings : undefined, wiki: typeof d.wiki === 'string' ? d.wiki.slice(0, 2e5) : undefined,
    flows: Array.isArray(d.flows) ? d.flows.filter(f => f && typeof f === 'object' && typeof f.id === 'string').slice(0, 2000) : undefined,
    pages: d.pages.filter(p => p && typeof p === 'object').map(p => ({ id: String(p.id || uid(6)), name: String(p.name || 'Page').slice(0, 80), layers: Array.isArray(p.layers) ? p.layers : undefined, flat: p.flat === true ? true : undefined, items: Array.isArray(p.items) ? p.items.filter(i => i && typeof i === 'object' && typeof i.id === 'string') : [] })) };
}
function getMeta(id) { const room = loaded.get(id); if (room) return room.meta; const d = readJSON(diagPath(id), null); if (d) delete d.doc; return d; }
function saveMeta(id, meta) { const room = loaded.get(id); if (room) { room.meta = meta; persist(room, true); } else { const d = readJSON(diagPath(id), null); if (d) writeJSON(diagPath(id), { ...d, ...meta, doc: d.doc }); } }
function listDiagrams(me) {
  return fs.readdirSync(DIAG_DIR).filter(f => f.endsWith('.json')).map(f => {
    const id = f.slice(0, -5), room = loaded.get(id), d = room ? room.meta : readJSON(diagPath(id), null);
    if (!d) return null;
    const right = rightOn(me, d); if (rank(right) < 1) return null;
    const by = users.find(u => u.id === d.updatedBy), own = users.find(u => u.id === d.createdBy);
    const doc = room ? room.doc : (d.doc || {}), pgs = doc.pages || [];
    const users_ = room ? [...new Set([...room.clients.values()].map(c => c.user.name))] : [];
    return { id, title: doc.title || 'Schéma', updated: d.updated, created: d.created, updatedBy: by ? by.name : '', owner: own ? own.name : '—', ownerColor: own ? own.color : '#64748b', mine: d.createdBy === me.id, right, team: (d.access && d.access.team) || 'none', space: (govOf(id) || {}).name || null,
      online: room ? room.clients.size : 0, onlineUsers: users_, following: isFollower(d, me.id), pages: pgs.length, elements: pgs.reduce((a, pg) => a + (pg.items || []).filter(i => i.kind === 'node').length, 0),
      scenes: (doc.scenes || []).length, thumb: fs.existsSync(thumbPath(id)) ? Math.round(fs.statSync(thumbPath(id)).mtimeMs) : 0 };
  }).filter(Boolean).sort((a, b) => b.updated - a.updated);
}
/* Met à jour les droits des personnes connectées après un changement d'accès ou de rôle */
function refreshRights() {
  for (const room of loaded.values()) for (const c of room.clients.values()) {
    const u = users.find(x => x.id === c.user.id); const r = u ? rightOn(u, room.meta) : 'none';
    if (rank(r) < 1) { c.ws.send(JSON.stringify({ t: 'revoked' })); c.ws.close(); }
    else if (r !== c.right) { c.right = r; c.ws.send(JSON.stringify({ t: 'role', right: r })); }
  }
}
function createDiagram(user, title, doc, team = 'none') {
  const id = uid(9), now = Date.now();
  writeJSON(diagPath(id), { id, doc: sanitizeDoc(doc, title), created: now, createdBy: user.id, updated: now, updatedBy: user.id, access: { team: ['read', 'edit'].includes(team) ? team : 'none', users: {} } });
  return id;
}
function openRoom(id) {
  if (loaded.has(id)) return loaded.get(id);
  const meta = readJSON(diagPath(id), null); if (!meta) return null;
  const room = { id, meta, doc: sanitizeDoc(meta.doc), clients: new Map(), seq: 0, timer: null };
  delete meta.doc; loaded.set(id, room); return room;
}
function persist(room, now) {
  clearTimeout(room.timer); if (room.gone) return; /* sinon la dernière sauvegarde recréerait le schéma qu'on vient de mettre à la corbeille */
  const write = () => { room.timer = null; writeJSON(diagPath(room.id), { ...room.meta, doc: room.doc }); };
  if (now) write(); else room.timer = setTimeout(write, 800);
}

/* Application des opérations (identique au client) — dernier écrivain gagnant par élément */
const DOC_KEYS = ['scenes', 'settings', 'wiki', 'flows'];
function applyOps(d, ops) {
  for (const op of ops) {
    if (!op || typeof op !== 'object') continue;
    secDeep(op);
    if (op.o === 'meta') d.title = String(op.title ?? '').slice(0, 120);
    else if (op.o === 'set') { if (op.k === 'wiki' && op.v != null && (typeof op.v !== 'string' || op.v.length > 2e5)) continue; if (op.k === 'flows' && op.v != null && (!Array.isArray(op.v) || op.v.length > 2000)) continue; if (DOC_KEYS.includes(op.k)) { if (op.v == null) delete d[op.k]; else d[op.k] = op.v; } }
    else if (op.o === 'icons') d.customIcons = Array.isArray(op.list) ? op.list : [];
    else if (op.o === 'pages') {
      if (!Array.isArray(op.list) || !op.list.length) continue;
      const old = new Map(d.pages.map(p => [p.id, p]));
      d.pages = op.list.map(x => { const p = old.get(String(x.id)) || { id: String(x.id), items: [] }; p.name = String(x.name ?? '').slice(0, 80); if (Array.isArray(x.layers)) p.layers = x.layers; else delete p.layers; if (x.flat === true) p.flat = true; else delete p.flat; return p; });
    } else {
      const p = d.pages.find(p => p.id === op.p); if (!p) continue;
      if (op.o === 'put') {
        if (!op.item || typeof op.item !== 'object' || typeof op.item.id !== 'string') continue;
        const k = p.items.findIndex(i => i.id === op.item.id);
        if (k >= 0) p.items[k] = op.item; else p.items.splice(Math.max(0, Math.min(+op.i || 0, p.items.length)), 0, op.item);
      } else if (op.o === 'del') p.items = p.items.filter(i => i.id !== op.id);
      else if (op.o === 'order' && Array.isArray(op.ids)) {
        const ix = new Map(op.ids.map((id, i) => [id, i])), r = i => ix.has(i.id) ? ix.get(i.id) : 1e9;
        p.items.sort((a, b) => r(a) - r(b));
      }
    }
  }
}

/* ---------- notifications ---------- */
const NOTIF_F = path.join(DATA, 'notifications.json');
const NOTIFS = readJSON(NOTIF_F, {}); // uid -> [{ id, t, type, diag, title, by, text, read }]
let notifT = null;
const saveNotifs = () => { clearTimeout(notifT); notifT = setTimeout(() => writeJSON(NOTIF_F, NOTIFS), 500); };
const isFollower = (meta, uid_) => (meta.followers || []).includes(uid_) || (meta.createdBy === uid_ && !(meta.unfollow || []).includes(uid_));
function pushTo(uid_, msg) { const s = JSON.stringify(msg); for (const r of loaded.values()) for (const c of r.clients.values()) if (c.user.id === uid_) c.ws.send(s); }
function notify(uids, room, actor, type, text, item) {
  for (const u of new Set(uids)) {
    if (!u || u === actor.id) continue;
    const usr = users.find(x => x.id === u); if (!usr || rank(rightOn(usr, room.meta)) < 1) continue;
    const n = { id: uid(6), t: Date.now(), type, diag: room.id, title: room.doc.title || 'Schéma', by: actor.name, text: String(text || '').slice(0, 200), item: item || null, read: false };
    (NOTIFS[u] ||= []).unshift(n); NOTIFS[u].length = Math.min(NOTIFS[u].length, 100);
    pushTo(u, { t: 'notif', n });
  }
  saveNotifs();
}
/* Analyse des opérations reçues : nouveaux commentaires, réponses, mentions @identifiant, modifications */
function notifEvents(room, ops) {
  const ev = [];
  for (const op of ops) {
    if (op.o !== 'put' || !op.item || op.item.kind !== 'comment') continue;
    const pg = room.doc.pages.find(x => x.id === op.p), ex = pg && pg.items.find(i => i.id === op.item.id);
    if (!ex) ev.push({ type: 'comment', it: op.item, text: op.item.text });
    else if ((op.item.replies || []).length > (ex.replies || []).length) { const r = op.item.replies[op.item.replies.length - 1]; ev.push({ type: 'reply', it: op.item, ex, text: r && r.text }); }
  }
  /* résumé lisible de la modification (1re opération), pour la notification */
  const eo = ops.filter(op => !(op.o === 'put' && op.item && op.item.kind === 'comment'));
  if (!eo.length) return { ev, edit: null };
  const KIND = { node: 'l\'élément', conn: 'une liaison', zone: 'la zone', text: 'le texte' };
  const nm = it => it && (it.label || it.text) ? ` « ${String(it.label || it.text).slice(0, 60)} »` : '';
  const op = eo[0], pg = room.doc.pages.find(x => x.id === op.p), ex = pg && op.item && pg.items.find(i => i.id === op.item.id);
  let txt = 'Modification du schéma', item = null;
  if (op.o === 'put' && op.item) { const k = op.item.kind, w = k === 'conn' ? 'une liaison' : (KIND[k] || 'un objet') + nm(op.item); txt = (ex ? 'A modifié ' : 'A ajouté ') + w; item = op.item.id; }
  else if (op.o === 'del') { const old = pg && pg.items.find(i => i.id === op.id); txt = 'A supprimé ' + (old ? (old.kind === 'conn' ? 'une liaison' : (KIND[old.kind] || 'un objet') + nm(old)) : 'un objet'); }
  else if (/page/i.test(op.o || '')) txt = 'A modifié les pages du schéma';
  else if (op.o === 'meta') txt = 'A renommé le schéma';
  else if (op.o === 'set' && op.k === 'wiki') txt = 'A modifié la documentation du schéma';
  else if (op.o === 'icons') txt = 'A modifié les icônes du schéma';
  if (eo.length > 1) txt += ` (et ${eo.length - 1} autre${eo.length > 2 ? 's' : ''} changement${eo.length > 2 ? 's' : ''})`;
  if (pg && room.doc.pages.length > 1) txt += ` · page « ${String(pg.name || '').slice(0, 40)} »`;
  return { ev, edit: { txt, item } };
}
function handleNotifs(room, actor, { ev, edit }) {
  const followers = users.filter(u => isFollower(room.meta, u.id)).map(u => u.id);
  for (const e of ev) {
    const mentioned = [...String(e.text || '').matchAll(/@([\w.-]{2,32})/g)].map(m_ => (users.find(u => u.username.toLowerCase() === m_[1].toLowerCase()) || {}).id).filter(Boolean);
    if (mentioned.length) notify(mentioned, room, actor, 'mention', e.text, e.it.id);
    if (e.type === 'reply') notify([(e.ex.author || {}).id, ...(e.ex.replies || []).map(r => (r.author || {}).id)].filter(u => !mentioned.includes(u)), room, actor, 'reply', e.text, e.it.id);
    else notify(followers.filter(u => !mentioned.includes(u)), room, actor, 'comment', e.text, e.it.id);
  }
  if (edit) {
    const here = new Set([...room.clients.values()].map(c => c.user.id)), now = Date.now();
    room.editNotif ||= {};
    const who = followers.filter(u => !here.has(u) && u !== actor.id && now - (room.editNotif[u] || 0) > 30 * 60e3);
    who.forEach(u => { room.editNotif[u] = now; });
    if (who.length) notify(who, room, actor, 'edit', edit.txt, edit.item);
  }
}

/* ---------- authentification ---------- */
function parseCookies(h) { const o = {}; (h || '').split(';').forEach(c => { const i = c.indexOf('='); if (i > 0) o[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); }); return o; }
function userFromReq(req) {
  const t = parseCookies(req.headers.cookie).isomesh_sid; if (!t) return null;
  const s = sessions[sha(t)]; if (!s || s.exp < Date.now()) return null;
  /* dernière activité et dernière adresse, pour la liste « Appareils connectés » (écrites au plus une fois par minute) */
  const n = Date.now(), a = ip(req); if (n - (s.seen || 0) > 60e3 || s.ip !== a) { s.seen = n; s.ip = a; saveSessions(); }
  return users.find(u => u.id === s.uid) || null;
}
function cookie(token, maxAge) { return `isomesh_sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${COOKIE_SECURE ? '; Secure' : ''}`; }
const fails = new Map(); // ip -> { n, t }
function tooMany(ip) { const f = fails.get(ip); if (!f) return false; if (Date.now() - f.t > 10 * 60e3) { fails.delete(ip); return false; } return f.n >= 10; }
purgeTrash(); setInterval(purgeTrash, 6 * 3600e3).unref();
setInterval(() => { const n = Date.now(); for (const [k, f] of fails) if (n - f.t > 10 * 60e3) fails.delete(k); for (const k in sessions) if (sessions[k].exp < n) delete sessions[k]; }, 10 * 60e3).unref();
function failed(ip) { const f = fails.get(ip) || { n: 0, t: Date.now() }; f.n++; f.t = Date.now(); fails.set(ip, f); }
const DUMMY_USER = hashPw('dummy-password-' + crypto.randomBytes(8).toString('hex'));
const SETUP_CODE = crypto.randomBytes(4).toString('hex').toUpperCase();

/* ---------- HTTP ---------- */
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  ...(COOKIE_SECURE ? { 'Strict-Transport-Security': 'max-age=31536000' } : {})
};
/* Pages HTML : seuls les scripts intégrés dont l'empreinte SHA-256 est connue peuvent s'exécuter
   (un script ou un attribut onclick injecté dans un schéma serait bloqué par le navigateur).
   Le navigateur calcule l'empreinte après avoir ramené les fins de ligne à « \n » : un fichier en CRLF (dépôt cloné sous Windows
   avec core.autocrlf) doit donc être haché de la même façon, sinon tous les scripts de la page sont bloqués. */
function pageCSP(html) {
  const h = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m_ => `'sha256-${crypto.createHash('sha256').update(m_[1].replace(/\r\n?/g, '\n')).digest('base64')}'`).join(' ');
  return `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src ${h || "'none'"}; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
}
const pageCache = new Map();
function sendPage(res, file, code, embed) {
  fs.stat(file, (e, st) => {
    if (e) return send(res, code === 404 ? 404 : 500, code === 404 ? 'Introuvable' : 'Page introuvable');
    let c = pageCache.get(file);
    if (!c || c.mtime !== st.mtimeMs) { const buf = fs.readFileSync(file); c = { mtime: st.mtimeMs, buf, csp: pageCSP(buf.toString('utf8')) }; pageCache.set(file, c); }
    // Intégration (/e/<jeton>) : seule page autorisée dans une iframe d'un autre site. Le cookie de session (SameSite=Strict)
    // n'y est jamais envoyé : la page n'affiche qu'un lien de consultation en lecture seule.
    send(res, code, c.buf, embed ? { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': c.csp.replace("frame-ancestors 'none'", 'frame-ancestors *'), 'X-Frame-Options': null, 'Cross-Origin-Resource-Policy': 'cross-origin' }
      : { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': c.csp });
  });
}
function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  const h = { ...SEC_HEADERS, 'Cache-Control': 'no-store', 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', ...headers };
  for (const k in h) if (h[k] == null) delete h[k];
  res.writeHead(code, h);
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise((ok, ko) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > MAX_BODY) { ko(Object.assign(new Error('Requête trop volumineuse'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      let v; try { v = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { return ko(Object.assign(new Error('JSON invalide'), { code: 400 })); }
      /* toutes les routes attendent un objet : null, un tableau, un nombre ou une chaîne sont refusés ici plutôt que de faire planter la route */
      if (!v || typeof v !== 'object' || Array.isArray(v)) return ko(Object.assign(new Error('Objet JSON attendu'), { code: 400 }));
      ok(v);
    });
    req.on('error', ko);
  });
}
// Derrière un reverse proxy (Caddy, nginx), TRUST_PROXY=1 lit l'IP réelle transmise dans X-Forwarded-For
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const ip = req => { if (TRUST_PROXY) { const f = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean); if (f.length) return f[f.length - 1]; } return req.socket.remoteAddress || '?'; };

/* ---------- journal d'audit : qui a fait quoi, quand, depuis quelle adresse (consultable par les admins) ----------
   Journal chaîné : chaque ligne porte l'empreinte de la précédente (p) et la sienne (h), un HMAC-SHA256 calculé avec une clé
   propre au serveur (data/audit.key, lisible du seul compte du service). Modifier, supprimer, insérer ou déplacer une ligne
   casse la chaîne, et « Vérifier l'intégrité » le montre. L'empreinte finale est aussi recopiée dans chaque sauvegarde. */
const AUDIT_F = path.join(DATA, 'audit.log'), AUDIT_KEY_F = path.join(DATA, 'audit.key');
const loadAuditKey = () => { try { const k = fs.readFileSync(AUDIT_KEY_F); if (k.length >= 32) return k; } catch { } const k = crypto.randomBytes(32); try { fs.writeFileSync(AUDIT_KEY_F, k, { mode: 0o600 }); } catch { } return k; };
let AUDIT_KEY = loadAuditKey();
const auBody = e => JSON.stringify({ t: e.t, ip: e.ip, by: e.by, name: e.name, a: e.a, d: e.d });
const auMac = (prev, e) => crypto.createHmac('sha256', AUDIT_KEY).update(prev + '\n' + auBody(e)).digest('hex').slice(0, 32);
const auLines = () => { const out = []; for (const f of [AUDIT_F + '.1', AUDIT_F]) { let txt = ''; try { txt = fs.readFileSync(f, 'utf8'); } catch { continue; } txt.split('\n').forEach((l, i) => { if (l) out.push({ l, f: path.basename(f), n: i + 1 }); }); } return out; };
/* dernière empreinte écrite : point de départ de la ligne suivante */
const auHeadFromDisk = () => { const ls = auLines(); for (let i = ls.length - 1; i >= 0; i--) { try { const e = JSON.parse(ls[i].l); if (e.h) return e.h; } catch { } } return ''; };
let AUDIT_LAST = auHeadFromDisk();
function audit(req, actor, action, detail) {
  try {
    try { if (fs.statSync(AUDIT_F).size > 5e6) fs.renameSync(AUDIT_F, AUDIT_F + '.1'); } catch { }
    const e = { t: Date.now(), ip: req ? ip(req) : '', by: actor ? actor.username : '', name: actor ? actor.name : '', a: action, d: String(detail ?? '').slice(0, 300) };
    e.p = AUDIT_LAST; e.h = auMac(e.p, e);
    fs.appendFileSync(AUDIT_F, JSON.stringify(e) + '\n', { mode: 0o600 });
    AUDIT_LAST = e.h;
  } catch { }
}
function readAudit() {
  const out = [];
  for (const { l } of auLines()) try { const e = JSON.parse(l); delete e.h; delete e.p; out.push(e); } catch { }
  return out.reverse();
}
/* Vérification de bout en bout : chaque empreinte est recalculée, et chaque ligne doit citer l'empreinte de la précédente */
function verifyAudit() {
  const ls = auLines(), broken = []; let prev = null, chained = 0, legacy = 0, start = null;
  const why = (x, e, k) => broken.push({ f: x.f, n: x.n, t: e ? e.t : null, a: e ? e.a : '', by: e ? e.by : '', k });
  for (const x of ls) {
    let e; try { e = JSON.parse(x.l); } catch { why(x, null, 'illisible'); prev = null; continue; }
    if (!e.h) { if (chained) why(x, e, 'non-scellee'); else legacy++; continue; }
    if (auMac(e.p || '', e) !== e.h) why(x, e, 'modifiee');
    if (prev === null) start = e.p ? 'rotation' : 'origine';
    else if ((e.p || '') !== prev) why(x, e, 'chaine');
    prev = e.h; chained++;
  }
  /* la fin du journal ne doit pas avoir été coupée depuis le démarrage du serveur */
  if (AUDIT_LAST && prev !== AUDIT_LAST) broken.push({ f: 'audit.log', n: ls.length, t: null, a: '', by: '', k: 'tronque' });
  return { ok: !broken.length, total: ls.length, chained, legacy, start, head: prev || '', broken: broken.slice(0, 100), brokenCount: broken.length };
}
/* ---------- sauvegardes chiffrées ----------
   Une sauvegarde est un seul fichier .isobak : en-tête lisible (date, contenu, paramètres de dérivation), puis toutes les
   données (comptes, réglages, schémas, historique, aperçus, corbeille, dossiers, notifications, journal d'audit) compressées
   et chiffrées en AES-256-GCM. La clé vient d'une phrase secrète choisie par l'administrateur (scrypt) ; le serveur garde la
   clé dérivée pour les sauvegardes planifiées, jamais la phrase. Pour restaurer, il faut la phrase : une copie emportée
   hors du serveur (clé USB, autre site) reste illisible sans elle. Les sessions ouvertes ne sont pas sauvegardées.
   Dossier : data/sauvegardes, ou ISOMESH_BACKUP_DIR (à placer de préférence sur un autre disque). */
const zlib = require('zlib');
const BK_DIR = path.resolve(process.env.ISOMESH_BACKUP_DIR || path.join(DATA, 'sauvegardes'));
try { fs.mkdirSync(BK_DIR, { recursive: true, mode: 0o700 }); } catch { }
const BK_MAGIC = Buffer.from('ISOMESH-SAUVEGARDE-1\n'), BK_RE = /^isomesh-(\d{8}-\d{6})-(auto|manuelle|avant-restauration)\.isobak$/;
const BK_SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const BK_TOP = ['users.json', 'reglages.json', 'dossiers-equipe.json', 'notifications.json', 'audit.log', 'audit.log.1', 'audit.key'], BK_DIRS = ['diagrams', 'versions', 'thumbs', 'corbeille'];
const bkDerive = (pass, salt, o = BK_SCRYPT) => crypto.scryptSync(String(pass).normalize('NFC'), salt, 32, { N: o.N, r: o.r, p: o.p, maxmem: BK_SCRYPT.maxmem });
const bkCfg = () => SETTINGS.backup || {};
/* fichiers à sauvegarder : uniquement la liste connue, sans lien symbolique ni fichier temporaire */
function bkCollect() {
  const out = [], add = rel => { const f = path.join(DATA, rel); let st; try { st = fs.lstatSync(f); } catch { return; } if (!st.isFile() || /\.tmp$/.test(rel)) return; out.push({ rel, buf: fs.readFileSync(f) }); };
  const walk = rel => { let es = []; try { es = fs.readdirSync(path.join(DATA, rel), { withFileTypes: true }); } catch { return; } for (const e of es) { const r = rel + '/' + e.name; if (e.isDirectory()) walk(r); else if (e.isFile()) add(r); } };
  BK_TOP.forEach(add); BK_DIRS.forEach(walk); return out;
}
function bkPack(files) {
  const parts = [Buffer.alloc(4)]; parts[0].writeUInt32BE(files.length);
  for (const { rel, buf } of files) { const pb = Buffer.from(rel, 'utf8'), h = Buffer.alloc(6); h.writeUInt16BE(pb.length); h.writeUInt32BE(buf.length, 2); parts.push(h.subarray(0, 2), pb, h.subarray(2), buf); }
  return Buffer.concat(parts);
}
/* chemins acceptés à la restauration : jamais de « .. », de chemin absolu ni de fichier hors de la liste connue */
const bkSafe = rel => typeof rel === 'string' && rel.length < 300 && /^[A-Za-z0-9._\/-]+$/.test(rel) && !rel.split('/').some(s => !s || s === '.' || s === '..') && (BK_TOP.includes(rel) || BK_DIRS.includes(rel.split('/')[0]) && rel.includes('/'));
function bkUnpack(buf) {
  let o = 0; const need = n => { if (o + n > buf.length) throw new Error('Sauvegarde incomplète'); };
  need(4); const n = buf.readUInt32BE(0); o = 4; const files = [];
  if (n > 200000) throw new Error('Sauvegarde invalide');
  for (let i = 0; i < n; i++) {
    need(2); const pl = buf.readUInt16BE(o); o += 2; need(pl); const rel = buf.toString('utf8', o, o + pl); o += pl;
    need(4); const sz = buf.readUInt32BE(o); o += 4; need(sz); const data = buf.subarray(o, o + sz); o += sz;
    if (!bkSafe(rel)) throw new Error('Sauvegarde refusée : chemin inattendu « ' + rel.slice(0, 80) + ' »');
    files.push({ rel, buf: data });
  }
  return files;
}
const bkSummary = files => ({ files: files.length, diagrams: files.filter(f => /^diagrams\/[^/]+\.json$/.test(f.rel)).length, users: (() => { const u = files.find(f => f.rel === 'users.json'); try { return u ? JSON.parse(u.buf.toString('utf8')).length : 0; } catch { return 0; } })(), bytes: files.reduce((a, f) => a + f.buf.length, 0) });
function bkSplit(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < BK_MAGIC.length + 4 || !buf.subarray(0, BK_MAGIC.length).equals(BK_MAGIC)) throw new Error('Ce fichier n\'est pas une sauvegarde Isomesh');
  let o = BK_MAGIC.length; const hl = buf.readUInt32BE(o); o += 4; if (hl > 8192 || o + hl + 16 > buf.length) throw new Error('Sauvegarde abîmée');
  const hb = buf.subarray(o, o + hl); let hdr; try { hdr = JSON.parse(hb.toString('utf8')); } catch { throw new Error('Sauvegarde abîmée'); }
  return { hdr, hb, ct: buf.subarray(o + hl, buf.length - 16), tag: buf.subarray(buf.length - 16) };
}
function bkOpen(buf, pass) {
  const { hdr, hb, ct, tag } = bkSplit(buf);
  const k = hdr.kdf || {}; if (!(k.N >= 1024 && k.N <= (1 << 17) && k.r >= 1 && k.r <= 16 && k.p >= 1 && k.p <= 4)) throw new Error('Sauvegarde abîmée');
  const key = bkDerive(pass, Buffer.from(String(k.salt || ''), 'base64'), k);
  let plain; try { const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(String(hdr.iv || ''), 'base64')); d.setAAD(hb); d.setAuthTag(tag); plain = Buffer.concat([d.update(ct), d.final()]); }
  catch { throw Object.assign(new Error('Phrase secrète incorrecte, ou fichier modifié ou abîmé'), { code: 'pass' }); }
  return { hdr, files: bkUnpack(zlib.gunzipSync(plain, { maxOutputLength: 2 ** 31 - 1 })) };
}
const bkStamp = (d = new Date()) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, '0')).join('');
/* kind : auto, manuelle, avant-restauration ; withKey : { key, salt } (sinon la clé enregistrée) */
function makeBackup(kind, req, who, withKey) {
  const b = bkCfg(), kk = withKey || (b.key ? { key: Buffer.from(b.key, 'base64'), salt: b.salt } : null);
  if (!kk) throw new Error('Choisissez d\'abord une phrase secrète de sauvegarde');
  for (const r of loaded.values()) if (r.timer) persist(r, true);
  const files = bkCollect(), sum = bkSummary(files), iv = crypto.randomBytes(12);
  const hdr = { v: 1, created: Date.now(), kind, ...sum, auditHead: AUDIT_LAST, kdf: { alg: 'scrypt', salt: kk.salt, N: BK_SCRYPT.N, r: BK_SCRYPT.r, p: BK_SCRYPT.p }, cipher: 'aes-256-gcm', iv: iv.toString('base64') };
  const hb = Buffer.from(JSON.stringify(hdr)), hl = Buffer.alloc(4); hl.writeUInt32BE(hb.length);
  const c = crypto.createCipheriv('aes-256-gcm', kk.key, iv); c.setAAD(hb);
  const ct = Buffer.concat([c.update(zlib.gzipSync(bkPack(files), { level: 6 })), c.final()]);
  let name = `isomesh-${bkStamp()}-${kind}.isobak`; for (let i = 1; fs.existsSync(path.join(BK_DIR, name)); i++) name = `isomesh-${bkStamp(new Date(Date.now() + i * 1000))}-${kind}.isobak`;
  const f = path.join(BK_DIR, name), t = f + '.tmp';
  fs.writeFileSync(t, Buffer.concat([BK_MAGIC, hl, hb, ct, c.getAuthTag()]), { mode: 0o600 }); fs.renameSync(t, f);
  if (kind !== 'avant-restauration') { b.last = hdr.created; if (kind === 'auto') b.lastAuto = hdr.created; b.lastErr = ''; SETTINGS.backup = b; saveSettings(); }
  /* rotation : on garde les N dernières sauvegardes automatiques ; les manuelles restent jusqu'à suppression */
  if (kind === 'auto') { const keep = Math.max(1, +b.keep || 14), autos = bkList().filter(x => x.kind === 'auto'); for (const x of autos.slice(keep)) try { fs.rmSync(path.join(BK_DIR, x.name)); } catch { } }
  audit(req, who, 'sauvegarde.creation', `${name} · ${sum.diagrams} schéma(s), ${sum.users} compte(s) · ${Math.round(fs.statSync(f).size / 1024)} Ko`);
  return { name, ...sum };
}
function bkList() {
  let fsn = []; try { fsn = fs.readdirSync(BK_DIR); } catch { }
  return fsn.filter(n => BK_RE.test(n)).map(n => {
    const f = path.join(BK_DIR, n); let size = 0, hdr = {};
    try { size = fs.statSync(f).size; const fd = fs.openSync(f, 'r'), b = Buffer.alloc(Math.min(size, 9000)); fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); hdr = bkSplit(Buffer.concat([b, Buffer.alloc(16)])).hdr; } catch { }
    return { name: n, kind: n.match(BK_RE)[2], size, created: hdr.created || null, diagrams: hdr.diagrams ?? null, users: hdr.users ?? null };
  }).sort((a, b) => b.name.localeCompare(a.name));
}
/* Planification : chaque jour (ou chaque semaine) à l'heure choisie ; une sauvegarde manuelle ne décale pas les planifiées.
   Si le serveur était éteint à l'heure prévue, la sauvegarde est rattrapée dès qu'il redémarre. La première est faite tout de suite.
   ISOMESH_BACKUP_TICK_MS et ISOMESH_BACKUP_PERIOD_MS servent seulement aux tests (horloge accélérée). */
const bkPer = b => +process.env.ISOMESH_BACKUP_PERIOD_MS || (b.every === 'semaine' ? 7 : 1) * 864e5;
const bkGap = per => process.env.ISOMESH_BACKUP_PERIOD_MS ? per * 0.9 : per - 20 * 3600e3; /* écart minimal entre deux planifiées */
function bkNext() {
  const b = bkCfg(); if (!b.on || !b.key) return null;
  if (!b.lastAuto) return Date.now();
  const per = bkPer(b), d = new Date(); d.setMinutes(0, 0, 0); d.setHours(+b.hour || 0);
  let n = d.getTime(); while (n <= Date.now() || n - b.lastAuto < bkGap(per)) n += 864e5; return n;
}
function bkTick() {
  const b = bkCfg(); if (!b.on || !b.key) return;
  const per = bkPer(b), since = b.lastAuto ? Date.now() - b.lastAuto : Infinity;
  const due = process.env.ISOMESH_BACKUP_TICK_MS ? since >= bkGap(per)
    : since > per + 3 * 3600e3 || (new Date().getHours() === (+b.hour || 0) && since >= bkGap(per));
  if (!due) return;
  try { makeBackup('auto', null, null); } catch (e) { b.lastErr = String(e.message || e).slice(0, 200); SETTINGS.backup = b; saveSettings(); audit(null, null, 'sauvegarde.echec', b.lastErr); }
}
setInterval(bkTick, +process.env.ISOMESH_BACKUP_TICK_MS || 5 * 60e3).unref();
/* Restauration : sauvegarde de sécurité de l'état actuel, puis remplacement des données et rechargement en mémoire.
   La configuration des sauvegardes en cours est conservée (pour que les sauvegardes continuent avec la même phrase). */
function restoreBackup(files, req, me, safetyKey) {
  for (const r of loaded.values()) if (r.timer) persist(r, true);
  const safety = makeBackup('avant-restauration', req, me, safetyKey);
  for (const r of loaded.values()) { clearTimeout(r.timer); r.gone = true; for (const c of r.clients.values()) { try { c.ws.send(JSON.stringify({ t: 'deleted' })); c.ws.close(); } catch { } } }
  loaded.clear();
  for (const d of BK_DIRS) { fs.rmSync(path.join(DATA, d), { recursive: true, force: true }); fs.mkdirSync(path.join(DATA, d), { recursive: true }); }
  for (const t of BK_TOP) fs.rmSync(path.join(DATA, t), { force: true });
  for (const { rel, buf } of files) { const f = path.join(DATA, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf, { mode: 0o600 }); }
  const keepBk = SETTINGS.backup;
  users = readJSON(USERS_F, []);
  for (const k of Object.keys(SETTINGS)) delete SETTINGS[k];
  Object.assign(SETTINGS, { mfa: 'facultative' }, readJSON(SET_F, {})); if (!MFA_POL.includes(SETTINGS.mfa)) SETTINGS.mfa = 'facultative';
  if (keepBk && keepBk.key) SETTINGS.backup = keepBk; saveSettings(); OIDC_C.conf = null; OIDC_C.jwks = null;
  const tf = readJSON(TEAMF_F, {}); TEAMF.folders = Array.isArray(tf.folders) ? tf.folders : []; TEAMF.place = tf.place && typeof tf.place === 'object' ? tf.place : {};
  for (const k of Object.keys(NOTIFS)) delete NOTIFS[k]; Object.assign(NOTIFS, readJSON(NOTIF_F, {}));
  AUDIT_KEY = loadAuditKey(); AUDIT_LAST = auHeadFromDisk();
  /* sessions : seule celle de l'administrateur qui restaure survit, si son compte existe dans la sauvegarde */
  const cur = sessKeyOf(req), keep = users.some(u => u.id === me.id);
  dropSessions((s, k) => !(keep && k === cur));
  return safety;
}
const titleOf = id => { const r = loaded.get(id); return (r ? r.doc.title : (readJSON(diagPath(id), {}).doc || {}).title) || id; };

/* ---------- import d'une icône depuis un lien ----------
   Le serveur télécharge l'image à la place du navigateur. Protections contre la falsification de requêtes (SSRF) :
   http(s) uniquement, adresses privées/locales refusées (vérifiées sur l'IP réellement contactée), 3 redirections
   maximum, 2 Mo, 10 s, et seuls les vrais formats d'image sont acceptés. */
function privateIp(a) {
  if (net.isIPv6(a)) { const l = a.toLowerCase(); if (l.startsWith('::ffff:')) return privateIp(l.slice(7)); return l === '::' || l === '::1' || /^f[cd]/.test(l) || /^fe[89ab]/.test(l) || l.startsWith('ff') || l.startsWith('64:ff9b') || l.startsWith('2001:db8'); }
  const p = a.split('.').map(Number); if (p.length !== 4) return true;
  return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 || (p[0] === 100 && p[1] >= 64 && p[1] < 128) || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] < 32) || (p[0] === 192 && p[1] === 168) || (p[0] === 192 && p[1] === 0) || (p[0] === 198 && (p[1] === 18 || p[1] === 19));
}
const safeLookup = (host, opts, cb) => dns.lookup(host, { family: opts && opts.family, all: true }, (e, list) => {
  if (e) return cb(e);
  if (!list.length || list.some(a => privateIp(a.address))) return cb(Object.assign(new Error('Adresse interne refusée'), { code: 'EPRIVATE' }));
  if (opts && opts.all) cb(null, list); else cb(null, list[0].address, list[0].family);
});
const IMG_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg+xml' };
function sniffImg(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png'; if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg'; if (b.slice(0, 3).toString() === 'GIF') return 'image/gif';
  if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.slice(0, 2048).toString('utf8'))) return 'image/svg+xml'; return null;
}
function fetchIcon(u, hops = 0) {
  return new Promise((ok, ko) => {
    let url; try { url = new URL(u); } catch { return ko(new Error('Lien invalide')); }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return ko(new Error('Seuls les liens http(s) sont acceptés'));
    if (net.isIP(url.hostname.replace(/^\[|\]$/g, '')) && privateIp(url.hostname.replace(/^\[|\]$/g, ''))) return ko(new Error('Adresse interne refusée'));
    const mod = url.protocol === 'https:' ? https : http;
    const rq = mod.get(url, { lookup: safeLookup, timeout: 10e3, headers: { 'User-Agent': 'Isomesh-icon-import/1.0', Accept: 'image/*' } }, r => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) { r.resume(); if (hops >= 3) return ko(new Error('Trop de redirections')); return fetchIcon(new URL(r.headers.location, url).href, hops + 1).then(ok, ko); }
      if ([401, 403, 429].includes(r.statusCode)) { r.resume(); return ko(new Error('Ce site bloque les téléchargements automatiques (code ' + r.statusCode + ')')); }
      if (r.statusCode !== 200) { r.resume(); return ko(new Error('Le site a répondu ' + r.statusCode)); }
      if (/text\/html/i.test(r.headers['content-type'] || '')) { r.resume(); return ko(new Error('Ce lien ouvre une page web, pas une image')); }
      let n = 0; const ch = [];
      r.on('data', c => { n += c.length; if (n > 2 * 1024 * 1024) { rq.destroy(); ko(new Error('Image trop lourde (2 Mo max.)')); } else ch.push(c); });
      r.on('end', () => { const b = Buffer.concat(ch), t = sniffImg(b); if (!t) return ko(new Error('Ce lien ne pointe pas vers une image (PNG, JPEG, GIF, WebP ou SVG)'));
        const name = decodeURIComponent((url.pathname.split('/').pop() || 'icone').replace(/\.[a-z0-9]+$/i, '')).slice(0, 60) || 'icone';
        ok({ name, src: `data:${t};base64,${b.toString('base64')}` }); });
      r.on('error', ko);
    });
    rq.on('timeout', () => rq.destroy(new Error('Le site ne répond pas')));
    rq.on('error', e => ko(e.code === 'EPRIVATE' ? e : new Error(e.message === 'Le site ne répond pas' ? e.message : 'Téléchargement impossible : ' + (e.code || e.message))));
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), p = url.pathname, m = req.method;
  if ((m === 'GET' || m === 'HEAD') && (p === '/' || p === '/index.html' || /^\/[se]\/[A-Za-z0-9_-]{20,64}$/.test(p))) {
    return sendPage(res, APP_FILE, 200, p.startsWith('/e/'));
  }
  if ((m === 'GET' || m === 'HEAD') && p === '/healthz') return send(res, 200, 'ok');
  if (!p.startsWith('/api/')) return (m === 'GET' || m === 'HEAD') ? sendPage(res, NOT_FOUND_FILE, 404) : send(res, 404, 'Introuvable');
  // Protection CSRF : les écritures doivent venir de l'app (en-tête personnalisé + JSON)
  if (m !== 'GET' && req.headers['x-isomesh'] !== '1') return send(res, 403, { error: 'Requête refusée' });
  if (m !== 'GET' && m !== 'DELETE' && !/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON attendu' });
  const me = userFromReq(req);
  const body = m === 'GET' || m === 'DELETE' ? {} : await readBody(req);

  mm0: { const sm = p.match(/^\/api\/share\/([A-Za-z0-9_-]{20,64})$/);
    if (sm && m === 'GET') {
      if (tooMany('share:' + ip(req))) return send(res, 429, { error: 'Trop de tentatives, réessayez dans 10 minutes' });
      const h = sha(sm[1]);
      for (const f of fs.readdirSync(DIAG_DIR).filter(f => f.endsWith('.json'))) {
        const id = f.slice(0, -5), meta = getMeta(id), sh_ = meta && (meta.shares || []).find(x => x.h === h);
        if (!sh_) continue;
        if (sh_.exp < Date.now()) return send(res, 410, { error: 'Ce lien de consultation a expiré.' });
        sh_.views = (sh_.views || 0) + 1; sh_.last = Date.now(); saveMeta(id, meta); audit(req, null, 'lien.consultation', `${titleOf(id)} — ${sh_.label}`);
        const room = loaded.get(id), src = room ? room.doc : (readJSON(diagPath(id), {}).doc || {});
        // Les commentaires restent internes à l'équipe : ils ne sont jamais montrés dans un lien de consultation
        const doc = { ...src, pages: (src.pages || []).map(pg => ({ ...pg, items: (pg.items || []).filter(i => i.kind !== 'comment') })) };
        const by = users.find(u => u.id === sh_.by) || users.find(u => u.id === meta.createdBy);
        return send(res, 200, { doc, exp: sh_.exp, label: sh_.label, owner: by ? by.name : '', updated: meta.updated });
      }
      failed('share:' + ip(req)); // liens inconnus : limite anti-balayage
      return send(res, 404, { error: 'Lien de consultation introuvable ou révoqué.' });
    } }
  if (p === '/api/status') return send(res, 200, { server: true, setup: users.length === 0, user: me ? { ...publicUser(me), ...((sessions[sessKeyOf(req)] || {}).how === 'oidc' ? { mfaRequired: false } : {}) } : null, sso: oidcReady() ? { label: oidcCfg().label || '' } : null });
  if (p === '/api/setup' && m === 'POST') {
    if (users.length) return send(res, 409, { error: 'Le serveur est déjà configuré' });
    if (tooMany(ip(req))) return send(res, 429, { error: 'Trop de tentatives, réessayez dans 10 minutes' });
    if (String(body.code || '').trim().toUpperCase() !== SETUP_CODE) { failed(ip(req)); return send(res, 403, { error: 'Code d\'installation incorrect (voir la console du serveur)' }); }
    try { const u = createUser({ username: body.username, name: body.name, password: body.password, role: 'admin' }); audit(req, u, 'installation', 'Premier compte administrateur'); try { fs.unlinkSync(path.join(DATA, 'code-installation.txt')); } catch { } return login(res, u, null, req); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }
  if (p === '/api/login' && m === 'POST') {
    if (tooMany(ip(req))) return send(res, 429, { error: 'Trop de tentatives, réessayez dans 10 minutes' });
    const u = users.find(x => x.username.toLowerCase() === String(body.username || '').toLowerCase());
    if (!u) checkPw(DUMMY_USER, body.password);
    if (!u || !checkPw(u, body.password)) { failed(ip(req)); audit(req, null, 'connexion.echec', String(body.username || '').slice(0, 40)); STATS.fail++; STATS.lastFail = Date.now(); writeStats(); return send(res, 401, { error: 'Identifiant ou mot de passe incorrect' }); }
    if (mfaOn(u) || mfaRequired(u)) return send(res, 200, { mfa: mfaOn(u) ? 'code' : 'setup', ticket: mfaTicket(u) });
    fails.delete(ip(req)); audit(req, u, 'connexion'); STATS.ok++; STATS.lastLogin = { ts: Date.now(), name: u.name }; writeStats(); return login(res, u, null, req);
  }
  /* 2e étape de connexion : code de l'application d'authentification (ou code de secours) */
  mm0b: if (p === '/api/login/mfa' || p === '/api/login/mfa/setup') {
    if (m !== 'POST') break mm0b;
    if (tooMany(ip(req))) return send(res, 429, { error: 'Trop de tentatives, réessayez dans 10 minutes' });
    const k = sha(String(body.ticket || '')), tk = MFA_T.get(k), u = tk && users.find(x => x.id === tk.uid);
    if (!tk || tk.exp < Date.now() || !u) { MFA_T.delete(k); return send(res, 401, { error: 'Connexion expirée : saisissez à nouveau votre mot de passe', restart: true }); }
    if (p === '/api/login/mfa/setup') { if (mfaOn(u)) return send(res, 400, { error: 'Déjà activée' }); tk.secret = tk.secret || newSecret(); return send(res, 200, { secret: tk.secret, uri: otpUri(u, tk.secret) }); }
    let codes = null, how = null;
    if (mfaOn(u)) how = mfaVerify(u, body.code);
    else if (tk.secret) { const c = totpCheck(tk.secret, body.code, 0); if (c != null) { codes = mfaEnable(u, tk.secret, c); how = 'activation'; } }
    if (!how) {
      tk.tries++; failed(ip(req)); audit(req, u, 'mfa.echec', 'Code incorrect à la connexion');
      if (tk.tries >= 5) { MFA_T.delete(k); return send(res, 401, { error: 'Trop de codes incorrects : recommencez la connexion', restart: true }); }
      return send(res, 401, { error: 'Code incorrect' });
    }
    MFA_T.delete(k); fails.delete(ip(req));
    if (how === 'activation') audit(req, u, 'mfa.activation', 'À la connexion (exigée par l\'administrateur)');
    audit(req, u, 'connexion', how === 'secours' ? `avec un code de secours (${u.mfa.codes.length} restant(s))` : 'double authentification');
    STATS.ok++; STATS.lastLogin = { ts: Date.now(), name: u.name }; writeStats(); return login(res, u, codes ? { codes } : how === 'secours' ? { codesLeft: u.mfa.codes.length } : null, req, 'mfa');
  }
  if (p === '/api/logout' && m === 'POST') {
    if (me) audit(req, me, 'deconnexion'); const cur = sessKeyOf(req); dropSessions((x, k) => k === cur);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
  }
  /* SSO OIDC : 1) départ vers le fournisseur (état, nonce et PKCE à usage unique, 10 minutes) */
  if (p === '/api/oidc/start' && m === 'GET') {
    const back = h => send(res, 302, '', { Location: '/' + h });
    if (!oidcReady()) return back('#sso-erreur=off');
    if (tooMany(ip(req))) return back('#sso-erreur=limite');
    const origin = reqOrigin(req); if (!origin) return back('#sso-erreur=erreur');
    let d; try { d = await oidcConf(); } catch (e) { audit(req, me, 'oidc.echec', e.message); return back('#sso-erreur=injoignable'); }
    const n = Date.now(); for (const [k, v] of OIDC_ST) if (v.exp < n) OIDC_ST.delete(k);
    if (OIDC_ST.size > 2000) OIDC_ST.delete(OIDC_ST.keys().next().value);
    const state = crypto.randomBytes(24).toString('base64url'), nonce = crypto.randomBytes(24).toString('base64url'), verifier = crypto.randomBytes(32).toString('base64url');
    const link = url.searchParams.get('link') === '1' && me ? me.id : null, redirectUri = origin + '/api/oidc/callback', c = oidcCfg();
    OIDC_ST.set(state, { verifier, nonce, redirectUri, exp: n + 10 * 60e3, link });
    const q = new URLSearchParams({ response_type: 'code', client_id: c.clientId, redirect_uri: redirectUri, scope: String(c.scopes || 'openid').includes('openid') ? c.scopes : 'openid ' + c.scopes, state, nonce, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
    if (link) q.set('prompt', 'login');
    return send(res, 302, '', { Location: d.authorization_endpoint + (d.authorization_endpoint.includes('?') ? '&' : '?') + q, 'Set-Cookie': oidcCookie(state, 600) });
  }
  /* 2) retour du fournisseur : état lié au navigateur, code échangé contre un jeton signé, compte trouvé, lié ou créé */
  if (p === '/api/oidc/callback' && m === 'GET') {
    const sp = url.searchParams, state = String(sp.get('state') || ''), st = OIDC_ST.get(state); OIDC_ST.delete(state);
    let who = null;
    const fail = (why, key) => { failed(ip(req)); audit(req, who, 'oidc.echec', String(why).slice(0, 200)); STATS.fail++; STATS.lastFail = Date.now(); writeStats(); return ssoDone(res, '#sso-erreur=' + key); };
    if (tooMany(ip(req))) return ssoDone(res, '#sso-erreur=limite');
    if (sp.get('error')) return fail('Refus du fournisseur : ' + (sp.get('error_description') || sp.get('error')), 'refus');
    if (!st || st.exp < Date.now() || parseCookies(req.headers.cookie).isomesh_oidc !== state) return fail('État inconnu, expiré ou ouvert dans un autre navigateur', 'etat');
    if (!oidcReady()) return ssoDone(res, '#sso-erreur=off');
    let pl;
    try { const tk = await oidcToken(sp.get('code') || '', st.verifier, st.redirectUri); pl = await verifyIdToken(tk.id_token, st.nonce); }
    catch (e) { return fail(e.message, 'erreur'); }
    const c = oidcCfg(), iss = trimSlash(c.issuer), gs = claimGroups(pl), mapped = oidcMapped(), gRole = roleFromGroups(gs);
    const want = mapped ? (gRole || (c.defaultRole === 'none' ? null : c.defaultRole)) : null;
    const linked = users.find(x => x.oidc && x.oidc.iss === iss && x.oidc.sub === pl.sub), email = String(pl.email || '').slice(0, 200);
    let u;
    if (st.link) {
      u = users.find(x => x.id === st.link); who = u || null;
      if (!u) return fail('Compte à lier introuvable', 'etat');
      if (linked && linked !== u) return fail('Compte d\'entreprise déjà lié à ' + linked.username, 'deja-lie');
      u.oidc = { iss, sub: pl.sub, email, since: Date.now() }; saveUsers(); audit(req, u, 'oidc.liaison', email || pl.sub);
    } else if (linked) {
      u = linked; who = u;
      if (mapped && !want) return fail('Aucun groupe autorisé (' + (gs.slice(0, 8).join(', ') || 'aucun groupe') + ')', 'sans-acces');
    } else {
      if (!c.autoCreate) return fail('Compte d\'entreprise sans compte Isomesh : ' + (email || pl.preferred_username || pl.sub), 'inconnu');
      const role = mapped ? want : (c.defaultRole === 'none' ? null : c.defaultRole);
      if (!role || !ACC_ROLES.includes(role)) return fail('Aucun groupe autorisé (' + (gs.slice(0, 8).join(', ') || 'aucun groupe') + ')', 'sans-acces');
      const username = ssoUsername(pl);
      u = createUser({ username, name: String(pl.name || [pl.given_name, pl.family_name].filter(Boolean).join(' ') || username).slice(0, 60), password: crypto.randomBytes(24).toString('base64url'), role });
      u.oidc = { iss, sub: pl.sub, email, since: Date.now() }; u.ssoOnly = true; saveUsers(); who = u;
      audit(req, u, 'compte.creation', `${username} (${role}) par la connexion d'entreprise`);
    }
    /* les rôles suivent les groupes à chaque connexion, sans jamais retirer le dernier administrateur */
    if (mapped && want && want !== accRole(u) && !(accRole(u) === 'admin' && admins().length <= 1)) {
      audit(req, u, 'compte.modification', `${u.username} · rôle ${want} (groupes de l'entreprise)`); u.role = want; delete u.admin; saveUsers(); refreshRights();
    }
    if (email && u.oidc.email !== email) { u.oidc.email = email; saveUsers(); }
    fails.delete(ip(req)); audit(req, u, 'connexion', `par le compte d'entreprise (${email || pl.sub})`); STATS.ok++; STATS.lastLogin = { ts: Date.now(), name: u.name }; writeStats();
    return ssoDone(res, st.link ? '#sso=lie' : '', [newSession(u, req, 'oidc', SSO_HOURS * 3600)]);
  }
  /* Connexion par clé d'accès : 1) défi à usage unique, 2) signature de l'appareil vérifiée avec la clé publique enregistrée.
     La clé d'accès vaut à elle seule deux facteurs (l'appareil + l'empreinte, le visage ou le code PIN) : pas de code à 6 chiffres en plus. */
  if (p === '/api/login/passkey/start' && m === 'POST') {
    if (tooMany(ip(req))) return send(res, 429, { error: 'Trop de tentatives, réessayez dans 10 minutes' });
    return send(res, 200, { challenge: pkChallenge('auth'), timeout: 120000 });
  }
  if (p === '/api/login/passkey' && m === 'POST') {
    if (tooMany(ip(req))) return send(res, 429, { error: 'Trop de tentatives, réessayez dans 10 minutes' });
    const bad = (why) => { failed(ip(req)); audit(req, null, 'connexion.echec', 'Clé d\'accès : ' + why); STATS.fail++; STATS.lastFail = Date.now(); writeStats(); return send(res, 401, { error: 'Clé d\'accès refusée' }); };
    let cd, ad, adRaw, sig;
    try {
      cd = clientData(req, body.clientDataJSON, 'webauthn.get');
      adRaw = Buffer.from(String(body.authenticatorData || ''), 'base64url'); ad = parseAuthData(adRaw);
      sig = Buffer.from(String(body.signature || ''), 'base64url'); if (!sig.length || sig.length > 1024) throw new Error('Signature invalide');
    } catch (e) { return bad(e.message); }
    if (!takeChallenge(cd.c.challenge, 'auth')) return bad('défi inconnu ou expiré');
    const kid = String(body.id || ''), u = users.find(x => (x.passkeys || []).some(k => k.id === kid)), k = u && u.passkeys.find(x => x.id === kid);
    if (!k) return bad('clé inconnue');
    if (!crypto.timingSafeEqual(ad.rpIdHash, crypto.createHash('sha256').update(cd.rpId).digest())) return bad('adresse du site différente');
    if (!(ad.flags & PK_UP) || !(ad.flags & PK_UV)) return bad('présence ou vérification de l\'utilisateur absente');
    if (!pkVerify(k, adRaw, cd.raw, sig)) return bad('signature incorrecte');
    /* compteur de signatures : s'il recule, la clé a peut-être été copiée */
    if ((ad.count || k.count) && ad.count <= (k.count || 0)) { audit(req, u, 'passkey.clone', k.name); return bad('compteur de signatures incohérent'); }
    k.count = ad.count; k.last = Date.now(); saveUsers(); fails.delete(ip(req));
    audit(req, u, 'connexion', `avec une clé d'accès (« ${k.name} »)`); STATS.ok++; STATS.lastLogin = { ts: Date.now(), name: u.name }; writeStats();
    return login(res, u, null, req, 'passkey');
  }
  if (!me) return send(res, 401, { error: 'Non connecté' });
  const mySess = sessions[sessKeyOf(req)] || {};
  if (mfaRequired(me) && !mfaOn(me) && mySess.how !== 'oidc' && !(p === '/api/me' || p.startsWith('/api/me/mfa')))
    return send(res, 403, { error: 'Votre administrateur exige la double authentification : activez-la dans « Mon compte »', mfaSetup: true });
  /* double authentification de son propre compte */
  if (p.startsWith('/api/me/mfa') && (m === 'GET' || m === 'POST')) {
    const pwOk = () => { if (tooMany(ip(req))) return 429; if (!checkPw(me, body.password)) { failed(ip(req)); return 403; } return 0; };
    const pwErr = c => send(res, c, { error: c === 429 ? 'Trop de tentatives, réessayez dans 10 minutes' : 'Mot de passe incorrect' });
    if (p === '/api/me/mfa' && m === 'GET') return send(res, 200, { on: mfaOn(me), required: mfaRequired(me), policy: SETTINGS.mfa, since: mfaOn(me) ? me.mfa.since : null, codesLeft: mfaOn(me) ? (me.mfa.codes || []).length : 0 });
    if (p === '/api/me/mfa/start' && m === 'POST') {
      if (mfaOn(me)) return send(res, 400, { error: 'La double authentification est déjà active' });
      const e = pwOk(); if (e) return pwErr(e);
      me.mfaPending = { secret: newSecret(), exp: Date.now() + 15 * 60e3 }; saveUsers(); return send(res, 200, { secret: me.mfaPending.secret, uri: otpUri(me, me.mfaPending.secret) });
    }
    if (p === '/api/me/mfa/confirm' && m === 'POST') {
      const pd = me.mfaPending; if (!pd || pd.exp < Date.now()) return send(res, 400, { error: 'Activation expirée : recommencez' });
      if (tooMany(ip(req))) return pwErr(429);
      const c = totpCheck(pd.secret, body.code, 0); if (c == null) { failed(ip(req)); return send(res, 400, { error: 'Code incorrect : vérifiez l\'heure de votre téléphone et réessayez' }); }
      const codes = mfaEnable(me, pd.secret, c); audit(req, me, 'mfa.activation', 'Depuis « Mon compte »');
      const cur = sessKeyOf(req); dropSessions((x, k) => x.uid === me.id && k !== cur);
      return send(res, 200, { codes });
    }
    if (p === '/api/me/mfa/disable' && m === 'POST') {
      if (!mfaOn(me)) return send(res, 200, { ok: true });
      if (mfaRequired(me)) return send(res, 400, { error: 'Votre administrateur exige la double authentification : impossible de la désactiver' });
      const e = pwOk(); if (e) return pwErr(e);
      delete me.mfa; saveUsers(); audit(req, me, 'mfa.desactivation', 'Depuis « Mon compte »'); return send(res, 200, { ok: true });
    }
    if (p === '/api/me/mfa/codes' && m === 'POST') {
      if (!mfaOn(me)) return send(res, 400, { error: 'Double authentification inactive' });
      const e = pwOk(); if (e) return pwErr(e);
      const codes = newRecovery(me); saveUsers(); audit(req, me, 'mfa.codes', 'Nouveaux codes de secours'); return send(res, 200, { codes });
    }
  }
  /* délier son compte d'entreprise (seulement s'il reste un mot de passe pour se connecter) */
  if (p === '/api/me/oidc/unlink' && m === 'POST') {
    if (!me.oidc) return send(res, 200, publicUser(me));
    if (me.ssoOnly) return send(res, 400, { error: 'Votre compte n\'a pas de mot de passe Isomesh : demandez-en un à un administrateur avant de délier le compte d\'entreprise' });
    if (tooMany(ip(req))) return send(res, 429, { error: 'Trop de tentatives, réessayez dans 10 minutes' });
    if (!checkPw(me, body.password)) { failed(ip(req)); return send(res, 403, { error: 'Mot de passe incorrect' }); }
    audit(req, me, 'oidc.deliaison', me.oidc.email || me.oidc.sub); delete me.oidc; saveUsers(); return send(res, 200, publicUser(me));
  }
  /* clés d'accès de son propre compte : ajout et suppression demandent le mot de passe */
  if (p.startsWith('/api/me/passkeys')) {
    const pwOk = () => { if (tooMany(ip(req))) return 429; if (!checkPw(me, body.password)) { failed(ip(req)); return 403; } return 0; };
    const pwErr = c => send(res, c, { error: c === 429 ? 'Trop de tentatives, réessayez dans 10 minutes' : 'Mot de passe incorrect' });
    if (p === '/api/me/passkeys' && m === 'GET') return send(res, 200, pkList(me));
    if (p === '/api/me/passkeys/start' && m === 'POST') {
      if ((me.passkeys || []).length >= 10) return send(res, 400, { error: '10 clés d\'accès au maximum : supprimez-en une d\'abord' });
      const e = pwOk(); if (e) return pwErr(e);
      return send(res, 200, { challenge: pkChallenge('reg', me.id), rp: { name: 'Isomesh' }, user: { id: Buffer.from(me.id).toString('base64url'), name: me.username, displayName: me.name },
        pubKeyCredParams: PK_ALGS, timeout: 120000, attestation: 'none', authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
        exclude: (me.passkeys || []).map(k => k.id) });
    }
    if (p === '/api/me/passkeys/finish' && m === 'POST') {
      let cd, ad, key;
      try {
        cd = clientData(req, body.clientDataJSON, 'webauthn.create');
        if (!takeChallenge(cd.c.challenge, 'reg', me.id)) throw new Error('Enregistrement expiré : recommencez');
        const att = cborDecode(Buffer.from(String(body.attestationObject || ''), 'base64url')).v;
        if (!(att instanceof Map) || !Buffer.isBuffer(att.get('authData'))) throw new Error('Réponse de l\'appareil invalide');
        ad = parseAuthData(att.get('authData'));
        if (!crypto.timingSafeEqual(ad.rpIdHash, crypto.createHash('sha256').update(cd.rpId).digest())) throw new Error('Adresse du site différente');
        if (!(ad.flags & PK_UP) || !(ad.flags & PK_UV) || !ad.credId) throw new Error('L\'appareil n\'a pas vérifié votre identité (empreinte, visage ou code PIN)');
        key = coseToKey(ad.cose);
      } catch (e) { return send(res, 400, { error: e.message }); }
      const id = ad.credId.toString('base64url');
      if (users.some(u => (u.passkeys || []).some(k => k.id === id))) return send(res, 409, { error: 'Cette clé d\'accès est déjà enregistrée' });
      const name = cleanName(body.name) || 'Clé d\'accès';
      (me.passkeys ||= []).push({ id, name, alg: key.alg, jwk: key.jwk, count: ad.count, created: Date.now(), last: null }); saveUsers();
      audit(req, me, 'passkey.ajout', name); return send(res, 201, pkList(me));
    }
    if (p === '/api/me/passkeys/delete' && m === 'POST') {
      const k = (me.passkeys || []).find(x => x.id === String(body.id || '')); if (!k) return send(res, 404, { error: 'Clé d\'accès introuvable' });
      const e = pwOk(); if (e) return pwErr(e);
      me.passkeys = me.passkeys.filter(x => x !== k); if (!me.passkeys.length) delete me.passkeys; saveUsers();
      audit(req, me, 'passkey.suppression', k.name); return send(res, 200, pkList(me));
    }
  }
  /* appareils connectés : ses propres sessions, déconnexion à distance */
  if (p.startsWith('/api/me/sessions')) {
    const cur = sessKeyOf(req), mine = () => Object.entries(sessions).filter(([, s]) => s.uid === me.id && s.exp >= Date.now());
    for (const [, s] of mine()) if (!s.id) { s.id = uid(6); saveSessions(); }
    if (p === '/api/me/sessions' && m === 'GET')
      return send(res, 200, mine().map(([k, s]) => ({ id: s.id, current: k === cur, created: s.created || null, seen: s.seen || null, ip: s.ip || '', ua: s.ua || '', how: s.how || '' })).sort((a, b) => b.current - a.current || (b.seen || 0) - (a.seen || 0)));
    if (p === '/api/me/sessions/others' && m === 'POST') { const n = dropSessions((s, k) => s.uid === me.id && k !== cur); audit(req, me, 'session.revocation', `${n} autre(s) appareil(s)`); return send(res, 200, { closed: n }); }
    const sm = p.match(/^\/api\/me\/sessions\/([\w-]{4,20})$/);
    if (sm && m === 'DELETE') {
      const e = mine().find(([, s]) => s.id === sm[1]); if (!e) return send(res, 404, { error: 'Session introuvable' });
      if (e[0] === cur) return send(res, 400, { error: 'C\'est la session en cours : utilisez « Se déconnecter »' });
      dropSessions((s, k) => k === e[0]); audit(req, me, 'session.revocation', e[1].ip || ''); return send(res, 200, { ok: true });
    }
  }
  /* réglages du serveur (administrateurs) */
  if (p === '/api/settings') {
    if (accRole(me) !== 'admin') return send(res, 403, { error: 'Réservé aux administrateurs' });
    const oidcOut = () => { const c = oidcCfg(), o = reqOrigin(req); return { ...c, secret: undefined, hasSecret: !!c.secret, redirectUri: o ? o + '/api/oidc/callback' : '' }; };
    if (m === 'GET') return send(res, 200, { mfa: SETTINGS.mfa, oidc: oidcOut() });
    if (m === 'PUT') {
      if (body.mfa !== undefined) {
        if (!MFA_POL.includes(body.mfa)) return send(res, 400, { error: 'Valeur invalide' });
        /* l'administrateur qui l'exige doit l'avoir lui-même, pour ne pas se bloquer */
        if (body.mfa !== 'facultative' && !mfaOn(me)) return send(res, 400, { error: 'Activez d\'abord la double authentification sur votre propre compte (« Mon compte »)' });
        if (body.mfa !== SETTINGS.mfa) { audit(req, me, 'reglages.mfa', { facultative: 'facultative', admins: 'obligatoire pour les administrateurs', tous: 'obligatoire pour tous' }[body.mfa]); SETTINGS.mfa = body.mfa; saveSettings(); }
      }
      if (body.oidc !== undefined) {
        const b = body.oidc || {}, c = oidcCfg(), str = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);
        const groups = v => (Array.isArray(v) ? v : String(v || '').split(/[,;\n]+/)).map(g => str(g, 120)).filter(Boolean).slice(0, 50);
        const nx = { on: b.on === true, label: str(b.label, 40), issuer: trimSlash(str(b.issuer, 300)), clientId: str(b.clientId, 200), secret: b.secret === undefined || b.secret === '' ? c.secret : str(b.secret, 500),
          scopes: str(b.scopes, 200) || 'openid profile email', groupsClaim: str(b.groupsClaim, 80) || 'groups', adminGroups: groups(b.adminGroups), memberGroups: groups(b.memberGroups), viewerGroups: groups(b.viewerGroups),
          defaultRole: ['none', 'viewer', 'member'].includes(b.defaultRole) ? b.defaultRole : 'member', autoCreate: b.autoCreate !== false };
        if (b.clearSecret === true) nx.secret = '';
        if (nx.issuer && !okEndpoint(nx.issuer)) return send(res, 400, { error: 'L\'adresse de l\'émetteur doit commencer par https://' });
        if (nx.on && (!nx.issuer || !nx.clientId)) return send(res, 400, { error: 'Renseignez l\'adresse de l\'émetteur et l\'identifiant client avant d\'activer la connexion d\'entreprise' });
        SETTINGS.oidc = nx; saveSettings(); OIDC_C.conf = null;
        audit(req, me, 'reglages.oidc', `${nx.on ? 'activée' : 'désactivée'} · ${nx.issuer || '—'}`);
      }
      return send(res, 200, { mfa: SETTINGS.mfa, oidc: oidcOut() });
    }
    /* vérifie la configuration enregistrée : découverte, clés de signature */
    if (m === 'POST' && body.test === 'oidc') {
      try { const d = await oidcConf(true), k = await oidcKeys(null, true); return send(res, 200, { ok: true, issuer: d.issuer, authorization: d.authorization_endpoint, keys: k.length, pkce: !d.code_challenge_methods_supported || d.code_challenge_methods_supported.includes('S256') }); }
      catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }
  }

  /* sauvegardes chiffrées (administrateurs) */
  if (p === '/api/backups' || p.startsWith('/api/backups/')) {
    if (accRole(me) !== 'admin') return send(res, 403, { error: 'Réservé aux administrateurs' });
    const b = bkCfg(), out = () => { const c = bkCfg(); return { on: !!c.on, every: c.every === 'semaine' ? 'semaine' : 'jour', hour: +c.hour || 0, keep: +c.keep || 14, hasKey: !!c.key, dir: BK_DIR, last: c.last || null, lastErr: c.lastErr || '', next: bkNext(), list: bkList() }; };
    const fileOf = n => typeof n === 'string' && BK_RE.test(n) && fs.existsSync(path.join(BK_DIR, n)) ? path.join(BK_DIR, n) : null;
    /* le fichier vient soit de la liste du serveur, soit d'un envoi (base64) : par exemple sur un serveur neuf */
    const source = () => { if (body.name) { const f = fileOf(body.name); if (!f) throw new Error('Sauvegarde introuvable'); return { buf: fs.readFileSync(f), label: body.name }; }
      if (typeof body.data === 'string' && body.data.length) return { buf: Buffer.from(body.data, 'base64'), label: String(body.fileName || 'fichier envoyé').replace(/[^\w .()-]/g, '').slice(0, 80) };
      throw new Error('Choisissez une sauvegarde'); };
    if (p === '/api/backups' && m === 'GET') return send(res, 200, out());
    if (p === '/api/backups' && m === 'PUT') {
      const nx = { ...b, on: body.on === true, every: body.every === 'semaine' ? 'semaine' : 'jour', hour: Math.max(0, Math.min(23, Math.floor(+body.hour || 0))), keep: Math.max(1, Math.min(365, Math.floor(+body.keep || 14))) };
      if (body.passphrase !== undefined && body.passphrase !== '') {
        const pw = String(body.passphrase); if (pw.length < 12) return send(res, 400, { error: 'Phrase secrète trop courte (12 caractères minimum)' });
        const salt = crypto.randomBytes(16).toString('base64'); nx.salt = salt; nx.key = bkDerive(pw, Buffer.from(salt, 'base64')).toString('base64');
        audit(req, me, 'sauvegarde.phrase', b.key ? 'Phrase secrète changée (les anciennes sauvegardes gardent l\'ancienne)' : 'Phrase secrète choisie');
      }
      if (nx.on && !nx.key) return send(res, 400, { error: 'Choisissez d\'abord une phrase secrète de sauvegarde' });
      if (nx.on !== !!b.on || nx.every !== (b.every || 'jour') || nx.hour !== (+b.hour || 0) || nx.keep !== (+b.keep || 14)) audit(req, me, 'sauvegarde.reglages', nx.on ? `planifiées · chaque ${nx.every} à ${nx.hour} h · ${nx.keep} conservées` : 'planification désactivée');
      SETTINGS.backup = nx; saveSettings(); return send(res, 200, out());
    }
    if (p === '/api/backups/run' && m === 'POST') { try { makeBackup('manuelle', req, me); return send(res, 200, out()); } catch (e) { return send(res, 400, { error: e.message }); } }
    const fm = p.match(/^\/api\/backups\/file\/([\w.-]+)$/);
    if (fm) {
      const f = fileOf(fm[1]); if (!f) return send(res, 404, { error: 'Sauvegarde introuvable' });
      if (m === 'GET') { audit(req, me, 'sauvegarde.telechargement', fm[1]); return send(res, 200, fs.readFileSync(f), { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${fm[1]}"` }); }
      if (m === 'DELETE') { fs.rmSync(f, { force: true }); audit(req, me, 'sauvegarde.suppression', fm[1]); return send(res, 200, out()); }
    }
    /* vérifier (sans rien changer) ou restaurer : la phrase secrète est demandée à chaque fois ; essais limités */
    if ((p === '/api/backups/check' || p === '/api/backups/restore') && m === 'POST') {
      if (tooMany('bk:' + me.id)) return send(res, 429, { error: 'Trop d\'essais, réessayez dans 10 minutes' });
      let src, r; try { src = source(); r = bkOpen(src.buf, String(body.passphrase || '')); }
      catch (e) { if (e.code === 'pass') { failed('bk:' + me.id); audit(req, me, 'sauvegarde.echec', `${(src && src.label) || ''} : phrase incorrecte ou fichier abîmé`); } return send(res, 400, { error: e.message }); }
      const sum = { ...bkSummary(r.files), created: r.hdr.created, kind: r.hdr.kind, auditHead: r.hdr.auditHead || '' };
      if (p === '/api/backups/check') { audit(req, me, 'sauvegarde.verification', `${src.label} · lisible · ${sum.diagrams} schéma(s), ${sum.users} compte(s)`); return send(res, 200, { ok: true, ...sum }); }
      if (body.confirm !== true) return send(res, 400, { error: 'Confirmation manquante' });
      if (!r.files.some(f => f.rel === 'users.json')) return send(res, 400, { error: 'Sauvegarde sans comptes : restauration refusée' });
      /* sauvegarde de sécurité : avec la clé enregistrée, ou à défaut (serveur neuf) avec la phrase de la sauvegarde restaurée */
      const safetyKey = b.key ? null : (() => { const salt = crypto.randomBytes(16).toString('base64'); return { salt, key: bkDerive(String(body.passphrase), Buffer.from(salt, 'base64')) }; })();
      try { const safety = restoreBackup(r.files, req, me, safetyKey); audit(req, me, 'sauvegarde.restauration', `${src.label} (du ${new Date(sum.created).toISOString().slice(0, 16).replace('T', ' ')}) · état précédent : ${safety.name}`);
        return send(res, 200, { ok: true, ...sum, safety: safety.name, stillIn: !!users.find(u => u.id === me.id) }); }
      catch (e) { return send(res, 500, { error: 'Restauration interrompue : ' + e.message }); }
    }
    return send(res, 404, { error: 'Introuvable' });
  }

  if (p === '/api/me/password' && m === 'POST') {
    if (!checkPw(me, body.old)) return send(res, 403, { error: 'Mot de passe actuel incorrect' });
    if (!validPw(body.password)) return send(res, 400, { error: pwError(body.password, 'Nouveau mot de passe trop court (12 caractères minimum)') });
    Object.assign(me, hashPw(body.password)); saveUsers(); audit(req, me, 'motdepasse', 'Changé par l\'utilisateur');
    const cur = sessKeyOf(req); dropSessions((x, k) => x.uid === me.id && k !== cur);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/me' && m === 'PATCH') {
    if (body.name) me.name = String(body.name).slice(0, 60);
    if (typeof body.color === 'string' && /^#[0-9a-f]{6}$/i.test(body.color)) me.color = body.color;
    saveUsers(); return send(res, 200, publicUser(me));
  }
  /* comptes (admin) */
  if (p === '/api/directory' && m === 'GET') return send(res, 200, users.map(u => ({ id: u.id, name: u.name, username: u.username, role: accRole(u), color: u.color })));
  if (p === '/api/users') {
    if (accRole(me) !== 'admin') return send(res, 403, { error: 'Réservé aux administrateurs' });
    if (m === 'GET') return send(res, 200, users.map(publicUser));
    if (m === 'POST') { try { const nu = createUser(body); audit(req, me, 'compte.creation', `${nu.username} (${accRole(nu)})`); return send(res, 201, publicUser(nu)); } catch (e) { return send(res, 400, { error: e.message }); } }
  }
  let mm = p.match(/^\/api\/users\/([\w-]+)$/);
  if (mm) {
    if (accRole(me) !== 'admin') return send(res, 403, { error: 'Réservé aux administrateurs' });
    const u = users.find(x => x.id === mm[1]); if (!u) return send(res, 404, { error: 'Compte introuvable' });
    if (m === 'DELETE') {
      if (u.id === me.id) return send(res, 400, { error: 'Vous ne pouvez pas supprimer votre propre compte' });
      if (accRole(u) === 'admin' && admins().length <= 1) return send(res, 400, { error: 'Impossible de supprimer le dernier administrateur' });
      users = users.filter(x => x !== u); saveUsers(); audit(req, me, 'compte.suppression', u.username);
      dropSessions(x => x.uid === u.id);
      for (const room of loaded.values()) for (const c of room.clients.values()) if (c.user.id === u.id) c.ws.close();
      return send(res, 200, { ok: true });
    }
    if (m === 'PATCH') {
      if (body.password !== undefined) { if (!validPw(body.password)) return send(res, 400, { error: pwError(body.password) }); Object.assign(u, hashPw(body.password)); delete u.ssoOnly; dropSessions(x => x.uid === u.id); }
      if (body.name) u.name = String(body.name).slice(0, 60);
      if (body.role !== undefined) {
        if (!ACC_ROLES.includes(body.role)) return send(res, 400, { error: 'Rôle invalide' });
        if (u.id === me.id && body.role !== 'admin') return send(res, 400, { error: 'Vous ne pouvez pas retirer votre propre rôle administrateur' });
        u.role = body.role; delete u.admin;
      }
      if (body.shareFolders !== undefined) { if (typeof body.shareFolders !== 'boolean') return send(res, 400, { error: 'Valeur invalide' }); if (body.shareFolders) u.shareFolders = true; else delete u.shareFolders; }
      if (body.mfaReset === true) { if (u.id === me.id) return send(res, 400, { error: 'Pour votre propre compte, passez par « Mon compte »' }); delete u.mfa; delete u.mfaPending; delete u.passkeys; dropSessions(x => x.uid === u.id); }
      saveUsers(); refreshRights(); audit(req, me, 'compte.modification', `${u.username}${body.password !== undefined ? ' · nouveau mot de passe' : ''}${body.role !== undefined ? ' · rôle ' + body.role : ''}${body.shareFolders !== undefined ? ' · partage des dossiers ' + (body.shareFolders ? 'autorisé' : 'retiré') : ''}${body.mfaReset === true ? ' · double authentification réinitialisée' : ''}`); return send(res, 200, publicUser(u));
    }
  }
  if (p === '/api/icon-from-url' && m === 'POST') {
    if (accRole(me) === 'viewer') return send(res, 403, { error: 'Votre compte est en lecture seule' });
    if (tooMany('icon:' + me.id)) return send(res, 429, { error: 'Trop d\'imports, réessayez dans 10 minutes' });
    failed('icon:' + me.id); // compte aussi les réussites : 10 imports par 10 minutes
    try { return send(res, 200, await fetchIcon(String(body.url || '').trim().slice(0, 2000))); } catch (e) { return send(res, 400, { error: e.message }); }
  }
  if (p === '/api/audit' && m === 'GET') {
    if (accRole(me) !== 'admin') return send(res, 403, { error: 'Réservé aux administrateurs' });
    const q = String(url.searchParams.get('q') || '').toLowerCase(), lim = Math.max(1, Math.min(5000, +url.searchParams.get('limit') || 500));
    return send(res, 200, readAudit().filter(e => !q || JSON.stringify(e).toLowerCase().includes(q)).slice(0, lim));
  }
  if (p === '/api/audit/verify' && m === 'GET') {
    if (accRole(me) !== 'admin') return send(res, 403, { error: 'Réservé aux administrateurs' });
    const r = verifyAudit(); audit(req, me, 'audit.verification', r.ok ? `intègre · ${r.chained} ligne(s) scellée(s)` : `${r.brokenCount} anomalie(s)`); return send(res, 200, r);
  }
  /* schémas */
  if (p === '/api/diagrams') {
    if (m === 'GET') return send(res, 200, listDiagrams(me));
    if (accRole(me) === 'viewer') return send(res, 403, { error: 'Votre compte est en lecture seule : création impossible' });
    if (m === 'POST') {
      const tf = body.folder ? TEAMF.folders.find(x => x.id === body.folder) : null;
      if (body.folder && (!tf || !canSeeTeamF(me, tf))) return send(res, 404, { error: 'Dossier introuvable' });
      if (tf && !canFillTeamF(me, tf.id)) return send(res, 403, { error: 'Droit de modification requis dans ce dossier' });
      /* privé par défaut ; dans un dossier d'équipe ouvert à tous, lisible par l'équipe ; dans un dossier réservé, accès des seuls membres */
      const gv = tf ? govFolder(tf.id) : null, team = tf && !gv ? 'read' : 'none';
      const t = String(body.title || 'Nouveau schéma').slice(0, 120), nid = createDiagram(me, t, body.doc, team);
      if (tf) { TEAMF.place[nid] = tf.id; saveTeamF(); }
      audit(req, me, 'schema.creation', t); return send(res, 201, { id: nid, team, folder: tf ? tf.name : null, reserved: !!gv });
    }
  }
  mm = p.match(/^\/api\/diagrams\/([\w-]+)\/access$/);
  if (mm && validId(mm[1])) {
    const id = mm[1], meta = getMeta(id); if (!meta) return send(res, 404, { error: 'Schéma introuvable' });
    if (rightOn(me, meta) !== 'manage') return send(res, 403, { error: 'Vous n\'avez pas le droit de gérer les accès de ce schéma' });
    const own = users.find(u => u.id === meta.createdBy);
    const sp = govOf(id);
    if (m === 'GET') return send(res, 200, { owner: own ? { id: own.id, name: own.name } : null, team: (meta.access && meta.access.team) || 'none', users: (meta.access && meta.access.users) || {}, space: sp ? sp.name : null, spaceMembers: sp ? { ...sp.members } : null });
    if (m === 'PUT') {
      /* dans un dossier réservé, l'accès « équipe » reste à « aucun » : il ne doit pas reprendre effet si le schéma en sort */
      const team = !sp && ['none', 'read', 'edit'].includes(body.team) ? body.team : 'none', ul = {};
      for (const [k, v] of Object.entries(body.users || {})) if (users.some(u => u.id === k) && ['read', 'edit', 'manage'].includes(v)) ul[k] = v;
      meta.access = { team, users: ul }; saveMeta(id, meta); refreshRights(); audit(req, me, 'acces.modification', `${titleOf(id)} — équipe : ${team}, ${Object.keys(ul).length} accès individuel(s)`); return send(res, 200, { ok: true });
    }
  }
  /* dossiers personnels : chaque compte range les schémas à sa façon, sans rien changer pour les autres */
  if (p === '/api/folders') {
    if (m === 'GET') {
      const tp = {}; for (const [d, f] of Object.entries(TEAMF.place)) { const mt = getMeta(d); if (mt && rank(rightOn(me, mt)) >= 1) tp[d] = f; }
      const tf = TEAMF.folders.filter(f => canSeeTeamF(me, f)).map(f => {
        const g = govFolder(f.id), fr = folderRight(me, g);
        return { id: f.id, name: f.name, color: f.color, parent: f.parent || null, by: (users.find(u => u.id === f.by) || {}).name || '',
          restricted: isRestricted(f), inherited: !!g && g !== f, right: fr, members: isRestricted(f) ? Object.keys(f.members).length : 0,
          canEdit: canEditTeamF(me, f) };
      });
      return send(res, 200, { folders: me.folders || [], place: me.place || {}, team: { folders: tf, place: tp } });
    }
    if (m === 'PUT') {
      if (!Array.isArray(body.folders) || body.folders.length > 200 || !body.place || typeof body.place !== 'object' || Array.isArray(body.place)) return send(res, 400, { error: 'Dossiers invalides' });
      const COLORS = /^#[0-9a-f]{6}$/i, seen = new Set(), folders = [];
      for (const f of body.folders) {
        if (!f || !validId(f.id) || seen.has(f.id)) continue;
        const name = cleanName(f.name); if (!name) continue;
        seen.add(f.id); folders.push({ id: f.id, name, color: COLORS.test(f.color || '') ? f.color : '#4f7cf7', parent: validId(f.parent) ? f.parent : null });
      }
      fixTree(folders);
      const place = {}, ents = Object.entries(body.place);
      if (ents.length > 5000) return send(res, 400, { error: 'Trop de schémas rangés' });
      for (const [d, f] of ents) if (validId(d) && seen.has(f) && (fs.existsSync(diagPath(d)) || fs.existsSync(trashPath(d)))) place[d] = f;
      me.folders = folders; me.place = place; saveUsers(); return send(res, 200, { folders, place });
    }
  }
  /* dossiers d'équipe : visibles de tous ; seul leur créateur (ou un admin) les renomme ou les supprime,
     et ranger un schéma dedans demande le droit de modification sur ce schéma */
  if (p === '/api/team-folders' && m === 'POST') {
    if (accRole(me) === 'viewer') return send(res, 403, { error: 'Compte en lecture seule' });
    if (TEAMF.folders.length >= 200) return send(res, 400, { error: '200 dossiers d\'équipe au maximum' });
    const name = cleanName(body.name); if (!name) return send(res, 400, { error: 'Nom de dossier vide' });
    /* un sous-dossier dans un dossier d'équipe existant reste permis aux membres ; un nouveau dossier d'équipe à la racine est une décision de partage */
    const pf = TEAMF.folders.find(x => x.id === body.parent);
    if (pf && !canSeeTeamF(me, pf)) return send(res, 404, { error: 'Dossier introuvable' });
    if (pf && !canFillTeamF(me, pf.id)) return send(res, 403, { error: 'Droit de modification requis dans ce dossier' });
    if (!pf && !canShareF(me)) return send(res, 403, { error: 'Votre compte n\'a pas le droit de créer des dossiers d\'équipe (à demander à un administrateur)' });
    const f = { id: 't' + uid(9), name, color: /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#4f7cf7', parent: TEAMF.folders.some(x => x.id === body.parent) ? body.parent : null, by: me.id, created: Date.now() };
    TEAMF.folders.push(f); fixTree(TEAMF.folders); saveTeamF(); audit(req, me, 'dossier.creation', name); return send(res, 201, { id: f.id });
  }
  if (p === '/api/team-folders/place' && m === 'PUT') {
    const d = body.diagram, f = body.folder; if (!validId(d)) return send(res, 400, { error: 'Schéma invalide' });
    const mt = getMeta(d); if (!mt || rank(rightOn(me, mt)) < 1) return send(res, 404, { error: 'Schéma introuvable' });
    if (rank(rightOn(me, mt)) < 2) return send(res, 403, { error: 'Droit de modification requis pour ranger ce schéma dans un dossier d\'équipe' });
    const cur = Object.prototype.hasOwnProperty.call(TEAMF.place, d) ? TEAMF.place[d] : null;
    const tf = f ? TEAMF.folders.find(x => x.id === f) : null;
    if (f && (!tf || !canSeeTeamF(me, tf))) return send(res, 404, { error: 'Dossier introuvable' });
    /* sortir un schéma d'un dossier réservé, ou l'y faire entrer, demande le droit de modification dans ce dossier */
    if (cur && !canFillTeamF(me, cur)) return send(res, 403, { error: 'Droit de modification requis dans le dossier où se trouve ce schéma' });
    if (tf && !canFillTeamF(me, tf.id)) return send(res, 403, { error: 'Droit de modification requis dans ce dossier' });
    if (!tf) delete TEAMF.place[d]; else TEAMF.place[d] = tf.id;
    let shared = false;
    if (tf && !govFolder(tf.id) && rightOn(me, mt) === 'manage' && (!mt.access || !mt.access.team || mt.access.team === 'none')) { mt.access = { ...(mt.access || { users: {} }), team: 'read' }; saveMeta(d, mt); shared = true; audit(req, me, 'acces.modification', `${titleOf(d)} — équipe : read (rangé dans « ${tf.name} »)`); }
    saveTeamF(); if (tf && govFolder(tf.id)) privatize([d]); refreshRights(); return send(res, 200, { ok: true, shared });
  }
  /* une branche personnelle devient un dossier d'équipe (avec ses sous-dossiers) */
  mm = p.match(/^\/api\/folders\/([\w-]+)\/to-team$/);
  if (mm && validId(mm[1]) && m === 'POST') {
    if (!canShareF(me)) return send(res, 403, { error: 'Votre compte n\'a pas le droit de partager des dossiers avec l\'équipe (à demander à un administrateur)' });
    const mine = me.folders || [], root = mine.find(f => f.id === mm[1]); if (!root) return send(res, 404, { error: 'Dossier introuvable' });
    const ids = subtree(mine, root.id); if (TEAMF.folders.length + ids.size > 200) return send(res, 400, { error: '200 dossiers d\'équipe au maximum' });
    if (TEAMF.folders.some(f => ids.has(f.id))) return send(res, 409, { error: 'Dossier déjà partagé' });
    const tpf = TEAMF.folders.find(x => x.id === body.parent), tp = tpf ? tpf.id : null;
    if (tpf && !canSeeTeamF(me, tpf)) return send(res, 404, { error: 'Dossier introuvable' });
    if (tpf && !canFillTeamF(me, tpf.id)) return send(res, 403, { error: 'Droit de modification requis dans ce dossier' });
    for (const f of mine.filter(f => ids.has(f.id))) TEAMF.folders.push({ id: f.id, name: f.name, color: f.color, parent: f.id === root.id ? tp : f.parent, by: me.id, created: Date.now() });
    let moved = 0, kept = 0; const place = me.place || {};
    for (const [d, f] of Object.entries(place)) if (ids.has(f)) { const mt = getMeta(d); if (mt && rank(rightOn(me, mt)) >= 2) { TEAMF.place[d] = f; moved++; } else kept++; delete place[d]; }
    me.folders = mine.filter(f => !ids.has(f.id)); me.place = place; fixTree(TEAMF.folders); saveTeamF(); saveUsers();
    if (tp && govFolder(tp)) { privatize(Object.keys(TEAMF.place).filter(d => ids.has(TEAMF.place[d]))); refreshRights(); }
    audit(req, me, 'dossier.partage', `${root.name} (${ids.size} dossier(s), ${moved} schéma(s))`); return send(res, 200, { ok: true, folders: ids.size, moved, kept });
  }
  /* membres d'un dossier réservé */
  mm = p.match(/^\/api\/team-folders\/([\w-]+)\/members$/);
  if (mm && validId(mm[1])) {
    const f = TEAMF.folders.find(x => x.id === mm[1]); if (!f || !canSeeTeamF(me, f)) return send(res, 404, { error: 'Dossier introuvable' });
    const isAdm = accRole(me) === 'admin', own = isRestricted(f) ? folderRight(me, f) : null, up = govFolder(f.parent);
    /* rendre un dossier réservé est une décision de partage ; le gérer ensuite revient à ceux qui ont « Gestion » dessus */
    const canRestrict = canShareF(me) && (isAdm || f.by === me.id || folderRight(me, up) === 'manage');
    const canManage = isAdm || own === 'manage';
    if (m === 'GET') {
      if (!canManage && !canRestrict) return send(res, 403, { error: 'Vous ne pouvez pas gérer les accès de ce dossier' });
      return send(res, 200, { restricted: isRestricted(f), members: isRestricted(f) ? f.members : {}, inherited: up ? up.name : null, canUnrestrict: isAdm || (canManage && canShareF(me)),
        accounts: users.map(u => ({ id: u.id, name: u.name, username: u.username, role: accRole(u), color: u.color })) });
    }
    if (m === 'PUT') {
      if (typeof body.restricted !== 'boolean') return send(res, 400, { error: 'Valeur invalide' });
      if (!body.restricted) {
        if (!isRestricted(f)) return send(res, 200, { ok: true });
        if (!(isAdm || (canManage && canShareF(me)))) return send(res, 403, { error: 'Seul un administrateur, ou un gestionnaire du dossier autorisé à partager, peut lever la réservation' });
        delete f.members; saveTeamF(); refreshRights(); audit(req, me, 'dossier.acces', `${f.name} : réservation levée`); return send(res, 200, { ok: true });
      }
      if (isRestricted(f) ? !canManage : !canRestrict) return send(res, 403, { error: 'Vous ne pouvez pas gérer les accès de ce dossier' });
      if (!body.members || typeof body.members !== 'object' || Array.isArray(body.members)) return send(res, 400, { error: 'Membres invalides' });
      const ents = Object.entries(body.members); if (ents.length > 500) return send(res, 400, { error: '500 membres au maximum' });
      const mem = {};
      for (const [k, v] of ents) { if (!FOLDER_RIGHTS.includes(v)) return send(res, 400, { error: 'Droit invalide' }); if (users.some(u => u.id === k)) mem[k] = v; }
      if (!isAdm) mem[me.id] = 'manage'; /* on ne peut pas s'enfermer dehors */
      const was = isRestricted(f); f.members = mem; saveTeamF();
      if (!was) { const ids = subtree(TEAMF.folders, f.id); privatize(Object.keys(TEAMF.place).filter(d => ids.has(TEAMF.place[d]))); }
      refreshRights(); audit(req, me, 'dossier.acces', `${f.name} : ${was ? 'membres modifiés' : 'dossier réservé'} (${Object.keys(mem).length} membre(s))`);
      return send(res, 200, { ok: true });
    }
    return send(res, 405, { error: 'Méthode non autorisée' });
  }
  mm = p.match(/^\/api\/team-folders\/([\w-]+)(\/to-personal)?$/);
  if (mm && validId(mm[1])) {
    const f = TEAMF.folders.find(x => x.id === mm[1]); if (!f || !canSeeTeamF(me, f)) return send(res, 404, { error: 'Dossier introuvable' });
    if (!canEditTeamF(me, f)) return send(res, 403, { error: 'Seul le créateur du dossier, un gestionnaire du dossier ou un administrateur peut le modifier' });
    /* une branche d'équipe redevient personnelle : elle disparaît pour les autres */
    if (mm[2] && m === 'POST') {
      if (!canShareF(me)) return send(res, 403, { error: 'Votre compte n\'a pas le droit de rendre des dossiers personnels (à demander à un administrateur)' });
      const ids = subtree(TEAMF.folders, f.id), list = TEAMF.folders.filter(x => ids.has(x.id));
      if (govFolder(f.id) || list.some(isRestricted)) return send(res, 400, { error: 'Un dossier réservé, ou rangé dans un dossier réservé, ne peut pas devenir personnel' });
      if (accRole(me) !== 'admin' && list.some(x => x.by !== me.id)) return send(res, 403, { error: 'Ce dossier contient des sous-dossiers créés par d\'autres : seul un administrateur peut le rendre personnel' });
      const mine = me.folders || []; if (mine.length + list.length > 200) return send(res, 400, { error: '200 dossiers personnels au maximum' });
      for (const x of list) mine.push({ id: x.id, name: x.name, color: x.color, parent: x.id === f.id ? null : x.parent });
      const place = me.place || {}; let moved = 0;
      for (const [d, fid] of Object.entries(TEAMF.place)) if (ids.has(fid)) { const mt = getMeta(d); if (mt && rank(rightOn(me, mt)) >= 1) { place[d] = fid; moved++; } delete TEAMF.place[d]; }
      TEAMF.folders = TEAMF.folders.filter(x => !ids.has(x.id)); me.folders = fixTree(mine); me.place = place; saveTeamF(); saveUsers();
      audit(req, me, 'dossier.departage', `${f.name} (${ids.size} dossier(s))`); return send(res, 200, { ok: true, folders: ids.size, moved });
    }
    if (mm[2]) return send(res, 405, { error: 'Méthode non autorisée' });
    if (m === 'PATCH') {
      if (body.name !== undefined) { const n = cleanName(body.name); if (!n) return send(res, 400, { error: 'Nom de dossier vide' }); audit(req, me, 'dossier.renommage', `${f.name} → ${n}`); f.name = n; }
      if (/^#[0-9a-f]{6}$/i.test(body.color || '')) f.color = body.color;
      if (body.parent !== undefined) {
        const np = body.parent || null;
        if (np && (!TEAMF.folders.some(x => x.id === np) || subtree(TEAMF.folders, f.id).has(np))) return send(res, 400, { error: 'Impossible de placer un dossier dans lui-même ou dans un de ses sous-dossiers' });
        if (np && !canSeeTeamF(me, TEAMF.folders.find(x => x.id === np))) return send(res, 404, { error: 'Dossier introuvable' });
        /* changer de dossier réservé change qui voit le contenu : il faut la gestion de l'ancien et la modification dans le nouveau */
        const og = govFolder(f.parent), ng = govFolder(np);
        if (og !== ng && og && og !== f && folderRight(me, og) !== 'manage') return send(res, 403, { error: 'Gestion du dossier réservé requise pour en sortir ce dossier' });
        if (np && !canFillTeamF(me, np)) return send(res, 403, { error: 'Droit de modification requis dans ce dossier' });
        f.parent = np; fixTree(TEAMF.folders); if (f.parent !== np) return send(res, 400, { error: 'Arborescence trop profonde (8 niveaux maximum)' });
        if (govFolder(f.id)) { const ids = subtree(TEAMF.folders, f.id); privatize(Object.keys(TEAMF.place).filter(d => ids.has(TEAMF.place[d]))); }
        refreshRights();
      }
      saveTeamF(); return send(res, 200, { ok: true });
    }
    if (m === 'DELETE') {
      // sous-dossiers et schémas remontent d'un niveau
      for (const x of TEAMF.folders) if (x.parent === f.id) x.parent = f.parent || null;
      TEAMF.folders = TEAMF.folders.filter(x => x !== f); for (const d in TEAMF.place) if (TEAMF.place[d] === f.id) { if (f.parent) TEAMF.place[d] = f.parent; else delete TEAMF.place[d]; }
      saveTeamF(); audit(req, me, 'dossier.suppression', f.name); return send(res, 200, { ok: true });
    }
  }
  /* corbeille : visible par ceux qui pouvaient gérer le schéma */
  if (p === '/api/trash' && m === 'GET') {
    purgeTrash();
    return send(res, 200, fs.readdirSync(TRASH_DIR).filter(f => f.endsWith('.json')).map(f => {
      const id = f.slice(0, -5), d = readJSON(trashPath(id), null); if (!d || !d.deleted || rightOn(me, d) !== 'manage') return null;
      const by = users.find(u => u.id === d.deleted.by), pgs = (d.doc && d.doc.pages) || [];
      return { id, title: (d.doc && d.doc.title) || 'Schéma', deletedAt: d.deleted.at, deletedBy: by ? by.name : '—', purgeAt: d.deleted.at + TRASH_DAYS * 864e5, pages: pgs.length,
        elements: pgs.reduce((a, pg) => a + (pg.items || []).filter(i => i.kind === 'node').length, 0), thumb: fs.existsSync(trashThumb(id)) ? 1 : 0 };
    }).filter(Boolean).sort((a, b) => b.deletedAt - a.deletedAt));
  }
  mm = p.match(/^\/api\/trash\/([\w-]+)(\/restore|\/thumb)?$/);
  if (mm && validId(mm[1])) {
    const id = mm[1], d = readJSON(trashPath(id), null);
    if (!d || !d.deleted || rightOn(me, d) !== 'manage') return send(res, 404, { error: 'Introuvable dans la corbeille' });
    if (mm[2] === '/thumb' && m === 'GET') return fs.readFile(trashThumb(id), (e, buf) => e ? send(res, 404, 'Pas d\'aperçu') : send(res, 200, buf, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' }));
    const t = (d.doc && d.doc.title) || id;
    if (mm[2] === '/restore' && m === 'POST') {
      if (fs.existsSync(diagPath(id))) return send(res, 409, { error: 'Un schéma avec cet identifiant existe déjà' });
      delete d.deleted; writeJSON(diagPath(id), d); fs.unlinkSync(trashPath(id)); mvIf(trashVer(id), verDir(id)); mvIf(trashThumb(id), thumbPath(id));
      audit(req, me, 'schema.restauration', t); return send(res, 200, { ok: true, id });
    }
    if (!mm[2] && m === 'DELETE') { purgeForever(id); audit(req, me, 'schema.suppression', t + ' (définitive)'); return send(res, 200, { ok: true }); }
  }
  if (p === '/api/notifications' && m === 'GET') { const l = (NOTIFS[me.id] || []); return send(res, 200, { list: l.slice(0, 60), unread: l.filter(n => !n.read).length }); }
  if (p === '/api/notifications/read' && m === 'POST') {
    const ids = new Set(Array.isArray(body.ids) ? body.ids : []);
    for (const n of NOTIFS[me.id] || []) if (body.all || ids.has(n.id)) n.read = true;
    saveNotifs(); return send(res, 200, { ok: true });
  }
  mm = p.match(/^\/api\/diagrams\/([\w-]+)\/(thumb|duplicate|rename)$/);
  if (mm && validId(mm[1])) {
    const id = mm[1], meta = getMeta(id); if (!meta) return send(res, 404, { error: 'Schéma introuvable' });
    const right = rightOn(me, meta); if (rank(right) < 1) return send(res, 404, { error: 'Schéma introuvable' });
    if (mm[2] === 'thumb' && m === 'GET') {
      return fs.readFile(thumbPath(id), (e, buf) => e ? send(res, 404, 'Pas d\'aperçu') : send(res, 200, buf, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' }));
    }
    if (mm[2] === 'thumb' && m === 'PUT') {
      if (rank(right) < 2) return send(res, 403, { error: 'Droit de modification requis' });
      const mt = String(body.data || '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
      if (!mt) return send(res, 400, { error: 'Image invalide' });
      const buf = Buffer.from(mt[1], 'base64'); if (buf.length > 400 * 1024 || buf[0] !== 0xFF || buf[1] !== 0xD8) return send(res, 400, { error: 'Image invalide ou trop lourde' });
      fs.writeFileSync(thumbPath(id), buf); return send(res, 200, { ok: true });
    }
    if (mm[2] === 'rename' && m === 'POST') {
      if (rank(right) < 2) return send(res, 403, { error: 'Droit de modification requis' });
      const t = String(body.title || '').trim().slice(0, 120); if (!t) return send(res, 400, { error: 'Titre vide' }); audit(req, me, 'schema.renommage', `${titleOf(id)} → ${t}`);
      const room = loaded.get(id);
      if (room) { applyOps(room.doc, [{ o: 'meta', title: t }]); room.seq++; persist(room); const s_ = JSON.stringify({ t: 'ops', from: 'server', id: 'rename', ops: [{ o: 'meta', title: t }], seq: room.seq, by: me.name }); for (const c of room.clients.values()) c.ws.send(s_); }
      else { const d = readJSON(diagPath(id), null); if (d) { d.doc.title = t; writeJSON(diagPath(id), d); } }
      return send(res, 200, { ok: true });
    }
    if (mm[2] === 'duplicate' && m === 'POST') {
      if (accRole(me) === 'viewer') return send(res, 403, { error: 'Votre compte est en lecture seule : création impossible' });
      const room = loaded.get(id), src = room ? room.doc : readJSON(diagPath(id), {}).doc;
      const sf0 = Object.prototype.hasOwnProperty.call(TEAMF.place, id) ? TEAMF.place[id] : null, keep = sf0 && canFillTeamF(me, sf0) && !govFolder(sf0);
      const nid = createDiagram(me, (src.title || 'Schéma') + ' (copie)', { ...JSON.parse(JSON.stringify(src)), title: (src.title || 'Schéma') + ' (copie)' }, keep ? ((meta.access && meta.access.team) || 'none') : 'none');
      if (fs.existsSync(thumbPath(id))) fs.copyFileSync(thumbPath(id), thumbPath(nid)); audit(req, me, 'schema.duplication', src.title || id);
      const sf = Object.prototype.hasOwnProperty.call(TEAMF.place, id) ? TEAMF.place[id] : null;
      if (sf && canFillTeamF(me, sf)) { TEAMF.place[nid] = sf; saveTeamF(); if (govFolder(sf)) privatize([nid]); }
      return send(res, 201, { id: nid });
    }
  }
  mm = p.match(/^\/api\/diagrams\/([\w-]+)\/(shares|follow)(?:\/([\w-]+))?$/);
  if (mm && validId(mm[1])) {
    const id = mm[1], meta = getMeta(id); if (!meta) return send(res, 404, { error: 'Schéma introuvable' });
    const right = rightOn(me, meta); if (rank(right) < 1) return send(res, 404, { error: 'Schéma introuvable' });
    if (mm[2] === 'follow') {
      const f = new Set(meta.followers || []); if (body.on === false) { f.delete(me.id); (meta.unfollow ||= []).includes(me.id) || meta.unfollow.push(me.id); } else { f.add(me.id); meta.unfollow = (meta.unfollow || []).filter(x => x !== me.id); }
      meta.followers = [...f]; saveMeta(id, meta); return send(res, 200, { following: isFollower(meta, me.id) });
    }
    if (right !== 'manage') return send(res, 403, { error: 'Seuls ceux qui gèrent le schéma peuvent créer des liens de consultation' });
    const list = () => (meta.shares || []).map(x => ({ id: x.id, label: x.label, exp: x.exp, created: x.created, by: (users.find(u => u.id === x.by) || {}).name || '', views: x.views || 0, last: x.last || null }));
    if (m === 'GET' && !mm[3]) return send(res, 200, list());
    if (m === 'POST' && !mm[3]) {
      const hours = Math.max(1, Math.min(24 * 90, Math.round(+body.hours || 24))), token = crypto.randomBytes(24).toString('base64url');
      meta.shares = (meta.shares || []).filter(x => x.exp > Date.now() - 7 * 864e5).slice(-30);
      meta.shares.push({ id: uid(6), h: sha(token), label: String(body.label || 'Lien de consultation').slice(0, 80), exp: Date.now() + hours * 3600e3, created: Date.now(), by: me.id, views: 0 });
      saveMeta(id, meta); audit(req, me, 'lien.creation', `${titleOf(id)} — ${meta.shares[meta.shares.length - 1].label} (${hours} h)`); return send(res, 201, { token, shares: list() });
    }
    if (m === 'DELETE' && mm[3]) { audit(req, me, 'lien.revocation', titleOf(id)); meta.shares = (meta.shares || []).filter(x => x.id !== mm[3]); saveMeta(id, meta); return send(res, 200, list()); }
  }
  mm = p.match(/^\/api\/diagrams\/([\w-]+)\/versions(?:\/(\d+))?$/);
  if (mm && validId(mm[1])) {
    const id = mm[1], meta = getMeta(id); if (!meta) return send(res, 404, { error: 'Schéma introuvable' });
    const right = rightOn(me, meta); if (rank(right) < 1) return send(res, 404, { error: 'Schéma introuvable' });
    const nameOf = x => (users.find(u => u.id === x) || {}).name || '';
    if (m === 'GET' && !mm[2]) {
      /* eds : comptes qui ont modifié le schéma entre la version précédente et celle-ci (pour « Comparer ») */
      const list = verIndex(id).map(v => ({ t: v.t, name: v.name, by: nameOf(v.by), eds: (v.eds || (v.by ? [v.by] : [])).map(nameOf).filter(Boolean) }));
      if (url.searchParams.get('live') !== '1') return send(res, 200, list);
      const room = loaded.get(id), eds = room && room.eds && room.eds.size ? [...room.eds] : (meta.updatedBy && (!list.length || (meta.updated || 0) > list[0].t) ? [meta.updatedBy] : []);
      return send(res, 200, { list, live: { eds: eds.map(nameOf).filter(Boolean), updated: meta.updated || null } });
    }
    if (m === 'GET') { const f = path.join(verDir(id), (+mm[2]) + '.json'); return fs.existsSync(f) ? send(res, 200, readJSON(f, null)) : send(res, 404, { error: 'Version introuvable' }); }
    if (m === 'DELETE') {
      if (accRole(me) !== 'admin') return send(res, 403, { error: 'Réservé aux administrateurs' });
      const keep = Math.max(0, +new URL(req.url, 'http://x').searchParams.get('keep') || 0), all = verIndex(id);
      const del = mm[2] ? all.filter(v => v.t === +mm[2]) : all.slice(keep);
      if (!del.length) return send(res, 404, { error: 'Version introuvable' });
      const gone = new Set(del.map(v => v.t));
      del.forEach(v => { try { fs.unlinkSync(path.join(verDir(id), v.t + '.json')); } catch { } });
      writeJSON(path.join(verDir(id), 'index.json'), all.filter(v => !gone.has(v.t))); audit(req, me, 'version.suppression', `${titleOf(id)} — ${del.length} version(s)`);
      return send(res, 200, { deleted: del.length });
    }
    if (m === 'POST' && !mm[2]) {
      if (rank(right) < 2) return send(res, 403, { error: 'Droit de modification requis' });
      const room = openRoom(id); const t = snapshot(room, String(body.name || 'Version').slice(0, 80), me);
      if (!room.clients.size) { persist(room, true); loaded.delete(id); }
      return send(res, 201, { t });
    }
  }
  mm = p.match(/^\/api\/diagrams\/([\w-]+)$/);
  if (mm && validId(mm[1])) {
    const id = mm[1]; if (!fs.existsSync(diagPath(id))) return send(res, 404, { error: 'Schéma introuvable' });
    const right = rightOn(me, getMeta(id) || {});
    if (rank(right) < 1) return send(res, 404, { error: 'Schéma introuvable' });
    if (m === 'GET') { const room = loaded.get(id); return send(res, 200, room ? room.doc : readJSON(diagPath(id), {}).doc); }
    if (m === 'DELETE') {
      const room = loaded.get(id), meta = room ? room.meta : readJSON(diagPath(id), {});
      if (right !== 'manage') return send(res, 403, { error: 'Vous n\'avez pas le droit de supprimer ce schéma' });
      audit(req, me, 'schema.corbeille', titleOf(id));
      if (room) { persist(room, true); room.gone = true; for (const c of room.clients.values()) { c.ws.send(JSON.stringify({ t: 'deleted' })); c.ws.close(); } loaded.delete(id); }
      const d = readJSON(diagPath(id), null); if (!d) return send(res, 404, { error: 'Schéma introuvable' });
      d.deleted = { at: Date.now(), by: me.id }; writeJSON(trashPath(id), d); fs.unlinkSync(diagPath(id));
      mvIf(verDir(id), trashVer(id)); mvIf(thumbPath(id), trashThumb(id)); return send(res, 200, { ok: true, trash: true });
    }
  }
  return send(res, 404, { error: 'Introuvable' });
}
/* Statistiques pour la supervision (dashboard du serveur) : fichier local, aucune donnée sensible
   (ni mot de passe, ni contenu de schéma, ni IP) — lu en local par root. */
const STATS = { started: Date.now(), ok: 0, fail: 0, lastLogin: null, lastFail: null };
const STATS_F = path.join(DATA, 'stats.json');
let statsT = null;
function writeStats(now) {
  if (process.argv[2]) return; // commandes en ligne : pas de statistiques
  clearTimeout(statsT);
  const go = () => {
    statsT = null;
    const rooms = [...loaded.values()].filter(r => r.clients.size).map(r => ({ id: r.id, title: r.doc.title, clients: r.clients.size, users: [...new Set([...r.clients.values()].map(c => c.user.name))] }));
    try { writeJSON(STATS_F, { ts: Date.now(), started: STATS.started, pid: process.pid, node: process.version, online: new Set(rooms.flatMap(r => r.users)).size, connections: rooms.reduce((a, r) => a + r.clients, 0), rooms, logins_ok: STATS.ok, logins_fail: STATS.fail, last_login: STATS.lastLogin, last_fail: STATS.lastFail, blocked_ips: [...fails.values()].filter(f => f.n >= 10 && Date.now() - f.t < 10 * 60e3).length, mem_rss: process.memoryUsage().rss }); } catch {}
  };
  if (now) go(); else statsT = setTimeout(go, 1000);
}

/* Connexion réussie : session (avec l'appareil et l'adresse, pour « Appareils connectés »), et alerte si l'adresse IP
   n'a jamais servi pour ce compte. On ne garde que l'empreinte des 30 dernières adresses connues. */
function newSession(u, req, how, maxAgeS) {
  const token = crypto.randomBytes(32).toString('base64url'), n = Date.now(), a = req ? ip(req) : '';
  sessions[sha(token)] = { uid: u.id, exp: n + maxAgeS * 1000, id: uid(6), created: n, seen: n, ip: a, ua: req ? String(req.headers['user-agent'] || '').slice(0, UA_MAX) : '', how: how || 'motdepasse' };
  if (req && a) {
    const h = sha('ip:' + a), known = Array.isArray(u.ips) ? u.ips : [];
    if (known.length && !known.includes(h)) {
      audit(req, u, 'connexion.nouvelle-ip', a);
      const nt = { id: uid(6), t: n, type: 'login', diag: null, title: '', by: u.name, text: a, ua: String(req.headers['user-agent'] || '').slice(0, UA_MAX), read: false };
      (NOTIFS[u.id] ||= []).unshift(nt); NOTIFS[u.id].length = Math.min(NOTIFS[u.id].length, 100); saveNotifs(); pushTo(u.id, { t: 'notif', n: nt });
    }
    u.ips = [h, ...known.filter(x => x !== h)].slice(0, 30); saveUsers();
  }
  for (const k in sessions) if (sessions[k].exp < Date.now()) delete sessions[k];
  saveSessions(); return cookie(token, maxAgeS);
}
function login(res, u, extra, req, how) {
  send(res, 200, { ...publicUser(u), ...(extra || {}) }, { 'Set-Cookie': newSession(u, req, how, SESSION_DAYS * 86400) });
}

function commentOpAllowed(d, op, user) {
  if (!op || (op.o !== 'put' && op.o !== 'del')) return false;
  const p = d.pages.find(x => x.id === op.p); if (!p) return false;
  const id = op.o === 'put' ? op.item && op.item.id : op.id, ex = p.items.find(i => i.id === id);
  if (op.o === 'put') return !!op.item && op.item.kind === 'comment' && (ex ? ex.kind === 'comment' : !!(op.item.author && op.item.author.id === user.id));
  return !!ex && ex.kind === 'comment' && !!ex.author && ex.author.id === user.id;
}

/* ---------- WebSocket minimal (RFC 6455) ---------- */
class WS extends EventEmitter {
  constructor(sock) {
    super(); this.sock = sock; this.buf = Buffer.alloc(0); this.frags = []; this.fragLen = 0; this.alive = true;
    sock.setNoDelay(true);
    sock.on('data', d => { this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; try { this.parse(); } catch { this.close(); } });
    sock.on('close', () => this.emit('close')); sock.on('end', () => sock.destroy()); sock.on('error', () => sock.destroy());
  }
  parse() {
    for (;;) {
      const b = this.buf; if (b.length < 2) return;
      const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80; let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = b.readUInt32BE(2) * 2 ** 32 + b.readUInt32BE(6); off = 10; }
      if (!masked || len > MAX_WS_MSG) return this.close();
      if (b.length < off + 4 + len) return;
      const mask = b.subarray(off, off + 4), data = Buffer.from(b.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = b.subarray(off + 4 + len);
      if (op === 8) return this.close();
      if (op === 9) { this.frame(10, data); continue; }
      if (op === 10) { this.alive = true; continue; }
      if (op <= 2) {
        this.frags.push(data); this.fragLen += data.length;
        if (this.fragLen > MAX_WS_MSG) return this.close();
        if (fin) { const msg = Buffer.concat(this.frags).toString('utf8'); this.frags = []; this.fragLen = 0; this.emit('message', msg); }
      }
    }
  }
  frame(op, payload) {
    if (this.sock.destroyed) return;
    const n = payload.length; let h;
    if (n < 126) h = Buffer.from([0x80 | op, n]);
    else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeUInt32BE(Math.floor(n / 2 ** 32), 2); h.writeUInt32BE(n >>> 0, 6); }
    this.sock.write(Buffer.concat([h, payload]));
  }
  send(s) { this.frame(1, Buffer.from(s, 'utf8')); }
  close() { if (this.closed) return; this.closed = true; try { this.frame(8, Buffer.alloc(0)); } catch {} this.sock.end(); setTimeout(() => this.sock.destroy(), 1000); }
}

function onUpgrade(req, sock) {
  const url = new URL(req.url, 'http://x'), user = userFromReq(req), id = url.searchParams.get('d');
  const origin = req.headers.origin, host = req.headers.host;
  const bad = c => { sock.write(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`); sock.destroy(); };
  if (url.pathname !== '/ws' || !req.headers['sec-websocket-key']) return bad('400 Bad Request');
  let oh = null; try { oh = new URL(origin).host; } catch { }
  if (!oh || !host || oh !== host) return bad('403 Forbidden');
  if (!user) return bad('401 Unauthorized');
  if (mfaRequired(user) && !mfaOn(user) && (sessions[sessKeyOf(req)] || {}).how !== 'oidc') return bad('403 Forbidden');
  if (!validId(id)) return bad('404 Not Found');
  const room = openRoom(id); if (!room) return bad('404 Not Found');
  const right = rightOn(user, room.meta);
  if (rank(right) < 1) { if (!room.clients.size) loaded.delete(id); return bad('403 Forbidden'); }
  const acc = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
  const ws = new WS(sock), cid = uid(6);
  const client = { cid, ws, user, right, cur: null, sel: [], page: null, drag: null, sk: sessKeyOf(req) };
  const peerInfo = c => ({ cid: c.cid, uid: c.user.id, name: c.user.name, color: c.user.color, cur: c.cur, sel: c.sel, page: c.page, view: c.view, drag: c.drag || null });
  const others = (msg) => { const s = JSON.stringify(msg); for (const c of room.clients.values()) if (c !== client) c.ws.send(s); };
  room.clients.set(cid, client); writeStats();
  ws.send(JSON.stringify({ t: 'init', cid, right, following: isFollower(room.meta, user.id), doc: room.doc, seq: room.seq, you: publicUser(user), peers: [...room.clients.values()].filter(c => c !== client).map(peerInfo) }));
  others({ t: 'join', peer: peerInfo(client) });
  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (!users.includes(user) || !sessions[client.sk]) return ws.close(); /* compte supprimé ou session fermée à distance */
    if (msg.t === 'ops' && Array.isArray(msg.ops)) {
      if (msg.ops.length > 5000) return ws.send(JSON.stringify({ t: 'denied', id: msg.id, msg: 'Modification trop volumineuse' }));
      // Lecture seule : seuls les commentaires sont autorisés (créer, répondre, résoudre, supprimer les siens)
      if (rank(client.right) < 2 && !msg.ops.every(op => commentOpAllowed(room.doc, op, user)))
        return ws.send(JSON.stringify({ t: 'denied', id: msg.id, msg: 'Lecture seule : seuls les commentaires sont autorisés' }));
      const nev = notifEvents(room, msg.ops);
      applyOps(room.doc, msg.ops);
      room.seq++; room.meta.updated = Date.now(); room.meta.updatedBy = user.id; persist(room);
      room.snapDirty = true; (room.eds ||= new Set()).add(user.id); /* auteurs depuis la dernière version */
      if (room.lastSnap === undefined) { const i = verIndex(room.id); room.lastSnap = i.length ? i[0].t : 0; }
      if (Date.now() - room.lastSnap > SNAP_MS) snapshot(room, '', user);
      const s = JSON.stringify({ t: 'ops', from: cid, id: msg.id, ops: msg.ops, seq: room.seq, by: user.name });
      for (const c of room.clients.values()) c.ws.send(s);
      try { handleNotifs(room, user, nev); } catch (e) { console.error('notifications', e); }
    } else if (msg.t === 'presence') {
      client.cur = Array.isArray(msg.cur) ? msg.cur.slice(0, 2).map(Number) : null;
      client.sel = Array.isArray(msg.sel) ? msg.sel.slice(0, 200).map(String) : [];
      client.page = typeof msg.page === 'string' ? msg.page : null;
      client.view = Array.isArray(msg.view) ? msg.view.slice(0, 3).map(Number) : null;
      // Déplacement en cours (décalage en cases) : aperçu en direct chez les autres, réservé aux éditeurs
      const dg = Array.isArray(msg.drag) && msg.drag.length === 2 ? msg.drag.map(Number) : null;
      client.drag = dg && rank(client.right) >= 2 && dg.every(Number.isFinite) ? dg.map(v => Math.max(-10000, Math.min(10000, Math.round(v)))) : null;
      others({ t: 'presence', ...peerInfo(client) });
    }
  });
  ws.on('close', () => {
    if (!room.clients.delete(cid)) return;
    writeStats();
    others({ t: 'leave', cid });
    if (!room.clients.size && !room.gone) { if (room.snapDirty && Date.now() - (room.lastSnap || 0) > SNAP_MS) snapshot(room, '', null); /* au plus une version automatique toutes les 10 minutes, même si l'on ouvre et ferme souvent */ persist(room, true); loaded.delete(room.id); }
  });
}
setInterval(() => { for (const room of loaded.values()) for (const c of room.clients.values()) { if (!c.ws.alive) { c.ws.sock.destroy(); continue; } c.ws.alive = false; c.ws.frame(9, Buffer.alloc(0)); } }, 30e3).unref();

/* ---------- ligne de commande ---------- */
function ask(q, hidden) {
  return new Promise(ok => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = s => { if (s.includes(q)) process.stdout.write(s); };
    rl.question(q, a => { rl.close(); if (hidden) process.stdout.write('\n'); ok(a.trim()); });
  });
}
async function cli(args) {
  const [cmd, login] = args;
  if (cmd === 'users') { users.forEach(u => console.log(`${accRole(u).padEnd(7)} ${u.username.padEnd(20)} ${u.name}`)); return; }
  if (cmd === 'adduser') {
    if (!login) return console.log('Usage : node server/server.js adduser <identifiant|login> [--admin]');
    const name = await ask('Nom affiché / Display name : ') || login, pw = await ask('Mot de passe / Password (12+) : ', true);
    try { createUser({ username: login, name, password: pw, role: args.includes('--admin') ? 'admin' : args.includes('--viewer') ? 'viewer' : 'member' }); console.log('✓ Compte créé / Account created : ' + login); } catch (e) { console.log('✗ ' + e.message); process.exitCode = 1; }
    return;
  }
  if (cmd === 'passwd') {
    const u = users.find(x => x.username === login); if (!u) return console.log('✗ Compte introuvable / Account not found');
    const pw = await ask('Nouveau mot de passe / New password : ', true); if (!validPw(pw)) return console.log('✗ 12 caractères minimum / 12 characters minimum');
    Object.assign(u, hashPw(pw)); saveUsers(); for (const k in sessions) if (sessions[k].uid === u.id) delete sessions[k]; writeJSON(SESS_F, sessions); console.log('✓ Mot de passe modifié (sessions fermées) / Password changed (sessions closed)'); return;
  }
  console.log('Commandes / Commands : adduser <login> [--admin] | passwd <login> | users');
}

function openBrowser(u) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', u]] : process.platform === 'darwin' ? ['open', [u]] : ['xdg-open', [u]];
  try { require('child_process').spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref(); } catch { }
}
if (process.argv[2]) cli(process.argv.slice(2));
else {
  if (process.env.ISOMESH_BACKGROUND === '1') process.on('SIGHUP', () => { }); // lancé en arrière-plan : fermer le terminal ne l'arrête pas
  process.on('uncaughtException', e => console.error('Erreur inattendue (le serveur continue) / Unexpected error (server keeps running) :', e && e.stack || e));
  const handler = (req, res) => handle(req, res).catch(e => { if (!res.headersSent) send(res, e.code || 500, { error: e.code ? e.message : 'Erreur serveur' }); if (!e.code) console.error(e); });
  const server = TLS ? https.createServer({ cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) }, handler) : http.createServer(handler);
  server.on('upgrade', onUpgrade);
  setInterval(() => writeStats(true), 30e3).unref();
  server.listen(PORT, HOST, () => {
    writeStats(true);
    let nets = []; try { nets = Object.values(require('os').networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address); } catch { /* interfaces illisibles (bac à sable systemd) */ }
    console.log(`\n  Isomesh — serveur de collaboration / collaboration server`);
    console.log(`  ${TLS ? 'https' : 'http'}://localhost:${PORT}` + nets.map(a => `\n  ${TLS ? 'https' : 'http'}://${a}:${PORT}`).join(''));
    console.log(`  Données / Data : ${DATA}`);
    const base = (process.env.PUBLIC_URL || `${TLS ? 'https' : 'http'}://localhost:${PORT}`).replace(/\/$/, '');
    if (!users.length) {
      const link = `${base}/#setup=${SETUP_CODE}`;
      console.log(`\n  ➜ Première installation : ouvrez ce lien pour créer le compte administrateur\n    First install: open this link to create the administrator account\n\n      ${link}\n\n    (ou ouvrez l'adresse ci-dessus et saisissez le code / or open the address above and enter the code ${SETUP_CODE})`);
      try { fs.writeFileSync(path.join(DATA, 'code-installation.txt'), `Code d'installation Isomesh : ${SETUP_CODE}\nLien direct / Direct link : ${link}\n`, { mode: 0o600 }); } catch { }
      if (process.env.OPEN_BROWSER === '1') openBrowser(link);
    } else if (process.env.OPEN_BROWSER === '1') openBrowser(base);
    console.log('');
  });
  const stop = () => { for (const room of loaded.values()) persist(room, true); writeJSON(SESS_F, sessions); writeJSON(NOTIF_F, NOTIFS); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
