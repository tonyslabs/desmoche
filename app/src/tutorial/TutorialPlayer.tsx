import React from 'react';
import { Text, View } from 'react-native';
import { Btn, Mono } from '../components/ui';
import { colors, fonts } from '../theme';
import { getTutorial } from './index';

/** Abre el tutorial del juego (o avisa con cariño que todavía no hay). */
export function TutorialPlayer({ gameId, onExit }: { gameId: string; onExit: () => void }) {
  const t = getTutorial(gameId);
  if (!t) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.felt, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 28, color: colors.paper, textAlign: 'center' }}>Este juego todavía no tiene tutorial</Text>
        <Mono color={colors.mute}>Pronto lo tendrá.</Mono>
        <Btn label="Volver" tone="mustard" onPress={onExit} />
      </View>
    );
  }
  const C = t.Component;
  return <C onExit={onExit} />;
}
