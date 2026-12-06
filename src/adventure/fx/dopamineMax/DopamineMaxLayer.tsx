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
import React, { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Anchors } from '../anchors';
import type { AnchorName, Beat, Point, Rect } from '../types';
import { DopamineCanvas } from './DopamineCanvas';
import { resolveBeatDopamineProfile } from './eventProfiles';
import { ACT1_EXPLOSION_DELAY_MS } from './particleEngine';
import type { DopamineBurstPayload, IconName, WeaponVfxProfile } from './types';
import { ACT1_ICON_STAMP_MS, WeaponIconStamp } from './WeaponIconStamp';

export { ACT1_EXPLOSION_DELAY_MS };

export interface DopamineMaxLayerProps {
  beats: readonly Beat[];
  anchors: Anchors;
  width: number;
  height: number;
  active: boolean;
  reduced: boolean;
}

export interface WeaponStampBeat {
  key: string;
  beat: Beat;
  profile: WeaponVfxProfile;
  icon: IconName;
  /** Resolved card slot rects matching Act 2's board burst 1:1. */
  slotRects: Rect[];
  /** Subset of `slotRects` without a breaking Ghost card (which renders its own icon stamp). */
  nonGhostSlotRects: Rect[];
  /** Synchronized Act 1 → Act 2 explosion delay (`85` ms). */
  explosionDelayMs: number;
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
 * Identify every non-lead, non-foe player beat that carries a weapon/item/passive
 * icon and resolve its card slot rects so Act-1 `<WeaponIconStamp>` mounts cleanly
 * in exact sync with Act-2's `explosionDelayMs` (`85` ms).
 */
export const weaponStampBeatsOf = (
  beats: readonly Beat[],
  anchors: Anchors,
  initialLeadRects: readonly Rect[] = []
): WeaponStampBeat[] => {
  const boardRect = anchors.rect('board');
  let leadRects: readonly Rect[] = initialLeadRects;
  const out: WeaponStampBeat[] = [];

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (beat.quiet || beat.row.ambient) continue;

    const resolved = resolveBeatSlots(beat, anchors, leadRects, boardRect);
    if (beat.lead && resolved.launchSlots.length > 0) {
      leadRects = resolved.launchSlots;
    }

    if (beat.lead || isFoeOrSourBeat(beat)) continue;

    const profile = profileForBeat(beat);
    if (!profile.icon || resolved.slotRects.length === 0) continue;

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

    out.push({
      key: beat.key,
      beat,
      profile,
      icon: profile.icon,
      slotRects: resolved.slotRects,
      nonGhostSlotRects,
      explosionDelayMs: ACT1_EXPLOSION_DELAY_MS,
    });
  }

  return out;
};

/** Pure deterministic builder translating live `Beat`s into 3-Act `DopamineBurstPayload`s. */
export const buildDopamineBursts = (
  beats: readonly Beat[],
  anchors: Anchors,
  initialLeadRects: readonly Rect[] = []
): { bursts: DopamineBurstPayload[]; lastLeadRects: Rect[] } => {
  const boardRect = anchors.rect('board');
  const foeRect = anchors.rect('foe');
  const fighterRect = anchors.rect('fighter');
  let leadRects: Rect[] = [...initialLeadRects];
  const out: DopamineBurstPayload[] = [];

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    if (beat.quiet || beat.row.ambient) continue;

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

    // Act 1 → Act 2 sync: 85 ms delay on non-lead player weapon procs with an icon
    // so the card weapon stamp is clearly visible before transforming into particles.
    const explosionDelayMs =
      !beat.lead && !foeOrSour && Boolean(effectiveProfile.icon)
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
      seed: hashBeatSeed(beat.key),
    });
  }

  return { bursts: out, lastLeadRects: leadRects };
};

export const DopamineMaxLayer: React.FC<DopamineMaxLayerProps> = ({
  beats,
  anchors,
  width,
  height,
  active,
  reduced,
}) => {
  // Remember the most recent lead Set's slot rects so follow-up weapon procs
  // that omit explicit `slots` (e.g. Glass Sword, Snowball, War Drum, Fortune's Favor)
  // erupt vividly on those exact matched cards!
  const lastLeadRectsRef = useRef<Rect[]>([]);

  const { bursts, stampBeats } = useMemo<{
    bursts: DopamineBurstPayload[];
    stampBeats: WeaponStampBeat[];
  }>(() => {
    if (!active || reduced || beats.length === 0) {
      return { bursts: [], stampBeats: [] };
    }
    const prevLeadRects = lastLeadRectsRef.current;
    const { bursts: nextBursts, lastLeadRects } = buildDopamineBursts(
      beats,
      anchors,
      prevLeadRects
    );
    const nextStampBeats = weaponStampBeatsOf(beats, anchors, prevLeadRects);
    lastLeadRectsRef.current = lastLeadRects;
    return { bursts: nextBursts, stampBeats: nextStampBeats };
  }, [beats, anchors, active, reduced]);

  if (!active || reduced) return null;

  return (
    <View style={st.layer} pointerEvents="none" testID="dopamine-max-layer">
      <DopamineCanvas
        bursts={bursts}
        width={width}
        height={height}
        active={active}
        reduced={reduced}
      />
      {stampBeats.flatMap(stamp =>
        stamp.nonGhostSlotRects.map((rect, idx) => (
          <WeaponIconStamp
            key={`stamp-${stamp.key}-${idx}`}
            rect={rect}
            icon={stamp.icon}
            primaryColor={stamp.profile.primaryColor}
            secondaryColor={stamp.profile.secondaryColor}
            coreColor={stamp.profile.coreColor}
            inkColor={stamp.profile.inkColor}
            ms={ACT1_ICON_STAMP_MS}
            delayMs={0}
            reduced={reduced}
            testID="dopamine-weapon-icon-stamp"
          />
        ))
      )}
    </View>
  );
};

const st = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 18,
  },
});

export default DopamineMaxLayer;
