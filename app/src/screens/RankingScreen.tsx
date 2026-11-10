import React, { useState } from 'react';
import { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { getRanking, RankingRow, RankingScope } from '../api/social';
import { FadeIn, Page, StateBox, useLoad } from '../components/social/common';
import { LeagueBadge } from '../components/social/LeagueBadge';
import { UserAvatar } from '../components/social/UserAvatar';
import { Btn, Chip } from '../components/ui';
import { colors, fonts, hardShadow, radius, space } from '../theme';

// Identidad de las medallas (fija, no depende del tema).
const MEDAL = { 1: '#F2C230', 2: '#C3CBD3', 3: '#C98544' } as const;

export function RankingScreen({ game = 'desmoche', onBack, onOpenProfile, embedded }: { game?: string; onBack?: () => void; onOpenProfile?: (id: number) => void; embedded?: boolean }) {
  const [scope, setScope] = useState<RankingScope>('world');
  const { data, error, loading, retry, reload } = useLoad(() => getRanking(game, scope), [game, scope]);
  const wide = useWindowDimensions().width >= 480;
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState({ y: 0, h: 0 });
  const [meY, setMeY] = useState<{ y: number; h: number } | null>(null);
  const [listY, setListY] = useState(0);
  const [bodyY, setBodyY] = useState(0);
  const [fadeY, setFadeY] = useState(0);

  const rows = data?.rows ?? [];
  const me = data?.me ?? null;
  const meInList = !!me && rows.some(r => r.id === me.id);
  // Fija abajo si no estás en la lista, o si estás pero fuera de la pantalla.
  const absY = space.m + bodyY + fadeY + listY + (meY?.y ?? 0);
  const meOffscreen = meInList && meY != null && view.h > 0 && (absY + meY.h < view.y || absY > view.y + view.h);
  const pinMe = !!me && (!meInList || meOffscreen);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setView({ y: e.nativeEvent.contentOffset.y, h: e.nativeEvent.layoutMeasurement.height });
  const refresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };
  const open = (id: number) => onOpenProfile?.(id);
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <Page
      title="Ranking"
      onBack={onBack}
      maxWidth={620}
      onBodyLayout={e => setBodyY(e.nativeEvent.layout.y)}
      onScroll={onScroll}
      refreshing={refreshing}
      onRefresh={refresh}
      headerRight={<Btn label={wide ? (loading ? '…' : '↻ Refrescar') : '↻'} tone="mustard" disabled={loading || refreshing} onPress={refresh} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />}
      footer={pinMe && me ? <FadeIn><Row r={me} me pinned onPress={() => open(me.id)} /></FadeIn> : null}
    >
      <View style={{ flexDirection: 'row', gap: 8, marginTop: space.m, marginBottom: space.m }}>
        <Chip dark label="Mundial" on={scope === 'world'} onPress={() => setScope('world')} />
        <Chip dark label="Amigos" on={scope === 'friends'} onPress={() => setScope('friends')} />
        {data ? <Text style={{ alignSelf: 'center', fontFamily: fonts.mono, fontSize: 11, color: colors.mute, marginLeft: 4 }}>{data.total} {data.total === 1 ? 'jugador' : 'jugadores'}</Text> : null}
      </View>

      {loading && !data ? <StateBox kind="loading" msg="Contando los puntos…" /> : null}
      {error && !data ? <StateBox kind="error" msg={error === 'Error de red' ? 'No pudimos conectar. Revisá tu internet.' : error} onRetry={retry} /> : null}
      {error && data ? <View style={{ marginBottom: 10 }}><StateBox kind="error" msg={`No se pudo actualizar: ${error}`} onRetry={retry} /></View> : null}

      {data && rows.length === 0 ? (
        <StateBox kind="empty" icon={scope === 'friends' ? 'people' : 'trophy'} msg={scope === 'friends' ? 'Tus amigos todavía no tienen partidas. ¡Invitalos a jugar y peleen el primer puesto!' : 'Aún nadie ha terminado una partida. ¡Sé el primero en la cima!'} />
      ) : null}

      {data && rows.length > 0 ? (
        <FadeIn key={scope} onLayout={e => setFadeY(e.nativeEvent.layout.y)}>
          <Podium rows={podium} meId={me?.id} onOpen={open} />
          {rest.length > 0 ? (
            <View style={{ gap: 8, marginTop: space.m }} onLayout={(e: LayoutChangeEvent) => setListY(e.nativeEvent.layout.y)}>
              {rest.map(r => (
                <View key={r.id} onLayout={me && r.id === me.id ? (e: LayoutChangeEvent) => setMeY({ y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }) : undefined}>
                  <Row r={r} me={r.id === me?.id} onPress={() => open(r.id)} />
                </View>
              ))}
            </View>
          ) : null}
        </FadeIn>
      ) : null}
    </Page>
  );
}

function Crown({ size }: { size: number }) {
  return (
    <Svg width={size} height={size * 0.75} viewBox="0 0 40 30">
      <Path d="M3 26 L6 8 L15 17 L20 3 L25 17 L34 8 L37 26 Z" fill={MEDAL[1]} stroke="#14110F" strokeWidth={2.5} strokeLinejoin="round" />
    </Svg>
  );
}

function Podium({ rows, meId, onOpen }: { rows: RankingRow[]; meId?: number; onOpen: (id: number) => void }) {
  const { width } = useWindowDimensions();
  const narrow = width < 480;
  const order = [rows[1], rows[0], rows[2]]; // 1.º al centro
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: narrow ? 6 : 12 }}>
      {order.map((r, i) => {
        const place = (i === 1 ? 1 : i === 0 ? 2 : 3) as 1 | 2 | 3;
        const blockH = place === 1 ? 92 : place === 2 ? 68 : 52;
        if (!r) return <View key={i} style={{ flex: 1 }} />;
        const mine = r.id === meId;
        const av = place === 1 ? (narrow ? 64 : 80) : (narrow ? 48 : 60);
        return (
          <Pressable key={r.id} onPress={() => onOpen(r.id)} style={({ pressed }) => ({ flex: 1, alignItems: 'center', minHeight: 40, opacity: pressed ? 0.75 : 1 })}>
            <View style={{ height: 26, justifyContent: 'flex-end', alignItems: 'center' }}>{place === 1 ? <Crown size={28} /> : null}</View>
            <UserAvatar name={r.name} avatar={r.avatar} size={av} ring={mine ? colors.mustard : MEDAL[place]} shadow />
            <Text numberOfLines={1} style={{ fontFamily: fonts.displayMid, fontSize: narrow ? 13 : 15, color: colors.chalk, marginTop: 8, maxWidth: '100%' }}>{r.name}{mine ? ' (vos)' : ''}</Text>
            <View style={{ marginTop: 3, backgroundColor: colors.paper, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 }}><LeagueBadge leagueKey={r.league_key} size={14} hideName /></View>
            <Text style={{ fontFamily: fonts.monoBold, fontSize: narrow ? 12 : 14, color: colors.mustard, marginTop: 3 }}>{r.points} pts</Text>
            <View style={[{ width: '100%', height: blockH, marginTop: 6, backgroundColor: MEDAL[place], borderWidth: 2, borderColor: colors.ink, borderTopLeftRadius: radius.s, borderTopRightRadius: radius.s, alignItems: 'center', justifyContent: 'center' }, hardShadow as object]}>
              <Text style={{ fontFamily: fonts.display, fontSize: place === 1 ? 44 : 34, color: '#14110F', letterSpacing: -1 }}>{place}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function Row({ r, me, pinned, onPress }: { r: RankingRow; me?: boolean; pinned?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: me ? colors.mustard : colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, opacity: pressed ? 0.8 : 1 },
        hardShadow as object,
      ]}
    >
      <Text style={{ fontFamily: fonts.display, fontSize: r.rank >= 1000 ? 14 : 20, color: colors.ink, width: 46, textAlign: 'center', letterSpacing: -0.5 }} numberOfLines={1} adjustsFontSizeToFit>{pinned ? `#${r.rank}` : r.rank}</Text>
      <UserAvatar name={r.name} avatar={r.avatar} size="s" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.displayMid, fontSize: 16, color: colors.ink }}>{r.name}{me ? ' · vos' : ''}</Text>
        <LeagueBadge leagueKey={r.league_key} size={14} />
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 20, color: me ? colors.ink : colors.cherry, letterSpacing: -0.5 }}>{r.points}<Text style={{ fontFamily: fonts.monoBold, fontSize: 10 }}> pts</Text></Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.ink, opacity: 0.65 }}>{r.wins} vic. / {r.played}</Text>
      </View>
    </Pressable>
  );
}
