#!/bin/bash
# Reúne los instaladores en release/downloads/ y genera latest.json (versión, fecha, tamaño y sha256 de cada archivo).
# Prerrequisitos: el APK firmado ya está en release/downloads/ (scripts/build-apk.sh) y los instaladores de escritorio
# en desktop/dist/ (cd desktop && npx electron-builder --linux --win --x64).
set -euo pipefail
cd "$(dirname "$0")/.."
VER=$(python3 -c "import json;print(json.load(open('desktop/package.json'))['version'])")
OUT=release/downloads; mkdir -p "$OUT"
for f in "Desmoche-$VER-windows-x64.exe" "Desmoche-$VER-windows-x64.zip" "Desmoche-$VER-linux-x64.AppImage" "Desmoche-$VER-linux-x64.tar.gz"; do
  [ -f "desktop/dist/$f" ] || { echo "falta desktop/dist/$f"; exit 1; }
  cp -fp "desktop/dist/$f" "$OUT/$f"
done
[ -f "$OUT/Desmoche-$VER.apk" ] || { echo "falta $OUT/Desmoche-$VER.apk (corre scripts/build-apk.sh)"; exit 1; }
python3 - "$OUT" "$VER" <<'PY'
import hashlib, json, os, sys, datetime
out, ver = sys.argv[1], sys.argv[2]
files = {}
for name in sorted(os.listdir(out)):
    if not name.startswith(f"Desmoche-{ver}"):
        continue
    p = os.path.join(out, name); h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    files[name] = {"size": os.path.getsize(p), "sha256": h.hexdigest()}
json.dump({"version": ver, "date": datetime.date.today().isoformat(), "files": files}, open(os.path.join(out, "latest.json"), "w"), indent=2)
print(json.dumps({k: v["size"] for k, v in files.items()}, indent=2))
PY
