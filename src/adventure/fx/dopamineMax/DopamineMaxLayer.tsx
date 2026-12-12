/**
 * DopamineMaxLayer: single clean integration seam dropped inside `FxStage`.
 *
 * Translates live combat `fx.beats` into deterministic 3-Act `DopamineBurstPayload`s
 * for `DopamineCanvas` (HiDPI Canvas2D on Web, SVG/Reanimated fallback on Native):
 * - Act 1 (`0..85ms`): Identifies non-lead player weapon/item procs with icons via
 *   `weaponStampBeatsOf(beats, anchors)` and delays Act 2 by `explosionDelayMs = 85`
 *   so `<WeaponIconStamp>` reads clearly on the card before transforming into particles.
 * - Act 2 (`t = 85ms`, or `0ms` on lead Set throws / foe moves): Belt-to-Board causal
 *   tethers, 18 Vampire Survivors board signatures, Match Triad Resonance Web, Chain
 *   Fever speed-lines, and 24 comic-inked particle geometries erupting from every slot.
 * - Act 3 (`t = 85ms → 240..340ms → ~550ms`): Universal weapon-specific homing particle
 *   volley arcing from EVERY player weapon/item/passive proc (including 0-damage & tier-0
 *   utility/fire/echo/link/coin/time/buff/trick procs!) straight into the enemy's HUD-safe
 *   contact edge, detonating a compact radial weapon-specific impact burst (`<= 28px`,
 *   `<= 260ms`) and returning cleanly to calm (0% CPU).
 */
import React, { memo, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { hasWeaponArtwork } from '@/components/weapons/WeaponArtwork';
import type { WeaponRarity } from '@/types';
import { armoryBaseWeapon } from '../../data/armory';
import { getWeaponEvolution } from '../../data/evolutions';
import type { Anchors } from '../anchors';
import type { AnchorName, Beat, Point, Rect } from '../types';
import { DopamineCanvas } from './DopamineCanvas';
import { resolveBeatDopamineProfile } from './eventProfiles';
import { ACT1_EXPLOSION_DELAY_MS } from './particleEngine';
import type { DopamineBurstPayload, IconName, StageAllyVolleyPayload, WeaponVfxProfile } from './types';
import { TOP_ICON_STAMP_MS, WeaponIconStamp } from './WeaponIconStamp';

export { ACT1_EXPLOSION_DELAY_MS };

export interface ResolvedWeaponArtwork {
  weaponId: string;
  weaponName: string;
  weaponRarity: WeaponRarity;
}

export interface DopamineMaxLayerProps {
  beats: readonly Beat[];
  /** Optional stage-only Co-Op ally particle volleys rendered cleanly in the top battle stage. */
  allyVolleys?: readonly StageAllyVolleyPayload[];
  anchors: Anchors;
  width: number;
  height: number;
  active: boolean;
  reduced: boolean;
  /** Optional screen-edge bounce physics toggle for particles & torn card shards. */
  edgeBounce?: boolean;
}

export interface WeaponStampBeat {
  key: string;
  beat: Beat;
  profile: WeaponVfxProfile;
  /** Canonical weapon name for `<WeaponArtwork>` (populated for all 60 weapons & evolutions). */
  weaponName?: string | null;
  /** Rarity trim forwarded to `<WeaponArtwork>` (`'legendary'` on active evolutions). */
  weaponRarity?: WeaponRarity;
  /** Fallback `ICON_REGISTRY` icon for non-weapon fighter passives / board events. */
  icon?: IconName;
  /** Resolved card slot rects owned by this dominant weapon stamper. */
  slotRects: Rect[];
  /** Subset of `slotRects` without a breaking Ghost card. */
  nonGhostSlotRects: Rect[];
  /** Synchronized Act 1 → Act 2 explosion delay (`85` ms). */
  explosionDelayMs: number;
}

export interface SlotDominanceResult {
  dominantBeatKeyBySlotKey: Map<string, string>;
  dominantBeatKeys: Set<string>;
}

const UTILITY_EVENT_TYPES: ReadonlySet<string> = new Set([
  'coins',
  'heal',
  'time_gain',
  'hint',
  'grace',
  'power_up',
  'double_ready',
  'charged',
  'shield_gained',
]);

/**
 * Foe moves and negative/sour drawbacks that must NEVER send player homing
 * volleys at the foe or wait on a player weapon icon stamp.
 */
export const FOE_OR_SOUR_EVENT_TYPES: ReadonlySet<string> = new Set([
  'foe_strike',
  'hurt',
  'mistake',
  'dud',
  'face_down',
  'countdown',
  'bomb',
  'triple',
  'attr_shift',
  'card_removed',
  'shuffle',
  'time_stolen',
  'inactivity',
  'regen',
  'trap_placed',
  'trap_sprung',
  'parry_skipped',
  'felony_bust',
  'storm_backlash',
  'viper_overextend',
  'cairn_crumble',
  'ember_ash',
  'ladder_repeat',
  'shell_snap',
  'beat_miss',
  'time_up',
  'moves_out',
]);

const centerOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Stable geometric slot key (`x:y:w:h`) for deduplicating competing beats on the same card. */
export const slotRectKey = (r: Rect): string =>
  `${Math.round(r.x)}:${Math.round(r.y)}:${Math.round(r.w)}:${Math.round(r.h)}`;

const bespokeDominanceRank = (beat: Beat): number => {
  if (beat.lead) return 0;
  const ref = beat.source?.ref;
  if (ref && (ref.startsWith('weapon:') || ref.startsWith('evo:'))) return 2;
  return 1;
};

/**
 * Deterministic dominance comparator between two player beats competing on the same card slot:
 * 1. Highest `beat.damage`
 * 2. Bespoke non-lead weapon/evo beat over plain Set throw
 * 3. Higher `bigTier` (`beat.bigTier ?? beat.tier`)
 * 4. Later `step`
 */
export const compareBeatDominance = (a: Beat, b: Beat): number => {
  const dmgA = Number.isFinite(a.damage) ? a.damage : 0;
  const dmgB = Number.isFinite(b.damage) ? b.damage : 0;
  if (dmgA !== dmgB) return dmgA - dmgB;

  const rankDiff = bespokeDominanceRank(a) - bespokeDominanceRank(b);
  if (rankDiff !== 0) return rankDiff;

  const tierA = a.bigTier ?? a.tier;
  const tierB = b.bigTier ?? b.tier;
  if (tierA !== tierB) return tierA - tierB;

  return a.step - b.step;
};

/**
 * Pure slot-index helper electing the single highest-damage player Beat taking charge
 * of a given board `slot` (used by `useFightFx` and card-destruction consumers).
 */
export const dominantBeatForSlot = (beats: readonly Beat[], slot: number): Beat | null => {
  let leadSlots: readonly number[] = [];
  let winner: Beat | null = null;

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (beat.quiet || beat.row.ambient || beat.event.type === 'card_revealed') continue;

    const explicitSlots = beat.slots.length > 0 ? beat.slots : beat.launch;
    if (beat.lead && explicitSlots.length > 0) {
      leadSlots = explicitSlots;
    }

    if (isFoeOrSourBeat(beat)) continue;

    const isFollowUpUtility =
      !beat.lead &&
      beat.slots.length === 0 &&
      !beat.ghosts.some(Boolean) &&
      UTILITY_EVENT_TYPES.has(beat.event.type);

    const rawSlots = explicitSlots.length > 0 ? explicitSlots : leadSlots;
    const touchedSlots =
      isFollowUpUtility && rawSlots.length > 1
        ? [rawSlots[Math.floor(rawSlots.length / 2)]]
        : rawSlots;

    if (!touchedSlots.includes(slot)) continue;
    if (!winner || compareBeatDominance(beat, winner) >= 0) {
      winner = beat;
    }
  }

  return winner;
};

/** HUD-safe enemy contact edge (keeps HP bar and enemy face unobstructed). */
export const foeContactEdgeOf = (foeRect: Rect): Point => ({
  x: foeRect.x + foeRect.w * 0.16,
  y: foeRect.y + foeRect.h * 0.46,
});

/** True when a combat beat represents a foe action or negative/sour drawback. */
export const isFoeOrSourBeat = (beat: Pick<Beat, 'event' | 'row' | 'sour'>): boolean =>
  beat.sour || beat.row.to === 'board' || FOE_OR_SOUR_EVENT_TYPES.has(beat.event.type);

/** Deterministic 32-bit FNV-1a hash so `motion:capture --twice` is byte-identical. */
export const hashBeatSeed = (key: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
};

/** Extract weapon / evolution / passive identifiers from a Beat's source & bumps. */
export const extractBeatSourceIds = (
  beat: Pick<Beat, 'source' | 'row' | 'event'>
): { sourceWeaponId: string | null; sourceEvoId: string | null; sourcePassiveId: string | null } => {
  let sourceWeaponId: string | null = null;
  let sourceEvoId: string | null = null;
  let sourcePassiveId: string | null = null;

  const ref = beat.source?.ref;
  if (ref) {
    if (ref.startsWith('weapon:')) sourceWeaponId = ref.slice('weapon:'.length);
    else if (ref.startsWith('evo:')) sourceEvoId = ref.slice('evo:'.length);
    else if (ref.startsWith('node:')) sourcePassiveId = ref.slice('node:'.length);
  }

  if (!sourcePassiveId && beat.row.bump) {
    const passiveAnchor = beat.row.bump.find(a => a.startsWith('passive:'));
    if (passiveAnchor) sourcePassiveId = passiveAnchor.slice('passive:'.length);
  }
  if (!sourcePassiveId && typeof beat.row.from === 'string' && beat.row.from.startsWith('passive:')) {
    sourcePassiveId = beat.row.from.slice('passive:'.length);
  }

  return { sourceWeaponId, sourceEvoId, sourcePassiveId };
};

/**
 * Resolve the canonical `<WeaponArtwork>` (`name` + `rarity`) for any combat Beat
 * caused by a weapon or weapon evolution. Returns `null` for non-weapon procs
 * (fighter passives, generic board events, foe moves), which cleanly fall back to `<Icon>`.
 */
export const resolveBeatWeaponArtwork = (
  beat: Pick<Beat, 'event' | 'source' | 'row'>
): ResolvedWeaponArtwork | null => {
  const { sourceWeaponId, sourceEvoId } = extractBeatSourceIds(beat);
  const evo = sourceEvoId ? getWeaponEvolution(sourceEvoId) : undefined;
  let weaponId = sourceWeaponId ?? evo?.weaponId ?? null;

  // Fallback for synthetic/preview events that set `event.source` without a populated `beat.source`
  if (!weaponId && beat.event.source) {
    const base = beat.event.source.split('#')[0];
    if (base.startsWith('weapon:')) weaponId = base.slice('weapon:'.length);
    else if (base.startsWith('evo:')) weaponId = getWeaponEvolution(base.slice('evo:'.length))?.weaponId ?? null;
    else {
      const held = /^w\d+:(.*)$/.exec(base);
      if (held) weaponId = held[1];
    }
  }

  if (!weaponId) return null;
  const weapon = armoryBaseWeapon(weaponId);
  if (!weapon || !hasWeaponArtwork(weapon.name)) return null;

  return {
    weaponId: weapon.id,
    weaponName: weapon.name,
    weaponRarity: evo ? 'legendary' : weapon.rarity,
  };
};

/** Resolve the full Dopamine Max VFX profile for any live combat Beat. */
export const profileForBeat = (beat: Pick<Beat, 'event' | 'source' | 'row'>): WeaponVfxProfile => {
  const { sourceWeaponId, sourceEvoId, sourcePassiveId } = extractBeatSourceIds(beat);
  return resolveBeatDopamineProfile({
    event: beat.event,
    sourceWeaponId,
    sourceEvoId,
    sourcePassiveId,
  });
};

const resolveSlotRects = (slots: readonly number[], anchors: Anchors): Rect[] => {
  const out: Rect[] = [];
  for (let i = 0; i < slots.length; i++) {
    const r = anchors.rect(`slot:${slots[i]}`);
    if (r) out.push(r);
  }
  return out;
};

const syntheticCenterSlot = (board: Rect): Rect => {
  const w = Math.max(64, Math.min(110, board.w * 0.28));
  const h = Math.max(76, Math.min(120, board.h * 0.24));
  return {
    x: board.x + (board.w - w) / 2,
    y: board.y + (board.h - h) / 2,
    w,
    h,
  };
};

interface ResolvedBeatSlots {
  launchSlots: Rect[];
  slotRects: Rect[];
  isFollowUpUtility: boolean;
}

const resolveBeatSlots = (
  beat: Beat,
  anchors: Anchors,
  leadRects: readonly Rect[],
  boardRect: Rect | null
): ResolvedBeatSlots => {
  const explicitSlots = resolveSlotRects(beat.slots, anchors);
  const launchSlots = explicitSlots.length > 0 ? explicitSlots : resolveSlotRects(beat.launch, anchors);

  const isFollowUpUtility =
    !beat.lead &&
    explicitSlots.length === 0 &&
    !beat.ghosts.some(Boolean) &&
    UTILITY_EVENT_TYPES.has(beat.event.type);

  const rawFallbackSlots: Rect[] =
    launchSlots.length > 0
      ? launchSlots
      : leadRects.length > 0
        ? [...leadRects]
        : boardRect
          ? [syntheticCenterSlot(boardRect)]
          : [];

  // Keep follow-up resource payouts crisp and focal (1 hero slot) so newly dealt cards stay clear
  const slotRects =
    isFollowUpUtility && rawFallbackSlots.length > 1
      ? [rawFallbackSlots[Math.floor(rawFallbackSlots.length / 2)]]
      : rawFallbackSlots;

  return { launchSlots, slotRects, isFollowUpUtility };
};

/**
 * Resolve which single dominant player beat owns each card slot key (`x:y:w:h`)
 * across a combat beat batch. Highest `beat.damage` takes leadership (tie-breaking:
 * bespoke non-lead weapon/evo beat > plain Set throw > higher `bigTier` > later `step`).
 */
export const resolveSlotDominantBeats = (
  beats: readonly Beat[],
  anchors: Anchors,
  initialLeadRects: readonly Rect[] = []
): SlotDominanceResult => {
  const boardRect = anchors.rect('board');
  let leadRects: readonly Rect[] = initialLeadRects;
  const winnerBySlotKey = new Map<string, Beat>();

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (beat.quiet || beat.row.ambient || beat.event.type === 'card_revealed') continue;

    const resolved = resolveBeatSlots(beat, anchors, leadRects, boardRect);
    if (beat.lead && resolved.launchSlots.length > 0) {
      leadRects = resolved.launchSlots;
    }

    if (isFoeOrSourBeat(beat)) continue;

    for (let s = 0; s < resolved.slotRects.length; s++) {
      const sk = slotRectKey(resolved.slotRects[s]);
      const prior = winnerBySlotKey.get(sk);
      if (!prior || compareBeatDominance(beat, prior) >= 0) {
        winnerBySlotKey.set(sk, beat);
      }
    }
  }

  const dominantBeatKeyBySlotKey = new Map<string, string>();
  const dominantBeatKeys = new Set<string>();
  winnerBySlotKey.forEach((beat, sk) => {
    dominantBeatKeyBySlotKey.set(sk, beat.key);
    dominantBeatKeys.add(beat.key);
  });

  return { dominantBeatKeyBySlotKey, dominantBeatKeys };
};

/**
 * Identify every non-lead, non-foe player beat that carries a weapon/item/passive
 * icon and resolve its card slot rects so `<WeaponIconStamp>` mounts cleanly ABOVE
 * Canvas2D particles. When multiple weapon beats target the same card slot in one
 * batch, ONLY the highest-damage dominant weapon stamps that slot.
 */
export const weaponStampBeatsOf = (
  beats: readonly Beat[],
  anchors: Anchors,
  initialLeadRects: readonly Rect[] = []
): WeaponStampBeat[] => {
  const boardRect = anchors.rect('board');
  let leadRects: readonly Rect[] = initialLeadRects;
  const candidates: WeaponStampBeat[] = [];
  const stampWinnerBySlotKey = new Map<string, Beat>();

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (beat.quiet || beat.row.ambient || beat.event.type === 'card_revealed') continue;

    const resolved = resolveBeatSlots(beat, anchors, leadRects, boardRect);
    if (beat.lead && resolved.launchSlots.length > 0) {
      leadRects = resolved.launchSlots;
    }

    if (beat.lead || isFoeOrSourBeat(beat)) continue;

    const profile = profileForBeat(beat);
    const artwork = resolveBeatWeaponArtwork(beat);
    if ((!artwork && !profile.icon) || resolved.slotRects.length === 0) continue;

    const ghostSlotSet = new Set<number>();
    for (let g = 0; g < beat.slots.length; g++) {
      if (beat.ghosts[g]) ghostSlotSet.add(beat.slots[g]);
    }

    const nonGhostSlotRects: Rect[] = [];
    if (ghostSlotSet.size === 0) {
      nonGhostSlotRects.push(...resolved.slotRects);
    } else {
      for (let s = 0; s < beat.slots.length; s++) {
        if (!ghostSlotSet.has(beat.slots[s])) {
          const r = anchors.rect(`slot:${beat.slots[s]}`);
          if (r) nonGhostSlotRects.push(r);
        }
      }
    }

    for (let s = 0; s < resolved.slotRects.length; s++) {
      const sk = slotRectKey(resolved.slotRects[s]);
      const prior = stampWinnerBySlotKey.get(sk);
      if (!prior || compareBeatDominance(beat, prior) >= 0) {
        stampWinnerBySlotKey.set(sk, beat);
      }
    }

    candidates.push({
      key: beat.key,
      beat,
      profile,
      weaponName: artwork?.weaponName ?? null,
      weaponRarity: artwork?.weaponRarity,
      icon: profile.icon,
      slotRects: resolved.slotRects,
      nonGhostSlotRects,
      explosionDelayMs: ACT1_EXPLOSION_DELAY_MS,
    });
  }

  // Deduplicate competing weapon icons per card slot in favor of the highest-damage weapon
  const out: WeaponStampBeat[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    const seenSlotKeys = new Set<string>();
    const ownedSlotRects: Rect[] = [];
    for (let s = 0; s < cand.slotRects.length; s++) {
      const rect = cand.slotRects[s];
      const sk = slotRectKey(rect);
      if (seenSlotKeys.has(sk)) continue;
      if (stampWinnerBySlotKey.get(sk)?.key === cand.key) {
        seenSlotKeys.add(sk);
        ownedSlotRects.push(rect);
      }
    }
    if (ownedSlotRects.length === 0) continue;

    const seenNonGhostKeys = new Set<string>();
    const ownedNonGhostRects: Rect[] = [];
    for (let s = 0; s < cand.nonGhostSlotRects.length; s++) {
      const rect = cand.nonGhostSlotRects[s];
      const sk = slotRectKey(rect);
      if (seenNonGhostKeys.has(sk)) continue;
      if (stampWinnerBySlotKey.get(sk)?.key === cand.key) {
        seenNonGhostKeys.add(sk);
        ownedNonGhostRects.push(rect);
      }
    }

    out.push({
      ...cand,
      slotRects: ownedSlotRects,
      nonGhostSlotRects: ownedNonGhostRects,
    });
  }

  return out;
};

/** Pure deterministic builder translating live `Beat`s into 3-Act `DopamineBurstPayload`s. */
export const buildDopamineBursts = (
  beats: readonly Beat[],
  anchors: Anchors,
  initialLeadRects: readonly Rect[] = [],
  opts?: { edgeBounce?: boolean }
): { bursts: DopamineBurstPayload[]; lastLeadRects: Rect[] } => {
  const boardRect = anchors.rect('board');
  const foeRect = anchors.rect('foe');
  const fighterRect = anchors.rect('fighter');
  const dominance = resolveSlotDominantBeats(beats, anchors, initialLeadRects);
  let leadRects: Rect[] = [...initialLeadRects];
  const out: DopamineBurstPayload[] = [];

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (beat.quiet || beat.row.ambient || beat.event.type === 'card_revealed') continue;

    const profile = profileForBeat(beat);
    const resolved = resolveBeatSlots(beat, anchors, leadRects, boardRect);

    if (beat.lead && resolved.launchSlots.length > 0) {
      leadRects = resolved.launchSlots;
    }

    const effectiveProfile: WeaponVfxProfile = resolved.isFollowUpUtility
      ? {
          ...profile,
          intensity: Math.min(0.92, profile.intensity ?? 1),
          particles: {
            ...profile.particles,
            ttlMs: Math.min(420, profile.particles.ttlMs),
          },
        }
      : profile;

    const sourceAnchor: AnchorName | null =
      beat.source?.anchor ??
      (beat.row.from && beat.row.from !== 'set' ? beat.row.from : null);
    const sourceRect = sourceAnchor ? anchors.rect(sourceAnchor) : null;
    const sourcePoint = sourceRect
      ? centerOf(sourceRect)
      : beat.lead && fighterRect
        ? centerOf(fighterRect)
        : null;

    const targetRect =
      beat.flies && beat.row.to && beat.row.to !== 'board'
        ? anchors.rect(beat.row.to)
        : null;
    const targetPoint = targetRect ? centerOf(targetRect) : null;

    const isRainbow =
      beat.event.type === 'rainbow' ||
      beat.event.type === 'purity_max' ||
      Boolean(profile.rainbow);

    const bigTier = beat.bigTier ?? beat.tier;
    const foeOrSour = isFoeOrSourBeat(beat);

    // Dominant-damage ownership: true when this beat wins >= 1 of its slots (or is a solo beat);
    // false ONLY when a higher-damage effect owns EVERY slot this beat touches (or on foe/sour beats).
    const isDominantOnSlot = foeOrSour
      ? false
      : resolved.slotRects.length === 0
        ? true
        : resolved.slotRects.some(
            r => dominance.dominantBeatKeyBySlotKey.get(slotRectKey(r)) === beat.key
          );

    // Act 1 → Act 2 sync: 85 ms delay on regular non-lead weapon procs so the weapon stamp reads first.
    // On finishing blows, erupt IMMEDIATELY (`0 ms`) right as the 3rd card hits so particles are already
    // flying across the screen BEFORE Tarantino slow-mo eases in (icons stay on top at zIndex 40).
    const beatArtwork = !beat.lead && !foeOrSour ? resolveBeatWeaponArtwork(beat) : null;
    const explosionDelayMs =
      !beat.lead && !beat.finishingBlow && !foeOrSour && Boolean(beatArtwork || effectiveProfile.icon)
        ? ACT1_EXPLOSION_DELAY_MS
        : 0;

    // Act 3 universal homing: EVERY player weapon/item/passive proc (damage === 0,
    // tier === 0, utility, fire, echo, link, coins, time, buff, trick, passive, lead)
    // launches weapon-specific homing particles to the foe's contact edge.
    const homingTargetPoint = !foeOrSour && foeRect ? foeContactEdgeOf(foeRect) : null;
    const homingCount = homingTargetPoint
      ? resolved.isFollowUpUtility
        ? 6
        : Math.max(6, Math.min(9, 7 + Math.min(2, Math.max(0, bigTier))))
      : undefined;

    out.push({
      id: beat.key,
      profile: effectiveProfile,
      sourcePoint,
      slotRects: resolved.slotRects,
      targetPoint,
      boardRect,
      step: beat.step,
      bigTier,
      isLeadSet: beat.lead,
      isRainbow,
      delayMs: 0,
      explosionDelayMs,
      homingTargetPoint,
      homingCount,
      damage: beat.damage,
      isDominantOnSlot,
      cardDestruction: effectiveProfile.destruction,
      isFoeOrSour: foeOrSour,
      isFinishingBlow: Boolean(beat.finishingBlow),
      edgeBounce: Boolean(opts?.edgeBounce),
      seed: hashBeatSeed(beat.key),
    });
  }

  return { bursts: out, lastLeadRects: leadRects };
};

export const DopamineMaxLayer: React.FC<DopamineMaxLayerProps> = memo(function DopamineMaxLayer({
  beats,
  allyVolleys = [],
  anchors,
  width,
  height,
  active,
  reduced,
  edgeBounce = false,
}) {
  // Remember the most recent lead Set's slot rects so follow-up weapon procs
  // that omit explicit `slots` (e.g. Glass Sword, Snowball, War Drum, Fortune's Favor)
  // erupt vividly on those exact matched cards!
  const lastLeadRectsRef = useRef<Rect[]>([]);
  // Lock each beat's initially awarded stamp slots so pruning an earlier higher-damage beat
  // 1+ second later NEVER retroactively spawns a late ghost stamp for a surviving lower-damage beat.
  const lockedStampSlotsRef = useRef<Map<string, Rect[]>>(new Map());

  const { bursts, stampBeats } = useMemo<{
    bursts: DopamineBurstPayload[];
    stampBeats: WeaponStampBeat[];
  }>(() => {
    if (!active || reduced || beats.length === 0) {
      lockedStampSlotsRef.current.clear();
      return { bursts: [], stampBeats: [] };
    }
    const prevLeadRects = lastLeadRectsRef.current;
    const { bursts: nextBursts, lastLeadRects } = buildDopamineBursts(
      beats,
      anchors,
      prevLeadRects,
      { edgeBounce }
    );
    const rawStampBeats = weaponStampBeatsOf(beats, anchors, prevLeadRects);
    const activeBeatKeys = new Set(beats.map(b => b.key));
    const locked = lockedStampSlotsRef.current;
    for (const k of Array.from(locked.keys())) {
      if (!activeBeatKeys.has(k)) locked.delete(k);
    }
    const nextStampBeats: WeaponStampBeat[] = [];
    for (let i = 0; i < rawStampBeats.length; i++) {
      const stamp = rawStampBeats[i];
      const existing = locked.get(stamp.key);
      if (existing) {
        if (existing.length > 0) {
          nextStampBeats.push({ ...stamp, slotRects: existing });
        }
      } else {
        locked.set(stamp.key, stamp.slotRects);
        nextStampBeats.push(stamp);
      }
    }
    // Also record active beats that lost ALL slots on entry so they never retroactively claim a vacated slot later
    for (let i = 0; i < beats.length; i++) {
      const k = beats[i].key;
      if (!locked.has(k)) locked.set(k, []);
    }
    lastLeadRectsRef.current = lastLeadRects;
    return { bursts: nextBursts, stampBeats: nextStampBeats };
  }, [beats, anchors, active, reduced, edgeBounce]);

  if (!active || reduced) return null;

  return (
    <View style={st.layer} pointerEvents="none" testID="dopamine-max-layer">
      <DopamineCanvas
        bursts={bursts}
        allyVolleys={allyVolleys}
        width={width}
        height={height}
        active={active}
        reduced={reduced}
        edgeBounce={edgeBounce}
      />
      <View style={st.iconOverlay} pointerEvents="none" testID="dopamine-icon-top-layer">
        {stampBeats.flatMap(stamp =>
          stamp.slotRects.map(rect => (
            <WeaponIconStamp
              key={`stamp-${stamp.key}-${slotRectKey(rect)}`}
              rect={rect}
              weaponName={stamp.weaponName}
              weaponRarity={stamp.weaponRarity}
              icon={stamp.icon}
              primaryColor={stamp.profile.primaryColor}
              secondaryColor={stamp.profile.secondaryColor}
              coreColor={stamp.profile.coreColor}
              inkColor={stamp.profile.inkColor}
              ms={TOP_ICON_STAMP_MS}
              delayMs={0}
              variant="over-particles"
              reduced={reduced}
              testID="dopamine-weapon-icon-stamp"
            />
          ))
        )}
      </View>
    </View>
  );
});

const st = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 18,
  },
  iconOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 26,
  },
});

export default DopamineMaxLayer;
