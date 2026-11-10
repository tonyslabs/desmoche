#!/bin/bash
# Despliega Desmoche en el homelab desde la TUF.  Uso: deploy/deploy.sh [--sin-web] [--force]
# 1) compila la web aquí (las dependencias de Node viven en la TUF)  2) sube código y web  3) reconstruye el API y reinicia.
# El .env de producción vive SOLO en el homelab (~/docker/apps/desmoche/.env) y este script no lo toca.
set -euo pipefail
cd "$(dirname "$0")/.."
HOST=hl; DEST='docker/apps/desmoche'
SSH="ssh -o ControlPath=none"

SIN_WEB=0; FORCE=0
for a in "$@"; do case "$a" in --sin-web) SIN_WEB=1;; --force) FORCE=1;; esac; done

# Las salas y partidas viven en la memoria del API: reiniciar corta las partidas en curso. Se avisa antes.
ROOMS=$(curl -s -m 5 http://${TAILNET_IP:-127.0.0.1}:8097/health | python3 -c 'import sys,json; print(json.load(sys.stdin).get("rooms",0))' 2>/dev/null || echo 0)
if [ "$ROOMS" != "0" ] && [ "$FORCE" != "1" ]; then
  echo "HAY $ROOMS SALA(S) ACTIVA(S): desplegar ahora corta sus partidas. Avisa a los jugadores y usa --force para continuar."; exit 2
fi

[ "$SIN_WEB" = "1" ] || ./app/scripts/build-web.sh
$SSH $HOST "mkdir -p $DEST/backend $DEST/web $DEST/nginx"
rsync -a --delete -e "$SSH" --exclude '.venv' --exclude '__pycache__' --exclude '.env' --exclude 'tests' --exclude '*.db' --exclude '.pytest_cache' backend/ $HOST:$DEST/backend/
rsync -a --delete -e "$SSH" app/dist/ $HOST:$DEST/web/
rsync -a -e "$SSH" deploy/nginx/ $HOST:$DEST/nginx/
rsync -a -e "$SSH" deploy/docker-compose.yml $HOST:$DEST/docker-compose.yml
$SSH $HOST "cd $DEST && test -f .env || { echo 'FALTA ~/$DEST/.env'; exit 1; }; docker compose up -d --build && docker compose ps"

# Prueba de humo A TRAVÉS del nginx (por donde entran los usuarios, no directo al API): las rutas del API no deben caer en la página web.
# Si agregas rutas nuevas al API, súmalas al regex de deploy/nginx/default.conf; el archivo se monta suelto, así que cambiarlo exige `docker restart desmoche-web`.
sleep 6
for p in games ranking me/profile friends feed; do
  ct=$(curl -s -m 8 -o /dev/null -w '%{content_type}' "http://${TAILNET_IP:-127.0.0.1}:8098/$p")
  case "$ct" in application/json*) ;; *) echo "ALERTA: /$p responde '$ct' (no JSON): ¿falta la ruta en el nginx?";; esac
done
echo "prueba de humo del nginx terminada"
