import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Btn, Chip, ErrorBar, Field, Mono, Panel } from '../components/ui';
import { CardFan } from '../components/CardFan';
import { Halftone } from '../components/Halftone';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

type Ace = 'both' | 'low' | 'high';

export function LobbyScreen() {
  const { me, room, up, error, send, go, logout } = useStore();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [code, setCode] = useState('');
  const [bots, setBots] = useState(1);
  const [extend, setExtend] = useState(true);
  const [cambio, setCambio] = useState(true);
  const [ace, setAce] = useState<Ace>('both');
  const isHost = !!(room && me && room.host === String(me.id));
  const rules = { extend_others: extend, ace, dar_cambio: cambio };

  // Sala contra la CPU: al crearla se reparte sola.
  useEffect(() => {
    if (room && isHost && !room.started && room.members.some(m => m.bot)) send({ t: 'start' });
  }, [room?.code, room?.started]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: wide ? 40 : space.m }}>
        {/* barra superior */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          <View style={{ flex: 1 }}>
            <Mono color={up ? colors.mustard : colors.cherry}>{up ? '●' : '○'} {me?.display_name}{up ? '' : '  ·  reconectando…'}</Mono>
          </View>
          <Btn label="Ranking" tone="mustard" onPress={() => go('ranking')} style={{ paddingVertical: 7, paddingHorizontal: 12 }} />
          <Btn label="Salir" tone="ghost" onPress={logout} style={{ paddingVertical: 7, paddingHorizontal: 12 }} />
        </View>

        <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', gap: wide ? 56 : 28, maxWidth: 1100, width: '100%', alignSelf: 'center', alignItems: wide ? 'center' : 'stretch', paddingVertical: wide ? 24 : 20 }}>
          {/* portada */}
          <View style={{ flex: 1, alignItems: wide ? 'flex-start' : 'center' }}>
            <CardFan ids={['7S', '7H', '7D', 'KC', 'AS']} scale={wide ? 1.55 : 1.05} />
            <Text style={{ fontFamily: fonts.display, fontSize: wide ? 104 : 58, color: colors.paper, letterSpacing: -4, lineHeight: wide ? 100 : 56, marginTop: 12 }}>
              Des<Text style={{ color: colors.cherry }}>moche</Text>
            </Text>
            <View style={{ height: 10 }} />
            <Mono color={colors.mustard} size={wide ? 15 : 13}>tríos · escaleras · y mucho moche</Mono>
            <View style={{ height: 6 }} />
            <Mono color={colors.chalk} size={12}>10 cartas abajo y se acabó la mano.</Mono>
          </View>

          {/* paneles */}
          <View style={{ flex: 1, maxWidth: 520, width: '100%', gap: space.m }}>
            <ErrorBar msg={error} />
            {!room ? (
              <>
                <Panel title="Reglas de la casa" tag="MESA">
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Chip label="Dar cambio" on={cambio} onPress={() => setCambio(!cambio)} small />
                    <Chip label="Pegar a ajenos" on={extend} onPress={() => setExtend(!extend)} small />
                  </View>
                  <View style={{ height: 8 }} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 12, color: colors.ink }}>As:</Text>
                    <Chip label="Bajo y alto" on={ace === 'both'} onPress={() => setAce('both')} small />
                    <Chip label="Solo bajo" on={ace === 'low'} onPress={() => setAce('low')} small />
                    <Chip label="Solo alto" on={ace === 'high'} onPress={() => setAce('high')} small />
                  </View>
                </Panel>

                <Panel title="Contra la CPU" tag="SOLO">
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12, alignItems: 'center' }}>
                    {[1, 2, 3].map(n => <Chip key={n} label={`${n} rival${n > 1 ? 'es' : ''}`} on={bots === n} onPress={() => setBots(n)} />)}
                  </View>
                  <Btn label="Jugar contra la CPU" tone="cherry" onPress={() => send({ t: 'create', bots, rules })} />
                </Panel>

                <Panel title="Con amigos" tag="ONLINE">
                  <Btn label="Crear sala" tone="ink" onPress={() => send({ t: 'create', rules })} />
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 12, gap: 10 }}>
                    <View style={{ flex: 1, height: 2, backgroundColor: colors.ink, opacity: 0.2 }} />
                    <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.mute }}>O ENTRA CON CÓDIGO</Text>
                    <View style={{ flex: 1, height: 2, backgroundColor: colors.ink, opacity: 0.2 }} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <Field label="" value={code} onChangeText={t => setCode(t.toUpperCase())} autoCapitalize="characters" maxLength={5} placeholder="ABCDE" onSubmitEditing={() => code.length === 5 && send({ t: 'join', code })} style={{ letterSpacing: 6, fontFamily: fonts.monoBold, fontSize: 18, textAlign: 'center' }} />
                    </View>
                    <Btn label="Unirme" tone="mustard" onPress={() => send({ t: 'join', code })} disabled={code.length < 5} style={{ paddingVertical: 13 }} />
                  </View>
                </Panel>
              </>
            ) : (
              <Panel title="Sala de espera" tag={`${room.members.length}/4`}>
                <Mono color={colors.mute}>Pásales este código a tus amigos</Mono>
                <View style={{ flexDirection: 'row', gap: 8, marginVertical: 12 }}>
                  {room.code.split('').map((ch, i) => (
                    <View key={i} style={{ width: 46, height: 58, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', borderRadius: 6 }}>
                      <Text style={{ fontFamily: fonts.display, fontSize: 32, color: colors.mustard }}>{ch}</Text>
                    </View>
                  ))}
                </View>
                {room.members.map(m => (
                  <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderBottomWidth: 1, borderColor: 'rgba(20,17,15,0.15)' }}>
                    <Text style={{ fontFamily: fonts.displayMid, fontSize: 20, color: colors.ink, flex: 1 }}>{m.name}{m.id === room.host ? '  ★' : ''}{m.bot ? '  (CPU)' : ''}</Text>
                    <Mono color={m.connected ? colors.felt : colors.mute}>{m.connected ? 'listo' : 'desconectado'}</Mono>
                  </View>
                ))}
                <View style={{ height: space.m }} />
                {isHost && <Btn label="Repartir" tone="cherry" onPress={() => send({ t: 'start' })} disabled={room.members.length < 2} />}
                {!isHost && <Mono color={colors.mute}>Esperando a que el anfitrión reparta…</Mono>}
                <View style={{ height: 10 }} />
                <Btn label="Salir de la sala" tone="ink" onPress={() => send({ t: 'leave' })} />
              </Panel>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
