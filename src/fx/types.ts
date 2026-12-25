/** Shared fight-effects vocabulary. */
import type { BigHitTier } from '@/utils/bigNumber';
import type { HitTier } from '@/utils/motion';

export type { BigHitTier, HitTier };

export type AnchorName =
  | 'foe' | 'fighter' | 'ally' | `ally:${string}` | 'hearts' | 'clock' | 'coins' | 'hint' | 'combo' | 'lastSet' | 'chest' | 'board' | 'counterBar'
  | `weapon:${string}` | `passive:${string}` | `evo:${string}` | `slot:${number}`;

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
export type SweepKind = 'frost' | 'gold' | 'teal' | 'whirl' | 'dark' | 'rainbow' | 'surge';
