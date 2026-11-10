import React, { useEffect, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { acceptFriend, getProfile, patchProfile, ProfileOut, removeFriend, sendFriend } from '../api/social';
import { FadeIn, Page, StateBox, joinNames, timeAgo, useLoad } from '../components/social/common';
import { getLeague, LeagueBadge, nextLeague } from '../components/social/LeagueBadge';
import { SectionTitle } from '../components/social/SectionTitle';
import { StatTile } from '../components/social/StatTile';
import { AVATAR_COLORS, UserAvatar } from '../components/social/UserAvatar';
import { Btn, ErrorBar, Field, Mono, Panel } from '../components/ui';
import { colors, fonts, hardShadow, radius, space } from '../theme';

const MAX_W = 760;
const BIO_MAX = 200;

export function ProfileScreen({ userId, onBack, onOpenProfile, embedded }: { userId?: number; onBack?: () => void; onOpenProfile?: (id: number) => void; embedded?: boolean }) {
  const mine = userId == null;
  const { width } = useWindowDimensions();
  const { data: p, error, loading, retry, reload, setData } = useLoad(() => getProfile(userId), [userId]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [av, setAv] = useState(0);
  const [saving, setSaving] = useState(false);
  const [actErr, setActErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { setEditing(false); setConfirmRemove(false); setActErr(null); }, [userId]);
  useEffect(() => { if (p && !editing) { setName(p.name); setBio(p.bio ?? ''); setAv(p.avatar); } }, [p, editing]);

  const inner = Math.min(width - space.m * 2, MAX_W);
  const cols = inner >= 520 ? 3 : 2;
  const gap = 10;
  const tileW = Math.floor((inner - gap * (cols - 1)) / cols);

  const save = async () => {
    const n = name.trim();
    if (n.length < 2) { setActErr('Poné un nombre de al menos 2 letras.'); return; }
    setSaving(true); setActErr(null);
    try { setData(await patchProfile({ display_name: n, bio: bio.slice(0, BIO_MAX), avatar: av })); setEditing(false); }
    catch (e: any) { setActErr(e.message || 'No se pudo guardar'); }
    finally { setSaving(false); }
  };

  const friendAction = async (fn: () => Promise<void>) => {
    if (!p) return;
    setBusy(true); setActErr(null);
    try { await fn(); setConfirmRemove(false); setData(await getProfile(userId)); }
    catch (e: any) { setActErr(e.message || 'No se pudo completar'); }
    finally { setBusy(false); }
  };

  const onRefresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };

  return (
    <Page embedded={embedded} title={mine ? 'Mi perfil' : 'Perfil'} onBack={onBack} maxWidth={MAX_W} refreshing={refreshing} onRefresh={onRefresh}>
      <View style={{ height: space.m }} />
      {loading && !p ? <StateBox kind="loading" msg="Cargando perfil…" /> : null}
      {error && !p ? <StateBox kind="error" msg={error === 'Error de red' ? 'No pudimos conectar. Revisá tu internet.' : error} onRetry={retry} /> : null}
      {p ? (
        <FadeIn>
          <ErrorBar msg={actErr} />
          <Header p={p} mine={mine} editing={editing} onEdit={() => setEditing(true)} />

          {mine && editing ? (
            <View style={{ marginTop: space.m }}>
              <Panel title="Editar perfil" tag="TU CARA">
                <Field label="Nombre" value={name} onChangeText={setName} maxLength={40} autoCapitalize="words" />
                <Field label={`Sobre vos (${bio.length}/${BIO_MAX})`} value={bio} onChangeText={t => setBio(t.slice(0, BIO_MAX))} multiline maxLength={BIO_MAX} placeholder="Contá algo: tu mano favorita, tu barrio…" style={{ minHeight: 84, textAlignVertical: 'top' }} />
                <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.mustard, letterSpacing: 1, marginBottom: 8 }}>ESCOGÉ TU COLOR</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: space.m }}>
                  {AVATAR_COLORS.map((_, i) => (
                    <Pressable key={i} onPress={() => setAv(i)} accessibilityLabel={`Color ${i + 1}`} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, borderWidth: 3, borderColor: av === i ? colors.cherry : 'transparent' }}>
                      <UserAvatar name={name || p.name} avatar={i} size={34} />
                    </Pressable>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                  <Btn label={saving ? 'Guardando…' : 'Guardar'} tone="cherry" onPress={save} disabled={saving} style={{ flexGrow: 1 }} />
                  <Btn label="Cancelar" tone="ink" onPress={() => { setEditing(false); setActErr(null); }} disabled={saving} style={{ flexGrow: 1 }} />
                </View>
              </Panel>
            </View>
          ) : null}

          {!mine ? (
            <View style={{ marginTop: space.m, flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              {p.friendship === 'none' && <Btn label="Agregar amigo" tone="cherry" disabled={busy} onPress={() => friendAction(() => sendFriend(p.id))} />}
              {p.friendship === 'pending_in' && <>
                <Btn label="Aceptar solicitud" tone="mustard" disabled={busy} onPress={() => friendAction(() => acceptFriend(p.id))} />
                <Btn label="Rechazar" tone="ghost" disabled={busy} onPress={() => friendAction(() => removeFriend(p.id))} />
              </>}
              {p.friendship === 'pending_out' && <>
                <Mono color={colors.mustard}>Solicitud enviada ✓</Mono>
                <Btn label="Cancelar" tone="ghost" disabled={busy} onPress={() => friendAction(() => removeFriend(p.id))} />
              </>}
              {p.friendship === 'friends' && (confirmRemove ? <>
                <Mono>¿Quitar a {p.name}?</Mono>
                <Btn label="Sí, quitar" tone="cherry" disabled={busy} onPress={() => friendAction(() => removeFriend(p.id))} />
                <Btn label="No" tone="ghost" onPress={() => setConfirmRemove(false)} />
              </> : <>
                <Mono color={colors.mustard}>★ Son amigos</Mono>
                <Btn label="Quitar amigo" tone="ghost" onPress={() => setConfirmRemove(true)} />
              </>)}
            </View>
          ) : null}

          <LeaguePanel p={p} />

          <SectionTitle>Estadísticas</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            <StatTile width={tileW} label="Partidas" value={String(p.stats.played)} />
            <StatTile width={tileW} label="Victorias" value={String(p.stats.wins)} />
            <StatTile width={tileW} label="Puntos" value={String(p.stats.points)} accent />
            <StatTile width={tileW} label="% victorias" value={`${Math.round(p.stats.win_rate * 100)}%`} />
            <StatTile width={tileW} label="Mejor mano" value={p.stats.best_stake > 0 ? `×${p.stats.best_stake}` : '—'} />
            <StatTile width={tileW} label="Puesto mundial" value={p.stats.rank_world != null ? `#${p.stats.rank_world}` : '—'} />
          </View>

          <SectionTitle>Últimas partidas</SectionTitle>
          {p.recent.length === 0 ? (
            <StateBox kind="empty" icon="cards" msg={mine ? 'Todavía no has jugado. ¡Repartí una mano y arrancá tu historia!' : `${p.name} todavía no tiene partidas.`} />
          ) : (
            <View style={{ gap: 8 }}>
              {p.recent.map((g, i) => {
                const others = g.players.filter(x => x.id !== p.id);
                return (
                  <View key={i} style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, padding: 10, minHeight: 52 }, hardShadow as object]}>
                    <View style={{ backgroundColor: g.won ? colors.mustard : colors.cherry, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, paddingHorizontal: 8, paddingVertical: 4, minWidth: 74, alignItems: 'center' }}>
                      <Text style={{ fontFamily: fonts.monoBold, fontSize: 11, color: g.won ? colors.ink : colors.paper, letterSpacing: 0.5 }}>{g.won ? 'GANÓ' : 'PERDIÓ'}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: fonts.displayMid, fontSize: 15, color: colors.ink }}>
                        Mano ×{g.stake}{others.length ? <Text style={{ fontFamily: fonts.mono, fontSize: 12 }}>  contra {joinNames(others.map(o => o.name))}</Text> : null}
                      </Text>
                      <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.ink, opacity: 0.55, marginTop: 1 }}>{timeAgo(g.at)}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
          <View style={{ height: space.m }} />
        </FadeIn>
      ) : null}
    </Page>
  );
}

function Header({ p, mine, editing, onEdit }: { p: ProfileOut; mine: boolean; editing: boolean; onEdit: () => void }) {
  return (
    <View style={[{ backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, padding: space.m, flexDirection: 'row', flexWrap: 'wrap', gap: space.m, alignItems: 'center' }, hardShadow as object]}>
      <UserAvatar name={p.name} avatar={p.avatar} size="xl" shadow />
      <View style={{ flex: 1, minWidth: 180 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 30, color: colors.ink, letterSpacing: -1, lineHeight: 32 }}>{p.name}</Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.ink, opacity: 0.6, marginTop: 2 }}>@{p.username}</Text>
        <Text style={{ fontFamily: fonts.monoBold, fontSize: 12, color: colors.cherry, marginTop: 6 }}>{p.friends_count} {p.friends_count === 1 ? 'amigo' : 'amigos'}</Text>
        {p.bio ? <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.ink, marginTop: 8, lineHeight: 19 }}>{p.bio}</Text>
          : mine ? <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink, opacity: 0.5, marginTop: 8 }}>Todavía no escribiste nada sobre vos.</Text> : null}
        {mine && !editing ? <View style={{ marginTop: 12, alignSelf: 'flex-start' }}><Btn label="Editar perfil" tone="mustard" onPress={onEdit} /></View> : null}
      </View>
    </View>
  );
}

function LeaguePanel({ p }: { p: ProfileOut }) {
  const l = p.stats.league;
  const def = getLeague(l.key);
  const nx = nextLeague(l.key);
  const hasNext = l.next_min_points != null;
  const span = hasNext ? Math.max(1, (l.next_min_points as number) - l.min_points) : 1;
  const pct = hasNext ? Math.max(0, Math.min(1, (p.stats.points - l.min_points) / span)) : 1;
  const missing = hasNext ? Math.max(0, (l.next_min_points as number) - p.stats.points) : 0;
  return (
    <View style={[{ marginTop: space.m, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, padding: space.m, flexDirection: 'row', gap: space.m, alignItems: 'center' }, hardShadow as object]}>
      <LeagueBadge leagueKey={l.key} big size={64} hideName />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.monoBold, fontSize: 10, color: colors.ink, opacity: 0.6, letterSpacing: 1 }}>LIGA</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.ink, letterSpacing: -0.5 }}>{l.name || def.name}</Text>
        <View style={{ height: 14, backgroundColor: colors.paperDark, borderWidth: 2, borderColor: colors.ink, borderRadius: 7, overflow: 'hidden', marginTop: 8 }}>
          <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: def.color }} />
        </View>
        <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.ink, opacity: 0.7, marginTop: 6 }}>
          {hasNext ? `${p.stats.points} pts · te faltan ${missing} para ${nx?.name ?? 'la siguiente'}` : `${p.stats.points} pts · ¡Llegaste a lo más alto, maestro!`}
        </Text>
      </View>
    </View>
  );
}
