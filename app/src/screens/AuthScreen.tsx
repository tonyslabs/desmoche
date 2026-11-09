import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Btn, ErrorBar, Field, Mono } from '../components/ui';
import { CardFan } from '../components/CardFan';
import { Halftone } from '../components/Halftone';
import { api } from '../net';
import { useStore } from '../store';
import { colors, fonts, hardShadow, radius, space } from '../theme';

function GoogleBtn({ enabled, onPress }: { enabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!enabled} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, paddingVertical: 12, paddingHorizontal: 16, opacity: enabled ? 1 : 0.45, transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }] }, hardShadow as object]}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.cherry, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 15, color: colors.paper, marginTop: -1 }}>G</Text>
      </View>
      <Text style={{ fontFamily: fonts.monoBold, fontSize: 13, color: colors.ink, letterSpacing: 0.5, flex: 1 }}>CONTINUAR CON GOOGLE</Text>
    </Pressable>
  );
}

type Mode = 'login' | 'register';

export function AuthScreen() {
  const { login, register, social, authError } = useStore();
  const { width, height } = useWindowDimensions();
  const wide = width >= 900;
  const compact = !wide && height < 820; // celulares: que todo quepa sin scroll
  const [mode, setMode] = useState<Mode>('login');
  const [googleOn, setGoogleOn] = useState(false);
  const [f, setF] = useState({ username: '', name: '', password: '', again: '' });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v }));

  useEffect(() => { api('/auth/providers', {}, false).then(p => setGoogleOn(!!p.google)).catch(() => setGoogleOn(false)); }, []);

  const switchMode = (m: Mode) => { setMode(m); setErr(null); };

  const submit = async () => {
    const username = f.username.trim().toLowerCase();
    if (mode === 'register') {
      if (!/^[a-z0-9_]{3,24}$/.test(username)) return setErr('El usuario debe tener de 3 a 24 caracteres: letras, números o guion bajo.');
      if (!f.name.trim()) return setErr('Dinos cómo te llaman en la mesa.');
      if (f.password.length < 8) return setErr('La contraseña debe tener al menos 8 caracteres.');
      if (f.password !== f.again) return setErr('Las contraseñas no coinciden.');
    } else if (!username || !f.password) return setErr('Escribe tu usuario y contraseña.');
    setBusy(true); setErr(null);
    try { mode === 'login' ? await login(username, f.password) : await register(username, f.name.trim(), f.password); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const goGoogle = async () => { setErr(null); try { await social('google'); } catch (e: any) { setErr(e.message); } };

  const Tab = ({ m, label }: { m: Mode; label: string }) => (
    <Pressable onPress={() => switchMode(m)} style={{ flex: 1, paddingVertical: 11, alignItems: 'center', backgroundColor: mode === m ? colors.paper : 'transparent', borderWidth: 2, borderColor: colors.paper, borderRadius: radius.s }}>
      <Text style={{ fontFamily: fonts.monoBold, fontSize: 13, letterSpacing: 1, color: mode === m ? colors.ink : colors.paper }}>{label.toUpperCase()}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: wide ? 40 : compact ? 14 : space.l }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 64 : compact ? 10 : 24, maxWidth: 1000, width: '100%', alignSelf: 'center', alignItems: wide ? 'center' : 'stretch' }}>
          {/* portada */}
          <View style={{ flex: wide ? 1 : undefined, alignItems: wide ? 'flex-start' : 'center' }}>
            {!(compact && (mode === 'register' || height < 680)) && <CardFan ids={['7S', '7H', '7D', 'KC', 'AS']} scale={wide ? 1.5 : compact ? 0.55 : 0.95} />}
            <Text style={{ fontFamily: fonts.display, fontSize: wide ? 100 : compact ? 42 : 54, color: colors.paper, letterSpacing: -4, lineHeight: wide ? 96 : compact ? 42 : 52, marginTop: compact ? 0 : 10 }}>
              Des<Text style={{ color: colors.cherry }}>moche</Text>
            </Text>
            <View style={{ height: 10 }} />
            <Mono color={colors.mustard} size={wide ? 15 : 13}>el juego de cartas nicaragüense</Mono>
          </View>

          {/* acceso */}
          <View style={{ flex: wide ? 1 : undefined, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
            <View style={{ backgroundColor: colors.felt, borderWidth: 2, borderColor: colors.paper, borderRadius: radius.s, padding: compact ? 14 : space.l }}>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: compact ? 10 : space.m }}>
                <Tab m="login" label="Entrar" />
                <Tab m="register" label="Crear cuenta" />
              </View>
              <ErrorBar msg={authError ?? err} />

              <Field label="Usuario" value={f.username} onChangeText={set('username')} onSubmitEditing={submit} />
              {mode === 'register' && <Field label="Cómo te llaman en la mesa" value={f.name} onChangeText={set('name')} autoCapitalize="words" maxLength={40} />}
              <Field label="Contraseña" value={f.password} onChangeText={set('password')} secureTextEntry={!show} onSubmitEditing={submit} />
              {mode === 'register' && <Field label="Repite la contraseña" value={f.again} onChangeText={set('again')} secureTextEntry={!show} onSubmitEditing={submit} />}
              <Pressable onPress={() => setShow(!show)} style={{ marginTop: -6, marginBottom: space.m }}>
                <Mono color={colors.mute} size={11}>{show ? '◉ ocultar contraseña' : '○ mostrar contraseña'}</Mono>
              </Pressable>
              <Btn label={busy ? '...' : mode === 'login' ? 'Entrar' : 'Crear mi cuenta'} onPress={submit} tone="cherry" disabled={busy} />

              {googleOn && (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 16, gap: 10 }}>
                    <View style={{ flex: 1, height: 1, backgroundColor: colors.paper, opacity: 0.25 }} />
                    <Mono color={colors.mute} size={11}>O</Mono>
                    <View style={{ flex: 1, height: 1, backgroundColor: colors.paper, opacity: 0.25 }} />
                  </View>
                  <GoogleBtn enabled onPress={goGoogle} />
                </>
              )}
              <View style={{ height: 14 }} />
              <Mono color={colors.mute} size={11}>
                {mode === 'register' ? 'Sin correo: tu usuario y contraseña son todo lo que necesitas. Guárdalos bien, no hay forma de recuperarlos.' : '¿Primera vez? Toca "Crear cuenta".'}
              </Mono>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
