/** En Android, el sistema pinta ♠ ♥ ♦ ♣ ☺ ◀ ▶ como EMOJI a color (en el navegador salen como texto). Para que el juego se vea igual en todas partes
 *  se pide la presentación de texto con el selector de variación U+FE0E. Todo texto con esos símbolos debe pasar por `txt()`
 *  (los íconos de interfaz son SVG: components/Icons.tsx). `scripts/check-glyphs.sh` avisa si queda alguno sin proteger. */
export const VS15 = '︎';
export const txt = (s: string): string => s.replace(/([♠♥♦♣☺◀▶])︎?/g, `$1${VS15}`);
