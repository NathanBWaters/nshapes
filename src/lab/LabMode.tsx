/**
 * Contraption Lab v3 (`src/lab/LabMode.tsx`) — Isolated Brotato × Balatro Prototype.
 *
 * Showcases:
 *  - 15 Playable TrioEvo Characters with signature Contraption Passives + Fighter Override Picker
 *  - 10 Distinct Character-Powered Rollouts (+ 1-tap "Surprise Rollout" randomizer!)
 *  - Real PostHog `fight_ended` telemetry (`mode: 'lab'`) + `RoundFunPrompt` enjoyment ratings
 *  - Real TrioEvo biome battle music (`band.enterFight` / `band.setMood` / `band.playScreenMusic('camp')`)
 *  - Scale-locked harmonic ascending cascade audio (`band.storyBeat` + `band.fighterCall` + `band.cue` + `multSlam`)
 *  - Real TrioEvo papercraft card VFX (`Explosion`, `Beam`, `Flames`, `Sparkles`, `Starburst`, `Ticks`)
 *  - 16 Run Attributes with Progressive Disclosure (hide unused 0-stats until active!)
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import GameBoard from '@/components/GameBoard';
import Icon, { type IconName } from '@/components/Icon';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { FighterAvatar } from '@/components/fighters';
import { EnemyAvatar } from '@/components/enemies';
import { PaperTextureLayer } from '@/components/papercraft';
import { INK, TactilePressable } from '@/adventure/components/ui';
import { allSets } from '@/adventure/engine/sets';
import { AnchorsProvider, useAnchors } from '@/adventure/fx/anchors';
import { fxMs, setBulletTime } from '@/adventure/fx/clock';
import { DopamineCanvas, type DopamineBurstPayload } from '@/adventure/fx/dopamineMax';
import KillCamOverlay, {
  SLOWMO_BOSS_EXTRA_HOLD_MS,
  SLOWMO_REDUCED_TOTAL_MS,
  SLOWMO_RELEASE_MS,
  SLOWMO_SETTLE_PAD_MS,
} from '@/adventure/fx/KillCamOverlay';
import { Stamp, Starburst } from '@/adventure/fx/visuals';
import type { SetIgnition } from '@/adventure/types';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { band, sfx, type FightMood } from '@/audio';
import { NO_ALERTS } from '@/audio/director';
import { useAppActive } from '@/hooks/useAppActive';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import {
  useFinisherBannerDelayMs,
  useFinisherNormalLeadMs,
  useFinisherSlowMoEaseMs,
  useFinisherSlowMoHoldMs,
} from '@/utils/fxSettingsStorage';
import { triggerHaptic } from '@/utils/haptics';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import type { AttributeName, Card, CharacterName, PlayerStats } from '@/types';
import { commitLabFight, rateLabFight, stageLabFight } from './analytics';
import {
  getLabFighterPassive,
  LAB_FIGHTER_PASSIVES,
  LAB_RELIC_MAP,
  LAB_SCOPE_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import {
  advanceAfterLabFloorWin,
  applyLabMistake,
  buildLabKillCamIgnition,
  buyLabShopOffer,
  computeLabLiveStats,
  continueLabEndless,
  createLabRunForFighter,
  evolveLabWeapon,
  forgeLabBoardSlot,
  forgeLabStartingLink,
  formatLabStatValue,
  getVisibleLabAttributes,
  healLabRun,
  isLabStatOverflow,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  LAB_VOICE_MAP,
  rerollLabShop,
  resolveLabMatch,
  startLabFloor,
  toggleLabShopLock,
  type ResolveLabMatchResult,
} from './engine';
import { LabBuildDrawer, type LabDrawerTab } from './LabBuildDrawer';
import { buildLabStepVfxBundle, type LabImpactStampSpec } from './labDopamine';
import { LabBoardOverlay, LabChainTicker } from './LabChainOverlay';
import { LabScopeBadge, LabScopeLegend } from './LabScopeBadge';
import { LabShopView } from './LabShopView';
import type { ChainStep, LabEffectScope, LabFightState, LabRunState } from './types';

const TRAIT_CHIP_META: Record<AttributeName, { label: string; color: string; bg: string }> = {
  shape: { label: 'SHAPE', color: '#B45309', bg: '#FEF3C7' },
  color: { label: 'COLOR', color: '#0F766E', bg: '#CCFBF1' },
  number: { label: 'COUNT', color: '#1D4ED8', bg: '#DBEAFE' },
  shading: { label: 'SHADING', color: '#7C3AED', bg: '#EDE9FE' },
  background: { label: 'BG', color: '#BE123C', bg: '#FFE4E6' },
};

const EMPTY_IDS: readonly string[] = [];
const EMPTY_WEAPONS: never[] = [];

const BASE_BOARD_STATS: PlayerStats = {
  level: 1,
  money: 0,
  luck: 0,
  health: 8,
  maxHealth: 8,
  fieldSize: 12,
  freeRerolls: 0,
  explosion: 0,
  damage: 1,
  bombTimer: 0,
  hints: 3,
  maxHints: 5,
  explosionChance: 0,
  explosionDamage: 0,
  laserDamage: 0,
  ricochetDamage: 0,
  burnDamage: 0,
  boardGrowthChance: 0,
  boardGrowthAmount: 0,
  fireSpreadChance: 0,
  healingChance: 0,
  hintGainChance: 0,
  coinGainChance: 0,
  timeGainChance: 0,
  timeGainAmount: 0,
  timeGainTriggerCap: 5,
  laserChance: 0,
  startingTime: 0,
  ricochetChance: 0,
  ricochetChainChance: 0,
  echoChance: 0,
  chainReactionChance: 0,
  connectionChance: 0,
  startingConnections: 0,
  echoTimeBonusPerLink: 0,
  linkedFireMultiplier: 1,
  bonusConnectionChance: 0,
};

const shortFighterLabel = (name: CharacterName): string => {
  if (name === 'Orange Tabby') return 'Tabby';
  if (name === 'Emperor Penguin') return 'Penguin';
  if (name === 'Cairn Turtle') return 'Turtle';
  if (name === 'Ember Tiger') return 'Tiger';
  if (name === 'Bandit Raccoon') return 'Bandit';
  if (name === 'Crafty Platypus') return 'Platypus';
  if (name === 'Chill Capybara') return 'Capybara';
  if (name === 'Sleepy Sloth') return 'Sloth';
  if (name === 'March Hare') return 'Hare';
  if (name === 'Plump Pig') return 'Pig';
  return name;
};

// ─── Audio Mood & Harmonic Ascending Cascade Helpers ─────────────────────────

const buildLabFightMood = (run: LabRunState, fight: LabFightState, hp: number): FightMood => {
  const hpFrac = Math.max(0, Math.min(1, hp / Math.max(1, fight.foeMaxHp)));
  return {
    arrangement: fight.enemy.biome,
    boss: fight.enemy.isBoss,
    status: fight.status === 'playing' ? 'playing' : fight.status,
    paused: false,
    hearts: run.hearts,
    maxHearts: run.maxHearts,
    timeLeft: Math.ceil(fight.timeLeftMs / 1000),
    timeTotal: fight.enemy.timerSec,
    foeHp: hpFrac,
    wave: fight.floor,
    waves: LAB_FINAL_FLOOR,
    combo: Math.max(0, fight.streak),
    hotStreak: fight.streak >= 3,
    evolutions: [],
    evolutionEndsMs: 0,
    idleMs: 0,
    frozen: false,
    weapons: run.weapons.map(id => LAB_VOICE_MAP[id] ?? id),
    alerts: NO_ALERTS,
    battlePhase: 'battle',
  };
};

const playCascadeStepAudio = (
  step: ChainStep,
  stepIdx: number,
  totalSteps: number,
  opts: { streak: number; isRainbow: boolean; fighter: CharacterName }
) => {
  try {
    if (stepIdx === 0 && typeof band?.payout === 'function') {
      const tier = totalSteps >= 9 ? 2 : totalSteps >= 4 ? 1 : 0;
      band.payout({ combo: Math.max(1, opts.streak), tier, rainbow: opts.isRainbow });
    } else if (typeof band?.storyBeat === 'function') {
      band.storyBeat({ weaponId: step.weaponVoiceId, step: stepIdx, totalSteps });
    }

    if (step.sound === 'fighter' && typeof band?.fighterCall === 'function') {
      band.fighterCall(opts.fighter, 'signature');
    }

    if (typeof band?.cue === 'function') {
      if (stepIdx > 0) {
        band.cue('multStep', { slot: 0, amount: Math.min(12, stepIdx + 1) });
      }
      switch (step.sound) {
        case 'blast': {
          const slots = step.affectedSlots.slice(0, 6);
          band.cue('blast', {
            popDelaysMs: slots.map((_, i) => i * 22),
            popSlots: slots,
          });
          break;
        }
        case 'fire': {
          const slots = step.affectedSlots.slice(0, 5);
          band.cue('fire', {
            popDelaysMs: slots.map((_, i) => i * 24),
            popSlots: slots,
          });
          break;
        }
        case 'laser':
          band.cue('laser');
          break;
        case 'ricochet':
          band.cue('ricochet');
          break;
        case 'link':
          band.cue(step.damageDelta > 0 ? 'linksSnapped' : 'link');
          break;
        case 'coin':
          band.cue('coins', { amount: Math.max(2, step.coinsDelta || 4) });
          break;
        case 'rainbow':
          band.cue('rainbow');
          break;
        case 'clarity':
          band.cue('clarity');
          break;
        case 'shield':
          band.cue('shield');
          break;
        case 'drum':
          band.cue('warDrum');
          break;
        case 'echo':
          band.cue('boonGain');
          break;
        case 'holo':
        case 'luck':
          band.cue('twinkle');
          break;
        case 'anvil':
          band.cue('parry');
          break;
        case 'fighter':
          break;
        default:
          if (stepIdx > 0) band.cue('ding', { slot: stepIdx % 5 });
          break;
      }

      if (stepIdx === totalSteps - 1 && totalSteps >= 4) {
        band.cue('multSlam', { amount: Math.min(3, Math.floor(totalSteps / 3)), afterMs: 36 });
      }
    }
  } catch { /* audio optional in headless/test */ }
};

const computeCascadeDelaysMs = (steps: readonly ChainStep[], fastMode: boolean): number[] => {
  const delays: number[] = [];
  let acc = 0;
  for (let i = 0; i < steps.length; i++) {
    delays.push(acc);
    const s = steps[i];
    const isBigFx = s.vfx === 'explosion' || s.vfx === 'beam' || s.vfx === 'zap' || s.vfx === 'flame' || s.damageDelta >= 45;
    const stride = fastMode
      ? isBigFx ? 140 : i < 6 ? 100 : 80
      : isBigFx ? 275 : i < 6 ? 185 : 140;
    acc += stride;
  }
  return delays;
};

// ─── Bouncing Gear / Relic Chip ──────────────────────────────────────────────

const ContraptionChip: React.FC<{
  testID: string;
  icon: IconName;
  accent: string;
  label: string;
  scope?: LabEffectScope;
  count?: number;
  evolved?: boolean;
  isRelic?: boolean;
  activeBadge?: string | null;
  selected: boolean;
  reduced: boolean;
  onPress: () => void;
}> = memo(function ContraptionChip({
  testID,
  icon,
  accent,
  label,
  scope,
  count = 1,
  evolved = false,
  isRelic = false,
  activeBadge,
  selected,
  reduced,
  onPress,
}) {
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!activeBadge || reduced) {
      cancelAnimation(scale);
      scale.value = 1;
      return;
    }
    scale.value = 0.88;
    scale.value = withSequence(
      withTiming(SCALE.reward + 0.08, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }),
      withSpring(1, SPRING.snappy)
    );
    return () => cancelAnimation(scale);
  }, [activeBadge, reduced, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[st.chipOuter, animStyle]}>
      {!!activeBadge && (
        <View style={[st.floatingBadge, { backgroundColor: accent }]} pointerEvents="none">
          <Text style={st.floatingBadgeText} numberOfLines={1}>{activeBadge}</Text>
        </View>
      )}
      <TactilePressable
        testID={testID}
        onPress={onPress}
        style={[
          st.gearChip,
          isRelic && st.relicChip,
          { borderColor: activeBadge ? accent : evolved ? '#7C3AED' : selected ? INK : `${accent}77` },
          activeBadge ? { backgroundColor: `${accent}24`, borderWidth: 2 } : null,
          evolved && !activeBadge && { backgroundColor: '#F5F3FF' },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${label}${evolved ? ' (Evolved)' : ''}`}
      >
        <Icon name={icon} size={16} color={accent} noShadow />
        {scope && (
          <View
            pointerEvents="none"
            style={[st.scopeDot, { backgroundColor: LAB_SCOPE_MAP[scope].border }]}
          />
        )}
        {count > 1 && (
          <View style={st.countBadge}>
            <Text style={st.countBadgeText}>×{count}</Text>
          </View>
        )}
        {evolved && (
          <View style={st.evoStarBadge}>
            <Icon name="delapouite/sparkles" size={8.5} color="#FFFFFF" noShadow />
          </View>
        )}
      </TactilePressable>
    </Animated.View>
  );
});

// ─── Main Contraption Lab Component ──────────────────────────────────────────

export interface LabModeProps {
  onExit: () => void;
}

export const LabMode: React.FC<LabModeProps> = ({ onExit }) => {
  const insets = usePWASafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const [selectedFighter, setSelectedFighter] = useState<CharacterName>('Orange Tabby');
  const [run, setRun] = useState<LabRunState | null>(null);
  const [fight, setFight] = useState<LabFightState | null>(null);
  const [fastMode, setFastMode] = useState(false);
  const [chainIdx, setChainIdx] = useState(-1);
  const [chainPlaying, setChainPlaying] = useState(false);
  const [displayHp, setDisplayHp] = useState(0);
  const [runningDamage, setRunningDamage] = useState(0);
  const [runningCoins, setRunningCoins] = useState(0);
  const [manualHintIds, setManualHintIds] = useState<string[]>([]);
  const [inspectItem, setInspectItem] = useState<{ title: string; subtitle: string; body: string; accent: string; scope: LabEffectScope } | null>(null);
  const [hitNonce, setHitNonce] = useState(0);
  const [lastHitDmg, setLastHitDmg] = useState<number | null>(null);
  const [shieldNotice, setShieldNotice] = useState(false);
  const [lastFightId, setLastFightId] = useState<string | null>(null);
  const [funRating, setFunRating] = useState<FunRating | null>(null);
  const [funTags, setFunTags] = useState<FunTag[]>([]);
  const [drawerTab, setDrawerTab] = useState<LabDrawerTab | null>(null);

  // Real Main-Game Clair-Obscur Slow-Mo KO Finisher (`KillCamOverlay` + `setBulletTime`!)
  interface LabKillCamState {
    ignition: SetIgnition;
    isBoss: boolean;
    isElite: boolean;
    mistakes: number;
    heartsLeft: number;
    nextRunAfterWin: LabRunState;
  }
  const [killCam, setKillCam] = useState<LabKillCamState | null>(null);
  const killCamRef = useRef<LabKillCamState | null>(null);
  killCamRef.current = killCam;
  const killCamTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finisherHoldMs = useFinisherSlowMoHoldMs();
  const finisherNormalLeadMs = useFinisherNormalLeadMs();
  const finisherEaseMs = useFinisherSlowMoEaseMs();
  const finisherBannerDelayMs = useFinisherBannerDelayMs();

  // Real TrioEvo Main-Game "Dopamine Max" Anchors + Full-Screen Particle Stage!
  const anchors = useAnchors();
  const slotRef = useCallback((index: number) => anchors.ref(`slot:${index}`), [anchors]);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [dopamineBursts, setDopamineBursts] = useState<DopamineBurstPayload[]>([]);
  const [impactStamps, setImpactStamps] = useState<LabImpactStampSpec[]>([]);
  const [traitShiftNotice, setTraitShiftNotice] = useState<string | null>(null);
  const chainNonceRef = useRef(0);

  const handleStageLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      if (width > 0 && height > 0) {
        setStageSize(prev =>
          Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1 ? prev : { w: width, h: height }
        );
        anchors.measure();
      }
    },
    [anchors]
  );

  const emitStepDopamine = useCallback(
    (step: ChainStep, stepIdx: number, boardLen: number, isFinishingBlow: boolean, isRainbowMatch: boolean) => {
      const bundle = buildLabStepVfxBundle({
        step,
        stepIndex: stepIdx,
        chainNonce: chainNonceRef.current,
        anchors,
        boardLength: boardLen,
        isFinishingBlow,
        isRainbowMatch,
      });
      if (bundle.burst) {
        const b = bundle.burst;
        setDopamineBursts(prev => [...prev.slice(-18), b]);
      }
      if (bundle.stamp) {
        const stmp = bundle.stamp;
        setImpactStamps(prev => [...prev.slice(-6), stmp]);
        const prune = setTimeout(() => {
          setImpactStamps(prev => prev.filter(x => x.id !== stmp.id));
        }, 920);
        chainTimersRef.current.push(prune);
      }
      if (step.damageDelta > 0) {
        anchors.bump('foe');
      }
      if (step.sourceRef.startsWith('weapon:')) anchors.bump(`weapon:${step.sourceRef.slice(7)}`);
      else if (step.sourceRef.startsWith('relic:')) anchors.bump(`passive:${step.sourceRef.slice(6)}`);
      else if (step.sourceRef.startsWith('fighter:')) anchors.bump('fighter');
      return bundle.shakeAmplitude;
    },
    [anchors]
  );

  const chainTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const settleActionRef = useRef<(() => void) | null>(null);
  const enteredFightKeyRef = useRef<string | null>(null);
  const runRef = useRef<LabRunState | null>(null);
  const fightRef = useRef<LabFightState | null>(null);
  runRef.current = run;
  fightRef.current = fight;

  const shakeX = useSharedValue(0);
  const victoryZoom = useSharedValue(1);
  const triggerBoardShake = useCallback(
    (amplitude = 4.5) => {
      if (reducedMotion) return;
      cancelAnimation(shakeX);
      shakeX.value = withSequence(
        withTiming(-amplitude, { duration: 28, easing: EASE.move }),
        withTiming(amplitude * 0.85, { duration: 32, easing: EASE.move }),
        withTiming(-amplitude * 0.45, { duration: 32, easing: EASE.move }),
        withTiming(0, { duration: 40, easing: EASE.enterSoft })
      );
    },
    [reducedMotion, shakeX]
  );
  const boardShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));
  const stageZoomStyle = useAnimatedStyle(() => ({
    transform: [{ scale: victoryZoom.value }],
  }));

  const clearKillCamTimer = useCallback(() => {
    if (killCamTimerRef.current !== null) {
      clearTimeout(killCamTimerRef.current);
      killCamTimerRef.current = null;
    }
  }, []);

  const clearChainTimers = useCallback(() => {
    chainTimersRef.current.forEach(clearTimeout);
    chainTimersRef.current = [];
  }, []);

  const completeKillCam = useCallback(() => {
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    const pending = killCamRef.current;
    killCamRef.current = null;
    setKillCam(null);
    if (pending) {
      setRun(pending.nextRunAfterWin);
      setFight(null);
      setDopamineBursts([]);
      setImpactStamps([]);
    }
  }, [clearKillCamTimer, victoryZoom]);

  const handleKillCamImpact = useCallback(() => {
    const cur = killCamRef.current;
    if (!cur || reducedMotion) return;
    triggerBoardShake(cur.isBoss ? 8 : 5.5);
    const holdDur = Math.max(400, finisherHoldMs) + (cur.isBoss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
    cancelAnimation(victoryZoom);
    victoryZoom.value = withSequence(
      withTiming(1.018, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
      withDelay(
        Math.max(120, holdDur - MS.hero * 0.72),
        withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.enterSoft })
      )
    );
  }, [finisherHoldMs, reducedMotion, triggerBoardShake, victoryZoom]);

  const triggerLabKillCam = useCallback(
    (res: ResolveLabMatchResult) => {
      if (killCamRef.current) return;
      clearKillCamTimer();
      setDrawerTab(null);
      setInspectItem(null);

      const fid = stageLabFight(res.run, res.fight, { outcome: 'won', endReason: 'ko' });
      setLastFightId(fid);
      setFunRating(null);
      setFunTags([]);

      const nextAfterWin = advanceAfterLabFloorWin(res.run, res.fight);
      const ignition = buildLabKillCamIgnition(res.fight, res.totalDamage, res.fight.lastChainId, res.isRainbow);
      const nextCam: LabKillCamState = {
        ignition,
        isBoss: res.fight.enemy.isBoss,
        isElite: res.fight.enemy.isElite,
        mistakes: res.fight.mistakes,
        heartsLeft: res.run.hearts,
        nextRunAfterWin: nextAfterWin,
      };
      killCamRef.current = nextCam;
      setKillCam(nextCam);

      const holdDur = Math.max(400, finisherHoldMs) + (nextCam.isBoss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
      const totalWaitMs = reducedMotion
        ? fxMs(SLOWMO_REDUCED_TOTAL_MS)
        : fxMs(finisherNormalLeadMs + holdDur + SLOWMO_RELEASE_MS + SLOWMO_SETTLE_PAD_MS);
      killCamTimerRef.current = setTimeout(completeKillCam, totalWaitMs);
    },
    [clearKillCamTimer, completeKillCam, finisherHoldMs, finisherNormalLeadMs, reducedMotion]
  );

  useEffect(() => () => {
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(shakeX);
    cancelAnimation(victoryZoom);
    try {
      commitLabFight('lab_unmount');
      band.leaveFight();
      band.releaseScreenMusic('camp', 180);
    } catch { /* audio/analytics optional */ }
  }, [clearChainTimers, clearKillCamTimer, shakeX, victoryZoom]);

  // Real TrioEvo Music lifecycle: warm camp music in Setup/Shop, biome battle music in Fight!
  const phase = run?.phase ?? 'setup';
  const fightKey = run && fight && phase === 'fight' ? `${run.seed}-${fight.floor}` : null;
  const isKillCamActive = Boolean(killCam);

  useEffect(() => {
    try {
      if (phase === 'setup' || phase === 'shop') {
        enteredFightKeyRef.current = null;
        band.leaveFight();
        band.playScreenMusic('camp');
      } else if (phase === 'fight' && run && fight && fightKey) {
        if (enteredFightKeyRef.current !== fightKey) {
          enteredFightKeyRef.current = fightKey;
          band.enterFight(buildLabFightMood(run, fight, displayHp));
        } else if (!isKillCamActive) {
          band.setMood(buildLabFightMood(run, fight, displayHp));
        }
      } else if (phase === 'victory' || phase === 'defeat') {
        enteredFightKeyRef.current = null;
        band.finale(phase === 'victory');
      }
    } catch { /* audio optional in headless/test */ }
  }, [phase, fightKey, run, fight, displayHp, isKillCamActive]);

  const handleExitToMenu = useCallback(() => {
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    killCamRef.current = null;
    setKillCam(null);
    setDrawerTab(null);
    const curRun = runRef.current;
    const curFight = fightRef.current;
    if (curRun && curFight && curFight.status === 'playing' && curFight.matches > 0) {
      stageLabFight(curRun, curFight, { outcome: 'left', endReason: 'left' });
    }
    commitLabFight('lab_exit');
    onExit();
  }, [clearChainTimers, clearKillCamTimer, onExit, victoryZoom]);

  const startFighterRun = useCallback((fighter: CharacterName) => {
    commitLabFight('lab_new_run');
    sfx('confirm');
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    killCamRef.current = null;
    setKillCam(null);
    setDrawerTab(null);
    settleActionRef.current = null;
    const seed = Math.floor(Date.now() % 100000) || 4242;
    const fresh = createLabRunForFighter(fighter, seed);
    const { run: nextRun, fight: nextFight } = startLabFloor(fresh);
    try { band.fighterCall(nextRun.fighter, 'signature'); } catch { /* audio optional */ }
    setRun(nextRun);
    setFight(nextFight);
    setDisplayHp(nextFight.foeHp);
    setChainIdx(-1);
    setChainPlaying(false);
    setRunningDamage(0);
    setRunningCoins(0);
    setManualHintIds([]);
    setInspectItem(null);
    setShieldNotice(false);
    setLastFightId(null);
    setFunRating(null);
    setFunTags([]);
    setDopamineBursts([]);
    setImpactStamps([]);
    setTraitShiftNotice(null);
  }, [clearChainTimers, clearKillCamTimer, victoryZoom]);

  const handleSurpriseFighter = useCallback(() => {
    const randHero = LAB_FIGHTER_PASSIVES[Math.floor(Math.random() * LAB_FIGHTER_PASSIVES.length)].fighter;
    setSelectedFighter(randHero);
    startFighterRun(randHero);
  }, [startFighterRun]);

  const settleChainImmediately = useCallback(() => {
    if (settleActionRef.current) {
      const fn = settleActionRef.current;
      settleActionRef.current = null;
      fn();
    }
  }, []);

  const handleRateFight = useCallback((rating: FunRating | null, tags: FunTag[]) => {
    setFunRating(rating);
    setFunTags(tags);
    if (lastFightId) {
      rateLabFight(lastFightId, { funRating: rating, funTags: tags });
    }
  }, [lastFightId]);

  // Countdown timer (paused cleanly during chain playback, KillCam, Build/Receipt drawer, & backgrounding!)
  const isClockRunning = Boolean(
    appActive && run?.phase === 'fight' && fight?.status === 'playing' && !chainPlaying && !isKillCamActive && !drawerTab
  );
  useEffect(() => {
    if (!isClockRunning) return;
    const stopTrack = registerInterval('LabMode.clock');
    const iv = setInterval(() => {
      setFight(prev => {
        if (!prev || prev.status !== 'playing') return prev;
        const nextLeft = Math.max(0, prev.timeLeftMs - 250);
        if (nextLeft <= 0) {
          sfx('gameOver');
          const lostFight: LabFightState = { ...prev, timeLeftMs: 0, elapsedMs: prev.elapsedMs + 250, status: 'lost' };
          const curRun = runRef.current;
          if (curRun) {
            const lostRun: LabRunState = {
              ...curRun,
              phase: 'defeat',
              lastFloorNumber: lostFight.floor,
              lastFloorEnemyName: lostFight.enemy.name,
              lastFloorHistory: [...lostFight.matchHistory],
              lastFloorSourceDamage: { ...lostFight.sourceDamage },
              lastFloorSourceCoins: { ...lostFight.sourceCoins },
              lastFloorSourceTriggers: { ...lostFight.sourceTriggers },
            };
            const fid = stageLabFight(lostRun, lostFight, { outcome: 'lost', endReason: 'timeout' });
            setLastFightId(fid);
            setFunRating(null);
            setFunTags([]);
            setRun(lostRun);
          } else {
            setRun(r => (r ? { ...r, phase: 'defeat' } : r));
          }
          return lostFight;
        }
        return { ...prev, timeLeftMs: nextLeft, elapsedMs: prev.elapsedMs + 250 };
      });
    }, 250);
    return () => { clearInterval(iv); stopTrack(); };
  }, [isClockRunning]);

  const handleOpenDrawer = useCallback(
    (tab: LabDrawerTab) => {
      if (killCamRef.current) return;
      sfx('click');
      setInspectItem(null);
      settleChainImmediately();
      setDrawerTab(tab);
    },
    [settleChainImmediately]
  );

  const handleMatch = useCallback((affectedCards: Card[]) => {
    if (!run || !fight || fight.status !== 'playing' || killCamRef.current) return;
    settleChainImmediately();
    setManualHintIds([]);
    setInspectItem(null);
    setShieldNotice(false);

    const trio = affectedCards.slice(0, 3);
    const hpBefore = fight.foeHp;
    const res = resolveLabMatch(run, fight, trio);
    if (!res.valid) return;

    setRun(res.run);
    setFight(res.fight);
    anchors.measure();
    chainNonceRef.current += 1;

    if (res.fight.traitShiftBanner) {
      setTraitShiftNotice(res.fight.traitShiftBanner);
      const clearBanner = setTimeout(() => setTraitShiftNotice(null), 3200);
      chainTimersRef.current.push(clearBanner);
    }

    const steps = res.steps;
    if (steps.length === 0) {
      setDisplayHp(res.fight.foeHp);
      return;
    }

    const finalizeChain = () => {
      clearChainTimers();
      settleActionRef.current = null;
      setChainIdx(steps.length - 1);
      setChainPlaying(false);
      setDisplayHp(res.fight.foeHp);
      setRunningDamage(res.totalDamage);
      setRunningCoins(res.totalCoins);
      if (res.foeDefeated && !killCamRef.current) {
        // Player skipped midway or 1-step KO — fire finishing explosion + real slow-mo KillCam!
        const finalStep = steps[steps.length - 1];
        emitStepDopamine(finalStep, steps.length - 1, res.fight.board.length, true, res.isRainbow);
        triggerLabKillCam(res);
      }
    };

    if (reducedMotion || steps.length === 1) {
      playCascadeStepAudio(steps[0], 0, steps.length, {
        streak: res.fight.streak,
        isRainbow: res.isRainbow,
        fighter: res.run.fighter,
      });
      const shakeAmp = emitStepDopamine(steps[0], 0, res.fight.board.length, res.foeDefeated, res.isRainbow);
      if (shakeAmp > 0) triggerBoardShake(shakeAmp);
      setHitNonce(n => n + 1);
      setLastHitDmg(res.totalDamage);
      clearChainTimers();
      settleActionRef.current = null;
      setChainIdx(steps.length - 1);
      setChainPlaying(false);
      setDisplayHp(res.fight.foeHp);
      setRunningDamage(res.totalDamage);
      setRunningCoins(res.totalCoins);
      if (res.foeDefeated) {
        triggerLabKillCam(res);
      }
      return;
    }

    setChainPlaying(true);
    settleActionRef.current = finalizeChain;
    const delays = computeCascadeDelaysMs(steps, fastMode);
    let cumDmg = 0;
    let cumCoins = 0;

    steps.forEach((step, idx) => {
      const dmgAtStep = (cumDmg += step.damageDelta);
      const coinsAtStep = (cumCoins += step.coinsDelta);
      const isFinishingStep = res.foeDefeated && idx === steps.length - 1;
      const t = setTimeout(() => {
        setChainIdx(idx);
        setRunningDamage(dmgAtStep);
        setRunningCoins(coinsAtStep);
        setDisplayHp(Math.max(0, hpBefore - dmgAtStep));
        playCascadeStepAudio(step, idx, steps.length, {
          streak: res.fight.streak,
          isRainbow: res.isRainbow,
          fighter: res.run.fighter,
        });
        const shakeAmp = emitStepDopamine(step, idx, res.fight.board.length, isFinishingStep, res.isRainbow);
        if (step.damageDelta > 0) {
          setHitNonce(n => n + 1);
          setLastHitDmg(step.damageDelta);
        }
        if (shakeAmp > 0) {
          triggerBoardShake(shakeAmp);
        } else if (idx === steps.length - 1 && steps.length >= 5) {
          triggerBoardShake(4);
        }
        if (isFinishingStep) {
          // Immediately engage KillCamOverlay so its ~160ms normal-speed lead catches these fresh explosion particles in bullet-time slow-mo!
          clearChainTimers();
          settleActionRef.current = null;
          setChainPlaying(false);
          setDisplayHp(0);
          setRunningDamage(res.totalDamage);
          setRunningCoins(res.totalCoins);
          triggerLabKillCam(res);
        } else if (idx === steps.length - 1) {
          const endTimer = setTimeout(finalizeChain, fastMode ? 130 : 230);
          chainTimersRef.current.push(endTimer);
        }
      }, delays[idx]);
      chainTimersRef.current.push(t);
    });
  }, [run, fight, fastMode, reducedMotion, anchors, clearChainTimers, emitStepDopamine, settleChainImmediately, triggerBoardShake, triggerLabKillCam]);

  const handleInvalidSelection = useCallback(() => {
    if (!run || !fight || fight.status !== 'playing') return;
    const res = applyLabMistake(run, fight);
    setRun(res.run);
    setFight(res.fight);
    if (res.shielded) {
      try { band.cue('shield'); } catch { sfx('confirm'); }
      triggerHaptic('medium');
      setShieldNotice(true);
      const t = setTimeout(() => setShieldNotice(false), 1400);
      chainTimersRef.current.push(t);
    } else {
      try { band.cue('hurt'); } catch { sfx('hurt'); }
      triggerHaptic('error');
      triggerBoardShake(6);
      if (res.defeated) {
        const fid = stageLabFight(res.run, res.fight, { outcome: 'lost', endReason: 'hearts' });
        setLastFightId(fid);
        setFunRating(null);
        setFunTags([]);
      }
    }
  }, [run, fight, triggerBoardShake]);

  const handleUseHint = useCallback(() => {
    if (!run || !fight || run.hints <= 0 || fight.status !== 'playing') return;
    const sets = allSets(fight.board, fight.activeAttributes);
    if (sets.length === 0) return;
    try { band.cue('hint'); } catch { sfx('hint'); }
    setManualHintIds(sets[0].map(c => c.id));
    setRun(prev => (prev ? { ...prev, hints: Math.max(0, prev.hints - 1) } : prev));
    setFight(prev => (prev ? { ...prev, hintsUsed: prev.hintsUsed + 1 } : prev));
  }, [run, fight]);

  const handleStartNextFloor = useCallback(() => {
    if (!run) return;
    commitLabFight('lab_next_floor');
    sfx('confirm');
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    killCamRef.current = null;
    setKillCam(null);
    setDrawerTab(null);
    const { run: nextRun, fight: nextFight } = startLabFloor(run);
    setRun(nextRun);
    setFight(nextFight);
    setDisplayHp(nextFight.foeHp);
    setChainIdx(-1);
    setChainPlaying(false);
    setRunningDamage(0);
    setRunningCoins(0);
    setManualHintIds([]);
    setInspectItem(null);
    setShieldNotice(false);
    setLastFightId(null);
    setFunRating(null);
    setFunTags([]);
    setDopamineBursts([]);
    setImpactStamps([]);
    setTraitShiftNotice(null);
  }, [run, clearChainTimers, clearKillCamTimer, victoryZoom]);

  const liveStats = useMemo(() => (run ? computeLabLiveStats(run, fight) : null), [run, fight]);
  const activeStep: ChainStep | null = useMemo(() => {
    if (!fight || chainIdx < 0 || chainIdx >= fight.lastChain.length) return null;
    return fight.lastChain[chainIdx];
  }, [fight, chainIdx]);
  const livePlayingStep: ChainStep | null = chainPlaying ? activeStep : null;

  const visibleLiveAttrs = useMemo(
    () => (run && liveStats ? getVisibleLabAttributes(run, fight, liveStats, livePlayingStep) : []),
    [run, fight, liveStats, livePlayingStep]
  );

  const groupedRelics = useMemo(() => {
    if (!run) return [];
    const map = new Map<string, number>();
    for (const rid of run.relics) map.set(rid, (map.get(rid) ?? 0) + 1);
    return [...map.entries()].map(([id, count]) => ({ id, count, def: LAB_RELIC_MAP.get(id)! })).filter(x => Boolean(x.def));
  }, [run]);

  const selectedPassive = useMemo(
    () => getLabFighterPassive(selectedFighter),
    [selectedFighter]
  );

  const containerStyle = [
    st.root,
    { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
  ];

  // ── 1. Authentic Brotato 1:1 Character Select (Pick Hero + 2 Starter Weapons -> GO!) ─
  if (!run || run.phase === 'setup') {
    const starterWeapons = selectedPassive.starterWeapons
      .map(wid => LAB_WEAPON_MAP.get(wid))
      .filter((w): w is NonNullable<typeof w> => Boolean(w));

    return (
      <View style={containerStyle} testID="lab-setup-screen">
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <ScrollView contentContainerStyle={st.setupContent} showsVerticalScrollIndicator={false}>
          <View style={st.setupHeaderRow}>
            <TactilePressable onPress={handleExitToMenu} style={st.backBtn} testID="lab-back-menu">
              <Icon name="lorc/return-arrow" size={14} color={INK} noShadow />
              <Text style={st.backBtnText}>Main Menu</Text>
            </TactilePressable>
            <TactilePressable
              onPress={handleSurpriseFighter}
              style={st.surpriseBtn}
              testID="lab-surprise-fighter"
            >
              <Icon name="delapouite/rolling-dices" size={14} color="#FFFDF7" noShadow />
              <Text style={st.surpriseBtnText}>RANDOM HERO</Text>
            </TactilePressable>
          </View>

          <View style={st.setupTitleBlock}>
            <Text style={st.setupTitle}>CONTRAPTION LAB</Text>
            <Text style={st.setupSub}>
              Pick a character — each starts with 1 passive &amp; 2 signature weapons. Draft Brotato combos in the Shop!
            </Text>
          </View>

          {/* Compact 5×3 Brotato Character Grid — All 15 Heroes Visible At Once! */}
          <View style={st.fighterGrid} testID="lab-fighter-grid">
            {LAB_FIGHTER_PASSIVES.map(fp => {
              const selected = selectedFighter === fp.fighter;
              return (
                <TactilePressable
                  key={fp.fighter}
                  testID={`lab-fighter-${fp.id}`}
                  onPress={() => {
                    sfx('click');
                    try { band.fighterCall(fp.fighter, 'signature'); } catch { /* audio optional */ }
                    setSelectedFighter(fp.fighter);
                  }}
                  style={[
                    st.fighterTile,
                    selected && { backgroundColor: fp.accent, borderColor: INK, borderWidth: 2 },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Select ${fp.fighter}`}
                >
                  <FighterAvatar
                    character={fp.fighter}
                    size={38}
                    mood={selected ? 'victory' : 'idle'}
                    lightweight
                    paperCutout
                  />
                  <Text
                    style={[st.fighterChipName, selected && st.fighterChipNameActive]}
                    numberOfLines={1}
                  >
                    {shortFighterLabel(fp.fighter)}
                  </Text>
                </TactilePressable>
              );
            })}
          </View>

          {/* Selected Character Brotato Loadout Card (Passive + 2 Starter Weapons + Scope Badges!) */}
          <View
            style={[st.loadoutCard, PAPER_SHADOW.md, { borderColor: `${selectedPassive.accent}AA` }]}
            testID="lab-hero-loadout"
          >
            <View style={st.loadoutTopRow}>
              <View style={[st.loadoutAvatarBox, { borderColor: `${selectedPassive.accent}88` }]}>
                <FighterAvatar
                  character={selectedPassive.fighter}
                  size={52}
                  mood="victory"
                  lightweight
                  paperCutout
                />
              </View>
              <View style={st.loadoutHeaderCol}>
                <View style={st.loadoutNameRow}>
                  <Text style={st.loadoutHeroName} numberOfLines={1}>{selectedPassive.fighter}</Text>
                  <View style={[st.heroPreviewBadge, { backgroundColor: `${selectedPassive.accent}20` }]}>
                    <Text style={[st.heroPreviewBadgeText, { color: selectedPassive.accent }]}>
                      {selectedPassive.badge.toUpperCase()}
                    </Text>
                  </View>
                </View>
                <View style={st.loadoutPassiveHead}>
                  <Text style={[st.loadoutPassiveTitle, { color: selectedPassive.accent }]} numberOfLines={1}>
                    {selectedPassive.title}
                  </Text>
                  <LabScopeBadge scope={selectedPassive.scope} compact />
                </View>
              </View>
            </View>

            <Text style={st.loadoutPassiveDesc}>{selectedPassive.summary}</Text>

            {/* Starting Perks Strip */}
            <View style={st.starterPerksRow}>
              <View style={st.starterPerkGold}>
                <Icon name="lorc/crown-coin" size={11} color="#A16207" noShadow />
                <Text style={st.starterPerkText}>{selectedPassive.starterCoins}¢</Text>
              </View>
              {(selectedPassive.starterLinks ?? 0) > 0 && (
                <View style={st.starterPerkTeal}>
                  <Icon name="lorc/linked-rings" size={11} color="#0F766E" noShadow />
                  <Text style={st.starterPerkText}>+{selectedPassive.starterLinks} Start Link{(selectedPassive.starterLinks ?? 0) > 1 ? 's' : ''}</Text>
                </View>
              )}
              {(selectedPassive.starterSlotPower ?? []).length > 0 && (
                <View style={st.starterPerkAmber}>
                  <Icon name="lorc/anvil" size={11} color="#B45309" noShadow />
                  <Text style={st.starterPerkText}>+{selectedPassive.starterSlotPower![0].power} Center Slot</Text>
                </View>
              )}
              {selectedPassive.fighter === 'Panda' && (
                <View style={st.starterPerkRed}>
                  <Text style={st.starterPerkRedText}>6 Max ♥</Text>
                </View>
              )}
            </View>

            {/* 2 Signature Starter Weapons with Crystal-Clear ALL RUN / THIS WAVE Badges! */}
            <View style={st.starterWeaponsBlock}>
              <Text style={st.starterWeaponsLabel}>STARTER WEAPONS ({starterWeapons.length})</Text>
              {starterWeapons.map(w => (
                <View key={w.id} style={st.starterWeaponRow} testID={`lab-starter-weapon-${w.id}`}>
                  <View style={[st.starterWeaponIcon, { borderColor: `${w.accent}77` }]}>
                    <Icon name={w.icon} size={18} color={w.accent} noShadow />
                  </View>
                  <View style={st.starterWeaponCol}>
                    <View style={st.starterWeaponTop}>
                      <Text style={st.starterWeaponName} numberOfLines={1}>{w.name}</Text>
                      <LabScopeBadge scope={w.scope} compact />
                      {w.tradeoffLabel && (
                        <View style={st.starterTradeoffPill}>
                          <Text style={st.starterTradeoffText}>{w.tradeoffLabel}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={st.starterWeaponDesc}>{w.summary}</Text>
                  </View>
                </View>
              ))}
            </View>

            <LabScopeLegend />
          </View>

          {/* 1-Tap Brotato GO CTA */}
          <TactilePressable
            testID="lab-start-run"
            onPress={() => startFighterRun(selectedPassive.fighter)}
            style={[st.startRunBtn, PAPER_SHADOW.md, { backgroundColor: '#0F766E', borderColor: '#134E4A' }]}
          >
            <Icon name="lorc/crossed-swords" size={18} color="#FFFDF7" noShadow />
            <Text style={st.startRunBtnText}>
              PLAY AS {selectedPassive.fighter.toUpperCase()}
            </Text>
          </TactilePressable>
        </ScrollView>
      </View>
    );
  }

  // ── 2. Brotato Shop & Persistent Board Blueprint ──────────────────────────
  if (run.phase === 'shop') {
    return (
      <View style={containerStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabShopView
          run={run}
          funRating={funRating}
          funTags={funTags}
          onRateFight={handleRateFight}
          onBuyOffer={idx => {
            try { band.cue('register'); } catch { sfx('coin'); }
            setRun(prev => (prev ? buyLabShopOffer(prev, idx) : prev));
          }}
          onToggleLock={idx => {
            sfx('click');
            setRun(prev => (prev ? toggleLabShopLock(prev, idx) : prev));
          }}
          onReroll={() => {
            try { band.cue('reelSpin'); } catch { sfx('click'); }
            setRun(prev => (prev ? rerollLabShop(prev) : prev));
          }}
          onForgeSlot={slot => {
            try { band.cue('parry'); } catch { sfx('confirm'); }
            setRun(prev => (prev ? forgeLabBoardSlot(prev, slot) : prev));
          }}
          onForgeLink={() => {
            try { band.cue('link'); } catch { sfx('confirm'); }
            setRun(prev => (prev ? forgeLabStartingLink(prev) : prev));
          }}
          onEvolveWeapon={wid => {
            try { band.cue('levelUp'); } catch { sfx('levelup'); }
            setRun(prev => (prev ? evolveLabWeapon(prev, wid) : prev));
          }}
          onHeal={() => {
            sfx('heart');
            setRun(prev => (prev ? healLabRun(prev) : prev));
          }}
          onOpenBuild={() => handleOpenDrawer('build')}
          onOpenBreakdown={() => handleOpenDrawer('breakdown')}
          onNextFloor={handleStartNextFloor}
          onExit={handleExitToMenu}
        />
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={null}
          onClose={() => setDrawerTab(null)}
        />
      </View>
    );
  }

  // ── 3. Victory / Defeat Recap ─────────────────────────────────────────────
  if (run.phase === 'victory' || run.phase === 'defeat') {
    const won = run.phase === 'victory';
    return (
      <View style={containerStyle} testID={`lab-${run.phase}-screen`}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <ScrollView contentContainerStyle={st.endContent}>
          <View style={[st.endCard, PAPER_SHADOW.md]}>
            <FighterAvatar character={run.fighter} size={64} mood={won ? 'victory' : 'defeat'} lightweight paperCutout />
            <Text style={st.endTitle}>{won ? 'CONTRAPTION VICTORY!' : 'RUN ENDED'}</Text>
            <Text style={st.endSub}>
              {won
                ? `${run.fighter} cleared all ${LAB_FINAL_FLOOR} floors — zero cheap spikes!`
                : `${run.fighter} reached Floor ${run.floor} · ${run.stats.floorsCleared} floors cleared.`}
            </Text>
            <View style={st.endStatsGrid}>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalDamage}</Text><Text style={st.endStatLbl}>Total DMG</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.biggestChainDamage}</Text><Text style={st.endStatLbl}>Best Chain</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.longestChainSteps}</Text><Text style={st.endStatLbl}>Max Steps</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalBlasts + run.stats.totalLasers + run.stats.totalRicochets}</Text><Text style={st.endStatLbl}>Procs</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalLinksSnapped}</Text><Text style={st.endStatLbl}>Links Pop</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.relics.length}</Text><Text style={st.endStatLbl}>Relics</Text></View>
            </View>

            {/* PostHog Fun Rating Prompt on Victory / Defeat */}
            <View style={st.endFunWrap}>
              <RoundFunPrompt
                title="How fun was this Contraption run?"
                rating={funRating}
                tags={funTags}
                onChange={handleRateFight}
                testIDPrefix="lab-fun"
              />
            </View>

            <View style={st.endButtons}>
              <View style={st.endInspectRow}>
                <TactilePressable
                  testID="lab-end-build-btn"
                  onPress={() => handleOpenDrawer('build')}
                  style={st.endInspectBtn}
                >
                  <Icon name="lorc/gems" size={14} color="#0F766E" noShadow />
                  <Text style={st.endInspectBtnText} numberOfLines={1}>My Build ({run.weapons.length + run.relics.length})</Text>
                </TactilePressable>
                {run.lastFloorHistory.length > 0 && (
                  <TactilePressable
                    testID="lab-end-breakdown-btn"
                    onPress={() => handleOpenDrawer('breakdown')}
                    style={st.endReceiptBtn}
                  >
                    <Icon name="lorc/scroll-unfurled" size={14} color="#B45309" noShadow />
                    <Text style={st.endReceiptBtnText} numberOfLines={1}>Match Receipt</Text>
                  </TactilePressable>
                )}
              </View>
              {won && (
                <TactilePressable
                  testID="lab-continue-endless"
                  onPress={() => {
                    commitLabFight('lab_endless');
                    sfx('confirm');
                    setRun(prev => (prev ? continueLabEndless(prev) : prev));
                  }}
                  style={[st.primaryBtn, { backgroundColor: '#7C3AED', borderColor: '#4C1D95' }]}
                >
                  <Text style={st.primaryBtnText}>CONTINUE TO ENDLESS (FLOOR 7+)</Text>
                </TactilePressable>
              )}
              <TactilePressable
                testID="lab-play-again"
                onPress={() => {
                  commitLabFight('lab_play_again');
                  setRun(null);
                  setFight(null);
                }}
                style={st.primaryBtn}
              >
                <Text style={st.primaryBtnText}>PICK ANOTHER HERO</Text>
              </TactilePressable>
              <TactilePressable testID="lab-end-menu" onPress={handleExitToMenu} style={st.secondaryBtn}>
                <Text style={st.secondaryBtnText}>Back to Main Menu</Text>
              </TactilePressable>
            </View>
          </View>
        </ScrollView>
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={fight}
          onClose={() => setDrawerTab(null)}
        />
      </View>
    );
  }

  // ── 4. Live Battle Screen ─────────────────────────────────────────────────
  if (!fight || !liveStats) return null;

  const hpPct = Math.max(0, Math.min(100, (displayHp / Math.max(1, fight.foeMaxHp)) * 100));
  const secsLeft = Math.ceil(fight.timeLeftMs / 1000);
  const clockColor = secsLeft <= 15 ? '#DC2626' : INK;
  const fighterPassive = getLabFighterPassive(run.fighter);
  const fighterFiring = livePlayingStep?.sourceRef === `fighter:${run.fighter}`;

  return (
    <AnchorsProvider value={anchors}>
      <View
        style={containerStyle}
        ref={anchors.rootRef}
        onLayout={handleStageLayout}
        collapsable={false}
        testID="lab-fight-screen"
      >
        <PaperTextureLayer tone="cream" opacity={0.42} />

        <Animated.View style={[st.stageZoomWrap, stageZoomStyle]}>
        <ScrollView
          style={st.fightScroll}
          contentContainerStyle={st.fightContent}
          showsVerticalScrollIndicator={false}
          onScrollEndDrag={() => anchors.measure()}
          onMomentumScrollEnd={() => anchors.measure()}
        >
          {/* Top HUD Bar */}
          <View style={st.topHud}>
            <TactilePressable onPress={handleExitToMenu} style={st.hudBackBtn} testID="lab-fight-exit">
              <Icon name="lorc/return-arrow" size={13} color={INK} noShadow />
            </TactilePressable>
            <View style={st.floorTag}>
              <Text style={st.floorTagText} numberOfLines={1}>{fight.enemy.title}</Text>
            </View>
            <View style={st.hudPills}>
              {fight.shields > 0 && (
                <View style={st.hudShieldPill} testID="lab-hud-shields">
                  <Icon name="lorc/checked-shield" size={12} color="#15803D" noShadow />
                  <Text style={st.hudShieldText}>{fight.shields}</Text>
                </View>
              )}
              <View style={st.hudHeartPill}>
                <Icon name="lorc/shining-heart" size={12} color="#DC2626" noShadow />
                <Text style={st.hudHeartText}>{run.hearts}</Text>
              </View>
              <View style={st.hudCoinPill} ref={anchors.ref('coins')} collapsable={false} testID="lab-hud-coins">
                <Icon name="lorc/crown-coin" size={12} color="#A16207" noShadow />
                <Text style={st.hudCoinText}>{run.coins}¢</Text>
              </View>
              <View style={st.hudTimePill}>
                <Text style={[st.hudTimeText, { color: clockColor }]}>{secsLeft}s</Text>
              </View>
              <TactilePressable
                testID="lab-hint-btn"
                onPress={handleUseHint}
                disabled={run.hints <= 0}
                style={[st.hudHintBtn, run.hints <= 0 && { opacity: 0.4 }]}
              >
                <Icon name="lorc/sheikah-eye" size={12} color="#0284C7" noShadow />
                <Text style={st.hudHintText}>{run.hints}</Text>
              </TactilePressable>
            </View>
          </View>

          {/* Compact Battle Stage (Tappable Fighter Avatar + Enemy + HP Bar + Active Traits) */}
          <View style={[st.stageBar, PAPER_SHADOW.sm]}>
            <View ref={anchors.ref('fighter')} collapsable={false}>
              <TactilePressable
                testID="lab-fighter-stage-btn"
                onPress={() => {
                  sfx('click');
                  setInspectItem(prev =>
                    prev?.title === `${run.fighter} · ${fighterPassive.title}`
                      ? null
                      : {
                          title: `${run.fighter} · ${fighterPassive.title}`,
                          subtitle: `HERO PASSIVE · ${fighterPassive.badge.toUpperCase()}`,
                          body: fighterPassive.summary,
                          accent: fighterPassive.accent,
                          scope: fighterPassive.scope,
                        }
                  );
                }}
                style={st.avatarWrap}
                accessibilityRole="button"
                accessibilityLabel={`Inspect ${run.fighter} passive`}
              >
                <FighterAvatar
                  character={run.fighter}
                  size={58}
                  mood={fighterFiring || chainPlaying ? 'victory' : 'idle'}
                  lightweight
                  paperCutout
                  showStandeeBase
                />
                {fighterFiring && livePlayingStep && (
                  <View style={[st.fighterStageBadge, { backgroundColor: fighterPassive.accent }]}>
                    <Text style={st.floatingBadgeText} numberOfLines={1}>{livePlayingStep.badge}</Text>
                  </View>
                )}
              </TactilePressable>
            </View>

            <View style={st.hpColumn}>
              <View style={st.hpTitleRow}>
                <Text style={st.enemyNameText} numberOfLines={1}>{fight.enemy.name}</Text>
                <Text style={st.hpNumbersText} testID="lab-enemy-hp">
                  {displayHp} / {fight.foeMaxHp}
                </Text>
              </View>
              <View style={st.hpTrack}>
                <View style={[st.hpFill, { width: `${hpPct}%` }]} />
              </View>
              <View style={st.stageStatusRow} testID="lab-active-traits">
                {fight.activeAttributes.map(attr => {
                  const tm = TRAIT_CHIP_META[attr];
                  return (
                    <View key={attr} style={[st.traitChip, { backgroundColor: tm.bg, borderColor: `${tm.color}66` }]}>
                      <Text style={[st.traitChipText, { color: tm.color }]}>{tm.label}</Text>
                    </View>
                  );
                })}
                {fight.activeAttributes.length >= 4 && (
                  <View style={st.veilBanner}>
                    <Text style={st.veilBannerText}>×{run.weapons.includes('prism-veil') ? (run.evolvedWeapons.includes('prism-veil') ? '2.25' : '1.75') : '1.6'}</Text>
                  </View>
                )}
                {fight.simplifiedTrait && (
                  <View style={st.clarityBanner}>
                    <Icon name="lorc/sheikah-eye" size={11} color="#0369A1" noShadow />
                    <Text style={st.clarityBannerText}>−{fight.simplifiedTrait.toUpperCase()} ({fight.clarityMatchesLeft})</Text>
                  </View>
                )}
                {shieldNotice && (
                  <View style={st.shieldNoticeBanner}>
                    <Icon name="lorc/checked-shield" size={11} color="#15803D" noShadow />
                    <Text style={st.shieldNoticeText}>SHIELD BLOCKED!</Text>
                  </View>
                )}
              </View>
              {traitShiftNotice && (
                <View style={st.shiftNoticeBanner} testID="lab-trait-shift-banner">
                  <Icon name="delapouite/prism" size={12} color="#FFFDF7" noShadow />
                  <Text style={st.shiftNoticeText} numberOfLines={1}>{traitShiftNotice}</Text>
                </View>
              )}
            </View>

            <View style={st.avatarWrap} ref={anchors.ref('foe')} collapsable={false}>
              <EnemyAvatar
                enemy={fight.enemy.enemy}
                size={60}
                hp={displayHp}
                maxHp={fight.foeMaxHp}
                hitReactionNonce={hitNonce}
                lastHitDamage={lastHitDmg}
                lightweight
                paperCutout
                showStandeeBase
              />
            </View>
          </View>

        {/* Progressive Live Stat Strip — Solid border = Carries All Run, Dashed = This Wave Only, +Xw = Temp Wave Boost! */}
        <View style={st.liveStatsRow} testID="lab-live-stats">
          {visibleLiveAttrs.map(attr => {
            const isLit = livePlayingStep?.highlightAttr === attr.id;
            const valueStr = formatLabStatValue(attr.id, liveStats, fight, true);
            const isOverflow = isLabStatOverflow(attr.id, liveStats);
            const tempBonus =
              attr.id === 'blast'
                ? liveStats.tempBlastBonusPct
                : attr.id === 'fire'
                  ? liveStats.tempFireBonusPct
                  : attr.id === 'laser'
                    ? liveStats.tempLaserBonusPct
                    : attr.id === 'ricochet'
                      ? liveStats.tempRicochetBonusPct
                      : attr.id === 'echo'
                        ? liveStats.tempEchoBonusPct
                        : 0;
            const isWaveOnly = attr.persistence === 'wave';
            return (
              <View
                key={attr.id}
                testID={`lab-stat-${attr.id}`}
                style={[
                  st.liveAttrChip,
                  { backgroundColor: isLit ? attr.color : attr.bg, borderColor: isOverflow ? '#EA580C' : isWaveOnly ? '#0284C7' : `${attr.color}66` },
                  isWaveOnly && st.liveAttrWaveOnly,
                  isOverflow && st.liveAttrOverflow,
                ]}
              >
                <Icon name={attr.icon} size={13} color={isLit ? '#FFFFFF' : attr.color} noShadow />
                <Text style={[st.liveAttrShort, { color: isLit ? '#FFFFFF' : attr.color }]}>{attr.short}</Text>
                <Text style={[st.liveAttrVal, { color: isLit ? '#FFFFFF' : INK }]}>{valueStr}</Text>
                {tempBonus > 0 && !isLit && (
                  <Text style={st.liveAttrWaveAdd}>+{tempBonus}w</Text>
                )}
              </View>
            );
          })}
        </View>

        {/* Weapon Belt + Brotato Converter Relic Rail + Full "My Build" Drawer Button */}
        <View style={st.gearRailRow} testID="lab-gear-rail">
          <TactilePressable
            testID="lab-open-build"
            onPress={() => handleOpenDrawer('build')}
            style={st.buildDrawerBtn}
            accessibilityRole="button"
            accessibilityLabel={`Open My Build drawer (${run.weapons.length} weapons, ${run.relics.length} relics)`}
          >
            <Icon name="lorc/gems" size={13} color="#FFFDF7" noShadow />
            <Text style={st.buildDrawerBtnText}>
              {run.weapons.length}W·{run.relics.length}R
            </Text>
          </TactilePressable>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.gearRailScroll}>
            <ContraptionChip
              testID={`lab-belt-fighter-${fighterPassive.id}`}
              icon={fighterPassive.icon}
              accent={fighterPassive.accent}
              label={`${run.fighter} · ${fighterPassive.title}`}
              scope={fighterPassive.scope}
              activeBadge={fighterFiring ? livePlayingStep.badge : null}
              selected={inspectItem?.title === `${run.fighter} · ${fighterPassive.title}`}
              reduced={reducedMotion}
              onPress={() => {
                sfx('click');
                setInspectItem(prev =>
                  prev?.title === `${run.fighter} · ${fighterPassive.title}`
                    ? null
                    : {
                        title: `${run.fighter} · ${fighterPassive.title}`,
                        subtitle: `HERO PASSIVE · ${fighterPassive.badge.toUpperCase()}`,
                        body: fighterPassive.summary,
                        accent: fighterPassive.accent,
                        scope: fighterPassive.scope,
                      }
                );
              }}
            />
            <View style={st.railDivider} />
            {run.weapons.map(wid => {
              const w = LAB_WEAPON_MAP.get(wid);
              if (!w) return null;
              const evolved = run.evolvedWeapons.includes(wid);
              const isFiring = livePlayingStep?.sourceRef === `weapon:${wid}`;
              return (
                <View key={wid} ref={anchors.ref(`weapon:${wid}`)} collapsable={false}>
                  <ContraptionChip
                    testID={`lab-belt-weapon-${wid}`}
                    icon={w.icon}
                    accent={w.accent}
                    label={evolved ? w.evoName : w.name}
                    scope={w.scope}
                    evolved={evolved}
                    activeBadge={isFiring ? livePlayingStep.badge : null}
                    selected={inspectItem?.title === (evolved ? `${w.evoName} (Evolved)` : w.name)}
                    reduced={reducedMotion}
                    onPress={() => {
                      sfx('click');
                      const displayTitle = evolved ? `${w.evoName} (Evolved)` : w.name;
                      setInspectItem(prev =>
                        prev?.title === displayTitle
                          ? null
                          : {
                              title: displayTitle,
                              subtitle: evolved ? 'EVOLVED WEAPON' : 'BOARD WEAPON',
                              body: evolved ? w.evoSummary : w.summary,
                              accent: w.accent,
                              scope: w.scope,
                            }
                      );
                    }}
                  />
                </View>
              );
            })}
            {groupedRelics.length > 0 && <View style={st.railDivider} />}
            {groupedRelics.map(({ id, count, def }) => {
              const isFiring = livePlayingStep?.sourceRef === `relic:${id}`;
              return (
                <View key={id} ref={anchors.ref(`passive:${id}`)} collapsable={false}>
                  <ContraptionChip
                    testID={`lab-belt-relic-${id}`}
                    icon={def.icon}
                    accent={def.accent}
                    label={def.name}
                    scope={def.scope}
                    count={count}
                    isRelic
                    activeBadge={isFiring ? livePlayingStep.badge : null}
                    selected={inspectItem?.title === def.name}
                    reduced={reducedMotion}
                    onPress={() => {
                      sfx('click');
                      setInspectItem(prev =>
                        prev?.title === def.name
                          ? null
                          : {
                              title: def.name,
                              subtitle: `CONVERTER · ${def.bridgeLabel}`,
                              body: def.summary,
                              accent: def.accent,
                              scope: def.scope,
                            }
                      );
                    }}
                  />
                </View>
              );
            })}
          </ScrollView>
        </View>

        {/* Tap-to-Inspect 1-Sentence Tooltip + Persistence Scope Pill */}
        {inspectItem && (
          <TactilePressable
            onPress={() => setInspectItem(null)}
            style={[st.inspectBanner, { borderColor: inspectItem.accent }]}
            testID="lab-inspect-banner"
          >
            <View style={st.inspectTopRow}>
              <Text style={[st.inspectSub, { color: inspectItem.accent }]} numberOfLines={1}>{inspectItem.subtitle}</Text>
              <LabScopeBadge scope={inspectItem.scope} compact />
            </View>
            <Text style={st.inspectTitle}>{inspectItem.title}</Text>
            <Text style={st.inspectBody}>{inspectItem.body}</Text>
            <Text style={st.inspectScopeNote}>{LAB_SCOPE_MAP[inspectItem.scope].explain}</Text>
          </TactilePressable>
        )}

        {/* Balatro-Style Step-by-Step Causal Chain Ticker (Tap Total for Adventure-Style Match Receipt!) */}
        <LabChainTicker
          steps={fight.lastChain}
          visibleIndex={chainIdx}
          isPlaying={chainPlaying}
          runningDamage={runningDamage}
          runningCoins={runningCoins}
          matchCount={fight.matchHistory.length}
          fastMode={fastMode}
          onToggleFast={() => { sfx('click'); setFastMode(f => !f); }}
          onSkip={settleChainImmediately}
          onOpenBreakdown={() => handleOpenDrawer('breakdown')}
        />

          {/* Real GameBoard + BoardLinkTethers + Real Papercraft Card VFX Overlay */}
          <Animated.View
            ref={anchors.ref('board')}
            collapsable={false}
            onLayout={anchors.measure}
            style={[st.boardFrame, boardShakeStyle]}
            onTouchStart={chainPlaying ? settleChainImmediately : undefined}
          >
            <GameBoard
              cards={fight.board}
              onMatch={handleMatch}
              onInvalidSelection={handleInvalidSelection}
              onMatchStart={settleChainImmediately}
              playerStats={BASE_BOARD_STATS}
              weapons={EMPTY_WEAPONS}
              isPlayerTurn={fight.status === 'playing'}
              activeAttributes={fight.activeAttributes}
              connections={fight.connections}
              manualHintCardIds={manualHintIds}
              replacingCardIds={EMPTY_IDS}
              slotRef={slotRef}
              onSlotLayout={anchors.measure}
              quietRewards
              disableManualHint
              disableSleepyIdle
              columns={LAB_GRID_COLS}
            />
            <LabBoardOverlay
              boardLength={fight.board.length}
              slotPower={fight.slotPower}
              columns={LAB_GRID_COLS}
              activeStep={livePlayingStep}
            />
          </Animated.View>
        </ScrollView>
        </Animated.View>

        {/* Full-Screen Main-Game Dopamine Max Particle, Explosion, Laser & Lightning Stage! */}
        {stageSize.w > 0 && stageSize.h > 0 && (
          <View pointerEvents="none" style={st.dopamineOverlay} testID="lab-dopamine-stage">
            <DopamineCanvas
              bursts={dopamineBursts}
              width={stageSize.w}
              height={stageSize.h}
              active={phase === 'fight'}
              reduced={Boolean(reducedMotion)}
              edgeBounce
            />
            {impactStamps.map(sp => (
              <React.Fragment key={sp.id}>
                {(sp.isExplosion || sp.bigTier >= 2) && (
                  <Starburst
                    at={sp.at}
                    size={Math.min(126, 62 + sp.bigTier * 14)}
                    color={sp.color}
                    bigTier={sp.bigTier}
                    ms={260}
                  />
                )}
                <Stamp
                  at={sp.at}
                  text={sp.text}
                  unit="DMG"
                  topWord={sp.topWord}
                  topWordColor={sp.color}
                  color={sp.color}
                  tier={sp.tier}
                  bigTier={sp.bigTier}
                  lead={sp.bigTier >= 2 || sp.isExplosion}
                  maxX={stageSize.w}
                />
              </React.Fragment>
            ))}
          </View>
        )}

        {/* Real Main-Game Clair-Obscur Slow-Motion KO Finisher (`KillCamOverlay` + `setBulletTime`!) */}
        <KillCamOverlay
          ignition={killCam?.ignition ?? null}
          victory={Boolean(killCam)}
          endReason="defeated"
          mistakes={killCam?.mistakes ?? 0}
          hasHearts
          heartsLeft={killCam?.heartsLeft ?? run.hearts}
          isBoss={Boolean(killCam?.isBoss)}
          isElite={Boolean(killCam?.isElite)}
          impactDelayMs={finisherNormalLeadMs}
          holdMs={finisherHoldMs}
          bannerDelayMs={finisherBannerDelayMs}
          easeInMs={finisherEaseMs}
          cinemaMode="full"
          onImpact={handleKillCamImpact}
          onSkip={completeKillCam}
          anchors={anchors}
          stageSize={stageSize}
          enabled
          reduced={Boolean(reducedMotion)}
        />

        {/* Brotato "My Build" + Adventure-Style Match Breakdown Receipt Drawer (pauses clock!) */}
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={fight}
          onClose={() => setDrawerTab(null)}
        />
      </View>
    </AnchorsProvider>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7EFD8', position: 'relative' },
  setupContent: { padding: 16, paddingBottom: 38, gap: 13, maxWidth: 520, width: '100%', alignSelf: 'center' },
  setupHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  backBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingHorizontal: 11, paddingVertical: 6,
  },
  backBtnText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: INK },
  surpriseBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#7C3AED', borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#4C1D95',
    paddingHorizontal: 11, paddingVertical: 5.5,
  },
  surpriseBtnText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.5 },
  setupTitleBlock: { gap: 3 },
  setupTitle: { fontFamily: DISPLAY_FONT, fontSize: 23, fontWeight: '900', color: INK, letterSpacing: 0.7 },
  setupSub: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: '#4E341B' },
  fighterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'space-between',
  },
  fighterTile: {
    width: '18.5%',
    minWidth: 62,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    backgroundColor: '#FFFDF7',
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    paddingVertical: 5,
    paddingHorizontal: 3,
  },
  fighterChipName: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '800', color: INK, textAlign: 'center' },
  fighterChipNameActive: { color: '#FFFDF7' },
  heroPreviewBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  heroPreviewBadgeText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900' },
  loadoutCard: {
    backgroundColor: '#FFFDF7',
    borderRadius: 16,
    borderWidth: 2,
    borderBottomWidth: 4,
    padding: 12,
    gap: 8,
  },
  loadoutTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loadoutAvatarBox: {
    width: 58,
    height: 58,
    borderRadius: 14,
    borderWidth: 1.8,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadoutHeaderCol: { flex: 1, minWidth: 0, gap: 3 },
  loadoutNameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  loadoutHeroName: { fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', color: INK, flexShrink: 1 },
  loadoutPassiveHead: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  loadoutPassiveTitle: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', flexShrink: 1 },
  loadoutPassiveDesc: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: '#3F3022' },
  starterPerksRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  starterPerkGold: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FEF9C3', borderRadius: 7, borderWidth: 1, borderColor: '#CA8A04', paddingHorizontal: 7, paddingVertical: 2.5,
  },
  starterPerkTeal: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#CCFBF1', borderRadius: 7, borderWidth: 1, borderColor: '#0F766E', paddingHorizontal: 7, paddingVertical: 2.5,
  },
  starterPerkAmber: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FEF3C7', borderRadius: 7, borderWidth: 1, borderColor: '#D97706', paddingHorizontal: 7, paddingVertical: 2.5,
  },
  starterPerkRed: {
    backgroundColor: '#FEE2E2', borderRadius: 7, borderWidth: 1, borderColor: '#DC2626', paddingHorizontal: 7, paddingVertical: 2.5,
  },
  starterPerkText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: INK },
  starterPerkRedText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#991B1B' },
  starterWeaponsBlock: { gap: 6 },
  starterWeaponsLabel: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6, color: PAPER.inkMuted },
  starterWeaponRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FAF5E8',
    borderRadius: 11,
    borderWidth: 1.3,
    borderColor: '#DFCFAF',
    padding: 8,
  },
  starterWeaponIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1.5,
    backgroundColor: '#FFFDF7',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  starterWeaponCol: { flex: 1, minWidth: 0, gap: 2 },
  starterWeaponTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  starterWeaponName: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK, flexShrink: 1 },
  starterTradeoffPill: {
    backgroundColor: '#FFE4E6', borderRadius: 5, borderWidth: 1, borderColor: '#BE123C', paddingHorizontal: 5, paddingVertical: 1,
  },
  starterTradeoffText: { fontFamily: MONO_FONT, fontSize: 8, fontWeight: '900', color: '#9F1239' },
  starterWeaponDesc: { fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 15.5, fontWeight: '600', color: '#3F3022' },
  startRunBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  startRunBtnText: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.7 },
  stageZoomWrap: { flex: 1 },
  fightScroll: { flex: 1 },
  fightContent: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 18, gap: 6, maxWidth: 480, width: '100%', alignSelf: 'center' },
  topHud: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hudBackBtn: {
    width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftRim,
  },
  floorTag: { flex: 1, minWidth: 0 },
  floorTagText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: INK },
  hudPills: { flexDirection: 'row', alignItems: 'center', gap: 4.5 },
  hudShieldPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#DCFCE7', borderRadius: 8, borderWidth: 1.2, borderColor: '#15803D', paddingHorizontal: 6, paddingVertical: 3,
  },
  hudShieldText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#166534' },
  hudHeartPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#FEE2E2', borderRadius: 8, borderWidth: 1.2, borderColor: '#DC2626', paddingHorizontal: 6, paddingVertical: 3,
  },
  hudHeartText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#991B1B' },
  hudCoinPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#FEF9C3', borderRadius: 8, borderWidth: 1.2, borderColor: '#CA8A04', paddingHorizontal: 6, paddingVertical: 3,
  },
  hudCoinText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#713F12' },
  hudTimePill: {
    backgroundColor: '#FFFDF7', borderRadius: 8, borderWidth: 1.2, borderColor: PAPER.kraftRim, paddingHorizontal: 6, paddingVertical: 3,
  },
  hudTimeText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
  hudHintBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#E0F2FE', borderRadius: 8, borderWidth: 1.2, borderColor: '#0284C7', paddingHorizontal: 6, paddingVertical: 3,
  },
  hudHintText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#0369A1' },
  stageBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFDF7', borderRadius: 13, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  avatarWrap: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  fighterStageBadge: {
    position: 'absolute', bottom: -4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6, zIndex: 15,
  },
  hpColumn: { flex: 1, gap: 4 },
  hpTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  enemyNameText: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK, flexShrink: 1 },
  hpNumbersText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: '#B91C1C', fontVariant: ['tabular-nums'] },
  hpTrack: {
    height: 12, borderRadius: 6, backgroundColor: '#E2E8F0', borderWidth: 1.2, borderColor: '#94A3B8', overflow: 'hidden',
  },
  hpFill: { height: '100%', backgroundColor: '#DC2626', borderRadius: 5 },
  stageStatusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  clarityBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#E0F2FE', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
  },
  clarityBannerText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#0369A1' },
  veilBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#F3E8FF', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
  },
  veilBannerText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#6D28D9' },
  shieldNoticeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#DCFCE7', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
  },
  shieldNoticeText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#166534' },
  liveStatsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, paddingVertical: 1 },
  liveAttrChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: 8, borderWidth: 1.2, paddingHorizontal: 7.5, paddingVertical: 3.5,
  },
  liveAttrWaveOnly: { borderStyle: 'dashed' },
  liveAttrOverflow: { borderWidth: 2 },
  liveAttrShort: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900' },
  liveAttrVal: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
  liveAttrWaveAdd: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', color: '#0369A1' },
  gearRailRow: { minHeight: 58, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  buildDrawerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#0F766E', borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#134E4A',
    paddingHorizontal: 8, height: 34, flexShrink: 0,
  },
  buildDrawerBtnText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: '#FFFDF7' },
  gearRailScroll: { flexDirection: 'row', alignItems: 'flex-end', gap: 7, paddingTop: 22, paddingHorizontal: 6 },
  chipOuter: { position: 'relative', alignItems: 'center' },
  floatingBadge: {
    position: 'absolute', top: -18, zIndex: 20,
    paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 6,
  },
  floatingBadgeText: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', color: '#FFFFFF' },
  gearChip: {
    width: 34, height: 34, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5,
    backgroundColor: '#FFFDF7', alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  relicChip: { borderRadius: 17, backgroundColor: '#FFFBEB' },
  scopeDot: {
    position: 'absolute', bottom: -3, left: -3,
    width: 8, height: 8, borderRadius: 4,
    borderWidth: 1.2, borderColor: '#FFFDF7',
  },
  countBadge: {
    position: 'absolute', bottom: -4, right: -4,
    backgroundColor: INK, borderRadius: 999, paddingHorizontal: 4, paddingVertical: 0.5,
  },
  countBadgeText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', color: '#FFFDF7' },
  evoStarBadge: {
    position: 'absolute', top: -4, right: -4,
    width: 14, height: 14, borderRadius: 7, backgroundColor: '#7C3AED',
    alignItems: 'center', justifyContent: 'center',
  },
  railDivider: { width: 2, height: 24, backgroundColor: PAPER.kraftRim, borderRadius: 1, marginHorizontal: 2, marginBottom: 4 },
  inspectBanner: {
    backgroundColor: '#FFFDF7', borderRadius: 10, borderWidth: 1.8, paddingHorizontal: 10, paddingVertical: 7, gap: 2,
  },
  inspectTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  inspectSub: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4, flexShrink: 1 },
  inspectTitle: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: INK },
  inspectBody: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: '#3F3022' },
  inspectScopeNote: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.inkMuted, marginTop: 1 },
  boardFrame: { position: 'relative', width: '100%' },
  traitChip: {
    borderRadius: 5, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1,
  },
  traitChipText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', letterSpacing: 0.3 },
  shiftNoticeBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#7C3AED', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2.5,
  },
  shiftNoticeText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#FFFDF7', flexShrink: 1 },
  dopamineOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 45,
    overflow: 'visible',
  },
  endContent: { flexGrow: 1, justifyContent: 'center', padding: 18, maxWidth: 460, width: '100%', alignSelf: 'center' },
  endCard: {
    backgroundColor: '#FFFDF7', borderRadius: 18, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.kraftRim,
    padding: 20, alignItems: 'center', gap: 10,
  },
  endTitle: { fontFamily: DISPLAY_FONT, fontSize: 22, fontWeight: '900', color: INK },
  endSub: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', color: '#4E341B', textAlign: 'center' },
  endStatsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginVertical: 4 },
  endStatBox: {
    width: 96, backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.2, borderColor: PAPER.kraftRim,
    paddingVertical: 8, alignItems: 'center',
  },
  endStatNum: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: INK },
  endStatLbl: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '800', color: PAPER.inkMuted },
  endFunWrap: { width: '100%', marginVertical: 4 },
  endButtons: { width: '100%', gap: 8, marginTop: 4 },
  endInspectRow: { flexDirection: 'row', gap: 8 },
  endInspectBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: '#CCFBF1', borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#0F766E',
    paddingVertical: 9, paddingHorizontal: 8,
  },
  endInspectBtnText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: '#115E59' },
  endReceiptBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: '#FEF3C7', borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#D97706',
    paddingVertical: 9, paddingHorizontal: 8,
  },
  endReceiptBtnText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: '#78350F' },
  primaryBtn: {
    backgroundColor: '#0F766E', borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: '#134E4A',
    paddingVertical: 12, alignItems: 'center',
  },
  primaryBtnText: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.5 },
  secondaryBtn: {
    backgroundColor: PAPER.cream, borderRadius: 12, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingVertical: 10, alignItems: 'center',
  },
  secondaryBtnText: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: INK },
});

export default LabMode;
