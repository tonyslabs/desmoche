import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { GameScreen } from '../../screens/GameScreen';
import { setInterceptor, useStore } from '../../store';
import { colors } from '../../theme';
import { Anchor, AnchorCtx, AnchorRegistry, Rect } from '../coach/Anchor';
import { CoachOverlay } from '../coach/CoachOverlay';
import { initialSim, Sim, toRoom, toView } from './sim';
import { STEPS } from './script';

const clone = (s: Sim): Sim => JSON.parse(JSON.stringify(s));

/**
 * Tutorial de Desmoche: la pantalla de juego REAL con una partida armada contra dos CPU.
 * Las acciones del jugador no van al servidor (el store las desvía aquí), así que cada botón funciona de verdad
 * sobre el estado de práctica. El resaltador señala cada pieza y la tarjeta explica qué hace.
 */
export function TutorialGame({ onExit }: { onExit: () => void }) {
  const me = useStore(s => s.me);
  const myId = String(me?.id ?? 'me');
  const myName = me?.display_name ?? 'Tú';
  const { width: W, height: H } = useWindowDimensions();

  // la mesa de práctica: estado + historial para poder volver atrás
  const sim = useRef<Sim>(initialSim());
  const [idx, setIdx] = useState(0);
  const history = useRef<{ idx: number; sim: Sim }[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [rects, setRects] = useState<Rect[]>([]);
  const idxRef = useRef(0);
  idxRef.current = idx;
  const busy = useRef(false);

  // registro de piezas señalables
  const nodes = useRef(new Map<string, any>());
  const registry = useMemo<AnchorRegistry>(() => ({ set: (id, n) => { if (n) nodes.current.set(id, n); else nodes.current.delete(id); } }), []);

  const push = useCallback(() => { useStore.setState({ game: toView(sim.current, myId) }); }, [myId]);

  // entrar: se guarda lo que había y se monta la mesa de práctica
  useEffect(() => {
    const prev = { room: useStore.getState().room, game: useStore.getState().game, bubbles: useStore.getState().bubbles };
    useStore.setState({ room: toRoom(myId, myName), game: toView(sim.current, myId), bubbles: {} });
    setInterceptor(m => onAction(m));
    return () => {
      setInterceptor(null);
      useStore.setState({ room: prev.room, game: prev.game, bubbles: prev.bubbles });
    };
  }, []);

  const step = STEPS[idx];

  // al entrar a un paso: guardar punto de retorno y preparar la mesa
  useEffect(() => {
    setToast(null);
    const st = STEPS[idx];
    if (!history.current.some(h => h.idx === idx)) history.current.push({ idx, sim: clone(sim.current) });
    if (st.enter) { st.enter(sim.current); push(); }
  }, [idx]);

  const goTo = (n: number) => { if (n >= 0 && n < STEPS.length) setIdx(n); };

  // lo que hace el jugador (o "hazlo por mí") llega aquí
  const onAction = useCallback((m: any) => {
    const st = STEPS[idxRef.current];
    if (m.t === 'chat') { // el chat funciona en cualquier momento: burbuja local
      const text = m.text ?? ['Suavee', 'Breve chatel', 'Movetee'][m.k] ?? '';
      useStore.setState(s => ({ bubbles: { ...s.bubbles, [myId]: { text, n: Date.now() } } }));
      setTimeout(() => useStore.setState(s => ({ bubbles: Object.fromEntries(Object.entries(s.bubbles).filter(([k]) => k !== myId)) })), 3500);
      return;
    }
    if (m.t === 'pass' || m.t === 'abandon' || m.t === 'leave') { setToast('Eso no hace falta en el tutorial: ya te lo expliqué. Sigue con la mesa resaltada.'); return; }
    if (st.kind !== 'do' || !st.match || !st.match(m, sim.current)) {
      setToast(st.kind === 'do' ? (st.wrong ?? 'Ahora toca lo que está resaltado.') : 'Primero toca «Siguiente» para continuar el recorrido.');
      return;
    }
    if (busy.current) return;
    busy.current = true;
    st.apply?.(m, sim.current);
    push();
    setToast(null);
    setTimeout(() => { busy.current = false; setIdx(i => Math.min(STEPS.length - 1, i + 1)); }, 650);
  }, [push, myId]);

  // medir las piezas señaladas (la pantalla se mueve: se vuelve a medir cada cuarto de segundo)
  useEffect(() => {
    let alive = true;
    const same = (a: Rect[], b: Rect[]) => a.length === b.length && a.every((r, i) => Math.abs(r.x - b[i].x) < 1 && Math.abs(r.y - b[i].y) < 1 && Math.abs(r.w - b[i].w) < 1 && Math.abs(r.h - b[i].h) < 1);
    const measure = () => {
      const ids = STEPS[idxRef.current].anchors;
      if (!ids.length) { setRects(r => (r.length ? [] : r)); return; }
      const out: (Rect | null)[] = ids.map(() => null);
      let pending = ids.length;
      const done = () => {
        if (--pending > 0 || !alive) return;
        const next = out.filter((r): r is Rect => !!r);
        setRects(r => (same(r, next) ? r : next));
      };
      ids.forEach((id, i) => {
        const n = nodes.current.get(id);
        if (!n || !n.measureInWindow) { done(); return; }
        n.measureInWindow((x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) out[i] = { x, y, w, h }; done(); });
      });
    };
    measure();
    const t = setInterval(measure, 250);
    return () => { alive = false; clearInterval(t); };
  }, [idx, W, H]);

  const back = () => {
    const prevIdx = idx - 1;
    const snap = [...history.current].reverse().find(h => h.idx === prevIdx);
    if (!snap) return;
    history.current = history.current.filter(h => h.idx <= prevIdx);
    sim.current = clone(snap.sim);
    // al entrar de nuevo se vuelve a ejecutar el `enter` del paso sobre ese estado
    push();
    setIdx(prevIdx);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <AnchorCtx.Provider value={registry}>
        <GameScreen />
      </AnchorCtx.Provider>
      <CoachOverlay
        rects={rects} step={idx} total={STEPS.length} title={step.title} body={step.body} hint={step.hint} kind={step.kind}
        toast={toast} canBack={idx > 0} isLast={idx === STEPS.length - 1}
        onNext={() => goTo(idx + 1)} onBack={back}
        onAuto={step.kind === 'do' && step.auto ? () => onAction(step.auto!(sim.current)) : undefined}
        onExit={onExit}
      />
    </View>
  );
}
