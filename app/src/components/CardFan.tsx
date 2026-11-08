import React from 'react';
import { View } from 'react-native';
import { PlayingCard, CARD_H, CARD_W } from './PlayingCard';

/** Abanico decorativo de cartas (portada). */
export function CardFan({ ids, scale = 1.5 }: { ids: string[]; scale?: number }) {
  const n = ids.length;
  const w = CARD_W * scale, h = CARD_H * scale;
  return (
    <View style={{ width: w + (n - 1) * w * 0.42, height: h + 40, marginBottom: 8 }}>
      {ids.map((id, i) => {
        const t = n === 1 ? 0 : i / (n - 1) - 0.5; // -0.5 .. 0.5
        return (
          <View key={id} style={{ position: 'absolute', left: i * w * 0.42, top: 20 + Math.abs(t) * 34, transform: [{ rotate: `${t * 34}deg` }] }}>
            <PlayingCard id={id} scale={scale} />
          </View>
        );
      })}
    </View>
  );
}
