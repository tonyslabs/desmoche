import React, { useState } from 'react';
import { Text, View } from 'react-native';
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
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const pre = room?.pre;
  if (!room || !pre || !me) return null;
  const myId = String(me.id);
  const isHost = room.host === myId;
  const nameOf = (id: string | null) => room.members.find(m => m.id === id)?.name ?? '?';
  const humans = room.members.filter(m => !m.bot);
  const counts: Record<string, number> = {};
  Object.values(pre.votes).forEach(c => { counts[c] = (counts[c] ?? 0) + 1; });
  const iShuffle = pre.shuffler === myId;
  // celulares: los botones no caben sobre la mesa (el bloque del usuario los tapaba): van en un panel propio debajo de ella
  const narrow = !!box && box.w < 560;
  const accent = narrow ? colors.mustard : colors.tableAccent; // texto sobre el fondo oscuro o sobre la mesa
  const chipDark = narrow ? true : colors.tableDark;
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
          <Mono color={accent} size={11}>Votaron {pre.voted.length} de {humans.length} · puedes cambiar tu voto</Mono>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {room.members.map(m => (
              <Chip key={m.id} dark={chipDark} small label={`${m.name}${m.id === myId ? ' (yo)' : ''}${counts[m.id] ? ` · ${counts[m.id]}` : ''}`} on={pre.votes[myId] === m.id} onPress={() => send({ t: 'vote', candidate: m.id })} />
            ))}
          </View>
        </>
      )}

      {pre.phase === 'tie' && (isHost ? (
        <>
          <Mono color={accent} size={11}>Empate: como anfitrión tienes la última palabra</Mono>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {pre.tied.map(id => <Btn key={id} label={nameOf(id) + (id === myId ? ' (yo)' : '')} tone="cherry" onPress={() => send({ t: 'decide', candidate: id })} style={{ paddingVertical: 8, paddingHorizontal: 12 }} />)}
          </View>
        </>
      ) : (
        <Mono color={accent} size={11}>Empate entre {pre.tied.map(nameOf).join(', ')}. Decide {nameOf(room.host)}…</Mono>
      ))}

      {pre.phase === 'shuffle' && (iShuffle ? (
        <>
          <Mono color={accent} size={11}>{pre.shuffles === 0 ? 'Baraja las veces que quieras' : `Barajaste ${pre.shuffles} ${pre.shuffles === 1 ? 'vez' : 'veces'}`}</Mono>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn label="Barajar" tone="mustard" onPress={() => send({ t: 'shuffle' })} style={{ paddingVertical: 9, paddingHorizontal: 16 }} />
            <Btn label="Repartir" tone="cherry" disabled={pre.shuffles < 1} onPress={() => send({ t: 'deal' })} style={{ paddingVertical: 9, paddingHorizontal: 16 }} />
          </View>
        </>
      ) : (
        <Mono color={accent} size={11}>{nameOf(pre.shuffler)} baraja… ({pre.shuffles} {pre.shuffles === 1 ? 'vez' : 'veces'})</Mono>
      ))}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone color={colors.dots} />
      {/* esquina: salir / cancelar */}
      <View style={{ position: 'absolute', top: 10, right: 10, zIndex: 20, flexDirection: 'row', gap: 6 }}>
        {isHost && <Btn label="Cancelar" tone="ghost" onPress={() => send({ t: 'cancel' })} style={{ paddingVertical: 5, paddingHorizontal: 9 }} />}
        <Btn label="Salir" tone="ghost" onPress={() => send({ t: 'leave' })} style={{ paddingVertical: 5, paddingHorizontal: 9 }} />
      </View>
      <View style={{ flex: 1, minHeight: 0, paddingTop: 52, paddingHorizontal: space.s, paddingBottom: 6 }}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.display, fontSize: 38, color: colors.paper, letterSpacing: -2, lineHeight: 40, textAlign: 'center' }}>{title}</Text>
          <Stepper current={step} />
        </View>
        <View style={{ flex: 1, minHeight: 0, marginTop: 6 }} onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; setBox(b => (b && Math.abs(b.w - w) < 1 && Math.abs(b.h - h) < 1 ? b : { w, h })); }}>
          {box && (
            <RoundTable
              box={box}
              seats={seats}
              me={{ name: me.display_name, active: iShuffle, badge: iShuffle ? 'B' : undefined, avatar: true }}
              center={<ShuffleDeck pulse={pre.shuffles} />}
              actions={narrow ? undefined : actions}
            />
          )}
          <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, top: 0, zIndex: 25 }}><ErrorBar msg={error} /></View>
        </View>
        {narrow && (
          <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 4 }}>{actions}</View>
        )}
        <View style={{ alignItems: 'center', paddingTop: 4 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.chalk, textAlign: 'center' }}>B = quien baraja · abre el siguiente a su contra reloj, y roba dos</Text>
        </View>
      </View>
    </View>
  );
}
