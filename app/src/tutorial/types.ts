import type React from 'react';

/** Tutorial de un juego: un componente que recibe `onExit`. Cada juego decide cómo enseñar; el de Desmoche
 *  es una partida armada contra la CPU sobre la pantalla real (ver desmoche/TutorialGame.tsx). */
export interface Tutorial {
  gameId: string;
  title: string;
  Component: React.ComponentType<{ onExit: () => void }>;
}
