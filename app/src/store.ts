import { create } from 'zustand';
import { api, GameSocket, getTokens, loadTokens, ServerMsg, setTokens } from './net';

export interface Rules { hand_size: number; win_cards: number; min_meld: number; max_run: number; ace: string; extend_others: boolean; allow_take_back: boolean; reshuffle_discard: boolean; dar_cambio: boolean }
export interface PlayerView { id: string; hand: string[] | null; hand_count: number; passed: boolean; gave: boolean; incoming: boolean; melds: string[][] }
export interface GameView { rules: Rules; received: string | null; swap_to: string; turn: string; phase: 'swap' | 'draw' | 'play' | 'over'; winner: string | null; stock: number; discard_top: string | null; players: PlayerView[] }
export interface RoomInfo { code: string; host: string; rules: Rules; started: boolean; round: number; fresh: boolean; members: { id: string; name: string; connected: boolean; bot: boolean }[] }
export interface Me { id: number; username: string; display_name: string }
export type Screen = 'boot' | 'auth' | 'lobby' | 'game' | 'ranking';

interface S {
  screen: Screen; me: Me | null; up: boolean; error: string | null;
  room: RoomInfo | null; game: GameView | null;
  boot(): Promise<void>; login(u: string, p: string): Promise<void>; register(code: string, u: string, n: string, p: string): Promise<void>;
  logout(): Promise<void>; send(m: object): void; go(s: Screen): void; setError(e: string | null): void;
}

let sock: GameSocket | null = null;

export const useStore = create<S>((set, get) => {
  const startSocket = () => {
    sock?.close();
    sock = new GameSocket(
      (m: ServerMsg) => {
        if (m.t === 'state') set(s => ({ room: m.room, game: m.game, screen: m.game ? 'game' : (s.screen === 'ranking' ? 'ranking' : 'lobby'), error: null }));
        else if (m.t === 'left') set({ room: null, game: null, screen: 'lobby' });
        else if (m.t === 'error') set({ error: m.msg });
      },
      up => set({ up }),
    );
    sock.connect();
  };
  const enter = async () => {
    const me = await api<Me>('/auth/me');
    set({ me, screen: 'lobby' });
    startSocket();
  };
  return {
    screen: 'boot', me: null, up: false, error: null, room: null, game: null,
    async boot() {
      const t = await loadTokens();
      if (!t) return set({ screen: 'auth' });
      setTokens(t);
      try { await enter(); } catch { set({ screen: 'auth' }); }
    },
    async login(u, p) {
      const t = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username: u, password: p }) }, false);
      setTokens(t); await enter();
    },
    async register(code, u, n, p) {
      await api('/auth/register', { method: 'POST', body: JSON.stringify({ invite_code: code.trim().toUpperCase(), username: u, display_name: n, password: p }) }, false);
      await get().login(u, p);
    },
    async logout() {
      const t = getTokens();
      if (t) { try { await api('/auth/logout', { method: 'POST', body: JSON.stringify({ refresh_token: t.refresh_token }) }, false); } catch {} }
      sock?.close(); setTokens(null);
      set({ me: null, room: null, game: null, screen: 'auth', up: false });
    },
    send: m => sock?.send(m),
    go: screen => set({ screen, error: null }),
    setError: error => set({ error }),
  };
});
