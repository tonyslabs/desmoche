// Registro de tutoriales: un juego nuevo = una entrada aquí (y su carpeta con el guion).
import type { Tutorial } from './types';
import { desmocheTutorial } from './desmoche';

export type { Tutorial } from './types';

export const TUTORIALS: Record<string, Tutorial> = {
  [desmocheTutorial.gameId]: desmocheTutorial,
};

export const getTutorial = (gameId: string): Tutorial | null => TUTORIALS[gameId] ?? null;
