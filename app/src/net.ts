import AsyncStorage from '@react-native-async-storage/async-storage';

// Web en un dominio real: el API vive en el mismo origen (nginx lo reenvía). En local, el backend de desarrollo.
// Nativo (APK): EXPO_PUBLIC_API_URL fijado al compilar.
const isWebHost = typeof window !== 'undefined' && !!window.location && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? (isWebHost ? window.location.origin : 'http://localhost:8000')).replace(/\/$/, '');
export const WS_URL = API_URL.replace(/^http/, 'ws') + '/ws';

const KEY = 'desmoche.tokens';
export interface Tokens { access_token: string; refresh_token: string }

export async function loadTokens(): Promise<Tokens | null> {
  try { const s = await AsyncStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch { return null; }
}
export async function saveTokens(t: Tokens | null) {
  try { t ? await AsyncStorage.setItem(KEY, JSON.stringify(t)) : await AsyncStorage.removeItem(KEY); } catch {}
}

let tokens: Tokens | null = null;
export const setTokens = (t: Tokens | null) => { tokens = t; saveTokens(t); };
export const getTokens = () => tokens;

async function raw(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as object) };
  return fetch(API_URL + path, { ...init, headers });
}

export async function refreshTokens(): Promise<boolean> {
  if (!tokens) return false;
  try {
    const r = await raw('/auth/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: tokens.refresh_token }) });
    if (!r.ok) { setTokens(null); return false; }
    setTokens(await r.json());
    return true;
  } catch { return false; }
}

export async function api<T = any>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const go = () => raw(path, { ...init, headers: { ...(auth && tokens ? { Authorization: `Bearer ${tokens.access_token}` } : {}), ...(init.headers as object) } });
  let r = await go();
  if (r.status === 401 && auth && (await refreshTokens())) r = await go();
  if (!r.ok) {
    let msg = 'Error de red';
    try { const j = await r.json(); msg = typeof j.detail === 'string' ? j.detail : 'Datos inválidos'; } catch {}
    throw new Error(msg);
  }
  return r.status === 204 ? (undefined as T) : r.json();
}

// ---------- WebSocket con reconexión ----------
export type ServerMsg = { t: string; [k: string]: any };

export class GameSocket {
  private ws: WebSocket | null = null;
  private closed = false;
  private retry = 0;
  constructor(private onMsg: (m: ServerMsg) => void, private onStatus: (up: boolean) => void) {}

  connect() {
    this.closed = false;
    const ws = new WebSocket(WS_URL);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', token: tokens?.access_token ?? '' }));
    ws.onmessage = e => {
      try {
        const m = JSON.parse(String(e.data));
        if (m.t === 'hello') { this.retry = 0; this.onStatus(true); }
        this.onMsg(m);
      } catch {}
    };
    ws.onclose = async ev => {
      this.onStatus(false);
      if (this.closed) return;
      if (ev.code === 4401) await refreshTokens();
      setTimeout(() => !this.closed && this.connect(), Math.min(1000 * 2 ** this.retry++, 15000));
    };
  }
  send(m: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close() { this.closed = true; this.ws?.close(); }
}
