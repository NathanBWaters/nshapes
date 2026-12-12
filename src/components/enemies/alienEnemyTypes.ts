import type { ImageSourcePropType } from 'react-native';
import type { HitTier } from '@/utils/motion';

/**
 * Canonical 6-pose die-cut WebP asset pack for every papercraft alien enemy.
 * Generated into `assets/enemies/aliens/<slug>/<pose>.webp`.
 */
export const ALIEN_POSE_KEYS = [
  'idle',
  'closeup',
  'hit_light',
  'hit_medium',
  'hit_heavy',
  'defeated',
] as const;

export type AlienPoseKey = (typeof ALIEN_POSE_KEYS)[number];

/** Hit-reaction pose keys indexed by `AlienDamageTier`. */
export type AlienHitPoseKey = 'hit_light' | 'hit_medium' | 'hit_heavy';

/**
 * 3-tier damage-scaled hit reaction intensity:
 * - `'light'`  (`1–50` damage, `damage <= 50`)   → `hit_light` (funny rattled/annoyed flinch)
 * - `'medium'` (`51–199` damage, `50 < d < 200`) → `hit_medium` (exaggerated jolt / crossed-eyes)
 * - `'heavy'`  (`200+` damage, `damage >= 200`)  → `hit_heavy` (hilarious cartoon wallop / stars)
 */
export type AlienDamageTier = 'light' | 'medium' | 'heavy';

/**
 * Inclusive lower/upper damage tier boundary constants:
 * - `damage <= ALIEN_DAMAGE_THRESHOLDS.lightMax` (`<= 50`)   → `'light'`
 * - `damage < ALIEN_DAMAGE_THRESHOLDS.heavyMin` (`51..199`)  → `'medium'`
 * - `damage >= ALIEN_DAMAGE_THRESHOLDS.heavyMin` (`>= 200`)  → `'heavy'`
 */
export const ALIEN_DAMAGE_THRESHOLDS = {
  lightMax: 50,
  heavyMin: 200,
} as const;

/**
 * How long (ms) each damage tier flashes its exaggerated hit pose before settling
 * cleanly back to `idle`. All tiers stay comfortably inside `FX_BUDGET.maxCascadeMs` (650 ms)
 * and align with `HIT.painHoldMs` (`540 ms` in `src/utils/motion.ts`).
 */
export const ALIEN_HIT_HOLD_MS: Record<AlienDamageTier, number> = {
  light: 300,
  medium: 420,
  heavy: 540,
};

/** Relative severity rank (`0 < 1 < 2`) used to prevent tiny cascade follow-ups from downgrading a heavy wallop. */
export const ALIEN_DAMAGE_TIER_RANK: Record<AlienDamageTier, 0 | 1 | 2> = {
  light: 0,
  medium: 1,
  heavy: 2,
};

/**
 * Maps a numeric player attack damage value into NShapes' 3 alien hit-reaction tiers:
 * - `<= 50` (including `1..50`, or non-finite/non-positive fallback) → `'light'`
 * - `51..199` (`> 50 && < 200`)                                     → `'medium'`
 * - `>= 200` (`200+`)                                               → `'heavy'`
 */
export function getAlienHitTier(damage: number): AlienDamageTier {
  if (!Number.isFinite(damage) || damage <= ALIEN_DAMAGE_THRESHOLDS.lightMax) {
    return 'light';
  }
  if (damage < ALIEN_DAMAGE_THRESHOLDS.heavyMin) {
    return 'medium';
  }
  return 'heavy';
}

/** Maps an `AlienDamageTier` to its corresponding static die-cut hit pose key. */
export function alienHitPoseForTier(tier: AlienDamageTier): AlienHitPoseKey {
  switch (tier) {
    case 'heavy':
      return 'hit_heavy';
    case 'medium':
      return 'hit_medium';
    default:
      return 'hit_light';
  }
}

/** Direct helper: numeric damage → `'hit_light' | 'hit_medium' | 'hit_heavy'`. */
export function getAlienHitPose(damage: number): AlienHitPoseKey {
  return alienHitPoseForTier(getAlienHitTier(damage));
}

/**
 * Fallback tier resolver for call sites that pass legacy `HitTier` (`0..3`) or
 * `crit_pain` without a concrete numeric `damage` value (e.g. gallery previews).
 */
export function alienHitTierFromLegacyHitTier(
  hitTier?: HitTier,
  isCrit = false
): AlienDamageTier {
  if (hitTier !== undefined) {
    if (hitTier >= 3) return 'heavy';
    if (hitTier >= 1) return 'medium';
    return isCrit ? 'medium' : 'light';
  }
  return isCrit ? 'medium' : 'light';
}

/**
 * Lightweight GPU-composited SVG/Reanimated overlay layers that animate around static
 * die-cut alien standees WITHOUT needing full 64-frame sprite sheets.
 */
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

/** Friendly aliases accepted from `docs/alien-roster-manifest.json` or future tooling. */
const CODE_MOTION_ALIASES: Record<string, AlienCodeMotionEffect> = {
  ufo_beam: 'ufo_hover_beam',
  tractor_beam: 'ufo_hover_beam',
  hover_beam: 'ufo_hover_beam',
  saucer_beam: 'ufo_hover_beam',
  brain_waves: 'brain_pulse',
  psychic_pulse: 'brain_pulse',
  psychic_waves: 'brain_pulse',
  electric_halo: 'lightning_halo',
  cosmic_halo: 'lightning_halo',
  lightning_arcs: 'lightning_halo',
  floating_cards: 'orbiting_cards',
  mind_cards: 'orbiting_cards',
  floating_shapes: 'orbiting_shapes',
  orbiting_runes: 'orbiting_shapes',
  targeting_eye: 'rotating_eye',
  scanning_eye: 'rotating_eye',
  eye_scan: 'rotating_eye',
  sparks: 'spark_burst',
  spark_aura: 'spark_burst',
  music_notes: 'musical_notes',
  boombox_notes: 'musical_notes',
  ko_stars: 'dizzy_stars',
  stars: 'dizzy_stars',
  pedestal: 'standee_pedestal',
  standee_tilt: 'standee_pedestal',
};

/** Normalizes a manifest/raw effect identifier into a canonical `AlienCodeMotionEffect` (or `null`). */
export function normalizeAlienCodeMotionEffect(raw: string): AlienCodeMotionEffect | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (CODE_MOTION_EFFECT_SET.has(key)) {
    return key as AlienCodeMotionEffect;
  }
  return CODE_MOTION_ALIASES[key] ?? null;
}

/** Deduplicated normalization of an array of raw/canonical `codeMotionLayers`. */
export function normalizeAlienCodeMotionLayers(
  layers: readonly string[] | null | undefined
): AlienCodeMotionEffect[] {
  if (!layers || layers.length === 0) return [];
  const out: AlienCodeMotionEffect[] = [];
  for (let i = 0; i < layers.length; i++) {
    const normalized = normalizeAlienCodeMotionEffect(layers[i]);
    if (normalized && !out.includes(normalized)) {
      out.push(normalized);
    }
  }
  return out;
}

/** Complete 6-pose static image bundle for one alien enemy slug. */
export type AlienPoseAssets = Record<AlienPoseKey, ImageSourcePropType>;

/** Partial pose bundle accepted for overrides, pilots, or progressive art generation. */
export type PartialAlienPoseAssets = Partial<Record<AlienPoseKey, ImageSourcePropType>>;

/** Brain-scale progression tier across NShapes' 5 invasion worlds (1 = tiny pea-brain, 5 = cosmic brain-lord). */
export type AlienBrainTier = 1 | 2 | 3 | 4 | 5;

/** Display variant: full paper-standee in live arenas vs tight face/brain-dome close-up portrait in briefings/badges. */
export type AlienStandeeVariant = 'full' | 'closeup';

/**
 * Runtime visual & code-motion descriptor for an alien enemy.
 * Field names (`slug`, `legacyKey`, `legacyName`, `alienName`, `brainTier`, `codeMotionLayers`)
 * align directly with `docs/alien-roster-manifest.json`.
 */
export interface AlienVisualProfile {
  /** Canonical kebab-case slug matching `assets/enemies/aliens/<slug>/`. */
  slug: string;
  /** Optional legacy key / enemy name for seamless migration lookup. */
  legacyKey?: string;
  legacyName?: string;
  /** Display alien name. */
  alienName?: string;
  /** Brain scale progression tier (`1..5`). */
  brainTier?: AlienBrainTier;
  /** Primary overlay accent color (tractor beam, brain wave, reticle, halo). */
  accentColor?: string;
  /** Secondary overlay accent color (tri-color lightning, psychic highlights). */
  secondaryColor?: string;
  /** Lightweight code-animated overlay layers rendered behind & in front of the standee. */
  codeMotionLayers: readonly AlienCodeMotionEffect[];
  /** Enables subtle vertical hover float (UFO saucers, psychic lotus thrones). */
  hover?: boolean;
  /** Optional scale calibration multiplier (default `1`). */
  displayScale?: number;
  /** Optional vertical baseline offset ratio relative to `size` (default `0`). */
  displayOffsetY?: number;
  /** True when the die-cut WebP already bakes a crisp white paper sticker border (default `true`). */
  bakedPaperBorder?: boolean;
}

/** Minimal manifest entry shape compatible with `docs/alien-roster-manifest.json`. */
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
