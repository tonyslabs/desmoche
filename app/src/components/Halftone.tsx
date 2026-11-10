import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, current } from '../theme';

/** Fondo decorativo: concreto y trama nocturna de patio en clásico; puntos de risografía y viñeta en casino. */
export function Halftone({ color = colors.dots, size = 20, r = 1.7 }: { color?: string; size?: number; r?: number }) {
  const isClasico = current.name === 'clasico';
  if (isClasico) {
    const tile = size * 2.4;
    return (
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
        <Defs>
          <RadialGradient id="patio-glow" cx="50%" cy="42%" rx="68%" ry="62%">
            <Stop offset="0%" stopColor="#1B479E" stopOpacity="0.38" />
            <Stop offset="58%" stopColor="#0C2966" stopOpacity="0.12" />
            <Stop offset="100%" stopColor="#040E29" stopOpacity="0.52" />
          </RadialGradient>
          <Pattern id="patio-concrete" width={tile} height={tile} patternUnits="userSpaceOnUse">
            <Path d={`M 0 0 H ${tile} M 0 0 V ${tile}`} stroke={color} strokeWidth={0.7} strokeOpacity={0.38} fill="none" />
            <Path d={`M ${tile * 0.5} 0 V ${tile} M 0 ${tile * 0.5} H ${tile}`} stroke="#1F4AA3" strokeWidth={0.45} strokeOpacity={0.22} strokeDasharray="3 5" fill="none" />
            <Circle cx={tile * 0.22} cy={tile * 0.28} r={r * 0.75} fill={color} opacity={0.65} />
            <Circle cx={tile * 0.74} cy={tile * 0.2} r={r * 0.5} fill="#2554B0" opacity={0.35} />
            <Circle cx={tile * 0.38} cy={tile * 0.76} r={r * 0.6} fill={color} opacity={0.55} />
            <Circle cx={tile * 0.82} cy={tile * 0.68} r={r * 0.85} fill={color} opacity={0.6} />
            <Circle cx={tile * 0.14} cy={tile * 0.86} r={r * 0.45} fill="#2554B0" opacity={0.3} />
            <Circle cx={tile * 0.6} cy={tile * 0.46} r={r * 0.55} fill={color} opacity={0.5} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#patio-concrete)" />
        <Rect width="100%" height="100%" fill="url(#patio-glow)" />
      </Svg>
    );
  }

  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Defs>
        <RadialGradient id="casino-glow" cx="50%" cy="45%" rx="70%" ry="65%">
          <Stop offset="0%" stopColor="#1D6B50" stopOpacity="0.22" />
          <Stop offset="65%" stopColor="#0C3527" stopOpacity="0.08" />
          <Stop offset="100%" stopColor="#041710" stopOpacity="0.55" />
        </RadialGradient>
        <Pattern id="dots" width={size} height={size} patternUnits="userSpaceOnUse">
          <Circle cx={size / 2} cy={size / 2} r={r} fill={color} opacity={0.85} />
          <Circle cx={0} cy={0} r={r * 0.65} fill={color} opacity={0.45} />
          <Circle cx={size} cy={0} r={r * 0.65} fill={color} opacity={0.45} />
          <Circle cx={0} cy={size} r={r * 0.65} fill={color} opacity={0.45} />
          <Circle cx={size} cy={size} r={r * 0.65} fill={color} opacity={0.45} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#dots)" />
      <Rect width="100%" height="100%" fill="url(#casino-glow)" />
    </Svg>
  );
}
