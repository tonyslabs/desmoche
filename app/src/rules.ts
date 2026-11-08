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

export function isSet(g: Card[], min = 3): boolean {
  return g.length >= min && g.length <= 4 &&
    new Set(g.map(c => c.rank)).size === 1 && new Set(g.map(c => c.suit)).size === g.length;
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

export const isMeld = (g: Card[], rules: { min_meld: number; max_run: number; ace: string }) =>
  isSet(g, rules.min_meld) || isRun(g, rules.min_meld, rules.max_run, rules.ace);

export const SUIT_ORDER: Suit[] = ['S', 'H', 'C', 'D'];
export const sortHand = (cs: Card[]) =>
  [...cs].sort((a, b) => SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit) || a.rank - b.rank);
