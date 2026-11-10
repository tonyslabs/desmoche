import { StateIcon, StateIconName } from '../Icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, RefreshControl, ScrollView, Text, View, ViewStyle, NativeScrollEvent, LayoutChangeEvent, NativeSyntheticEvent } from 'react-native';
import { Halftone } from '../Halftone';
import { Btn, Title } from '../ui';
import { colors, fonts, hardShadow, radius, space } from '../../theme';

/** Carga una vez y expone reload. Ignora respuestas viejas. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const run = useCallback(async (silent = false) => {
    const n = ++seq.current;
    if (!silent) setLoading(true);
    try { const d = await fn(); if (n === seq.current) { setData(d); setError(null); } }
    catch (e: any) { if (n === seq.current) setError(e?.message || 'No pudimos conectar'); }
    finally { if (n === seq.current) setLoading(false); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { run(); return () => { seq.current++; }; }, [run]);
  return { data, error, loading, reload: () => run(true), retry: () => run(false), setData };
}

export function timeAgo(iso: string): string {
  const t = Date.parse(iso.endsWith('Z') || /[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z');
  if (isNaN(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'hace un momento';
  const m = Math.floor(s / 60); if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60); if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24); if (d === 1) return 'ayer'; if (d < 30) return `hace ${d} días`;
  const mo = Math.floor(d / 30); if (mo < 12) return `hace ${mo} ${mo === 1 ? 'mes' : 'meses'}`;
  return `hace ${Math.floor(mo / 12)} a`;
}

export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return names.slice(0, -1).join(', ') + ' y ' + names[names.length - 1];
}

/** Aparece suave (sube 8 px). Animación barata: driver nativo solo fuera de web. */
export function FadeIn({ children, delay = 0, style, onLayout }: { children: React.ReactNode; delay?: number; style?: ViewStyle; onLayout?: (e: LayoutChangeEvent) => void }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 260, delay, useNativeDriver: Platform.OS !== 'web' }).start(); }, []);
  return <Animated.View onLayout={onLayout} style={[{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }, style]}>{children}</Animated.View>;
}

/** Marco de pantalla: fondo de mesa, scroll centrado con ancho máximo, cabecera con "Volver" y pie fijo opcional. */
export function Page({ title, onBack, maxWidth = 760, children, footer, refreshing, onRefresh, onScroll, onBodyLayout, headerRight, embedded }: {
  embedded?: boolean;
  title: string; onBack?: () => void; maxWidth?: number; children: React.ReactNode; footer?: React.ReactNode;
  refreshing?: boolean; onRefresh?: () => void; headerRight?: React.ReactNode;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; onBodyLayout?: (e: LayoutChangeEvent) => void;
}) {
  const head = (embedded && !onBack && !headerRight) ? null : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: embedded ? 'flex-end' : undefined }}>
      {onBack ? <Btn label="← Volver" tone="ghost" onPress={onBack} style={{ paddingVertical: 8, paddingHorizontal: 12 }} /> : null}
      {embedded ? <View style={{ flex: 1 }} /> : <View style={{ flex: 1, minWidth: 140 }}><Title size={32}>{title}</Title></View>}
      {headerRight}
    </View>
  );
  // Incrustada en otra pantalla (que ya trae fondo, scroll y título): solo el contenido, centrado.
  if (embedded) {
    return (
      <View style={{ width: '100%', maxWidth, alignSelf: 'center' }}>
        {head}
        <View onLayout={onBodyLayout}>{children}</View>
        {footer ? <View style={{ marginTop: space.m }}>{footer}</View> : null}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone />
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={64}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.m, paddingBottom: space.xl }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.mustard} colors={[colors.mustard]} /> : undefined}
      >
        <View style={{ width: '100%', maxWidth, alignSelf: 'center' }}>
          {head}
          <View onLayout={onBodyLayout}>{children}</View>
        </View>
      </ScrollView>
      {footer ? <View style={{ width: '100%', maxWidth, alignSelf: 'center', paddingHorizontal: space.m, paddingBottom: space.m }}>{footer}</View> : null}
    </View>
  );
}

/** Cargando / error con reintentar / vacío, sobre la mesa (texto claro). */
export function StateBox({ kind, msg, onRetry, icon }: { kind: 'loading' | 'error' | 'empty'; msg?: string; onRetry?: () => void; icon?: StateIconName }) {
  const pulse = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    if (kind !== 'loading') return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pulse, { toValue: 0.4, duration: 600, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    a.start(); return () => a.stop();
  }, [kind]);
  return (
    <View style={[{ borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, backgroundColor: colors.paper, padding: space.l, alignItems: 'center', gap: 10 }, hardShadow as object]}>
      {kind === 'loading' ? (
        <Animated.Text style={{ fontFamily: fonts.monoBold, fontSize: 13, color: colors.ink, opacity: pulse }}>{msg ?? 'Cargando…'}</Animated.Text>
      ) : (
        <>
          <StateIcon name={icon ?? (kind === 'error' ? 'plug' : 'cards')} size={44} />
          <Text style={{ fontFamily: fonts.displayMid, fontSize: 17, color: colors.ink, textAlign: 'center' }}>{msg}</Text>
          {kind === 'error' && onRetry ? <Btn label="Reintentar" tone="cherry" onPress={onRetry} /> : null}
        </>
      )}
    </View>
  );
}
