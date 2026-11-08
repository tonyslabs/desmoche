// Tokens de diseño: "mesa de cantina impresa en risografía".
// Un solo lugar para colores/tipografía: los estilos se ajustan aquí.
import { Platform } from 'react-native';

export const colors = {
  paper: '#F1E7D0',
  paperDark: '#E3D6B8',
  ink: '#14110F',
  cherry: '#D7263D',
  mustard: '#F2B134',
  felt: '#0F3D2E',
  feltLight: '#16543F',
  chalk: '#EDEAE0',
  mute: '#8A8270',
};

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayMid: 'BricolageGrotesque_600SemiBold',
  mono: 'SpaceMono_400Regular',
  monoBold: 'SpaceMono_700Bold',
};

export const radius = { s: 6, m: 12, l: 20 };
export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 40 };
export const hardShadow = Platform.select({
  web: { boxShadow: `3px 3px 0 ${colors.ink}` } as object,
  default: { shadowColor: colors.ink, shadowOffset: { width: 3, height: 3 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
});
