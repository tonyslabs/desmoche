import React, { createContext, useContext, useEffect, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

export interface Rect { x: number; y: number; w: number; h: number }
export interface AnchorRegistry { set(id: string, node: any): void }
export const AnchorCtx = createContext<AnchorRegistry | null>(null);

/**
 * Marca un pedazo de la pantalla real para que el tutorial pueda señalarlo.
 * Fuera del tutorial no hay registro: sin `style` no agrega nada (fragmento) y con `style` es un View normal,
 * así que el juego se ve y se comporta exactamente igual.
 */
export function Anchor({ id, style, children }: { id: string; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const reg = useContext(AnchorCtx);
  const ref = useRef<any>(null);
  useEffect(() => {
    reg?.set(id, ref.current);
    return () => reg?.set(id, null);
  }, [reg, id]);
  if (!reg && !style) return <>{children}</>;
  return <View ref={ref} collapsable={false} style={style}>{children}</View>;
}
