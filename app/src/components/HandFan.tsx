import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Text, View } from 'react-native';
import { CARD_H, CARD_W, PlayingCard } from './PlayingCard';
import { fanLayout } from './fan';
import { colors, fonts } from '../theme';

const ND = Platform.OS !== 'web';
const LIFT = 18; // aire arriba para las cartas elegidas, que suben

interface Props {
  ids: string[];
  scale: number; // tamaño máximo de carta; se reduce solo si el abanico no cabe
  availW: number;
  selected: string[];
  onToggle?: (id: string) => void;
  dim?: boolean;
  pending?: string | null; // carta levantada
  received?: string | null; // carta recibida en el cambio
}

/** Mi mano: abanico curvo, como se sostiene en la mano. Las cartas elegidas suben a lo largo de su propio eje. */
export function HandFan({ ids, scale, availW, selected, onToggle, dim, pending, received }: Props) {
  const motion = useRef(new Map<string, {
    x: Animated.Value; y: Animated.Value; angle: Animated.Value;
    lift: Animated.Value; entry: Animated.Value; target: number[];
  }>());
  const mounted = useRef(false);
  const n = Math.max(ids.length, 1);
  let hs = scale;
  const build = (h: number) => {
    const cw = CARD_W * h, ch = CARD_H * h;
    const R = ch * 2.6;
    const gap = cw * 0.46; // lo que asoma de cada carta (el número siempre se lee)
    const spread = Math.min(72, n > 1 ? ((gap / R) * (n - 1) * 180) / Math.PI : 0);
    return fanLayout(n, cw, ch, { R, spread });
  };
  let f = build(hs);
  while (f.w > availW && hs > 0.5) { hs -= 0.03; f = build(hs); }
  const targets = ids.map((id, k) => {
    const it = f.items[k];
    const target = [it.left, it.top + LIFT, it.phi, selected.includes(id) ? -LIFT * 0.6 : 0];
    if (!motion.current.has(id)) {
      motion.current.set(id, {
        x: new Animated.Value(target[0]), y: new Animated.Value(target[1]),
        angle: new Animated.Value(target[2]), lift: new Animated.Value(target[3]),
        entry: new Animated.Value(mounted.current ? 1 : 0), target: [],
      });
    }
    return { id, target };
  });
  useEffect(() => {
    const active = new Set(ids);
    for (const [id, values] of motion.current) {
      if (!active.has(id)) {
        [values.x, values.y, values.angle, values.lift, values.entry].forEach(v => v.stopAnimation());
        motion.current.delete(id);
      }
    }
    for (const { id, target } of targets) {
      const values = motion.current.get(id)!;
      [values.x, values.y, values.angle, values.lift].forEach((value, i) => {
        if (values.target[i] === target[i]) return;
        if (!mounted.current) value.setValue(target[i]);
        else Animated.spring(value, {
          toValue: target[i], stiffness: 190, damping: 23, mass: 0.8,
          useNativeDriver: ND, isInteraction: false,
        }).start();
      });
      if (values.target.length === 0 && mounted.current) {
        Animated.spring(values.entry, {
          toValue: 0, stiffness: 180, damping: 21, mass: 0.8,
          useNativeDriver: ND, isInteraction: false,
        }).start();
      }
      values.target = target;
    }
    mounted.current = true;
  });
  useEffect(() => () => {
    for (const values of motion.current.values()) {
      [values.x, values.y, values.angle, values.lift, values.entry].forEach(v => v.stopAnimation());
    }
  }, []);
  return (
    <View style={{ alignSelf: 'center', width: f.w, height: f.h + LIFT, opacity: dim ? 0.4 : 1 }}>
      {ids.map((id, k) => {
        const it = f.items[k];
        if (!it) return null;
        const up = selected.includes(id);
        const values = motion.current.get(id)!;
        return (
          <Animated.View key={id} style={{ position: 'absolute', left: 0, top: 0, transform: [
            { translateX: values.x }, { translateY: values.y },
            { rotate: values.angle.interpolate({ inputRange: [-180, 180], outputRange: ['-180deg', '180deg'] }) },
            { translateY: Animated.add(values.lift, values.entry.interpolate({ inputRange: [0, 1], outputRange: [0, 36 * hs] })) },
            { scale: values.entry.interpolate({ inputRange: [0, 1], outputRange: [1, 0.86] }) },
          ] }}>
            {pending === id && <Text style={{ position: 'absolute', top: -13, left: 2, zIndex: 2, fontFamily: fonts.monoBold, fontSize: 9, color: colors.cherry }}>LEVANTADA</Text>}
            {received === id && <Text style={{ position: 'absolute', top: -13, left: 2, zIndex: 2, fontFamily: fonts.monoBold, fontSize: 9, color: colors.mustard }}>RECIBIDA</Text>}
            <PlayingCard id={id} scale={hs} selected={up} onPress={onToggle ? () => onToggle(id) : undefined} />
          </Animated.View>
        );
      })}
    </View>
  );
}
