/**
 * Effects studio (/dev/fx): watch everything the fight can show.
 *
 * A live stand-in fight screen (fighter on the left, foe on the right, HUD
 * chips, weapon belt with 5-state evolution HUD, twelve cards, live HP drop,
 * creature reactions, combat shake, chiaroscuro flash, and single-weapon
 * evolution cut-in / banner) wired through the exact `onLand` + `fxClock.slow`
 * pipeline used in live fights.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { band } from '@/audio';
import { NO_ALERTS } from '@/audio/director';
import Card from '@/components/Card';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useAppActive } from '@/hooks/useAppActive';
import { useCombatShake } from '@/hooks/useCombatShake';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Card as CardType } from '@/types';
import { COLORS } from '@/utils/colors';
import { EASE, MS } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import {
  DopamineMaxStorage,
  EdgeBounceStorage,
  FINISHER_BANNER_DELAY_OFF,
  FINISHER_SLOWMO_BASE_HOLD_MS,
  FINISHER_SLOWMO_HOLD_MAX_MS,
  FINISHER_SLOWMO_HOLD_MIN_MS,
  FinisherBannerDelayMsStorage,
  FinisherBulletSpeedStorage,
  FinisherDamageMultStorage,
  FinisherNormalLeadMsStorage,
  FinisherSlowMoEaseMsStorage,
  FinisherSlowMoHoldMsStorage,
  resetFinisherTuningDefaults,
  resolveDefeatBulletTimeMs,
  ScreenFlashStorage,
  ScreenShakeStorage,
  useDopamineMaxEnabled,
  useEdgeBounceEnabled,
  useFinisherBannerDelayMs,
  useFinisherBulletSpeed,
  useFinisherDamageMult,
  useFinisherNormalLeadMs,
  useFinisherSlowMoEaseMs,
  useFinisherSlowMoHoldMs,
  useScreenFlashEnabled,
  useScreenShakeEnabled,
} from '@/utils/fxSettingsStorage';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import {
  WEAPON_EVOLUTIONS,
  defaultEvolutionForWeapon,
  evolutionConditionShort,
  evolutionConditionText,
  evolutionShortVerb,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { PASSIVES } from '@/adventure/data/passives';
import { ChiaroscuroFlash, EvolutionBanner, type EvolutionBannerEntry } from '@/adventure/components/RunFx';
import DefeatFreezeOverlay, { type FatalSourceInfo } from '@/adventure/components/DefeatFreezeOverlay';
import type { RunEvent, RunEventType, SetIgnition, WeaponEvolutionDef } from '@/adventure/types';
import type { EvolutionLiveStateVM } from '@/adventure/ui/evolutionViewModel';
import {
  Anchor,
  AnchorsProvider,
  EVENT_FX,
  EvolutionCutIn,
  FxStage,
  GearBelt,
  KillCamOverlay,
  SLOWMO_RELEASE_MS,
  fxClock,
  scriptFor,
  setBulletTime,
  useAnchors,
  useFightFx,
} from '@/adventure/fx';
import { SLOWMO_BOSS_EXTRA_HOLD_MS } from '@/adventure/fx/KillCamOverlay';
import type { EvolutionCutInEntry } from '@/adventure/fx/EvolutionCutIn';
import { combatShakeKindOf, hitKindOf } from '@/adventure/fx/catalog';
import type { Beat } from '@/adventure/fx/types';

const INK = COLORS.slateCharcoal;
const WEAPON_IDS = ['blast-powder', 'prismatic-ray', 'chaos-shard', 'flint-spark', 'mending-charm', 'fortunes-favor'];
const SPEEDS = [1, 4, 10];
const STUDIO_MAX_HP = 180;

type BeltEvoPreview = 'idle' | 'progress' | 'almost' | 'active' | 'cooldown';
const BELT_EVO_MODES: readonly [BeltEvoPreview, string][] = [
  ['idle', 'Idle'],
  ['progress', 'Progress 2/3'],
  ['almost', 'Almost-Ready'],
  ['active', 'Evolved 18s'],
  ['cooldown', 'Cooldown 3s'],
];

const SHAPES = ['diamond', 'oval', 'squiggle'] as const;
const CARD_COLORS = ['red', 'green', 'purple'] as const;
const SHADINGS = ['solid', 'striped', 'open'] as const;
const BOARD: CardType[] = Array.from({ length: 12 }, (_, i) => ({
  id: `studio-${i}`,
  shape: SHAPES[i % 3],
  color: CARD_COLORS[Math.floor(i / 3) % 3],
  number: ((i % 3) + 1) as CardType['number'],
  shading: SHADINGS[(i + Math.floor(i / 3)) % 3],
  selected: false,
}));

/** Which cards a sample of each event plays on, and the rule that "caused" it (so its weapon jumps on the belt) */
const SAMPLE: Partial<Record<RunEventType, Partial<RunEvent>>> = {
  hit: { amount: 14, slots: [0, 4, 8] },
  rainbow: { amount: 28, slots: [0, 4, 8] },
  surge_hit: { amount: 58, slots: [0, 4, 8] },
  surge_warn: { amount: 3 },
  surge_start: { amount: 1.8 },
  blast: { amount: 18, text: '4', slots: [1, 3, 4, 7], source: 'w0:blast-powder#0' },
  laser: { amount: 12, text: '3', slots: [3, 4, 5], source: 'w1:prismatic-ray#0' },
  ricochet: { amount: 9, text: '3', slots: [1, 6, 11], source: 'w2:chaos-shard#0' },
  link_burst: { text: '2', slots: [2, 9] },
  echo: { text: '3', slots: [2, 5, 10] },
  fire: { amount: 2, slots: [5, 9] },
  pinata: { amount: 12, slots: [7] },
  pinata_break: { amount: 26, slots: [7] },
  grow: { amount: 1, slots: [11] },
  link: { amount: 1, slots: [0, 10] },
  holo_spawn: { slots: [4] },
  marked: { slots: [2, 6] },
  fetch: { amount: 2, slots: [2, 6] },
  tidal_counter: { amount: 8 },
  evo_progress: { amount: 0.66, text: '2/3', source: 'weapon:blast-powder' },
  evo_almost: { text: '1 LEFT!', source: 'weapon:blast-powder' },
  evo_charge: { amount: 1, source: 'w0:blast-powder#0' },
  evolution_start: { slots: [4], source: 'weapon:blast-powder' },
  trap_placed: { text: 'snare', slots: [6] },
  trap_defused: { amount: 8, text: 'bomb', slots: [6] },
  trap_sprung: { amount: 1, text: 'bomb', slots: [6] },
  dud: { slots: [1] },
  face_down: { slots: [10] },
  card_revealed: { amount: 1, slots: [10], cards: [{ ...BOARD[10], isFaceDown: true }] },
  bomb: { slots: [8] },
  countdown: { slots: [8] },
  attr_shift: { slots: [3, 4] },
  card_removed: { slots: [11] },
  heal: { amount: 1, source: 'w4:mending-charm#0' },
  coins: { amount: 5 },
  time_gain: { amount: 3 },
  hint: { amount: 1 },
  hurt: { amount: 1 },
  regen: { amount: 4 },
  wave: { amount: 2 },
  combo: { amount: 4 },
  hot_streak_hit: { amount: 1.35 },
  grudge: { amount: 2 },
  grudge_release: { amount: 6 },
  patience: { amount: 3 },
  rule: { amount: 4, text: 'Mirror!' },
  charged: { amount: 1.4 },
  empowered: { amount: 1 },
  simplified: { text: 'color' },
  purity: { amount: 2 },
  purity_max: { amount: 3 },
  overkill: { amount: 9 },
  evolution_end: { text: 'Cluster Charge', source: 'weapon:blast-powder' },
  parry: { amount: 1.25, slots: [0, 4, 8] },
  perfect_parry: { amount: 1.35, slots: [0, 4, 8] },
  foe_strike: { text: 'Strike' },
};

/** Events that throw or remove cards show the card that was there */
const REMOVES: ReadonlySet<RunEventType> = new Set([
  'hit',
  'rainbow',
  'surge_hit',
  'blast',
  'laser',
  'ricochet',
  'link_burst',
  'pinata_break',
  'trap_sprung',
]);

let nextId = 1;
const sampleEvent = (type: RunEventType, overrides?: Partial<RunEvent>): RunEvent => {
  const s = { ...(SAMPLE[type] ?? {}), ...(overrides ?? {}) };
  return {
    id: nextId++,
    type,
    ...s,
    ...(s.slots && REMOVES.has(type) && !s.cards ? { cards: s.slots.map(i => BOARD[i]) } : {}),
  };
};

const CASCADE: RunEventType[] = ['hit', 'blast', 'coins', 'laser', 'heal', 'ricochet', 'evo_almost', 'time_gain'];

/** Showcase chips highlighting all 16 distinct Dopamine Max card destruction choreographies. */
const DOPAMINE_SHOWCASE_WEAPONS: readonly { id: string; label: string; eventType: RunEventType; slots: number[]; amount: number }[] = [
  { id: 'glass-sword', label: 'Glass Sword (Slice)', eventType: 'hit', slots: [1, 4, 7], amount: 26 },
  { id: 'prismatic-ray', label: 'Prismatic Ray (Prism)', eventType: 'laser', slots: [3, 4, 5], amount: 18 },
  { id: 'blast-powder', label: 'Blast Powder (Shatter)', eventType: 'blast', slots: [1, 3, 4, 7], amount: 24 },
  { id: 'chaos-shard', label: 'Chaos Shard (Ricochet)', eventType: 'ricochet', slots: [0, 5, 10], amount: 16 },
  { id: 'flint-spark', label: 'Flint Spark (Inferno)', eventType: 'fire', slots: [4, 5, 7, 8], amount: 14 },
  { id: 'pinata', label: 'Piñata (Confetti)', eventType: 'pinata_break', slots: [4, 7], amount: 32 },
  { id: 'ice-block', label: 'Ice Block (Frost)', eventType: 'blast', slots: [2, 5, 8], amount: 42 },
  { id: 'magnet', label: 'Magnet (Collapse)', eventType: 'hit', slots: [3, 4, 5], amount: 20 },
  { id: 'fortunes-favor', label: "Fortune's Favor (Mint)", eventType: 'coins', slots: [0, 4, 8], amount: 12 },
  { id: 'time-drop', label: 'Time Drop (Chrono)', eventType: 'time_gain', slots: [1, 4, 7], amount: 10 },
  { id: 'connector', label: 'Link Stone (Chain)', eventType: 'link_burst', slots: [0, 4, 8], amount: 18 },
  { id: 'war-drum', label: 'War Drum (Bass)', eventType: 'empowered', slots: [3, 4, 5], amount: 16 },
  { id: 'mirror-shard', label: 'Mirror Shard (Mirror)', eventType: 'hit', slots: [1, 4], amount: 22 },
  { id: 'devils-bargain', label: "Devil's Bargain (Abyss)", eventType: 'hit', slots: [6, 7, 8], amount: 28 },
  { id: 'echo-stone', label: 'Echo Stone (Echo)', eventType: 'echo', slots: [2, 4, 6], amount: 20 },
  { id: 'thorn-bush', label: 'Thorn Bush (Bloom)', eventType: 'blast', slots: [3, 6, 9], amount: 24 },
];

const Chip: React.FC<{ label: string; on?: boolean; onPress: () => void; testID?: string }> = ({ label, on, onPress, testID }) => (
  <TouchableOpacity testID={testID} onPress={onPress} style={[st.chip, on && st.chipOn]} activeOpacity={0.7}>
    <Text style={[st.chipText, on && st.chipTextOn]}>{label}</Text>
  </TouchableOpacity>
);

const previewEvoState = (evo: WeaponEvolutionDef, mode: BeltEvoPreview): EvolutionLiveStateVM => {
  const durationMs = evo.durationMs;
  const phase = mode === 'active' ? 'active' : mode === 'cooldown' ? 'cooldown' : 'charging';
  return {
    weaponId: evo.weaponId,
    evolutionId: evo.id,
    evolutionName: evo.name,
    icon: evo.icon,
    accent: evo.accent,
    phase,
    conditionShort: evolutionConditionShort(evo),
    conditionFull: evolutionConditionText(evo),
    effectText: evolutionShortVerb(evo),
    progress: mode === 'progress' ? 2 : mode === 'almost' ? 2 : 0,
    target: 3,
    almostReady: mode === 'almost',
    activeRemainingMs: mode === 'active' ? durationMs : 0,
    activeDurationMs: durationMs,
    cooldownRemainingMs: mode === 'cooldown' ? 3000 : 0,
    triggersThisFight: mode === 'active' || mode === 'cooldown' ? 1 : 0,
  };
};

const FINISHER_HOLD_PRESETS: readonly { ms: number; label: string }[] = [
  { ms: 1280, label: '1.28s (Base)' },
  { ms: 1800, label: '1.80s (Default)' },
  { ms: 2300, label: '2.30s' },
  { ms: 3300, label: '3.30s' },
  { ms: 4280, label: '4.28s (+3s)' },
  { ms: 6280, label: '6.28s' },
];
const FINISHER_SPEED_PRESETS = [0.05, 0.1, 0.15, 0.25, 0.5] as const;
const FINISHER_MULT_PRESETS = [1, 2, 3, 5, 10] as const;
const FINISHER_LEAD_PRESETS = [80, 160, 260, 400, 600] as const;
const FINISHER_EASE_PRESETS: readonly { ms: number; label: string }[] = [
  { ms: 0, label: '0ms (Snap)' },
  { ms: 150, label: '150ms' },
  { ms: 220, label: '220ms' },
  { ms: 380, label: '380ms' },
  { ms: 600, label: '600ms' },
];
const FINISHER_BANNER_PRESETS: readonly { ms: number; label: string }[] = [
  { ms: 1000, label: '1.0s' },
  { ms: 1800, label: '1.8s (Default)' },
  { ms: 2300, label: '2.3s' },
  { ms: 3200, label: '3.2s' },
  { ms: 4000, label: '4.0s' },
  { ms: FINISHER_BANNER_DELAY_OFF, label: 'Off (No Banner)' },
];
type FinisherDmgTier = 'default' | 300 | 1000 | 10000;
const FINISHER_DMG_PRESETS: readonly { value: FinisherDmgTier; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 300, label: '300' },
  { value: 1000, label: '1K' },
  { value: 10000, label: '10K' },
];

const formatHoldSeconds = (ms: number): string => `${(ms / 1000).toFixed(2)}s`;
const formatDeltaSeconds = (ms: number): string => {
  const diffSec = (ms - FINISHER_SLOWMO_BASE_HOLD_MS) / 1000;
  if (Math.abs(diffSec) < 0.05) return 'base';
  return `${diffSec > 0 ? '+' : ''}${diffSec.toFixed(1)}s`;
};

export default function FxStudio() {
  const params = useLocalSearchParams<{ focus?: string }>();
  const isFinisherFocus = params.focus === 'finisher';
  const appActive = useAppActive();
  const osReduced = useReducedMotion();
  const anchors = useAnchors();
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [speed, setSpeed] = useState(1);
  const [reduced, setReduced] = useState(false);
  const effectiveReduced = reduced || osReduced;
  const [hp, setHp] = useState(STUDIO_MAX_HP);
  const [flashTrigger, setFlashTrigger] = useState(0);
  const [beltEvoMode, setBeltEvoMode] = useState<BeltEvoPreview>('progress');
  const [showAll60Weapons, setShowAll60Weapons] = useState(false);
  const [tarantinoMusicOn, setTarantinoMusicOn] = useState(false);
  const [tarantinoWin, setTarantinoWin] = useState<{ id: number; boss: boolean } | null>(null);
  const [tarantinoWinLanded, setTarantinoWinLanded] = useState(false);
  const [tarantinoLoss, setTarantinoLoss] = useState<FatalSourceInfo | null>(null);
  const [finisherDmgTier, setFinisherDmgTier] = useState<FinisherDmgTier>('default');
  const [finisherAutoReplay, setFinisherAutoReplay] = useState<boolean>(true);
  const [lastFinisherKind, setLastFinisherKind] = useState<'win' | 'boss' | 'loss' | null>(null);
  const [finisherLive, setFinisherLive] = useState<{
    kind: 'win' | 'boss' | 'loss';
    startedAt: number;
    leadMs: number;
    holdMs: number;
    releaseMs: number;
  } | null>(null);
  const [finisherNowMs, setFinisherNowMs] = useState<number>(0);
  const tarantinoTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const tarantinoZoom = useSharedValue(1);
  const tarantinoPanY = useSharedValue(0);
  const tarantinoTilt = useSharedValue(0);
  const dopaminePref = useDopamineMaxEnabled();
  const edgeBouncePref = useEdgeBounceEnabled();
  const finisherHoldMs = useFinisherSlowMoHoldMs();
  const finisherBulletSpeed = useFinisherBulletSpeed();
  const finisherDamageMult = useFinisherDamageMult();
  const finisherLeadMs = useFinisherNormalLeadMs();
  const finisherEaseMs = useFinisherSlowMoEaseMs();
  const finisherBannerDelayMs = useFinisherBannerDelayMs();
  const defeatHoldMs = resolveDefeatBulletTimeMs(finisherHoldMs);
  const shakePref = useScreenShakeEnabled();
  const flashPref = useScreenFlashEnabled();

  const { shakeValues, triggerCombatShake } = useCombatShake({
    enabled: !effectiveReduced,
    reduced: effectiveReduced,
    stageW: stage.w || 375,
  });

  const stageCameraStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeValues.translateX.value },
      { translateY: shakeValues.translateY.value + tarantinoPanY.value },
      { rotate: `${shakeValues.rotateDeg.value + tarantinoTilt.value}deg` },
      { scale: tarantinoZoom.value },
    ],
  }));

  const enemyConductor = useEnemyConductor({
    enemyName: 'Sparring Dummy',
    hp,
    maxHp: STUDIO_MAX_HP,
  });

  const fighterConductor = useFighterConductor({
    health: 3,
    maxHealth: 4,
  });

  const clearTarantinoTimers = useCallback(() => {
    tarantinoTimersRef.current.forEach(clearTimeout);
    tarantinoTimersRef.current = [];
  }, []);

  const resetTarantinoCamera = useCallback(() => {
    cancelAnimation(tarantinoZoom);
    cancelAnimation(tarantinoPanY);
    cancelAnimation(tarantinoTilt);
    tarantinoZoom.value = 1;
    tarantinoPanY.value = 0;
    tarantinoTilt.value = 0;
  }, [tarantinoZoom, tarantinoPanY, tarantinoTilt]);

  useEffect(() => () => {
    fxClock.slow = 1;
    setBulletTime(false);
    clearTarantinoTimers();
    resetTarantinoCamera();
    band.unmuffleMusic(0.12, 0.96);
  }, [clearTarantinoTimers, resetTarantinoCamera]);

  // Live countdown ticker ONLY while a finishing blow is actively playing in the lab (0% idle CPU at rest)
  useEffect(() => {
    if (!appActive || !finisherLive) return;
    setFinisherNowMs(Date.now());
    const stopTrack = registerInterval('FxStudio.finisherCountdown');
    const iv = setInterval(() => {
      setFinisherNowMs(Date.now());
    }, 100);
    return () => {
      clearInterval(iv);
      stopTrack();
    };
  }, [appActive, finisherLive]);

  const handleLand = useCallback(
    (beat: Beat) => {
      if (beat.damage > 0) {
        setHp(cur => {
          const next = cur - beat.damage;
          return next <= 0 ? STUDIO_MAX_HP : next;
        });
      }
      if (!beat.quiet) {
        const shakeKind = combatShakeKindOf(beat.event.type, beat.tier);
        if (shakeKind) triggerCombatShake(shakeKind, stage.w || 375);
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
        } else if (foeAct === 'attack') enemyConductor.triggerReaction('attack');
        else if (foeAct === 'gloat') enemyConductor.triggerReaction('taunt');
        else if (foeAct === 'regen') enemyConductor.triggerReaction('regen');
        else if (foeAct === 'entrance') enemyConductor.triggerReaction('entrance');

        const fAct = beat.row.fighter;
        if (fAct === 'pain') fighterConductor.triggerMistake();
        else if (fAct === 'heal') fighterConductor.triggerMatch({ didHeal: true });
        else if (fAct === 'powerup') fighterConductor.triggerPowerup();
        else if (fAct === 'ecstatic') fighterConductor.triggerMatch({ isMegaMatch: true });
      }
    },
    [triggerCombatShake, stage.w, enemyConductor, fighterConductor]
  );

  const fx = useFightFx({ anchors, reduced: effectiveReduced, onLand: handleLand });
  const weapons = useMemo(() => WEAPON_IDS.map(id => getArmoryWeapon(id)).filter((w): w is NonNullable<typeof w> => !!w), []);
  const studioEvos = useMemo<WeaponEvolutionDef[]>(() => {
    const first = defaultEvolutionForWeapon('blast-powder') ?? WEAPON_EVOLUTIONS[0];
    const second = defaultEvolutionForWeapon('prismatic-ray') ?? WEAPON_EVOLUTIONS[1];
    return [first, second].filter((e): e is WeaponEvolutionDef => Boolean(e));
  }, []);

  const beltEvolutions = useMemo<EvolutionLiveStateVM[]>(
    () =>
      weapons
        .map(w => defaultEvolutionForWeapon(w.id))
        .filter((e): e is WeaponEvolutionDef => Boolean(e))
        .map((evo, i) => previewEvoState(evo, i === 0 ? beltEvoMode : i === 1 ? 'almost' : 'idle')),
    [weapons, beltEvoMode]
  );

  const playEvents = (events: RunEvent[], opts?: { isFinishingBlow?: boolean }) =>
    fx.play(scriptFor(events, { weapons, reduced: effectiveReduced, isFinishingBlow: opts?.isFinishingBlow }));
  const play = (types: RunEventType[]) => playEvents(types.map(t => sampleEvent(t)));
  const playWeaponShowcase = (weaponId: string, eventType: RunEventType = 'blast', slots: number[] = [1, 4, 7], amount = 22) =>
    playEvents([
      sampleEvent(eventType, {
        amount,
        text: armoryBaseWeapon(weaponId)?.name ?? weaponId,
        slots,
        cards: slots.map(i => BOARD[i]),
        source: `weapon:${weaponId}`,
      }),
    ]);
  const playDopamineHyperCascade = (isFinishingBlow = false, dmgOverride: FinisherDmgTier = 'default') => {
    const scale = dmgOverride === 'default' ? 1 : dmgOverride / 54;
    const scaled = (base: number) => (dmgOverride === 'default' ? base : Math.max(base, Math.round(base * scale)));
    return playEvents(
      [
        sampleEvent('rainbow', { amount: scaled(54), slots: [0, 4, 8], cards: [BOARD[0], BOARD[4], BOARD[8]] }),
        sampleEvent('blast', { amount: scaled(24), text: '3', slots: [1, 3, 7], cards: [BOARD[1], BOARD[3], BOARD[7]], source: 'w0:blast-powder#0' }),
        sampleEvent('laser', { amount: scaled(22), text: '3', slots: [3, 4, 5], cards: [BOARD[3], BOARD[4], BOARD[5]], source: 'w1:prismatic-ray#0' }),
        sampleEvent('ricochet', { amount: scaled(18), text: '3', slots: [2, 6, 11], cards: [BOARD[2], BOARD[6], BOARD[11]], source: 'w2:chaos-shard#0' }),
        sampleEvent('fire', { amount: 2, slots: [5, 9], cards: [BOARD[5], BOARD[9]], source: 'w3:flint-spark#0' }),
        sampleEvent('pinata_break', { amount: scaled(34), slots: [10], cards: [BOARD[10]], source: 'weapon:pinata' }),
        sampleEvent('coins', { amount: 18, slots: [0, 4, 8], source: 'w5:fortunes-favor#0' }),
        sampleEvent('heal', { amount: 2, slots: [4], source: 'w4:mending-charm#0' }),
      ],
      { isFinishingBlow },
    );
  };
  const playFireCascade = () =>
    playEvents([
      sampleEvent('hit', { amount: 14, slots: [0, 4, 8] }),
      sampleEvent('fire', { amount: 2, slots: [5, 9], source: 'w3:flint-spark#0' }),
      sampleEvent('hit', { amount: 8, text: 'Burn', slots: [5, 9], source: 'w3:flint-spark#0' }),
      sampleEvent('fire', { amount: 2, slots: [6, 10], source: 'w3:flint-spark#0' }),
      sampleEvent('hit', { amount: 8, text: 'Burn', slots: [6, 10], source: 'w3:flint-spark#0' }),
      sampleEvent('coins', { amount: 4 }),
    ]);
  const evolve = (list: WeaponEvolutionDef[], forceBanner = false) =>
    fx.play(
      scriptFor(
        list.map(evo => ({
          ...sampleEvent('evolution_start'),
          text: evo.id,
          source: `weapon:${evo.weaponId}`,
        })),
        { weapons, reduced, forceBanner }
      )
    );
  const playTarantinoWin = (
    boss: boolean,
    overrides?: { holdMs?: number; leadMs?: number; dmgTier?: FinisherDmgTier },
  ) => {
    clearTarantinoTimers();
    resetTarantinoCamera();
    setTarantinoLoss(null);
    setTarantinoWin(null);
    setTarantinoWinLanded(false);
    setBulletTime(false);
    const id = nextId++;
    const baseHoldMs = overrides?.holdMs ?? FinisherSlowMoHoldMsStorage.get();
    const leadMs = overrides?.leadMs ?? finisherLeadMs;
    const dmgTier = overrides?.dmgTier ?? finisherDmgTier;
    const holdMs = baseHoldMs + (boss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
    setLastFinisherKind(boss ? 'boss' : 'win');
    setFinisherLive({
      kind: boss ? 'boss' : 'win',
      startedAt: Date.now(),
      leadMs,
      holdMs,
      releaseMs: SLOWMO_RELEASE_MS,
    });
    // Fire a lush full-speed 1.0× finishing-blow (simulated damage mult) explosion cascade first,
    // then snap into Tarantino bullet-time after `leadMs`!
    playDopamineHyperCascade(true, dmgTier);
    setTarantinoWin({ id, boss });
    tarantinoTimersRef.current.push(
      setTimeout(() => {
        setTarantinoWinLanded(true);
        triggerCombatShake(boss ? 'large' : 'medium', stage.w || 375);
        tarantinoZoom.value = withSequence(
          withTiming(1.06, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
          withDelay(Math.max(40, holdMs - MS.hero * 0.72), withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
        );
        tarantinoPanY.value = withSequence(
          withTiming(10, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
          withDelay(Math.max(40, holdMs - MS.hero * 0.72), withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
        );
        tarantinoTilt.value = withSequence(
          withTiming(-0.9, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
          withDelay(Math.max(40, holdMs - MS.hero * 0.72), withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
        );
      }, leadMs)
    );
    tarantinoTimersRef.current.push(
      setTimeout(() => {
        band.finale(true);
      }, leadMs + holdMs)
    );
    tarantinoTimersRef.current.push(
      setTimeout(() => {
        setTarantinoWin(null);
        setTarantinoWinLanded(false);
        setFinisherLive(null);
      }, leadMs + holdMs + SLOWMO_RELEASE_MS + 40)
    );
  };

  const playTarantinoLoss = (overrides?: { holdMs?: number; leadMs?: number }) => {
    clearTarantinoTimers();
    resetTarantinoCamera();
    setTarantinoWin(null);
    setTarantinoWinLanded(false);
    setTarantinoLoss(null);
    setBulletTime(false);
    const lossHoldMs = resolveDefeatBulletTimeMs(overrides?.holdMs ?? FinisherSlowMoHoldMsStorage.get());
    const leadMs = Math.min(overrides?.leadMs ?? finisherLeadMs, 260);
    setLastFinisherKind('loss');
    setFinisherLive({
      kind: 'loss',
      startedAt: Date.now(),
      leadMs,
      holdMs: lossHoldMs,
      releaseMs: SLOWMO_RELEASE_MS,
    });
    // Quick full-speed fatal bomb eruption, then snap into noir-crimson bullet-time!
    playEvents([
      sampleEvent('bomb', { amount: 24, slots: [1, 3, 4, 5, 7], cards: [BOARD[1], BOARD[3], BOARD[4], BOARD[5], BOARD[7]] }),
      sampleEvent('foe_strike', { text: 'FATAL STRIKE' }),
    ]);
    tarantinoTimersRef.current.push(
      setTimeout(() => {
        band.slowMoDefeat({ defeat: true });
        triggerCombatShake('medium', stage.w || 375);
        tarantinoZoom.value = withSequence(
          withTiming(1.045, { duration: MS.hero * 0.65, easing: EASE.enterSoft }),
          withDelay(Math.max(80, lossHoldMs - MS.hero * 0.65 - SLOWMO_RELEASE_MS), withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
        );
        tarantinoPanY.value = withSequence(
          withTiming(6, { duration: MS.hero * 0.65, easing: EASE.enterSoft }),
          withDelay(Math.max(80, lossHoldMs - MS.hero * 0.65 - SLOWMO_RELEASE_MS), withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
        );
        tarantinoTilt.value = withSequence(
          withTiming(1.2, { duration: MS.hero * 0.65, easing: EASE.enterSoft }),
          withDelay(Math.max(80, lossHoldMs - MS.hero * 0.65 - SLOWMO_RELEASE_MS), withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
        );
        setTarantinoLoss({ anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' });
      }, leadMs)
    );
  };

  const maybeAutoReplayFinisher = (overrides?: {
    holdMs?: number;
    leadMs?: number;
    dmgTier?: FinisherDmgTier;
  }) => {
    if (!finisherAutoReplay || !lastFinisherKind) return;
    if (lastFinisherKind === 'loss') {
      playTarantinoLoss(overrides);
    } else {
      playTarantinoWin(lastFinisherKind === 'boss', overrides);
    }
  };

  const applyFinisherHoldMs = (nextMs: number) => {
    const clamped = Math.max(FINISHER_SLOWMO_HOLD_MIN_MS, Math.min(FINISHER_SLOWMO_HOLD_MAX_MS, Math.round(nextMs)));
    FinisherSlowMoHoldMsStorage.set(clamped);
    maybeAutoReplayFinisher({ holdMs: clamped });
  };

  const applyFinisherSpeed = (nextSpeed: number) => {
    FinisherBulletSpeedStorage.set(nextSpeed);
    maybeAutoReplayFinisher();
  };

  const applyFinisherMult = (nextMult: number) => {
    FinisherDamageMultStorage.set(nextMult);
    maybeAutoReplayFinisher();
  };

  const applyFinisherDmgTier = (nextTier: FinisherDmgTier) => {
    setFinisherDmgTier(nextTier);
    maybeAutoReplayFinisher({ dmgTier: nextTier });
  };

  const applyFinisherLeadMs = (nextLeadMs: number) => {
    FinisherNormalLeadMsStorage.set(nextLeadMs);
    maybeAutoReplayFinisher({ leadMs: nextLeadMs });
  };

  const applyFinisherEaseMs = (nextEaseMs: number) => {
    FinisherSlowMoEaseMsStorage.set(nextEaseMs);
    maybeAutoReplayFinisher();
  };

  const applyFinisherBannerDelayMs = (nextDelayMs: number) => {
    FinisherBannerDelayMsStorage.set(nextDelayMs);
    maybeAutoReplayFinisher();
  };

  const handleResetFinisherLab = () => {
    resetFinisherTuningDefaults();
    EdgeBounceStorage.set(true);
    setFinisherDmgTier('default');
  };

  const toggleTarantinoMusic = () => {
    if (tarantinoMusicOn) {
      band.halt();
      setTarantinoMusicOn(false);
    } else {
      band.enterFight({
        arrangement: 'boss',
        boss: true,
        status: 'playing',
        paused: false,
        hearts: 3,
        maxHearts: 4,
        timeLeft: 42,
        timeTotal: 60,
        foeHp: 0.25,
        wave: 1,
        waves: 1,
        combo: 5,
        hotStreak: true,
        evolutions: [],
        evolutionEndsMs: Infinity,
        idleMs: 0,
        frozen: false,
        weapons: WEAPON_IDS,
        alerts: NO_ALERTS,
        battlePhase: 'battle',
      });
      setTarantinoMusicOn(true);
    }
  };

  const tarantinoWinIgnition = useMemo<SetIgnition | null>(
    () =>
      tarantinoWin
        ? {
            id: tarantinoWin.id,
            math: {
              cards: 14,
              baseCards: 6,
              collateral: {},
              flatBonus: 24,
              flatItems: [{ label: 'Blast Powder', amount: 24 }],
              multiplier: 8.5,
              multItems: [{ label: 'Rainbow Strike', amount: 8.5 }],
              rainbow: true,
              extra: 0,
              hit: 323,
              diffTraits: 4,
              graceUsed: false,
              sinceLastMs: 1100,
              combo: 6,
            },
            lethal: true,
            foeName: tarantinoWin.boss ? 'Dread Sovereign' : 'Sparring Dummy',
            isBossOrElite: tarantinoWin.boss,
            turnDamage: 1480,
          }
        : null,
    [tarantinoWin]
  );

  const changeSpeed = (s: number) => {
    fxClock.slow = s;
    setSpeed(s);
  };

  const shownHp = Math.max(0, Math.min(STUDIO_MAX_HP, hp));
  const hpPct = STUDIO_MAX_HP > 0 ? shownHp / STUDIO_MAX_HP : 1;

  const cutInEntries = useMemo<EvolutionCutInEntry[]>(() => {
    if (!fx.cutIn) return [];
    return fx.cutIn.recipes
      .map(id => getWeaponEvolution(id))
      .filter((e): e is WeaponEvolutionDef => Boolean(e))
      .map(evo => ({
        evolution: evo,
        weapon: weapons.find(w => w.id === evo.weaponId) ?? getArmoryWeapon(evo.weaponId),
        durationSec: Math.max(1, Math.round(evo.durationMs / 1000)),
      }));
  }, [fx.cutIn, weapons]);

  const bannerEntries = useMemo<EvolutionBannerEntry[]>(() => {
    if (!fx.banner) return [];
    return fx.banner.recipes
      .map(id => getWeaponEvolution(id))
      .filter((e): e is WeaponEvolutionDef => Boolean(e))
      .map(evo => ({
        id: evo.id,
        name: evo.name,
        icon: evo.icon,
        text: evolutionShortVerb(evo),
        seconds: Math.max(1, Math.round(evo.durationMs / 1000)),
        weapon: weapons.find(w => w.id === evo.weaponId) ?? getArmoryWeapon(evo.weaponId),
      }));
  }, [fx.banner, weapons]);

  return (
    <AnchorsProvider value={anchors} quiet={reduced}>
      <View style={st.page}>
        <Animated.View
          testID="fx-stage-root"
          style={[st.fight, stageCameraStyle]}
          onLayout={e => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        >
          <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View style={st.hud}>
            <View style={st.row}>
              <Anchor name="fighter">
                <FighterAvatar
                  character="Orange Tabby"
                  size={44}
                  mood={fighterConductor.mood}
                  reaction={fighterConductor.reaction}
                  streak={fighterConductor.streak}
                  animate={appActive}
                  quiet={reduced}
                  framed
                />
              </Anchor>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={st.titleRow}>
                  <Text style={st.name} numberOfLines={1}>Effects studio</Text>
                  <Text style={st.hpText}>{Math.round(shownHp)}/{STUDIO_MAX_HP}</Text>
                </View>
                <View style={st.hp}>
                  <View style={[st.hpFill, { transform: [{ scaleX: Math.max(0.001, hpPct) }] }]} />
                </View>
                <Anchor name="combo" style={{ alignSelf: 'flex-start' }}><Text style={st.small}>COMBO ×4</Text></Anchor>
              </View>
              <Anchor name="foe">
                <View style={st.portrait}>
                  <EnemyAvatar
                    enemy={{ name: 'Sparring Dummy', icon: 'lorc/daemon-skull', tier: 1 }}
                    size={44}
                    hp={shownHp}
                    maxHp={STUDIO_MAX_HP}
                    mood={enemyConductor.mood}
                    variant="full"
                    reaction={enemyConductor.reaction}
                    lastHitDamage={enemyConductor.lastHitDamage}
                    hitReactionNonce={enemyConductor.hitReactionNonce}
                    hitTier={enemyConductor.reaction?.hitTier}
                    hitKind={enemyConductor.reaction?.hitKind}
                    hideImpactStars={true}
                    animate={appActive}
                    quiet={reduced}
                  />
                </View>
              </Anchor>
            </View>
            <View style={[st.row, { flexWrap: 'wrap', gap: 6 }]}>
              <Anchor name="hearts"><View style={st.stat}><Text style={st.statText}>♥ 3/4</Text></View></Anchor>
              <Anchor name="clock">
                <View style={[st.stat, fx.busy && st.statHeld]} testID="studio-clock">
                  <Icon name="lorc/stopwatch" size={14} color={fx.busy ? COLORS.logicTeal : INK} />
                  <Text style={st.statText}>{fx.busy ? 'held' : '60s'}</Text>
                </View>
              </Anchor>
              <Anchor name="graces"><View style={st.stat}><Icon name="lorc/clover" size={14} color={COLORS.logicTeal} /><Text style={st.statText}>2</Text></View></Anchor>
              <View style={{ flex: 1 }} />
              <Anchor name="coins"><View style={st.stat}><Icon name="lorc/crown-coin" size={14} color="#E0A800" /><Text style={st.statText}>120</Text></View></Anchor>
              <Anchor name="hint"><View style={[st.stat, { backgroundColor: COLORS.actionYellow }]}><Icon name="lorc/light-bulb" size={14} color={INK} /><Text style={st.statText}>3</Text></View></Anchor>
            </View>
            <View style={[st.row, { flexWrap: 'wrap', gap: 4 }]}>
              {Object.values(PASSIVES).map(p => (
                <Anchor key={p.id} name={`passive:${p.id}`}><View style={st.passive}><Icon name={p.icon} size={13} color={INK} /></View></Anchor>
              ))}
              {studioEvos[0] && (
                <Anchor name={`evo:${studioEvos[0].id}`}>
                  <View style={[st.passive, { backgroundColor: '#E9D5FF' }]}>
                    <Icon name={studioEvos[0].icon} size={13} color={INK} />
                  </View>
                </Anchor>
              )}
            </View>
            <GearBelt
              weapons={weapons}
              evolutions={beltEvolutions}
              active={!fx.busy}
              effects={!reduced}
              reduced={reduced}
              width={stage.w}
              onInspect={() => {}}
            />
          </View>

          <View ref={anchors.ref('board')} collapsable={false} style={st.board}>
            {[0, 1, 2, 3].map(r => (
              <View key={r} style={st.cardRow}>
                {[0, 1, 2].map(c => {
                  const i = r * 3 + c;
                  return (
                    <View key={i} ref={anchors.ref(`slot:${i}`)} collapsable={false} onLayout={anchors.measure} style={st.slot}>
                      <Card card={BOARD[i]} onClick={() => {}} disabled />
                    </View>
                  );
                })}
              </View>
            ))}
          </View>

          <FxStage fx={fx} anchors={anchors} size={stage} effects={!effectiveReduced} edgeBounce={edgeBouncePref} />
          <KillCamOverlay
            ignition={tarantinoWinIgnition}
            victory={Boolean(tarantinoWin)}
            stars={3}
            endReason="defeated"
            damageReceived={0}
            mistakes={0}
            hasHearts
            heartsLeft={4}
            isBoss={Boolean(tarantinoWin?.boss)}
            holdMs={finisherHoldMs}
            bannerDelayMs={finisherBannerDelayMs}
            easeInMs={finisherEaseMs}
            cinemaMode="full"
            triggerNow={tarantinoWin ? tarantinoWinLanded : false}
            onSkip={() => {
              clearTarantinoTimers();
              resetTarantinoCamera();
              setTarantinoWin(null);
              setTarantinoWinLanded(false);
              setFinisherLive(null);
            }}
            anchors={anchors}
            stageSize={stage}
            enabled={!effectiveReduced}
            reduced={effectiveReduced}
          />
          <DefeatFreezeOverlay
            active={Boolean(tarantinoLoss)}
            fatal={tarantinoLoss}
            anchors={anchors}
            stageSize={stage}
            enabled={!effectiveReduced}
            reduced={effectiveReduced}
            bulletTime={!effectiveReduced}
            durationMs={defeatHoldMs}
            onComplete={() => {
              clearTarantinoTimers();
              resetTarantinoCamera();
              setTarantinoLoss(null);
              setFinisherLive(null);
              band.finale(false);
            }}
          />
          <ChiaroscuroFlash trigger={flashTrigger} enabled={!effectiveReduced} stageW={stage.w || 375} testID="studio-chiaroscuro-flash" />
          {fx.cutIn && cutInEntries.length > 0 && (
            <EvolutionCutIn
              key={fx.cutIn.key}
              evolutions={cutInEntries}
              weapons={weapons}
              size={stage}
              onDone={fx.dismissCutIn}
            />
          )}
          {fx.banner && bannerEntries.length > 0 && (
            <View style={st.bannerWrap} pointerEvents="none">
              <EvolutionBanner entries={bannerEntries} seq={fx.banner.key} />
            </View>
          )}
        </Animated.View>

        <ScrollView style={st.controls} contentContainerStyle={st.controlsBody}>
          {/* Dedicated Finishing Blow Feel Lab (persists directly into live fights!) */}
          <View
            style={[st.finisherLabCard, isFinisherFocus && st.finisherLabCardFocused]}
            testID="fx-finisher-feel-lab"
          >
            <View style={st.finisherHeaderRow}>
              <Text style={st.finisherLabTitle}>FINISHING BLOW FEEL LAB</Text>
              <Text style={st.finisherLabBadge} testID="fx-finisher-readout">
                {formatHoldSeconds(finisherHoldMs)} ({formatDeltaSeconds(finisherHoldMs)}) · {finisherBulletSpeed}× · {finisherDamageMult}× DMG
              </Text>
            </View>
            <Text style={st.finisherSubcopy}>
              Tweak real-time slow-mo hold, bullet-time speed, VFX damage weight &amp; edge bounce — changes apply live here and in real battles.
            </Text>

            {finisherLive ? (() => {
              const elapsed = Math.max(0, finisherNowMs - finisherLive.startedAt);
              const total = finisherLive.leadMs + finisherLive.holdMs + finisherLive.releaseMs;
              const inLead = elapsed < finisherLive.leadMs;
              const inHold = !inLead && elapsed < finisherLive.leadMs + finisherLive.holdMs;
              const holdRemSec = Math.max(0, (finisherLive.leadMs + finisherLive.holdMs - elapsed) / 1000);
              const pct = total > 0 ? Math.max(0.01, Math.min(1, elapsed / total)) : 1;
              return (
                <View style={st.finisherLiveBox} testID="fx-finisher-live-status">
                  <View style={st.finisherLiveTop}>
                    <Text style={st.finisherLivePhase} numberOfLines={1}>
                      {inLead
                        ? `⚡ STRIKE LEAD-IN (${finisherLive.leadMs}ms)`
                        : inHold
                          ? `🎬 ${finisherBulletSpeed}× SLOW-MO · ${holdRemSec.toFixed(1)}s left`
                          : '✨ RELEASING → REWARDS'}
                    </Text>
                    <Text style={st.finisherLiveTimer}>
                      {(elapsed / 1000).toFixed(1)}s / {(total / 1000).toFixed(1)}s
                    </Text>
                  </View>
                  <View style={st.finisherProgressTrack}>
                    <View
                      style={[
                        st.finisherProgressFill,
                        finisherLive.kind === 'loss' && st.finisherProgressFillLoss,
                        { transform: [{ scaleX: pct }] },
                      ]}
                    />
                  </View>
                </View>
              );
            })() : null}

            <View style={st.wrap}>
              <Chip
                label="▶ Win Finisher"
                on={Boolean(tarantinoWin && !tarantinoWin.boss)}
                onPress={() => playTarantinoWin(false)}
                testID="fx-tarantino-win"
              />
              <Chip
                label="★ Boss KO"
                on={Boolean(tarantinoWin?.boss)}
                onPress={() => playTarantinoWin(true)}
                testID="fx-tarantino-boss-win"
              />
              <Chip
                label="✕ Loss Finisher"
                on={Boolean(tarantinoLoss)}
                onPress={() => playTarantinoLoss()}
                testID="fx-tarantino-loss"
              />
              <Chip
                label={tarantinoMusicOn ? '♪ Music ON' : '♪ Music OFF'}
                on={tarantinoMusicOn}
                onPress={toggleTarantinoMusic}
                testID="fx-tarantino-music"
              />
              <Chip
                label={finisherAutoReplay ? '↻ Auto-Replay ON' : '↻ Auto-Replay OFF'}
                on={finisherAutoReplay}
                onPress={() => setFinisherAutoReplay(v => !v)}
                testID="fx-finisher-auto-replay"
              />
            </View>

            {/* 1. Slow-Mo Hold Duration (Real Time) */}
            <View style={st.finisherParamBlock}>
              <View style={st.finisherParamRow}>
                <Text style={st.finisherParamLabel} numberOfLines={1}>
                  Slow-Mo Hold (Real Time)
                </Text>
                <View style={st.stepperGroup}>
                  <TouchableOpacity
                    testID="fx-finisher-hold-minus"
                    accessibilityRole="button"
                    onPress={() => applyFinisherHoldMs(finisherHoldMs - 500)}
                    style={st.stepperBtn}
                  >
                    <Text style={st.stepperBtnText}>−0.5s</Text>
                  </TouchableOpacity>
                  <View style={st.stepperValBox}>
                    <Text style={st.stepperValText} testID="fx-finisher-hold-value">
                      {formatHoldSeconds(finisherHoldMs)} ({formatDeltaSeconds(finisherHoldMs)})
                    </Text>
                  </View>
                  <TouchableOpacity
                    testID="fx-finisher-hold-plus"
                    accessibilityRole="button"
                    onPress={() => applyFinisherHoldMs(finisherHoldMs + 500)}
                    style={st.stepperBtn}
                  >
                    <Text style={st.stepperBtnText}>+0.5s</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <View style={st.wrap}>
                {FINISHER_HOLD_PRESETS.map(p => (
                  <Chip
                    key={p.ms}
                    label={p.label}
                    on={Math.abs(finisherHoldMs - p.ms) < 50}
                    onPress={() => applyFinisherHoldMs(p.ms)}
                    testID={`fx-finisher-hold-${p.ms}`}
                  />
                ))}
              </View>
            </View>

            {/* 2. Bullet-Time Speed */}
            <View style={st.finisherParamBlock}>
              <Text style={st.finisherParamLabel}>Bullet-Time Speed (Particle Slow-Mo)</Text>
              <View style={st.wrap}>
                {FINISHER_SPEED_PRESETS.map(s => (
                  <Chip
                    key={s}
                    label={`${s}×`}
                    on={Math.abs(finisherBulletSpeed - s) < 0.005}
                    onPress={() => applyFinisherSpeed(s)}
                    testID={`fx-finisher-speed-${s}`}
                  />
                ))}
              </View>
            </View>

            {/* 3. Finishing VFX Damage Weight */}
            <View style={st.finisherParamBlock}>
              <Text style={st.finisherParamLabel}>Finisher VFX Weight (Simulated Damage Mult)</Text>
              <View style={st.wrap}>
                {FINISHER_MULT_PRESETS.map(m => (
                  <Chip
                    key={m}
                    label={`${m}×`}
                    on={finisherDamageMult === m}
                    onPress={() => applyFinisherMult(m)}
                    testID={`fx-finisher-mult-${m}`}
                  />
                ))}
              </View>
            </View>

            {/* 4. Showcase Hit Damage & Ninja-Strike Lead-In */}
            <View style={st.finisherParamBlock}>
              <Text style={st.finisherParamLabel}>Test Hit Damage Tier (Lab Cascade)</Text>
              <View style={st.wrap}>
                {FINISHER_DMG_PRESETS.map(p => (
                  <Chip
                    key={String(p.value)}
                    label={p.label}
                    on={finisherDmgTier === p.value}
                    onPress={() => applyFinisherDmgTier(p.value)}
                    testID={`fx-finisher-dmg-${p.value}`}
                  />
                ))}
              </View>
            </View>

            <View style={st.finisherParamBlock}>
              <Text style={st.finisherParamLabel}>1× Normal Speed Before Slow-Mo</Text>
              <View style={st.wrap}>
                {FINISHER_LEAD_PRESETS.map(ms => (
                  <Chip
                    key={ms}
                    label={`${ms}ms`}
                    on={Math.abs(finisherLeadMs - ms) < 20}
                    onPress={() => applyFinisherLeadMs(ms)}
                    testID={`fx-finisher-lead-${ms}`}
                  />
                ))}
              </View>
            </View>

            <View style={st.finisherParamBlock}>
              <Text style={st.finisherParamLabel}>Slow-Mo Deceleration Easing (1× → {finisherBulletSpeed}×)</Text>
              <View style={st.wrap}>
                {FINISHER_EASE_PRESETS.map(p => (
                  <Chip
                    key={p.ms}
                    label={p.label}
                    on={Math.abs(finisherEaseMs - p.ms) < 20}
                    onPress={() => applyFinisherEaseMs(p.ms)}
                    testID={`fx-finisher-ease-${p.ms}`}
                  />
                ))}
              </View>
            </View>

            <View style={st.finisherParamBlock}>
              <Text style={st.finisherParamLabel}>Victory Screen Delay (Unobstructed Chaos Before Banner)</Text>
              <View style={st.wrap}>
                {FINISHER_BANNER_PRESETS.map(p => (
                  <Chip
                    key={p.ms}
                    label={p.label}
                    on={
                      p.ms === FINISHER_BANNER_DELAY_OFF
                        ? finisherBannerDelayMs === FINISHER_BANNER_DELAY_OFF
                        : Math.abs(finisherBannerDelayMs - p.ms) < 50
                    }
                    onPress={() => applyFinisherBannerDelayMs(p.ms)}
                    testID={`fx-finisher-banner-${p.ms === FINISHER_BANNER_DELAY_OFF ? 'off' : p.ms}`}
                  />
                ))}
              </View>
            </View>

            <View style={st.wrap}>
              <Chip
                label={edgeBouncePref ? '⇄ Edge Bounce ON' : '⇄ Edge Bounce OFF'}
                on={edgeBouncePref}
                onPress={() => {
                  EdgeBounceStorage.set(!edgeBouncePref);
                  maybeAutoReplayFinisher();
                }}
                testID="fx-finisher-edge-bounce"
              />
              <Chip
                label="Reset Finisher Defaults"
                onPress={handleResetFinisherLab}
                testID="fx-finisher-reset"
              />
            </View>
          </View>

          <View style={st.wrap}>
            <Text style={st.heading}>Speed & Accessibility</Text>
            {SPEEDS.map(s => <Chip key={s} label={s === 1 ? 'Real time' : `${s}× slower`} on={speed === s} onPress={() => changeSpeed(s)} testID={`fx-speed-${s}`} />)}
            <Chip label={reduced ? 'Effects off' : 'Effects on'} on={!reduced} onPress={() => setReduced(r => !r)} testID="fx-reduced" />
            <Chip label={dopaminePref ? 'Dopamine Max ON' : 'Dopamine Max OFF'} on={dopaminePref} onPress={() => DopamineMaxStorage.set(!dopaminePref)} testID="fx-toggle-dopamine" />
            <Chip label={edgeBouncePref ? 'Edge Bounce ON' : 'Edge Bounce OFF'} on={edgeBouncePref} onPress={() => EdgeBounceStorage.set(!edgeBouncePref)} testID="fx-toggle-edge-bounce" />
            <Chip label={shakePref ? 'Shake on' : 'Shake off'} on={shakePref} onPress={() => ScreenShakeStorage.set(!shakePref)} testID="fx-toggle-shake" />
            <Chip label={flashPref ? 'Flash on' : 'Flash off'} on={flashPref} onPress={() => ScreenFlashStorage.set(!flashPref)} testID="fx-toggle-flash" />
            <Chip label="Reset HP" onPress={() => setHp(STUDIO_MAX_HP)} testID="fx-reset-hp" />
            <Chip label="Grade Visual & Sound FX →" on onPress={() => router.push('/fx-feedback' as Href)} testID="fx-open-grading-deck" />
            <Chip label="Rewards & Summit Studio →" on onPress={() => router.push('/dev/rewards' as Href)} testID="fx-open-rewards-studio" />
          </View>
          <View style={st.wrap}>
            <Text style={st.heading}>Belt Evolution HUD State</Text>
            {BELT_EVO_MODES.map(([mode, label]) => (
              <Chip
                key={mode}
                label={label}
                on={beltEvoMode === mode}
                onPress={() => setBeltEvoMode(mode)}
                testID={`fx-belt-evo-${mode}`}
              />
            ))}
          </View>
          <View style={st.wrap}>
            <Text style={st.heading}>Dopamine Max · Vampire Survivors Showcase</Text>
            <Chip
              label="HYPER-CASCADE (8-Weapon Chain!)"
              on
              onPress={() => playDopamineHyperCascade(false)}
              testID="fx-dopamine-hyper-cascade"
            />
            <Chip
              label={`HYPER-CASCADE · Finisher ${finisherDamageMult}×`}
              onPress={() => playDopamineHyperCascade(true, finisherDmgTier)}
              testID="fx-dopamine-finisher-cascade"
            />
            {DOPAMINE_SHOWCASE_WEAPONS.map(item => (
              <Chip
                key={item.id}
                label={item.label}
                onPress={() => playWeaponShowcase(item.id, item.eventType, item.slots, item.amount)}
                testID={`fx-dopamine-${item.id}`}
              />
            ))}
            <Chip
              label={showAll60Weapons ? 'Hide All 60 Weapons' : `Audition All ${ALL_ARMORY_WEAPON_IDS.length} Weapons`}
              on={showAll60Weapons}
              onPress={() => setShowAll60Weapons(v => !v)}
              testID="fx-dopamine-all-60-toggle"
            />
            {showAll60Weapons &&
              ALL_ARMORY_WEAPON_IDS.map((id, idx) => {
                const w = armoryBaseWeapon(id);
                const slots = [idx % 4, ((idx % 4) + 4) % 12, ((idx % 4) + 8) % 12];
                return (
                  <Chip
                    key={id}
                    label={w?.name ?? id}
                    onPress={() => playWeaponShowcase(id, 'blast', slots, 24)}
                    testID={`fx-weapon-${id}`}
                  />
                );
              })}
          </View>
          <View style={st.wrap}>
            <Text style={st.heading}>Wave 4 VFX Showcase</Text>
            <Chip
              label="4-Stage Explosion (6 slots)"
              onPress={() => playEvents([sampleEvent('blast', { amount: 28, text: '6', slots: [0, 1, 3, 4, 6, 7] })])}
              testID="fx-showcase-explosion"
            />
            <Chip
              label="Chiaroscuro Flash + Edge Starburst (MEGA)"
              onPress={() => playEvents([sampleEvent('hit', { amount: 64, slots: [0, 4, 8] })])}
              testID="fx-showcase-mega"
            />
            <Chip
              label="2f Snap Beam + Sparks"
              onPress={() => playEvents([sampleEvent('laser', { amount: 16, text: '3', slots: [3, 4, 5] })])}
              testID="fx-showcase-beam"
            />
            <Chip
              label="Foe Strike (no foe flinch)"
              onPress={() => playEvents([sampleEvent('foe_strike')])}
              testID="fx-showcase-foe-strike"
            />
            <Chip
              label="Evo Almost-Ready Pulse"
              onPress={() => {
                setBeltEvoMode('almost');
                playEvents([sampleEvent('evo_almost')]);
              }}
              testID="fx-showcase-evo-almost"
            />
            <Chip
              label="Evo Charge Bolt"
              onPress={() => playEvents([sampleEvent('evo_charge')])}
              testID="fx-showcase-evo-charge"
            />
            <Chip
              label="Holo Card Spawn"
              onPress={() => playEvents([sampleEvent('holo_spawn')])}
              testID="fx-showcase-holo"
            />
            <Chip label="Shake: Small (Y)" onPress={() => triggerCombatShake('small', stage.w || 375)} testID="fx-shake-small" />
            <Chip label="Shake: Medium (XY)" onPress={() => triggerCombatShake('medium', stage.w || 375)} testID="fx-shake-medium" />
            <Chip label="Shake: Large (XY+Roll)" onPress={() => triggerCombatShake('large', stage.w || 375)} testID="fx-shake-large" />
            <Chip label="Flash: Chiaroscuro (112ms)" onPress={() => setFlashTrigger(t => t + 1)} testID="fx-flash-chiaroscuro" />
          </View>
          <View style={st.wrap}>
            <Text style={st.heading}>Play</Text>
            <Chip label="A Set and what it sets off" onPress={() => play(CASCADE)} testID="fx-cascade" />
            <Chip label="Synchronous Fire Cascade (2 waves)" onPress={playFireCascade} testID="fx-fire-cascade" />
            <Chip label="Evolution (Cut-In)" onPress={() => evolve(studioEvos.slice(0, 1))} testID="fx-evolution" />
            <Chip label="Two evolutions at once" onPress={() => evolve(studioEvos)} testID="fx-evolution-2" />
            <Chip label="Repeat Evolution Banner" onPress={() => evolve(studioEvos, true)} testID="fx-evolution-banner" />
          </View>
          <View style={st.wrap}>
            <Text style={st.heading}>Every event</Text>
            {(Object.keys(EVENT_FX) as RunEventType[]).map(type => (
              <Chip key={type} label={EVENT_FX[type] ? type : `${type} (nothing)`} onPress={() => play([type])} testID={`fx-event-${type}`} />
            ))}
          </View>
        </ScrollView>
      </View>
    </AnchorsProvider>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.paperBeige, alignItems: 'center' },
  fight: { width: '100%', maxWidth: 480, backgroundColor: '#E8F3E4', overflow: 'hidden' },
  hud: { backgroundColor: COLORS.canvasWhite, borderBottomWidth: 2, borderBottomColor: INK, padding: 10, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  portrait: { width: 52, height: 52, borderRadius: 26, borderWidth: 3, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.canvasWhite },
  name: { flexShrink: 1, fontWeight: '900', fontSize: 15, color: INK },
  hpText: { fontSize: 11, fontWeight: '800', color: INK, opacity: 0.75, fontVariant: ['tabular-nums'] },
  small: { fontSize: 11, fontWeight: '900', color: COLORS.impactOrange },
  hp: { height: 16, borderRadius: 4, borderWidth: 2, borderColor: INK, backgroundColor: '#F1E9E0', overflow: 'hidden' },
  hpFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: COLORS.impactRed, transformOrigin: 'left center' },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite },
  statHeld: { backgroundColor: '#D4F4EE', borderColor: COLORS.logicTeal },
  statText: { fontWeight: '900', color: INK, fontSize: 13 },
  passive: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  board: { paddingVertical: 8, paddingHorizontal: 44, gap: 6 },
  cardRow: { flexDirection: 'row', gap: 6 },
  slot: { flex: 1, aspectRatio: 0.95 },
  bannerWrap: { position: 'absolute', left: 0, right: 0, top: 72, zIndex: 260 },
  controls: { width: '100%', maxWidth: 480, flex: 1 },
  controlsBody: { padding: 10, gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  heading: { width: '100%', fontSize: 11, fontWeight: '900', letterSpacing: 1.5, color: INK, opacity: 0.7, textTransform: 'uppercase' },
  chip: { borderWidth: 2, borderColor: INK, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5, backgroundColor: COLORS.canvasWhite },
  chipOn: { backgroundColor: COLORS.actionYellow },
  chipText: { fontSize: 12, fontWeight: '800', color: INK },
  chipTextOn: { color: INK },
  finisherLabCard: {
    backgroundColor: '#FFFBF0',
    borderWidth: 2,
    borderColor: INK,
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  finisherLabCardFocused: {
    borderColor: '#B45309',
    borderWidth: 2.5,
    backgroundColor: '#FFF8E1',
  },
  finisherHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  finisherLabTitle: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: '#92400E',
  },
  finisherLabBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: INK,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
    fontVariant: ['tabular-nums'],
  },
  finisherSubcopy: {
    fontSize: 11,
    fontWeight: '600',
    color: '#57534E',
    lineHeight: 15,
  },
  finisherLiveBox: {
    backgroundColor: '#1C1917',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 5,
  },
  finisherLiveTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  finisherLivePhase: {
    fontSize: 11,
    fontWeight: '900',
    color: '#FDE68A',
    flex: 1,
  },
  finisherLiveTimer: {
    fontSize: 11,
    fontWeight: '800',
    color: '#E7E5E4',
    fontVariant: ['tabular-nums'],
  },
  finisherProgressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#44403C',
    overflow: 'hidden',
  },
  finisherProgressFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#F5B800',
    transformOrigin: 'left center',
  },
  finisherProgressFillLoss: {
    backgroundColor: '#EF4444',
  },
  finisherParamBlock: {
    gap: 5,
    paddingTop: 2,
  },
  finisherParamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  finisherParamLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
    flexShrink: 1,
  },
  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: INK,
    borderRadius: 7,
    overflow: 'hidden',
    backgroundColor: COLORS.canvasWhite,
  },
  stepperBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: COLORS.actionYellow,
  },
  stepperBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  stepperValBox: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: INK,
  },
  stepperValText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
});
