import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, fonts, hardShadow, radius, space } from '../theme';

export function Btn({ label, onPress, tone = 'ink', disabled, style }: { label: string; onPress: () => void; tone?: 'ink' | 'cherry' | 'mustard' | 'ghost'; disabled?: boolean; style?: ViewStyle }) {
  const s = styles();
  const bg = tone === 'ink' ? colors.ink : tone === 'cherry' ? colors.cherry : tone === 'mustard' ? colors.mustard : 'transparent';
  const fg = tone === 'mustard' ? colors.ink : tone === 'ghost' ? colors.paper : colors.paper;
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [s.btn, hardShadow as object, { backgroundColor: bg, opacity: disabled ? 0.4 : 1, transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }], borderColor: tone === 'ghost' ? colors.paper : colors.ink }, style]}>
      <Text style={[s.btnText, { color: fg }]}>{label.toUpperCase()}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  const s = styles();
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: space.m }}>
      <Text style={s.label}>{label.toUpperCase()}</Text>
      <TextInput placeholderTextColor="rgba(20,17,15,0.42)" autoCapitalize="none" autoCorrect={false} {...rest} style={[s.input, style]} />
    </View>
  );
}

export const Title = ({ children, size = 44 }: { children: React.ReactNode; size?: number }) => (
  <Text style={{ fontFamily: fonts.display, fontSize: size, color: colors.paper, letterSpacing: -1, lineHeight: size * 1.02 }}>{children}</Text>
);
export const Mono = ({ children, color = colors.chalk, size = 13 }: { children: React.ReactNode; color?: string; size?: number }) => (
  <Text style={{ fontFamily: fonts.mono, fontSize: size, color }}>{children}</Text>
);

export function ErrorBar({ msg }: { msg: string | null }) {
  const s = styles();
  if (!msg) return null;
  return <View style={s.err}><Text style={{ fontFamily: fonts.monoBold, color: colors.paper, fontSize: 13 }}>✕ {msg}</Text></View>;
}

export function Chip({ label, on, onPress, small, dark }: { label: string; on: boolean; onPress: () => void; small?: boolean; dark?: boolean }) {
  const s = styles();
  // dark = sobre el fieltro: papel/mostaza; claro = sobre papel: tinta
  const bg = dark ? (on ? colors.mustard : 'rgba(10,8,7,0.35)') : on ? colors.ink : 'transparent';
  const border = dark ? (on ? colors.ink : colors.paper) : colors.ink;
  const fg = dark ? (on ? colors.ink : colors.paper) : on ? colors.mustard : colors.ink;
  return (
    <Pressable onPress={onPress} style={[s.chip, { backgroundColor: bg, borderColor: border }, small && { paddingVertical: 5, paddingHorizontal: 10, minHeight: 34 }]}>
      <Text style={[s.chipText, { color: fg }, small && { fontSize: 11 }]}>{on ? '✓ ' : ''}{label}</Text>
    </Pressable>
  );
}

/** Panel de papel con sombra dura, sobre el fieltro. */
export function Panel({ title, tag, children }: { title: string; tag?: string; children: React.ReactNode }) {
  const s = styles();
  return (
    <View style={[s.panel, hardShadow as object]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: space.s }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 24, color: colors.ink, flex: 1, letterSpacing: -0.5 }}>{title}</Text>
        {tag ? <Text style={{ fontFamily: fonts.monoBold, fontSize: 11, color: colors.cherry, letterSpacing: 1 }}>{tag}</Text> : null}
      </View>
      {children}
    </View>
  );
}

// los estilos se arman al renderizar: el tema (colores) cambia en caliente. Los controles llevan SIEMPRE el estilo casino.
const styles = () => StyleSheet.create({
  chip: { paddingVertical: 8, paddingHorizontal: 12, minHeight: 40, borderWidth: 2, borderRadius: radius.s, justifyContent: 'center' },
  chipText: { fontFamily: fonts.monoBold, fontSize: 12, letterSpacing: 0.5 },
  panel: { backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, padding: space.m, borderRadius: radius.s },
  btn: { paddingVertical: 12, paddingHorizontal: 18, minHeight: 40, borderWidth: 2, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: fonts.monoBold, fontSize: 14, letterSpacing: 1 },
  label: { fontFamily: fonts.mono, fontSize: 11, color: colors.mustard, marginBottom: 4, letterSpacing: 1 },
  input: { fontFamily: fonts.mono, fontSize: 16, color: colors.ink, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, paddingHorizontal: 12, paddingVertical: 10 },
  err: { backgroundColor: colors.cherry, borderWidth: 2, borderColor: colors.ink, padding: 10, borderRadius: radius.s, marginBottom: space.m },
});
