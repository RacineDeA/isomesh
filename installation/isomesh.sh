#!/usr/bin/env bash
# Isomesh sous macOS et Linux : le serveur tourne en arrière-plan, fermer le terminal ne l'arrête pas.
#   isomesh           ouvre Isomesh (le démarre en arrière-plan si besoin)
#   isomesh stop      arrête le serveur
#   isomesh status    indique s'il tourne
#   isomesh logs      affiche le journal en direct
#   isomesh update    installe la dernière version (comptes et schémas conservés, copie de sécurité avant)
#   isomesh raccourcis  crée les icônes Isomesh (apps macOS, menu des applications Linux)
#   isomesh adduser <login> [--admin|--viewer] | passwd <login> | users   gestion des comptes
set -u
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER="$DIR/server/server.js"
DATA="${ISOMESH_DATA:-$DIR/server/data}"
PIDF="$DATA/isomesh.pid"
LOG="$DATA/isomesh.log"
PORT="${PORT:-8080}"
URL="http://localhost:$PORT"

running() {
  if command -v curl >/dev/null 2>&1; then curl -fsS -m 2 "$URL/healthz" >/dev/null 2>&1
  else node -e 'fetch(process.argv[1]).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' "$URL/healthz" 2>/dev/null; fi
}
open_url() {
  if command -v open >/dev/null 2>&1; then open "$1"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 &
  fi
}
server_pid() {
  [ -f "$PIDF" ] || return 1
  local p; p="$(cat "$PIDF" 2>/dev/null)"
  [ -n "$p" ] && kill -0 "$p" 2>/dev/null && ps -p "$p" -o command= 2>/dev/null | grep -q "server/server.js" && echo "$p"
}

case "${1:-start}" in
  stop)
    if p="$(server_pid)"; then kill "$p"; rm -f "$PIDF"; echo "Isomesh est arrêté. Vos schémas sont enregistrés."
    else echo "Isomesh n'était pas lancé."; fi ;;
  status)
    if running; then echo "Isomesh tourne : $URL"; else echo "Isomesh est arrêté."; fi ;;
  logs)
    touch "$LOG"; exec tail -n 50 -f "$LOG" ;;
  adduser|passwd|users)
    exec node "$SERVER" "$@" ;;
  update|mise-a-jour)
    REPO="${ISOMESH_REPO:-RacineDeA/isomesh}"
    curl -fsSL "https://raw.githubusercontent.com/$REPO/main/installation/install.sh" | ISOMESH_DIR="$DIR" ISOMESH_REPO="$REPO" bash ;;
  raccourcis)
    ICONS="$DIR/installation/icones"; ME="$DIR/installation/isomesh.sh"
    NODE_DIR="$(dirname "$(command -v node 2>/dev/null || echo /usr/local/bin/node)")"
    if [ "$(uname)" = Darwin ]; then
      # Vraies apps macOS (Launchpad, Spotlight, Dock) avec l'icône Isomesh
      mkapp() { # nom, action, icône
        local app="$HOME/Applications/$1.app"
        rm -rf "$app"; mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
        cp "$ICONS/$3.icns" "$app/Contents/Resources/$3.icns"
        cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>$1</string>
  <key>CFBundleDisplayName</key><string>$1</string>
  <key>CFBundleIdentifier</key><string>io.isomesh.$2</string>
  <key>CFBundleExecutable</key><string>isomesh</string>
  <key>CFBundleIconFile</key><string>$3</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSUIElement</key><true/>
</dict></plist>
PLIST
        cat > "$app/Contents/MacOS/isomesh" <<LAUNCH
#!/bin/bash
export PATH="$NODE_DIR:/opt/homebrew/bin:/usr/local/bin:\$PATH"
msg="\$(bash "$ME" $2 2>&1)" || osascript -e "display alert \"Isomesh\" message \"\$(echo "\$msg" | tail -n 5 | tr '"' "'")\" as critical"
[ "$2" = stop ] && osascript -e "display notification \"\$msg\" with title \"Isomesh\""
exit 0
LAUNCH
        chmod +x "$app/Contents/MacOS/isomesh"; touch "$app"
      }
      mkdir -p "$HOME/Applications"
      mkapp "Isomesh" start isomesh
      mkapp "Arrêter Isomesh" stop isomesh-stop
      echo "Apps « Isomesh » et « Arrêter Isomesh » créées dans $HOME/Applications (Launchpad, Spotlight ; glissez-les dans le Dock si vous voulez)."
    else
      # Menu des applications Linux (GNOME, KDE, XFCE…) avec l'icône Isomesh
      A="${XDG_DATA_HOME:-$HOME/.local/share}/applications"; mkdir -p "$A"
      cat > "$A/isomesh.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Isomesh
Comment=Schémas d'infrastructure isométriques
Exec=env PATH=$NODE_DIR:/usr/local/bin:/usr/bin:/bin bash "$ME" start
Icon=$ICONS/isomesh.png
Terminal=false
Categories=Graphics;
Actions=stop;

[Desktop Action stop]
Name=Arrêter Isomesh
Exec=bash "$ME" stop
Icon=$ICONS/isomesh-stop.png
DESK
      chmod +x "$A/isomesh.desktop"
      command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$A" >/dev/null 2>&1
      echo "Isomesh ajouté au menu des applications (clic droit sur l'icône › Arrêter Isomesh)."
    fi ;;
  start|open)
    if running; then echo "Isomesh tourne déjà : $URL"; open_url "$URL"; exit 0; fi
    command -v node >/dev/null 2>&1 || { echo "Node.js est introuvable : installez la version LTS depuis https://nodejs.org"; exit 1; }
    mkdir -p "$DATA"
    # ISOMESH_BACKGROUND : le serveur ignore la fermeture du terminal (SIGHUP) ; setsid (Linux) le détache complètement
    if command -v setsid >/dev/null 2>&1; then
      OPEN_BROWSER=1 ISOMESH_BACKGROUND=1 setsid nohup node "$SERVER" >"$LOG" 2>&1 </dev/null &
    else
      OPEN_BROWSER=1 ISOMESH_BACKGROUND=1 nohup node "$SERVER" >"$LOG" 2>&1 </dev/null &
    fi
    echo $! > "$PIDF"
    for _ in $(seq 1 20); do running && break; sleep 0.5; done
    if running; then
      echo "Isomesh tourne en arrière-plan : $URL"
      grep -m1 -o 'http[^ ]*#setup=[A-F0-9]*' "$LOG" 2>/dev/null | sed 's/^/Première installation : /'
      echo "Vous pouvez fermer ce terminal. Pour l'arrêter : isomesh stop"
    else
      echo "Isomesh n'a pas pu démarrer. Dernières lignes du journal ($LOG) :"; tail -n 20 "$LOG"; exit 1
    fi ;;
  *)
    sed -n '3,10p' "$0" | sed 's/^# \{0,1\}//' ;;
esac
