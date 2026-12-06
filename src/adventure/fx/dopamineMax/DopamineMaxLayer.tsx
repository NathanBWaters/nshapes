/**
 * DopamineMaxLayer: single clean integration seam dropped inside `FxStage`.
 *
 * Translates live combat `fx.beats` into deterministic `DopamineBurstPayload`s
 * for `DopamineCanvas` (HiDPI Canvas2D on Web, SVG/Reanimated fallback on Native):
 * - Belt-to-Board causal weapon tethers (`weapon:<id>` -> affected cards)
 * - 18 Vampire Survivors board signatures tailored per weapon/passive/event
 * - 24 comic-inked particle geometries bursting from every affected slot
 * - Match Triad Resonance Web connecting the 3 matched SET cards
 * - Escalating Chain Fever speed-lines & chromatic rim pulses
 * - Instant return to calm (0% CPU) once the burst finishes.
 *
 * To remove Dopamine Max later: delete `src/adventure/fx/dopamineMax/` and remove
 * the single `<DopamineMaxLayer>` mount in `FxStage.tsx` plus the Settings toggle.
 */
import React, { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Anchors } from '../anchors';
import type { AnchorName, Beat, Point, Rect } from '../types';
import { DopamineCanvas } from './DopamineCanvas';
import { resolveBeatDopamineProfile } from './eventProfiles';
import type { DopamineBurstPayload, WeaponVfxProfile } from './types';

export interface DopamineMaxLayerProps {
  beats: readonly Beat[];
  anchors: Anchors;
  width: number;
  height: number;
  active: boolean;
  reduced: boolean;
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

const centerOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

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

  const bursts = useMemo<DopamineBurstPayload[]>(() => {
    if (!active || reduced || beats.length === 0) return [];

    const boardRect = anchors.rect('board');
    const foeRect = anchors.rect('foe');
    const fighterRect = anchors.rect('fighter');
    const out: DopamineBurstPayload[] = [];

    for (let i = 0; i < beats.length; i++) {
      const beat = beats[i];
      if (beat.quiet || beat.row.ambient) continue;

      const profile = profileForBeat(beat);
      const explicitSlots = resolveSlotRects(beat.slots, anchors);
      const launchSlots = explicitSlots.length > 0 ? explicitSlots : resolveSlotRects(beat.launch, anchors);

      if (beat.lead && launchSlots.length > 0) {
        lastLeadRectsRef.current = launchSlots;
      }

      const isFollowUpUtility =
        !beat.lead &&
        explicitSlots.length === 0 &&
        !beat.ghosts.some(Boolean) &&
        UTILITY_EVENT_TYPES.has(beat.event.type);

      const rawFallbackSlots =
        launchSlots.length > 0
          ? launchSlots
          : lastLeadRectsRef.current.length > 0
            ? lastLeadRectsRef.current
            : boardRect
              ? [syntheticCenterSlot(boardRect)]
              : [];

      // Keep follow-up resource payouts crisp and focal (1 hero slot + tighter TTL) so newly dealt cards stay clear
      const fallbackSlots =
        isFollowUpUtility && rawFallbackSlots.length > 1
          ? [rawFallbackSlots[Math.floor(rawFallbackSlots.length / 2)]]
          : rawFallbackSlots;

      const effectiveProfile: WeaponVfxProfile = isFollowUpUtility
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

      out.push({
        id: beat.key,
        profile: effectiveProfile,
        sourcePoint,
        slotRects: fallbackSlots,
        targetPoint,
        boardRect,
        step: beat.step,
        bigTier: beat.bigTier ?? beat.tier,
        isLeadSet: beat.lead,
        isRainbow,
        delayMs: 0,
        seed: hashBeatSeed(beat.key),
      });

      // When a damaging lead/big hit lands on the foe, fire a compact, HUD-safe radial shock burst at the foe's contact edge
      // (never spans full HUD width or overlaps damage stickers / HP bar!)
      if (beat.landed && beat.damage > 0 && foeRect && (beat.lead || beat.tier >= 1)) {
        const contactX = foeRect.x + foeRect.w * 0.16;
        const contactY = foeRect.y + foeRect.h * 0.46;
        const compactSize = Math.max(30, Math.min(46, foeRect.w * 0.72));
        const foeBurstRect: Rect = {
          x: contactX - compactSize * 0.5,
          y: contactY - compactSize * 0.5,
          w: compactSize,
          h: compactSize,
        };
        out.push({
          id: `${beat.key}:land`,
          profile: {
            ...profile,
            signature: isRainbow ? 'orbit-cross' : 'garlic-nova',
            intensity: beat.lead ? 0.72 : 0.58,
            particles: {
              ...profile.particles,
              pattern: 'radial',
              count: Math.max(8, Math.min(14, Math.round(profile.particles.count * 0.55))),
              speedMin: Math.min(140, profile.particles.speedMin),
              speedMax: Math.min(240, profile.particles.speedMax),
              sizeMin: Math.min(4.5, profile.particles.sizeMin),
              sizeMax: Math.min(8.5, profile.particles.sizeMax),
              ttlMs: Math.min(340, profile.particles.ttlMs),
            },
          },
          sourcePoint: null,
          slotRects: [foeBurstRect],
          targetPoint: null,
          boardRect: null,
          step: 0,
          bigTier: 0,
          isLeadSet: false,
          isRainbow,
          delayMs: 0,
          seed: hashBeatSeed(`${beat.key}:land`),
        });
      }
    }

    return out;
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
