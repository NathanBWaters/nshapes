/**
 * Live Looping Visual + Sound FX Stage for the Unified Grading Deck.
 *
 * Mounts the exact live fight VFX & Audio pipeline (`FxStage`, `DopamineMaxLayer`,
 * `DopamineCardDestruction`, `GearBelt`, `FighterAvatar`, `EnemyAvatar`,
 * `useFightFx`, `useCombatShake`, `ChiaroscuroFlash`, `band`, `playSounds`,
 * `soundsFor`) inside a compact card and auto-loops BOTH the animation and the
 * real procedural weapon/event sound effects harmonized to the active battle song.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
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
import {
  EdgeBounceStorage,
  FINISHER_BANNER_DELAY_OFF,
  FINISHER_DEFAULT_NORMAL_LEAD_MS,
  FINISHER_SLOWMO_BASE_HOLD_MS,
  FINISHER_SLOWMO_HOLD_MAX_MS,
  FINISHER_SLOWMO_HOLD_MIN_MS,
  FinisherBannerDelayMsStorage,
  FinisherBulletSpeedStorage,
  FinisherDamageMultStorage,
  FinisherNormalLeadMsStorage,
  FinisherSlowMoEaseMsStorage,
  FinisherSlowMoHoldMsStorage,
  useEdgeBounceEnabled,
  useFinisherBannerDelayMs,
  useFinisherBulletSpeed,
  useFinisherDamageMult,
  useFinisherNormalLeadMs,
  useFinisherSlowMoEaseMs,
  useFinisherSlowMoHoldMs,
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
  Anchor,
  AnchorsProvider,
  FxStage,
  GearBelt,
  KillCamOverlay,
  SLOWMO_RELEASE_MS,
  fxClock,
  fxClockSlowForSpeed,
  scriptFor,
  setBulletTime,
  useAnchors,
  useFightFx,
} from '@/adventure/fx';
import { combatShakeKindOf, EVENT_FX, hitKindOf } from '@/adventure/fx/catalog';
import { FINISHING_BLOW_VFX_DAMAGE_MULT } from '@/adventure/fx/dopamineMax';
import type { Beat } from '@/adventure/fx/types';
import {
  describeWeaponForSong,
  type FxFeedbackCatalogItem,
} from '../fxCatalog';

const INK = COLORS.slateCharcoal;
const PREVIEW_MAX_HP = 180;
export const FX_PREVIEW_SPEEDS = [0.1, 0.5, 1, 2, 4] as const;
export type FxPreviewSpeed = (typeof FX_PREVIEW_SPEEDS)[number];
export const FX_PREVIEW_DAMAGES = [30, 100, 1000, 10000] as const;
export type FxPreviewDamage = (typeof FX_PREVIEW_DAMAGES)[number];
/** Full 1-2-3 card tap light-up span before Tap 3 resolves the match (1.0 s at 1×). */
export const FX_PREVIEW_TAP_SEQUENCE_MS = 1000;
const PREVIEW_FINISHER_HOLD_PRESETS: readonly { ms: number; label: string }[] = [
  { ms: 1800, label: '1.8s' },
  { ms: 2300, label: '2.3s' },
  { ms: 3300, label: '3.3s' },
  { ms: 4280, label: '4.3s' },
  { ms: 6280, label: '6.3s' },
];
const PREVIEW_FINISHER_SPEED_PRESETS = [0.05, 0.1, 0.15, 0.25] as const;
const PREVIEW_FINISHER_MULT_PRESETS = [1, 2, 3, 5] as const;
const PREVIEW_FINISHER_NORMAL_LEAD_PRESETS = [80, 160, 260, 400, 600] as const;
const PREVIEW_FINISHER_EASE_PRESETS: readonly { ms: number; label: string }[] = [
  { ms: 0, label: 'Snap' },
  { ms: 150, label: '150ms' },
  { ms: 220, label: '220ms' },
  { ms: 380, label: '380ms' },
  { ms: 600, label: '600ms' },
];
const PREVIEW_FINISHER_BANNER_DELAY_PRESETS: readonly { ms: number; label: string }[] = [
  { ms: 1000, label: '1.0s' },
  { ms: 1800, label: '1.8s' },
  { ms: 2300, label: '2.3s' },
  { ms: 3200, label: '3.2s' },
  { ms: FINISHER_BANNER_DELAY_OFF, label: 'Off' },
];
const FOE_ONLY_PREVIEW_EVENTS: ReadonlySet<RunEventType> = new Set([
  'foe_strike',
  'trap_placed',
  'dud',
  'shuffle',
]);
export type FinisherLoopMode = 'every' | 'ab';

/** Pick 3 distinct board card slots to highlight 1 -> 2 -> 3 before the match resolves. */
export function resolvePreviewTapSlots(item: FxFeedbackCatalogItem): readonly [number, number, number] {
  const picked: number[] = [];
  for (const s of item.fxSpec.slots) {
    if (Number.isInteger(s) && s >= 0 && s < 12 && !picked.includes(s)) {
      picked.push(s);
      if (picked.length === 3) break;
    }
  }
  const fallback = [0, 4, 8, 1, 5, 9];
  for (const f of fallback) {
    if (picked.length === 3) break;
    if (!picked.includes(f)) picked.push(f);
  }
  return [picked[0] ?? 0, picked[1] ?? 4, picked[2] ?? 8];
}

export function shouldRunTapSequence(item: FxFeedbackCatalogItem): boolean {
  return !FOE_ONLY_PREVIEW_EVENTS.has(item.fxSpec.eventType);
}

let previewFinisherIgnitionSeq = 1;

const formatFinisherSec = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;
const formatFinisherDelta = (ms: number): string => {
  const diff = (ms - FINISHER_SLOWMO_BASE_HOLD_MS) / 1000;
  if (Math.abs(diff) < 0.05) return 'base';
  return `${diff > 0 ? '+' : ''}${diff.toFixed(1)}s`;
};

export type SfxAuditionMode = 'full_proc' | 'sting' | 'riff' | 'evo_0' | 'evo_1' | 'evo_2';

/**
 * Compute the auto-loop interval (ms) for a playback speed (`0.1×`..`4×`) and
 * preview damage tier (`30`..`10K`) so:
 * - Slow-motion (`0.1×`, `0.5×`) lets the entire animation finish plus a clean calm breath
 * - Fast-forward (`2×`, `4×`) cycles noticeably brisker in lockstep with the sped-up FX & SFX
 * - High damage (`1K`, `10K`) adds active tail room so 2×–3× particle ballistics finish cleanly
 */
export function loopIntervalMsForSpeed(
  speed: FxPreviewSpeed,
  opts: {
    sfxMode: SfxAuditionMode;
    hasCascade: boolean;
    chainWithSet: boolean;
    previewDamage?: FxPreviewDamage;
    isFinishingBlow?: boolean;
    finisherDamageMult?: number;
    finisherHoldMs?: number;
    finisherLeadMs?: number;
    tapLeadMs?: number;
  },
): number {
  const tapLeadMs = Math.max(0, opts.tapLeadMs ?? 0);
  const stretch = 1 / Math.max(0.1, speed);
  if (opts.isFinishingBlow && typeof opts.finisherHoldMs === 'number' && opts.finisherHoldMs > 0) {
    const leadMs = Math.max(0, opts.finisherLeadMs ?? FINISHER_DEFAULT_NORMAL_LEAD_MS);
    const restGapMs = speed <= 0.5 ? 900 : 780;
    return Math.round((tapLeadMs + leadMs + opts.finisherHoldMs + SLOWMO_RELEASE_MS) * stretch + restGapMs);
  }
  const isLongAudio = opts.sfxMode === 'riff' || opts.sfxMode.startsWith('evo_');
  const baseActiveSpanMs = isLongAudio
    ? 1650
    : opts.hasCascade
      ? 1350
      : opts.chainWithSet
        ? 1150
        : 880;
  const rawDmg = opts.previewDamage ?? 30;
  const mult = opts.finisherDamageMult ?? FINISHING_BLOW_VFX_DAMAGE_MULT;
  const dmg = opts.isFinishingBlow ? rawDmg * mult : rawDmg;
  const damageTailMult = dmg >= 10000 ? 1.85 : dmg >= 1000 ? 1.4 : 1;
  const activeSpanMs = Math.min(2800, Math.round(baseActiveSpanMs * damageTailMult));
  const restGapMs =
    speed <= 0.1
      ? 1150
      : speed <= 0.5
        ? 950
        : speed === 1
          ? 920
          : speed <= 2
            ? 480
            : 300;
  // Riffs & evo fanfares clamp internal note stretch at 4× slower (0.25×) so chimes never drone
  const effectiveStretch = isLongAudio && speed < 0.25 ? 4 : 1 / speed;
  return Math.round(tapLeadMs * stretch + activeSpanMs * effectiveStretch + restGapMs);
}

export function formatPlaybackSpeedLabel(speed: FxPreviewSpeed): string {
  return `${speed}×`;
}

export function formatDamagePillLabel(dmg: FxPreviewDamage): string {
  return dmg >= 1000 ? `${dmg / 1000}K` : String(dmg);
}

const EXTRA_DAMAGE_PREVIEW_EVENTS: ReadonlySet<RunEventType> = new Set([
  'fire',
  'link_burst',
  'echo',
  'cairn_shatter',
]);

function isDamageShowcaseEventType(type: RunEventType): boolean {
  return Boolean(EVENT_FX[type]?.damage) || EXTRA_DAMAGE_PREVIEW_EVENTS.has(type);
}

const HYPER_CASCADE_WEAPON_IDS = [
  'blast-powder',
  'prismatic-ray',
  'chaos-shard',
  'flint-spark',
  'mending-charm',
  'fortunes-favor',
] as const;

const SHAPES = ['diamond', 'oval', 'squiggle'] as const;
const CARD_COLORS = ['red', 'green', 'purple'] as const;
const SHADINGS = ['solid', 'striped', 'open'] as const;

const PREVIEW_BOARD: readonly CardType[] = Array.from({ length: 12 }, (_, i) => ({
  id: `fx-grade-${i}`,
  shape: SHAPES[i % 3],
  color: CARD_COLORS[Math.floor(i / 3) % 3],
  number: ((i % 3) + 1) as CardType['number'],
  shading: SHADINGS[(i + Math.floor(i / 3)) % 3],
  selected: false,
}));

let nextEventId = 1;

function makePreviewEvent(
  type: RunEventType,
  opts: {
    slots?: readonly number[];
    amount?: number;
    text?: string;
    source?: string;
    destroyCards?: boolean;
  } = {},
): RunEvent {
  const slots = opts.slots && opts.slots.length > 0 ? [...opts.slots] : undefined;
  return {
    id: nextEventId++,
    type,
    ...(opts.amount !== undefined ? { amount: opts.amount } : {}),
    ...(opts.text !== undefined ? { text: opts.text } : {}),
    ...(opts.source !== undefined ? { source: opts.source } : {}),
    ...(slots ? { slots } : {}),
    ...(slots && opts.destroyCards ? { cards: slots.map(i => PREVIEW_BOARD[i]) } : {}),
  };
}

export function buildShowcaseEvents(
  item: FxFeedbackCatalogItem,
  chainWithSet: boolean,
  previewDamage: FxPreviewDamage = 30,
): RunEvent[] {
  const { fxSpec } = item;

  if (fxSpec.cascadeKey === 'hyper-cascade') {
    const scaled = previewDamage !== 30;
    return [
      makePreviewEvent('rainbow', { amount: scaled ? previewDamage : 54, slots: [0, 4, 8], destroyCards: true }),
      makePreviewEvent('blast', { amount: scaled ? previewDamage : 24, text: '3', slots: [1, 3, 7], source: 'w0:blast-powder#0', destroyCards: true }),
      makePreviewEvent('laser', { amount: scaled ? Math.round(previewDamage * 0.9) : 22, text: '3', slots: [3, 4, 5], source: 'w1:prismatic-ray#0', destroyCards: true }),
      makePreviewEvent('ricochet', { amount: scaled ? Math.round(previewDamage * 0.8) : 18, text: '3', slots: [2, 6, 11], source: 'w2:chaos-shard#0', destroyCards: true }),
      makePreviewEvent('fire', { amount: scaled ? Math.round(previewDamage * 0.5) : 2, slots: [5, 9], source: 'w3:flint-spark#0', destroyCards: true }),
      makePreviewEvent('pinata_break', { amount: scaled ? previewDamage : 34, slots: [10], source: 'weapon:pinata', destroyCards: true }),
      makePreviewEvent('coins', { amount: 18, slots: [0, 4, 8], source: 'w5:fortunes-favor#0' }),
      makePreviewEvent('heal', { amount: 2, slots: [4], source: 'w4:mending-charm#0' }),
    ];
  }

  if (fxSpec.cascadeKey === 'fire-cascade') {
    const scaled = previewDamage !== 30;
    const leadDmg = scaled ? Math.round(previewDamage * 0.6) : 14;
    const fireAmt = scaled ? Math.round(previewDamage * 0.5) : 2;
    const burnDmg = scaled ? previewDamage : 10;
    return [
      makePreviewEvent('hit', { amount: leadDmg, slots: [0, 4, 8], destroyCards: true }),
      makePreviewEvent('fire', { amount: fireAmt, slots: [5, 9], source: 'weapon:flint-spark', destroyCards: true }),
      makePreviewEvent('hit', { amount: burnDmg, text: 'Burn', slots: [5, 9], source: 'weapon:flint-spark' }),
      makePreviewEvent('fire', { amount: fireAmt, slots: [6, 10], source: 'weapon:flint-spark', destroyCards: true }),
      makePreviewEvent('hit', { amount: burnDmg, text: 'Burn', slots: [6, 10], source: 'weapon:flint-spark' }),
    ];
  }

  if (fxSpec.kind === 'weapon' && fxSpec.weaponId) {
    const isDmgWeapon = isDamageShowcaseEventType(fxSpec.eventType);
    const weaponAmount = isDmgWeapon ? previewDamage : (fxSpec.amount ?? 24);
    const weaponBeat = makePreviewEvent(fxSpec.eventType, {
      amount: weaponAmount,
      text: fxSpec.eventText ?? item.name,
      slots: fxSpec.slots,
      source: `weapon:${fxSpec.weaponId}`,
      destroyCards: true,
    });
    if (chainWithSet) {
      const used = new Set(fxSpec.slots);
      const leadSlots: number[] = [];
      for (let i = 0; i < 12 && leadSlots.length < 3; i++) {
        if (!used.has(i)) leadSlots.push(i);
      }
      const setAmount = previewDamage === 30 ? 14 : Math.max(14, Math.round(previewDamage * 0.25));
      const setBeat = makePreviewEvent('hit', {
        amount: setAmount,
        slots: leadSlots.length === 3 ? leadSlots : [0, 4, 8],
        destroyCards: true,
      });
      return [setBeat, weaponBeat];
    }
    return [weaponBeat];
  }

  const source = fxSpec.weaponId
    ? `weapon:${fxSpec.weaponId}`
    : fxSpec.passiveId
      ? `passive:${fxSpec.passiveId}`
      : undefined;

  const eventAmount = isDamageShowcaseEventType(fxSpec.eventType)
    ? (previewDamage === 30 ? (fxSpec.amount ?? 30) : previewDamage)
    : fxSpec.amount;

  return [
    makePreviewEvent(fxSpec.eventType, {
      amount: eventAmount,
      text: fxSpec.eventText,
      slots: fxSpec.slots,
      source,
      destroyCards: Boolean(fxSpec.destroyCards),
    }),
  ];
}

export function formatSfxModeLabel(mode: SfxAuditionMode, item: FxFeedbackCatalogItem): string {
  if (mode === 'full_proc') return 'Full Proc (Cue + Sting)';
  if (mode === 'sting') return 'Weapon Sting';
  if (mode === 'riff') return '1-Bar Band Riff';
  const evos = item.fxSpec.audio.evolutions ?? [];
  const idx = mode === 'evo_0' ? 0 : mode === 'evo_1' ? 1 : 2;
  const evo = evos[idx];
  return evo ? `Evo ${evo.slotLabel}: ${evo.name}` : `Evolution ${idx + 1}`;
}

export interface FxPreviewStageProps {
  item: FxFeedbackCatalogItem;
  /** Currently selected soundtrack song (controls weapon timbre/key/BPM harmony) */
  activeSong: SongId;
  /** Whether live battle music is playing right now */
  musicPlaying: boolean;
  /** Whether the current weapon is equipped into the live battle band riff mix */
  weaponInBand?: boolean;
  onToggleWeaponInBand?: () => void;
  /** Whether looping triggers live Sound FX alongside the visual burst */
  loopSfx: boolean;
  onToggleLoopSfx: () => void;
  /** Which weapon audio layer is selected for looping & DB context tracking */
  sfxMode: SfxAuditionMode;
  onSelectSfxMode: (mode: SfxAuditionMode) => void;
  /** Optional shortcut straight to the dedicated Finishing Blow Feel Lab (`/dev/fx?focus=finisher`). */
  onOpenFinisherLab?: () => void;
}

export const FxPreviewStage: React.FC<FxPreviewStageProps> = ({
  item,
  activeSong,
  musicPlaying,
  weaponInBand = false,
  onToggleWeaponInBand,
  loopSfx,
  onToggleLoopSfx,
  sfxMode,
  onSelectSfxMode,
  onOpenFinisherLab,
}) => {
  const appActive = useAppActive();
  const anchors = useAnchors();
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [hp, setHp] = useState(PREVIEW_MAX_HP);
  const [flashTrigger, setFlashTrigger] = useState(0);
  const [looping, setLooping] = useState(true);
  const [speed, setSpeed] = useState<FxPreviewSpeed>(1);
  const [previewDamage, setPreviewDamage] = useState<FxPreviewDamage>(30);
  const [finisherPreview, setFinisherPreview] = useState(false);
  const [finisherLoopMode, setFinisherLoopMode] = useState<FinisherLoopMode>('every');
  const [finisherCinema, setFinisherCinema] = useState<{ id: number; dmg: number } | null>(null);
  const [finisherLanded, setFinisherLanded] = useState(false);
  const [tappedSlots, setTappedSlots] = useState<number[]>([]);
  const [missedSlots, setMissedSlots] = useState<number[]>([]);
  const [finisherLiveCycle, setFinisherLiveCycle] = useState<{
    isFinisherHit: boolean;
    startedAt: number;
    tapMs: number;
    leadMs: number;
    easeMs: number;
    bannerDelayMs: number;
    holdMs: number;
    releaseMs: number;
  } | null>(null);
  const [finisherNowMs, setFinisherNowMs] = useState(0);
  const [dopaminePreview, setDopaminePreview] = useState(true);
  const [chainWithSet, setChainWithSet] = useState(false);
  const edgeBouncePref = useEdgeBounceEnabled();
  const finisherMult = useFinisherDamageMult();
  const finisherHoldMs = useFinisherSlowMoHoldMs();
  const finisherBulletSpeed = useFinisherBulletSpeed();
  const finisherNormalLeadMs = useFinisherNormalLeadMs();
  const finisherEaseMs = useFinisherSlowMoEaseMs();
  const finisherBannerDelayMs = useFinisherBannerDelayMs();
  const [loopTick, setLoopTick] = useState(0);
  const [stageResetKey, setStageResetKey] = useState(0);
  const speedRef = useRef<FxPreviewSpeed>(1);
  speedRef.current = speed;
  const previewDamageRef = useRef<FxPreviewDamage>(30);
  previewDamageRef.current = previewDamage;
  const finisherPreviewRef = useRef(false);
  finisherPreviewRef.current = finisherPreview;
  const finisherLoopModeRef = useRef<FinisherLoopMode>('every');
  finisherLoopModeRef.current = finisherLoopMode;
  const finisherNormalLeadMsRef = useRef<number>(finisherNormalLeadMs);
  finisherNormalLeadMsRef.current = finisherNormalLeadMs;
  const finisherEaseMsRef = useRef<number>(finisherEaseMs);
  finisherEaseMsRef.current = finisherEaseMs;
  const finisherBannerDelayMsRef = useRef<number>(finisherBannerDelayMs);
  finisherBannerDelayMsRef.current = finisherBannerDelayMs;
  const finisherHoldMsRef = useRef<number>(finisherHoldMs);
  finisherHoldMsRef.current = finisherHoldMs;
  const musicPlayingRef = useRef<boolean>(musicPlaying);
  musicPlayingRef.current = musicPlaying;
  const abStepRef = useRef<number>(0);
  const sfxTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const tapTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const finisherTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const replayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finisherZoom = useSharedValue(1);
  const finisherPanY = useSharedValue(0);
  const finisherTilt = useSharedValue(0);

  const clearPendingSfxTimers = useCallback(() => {
    sfxTimersRef.current.forEach(clearTimeout);
    sfxTimersRef.current.clear();
  }, []);

  const clearTapTimers = useCallback(() => {
    tapTimersRef.current.forEach(clearTimeout);
    tapTimersRef.current = [];
  }, []);

  const clearFinisherTimers = useCallback(() => {
    finisherTimersRef.current.forEach(clearTimeout);
    finisherTimersRef.current = [];
  }, []);

  const resetFinisherCamera = useCallback(() => {
    cancelAnimation(finisherZoom);
    cancelAnimation(finisherPanY);
    cancelAnimation(finisherTilt);
    finisherZoom.value = 1;
    finisherPanY.value = 0;
    finisherTilt.value = 0;
  }, [finisherZoom, finisherPanY, finisherTilt]);

  const stopFinisherCinema = useCallback(
    (unmuffle = true) => {
      clearTapTimers();
      clearFinisherTimers();
      resetFinisherCamera();
      setBulletTime(false);
      setTappedSlots([]);
      setMissedSlots([]);
      setFinisherCinema(null);
      setFinisherLanded(false);
      setFinisherLiveCycle(null);
      if (unmuffle && typeof band.unmuffleMusic === 'function') {
        band.unmuffleMusic(0.12, 0.96);
      }
    },
    [clearTapTimers, clearFinisherTimers, resetFinisherCamera],
  );

  const clearReplayTimer = useCallback(() => {
    if (replayTimerRef.current !== null) {
      clearTimeout(replayTimerRef.current);
      replayTimerRef.current = null;
    }
  }, []);

  const clearLoopTimer = useCallback(() => {
    if (loopTimerRef.current !== null) {
      clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
  }, []);

  const stageReady = stage.w > 0 && stage.h > 0;

  const { shakeValues, triggerCombatShake } = useCombatShake({
    enabled: true,
    reduced: false,
    stageW: stage.w || 360,
  });

  const stageCameraStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeValues.translateX.value },
      { translateY: shakeValues.translateY.value + finisherPanY.value },
      { rotate: `${shakeValues.rotateDeg.value + finisherTilt.value}deg` },
      { scale: finisherZoom.value },
    ],
  }));

  const enemyConductor = useEnemyConductor({
    enemyName: 'Sparring Dummy',
    hp,
    maxHp: PREVIEW_MAX_HP,
  });

  const fighterConductor = useFighterConductor({
    health: 3,
    maxHealth: 4,
  });

  // Sync real-time fxClock duration multiplier (`1 / speed`) and SFX pace, restoring 1× on unmount
  useEffect(() => {
    fxClock.slow = fxClockSlowForSpeed(speed);
    if (typeof band.setSfxPace === 'function') band.setSfxPace(speed);
  }, [speed]);

  useEffect(() => () => {
    clearPendingSfxTimers();
    clearReplayTimer();
    clearLoopTimer();
    stopFinisherCinema(true);
    fxClock.slow = 1;
    if (typeof band.setSfxPace === 'function') band.setSfxPace(1);
  }, [clearPendingSfxTimers, clearReplayTimer, clearLoopTimer, stopFinisherCinema]);

  // Live countdown ticker ONLY while a finisher cycle is active in preview (0% idle CPU otherwise)
  useEffect(() => {
    if (!appActive || !finisherLiveCycle) return;
    setFinisherNowMs(Date.now());
    const stopTrack = registerInterval('FxPreviewStage.finisherCountdown');
    const iv = setInterval(() => {
      setFinisherNowMs(Date.now());
    }, 100);
    return () => {
      clearInterval(iv);
      stopTrack();
    };
  }, [appActive, finisherLiveCycle]);

  const handleLand = useCallback(
    (beat: Beat) => {
      if (beat.damage > 0) {
        setHp(cur => {
          const next = cur - beat.damage;
          return next <= 0 ? PREVIEW_MAX_HP : next;
        });
      }
      if (!beat.quiet) {
        const shakeKind = combatShakeKindOf(beat.event.type, beat.tier);
        if (shakeKind) triggerCombatShake(shakeKind, stage.w || 360);
        if (beat.tier >= 3 || beat.event.type === 'perfect_parry') {
          setFlashTrigger(t => t + 1);
        }
        const foeAct = beat.row.enemy;
        const hitDamage = beat.displayDamage ?? beat.damage;
        if (foeAct === 'criticalHit') {
          enemyConductor.triggerReaction('crit_pain', {
            hitTier: beat.tier,
            hitKind: hitKindOf(beat.event.type),
            moveKind: beat.event.type,
            damage: hitDamage,
            isLeadBeat: beat.lead,
          });
        } else if (foeAct === 'hit') {
          enemyConductor.triggerReaction('pain', {
            hitTier: beat.tier,
            hitKind: hitKindOf(beat.event.type),
            moveKind: beat.event.type,
            damage: hitDamage,
            isLeadBeat: beat.lead,
          });
        } else if (foeAct === 'attack') {
          enemyConductor.triggerReaction('attack');
        } else if (foeAct === 'gloat') {
          enemyConductor.triggerReaction('taunt');
        } else if (foeAct === 'regen') {
          enemyConductor.triggerReaction('regen');
        } else if (foeAct === 'entrance') {
          enemyConductor.triggerReaction('entrance');
        }

        const fAct = beat.row.fighter;
        if (fAct === 'pain') fighterConductor.triggerMistake();
        else if (fAct === 'heal') fighterConductor.triggerMatch({ didHeal: true });
        else if (fAct === 'powerup') fighterConductor.triggerPowerup();
        else if (fAct === 'ecstatic') fighterConductor.triggerMatch({ isMegaMatch: true });
      }
    },
    [triggerCombatShake, stage.w, enemyConductor, fighterConductor],
  );

  const fx = useFightFx({ anchors, reduced: false, onLand: handleLand });
  const resetFx = fx.reset;

  // Mount the exact weapon(s) on the live GearBelt so Belt-to-Board causal tethers originate from the true weapon chip!
  const stageWeapons = useMemo<Weapon[]>(() => {
    if (item.fxSpec.cascadeKey === 'hyper-cascade') {
      return HYPER_CASCADE_WEAPON_IDS
        .map(id => getArmoryWeapon(id))
        .filter((w): w is Weapon => Boolean(w));
    }
    const targetWeaponId = item.fxSpec.weaponId;
    if (targetWeaponId) {
      const primary = getArmoryWeapon(targetWeaponId);
      if (primary) return [primary];
    }
    const fallback = getArmoryWeapon('blast-powder');
    return fallback ? [fallback] : [];
  }, [item.fxSpec.cascadeKey, item.fxSpec.weaponId]);

  const activePassive = item.fxSpec.passiveId ? PASSIVES[item.fxSpec.passiveId] : undefined;

  /** Trigger the real procedural audio for this item & mode (safe under mocked Jest band). */
  const playAudioForMode = useCallback(
    (mode: SfxAuditionMode, scriptEvents: ReturnType<typeof scriptFor>, fromUserGesture = false) => {
      clearPendingSfxTimers();
      if (fromUserGesture) {
        if (typeof setSfxOverride === 'function') setSfxOverride(true);
        if (typeof unlockAudio === 'function') unlockAudio();
      }
      const weaponId = item.fxSpec.weaponId;
      const evos = item.fxSpec.audio.evolutions ?? [];

      try {
        if (item.fxSpec.kind === 'weapon' && weaponId) {
          if (mode === 'sting') {
            if (typeof band.fire === 'function') band.fire(weaponId, 0, 0, 1);
            return;
          }
          if (mode === 'riff') {
            if (typeof band.audition === 'function') band.audition(weaponId);
            return;
          }
          if (mode === 'evo_0' || mode === 'evo_1' || mode === 'evo_2') {
            const idx = mode === 'evo_0' ? 0 : mode === 'evo_1' ? 1 : 2;
            const evo = evos[idx];
            if (evo && typeof band.auditionEvolution === 'function') {
              band.auditionEvolution(evo.id);
              return;
            }
          }
        }

        if (item.fxSpec.eventType === 'evolution_start' && item.fxSpec.eventText) {
          if (typeof band.auditionEvolution === 'function') {
            band.auditionEvolution(item.fxSpec.eventText);
            return;
          }
        }

        // Default (`full_proc` & all board/event/cascade/passive FX): exact combat `soundsFor` -> `playSounds`
        const firstSeg = scriptEvents.segments.find(
          (seg): seg is Extract<typeof seg, { kind: 'beats' }> => seg.kind === 'beats',
        );
        if (firstSeg && typeof band.stretch === 'function') {
          const sounds = soundsFor(firstSeg.events, {
            weapons: stageWeapons.map(w => w.id),
            combo: 3,
          });
          const activeSpeed = speedRef.current;
          if (sounds.length > 0) {
            clearPendingSfxTimers();
            if (activeSpeed < 1) {
              // Slow-motion (`0.1×` / `0.5×`): dispatch delayed cascade beats via cancellable timers
              // so every step lands frame-locked to picture AND Pause/Skip/Speed-Switch cancels cleanly.
              const gridMs = typeof band.gridMs === 'number' && band.gridMs >= 30 ? band.gridMs : 62.5;
              for (const s of sounds) {
                const soundSlot = s.kind === 'payout' ? 0 : s.slot;
                const delayMs = Math.max(
                  0,
                  Math.round((soundSlot * firstSeg.stride * gridMs + (s.after ?? 0)) / activeSpeed),
                );
                const immediateSound =
                  s.kind === 'payout' ? { ...s, after: 0 } : { ...s, slot: 0, after: 0 };
                if (delayMs <= 16) {
                  playSounds([immediateSound], 1, activeSpeed);
                } else {
                  const t = setTimeout(() => {
                    sfxTimersRef.current.delete(t);
                    try {
                      playSounds([immediateSound], 1, activeSpeed);
                    } catch {
                      // ignore audio failures in headless tests
                    }
                  }, delayMs);
                  sfxTimersRef.current.add(t);
                }
              }
            } else {
              playSounds(sounds, firstSeg.stride, activeSpeed);
            }
          } else if (weaponId && typeof band.fire === 'function') {
            band.fire(weaponId, 0, 0, 1);
          }
        }
      } catch {
        // Never break visual stage if audio context is unavailable in headless/test envs
      }
    },
    [item, stageWeapons, clearPendingSfxTimers],
  );

  const fireOnce = useCallback(
    (opts?: {
      fromUserGesture?: boolean;
      overrideMode?: SfxAuditionMode;
      forceFinisherHit?: boolean;
      skipTapSequence?: boolean;
    }): number => {
      const activeSpeed = speedRef.current;
      const slowFactor = fxClockSlowForSpeed(activeSpeed);
      fxClock.slow = slowFactor;
      if (typeof band.setSfxPace === 'function') band.setSfxPace(activeSpeed);
      anchors.measure();

      // Always restore normal 1× speed & crisp unmuffled music at the start of every cycle!
      stopFinisherCinema(musicPlayingRef.current);

      const isMistakeItem = item.fxSpec.eventType === 'mistake';
      const isFinisherMode = finisherPreviewRef.current && !isMistakeItem;
      let isFinisherHit = false;
      if (isFinisherMode) {
        if (opts?.forceFinisherHit) {
          isFinisherHit = true;
          abStepRef.current = 1; // Next auto-loop plays a normal 1× match in A/B mode
        } else if (finisherLoopModeRef.current === 'every') {
          isFinisherHit = true;
        } else {
          isFinisherHit = abStepRef.current++ % 2 === 0;
        }
      }

      const runTaps = !opts?.skipTapSequence && shouldRunTapSequence(item);
      const tapSlots = resolvePreviewTapSlots(item);
      const tapTotalMs = runTaps ? FX_PREVIEW_TAP_SEQUENCE_MS : 0;
      const tapRealMs = Math.round(tapTotalMs * slowFactor);
      const stepGapRealMs = Math.round((FX_PREVIEW_TAP_SEQUENCE_MS / 2) * slowFactor);
      const rawLeadMs = finisherNormalLeadMsRef.current;
      const rawEaseMs = finisherEaseMsRef.current;
      const rawBannerDelayMs = finisherBannerDelayMsRef.current;
      const rawHoldMs = finisherHoldMsRef.current;

      // Never inject synthetic red-circle `hit` beats on Finisher — only play the user's actual match!
      const useSetChain = chainWithSet;

      const executeResolution = () => {
        setFinisherNowMs(Date.now());
        setLoopTick(c => c + 1);

        if (isMistakeItem) {
          // Instant invalid-match X stamp + sideways shake on all 3 tapped cards!
          setMissedSlots([...tapSlots]);
          fighterConductor.triggerMistake();
          enemyConductor.triggerReaction('taunt');
          if (loopSfx || opts?.fromUserGesture) {
            if (typeof setSfxOverride === 'function') setSfxOverride(true);
            try {
              void playSound('matchInvalid');
            } catch {
              // ignore in headless envs
            }
          }
          tapTimersRef.current.push(
            setTimeout(() => {
              setTappedSlots([]);
            }, Math.round(380 * slowFactor)),
          );
          tapTimersRef.current.push(
            setTimeout(() => {
              setMissedSlots([]);
            }, Math.round(860 * slowFactor)),
          );
          return;
        }

        // Valid match: clear tap highlights and immediately erupt particles out of the matched cards!
        setTappedSlots([]);
        const events = buildShowcaseEvents(item, useSetChain, previewDamageRef.current);
        const gridMs = typeof band.gridMs === 'number' && band.gridMs >= 30 ? band.gridMs : undefined;
        const script = scriptFor(events, {
          weapons: stageWeapons,
          gridMs,
          reduced: false,
          forceBanner: true,
          isFinishingBlow: isFinisherHit,
        });
        fx.play(script);
        if (loopSfx || opts?.fromUserGesture) {
          playAudioForMode(opts?.overrideMode ?? sfxMode, script, Boolean(opts?.fromUserGesture));
        }

        if (isFinisherHit) {
          const leadRealMs = Math.round(rawLeadMs * slowFactor);
          const holdRealMs = Math.round(rawHoldMs * slowFactor);
          const releaseRealMs = Math.round(SLOWMO_RELEASE_MS * slowFactor);
          const id = previewFinisherIgnitionSeq++;
          const dmg = previewDamageRef.current === 30 ? (item.fxSpec.amount ?? 30) : previewDamageRef.current;
          setFinisherCinema({ id, dmg });
          setFinisherLanded(false);

          // 1. After full-speed 1× normal explosion window (`leadRealMs`), smoothly EASE into bullet-time slow-mo!
          finisherTimersRef.current.push(
            setTimeout(() => {
              setFinisherNowMs(Date.now());
              setFinisherLanded(true);
              triggerCombatShake('medium', stage.w || 360);
              const pushMs = Math.round(MS.hero * 0.72 * slowFactor);
              finisherZoom.value = withSequence(
                withTiming(1.06, { duration: pushMs, easing: EASE.enterSoft }),
                withDelay(
                  Math.max(40, holdRealMs - pushMs),
                  withTiming(1, { duration: releaseRealMs, easing: EASE.exitSoft }),
                ),
              );
              finisherPanY.value = withSequence(
                withTiming(8, { duration: pushMs, easing: EASE.enterSoft }),
                withDelay(
                  Math.max(40, holdRealMs - pushMs),
                  withTiming(0, { duration: releaseRealMs, easing: EASE.exitSoft }),
                ),
              );
              finisherTilt.value = withSequence(
                withTiming(-0.9, { duration: pushMs, easing: EASE.enterSoft }),
                withDelay(
                  Math.max(40, holdRealMs - pushMs),
                  withTiming(0, { duration: releaseRealMs, easing: EASE.exitSoft }),
                ),
              );
            }, leadRealMs),
          );

          // 2. Right as slow-mo releases, bloom battle music back open to crisp hi-fi (without halting the song!)
          finisherTimersRef.current.push(
            setTimeout(() => {
              setFinisherNowMs(Date.now());
              if (typeof band.unmuffleMusic === 'function') {
                band.unmuffleMusic(0.18, 0.96);
              }
            }, leadRealMs + holdRealMs),
          );

          // 3. Clean release back to calm 1× board ready for the next 1-2-3 loop repeat
          finisherTimersRef.current.push(
            setTimeout(() => {
              setBulletTime(false);
              setFinisherCinema(null);
              setFinisherLanded(false);
              setFinisherLiveCycle(null);
            }, leadRealMs + holdRealMs + releaseRealMs + 40),
          );
        }
      };

      // Initialize live phase tracker immediately so 1-2-3 taps + 1× pop + slow-mo ease + banner delay are all visible
      if (isFinisherHit) {
        setFinisherLiveCycle({
          isFinisherHit: true,
          startedAt: Date.now(),
          tapMs: tapRealMs,
          leadMs: Math.round(rawLeadMs * slowFactor),
          easeMs: Math.round(rawEaseMs * slowFactor),
          bannerDelayMs:
            rawBannerDelayMs === FINISHER_BANNER_DELAY_OFF
              ? FINISHER_BANNER_DELAY_OFF
              : Math.round(rawBannerDelayMs * slowFactor),
          holdMs: Math.round(rawHoldMs * slowFactor),
          releaseMs: Math.round(SLOWMO_RELEASE_MS * slowFactor),
        });
      } else if (isFinisherMode) {
        const normalMs = loopIntervalMsForSpeed(activeSpeed, {
          sfxMode,
          hasCascade: Boolean(item.fxSpec.cascadeKey),
          chainWithSet: useSetChain,
          previewDamage: previewDamageRef.current,
          isFinishingBlow: false,
          tapLeadMs: tapTotalMs,
        });
        setFinisherLiveCycle({
          isFinisherHit: false,
          startedAt: Date.now(),
          tapMs: tapRealMs,
          leadMs: normalMs,
          easeMs: 0,
          bannerDelayMs: FINISHER_BANNER_DELAY_OFF,
          holdMs: 0,
          releaseMs: 0,
        });
      }

      if (runTaps) {
        const playTapTone = (n: number) => {
          if (!loopSfx && !opts?.fromUserGesture) return;
          try {
            playSelect(n);
          } catch {
            // ignore in headless envs
          }
        };
        // Tap 1 at t = 0 ms, Tap 2 at t = 500 ms, Tap 3 + IMMEDIATE resolution at t = 1000 ms!
        setTappedSlots([tapSlots[0]]);
        playTapTone(1);
        tapTimersRef.current.push(
          setTimeout(() => {
            setFinisherNowMs(Date.now());
            setTappedSlots([tapSlots[0], tapSlots[1]]);
            playTapTone(2);
          }, stepGapRealMs),
        );
        tapTimersRef.current.push(
          setTimeout(() => {
            setTappedSlots([tapSlots[0], tapSlots[1], tapSlots[2]]);
            playTapTone(3);
            executeResolution();
          }, tapRealMs),
        );
      } else {
        executeResolution();
      }

      return loopIntervalMsForSpeed(activeSpeed, {
        sfxMode,
        hasCascade: Boolean(item.fxSpec.cascadeKey),
        chainWithSet: useSetChain,
        previewDamage: previewDamageRef.current,
        isFinishingBlow: isFinisherHit,
        finisherDamageMult: finisherMult,
        finisherHoldMs: isFinisherHit ? rawHoldMs : undefined,
        finisherLeadMs: isFinisherHit ? rawLeadMs : undefined,
        tapLeadMs: tapTotalMs,
      });
    },
    [
      anchors,
      item,
      chainWithSet,
      stageWeapons,
      fx,
      loopSfx,
      sfxMode,
      playAudioForMode,
      stopFinisherCinema,
      triggerCombatShake,
      fighterConductor,
      enemyConductor,
      stage.w,
      finisherZoom,
      finisherPanY,
      finisherTilt,
      finisherMult,
    ],
  );

  const fireRef = useRef(fireOnce);
  fireRef.current = fireOnce;

  const scheduleLoopChainRef = useRef<(delayMs: number) => void>(() => {});
  const isRunningRef = useRef<boolean>(false);

  const triggerRestartReplay = useCallback(
    (forceFinisherHit = false) => {
      clearPendingSfxTimers();
      clearReplayTimer();
      clearLoopTimer();
      stopFinisherCinema(musicPlayingRef.current);
      resetFx?.();
      setStageResetKey(k => k + 1);
      if (appActive && stageReady) {
        replayTimerRef.current = setTimeout(() => {
          replayTimerRef.current = null;
          const nextDelay = fireRef.current({ fromUserGesture: false, forceFinisherHit });
          if (isRunningRef.current) {
            scheduleLoopChainRef.current(nextDelay);
          }
        }, 28);
      }
    },
    [appActive, stageReady, resetFx, clearPendingSfxTimers, clearReplayTimer, clearLoopTimer, stopFinisherCinema],
  );

  const handleSpeedSelect = useCallback(
    (nextSpeed: FxPreviewSpeed) => {
      if (typeof unlockAudio === 'function') unlockAudio();
      speedRef.current = nextSpeed;
      fxClock.slow = fxClockSlowForSpeed(nextSpeed);
      if (typeof band.setSfxPace === 'function') band.setSfxPace(nextSpeed);
      setSpeed(nextSpeed);
      triggerRestartReplay(false);
    },
    [triggerRestartReplay],
  );

  const handleDamageSelect = useCallback(
    (nextDamage: FxPreviewDamage) => {
      if (typeof unlockAudio === 'function') unlockAudio();
      previewDamageRef.current = nextDamage;
      setPreviewDamage(nextDamage);
      triggerRestartReplay(finisherPreviewRef.current);
    },
    [triggerRestartReplay],
  );

  const handleToggleFinisher = useCallback(() => {
    if (typeof unlockAudio === 'function') unlockAudio();
    const next = !finisherPreviewRef.current;
    finisherPreviewRef.current = next;
    abStepRef.current = 0;
    // When turning Finisher ON from slow-mo playback (< 1×), snap speed to 1× so you immediately
    // feel the true 1× normal match hit transitioning into bullet-time slow-mo!
    if (next && speedRef.current < 1) {
      speedRef.current = 1;
      fxClock.slow = 1;
      if (typeof band.setSfxPace === 'function') band.setSfxPace(1);
      setSpeed(1);
    }
    setFinisherPreview(next);
    triggerRestartReplay(next);
  }, [triggerRestartReplay]);

  const handleToggleEdgeBounce = useCallback(() => {
    if (typeof unlockAudio === 'function') unlockAudio();
    const next = !edgeBouncePref;
    EdgeBounceStorage.set(next);
    triggerRestartReplay(finisherPreviewRef.current);
  }, [edgeBouncePref, triggerRestartReplay]);

  const handlePreviewFinisherHoldChange = useCallback(
    (nextMs: number) => {
      const clamped = Math.max(FINISHER_SLOWMO_HOLD_MIN_MS, Math.min(FINISHER_SLOWMO_HOLD_MAX_MS, Math.round(nextMs)));
      finisherHoldMsRef.current = clamped;
      FinisherSlowMoHoldMsStorage.set(clamped);
      triggerRestartReplay(true);
    },
    [triggerRestartReplay],
  );

  const handlePreviewFinisherSpeedChange = useCallback(
    (nextBulletSpeed: number) => {
      FinisherBulletSpeedStorage.set(nextBulletSpeed);
      triggerRestartReplay(true);
    },
    [triggerRestartReplay],
  );

  const handlePreviewFinisherMultChange = useCallback(
    (nextMult: number) => {
      FinisherDamageMultStorage.set(nextMult);
      triggerRestartReplay(true);
    },
    [triggerRestartReplay],
  );

  const handlePreviewFinisherNormalLeadChange = useCallback(
    (nextLead: number) => {
      finisherNormalLeadMsRef.current = nextLead;
      FinisherNormalLeadMsStorage.set(nextLead);
      triggerRestartReplay(true);
    },
    [triggerRestartReplay],
  );

  const handlePreviewFinisherEaseChange = useCallback(
    (nextEase: number) => {
      finisherEaseMsRef.current = nextEase;
      FinisherSlowMoEaseMsStorage.set(nextEase);
      triggerRestartReplay(true);
    },
    [triggerRestartReplay],
  );

  const handlePreviewFinisherBannerDelayChange = useCallback(
    (nextDelay: number) => {
      finisherBannerDelayMsRef.current = nextDelay;
      FinisherBannerDelayMsStorage.set(nextDelay);
      triggerRestartReplay(true);
    },
    [triggerRestartReplay],
  );

  const handleToggleFinisherLoopMode = useCallback(() => {
    const next: FinisherLoopMode = finisherLoopModeRef.current === 'every' ? 'ab' : 'every';
    finisherLoopModeRef.current = next;
    abStepRef.current = 0;
    setFinisherLoopMode(next);
    triggerRestartReplay(true);
  }, [triggerRestartReplay]);

  const isRunning = appActive && looping && stageReady;
  isRunningRef.current = isRunning;

  scheduleLoopChainRef.current = (delayMs: number) => {
    clearLoopTimer();
    if (!isRunningRef.current) return;
    loopTimerRef.current = setTimeout(() => {
      loopTimerRef.current = null;
      if (!isRunningRef.current) return;
      const nextDelay = fireRef.current();
      scheduleLoopChainRef.current(nextDelay);
    }, Math.max(250, delayMs));
  };

  // Reset HP, wipe any lingering slow-mo particles/audio, and start the clean self-syncing loop on item/mode switch
  useEffect(() => {
    setHp(PREVIEW_MAX_HP);
    abStepRef.current = 0;
    clearPendingSfxTimers();
    clearReplayTimer();
    clearLoopTimer();
    stopFinisherCinema(musicPlayingRef.current);
    resetFx?.();
    setStageResetKey(k => k + 1);
    if (!appActive || !stageReady) return;
    replayTimerRef.current = setTimeout(() => {
      replayTimerRef.current = null;
      const nextDelay = fireRef.current({ forceFinisherHit: finisherPreviewRef.current });
      if (isRunningRef.current) {
        scheduleLoopChainRef.current(nextDelay);
      }
    }, 140);
    return () => {
      clearReplayTimer();
      clearLoopTimer();
    };
  }, [
    item.key,
    chainWithSet,
    dopaminePreview,
    appActive,
    stageReady,
    resetFx,
    clearPendingSfxTimers,
    clearReplayTimer,
    clearLoopTimer,
    stopFinisherCinema,
  ]);

  // Pause / resume clean handling (zero background timers when paused!)
  const prevRunningRef = useRef<boolean>(isRunning);
  useEffect(() => {
    const wasRunning = prevRunningRef.current;
    prevRunningRef.current = isRunning;
    if (!isRunning) {
      clearPendingSfxTimers();
      clearLoopTimer();
      return;
    }
    // Only kick off a fresh beat on paused -> resumed when nothing is already scheduled
    if (!wasRunning && loopTimerRef.current === null && replayTimerRef.current === null) {
      scheduleLoopChainRef.current(350);
    }
  }, [isRunning, clearPendingSfxTimers, clearLoopTimer]);

  const finisherIgnition = useMemo<SetIgnition | null>(
    () =>
      finisherCinema
        ? {
            id: finisherCinema.id,
            math: {
              cards: 6,
              baseCards: 3,
              collateral: {},
              flatBonus: finisherCinema.dmg,
              flatItems: [{ label: item.name, amount: finisherCinema.dmg }],
              multiplier: finisherMult,
              multItems: [{ label: 'Finishing Blow', amount: finisherMult }],
              rainbow: false,
              extra: 0,
              hit: finisherCinema.dmg * finisherMult,
              diffTraits: 3,
              graceUsed: false,
              sinceLastMs: 900,
              combo: 4,
            },
            lethal: true,
            foeName: 'Sparring Dummy',
            isBossOrElite: false,
            turnDamage: finisherCinema.dmg * finisherMult,
          }
        : null,
    [finisherCinema, item.name, finisherMult],
  );

  const handleAuditionSelect = (mode: SfxAuditionMode) => {
    onSelectSfxMode(mode);
    clearLoopTimer();
    const nextDelay = fireOnce({
      fromUserGesture: true,
      overrideMode: mode,
      forceFinisherHit: finisherPreview,
      skipTapSequence: true,
    });
    if (isRunningRef.current) {
      scheduleLoopChainRef.current(nextDelay);
    }
  };

  const shownHp = Math.max(0, Math.min(PREVIEW_MAX_HP, hp));
  const hpPct = PREVIEW_MAX_HP > 0 ? shownHp / PREVIEW_MAX_HP : 1;
  const profile = item.fxSpec.profile;
  const p = profile.particles;
  const particleLabel = p.secondary ? `${p.primary} + ${p.secondary}` : p.primary;
  const audio = item.fxSpec.audio;
  const evos = audio.evolutions ?? [];
  const songAdaptation = item.fxSpec.weaponId
    ? describeWeaponForSong(item.fxSpec.weaponId, activeSong)
    : null;

  return (
    <View style={st.outerCard} testID={`fx-preview-card-${item.targetType}-${item.targetId}`}>
      <AnchorsProvider value={anchors} quiet={false}>
        <Animated.View
          testID="fx-preview-stage"
          style={[st.stageBox, stageCameraStyle]}
          onLayout={e => {
            const { width, height } = e.nativeEvent.layout;
            if (width > 0 && height > 0) {
              setStage(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
            }
          }}
        >
          <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />

          {/* Compact Stand-In Fight HUD */}
          <View style={st.hud}>
            <View style={st.hudRow}>
              <Anchor name="fighter">
                <FighterAvatar
                  character="Orange Tabby"
                  size={34}
                  mood={fighterConductor.mood}
                  reaction={fighterConductor.reaction}
                  streak={fighterConductor.streak}
                  animate={appActive}
                  quiet={false}
                  framed
                />
              </Anchor>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={st.hudTopLine}>
                  <Text style={st.stageTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <View
                    style={[st.loopPill, isRunning ? st.loopPillLive : st.loopPillPaused]}
                    testID="fx-preview-loop-status"
                  >
                    <Text style={[st.loopPillText, isRunning ? st.loopPillTextLive : st.loopPillTextPaused]}>
                      {isRunning
                        ? `${speed !== 1 ? `${formatPlaybackSpeedLabel(speed)} · ` : ''}${previewDamage !== 30 ? `${formatDamagePillLabel(previewDamage)} · ` : ''}${finisherPreview ? `FIN ${finisherMult}× · ` : ''}${edgeBouncePref ? '⇄ · ' : ''}LOOP #${Math.max(1, loopTick)}`
                        : 'PAUSED'}
                    </Text>
                  </View>
                </View>
                <View style={st.hpTrack}>
                  <View style={[st.hpFill, { transform: [{ scaleX: Math.max(0.001, hpPct) }] }]} />
                </View>
                <View style={st.miniStatsRow}>
                  <Anchor name="hearts">
                    <View style={st.miniChip}><Text style={st.miniChipText}>♥ 3/4</Text></View>
                  </Anchor>
                  <Anchor name="clock">
                    <View style={[st.miniChip, fx.busy && st.miniChipHeld]}>
                      <Text style={st.miniChipText}>{fx.busy ? 'FX' : '60s'}</Text>
                    </View>
                  </Anchor>
                  <Anchor name="coins">
                    <View style={st.miniChip}><Text style={st.miniChipText}>120¢</Text></View>
                  </Anchor>
                  <Anchor name="hint">
                    <View style={[st.miniChip, { backgroundColor: COLORS.actionYellow }]}>
                      <Text style={st.miniChipText}>3</Text>
                    </View>
                  </Anchor>
                  {activePassive ? (
                    <Anchor name={`passive:${activePassive.id}`}>
                      <View style={[st.miniChip, { backgroundColor: '#EDE9FE', borderColor: '#6D28D9' }]}>
                        <Icon name={activePassive.icon} size={11} color="#6D28D9" noShadow />
                        <Text style={[st.miniChipText, { color: '#5B21B6' }]}>{activePassive.name}</Text>
                      </View>
                    </Anchor>
                  ) : null}
                </View>
              </View>
              <Anchor name="foe">
                <View style={st.foePortrait}>
                  <EnemyAvatar
                    enemy={{ name: 'Sparring Dummy', icon: 'lorc/daemon-skull', tier: 1 }}
                    size={34}
                    hp={shownHp}
                    maxHp={PREVIEW_MAX_HP}
                    mood={enemyConductor.mood}
                    variant="full"
                    reaction={enemyConductor.reaction}
                    lastHitDamage={enemyConductor.lastHitDamage}
                    hitReactionNonce={enemyConductor.hitReactionNonce}
                    hitTier={enemyConductor.reaction?.hitTier}
                    hitKind={enemyConductor.reaction?.hitKind}
                    hideImpactStars
                    animate={appActive}
                    quiet={false}
                  />
                </View>
              </Anchor>
            </View>

            {/* Live GearBelt hosting the active weapon so causal tethers fire from the real belt slot */}
            {stageWeapons.length > 0 ? (
              <GearBelt
                weapons={stageWeapons}
                active={!fx.busy}
                effects
                reduced={false}
                width={stage.w || 340}
                onInspect={() => {}}
              />
            ) : null}
          </View>

          {/* Compact 4x3 Card Board with real 1-2-3 tap light-up & full-card X mistake stamp */}
          <View ref={anchors.ref('board')} collapsable={false} style={st.board}>
            {[0, 1, 2, 3].map(r => (
              <View key={r} style={st.cardRow}>
                {[0, 1, 2].map(c => {
                  const idx = r * 3 + c;
                  const tapOrder = tappedSlots.indexOf(idx) + 1;
                  const isTapped = tapOrder > 0;
                  const isMissed = missedSlots.includes(idx);
                  const previewCard =
                    isTapped && !isMissed ? { ...PREVIEW_BOARD[idx], selected: true } : PREVIEW_BOARD[idx];
                  return (
                    <View
                      key={idx}
                      ref={anchors.ref(`slot:${idx}`)}
                      collapsable={false}
                      onLayout={anchors.measure}
                      style={st.slot}
                    >
                      <CardMotion
                        selected={isTapped}
                        pointedOut={false}
                        dealDelayMs={0}
                        missed={isMissed}
                        keepVisibleOnMiss
                        effects
                      >
                        <Card card={previewCard} onClick={() => {}} disabled />
                      </CardMotion>
                      {isTapped && !isMissed ? (
                        <View
                          testID={`fx-preview-tap-badge-${tapOrder}`}
                          pointerEvents="none"
                          style={st.tapOrderBadge}
                        >
                          <Text style={st.tapOrderText}>{tapOrder}</Text>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </View>

          <FxStage
            key={stageResetKey}
            fx={fx}
            anchors={anchors}
            size={stage}
            effects
            dopamineMax={dopaminePreview}
            edgeBounce={edgeBouncePref}
            suppressKoBanner={Boolean(finisherCinema)}
          />
          <KillCamOverlay
            ignition={finisherIgnition}
            victory={Boolean(finisherCinema)}
            stars={3}
            endReason="defeated"
            damageReceived={0}
            mistakes={0}
            hasHearts
            heartsLeft={4}
            isBoss={false}
            holdMs={finisherHoldMs}
            bannerDelayMs={finisherBannerDelayMs}
            easeInMs={finisherEaseMs}
            cinemaMode="full"
            triggerNow={finisherCinema ? finisherLanded : false}
            preserveMusicLoop
            muteAudio={!loopSfx && !musicPlaying}
            onSkip={() => {
              stopFinisherCinema(true);
              if (isRunningRef.current) {
                scheduleLoopChainRef.current(520);
              }
            }}
            anchors={anchors}
            stageSize={stage}
            enabled
            reduced={false}
          />
          <ChiaroscuroFlash
            trigger={flashTrigger}
            enabled
            stageW={stage.w || 360}
            testID="fx-preview-chiaroscuro"
          />
        </Animated.View>
      </AnchorsProvider>

      {/* Live Tempo & Phase Bar directly under the stage so 1-2-3 tap -> 1× pop -> ease -> slow-mo -> banner delay stays above the fold */}
      {finisherPreview
        ? (() => {
            const c = finisherLiveCycle;
            const elapsed = c ? Math.max(0, finisherNowMs - c.startedAt) : 0;
            const total = c ? c.tapMs + c.leadMs + c.holdMs + c.releaseMs : 0;
            const inTaps = Boolean(c && c.tapMs > 0 && elapsed < c.tapMs);
            const postTap = c ? Math.max(0, elapsed - c.tapMs) : 0;
            const inLead = Boolean(c && c.isFinisherHit && !inTaps && postTap < c.leadMs);
            const inSlow = Boolean(c && c.isFinisherHit && !inTaps && !inLead && postTap < c.leadMs + c.holdMs);
            const slowElapsed = c && inSlow ? Math.max(0, postTap - c.leadMs) : 0;
            const inEase = Boolean(inSlow && c && c.easeMs > 0 && slowElapsed < c.easeMs);
            const bannerShown = Boolean(
              inSlow &&
                c &&
                c.bannerDelayMs !== FINISHER_BANNER_DELAY_OFF &&
                c.bannerDelayMs >= 0 &&
                c.bannerDelayMs < c.holdMs - 140 &&
                slowElapsed >= c.bannerDelayMs,
            );
            const bannerRemSec =
              inSlow &&
              c &&
              c.bannerDelayMs !== FINISHER_BANNER_DELAY_OFF &&
              c.bannerDelayMs >= 0 &&
              c.bannerDelayMs < c.holdMs - 140 &&
              slowElapsed < c.bannerDelayMs
                ? Math.max(0, (c.bannerDelayMs - slowElapsed) / 1000)
                : null;
            const inRelease = Boolean(c && c.isFinisherHit && !inTaps && !inLead && !inSlow && elapsed < total);
            const holdRemSec = c && inSlow ? Math.max(0, (c.leadMs + c.holdMs - postTap) / 1000) : 0;
            const pct = c && total > 0 ? Math.max(0.02, Math.min(1, elapsed / total)) : 0;

            const phaseLabel = !c
              ? `↺ Returning to ${formatPlaybackSpeedLabel(speed)} normal match…`
              : inTaps
                ? `👆 1-2-3 TAPPING (${Math.max(1, tappedSlots.length)}/3 · 1.0s)`
                : !c.isFinisherHit
                  ? `⚡ ${formatPlaybackSpeedLabel(speed)} NORMAL MATCH (A/B contrast — Finisher next)`
                  : inLead
                    ? `⚡ ${formatPlaybackSpeedLabel(speed)} MATCH POP! (Normal ${finisherNormalLeadMs}ms → slow-mo)`
                    : inEase
                      ? `🌊 EASING ${formatPlaybackSpeedLabel(speed)} → ${finisherBulletSpeed}× (${finisherEaseMs}ms)…`
                      : inSlow
                        ? bannerShown
                          ? `🏆 ${finisherBulletSpeed}× VICTORY SEAL · ${holdRemSec.toFixed(1)}s left`
                          : `🎬 ${finisherBulletSpeed}× SLOW-MO CHAOS · ${
                              bannerRemSec !== null
                                ? `Screen in ${bannerRemSec.toFixed(1)}s`
                                : `${holdRemSec.toFixed(1)}s left`
                            }${musicPlaying ? ' · Muffled' : ''}`
                        : inRelease
                          ? `✨ ${formatPlaybackSpeedLabel(speed)} RELEASE${musicPlaying ? ' · Music Blooming Back' : ''}`
                          : `↺ Returning to ${formatPlaybackSpeedLabel(speed)} normal match…`;

            return (
              <View style={st.finisherPhaseBox} testID="fx-preview-finisher-phase">
                <View style={st.finisherPhaseRow}>
                  <Text style={st.finisherPhaseText} numberOfLines={1}>
                    {phaseLabel}
                  </Text>
                  <Text style={st.finisherPhaseClock}>
                    {c && c.isFinisherHit
                      ? `${(elapsed / 1000).toFixed(1)}s / ${(total / 1000).toFixed(1)}s`
                      : `${formatFinisherSec(finisherHoldMs)}`}
                  </Text>
                </View>
                <View style={st.finisherTrack}>
                  <View
                    style={[
                      st.finisherTrackFill,
                      inTaps && st.finisherTrackTap,
                      inLead && st.finisherTrackLead,
                      inRelease && st.finisherTrackRelease,
                      { transform: [{ scaleX: Math.max(0.001, pct) }] },
                    ]}
                  />
                </View>
              </View>
            );
          })()
        : null}

      {/* Loop, Speed, Dopamine & Sound Controls Bar */}
      <View style={st.controlsBar}>
        <TouchableOpacity
          testID="fx-preview-loop-toggle"
          accessibilityRole="button"
          onPress={() => {
            if (typeof unlockAudio === 'function') unlockAudio();
            setLooping(v => !v);
          }}
          activeOpacity={0.8}
          style={[st.ctrlBtn, looping ? st.ctrlBtnActive : null]}
        >
          <Text style={[st.ctrlBtnText, looping ? st.ctrlBtnTextActive : null]}>
            {looping ? '⏸ Pause' : '▶ Loop'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="fx-preview-replay"
          accessibilityRole="button"
          onPress={() => {
            clearLoopTimer();
            const nextDelay = fireOnce({ fromUserGesture: true, forceFinisherHit: finisherPreview });
            if (isRunningRef.current) {
              scheduleLoopChainRef.current(nextDelay);
            }
          }}
          activeOpacity={0.8}
          style={st.ctrlBtn}
        >
          <Text style={st.ctrlBtnText}>↻ Replay</Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="fx-preview-sfx-toggle"
          accessibilityRole="button"
          onPress={() => {
            if (typeof unlockAudio === 'function') unlockAudio();
            onToggleLoopSfx();
          }}
          activeOpacity={0.8}
          style={[st.ctrlBtn, loopSfx ? st.ctrlBtnTeal : null]}
        >
          <Text style={[st.ctrlBtnText, loopSfx ? st.ctrlBtnTealText : null]}>
            {loopSfx ? '🔊 Loop SFX' : '🔇 SFX Off'}
          </Text>
        </TouchableOpacity>

        <View style={st.speedGroup} testID="fx-preview-speed-group">
          {FX_PREVIEW_SPEEDS.map(s => {
            const on = speed === s;
            return (
              <TouchableOpacity
                key={s}
                testID={`fx-preview-speed-${s}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => handleSpeedSelect(s)}
                activeOpacity={0.8}
                style={[st.speedPill, on && st.speedPillOn]}
              >
                <Text style={[st.speedText, on && st.speedTextOn]}>
                  {formatPlaybackSpeedLabel(s)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={st.damageGroup} testID="fx-preview-damage-group">
          <View style={st.damageMicroWrap}>
            <Text style={st.damageMicroLabel}>DMG</Text>
          </View>
          {FX_PREVIEW_DAMAGES.map(dmg => {
            const on = previewDamage === dmg;
            return (
              <TouchableOpacity
                key={dmg}
                testID={`fx-preview-dmg-${dmg}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => handleDamageSelect(dmg)}
                activeOpacity={0.8}
                style={[
                  st.damagePill,
                  on &&
                    (dmg >= 10000
                      ? st.damagePillCosmicOn
                      : dmg >= 1000
                        ? st.damagePillHighOn
                        : st.damagePillOn),
                ]}
              >
                <Text style={[st.damageText, on && st.damageTextOn]}>
                  {formatDamagePillLabel(dmg)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          testID="fx-preview-finisher-toggle"
          accessibilityRole="button"
          accessibilityState={{ selected: finisherPreview }}
          onPress={handleToggleFinisher}
          activeOpacity={0.8}
          style={[st.ctrlBtn, finisherPreview ? st.ctrlBtnFinisher : null]}
        >
          <Text style={[st.ctrlBtnText, finisherPreview ? st.ctrlBtnFinisherText : null]}>
            {finisherPreview ? `★ Finisher ${finisherMult}×` : `Finisher ${finisherMult}×`}
          </Text>
        </TouchableOpacity>

        {onOpenFinisherLab ? (
          <TouchableOpacity
            testID="fx-preview-finisher-lab-btn"
            accessibilityRole="button"
            onPress={onOpenFinisherLab}
            activeOpacity={0.8}
            style={[st.ctrlBtn, st.ctrlBtnFinisher]}
          >
            <Text style={[st.ctrlBtnText, st.ctrlBtnFinisherText]}>🎬 Finisher Lab →</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          testID="fx-preview-bounce-toggle"
          accessibilityRole="button"
          accessibilityState={{ selected: edgeBouncePref }}
          onPress={handleToggleEdgeBounce}
          activeOpacity={0.8}
          style={[st.ctrlBtn, edgeBouncePref ? st.ctrlBtnBounce : null]}
        >
          <Text style={[st.ctrlBtnText, edgeBouncePref ? st.ctrlBtnBounceText : null]}>
            {edgeBouncePref ? '⇄ Edge Bounce ON' : '⇄ Edge Bounce'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="fx-preview-dopamine-toggle"
          accessibilityRole="button"
          onPress={() => setDopaminePreview(v => !v)}
          activeOpacity={0.8}
          style={[st.ctrlBtn, dopaminePreview ? st.ctrlBtnDopamine : null]}
        >
          <Text style={[st.ctrlBtnText, dopaminePreview ? st.ctrlBtnDopamineText : null]}>
            {dopaminePreview ? 'Dopamine ON' : 'Classic'}
          </Text>
        </TouchableOpacity>

        {item.fxSpec.kind === 'weapon' ? (
          <TouchableOpacity
            testID="fx-preview-chain-toggle"
            accessibilityRole="button"
            onPress={() => setChainWithSet(v => !v)}
            activeOpacity={0.8}
            style={[st.ctrlBtn, chainWithSet ? st.ctrlBtnActive : null]}
          >
            <Text style={[st.ctrlBtnText, chainWithSet ? st.ctrlBtnTextActive : null]}>
              {chainWithSet ? 'Set + Weapon' : 'Solo'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Inline Finishing Blow Tuning Strip (opens automatically when Finisher mode is ON!) */}
      {finisherPreview ? (
        <View style={st.finisherDrawer} testID="fx-preview-finisher-drawer">
          <View style={st.finisherTuneRow}>
            <Text style={st.finisherTuneLabel}>Hold</Text>
            <View style={st.finisherStepper}>
              <TouchableOpacity
                testID="fx-preview-finisher-hold-minus"
                accessibilityRole="button"
                onPress={() => handlePreviewFinisherHoldChange(finisherHoldMs - 500)}
                style={st.finisherStepBtn}
              >
                <Text style={st.finisherStepBtnText}>−0.5s</Text>
              </TouchableOpacity>
              <Text style={st.finisherStepVal} testID="fx-preview-finisher-hold-value">
                {formatFinisherSec(finisherHoldMs)} ({formatFinisherDelta(finisherHoldMs)})
              </Text>
              <TouchableOpacity
                testID="fx-preview-finisher-hold-plus"
                accessibilityRole="button"
                onPress={() => handlePreviewFinisherHoldChange(finisherHoldMs + 500)}
                style={st.finisherStepBtn}
              >
                <Text style={st.finisherStepBtnText}>+0.5s</Text>
              </TouchableOpacity>
            </View>
            {PREVIEW_FINISHER_HOLD_PRESETS.map(preset => {
              const on = Math.abs(finisherHoldMs - preset.ms) < 50;
              return (
                <TouchableOpacity
                  key={preset.ms}
                  testID={`fx-preview-finisher-hold-${preset.ms}`}
                  onPress={() => handlePreviewFinisherHoldChange(preset.ms)}
                  style={[st.finisherMiniChip, on && st.finisherMiniChipOn]}
                >
                  <Text style={[st.finisherMiniText, on && st.finisherMiniTextOn]}>{preset.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={st.finisherTuneRow}>
            <Text style={st.finisherTuneLabel}>Slow-Mo</Text>
            {PREVIEW_FINISHER_SPEED_PRESETS.map(s => {
              const on = Math.abs(finisherBulletSpeed - s) < 0.005;
              return (
                <TouchableOpacity
                  key={s}
                  testID={`fx-preview-finisher-speed-${s}`}
                  onPress={() => handlePreviewFinisherSpeedChange(s)}
                  style={[st.finisherMiniChip, on && st.finisherMiniChipOn]}
                >
                  <Text style={[st.finisherMiniText, on && st.finisherMiniTextOn]}>{s}×</Text>
                </TouchableOpacity>
              );
            })}

            <Text style={[st.finisherTuneLabel, { marginLeft: 4 }]}>Weight</Text>
            {PREVIEW_FINISHER_MULT_PRESETS.map(m => {
              const on = finisherMult === m;
              return (
                <TouchableOpacity
                  key={m}
                  testID={`fx-preview-finisher-mult-${m}`}
                  onPress={() => handlePreviewFinisherMultChange(m)}
                  style={[st.finisherMiniChip, on && st.finisherMiniChipOn]}
                >
                  <Text style={[st.finisherMiniText, on && st.finisherMiniTextOn]}>{m}×</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={st.finisherTuneRow}>
            <Text style={st.finisherTuneLabel}>1× Normal</Text>
            {PREVIEW_FINISHER_NORMAL_LEAD_PRESETS.map(ms => {
              const on = Math.abs(finisherNormalLeadMs - ms) < 20;
              return (
                <TouchableOpacity
                  key={ms}
                  testID={`fx-preview-finisher-lead-${ms}`}
                  onPress={() => handlePreviewFinisherNormalLeadChange(ms)}
                  style={[st.finisherMiniChip, on && st.finisherMiniChipOn]}
                >
                  <Text style={[st.finisherMiniText, on && st.finisherMiniTextOn]}>{ms}ms</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={st.finisherTuneRow}>
            <Text style={st.finisherTuneLabel}>Slow Ease</Text>
            {PREVIEW_FINISHER_EASE_PRESETS.map(preset => {
              const on = Math.abs(finisherEaseMs - preset.ms) < 20;
              return (
                <TouchableOpacity
                  key={preset.ms}
                  testID={`fx-preview-finisher-ease-${preset.ms}`}
                  onPress={() => handlePreviewFinisherEaseChange(preset.ms)}
                  style={[st.finisherMiniChip, on && st.finisherMiniChipOn]}
                >
                  <Text style={[st.finisherMiniText, on && st.finisherMiniTextOn]}>{preset.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={st.finisherTuneRow}>
            <Text style={st.finisherTuneLabel}>Screen Delay</Text>
            {PREVIEW_FINISHER_BANNER_DELAY_PRESETS.map(preset => {
              const on =
                preset.ms === FINISHER_BANNER_DELAY_OFF
                  ? finisherBannerDelayMs === FINISHER_BANNER_DELAY_OFF
                  : Math.abs(finisherBannerDelayMs - preset.ms) < 50;
              return (
                <TouchableOpacity
                  key={preset.ms}
                  testID={`fx-preview-finisher-banner-${preset.ms === FINISHER_BANNER_DELAY_OFF ? 'off' : preset.ms}`}
                  onPress={() => handlePreviewFinisherBannerDelayChange(preset.ms)}
                  style={[st.finisherMiniChip, on && st.finisherMiniChipOn]}
                >
                  <Text style={[st.finisherMiniText, on && st.finisherMiniTextOn]}>{preset.label}</Text>
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity
              testID="fx-preview-finisher-loop-mode"
              accessibilityRole="button"
              onPress={handleToggleFinisherLoopMode}
              style={[st.finisherMiniChip, finisherLoopMode === 'ab' && st.finisherMiniChipOn]}
            >
              <Text style={[st.finisherMiniText, finisherLoopMode === 'ab' && st.finisherMiniTextOn]}>
                {finisherLoopMode === 'ab' ? 'Loop: Normal ↔ Finisher' : 'Loop: Every Hit (1×→Slow)'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* Sound FX Layers Added by This Weapon / Event (Audition & Loop Picker) */}
      <View style={st.sfxBox} testID="fx-preview-sfx-panel">
        <View style={st.sfxHead}>
          <View style={st.recipeHeadLeft}>
            <Icon name="delapouite/sound-on" size={14} color="#0F766E" noShadow />
            <Text style={st.sfxTitle} numberOfLines={1}>
              {item.fxSpec.kind === 'weapon' ? 'SOUNDS THIS WEAPON ADDS' : 'SOUND FX LAYER'}
            </Text>
          </View>
          {item.fxSpec.kind === 'weapon' && onToggleWeaponInBand ? (
            <TouchableOpacity
              testID="fx-preview-in-band-toggle"
              accessibilityRole="button"
              onPress={() => {
                if (typeof unlockAudio === 'function') unlockAudio();
                onToggleWeaponInBand();
              }}
              style={[st.inBandBtn, weaponInBand && st.inBandBtnOn]}
            >
              <Text style={[st.inBandText, weaponInBand && st.inBandTextOn]}>
                {weaponInBand ? (musicPlaying ? '♪ In Live Band' : '♪ Queued in Band') : '+ Riff in Band'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {item.fxSpec.kind === 'weapon' ? (
          <View style={st.sfxChipRow}>
            <TouchableOpacity
              testID="fx-sfx-mode-full_proc"
              onPress={() => handleAuditionSelect('full_proc')}
              style={[st.sfxChip, sfxMode === 'full_proc' && st.sfxChipOn]}
            >
              <Text style={[st.sfxChipText, sfxMode === 'full_proc' && st.sfxChipTextOn]}>
                ▶ Full Proc{audio.eventCue ? ` (${audio.eventCue})` : ''}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="fx-sfx-mode-sting"
              onPress={() => handleAuditionSelect('sting')}
              style={[st.sfxChip, sfxMode === 'sting' && st.sfxChipOn]}
            >
              <Text style={[st.sfxChipText, sfxMode === 'sting' && st.sfxChipTextOn]}>
                ▶ Sting
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="fx-sfx-mode-riff"
              onPress={() => handleAuditionSelect('riff')}
              style={[st.sfxChip, sfxMode === 'riff' && st.sfxChipOn]}
            >
              <Text style={[st.sfxChipText, sfxMode === 'riff' && st.sfxChipTextOn]}>
                ▶ 1-Bar Riff{audio.drum ? ` + ${audio.drum}` : ''}
              </Text>
            </TouchableOpacity>
            {evos.map((evo, idx) => {
              const modeKey = (`evo_${idx}`) as SfxAuditionMode;
              const on = sfxMode === modeKey;
              return (
                <TouchableOpacity
                  key={evo.id}
                  testID={`fx-sfx-mode-${modeKey}`}
                  onPress={() => handleAuditionSelect(modeKey)}
                  style={[st.sfxChip, st.sfxChipEvo, on && st.sfxChipEvoOn]}
                >
                  <Text
                    style={[st.sfxChipText, st.sfxChipEvoText, on && st.sfxChipEvoTextOn]}
                    numberOfLines={1}
                  >
                    ▶ Evo {evo.slotLabel}: {evo.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={st.sfxChipRow}>
            <TouchableOpacity
              testID="fx-sfx-mode-full_proc"
              onPress={() => handleAuditionSelect('full_proc')}
              style={[st.sfxChip, st.sfxChipOn]}
            >
              <Text style={[st.sfxChipText, st.sfxChipTextOn]}>
                ▶ Play Event Sound ({audio.eventCue ?? item.fxSpec.eventType})
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={st.sfxWhy} numberOfLines={2}>
          {audio.instLabel ? `${audio.instLabel} (Oct ${audio.octave ?? 4})` : ''}
          {audio.synthwaveRole ? ` · ${audio.synthwaveRole}` : ''}
          {audio.drum ? ` · Drum: ${audio.drum}${audio.drum2 ? `+${audio.drum2}` : ''}` : ''}
          {audio.instLabel ? ' — ' : ''}
          {audio.why}
        </Text>
        {songAdaptation ? (
          <Text style={st.songAdaptLine} numberOfLines={1} testID="fx-preview-song-adaptation">
            {songAdaptation}
          </Text>
        ) : null}
      </View>

      {/* Visual FX Recipe Identity Strip (exact ingredients stored in DB snapshot) */}
      <View style={st.recipeBox} testID="fx-preview-recipe">
        <View style={st.recipeHead}>
          <View style={st.recipeHeadLeft}>
            <Icon name={item.icon} size={15} color={INK} noShadow />
            <Text style={st.recipeCategory} numberOfLines={1}>
              {item.fxSpec.category}
            </Text>
          </View>
          <View style={st.swatches}>
            {[profile.primaryColor, profile.secondaryColor, profile.coreColor, profile.inkColor].map(
              (hex, idx) => (
                <View key={`${hex}-${idx}`} style={[st.swatch, { backgroundColor: hex }]} />
              ),
            )}
          </View>
        </View>
        <View style={st.recipePills}>
          <View style={st.recipePill}>
            <Text style={st.recipePillLabel}>Break:</Text>
            <Text style={st.recipePillVal}>{profile.destruction}</Text>
          </View>
          <View style={st.recipePill}>
            <Text style={st.recipePillLabel}>Sig:</Text>
            <Text style={st.recipePillVal}>{profile.signature}</Text>
          </View>
          <View style={st.recipePill}>
            <Text style={st.recipePillLabel}>Tether:</Text>
            <Text style={st.recipePillVal}>{profile.tether}</Text>
          </View>
          <View style={st.recipePill}>
            <Text style={st.recipePillLabel}>Particles:</Text>
            <Text style={st.recipePillVal}>
              {p.count}× {particleLabel} ({p.pattern} · {p.ttlMs}ms)
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  outerCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderColor: INK,
    overflow: 'hidden',
  },
  stageBox: {
    width: '100%',
    backgroundColor: '#E8F3E4',
    overflow: 'hidden',
  },
  hud: {
    backgroundColor: COLORS.canvasWhite,
    borderBottomWidth: 2,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 4,
  },
  hudRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hudTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  stageTitle: {
    flex: 1,
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  loopPill: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  loopPillLive: {
    backgroundColor: '#CCFBF1',
    borderColor: COLORS.tealSurface,
  },
  loopPillPaused: {
    backgroundColor: '#FEF3C7',
    borderColor: '#B45309',
  },
  loopPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  loopPillTextLive: {
    color: '#0F766E',
  },
  loopPillTextPaused: {
    color: '#92400E',
  },
  hpTrack: {
    height: 9,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: '#F1E9E0',
    overflow: 'hidden',
  },
  hpFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: COLORS.impactRed,
    transformOrigin: 'left center',
  },
  miniStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  miniChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  miniChipHeld: {
    backgroundColor: '#D4F4EE',
    borderColor: COLORS.logicTeal,
  },
  miniChipText: {
    fontSize: 10,
    fontWeight: '800',
    color: INK,
  },
  foePortrait: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.canvasWhite,
  },
  board: {
    paddingVertical: 5,
    paddingHorizontal: 46,
    gap: 4,
    width: '100%',
    maxWidth: 350,
    alignSelf: 'center',
  },
  cardRow: {
    flexDirection: 'row',
    gap: 4,
  },
  slot: {
    flex: 1,
    aspectRatio: 1.38,
    position: 'relative',
  },
  tapOrderBadge: {
    position: 'absolute',
    top: -4,
    left: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#161412',
    borderWidth: 1.5,
    borderColor: '#FFE84D',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 35,
  },
  tapOrderText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFE84D',
    fontVariant: ['tabular-nums'],
  },
  controlsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: COLORS.ivoryCard,
    borderTopWidth: 2,
    borderBottomWidth: 1.5,
    borderColor: INK,
  },
  ctrlBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  ctrlBtnActive: {
    backgroundColor: COLORS.actionYellow,
  },
  ctrlBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  ctrlBtnTextActive: {
    color: COLORS.deepOnyx,
  },
  ctrlBtnTeal: {
    backgroundColor: '#CCFBF1',
    borderColor: COLORS.tealSurface,
  },
  ctrlBtnTealText: {
    color: '#0F766E',
  },
  ctrlBtnDopamine: {
    backgroundColor: '#F5F3FF',
    borderColor: '#6D28D9',
  },
  ctrlBtnDopamineText: {
    color: '#5B21B6',
  },
  ctrlBtnFinisher: {
    backgroundColor: '#FEF3C7',
    borderColor: '#B45309',
  },
  ctrlBtnFinisherText: {
    color: '#92400E',
  },
  ctrlBtnBounce: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0369A1',
  },
  ctrlBtnBounceText: {
    color: '#075985',
  },
  finisherDrawer: {
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 6,
  },
  finisherPhaseBox: {
    backgroundColor: '#1C1917',
    borderBottomWidth: 1.5,
    borderColor: '#78350F',
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 4,
  },
  finisherPhaseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  finisherPhaseText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#FDE68A',
    flex: 1,
  },
  finisherPhaseClock: {
    fontSize: 10,
    fontWeight: '800',
    color: '#E7E5E4',
    fontVariant: ['tabular-nums'],
  },
  finisherTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#44403C',
    overflow: 'hidden',
  },
  finisherTrackFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#F5B800',
    transformOrigin: 'left center',
  },
  finisherTrackTap: {
    backgroundColor: '#38BDF8',
  },
  finisherTrackLead: {
    backgroundColor: '#FB923C',
  },
  finisherTrackRelease: {
    backgroundColor: '#2DD4BF',
  },
  finisherTuneRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  finisherTuneLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: '#92400E',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginRight: 2,
  },
  finisherStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#92400E',
    borderRadius: 7,
    overflow: 'hidden',
    backgroundColor: COLORS.canvasWhite,
  },
  finisherStepBtn: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: '#FEF3C7',
  },
  finisherStepBtnText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#92400E',
  },
  finisherStepVal: {
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
    paddingHorizontal: 6,
    fontVariant: ['tabular-nums'],
  },
  finisherMiniChip: {
    paddingHorizontal: 6.5,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#B45309',
    backgroundColor: COLORS.canvasWhite,
  },
  finisherMiniChipOn: {
    backgroundColor: '#92400E',
    borderColor: '#78350F',
  },
  finisherMiniText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#92400E',
  },
  finisherMiniTextOn: {
    color: COLORS.canvasWhite,
  },
  speedGroup: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
    backgroundColor: COLORS.canvasWhite,
  },
  speedPill: {
    paddingHorizontal: 5.5,
    paddingVertical: 4.5,
  },
  speedPillOn: {
    backgroundColor: COLORS.deepOnyx,
  },
  speedText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: INK,
  },
  speedTextOn: {
    color: COLORS.canvasWhite,
  },
  damageGroup: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
    backgroundColor: COLORS.canvasWhite,
  },
  damageMicroWrap: {
    justifyContent: 'center',
    paddingHorizontal: 5,
    backgroundColor: '#F3ECE4',
    borderRightWidth: 1,
    borderColor: '#D6CEC4',
  },
  damageMicroLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#6E6257',
  },
  damagePill: {
    paddingHorizontal: 6,
    paddingVertical: 4.5,
  },
  damagePillOn: {
    backgroundColor: '#C2410C',
  },
  damagePillHighOn: {
    backgroundColor: '#7C3AED',
  },
  damagePillCosmicOn: {
    backgroundColor: '#BE123C',
  },
  damageText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  damageTextOn: {
    color: COLORS.canvasWhite,
  },
  sfxBox: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 5,
    backgroundColor: '#F4FBF9',
    borderBottomWidth: 1.5,
    borderColor: '#CBEAE3',
  },
  sfxHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  sfxTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#0F766E',
    flexShrink: 1,
  },
  inBandBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    backgroundColor: COLORS.canvasWhite,
  },
  inBandBtnOn: {
    backgroundColor: COLORS.tealSurface,
    borderColor: '#065F46',
  },
  inBandText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#0F766E',
  },
  inBandTextOn: {
    color: COLORS.canvasWhite,
  },
  sfxChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  sfxChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#99D5CA',
    backgroundColor: COLORS.canvasWhite,
    maxWidth: '100%',
  },
  sfxChipOn: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0F766E',
  },
  sfxChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#115E59',
    flexShrink: 1,
  },
  sfxChipTextOn: {
    color: '#064E3B',
  },
  sfxChipEvo: {
    borderColor: '#D8B4FE',
    backgroundColor: '#FAF5FF',
  },
  sfxChipEvoOn: {
    backgroundColor: '#EDE9FE',
    borderColor: '#6D28D9',
  },
  sfxChipEvoText: {
    color: '#6D28D9',
  },
  sfxChipEvoTextOn: {
    color: '#4C1D95',
  },
  sfxWhy: {
    fontSize: 11.5,
    lineHeight: 15.5,
    color: '#3F4B47',
    fontWeight: '600',
  },
  songAdaptLine: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#0F766E',
    flexShrink: 1,
  },
  recipeBox: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 5,
    backgroundColor: COLORS.canvasWhite,
  },
  recipeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recipeHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  recipeCategory: {
    fontSize: 11.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  swatches: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  swatch: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 1.5,
    borderColor: INK,
  },
  recipePills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  recipePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1,
    borderColor: '#D6CEC4',
  },
  recipePillLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6E6257',
  },
  recipePillVal: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.deepOnyx,
  },
});
