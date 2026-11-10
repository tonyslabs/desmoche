import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors, fonts, hardShadow } from '../theme';
import { txt } from '../glyphs';
import { GatherIcon, SuitIcon, TriIcon } from './Icons';

const ND = Platform.OS !== 'web';

/** Icono de ordenar: barras que van de largas a cortas con una flecha. */
export function SortIcon({ size = 22, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={3} y={4} width={13} height={3} rx={1.5} fill={color} />
      <Rect x={3} y={10.5} width={9} height={3} rx={1.5} fill={color} />
      <Rect x={3} y={17} width={5} height={3} rx={1.5} fill={color} />
      <Path d="M19 5v13m0 0l-3.2-3.2M19 18l3.2-3.2" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Botón cuadrado con el icono de ordenar (estilo casino en todos los temas); abre y cierra la barra. */
export function SortButton({ open, onPress, badge }: { open: boolean; onPress: () => void; badge?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel="Ordenar mi mano" style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 10, backgroundColor: open ? colors.mustard : colors.paper, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }] }, hardShadow as object]}>
      <SortIcon color={colors.ink} />
      {badge ? (
        <View style={{ position: 'absolute', top: -7, right: -7, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.cherry, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: 10, color: colors.paper }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

interface Opt { key: string; label: string; hint: string; glyph: React.ReactNode; disabled?: boolean; onPress: () => void }

/** Un botón de la barra: sube con resorte al entrar, se hunde al tocarlo y "salta" al ejecutarse. */
function Tool({ o, index, active, onFocus }: { o: Opt; index: number; active: boolean; onFocus: () => void }) {
  const enter = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.sequence([Animated.delay(index * 45), Animated.spring(enter, { toValue: 1, friction: 6, tension: 150, useNativeDriver: ND })]);
    a.start();
    return () => a.stop();
  }, []);
  const run = () => {
    if (o.disabled) { onFocus(); return; }
    pop.setValue(0);
    Animated.sequence([
      Animated.timing(pop, { toValue: 1, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: ND }),
      Animated.spring(pop, { toValue: 0, friction: 4, tension: 220, useNativeDriver: ND }),
    ]).start();
    o.onPress();
  };
  const scale = Animated.multiply(
    enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
    Animated.multiply(press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }), pop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] })),
  );
  return (
    <Animated.View style={{ flex: 1, minWidth: 0, opacity: Animated.multiply(enter, new Animated.Value(o.disabled ? 0.5 : 1)), transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }, { scale }] }}>
      <Pressable
        onPress={run}
        onPressIn={() => { onFocus(); Animated.spring(press, { toValue: 1, friction: 7, tension: 260, useNativeDriver: ND }).start(); }}
        onPressOut={() => Animated.spring(press, { toValue: 0, friction: 6, tension: 220, useNativeDriver: ND }).start()}
        accessibilityLabel={o.label}
        style={[{ alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 2, backgroundColor: active ? colors.mustard : colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: 8 }, hardShadow as object]}
      >
        <View style={{ width: 34, height: 34, borderRadius: 8, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          {typeof o.glyph === 'string' ? <Text style={{ fontFamily: fonts.monoBold, fontSize: 15, color: colors.mustard }}>{o.glyph}</Text> : o.glyph}
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.monoBold, fontSize: 11, color: colors.ink }}>{o.label}</Text>
      </Pressable>
    </Animated.View>
  );
}

interface PanelProps {
  selCount: number;
  wide: boolean;
  onSuit: () => void;
  onRank: () => void;
  onMove: (dir: -1 | 1) => void;
  onGather: () => void;
  onClose: () => void;
}

/** Barra para ordenar la mano: todas las opciones en UNA línea recta de botones animados, con la explicación de la que tocas. */
export function SortPanel({ selCount, onSuit, onRank, onMove, onGather, onClose }: PanelProps) {
  const none = selCount === 0;
  const [focus, setFocus] = useState<string | null>(null);
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(slide, { toValue: 1, friction: 8, tension: 120, useNativeDriver: ND }).start(); }, []);
  const opts: Opt[] = [
    { key: 'suit', label: 'Por palo', glyph: <View style={{ flexDirection: 'row', gap: 1 }}><SuitIcon suit="S" size={15} color={colors.mustard} /><SuitIcon suit="H" size={15} color={colors.mustard} /></View>, hint: 'Agrupa tu mano por palo (♠ ♥ ♦ ♣), de menor a mayor.', onPress: onSuit },
    { key: 'rank', label: 'Por valor', glyph: '77', hint: 'Junta las cartas iguales: 7 7 7 · K K.', onPress: onRank },
    { key: 'left', label: 'Mover', glyph: <TriIcon dir="left" size={20} color={colors.mustard} />, hint: none ? 'Primero toca las cartas que quieras mover.' : `Mueve ${selCount === 1 ? 'la carta elegida' : 'las elegidas'} un lugar a la izquierda.`, disabled: none, onPress: () => onMove(-1) },
    { key: 'right', label: 'Mover', glyph: <TriIcon dir="right" size={20} color={colors.mustard} />, hint: none ? 'Primero toca las cartas que quieras mover.' : `Mueve ${selCount === 1 ? 'la carta elegida' : 'las elegidas'} un lugar a la derecha.`, disabled: none, onPress: () => onMove(1) },
    { key: 'gather', label: 'Juntar', glyph: <GatherIcon size={22} color={colors.mustard} />, hint: selCount < 2 ? 'Elige 2 o más cartas para pegarlas una al lado de otra.' : 'Deja las cartas elegidas una al lado de otra.', disabled: selCount < 2, onPress: onGather },
  ];
  const cur = opts.find(o => o.key === focus);
  const caption = txt(cur ? cur.hint : none ? 'Tip: toca cartas de tu mano para elegirlas y poder moverlas o juntarlas.' : `${selCount} carta${selCount === 1 ? '' : 's'} elegida${selCount === 1 ? '' : 's'}.`);
  return (
    <Animated.View style={[{ backgroundColor: colors.paperDark, borderWidth: 2, borderColor: colors.ink, borderRadius: 10, padding: 10, gap: 8, opacity: slide, transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }, hardShadow as object]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <SortIcon size={20} />
        <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink, flex: 1 }}>Ordenar mi mano</Text>
        <Pressable onPress={onClose} hitSlop={12} style={{ paddingHorizontal: 8, paddingVertical: 2 }}><Text style={{ fontFamily: fonts.monoBold, fontSize: 18, color: colors.ink }}>✕</Text></Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {opts.map((o, i) => <Tool key={o.key} o={o} index={i} active={focus === o.key} onFocus={() => setFocus(o.key)} />)}
      </View>
      <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.ink, opacity: 0.75, minHeight: 28 }}>{caption}</Text>
    </Animated.View>
  );
}
