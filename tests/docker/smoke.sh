#!/usr/bin/env bash
# Test de l'image Docker : construite puis lancée verrouillée comme dans docker-compose.yml.
# Vérifie la sonde de santé, la page d'accueil, l'absence de shell, le système de fichiers en lecture seule et /data inscriptible.
# Usage : bash tests/docker/smoke.sh   (IMAGE=nom:tag pour tester une image déjà construite)
set -euo pipefail
cd "$(dirname "$0")/../.."

IMAGE="${IMAGE:-isomesh:smoke}"
NAME="isomesh-smoke-$$"
VOL="isomesh-smoke-$$"
PORT="${PORT:-18080}"
fail() { echo "✗ $*"; docker logs "$NAME" 2>&1 | tail -20 || true; exit 1; }
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; docker volume rm "$VOL" >/dev/null 2>&1 || true; }
trap cleanup EXIT

if [ -z "${SKIP_BUILD:-}" ]; then echo "== Construction de $IMAGE"; docker build -q -t "$IMAGE" . >/dev/null; fi

echo "== Lancement verrouillé"
docker volume create "$VOL" >/dev/null
docker run -d --name "$NAME" -p "127.0.0.1:$PORT:8080" \
  --read-only --tmpfs /tmp:size=16m --cap-drop ALL --security-opt no-new-privileges --pids-limit 128 --memory 512m \
  -e PUBLIC_URL="http://localhost:$PORT" -v "$VOL:/data" "$IMAGE" >/dev/null

status=""
for _ in $(seq 1 45); do
  status="$(docker inspect -f '{{.State.Health.Status}}' "$NAME" 2>/dev/null || echo absent)"
  [ "$status" = healthy ] && break
  [ "$status" = unhealthy ] && break
  sleep 2
done
[ "$status" = healthy ] || fail "sonde de santé : $status"
echo "✓ sonde de santé : healthy"

code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")"
[ "$code" = 200 ] || fail "page d'accueil : HTTP $code"
echo "✓ page d'accueil : HTTP 200"
curl -s "http://127.0.0.1:$PORT/api/status" | grep -q '"setup":true' || fail "/api/status ne propose pas la première installation"
echo "✓ API : première installation proposée"

if docker exec "$NAME" sh -c true >/dev/null 2>&1 || docker exec "$NAME" /bin/sh -c true >/dev/null 2>&1; then fail "un shell est présent dans l'image"; fi
echo "✓ aucun shell dans l'image"

NODE=/nodejs/bin/node
docker exec "$NAME" "$NODE" -e "process.exit(process.getuid()===1000?0:1)" || fail "le processus ne tourne pas avec l'UID 1000"
echo "✓ processus non root (UID 1000)"
docker exec "$NAME" "$NODE" -e "try{require('fs').writeFileSync('/app/x','1');process.exit(1)}catch(e){process.exit(e.code==='EROFS'?0:1)}" || fail "/app est inscriptible"
echo "✓ /app en lecture seule"
docker exec "$NAME" "$NODE" -e "const fs=require('fs');fs.writeFileSync('/data/.sonde','1');fs.unlinkSync('/data/.sonde')" || fail "/data n'est pas inscriptible"
echo "✓ /data inscriptible"

echo "Image Docker : tous les contrôles passent"
