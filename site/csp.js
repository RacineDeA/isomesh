#!/usr/bin/env node
/* Ajoute une politique de sécurité des contenus (CSP) dans une page HTML statique, en <meta> juste après <head>.
   GitHub Pages ne permet pas d'envoyer d'en-têtes HTTP : la balise <meta> est le seul moyen d'en avoir une.
   Comme le serveur Isomesh (pageCSP dans server/server.js), seuls les scripts intégrés dont l'empreinte SHA-256
   est connue peuvent s'exécuter : un script ou un attribut onclick injecté (par un schéma importé, par exemple) est bloqué.
   Usage : node site/csp.js <fichier.html> <app|site>
   Limite d'une CSP en <meta> : frame-ancestors y est ignoré par les navigateurs. */
'use strict';
const fs = require('fs'), crypto = require('crypto');
const [file, kind] = process.argv.slice(2);
if (!file || !['app', 'site'].includes(kind)) { console.error('Usage : node site/csp.js <fichier.html> <app|site>'); process.exit(2); }
let html = fs.readFileSync(file, 'utf8');
if (/http-equiv=["']?Content-Security-Policy/i.test(html)) { console.error(file + ' a déjà une CSP'); process.exit(1); }
const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`).join(' ') || "'none'";
const csp = kind === 'app'
  ? `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src ${hashes}; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'`
  : `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src ${hashes}; object-src 'none'; base-uri 'none'; form-action 'none'`;
const i = html.search(/<head[^>]*>/i);
if (i < 0) { console.error(file + ' : <head> introuvable'); process.exit(1); }
const end = html.indexOf('>', i) + 1;
html = html.slice(0, end) + `\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="same-origin">` + html.slice(end);
fs.writeFileSync(file, html);
console.log(`CSP ajoutée à ${file} (${hashes.split(' ').length} script(s) autorisé(s))`);
