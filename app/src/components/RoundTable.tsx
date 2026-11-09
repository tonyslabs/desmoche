import React from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, Ellipse, Pattern, Circle, Rect } from 'react-native-svg';
import { PlayingCard } from './PlayingCard';
import { colors, fonts } from '../theme';

export interface Seat {
  id: string;
  name: string;
  handCount?: number; // si viene, se dibujan las cartas boca abajo
  passed?: boolean;
  active?: boolean; // le toca jugar
  melds?: string[][];
  note?: string; // texto corto bajo el nombre (p. ej. votos)
  onMeldPress?: (index: number, meld: string[]) => void;
}

interface Props { seats: Seat[]; meName: string; meActive?: boolean; center: React.ReactNode; height?: number }

// Ángulos (grados, 90 = arriba) de los rivales sentados alrededor de la mesa; yo estoy abajo.
const ANGLES: Record<number, number[]> = { 1: [90], 2: [142, 38], 3: [166, 90, 14] };
const WOOD = '#2B1E15';
const WOOD_LIGHT = '#4A3626';

/** Mesa redonda (óvalo) con los rivales alrededor y el centro libre para mazo/descarte. */
export function RoundTable({ seats, meName, meActive, center, height }: Props) {
  const { width, height: winH } = useWindowDimensions();
  const W = Math.min(width - 16, 1000);
  const narrow = W < 560;
  const H = height ?? Math.max(narrow ? 330 : 360, Math.min(winH * 0.52, 560));
  const rx = W / 2 - 4, ry = H / 2 - 4, cx = W / 2, cy = H / 2;
  const SW = narrow ? 126 : 200;
  const cardScale = narrow ? 0.3 : 0.4;
  const meldScale = narrow ? 0.28 : 0.36;
  const angles = ANGLES[Math.min(seats.length, 3)] ?? ANGLES[3];
  const fx = narrow ? 0.64 : 0.7, fy = 0.66;

  return (
    <View style={{ width: W, height: H, alignSelf: 'center' }}>
      <Svg width={W} height={H} style={{ position: 'absolute' }}>
        <Defs>
          <Pattern id="felt-dots" width="14" height="14" patternUnits="userSpaceOnUse">
            <Circle cx="7" cy="7" r="1.2" fill="#13503C" />
          </Pattern>
        </Defs>
        <Ellipse cx={cx} cy={cy + 4} rx={rx} ry={ry} fill="#0A0807" opacity={0.55} />
        <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={WOOD} />
        <Ellipse cx={cx} cy={cy} rx={rx - 4} ry={ry - 4} fill="none" stroke={WOOD_LIGHT} strokeWidth={2} />
        <Ellipse cx={cx} cy={cy} rx={rx - 16} ry={ry - 16} fill={colors.feltLight} />
        <Ellipse cx={cx} cy={cy} rx={rx - 16} ry={ry - 16} fill="url(#felt-dots)" />
        <Ellipse cx={cx} cy={cy} rx={rx - 16} ry={ry - 16} fill="none" stroke="#0A2E22" strokeWidth={3} />
        <Ellipse cx={cx} cy={cy} rx={rx - 48} ry={ry - 48} fill="none" stroke={colors.mustard} strokeWidth={1} opacity={0.18} strokeDasharray="3 6" />
      </Svg>

      {/* rivales */}
      {seats.map((s, i) => {
        const a = ((angles[i] ?? 90) * Math.PI) / 180;
        const x = cx + fx * Math.cos(a) * rx;
        const y = cy - fy * Math.sin(a) * ry;
        const left = Math.max(2, Math.min(W - SW - 2, x - SW / 2));
        const n = Math.min(s.handCount ?? 0, 12);
        const overlap = (64 * cardScale) * 0.62;
        return (
          <View key={s.id} style={{ position: 'absolute', left, top: Math.max(4, y - 28), width: SW, alignItems: 'center', opacity: s.passed ? 0.45 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {s.active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mustard }} />}
              <Text numberOfLines={1} style={{ fontFamily: fonts.displayMid, fontSize: narrow ? 14 : 18, color: s.active ? colors.mustard : colors.paper, maxWidth: SW - 20 }}>{s.name}</Text>
            </View>
            {s.note ? <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.chalk, marginTop: 1 }}>{s.note}</Text> : null}
            {s.handCount !== undefined && (
              <>
                <View style={{ flexDirection: 'row', marginTop: 4, height: 92 * cardScale + 3, width: overlap * (n - 1) + 64 * cardScale + 3, justifyContent: 'flex-start' }}>
                  {Array.from({ length: n }).map((_, k) => (
                    <View key={k} style={{ position: 'absolute', left: k * overlap }}><PlayingCard id={null} faceDown scale={cardScale} /></View>
                  ))}
                </View>
                <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.chalk, marginTop: 1 }}>
                  {s.handCount} en mano{s.passed ? ' · pasó' : ''}
                </Text>
              </>
            )}
            {s.melds && s.melds.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5, marginTop: 4 }}>
                {s.melds.map((m, mi) => (
                  <View key={mi} style={{ flexDirection: 'row' }}>
                    {m.map((c, k) => (
                      <View key={c} style={{ marginLeft: k ? -64 * meldScale * 0.55 : 0 }}>
                        <PlayingCard id={c} scale={meldScale} onPress={s.onMeldPress ? () => s.onMeldPress!(mi, m) : undefined} />
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}

      {/* centro: mazo y descarte */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: cy - 62 + (seats.length === 1 ? 20 : 8), alignItems: 'center' }}>{center}</View>

      {/* yo, abajo */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 18, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(10,8,7,0.55)', paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12 }}>
          {meActive && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mustard }} />}
          <Text style={{ fontFamily: fonts.displayMid, fontSize: 15, color: meActive ? colors.mustard : colors.paper }}>{meName} (tú)</Text>
        </View>
      </View>
    </View>
  );
}
