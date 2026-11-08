import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Btn, ErrorBar, Mono } from '../components/ui';
import { PlayingCard } from '../components/PlayingCard';
import { isMeld, parseCard, sortHand } from '../rules';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

export function GameScreen() {
  const { me, room, game, error, send, go } = useStore();
  const { width } = useWindowDimensions();
  const [sel, setSel] = useState<string[]>([]);
  const [confirmPass, setConfirmPass] = useState(false);
  const mine = game?.players.find(p => p.id === String(me?.id));
  const handIds = mine?.hand ?? [];
  const isMyTurn = game?.turn === String(me?.id);
  const name = (id: string) => room?.members.find(m => m.id === id)?.name ?? '?';
  const toggle = (id: string) => setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  const selHand = sel.filter(id => handIds.includes(id));
  const selTable = sel.filter(id => !handIds.includes(id));
  const rules = game?.rules;

  const plan = useMemo(() => {
    if (!game || !mine || !rules) return null;
    const melds = mine.melds;
    const rest = melds.map(m => m.filter(c => !selTable.includes(c))).filter(m => m.length);
    const arrangeNew = [...rest, sel];
    const okNew = sel.length >= rules.min_meld && isMeld(sel.map(parseCard), rules) &&
      rest.every(m => isMeld(m.map(parseCard), rules)) && (selTable.length === 0 || rules.allow_take_back || true);
    return { rest, arrangeNew, okNew };
  }, [game, mine, sel, rules]);

  if (!game || !mine || !rules || !plan) return null;
  const small = width < 520;
  const cs = small ? 0.62 : 0.8;

  const draw = (source: 'stock' | 'discard') => send({ t: 'draw', source });
  const arrangeWithExtension = (i: number) => {
    const ext = mine.melds.map((m, k) => (k === i ? [...m, ...selHand] : m));
    if (selHand.length && selTable.length === 0 && isMeld(ext[i].map(parseCard), rules)) { send({ t: 'arrange', melds: ext }); setSel([]); }
  };
  const extendOther = (owner: string, index: number, meld: string[]) => {
    if (selHand.length && selTable.length === 0 && isMeld([...meld, ...selHand].map(parseCard), rules)) { send({ t: 'extend', owner, index, cards: selHand }); setSel([]); }
  };

  const over = game.phase === 'over';
  const iPassed = mine.passed;
  const hint = over ? '' : iPassed ? 'Pasaste: esperas a ver cómo termina la mano' : !isMyTurn ? `Turno de ${name(game.turn)}…` : game.phase === 'draw' ? 'Roba del mazo o del descarte' : 'Baja juegos, desmocha o descarta para terminar';

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space.m, paddingBottom: 8 }}>
        {/* rivales */}
        {game.players.filter(p => p.id !== mine.id).map(p => (
          <View key={p.id} style={{ marginBottom: space.m, opacity: p.passed ? 0.45 : game.turn === p.id ? 1 : 0.75 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <Text style={{ fontFamily: fonts.displayMid, fontSize: 20, color: game.turn === p.id ? colors.mustard : colors.paper }}>{name(p.id)}</Text>
              <Mono color={colors.chalk}>{p.hand_count} en mano · {p.melds.reduce((a, m) => a + m.length, 0)} abajo</Mono>
              {p.passed && <Mono color={colors.cherry}>PASÓ</Mono>}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {p.melds.map((m, i) => (
                <View key={i} style={{ flexDirection: 'row' }}>
                  {m.map((c, k) => <View key={c} style={{ marginLeft: k ? -26 * cs : 0 }}><PlayingCard id={c} scale={cs * 0.8} onPress={rules.extend_others && isMyTurn && game.phase === 'play' ? () => extendOther(p.id, i, m) : undefined} /></View>)}
                </View>
              ))}
            </View>
          </View>
        ))}

        {/* mazo y descarte */}
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', marginVertical: space.m, justifyContent: 'center' }}>
          <View style={{ alignItems: 'center' }}>
            <PlayingCard id={null} faceDown scale={cs} onPress={isMyTurn && game.phase === 'draw' ? () => draw('stock') : undefined} dim={!(isMyTurn && game.phase === 'draw')} />
            <Mono color={colors.mustard}>mazo {game.stock}</Mono>
          </View>
          <View style={{ alignItems: 'center' }}>
            {game.discard_top ? <PlayingCard id={game.discard_top} scale={cs} onPress={isMyTurn && game.phase === 'draw' ? () => draw('discard') : undefined} /> : <View style={{ width: 64 * cs, height: 92 * cs }} />}
            <Mono color={colors.mustard}>descarte</Mono>
          </View>
        </View>

        <Mono color={colors.paper}>{hint}</Mono>
        <View style={{ height: space.s }} />
        <ErrorBar msg={error} />

        {/* mis juegos */}
        {mine.melds.length > 0 && <Mono color={colors.mustard}>TUS JUEGOS  ·  {mine.melds.reduce((a, m) => a + m.length, 0)}/{rules.win_cards}</Mono>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }}>
          {mine.melds.map((m, i) => (
            <View key={i}>
              <View style={{ flexDirection: 'row' }}>
                {m.map((c, k) => <View key={c} style={{ marginLeft: k ? -22 * cs : 0 }}><PlayingCard id={c} scale={cs} selected={sel.includes(c)} onPress={isMyTurn && game.phase === 'play' ? () => toggle(c) : undefined} /></View>)}
              </View>
              {isMyTurn && game.phase === 'play' && selHand.length > 0 && selTable.length === 0 && (
                <Btn label="+ pegar" tone="ghost" onPress={() => arrangeWithExtension(i)} style={{ marginTop: 6, paddingVertical: 4 }} />
              )}
            </View>
          ))}
        </View>
      </ScrollView>

      {/* mano y acciones */}
      <View style={{ backgroundColor: colors.ink, padding: space.s, borderTopWidth: 2, borderColor: colors.mustard }}>
        {isMyTurn && game.phase === 'draw' && !over && !iPassed && (
          confirmPass ? (
            <View style={{ marginBottom: 8 }}>
              <Mono color={colors.mustard}>¿Pasar? Tu mano queda congelada: no robas ni juegas más. No ganas ni pierdes por pasar; si otro gana, cuentas como derrota.</Mono>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Btn label="Sí, paso" tone="cherry" onPress={() => { setConfirmPass(false); setSel([]); send({ t: 'pass' }); }} style={{ flex: 1, paddingVertical: 8 }} />
                <Btn label="Cancelar" tone="ghost" onPress={() => setConfirmPass(false)} style={{ flex: 1, paddingVertical: 8 }} />
              </View>
            </View>
          ) : (
            <View style={{ marginBottom: 8 }}>
              <Btn label="Pasar" tone="ghost" onPress={() => setConfirmPass(true)} style={{ paddingVertical: 8 }} />
            </View>
          )
        )}
        {iPassed && !over && (
          <View style={{ marginBottom: 8 }}><Mono color={colors.mustard}>PASASTE · tu mano está congelada, esperas a ver cómo termina</Mono></View>
        )}
        {isMyTurn && game.phase === 'play' && !over && (
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
            <Btn label={selTable.length ? 'Desmochar / armar' : 'Bajar juego'} tone="cherry" disabled={!plan.okNew} onPress={() => { send({ t: 'arrange', melds: plan.arrangeNew }); setSel([]); }} style={{ flex: 1, paddingVertical: 8 }} />
            <Btn label="Descartar" tone="mustard" disabled={!(selHand.length === 1 && selTable.length === 0)} onPress={() => { send({ t: 'discard', card: selHand[0] }); setSel([]); }} style={{ flex: 1, paddingVertical: 8 }} />
          </View>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ opacity: iPassed ? 0.4 : 1 }} contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 6 }}>
          {sortHand(handIds.map(parseCard)).map((c, k) => (
            <View key={c.id} style={{ marginLeft: k ? -10 : 0 }}><PlayingCard id={c.id} scale={small ? 0.85 : 1} selected={sel.includes(c.id)} onPress={iPassed ? undefined : () => toggle(c.id)} /></View>
          ))}
        </ScrollView>
      </View>

      {over && (
        <View style={{ position: 'absolute', inset: 0 as any, top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,17,15,0.92)', alignItems: 'center', justifyContent: 'center', padding: space.l }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 48, color: colors.mustard, textAlign: 'center' }}>{game.winner === mine.id ? '¡Desmochaste!' : game.winner ? `Ganó ${name(game.winner)}` : 'Nadie ganó'}</Text>
          <Mono>{game.winner ? `${rules.win_cards} cartas abajo` : 'Todos pasaron · no cuenta para nadie'}</Mono>
          {game.winner && iPassed && <Mono color={colors.mute}>Pasaste en esta mano</Mono>}
          <View style={{ height: space.l }} />
          {room?.host === mine.id && <Btn label="Otra mano" tone="cherry" onPress={() => { setSel([]); send({ t: 'start' }); }} />}
          <View style={{ height: space.m }} />
          <Btn label="Salir de la sala" tone="ghost" onPress={() => { send({ t: 'leave' }); }} />
          <View style={{ height: space.m }} />
          <Btn label="Ranking" tone="mustard" onPress={() => go('ranking')} />
        </View>
      )}
    </View>
  );
}
