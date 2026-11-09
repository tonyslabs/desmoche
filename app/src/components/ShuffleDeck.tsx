import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { PlayingCard } from './PlayingCard';

const ND = Platform.OS !== 'web';
const N = 14;
const SCALE = 0.9;

/** Mazo que se baraja cada vez que `pulse` cambia (corte + riffle). Ilusión visual para todos los jugadores. */
export function ShuffleDeck({ pulse }: { pulse: number }) {
  const cards = useRef(Array.from({ length: N }, () => ({ x: new Animated.Value(0), y: new Animated.Value(0), r: new Animated.Value(0) }))).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; } // no animar al montar
    const half = N / 2;
    const split = cards.map((c, i) => {
      const left = i < half;
      return Animated.parallel([
        Animated.timing(c.x, { toValue: (left ? -1 : 1) * 56, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: ND }),
        Animated.timing(c.y, { toValue: -(i % half) * 1.4, duration: 260, useNativeDriver: ND }),
        Animated.timing(c.r, { toValue: (left ? -1 : 1) * 8, duration: 260, useNativeDriver: ND }),
      ]);
    });
    const merge = cards.map((c, i) => {
      const left = i < half;
      const order = (i % half) * 2 + (left ? 0 : 1);
      return Animated.sequence([
        Animated.delay(order * 30),
        Animated.parallel([
          Animated.timing(c.x, { toValue: 0, duration: 170, easing: Easing.in(Easing.quad), useNativeDriver: ND }),
          Animated.timing(c.y, { toValue: -order * 1.2, duration: 170, useNativeDriver: ND }),
          Animated.timing(c.r, { toValue: 0, duration: 170, useNativeDriver: ND }),
        ]),
      ]);
    });
    const anim = Animated.sequence([Animated.parallel(split), Animated.parallel(merge)]);
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  return (
    <View style={{ width: 64 * SCALE + 130, height: 92 * SCALE + 24, alignItems: 'center', justifyContent: 'center' }}>
      {cards.map((c, i) => (
        <Animated.View key={i} style={{ position: 'absolute', transform: [{ translateX: c.x }, { translateY: c.y }, { rotate: c.r.interpolate({ inputRange: [-10, 10], outputRange: ['-10deg', '10deg'] }) }] }}>
          <PlayingCard id={null} faceDown scale={SCALE} />
        </Animated.View>
      ))}
    </View>
  );
}
