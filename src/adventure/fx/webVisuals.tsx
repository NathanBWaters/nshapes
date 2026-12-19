/**
 * Native / Jest stub for web-only GPU-compositor WAAPI fight-FX components.
 * Metro automatically resolves `webVisuals.web.tsx` on Web and this 0-overhead
 * stub on iOS, Android, and Jest (`jest-expo`), keeping native bundle size untouched.
 */
import type React from 'react';
import type { Card as CardType, WeaponRarity } from '@/types';
import type { SynergyAttrId } from '../types';
import type { BigHitTier, HitTier, Point, Rect, SweepKind } from './types';

export interface WebStampProps {
  at: Point; text: string; unit?: string; topWord?: string; topWordColor?: string;
  color: string; tier?: HitTier; bigTier?: BigHitTier; delay?: number;
  sticker?: boolean; sour?: boolean; fromLeft?: boolean; lead?: boolean; quiet?: boolean; maxX: number; testID?: string;
}

export interface WebTagProps { at: Point; text: string; maxX: number }

export interface WebStarburstProps {
  at: Point; delay?: number; size: number; color: string; ms?: number; bigTier?: BigHitTier; testID?: string;
}

export interface WebRingProps {
  at: Point; delay?: number; size: number; color: string; ms?: number; width?: number; testID?: string;
}

export interface WebTicksProps {
  at: Point; delay?: number; size: number; color: string; ms?: number; tier?: HitTier; testID?: string;
}

export interface WebBannerProps { rect: Rect; text: string; color: string; delay?: number }

export interface WebFlashProps { rect: Rect; delay?: number; color?: string; ms?: number }

export interface WebSweepProps { rect: Rect; kind: SweepKind; delay?: number; ms?: number; testID?: string }

export interface WebSwishRibbonProps {
  from: Point; to: Point; bend: number; color: string; delay?: number; ms: number; testID?: string;
}

export interface WebCometProps {
  from: Point; to: Point; delay?: number; ms: number; size: number; color: string; bend?: number;
}

export interface WebClassicGhostProps {
  rect: Rect; card: CardType; broken: boolean; how: 'shatter' | 'vaporise' | 'throw' | 'flip'; color: string;
  to?: Point | null; order?: number; ms?: number; holdMs?: number;
  morphSynergy?: SynergyAttrId | null; weaponName?: string | null; weaponRarity?: WeaponRarity;
  reduced: boolean;
}

export interface WebVisualsMap {
  Stamp: React.FC<WebStampProps>;
  Tag: React.FC<WebTagProps>;
  Starburst: React.FC<WebStarburstProps>;
  Ring: React.FC<WebRingProps>;
  Ticks: React.FC<WebTicksProps>;
  Banner: React.FC<WebBannerProps>;
  Flash: React.FC<WebFlashProps>;
  Sweep: React.FC<WebSweepProps>;
  SwishRibbon: React.FC<WebSwishRibbonProps>;
  Comet: React.FC<WebCometProps>;
  ClassicGhost: React.FC<WebClassicGhostProps>;
}

export const WEB_VISUALS: WebVisualsMap | null = null;
