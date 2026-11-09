import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Btn, Chip, ErrorBar, Mono } from '../components/ui';
import { PlayingCard } from '../components/PlayingCard';
import { DealAnimation } from '../components/DealAnimation';
import { Halftone } from '../components/Halftone';
import { RoundTable } from '../components/RoundTable';
import { PreGame } from './PreGame';
import { isMeld, parseCard, sortHand } from '../rules';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

let lastDealtRound = -1; // la animación de reparto se muestra una vez por mano

export function GameScreen() {
  const { me, room, game, error, send, go } = useStore();
  const { width } = useWindowDimensions();
  const [sel, setSel] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'pass' | 'abandon' | null>(null);
  const [showDeal, setShowDeal] = useState(false);
  const [order, setOrder] = useState<string[]>([]);

  const mine = game?.players.find(p => p.id === String(me?.id));
  const handIds = mine?.hand ?? [];
  const handKey = handIds.join(',');

  // Orden de la mano: se conserva lo que el jugador acomodó; las cartas nuevas van al final.
  useEffect(() => {
    setOrder(prev => {
      const have = new Set(handIds);
      const kept = prev.filter(id => have.has(id));
      const keptSet = new Set(kept);
      const fresh = handIds.filter(id => !keptSet.has(id));
      if (kept.length === 0) return sortHand(handIds.map(parseCard)).map(c => c.id); // primera vez: por palo
      return [...kept, ...fresh];
    });
  }, [handKey]);

  // Repartir con animación al inicio de cada mano.
  useEffect(() => {
    if (room?.fresh && room.round !== lastDealtRound) { lastDealtRound = room.round; setShowDeal(true); setSel([]); }
  }, [room?.round, room?.fresh]);

  // al comprometerse a bajar un juego con la carta levantada, ya viene seleccionada
  useEffect(() => {
    const pend = game?.pending;
    if (pend && game?.phase === 'meld') setSel(s => (s.includes(pend) ? s : [pend]));
  }, [game?.pending, game?.phase]);

  const isMyTurn = game?.turn === String(me?.id);
  const name = (id: string) => room?.members.find(m => m.id === id)?.name ?? '?';
  const toggle = (id: string) => setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));

  const selHand = sel.filter(id => handIds.includes(id));
  const selTable = sel.filter(id => !handIds.includes(id));
  const rules = game?.rules;

  const plan = useMemo(() => {
    if (!game || !mine || !rules) return null;
    const rest = mine.melds.map(m => m.filter(c => !selTable.includes(c))).filter(m => m.length);
    const okNew = sel.length >= rules.min_meld && isMeld(sel.map(parseCard), rules) && rest.every(m => isMeld(m.map(parseCard), rules))
      && (!game.pending || sel.includes(game.pending)); // con carta levantada, el juego tiene que incluirla
    return { rest, arrangeNew: [...rest, sel], okNew };
  }, [game, mine, sel, rules]);

  if (!game && room?.pre) return <PreGame />;
  if (!game || !mine || !rules || !plan) return null;
  const small = width < 520;
  const cs = small ? 0.62 : 0.8;
  const myIndex = game.players.findIndex(p => p.id === mine.id);
  // rivales en el orden en que juegan después de mí (a contra reloj)
  const rivalsInTurnOrder = game.players.map((_, k) => game.players[(myIndex + 1 + k) % game.players.length]).filter(p => p.id !== mine.id);

  // ---- ordenar la mano ----
  const sortBySuit = () => setOrder(sortHand(order.map(parseCard)).map(c => c.id));
  const sortByRank = () => setOrder([...order.map(parseCard)].sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit)).map(c => c.id));
  const moveSel = (dir: -1 | 1) => setOrder(o => {
    const a = [...o];
    const idxs = a.map((id, i) => (selHand.includes(id) ? i : -1)).filter(i => i >= 0);
    if (dir < 0) { for (const i of idxs) if (i > 0 && !selHand.includes(a[i - 1])) [a[i - 1], a[i]] = [a[i], a[i - 1]]; }
    else { for (const i of [...idxs].reverse()) if (i < a.length - 1 && !selHand.includes(a[i + 1])) [a[i + 1], a[i]] = [a[i], a[i + 1]]; }
    return a;
  });
  const gatherSel = () => setOrder(o => {
    if (selHand.length < 2) return o;
    const first = o.findIndex(id => selHand.includes(id));
    const picked = o.filter(id => selHand.includes(id));
    const rest = o.filter(id => !selHand.includes(id));
    const at = Math.min(first, rest.length);
    return [...rest.slice(0, at), ...picked, ...rest.slice(at)];
  });

  const draw = (source: 'stock' | 'discard') => send({ t: 'draw', source });
  const pasteOnMine = (i: number) => {
    const ext = mine.melds.map((m, k) => (k === i ? [...m, ...selHand] : m));
    if (canPaste(i)) { send({ t: 'arrange', melds: ext }); setSel([]); }
  };
  const pendOk = (cards: string[]) => !game.pending || cards.includes(game.pending);
  const canPaste = (i: number) => selHand.length > 0 && selTable.length === 0 && pendOk(selHand) && isMeld([...mine.melds[i], ...selHand].map(parseCard), rules);
  const extendOther = (owner: string, index: number, meld: string[]) => {
    if (selHand.length && selTable.length === 0 && pendOk(selHand) && isMeld([...meld, ...selHand].map(parseCard), rules)) { send({ t: 'extend', owner, index, cards: selHand }); setSel([]); }
  };

  const over = game.phase === 'over';
  const iPassed = mine.passed;
  const swapping = game.phase === 'swap';
  const canPass = isMyTurn && game.phase === 'draw' && game.drawn === 0 && !iPassed && !over;
  const deciding = isMyTurn && game.phase === 'decide' && !over; // sacó del mazo: ¿le sirve?
  const melding = isMyTurn && game.phase === 'meld' && !over; // comprometido a bajar un juego con la carta levantada
  const paying = isMyTurn && game.phase === 'play' && !over; // ya bajó: queda pagar (descartar)
  const myAct = melding || paying;
  const hint = over ? '' : swapping
    ? (mine.gave ? 'Diste tu cambio. Esperando a los demás…' : `Dar cambio: elige 1 carta para ${name(game.swap_to)}, a tu izquierda`)
    : iPassed ? 'Pasaste: esperas a ver cómo termina la mano'
    : !isMyTurn ? `Turno de ${name(game.turn)}…`
    : game.phase === 'draw' ? (game.draws_left === 2 ? 'Abres la mano: robas dos cartas del mazo' : mine.hand_count > rules.hand_size ? 'Roba tu segunda carta' : rules.must_meld_draw ? 'Roba del mazo (decides si te sirve) o del descarte (si o si bajas un juego con esa carta)' : 'Roba del mazo o del descarte')
    : game.phase === 'decide' ? 'Sacaste del mazo: ¿te sirve?'
    : game.phase === 'meld' ? 'Baja un juego con la carta que levantaste, o regrésala al descarte'
    : 'Baja lo que quieras y paga (descarta) para terminar';

  // ---- todos los botones de la mesa viven debajo del mazo ----
  const actions = over ? null : (
    <>
      {swapping && !mine.gave && (
        <Btn label={`Dar cambio a ${name(game.swap_to)}`} tone="cherry" disabled={selHand.length !== 1} onPress={() => { send({ t: 'give', card: selHand[0] }); setSel([]); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />
      )}
      {deciding && game.pending && (
        <>
          <PlayingCard id={game.pending} scale={0.85} />
          <Mono color={colors.mustard} size={11}>Sacaste esta carta: ¿te sirve?</Mono>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Me sirve" tone="cherry" onPress={() => send({ t: 'keep' })} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />
            <Btn label="No me sirve" tone="mustard" onPress={() => send({ t: 'return' })} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />
          </View>
        </>
      )}
      {myAct && (
        <>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Btn label={selTable.length ? 'Desmochar / armar' : 'Bajar juego'} tone="cherry" disabled={!plan.okNew} onPress={() => { send({ t: 'arrange', melds: plan.arrangeNew }); setSel([]); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />
            {melding && <Btn label="Regresar al descarte" tone="mustard" onPress={() => { setSel([]); send({ t: 'return' }); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />}
            {paying && <Btn label="Descartar" tone="mustard" disabled={!(selHand.length === 1 && selTable.length === 0)} onPress={() => { send({ t: 'discard', card: selHand[0] }); setSel([]); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />}
          </View>
          {mine.melds.length > 0 && selHand.length > 0 && selTable.length === 0 && (
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
              <Mono color={colors.chalk} size={10}>PEGAR A</Mono>
              {mine.melds.map((_, i) => <Chip key={i} dark small label={`juego ${i + 1}`} on={canPaste(i)} onPress={() => pasteOnMine(i)} />)}
            </View>
          )}
        </>
      )}
      {iPassed && <Mono color={colors.mustard} size={11}>PASASTE · esperas a ver cómo termina</Mono>}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone color="#134A37" />

      {/* valor de la mano cuando va doble */}
      {game.stake > 1 && (
        <View style={{ position: 'absolute', top: 10, left: 10, zIndex: 30, backgroundColor: colors.mustard, borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: 12, color: colors.ink, letterSpacing: 1 }}>VALE ×{game.stake}</Text>
        </View>
      )}

      {/* esquina: Pasar y Abandonar la mesa */}
      {!over && (
        <View style={{ position: 'absolute', top: 10, right: 10, zIndex: 30, flexDirection: 'row', gap: 6 }}>
          <Btn label="Pasar" tone="ghost" disabled={!canPass} onPress={() => setConfirm('pass')} style={{ paddingVertical: 5, paddingHorizontal: 10 }} />
          <Btn label="Abandonar" tone="cherry" onPress={() => setConfirm('abandon')} style={{ paddingVertical: 5, paddingHorizontal: 10 }} />
        </View>
      )}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space.m, paddingTop: 44, paddingBottom: 8 }}>
        {/* mesa redonda: rivales alrededor (cartas boca abajo), mazo y descarte al centro, botones debajo */}
        <RoundTable
          me={{ name: me?.display_name ?? '', active: isMyTurn && !swapping && !over }}
          seats={rivalsInTurnOrder.slice().reverse().map(p => ({
            id: p.id,
            name: name(p.id),
            handCount: p.hand_count,
            passed: p.passed,
            left: p.left,
            active: game.turn === p.id && !swapping && !over,
            melds: p.melds,
            note: swapping ? (p.gave ? 'dio cambio ✓' : 'falta dar cambio') : undefined,
            onMeldPress: rules.extend_others && myAct ? (i: number, m: string[]) => extendOther(p.id, i, m) : undefined,
          }))}
          center={
            <View style={{ flexDirection: 'row', gap: 18, alignItems: 'flex-start', justifyContent: 'center' }}>
              <View style={{ alignItems: 'center' }}>
                <PlayingCard id={null} faceDown scale={cs} onPress={isMyTurn && game.phase === 'draw' ? () => draw('stock') : undefined} dim={!(isMyTurn && game.phase === 'draw')} />
                <Mono color={colors.mustard} size={11}>mazo {game.stock}</Mono>
              </View>
              <View style={{ alignItems: 'center' }}>
                {game.discard_top ? (
                  <PlayingCard id={game.discard_top} scale={cs} onPress={isMyTurn && game.phase === 'draw' ? () => draw('discard') : undefined} />
                ) : (
                  <View style={{ width: 64 * cs, height: 92 * cs, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.mustard, opacity: 0.45, borderRadius: 6 * cs, alignItems: 'center', justifyContent: 'center' }}>
                    <Mono color={colors.mustard} size={9}>vacío</Mono>
                  </View>
                )}
                <Mono color={colors.mustard} size={11}>descarte</Mono>
              </View>
            </View>
          }
          actions={actions}
        />
        <View style={{ height: space.m }} />

        <View style={{ alignItems: 'center' }}><Mono color={colors.paper}>{hint}</Mono></View>
        <View style={{ height: space.s }} />
        <ErrorBar msg={error} />

        {/* mis juegos */}
        {mine.melds.length > 0 && <View style={{ alignItems: 'center' }}><Mono color={colors.mustard}>TUS JUEGOS · {mine.melds.reduce((a, m) => a + m.length, 0)}/{rules.win_cards}</Mono></View>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6, justifyContent: 'center' }}>
          {mine.melds.map((m, i) => (
            <View key={i} style={{ alignItems: 'center' }}>
              <View style={{ flexDirection: 'row' }}>
                {m.map((c, k) => <View key={c} style={{ marginLeft: k ? -22 * cs : 0 }}><PlayingCard id={c} scale={cs} selected={sel.includes(c)} onPress={myAct ? () => toggle(c) : undefined} /></View>)}
              </View>
              <Mono color={colors.mute} size={9}>juego {i + 1}</Mono>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* mi mano, centrada */}
      <View style={{ backgroundColor: colors.ink, padding: space.s, borderTopWidth: 2, borderColor: colors.mustard }}>
        {mine.incoming && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 8 }}>
            <PlayingCard id={null} faceDown scale={0.5} />
            <View style={{ flexShrink: 1 }}><Mono color={colors.mustard}>Te dieron una carta. No la puedes levantar hasta que des la tuya.</Mono></View>
          </View>
        )}
        {!iPassed && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
            <Mono color={colors.mute} size={11}>ORDENAR</Mono>
            <Chip label="Por palo" on={false} onPress={sortBySuit} small dark />
            <Chip label="Por valor" on={false} onPress={sortByRank} small dark />
            <Chip label="◀" on={false} onPress={() => moveSel(-1)} small dark />
            <Chip label="▶" on={false} onPress={() => moveSel(1)} small dark />
            <Chip label="Juntar" on={false} onPress={gatherSel} small dark />
          </View>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ opacity: iPassed ? 0.4 : 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingTop: 14, paddingHorizontal: 6 }}>
          {order.map((id, k) => (
            <View key={id} style={{ marginLeft: k ? -10 : 0 }}>
              {game.pending === id && <Text style={{ position: 'absolute', top: -13, left: 6, zIndex: 2, fontFamily: fonts.monoBold, fontSize: 9, color: colors.cherry }}>LEVANTADA</Text>}
              {game.received === id && <Text style={{ position: 'absolute', top: -13, left: 6, zIndex: 2, fontFamily: fonts.monoBold, fontSize: 9, color: colors.mustard }}>RECIBIDA</Text>}
              <PlayingCard id={id} scale={small ? 0.85 : 1} selected={sel.includes(id)} onPress={iPassed ? undefined : () => toggle(id)} />
            </View>
          ))}
        </ScrollView>
      </View>

      {/* confirmaciones de Pasar / Abandonar */}
      {confirm && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,17,15,0.82)', alignItems: 'center', justifyContent: 'center', padding: space.l, zIndex: 40 }}>
          <View style={{ backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: 6, padding: space.l, maxWidth: 420, width: '100%', gap: 12 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.ink, letterSpacing: -0.5 }}>{confirm === 'pass' ? '¿Pasar?' : '¿Abandonar la mesa?'}</Text>
            <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: colors.ink, lineHeight: 19 }}>
              {confirm === 'pass'
                ? 'Tu mano queda congelada: no robas ni juegas más. No ganas ni pierdes por pasar; si otro gana, cuentas como derrota.'
                : 'Sales de la partida y vuelves al lobby. Tus juegos se quedan en la mesa y no puedes volver a entrar a esta mano.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label={confirm === 'pass' ? 'Sí, paso' : 'Sí, abandono'} tone="cherry" onPress={() => { const c = confirm; setConfirm(null); setSel([]); send({ t: c === 'pass' ? 'pass' : 'abandon' }); }} style={{ flex: 1 }} />
              <Btn label="Cancelar" tone="ink" onPress={() => setConfirm(null)} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      )}

      {over && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,17,15,0.92)', alignItems: 'center', justifyContent: 'center', padding: space.l, zIndex: 40 }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 48, color: colors.mustard, textAlign: 'center', letterSpacing: -1 }}>
            {game.winner === mine.id ? '¡Desmochaste!' : game.winner ? `Ganó ${name(game.winner)}` : game.end_reason === 'stock_out' ? 'Se acabó el mazo' : 'Nadie ganó'}
          </Text>
          <Mono>{game.winner ? `${rules.win_cards} cartas abajo${game.stake > 1 ? ` · vale ×${game.stake}` : ''}` : game.end_reason === 'stock_out' ? 'Nadie ganó esta mano' : 'Todos pasaron o se fueron · no cuenta para nadie'}</Mono>
          {game.winner && iPassed && <Mono color={colors.mute}>Pasaste en esta mano</Mono>}

          {/* se acabó el mazo y nadie ganó: ¿va doble? */}
          {game.end_reason === 'stock_out' && room?.double && (() => {
            const d = room.double!;
            const myId = mine.id;
            const isVoter = d.voters.includes(myId);
            const host = room.host === myId;
            const yes = Object.values(d.votes).filter(Boolean).length, no = Object.values(d.votes).filter(v => !v).length;
            return (
              <View style={{ marginTop: space.l, alignItems: 'center', gap: 10, maxWidth: 380, borderWidth: 2, borderColor: colors.mustard, borderRadius: 8, padding: space.m }}>
                <Text style={{ fontFamily: fonts.display, fontSize: 26, color: colors.paper, letterSpacing: -0.5 }}>
                  {d.phase === 'done' ? (d.result ? `¡Va doble!` : 'No va doble') : '¿Va doble?'}
                </Text>
                {d.phase === 'vote' && (
                  <>
                    <Mono color={colors.chalk} size={12}>La próxima mano valdría ×{room.stake * 2}. Votaron {Object.keys(d.votes).length} de {d.voters.length}{Object.keys(d.votes).length ? ` (${yes} sí · ${no} no)` : ''}.</Mono>
                    {isVoter ? (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Btn label="Sí, va doble" tone={d.votes[myId] === true ? 'cherry' : 'ghost'} onPress={() => send({ t: 'double_vote', value: true })} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
                        <Btn label="No" tone={d.votes[myId] === false ? 'mustard' : 'ghost'} onPress={() => send({ t: 'double_vote', value: false })} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
                      </View>
                    ) : <Mono color={colors.mute} size={11}>Solo votan los jugadores que siguen en la mesa.</Mono>}
                  </>
                )}
                {d.phase === 'tie' && (host ? (
                  <>
                    <Mono color={colors.chalk} size={12}>Empate ({yes} a {no}). Como anfitrión tienes la última palabra.</Mono>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Btn label="Sí, va doble" tone="cherry" onPress={() => send({ t: 'double_decide', value: true })} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
                      <Btn label="No" tone="mustard" onPress={() => send({ t: 'double_decide', value: false })} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
                    </View>
                  </>
                ) : <Mono color={colors.chalk} size={12}>Empate ({yes} a {no}). Decide {name(room.host)}…</Mono>)}
                {d.phase === 'done' && <Mono color={colors.mustard} size={13}>{d.result ? `La próxima mano vale ×${room.stake}.` : 'La próxima mano vale ×1.'}</Mono>}
              </View>
            );
          })()}

          <View style={{ height: space.l }} />
          {room?.host === mine.id && (!room.double || room.double.phase === 'done') && <Btn label="Otra mano" tone="cherry" onPress={() => { setSel([]); send({ t: 'start' }); }} />}
          {room?.host === mine.id && room.double && room.double.phase !== 'done' && <Mono color={colors.mute} size={11}>Para repartir otra mano, primero decidan si va doble</Mono>}
          <View style={{ height: space.m }} />
          <Btn label="Salir de la sala" tone="ghost" onPress={() => { send({ t: 'leave' }); }} />
          <View style={{ height: space.m }} />
          <Btn label="Ranking" tone="mustard" onPress={() => go('ranking')} />
        </View>
      )}

      {showDeal && (
        <DealAnimation names={game.players.map(p => name(p.id))} meIndex={myIndex} perPlayer={rules.hand_size} skipShuffle={rules.shuffle_ceremony} onDone={() => setShowDeal(false)} />
      )}
    </View>
  );
}
