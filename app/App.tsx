import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { BricolageGrotesque_600SemiBold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { SpaceMono_400Regular, SpaceMono_700Bold } from '@expo-google-fonts/space-mono';
import { useStore } from './src/store';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeShell } from './src/screens/HomeShell';
import { GameScreen } from './src/screens/GameScreen';
import { RankingScreen } from './src/screens/RankingScreen';
import { colors } from './src/theme';

export default function App() {
  const [ok] = useFonts({ BricolageGrotesque_600SemiBold, BricolageGrotesque_800ExtraBold, SpaceMono_400Regular, SpaceMono_700Bold });
  const { screen, boot, theme, go, game } = useStore();
  useEffect(() => { boot(); }, []);
  if (!ok || screen === 'boot') return <View style={{ flex: 1, backgroundColor: colors.felt, justifyContent: 'center' }}><ActivityIndicator color={colors.mustard} size="large" /></View>;
  return (
    <View key={theme} style={{ flex: 1, backgroundColor: colors.felt }}>
      <StatusBar style="light" />
      {screen === 'auth' && <AuthScreen />}
      {screen === 'lobby' && <HomeShell />}
      {screen === 'game' && <GameScreen />}
      {screen === 'ranking' && <RankingScreen game="desmoche" onBack={() => go(game ? 'game' : 'lobby')} />}
    </View>
  );
}
