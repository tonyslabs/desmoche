#!/bin/bash
# Compila la versión web (en la TUF, donde están las dependencias) y la deja lista para desplegar en dist/.
set -euo pipefail
cd "$(dirname "$0")/.."
export CI=1 EXPO_NO_TELEMETRY=1
unset EXPO_PUBLIC_API_URL   # en web el API es el mismo origen
rm -rf dist
npx expo export --platform web --output-dir dist
node scripts/patch-index.mjs

# iconos e instalación como app (PWA)
SRC=assets/icon.png
convert "$SRC" -resize 192x192 dist/icon-192.png
convert "$SRC" -resize 512x512 dist/icon-512.png
convert "$SRC" -resize 180x180 dist/apple-touch-icon.png
cat > dist/manifest.webmanifest <<'JSON'
{
  "name": "Desmoche",
  "short_name": "Desmoche",
  "description": "El juego de cartas nicaragüense, en línea con tus amigos.",
  "lang": "es",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "orientation": "any",
  "background_color": "#0F3D2E",
  "theme_color": "#0F3D2E",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
JSON
echo "web listo en dist/ ($(du -sh dist | cut -f1))"
