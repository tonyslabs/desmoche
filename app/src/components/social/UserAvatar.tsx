import React from 'react';
import { Text, View } from 'react-native';
import { colors, fonts, hardShadow } from '../../theme';

// Identidad, no tema: los 8 colores de avatar son fijos.
export const AVATAR_COLORS = ['#E4572E', '#F2B134', '#6BBF59', '#2FB5A5', '#3E8EDE', '#8E6BD8', '#E0709F', '#8A9BA8'];
export const avatarColor = (i: number) => AVATAR_COLORS[((i % 8) + 8) % 8];

export const initials = (name: string) =>
  name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';

export type AvatarSize = 'xs' | 's' | 'm' | 'l' | 'xl' | number;
const SIZES = { xs: 28, s: 38, m: 48, l: 72, xl: 104 };

export function UserAvatar({ name, avatar, size = 'm', ring, shadow }: { name: string; avatar: number; size?: AvatarSize; ring?: string; shadow?: boolean }) {
  const px = typeof size === 'number' ? size : SIZES[size];
  return (
    <View
      style={[
        { width: px, height: px, borderRadius: px / 2, backgroundColor: avatarColor(avatar), borderWidth: px >= 72 ? 3 : 2, borderColor: ring ?? colors.ink, alignItems: 'center', justifyContent: 'center' },
        shadow ? (hardShadow as object) : null,
      ]}
    >
      <Text style={{ fontFamily: fonts.display, fontSize: px * 0.4, color: '#14110F', letterSpacing: -0.5 }}>{initials(name)}</Text>
    </View>
  );
}
