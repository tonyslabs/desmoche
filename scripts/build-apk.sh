#!/bin/bash
# Compila y firma el APK de Android apuntando al servidor de producción.
# Requiere: Java 21, Android SDK en /opt/android-sdk y la llave ~/.config/desmoche/desmoche-release.keystore (alias desmoche).
# En CI la llave llega en DESMOCHE_KS_FILE. La contraseña de la llave NO vive en el repo: pásala por la variable DESMOCHE_KS_PASS.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DESMOCHE_KS_PASS:?define DESMOCHE_KS_PASS (contraseña de la llave de firma)}"
export JAVA_HOME="${JAVA_HOME:-$(dirname "$(dirname "$(readlink -f "$(which java)")")")}" ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}" ANDROID_SDK_ROOT="${ANDROID_HOME:-/opt/android-sdk}"
API="${DESMOCHE_API_URL:-https://desmoche.drskxll.io}"
VER=$(python3 -c "import json;print(json.load(open('app/app.json'))['expo']['version'])")
# la carpeta android/ se genera una vez y no relee app.json: se sincroniza versionCode (Android solo actualiza si sube) y versionName
VC=$(python3 -c "import json;print(json.load(open('app/app.json'))['expo']['android']['versionCode'])")
sed -i "s/versionCode [0-9]\+/versionCode $VC/; s/versionName \"[^\"]*\"/versionName \"$VER\"/" app/android/app/build.gradle
( cd app/android && EXPO_PUBLIC_API_URL="$API" NODE_ENV=production ./gradlew assembleRelease --console=plain )
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
mkdir -p release/downloads; TMP=$(mktemp --suffix=.apk)
"$BT/zipalign" -f -p 4 app/android/app/build/outputs/apk/release/app-release.apk "$TMP"
export PW="$DESMOCHE_KS_PASS"
"$BT/apksigner" sign --v4-signing-enabled false --ks "${DESMOCHE_KS_FILE:-$HOME/.config/desmoche/desmoche-release.keystore}" --ks-key-alias desmoche --ks-pass env:PW --key-pass env:PW --out "release/downloads/Desmoche-$VER.apk" "$TMP"
"$BT/apksigner" verify --verbose "release/downloads/Desmoche-$VER.apk" | head -3; rm -f "$TMP"
