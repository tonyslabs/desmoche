import React, { useEffect } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { BricolageGrotesque_600SemiBold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { SpaceMono_400Regular, SpaceMono_700Bold } from '@expo-google-fonts/space-mono';
import { useStore } from './src/store';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeShell } from './src/screens/HomeShell';
import { GameScreen } from './src/screens/GameScreen';
import { RankingScreen } from './src/screens/RankingScreen';
import { colors } from './src/theme';

/** Marco de toda la app: en Android la pantalla es completa (detrás de la barra de estado, la cámara y la barra de gestos),
 *  así que se dejan los márgenes seguros. En web y escritorio los márgenes son 0 y no cambia nada. */
function Frame({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { screen, theme } = useStore();
  // bajo la barra de gestos: del mismo color que la barra de abajo de la pantalla (mano / pestañas) para que no se vea un corte
  const bottomBand = screen === 'game' || (screen === 'lobby' && width < 760) ? colors.ink : colors.felt;
  return (
    <View key={theme} style={{ flex: 1, backgroundColor: colors.felt, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }}>
      {children}
      {insets.bottom > 0 && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom, backgroundColor: bottomBand }} />}
    </View>
  );
}

export default function App() {
  const [ok] = useFonts({ BricolageGrotesque_600SemiBold, BricolageGrotesque_800ExtraBold, SpaceMono_400Regular, SpaceMono_700Bold });
  const { screen, boot, theme, go, game } = useStore();
  useEffect(() => { boot(); }, []);
  if (!ok || screen === 'boot') return <SafeAreaProvider><Frame><View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={colors.mustard} size="large" /></View></Frame></SafeAreaProvider>;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Frame>
        {screen === 'auth' && <AuthScreen />}
        {screen === 'lobby' && <HomeShell />}
        {screen === 'game' && <GameScreen />}
        {screen === 'ranking' && <RankingScreen game="desmoche" onBack={() => go(game ? 'game' : 'lobby')} />}
      </Frame>
    </SafeAreaProvider>
  );
}
