/** What a damage story is made of: where the damage came from and when. Built by `src/lab/damageStory.ts`, drawn by `BattleDamageStory.tsx`. */
import type { IconName } from '@/components/Icon';

export type DamageSourceKind = 'weapon' | 'passive' | 'skill' | 'evolution' | 'set' | 'bonus';

export interface DamageSourceMeta {
  id: string;
  name: string;
  kind: DamageSourceKind;
  weaponId?: string;
  artWeaponId?: string;
  itemArtId?: string;
  passiveArtId?: string;
  icon: IconName;
}

export interface DamageSourceSummary extends DamageSourceMeta {
  color: string;
  totalDamage: number;
  share: number;
  hits: number;
  biggestHit: number;
  /** Cumulative damage at each timeline point (length === story.points.length) */
  cumulative: number[];
}

export interface DamageTimelinePoint {
  /** Fight clock ms (or 1-based floor index when xAxisMode === 'floors') */
  tMs: number;
  label: string;
  totalCumulative: number;
  stepDamage: number;
  peakSourceId: string | null;
  callout?: string;
}

export interface CrescendoBeat {
  /** Normalized position 0.08..0.95 along the 3-second crescendo sweep */
  progress: number;
  pointIndex: number;
  sourceId: string;
  weaponId?: string;
  color: string;
  damage: number;
  label: string;
}

export interface DamageStory {
  totalDamage: number;
  durationMs: number;
  xAxisMode: 'time' | 'floors';
  sources: DamageSourceSummary[];
  /** Top up-to-5 curves plotted on the over-time graph */
  chartSources: DamageSourceSummary[];
  points: DamageTimelinePoint[];
  headline: string;
  crescendoBeats: CrescendoBeat[];
}

/** High-contrast Core Stack chart palette: distinct on dark-onyx telemetry backdrop & paper badges */
export const STORY_PALETTE = [
  '#F5B800', // Action Gold (MVP / lead curve)
  '#16AA98', // Logic Teal
  '#F0483E', // Impact Crimson
  '#38BDF8', // Sky Cobalt
  '#FB923C', // Ember Orange
  '#C084FC', // Prism Violet
  '#4ADE80', // Emerald
] as const;
