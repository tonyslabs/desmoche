import React, { useEffect, useMemo, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { Btn, Chip, ErrorBar, Mono } from '../components/ui';
import { CARD_W, PlayingCard } from '../components/PlayingCard';
import { CardStack } from '../components/CardStack';
import { HandFan } from '../components/HandFan';
import { SortButton, SortPanel } from '../components/SortControl';
import { ChatButton, ChatPanel } from '../components/ChatControl';
import { Avatar } from '../components/RoundTable';
import { Anchor } from '../tutorial/coach/Anchor';
import { DealAnimation } from '../components/DealAnimation';
import { Halftone } from '../components/Halftone';
import { RoundTable } from '../components/RoundTable';
import { PreGame } from './PreGame';
import { glyphs, isMeld, parseCard, sortHand, tidy } from '../rules';
import { useStore } from '../store';
import { colors, fonts, space } from '../theme';

let lastDealtRound = -1; // la animación de reparto se muestra una vez por mano

export function GameScreen() {
  const { me, room, game, error, send, go, bubbles } = useStore();
  const [chatOpen, setChatOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false); // panel para ordenar la mano (oculto por defecto)
  const [handH, setHandH] = useState(0);
  const { width, height } = useWindowDimensions();
  const [sel, setSel] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'pass' | 'abandon' | null>(null);
  const [showDeal, setShowDeal] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  // al pegar cartas a un juego (tríos/cuartetos) se elige si van al inicio o al final
  const [placing, setPlacing] = useState<{ owner?: string; index: number; options: ('start' | 'end')[] } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null); // espacio que le queda a la mesa (sin scroll)
  useEffect(() => { setPlacing(null); }, [sel.join(',')]);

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
    // la selección se baja ya intercalada (colores) o ascendente (escalera); bajar de la mano no cuesta nada
    const okNew = sel.length >= rules.min_meld && isMeld(sel.map(parseCard), rules, false) && rest.every(m => isMeld(m.map(parseCard), rules, false));
    const ordered = tidy(sel.map(parseCard)).map(c => c.id);
    return { rest, arrangeNew: [...rest, ordered], okNew, ordered };
  }, [game, mine, sel, rules]);

  if (!game && room?.pre) return <PreGame />;
  if (!game || !mine || !rules || !plan) return null;
  const small = width < 520;
  const tight = height < 640; // celulares bajitos: todo más compacto para que nada haga scroll
  const kBox = box ? Math.max(0.62, Math.min(1, box.h / (small ? 430 : 520))) : 1;
  const bigK = box ? Math.max(1, Math.min(1.6, Math.min(box.w / 560, box.h / 430))) : 1; // pantalla grande: el mazo también crece
  const cs = (small ? 0.62 : 0.8) * kBox * bigK;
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
  // posiciones válidas para pegar `cards` a un juego: las escaleras se ordenan solas; los sets deben seguir intercalados
  const slots = (meld: string[]): ('start' | 'end')[] => {
    const base = meld.map(parseCard), add = selHand.map(parseCard);
    const out: ('start' | 'end')[] = [];
    if (isMeld([...base, ...add], rules)) out.push('end');
    if (isMeld([...add, ...base], rules)) out.push('start');
    return out;
  };
  const isRunMeld = (meld: string[]) => new Set(meld.map(c => parseCard(c).rank)).size > 1;
  const sendPaste = (target: { owner?: string; index: number }, at: 'start' | 'end') => {
    if (target.owner) send({ t: 'extend', owner: target.owner, index: target.index, cards: selHand, at });
    else {
      const ext = mine.melds.map((m, k) => (k === target.index ? (at === 'start' ? [...selHand, ...m] : [...m, ...selHand]) : m));
      send({ t: 'arrange', melds: ext });
    }
    setSel([]); setPlacing(null);
  };
  const paste = (target: { owner?: string; index: number }, meld: string[]) => {
    if (!selHand.length || selTable.length) return;
    const opts = slots(meld);
    if (!opts.length) return;
    if (opts.length === 1 || isRunMeld(meld)) sendPaste(target, opts[0]);
    else setPlacing({ ...target, options: opts });
  };
  const pasteOnMine = (i: number) => paste({ index: i }, mine.melds[i]);
  const canPaste = (i: number) => selHand.length > 0 && selTable.length === 0 && slots(mine.melds[i]).length > 0;
  const extendOther = (owner: string, index: number, meld: string[]) => paste({ owner, index }, meld);

  const over = game.phase === 'over';
  const iPassed = mine.passed;
  const swapping = game.phase === 'swap';
  const canPass = isMyTurn && game.phase === 'draw' && game.drawn === 0 && !iPassed && !over;
  const deciding = isMyTurn && game.phase === 'decide' && !over; // sacó del mazo: ¿le sirve?
  const melding = isMyTurn && game.phase === 'meld' && !over; // comprometido a bajar un juego con la carta levantada
  const paying = isMyTurn && game.phase === 'play' && !over; // ya bajó: queda botar
  const myAct = melding || paying;
  // bajar juegos de la mano (o pegar a juegos) se puede en cualquier momento de TU turno, antes o después de robar
  const canLower = isMyTurn && !over && !iPassed && ['draw', 'decide', 'meld', 'play'].includes(game.phase);
  const windowOpen = game.window_open && !over;
  const declined = game.window_declined.includes(mine.id);
  const canClaim = windowOpen && !iPassed && game.phase === 'draw' && !game.claim_blocked.includes(mine.id); // agarrar el descarte fuera de turno (no quien ya la soltó o rechazó)
  const canTakeDiscard = canClaim || (isMyTurn && game.phase === 'draw' && !windowOpen && !iPassed && !game.claim_blocked.includes(mine.id));
  const canDrawStock = isMyTurn && game.phase === 'draw' && !windowOpen && !iPassed;
  const coloring = game.phase === 'color' && !over;
  const hint = over ? '' : swapping
    ? (mine.gave ? 'Diste tu cambio. Esperando a los demás…' : `Dar cambio: elige 1 carta para ${name(game.swap_to)}, a tu izquierda`)
    : coloring ? (game.color_eligible ? '¡Tu mano es de un solo color! Elige Ganar o Jugarla' : 'Alguien tiene la mano de un solo color y está decidiendo…')
    : iPassed ? 'Pasaste: esperas a ver cómo termina la mano'
    : windowOpen ? (canClaim ? (declined ? `Dijiste que no te sirve. Esperando a los demás…` : `¿Te sirve el descarte? Revisa tu mano`) : game.claim_blocked.includes(mine.id) ? 'Soltaste o rechazaste esa carta: los demás pueden agarrarla' : 'Esperando…')
    : !isMyTurn ? `Turno de ${name(game.turn)}…`
    : game.phase === 'draw' ? (game.cycles_left === 2 ? 'Abres la mano: tienes dos robos del mazo' : rules.must_meld_draw ? 'Roba del mazo (decides si te sirve) o del descarte (bajas juego con esa carta)' : 'Roba del mazo o del descarte')
    : game.phase === 'decide' ? 'Sacaste del mazo: ¿te sirve?'
    : game.phase === 'meld' ? 'Baja un juego con la carta que levantaste, o regrésala al descarte'
    : 'Baja lo que quieras y bota una carta para terminar';

  // ---- todos los botones de la mesa viven debajo del mazo ----
  const actions = over ? null : (
    <>
      {windowOpen && canClaim && !declined && (
        <Anchor id="claim" style={{ flexDirection: 'row', gap: 8 }}>
          <Btn label="Me sirve" tone="cherry" onPress={() => draw('discard')} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
          <Btn label="No me sirve" tone="mustard" onPress={() => send({ t: 'decline' })} style={{ paddingVertical: 8, paddingHorizontal: 14 }} />
        </Anchor>
      )}
      {windowOpen && !canClaim && <Mono color={colors.tableInk} size={10}>REVISEN SUS JUEGOS</Mono>}
      {windowOpen && canClaim && declined && <Mono color={colors.tableInk} size={10}>DIJISTE QUE NO TE SIRVE</Mono>}
      {coloring && game.color_eligible && (
        <>
          <Mono color={colors.tableAccent} size={12}>¡Tu mano es de un solo color!</Mono>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn label="Ganar" tone="cherry" onPress={() => send({ t: 'color_win' })} style={{ paddingVertical: 9, paddingHorizontal: 18 }} />
            <Btn label="Jugarla" tone="mustard" onPress={() => send({ t: 'color_play' })} style={{ paddingVertical: 9, paddingHorizontal: 18 }} />
          </View>
        </>
      )}
      {swapping && !mine.gave && (
        <Btn label={`Dar cambio a ${name(game.swap_to)}`} tone="cherry" disabled={selHand.length !== 1} onPress={() => { send({ t: 'give', card: selHand[0] }); setSel([]); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />
      )}
      {deciding && game.pending && (
        <>
          <Anchor id="pending"><PlayingCard id={game.pending} scale={tight ? 0.6 : 0.85} /></Anchor>
          <Mono color={colors.tableAccent} size={11}>Sacaste esta carta: ¿te sirve?</Mono>
          <Anchor id="keep" style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Me sirve" tone="cherry" onPress={() => send({ t: 'keep' })} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />
            <Btn label="No me sirve" tone="mustard" onPress={() => send({ t: 'return' })} style={{ paddingVertical: 9, paddingHorizontal: 14 }} />
          </Anchor>
        </>
      )}
      {canLower && (
        <>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
            {(myAct || sel.length > 0) && <Anchor id="bajar"><Btn label={selTable.length ? 'Desmochar / armar' : 'Bajar juego'} tone="cherry" disabled={!plan.okNew} onPress={() => { send({ t: 'arrange', melds: plan.arrangeNew }); setSel([]); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} /></Anchor>}
            {melding && <Anchor id="regresar"><Btn label="Regresar al descarte" tone="mustard" onPress={() => { setSel([]); send({ t: 'return' }); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} /></Anchor>}
            {paying && <Anchor id="botar"><Btn label="Botar" tone="mustard" disabled={!(selHand.length === 1 && selTable.length === 0)} onPress={() => { send({ t: 'discard', card: selHand[0] }); setSel([]); }} style={{ paddingVertical: 9, paddingHorizontal: 14 }} /></Anchor>}
          </View>
          {sel.length > 1 && (
            <Mono color={plan.okNew ? colors.tableInk : colors.tableAccent} size={10}>
              {plan.okNew ? `SE BAJA ASÍ: ${glyphs(plan.ordered.map(parseCard))}` : 'Tríos y cuartetos: palos distintos y colores intercalados (rojo-negro-rojo…) · escaleras: mismo palo seguido'}
            </Mono>
          )}
          {placing && (
            <Anchor id="placing" style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
              <Mono color={colors.tableInk} size={10}>PONERLA AL</Mono>
              {placing.options.includes('start') && <Chip dark={colors.tableDark} small label="inicio" on onPress={() => sendPaste(placing, 'start')} />}
              {placing.options.includes('end') && <Chip dark={colors.tableDark} small label="final" on onPress={() => sendPaste(placing, 'end')} />}
              <Chip dark={colors.tableDark} small label="cancelar" on={false} onPress={() => setPlacing(null)} />
            </Anchor>
          )}
          {mine.melds.length > 0 && selHand.length > 0 && selTable.length === 0 && (
            <Anchor id="pegar" style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
              <Mono color={colors.tableInk} size={10}>PEGAR A</Mono>
              {mine.melds.map((_, i) => <Chip key={i} dark={colors.tableDark} small label={`juego ${i + 1}`} on={canPaste(i)} onPress={() => pasteOnMine(i)} />)}
            </Anchor>
          )}
        </>
      )}
      {iPassed && <Mono color={colors.tableAccent} size={11}>PASASTE · esperas a ver cómo termina</Mono>}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt, overflow: 'hidden' }}>
      <Halftone color={colors.dots} />

      {/* arriba a la izquierda: valor de la mano cuando va doble */}
      <View style={{ position: 'absolute', top: 10, left: 10, zIndex: 30, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        {game.stake > 1 && (
          <View style={{ backgroundColor: colors.mustard, borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 3 }}>
            <Text style={{ fontFamily: fonts.monoBold, fontSize: 12, color: colors.ink, letterSpacing: 1 }}>VALE ×{game.stake}</Text>
          </View>
        )}
      </View>
      {chatOpen && (
        <View style={{ position: 'absolute', left: 8, right: 8, top: 56, zIndex: 36, maxWidth: 440, width: width - 16, alignSelf: 'center' }}>
          <ChatPanel onSend={m => { send({ t: 'chat', ...m }); setChatOpen(false); }} onClose={() => setChatOpen(false)} />
        </View>
      )}

      {/* esquina: Pasar y Abandonar la mesa */}
      {!over && (
        <View style={{ position: 'absolute', top: 10, right: 10, zIndex: 30, flexDirection: 'row', gap: 6 }}>
          <Anchor id="pass"><Btn label="Pasar" tone="ghost" disabled={!canPass} onPress={() => setConfirm('pass')} style={{ paddingVertical: 5, paddingHorizontal: 10 }} /></Anchor>
          <Anchor id="abandon"><Btn label="Abandonar" tone="cherry" onPress={() => setConfirm('abandon')} style={{ paddingVertical: 5, paddingHorizontal: 10 }} /></Anchor>
        </View>
      )}

      {/* mesa: ocupa todo el alto que sobra; los juegos y la mano van fijos abajo (nada hace scroll) */}
      <View style={{ flex: 1, minHeight: 0, paddingTop: 48 }}>
        <View style={{ flex: 1, minHeight: 0 }} onLayout={e => { const { width: w, height: h } = e.nativeEvent.layout; setBox(b => (b && Math.abs(b.w - w) < 1 && Math.abs(b.h - h) < 1 ? b : { w, h })); }}>
          {box && (
            <RoundTable
              box={box}
              me={{ name: me?.display_name ?? '', active: isMyTurn && !swapping && !over, bubble: bubbles[String(me?.id)]?.text }}
              seats={rivalsInTurnOrder.slice().reverse().map(p => ({
                id: p.id,
                name: name(p.id),
                bubble: bubbles[p.id]?.text,
                handCount: p.hand_count,
                passed: p.passed,
                left: p.left,
                active: game.turn === p.id && !swapping && !over,
                melds: p.melds,
                note: swapping ? (p.gave ? 'dio cambio ✓' : 'falta dar cambio') : undefined,
                onMeldPress: rules.extend_others && canLower ? (i: number, m: string[]) => extendOther(p.id, i, m) : undefined,
              }))}
              center={
                <View style={{ flexDirection: 'row', gap: small ? 10 : 18, alignItems: 'flex-start', justifyContent: 'center' }}>
                  <Anchor id="stock" style={{ alignItems: 'center' }}>
                    <CardStack count={game.stock} faceDown scale={cs} salt={1} animKey={game.stock} onPress={canDrawStock ? () => draw('stock') : undefined} dim={!canDrawStock} />
                    <Mono color={colors.tableAccent} size={11}>mazo {game.stock}</Mono>
                  </Anchor>
                  {windowOpen && game.window_declined.length > 0 && (
                    // quienes ya dijeron "No me sirve": solo su ícono, chiquito (el servidor los limpia al liberarse el mazo)
                    <Anchor id="declined" style={{ alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 5, maxWidth: small ? 64 : 96, justifyContent: 'center' }}>
                      {game.window_declined.map(id => <Avatar key={id} name={name(id)} size={small ? 24 : 28} badge="✕" />)}
                    </Anchor>
                  )}
                  <Anchor id="discard" style={{ alignItems: 'center' }}>
                    {game.discard_top ? (
                      <CardStack count={game.discard_n} top={game.discard_top} scale={cs} salt={2} animKey={game.discard_top} selected={canClaim && !declined} onPress={canTakeDiscard ? () => draw('discard') : undefined} />
                    ) : (
                      <View style={{ width: 64 * cs, height: 92 * cs, margin: 6 * cs, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.tableAccent, opacity: 0.45, borderRadius: 6 * cs, alignItems: 'center', justifyContent: 'center' }}>
                        <Mono color={colors.tableAccent} size={9}>vacío</Mono>
                      </View>
                    )}
                    <Mono color={colors.tableAccent} size={11}>descarte</Mono>
                  </Anchor>
                </View>
              }
              actions={actions}
            />
          )}
          <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, bottom: 0, zIndex: 25 }}><ErrorBar msg={error} /></View>
        </View>
      </View>

      {/* qué hacer ahora */}
      <View style={{ paddingHorizontal: 12, minHeight: 26, justifyContent: 'center', alignItems: 'center' }}>
        <Anchor id="hint"><Text numberOfLines={2} style={{ fontFamily: fonts.mono, fontSize: small ? 11 : 13, color: colors.paper, textAlign: 'center' }}>{hint}</Text></Anchor>
      </View>

      {/* mis juegos: bien a la vista, con cartas grandes y fondo propio */}
      {mine.melds.length > 0 && (() => {
        const availM = width - 16 - 20 - 12;
        const sum = mine.melds.reduce((acc, m) => acc + 1 + 0.55 * (m.length - 1), 0);
        const ms = Math.max(0.4, Math.min(small ? 0.74 : width >= 1000 ? 1.1 : 0.9, (availM - 14 * (mine.melds.length - 1)) / sum / CARD_W)) * (tight ? 0.85 : 1);
        return (
          <Anchor id="mymelds"><View style={{ marginHorizontal: 8, marginBottom: 6, paddingHorizontal: 10, paddingTop: 3, paddingBottom: 5, backgroundColor: 'rgba(10,8,7,0.42)', borderRadius: 10, borderWidth: 1.5, borderColor: colors.mustard, alignItems: 'center' }}>
            <Mono color={colors.mustard} size={10}>TUS JUEGOS · {mine.melds.reduce((acc, m) => acc + m.length, 0)}/{rules.win_cards}</Mono>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center', paddingTop: 8 }}>
              {mine.melds.map((m, i) => (
                <View key={i} style={{ flexDirection: 'row' }}>
                  {m.map((c, k) => <View key={c} style={{ marginLeft: k ? -CARD_W * ms * 0.45 : 0 }}><PlayingCard id={c} scale={ms} selected={sel.includes(c)} onPress={canLower ? () => toggle(c) : undefined} /></View>)}
                </View>
              ))}
            </View>
          </View></Anchor>
        );
      })()}

      {/* mi mano: abanico curvo; el panel de ordenar se abre con el botón del icono */}
      <View style={{ position: 'relative' }} onLayout={e => setHandH(e.nativeEvent.layout.height)}>
        <View style={{ backgroundColor: colors.ink, paddingHorizontal: space.s, paddingTop: 6, paddingBottom: 8, borderTopWidth: 2, borderColor: colors.mustard }}>
          <View style={{ position: 'absolute', left: 8, top: 6, zIndex: 34 }}>
            <Anchor id="chat"><ChatButton open={chatOpen} onPress={() => setChatOpen(o => !o)} size={48} /></Anchor>
          </View>
          {!iPassed && (
            <View style={{ position: 'absolute', right: 8, top: 6, zIndex: 34 }}>
              <Anchor id="sort"><SortButton open={sortOpen} onPress={() => setSortOpen(o => !o)} badge={selHand.length || undefined} /></Anchor>
            </View>
          )}
          {mine.incoming && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 6, paddingHorizontal: 62 }}>
              <PlayingCard id={null} faceDown scale={0.4} />
              <View style={{ flexShrink: 1 }}><Mono color={colors.mustard} size={11}>Te dieron una carta. No la levantas hasta que des la tuya.</Mono></View>
            </View>
          )}
          <Anchor id="hand" style={{ alignSelf: 'center' }}><HandFan ids={order} scale={(tight ? 0.72 : small ? 0.88 : 1) * (small ? 1 : Math.max(1, Math.min(1.35, width / 1000)))} availW={width - 16} selected={sel} dim={iPassed} pending={game.pending} received={game.received} onToggle={iPassed ? undefined : toggle} /></Anchor>
        </View>
      </View>

      {sortOpen && !iPassed && (
        <View style={{ position: 'absolute', left: 8, right: 8, bottom: handH + 6, zIndex: 35, maxWidth: 560, alignSelf: 'center', width: width - 16 }}>
          <SortPanel selCount={selHand.length} wide={width >= 520} onSuit={sortBySuit} onRank={sortByRank} onMove={moveSel} onGather={gatherSel} onClose={() => setSortOpen(false)} />
        </View>
      )}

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
            {game.winner === mine.id ? (game.end_reason === 'color' ? '¡Ganaste de un solo color!' : '¡Desmochaste!') : game.winner ? `Ganó ${name(game.winner)}` : game.end_reason === 'stock_out' ? 'Se acabó el mazo' : 'Nadie ganó'}
          </Text>
          <Mono>{game.winner ? `${game.end_reason === 'color' ? 'Mano de un solo color' : `${rules.win_cards} cartas abajo`}${game.stake > 1 ? ` · vale ×${game.stake}` : ''}` : game.end_reason === 'stock_out' ? 'Nadie ganó esta mano' : 'Todos pasaron o se fueron · no cuenta para nadie'}</Mono>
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
