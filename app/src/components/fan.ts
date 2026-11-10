/** Abanico de n cartas como se sostienen en la mano: arco con el pivote abajo; la mano abre hacia arriba.
 *  opts.R = radio (px) y opts.spread = grados totales; sin opts se calcula uno compacto. */
export function fanLayout(n: number, cw: number, ch: number, opts?: { R?: number; spread?: number }) {
  const spread = opts?.spread ?? Math.min(64, 8 + n * 6);
  const R = opts?.R ?? ch * 1.9;
  const raw = Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    const phi = t * spread, rad = (phi * Math.PI) / 180;
    return { phi, cx: R * Math.sin(rad), cy: -R * Math.cos(rad) };
  });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of raw) {
    const rad = (c.phi * Math.PI) / 180;
    const ex = (Math.abs(cw * Math.cos(rad)) + Math.abs(ch * Math.sin(rad))) / 2;
    const ey = (Math.abs(cw * Math.sin(rad)) + Math.abs(ch * Math.cos(rad))) / 2;
    minX = Math.min(minX, c.cx - ex); maxX = Math.max(maxX, c.cx + ex);
    minY = Math.min(minY, c.cy - ey); maxY = Math.max(maxY, c.cy + ey);
  }
  return { w: maxX - minX, h: maxY - minY, items: raw.map(c => ({ phi: c.phi, left: c.cx - cw / 2 - minX, top: c.cy - ch / 2 - minY })) };
}
