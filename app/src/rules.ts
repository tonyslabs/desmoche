// Espejo ligero de backend/app/engine/cards.py solo para dar pistas en la UI.
// La validación real siempre la hace el servidor.
export type Suit = 'S' | 'H' | 'D' | 'C';
export interface Card { id: string; rank: number; suit: Suit }

const LABEL: Record<string, number> = { A: 1, J: 11, Q: 12, K: 13 };

export function parseCard(id: string): Card {
  const suit = id.slice(-1) as Suit;
  const l = id.slice(0, -1);
  return { id, suit, rank: LABEL[l] ?? parseInt(l, 10) };
}

export const isRed = (c: Card) => c.suit === 'H' || c.suit === 'D';
export const alternates = (g: Card[]) => g.every((c, i) => i === 0 || isRed(c) !== isRed(g[i - 1]));
// con U+FE0E (presentación de texto): en Android estos símbolos salen como emoji si no (ver glyphs.ts)
export const SUIT_GLYPH: Record<Suit, string> = { S: '♠\uFE0E', H: '♥\uFE0E', D: '♦\uFE0E', C: '♣\uFE0E' };
export const glyphs = (g: Card[]) => g.map(c => `${c.id.slice(0, -1)}${SUIT_GLYPH[c.suit]}`).join(' ');

/** Trío/cuarteto con los colores intercalados (rojo-negro-rojo…); el color mayoritario va primero. */
export function orderSet(g: Card[]): Card[] {
  const red = g.filter(isRed), black = g.filter(c => !isRed(c));
  if (Math.abs(red.length - black.length) > 1) return g;
  const [a, b] = red.length >= black.length ? [red, black] : [black, red];
  return g.map((_, i) => (i % 2 === 0 ? a : b)[Math.floor(i / 2)]);
}

/** Escalera en orden de valores; el As al final si es Q-K-A. */
export function orderRun(g: Card[]): Card[] {
  const low = [...g].sort((x, y) => x.rank - y.rank);
  if (low[0]?.rank === 1) {
    const high = [...g].sort((x, y) => (x.rank === 1 ? 14 : x.rank) - (y.rank === 1 ? 14 : y.rank));
    if ((high[high.length - 1].rank === 1 ? 14 : high[high.length - 1].rank) - high[0].rank === high.length - 1) return high;
  }
  return low;
}

export function tidy(g: Card[]): Card[] {
  if (g.length > 1 && new Set(g.map(c => c.rank)).size === 1) return orderSet(g);
  if (g.length > 1 && new Set(g.map(c => c.suit)).size === 1) return orderRun(g);
  return g;
}

/** ordered=true: el orden dado ya intercala colores; false: solo pregunta si se puede intercalar. */
export function isSet(g: Card[], min = 3, ordered = true): boolean {
  return g.length >= min && g.length <= 4 &&
    new Set(g.map(c => c.rank)).size === 1 && new Set(g.map(c => c.suit)).size === g.length &&
    alternates(ordered ? g : orderSet(g));
}

export function isRun(g: Card[], min = 3, max = 10, ace = 'both'): boolean {
  if (g.length < min || g.length > max) return false;
  if (new Set(g.map(c => c.suit)).size !== 1) return false;
  const r = g.map(c => c.rank).sort((a, b) => a - b);
  if (new Set(r).size !== r.length) return false;
  if (r[r.length - 1] - r[0] === r.length - 1 && !(ace === 'high' && r[0] === 1)) return true;
  if ((ace === 'high' || ace === 'both') && r[0] === 1) {
    const h = r.map(x => (x === 1 ? 14 : x)).sort((a, b) => a - b);
    return h[h.length - 1] - h[0] === h.length - 1;
  }
  return false;
}

export const isMeld = (g: Card[], rules: { min_meld: number; max_run: number; ace: string }, ordered = true) =>
  isSet(g, rules.min_meld, ordered) || isRun(g, rules.min_meld, rules.max_run, rules.ace);

export const SUIT_ORDER: Suit[] = ['S', 'H', 'C', 'D'];
export const sortHand = (cs: Card[]) =>
  [...cs].sort((a, b) => SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit) || a.rank - b.rank);
