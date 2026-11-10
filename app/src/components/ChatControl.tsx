import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, hardShadow } from '../theme';
import { CHAT_PRESETS } from '../store';

export const CHAT_MAX = 80;

/** Icono de globo de diálogo. */
function ChatIcon({ size = 22, color = colors.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill={color} />
      <Path d="M7 9.5h10M7 12.5h6" stroke={colors.paper} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/** Botón redondo del chat, pensado para ir junto al mazo. */
export function ChatButton({ open, onPress, size = 44 }: { open: boolean; onPress: () => void; size?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel="Chat de la mesa" style={({ pressed }) => [{ width: size, height: size, borderRadius: 10, backgroundColor: open ? colors.mustard : colors.paper, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }] }, hardShadow as object]}>
      <ChatIcon size={size * 0.5} />
    </Pressable>
  );
}

interface PanelProps { onSend: (m: { k: number } | { text: string }) => void; onClose: () => void }

/** Panel del chat: mensajes rápidos de un toque y una línea para escribir. */
export function ChatPanel({ onSend, onClose }: PanelProps) {
  const [text, setText] = useState('');
  const send = () => {
    const t = text.replace(/\s+/g, ' ').trim();
    if (!t) return;
    onSend({ text: t.slice(0, CHAT_MAX) });
    setText('');
  };
  return (
    <View style={[{ backgroundColor: colors.paperDark, borderWidth: 2, borderColor: colors.ink, borderRadius: 10, padding: 10, gap: 8 }, hardShadow as object]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ChatIcon size={18} />
        <Text style={{ fontFamily: fonts.display, fontSize: 18, color: colors.ink, flex: 1 }}>Chat de la mesa</Text>
        <Pressable onPress={onClose} hitSlop={10} style={{ paddingHorizontal: 8, paddingVertical: 2 }}><Text style={{ fontFamily: fonts.monoBold, fontSize: 18, color: colors.ink }}>✕</Text></Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {CHAT_PRESETS.map((t, k) => (
          <Pressable key={k} onPress={() => onSend({ k })} style={({ pressed }) => [{ backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 14, transform: [{ translateY: pressed ? 1 : 0 }] }]}>
            <Text style={{ fontFamily: fonts.monoBold, fontSize: 13, color: colors.ink }}>{t}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={send}
          maxLength={CHAT_MAX}
          returnKeyType="send"
          placeholder="Escribe un mensaje…"
          placeholderTextColor={colors.mute}
          autoCorrect={false}
          style={{ flex: 1, fontFamily: fonts.mono, fontSize: 15, color: colors.ink, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}
        />
        <Pressable onPress={send} disabled={!text.trim()} style={({ pressed }) => [{ backgroundColor: colors.cherry, borderWidth: 2, borderColor: colors.ink, borderRadius: 8, paddingVertical: 9, paddingHorizontal: 14, opacity: text.trim() ? 1 : 0.45, transform: [{ translateY: pressed ? 1 : 0 }] }]}>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: 13, color: colors.paper }}>ENVIAR</Text>
        </Pressable>
      </View>
      <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.ink, opacity: 0.6 }}>{text.length}/{CHAT_MAX} · lo ven todos en la mesa</Text>
    </View>
  );
}
