/** Shared fight-effects vocabulary: anchors, catalog rows, beats, and scripts. */
import type { Card } from '@/types';
import type { BigHitTier } from '@/utils/bigNumber';
import type { HitTier } from '@/utils/motion';
import type { RunEvent } from '../types';

export type { BigHitTier, HitTier };

export type AnchorName =
  | 'foe' | 'fighter' | 'ally' | `ally:${string}` | 'hearts' | 'clock' | 'coins' | 'hint' | 'combo' | 'board' | 'counterBar'
  | `weapon:${string}` | `passive:${string}` | `evo:${string}` | `slot:${number}`;

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

export type BoardFx = 'burst' | 'beam' | 'zap' | 'flame' | 'sparkle' | 'puff' | 'ring' | 'flip';
export type OrbKind = 'damage' | 'rainbow' | 'coin' | 'heart' | 'time' | 'hint' | 'dark' | 'spark';
export type SweepKind = 'frost' | 'gold' | 'teal' | 'whirl' | 'dark' | 'rainbow' | 'surge';
export type FighterReaction = 'ecstatic' | 'heal' | 'powerup' | 'pain' | 'entrance' | 'parry' | 'perfect_parry';
export type EnemyReaction = 'criticalHit' | 'hit' | 'gloat' | 'attack' | 'regen' | 'entrance';

export interface FxRow {
  color: string; board?: BoardFx; sweep?: SweepKind; orb?: OrbKind; to?: AnchorName; from?: 'set' | AnchorName;
  bump?: AnchorName[]; aura?: boolean; label?: (e: RunEvent) => string | null; labelColor?: string;
  banner?: boolean; damage?: boolean; ambient?: boolean; shake?: boolean;
  fighter?: FighterReaction; enemy?: EnemyReaction;
}

export interface BeatSource { ref: string; name: string; anchor: AnchorName }

export interface Beat {
  key: string; event: RunEvent; row: FxRow; at: number; land: number; cue: number; landed?: boolean; life: number;
  slots: number[]; slotDelays?: number[]; ghosts: (Card | null)[]; launch: number[]; source: BeatSource | null; label: string | null;
  lane: number; step: number; lead: boolean; named: boolean; tier: HitTier; bigTier?: BigHitTier;
  damage: number; displayDamage?: number; flies: boolean; sour: boolean; quiet: boolean; finishingBlow?: boolean;
}

export type Segment =
  | { kind: 'beats'; events: RunEvent[]; beats: Beat[]; total: number; stride: number }
  | { kind: 'cutIn'; recipes: string[] }
  | { kind: 'banner'; recipes: string[] };

export interface Script { segments: Segment[] }
