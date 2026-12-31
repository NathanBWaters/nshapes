/**
 * Three cards have to fit on the screen, whatever the phone, the letters or the words on them. A screen starts with the
 * size that suits its room, and while what is on it is taller than the room it has, takes the next smaller one. It never
 * grows back during a visit, so a Roll does not change the size of the letters twice.
 */
import { useCallback, useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

/** How big a card is drawn (`DENSITY` in `LabItemCard.tsx`), from the most air to the least. */
export const CARD_DENSITIES = ['grand', 'roomy', 'compact', 'snug', 'tight'] as const;
export type CardDensity = (typeof CARD_DENSITIES)[number];

/** The next smaller size, when `content` does not fit in `room`. */
export const nextDensity = (now: CardDensity, content: number, room: number): CardDensity =>
  content > room + 1 && room > 0 ? CARD_DENSITIES[Math.min(CARD_DENSITIES.length - 1, CARD_DENSITIES.indexOf(now) + 1)] : now;

/** `place` names the room the size was found for: turn the phone, and it starts again. */
export const useFitDensity = (start: CardDensity, place: string) => {
  const [found, setFound] = useState<{ place: string; density: CardDensity }>({ place, density: start });
  const density = found.place === place ? found.density : start;
  const room = useRef(0);
  const content = useRef(0);
  const check = useCallback(() => {
    const next = nextDensity(density, content.current, room.current);
    if (next === density) return;
    // Smaller cards have not been measured yet: the old height says nothing about them.
    content.current = 0;
    setFound({ place, density: next });
  }, [density, place]);
  const onLayout = useCallback((e: LayoutChangeEvent) => { room.current = e.nativeEvent.layout.height; check(); }, [check]);
  const onContentSizeChange = useCallback((_w: number, h: number) => { content.current = h; check(); }, [check]);
  return { density, fit: { onLayout, onContentSizeChange } };
};
