#!/usr/bin/env bash
# Isomesh — installation en une ligne (macOS et Linux)
#   curl -fsSL https://raw.githubusercontent.com/RacineDeA/isomesh/main/installation/install.sh | bash
# Télécharge Isomesh dans ~/isomesh, installe Node.js si besoin, crée la commande « isomesh » et lance l'app.
set -euo pipefail
REPO="${ISOMESH_REPO:-RacineDeA/isomesh}"; DIR="${ISOMESH_DIR:-$HOME/isomesh}"
c(){ printf "\033[%sm%s\033[0m" "$1" "$2"; }
cat <<'ART'

        ◆
      ◆   ◆      ___                               _
    ◆   ◆   ◆   |_ _|___  ___  _ __ ___   ___  ___| |__
      ◆   ◆      | |/ __|/ _ \| '_ ` _ \ / _ \/ __| '_ \
        ◆        | |\__ \ (_) | | | | | |  __/\__ \ | | |
                |___|___/\___/|_| |_| |_|\___||___/_| |_|

   Schémas d'infrastructure isométriques · collaboratifs · auto-hébergés
ART
step(){ echo; c "1;36" "▸ $1"; echo; }
ok(){ c "32" "  ✓ $1"; echo; }

step "Node.js"
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  if command -v brew >/dev/null 2>&1; then brew install node
  elif command -v apt-get >/dev/null 2>&1; then sudo apt-get update -qq && sudo apt-get install -y nodejs
  elif command -v dnf >/dev/null 2>&1; then sudo dnf install -y nodejs
  elif command -v pacman >/dev/null 2>&1; then sudo pacman -S --noconfirm nodejs
  elif command -v docker >/dev/null 2>&1; then
    echo "  Node.js absent, mais Docker est là : lancement du conteneur."
    docker run -d --name isomesh --restart unless-stopped -p 8080:8080 -v isomesh-data:/data "ghcr.io/$(echo "$REPO" | tr '[:upper:]' '[:lower:]'):latest"
    sleep 3; docker logs isomesh 2>&1 | grep -A2 "Première installation" || true; exit 0
  else echo "  Installez Node.js 18 ou plus récent depuis https://nodejs.org puis relancez cette commande."; exit 1; fi
fi
ok "Node.js $(node -v)"

# Mise à jour : copie de sécurité des comptes et schémas avant de toucher aux fichiers (5 dernières gardées)
if [ -d "$DIR/server/data" ] && ls "$DIR/server/data"/*.json >/dev/null 2>&1; then
  step "Sauvegarde de vos données"
  mkdir -p "$DIR/sauvegardes"; B="$DIR/sauvegardes/avant-maj-$(date +%Y%m%d-%H%M%S).tar.gz"
  if tar -czf "$B" -C "$DIR/server" --exclude='*.log' --exclude='*.pid' --exclude='*.tmp' data 2>/dev/null; then
    ok "Copie de sécurité : $B"
    ls -1t "$DIR/sauvegardes"/avant-maj-*.tar.gz 2>/dev/null | tail -n +6 | while read -r old; do rm -f "$old"; done
  else echo "  Copie de sécurité impossible, vos données restent en place."; fi
fi

step "Téléchargement dans $DIR"
mkdir -p "$DIR"
# 1) Mise à jour différentielle : on compare chaque fichier avec GitHub et on ne télécharge que ce qui a changé
if node - "$REPO" "$DIR" <<'JS'
const [repo, dir] = process.argv.slice(2), fs = require('fs'), path = require('path'), crypto = require('crypto');
const want = /^(app\/|server\/server\.js$|installation\/|bin\/|exemples\/|package\.json$|LICENSE$|README\.md$)/;
const api = u => fetch('https://api.github.com/repos/' + repo + u, { headers: { 'User-Agent': 'isomesh-installer', Accept: 'application/vnd.github+json' } })
  .then(r => { if (!r.ok) throw new Error('GitHub ' + r.status); return r.json(); });
// Empreinte calculée comme Git (« blob <taille>\0 » + contenu) : comparable à celle de GitHub
const gitSha = f => { const b = fs.readFileSync(f); return crypto.createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex'); };
(async () => {
  const c = await api('/commits/main'), t = await api('/git/trees/' + c.commit.tree.sha + '?recursive=1');
  const items = t.tree.filter(x => x.type === 'blob' && want.test(x.path));
  if (!items.length) throw new Error('liste vide');
  let n = 0;
  for (const it of items) {
    const out = path.join(dir, it.path);
    if (fs.existsSync(out) && gitSha(out) === it.sha) continue;
    // Adresse figée sur la version exacte (pas de cache de 5 minutes)
    const r = await fetch('https://raw.githubusercontent.com/' + repo + '/' + c.sha + '/' + it.path);
    if (!r.ok) throw new Error(it.path + ' : ' + r.status);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out + '.tmp', Buffer.from(await r.arrayBuffer())); fs.renameSync(out + '.tmp', out);
    if (/\.(sh|command)$/.test(it.path) || it.mode === '100755') fs.chmodSync(out, 0o755);
    console.log('  ↓ ' + it.path); n++;
  }
  console.log(n === items.length ? '  ' + n + ' fichiers téléchargés' : n ? '  ' + n + ' fichier(s) mis à jour, les ' + (items.length - n) + ' autres étaient déjà à jour' : '  Déjà à jour : rien à télécharger');
})().catch(e => { console.log('  Comparaison avec GitHub impossible (' + e.message + '), téléchargement complet…'); process.exit(1); });
JS
then :
elif ! curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/main" | tar -xz -C "$DIR" --strip-components=1 --exclude='server/data' --exclude='*/docs' 2>/dev/null; then
  # Archive inaccessible (réseau ou DNS filtrant) : fichiers essentiels un par un, par la même adresse que ce script
  echo "  Archive inaccessible, téléchargement fichier par fichier…"
  for f in app/index.html app/404.html server/server.js package.json installation/Isomesh.command installation/isomesh.sh installation/icones/isomesh.png installation/icones/isomesh-stop.png installation/icones/isomesh.icns installation/icones/isomesh-stop.icns bin/isomesh.js LICENSE README.md; do
    mkdir -p "$DIR/$(dirname "$f")"
    curl -fsSL "https://raw.githubusercontent.com/$REPO/main/$f" -o "$DIR/$f"
  done
  chmod +x "$DIR/installation/Isomesh.command" "$DIR/installation/isomesh.sh" 2>/dev/null || true
fi
ok "Fichiers à jour (vos comptes et schémas, dans $DIR/server/data, sont conservés)"

step "Commande « isomesh »"
chmod +x "$DIR/installation/isomesh.sh" "$DIR/installation/Isomesh.command" 2>/dev/null || true
BIN="$HOME/.local/bin"; mkdir -p "$BIN"
printf '#!/usr/bin/env bash\nexec bash "%s/installation/isomesh.sh" "$@"\n' "$DIR" > "$BIN/isomesh"; chmod +x "$BIN/isomesh"
case ":$PATH:" in *":$BIN:"*) ok "Commande « isomesh » prête (isomesh stop pour l'arrêter)" ;; *) ok "Lancez l'app avec : $BIN/isomesh  (ajoutez $BIN à votre PATH pour taper simplement « isomesh »)";; esac

step "Icônes"
bash "$DIR/installation/isomesh.sh" raccourcis | sed 's/^/  ✓ /' || true

step "Lancement"
bash "$DIR/installation/isomesh.sh" stop >/dev/null 2>&1 || true   # ancienne instance : on repart sur les fichiers à jour
bash "$DIR/installation/isomesh.sh" start
