/**
 * DopamineMaxLayer: single clean integration seam dropped inside `FxStage`.
 * Translates live combat `fx.beats` into deterministic 3-Act `DopamineBurstPayload`s
 * and top-stacked `<WeaponIconStamp>` overlays.
 */
import React, { memo, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { hasWeaponArtwork } from '@/components/weapons/weaponMeta';
import type { WeaponRarity } from '@/types';
import { BLAST_POP, FIRE_WAVE } from '@/utils/motion';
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
  allyVolleys?: readonly StageAllyVolleyPayload[];
  anchors: Anchors;
  width: number;
  height: number;
  active: boolean;
  reduced: boolean;
  edgeBounce?: boolean;
}

export interface WeaponStampBeat {
  key: string;
  beat: Beat;
  profile: WeaponVfxProfile;
  weaponName?: string | null;
  weaponRarity?: WeaponRarity;
  icon?: IconName;
  slotRects: Rect[];
  nonGhostSlotRects: Rect[];
  explosionDelayMs: number;
  slotDelays?: number[];
  stampMs?: number;
}

export interface SlotDominanceResult {
  dominantBeatKeyBySlotKey: Map<string, string>;
  dominantBeatKeys: Set<string>;
}

const UTILITY_EVENT_TYPES: ReadonlySet<string> = new Set([
  'coins', 'heal', 'time_gain', 'hint', 'power_up', 'double_ready', 'charged', 'shield_gained',
]);

export const FOE_OR_SOUR_EVENT_TYPES: ReadonlySet<string> = new Set([
  'foe_strike', 'hurt', 'mistake', 'dud', 'face_down', 'countdown', 'bomb', 'triple',
  'attr_shift', 'card_removed', 'shuffle', 'time_stolen', 'inactivity', 'regen',
  'trap_placed', 'trap_sprung', 'parry_skipped', 'felony_bust', 'storm_backlash',
  'viper_overextend', 'cairn_crumble', 'ember_ash', 'ladder_repeat', 'shell_snap',
  'beat_miss', 'time_up', 'moves_out',
]);

const isFireWaveBeat = (beat: Pick<Beat, 'event' | 'row'>): boolean =>
  beat.row.board === 'flame' || (beat.event.type === 'hit' && beat.event.text === 'Burn');

const centerOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const isIgnoredBeat = (b: Beat): boolean => b.quiet || Boolean(b.row.ambient) || b.event.type === 'card_revealed';

export const slotRectKey = (r: Rect): string => `${Math.round(r.x)}:${Math.round(r.y)}:${Math.round(r.w)}:${Math.round(r.h)}`;

const bespokeDominanceRank = (beat: Beat): number => {
  if (beat.lead) return 0;
  const ref = beat.source?.ref;
  return ref && (ref.startsWith('weapon:') || ref.startsWith('evo:')) ? 2 : 1;
};

export const compareBeatDominance = (a: Beat, b: Beat): number => {
  const dmgA = Number.isFinite(a.damage) ? a.damage : 0;
  const dmgB = Number.isFinite(b.damage) ? b.damage : 0;
  if (dmgA !== dmgB) return dmgA - dmgB;
  const rankDiff = bespokeDominanceRank(a) - bespokeDominanceRank(b);
  if (rankDiff !== 0) return rankDiff;
  const tierDiff = (a.bigTier ?? a.tier) - (b.bigTier ?? b.tier);
  return tierDiff !== 0 ? tierDiff : a.step - b.step;
};

export const dominantBeatForSlot = (beats: readonly Beat[], slot: number): Beat | null => {
  let leadSlots: readonly number[] = [];
  let winner: Beat | null = null;
  for (const beat of beats) {
    if (isIgnoredBeat(beat)) continue;
    const explicitSlots = beat.slots.length > 0 ? beat.slots : beat.launch;
    if (beat.lead && explicitSlots.length > 0) leadSlots = explicitSlots;
    if (isFoeOrSourBeat(beat)) continue;
    const isFollowUpUtility = !beat.lead && beat.slots.length === 0 && !beat.ghosts.some(Boolean) && UTILITY_EVENT_TYPES.has(beat.event.type);
    const rawSlots = explicitSlots.length > 0 ? explicitSlots : leadSlots;
    const touched = isFollowUpUtility && rawSlots.length > 1 ? [rawSlots[Math.floor(rawSlots.length / 2)]] : rawSlots;
    if (touched.includes(slot) && (!winner || compareBeatDominance(beat, winner) >= 0)) winner = beat;
  }
  return winner;
};

export const foeContactEdgeOf = (foeRect: Rect): Point => ({ x: foeRect.x + foeRect.w * 0.16, y: foeRect.y + foeRect.h * 0.46 });

export const isFoeOrSourBeat = (beat: Pick<Beat, 'event' | 'row' | 'sour'>): boolean =>
  beat.sour || beat.row.to === 'board' || FOE_OR_SOUR_EVENT_TYPES.has(beat.event.type);

export const hashBeatSeed = (key: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 1;
};

export const extractBeatSourceIds = (
  beat: Pick<Beat, 'source' | 'row' | 'event'>,
): { sourceWeaponId: string | null; sourceEvoId: string | null; sourcePassiveId: string | null } => {
  let sourceWeaponId: string | null = null;
  let sourceEvoId: string | null = null;
  let sourcePassiveId: string | null = null;
  const ref = beat.source?.ref;
  if (ref?.startsWith('weapon:')) sourceWeaponId = ref.slice(7);
  else if (ref?.startsWith('evo:')) sourceEvoId = ref.slice(4);
  else if (ref?.startsWith('node:')) sourcePassiveId = ref.slice(5);

  if (!sourcePassiveId) {
    const passiveAnchor = beat.row.bump?.find(a => a.startsWith('passive:'));
    if (passiveAnchor) sourcePassiveId = passiveAnchor.slice(8);
    else if (typeof beat.row.from === 'string' && beat.row.from.startsWith('passive:')) sourcePassiveId = beat.row.from.slice(8);
  }
  return { sourceWeaponId, sourceEvoId, sourcePassiveId };
};

export const resolveBeatWeaponArtwork = (beat: Pick<Beat, 'event' | 'source' | 'row'>): ResolvedWeaponArtwork | null => {
  const { sourceWeaponId, sourceEvoId } = extractBeatSourceIds(beat);
  const evo = sourceEvoId ? getWeaponEvolution(sourceEvoId) : undefined;
  let weaponId = sourceWeaponId ?? evo?.weaponId ?? null;
  if (!weaponId && beat.event.source) {
    const base = beat.event.source.split('#')[0];
    if (base.startsWith('weapon:')) weaponId = base.slice(7);
    else if (base.startsWith('evo:')) weaponId = getWeaponEvolution(base.slice(4))?.weaponId ?? null;
    else weaponId = /^w\d+:(.*)$/.exec(base)?.[1] ?? null;
  }
  if (!weaponId) return null;
  const weapon = armoryBaseWeapon(weaponId);
  if (!weapon || !hasWeaponArtwork(weapon.name)) return null;
  return { weaponId: weapon.id, weaponName: weapon.name, weaponRarity: evo ? 'legendary' : weapon.rarity };
};

export const profileForBeat = (beat: Pick<Beat, 'event' | 'source' | 'row'>): WeaponVfxProfile => {
  const { sourceWeaponId, sourceEvoId, sourcePassiveId } = extractBeatSourceIds(beat);
  return resolveBeatDopamineProfile({ event: beat.event, sourceWeaponId, sourceEvoId, sourcePassiveId });
};

const resolveSlotRects = (slots: readonly number[], anchors: Anchors): Rect[] => {
  const out: Rect[] = [];
  for (const s of slots) { const r = anchors.rect(`slot:${s}`); if (r) out.push(r); }
  return out;
};

const syntheticCenterSlot = (board: Rect): Rect => {
  const w = Math.max(64, Math.min(110, board.w * 0.28));
  const h = Math.max(76, Math.min(120, board.h * 0.24));
  return { x: board.x + (board.w - w) / 2, y: board.y + (board.h - h) / 2, w, h };
};

const resolveBeatSlots = (beat: Beat, anchors: Anchors, leadRects: readonly Rect[], boardRect: Rect | null) => {
  const explicit = resolveSlotRects(beat.slots, anchors);
  const launchSlots = explicit.length > 0 ? explicit : resolveSlotRects(beat.launch, anchors);
  const isFollowUpUtility = !beat.lead && explicit.length === 0 && !beat.ghosts.some(Boolean) && UTILITY_EVENT_TYPES.has(beat.event.type);
  const raw = launchSlots.length > 0 ? launchSlots : leadRects.length > 0 ? [...leadRects] : boardRect ? [syntheticCenterSlot(boardRect)] : [];
  const slotRects = isFollowUpUtility && raw.length > 1 ? [raw[Math.floor(raw.length / 2)]] : raw;
  return { launchSlots, slotRects, isFollowUpUtility };
};

const claimWinningSlots = (rects: readonly Rect[], beat: Beat, winners: Map<string, Beat>): void => {
  for (const r of rects) {
    const sk = slotRectKey(r);
    const prior = winners.get(sk);
    if (!prior || compareBeatDominance(beat, prior) >= 0) winners.set(sk, beat);
  }
};

const filterOwnedRects = (rects: readonly Rect[], winners: Map<string, Beat>, key: string): Rect[] => {
  const seen = new Set<string>();
  const out: Rect[] = [];
  for (const r of rects) {
    const sk = slotRectKey(r);
    if (!seen.has(sk) && winners.get(sk)?.key === key) { seen.add(sk); out.push(r); }
  }
  return out;
};

export const resolveSlotDominantBeats = (
  beats: readonly Beat[], anchors: Anchors, initialLeadRects: readonly Rect[] = [],
): SlotDominanceResult => {
  const boardRect = anchors.rect('board');
  let leadRects = initialLeadRects;
  const winners = new Map<string, Beat>();
  for (const beat of beats) {
    if (isIgnoredBeat(beat)) continue;
    const resolved = resolveBeatSlots(beat, anchors, leadRects, boardRect);
    if (beat.lead && resolved.launchSlots.length > 0) leadRects = resolved.launchSlots;
    if (!isFoeOrSourBeat(beat)) claimWinningSlots(resolved.slotRects, beat, winners);
  }
  const dominantBeatKeyBySlotKey = new Map<string, string>();
  const dominantBeatKeys = new Set<string>();
  winners.forEach((beat, sk) => { dominantBeatKeyBySlotKey.set(sk, beat.key); dominantBeatKeys.add(beat.key); });
  return { dominantBeatKeyBySlotKey, dominantBeatKeys };
};

export const weaponStampBeatsOf = (
  beats: readonly Beat[], anchors: Anchors, initialLeadRects: readonly Rect[] = [],
): WeaponStampBeat[] => {
  const boardRect = anchors.rect('board');
  let leadRects = initialLeadRects;
  const candidates: { stamp: WeaponStampBeat; delayByRectKey: Map<string, number> | null }[] = [];
  const winners = new Map<string, Beat>();

  for (const beat of beats) {
    if (isIgnoredBeat(beat)) continue;
    const resolved = resolveBeatSlots(beat, anchors, leadRects, boardRect);
    if (beat.lead && resolved.launchSlots.length > 0) leadRects = resolved.launchSlots;
    if (beat.lead || isFoeOrSourBeat(beat)) continue;

    const profile = profileForBeat(beat);
    const artwork = resolveBeatWeaponArtwork(beat);
    if ((!artwork && !profile.icon) || resolved.slotRects.length === 0) continue;

    const ghostSet = new Set<number>();
    beat.slots.forEach((s, g) => { if (beat.ghosts[g]) ghostSet.add(s); });
    const nonGhostSlotRects = ghostSet.size === 0
      ? [...resolved.slotRects]
      : resolveSlotRects(beat.slots.filter(s => !ghostSet.has(s)), anchors);

    const isFireWave = isFireWaveBeat(beat);
    const hasStagger = Boolean(beat.slotDelays && beat.slotDelays.length > 1 && beat.slotDelays.some(d => d > 0));
    let delayByRectKey: Map<string, number> | null = null;
    if (hasStagger && beat.slotDelays) {
      delayByRectKey = new Map<string, number>();
      beat.slots.forEach((s, i) => {
        const r = anchors.rect(`slot:${s}`);
        if (r) {
          const sk = slotRectKey(r);
          if (!delayByRectKey!.has(sk)) delayByRectKey!.set(sk, Math.max(0, beat.slotDelays![i] ?? 0));
        }
      });
    }

    claimWinningSlots(resolved.slotRects, beat, winners);
    candidates.push({
      delayByRectKey,
      stamp: {
        key: beat.key, beat, profile,
        weaponName: artwork?.weaponName ?? null, weaponRarity: artwork?.weaponRarity, icon: profile.icon,
        slotRects: resolved.slotRects, nonGhostSlotRects,
        explosionDelayMs: isFireWave ? FIRE_WAVE.burstLeadMs : hasStagger ? BLAST_POP.burstLeadMs : ACT1_EXPLOSION_DELAY_MS,
        ...(isFireWave ? { stampMs: FIRE_WAVE.stampMs } : {}),
      },
    });
  }

  const out: WeaponStampBeat[] = [];
  for (const { stamp, delayByRectKey } of candidates) {
    const owned = filterOwnedRects(stamp.slotRects, winners, stamp.key);
    if (owned.length === 0) continue;
    // On multi-card wildfire waves, Flint Spark strikes the ignition seed (Card 0) cleanly so
    // unobstructed roaring flames take center stage across the remaining burning cards!
    const isMultiFireWave = isFireWaveBeat(stamp.beat) && owned.length > 1;
    const displaySlots = isMultiFireWave ? owned.slice(0, 1) : owned;
    const ownedDelays = delayByRectKey ? displaySlots.map(r => delayByRectKey.get(slotRectKey(r)) ?? 0) : undefined;
    out.push({
      ...stamp,
      slotRects: displaySlots,
      nonGhostSlotRects: filterOwnedRects(stamp.nonGhostSlotRects, winners, stamp.key),
      ...(ownedDelays ? { slotDelays: ownedDelays, stampMs: stamp.stampMs ?? BLAST_POP.stampMs } : {}),
    });
  }
  return out;
};

const counterBarShatterChunks = (bar: Rect): Rect[] => {
  const segW = Math.max(24, bar.w / 3);
  return [
    { x: bar.x, y: bar.y, w: segW, h: bar.h },
    { x: bar.x + segW, y: bar.y, w: segW, h: bar.h },
    { x: bar.x + segW * 2, y: bar.y, w: Math.max(24, bar.w - segW * 2), h: bar.h },
  ];
};

export const buildDopamineBursts = (
  beats: readonly Beat[], anchors: Anchors, initialLeadRects: readonly Rect[] = [], opts?: { edgeBounce?: boolean },
): { bursts: DopamineBurstPayload[]; lastLeadRects: Rect[] } => {
  const boardRect = anchors.rect('board');
  const foeRect = anchors.rect('foe');
  const fighterRect = anchors.rect('fighter');
  const counterBarRect = anchors.rect('counterBar');
  const dominance = resolveSlotDominantBeats(beats, anchors, initialLeadRects);
  let leadRects: Rect[] = [...initialLeadRects];
  const out: DopamineBurstPayload[] = [];

  for (const beat of beats) {
    if (isIgnoredBeat(beat)) continue;
    const profile = profileForBeat(beat);
    const resolved = resolveBeatSlots(beat, anchors, leadRects, boardRect);
    if (beat.lead && resolved.launchSlots.length > 0) leadRects = resolved.launchSlots;
    const isCounterExplosion = beat.event.type === 'parry' || beat.event.type === 'perfect_parry';
    const isPerfectCounter = beat.event.type === 'perfect_parry';
    const burstSlotRects = isCounterExplosion && counterBarRect
      ? counterBarShatterChunks(counterBarRect)
      : resolved.slotRects;

    const effectiveProfile: WeaponVfxProfile = resolved.isFollowUpUtility
      ? { ...profile, intensity: Math.min(0.92, profile.intensity ?? 1), particles: { ...profile.particles, ttlMs: Math.min(420, profile.particles.ttlMs) } }
      : profile;

    const sourceAnchor: AnchorName | null = beat.source?.anchor ?? (beat.row.from && beat.row.from !== 'set' ? beat.row.from : null);
    const sourceRect = sourceAnchor ? anchors.rect(sourceAnchor) : null;
    const sourcePoint = sourceRect ? centerOf(sourceRect) : beat.lead && fighterRect ? centerOf(fighterRect) : null;
    const targetRect = beat.flies && beat.row.to && beat.row.to !== 'board' ? anchors.rect(beat.row.to) : null;
    const bigTier = isPerfectCounter ? Math.max(3, beat.bigTier ?? beat.tier) : beat.bigTier ?? beat.tier;
    const foeOrSour = isFoeOrSourBeat(beat);
    const isDominantOnSlot = foeOrSour
      ? false
      : isCounterExplosion
        ? true
        : resolved.slotRects.length === 0 || resolved.slotRects.some(r => dominance.dominantBeatKeyBySlotKey.get(slotRectKey(r)) === beat.key);
    const beatArtwork = !beat.lead && !foeOrSour ? resolveBeatWeaponArtwork(beat) : null;
    const explosionDelayMs = !beat.lead && !beat.finishingBlow && !foeOrSour && !isCounterExplosion && Boolean(beatArtwork || effectiveProfile.icon)
      ? ACT1_EXPLOSION_DELAY_MS : 0;
    const homingTargetPoint = !foeOrSour && foeRect ? foeContactEdgeOf(foeRect) : null;
    const homingCount = homingTargetPoint
      ? isCounterExplosion
        ? (isPerfectCounter ? 14 : 10)
        : (resolved.isFollowUpUtility ? 6 : Math.max(6, Math.min(9, 7 + Math.min(2, Math.max(0, bigTier)))))
      : undefined;

    const staggeredPopPairs: { rect: Rect; delay: number }[] = [];
    if (
      beat.slotDelays && beat.slotDelays.length > 1 && beat.slotDelays.some(d => d > 0)
      && !isCounterExplosion && !beat.lead && !foeOrSour
    ) {
      beat.slots.forEach((s, i) => {
        const r = anchors.rect(`slot:${s}`);
        if (r) staggeredPopPairs.push({ rect: r, delay: Math.max(0, beat.slotDelays![i] ?? 0) });
      });
    }

    if (staggeredPopPairs.length > 1) {
      const popCount = staggeredPopPairs.length;
      const isFireWave = isFireWaveBeat(beat);
      const baseCountScale = popCount <= 3 ? 0.9 : Math.max(0.45, (isFireWave ? 3.5 : 3.2) / popCount);
      const leadDelay = isFireWave ? FIRE_WAVE.burstLeadMs : BLAST_POP.burstLeadMs;
      const subBurstDelay = !beat.finishingBlow && Boolean(beatArtwork || effectiveProfile.icon) ? leadDelay : 0;
      const isRainbowBeat = beat.event.type === 'rainbow' || beat.event.type === 'purity_max' || Boolean(profile.rainbow);
      const targetCenter = targetRect ? centerOf(targetRect) : null;
      const baseSigTtl = isFireWave ? FIRE_WAVE.signatureTtlMs : BLAST_POP.signatureTtlMs;
      const finaleSigTtl = isFireWave ? FIRE_WAVE.finaleSignatureTtlMs : BLAST_POP.finaleSignatureTtlMs;
      for (let i = 0; i < popCount; i++) {
        const { rect, delay } = staggeredPopPairs[i];
        const isFirst = i === 0;
        const isLast = i === popCount - 1;
        const popScale = isLast ? Math.min(1.15, baseCountScale * 1.3) : baseCountScale;
        const popProfile: WeaponVfxProfile = {
          ...effectiveProfile,
          particles: {
            ...effectiveProfile.particles,
            count: Math.max(5, Math.round(effectiveProfile.particles.count * popScale)),
          },
        };
        const subDominant = dominance.dominantBeatKeyBySlotKey.get(slotRectKey(rect)) === beat.key;
        const subHoming = homingTargetPoint ? (isLast ? 3 : 1) : undefined;
        const bridgeFrom = isFireWave && i > 0 ? centerOf(staggeredPopPairs[i - 1].rect) : null;
        out.push({
          id: `${beat.key}:pop:${i}`,
          profile: popProfile,
          sourcePoint: isFirst ? sourcePoint : null,
          slotRects: [rect],
          targetPoint: targetCenter,
          boardRect,
          step: isFirst || isLast ? beat.step : 0,
          bigTier: isFirst || isLast ? bigTier : Math.min(1, bigTier),
          isLeadSet: false,
          isRainbow: isRainbowBeat,
          delayMs: delay,
          explosionDelayMs: subBurstDelay,
          homingTargetPoint,
          homingCount: subHoming,
          damage: beat.damage,
          isDominantOnSlot: subDominant,
          cardDestruction: effectiveProfile.destruction,
          isFoeOrSour: false,
          isFinishingBlow: Boolean(beat.finishingBlow),
          edgeBounce: Boolean(opts?.edgeBounce),
          signatureTtlMs: isLast ? finaleSigTtl : baseSigTtl,
          ...(bridgeFrom ? { bridgeFrom } : {}),
          ...(isFireWave && isLast ? { isWildfireFinale: true } : {}),
          seed: hashBeatSeed(`${beat.key}:pop:${i}`),
        });
      }
      continue;
    }

    const singleFireSigTtl = isFireWaveBeat(beat) ? FIRE_WAVE.signatureTtlMs : undefined;
    out.push({
      id: beat.key, profile: effectiveProfile, sourcePoint, slotRects: burstSlotRects,
      targetPoint: targetRect ? centerOf(targetRect) : null, boardRect,
      step: beat.step, bigTier, isLeadSet: beat.lead,
      isRainbow: beat.event.type === 'rainbow' || beat.event.type === 'purity_max' || Boolean(profile.rainbow),
      delayMs: 0, explosionDelayMs, homingTargetPoint, homingCount,
      damage: isCounterExplosion
        ? Math.max(beat.damage, isPerfectCounter ? 120 : 60)
        : beat.event.type === 'link_burst'
          ? Math.max(beat.damage, beat.event.amount ?? 0, 24)
          : beat.damage,
      isDominantOnSlot, cardDestruction: effectiveProfile.destruction,
      isFoeOrSour: foeOrSour, isFinishingBlow: Boolean(beat.finishingBlow),
      edgeBounce: Boolean(opts?.edgeBounce),
      ...(singleFireSigTtl !== undefined ? { signatureTtlMs: singleFireSigTtl } : {}),
      seed: hashBeatSeed(beat.key),
    });
  }
  return { bursts: out, lastLeadRects: leadRects };
};

export const DopamineMaxLayer: React.FC<DopamineMaxLayerProps> = memo(function DopamineMaxLayer({
  beats, allyVolleys = [], anchors, width, height, active, reduced, edgeBounce = false,
}) {
  const lastLeadRectsRef = useRef<Rect[]>([]);
  const lockedStampSlotsRef = useRef<Map<string, { slotRects: Rect[]; slotDelays?: number[] }>>(new Map());

  const { bursts, stampBeats } = useMemo(() => {
    if (!active || reduced || beats.length === 0) {
      lockedStampSlotsRef.current.clear();
      return { bursts: [] as DopamineBurstPayload[], stampBeats: [] as WeaponStampBeat[] };
    }
    const prevLead = lastLeadRectsRef.current;
    const { bursts: nextBursts, lastLeadRects } = buildDopamineBursts(beats, anchors, prevLead, { edgeBounce });
    const rawStamps = weaponStampBeatsOf(beats, anchors, prevLead);
    const activeKeys = new Set(beats.map(b => b.key));
    const locked = lockedStampSlotsRef.current;
    for (const k of Array.from(locked.keys())) { if (!activeKeys.has(k)) locked.delete(k); }

    const nextStampBeats: WeaponStampBeat[] = [];
    for (const stamp of rawStamps) {
      const existing = locked.get(stamp.key);
      if (existing) {
        if (existing.slotRects.length > 0) {
          nextStampBeats.push({
            ...stamp,
            slotRects: existing.slotRects,
            ...(existing.slotDelays ? { slotDelays: existing.slotDelays } : {}),
          });
        }
      } else {
        locked.set(stamp.key, { slotRects: stamp.slotRects, slotDelays: stamp.slotDelays });
        nextStampBeats.push(stamp);
      }
    }
    for (const b of beats) { if (!locked.has(b.key)) locked.set(b.key, { slotRects: [] }); }
    lastLeadRectsRef.current = lastLeadRects;
    return { bursts: nextBursts, stampBeats: nextStampBeats };
  }, [beats, anchors, active, reduced, edgeBounce]);

  if (!active || reduced) return null;

  return (
    <View style={st.layer} pointerEvents="none" testID="dopamine-max-layer">
      <DopamineCanvas bursts={bursts} allyVolleys={allyVolleys} width={width} height={height} active={active} reduced={reduced} edgeBounce={edgeBounce} />
      <View style={st.iconOverlay} pointerEvents="none" testID="dopamine-icon-top-layer">
        {stampBeats.flatMap(stamp =>
          stamp.slotRects.map((rect, idx) => (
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
              ms={stamp.stampMs ?? TOP_ICON_STAMP_MS}
              delayMs={stamp.slotDelays?.[idx] ?? 0}
              variant="over-particles"
              reduced={reduced}
              testID="dopamine-weapon-icon-stamp"
            />
          )),
        )}
      </View>
    </View>
  );
});

const st = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, zIndex: 18 },
  iconOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 26 },
});

export default DopamineMaxLayer;
