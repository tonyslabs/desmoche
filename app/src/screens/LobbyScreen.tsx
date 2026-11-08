import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { Btn, ErrorBar, Field, Mono, Title } from '../components/ui';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

export function LobbyScreen() {
  const { me, room, up, error, send, go, logout } = useStore();
  const [code, setCode] = useState('');
  const [extend, setExtend] = useState(true);
  const [ace, setAce] = useState<'both' | 'low' | 'high'>('both');
  const isHost = room && me && room.host === String(me.id);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.felt }} contentContainerStyle={{ padding: space.l, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
      <Mono color={up ? colors.mustard : colors.cherry}>{up ? '● en línea' : '○ reconectando…'}  ·  {me?.display_name}</Mono>
      <View style={{ height: space.m }} />
      <Title>{room ? 'Sala ' + room.code : 'La mesa'}</Title>
      <View style={{ height: space.l }} />
      <ErrorBar msg={error} />
      {!room ? (
        <>
          <View style={{ backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, padding: space.m, marginBottom: space.l }}>
            <Text style={{ fontFamily: fonts.displayMid, fontSize: 18, color: colors.ink, marginBottom: 8 }}>Crear sala</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Switch value={extend} onValueChange={setExtend} trackColor={{ true: colors.cherry, false: colors.mute }} />
              <Text style={{ fontFamily: fonts.mono, color: colors.ink, marginLeft: 8, flex: 1 }}>Se puede pegar a juegos ajenos</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {(['both', 'low', 'high'] as const).map(a => (
                <Btn key={a} label={a === 'both' ? 'As: ambos' : a === 'low' ? 'As bajo' : 'As alto'} tone={ace === a ? 'cherry' : 'ghost'} onPress={() => setAce(a)} style={{ paddingHorizontal: 10 }} />
              ))}
            </View>
            <Btn label="Crear sala" tone="cherry" onPress={() => send({ t: 'create', rules: { extend_others: extend, ace } })} />
          </View>
          <Field label="Código de sala" value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={5} />
          <Btn label="Unirme" onPress={() => send({ t: 'join', code })} disabled={code.length < 5} />
        </>
      ) : (
        <>
          <Mono color={colors.mustard}>Compártele el código a tus amigos. Mínimo 2, máximo 4.</Mono>
          <View style={{ height: space.m }} />
          {room.members.map(m => (
            <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.feltLight }}>
              <Text style={{ fontFamily: fonts.displayMid, fontSize: 22, color: colors.paper, flex: 1 }}>{m.name}{m.id === room.host ? '  ★' : ''}</Text>
              <Mono color={m.connected ? colors.mustard : colors.mute}>{m.connected ? 'listo' : 'desconectado'}</Mono>
            </View>
          ))}
          <View style={{ height: space.l }} />
          {isHost && <Btn label="Repartir" tone="cherry" onPress={() => send({ t: 'start' })} disabled={room.members.length < 2} />}
          <View style={{ height: space.m }} />
          <Btn label="Salir de la sala" tone="ghost" onPress={() => send({ t: 'leave' })} />
        </>
      )}
      <View style={{ height: space.xl }} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Btn label="Ranking" tone="mustard" onPress={() => go('ranking')} style={{ flex: 1 }} />
        <Btn label="Salir" tone="ghost" onPress={logout} style={{ flex: 1 }} />
      </View>
    </ScrollView>
  );
}
