import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Btn, ErrorBar, Field, Mono, Title } from '../components/ui';
import { PlayingCard } from '../components/PlayingCard';
import { useStore } from '../store';
import { colors, space } from '../theme';

export function AuthScreen() {
  const { login, register } = useStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [f, setF] = useState({ username: '', password: '', code: '', name: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v }));
  const submit = async () => {
    setBusy(true); setErr(null);
    try { mode === 'login' ? await login(f.username.trim().toLowerCase(), f.password) : await register(f.code, f.username.trim().toLowerCase(), f.name.trim(), f.password); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.felt }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: space.l, maxWidth: 460, width: '100%', alignSelf: 'center', flexGrow: 1, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', marginBottom: space.l, gap: 6 }}>
          <PlayingCard id="7S" scale={0.9} /><PlayingCard id="7H" scale={0.9} /><PlayingCard id="7D" scale={0.9} />
        </View>
        <Title size={54}>Desmoche</Title>
        <View style={{ marginBottom: space.l }}><Mono color={colors.mustard}>solo para la mesa de amigos</Mono></View>
        <ErrorBar msg={err} />
        {mode === 'register' && <Field label="Código de invitación" value={f.code} onChangeText={set('code')} autoCapitalize="characters" maxLength={10} />}
        <Field label="Usuario" value={f.username} onChangeText={set('username')} />
        {mode === 'register' && <Field label="Cómo te llaman en la mesa" value={f.name} onChangeText={set('name')} autoCapitalize="words" />}
        <Field label="Contraseña" value={f.password} onChangeText={set('password')} secureTextEntry onSubmitEditing={submit} />
        <Btn label={busy ? '...' : mode === 'login' ? 'Entrar' : 'Crear cuenta'} onPress={submit} tone="cherry" disabled={busy} />
        <View style={{ height: space.m }} />
        <Btn label={mode === 'login' ? 'Tengo una invitación' : 'Ya tengo cuenta'} onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(null); }} tone="ghost" />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
