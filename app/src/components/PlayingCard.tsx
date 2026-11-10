import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { parseCard, Suit } from '../rules';

// Palos dibujados como paths en caja 0..20 (sin depender de glifos de fuente).
export const SUIT_PATH: Record<Suit, string> = {
  H: 'M10 18 C2 12 0 8 0 5.5 C0 2.5 2.5 0.5 5 0.5 C7 0.5 9 1.8 10 3.8 C11 1.8 13 0.5 15 0.5 C17.5 0.5 20 2.5 20 5.5 C20 8 18 12 10 18 Z',
  D: 'M10 0 L18 10 L10 20 L2 10 Z',
  S: 'M10 0 C10 0 0 7 0 12 C0 15 2.5 16.5 5 16.5 C6.8 16.5 8.5 15.8 9.2 14.5 C9 17 8 18.5 6.5 20 L13.5 20 C12 18.5 11 17 10.8 14.5 C11.5 15.8 13.2 16.5 15 16.5 C17.5 16.5 20 15 20 12 C20 7 10 0 10 0 Z',
  C: 'M10 0 C7.5 0 5.8 1.8 5.8 4 C5.8 5.3 6.4 6.3 7.3 7 C6.7 6.8 6.2 6.7 5.6 6.7 C3.1 6.7 1 8.5 1 10.9 C1 13.3 3.1 15.1 5.6 15.1 C7.4 15.1 8.8 14.2 9.3 13 C9.2 16 8 18 6 20 L14 20 C12 18 10.8 16 10.7 13 C11.2 14.2 12.6 15.1 14.4 15.1 C16.9 15.1 19 13.3 19 10.9 C19 8.5 16.9 6.7 14.4 6.7 C13.8 6.7 13.3 6.8 12.7 7 C13.6 6.3 14.2 5.3 14.2 4 C14.2 1.8 12.5 0 10 0 Z',
};
const isRed = (s: Suit) => s === 'H' || s === 'D';

export const CARD_W = 64, CARD_H = 92;

// ---------- reverso: baraja clásica azul-violeta (borde de flores, retícula y medallón) ----------
const BACK_INK = '#483C99';
const BACK_PAPER = '#F4F0E6';
const BACK_FIELD = '#F1EEF9';
const n2 = (v: number) => Math.round(v * 100) / 100;

/** Retícula de rombos escalonados, centrada dentro del marco. */
function latticePath(): string {
  const step = 3.3, r = 1.05, pitch = 3.0;
  let d = '';
  for (let j = 0; j < 22; j++) {
    const y = 46 + (j - 10.5) * pitch;
    const odd = j % 2 === 1;
    const n = odd ? 10 : 11;
    for (let i = 0; i < n; i++) {
      const x = 32 + (i - (n - 1) / 2) * step;
      d += `M${n2(x)} ${n2(y - r)}L${n2(x + r)} ${n2(y)}L${n2(x)} ${n2(y + r)}L${n2(x - r)} ${n2(y)}Z`;
    }
  }
  return d;
}
/** Flores en cruz a lo largo del borde (una por celda). */
function bandPath(): string {
  const pts: [number, number][] = [];
  const x0 = 7, x1 = 57, y0 = 7, y1 = 85;
  for (let i = 0; i < 8; i++) { const x = x0 + (i * (x1 - x0)) / 7; pts.push([x, y0], [x, y1]); }
  for (let j = 1; j < 12; j++) { const y = y0 + (j * (y1 - y0)) / 12; pts.push([x0, y], [x1, y]); }
  let d = '';
  for (const [x, y] of pts) {
    d += `M${n2(x - 2.1)} ${n2(y)}L${n2(x + 2.1)} ${n2(y)}M${n2(x)} ${n2(y - 2.1)}L${n2(x)} ${n2(y + 2.1)}`;
  }
  return d;
}
const LATTICE = latticePath();
const BAND = bandPath();

function CardBack() {
  return (
    <G>
      <Rect x={1.5} y={1.5} width={61} height={89} rx={6} fill={BACK_PAPER} stroke={colors.ink} strokeWidth={1.5} />
      <Rect x={4} y={4} width={56} height={84} rx={2.5} fill={BACK_FIELD} stroke={BACK_INK} strokeWidth={0.9} />
      <Path d={BAND} stroke={BACK_INK} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      <Rect x={10.5} y={10.5} width={43} height={71} fill="#FFFFFF" stroke={BACK_INK} strokeWidth={1.2} />
      <Rect x={12} y={12} width={40} height={68} fill="none" stroke={BACK_INK} strokeWidth={0.6} />
      <Path d={LATTICE} fill={BACK_INK} opacity={0.88} />
      {/* medallón central */}
      <Path d="M32 34 L44 46 L32 58 L20 46 Z" fill="#FFFFFF" stroke={BACK_INK} strokeWidth={1.2} />
      <Path d="M32 37.5 L40.5 46 L32 54.5 L23.5 46 Z" fill="none" stroke={BACK_INK} strokeWidth={0.6} />
      <Circle cx={29.4} cy={46} r={2.1} fill={BACK_INK} />
      <Circle cx={34.6} cy={46} r={2.1} fill={BACK_INK} />
      <Circle cx={32} cy={43.4} r={2.1} fill={BACK_INK} />
      <Circle cx={32} cy={48.6} r={2.1} fill={BACK_INK} />
      <Circle cx={32} cy={46} r={1.3} fill="#FFFFFF" />
    </G>
  );
}

interface Props { id: string | null; selected?: boolean; faceDown?: boolean; scale?: number; onPress?: () => void; dim?: boolean }

export function PlayingCard({ id, selected, faceDown, scale = 1, onPress, dim }: Props) {
  const pressScale = useRef(new Animated.Value(1)).current;
  const lift = useRef(new Animated.Value(selected ? -10 * scale : 0)).current;
  const previousLift = useRef(selected ? -10 * scale : 0);
  const animatePress = (toValue: number) => {
    Animated.spring(pressScale, { toValue, stiffness: 420, damping: 27, mass: 0.6,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false }).start();
  };
  useEffect(() => {
    const toValue = selected ? -10 * scale : 0;
    if (previousLift.current === toValue) return;
    previousLift.current = toValue;
    Animated.spring(lift, { toValue, stiffness: 190, damping: 23, mass: 0.8,
      useNativeDriver: Platform.OS !== 'web', isInteraction: false }).start();
  }, [selected, scale, lift]);
  useEffect(() => {
    if (!onPress) pressScale.setValue(1);
  }, [onPress, pressScale]);
  useEffect(() => () => { pressScale.stopAnimation(); lift.stopAnimation(); }, [pressScale, lift]);
  const w = CARD_W * scale, h = CARD_H * scale;
  const card = id && !faceDown ? parseCard(id) : null;
  const ink = card && isRed(card.suit) ? colors.cherry : colors.ink;
  const label = card ? card.id.slice(0, -1) : '';
  return (
    <Pressable onPress={onPress} onPressIn={() => animatePress(0.96)} onPressOut={() => animatePress(1)} disabled={!onPress} style={{ width: w, height: h }}>
      <Animated.View style={{ width: w, height: h, transform: [{ translateY: lift }, { scale: pressScale }] }}>
      <Svg width={w} height={h} viewBox={`0 0 ${CARD_W} ${CARD_H}`}>
        <Rect x={3} y={3} width={61} height={89} rx={6} fill={colors.ink} opacity={0.9} />
        {faceDown ? (
          <CardBack />
        ) : (
          <Rect x={1.5} y={1.5} width={61} height={89} rx={6} fill={selected ? colors.mustard : colors.paper} stroke={colors.ink} strokeWidth={2} />
        )}
        {card && (
          <G>
            <SvgText x={8} y={24} fontSize={card.rank === 10 ? 17 : 20} fontFamily={fonts.monoBold} fontWeight="bold" fill={ink}>{label}</SvgText>
            <G transform="translate(7 30) scale(0.55)"><Path d={SUIT_PATH[card.suit]} fill={ink} /></G>
            <G transform="translate(20 46) scale(1.35)"><Path d={SUIT_PATH[card.suit]} fill={ink} /></G>
          </G>
        )}
        {/* "apagada": se oscurece la propia carta en vez de hacerla translúcida (con opacidad se veía turbia sobre la pila) */}
        {dim && <Rect x={1.5} y={1.5} width={61} height={89} rx={6} fill={colors.ink} opacity={0.38} />}
      </Svg>
      </Animated.View>
    </Pressable>
  );
}
