import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, fonts, hardShadow, radius, space } from '../theme';

export function Btn({ label, onPress, tone = 'ink', disabled, style }: { label: string; onPress: () => void; tone?: 'ink' | 'cherry' | 'mustard' | 'ghost'; disabled?: boolean; style?: ViewStyle }) {
  const bg = tone === 'ink' ? colors.ink : tone === 'cherry' ? colors.cherry : tone === 'mustard' ? colors.mustard : 'transparent';
  const fg = tone === 'mustard' ? colors.ink : tone === 'ghost' ? colors.paper : colors.paper;
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [s.btn, hardShadow as object, { backgroundColor: bg, opacity: disabled ? 0.4 : 1, transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }], borderColor: tone === 'ghost' ? colors.paper : colors.ink }, style]}>
      <Text style={[s.btnText, { color: fg }]}>{label.toUpperCase()}</Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: space.m }}>
      <Text style={s.label}>{label.toUpperCase()}</Text>
      <TextInput placeholderTextColor={colors.mute} autoCapitalize="none" autoCorrect={false} {...rest} style={[s.input, style]} />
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
  if (!msg) return null;
  return <View style={s.err}><Text style={{ fontFamily: fonts.monoBold, color: colors.paper, fontSize: 13 }}>✕ {msg}</Text></View>;
}

const s = StyleSheet.create({
  btn: { paddingVertical: 12, paddingHorizontal: 18, borderWidth: 2, borderRadius: radius.s, alignItems: 'center' },
  btnText: { fontFamily: fonts.monoBold, fontSize: 14, letterSpacing: 1 },
  label: { fontFamily: fonts.mono, fontSize: 11, color: colors.mustard, marginBottom: 4, letterSpacing: 1 },
  input: { fontFamily: fonts.mono, fontSize: 16, color: colors.ink, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, paddingHorizontal: 12, paddingVertical: 10 },
  err: { backgroundColor: colors.cherry, borderWidth: 2, borderColor: colors.ink, padding: 10, borderRadius: radius.s, marginBottom: space.m },
});
