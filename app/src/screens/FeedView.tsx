import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { FeedItem, getFeed } from '../api/social';
import { StateBox, timeAgo, useLoad } from '../components/social/common';
import { UserAvatar } from '../components/social/UserAvatar';
import { colors, fonts, hardShadow, radius } from '../theme';

/** Actividad reciente de mí + mis amigos. No trae scroll propio: va dentro de otra pantalla. */
export function FeedView({ game = 'desmoche', onOpenProfile }: { game?: string; onOpenProfile: (id: number) => void }) {
  const { data, error, loading, retry } = useLoad(() => getFeed(game), [game]);
  if (loading && !data) return <StateBox kind="loading" msg="Viendo qué anda pasando…" />;
  if (error && !data) return <StateBox kind="error" msg={error} onRetry={retry} />;
  if (!data || data.length === 0) return <StateBox kind="empty" icon="feed" msg="Todavía no hay movimiento. Cuando vos o tus amigos ganen una mano, aparece aquí." />;
  return (
    <View style={{ gap: 8 }}>
      {data.map(it => <Item key={it.id} it={it} onOpenProfile={onOpenProfile} />)}
    </View>
  );
}

function Item({ it, onOpenProfile }: { it: FeedItem; onOpenProfile: (id: number) => void }) {
  const others = it.players.filter(p => p.id !== it.winner.id);
  const link = { fontFamily: fonts.displayMid, color: colors.ink, textDecorationLine: 'underline' as const };
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, padding: 10, minHeight: 56 }, hardShadow as object]}>
      <Pressable onPress={() => onOpenProfile(it.winner.id)} style={{ minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' }}>
        <UserAvatar name={it.winner.name} avatar={it.winner.avatar} size="s" />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.ink, lineHeight: 19 }}>
          <Text style={link} onPress={() => onOpenProfile(it.winner.id)}>{it.winner.name}</Text> ganó una mano <Text style={{ fontFamily: fonts.monoBold, color: colors.cherry }}>×{it.stake}</Text>
          {others.length > 0 ? ' contra ' : ''}
          {others.map((o, i) => (
            <Text key={o.id}>{i > 0 ? (i === others.length - 1 ? ' y ' : ', ') : ''}<Text style={link} onPress={() => onOpenProfile(o.id)}>{o.name}</Text></Text>
          ))}
        </Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.ink, opacity: 0.55, marginTop: 2 }}>{timeAgo(it.at)}</Text>
      </View>
    </View>
  );
}
