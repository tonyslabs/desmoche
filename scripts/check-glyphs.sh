#!/bin/bash
# Falla si en el código de la app quedó un EMOJI real (se ve distinto en cada sistema y el juego no los usa).
# Los símbolos ♠ ♥ ♦ ♣ ☺ ◀ ▶ NO son emojis pero Android los pinta como tales: en texto deben pasar por txt() (src/glyphs.ts);
# en interfaz usa los íconos SVG de src/components/Icons.tsx.
cd "$(dirname "$0")/.."
python3 - <<'PY'
import os, sys
bad = []
for d, _, fs in os.walk('app/src'):
    for f in fs:
        if not f.endswith(('.ts', '.tsx')):
            continue
        p = os.path.join(d, f)
        for n, line in enumerate(open(p, encoding='utf8'), 1):
            for ch in line:
                o = ord(ch)
                if o >= 0x1F000 or o in (0x2B50, 0x26A1, 0x2764, 0x2705, 0x274C, 0x2728, 0x2753):
                    bad.append(f"{p}:{n}: U+{o:04X} {ch}")
if bad:
    print("Emojis en el código:\n" + "\n".join(bad)); sys.exit(1)
print("sin emojis")
PY
