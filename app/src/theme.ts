// Tokens de diseño. Hay dos temas y el principal es "clásico":
//  - clasico: el patio de barrio: mesa y sillas de plástico blanco bajo la noche azul.
//  - casino:  la mesa de fieltro verde de siempre, con madera y mostaza.
// `colors` es UN objeto mutable: applyTheme() lo reescribe y la app se remonta (App.tsx usa key={theme}),
// así que todo lo que lea `colors` al renderizar cambia de tema sin tocar cada componente.
import { Platform } from 'react-native';

export type ThemeName = 'clasico' | 'casino';

export interface Palette {
  paper: string;      // papel de las cartas y paneles
  paperDark: string;
  ink: string;        // tinta: bordes y texto sobre papel
  cherry: string;     // rojo de acción / palos rojos
  mustard: string;    // acento sobre fondo oscuro
  felt: string;       // fondo de pantalla
  feltLight: string;  // superficie de la mesa
  chalk: string;      // texto claro sobre fondo oscuro
  mute: string;       // texto apagado sobre fondo oscuro
  dots: string;       // trama del fondo
  // lo que se escribe SOBRE la mesa (en clásico la mesa es blanca, así que el texto va oscuro)
  tableInk: string;
  tableMute: string;
  tableAccent: string;
  tableDark: boolean; // ¿la superficie de la mesa es oscura? (decide el estilo de chips y botones sobre ella)
}

export const PALETTES: Record<ThemeName, Palette> = {
  clasico: {
    paper: '#FCF9F2', paperDark: '#ECE6D8', ink: '#141824', cherry: '#D92B3A', mustard: '#FFD043',
    felt: '#0A2458', feltLight: '#F6F5EF', chalk: '#EEF3FF', mute: '#8DA5D9', dots: '#13367C',
    tableInk: '#12223D', tableMute: '#526484', tableAccent: '#C0391B', tableDark: false,
  },
  casino: {
    paper: '#F3EAD6', paperDark: '#E4D6B7', ink: '#14110F', cherry: '#D7263D', mustard: '#F2B134',
    felt: '#0B3325', feltLight: '#175B43', chalk: '#F0EDE3', mute: '#918977', dots: '#124634',
    tableInk: '#F0EDE3', tableMute: '#CCC7B6', tableAccent: '#F5B83D', tableDark: true,
  },
};

export const THEME_LABELS: Record<ThemeName, { name: string; hint: string }> = {
  clasico: { name: 'Clásico', hint: 'Mesa y sillas de plástico, patio de barrio' },
  casino: { name: 'Casino', hint: 'Fieltro verde y madera' },
};

export const DEFAULT_THEME: ThemeName = 'clasico';
export const colors: Palette = { ...PALETTES[DEFAULT_THEME] };
export const current: { name: ThemeName } = { name: DEFAULT_THEME };

export function applyTheme(name: ThemeName) {
  current.name = name;
  Object.assign(colors, PALETTES[name]);
}

export const fonts = {
  display: 'BricolageGrotesque_800ExtraBold',
  displayMid: 'BricolageGrotesque_600SemiBold',
  mono: 'SpaceMono_400Regular',
  monoBold: 'SpaceMono_700Bold',
};

export const radius = { s: 6, m: 12, l: 20 };
export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 40 };
// la tinta es igual en los dos temas, por eso la sombra dura se puede calcular una sola vez
export const hardShadow = Platform.select({
  web: { boxShadow: `3px 3px 0 ${PALETTES.clasico.ink}` } as object,
  default: { shadowColor: PALETTES.clasico.ink, shadowOffset: { width: 3, height: 3 }, shadowOpacity: 1, shadowRadius: 0, elevation: 4 },
});
