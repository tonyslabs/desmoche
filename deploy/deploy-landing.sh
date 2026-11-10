#!/bin/bash
# Publica la landing de descargas en el homelab (misma carpeta/compose que el juego).
# Uso: deploy/deploy-landing.sh [--sin-descargas]
#   - sube landing/ (HTML/CSS/JS/imágenes) y la configuración de nginx
#   - sube release/downloads/ (instaladores + latest.json; fuera de git) salvo con --sin-descargas
#   - levanta el contenedor desmoche-landing y prueba la página por el puerto de la tailnet (8099)
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=hl; DEST='docker/apps/desmoche'
SSH="ssh -o ControlPath=none"

[ -f landing/index.html ] || { echo "falta landing/index.html"; exit 1; }
$SSH $HOST "mkdir -p $DEST/landing $DEST/downloads"
rsync -a --delete -e "$SSH" landing/ $HOST:$DEST/landing/
rsync -a -e "$SSH" deploy/landing.conf $HOST:$DEST/landing.conf
rsync -a -e "$SSH" deploy/nginx/security.conf $HOST:$DEST/nginx/security.conf
rsync -a -e "$SSH" deploy/docker-compose.yml $HOST:$DEST/docker-compose.yml
if [ "${1:-}" != "--sin-descargas" ]; then
  [ -d release/downloads ] || { echo "falta release/downloads (corre scripts/make-release.sh)"; exit 1; }
  rsync -a --checksum --partial --info=progress2 -e "$SSH" release/downloads/ $HOST:$DEST/downloads/
fi
# la config de nginx se monta como archivo suelto: hay que reiniciar el contenedor para que vea cambios
$SSH $HOST "cd $DEST && docker compose up -d desmoche-landing && docker restart desmoche-landing >/dev/null && docker compose ps desmoche-landing"
sleep 3
echo "--- prueba de humo (tailnet :8099)"
curl -s -m 8 -o /dev/null -w "landing %{http_code} %{content_type}\n" http://${TAILNET_IP:-127.0.0.1}:8099/
curl -s -m 8 -o /dev/null -w "latest.json %{http_code} %{content_type}\n" http://${TAILNET_IP:-127.0.0.1}:8099/downloads/latest.json
