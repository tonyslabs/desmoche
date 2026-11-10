import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';
import { SUIT_PATH } from './PlayingCard';
import type { Suit } from '../rules';

// Íconos de interfaz en vector: se ven idénticos en Android, escritorio y navegador (nada de emojis ni símbolos que cambian según el sistema).

/** Palo de la baraja (♠ ♥ ♦ ♣). */
export function SuitIcon({ suit, size = 18, color = colors.ink }: { suit: Suit; size?: number; color?: string }) {
  return <Svg width={size} height={size} viewBox="0 0 20 20"><Path d={SUIT_PATH[suit]} fill={color} /></Svg>;
}

/** Rostro sonriente simple (perfil). */
export function FaceIcon({ size = 18, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={10} fill="none" stroke={color} strokeWidth={2.2} />
      <Circle cx={8.6} cy={9.6} r={1.5} fill={color} />
      <Circle cx={15.4} cy={9.6} r={1.5} fill={color} />
      <Path d="M7.5 14.2c1.1 2 2.6 3 4.5 3s3.4-1 4.5-3" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

/** Triángulo hacia la izquierda o la derecha. */
export function TriIcon({ dir, size = 18, color = colors.ink }: { dir: 'left' | 'right'; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={dir === 'left' ? 'M16 5L7 12l9 7z' : 'M8 5l9 7-9 7z'} fill={color} />
    </Svg>
  );
}

/** Dos cartas que se juntan. */
export function GatherIcon({ size = 18, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={2.5} y={6} width={8} height={12} rx={1.8} fill="none" stroke={color} strokeWidth={2} />
      <Rect x={13.5} y={6} width={8} height={12} rx={1.8} fill="none" stroke={color} strokeWidth={2} />
      <Path d="M10.5 12h3M12 10.4l1.6 1.6L12 13.6" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export type StateIconName = 'cards' | 'plug' | 'search' | 'people' | 'trophy' | 'feed';

/** Íconos grandes para los estados vacíos / de error (reemplazan a los emojis). */
export function StateIcon({ name, size = 40, color = colors.ink, accent = colors.cherry }: { name: StateIconName; size?: number; color?: string; accent?: string }) {
  const stroke = { fill: 'none', stroke: color, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      {name === 'cards' && (<G><Rect x={5} y={9} width={16} height={23} rx={3} {...stroke} transform="rotate(-10 13 20)" /><Rect x={19} y={8} width={16} height={23} rx={3} fill={accent} stroke={color} strokeWidth={2.2} transform="rotate(10 27 20)" /></G>)}
      {name === 'plug' && (<G><Path d="M14 6v8M26 6v8" {...stroke} /><Path d="M10 14h20v6a10 10 0 0 1-20 0z" {...stroke} /><Path d="M20 30v6" {...stroke} /></G>)}
      {name === 'search' && (<G><Circle cx={17} cy={17} r={9} {...stroke} /><Path d="M24 24l10 10" {...stroke} strokeWidth={3.4} stroke={accent} /></G>)}
      {name === 'people' && (<G><Circle cx={14} cy={14} r={5} {...stroke} /><Path d="M4 33c0-6 4.5-10 10-10s10 4 10 10" {...stroke} /><Circle cx={27} cy={15} r={4.2} {...stroke} stroke={accent} /><Path d="M25 24c5.5-1 11 2 11 9" {...stroke} stroke={accent} /></G>)}
      {name === 'trophy' && (<G><Path d="M12 6h16v9a8 8 0 0 1-16 0z" {...stroke} /><Path d="M12 9H6c0 6 3 9 6.5 9.5M28 9h6c0 6-3 9-6.5 9.5" {...stroke} /><Path d="M20 23v6M14 34h12M16 29h8" {...stroke} stroke={accent} /></G>)}
      {name === 'feed' && (<G><Path d="M6 8h28a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H18l-8 7v-7H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z" {...stroke} /><Path d="M11 15h18M11 21h11" {...stroke} stroke={accent} /></G>)}
    </Svg>
  );
}
