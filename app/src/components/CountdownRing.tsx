import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { colors, fonts } from '../theme';

const ND = Platform.OS !== 'web';

/** Cuenta regresiva de la ventana del descarte: anillo de reloj retro con marcas. Se pone roja y late al final. */
export function CountdownRing({ secsLeft, frac, active, size = 92 }: { secsLeft: number; frac: number; active: boolean; size?: number }) {
  const hot = secsLeft <= 2 && frac > 0;
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!hot) { pulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: ND }),
      Animated.timing(pulse, { toValue: 1, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: ND }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [hot]);

  const c = size / 2;
  const stroke = 8;
  const r = c - stroke - 4;
  const circ = 2 * Math.PI * r;
  const color = !active ? colors.mute : hot ? colors.cherry : colors.mustard;
  const ticks = Array.from({ length: 28 }, (_, i) => i);

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ scale: pulse }] }}>
      <Svg width={size} height={size}>
        {/* cuerpo del reloj */}
        <Circle cx={c} cy={c} r={c - 1.5} fill="#0B2A20" stroke={colors.ink} strokeWidth={3} />
        {/* marcas del dial: se apagan según pasa el tiempo */}
        {ticks.map(i => {
          const a = (i / ticks.length) * Math.PI * 2 - Math.PI / 2;
          const on = i / ticks.length < frac;
          return <Circle key={i} cx={c + Math.cos(a) * (c - 6)} cy={c + Math.sin(a) * (c - 6)} r={1.4} fill={on ? color : '#1E4A3B'} />;
        })}
        {/* pista y progreso */}
        <G rotation={-90} origin={`${c}, ${c}`}>
          <Circle cx={c} cy={c} r={r - 6} fill="none" stroke="rgba(10,8,7,0.65)" strokeWidth={stroke} />
          <Circle cx={c} cy={c} r={r - 6} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * (r - 6)}`} strokeDashoffset={`${2 * Math.PI * (r - 6) * (1 - frac)}`} />
        </G>
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: size * 0.4, color, letterSpacing: -1, lineHeight: size * 0.42 }}>{secsLeft}</Text>
      </View>
    </Animated.View>
  );
}
