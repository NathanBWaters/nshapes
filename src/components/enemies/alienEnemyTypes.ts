import type { ImageSourcePropType } from 'react-native';
import type { HitTier } from '@/utils/motion';

export const ALIEN_POSE_KEYS = [
  'idle',
  'closeup',
  'hit_light',
  'hit_medium',
  'hit_heavy',
  'defeated',
] as const;

export type AlienPoseKey = (typeof ALIEN_POSE_KEYS)[number];
export type AlienHitPoseKey = 'hit_light' | 'hit_medium' | 'hit_heavy';
export type AlienDamageTier = 'light' | 'medium' | 'heavy';
export type AlienBrainTier = 1 | 2 | 3 | 4 | 5;
export type AlienStandeeVariant = 'full' | 'closeup';
export type AlienPoseAssets = Record<AlienPoseKey, ImageSourcePropType>;
export type PartialAlienPoseAssets = Partial<Record<AlienPoseKey, ImageSourcePropType>>;

export const ALIEN_DAMAGE_THRESHOLDS = { lightMax: 50, heavyMin: 200 } as const;

export const ALIEN_HIT_HOLD_MS: Record<AlienDamageTier, number> = {
  light: 300,
  medium: 420,
  heavy: 540,
};

export const ALIEN_DAMAGE_TIER_RANK: Record<AlienDamageTier, 0 | 1 | 2> = {
  light: 0,
  medium: 1,
  heavy: 2,
};

export function getAlienHitTier(damage: number): AlienDamageTier {
  if (!Number.isFinite(damage) || damage <= ALIEN_DAMAGE_THRESHOLDS.lightMax) return 'light';
  return damage < ALIEN_DAMAGE_THRESHOLDS.heavyMin ? 'medium' : 'heavy';
}

export function alienHitPoseForTier(tier: AlienDamageTier): AlienHitPoseKey {
  return tier === 'heavy' ? 'hit_heavy' : tier === 'medium' ? 'hit_medium' : 'hit_light';
}

export function getAlienHitPose(damage: number): AlienHitPoseKey {
  return alienHitPoseForTier(getAlienHitTier(damage));
}

export function alienHitTierFromLegacyHitTier(hitTier?: HitTier, isCrit = false): AlienDamageTier {
  if (hitTier !== undefined) {
    if (hitTier >= 3) return 'heavy';
    if (hitTier >= 1) return 'medium';
  }
  return isCrit ? 'medium' : 'light';
}

export const ALIEN_CODE_MOTION_EFFECTS = [
  'orbiting_cards',
  'rotating_eye',
  'brain_pulse',
  'ufo_hover_beam',
  'lightning_halo',
  'orbiting_shapes',
  'musical_notes',
  'spark_burst',
  'dizzy_stars',
  'standee_pedestal',
] as const;

export type AlienCodeMotionEffect = (typeof ALIEN_CODE_MOTION_EFFECTS)[number];

const CODE_MOTION_EFFECT_SET: ReadonlySet<string> = new Set(ALIEN_CODE_MOTION_EFFECTS);

const CODE_MOTION_ALIASES: Record<string, AlienCodeMotionEffect> = {
  ufo_beam: 'ufo_hover_beam', tractor_beam: 'ufo_hover_beam', hover_beam: 'ufo_hover_beam', saucer_beam: 'ufo_hover_beam',
  brain_waves: 'brain_pulse', psychic_pulse: 'brain_pulse', psychic_waves: 'brain_pulse',
  electric_halo: 'lightning_halo', cosmic_halo: 'lightning_halo', lightning_arcs: 'lightning_halo',
  floating_cards: 'orbiting_cards', mind_cards: 'orbiting_cards',
  floating_shapes: 'orbiting_shapes', orbiting_runes: 'orbiting_shapes',
  targeting_eye: 'rotating_eye', scanning_eye: 'rotating_eye', eye_scan: 'rotating_eye',
  sparks: 'spark_burst', spark_aura: 'spark_burst',
  music_notes: 'musical_notes', boombox_notes: 'musical_notes',
  ko_stars: 'dizzy_stars', stars: 'dizzy_stars',
  pedestal: 'standee_pedestal', standee_tilt: 'standee_pedestal',
};

export function normalizeAlienCodeMotionEffect(raw: string): AlienCodeMotionEffect | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return CODE_MOTION_EFFECT_SET.has(key)
    ? (key as AlienCodeMotionEffect)
    : (CODE_MOTION_ALIASES[key] ?? null);
}

export function normalizeAlienCodeMotionLayers(
  layers: readonly string[] | null | undefined
): AlienCodeMotionEffect[] {
  if (!layers?.length) return [];
  const out: AlienCodeMotionEffect[] = [];
  for (const raw of layers) {
    const normalized = normalizeAlienCodeMotionEffect(raw);
    if (normalized && !out.includes(normalized)) out.push(normalized);
  }
  return out;
}

export interface AlienVisualProfile {
  slug: string;
  legacyKey?: string;
  legacyName?: string;
  alienName?: string;
  brainTier?: AlienBrainTier;
  accentColor?: string;
  secondaryColor?: string;
  codeMotionLayers: readonly AlienCodeMotionEffect[];
  hover?: boolean;
  displayScale?: number;
  displayOffsetY?: number;
  bakedPaperBorder?: boolean;
}

export interface AlienManifestEntryLike {
  slug: string;
  legacyKey?: string;
  legacyName?: string;
  alienName?: string;
  brainTier?: number;
  accentColor?: string;
  secondaryColor?: string;
  codeMotionLayers?: readonly string[];
  hover?: boolean;
  displayScale?: number;
  displayOffsetY?: number;
}
