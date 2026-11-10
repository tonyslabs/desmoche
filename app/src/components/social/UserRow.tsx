import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { UserCard } from '../../api/social';
import { colors, fonts, hardShadow, radius } from '../../theme';
import { UserAvatar } from './UserAvatar';

/** Fila de persona: avatar, nombre, @usuario y acciones a la derecha. Si hay onPress, la fila abre el perfil. */
export function UserRow({ user, onPress, children }: { user: UserCard; onPress?: () => void; children?: React.ReactNode }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, padding: 10 }, hardShadow as object]}>
      <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ flex: 1, minWidth: 150, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.7 : 1 })}>
        <UserAvatar name={user.name} avatar={user.avatar} size="s" />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.displayMid, fontSize: 17, color: colors.ink }}>{user.name}</Text>
          <Text numberOfLines={1} style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.ink, opacity: 0.6 }}>@{user.username}</Text>
        </View>
      </Pressable>
      {children ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{children}</View> : null}
    </View>
  );
}
