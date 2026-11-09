import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Btn, Chip, ErrorBar, Mono } from '../components/ui';
import { Halftone } from '../components/Halftone';
import { RoundTable } from '../components/RoundTable';
import { ShuffleDeck } from '../components/ShuffleDeck';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

/** Antes de repartir: se vota quién baraja, el anfitrión desempata y quien baraja lo hace las veces que quiera. */
export function PreGame() {
  const { me, room, error, send } = useStore();
  const pre = room?.pre;
  if (!room || !pre || !me) return null;
  const myId = String(me.id);
  const isHost = room.host === myId;
  const nameOf = (id: string | null) => room.members.find(m => m.id === id)?.name ?? '?';
  const humans = room.members.filter(m => !m.bot);
  const counts: Record<string, number> = {};
  Object.values(pre.votes).forEach(c => { counts[c] = (counts[c] ?? 0) + 1; });
  const iShuffle = pre.shuffler === myId;

  const seats = room.members.filter(m => m.id !== myId).map(m => ({
    id: m.id,
    name: m.name + (m.bot ? ' (CPU)' : ''),
    active: pre.shuffler === m.id,
    note: pre.phase === 'vote' ? `${counts[m.id] ?? 0} voto${(counts[m.id] ?? 0) === 1 ? '' : 's'}${pre.voted.includes(m.id) ? ' · ya votó' : ''}`
      : pre.shuffler === m.id ? 'baraja' : undefined,
  }));

  const title = pre.phase === 'vote' ? '¿Quién baraja?' : pre.phase === 'tie' ? 'Empate' : iShuffle ? 'Te toca barajar' : `${nameOf(pre.shuffler)} baraja`;

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone color="#134A37" />
      <ScrollView contentContainerStyle={{ padding: space.m, paddingBottom: 40 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 40, color: colors.paper, textAlign: 'center', letterSpacing: -1 }}>{title}</Text>
        <View style={{ height: 6 }} />
        <RoundTable
          seats={seats}
          meName={me.display_name}
          meActive={iShuffle}
          center={<ShuffleDeck pulse={pre.shuffles} />}
        />
        <View style={{ height: space.m }} />
        <View style={{ maxWidth: 560, width: '100%', alignSelf: 'center', alignItems: 'center', gap: 12 }}>
          <ErrorBar msg={error} />

          {pre.phase === 'vote' && (
            <>
              <Mono color={colors.mustard}>Votaron {pre.voted.length} de {humans.length}. Puedes cambiar tu voto hasta que todos voten.</Mono>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {room.members.map(m => (
                  <Chip key={m.id} label={`${m.name}${m.id === myId ? ' (yo)' : ''}${m.bot ? ' (CPU)' : ''}${counts[m.id] ? ` · ${counts[m.id]}` : ''}`} on={pre.votes[myId] === m.id} onPress={() => send({ t: 'vote', candidate: m.id })} />
                ))}
              </View>
            </>
          )}

          {pre.phase === 'tie' && (isHost ? (
            <>
              <Mono color={colors.mustard}>Hubo empate. Como anfitrión tienes la última palabra: ¿quién baraja?</Mono>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                {pre.tied.map(id => <Btn key={id} label={nameOf(id) + (id === myId ? ' (yo)' : '')} tone="cherry" onPress={() => send({ t: 'decide', candidate: id })} />)}
              </View>
            </>
          ) : (
            <Mono color={colors.mustard}>Hubo empate entre {pre.tied.map(nameOf).join(', ')}. {nameOf(room.host)} (anfitrión) decide…</Mono>
          ))}

          {pre.phase === 'shuffle' && (iShuffle ? (
            <>
              <Mono color={colors.mustard}>{pre.shuffles === 0 ? 'Baraja las veces que quieras y reparte.' : `Has barajado ${pre.shuffles} ${pre.shuffles === 1 ? 'vez' : 'veces'}.`}</Mono>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Btn label="Barajar" tone="mustard" onPress={() => send({ t: 'shuffle' })} />
                <Btn label="Repartir" tone="cherry" disabled={pre.shuffles < 1} onPress={() => send({ t: 'deal' })} />
              </View>
              <Mono color={colors.chalk} size={11}>Abre la mano quien está a tu contra reloj, y roba dos cartas.</Mono>
            </>
          ) : (
            <Mono color={colors.mustard}>{nameOf(pre.shuffler)} está barajando… ({pre.shuffles} {pre.shuffles === 1 ? 'vez' : 'veces'})</Mono>
          ))}

          {isHost && <Btn label="Cancelar" tone="ghost" onPress={() => send({ t: 'cancel' })} style={{ paddingVertical: 6 }} />}
        </View>
      </ScrollView>
    </View>
  );
}
