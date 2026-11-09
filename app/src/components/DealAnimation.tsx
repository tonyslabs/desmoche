import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { PlayingCard, CARD_H, CARD_W } from './PlayingCard';
import { Halftone } from './Halftone';
import { colors, fonts } from '../theme';

const ND = Platform.OS !== 'web'; // driver nativo salvo en web
const SHUFFLE_CARDS = 12;
const SCALE = 0.85;

interface Props { names: string[]; meIndex: number; perPlayer: number; skipShuffle?: boolean; onDone: () => void }

/** Barajado (corte + riffle x2) y reparto carta a carta hacia cada jugador. Se salta tocando. */
export function DealAnimation({ names, meIndex, perPlayer, skipShuffle, onDone }: Props) {
  const { width, height } = useWindowDimensions();
  const n = names.length;
  const done = useRef(false);
  const finish = () => { if (!done.current) { done.current = true; onDone(); } };

  // --- barajado ---
  const sh = useRef(Array.from({ length: SHUFFLE_CARDS }, () => ({ x: new Animated.Value(0), y: new Animated.Value(0), r: new Animated.Value(0) }))).current;
  // --- reparto ---
  const total = perPlayer * n;
  const fly = useRef(Array.from({ length: total }, () => ({ p: new Animated.Value(0), o: new Animated.Value(0) }))).current;
  const fade = useRef(new Animated.Value(1)).current;
  const titleOp = useRef(new Animated.Value(1)).current;

  // destinos: yo abajo al centro, rivales repartidos arriba
  const targets = useMemo(() => {
    const rivals = Array.from({ length: n }, (_, i) => i).filter(i => i !== meIndex);
    const pos: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (i === meIndex) pos[i] = { x: 0, y: height * 0.32 };
      else {
        const k = rivals.indexOf(i);
        const span = Math.min(width * 0.7, 520);
        pos[i] = { x: rivals.length === 1 ? 0 : -span / 2 + (span * k) / (rivals.length - 1), y: -height * 0.3 };
      }
    }
    return pos;
  }, [n, meIndex, width, height]);
  const jitter = useMemo(() => Array.from({ length: total }, () => ({ dx: (Math.random() - 0.5) * 36, dy: (Math.random() - 0.5) * 14, rot: (Math.random() - 0.5) * 40 })), [total]);

  useEffect(() => {
    // un riffle: dos mitades se separan y se intercalan carta a carta
    const half = SHUFFLE_CARDS / 2;
    const riffle = (strength: number) => {
      const split = sh.map((c, i) => {
        const left = i < half;
        return Animated.parallel([
          Animated.timing(c.x, { toValue: (left ? -1 : 1) * 62 * strength, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: ND }),
          Animated.timing(c.y, { toValue: -(i % half) * 1.5, duration: 320, useNativeDriver: ND }),
          Animated.timing(c.r, { toValue: (left ? -1 : 1) * 7, duration: 320, useNativeDriver: ND }),
        ]);
      });
      const merge = sh.map((c, i) => {
        const left = i < half;
        const order = (i % half) * 2 + (left ? 0 : 1); // intercalado
        return Animated.sequence([
          Animated.delay(order * 38),
          Animated.parallel([
            Animated.timing(c.x, { toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: ND }),
            Animated.timing(c.y, { toValue: -order * 1.3, duration: 200, useNativeDriver: ND }),
            Animated.timing(c.r, { toValue: 0, duration: 200, useNativeDriver: ND }),
          ]),
        ]);
      });
      return Animated.sequence([Animated.parallel(split), Animated.parallel(merge)]);
    };

    const deal = Animated.parallel(
      fly.map((f, i) =>
        Animated.sequence([
          Animated.delay(i * 70),
          Animated.parallel([
            Animated.timing(f.o, { toValue: 1, duration: 40, useNativeDriver: ND }),
            Animated.timing(f.p, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: ND }),
          ]),
          Animated.timing(f.o, { toValue: 0, duration: 140, useNativeDriver: ND }),
        ]),
      ),
    );

    const anim = Animated.sequence([
      Animated.delay(250),
      ...(skipShuffle ? [] : [riffle(1), Animated.delay(120), riffle(1.25), Animated.delay(150)]),
      Animated.timing(titleOp, { toValue: 0, duration: 120, useNativeDriver: ND }),
      deal,
      Animated.delay(150),
      Animated.timing(fade, { toValue: 0, duration: 260, useNativeDriver: ND }),
    ]);
    anim.start(finish);
    return () => anim.stop();
  }, []);

  const cw = CARD_W * SCALE, ch = CARD_H * SCALE;
  const centerStyle = { position: 'absolute' as const, left: width / 2 - cw / 2, top: height / 2 - ch / 2 };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, backgroundColor: colors.felt, zIndex: 50 }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={finish}>
        <Halftone />
        {/* nombres de cada jugador en su sitio */}
        {names.map((nm, i) => (
          <View key={i} style={{ position: 'absolute', left: width / 2 + targets[i].x - 70, top: height / 2 + targets[i].y + (i === meIndex ? 36 : -64), width: 140, alignItems: 'center' }}>
            <Text style={{ fontFamily: fonts.displayMid, fontSize: 18, color: i === meIndex ? colors.mustard : colors.paper }}>{i === meIndex ? 'Tú' : nm}</Text>
          </View>
        ))}
        {/* mazo barajándose */}
        {sh.map((c, i) => (
          <Animated.View key={i} style={[centerStyle, { transform: [{ translateX: c.x }, { translateY: c.y }, { rotate: c.r.interpolate({ inputRange: [-10, 10], outputRange: ['-10deg', '10deg'] }) }], }]}>
            <PlayingCard id={null} faceDown scale={SCALE} />
          </Animated.View>
        ))}
        {/* cartas volando al repartir */}
        {fly.map((f, i) => {
          const player = i % n;
          const tg = targets[player];
          const spreadX = ((Math.floor(i / n) - (perPlayer - 1) / 2) * (player === meIndex ? 20 : 8));
          return (
            <Animated.View key={'f' + i} style={[centerStyle, {
              opacity: f.o,
              transform: [
                { translateX: f.p.interpolate({ inputRange: [0, 1], outputRange: [0, tg.x + spreadX + jitter[i].dx * 0.3] }) },
                { translateY: f.p.interpolate({ inputRange: [0, 1], outputRange: [0, tg.y + jitter[i].dy] }) },
                { rotate: f.p.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${jitter[i].rot}deg`] }) },
                { scale: f.p.interpolate({ inputRange: [0, 1], outputRange: [1, player === meIndex ? 1 : 0.7] }) },
              ],
            }]}>
              <PlayingCard id={null} faceDown scale={SCALE} />
            </Animated.View>
          );
        })}
        <Animated.View style={{ position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center', opacity: titleOp }}>
          <Text style={{ fontFamily: fonts.monoBold, color: colors.mustard, fontSize: 14, letterSpacing: 2 }}>{skipShuffle ? 'REPARTIENDO…' : 'BARAJANDO…'}</Text>
        </Animated.View>
        <View style={{ position: 'absolute', top: 16, right: 16 }}>
          <Text style={{ fontFamily: fonts.mono, color: colors.chalk, fontSize: 11, opacity: 0.6 }}>toca para saltar</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}
