// Cliente tipado de la "mini red social" y el ranking. Sigue el contrato REST del backend (nota de Obsidian: Desmoche).
import { api } from '../net';

export type Friendship = 'self' | 'friends' | 'pending_out' | 'pending_in' | 'none';
export type LeagueKey = 'bronce' | 'plata' | 'oro' | 'diamante' | 'leyenda' | string;

export interface UserCard { id: number; name: string; username: string; avatar: number; friendship: Friendship }
export interface LeagueInfo { key: LeagueKey; name: string; min_points: number; next_min_points: number | null }
export interface ProfileStats {
  played: number; wins: number; points: number; win_rate: number; best_stake: number;
  rank_world: number | null; league: LeagueInfo;
}
export interface RecentGame { game_id: string; at: string; stake: number; won: boolean; players: UserCard[] }
export interface ProfileOut {
  id: number; name: string; username: string; bio: string; avatar: number; created_at: string;
  friends_count: number; friendship: Friendship; stats: ProfileStats; recent: RecentGame[];
}
export interface RankingRow {
  rank: number; id: number; name: string; avatar: number; points: number; wins: number; played: number;
  win_rate: number; league_key: LeagueKey;
}
export interface RankingOut { rows: RankingRow[]; me: RankingRow | null; total: number }
export interface FeedItem { id: number; game_id: string; at: string; stake: number; winner: UserCard; players: UserCard[] }
export interface GameInfo {
  id: string; name: string; tagline: string; min_players: number; max_players: number; status: 'live' | 'soon';
}
export interface FriendsOut { friends: UserCard[]; incoming: UserCard[]; outgoing: UserCard[] }
export type RankingScope = 'world' | 'friends';

export const getProfile = (id?: number) => api<ProfileOut>(id == null ? '/me/profile' : `/profiles/${id}`);
export const patchProfile = (b: { display_name?: string; bio?: string; avatar?: number }) =>
  api<ProfileOut>('/me/profile', { method: 'PATCH', body: JSON.stringify(b) });
export const searchUsers = (q: string) => api<UserCard[]>(`/users/search?q=${encodeURIComponent(q)}`);
export const getFriends = () => api<FriendsOut>('/friends');
export const sendFriend = (id: number) => api<void>(`/friends/${id}`, { method: 'POST' });
export const acceptFriend = (id: number) => api<void>(`/friends/${id}/accept`, { method: 'POST' });
/** Quitar amigo, rechazar una solicitud recibida o cancelar una enviada. */
export const removeFriend = (id: number) => api<void>(`/friends/${id}`, { method: 'DELETE' });
export const getRanking = (game = 'desmoche', scope: RankingScope = 'world', limit = 50) =>
  api<RankingOut>(`/ranking?game=${encodeURIComponent(game)}&scope=${scope}&limit=${limit}`);
export const getFeed = (game = 'desmoche', limit = 30) => api<FeedItem[]>(`/feed?game=${encodeURIComponent(game)}&limit=${limit}`);
export const getGames = () => api<GameInfo[]>('/games', {}, false);
