import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { acceptFriend, getFriends, removeFriend, searchUsers, sendFriend, UserCard } from '../api/social';
import { FadeIn, Page, StateBox, useLoad } from '../components/social/common';
import { SectionTitle } from '../components/social/SectionTitle';
import { UserRow } from '../components/social/UserRow';
import { Btn, ErrorBar, Field, Mono } from '../components/ui';
import { colors, fonts } from '../theme';

export function FriendsScreen({ onOpenProfile, onBack, embedded }: { onOpenProfile: (id: number) => void; onBack?: () => void; embedded?: boolean }) {
  const { data, error, loading, retry, reload } = useLoad(getFriends, []);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<UserCard[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [actErr, setActErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const term = q.trim();
  const seq = useRef(0);

  const runSearch = async (t: string) => {
    const n = ++seq.current;
    setSearching(true); setSearchErr(null);
    try { const r = await searchUsers(t); if (n === seq.current) setResults(r); }
    catch (e: any) { if (n === seq.current) setSearchErr(e.message || 'No pudimos buscar'); }
    finally { if (n === seq.current) setSearching(false); }
  };

  useEffect(() => {
    if (term.length < 2) { seq.current++; setResults(null); setSearching(false); setSearchErr(null); return; }
    const h = setTimeout(() => runSearch(term), 350);
    return () => clearTimeout(h);
  }, [term]);

  const act = async (id: number, fn: () => Promise<void>) => {
    setBusy(id); setActErr(null);
    try { await fn(); await reload(); if (term.length >= 2) await runSearch(term); }
    catch (e: any) { setActErr(e.message || 'No se pudo completar'); }
    finally { setBusy(null); }
  };

  const onRefresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };

  const Actions = ({ u }: { u: UserCard }) => {
    const d = busy === u.id;
    if (u.friendship === 'none') return <Btn label="Agregar" tone="cherry" disabled={d} onPress={() => act(u.id, () => sendFriend(u.id))} />;
    if (u.friendship === 'pending_in') return <Btn label="Aceptar" tone="mustard" disabled={d} onPress={() => act(u.id, () => acceptFriend(u.id))} />;
    if (u.friendship === 'pending_out') return <Btn label="Cancelar" tone="ghost" disabled={d} onPress={() => act(u.id, () => removeFriend(u.id))} />;
    if (u.friendship === 'friends') return <Mono color={colors.ink} size={11}>★ amigos</Mono>;
    return null;
  };

  return (
    <Page embedded={embedded} title="Amigos" onBack={onBack} maxWidth={640} refreshing={refreshing} onRefresh={onRefresh}>
      <View style={{ height: 16 }} />
      <Field label="Buscar gente" value={q} onChangeText={setQ} placeholder="Nombre o @usuario (mín. 2 letras)" returnKeyType="search" />
      <ErrorBar msg={actErr} />

      {term.length >= 2 ? (
        <View style={{ gap: 8, marginBottom: 8 }}>
          {searching && results === null ? <StateBox kind="loading" msg="Buscando…" /> : null}
          {searchErr ? <StateBox kind="error" msg={searchErr} onRetry={() => runSearch(term)} /> : null}
          {!searchErr && results?.length === 0 && !searching ? <StateBox kind="empty" icon="search" msg={`Nadie se llama "${term}" por aquí. Probá con otro nombre.`} /> : null}
          {!searchErr && results?.map(u => (
            <UserRow key={u.id} user={u} onPress={() => onOpenProfile(u.id)}><Actions u={u} /></UserRow>
          ))}
        </View>
      ) : q.length > 0 ? <Mono color={colors.mute} size={11}>Escribí al menos 2 letras…</Mono> : null}

      {loading && !data ? <View style={{ marginTop: 20 }}><StateBox kind="loading" msg="Cargando amigos…" /></View> : null}
      {error && !data ? <View style={{ marginTop: 20 }}><StateBox kind="error" msg={error} onRetry={retry} /></View> : null}
      {data ? (
        <FadeIn>
          {data.incoming.length > 0 && <>
            <SectionTitle>{`Solicitudes recibidas · ${data.incoming.length}`}</SectionTitle>
            <View style={{ gap: 8 }}>
              {data.incoming.map(u => (
                <UserRow key={u.id} user={u} onPress={() => onOpenProfile(u.id)}>
                  <Btn label="Aceptar" tone="mustard" disabled={busy === u.id} onPress={() => act(u.id, () => acceptFriend(u.id))} />
                  <Btn label="Rechazar" tone="ink" disabled={busy === u.id} onPress={() => act(u.id, () => removeFriend(u.id))} />
                </UserRow>
              ))}
            </View>
          </>}
          {data.outgoing.length > 0 && <>
            <SectionTitle>{`Enviadas · ${data.outgoing.length}`}</SectionTitle>
            <View style={{ gap: 8 }}>
              {data.outgoing.map(u => (
                <UserRow key={u.id} user={u} onPress={() => onOpenProfile(u.id)}>
                  <Btn label="Cancelar" tone="ink" disabled={busy === u.id} onPress={() => act(u.id, () => removeFriend(u.id))} />
                </UserRow>
              ))}
            </View>
          </>}
          <SectionTitle>{`Mis amigos · ${data.friends.length}`}</SectionTitle>
          {data.friends.length === 0 ? (
            <StateBox kind="empty" icon="people" msg="Aún no tenés amigos agregados. Buscá a tu gente arriba y armen una partida." />
          ) : (
            <View style={{ gap: 8 }}>
              {data.friends.map(u => <UserRow key={u.id} user={u} onPress={() => onOpenProfile(u.id)} />)}
            </View>
          )}
          <Text style={{ height: 24 }} />
        </FadeIn>
      ) : null}
    </Page>
  );
}
