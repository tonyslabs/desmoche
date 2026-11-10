import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Btn, Mono } from '../../components/ui';
import { colors, fonts, hardShadow } from '../../theme';
import { txt } from '../../glyphs';
import type { Rect } from './Anchor';

const ND = Platform.OS !== 'web';
const DIM = 'rgba(4, 10, 30, 0.74)';
const PAD = 7;

interface Props {
  rects: Rect[];               // piezas que se resaltan (vacío = sin foco, tarjeta al centro); cada una tiene su propio foco
  step: number;                // paso actual (0..total-1)
  total: number;
  title: string;
  body: string[];
  hint?: string;
  kind: 'info' | 'do';
  toast?: string | null;       // aviso cuando el jugador toca otra cosa
  canBack: boolean;
  isLast: boolean;
  onNext: () => void;
  onBack: () => void;
  onAuto?: () => void;         // "hazlo por mí" (solo pasos de acción)
  onExit: () => void;
}

/** Capa del tutorial: oscurece todo menos el elemento señalado (que sigue siendo tocable) y muestra la tarjeta de explicación. */
export function CoachOverlay(p: Props) {
  const { width: W, height: H } = useWindowDimensions();
  const pulse = useRef(new Animated.Value(0)).current;
  const [exitAsk, setExitAsk] = React.useState(false);
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
      Animated.timing(pulse, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
    ]));
    a.start();
    return () => a.stop();
  }, []);
  useEffect(() => { setExitAsk(false); }, [p.step]);
  useEffect(() => {
    if (!exitAsk) return;
    const t = setTimeout(() => setExitAsk(false), 3500);
    return () => clearTimeout(t);
  }, [exitAsk]);

  const holes = p.rects.map(r => ({ x: Math.max(0, r.x - PAD), y: Math.max(0, r.y - PAD), w: r.w + PAD * 2, h: r.h + PAD * 2 }));
  // caja que envuelve todos los focos: solo sirve para decidir de qué lado va la tarjeta
  const box = holes.length ? {
    x: Math.min(...holes.map(h => h.x)), y: Math.min(...holes.map(h => h.y)),
    x2: Math.max(...holes.map(h => h.x + h.w)), y2: Math.max(...holes.map(h => h.y + h.h)),
  } : null;
  const cardW = Math.min(460, W - 24);
  const below = box ? (box.y + box.y2) / 2 < H / 2 : false;
  const cardStyle = box
    ? (below ? { top: Math.min(H - 24, box.y2 + 12) } : { bottom: Math.min(H - 24, H - box.y + 12) })
    : { top: H * 0.2 };
  // el oscurecido es una rejilla: cada celda que no cae dentro de un foco recibe un panel (así los focos siguen siendo tocables)
  const cells: { x: number; y: number; w: number; h: number }[] = [];
  if (holes.length) {
    const xs = [...new Set([0, W, ...holes.flatMap(h => [h.x, h.x + h.w])])].filter(v => v >= 0 && v <= W).sort((a, b) => a - b);
    const ys = [...new Set([0, H, ...holes.flatMap(h => [h.y, h.y + h.h])])].filter(v => v >= 0 && v <= H).sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
      if (xs[i + 1] - xs[i] < 0.5 || ys[j + 1] - ys[j] < 0.5) continue;
      if (holes.some(h => cx > h.x && cx < h.x + h.w && cy > h.y && cy < h.y + h.h)) continue;
      cells.push({ x: xs[i], y: ys[j], w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j] });
    }
  }

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 200 }}>
      {/* oscurece todo menos los focos; los focos dejan pasar los toques al juego */}
      {holes.length ? (
        <>
          {cells.map((c, i) => <View key={i} style={{ position: 'absolute', left: c.x, top: c.y, width: c.w, height: c.h, backgroundColor: DIM }} />)}
          {holes.map((h, i) => (
            <Animated.View key={`r${i}`} pointerEvents="none" style={{ position: 'absolute', left: h.x, top: h.y, width: h.w, height: h.h, borderWidth: 3, borderColor: colors.mustard, borderRadius: 10, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) }] }} />
          ))}
        </>
      ) : (
        <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: DIM }} />
      )}

      {/* salir: siempre a la vista */}
      <View style={{ position: 'absolute', top: 8, left: 8, zIndex: 3 }}>
        <Btn label={exitAsk ? (W < 520 ? '¿Seguro?' : '¿Seguro? Toca otra vez') : (W < 520 ? 'Salir' : 'Salir del tutorial')} tone={exitAsk ? 'cherry' : 'ghost'} onPress={() => (p.isLast || exitAsk ? p.onExit() : setExitAsk(true))} style={{ paddingVertical: 6, paddingHorizontal: 12, minHeight: 36 }} />
      </View>

      {/* tarjeta de explicación */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, alignItems: 'center', ...cardStyle }}>
        <View style={[{ width: cardW, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: 8, padding: 14, gap: 8 }, hardShadow as object]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 21, color: colors.ink, flex: 1, letterSpacing: -0.5 }}>{txt(p.title)}</Text>
            <View style={{ backgroundColor: p.kind === 'do' ? colors.cherry : colors.ink, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2 }}>
              <Text style={{ fontFamily: fonts.monoBold, fontSize: 10, letterSpacing: 1, color: colors.paper }}>{p.kind === 'do' ? 'TOCA TÚ' : 'LEE'}</Text>
            </View>
          </View>
          {p.body.map((t, i) => <Text key={i} style={{ fontFamily: fonts.mono, fontSize: 13, lineHeight: 19, color: colors.ink }}>{txt(t)}</Text>)}
          {p.hint ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Text style={{ fontFamily: fonts.monoBold, fontSize: 11, color: colors.cherry }}>{p.kind === 'do' ? 'HAZ ESTO' : 'PRUEBA'}</Text>
              <Text style={{ flex: 1, fontFamily: fonts.mono, fontSize: 12, color: colors.ink }}>{txt(p.hint)}</Text>
            </View>
          ) : null}
          {p.toast ? <View style={{ backgroundColor: colors.mustard, borderWidth: 2, borderColor: colors.ink, borderRadius: 6, padding: 8 }}><Text style={{ fontFamily: fonts.monoBold, fontSize: 12, color: colors.ink }}>{txt(p.toast)}</Text></View> : null}

          {/* progreso */}
          <View style={{ height: 6, backgroundColor: colors.paperDark, borderRadius: 3, overflow: 'hidden', borderWidth: 1, borderColor: colors.ink }}>
            <View style={{ width: `${((p.step + 1) / p.total) * 100}%`, height: '100%', backgroundColor: colors.mustard }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Mono color={colors.ink} size={11}>Paso {p.step + 1} de {p.total}</Mono>
            <View style={{ flex: 1 }} />
            {p.canBack && <Btn label="Atrás" tone="ink" onPress={p.onBack} style={{ paddingVertical: 7, paddingHorizontal: 12, minHeight: 36 }} />}
            {p.kind === 'info'
              ? <Btn label={p.isLast ? 'Terminar' : 'Siguiente'} tone="cherry" onPress={p.isLast ? p.onExit : p.onNext} style={{ paddingVertical: 7, paddingHorizontal: 14, minHeight: 36 }} />
              : p.onAuto ? <Btn label="Hazlo por mí" tone="mustard" onPress={p.onAuto} style={{ paddingVertical: 7, paddingHorizontal: 12, minHeight: 36 }} /> : null}
          </View>
        </View>
      </View>
    </View>
  );
}
