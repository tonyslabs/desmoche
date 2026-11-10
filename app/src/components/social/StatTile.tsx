import React from 'react';
import { Text, View } from 'react-native';
import { colors, fonts, hardShadow, radius } from '../../theme';

/** Ficha de estadística estilo casino: borde de tinta, sombra dura. Ancho lo decide quien la coloca. */
export function StatTile({ label, value, hint, accent, width }: { label: string; value: string; hint?: string; accent?: boolean; width?: number | string }) {
  return (
    <View style={[{ width: width as number, minHeight: 74, backgroundColor: accent ? colors.mustard : colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, paddingVertical: 10, paddingHorizontal: 12, justifyContent: 'center' }, hardShadow as object]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.display, fontSize: 28, color: colors.ink, letterSpacing: -1 }}>{value}</Text>
      <Text style={{ fontFamily: fonts.monoBold, fontSize: 10, color: colors.ink, opacity: 0.7, letterSpacing: 0.8, marginTop: 2 }}>{label.toUpperCase()}</Text>
      {hint ? <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.ink, opacity: 0.55, marginTop: 1 }}>{hint}</Text> : null}
    </View>
  );
}
