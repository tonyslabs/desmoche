import React from 'react';
import { Text, View } from 'react-native';
import { colors, fonts } from '../../theme';

/** Título de sección sobre la mesa: texto mostaza con una regla de tinta/tiza al lado. */
export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24, marginBottom: 10 }}>
      <Text style={{ fontFamily: fonts.monoBold, fontSize: 12, color: colors.mustard, letterSpacing: 1.5 }}>{String(children).toUpperCase()}</Text>
      <View style={{ flex: 1, height: 2, backgroundColor: colors.chalk, opacity: 0.18 }} />
      {right}
    </View>
  );
}
