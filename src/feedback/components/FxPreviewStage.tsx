/**
 * Live Looping Visual + Sound FX Stage for the Unified Grading Deck.
 * Mounts the live fight VFX & audio pipeline inside a compact card and auto-loops
 * both visual choreography and procedural weapon/event sound effects.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { band, setSfxOverride, unlockAudio } from '@/audio';
import { playSounds, soundsFor } from '@/audio/fightAudio';
import type { SongId } from '@/audio/types';
import Card from '@/components/Card';
import CardMotion from '@/components/CardMotion';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useAppActive } from '@/hooks/useAppActive';
import { useCombatShake } from '@/hooks/useCombatShake';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { AnimatedDisclosure, TactilePressable } from '@/adventure/components/ui';
import {
  EdgeBounceStorage, FINISHER_BANNER_DELAY_OFF, FINISHER_DEFAULT_NORMAL_LEAD_MS,
  FINISHER_SLOWMO_BASE_HOLD_MS, FINISHER_SLOWMO_HOLD_MAX_MS, FINISHER_SLOWMO_HOLD_MIN_MS,
  FinisherBannerDelayMsStorage, FinisherBulletSpeedStorage, FinisherDamageMultStorage,
  FinisherNormalLeadMsStorage, FinisherSlowMoEaseMsStorage, FinisherSlowMoHoldMsStorage,
  useEdgeBounceEnabled, useFinisherBannerDelayMs, useFinisherBulletSpeed, useFinisherDamageMult,
  useFinisherNormalLeadMs, useFinisherSlowMoEaseMs, useFinisherSlowMoHoldMs,
} from '@/utils/fxSettingsStorage';
import { EASE, MS } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import { playSelect, playSound } from '@/utils/sounds';
import type { Card as CardType, Weapon } from '@/types';
import { COLORS, RADIUS } from '@/utils/colors';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { PASSIVES } from '@/adventure/data/passives';
import { ChiaroscuroFlash } from '@/adventure/components/RunFx';
import type { RunEvent, RunEventType, SetIgnition } from '@/adventure/types';
import {
  Anchor, AnchorsProvider, FxStage, GearBelt, KillCamOverlay, SLOWMO_RELEASE_MS,
  fxClock, fxClockSlowForSpeed, scriptFor, setBulletTime, useAnchors, useFightFx,
} from '@/adventure/fx';
import { combatShakeKindOf, EVENT_FX, hitKindOf } from '@/adventure/fx/catalog';
import { FINISHING_BLOW_VFX_DAMAGE_MULT } from '@/adventure/fx/dopamineMax';
import type { Beat } from '@/adventure/fx/types';
import { describeWeaponForSong, type FxFeedbackCatalogItem } from '../fxCatalog';
import { fbSt, SegGroup } from './feedbackUi';

const INK = COLORS.slateCharcoal;
const PREVIEW_MAX_HP = 180;
export const FX_PREVIEW_SPEEDS = [0.1, 0.5, 1, 2, 4] as const;
export type FxPreviewSpeed = (typeof FX_PREVIEW_SPEEDS)[number];
export const FX_PREVIEW_DAMAGES = [30, 100, 1000, 10000] as const;
export type FxPreviewDamage = (typeof FX_PREVIEW_DAMAGES)[number];
export const FX_PREVIEW_TAP_SEQUENCE_MS = 1000;
export type FinisherLoopMode = 'every' | 'ab';
export type SfxAuditionMode = 'full_proc' | 'sting' | 'riff' | 'evo_0' | 'evo_1' | 'evo_2';

const FOE_ONLY_EVENTS = new Set<RunEventType>(['foe_strike', 'trap_placed', 'dud', 'shuffle']);
const EXTRA_DAMAGE_EVENTS = new Set<RunEventType>(['fire', 'link_burst', 'echo', 'cairn_shatter']);
const HYPER_CASCADE_WEAPONS = ['blast-powder', 'prismatic-ray', 'chaos-shard', 'flint-spark', 'mending-charm', 'fortunes-favor'] as const;

const HOLD_PRESETS: readonly [number, string][] = [[1800, '1.8s'], [2300, '2.3s'], [3300, '3.3s'], [4280, '4.3s'], [6280, '6.3s']];
const SPEED_PRESETS: readonly [number, string][] = [[0.05, '0.05×'], [0.1, '0.1×'], [0.15, '0.15×'], [0.25, '0.25×']];
const MULT_PRESETS: readonly [number, string][] = [[1, '1×'], [2, '2×'], [3, '3×'], [5, '5×']];
const LEAD_PRESETS: readonly [number, string][] = [[80, '80ms'], [160, '160ms'], [260, '260ms'], [400, '400ms'], [600, '600ms']];
const EASE_PRESETS: readonly [number, string][] = [[0, 'Snap'], [150, '150ms'], [220, '220ms'], [380, '380ms'], [600, '600ms']];
const BANNER_PRESETS: readonly [number, string][] = [[1000, '1.0s'], [1800, '1.8s'], [2300, '2.3s'], [3200, '3.2s'], [FINISHER_BANNER_DELAY_OFF, 'Off']];

const SHAPES = ['diamond', 'oval', 'squiggle'] as const;
const CARD_COLORS = ['red', 'green', 'purple'] as const;
const SHADINGS = ['solid', 'striped', 'open'] as const;
const PREVIEW_BOARD: readonly CardType[] = Array.from({ length: 12 }, (_, i) => ({
  id: `fx-grade-${i}`, shape: SHAPES[i % 3], color: CARD_COLORS[Math.floor(i / 3) % 3],
  number: ((i % 3) + 1) as CardType['number'], shading: SHADINGS[(i + Math.floor(i / 3)) % 3], selected: false,
}));

type CascadeRow = readonly [RunEventType, number, number | null, readonly number[], string?, string?, boolean?];
const CASCADE_TABLES: Record<'hyper-cascade' | 'fire-cascade', readonly CascadeRow[]> = {
  'hyper-cascade': [
    ['rainbow', 54, 1, [0, 4, 8], undefined, undefined, true],
    ['blast', 24, 1, [1, 3, 7], '3', 'w0:blast-powder#0', true],
    ['laser', 22, 0.9, [3, 4, 5], '3', 'w1:prismatic-ray#0', true],
    ['ricochet', 18, 0.8, [2, 6, 11], '3', 'w2:chaos-shard#0', true],
    ['fire', 2, 0.5, [5, 9], undefined, 'w3:flint-spark#0', true],
    ['pinata_break', 34, 1, [10], undefined, 'weapon:pinata', true],
    ['coins', 18, null, [0, 4, 8], undefined, 'w5:fortunes-favor#0', false],
    ['heal', 2, null, [4], undefined, 'w4:mending-charm#0', false],
  ],
  'fire-cascade': [
    ['hit', 14, 0.6, [0, 4, 8], undefined, undefined, true],
    ['fire', 2, 0.5, [5, 9], undefined, 'weapon:flint-spark', true],
    ['hit', 10, 1, [5, 9], 'Burn', 'weapon:flint-spark', false],
    ['fire', 2, 0.5, [6, 10], undefined, 'weapon:flint-spark', true],
    ['hit', 10, 1, [6, 10], 'Burn', 'weapon:flint-spark', false],
  ],
};

const ENEMY_REACTIONS = { attack: 'attack', gloat: 'taunt', regen: 'regen', entrance: 'entrance' } as const;
let nextEventId = 1;
let previewFinisherIgnitionSeq = 1;

export const formatPlaybackSpeedLabel = (speed: FxPreviewSpeed): string => `${speed}×`;
export const formatDamagePillLabel = (dmg: FxPreviewDamage): string => (dmg >= 1000 ? `${dmg / 1000}K` : String(dmg));
export const shouldRunTapSequence = (item: FxFeedbackCatalogItem): boolean => !FOE_ONLY_EVENTS.has(item.fxSpec.eventType);

const formatSec = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;
const formatDelta = (ms: number): string => {
  const diff = (ms - FINISHER_SLOWMO_BASE_HOLD_MS) / 1000;
  return Math.abs(diff) < 0.05 ? 'base' : `${diff > 0 ? '+' : ''}${diff.toFixed(1)}s`;
};
const clampHold = (ms: number) => Math.max(FINISHER_SLOWMO_HOLD_MIN_MS, Math.min(FINISHER_SLOWMO_HOLD_MAX_MS, Math.round(ms)));

export function resolvePreviewTapSlots(item: FxFeedbackCatalogItem): readonly [number, number, number] {
  const picked: number[] = [];
  for (const s of [...item.fxSpec.slots, 0, 4, 8, 1, 5, 9]) {
    if (Number.isInteger(s) && s >= 0 && s < 12 && !picked.includes(s)) {
      picked.push(s);
      if (picked.length === 3) break;
    }
  }
  return [picked[0] ?? 0, picked[1] ?? 4, picked[2] ?? 8];
}

export function loopIntervalMsForSpeed(
  speed: FxPreviewSpeed,
  opts: {
    sfxMode: SfxAuditionMode; hasCascade: boolean; chainWithSet: boolean;
    previewDamage?: FxPreviewDamage; isFinishingBlow?: boolean;
    finisherDamageMult?: number; finisherHoldMs?: number; finisherLeadMs?: number; tapLeadMs?: number;
  },
): number {
  const tapLeadMs = Math.max(0, opts.tapLeadMs ?? 0);
  const stretch = 1 / Math.max(0.1, speed);
  if (opts.isFinishingBlow && typeof opts.finisherHoldMs === 'number' && opts.finisherHoldMs > 0) {
    const leadMs = Math.max(0, opts.finisherLeadMs ?? FINISHER_DEFAULT_NORMAL_LEAD_MS);
    return Math.round((tapLeadMs + leadMs + opts.finisherHoldMs + SLOWMO_RELEASE_MS) * stretch + (speed <= 0.5 ? 900 : 780));
  }
  const isLongAudio = opts.sfxMode === 'riff' || opts.sfxMode.startsWith('evo_');
  const baseSpan = isLongAudio ? 1650 : opts.hasCascade ? 1350 : opts.chainWithSet ? 1150 : 880;
  const rawDmg = opts.previewDamage ?? 30;
  const dmg = opts.isFinishingBlow ? rawDmg * (opts.finisherDamageMult ?? FINISHING_BLOW_VFX_DAMAGE_MULT) : rawDmg;
  const activeSpanMs = Math.min(2800, Math.round(baseSpan * (dmg >= 10000 ? 1.85 : dmg >= 1000 ? 1.4 : 1)));
  const restGapMs = speed <= 0.1 ? 1150 : speed <= 0.5 ? 950 : speed === 1 ? 920 : speed <= 2 ? 480 : 300;
  return Math.round(tapLeadMs * stretch + activeSpanMs * (isLongAudio && speed < 0.25 ? 4 : 1 / speed) + restGapMs);
}

const isDamageEvent = (type: RunEventType): boolean => Boolean(EVENT_FX[type]?.damage) || EXTRA_DAMAGE_EVENTS.has(type);

function makePreviewEvent(
  type: RunEventType,
  opts: { slots?: readonly number[]; amount?: number; text?: string; source?: string; destroyCards?: boolean } = {},
): RunEvent {
  const slots = opts.slots?.length ? [...opts.slots] : undefined;
  return {
    id: nextEventId++, type,
    ...(opts.amount !== undefined ? { amount: opts.amount } : {}),
    ...(opts.text !== undefined ? { text: opts.text } : {}),
    ...(opts.source !== undefined ? { source: opts.source } : {}),
    ...(slots ? { slots } : {}),
    ...(slots && opts.destroyCards ? { cards: slots.map(i => PREVIEW_BOARD[i]) } : {}),
  };
}

export function buildShowcaseEvents(
  item: FxFeedbackCatalogItem, chainWithSet: boolean, previewDamage: FxPreviewDamage = 30,
): RunEvent[] {
  const { fxSpec } = item;
  const scaled = previewDamage !== 30;
  if (fxSpec.cascadeKey) {
    return CASCADE_TABLES[fxSpec.cascadeKey].map(([type, baseAmt, factor, slots, text, source, destroyCards]) =>
      makePreviewEvent(type, { amount: scaled && factor !== null ? Math.round(previewDamage * factor) : baseAmt, text, slots, source, destroyCards }),
    );
  }
  if (fxSpec.kind === 'weapon' && fxSpec.weaponId) {
    const weaponBeat = makePreviewEvent(fxSpec.eventType, {
      amount: isDamageEvent(fxSpec.eventType) ? previewDamage : (fxSpec.amount ?? 24),
      text: fxSpec.eventText ?? item.name, slots: fxSpec.slots, source: `weapon:${fxSpec.weaponId}`, destroyCards: true,
    });
    const burnFollow = fxSpec.eventType === 'fire'
      ? [makePreviewEvent('hit', { amount: previewDamage, text: 'Burn', slots: fxSpec.slots, source: `weapon:${fxSpec.weaponId}`, destroyCards: false })]
      : [];
    if (!chainWithSet) return [weaponBeat, ...burnFollow];
    const used = new Set(fxSpec.slots);
    const leadSlots = Array.from({ length: 12 }, (_, i) => i).filter(i => !used.has(i)).slice(0, 3);
    return [
      makePreviewEvent('hit', { amount: scaled ? Math.max(14, Math.round(previewDamage * 0.25)) : 14, slots: leadSlots.length === 3 ? leadSlots : [0, 4, 8], destroyCards: true }),
      weaponBeat,
      ...burnFollow,
    ];
  }
  const source = fxSpec.weaponId ? `weapon:${fxSpec.weaponId}` : fxSpec.passiveId ? `passive:${fxSpec.passiveId}` : undefined;
  if (fxSpec.eventType === 'fire') {
    const burnAmt = scaled ? previewDamage : (fxSpec.amount ?? 12);
    return [
      makePreviewEvent('fire', { amount: fxSpec.slots.length, slots: fxSpec.slots, source, destroyCards: Boolean(fxSpec.destroyCards) }),
      makePreviewEvent('hit', { amount: burnAmt, text: 'Burn', slots: fxSpec.slots, source, destroyCards: false }),
    ];
  }
  const amount = isDamageEvent(fxSpec.eventType) ? (scaled ? previewDamage : (fxSpec.amount ?? 30)) : fxSpec.amount;
  return [makePreviewEvent(fxSpec.eventType, { amount, text: fxSpec.eventText, slots: fxSpec.slots, source, destroyCards: Boolean(fxSpec.destroyCards) })];
}

export function formatSfxModeLabel(mode: SfxAuditionMode, item: FxFeedbackCatalogItem): string {
  if (mode === 'full_proc') return 'Full Proc (Cue + Sting)';
  if (mode === 'sting') return 'Weapon Sting';
  if (mode === 'riff') return '1-Bar Band Riff';
  const idx = mode === 'evo_0' ? 0 : mode === 'evo_1' ? 1 : 2;
  const evo = item.fxSpec.audio.evolutions?.[idx];
  return evo ? `Evo ${evo.slotLabel}: ${evo.name}` : `Evolution ${idx + 1}`;
}

function buildFinisherIgnition(cinema: { id: number; dmg: number } | null, itemName: string, mult: number): SetIgnition | null {
  if (!cinema) return null;
  return {
    id: cinema.id,
    math: {
      cards: 6, baseCards: 3, collateral: {}, flatBonus: cinema.dmg,
      flatItems: [{ label: itemName, amount: cinema.dmg }], multiplier: mult,
      multItems: [{ label: 'Finishing Blow', amount: mult }], rainbow: false, extra: 0,
      hit: cinema.dmg * mult, diffTraits: 3, sinceLastMs: 900, combo: 4,
    },
    lethal: true, foeName: 'Sparring Dummy', isBossOrElite: false, turnDamage: cinema.dmg * mult,
  };
}

function dispatchPreviewAudio(
  item: FxFeedbackCatalogItem, stageWeaponIds: string[], mode: SfxAuditionMode,
  scriptEvents: ReturnType<typeof scriptFor>, activeSpeed: FxPreviewSpeed, fromUser: boolean,
  scheduleSfx: (fn: () => void, ms: number) => void,
): void {
  if (fromUser) { setSfxOverride?.(true); unlockAudio?.(); }
  const weaponId = item.fxSpec.weaponId;
  try {
    if (item.fxSpec.kind === 'weapon' && weaponId) {
      if (mode === 'sting') { band.fire?.(weaponId, 0, 0, 1); return; }
      if (mode === 'riff') { band.audition?.(weaponId); return; }
      if (mode.startsWith('evo_')) {
        const evo = item.fxSpec.audio.evolutions?.[mode === 'evo_0' ? 0 : mode === 'evo_1' ? 1 : 2];
        if (evo) { band.auditionEvolution?.(evo.id); return; }
      }
    }
    if (item.fxSpec.eventType === 'evolution_start' && item.fxSpec.eventText) {
      band.auditionEvolution?.(item.fxSpec.eventText);
      return;
    }
    const seg = scriptEvents.segments.find((s): s is Extract<typeof s, { kind: 'beats' }> => s.kind === 'beats');
    if (!seg || typeof band.stretch !== 'function') return;
    const sounds = soundsFor(seg.events, { weapons: stageWeaponIds, combo: 3 });
    if (sounds.length === 0) { if (weaponId) band.fire?.(weaponId, 0, 0, 1); return; }
    if (activeSpeed >= 1) { playSounds(sounds, seg.stride, activeSpeed); return; }
    const gridMs = typeof band.gridMs === 'number' && band.gridMs >= 30 ? band.gridMs : 62.5;
    for (const s of sounds) {
      const delayMs = Math.max(0, Math.round(((s.kind === 'payout' ? 0 : s.slot) * seg.stride * gridMs + (s.after ?? 0)) / activeSpeed));
      const imm = s.kind === 'payout' ? { ...s, after: 0 } : { ...s, slot: 0, after: 0 };
      if (delayMs <= 16) playSounds([imm], 1, activeSpeed);
      else scheduleSfx(() => { try { playSounds([imm], 1, activeSpeed); } catch { /* noop */ } }, delayMs);
    }
  } catch { /* resilient in test/headless envs */ }
}

function applyBeatReactions(
  beat: Beat, stageW: number,
  triggerShake: (kind: NonNullable<ReturnType<typeof combatShakeKindOf>>, w: number) => void,
  onFlash: () => void,
  enemy: ReturnType<typeof useEnemyConductor>,
  fighter: ReturnType<typeof useFighterConductor>,
): void {
  const shakeKind = combatShakeKindOf(beat.event.type, beat.tier);
  if (shakeKind) triggerShake(shakeKind, stageW);
  if (beat.tier >= 3 || beat.event.type === 'perfect_parry') onFlash();

  const foeAct = beat.row.enemy;
  if (foeAct === 'criticalHit' || foeAct === 'hit') {
    enemy.triggerReaction(foeAct === 'criticalHit' ? 'crit_pain' : 'pain', {
      hitTier: beat.tier, hitKind: hitKindOf(beat.event.type), moveKind: beat.event.type,
      damage: beat.displayDamage ?? beat.damage, isLeadBeat: beat.lead,
    });
  } else if (foeAct && foeAct in ENEMY_REACTIONS) {
    enemy.triggerReaction(ENEMY_REACTIONS[foeAct as keyof typeof ENEMY_REACTIONS]);
  }
  const fAct = beat.row.fighter;
  if (fAct === 'pain') fighter.triggerMistake();
  else if (fAct === 'heal') fighter.triggerMatch({ didHeal: true });
  else if (fAct === 'powerup') fighter.triggerPowerup();
  else if (fAct === 'ecstatic') fighter.triggerMatch({ isMegaMatch: true });
}

interface FinisherCycle {
  isFinisherHit: boolean; startedAt: number; tapMs: number; leadMs: number;
  easeMs: number; bannerDelayMs: number; holdMs: number; releaseMs: number;
}

function describePhase(p: {
  c: FinisherCycle | null; nowMs: number; speed: FxPreviewSpeed; tappedCount: number;
  normalLeadMs: number; bulletSpeed: number; easeMs: number; holdMs: number; musicPlaying: boolean;
}) {
  const { c, nowMs, speed, tappedCount, normalLeadMs, bulletSpeed, easeMs, holdMs, musicPlaying } = p;
  const sp = formatPlaybackSpeedLabel(speed);
  const elapsed = c ? Math.max(0, nowMs - c.startedAt) : 0;
  const total = c ? c.tapMs + c.leadMs + c.holdMs + c.releaseMs : 0;
  const inTaps = Boolean(c && c.tapMs > 0 && elapsed < c.tapMs);
  const postTap = c ? Math.max(0, elapsed - c.tapMs) : 0;
  const inLead = Boolean(c && c.isFinisherHit && !inTaps && postTap < c.leadMs);
  const inSlow = Boolean(c && c.isFinisherHit && !inTaps && !inLead && postTap < c.leadMs + c.holdMs);
  const slowElapsed = c && inSlow ? Math.max(0, postTap - c.leadMs) : 0;
  const inEase = Boolean(inSlow && c && c.easeMs > 0 && slowElapsed < c.easeMs);
  const hasBanner = Boolean(c && c.bannerDelayMs !== FINISHER_BANNER_DELAY_OFF && c.bannerDelayMs >= 0 && c.bannerDelayMs < c.holdMs - 140);
  const bannerShown = Boolean(inSlow && hasBanner && c && slowElapsed >= c.bannerDelayMs);
  const bannerRem = inSlow && hasBanner && c && slowElapsed < c.bannerDelayMs ? Math.max(0, (c.bannerDelayMs - slowElapsed) / 1000) : null;
  const inRelease = Boolean(c && c.isFinisherHit && !inTaps && !inLead && !inSlow && elapsed < total);
  const holdRem = c && inSlow ? Math.max(0, (c.leadMs + c.holdMs - postTap) / 1000) : 0;

  const label = !c ? `↺ Returning to ${sp} normal match…`
    : inTaps ? `👆 1-2-3 TAPPING (${Math.max(1, tappedCount)}/3 · 1.0s)`
    : !c.isFinisherHit ? `⚡ ${sp} NORMAL MATCH (A/B contrast — Finisher next)`
    : inLead ? `⚡ ${sp} MATCH POP! (Normal ${normalLeadMs}ms → slow-mo)`
    : inEase ? `🌊 EASING ${sp} → ${bulletSpeed}× (${easeMs}ms)…`
    : inSlow
      ? bannerShown ? `🏆 ${bulletSpeed}× VICTORY SEAL · ${holdRem.toFixed(1)}s left`
        : `🎬 ${bulletSpeed}× SLOW-MO CHAOS · ${bannerRem !== null ? `Screen in ${bannerRem.toFixed(1)}s` : `${holdRem.toFixed(1)}s left`}${musicPlaying ? ' · Muffled' : ''}`
    : inRelease ? `✨ ${sp} RELEASE${musicPlaying ? ' · Music Blooming Back' : ''}`
    : `↺ Returning to ${sp} normal match…`;

  return {
    label,
    clock: c?.isFinisherHit ? `${(elapsed / 1000).toFixed(1)}s / ${(total / 1000).toFixed(1)}s` : formatSec(holdMs),
    pct: c && total > 0 ? Math.max(0.02, Math.min(1, elapsed / total)) : 0,
    tone: inTaps ? '#38BDF8' : inLead ? '#FB923C' : inRelease ? '#2DD4BF' : '#F5B800',
  };
}

type CtrlTone = 'default' | 'active' | 'teal' | 'dopamine' | 'finisher' | 'bounce';
const CTRL_TONES: Record<CtrlTone, { bg: string; border: string; text: string }> = {
  default: { bg: COLORS.canvasWhite, border: INK, text: INK },
  active: { bg: COLORS.actionYellow, border: INK, text: COLORS.deepOnyx },
  teal: { bg: '#CCFBF1', border: COLORS.tealSurface, text: '#0F766E' },
  dopamine: { bg: '#F5F3FF', border: '#6D28D9', text: '#5B21B6' },
  finisher: { bg: '#FEF3C7', border: '#B45309', text: '#92400E' },
  bounce: { bg: '#E0F2FE', border: '#0369A1', text: '#075985' },
};

const SmoothPreviewFill: React.FC<{ pct: number; animate: boolean; style: object; color?: string }> = memo(
  function SmoothPreviewFill({ pct, animate, style, color }) {
    const clamped = Math.max(0.001, Math.min(1, pct));
    const scaleX = useSharedValue(clamped);
    useEffect(() => {
      cancelAnimation(scaleX);
      if (!animate) { scaleX.value = clamped; return; }
      scaleX.value = withTiming(clamped, { duration: MS.quick, easing: EASE.ui });
      return () => cancelAnimation(scaleX);
    }, [clamped, animate, scaleX]);
    const animStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: scaleX.value }] }));
    return <Animated.View style={[style, color ? { backgroundColor: color } : null, animStyle]} />;
  },
);

const FinisherPhaseBar: React.FC<{
  liveCycle: FinisherCycle | null;
  appActive: boolean;
  reducedMotion: boolean;
  speed: FxPreviewSpeed;
  tappedCount: number;
  normalLeadMs: number;
  bulletSpeed: number;
  easeMs: number;
  holdMs: number;
  musicPlaying: boolean;
  syncRef: React.MutableRefObject<(() => void) | null>;
}> = memo(function FinisherPhaseBar({
  liveCycle, appActive, reducedMotion, speed, tappedCount, normalLeadMs, bulletSpeed, easeMs, holdMs, musicPlaying, syncRef,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    syncRef.current = () => setNowMs(Date.now());
    return () => { syncRef.current = null; };
  }, [syncRef]);
  useEffect(() => {
    if (!appActive || !liveCycle) return;
    setNowMs(Date.now());
    const stopTrack = registerInterval('FxPreviewStage.finisherCountdown');
    const iv = setInterval(() => setNowMs(Date.now()), 100);
    return () => { clearInterval(iv); stopTrack(); };
  }, [appActive, liveCycle]);

  const phase = describePhase({
    c: liveCycle, nowMs, speed, tappedCount,
    normalLeadMs, bulletSpeed, easeMs, holdMs, musicPlaying,
  });

  const fillScale = useSharedValue(Math.max(0.001, phase.pct));
  useEffect(() => {
    cancelAnimation(fillScale);
    const target = Math.max(0.001, phase.pct);
    if (reducedMotion || target < fillScale.value) {
      fillScale.value = target;
      return;
    }
    fillScale.value = withTiming(target, { duration: 95, easing: EASE.linear });
    return () => cancelAnimation(fillScale);
  }, [phase.pct, reducedMotion, fillScale]);

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fillScale.value }] }));

  return (
    <View style={st.phaseBox} testID="fx-preview-finisher-phase">
      <View style={fbSt.rowBetween}>
        <Text style={st.phaseText} numberOfLines={1}>{phase.label}</Text>
        <Text style={st.phaseClock}>{phase.clock}</Text>
      </View>
      <View style={st.phaseTrack}>
        <Animated.View style={[st.phaseFill, { backgroundColor: phase.tone }, fillStyle]} />
      </View>
    </View>
  );
});

const CtrlBtn: React.FC<{ testID: string; label: string; tone?: CtrlTone; selected?: boolean; onPress: () => void }> = ({
  testID, label, tone = 'default', selected, onPress,
}) => {
  const t = CTRL_TONES[tone];
  return (
    <TactilePressable testID={testID} pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="button" {...(selected !== undefined ? { accessibilityState: { selected } } : {})} onPress={onPress} style={[st.ctrlBtn, { backgroundColor: t.bg, borderColor: t.border }]}>
      <Text style={[st.ctrlBtnText, { color: t.text }]}>{label}</Text>
    </TactilePressable>
  );
};

const TuneChips: React.FC<{
  presets: readonly [number, string][]; isOn: (val: number) => boolean;
  testIdFor: (val: number) => string; onSelect: (val: number) => void;
}> = ({ presets, isOn, testIdFor, onSelect }) => (
  <>
    {presets.map(([val, label]) => {
      const on = isOn(val);
      return (
        <TactilePressable key={val} testID={testIdFor(val)} pressScale={0.95} translateY={1} hitSlop={0} onPress={() => onSelect(val)} style={[st.tuneChip, on && st.tuneChipOn]}>
          <Text style={[st.tuneChipText, on && fbSt.whiteText]}>{label}</Text>
        </TactilePressable>
      );
    })}
  </>
);

export interface FxPreviewStageProps {
  item: FxFeedbackCatalogItem; activeSong: SongId; musicPlaying: boolean;
  weaponInBand?: boolean; onToggleWeaponInBand?: () => void;
  loopSfx: boolean; onToggleLoopSfx: () => void;
  sfxMode: SfxAuditionMode; onSelectSfxMode: (mode: SfxAuditionMode) => void;
  onOpenFinisherLab?: () => void;
}

type TimerBucket = 'sfx' | 'tap' | 'finisher' | 'replay' | 'loop';

export const FxPreviewStage: React.FC<FxPreviewStageProps> = ({
  item, activeSong, musicPlaying, weaponInBand = false, onToggleWeaponInBand,
  loopSfx, onToggleLoopSfx, sfxMode, onSelectSfxMode, onOpenFinisherLab,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const anchors = useAnchors();
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [hp, setHp] = useState(PREVIEW_MAX_HP);
  const [flashTrigger, setFlashTrigger] = useState(0);
  const [looping, setLooping] = useState(true);
  const [speed, setSpeed] = useState<FxPreviewSpeed>(1);
  const [previewDamage, setPreviewDamage] = useState<FxPreviewDamage>(30);
  const [finisherPreview, setFinisherPreview] = useState(false);
  const [finisherLoopMode, setFinisherLoopMode] = useState<FinisherLoopMode>('every');
  const [cinema, setCinema] = useState<{ id: number; dmg: number; landed: boolean } | null>(null);
  const [boardSlots, setBoardSlots] = useState<{ tapped: number[]; missed: number[] }>({ tapped: [], missed: [] });
  const [liveCycle, setLiveCycle] = useState<FinisherCycle | null>(null);
  const finisherPhaseSyncRef = useRef<(() => void) | null>(null);
  const [dopaminePreview, setDopaminePreview] = useState(true);
  const [chainWithSet, setChainWithSet] = useState(false);
  const [loopTick, setLoopTick] = useState(0);
  const [stageResetKey, setStageResetKey] = useState(0);

  const edgeBouncePref = useEdgeBounceEnabled();
  const finisherMult = useFinisherDamageMult();
  const finisherHoldMs = useFinisherSlowMoHoldMs();
  const finisherBulletSpeed = useFinisherBulletSpeed();
  const finisherNormalLeadMs = useFinisherNormalLeadMs();
  const finisherEaseMs = useFinisherSlowMoEaseMs();
  const finisherBannerDelayMs = useFinisherBannerDelayMs();

  const stageReady = stage.w > 0 && stage.h > 0;
  const isRunning = appActive && looping && stageReady;
  const liveSnapshot = {
    speed, previewDamage, finisherPreview, finisherLoopMode,
    finisherNormalLeadMs, finisherEaseMs, finisherBannerDelayMs, finisherHoldMs, musicPlaying, isRunning,
  };
  const liveRef = useRef(liveSnapshot);
  liveRef.current = liveSnapshot;

  const abStepRef = useRef(0);
  const timersRef = useRef<Record<TimerBucket, Set<ReturnType<typeof setTimeout>>>>({
    sfx: new Set(), tap: new Set(), finisher: new Set(), replay: new Set(), loop: new Set(),
  });
  const clearBuckets = useCallback((...buckets: TimerBucket[]) => {
    for (const b of buckets) { timersRef.current[b].forEach(clearTimeout); timersRef.current[b].clear(); }
  }, []);
  const schedule = useCallback((bucket: TimerBucket, fn: () => void, ms: number) => {
    const t = setTimeout(() => { timersRef.current[bucket].delete(t); fn(); }, ms);
    timersRef.current[bucket].add(t);
  }, []);

  const finisherZoom = useSharedValue(1);
  const finisherPanY = useSharedValue(0);
  const finisherTilt = useSharedValue(0);

  const stopFinisherCinema = useCallback((unmuffle = true) => {
    clearBuckets('tap', 'finisher');
    cancelAnimation(finisherZoom); cancelAnimation(finisherPanY); cancelAnimation(finisherTilt);
    finisherZoom.value = 1; finisherPanY.value = 0; finisherTilt.value = 0;
    setBulletTime(false);
    setBoardSlots({ tapped: [], missed: [] });
    setCinema(null); setLiveCycle(null);
    if (unmuffle) band.unmuffleMusic?.(0.12, 0.96);
  }, [clearBuckets, finisherZoom, finisherPanY, finisherTilt]);

  const { shakeValues, triggerCombatShake } = useCombatShake({ enabled: !reducedMotion, reduced: reducedMotion, stageW: stage.w || 360 });
  const stageCameraStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeValues.translateX.value },
      { translateY: shakeValues.translateY.value + finisherPanY.value },
      { rotate: `${shakeValues.rotateDeg.value + finisherTilt.value}deg` },
      { scale: finisherZoom.value },
    ],
  }));

  const enemyConductor = useEnemyConductor({ enemyName: 'Sparring Dummy', hp, maxHp: PREVIEW_MAX_HP });
  const fighterConductor = useFighterConductor({ health: 3, maxHealth: 4 });

  useEffect(() => { fxClock.slow = fxClockSlowForSpeed(speed); band.setSfxPace?.(speed); }, [speed]);
  useEffect(() => () => {
    clearBuckets('sfx', 'tap', 'finisher', 'replay', 'loop');
    stopFinisherCinema(true);
    fxClock.slow = 1;
    band.setSfxPace?.(1);
  }, [clearBuckets, stopFinisherCinema]);

  const handleLand = useCallback((beat: Beat) => {
    if (beat.damage > 0) setHp(cur => (cur - beat.damage <= 0 ? PREVIEW_MAX_HP : cur - beat.damage));
    if (!beat.quiet && !reducedMotion) applyBeatReactions(beat, stage.w || 360, triggerCombatShake, () => setFlashTrigger(t => t + 1), enemyConductor, fighterConductor);
  }, [triggerCombatShake, stage.w, enemyConductor, fighterConductor, reducedMotion]);

  const fx = useFightFx({ anchors, reduced: reducedMotion, onLand: handleLand });
  const resetFx = fx.reset;

  const stageWeapons = useMemo<Weapon[]>(() => {
    const ids = item.fxSpec.cascadeKey === 'hyper-cascade' ? [...HYPER_CASCADE_WEAPONS] : [item.fxSpec.weaponId ?? 'blast-powder'];
    const resolved = ids.map(id => getArmoryWeapon(id)).filter((w): w is Weapon => Boolean(w));
    return resolved.length ? resolved : [getArmoryWeapon('blast-powder')].filter((w): w is Weapon => Boolean(w));
  }, [item.fxSpec.cascadeKey, item.fxSpec.weaponId]);

  const activePassive = item.fxSpec.passiveId ? PASSIVES[item.fxSpec.passiveId] : undefined;

  const fireOnce = useCallback(
    (opts?: { fromUserGesture?: boolean; overrideMode?: SfxAuditionMode; forceFinisherHit?: boolean; skipTapSequence?: boolean }): number => {
      const live = liveRef.current;
      const slowFactor = fxClockSlowForSpeed(live.speed);
      fxClock.slow = slowFactor;
      band.setSfxPace?.(live.speed);
      anchors.measure();
      stopFinisherCinema(live.musicPlaying);

      const isMistake = item.fxSpec.eventType === 'mistake';
      const isFinisherMode = live.finisherPreview && !isMistake;
      const isFinisherHit = isFinisherMode
        ? opts?.forceFinisherHit ? ((abStepRef.current = 1), true) : live.finisherLoopMode === 'every' || abStepRef.current++ % 2 === 0
        : false;

      const runTaps = !opts?.skipTapSequence && shouldRunTapSequence(item);
      const tapSlots = resolvePreviewTapSlots(item);
      const tapTotalMs = runTaps ? FX_PREVIEW_TAP_SEQUENCE_MS : 0;
      const tapRealMs = Math.round(tapTotalMs * slowFactor);
      const { finisherNormalLeadMs: rawLead, finisherEaseMs: rawEase, finisherBannerDelayMs: rawBanner, finisherHoldMs: rawHold } = live;

      const executeResolution = () => {
        finisherPhaseSyncRef.current?.();
        setLoopTick(c => c + 1);
        if (isMistake) {
          setBoardSlots(cur => ({ ...cur, missed: [...tapSlots] }));
          fighterConductor.triggerMistake();
          enemyConductor.triggerReaction('taunt');
          if (loopSfx || opts?.fromUserGesture) { setSfxOverride?.(true); try { void playSound('matchInvalid'); } catch { /* noop */ } }
          schedule('tap', () => setBoardSlots(cur => ({ ...cur, tapped: [] })), Math.round(380 * slowFactor));
          schedule('tap', () => setBoardSlots(cur => ({ ...cur, missed: [] })), Math.round(860 * slowFactor));
          return;
        }
        setBoardSlots({ tapped: [], missed: [] });
        const events = buildShowcaseEvents(item, chainWithSet, liveRef.current.previewDamage);
        const gridMs = typeof band.gridMs === 'number' && band.gridMs >= 30 ? band.gridMs : undefined;
        const script = scriptFor(events, { weapons: stageWeapons, gridMs, reduced: reducedMotion, forceBanner: true, isFinishingBlow: isFinisherHit });
        fx.play(script);
        if (loopSfx || opts?.fromUserGesture) {
          clearBuckets('sfx');
          dispatchPreviewAudio(item, stageWeapons.map(w => w.id), opts?.overrideMode ?? sfxMode, script, liveRef.current.speed, Boolean(opts?.fromUserGesture), (fn, ms) => schedule('sfx', fn, ms));
        }
        if (!isFinisherHit) return;

        const leadMs = Math.round(rawLead * slowFactor);
        const holdMs = Math.round(rawHold * slowFactor);
        const relMs = Math.round(SLOWMO_RELEASE_MS * slowFactor);
        const dmg = liveRef.current.previewDamage === 30 ? (item.fxSpec.amount ?? 30) : liveRef.current.previewDamage;
        setCinema({ id: previewFinisherIgnitionSeq++, dmg, landed: false });

        const pushCam = (sv: SharedValue<number>, peak: number, rest: number, pushMs: number) => {
          sv.value = withSequence(
            withTiming(peak, { duration: pushMs, easing: EASE.enterSoft }),
            withDelay(Math.max(40, holdMs - pushMs), withTiming(rest, { duration: relMs, easing: EASE.enterSoft })),
          );
        };
        schedule('finisher', () => {
          finisherPhaseSyncRef.current?.();
          setCinema(cur => (cur ? { ...cur, landed: true } : null));
          if (!reducedMotion) {
            triggerCombatShake('medium', stage.w || 360);
            const pushMs = Math.round(MS.hero * 0.72 * slowFactor);
            pushCam(finisherZoom, 1.06, 1, pushMs);
            pushCam(finisherPanY, 8, 0, pushMs);
            pushCam(finisherTilt, -0.9, 0, pushMs);
          }
        }, leadMs);
        schedule('finisher', () => { finisherPhaseSyncRef.current?.(); band.unmuffleMusic?.(0.18, 0.96); }, leadMs + holdMs);
        schedule('finisher', () => { setBulletTime(false); setCinema(null); setLiveCycle(null); }, leadMs + holdMs + relMs + 40);
      };

      const intervalOpts = {
        sfxMode, hasCascade: Boolean(item.fxSpec.cascadeKey), chainWithSet, previewDamage: live.previewDamage,
        isFinishingBlow: isFinisherHit, finisherDamageMult: finisherMult,
        finisherHoldMs: isFinisherHit ? rawHold : undefined, finisherLeadMs: isFinisherHit ? rawLead : undefined, tapLeadMs: tapTotalMs,
      };
      if (isFinisherMode) {
        setLiveCycle({
          isFinisherHit, startedAt: Date.now(), tapMs: tapRealMs,
          leadMs: isFinisherHit ? Math.round(rawLead * slowFactor) : loopIntervalMsForSpeed(live.speed, { ...intervalOpts, isFinishingBlow: false }),
          easeMs: isFinisherHit ? Math.round(rawEase * slowFactor) : 0,
          bannerDelayMs: !isFinisherHit || rawBanner === FINISHER_BANNER_DELAY_OFF ? FINISHER_BANNER_DELAY_OFF : Math.round(rawBanner * slowFactor),
          holdMs: isFinisherHit ? Math.round(rawHold * slowFactor) : 0,
          releaseMs: isFinisherHit ? Math.round(SLOWMO_RELEASE_MS * slowFactor) : 0,
        });
      }

      if (runTaps) {
        const tapTone = (n: number) => { if (loopSfx || opts?.fromUserGesture) try { playSelect(n); } catch { /* noop */ } };
        setBoardSlots({ tapped: [tapSlots[0]], missed: [] }); tapTone(1);
        schedule('tap', () => { finisherPhaseSyncRef.current?.(); setBoardSlots(cur => ({ ...cur, tapped: [tapSlots[0], tapSlots[1]] })); tapTone(2); }, Math.round((FX_PREVIEW_TAP_SEQUENCE_MS / 2) * slowFactor));
        schedule('tap', () => { setBoardSlots(cur => ({ ...cur, tapped: [tapSlots[0], tapSlots[1], tapSlots[2]] })); tapTone(3); executeResolution(); }, tapRealMs);
      } else executeResolution();

      return loopIntervalMsForSpeed(live.speed, intervalOpts);
    },
    [
      anchors, item, chainWithSet, stageWeapons, fx, loopSfx, sfxMode, clearBuckets,
      stopFinisherCinema, triggerCombatShake, fighterConductor, enemyConductor, stage.w,
      finisherZoom, finisherPanY, finisherTilt, finisherMult, schedule, reducedMotion,
    ],
  );

  const fireRef = useRef(fireOnce);
  fireRef.current = fireOnce;
  const scheduleLoopRef = useRef<(delayMs: number) => void>(() => {});
  scheduleLoopRef.current = (delayMs: number) => {
    clearBuckets('loop');
    if (!liveRef.current.isRunning) return;
    schedule('loop', () => { if (liveRef.current.isRunning) scheduleLoopRef.current(fireRef.current()); }, Math.max(250, delayMs));
  };

  const restartReplay = useCallback((forceFinisherHit = false, delayMs = 28) => {
    clearBuckets('sfx', 'replay', 'loop');
    stopFinisherCinema(liveRef.current.musicPlaying);
    resetFx?.();
    setStageResetKey(k => k + 1);
    if (!appActive || !stageReady) return;
    schedule('replay', () => {
      const nextDelay = fireRef.current({ fromUserGesture: false, forceFinisherHit });
      if (liveRef.current.isRunning) scheduleLoopRef.current(nextDelay);
    }, delayMs);
  }, [appActive, stageReady, resetFx, clearBuckets, stopFinisherCinema, schedule]);

  const updateFinisherPref = useCallback(
    (setter: (val: number) => void, val: number, refKey?: 'finisherHoldMs' | 'finisherNormalLeadMs' | 'finisherEaseMs' | 'finisherBannerDelayMs') => {
      if (refKey) liveRef.current[refKey] = val;
      setter(val);
      restartReplay(true);
    },
    [restartReplay],
  );

  useEffect(() => {
    setHp(PREVIEW_MAX_HP); abStepRef.current = 0;
    restartReplay(liveRef.current.finisherPreview, 140);
    return () => clearBuckets('replay', 'loop');
  }, [item.key, chainWithSet, dopaminePreview, restartReplay, clearBuckets]);

  const prevRunningRef = useRef(isRunning);
  useEffect(() => {
    const was = prevRunningRef.current;
    prevRunningRef.current = isRunning;
    if (!isRunning) { clearBuckets('sfx', 'loop'); return; }
    if (!was && timersRef.current.loop.size === 0 && timersRef.current.replay.size === 0) scheduleLoopRef.current(350);
  }, [isRunning, clearBuckets]);

  const finisherIgnition = useMemo(() => buildFinisherIgnition(cinema, item.name, finisherMult), [cinema, item.name, finisherMult]);
  const triggerManualFire = (opts: { overrideMode?: SfxAuditionMode; skipTapSequence?: boolean }) => {
    clearBuckets('loop');
    const nextDelay = fireOnce({ fromUserGesture: true, forceFinisherHit: finisherPreview, ...opts });
    if (liveRef.current.isRunning) scheduleLoopRef.current(nextDelay);
  };

  const shownHp = Math.max(0, Math.min(PREVIEW_MAX_HP, hp));
  const profile = item.fxSpec.profile;
  const p = profile.particles;
  const audio = item.fxSpec.audio;
  const songAdaptation = item.fxSpec.weaponId ? describeWeaponForSong(item.fxSpec.weaponId, activeSong) : null;

  const auditionChips: { mode: SfxAuditionMode; label: string; isEvo?: boolean }[] = item.fxSpec.kind === 'weapon'
    ? [
        { mode: 'full_proc', label: `▶ Full Proc${audio.eventCue ? ` (${audio.eventCue})` : ''}` },
        { mode: 'sting', label: '▶ Sting' },
        { mode: 'riff', label: `▶ 1-Bar Riff${audio.drum ? ` + ${audio.drum}` : ''}` },
        ...(audio.evolutions ?? []).map((evo, idx) => ({ mode: (`evo_${idx}`) as SfxAuditionMode, label: `▶ Evo ${evo.slotLabel}: ${evo.name}`, isEvo: true })),
      ]
    : [{ mode: 'full_proc', label: `▶ Play Event Sound (${audio.eventCue ?? item.fxSpec.eventType})` }];

  const recipeItems: readonly [string, string][] = [
    ['Break:', profile.destruction], ['Sig:', profile.signature], ['Tether:', profile.tether],
    ['Particles:', `${p.count}× ${p.secondary ? `${p.primary} + ${p.secondary}` : p.primary} (${p.pattern} · ${p.ttlMs}ms)`],
  ];
  const loopStatusText = isRunning
    ? `${speed !== 1 ? `${formatPlaybackSpeedLabel(speed)} · ` : ''}${previewDamage !== 30 ? `${formatDamagePillLabel(previewDamage)} · ` : ''}${finisherPreview ? `FIN ${finisherMult}× · ` : ''}${edgeBouncePref ? '⇄ · ' : ''}LOOP #${Math.max(1, loopTick)}`
    : 'PAUSED';

  return (
    <View style={st.outerCard} testID={`fx-preview-card-${item.targetType}-${item.targetId}`}>
      <AnchorsProvider value={anchors} quiet={reducedMotion}>
        <Animated.View
          testID="fx-preview-stage" style={[st.stageBox, stageCameraStyle]}
          onLayout={e => { const { width, height } = e.nativeEvent.layout; if (width > 0 && height > 0) setStage(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height })); }}
        >
          <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View style={st.hud}>
            <View style={fbSt.rowGap8}>
              <Anchor name="fighter">
                <FighterAvatar character="Orange Tabby" size={34} mood={fighterConductor.mood} reaction={fighterConductor.reaction} streak={fighterConductor.streak} animate={appActive && !reducedMotion} quiet={reducedMotion} framed />
              </Anchor>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={fbSt.rowBetween}>
                  <Text style={st.stageTitle} numberOfLines={1}>{item.name}</Text>
                  <View style={[st.loopPill, isRunning ? st.loopPillLive : st.loopPillPaused]} testID="fx-preview-loop-status">
                    <Text style={[st.loopPillText, { color: isRunning ? '#0F766E' : '#92400E' }]}>{loopStatusText}</Text>
                  </View>
                </View>
                <View style={st.hpTrack}><SmoothPreviewFill pct={shownHp / PREVIEW_MAX_HP} animate={!reducedMotion} style={st.hpFill} /></View>
                <View style={st.miniRow}>
                  <Anchor name="hearts"><View style={st.miniChip}><Text style={st.miniText}>♥ 3/4</Text></View></Anchor>
                  <Anchor name="clock"><View style={[st.miniChip, fx.busy && st.miniChipHeld]}><Text style={st.miniText}>{fx.busy ? 'FX' : '60s'}</Text></View></Anchor>
                  <Anchor name="coins"><View style={st.miniChip}><Text style={st.miniText}>120</Text></View></Anchor>
                  <Anchor name="hint"><View style={[st.miniChip, { backgroundColor: COLORS.actionYellow }]}><Text style={st.miniText}>3</Text></View></Anchor>
                  {activePassive ? (
                    <Anchor name={`passive:${activePassive.id}`}>
                      <View style={[st.miniChip, { backgroundColor: '#EDE9FE', borderColor: '#6D28D9' }]}>
                        <Icon name={activePassive.icon} size={11} color="#6D28D9" noShadow />
                        <Text style={[st.miniText, { color: '#5B21B6' }]}>{activePassive.name}</Text>
                      </View>
                    </Anchor>
                  ) : null}
                </View>
              </View>
              <Anchor name="foe">
                <View style={st.foePortrait}>
                  <EnemyAvatar
                    enemy={{ name: 'Sparring Dummy', icon: 'lorc/daemon-skull', tier: 1 }} size={34} hp={shownHp} maxHp={PREVIEW_MAX_HP}
                    mood={enemyConductor.mood} variant="full" reaction={enemyConductor.reaction}
                    lastHitDamage={enemyConductor.lastHitDamage} hitReactionNonce={enemyConductor.hitReactionNonce}
                    hitTier={enemyConductor.reaction?.hitTier} hitKind={enemyConductor.reaction?.hitKind}
                    hideImpactStars animate={appActive && !reducedMotion} quiet={reducedMotion}
                  />
                </View>
              </Anchor>
            </View>
            {stageWeapons.length > 0 ? <GearBelt weapons={stageWeapons} active={!fx.busy} effects={!reducedMotion} reduced={reducedMotion} width={stage.w || 340} onInspect={() => {}} /> : null}
          </View>

          <View ref={anchors.ref('board')} collapsable={false} style={st.board}>
            {[0, 1, 2, 3].map(r => (
              <View key={r} style={st.cardRow}>
                {[0, 1, 2].map(c => {
                  const idx = r * 3 + c;
                  const tapOrder = boardSlots.tapped.indexOf(idx) + 1;
                  const isTapped = tapOrder > 0;
                  const isMissed = boardSlots.missed.includes(idx);
                  return (
                    <View key={idx} ref={anchors.ref(`slot:${idx}`)} collapsable={false} onLayout={anchors.measure} style={st.slot}>
                      <CardMotion selected={isTapped} pointedOut={false} dealDelayMs={0} missed={isMissed} keepVisibleOnMiss effects={!reducedMotion}>
                        <Card card={isTapped && !isMissed ? { ...PREVIEW_BOARD[idx], selected: true } : PREVIEW_BOARD[idx]} onClick={() => {}} disabled />
                      </CardMotion>
                      {isTapped && !isMissed ? <View testID={`fx-preview-tap-badge-${tapOrder}`} pointerEvents="none" style={st.tapBadge}><Text style={st.tapBadgeText}>{tapOrder}</Text></View> : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>

          <FxStage key={stageResetKey} fx={fx} anchors={anchors} size={stage} effects={!reducedMotion} dopamineMax={dopaminePreview} edgeBounce={edgeBouncePref} suppressKoBanner={Boolean(cinema)} />
          <KillCamOverlay
            ignition={finisherIgnition} victory={Boolean(cinema)} stars={3} endReason="defeated"
            damageReceived={0} mistakes={0} hasHearts heartsLeft={4} isBoss={false}
            holdMs={finisherHoldMs} bannerDelayMs={finisherBannerDelayMs} easeInMs={finisherEaseMs}
            cinemaMode="full" triggerNow={Boolean(cinema?.landed)} preserveMusicLoop muteAudio={!loopSfx && !musicPlaying}
            onSkip={() => { stopFinisherCinema(true); if (liveRef.current.isRunning) scheduleLoopRef.current(520); }}
            anchors={anchors} stageSize={stage} enabled={!reducedMotion} reduced={reducedMotion}
          />
          <ChiaroscuroFlash trigger={flashTrigger} enabled={!reducedMotion} stageW={stage.w || 360} testID="fx-preview-chiaroscuro" />
        </Animated.View>
      </AnchorsProvider>

      {finisherPreview ? (
        <FinisherPhaseBar
          liveCycle={liveCycle}
          appActive={appActive}
          reducedMotion={reducedMotion}
          speed={speed}
          tappedCount={boardSlots.tapped.length}
          normalLeadMs={finisherNormalLeadMs}
          bulletSpeed={finisherBulletSpeed}
          easeMs={finisherEaseMs}
          holdMs={finisherHoldMs}
          musicPlaying={musicPlaying}
          syncRef={finisherPhaseSyncRef}
        />
      ) : null}

      <View style={st.controlsBar}>
        <CtrlBtn testID="fx-preview-loop-toggle" label={looping ? '⏸ Pause' : '▶ Loop'} tone={looping ? 'active' : 'default'} onPress={() => { unlockAudio?.(); setLooping(v => !v); }} />
        <CtrlBtn testID="fx-preview-replay" label="↻ Replay" onPress={() => triggerManualFire({})} />
        <CtrlBtn testID="fx-preview-sfx-toggle" label={loopSfx ? '🔊 Loop SFX' : '🔇 SFX Off'} tone={loopSfx ? 'teal' : 'default'} onPress={() => { unlockAudio?.(); onToggleLoopSfx(); }} />
        <SegGroup
          testID="fx-preview-speed-group" compact activeKey={String(speed)}
          options={FX_PREVIEW_SPEEDS.map(s => ({ key: String(s), label: formatPlaybackSpeedLabel(s), testID: `fx-preview-speed-${s}`, activeBg: COLORS.deepOnyx, a11ySelected: true }))}
          onSelect={k => { const s = Number(k) as FxPreviewSpeed; unlockAudio?.(); liveRef.current.speed = s; fxClock.slow = fxClockSlowForSpeed(s); band.setSfxPace?.(s); setSpeed(s); restartReplay(false); }}
        />
        <SegGroup
          testID="fx-preview-damage-group" compact prefixLabel="DMG" activeKey={String(previewDamage)}
          options={FX_PREVIEW_DAMAGES.map(d => ({ key: String(d), label: formatDamagePillLabel(d), testID: `fx-preview-dmg-${d}`, activeBg: d >= 10000 ? '#BE123C' : d >= 1000 ? '#7C3AED' : '#C2410C', a11ySelected: true }))}
          onSelect={k => { const d = Number(k) as FxPreviewDamage; unlockAudio?.(); liveRef.current.previewDamage = d; setPreviewDamage(d); restartReplay(liveRef.current.finisherPreview); }}
        />
        <CtrlBtn
          testID="fx-preview-finisher-toggle" label={`${finisherPreview ? '★ ' : ''}Finisher ${finisherMult}×`}
          tone={finisherPreview ? 'finisher' : 'default'} selected={finisherPreview}
          onPress={() => {
            unlockAudio?.();
            const next = !liveRef.current.finisherPreview;
            liveRef.current.finisherPreview = next; abStepRef.current = 0;
            if (next && liveRef.current.speed < 1) { liveRef.current.speed = 1; fxClock.slow = 1; band.setSfxPace?.(1); setSpeed(1); }
            setFinisherPreview(next); restartReplay(next);
          }}
        />
        {onOpenFinisherLab ? <CtrlBtn testID="fx-preview-finisher-lab-btn" label="🎬 Finisher Lab →" tone="finisher" onPress={onOpenFinisherLab} /> : null}
        <CtrlBtn testID="fx-preview-bounce-toggle" label={edgeBouncePref ? '⇄ Edge Bounce ON' : '⇄ Edge Bounce'} tone={edgeBouncePref ? 'bounce' : 'default'} selected={edgeBouncePref} onPress={() => { unlockAudio?.(); EdgeBounceStorage.set(!edgeBouncePref); restartReplay(liveRef.current.finisherPreview); }} />
        <CtrlBtn testID="fx-preview-dopamine-toggle" label={dopaminePreview ? 'Dopamine ON' : 'Classic'} tone={dopaminePreview ? 'dopamine' : 'default'} onPress={() => setDopaminePreview(v => !v)} />
        {item.fxSpec.kind === 'weapon' ? <CtrlBtn testID="fx-preview-chain-toggle" label={chainWithSet ? 'Set + Weapon' : 'Solo'} tone={chainWithSet ? 'active' : 'default'} onPress={() => setChainWithSet(v => !v)} /> : null}
      </View>

      <AnimatedDisclosure visible={finisherPreview} travelY={-4} testID="fx-preview-finisher-drawer">
        <View style={st.finisherDrawer}>
          <View style={st.miniRow}>
            <Text style={st.tuneLabel}>Hold</Text>
            <View style={st.stepper}>
              {([['minus', -500, '−0.5s'], ['plus', 500, '+0.5s']] as const).map(([dir, delta, lbl], i) => (
                <React.Fragment key={dir}>
                  {i === 1 ? <Text style={st.stepVal} testID="fx-preview-finisher-hold-value">{formatSec(finisherHoldMs)} ({formatDelta(finisherHoldMs)})</Text> : null}
                  <TactilePressable testID={`fx-preview-finisher-hold-${dir}`} pressScale={0.94} translateY={1} hitSlop={0} accessibilityRole="button" style={st.stepBtn} onPress={() => updateFinisherPref(FinisherSlowMoHoldMsStorage.set, clampHold(finisherHoldMs + delta), 'finisherHoldMs')}>
                    <Text style={st.stepBtnText}>{lbl}</Text>
                  </TactilePressable>
                </React.Fragment>
              ))}
            </View>
            <TuneChips presets={HOLD_PRESETS} isOn={ms => Math.abs(finisherHoldMs - ms) < 50} testIdFor={ms => `fx-preview-finisher-hold-${ms}`} onSelect={ms => updateFinisherPref(FinisherSlowMoHoldMsStorage.set, ms, 'finisherHoldMs')} />
          </View>
          <View style={st.miniRow}>
            <Text style={st.tuneLabel}>Slow-Mo</Text>
            <TuneChips presets={SPEED_PRESETS} isOn={s => Math.abs(finisherBulletSpeed - s) < 0.005} testIdFor={s => `fx-preview-finisher-speed-${s}`} onSelect={s => updateFinisherPref(FinisherBulletSpeedStorage.set, s)} />
            <Text style={[st.tuneLabel, { marginLeft: 4 }]}>Weight</Text>
            <TuneChips presets={MULT_PRESETS} isOn={m => finisherMult === m} testIdFor={m => `fx-preview-finisher-mult-${m}`} onSelect={m => updateFinisherPref(FinisherDamageMultStorage.set, m)} />
          </View>
          {([
            ['1× Normal', LEAD_PRESETS, (ms: number) => Math.abs(finisherNormalLeadMs - ms) < 20, (ms: number) => `fx-preview-finisher-lead-${ms}`, (ms: number) => updateFinisherPref(FinisherNormalLeadMsStorage.set, ms, 'finisherNormalLeadMs'), false],
            ['Slow Ease', EASE_PRESETS, (ms: number) => Math.abs(finisherEaseMs - ms) < 20, (ms: number) => `fx-preview-finisher-ease-${ms}`, (ms: number) => updateFinisherPref(FinisherSlowMoEaseMsStorage.set, ms, 'finisherEaseMs'), false],
            ['Screen Delay', BANNER_PRESETS, (ms: number) => (ms === FINISHER_BANNER_DELAY_OFF ? finisherBannerDelayMs === FINISHER_BANNER_DELAY_OFF : Math.abs(finisherBannerDelayMs - ms) < 50), (ms: number) => `fx-preview-finisher-banner-${ms === FINISHER_BANNER_DELAY_OFF ? 'off' : ms}`, (ms: number) => updateFinisherPref(FinisherBannerDelayMsStorage.set, ms, 'finisherBannerDelayMs'), true],
          ] as const).map(([label, presets, isOn, idFor, onSel, withLoopBtn]) => (
            <View key={label} style={st.miniRow}>
              <Text style={st.tuneLabel}>{label}</Text>
              <TuneChips presets={presets} isOn={isOn} testIdFor={idFor} onSelect={onSel} />
              {withLoopBtn ? (
                <TactilePressable
                  testID="fx-preview-finisher-loop-mode" pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button"
                  onPress={() => { const next: FinisherLoopMode = liveRef.current.finisherLoopMode === 'every' ? 'ab' : 'every'; liveRef.current.finisherLoopMode = next; abStepRef.current = 0; setFinisherLoopMode(next); restartReplay(true); }}
                  style={[st.tuneChip, finisherLoopMode === 'ab' && st.tuneChipOn]}
                >
                  <Text style={[st.tuneChipText, finisherLoopMode === 'ab' && fbSt.whiteText]}>
                    {finisherLoopMode === 'ab' ? 'Loop: Normal ↔ Finisher' : 'Loop: Every Hit (1×→Slow)'}
                  </Text>
                </TactilePressable>
              ) : null}
            </View>
          ))}
        </View>
      </AnimatedDisclosure>

      <View style={st.sfxBox} testID="fx-preview-sfx-panel">
        <View style={fbSt.rowBetween}>
          <View style={st.headLeft}>
            <Icon name="delapouite/sound-on" size={14} color="#0F766E" noShadow />
            <Text style={st.sfxTitle} numberOfLines={1}>{item.fxSpec.kind === 'weapon' ? 'SOUNDS THIS WEAPON ADDS' : 'SOUND FX LAYER'}</Text>
          </View>
          {item.fxSpec.kind === 'weapon' && onToggleWeaponInBand ? (
            <TactilePressable testID="fx-preview-in-band-toggle" pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button" onPress={() => { unlockAudio?.(); onToggleWeaponInBand(); }} style={[st.inBandBtn, weaponInBand && st.inBandBtnOn]}>
              <Text style={[st.inBandText, weaponInBand && fbSt.whiteText]}>{weaponInBand ? (musicPlaying ? '♪ In Live Band' : '♪ Queued in Band') : '+ Riff in Band'}</Text>
            </TactilePressable>
          ) : null}
        </View>
        <View style={st.miniRow}>
          {auditionChips.map(chip => {
            const on = item.fxSpec.kind !== 'weapon' || sfxMode === chip.mode;
            return (
              <TactilePressable
                key={chip.mode} testID={`fx-sfx-mode-${chip.mode}`} pressScale={0.95} translateY={1} hitSlop={0}
                onPress={() => { onSelectSfxMode(chip.mode); triggerManualFire({ overrideMode: chip.mode, skipTapSequence: true }); }}
                style={[st.sfxChip, chip.isEvo && st.sfxChipEvo, on && (chip.isEvo ? st.sfxChipEvoOn : st.sfxChipOn)]}
              >
                <Text style={[st.sfxChipText, chip.isEvo && st.sfxChipEvoText, on && (chip.isEvo ? st.sfxChipEvoTextOn : st.sfxChipTextOn)]} numberOfLines={1}>{chip.label}</Text>
              </TactilePressable>
            );
          })}
        </View>
        <Text style={st.sfxWhy} numberOfLines={2}>
          {audio.instLabel ? `${audio.instLabel} (Oct ${audio.octave ?? 4})` : ''}
          {audio.synthwaveRole ? ` · ${audio.synthwaveRole}` : ''}
          {audio.drum ? ` · Drum: ${audio.drum}${audio.drum2 ? `+${audio.drum2}` : ''}` : ''}
          {audio.instLabel ? ' — ' : ''}{audio.why}
        </Text>
        {songAdaptation ? <Text style={st.songAdaptLine} numberOfLines={1} testID="fx-preview-song-adaptation">{songAdaptation}</Text> : null}
      </View>

      <View style={st.recipeBox} testID="fx-preview-recipe">
        <View style={fbSt.rowBetween}>
          <View style={st.headLeft}><Icon name={item.icon} size={15} color={INK} noShadow /><Text style={st.recipeCat} numberOfLines={1}>{item.fxSpec.category}</Text></View>
          <View style={fbSt.rowGap4}>
            {[profile.primaryColor, profile.secondaryColor, profile.coreColor, profile.inkColor].map((hex, i) => (
              <View key={`${hex}-${i}`} style={[st.swatch, { backgroundColor: hex }]} />
            ))}
          </View>
        </View>
        <View style={st.miniRow}>
          {recipeItems.map(([k, v]) => <View key={k} style={st.recipePill}><Text style={st.recipeKey}>{k}</Text><Text style={st.recipeVal}>{v}</Text></View>)}
        </View>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  outerCard: { backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.module, borderWidth: 2, borderColor: INK, overflow: 'hidden' },
  stageBox: { width: '100%', backgroundColor: '#E8F3E4', overflow: 'hidden' },
  hud: { backgroundColor: COLORS.canvasWhite, borderBottomWidth: 2, borderColor: INK, paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  stageTitle: { flex: 1, flexShrink: 1, fontSize: 13.5, fontWeight: '900', color: COLORS.deepOnyx },
  loopPill: { paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.5 },
  loopPillLive: { backgroundColor: '#CCFBF1', borderColor: COLORS.tealSurface },
  loopPillPaused: { backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  loopPillText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4, fontVariant: ['tabular-nums'] },
  hpTrack: { height: 9, borderRadius: 4, borderWidth: 1.5, borderColor: INK, backgroundColor: '#F1E9E0', overflow: 'hidden' },
  hpFill: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.impactRed, transformOrigin: 'left center' },
  miniRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  miniChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite },
  miniChipHeld: { backgroundColor: '#D4F4EE', borderColor: COLORS.logicTeal },
  miniText: { fontSize: 10, fontWeight: '800', color: INK },
  foePortrait: { width: 42, height: 42, borderRadius: 21, borderWidth: 2.5, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.canvasWhite },
  board: { paddingVertical: 5, paddingHorizontal: 46, gap: 4, width: '100%', maxWidth: 350, alignSelf: 'center' },
  cardRow: { flexDirection: 'row', gap: 4 },
  slot: { flex: 1, aspectRatio: 1.38, position: 'relative' },
  tapBadge: { position: 'absolute', top: -4, left: -4, width: 18, height: 18, borderRadius: 9, backgroundColor: '#161412', borderWidth: 1.5, borderColor: '#FFE84D', alignItems: 'center', justifyContent: 'center', zIndex: 35 },
  tapBadgeText: { fontSize: 10, fontWeight: '900', color: '#FFE84D', fontVariant: ['tabular-nums'] },
  controlsBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: COLORS.ivoryCard, borderTopWidth: 2, borderBottomWidth: 1.5, borderColor: INK },
  ctrlBtn: { paddingHorizontal: 8, paddingVertical: 4.5, borderRadius: 8, borderWidth: 1.5 },
  ctrlBtnText: { fontSize: 11, fontWeight: '800' },
  phaseBox: { backgroundColor: '#1C1917', borderBottomWidth: 1.5, borderColor: '#78350F', paddingHorizontal: 10, paddingVertical: 6, gap: 4 },
  phaseText: { fontSize: 10.5, fontWeight: '900', color: '#FDE68A', flex: 1 },
  phaseClock: { fontSize: 10, fontWeight: '800', color: '#E7E5E4', fontVariant: ['tabular-nums'] },
  phaseTrack: { height: 4, borderRadius: 2, backgroundColor: '#44403C', overflow: 'hidden' },
  phaseFill: { ...StyleSheet.absoluteFillObject, transformOrigin: 'left center' },
  finisherDrawer: { backgroundColor: '#FFFBEB', borderBottomWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 9, paddingVertical: 7, gap: 6 },
  tuneLabel: { fontSize: 10, fontWeight: '900', color: '#92400E', textTransform: 'uppercase', letterSpacing: 0.4, marginRight: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: '#92400E', borderRadius: 7, overflow: 'hidden', backgroundColor: COLORS.canvasWhite },
  stepBtn: { paddingHorizontal: 6, paddingVertical: 3, backgroundColor: '#FEF3C7' },
  stepBtnText: { fontSize: 10.5, fontWeight: '900', color: '#92400E' },
  stepVal: { fontSize: 10.5, fontWeight: '900', color: INK, paddingHorizontal: 6, fontVariant: ['tabular-nums'] },
  tuneChip: { paddingHorizontal: 6.5, paddingVertical: 3, borderRadius: 7, borderWidth: 1.5, borderColor: '#B45309', backgroundColor: COLORS.canvasWhite },
  tuneChipOn: { backgroundColor: '#92400E', borderColor: '#78350F' },
  tuneChipText: { fontSize: 10.5, fontWeight: '800', color: '#92400E' },
  sfxBox: { paddingHorizontal: 10, paddingVertical: 7, gap: 5, backgroundColor: '#F4FBF9', borderBottomWidth: 1.5, borderColor: '#CBEAE3' },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 },
  sfxTitle: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.6, color: '#0F766E', flexShrink: 1 },
  inBandBtn: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1.5, borderColor: '#0F766E', backgroundColor: COLORS.canvasWhite },
  inBandBtnOn: { backgroundColor: COLORS.tealSurface, borderColor: '#065F46' },
  inBandText: { fontSize: 10.5, fontWeight: '800', color: '#0F766E' },
  sfxChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1.5, borderColor: '#99D5CA', backgroundColor: COLORS.canvasWhite, maxWidth: '100%' },
  sfxChipOn: { backgroundColor: '#CCFBF1', borderColor: '#0F766E' },
  sfxChipText: { fontSize: 11, fontWeight: '800', color: '#115E59', flexShrink: 1 },
  sfxChipTextOn: { color: '#064E3B' },
  sfxChipEvo: { borderColor: '#D8B4FE', backgroundColor: '#FAF5FF' },
  sfxChipEvoOn: { backgroundColor: '#EDE9FE', borderColor: '#6D28D9' },
  sfxChipEvoText: { color: '#6D28D9' },
  sfxChipEvoTextOn: { color: '#4C1D95' },
  sfxWhy: { fontSize: 11.5, lineHeight: 15.5, color: '#3F4B47', fontWeight: '600' },
  songAdaptLine: { fontSize: 10.5, fontWeight: '800', color: '#0F766E', flexShrink: 1 },
  recipeBox: { paddingHorizontal: 10, paddingVertical: 7, gap: 5, backgroundColor: COLORS.canvasWhite },
  recipeCat: { fontSize: 11.5, fontWeight: '900', color: COLORS.deepOnyx, flexShrink: 1 },
  swatch: { width: 13, height: 13, borderRadius: 6.5, borderWidth: 1.5, borderColor: INK },
  recipePill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2.5, borderRadius: 999, backgroundColor: COLORS.paperBeige, borderWidth: 1, borderColor: '#D6CEC4' },
  recipeKey: { fontSize: 10, fontWeight: '800', color: '#6E6257' },
  recipeVal: { fontSize: 10, fontWeight: '700', color: COLORS.deepOnyx },
});
