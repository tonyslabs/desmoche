import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Btn, Chip, Mono } from '../components/ui';
import { Halftone } from '../components/Halftone';
import { Avatar } from '../components/RoundTable';
import { FaceIcon, SuitIcon } from '../components/Icons';
import { useStore } from '../store';
import { colors, fonts, hardShadow, space, THEME_LABELS, ThemeName } from '../theme';
import { LobbyContent } from './LobbyScreen';
import { RankingScreen } from './RankingScreen';
import { ProfileScreen } from './ProfileScreen';
import { FriendsScreen } from './FriendsScreen';
import { FeedView } from './FeedView';
import { TutorialPlayer } from '../tutorial/TutorialPlayer';
import { getGames, GameInfo } from '../api/social';

const FALLBACK_GAMES: GameInfo[] = [{ id: 'desmoche', name: 'Desmoche', tagline: 'Tríos, escaleras y mucho moche', min_players: 2, max_players: 4, status: 'live' }];

/** Inicio de la plataforma: dos apartados, Zona de juego y Perfil. En celular la barra de apartados va abajo; en pantalla ancha, arriba. */
export function HomeShell() {
  const { me, room, up, error, logout, theme, setTheme, home, setHome } = useStore();
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const inRoom = !!room; // con una sala abierta (espera) solo tiene sentido el lobby del juego

  // tutorial a pantalla completa
  if (home.tutorial && home.gameId) return <TutorialPlayer gameId={home.gameId} onExit={() => setHome({ tutorial: false })} />;

  const tab = inRoom ? 'play' : home.tab;
  const tabs = (
    <View style={{ flexDirection: 'row', gap: 8, ...(wide ? { alignSelf: 'center', width: '100%', maxWidth: 1100 } : {}) }}>
      {([['play', 'Zona de juego'], ['profile', 'Perfil']] as const).map(([key, label]) => {
        const on = tab === key;
        return (
          <Pressable key={key} disabled={inRoom} onPress={() => setHome({ tab: key })} style={({ pressed }) => [{ flex: wide ? 0 : 1, minWidth: wide ? 190 : 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 18, borderWidth: 2, borderColor: colors.ink, borderRadius: 6, backgroundColor: on ? colors.mustard : colors.paper, opacity: inRoom && !on ? 0.45 : 1, transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }] }, hardShadow as object]}>
            {key === 'play' ? <SuitIcon suit="S" size={20} /> : <FaceIcon size={20} />}
            <Text style={{ fontFamily: fonts.monoBold, fontSize: 13, letterSpacing: 0.8, color: colors.ink }}>{label.toUpperCase()}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
      <Avatar name={me?.display_name ?? '?'} size={36} />
      <View style={{ flex: 1, minWidth: 120 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.displayMid, fontSize: 17, color: colors.paper }}>{me?.display_name}</Text>
        <Mono color={up ? colors.mustard : colors.cherry} size={11}>{up ? '● en línea' : '○ reconectando…'}</Mono>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        {(Object.keys(THEME_LABELS) as ThemeName[]).map(t => <Chip key={t} dark small label={THEME_LABELS[t].name} on={theme === t} onPress={() => setTheme(t)} />)}
        <Btn label="Salir" tone="ghost" onPress={logout} style={{ paddingVertical: 6, paddingHorizontal: 12, minHeight: 34 }} />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone />
      <View style={{ paddingHorizontal: wide ? 32 : 12, paddingTop: 10, paddingBottom: 8, gap: 10 }}>
        {header}
        {wide && tabs}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: wide ? 32 : 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 1100, alignSelf: 'center', flex: 1 }}>
          {tab === 'play' ? <PlayZone wide={wide} inRoom={inRoom} /> : <ProfileZone wide={wide} />}
        </View>
      </ScrollView>
      {!wide && (
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, backgroundColor: colors.ink, borderTopWidth: 2, borderColor: colors.mustard }}>{tabs}</View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------- Zona de juego
function PlayZone({ wide, inRoom }: { wide: boolean; inRoom: boolean }) {
  const { home, setHome, error } = useStore();
  const [games, setGames] = useState<GameInfo[] | null>(null);
  useEffect(() => { getGames().then(setGames).catch(() => setGames(FALLBACK_GAMES)); }, []);
  if (inRoom) return <View style={{ paddingTop: 6 }}><LobbyContent /></View>;
  const game = games?.find(g => g.id === home.gameId) ?? (home.gameId ? FALLBACK_GAMES.find(g => g.id === home.gameId) : undefined);
  if (home.gameId && game) return <GamePage game={game} wide={wide} />;
  return (
    <View style={{ gap: space.m, paddingTop: 8 }}>
      <View>
        <Text style={{ fontFamily: fonts.display, fontSize: wide ? 44 : 32, color: colors.paper, letterSpacing: -1.5 }}>Zona de juego</Text>
        <Mono color={colors.mustard} size={13}>juegos de barrio, con tus amigos y el mundo</Mono>
      </View>
      {!!error && <Mono color={colors.cherry}>{error}</Mono>}
      {games === null ? <Mono>cargando juegos…</Mono> : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {games.map(g => <GameCard key={g.id} g={g} wide={wide} onPress={() => g.status === 'live' && setHome({ gameId: g.id, view: 'play' })} />)}
          <View style={{ flexBasis: wide ? 320 : '100%', flexGrow: 1, minHeight: 130, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.mute, borderRadius: 6, padding: 16, justifyContent: 'center', gap: 4, opacity: 0.85 }}>
            <Text style={{ fontFamily: fonts.displayMid, fontSize: 20, color: colors.chalk }}>Más juegos pronto</Text>
            <Mono color={colors.mute} size={12}>Esta plataforma está hecha para crecer: cada juego trae su tutorial y su ranking.</Mono>
          </View>
        </View>
      )}
    </View>
  );
}

function GameCard({ g, wide, onPress }: { g: GameInfo; wide: boolean; onPress: () => void }) {
  const live = g.status === 'live';
  return (
    <Pressable onPress={onPress} disabled={!live} style={({ pressed }) => [{ flexBasis: wide ? 320 : '100%', flexGrow: 1, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: 6, padding: 16, gap: 6, opacity: live ? 1 : 0.6, transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }] }, hardShadow as object]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 30, color: colors.ink, letterSpacing: -1, flex: 1 }}>{g.name}</Text>
        <View style={{ backgroundColor: live ? colors.cherry : colors.mute, borderWidth: 2, borderColor: colors.ink, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: 10, letterSpacing: 1, color: colors.paper }}>{live ? 'EN VIVO' : 'PRONTO'}</Text>
        </View>
      </View>
      <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.ink, opacity: 0.8 }}>{g.tagline}</Text>
      <Mono color={colors.mute} size={11}>{g.min_players}–{g.max_players} jugadores · cartas</Mono>
    </Pressable>
  );
}

/** Página de un juego: Jugar, Ranking y Tutorial. */
function GamePage({ game, wide }: { game: GameInfo; wide: boolean }) {
  const { home, setHome } = useStore();
  return (
    <View style={{ gap: space.m, paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Btn label="← Juegos" tone="ghost" onPress={() => setHome({ gameId: null, view: 'play' })} style={{ paddingVertical: 6, paddingHorizontal: 12, minHeight: 36 }} />
        <Text style={{ fontFamily: fonts.display, fontSize: wide ? 34 : 26, color: colors.paper, letterSpacing: -1, flex: 1 }}>{game.name}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip dark label="Jugar" on={home.view === 'play'} onPress={() => setHome({ view: 'play' })} />
        <Chip dark label="Ranking" on={home.view === 'ranking'} onPress={() => setHome({ view: 'ranking' })} />
        <Chip dark label="Tutorial" on={false} onPress={() => setHome({ tutorial: true })} />
      </View>
      {home.view === 'play' ? <LobbyContent /> : <RankingScreen game={game.id} embedded onOpenProfile={id => setHome({ tab: 'profile', profileId: id })} />}
    </View>
  );
}

// ---------------------------------------------------------------- Perfil
function ProfileZone({ wide }: { wide: boolean }) {
  const { home, setHome } = useStore();
  const open = (id: number) => setHome({ profileId: id });
  if (home.profileId != null) return <View style={{ paddingTop: 8 }}><ProfileScreen userId={home.profileId} onBack={() => setHome({ profileId: null })} onOpenProfile={open} /></View>;
  return (
    <View style={{ gap: space.m, paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {([['me', 'Mi perfil'], ['friends', 'Amigos'], ['feed', 'Actividad']] as const).map(([k, label]) => (
          <Chip key={k} dark label={label} on={home.profileView === k} onPress={() => setHome({ profileView: k })} />
        ))}
      </View>
      {home.profileView === 'me' && <ProfileScreen onOpenProfile={open} />}
      {home.profileView === 'friends' && <FriendsScreen onOpenProfile={open} />}
      {home.profileView === 'feed' && <FeedView game="desmoche" onOpenProfile={open} />}
    </View>
  );
}
