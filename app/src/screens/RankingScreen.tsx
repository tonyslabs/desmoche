import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Btn, Mono, Title } from '../components/ui';
import { api } from '../net';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

interface Row { id: number; name: string; wins: number; played: number; points: number }

export function RankingScreen() {
  const { go, room, game } = useStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { api<Row[]>('/ranking').then(setRows).catch(() => setRows([])); }, []);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.ink }} contentContainerStyle={{ padding: space.l, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
      <Title>Salón de la fama</Title>
      <View style={{ height: space.l }} />
      {rows === null && <Mono>cargando…</Mono>}
      {rows?.length === 0 && <Mono>Todavía no hay partidas terminadas.</Mono>}
      {rows?.map((r, i) => (
        <View key={r.id} style={{ flexDirection: 'row', alignItems: 'baseline', paddingVertical: 12, borderBottomWidth: 1, borderColor: '#2a2622' }}>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: 22, color: i === 0 ? colors.mustard : colors.mute, width: 40 }}>{i + 1}</Text>
          <Text style={{ fontFamily: fonts.displayMid, fontSize: 24, color: colors.paper, flex: 1 }}>{r.name}</Text>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: 22, color: colors.cherry }}>{r.points}</Text>
          <Mono color={colors.mute}> pts · {r.wins} gan. / {r.played}</Mono>
        </View>
      ))}
      <View style={{ height: space.l }} />
      <Btn label="Volver" tone="mustard" onPress={() => go(game ? 'game' : 'lobby')} />
    </ScrollView>
  );
}
