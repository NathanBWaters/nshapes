import type { Point,Rect } from '@/fx/types';

export const foeContactEdgeOf = (foeRect: Rect): Point => ({ x: foeRect.x + foeRect.w * 0.16, y: foeRect.y + foeRect.h * 0.46 });

export const hashBeatSeed = (key: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
};
