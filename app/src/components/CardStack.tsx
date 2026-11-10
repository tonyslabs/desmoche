import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { CARD_H, CARD_W, PlayingCard } from './PlayingCard';

const ND = Platform.OS !== 'web';
const MAX_LAYERS = 7; // cartas dibujadas debajo de la de arriba

/** Número pseudoaleatorio estable en [-1, 1] a partir de un entero (la pila no "baila" al cambiar el conteo). */
const jitter = (n: number, salt: number) => {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

interface Props {
  count: number; // cartas en la pila
  top?: string | null; // carta visible arriba (descarte); sin id = pila boca abajo (mazo)
  faceDown?: boolean;
  scale: number;
  salt: number; // distingue las imperfecciones del mazo y del descarte
  animKey: string | number; // cuando cambia, la carta de arriba cae/se acomoda con animación
  selected?: boolean;
  dim?: boolean;
  onPress?: () => void;
}

/** Pila de cartas con imperfecciones: cada carta con su propio desvío y giro; la de arriba aterriza animada. */
export function CardStack({ count, top, faceDown, scale, salt, animKey, selected, dim, onPress }: Props) {
  const w = CARD_W * scale, h = CARD_H * scale;
  const layers = Math.max(0, Math.min(count - 1, MAX_LAYERS));
  const pad = 6 * scale; // margen para que los desvíos no se salgan de la caja
  const drop = useRef(new Animated.Value(0)).current;
  const flight = useRef(new Animated.Value(0)).current;
  const previous = useRef({ count, animKey, scale, salt, faceDown });
  const [outgoing, setOutgoing] = useState<typeof previous.current | null>(null);
  const animation = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = { count, animKey, scale, salt, faceDown };
    const drawing = !!faceDown && count < before.count;
    if (!drawing && before.animKey === animKey) return;
    animation.current?.stop();
    setOutgoing(drawing ? before : null);
    flight.setValue(0);
    drop.setValue(count > 0 ? 1 : 0);
    const landing = Animated.spring(drop, {
      toValue: 0, stiffness: 230, damping: 18, mass: 0.85,
      useNativeDriver: ND, isInteraction: false,
    });
    animation.current = drawing ? Animated.sequence([
      Animated.timing(flight, {
        toValue: 1, duration: 170, easing: Easing.out(Easing.cubic),
        useNativeDriver: ND, isInteraction: false,
      }),
      landing,
    ]) : landing;
    animation.current.start(({ finished }) => {
      if (finished) setOutgoing(null);
    });
  }, [count, animKey, scale, salt, faceDown, drop, flight]);
  useEffect(() => () => {
    animation.current?.stop();
    drop.stopAnimation();
    flight.stopAnimation();
  }, [drop, flight]);

  const topSeed = count;
  const topRot = jitter(topSeed, salt) * 3.2;
  const dropRot = jitter(topSeed, salt + 9) * 14;

  return (
    <View style={{ width: w + pad * 2, height: h + pad * 2 + layers * 0.9 * scale }}>
      {Array.from({ length: layers }, (_, k) => {
        const depth = layers - k; // k=0 es la de más abajo
        const seed = count - depth; // atada a su posición real en la pila
        return (
          <View key={k} pointerEvents="none" style={{
            position: 'absolute', left: pad, top: pad + (layers - depth) * 0.9 * scale,
            transform: [{ translateX: jitter(seed, salt + 1) * 3.2 * scale }, { translateY: jitter(seed, salt + 2) * 1.6 * scale }, { rotate: `${jitter(seed, salt + 3) * 5}deg` }],
          }}>
            <PlayingCard id={null} faceDown={faceDown} scale={scale} />
          </View>
        );
      })}
      {count > 0 && (
        <Animated.View pointerEvents="none" style={{
          position: 'absolute', left: pad + 3 * scale, top: pad + layers * 0.9 * scale + 5 * scale,
          width: w - 3 * scale, height: h - 3 * scale, borderRadius: 6 * scale,
          backgroundColor: '#000',
          opacity: drop.interpolate({ inputRange: [0, 1], outputRange: [0.22, 0.03], extrapolate: 'clamp' }),
          transform: [{ scale: drop.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }) }],
        }} />
      )}
      {count > 0 && (
        <Animated.View style={{
          position: 'absolute', left: pad, top: pad + layers * 0.9 * scale,
          opacity: outgoing ? flight : 1,
          transform: [
            { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [0, -22 * scale] }) },
            { rotate: drop.interpolate({ inputRange: [0, 1], outputRange: [`${topRot}deg`, `${topRot + dropRot}deg`] }) },
            { scale: drop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
          ],
        }}>
          <PlayingCard id={top ?? null} faceDown={faceDown} scale={scale} selected={selected} dim={dim} onPress={onPress} />
        </Animated.View>
      )}
      {outgoing && (
        <Animated.View pointerEvents="none" style={{
          position: 'absolute', left: 6 * outgoing.scale,
          top: 6 * outgoing.scale + Math.max(0, Math.min(outgoing.count - 1, MAX_LAYERS)) * 0.9 * outgoing.scale,
          opacity: flight.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 0.85, 0] }),
          transform: [
            { translateY: flight.interpolate({ inputRange: [0, 1], outputRange: [0, -38 * outgoing.scale] }) },
            { translateX: flight.interpolate({ inputRange: [0, 1], outputRange: [0, 9 * outgoing.scale] }) },
            { rotate: flight.interpolate({ inputRange: [0, 1], outputRange: [`${jitter(outgoing.count, outgoing.salt) * 3.2}deg`, '-9deg'] }) },
            { scale: flight.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
          ],
        }}>
          <PlayingCard id={null} faceDown={outgoing.faceDown} scale={outgoing.scale} dim={dim} />
        </Animated.View>
      )}
    </View>
  );
}
