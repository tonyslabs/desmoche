import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Btn, ErrorBar, Field, Mono } from '../components/ui';
import { CardFan } from '../components/CardFan';
import { Halftone } from '../components/Halftone';
import { api } from '../net';
import { Provider, useStore } from '../store';
import { colors, fonts, hardShadow, radius, space } from '../theme';

function SocialBtn({ provider, enabled, onPress }: { provider: Provider; enabled: boolean; onPress: () => void }) {
  const g = provider === 'google';
  return (
    <Pressable onPress={onPress} disabled={!enabled} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.ink, borderRadius: radius.s, paddingVertical: 13, paddingHorizontal: 16, opacity: enabled ? 1 : 0.45, transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }] }, hardShadow as object]}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: g ? colors.cherry : colors.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 16, color: colors.paper, marginTop: -1 }}>{g ? 'G' : 'f'}</Text>
      </View>
      <Text style={{ fontFamily: fonts.monoBold, fontSize: 14, color: colors.ink, letterSpacing: 0.5, flex: 1 }}>CONTINUAR CON {g ? 'GOOGLE' : 'FACEBOOK'}</Text>
      {!enabled && <Text style={{ fontFamily: fonts.mono, fontSize: 10, color: colors.mute }}>PRONTO</Text>}
    </Pressable>
  );
}

export function AuthScreen() {
  const { login, social, authError } = useStore();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [prov, setProv] = useState<{ google: boolean; facebook: boolean } | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [f, setF] = useState({ username: '', password: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/auth/providers', {}, false).then(setProv).catch(() => setProv({ google: false, facebook: false })); }, []);

  const submit = async () => {
    setBusy(true); setErr(null);
    try { await login(f.username.trim().toLowerCase(), f.password); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const go = async (p: Provider) => { setErr(null); try { await social(p); } catch (e: any) { setErr(e.message); } };

  return (
    <View style={{ flex: 1, backgroundColor: colors.felt }}>
      <Halftone />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: wide ? 40 : space.l }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 64 : 28, maxWidth: 1000, width: '100%', alignSelf: 'center', alignItems: wide ? 'center' : 'stretch' }}>
          {/* portada */}
          <View style={{ flex: 1, alignItems: wide ? 'flex-start' : 'center' }}>
            <CardFan ids={['7S', '7H', '7D', 'KC', 'AS']} scale={wide ? 1.5 : 1} />
            <Text style={{ fontFamily: fonts.display, fontSize: wide ? 100 : 56, color: colors.paper, letterSpacing: -4, lineHeight: wide ? 96 : 54, marginTop: 10 }}>
              Des<Text style={{ color: colors.cherry }}>moche</Text>
            </Text>
            <View style={{ height: 10 }} />
            <Mono color={colors.mustard} size={wide ? 15 : 13}>solo para la mesa de amigos</Mono>
          </View>

          {/* acceso */}
          <View style={{ flex: 1, maxWidth: 440, width: '100%' }}>
            <View style={[{ backgroundColor: colors.felt, borderWidth: 2, borderColor: colors.paper, borderRadius: radius.s, padding: space.l, gap: 14 }]}>
              <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.paper, letterSpacing: -0.5 }}>Siéntate a la mesa</Text>
              <ErrorBar msg={authError ?? err} />
              <SocialBtn provider="google" enabled={!!prov?.google} onPress={() => go('google')} />
              <SocialBtn provider="facebook" enabled={!!prov?.facebook} onPress={() => go('facebook')} />
              <Mono color={colors.chalk} size={11}>Si es tu primera vez, tu correo tiene que estar en la lista de amigos de darius.</Mono>

              <Pressable onPress={() => setShowPass(!showPass)} style={{ marginTop: 4 }}>
                <Mono color={colors.mute} size={11}>{showPass ? '▾' : '▸'} entrar con usuario y contraseña</Mono>
              </Pressable>
              {showPass && (
                <View>
                  <Field label="Usuario" value={f.username} onChangeText={v => setF(p => ({ ...p, username: v }))} />
                  <Field label="Contraseña" value={f.password} onChangeText={v => setF(p => ({ ...p, password: v }))} secureTextEntry onSubmitEditing={submit} />
                  <Btn label={busy ? '...' : 'Entrar'} onPress={submit} tone="cherry" disabled={busy} />
                </View>
              )}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
