# Publicar una versión de Desmoche

Todo sale de este repo. Los instaladores pesan (~580 MB) y **no van a git**: viven en `release/` (ignorado) y en el homelab.

## 1. Subir la versión
Súbela en `app/app.json` (`version` y `android.versionCode`, que siempre debe aumentar) y en `desktop/package.json`.

## 2. Android (APK firmado)
```
DESMOCHE_KS_PASS=… scripts/build-apk.sh      # compila apuntando a https://desmoche.drskxll.io y firma
```
La llave `~/.config/desmoche/desmoche-release.keystore` (alias `desmoche`) vive FUERA del repo. **No la pierdas ni la regeneres**: si cambia, Android no actualiza la app ya instalada. Respáldala.

## 3. Escritorio (Windows y Linux)
```
cd desktop && npm install && npx electron-builder --linux --win --x64
```
La app es una ventana que carga el juego en línea (`DESMOCHE_URL` para otra dirección), así que se actualiza sola con cada despliegue del juego; solo hay que regenerar los instaladores si cambia `desktop/`. Windows sale como `.exe` de un solo archivo (portable) y `.zip`; un instalador con asistente (NSIS) necesita `wine` en la máquina de compilación.

## 4. Reunir y publicar
```
scripts/make-release.sh          # copia todo a release/downloads/ y genera latest.json (tamaños y sha256)
deploy/deploy-landing.sh         # sube landing/ + descargas y levanta el contenedor desmoche-landing (tailnet :8099)
```
El juego se despliega aparte con `deploy/deploy.sh`.

## Dónde corre
- Juego: `desmoche-web` (nginx) + `desmoche-api`; el túnel apunta a `http://desmoche-web:80`.
- Landing de descargas (https://desmochenic.drskxll.io): `desmoche-landing` (nginx), puerto 8099 en la tailnet; el túnel apunta a `http://desmoche-landing:80`.
