import React, { useEffect, useRef } from 'react';
import { Animated, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { PlayingCard } from './PlayingCard';
import { fanLayout } from './fan';
import { Anchor } from '../tutorial/coach/Anchor';
import { colors, current, fonts, hardShadow } from '../theme';

export interface Seat {
  id: string;
  name: string;
  handCount?: number; // si viene, se dibujan las cartas boca abajo; si no, el asiento es un avatar
  passed?: boolean;
  left?: boolean;
  active?: boolean; // le toca jugar / baraja
  badge?: string; // ficha junto al avatar (p. ej. "B" = baraja)
  melds?: string[][];
  note?: string; // texto corto bajo el nombre
  onMeldPress?: (index: number, meld: string[]) => void;
  bubble?: string; // mensaje rápido que acaba de decir
}

interface Props {
  seats: Seat[];
  me: { name: string; active?: boolean; badge?: string; avatar?: boolean; bubble?: string };
  center: React.ReactNode; // mazo y descarte
  actions?: React.ReactNode; // TODOS los botones de la mesa, justo debajo del mazo
  box?: { w: number; h: number }; // espacio disponible medido: la mesa se ajusta a él y no hace falta scroll
}

// Ángulos (grados, 90 = arriba) de los rivales alrededor de la mesa; yo estoy abajo.
const ANGLES: Record<number, number[]> = { 1: [90], 2: [142, 38], 3: [166, 90, 14] };
const WOOD = '#2B1E15';
const WOOD_LIGHT = '#4A3626';


/** Silla de plástico (vista de arriba): respaldo calado hacia afuera y asiento que se mete bajo la mesa. Local: +y = hacia afuera. */
function Chair({ x, y, deg, s = 1 }: { x: number; y: number; deg: number; s?: number }) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${deg}) scale(${s})`}>
      {/* sombra suave de dos capas bajo la silla sobre el piso del patio */}
      <Rect x={-29} y={-14} width={58} height={50} rx={18} fill="#04102E" opacity={0.26} transform="translate(2 6)" />
      <Rect x={-26} y={-15} width={52} height={45} rx={15} fill="#051336" opacity={0.34} transform="translate(1 3)" />
      {/* patas traseras que asoman en diagonal */}
      <Rect x={-26} y={22} width={6} height={8} rx={3} fill="#D5DCEB" stroke="#9AA6C2" strokeWidth={1} transform="rotate(-12 -23 26)" />
      <Rect x={20} y={22} width={6} height={8} rx={3} fill="#D5DCEB" stroke="#9AA6C2" strokeWidth={1} transform="rotate(12 23 26)" />
      {/* apoyabrazos curvos moldeados */}
      <Rect x={-28} y={-14} width={7} height={32} rx={3.5} fill="#EFF1F6" stroke="#B6C0D6" strokeWidth={1.2} />
      <Rect x={21} y={-14} width={7} height={32} rx={3.5} fill="#EFF1F6" stroke="#B6C0D6" strokeWidth={1.2} />
      <Rect x={-26.5} y={-11} width={4} height={26} rx={2} fill="#FFFFFF" opacity={0.75} />
      <Rect x={22.5} y={-11} width={4} height={26} rx={2} fill="#FFFFFF" opacity={0.75} />
      {/* asiento plástico con depresión central y ranura de desagüe */}
      <Rect x={-22} y={-20} width={44} height={38} rx={12} fill="#F4F5F8" stroke="#B4BED4" strokeWidth={1.4} />
      <Rect x={-18} y={-16} width={36} height={29} rx={9} fill="#E9ECF3" stroke="#D7DFEE" strokeWidth={1} />
      <Rect x={-16} y={-14} width={32} height={12} rx={6} fill="#FFFFFF" opacity={0.55} />
      <Rect x={-4.5} y={-1.5} width={9} height={2.4} rx={1.2} fill="#9BA8C4" />
      {/* soporte lateral del respaldo */}
      <Path d="M -23 10 Q -25 18 -22 25" stroke="#DFE3EE" strokeWidth={3.5} strokeLinecap="round" fill="none" />
      <Path d="M 23 10 Q 25 18 22 25" stroke="#DFE3EE" strokeWidth={3.5} strokeLinecap="round" fill="none" />
      {/* respaldo curvo con reborde moldeado y calado clásico de rombos y ranuras */}
      <Rect x={-27} y={10} width={54} height={19} rx={9.5} fill="#F8F9FB" stroke="#AEB9D1" strokeWidth={1.5} />
      <Rect x={-24} y={12} width={48} height={15} rx={7} fill="#EEF1F7" stroke="#D5DCEB" strokeWidth={1} />
      {/* brillo superior del borde del respaldo */}
      <Path d="M -20 11.5 H 20" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" opacity={0.95} />
      {/* calado de rombos centrales y ranuras verticales donde asoma el azul del patio */}
      {[-17, -8.5, 0, 8.5, 17].map(dx => (
        <G key={dx}>
          <Path
            d={`M ${dx} 13.4 L ${dx + 2.7} 17.2 L ${dx} 21 L ${dx - 2.7} 17.2 Z`}
            fill="#0D2A66"
            stroke="#B8C3DA"
            strokeWidth={0.8}
          />
          <Rect x={dx - 1.3} y={22.2} width={2.6} height={3.4} rx={1.3} fill="#0D2A66" />
        </G>
      ))}
      {[-12.75, -4.25, 4.25, 12.75].map(dx => (
        <Circle key={dx} cx={dx} cy={21.4} r={1.35} fill="#0D2A66" opacity={0.85} />
      ))}
    </G>
  );
}

/** Burbuja del chat rápido: aparece con un pequeño rebote sobre el jugador que habló. */
function ChatBubble({ text }: { text: string }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => { a.setValue(0); Animated.spring(a, { toValue: 1, friction: 5, tension: 140, useNativeDriver: false }).start(); }, [text]);
  return (
    <Animated.View pointerEvents="none" style={{ alignSelf: 'center', zIndex: 20, opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }, { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }], backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 4, maxWidth: 220 }}>
      <Text style={{ fontFamily: fonts.displayMid, fontSize: 15, color: colors.ink, textAlign: 'center' }}>{text}</Text>
    </Animated.View>
  );
}

/** Gira un bloque de tamaño w×h `deg` grados y reserva en el flujo la caja que ocupa ya girado. */
function Rotated({ w, h, deg, children }: { w: number; h: number; deg: number; children: React.ReactNode }) {
  const r = (deg * Math.PI) / 180;
  const bw = Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r));
  const bh = Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r));
  return (
    <View style={{ width: bw, height: bh }}>
      <View style={{ position: 'absolute', left: (bw - w) / 2, top: (bh - h) / 2, width: w, height: h, transform: [{ rotate: `${deg}deg` }] }}>{children}</View>
    </View>
  );
}

/** Juegos bajados en filas que se parten al llegar a maxW. */
function meldLayout(melds: string[][], cw: number, ch: number, maxW: number) {
  const step = cw * 0.5, gap = cw * 0.3;
  const out: { m: string[]; mi: number; x: number; y: number; w: number }[] = [];
  let x = 0, y = 0, W = 0;
  melds.forEach((m, mi) => {
    const w = cw + (m.length - 1) * step;
    if (x > 0 && x + w > maxW) { x = 0; y += ch + gap; }
    out.push({ m, mi, x, y, w });
    x += w + gap; W = Math.max(W, x - gap);
  });
  return { w: W, h: melds.length ? y + ch : 0, step, items: out };
}

const initials = (name: string) => name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?';

export function Avatar({ name, active, badge, size }: { name: string; active?: boolean; badge?: string; size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.paper, borderWidth: active ? 4 : 2, borderColor: active ? colors.mustard : colors.ink, alignItems: 'center', justifyContent: 'center' }, hardShadow as object]}>
        <Text style={{ fontFamily: fonts.display, fontSize: size * 0.4, color: colors.ink, letterSpacing: -1 }}>{initials(name)}</Text>
      </View>
      {badge ? (
        <View style={{ position: 'absolute', right: -8, top: -8, width: size * 0.46, height: size * 0.46, borderRadius: size * 0.23, backgroundColor: colors.cherry, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fonts.monoBold, fontSize: size * 0.22, color: colors.paper }}>{badge}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Mesa redonda (óvalo de madera y fieltro): rivales sentados alrededor, mazo al centro y los botones debajo del mazo. */
export function RoundTable({ seats, me, center, actions, box }: Props) {
  const { width, height: winH } = useWindowDimensions();
  const W = Math.min((box ? box.w : width) - 8, 1000, box ? Math.max(box.h * 1.7, 360) : 1000); // la mesa no se estira como losa en pantallas anchas
  const narrow = W < 560;
  const H = box ? Math.max(230, box.h - 4) : narrow ? 470 : Math.max(470, Math.min(winH * 0.62, 640));
  const k = box ? Math.max(0.62, Math.min(1, H / (narrow ? 430 : 520))) : 1; // la mesa se encoge si falta alto
  const rx = W / 2 - 4, ry = H / 2 - 4, cx = W / 2, cy = H / 2;
  // pantallas grandes: todo crece con la mesa (antes las cartas quedaban diminutas en una mesa enorme)
  const u = box ? Math.max(1, Math.min(1.7, Math.min(W / 560, H / 430))) : 1;
  const SW = (narrow ? 150 : 250) * u;
  const SWside = (narrow ? 112 : 200) * u; // los asientos de los lados son más angostos (mano y juegos van girados)
  const cardScale = (narrow ? 0.3 : 0.4) * k * u;
  const meldScale = (narrow ? 0.46 : 0.58) * k * u; // los juegos de los rivales se leen: antes eran diminutos
  const meldMaxW = (narrow ? 150 : 250) * u;
  const avatar = (narrow ? 40 : 52) * k * u;
  const angles = ANGLES[Math.min(seats.length, 3)] ?? ANGLES[3];
  const fx = narrow ? 0.64 : 0.7, fy = 0.68;
  // mesa cuadrada (tema clásico): margen para que asomen los respaldos de las sillas
  const chairScale = (narrow ? 0.95 : 1.1) * k * Math.min(u, 1.5);
  const tm = Math.max((narrow ? 34 : 44) * k * Math.min(u, 1.35), 38 * chairScale); // margen para que quepan las sillas enteras
  const clasico = current.name === 'clasico';
  // clásico: 4 sillas, una por lado (la mía abajo); con menos rivales queda alguna silla vacía
  const slots: ('left' | 'top' | 'right')[] = seats.length === 1 ? ['top'] : seats.length === 2 ? ['left', 'right'] : ['left', 'top', 'right'];
  const out = tm * 0.25; // cuánto asoma el respaldo por fuera del borde de la mesa
  const chairs = !clasico ? [] : [
    { x: tm - out, y: cy, deg: 90 },        // izquierda
    { x: cx, y: tm - out, deg: 180 },       // arriba
    { x: W - tm + out, y: cy, deg: -90 },   // derecha
    { x: cx, y: H - tm + out, deg: 0 },     // mi silla, abajo
  ];

  return (
    <View style={{ width: W, height: H, alignSelf: 'center' }}>
      {current.name === 'clasico' ? (
        // mesa cuadrada de plástico blanco con sillas de plástico alrededor (el patio de barrio)
        <Svg width={W} height={H} style={{ position: 'absolute' }}>
          <Defs>
            <LinearGradient id="plastic-rim" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" />
              <Stop offset="55%" stopColor="#E6E9F2" />
              <Stop offset="100%" stopColor="#C9D1E3" />
            </LinearGradient>
            <LinearGradient id="plastic-top" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FDFDFB" />
              <Stop offset="50%" stopColor={colors.feltLight} />
              <Stop offset="100%" stopColor="#EAE8DF" />
            </LinearGradient>
            <RadialGradient id="plastic-sheen" cx="38%" cy="32%" rx="62%" ry="58%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
              <Stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.16" />
              <Stop offset="100%" stopColor="#D8DCE8" stopOpacity="0.18" />
            </RadialGradient>
          </Defs>
          {chairs.map((c, i) => <Chair key={i} x={c.x} y={c.y} deg={c.deg} s={chairScale} />)}
          {/* sombra suave multicapa de la mesa sobre el patio azul */}
          <Rect x={tm + 4} y={tm + 11} width={W - tm * 2} height={H - tm * 2} rx={34} fill="#030D26" opacity={0.24} />
          <Rect x={tm + 2} y={tm + 6} width={W - tm * 2} height={H - tm * 2} rx={32} fill="#051438" opacity={0.36} />
          <Rect x={tm + 1} y={tm + 3} width={W - tm * 2} height={H - tm * 2} rx={31} fill="#071B47" opacity={0.22} />
          {/* faldón exterior moldeado del plástico */}
          <Rect x={tm} y={tm} width={W - tm * 2} height={H - tm * 2} rx={30} fill="url(#plastic-rim)" stroke="#BCC6DC" strokeWidth={1.5} />
          {/* superficie principal con brillo suave de resina plástica */}
          <Rect x={tm + 4} y={tm + 4} width={W - tm * 2 - 8} height={H - tm * 2 - 8} rx={26} fill="url(#plastic-top)" />
          <Rect x={tm + 4} y={tm + 4} width={W - tm * 2 - 8} height={H - tm * 2 - 8} rx={26} fill="url(#plastic-sheen)" />
          {/* reborde moldeado, bisel interior y nervaduras del plástico */}
          <Rect x={tm + 11} y={tm + 11} width={W - tm * 2 - 22} height={H - tm * 2 - 22} rx={21} fill="none" stroke="#D5D4CA" strokeWidth={2} />
          <Rect x={tm + 12.5} y={tm + 12.5} width={W - tm * 2 - 25} height={H - tm * 2 - 25} rx={19.5} fill="none" stroke="#FFFFFF" strokeWidth={1.2} opacity={0.85} />
          <Rect x={tm + 19} y={tm + 19} width={W - tm * 2 - 38} height={H - tm * 2 - 38} rx={15} fill="none" stroke="#E4E2D8" strokeWidth={1} />
          {/* reflejo especular en el labio exterior */}
          <Rect x={tm + 2.5} y={tm + 2.5} width={W - tm * 2 - 5} height={H - tm * 2 - 5} rx={27.5} fill="none" stroke="#FFFFFF" strokeWidth={2} opacity={0.88} />
        </Svg>
      ) : (
      <Svg width={W} height={H} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="wood-rail" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#593A24" />
            <Stop offset="35%" stopColor={WOOD} />
            <Stop offset="70%" stopColor="#1E130C" />
            <Stop offset="100%" stopColor={WOOD_LIGHT} />
          </LinearGradient>
          <LinearGradient id="wood-sheen" x1="20%" y1="0%" x2="80%" y2="100%">
            <Stop offset="0%" stopColor="#9A6B45" stopOpacity="0.75" />
            <Stop offset="45%" stopColor="#4A3626" stopOpacity="0.15" />
            <Stop offset="100%" stopColor="#120A06" stopOpacity="0.7" />
          </LinearGradient>
          <Pattern id="wood-grain" width="36" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
            <Path d="M 0 4 Q 9 1 18 4 T 36 4" stroke="#1B1009" strokeWidth="1.1" strokeOpacity="0.42" fill="none" />
            <Path d="M 0 11 Q 12 14 24 11 T 36 11" stroke="#6E4B30" strokeWidth="0.8" strokeOpacity="0.28" fill="none" />
            <Path d="M 0 16 Q 9 14 18 16 T 36 16" stroke="#160D07" strokeWidth="0.9" strokeOpacity="0.35" fill="none" />
          </Pattern>
          <RadialGradient id="felt-vignette" cx="50%" cy="46%" rx="54%" ry="54%">
            <Stop offset="0%" stopColor="#217557" />
            <Stop offset="58%" stopColor={colors.feltLight} />
            <Stop offset="88%" stopColor="#0E3E2D" />
            <Stop offset="100%" stopColor="#072419" />
          </RadialGradient>
          <Pattern id="felt-dots" width="12" height="12" patternUnits="userSpaceOnUse">
            <Circle cx="3" cy="3" r="0.9" fill="#0E3D2D" opacity="0.45" />
            <Circle cx="9" cy="9" r="0.9" fill="#237A5B" opacity="0.3" />
          </Pattern>
          <LinearGradient id="gold-fillet" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFE48F" />
            <Stop offset="35%" stopColor={colors.mustard} />
            <Stop offset="68%" stopColor="#B87E14" />
            <Stop offset="100%" stopColor="#FFE082" />
          </LinearGradient>
        </Defs>
        {/* sombra profunda bajo la mesa de casino */}
        <Ellipse cx={cx} cy={cy + 9} rx={rx + 1} ry={ry + 1} fill="#040F0A" opacity={0.36} />
        <Ellipse cx={cx} cy={cy + 5} rx={rx} ry={ry} fill="#070504" opacity={0.58} />
        {/* riel de madera lustrada con veta y bisel iluminado */}
        <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#wood-rail)" stroke="#140C07" strokeWidth={1.5} />
        <Ellipse cx={cx} cy={cy} rx={rx - 1} ry={ry - 1} fill="url(#wood-grain)" />
        <Ellipse cx={cx} cy={cy} rx={rx - 3.5} ry={ry - 3.5} fill="none" stroke="url(#wood-sheen)" strokeWidth={2.5} />
        <Ellipse cx={cx} cy={cy} rx={rx - 8} ry={ry - 8} fill="none" stroke="#180F09" strokeWidth={1.2} opacity={0.65} />
        {/* labio interior acolchado y sombra sobre el paño */}
        <Ellipse cx={cx} cy={cy} rx={rx - 15} ry={ry - 15} fill="none" stroke="#061D14" strokeWidth={5} />
        {/* paño de fieltro verde con viñeta radial y textura fina */}
        <Ellipse cx={cx} cy={cy} rx={rx - 17} ry={ry - 17} fill="url(#felt-vignette)" />
        <Ellipse cx={cx} cy={cy} rx={rx - 17} ry={ry - 17} fill="url(#felt-dots)" />
        <Ellipse cx={cx} cy={cy} rx={rx - 17} ry={ry - 17} fill="none" stroke="#08281C" strokeWidth={3.5} />
        <Ellipse cx={cx} cy={cy} rx={rx - 20} ry={ry - 20} fill="none" stroke="#051A12" strokeWidth={1.5} opacity={0.55} />
        {/* doble filete dorado de casino */}
        <Ellipse cx={cx} cy={cy} rx={rx - 44} ry={ry - 44} fill="none" stroke="url(#gold-fillet)" strokeWidth={1.6} opacity={0.62} />
        <Ellipse cx={cx} cy={cy} rx={rx - 50} ry={ry - 50} fill="none" stroke={colors.mustard} strokeWidth={1} opacity={0.28} strokeDasharray="3 6" />
      </Svg>
      )}

      {/* rivales */}
      {seats.map((s, i) => {
        const a = ((angles[i] ?? 90) * Math.PI) / 180;
        const slot = clasico ? slots[i] : null;
        const sideBw = Math.max(narrow ? 104 : 120, W / 2 - tm - (narrow ? 95 : 125 * Math.min(u, 1.4)) - 8);
        const x = slot ? (slot === 'top' ? cx : slot === 'left' ? tm + 8 + sideBw / 2 : W - tm - 8 - sideBw / 2) : cx + fx * Math.cos(a) * rx;
        const y = cy - fy * Math.sin(a) * ry;
        const push = slot ? 0 : (x < cx ? -1 : 1) * 14 * k * Math.abs(Math.sin(((angles[i] ?? 90) - 90) * Math.PI / 180)) ; // los asientos de lado se empujan hacia fuera para no tapar el mazo
        // en el tema clásico el bloque debe quedar dentro de la mesa blanca (el texto es oscuro y sobre el azul no se lee)
        const lo = current.name === 'clasico' ? tm + 2 : 2, hi = current.name === 'clasico' ? W - tm - SW - 2 : W - SW - 2;
        const wideTop = clasico && slot === 'top' && !narrow;
        // los lados nunca pisan el centro: se les deja solo el ancho que sobra entre la orilla de la mesa y el mazo
        const centerHalf = narrow ? 95 : 125 * Math.min(u, 1.4);
        const sideRoom = Math.max(narrow ? 104 : 120, W / 2 - (clasico ? tm : 20) - centerHalf - 8);
        const bw = wideTop ? Math.max(SW, 380 * u) : slot && slot !== 'top' ? Math.min(sideRoom, SWside * 1.3) : SW;
        const left = Math.max(lo, Math.min(clasico ? W - tm - bw - 2 : hi, x - bw / 2 + push));
        const n = Math.min(s.handCount ?? 0, 12);
        const dim = s.passed || s.left;
        // giro para ver su mano y sus juegos desde SU asiento: lo de arriba de la carta apunta al centro de la mesa
        const rot = slot ? (slot === 'top' ? 180 : slot === 'left' ? 90 : -90) : (Math.atan2(cx - x, y - cy) * 180) / Math.PI;
        // asientos de los lados: el bloque (mano + juegos girados) es alto, así que sube para quedar dentro del óvalo
        const side = Math.abs(Math.cos((rot * Math.PI) / 180)) < 0.5;
        const fan = s.handCount === undefined ? null : fanLayout(n, 64 * cardScale, 92 * cardScale);
        // alto real que ocupa la mano ya girada (+ el texto "n en mano")
        const fanBoxH = fan ? Math.abs(fan.w * Math.sin((rot * Math.PI) / 180)) + Math.abs(fan.h * Math.cos((rot * Math.PI) / 180)) : 0;
        const handBoxH = fan ? fanBoxH + 20 : 0;
        // asientos de los lados: la mano queda a la altura de SU silla (que está a media mesa), no más arriba
        const nameH = (narrow ? 13 : 18) * Math.min(u, 1.35) * 1.3 + (s.note ? 14 : 0);
        const sideTop = cy - (nameH + 4 + fanBoxH / 2);
        const topPx = slot ? (slot === 'top' ? tm + 10 * u : Math.max(tm * 0.4, sideTop)) : Math.max(4, y - (30 + 70 * Math.abs(Math.sin((rot * Math.PI) / 180))) * k);
        const handEl = s.handCount === undefined || !fan ? null : (() => {
          const f = fan;
          return (
            <View style={{ alignItems: 'center', marginTop: 4 }}>
              {/* la mano, en abanico y vista desde el asiento del jugador (lo de arriba apunta al centro de la mesa) */}
              <Rotated w={f.w} h={f.h} deg={rot}>
                {f.items.map((it, q) => (
                  <View key={q} style={{ position: 'absolute', left: it.left, top: it.top, transform: [{ rotate: `${it.phi}deg` }] }}>
                    <PlayingCard id={null} faceDown scale={cardScale} />
                  </View>
                ))}
              </Rotated>
              <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.tableMute, marginTop: 1 }}>
                {s.left ? 'abandonó' : `${s.handCount} en mano${s.passed ? ' · pasó' : ''}`}
              </Text>
            </View>
          );
        })();
        const meldEl = !s.melds || s.melds.length === 0 ? null : (() => {
          // los juegos se achican lo justo para que el bloque del lado quepa en la mesa (con muchos juegos bajados)
          const maxW = side ? Math.max(70, bw - 4) : meldMaxW;
          const availH = side ? H - tm - topPx - 26 * u - handBoxH - 14 : Infinity;
          const base = side && narrow ? Math.min(meldScale, 0.36 * k) : meldScale;
          let ms = base, L = meldLayout(s.melds, 64 * ms, 92 * ms, maxW);
          for (let t = 1; t <= 8 && L.h > availH; t++) { ms = base * (1 - t * 0.06); L = meldLayout(s.melds, 64 * ms, 92 * ms, maxW); }
          const cw = 64 * ms, ch = 92 * ms;
          const meldRot = Math.abs(Math.cos((rot * Math.PI) / 180)) > 0.9 ? rot : 0; // solo el de enfrente se ve de cabeza; los demás, en filas horizontales derechas
          return (
            <View style={{ marginTop: 6 }}>
              <Rotated w={L.w} h={L.h} deg={meldRot}>
                {L.items.map(it => (
                  <View key={it.mi} style={{ position: 'absolute', left: it.x, top: it.y, width: it.w, height: ch }}>
                    {it.m.map((c, q) => (
                      <View key={c} style={{ position: 'absolute', left: q * L.step, top: 0 }}>
                        <PlayingCard id={c} scale={ms} onPress={s.onMeldPress ? () => s.onMeldPress!(it.mi, it.m) : undefined} />
                      </View>
                    ))}
                  </View>
                ))}
              </Rotated>
            </View>
          );
        })();
        return (
          <Anchor key={s.id} id={`seat:${s.id}`} style={{ position: 'absolute', left, top: topPx, width: bw, alignItems: slot === 'left' ? 'flex-start' : slot === 'right' ? 'flex-end' : 'center', opacity: dim ? 0.45 : 1 }}>
            {s.bubble ? <View pointerEvents="none" style={{ position: 'absolute', top: -38, left: 0, right: 0, alignItems: 'center', zIndex: 20 }}><ChatBubble text={s.bubble} /></View> : null}
            {s.handCount === undefined ? (
              <Avatar name={s.name} active={s.active} badge={s.badge} size={avatar} />
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: s.handCount === undefined ? 6 : 0, flexShrink: 0 }}>
              {s.handCount !== undefined && s.active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.tableAccent }} />}
              <Text numberOfLines={1} style={{ fontFamily: fonts.displayMid, fontSize: (narrow ? 13 : 18) * Math.min(u, 1.35), color: s.active ? colors.tableAccent : colors.tableInk, maxWidth: SW - 10, flexShrink: 0 }}>{s.name}</Text>
            </View>
            {s.note ? <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.tableMute, marginTop: 1, textAlign: 'center' }}>{s.note}</Text> : null}
            {wideTop ? (
              // en pantalla ancha la mano y los juegos del de enfrente van lado a lado (ahorra alto y no tapan el mazo)
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 * u }}>{handEl}{meldEl}</View>
            ) : (
              <>{handEl}{meldEl}</>
            )}
          </Anchor>
        );
      })}

      {/* centro: mazo/descarte y, justo debajo, TODOS los botones de la mesa */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingTop: (seats.length === 1 ? 40 : 26) * k }}>
        {center}
        {actions && !narrow ? (
          <View style={{ marginTop: 8 * k + 2, width: Math.min(W * 0.6, 440), alignItems: 'center', gap: 6 }}>{actions}</View>
        ) : null}
      </View>

      {/* celulares: los botones bajan al pie de la mesa para no pisar los juegos de los lados */}
      {actions && narrow ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: (clasico ? tm : 8) + 44, alignItems: 'center' }}>
          <View style={{ width: W * 0.92, alignItems: 'center', gap: 6 }}>{actions}</View>
        </View>
      ) : null}

      {/* yo, abajo */}
      <Anchor id="me" style={{ position: 'absolute', left: 0, right: 0, bottom: current.name === 'clasico' ? tm + 6 : 8, alignItems: 'center' }}>
        {me.bubble ? <ChatBubble text={me.bubble} /> : null}
        {me.avatar ? (
          <View style={{ alignItems: 'center' }}>
            <Avatar name={me.name} active={me.active} badge={me.badge} size={avatar} />
            <Text style={{ fontFamily: fonts.displayMid, fontSize: 14, color: me.active ? colors.tableAccent : colors.tableInk, marginTop: 6 }}>{me.name} (tú)</Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(10,8,7,0.55)', paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12 }}>
            {me.active && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mustard }} />}
            <Text style={{ fontFamily: fonts.displayMid, fontSize: 15, color: me.active ? colors.mustard : colors.paper }}>{me.name} (tú)</Text>
          </View>
        )}
      </Anchor>
    </View>
  );
}
