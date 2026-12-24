/**
 * Native / Jest stub for web-only GPU-compositor WAAPI fight-FX components.
 * Metro automatically resolves `webVisuals.web.tsx` on Web and this 0-overhead
 * stub on iOS, Android, and Jest (`jest-expo`), keeping native bundle size untouched.
 */
import type React from 'react';
import type { BigHitTier, HitTier, Point, Rect } from './types';

export interface WebStampProps {
  at: Point; text: string; unit?: string; topWord?: string; topWordColor?: string;
  color: string; tier?: HitTier; bigTier?: BigHitTier; delay?: number;
  sticker?: boolean; sour?: boolean; fromLeft?: boolean; lead?: boolean; quiet?: boolean; maxX: number; testID?: string;
}

export interface WebStarburstProps {
  at: Point; delay?: number; size: number; color: string; ms?: number; bigTier?: BigHitTier; testID?: string;
}

export interface WebRingProps {
  at: Point; delay?: number; size: number; color: string; ms?: number; width?: number; testID?: string;
}

export interface WebTicksProps {
  at: Point; delay?: number; size: number; color: string; ms?: number; tier?: HitTier; testID?: string;
}

export interface WebFlashProps { rect: Rect; delay?: number; color?: string; ms?: number }

export interface WebVisualsMap {
  Stamp: React.FC<WebStampProps>;
  Starburst: React.FC<WebStarburstProps>;
  Ring: React.FC<WebRingProps>;
  Ticks: React.FC<WebTicksProps>;
  Flash: React.FC<WebFlashProps>;
}

export const WEB_VISUALS: WebVisualsMap | null = null;
