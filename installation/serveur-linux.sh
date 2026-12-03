#!/bin/bash
# Isomesh — installation / mise à jour sur un serveur Debian ou Ubuntu, en HTTPS derrière Caddy.
#   Usage : sudo bash installation/serveur-linux.sh <sous-domaine.duckdns.org> [dossier-source]
#   - installe Node.js (dépôts Debian) si absent
#   - copie l'app dans /opt/isomesh, données dans /var/lib/isomesh (jamais écrasées)
#   - service systemd « isomesh » écoutant uniquement sur 127.0.0.1:8090
#   - ajoute le site HTTPS dans Caddy (certificat Let's Encrypt automatique)
# Relancer le script = mettre à jour l'app ; les comptes et schémas sont conservés.
set -euo pipefail
DOMAINE="${1:?Usage : sudo bash installation/serveur-linux.sh <sous-domaine.duckdns.org> [dossier-source]}"
SRC="${2:-$(dirname "$(readlink -f "$0")")/..}"
PORT=8090
APP=/opt/isomesh
DATA=/var/lib/isomesh
CADDY=/etc/caddy/Caddyfile

[ "$(id -u)" = 0 ] || { echo "Lancer avec sudo"; exit 1; }
[ -f "$SRC/app/index.html" ] && [ -f "$SRC/server/server.js" ] || { echo "Source introuvable : $SRC"; exit 1; }

# Anciennes installations sous un autre nom : on reprend leurs données (comptes, schémas, versions) puis on les retire
for OLD in isoefrei isoerei; do
  if [ -f "/etc/systemd/system/$OLD.service" ]; then
    echo "== Migration de l'ancienne installation « $OLD » vers « isomesh »"
    if [ -d "/var/lib/$OLD" ]; then
      install -d -m 700 /var/backups/isomesh
      B="/var/backups/isomesh/$OLD-avant-migration-$(date +%F-%H%M%S).tar.gz"
      tar -czf "$B" -C /var/lib "$OLD" && chmod 600 "$B" && echo "   sauvegarde : $B"
    fi
    systemctl disable --now "$OLD" 2>/dev/null || true
    rm -f "/etc/systemd/system/$OLD.service"; systemctl daemon-reload
    if [ -d "/var/lib/$OLD" ] && [ ! -e "$DATA" ]; then mv "/var/lib/$OLD" "$DATA"; fi
    rm -rf "/opt/$OLD"
    id "$OLD" >/dev/null 2>&1 && userdel "$OLD" 2>/dev/null || true
  fi
done

# Port libre ? (vérifié après l'arrêt des anciennes installations)
if ss -ltn | awk '{print $4}' | grep -q ":$PORT\$" && ! systemctl is-active --quiet isomesh; then echo "Le port $PORT est déjà utilisé"; exit 1; fi

echo "== Node.js"
command -v node >/dev/null || { apt-get update -qq; apt-get install -y nodejs; }
node -v

echo "== Utilisateur système et dossiers"
id isomesh >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin isomesh
install -d -o root -g root -m 755 "$APP" "$APP/app" "$APP/server"
rm -f "$APP/index.html" "$APP/404.html"  # ancienne organisation (fichiers à la racine)
install -d -o isomesh -g isomesh -m 750 "$DATA"
chown -R isomesh:isomesh "$DATA"
install -o root -g root -m 644 "$SRC/app/index.html" "$APP/app/index.html"
install -o root -g root -m 644 "$SRC/app/404.html" "$APP/app/404.html"
install -o root -g root -m 644 "$SRC/server/server.js" "$APP/server/server.js"
install -o root -g root -m 644 "$SRC/package.json" "$APP/package.json"

echo "== Service systemd"
cat > /etc/systemd/system/isomesh.service <<UNIT
[Unit]
Description=Isomesh — schémas isométriques collaboratifs
After=network.target

[Service]
Type=simple
User=isomesh
Group=isomesh
WorkingDirectory=$APP
ExecStart=/usr/bin/node $APP/server/server.js
Environment=PORT=$PORT HOST=127.0.0.1 ISOMESH_DATA=$DATA COOKIE_SECURE=1 TRUST_PROXY=1 NODE_ENV=production
Restart=on-failure
RestartSec=3
# Durcissement : l'app ne peut écrire que dans son dossier de données
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$DATA
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
RestrictNamespaces=true
LockPersonality=true
MemoryMax=512M

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable isomesh >/dev/null
systemctl restart isomesh
sleep 2
systemctl is-active --quiet isomesh || { journalctl -u isomesh -n 30 --no-pager; exit 1; }

echo "== Caddy ($DOMAINE)"
command -v caddy >/dev/null || { apt-get update -qq; apt-get install -y caddy; }
[ -f "$CADDY" ] || touch "$CADDY"
cp -n "$CADDY" "$CADDY.avant-isomesh" 2>/dev/null || true
if ! grep -q "^$DOMAINE {" "$CADDY"; then
  cat >> "$CADDY" <<CONF

# Isomesh — schémas isométriques collaboratifs (service isomesh, 127.0.0.1:$PORT)
$DOMAINE {
	encode gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		Referrer-Policy same-origin
		-Server
	}
	reverse_proxy 127.0.0.1:$PORT
}
CONF
fi
caddy validate --config "$CADDY" --adapter caddyfile >/dev/null
systemctl reload caddy

echo
echo "Isomesh est installé : https://$DOMAINE"
if [ ! -s "$DATA/users.json" ] || [ "$(cat "$DATA/users.json")" = "[]" ]; then
  echo "Première installation — code pour créer le compte administrateur :"
  journalctl -u isomesh -n 20 --no-pager | grep -o 'code [A-F0-9]*' | tail -1
fi
