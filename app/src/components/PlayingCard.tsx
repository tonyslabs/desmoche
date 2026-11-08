import React from 'react';
import { Pressable } from 'react-native';
import Svg, { Path, Rect, Text as SvgText, G } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { parseCard, Suit } from '../rules';

// Palos dibujados como paths en caja 0..20 (sin depender de glifos de fuente).
const SUIT_PATH: Record<Suit, string> = {
  H: 'M10 18 C2 12 0 8 0 5.5 C0 2.5 2.5 0.5 5 0.5 C7 0.5 9 1.8 10 3.8 C11 1.8 13 0.5 15 0.5 C17.5 0.5 20 2.5 20 5.5 C20 8 18 12 10 18 Z',
  D: 'M10 0 L18 10 L10 20 L2 10 Z',
  S: 'M10 0 C10 0 0 7 0 12 C0 15 2.5 16.5 5 16.5 C6.8 16.5 8.5 15.8 9.2 14.5 C9 17 8 18.5 6.5 20 L13.5 20 C12 18.5 11 17 10.8 14.5 C11.5 15.8 13.2 16.5 15 16.5 C17.5 16.5 20 15 20 12 C20 7 10 0 10 0 Z',
  C: 'M10 0 C7.5 0 5.8 1.8 5.8 4 C5.8 5.3 6.4 6.3 7.3 7 C6.7 6.8 6.2 6.7 5.6 6.7 C3.1 6.7 1 8.5 1 10.9 C1 13.3 3.1 15.1 5.6 15.1 C7.4 15.1 8.8 14.2 9.3 13 C9.2 16 8 18 6 20 L14 20 C12 18 10.8 16 10.7 13 C11.2 14.2 12.6 15.1 14.4 15.1 C16.9 15.1 19 13.3 19 10.9 C19 8.5 16.9 6.7 14.4 6.7 C13.8 6.7 13.3 6.8 12.7 7 C13.6 6.3 14.2 5.3 14.2 4 C14.2 1.8 12.5 0 10 0 Z',
};
const isRed = (s: Suit) => s === 'H' || s === 'D';

export const CARD_W = 64, CARD_H = 92;
const CUT = 16; // la esquina cortada: el "moche"

interface Props { id: string | null; selected?: boolean; faceDown?: boolean; scale?: number; onPress?: () => void; dim?: boolean }

export function PlayingCard({ id, selected, faceDown, scale = 1, onPress, dim }: Props) {
  const w = CARD_W * scale, h = CARD_H * scale;
  const body = `M2 2 L${CARD_W - CUT - 2} 2 L${CARD_W - 2} ${CUT + 2} L${CARD_W - 2} ${CARD_H - 2} L2 ${CARD_H - 2} Z`;
  const card = id && !faceDown ? parseCard(id) : null;
  const ink = card && isRed(card.suit) ? colors.cherry : colors.ink;
  const label = card ? (card.id.slice(0, -1)) : '';
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ width: w, height: h, transform: [{ translateY: selected ? -10 * scale : 0 }], opacity: dim ? 0.55 : 1 }}>
      <Svg width={w} height={h} viewBox={`0 0 ${CARD_W} ${CARD_H}`}>
        <Path d={body} transform="translate(2.5 2.5)" fill={colors.ink} />
        <Path d={body} fill={faceDown ? colors.cherry : selected ? colors.mustard : colors.paper} stroke={colors.ink} strokeWidth={2} strokeLinejoin="round" />
        {faceDown && (
          <G>
            <Rect x={10} y={20} width={38} height={58} fill="none" stroke={colors.paper} strokeWidth={1.5} />
            <Path d="M10 20 L48 78 M48 20 L10 78" stroke={colors.paper} strokeWidth={1} opacity={0.6} />
          </G>
        )}
        {card && (
          <G>
            <SvgText x={8} y={24} fontSize={card.rank === 10 ? 17 : 20} fontFamily={fonts.monoBold} fontWeight="bold" fill={ink}>{label}</SvgText>
            <G transform="translate(7 30) scale(0.55)"><Path d={SUIT_PATH[card.suit]} fill={ink} /></G>
            <G transform="translate(20 46) scale(1.35)"><Path d={SUIT_PATH[card.suit]} fill={ink} /></G>
            <Path d={`M${CARD_W - CUT - 2} 2 L${CARD_W - 2} ${CUT + 2}`} stroke={colors.ink} strokeWidth={2} />
          </G>
        )}
      </Svg>
    </Pressable>
  );
}
