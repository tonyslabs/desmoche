import React from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Pattern } from 'react-native-svg';
import { PlayingCard } from './PlayingCard';
import { colors, fonts, hardShadow } from '../theme';

export interface Seat {
  id: string;
  name: string;
  handCount?: number; // si viene, se dibujan las cartas boca abajo; si no, el asiento es un avatar
  passed?: boolean;
  left?: boolean;
  active?: boolean; // le toca jugar / baraja
  badge?: string; // ficha junto al avatar (p. ej. "B" = baraja)
  melds?: string[][];
  note?: string; // texto corto bajo el nombre
  onMeldPress?: (index: number, meld: string[]) => void;
}

interface Props {
  seats: Seat[];
  me: { name: string; active?: boolean; badge?: string; avatar?: boolean };
  center: React.ReactNode; // mazo y descarte
  actions?: React.ReactNode; // TODOS los botones de la mesa, justo debajo del mazo
  box?: { w: number; h: number }; // espacio disponible medido: la mesa se ajusta a él y no hace falta scroll
}

// Ángulos (grados, 90 = arriba) de los rivales alrededor de la mesa; yo estoy abajo.
const ANGLES: Record<number, number[]> = { 1: [90], 2: [142, 38], 3: [166, 90, 14] };
const WOOD = '#2B1E15';
const WOOD_LIGHT = '#4A3626';

const initials = (name: string) => name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';

function Avatar({ name, active, badge, size }: { name: string; active?: boolean; badge?: string; size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.paper, borderWidth: active ? 4 : 2, borderColor: active ? colors.mustard : colors.ink, alignItems: 'center', justifyContent: 'center' }, hardShadow as object]}>
        <Text style={{ fontFamily: fonts.display, fontSize: size * 0.4, color: colors.ink, letterSpacing: -1 }}>{initials(name)}</Text>
      </View>
      {badge ? (
        <View style={{ position: 'absolute', right: -8, top: -8, width: size * 0.46, height: size * 0.46, borderRadius: size * 0.23, backgroundColor: colors.cherry, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: size * 0.22, color: colors.paper }}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Mesa redonda (óvalo de madera y fieltro): rivales sentados alrededor, mazo al centro y los botones debajo del mazo. */
export function RoundTable({ seats, me, center, actions, box }: Props) {
  const { width, height: winH } = useWindowDimensions();
  const W = Math.min((box ? box.w : width) - 8, 1000);
  const narrow = W < 560;
  const H = box ? Math.max(230, box.h - 4) : narrow ? 470 : Math.max(470, Math.min(winH * 0.62, 640));
  const k = box ? Math.max(0.62, Math.min(1, H / (narrow ? 430 : 520))) : 1; // la mesa se encoge si falta alto
  const rx = W / 2 - 4, ry = H / 2 - 4, cx = W / 2, cy = H / 2;
  const SW = narrow ? 120 : 200;
  const cardScale = (narrow ? 0.3 : 0.4) * k;
  const meldScale = (narrow ? 0.3 : 0.36) * k;
  const avatar = (narrow ? 40 : 52) * k;
  const angles = ANGLES[Math.min(seats.length, 3)] ?? ANGLES[3];
  const fx = narrow ? 0.64 : 0.7, fy = 0.68;

  return (
    <View style={{ width: W, height: H, alignSelf: 'center' }}>
      <Svg width={W} height={H} style={{ position: 'absolute' }}>
        <Defs>
          <Pattern id="felt-dots" width="14" height="14" patternUnits="userSpaceOnUse">
            <Circle cx="7" cy="7" r="1.2" fill="#13503C" />
          </Pattern>
        </Defs>
        <Ellipse cx={cx} cy={cy + 5} rx={rx} ry={ry} fill="#0A0807" opacity={0.55} />
        <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={WOOD} />
        <Ellipse cx={cx} cy={cy} rx={rx - 4} ry={ry - 4} fill="none" stroke={WOOD_LIGHT} strokeWidth={2} />
        <Ellipse cx={cx} cy={cy} rx={rx - 16} ry={ry - 16} fill={colors.feltLight} />
        <Ellipse cx={cx} cy={cy} rx={rx - 16} ry={ry - 16} fill="url(#felt-dots)" />
        <Ellipse cx={cx} cy={cy} rx={rx - 16} ry={ry - 16} fill="none" stroke="#0A2E22" strokeWidth={3} />
        <Ellipse cx={cx} cy={cy} rx={rx - 52} ry={ry - 52} fill="none" stroke={colors.mustard} strokeWidth={1} opacity={0.2} strokeDasharray="3 6" />
      </Svg>

      {/* rivales */}
      {seats.map((s, i) => {
        const a = ((angles[i] ?? 90) * Math.PI) / 180;
        const x = cx + fx * Math.cos(a) * rx;
        const y = cy - fy * Math.sin(a) * ry;
        const left = Math.max(2, Math.min(W - SW - 2, x - SW / 2));
        const n = Math.min(s.handCount ?? 0, 12);
        const overlap = 64 * cardScale * 0.62;
        const dim = s.passed || s.left;
        return (
          <View key={s.id} style={{ position: 'absolute', left, top: Math.max(4, y - 30), width: SW, alignItems: 'center', opacity: dim ? 0.45 : 1 }}>
            {s.handCount === undefined ? (
              <Avatar name={s.name} active={s.active} badge={s.badge} size={avatar} />
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: s.handCount === undefined ? 6 : 0 }}>
              {s.handCount !== undefined && s.active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mustard }} />}
              <Text numberOfLines={1} style={{ fontFamily: fonts.displayMid, fontSize: narrow ? 13 : 18, color: s.active ? colors.mustard : colors.paper, maxWidth: SW - 20 }}>{s.name}</Text>
            </View>
            {s.note ? <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.chalk, marginTop: 1, textAlign: 'center' }}>{s.note}</Text> : null}
            {s.handCount !== undefined && (
              <>
                <View style={{ marginTop: 4, height: 92 * cardScale + 3, width: overlap * Math.max(n - 1, 0) + 64 * cardScale + 3 }}>
                  {Array.from({ length: n }).map((_, k) => (
                    <View key={k} style={{ position: 'absolute', left: k * overlap }}><PlayingCard id={null} faceDown scale={cardScale} /></View>
                  ))}
                </View>
                <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.chalk, marginTop: 1 }}>
                  {s.left ? 'abandonó' : `${s.handCount} en mano${s.passed ? ' · pasó' : ''}`}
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

      {/* centro: mazo/descarte y, justo debajo, TODOS los botones de la mesa */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingTop: (seats.length === 1 ? 40 : 26) * k }}>
        {center}
        {actions ? (
          <View style={{ marginTop: 8 * k + 2, width: Math.min(W * (narrow ? 0.9 : 0.6), 440), alignItems: 'center', gap: 6 }}>{actions}</View>
        ) : null}
      </View>

      {/* yo, abajo */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 8, alignItems: 'center' }}>
        {me.avatar ? (
          <View style={{ alignItems: 'center' }}>
            <Avatar name={me.name} active={me.active} badge={me.badge} size={avatar} />
            <Text style={{ fontFamily: fonts.displayMid, fontSize: 14, color: me.active ? colors.mustard : colors.paper, marginTop: 6 }}>{me.name} (tú)</Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(10,8,7,0.55)', paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12 }}>
            {me.active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mustard }} />}
            <Text style={{ fontFamily: fonts.displayMid, fontSize: 15, color: me.active ? colors.mustard : colors.paper }}>{me.name} (tú)</Text>
          </View>
        )}
      </View>
    </View>
  );
}
