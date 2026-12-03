#!/usr/bin/env bash
# Isomesh sous macOS et Linux : le serveur tourne en arrière-plan, fermer le terminal ne l'arrête pas.
#   isomesh           ouvre Isomesh (le démarre en arrière-plan si besoin)
#   isomesh stop      arrête le serveur
#   isomesh status    indique s'il tourne
#   isomesh logs      affiche le journal en direct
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
    sed -n '3,8p' "$0" | sed 's/^# \{0,1\}//' ;;
esac
