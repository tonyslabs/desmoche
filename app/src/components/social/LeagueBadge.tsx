import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { colors, fonts } from '../../theme';

export interface LeagueDef { key: string; name: string; min: number; color: string; light: string }
// Identidad de cada liga (colores y formas fijos, no dependen del tema).
export const LEAGUES: LeagueDef[] = [
  { key: 'bronce', name: 'Bronce', min: 0, color: '#B8733A', light: '#E0A56E' },
  { key: 'plata', name: 'Plata', min: 10, color: '#A9B4C0', light: '#E3E9EF' },
  { key: 'oro', name: 'Oro', min: 40, color: '#E9B628', light: '#FFE17A' },
  { key: 'diamante', name: 'Diamante', min: 100, color: '#3FC0E6', light: '#B8F0FF' },
  { key: 'leyenda', name: 'Leyenda', min: 250, color: '#B04CF0', light: '#E2B4FF' },
];
export const getLeague = (key: string): LeagueDef => LEAGUES.find(l => l.key === key) ?? LEAGUES[0];
export const nextLeague = (key: string): LeagueDef | null => { const i = LEAGUES.findIndex(l => l.key === key); return i >= 0 && i < LEAGUES.length - 1 ? LEAGUES[i + 1] : null; };

const INK = '#14110F';
// Cada liga con su propia silueta: círculo, escudo, estrella, rombo y corona/estrella de 8 puntas.
function Shape({ k, size, l }: { k: string; size: number; l: LeagueDef }) {
  const sw = size >= 40 ? 3 : 2.5;
  const common = { fill: l.color, stroke: INK, strokeWidth: sw, strokeLinejoin: 'round' as const };
  const inner = { fill: l.light, opacity: 0.85 };
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {k === 'bronce' && (<><Circle cx="50" cy="50" r="42" {...common} /><Circle cx="50" cy="50" r="26" {...inner} /></>)}
      {k === 'plata' && (<><Path d="M50 6 L88 20 V50 C88 72 70 88 50 95 C30 88 12 72 12 50 V20 Z" {...common} /><Path d="M50 24 L70 31 V50 C70 61 61 70 50 75 C39 70 30 61 30 50 V31 Z" {...inner} /></>)}
      {k === 'oro' && (<><Polygon points="50,6 62,36 94,38 69,58 78,90 50,72 22,90 31,58 6,38 38,36" {...common} /><Polygon points="50,28 56,43 72,44 60,54 64,70 50,61 36,70 40,54 28,44 44,43" {...inner} /></>)}
      {k === 'diamante' && (<><Polygon points="50,4 92,40 50,96 8,40" {...common} /><Polygon points="50,24 72,42 50,72 28,42" {...inner} /><Path d="M8 40 H92" stroke={INK} strokeWidth={sw * 0.7} /></>)}
      {k === 'leyenda' && (<><Polygon points="6,76 12,26 32,48 50,10 68,48 88,26 94,76" {...common} /><Circle cx="50" cy="60" r="12" {...inner} /><Circle cx="12" cy="24" r="6" fill={l.light} stroke={INK} strokeWidth={2} /><Circle cx="50" cy="8" r="6" fill={l.light} stroke={INK} strokeWidth={2} /><Circle cx="88" cy="24" r="6" fill={l.light} stroke={INK} strokeWidth={2} /></>)}
    </Svg>
  );
}

/** Insignia de liga. `big` = solo la figura grande con el nombre debajo; chica = figura + nombre en línea. */
export function LeagueBadge({ leagueKey, big, size, hideName, labelColor }: { leagueKey: string; big?: boolean; size?: number; hideName?: boolean; labelColor?: string }) {
  const l = getLeague(leagueKey);
  const px = size ?? (big ? 64 : 18);
  if (big) {
    return (
      <View style={{ alignItems: 'center' }}>
        <Shape k={l.key} size={px} l={l} />
        {!hideName && <Text style={{ fontFamily: fonts.display, fontSize: 15, color: labelColor ?? colors.ink, marginTop: 2, letterSpacing: -0.3 }}>{l.name}</Text>}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Shape k={l.key} size={px} l={l} />
      {!hideName && <Text style={{ fontFamily: fonts.monoBold, fontSize: 11, color: labelColor ?? colors.ink, opacity: 0.7, letterSpacing: 0.3 }}>{l.name}</Text>}
    </View>
  );
}
