#!/bin/bash
# Despliega Desmoche en el homelab desde la TUF.  Uso: deploy/deploy.sh [--sin-web]
# 1) compila la web aquí (las dependencias de Node viven en la TUF)  2) sube código y web  3) reconstruye el API y reinicia.
# El .env de producción vive SOLO en el homelab (~/docker/apps/desmoche/.env) y este script no lo toca.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=hl; DEST='docker/apps/desmoche'
SSH="ssh -o ControlPath=none"

[ "${1:-}" = "--sin-web" ] || ./app/scripts/build-web.sh
$SSH $HOST "mkdir -p $DEST/backend $DEST/web $DEST/nginx"
rsync -a --delete -e "$SSH" --exclude '.venv' --exclude '__pycache__' --exclude '.env' --exclude 'tests' --exclude '*.db' --exclude '.pytest_cache' backend/ $HOST:$DEST/backend/
rsync -a --delete -e "$SSH" app/dist/ $HOST:$DEST/web/
rsync -a -e "$SSH" deploy/nginx/ $HOST:$DEST/nginx/
rsync -a -e "$SSH" deploy/docker-compose.yml $HOST:$DEST/docker-compose.yml
$SSH $HOST "cd $DEST && test -f .env || { echo 'FALTA ~/$DEST/.env'; exit 1; }; docker compose up -d --build && docker compose ps"
