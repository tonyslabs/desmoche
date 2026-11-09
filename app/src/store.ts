import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { create } from 'zustand';
import { API_URL, api, GameSocket, getTokens, loadTokens, ServerMsg, setTokens } from './net';

export interface Rules { hand_size: number; win_cards: number; min_meld: number; max_run: number; ace: string; extend_others: boolean; allow_take_back: boolean; reshuffle_discard: boolean; dar_cambio: boolean; first_draws_twice: boolean; shuffle_ceremony: boolean; must_meld_draw: boolean; window_secs: number; color_win: boolean }
export interface PlayerView { id: string; hand: string[] | null; hand_count: number; passed: boolean; left: boolean; gave: boolean; incoming: boolean; melds: string[][] }
export interface GameView { rules: Rules; received: string | null; swap_to: string; draws_left: number; drawn: number; pending: string | null; stake: number; end_reason: 'win' | 'color' | 'stock_out' | 'all_passed' | null;
  cycles_left: number; window_open: boolean; window_ms: number | null; last_discarder: string | null; claim_blocked: string[]; window_declined: string[]; color_eligible: boolean; turn: string; phase: 'swap' | 'color' | 'draw' | 'decide' | 'meld' | 'play' | 'over'; winner: string | null; stock: number; discard_top: string | null; players: PlayerView[] }
export interface DoubleInfo { phase: 'vote' | 'tie' | 'done'; result: boolean | null; votes: Record<string, boolean>; voters: string[] }
export interface PreInfo { phase: 'vote' | 'tie' | 'shuffle'; voted: string[]; votes: Record<string, string>; tied: string[]; shuffler: string | null; shuffles: number }
export interface RoomInfo { code: string; host: string; rules: Rules; started: boolean; round: number; fresh: boolean; stake: number; double: DoubleInfo | null; pre: PreInfo | null; members: { id: string; name: string; connected: boolean; bot: boolean; left: boolean }[] }
export interface Me { id: number; username: string; display_name: string }
export type Screen = 'boot' | 'auth' | 'lobby' | 'game' | 'ranking';

export type Provider = 'google';
const NATIVE_REDIRECT = 'desmoche://auth';
const AUTH_ERRORS: Record<string, string> = {
  no_autorizado: 'Tu correo no está en la lista de amigos. Pídele a darius que te agregue.',
  sin_correo: 'Tu cuenta no compartió un correo verificado, y lo necesitamos para saber que eres tú.',
  cancelado: 'Cancelaste el inicio de sesión.',
  sesion: 'La sesión de inicio se perdió. Intenta de nuevo desde este mismo navegador.',
  proveedor: 'Google no respondió bien. Intenta de nuevo en un momento.',
  reintenta: 'Se cruzaron dos intentos a la vez. Intenta de nuevo.',
};

interface S {
  screen: Screen; me: Me | null; up: boolean; error: string | null; authError: string | null;
  room: RoomInfo | null; game: GameView | null;
  boot(): Promise<void>; login(u: string, p: string): Promise<void>; register(u: string, n: string, p: string): Promise<void>; social(p: Provider): Promise<void>; exchange(code: string): Promise<void>;
  logout(): Promise<void>; send(m: object): void; go(s: Screen): void; setError(e: string | null): void;
}

let sock: GameSocket | null = null;

export const useStore = create<S>((set, get) => {
  const startSocket = () => {
    sock?.close();
    sock = new GameSocket(
      (m: ServerMsg) => {
        if (m.t === 'state') set(s => ({ room: m.room, game: m.game, screen: m.game || m.room?.pre ? 'game' : (s.screen === 'ranking' ? 'ranking' : 'lobby'), error: null }));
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
    screen: 'boot', me: null, up: false, error: null, authError: null, room: null, game: null,
    async boot() {
      // Vuelta del login social en web: la URL trae ?code=... o ?error=...
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const q = new URLSearchParams(window.location.search);
        const code = q.get('code'), err = q.get('error');
        if (code || err) {
          window.history.replaceState({}, '', window.location.pathname);
          if (code) { try { await get().exchange(code); return; } catch { set({ authError: 'No se pudo completar el inicio de sesión. Intenta de nuevo.' }); } }
          else set({ authError: AUTH_ERRORS[err!] ?? 'No se pudo iniciar sesión.' });
          return set({ screen: 'auth' });
        }
      }
      const t = await loadTokens();
      if (!t) return set({ screen: 'auth' });
      setTokens(t);
      try { await enter(); } catch { set({ screen: 'auth' }); }
    },
    async login(u, p) {
      const t = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username: u, password: p }) }, false);
      setTokens(t); await enter();
    },
    async register(u, n, p) {
      const t = await api('/auth/register', { method: 'POST', body: JSON.stringify({ username: u, display_name: n, password: p }) }, false);
      setTokens(t); await enter();
    },
    async exchange(code) {
      const t = await api('/auth/exchange', { method: 'POST', body: JSON.stringify({ code }) }, false);
      setTokens(t); await enter();
    },
    async social(provider) {
      set({ authError: null });
      if (Platform.OS === 'web') {
        // pantalla completa: el proveedor nos devuelve a esta misma página con ?code=
        window.location.assign(`${API_URL}/auth/${provider}/start?redirect=${encodeURIComponent(window.location.origin + '/')}`);
        return;
      }
      const res = await WebBrowser.openAuthSessionAsync(`${API_URL}/auth/${provider}/start?redirect=${encodeURIComponent(NATIVE_REDIRECT)}`, NATIVE_REDIRECT);
      if (res.type !== 'success') return;
      const q = new URL(res.url).searchParams;
      if (q.get('code')) await get().exchange(q.get('code')!);
      else set({ authError: AUTH_ERRORS[q.get('error') ?? ''] ?? 'No se pudo iniciar sesión.' });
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
