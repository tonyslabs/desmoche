import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Btn, Chip, ErrorBar, Mono } from '../components/ui';
import { Halftone } from '../components/Halftone';
import { RoundTable } from '../components/RoundTable';
import { ShuffleDeck } from '../components/ShuffleDeck';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

const STEPS = ['Votación', 'Barajar', 'Repartir'];

function Stepper({ current }: { current: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
      {STEPS.map((label, i) => {
        const done = i < current, on = i === current;
        return (
          <React.Fragment key={label}>
            {i > 0 && <Text style={{ color: colors.mustard, opacity: 0.5, fontSize: 10 }}>◆</Text>}
            <View style={{ paddingVertical: 5, paddingHorizontal: 12, borderRadius: 14, borderWidth: 2, borderColor: on ? colors.ink : colors.paper, backgroundColor: on ? colors.mustard : 'transparent', opacity: on || done ? 1 : 0.4 }}>
              <Text style={{ fontFamily: fonts.monoBold, fontSize: 11, letterSpacing: 1, color: on ? colors.ink : colors.paper }}>{done ? '✓ ' : `${i + 1} `}{label.toUpperCase()}</Text>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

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
  const step = pre.phase === 'shuffle' ? 1 : 0;

  const seats = room.members.filter(m => m.id !== myId).map(m => ({
    id: m.id,
    name: m.name + (m.bot ? ' (CPU)' : ''),
    active: pre.shuffler === m.id,
    badge: pre.shuffler === m.id ? 'B' : undefined,
    note: pre.phase === 'vote' ? `${counts[m.id] ?? 0} voto${(counts[m.id] ?? 0) === 1 ? '' : 's'}${pre.voted.includes(m.id) ? ' · ya votó' : ''}`
      : pre.shuffler === m.id ? 'baraja' : undefined,
  }));

  const title = pre.phase === 'vote' ? '¿Quién baraja?' : pre.phase === 'tie' ? 'Empate' : iShuffle ? 'Te toca barajar' : `${nameOf(pre.shuffler)} baraja`;

  const actions = (
    <>
      {pre.phase === 'vote' && (
        <>
          <Mono color={colors.mustard} size={11}>Votaron {pre.voted.length} de {humans.length} · puedes cambiar tu voto</Mono>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {room.members.map(m => (
              <Chip key={m.id} dark small label={`${m.name}${m.id === myId ? ' (yo)' : ''}${counts[m.id] ? ` · ${counts[m.id]}` : ''}`} on={pre.votes[myId] === m.id} onPress={() => send({ t: 'vote', candidate: m.id })} />
            ))}
          </View>
        </>
      )}

      {pre.phase === 'tie' && (isHost ? (
        <>
          <Mono color={colors.mustard} size={11}>Empate: como anfitrión tienes la última palabra</Mono>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {pre.tied.map(id => <Btn key={id} label={nameOf(id) + (id === myId ? ' (yo)' : '')} tone="cherry" onPress={() => send({ t: 'decide', candidate: id })} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />)}
          </View>
        </>
      ) : (
        <Mono color={colors.mustard} size={11}>Empate entre {pre.tied.map(nameOf).join(', ')}. Decide {nameOf(room.host)}…</Mono>
      ))}

      {pre.phase === 'shuffle' && (iShuffle ? (
        <>
          <Mono color={colors.mustard} size={11}>{pre.shuffles === 0 ? 'Baraja las veces que quieras' : `Barajaste ${pre.shuffles} ${pre.shuffles === 1 ? 'vez' : 'veces'}`}</Mono>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn label="Barajar" tone="mustard" onPress={() => send({ t: 'shuffle' })} style={{ paddingVertical: 9, paddingHorizontal: 16 }} />
            <Btn label="Repartir" tone="cherry" disabled={pre.shuffles < 1} onPress={() => send({ t: 'deal' })} style={{ paddingVertical: 9, paddingHorizontal: 16 }} />
          </View>
        </>
      ) : (
        <Mono color={colors.mustard} size={11}>{nameOf(pre.shuffler)} baraja… ({pre.shuffles} {pre.shuffles === 1 ? 'vez' : 'veces'})</Mono>
      ))}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone color="#134A37" />
      {/* esquina: salir / cancelar */}
      <View style={{ position: 'absolute', top: 10, right: 10, zIndex: 20, flexDirection: 'row', gap: 6 }}>
        {isHost && <Btn label="Cancelar" tone="ghost" onPress={() => send({ t: 'cancel' })} style={{ paddingVertical: 5, paddingHorizontal: 9 }} />}
        <Btn label="Salir" tone="ghost" onPress={() => send({ t: 'leave' })} style={{ paddingVertical: 5, paddingHorizontal: 9 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: space.m, paddingTop: 44, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Mono color={colors.mustard} size={11}>— LA MESA SE PREPARA —</Mono>
          <Text style={{ fontFamily: fonts.display, fontSize: 46, color: colors.paper, letterSpacing: -2, lineHeight: 48, textAlign: 'center' }}>{title}</Text>
          <View style={{ height: 6 }} />
          <Stepper current={step} />
        </View>
        <View style={{ height: space.m }} />
        <ErrorBar msg={error} />
        <RoundTable
          seats={seats}
          me={{ name: me.display_name, active: iShuffle, badge: iShuffle ? 'B' : undefined, avatar: true }}
          center={<ShuffleDeck pulse={pre.shuffles} />}
          actions={actions}
        />
        <View style={{ height: 8 }} />
        <View style={{ alignItems: 'center' }}>
          <Mono color={colors.chalk} size={11}>B = quien baraja · abre la mano el siguiente a su contra reloj, y roba dos</Mono>
        </View>
      </ScrollView>
    </View>
  );
}
