/**
 * Summit Peak → TrioEvo Main-Game "Dopamine Max" VFX Bridge (`src/lab/labDopamine.ts`).
 *
 * Translates every step-by-step Summit Peak `ChainStep` into TrioEvo's real
 * GPU/Canvas2D `DopamineBurstPayload` so players see the FULL main-game particle
 * storms, blast craters, sky lightning, prism lasers, wildfire flames, bouncing
 * card shards, weapon tethers, and enemy-homing impacts fire one-by-one in sync
 * with the Chain Theater — scaling dramatically as damage grows!
 */
import type { Anchors } from '@/fx/anchors';
import type { BigHitTier, HitTier, Point, Rect } from '@/fx/types';
import { foeContactEdgeOf, hashBeatSeed } from '@/fx/dopamineMax/beats';
import { EVENT_DOPAMINE_PROFILES, PASSIVE_DOPAMINE_PROFILES, type HeroLook } from '@/fx/dopamineMax/eventProfiles';
import type { DopamineBurstPayload, WeaponVfxProfile } from '@/fx/dopamineMax/types';
import { WEAPON_DOPAMINE_PROFILES } from '@/fx/dopamineMax/weaponProfiles';
import type { CharacterName } from '@/types';
import { landsOf } from './story';
import type { ChainStep } from './types';

/** Maps all 15 canonical TrioEvo heroes to their handcrafted `PASSIVE_DOPAMINE_PROFILES` key. */
const FIGHTER_DOPAMINE_KEY: Readonly<Record<CharacterName, HeroLook>> = {
  'Orange Tabby': 'scrappy',
  'Sly Fox': 'hot_streak',
  Corgi: 'zoomies',
  'Emperor Penguin': 'deep_freeze',
  Axolotl: 'big_scoop',
  Panda: 'last_stand',
  'Cairn Turtle': 'living_monument',
  'Ember Tiger': 'crucible_blaze',
  'Plump Pig': 'chromatic_ladder',
  'Bandit Raccoon': 'counterfeit_stamp',
  'Crafty Platypus': 'three_shell_finale',
  'Chill Capybara': 'voltaic_storm',
  'Sleepy Sloth': 'coiled_ambush',
  'March Hare': 'four_four_pocket',
  Monkey: 'third_card_crown',
};

/** Maps Summit Peak weapon IDs whose names differ slightly from Armory profile IDs. */
const LAB_WEAPON_DOPAMINE_ALIAS: Readonly<Record<string, string>> = {
  'link-stone': 'connector',
  'prism-compass': 'catalyst-prism',
  'aegis-ward': 'life-vessel',
  'overvolt-coil': 'amplifier-coil',
  'prism-veil': 'rainbow-charm',
  'keen-dagger': 'twin-blade',
  'crossbow-sight': 'wanted-poster',
  'glass-lance': 'prismatic-ray',
  'sniper-lens': 'mirror-shard',
  'heart-siphon': 'life-vessel',
  'clone-mirror': 'twin-seed',
  'world-brush': 'paint-roller',
};

const centerOfRect = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Compute TrioEvo BigHitTier (`0..5`) directly from step damage, crits, and KO state! */
export const labStepBigTier = (
  step: Pick<ChainStep, 'damageDelta' | 'vfx' | 'isCrit'>,
  isFinishingBlow = false
): BigHitTier => {
  const dmg = Math.max(0, step.damageDelta);
  let tier =
    dmg >= 380 ? 5
      : dmg >= 190 ? 4
        : dmg >= 95 ? 3
          : dmg >= 42 ? 2
            : dmg >= 18 ? 1
              : 0;
  if (step.isCrit) tier = Math.min(5, tier + 1);
  if (step.vfx === 'explosion' && dmg >= 28) tier = Math.min(5, Math.max(tier, 2));
  if (isFinishingBlow && dmg > 0) tier = Math.min(5, Math.max(tier, 4));
  return tier as BigHitTier;
};

export const labStepHitTier = (bigTier: BigHitTier): HitTier =>
  (bigTier >= 4 ? 3 : bigTier >= 2 ? 2 : bigTier >= 1 ? 1 : 0) as HitTier;

/** Resolve the exact handcrafted TrioEvo `WeaponVfxProfile` for any Lab `ChainStep`. */
export const resolveLabStepDopamineProfile = (
  step: Pick<ChainStep, 'kind' | 'vfx' | 'sourceRef' | 'weaponVoiceId' | 'accent' | 'icon' | 'isCrit'>
): WeaponVfxProfile => {
  // 1. Explicit high-impact VFX channels always read unmistakably step-by-step!
  if (step.vfx === 'explosion' || step.kind === 'blast') {
    return step.kind === 'pinata'
      ? WEAPON_DOPAMINE_PROFILES.pinata
      : WEAPON_DOPAMINE_PROFILES['blast-powder'];
  }
  if (step.vfx === 'beam' || step.kind === 'laser') {
    return WEAPON_DOPAMINE_PROFILES['prismatic-ray'];
  }
  if (step.vfx === 'flame' || step.kind === 'fire') {
    return WEAPON_DOPAMINE_PROFILES['flint-spark'];
  }
  if (step.kind === 'ricochet') {
    return WEAPON_DOPAMINE_PROFILES['chaos-shard'];
  }
  if (step.kind === 'bolt') {
    return PASSIVE_DOPAMINE_PROFILES.voltaic_storm;
  }
  if (step.kind === 'link') {
    return EVENT_DOPAMINE_PROFILES.link_burst;
  }
  if (step.kind === 'fighter' && step.sourceRef.startsWith('fighter:')) {
    const hero = step.sourceRef.slice(8) as CharacterName;
    const key = FIGHTER_DOPAMINE_KEY[hero];
    if (key && PASSIVE_DOPAMINE_PROFILES[key]) return PASSIVE_DOPAMINE_PROFILES[key];
  }
  if (step.sourceRef.startsWith('weapon:')) {
    const wid = step.sourceRef.slice(7);
    const aliased = LAB_WEAPON_DOPAMINE_ALIAS[wid] ?? wid;
    if (WEAPON_DOPAMINE_PROFILES[aliased]) return WEAPON_DOPAMINE_PROFILES[aliased];
  }
  if (step.kind === 'echo') {
    return WEAPON_DOPAMINE_PROFILES['echo-stone'];
  }
  if (step.kind === 'rainbow' || step.kind === 'prism') {
    return EVENT_DOPAMINE_PROFILES.rainbow;
  }
  if (step.kind === 'coin' || step.vfx === 'coin') {
    return EVENT_DOPAMINE_PROFILES.coins;
  }
  if (step.kind === 'shield' || step.vfx === 'shield') {
    return EVENT_DOPAMINE_PROFILES.shield_gained;
  }
  if (step.kind === 'slot_power' || step.vfx === 'anvil') {
    return WEAPON_DOPAMINE_PROFILES['mirror-shard'];
  }
  if (step.kind === 'clarity') {
    return WEAPON_DOPAMINE_PROFILES['clarity-lens'];
  }
  if (step.kind === 'mark') {
    return WEAPON_DOPAMINE_PROFILES.magnet;
  }
  if (step.kind === 'streak') {
    return WEAPON_DOPAMINE_PROFILES['war-drum'];
  }
  if (step.kind === 'crit') {
    return WEAPON_DOPAMINE_PROFILES['twin-blade'] ?? EVENT_DOPAMINE_PROFILES.rainbow;
  }
  if (step.kind === 'heal') {
    return EVENT_DOPAMINE_PROFILES.shield_gained;
  }
  if (step.kind === 'luck') {
    return PASSIVE_DOPAMINE_PROFILES.third_card_crown;
  }
  if (step.vfx === 'zap') {
    return EVENT_DOPAMINE_PROFILES.ricochet;
  }
  if (step.vfx === 'starburst') {
    return EVENT_DOPAMINE_PROFILES.rainbow;
  }
  return EVENT_DOPAMINE_PROFILES.hit;
};

/** Scale a profile's particle count, velocity, and mid-air secondary bursts with step damage! */
const scaleProfileForDamage = (
  base: WeaponVfxProfile,
  step: Pick<ChainStep, 'damageDelta' | 'vfx' | 'isCrit'>,
  bigTier: BigHitTier,
  isFinishingBlow: boolean
): WeaponVfxProfile => {
  const isBoom = step.vfx === 'explosion' || step.vfx === 'beam' || step.vfx === 'zap' || step.vfx === 'flame';
  const countScale =
    bigTier >= 5 ? 2.35
      : bigTier === 4 ? 1.95
        : bigTier === 3 ? 1.65
          : bigTier === 2 ? 1.38
            : bigTier === 1 ? 1.15
              // Nothing was hit: a sprinkle, so the seats and the board stay readable.
              : step.damageDelta <= 0 ? 0.4 : isBoom ? 1.05 : 0.92;
  const speedScale = 1 + bigTier * 0.1;
  const intensity = Math.min(1.8, (base.intensity ?? 1.15) * (1 + bigTier * 0.12 + (step.isCrit ? 0.15 : 0)));
  return {
    ...base,
    intensity,
    rainbow: Boolean(base.rainbow || step.isCrit),
    particles: {
      ...base.particles,
      count: Math.max(step.damageDelta <= 0 ? 6 : 14, Math.min(96, Math.round(base.particles.count * countScale))),
      speedMin: Math.round(base.particles.speedMin * speedScale),
      speedMax: Math.round(base.particles.speedMax * speedScale),
      secondaryPop: Boolean(base.particles.secondaryPop || bigTier >= 2 || step.isCrit || isFinishingBlow),
      ttlMs: Math.min(800, Math.round(base.particles.ttlMs * (1 + bigTier * 0.06))),
    },
  };
};

/**
 * Translate Lab's human-scale damage (15..600+) into `particleEngine.ts`'s logarithmic
 * ballistic damage curve so small hits pop crisply, 80+ blasts explode violently, and
 * 300+ / KO detonations unleash full mega-particle storms!
 */
export const scaleLabVfxDamage = (
  step: Pick<ChainStep, 'damageDelta' | 'vfx' | 'isCrit'>,
  bigTier: BigHitTier,
  isFinishingBlow: boolean
): number => {
  const raw = Math.max(0, step.damageDelta);
  if (raw <= 0) return step.vfx === 'explosion' ? 450 : 180;
  const mult =
    isFinishingBlow ? 220
      : step.vfx === 'explosion' ? 48
        : step.vfx === 'beam' || step.vfx === 'flame' ? 36
          : 26;
  const critBoost = step.isCrit ? 1.8 : 1;
  const tierFloor = bigTier >= 4 ? 52_000 : bigTier === 3 ? 12_000 : bigTier === 2 ? 3_200 : 0;
  return Math.max(tierFloor, Math.round(raw * mult * critBoost));
};

export interface LabImpactStampSpec {
  id: string;
  at: Point;
  text: string;
  topWord?: string;
  color: string;
  tier: HitTier;
  bigTier: BigHitTier;
  isCrit: boolean;
  isExplosion: boolean;
}

export interface LabStepVfxBundle {
  burst: DopamineBurstPayload | null;
  stamp: LabImpactStampSpec | null;
  shakeAmplitude: number;
}

/** Build the live full-screen `DopamineBurstPayload` + enemy `Stamp` for one Lab `ChainStep`. */
export const buildLabStepVfxBundle = (opts: {
  step: ChainStep;
  stepIndex: number;
  chainNonce: number;
  anchors: Anchors;
  boardLength: number;
  isFinishingBlow: boolean;
  isRainbowMatch: boolean;
}): LabStepVfxBundle => {
  const { stepIndex, chainNonce, anchors, boardLength, isFinishingBlow, isRainbowMatch } = opts;
  // While a hit is being added up nothing flies: the seats and the number tell it. The foe is hit once, by all of it.
  if (opts.step.kind === 'boost' && landsOf(opts.step) <= 0) return { burst: null, stamp: null, shakeAmplitude: 0 };
  const building = opts.step.lands === 0;
  const step: ChainStep = opts.step.lands === undefined ? opts.step : { ...opts.step, damageDelta: opts.step.lands };
  const boardRect = anchors.rect('board');
  const foeRect = anchors.rect('foe');
  const fighterRect = anchors.rect('fighter');
  const coinsRect = anchors.rect('coins');

  // Collect exact measured screen rects for every affected card slot!
  const slotRects: Rect[] = [];
  const seenSlots = new Set<number>();
  for (const s of step.affectedSlots) {
    if (s >= 0 && s < boardLength && !seenSlots.has(s)) {
      seenSlots.add(s);
      const r = anchors.rect(`slot:${s}`);
      if (r) slotRects.push(r);
    }
  }
  // Fallback to center card or board center if no slots were explicitly tagged
  if (slotRects.length === 0) {
    const mid = anchors.rect(`slot:${Math.min(4, Math.max(0, Math.floor(boardLength / 2)))}`);
    if (mid) slotRects.push(mid);
    else if (boardRect) {
      const w = Math.max(64, boardRect.w * 0.28);
      const h = Math.max(72, boardRect.h * 0.24);
      slotRects.push({ x: boardRect.x + (boardRect.w - w) / 2, y: boardRect.y + (boardRect.h - h) / 2, w, h });
    }
  }

  const bigTier = labStepBigTier(step, isFinishingBlow);
  const hitTier = labStepHitTier(bigTier);
  const baseProfile = resolveLabStepDopamineProfile(step);
  const profile = scaleProfileForDamage(baseProfile, step, bigTier, isFinishingBlow);

  // Resolve firing source anchor on the Gear Rail or Hero Avatar for visible weapon tether!
  let sourcePoint: Point | null = null;
  if (step.sourceRef.startsWith('weapon:')) {
    const wr = anchors.rect(`weapon:${step.sourceRef.slice(7)}`);
    if (wr) sourcePoint = centerOfRect(wr);
  } else if (step.sourceRef.startsWith('relic:')) {
    const pr = anchors.rect(`passive:${step.sourceRef.slice(6)}`);
    if (pr) sourcePoint = centerOfRect(pr);
  } else if (step.sourceRef.startsWith('fighter:')) {
    if (fighterRect) sourcePoint = centerOfRect(fighterRect);
  }
  if (!sourcePoint && fighterRect) sourcePoint = centerOfRect(fighterRect);

  const homingTargetPoint =
    step.damageDelta > 0 && foeRect
      ? foeContactEdgeOf(foeRect)
      : step.coinsDelta > 0 && coinsRect
        ? centerOfRect(coinsRect)
        : foeRect && step.kind === 'match' && !building
          ? foeContactEdgeOf(foeRect)
          : null;

  const id = `lab-dopa-${chainNonce}-${step.id}-${stepIndex}`;
  const vfxDamage = scaleLabVfxDamage(step, bigTier, isFinishingBlow);
  const burst: DopamineBurstPayload | null = slotRects.length > 0
    ? {
        id,
        profile,
        sourcePoint,
        slotRects: slotRects.slice(0, 9),
        targetPoint: homingTargetPoint,
        boardRect,
        step: stepIndex,
        bigTier,
        isLeadSet: step.kind === 'match' && stepIndex === 0,
        isRainbow: Boolean(isRainbowMatch || step.kind === 'rainbow' || step.kind === 'prism' || step.isCrit),
        delayMs: 0,
        explosionDelayMs: 0,
        homingTargetPoint,
        homingCount: homingTargetPoint ? Math.min(16, 6 + bigTier * 2 + (step.vfx === 'explosion' ? 2 : 0)) : undefined,
        damage: vfxDamage,
        isDominantOnSlot: true,
        isFoeOrSour: false,
        isFinishingBlow: Boolean(isFinishingBlow && step.damageDelta > 0),
        edgeBounce: true,
        seed: hashBeatSeed(id),
      }
    : null;

  // Floating impact Stamp right on the Enemy for every damaging step!
  let stamp: LabImpactStampSpec | null = null;
  if (step.damageDelta > 0 && foeRect) {
    const laneOffset = (stepIndex % 3) * 18;
    const at: Point = {
      x: Math.max(76, foeRect.x - 16 - (stepIndex % 2) * 26),
      y: Math.max(24, foeRect.y + foeRect.h * 0.34 + laneOffset),
    };
    const topWord = step.isSuperCrit
      ? 'SUPER CRIT!'
      : step.isCrit
        ? 'CRIT!'
        : step.vfx === 'explosion'
          ? (bigTier >= 3 ? 'MEGA BOOM!' : 'BOOM!')
          : step.vfx === 'beam'
            ? 'LASER!'
            : step.vfx === 'zap'
              ? 'ZAP!'
              : step.vfx === 'flame'
                ? 'BURN!'
                : step.kind === 'link'
                  ? 'SNAP!'
                  : step.kind === 'heal'
                    ? 'OVERHEAL!'
                    : undefined;
    stamp = {
      id: `stamp-${id}`,
      at,
      text: `${step.damageDelta}`,
      topWord,
      color: step.isSuperCrit ? '#9333EA' : step.isCrit ? '#D97706' : step.accent,
      tier: hitTier,
      bigTier,
      isCrit: Boolean(step.isCrit),
      isExplosion: step.vfx === 'explosion',
    };
  }

  // Damage-scaled camera shake so massive explosions genuinely shake the screen!
  const shakeAmplitude =
    step.damageDelta <= 0
      ? (step.vfx === 'starburst' ? 3 : 0)
      : isFinishingBlow
        ? 11
        : step.vfx === 'explosion'
          ? Math.min(11, 4.5 + bigTier * 1.4)
          : step.vfx === 'beam' || step.vfx === 'flame'
            ? Math.min(8.5, 3.2 + bigTier * 1.1)
            : bigTier >= 2
              ? Math.min(7.5, 2.8 + bigTier * 0.9)
              : 0;

  return { burst, stamp, shakeAmplitude };
};
