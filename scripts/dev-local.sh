#!/bin/bash
# Entorno LOCAL de Desmoche para probar sin desplegar al VPS.
#   API  → http://<tailnet>:8010   (SQLite aislada en ~/.local/share/desmoche-dev/dev.db; NO toca la BD del homelab ni el puerto 8000 de divia-api)
#   Web  → http://<tailnet>:8081   (Expo web con recarga en vivo: cada cambio al código se ve al instante)
# Uso: scripts/dev-local.sh [start|stop|status|reset|logs]
#   reset = borra la BD local y la vuelve a llenar con los usuarios demo (ana, beto, carla, dani, eli, fran, gus · clave demo1234)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$HOME/.local/share/desmoche-dev"; mkdir -p "$DIR"
IP="${DESMOCHE_DEV_HOST:-$(tailscale ip -4 2>/dev/null | head -1)}"; IP="${IP:-127.0.0.1}"
API_PORT=8010; WEB_PORT=8081
DB="sqlite:///$DIR/dev.db"

api_env() {
  export DATABASE_URL="$DB" DESMOCHE_DEV=1 PUBLIC_API_URL="http://$IP:$API_PORT" \
    CORS_ORIGINS="[\"http://$IP:$WEB_PORT\",\"http://localhost:$WEB_PORT\",\"http://127.0.0.1:$WEB_PORT\"${DESMOCHE_DEV_CORS_EXTRA:+,\"$DESMOCHE_DEV_CORS_EXTRA\"}]"
}
alive() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }

start() {
  cd "$ROOT/backend" || exit 1
  api_env
  .venv/bin/alembic upgrade head >"$DIR/migrate.log" 2>&1 || { echo "falló la migración (ver $DIR/migrate.log)"; exit 1; }
  .venv/bin/python -m scripts.seed_dev >"$DIR/seed.log" 2>&1 || echo "aviso: el seed falló (ver $DIR/seed.log)"
  if alive "$DIR/api.pid"; then echo "API ya corriendo"; else
    nohup .venv/bin/uvicorn app.main:app --host "$IP" --port $API_PORT >"$DIR/api.log" 2>&1 & echo $! >"$DIR/api.pid"
  fi
  cd "$ROOT/app" || exit 1
  if alive "$DIR/web.pid"; then echo "Web ya corriendo"; else
    EXPO_PUBLIC_API_URL="http://$IP:$API_PORT" EXPO_NO_TELEMETRY=1 nohup npx expo start --web --port $WEB_PORT >"$DIR/web.log" 2>&1 </dev/null & echo $! >"$DIR/web.pid"
  fi
  sleep 2; status
}
stop() {
  for n in web api; do
    if alive "$DIR/$n.pid"; then kill "$(cat "$DIR/$n.pid")" 2>/dev/null; sleep 0.5; kill -9 "$(cat "$DIR/$n.pid")" 2>/dev/null; fi
    rm -f "$DIR/$n.pid"
  done
  # expo deja procesos hijos de node escuchando el puerto
  for p in $WEB_PORT $API_PORT; do pid=$(ss -ltnp 2>/dev/null | grep ":$p " | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2); [ -n "$pid" ] && kill "$pid" 2>/dev/null; done
  echo "detenido"
}
status() {
  echo "API  http://$IP:$API_PORT  $(curl -s -m 2 http://$IP:$API_PORT/health || echo '(sin respuesta)')"
  echo "Web  http://$IP:$WEB_PORT  $(curl -s -m 2 -o /dev/null -w '%{http_code}' http://$IP:$WEB_PORT/ || echo '(sin respuesta)')"
  echo "Logs: $DIR/{api,web}.log · usuarios demo: ana beto carla dani eli fran gus (clave demo1234)"
}
case "${1:-start}" in
  start) start;;
  stop) stop;;
  status) status;;
  reset) stop; rm -f "$DIR/dev.db"; start;;
  logs) tail -n 30 "$DIR/api.log" "$DIR/web.log";;
  *) echo "uso: $0 [start|stop|status|reset|logs]"; exit 1;;
esac
