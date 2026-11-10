import type { GameView, PlayerView, RoomInfo, Rules } from '../../store';

/** Ids de los rivales de la partida armada. */
export const C1 = 'cpu-1';
export const C2 = 'cpu-2';
export const C1_NAME = 'Cepillo';
export const C2_NAME = 'Pacuso';

export const TUTORIAL_RULES: Rules = {
  hand_size: 9, win_cards: 10, min_meld: 3, max_run: 10, ace: 'both', extend_others: true, allow_take_back: false,
  reshuffle_discard: false, dar_cambio: false, first_draws_twice: false, shuffle_ceremony: false, must_meld_draw: true,
  window_secs: 5, color_win: true,
};

export interface Opp { hand: number; melds: string[][] }

/** Estado de la partida de práctica. Se convierte en el `GameView` que la pantalla real ya sabe dibujar. */
export interface Sim {
  hand: string[];
  melds: string[][];
  pending: string | null;
  stock: number;
  stockTop: string;        // la carta que saldrá del mazo (la partida está armada)
  discard: string[];       // el último es el de arriba
  turn: 'me' | typeof C1 | typeof C2;
  phase: GameView['phase'];
  windowOpen: boolean;
  lastDiscarder: string | null;   // 'me' o id de CPU
  blocked: string[];              // quienes no pueden agarrar la carta ('me' o ids)
  declined: string[];             // quienes ya dijeron "No me sirve"
  c1: Opp;
  c2: Opp;
}

export const initialSim = (): Sim => ({
  hand: ['7S', '7H', '7C', '7D', '4D', '5D', '9S', 'KH', 'QH'],
  melds: [],
  pending: null,
  stock: 28,
  stockTop: '6D',
  discard: ['KC'],
  turn: 'me',
  phase: 'draw',
  windowOpen: false,
  lastDiscarder: null,
  blocked: [],
  declined: [],
  c1: { hand: 6, melds: [['10S', '10H', '10C']] },
  c2: { hand: 9, melds: [] },
});

const who = (myId: string, k: string) => (k === 'me' ? myId : k);

export function toView(s: Sim, myId: string): GameView {
  const p = (id: string, hand: string[] | null, count: number, melds: string[][]): PlayerView =>
    ({ id, hand, hand_count: count, passed: false, left: false, gave: false, incoming: false, melds });
  return {
    rules: TUTORIAL_RULES, received: null, swap_to: C1, draws_left: 1, drawn: 0, pending: s.pending, stake: 1, end_reason: null,
    cycles_left: 1, window_open: s.windowOpen, last_discarder: s.lastDiscarder ? who(myId, s.lastDiscarder) : null,
    claim_blocked: s.blocked.map(k => who(myId, k)), window_declined: s.declined.map(k => who(myId, k)),
    color_eligible: false, turn: who(myId, s.turn), phase: s.phase, winner: null, stock: s.stock,
    discard_top: s.discard[s.discard.length - 1] ?? null, discard_n: s.discard.length,
    players: [
      p(myId, s.hand, s.hand.length, s.melds),
      p(C1, null, s.c1.hand, s.c1.melds),
      p(C2, null, s.c2.hand, s.c2.melds),
    ],
  };
}

export function toRoom(myId: string, myName: string): RoomInfo {
  return {
    code: 'PRACT', host: myId, rules: TUTORIAL_RULES, started: true, round: 1, fresh: false, stake: 1, double: null, pre: null,
    members: [
      { id: myId, name: myName, connected: true, bot: false, left: false },
      { id: C1, name: C1_NAME, connected: true, bot: true, left: false },
      { id: C2, name: C2_NAME, connected: true, bot: true, left: false },
    ],
  };
}

const flat = (m: string[][]) => m.flat();
const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** ¿El arreglo de mesa que mandó el jugador incluye exactamente este juego? */
export const hasMeld = (melds: string[][] | undefined, cards: string[]) => !!melds?.some(m => sameSet(m, cards));

/** Aplica un `arrange` (nuevo arreglo completo de TUS juegos): saca de la mano lo que se bajó y libera la carta levantada. */
export function applyArrange(s: Sim, melds: string[][]) {
  const before = new Set(flat(s.melds));
  const added = flat(melds).filter(c => !before.has(c));
  s.hand = s.hand.filter(c => !added.includes(c));
  s.melds = melds.map(m => [...m]);
  if (s.pending && added.includes(s.pending)) { s.pending = null; s.phase = 'play'; }
}
