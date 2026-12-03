/**
 * One fight. Wraps the shared GameBoard with the adventure HUD:
 * foe HP bar with running damage / combo / biggest-hit counters, hearts,
 * moves/clock, coins, XP, live passive chips, the weapon belt, evolution
 * rings, challenge ticker, coach marks, and level-up picks.
 *
 * What happens in the fight is SHOWN by the effects stage (src/adventure/fx):
 * every fresh event becomes a beat of a cascade that plays over the HUD and
 * the board, and the fight clock stands still while it plays.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useSharedValue, useAnimatedStyle, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardBoardProvider, type CardBoardOverlay } from '@/components/Card';
import GameBoard from '@/components/GameBoard';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { PauseAudioPills, SettingsSheet } from '@/components/SettingsSheet';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { WeaponAvatar } from '@/components/weapons';
import { useAppActive } from '@/hooks/useAppActive';
import { useCombatShake } from '@/hooks/useCombatShake';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { COLORS } from '@/utils/colors';
import {
  triggerEvolutionHaptic,
  triggerHealHaptic,
  triggerHurtHaptic,
  triggerImpactHaptic,
  triggerKoHaptic,
  triggerParryHaptic,
} from '@/utils/haptics';
import { formatCardTraitValue, formatChallengeText, getColorblindMode, useColorblind } from '@/utils/cardColors';
import { ACCESSIBLE, EASE, MS, OVERLAP, SPRING, STAYS } from '@/utils/motion';
import { recordComponentRender, registerInterval } from '@/utils/perfWatchdog';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { Card, CardReward, CharacterName, Weapon } from '@/types';
import { getAdjacentIndices, type WeaponEffectResult } from '@/utils/weaponEffects';
import { band, music, sfx } from '@/audio';
import { moodOf, playSounds, soundsFor } from '@/audio/fightAudio';
import type {
  AdventureSave,
  CoopCombatGiftKind,
  CoopCombatSession,
  FeatureFlag,
  LevelDef,
  ParryRequirement,
  PassiveId,
  RunEventType,
  RunReliefOptions,
  RunState,
  SynergyAttrId,
  SynergyCounters,
} from '../types';
import { activeEnemyCounters, computeStars, createRun, isSacrificeUnlocked, passiveTuningOf, runReducer, type RunAction, type RunOverrides } from '../engine/run';
import { BASE_PATIENCE_MS, MIN_PATIENCE_MS } from '../engine/passives';
import { boardHasCounterSet } from '../engine/parry';
import { randomSeed } from '../engine/rng';
import { FightRecorder, type FightTape } from '../engine/replay';
import { challengeProgress } from '../engine/challenges';
import { GearChips, gearModifiers, hasTrickGearChips } from './GearChips';
import { growthStacks } from '../data/weaponGrowth';
import { MECHANICS } from '../data/mechanics';
import { getBiome } from '../data/biomes';
import { FIGHTERS } from '../data/fighters';
import { MAIN_LEVELS } from '../data/levels';
import { STORY_RAIDER_TAUNTS } from '../data/story';
import { formatBattleTitle, formatVsFoe } from '../battleLabels';
import { comboWindowFor, getPassive, DEFAULT_COMBO_WINDOW_MS } from '../data/passives';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { getWeaponEvolution } from '../data/evolutions';
import { SURGE_RULES } from '../data/rules';
import { weaponLevelSuffix } from '../data/armory';
import { consecutiveLossesFor } from '../data/relief';
import { COACH_KEYS, type ResultApplication } from '../progress';
import {
  EVO_ALMOST_COACH_KEY,
  checksOfSet,
  computeLiveGuidance,
  describeSingleCardTraits,
  evoAlmostOnboardingCallout,
  explainInvalidPick,
  fightRemarks,
  foeMidFightBark,
  parryOnboardingCallout,
  resolvePracticeFeatures,
  resolvePracticeLevel,
  shouldShowDamageNumbers,
  shouldShowPassiveHud,
  showsTraitChecks,
  traitAddedBy,
} from '../coach';
import StageBackdrop from './StageBackdrop';
import StageBubble from './StageBubble';
import TraitChecks, { TRAIT_CHECKS_HEIGHT } from './TraitChecks';
import { EVOLUTION_CHASSIS, activeWeaponEvolutions } from '../engine/sources';
import { isCardSticky } from '../engine/cardPredicates';
import { Anchor, AnchorsProvider, EVENT_FX, EvolutionCutIn, FX_TIMING, FxStage, GearBelt, KillCamOverlay, MultiplierIgnition, SLOWMO_HOLD_MS, SLOWMO_IMPACT_DELAY_MS, SLOWMO_REDUCED_TOTAL_MS, SLOWMO_RELEASE_MS, SLOWMO_SETTLE_PAD_MS, fxClock, scriptFor, useAnchors, useFightFx, type Beat } from '../fx';
import type { EvolutionCutInEntry } from '../fx/EvolutionCutIn';
import { combatShakeKindOf, hitKindOf } from '../fx/catalog';
import { SLOWMO_BOSS_EXTRA_HOLD_MS, SLOWMO_BRISK_TOTAL_MS, resolveKillCamMode } from '../fx/KillCamOverlay';
import { evolutionIdOfEvent, flightFor } from '../fx/script';
import { counterForWeapon } from '../fx/GearBelt';
import { buildAllLiveEvolutions } from '../ui/evolutionViewModel';
import { beltSynergyAttrSetWithOrder } from '../loadout';
import { Banner } from '../fx/visuals';
import { Btn, CoinPill, DARK, Heart, INK, PopIn, TONE } from './ui';
import { EvolutionBanner, MegaFlash, type EvolutionBannerEntry } from './RunFx';
import DefeatFreezeOverlay, { resolveFatalSource } from './DefeatFreezeOverlay';
import DefeatOverlay from './DefeatOverlay';
import WeaponExplainer from './WeaponExplainer';
import HudInspector, { type HudInspectTarget } from './HudInspector';
import ParryIntentBar from './ParryIntentBar';
import CoopAllyHud from './CoopAllyHud';
import CoopCageOverlay from './CoopCageOverlay';
import { getDevOverrides, subscribeDevOverrides, type DevOverrides } from '../engine/devOverrides';
import FightDebugDrawer, { type FightDebugActions } from './FightDebugDrawer';
import TrainingLabBar, { type DummyMode, type TrainingLabActions } from './TrainingLabBar';
import { SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { useCombatSpotlights } from '@/spotlight/useCombatSpotlights';
import { samplePaceHpPct, type PaceTracePoint } from '@/social/protocol';

const TICK_MS = 250;
const COOP_GIFT_CHARGE_MAX = 3;
const shortCoopName = (raw?: string): string => {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Ally';
  if (trimmed.length <= 8) return trimmed;
  const parts = trimmed.split(/\s+/);
  const last = parts[parts.length - 1];
  return last && last.length <= 9 ? last : trimmed.slice(0, 8);
};
const COOP_EMOTE_LABELS: Readonly<Record<string, string>> = {
  cheer: 'cheers you on!',
  nice: 'says NICE SET!',
  parry: 'calls PARRY READY!',
  help: 'needs backup!',
  gift: 'sent a gift!',
  ready: 'is ready!',
};
/** [FX-21] Picked Set cards refill right after thrown flight clears slots */
const REPLACE_DELAY_MS = 220;
/** [FX-21] Collateral weapon-destroyed cards refill inside the <= 450 ms board-settle budget */
const REPLACE_COLLATERAL_DELAY_MS = 280;
/** [FX-21] Invalid-pick refill delay right after CardMotion's 300 ms miss-leave fade */
const REPLACE_INVALID_DELAY_MS = 340;

/** How long the foe's taunt is up as a fight (or a wave) opens, before your fighter speaks */
const FOE_TAUNT_MS = 2400;
/** [OB-15] Capped taunt length on mechanic-intro levels so opening coaching shows quickly */
const INTRO_TAUNT_MS = 900;
/** [OB-16] Non-blocking banner hold before auto-advancing between waves */
const AUTO_WAVE_MS = 650;

/** Defeat metadata recorded once by AdventureMode when DefeatOverlay mounts ([OB-13]). */
export interface RecordedDefeat {
  result: ResultApplication;
  bestDpm: number | null;
  fightId: string;
  recordAt: number;
}

/** How long the checks of the Set just made stay up (they also go as soon as the next card is picked) */
const LAST_SET_MS = 3200;

/**
 * The battle stage (fighter on the left, foe on the right) takes whatever
 * height the board does not need: tall on a nine-card board, where the fight
 * can be the star of the screen, compact once the board fills up (`min`, or
 * `minWide` on a window at least `wideFrom` wide). From `roomy` up, the words
 * get a row of their own (`speechPx`: two lines) above the two of them.
 * `chromePx` is roughly what the rest of the HUD takes.
 *
 * Its height is fixed for the fight: what is said never changes it, so the
 * board never moves. (A line too long for its room spills over the stage's
 * edge by a few pixels rather than pushing anything.)
 */
const STAGE = {
  minShort: 48,
  min: 56,
  minMid: 66,
  wideH: 156,
  wideFrom: 560,
  maxGuide: 142,
  maxSparse: 138,
  chromePx: 112,
  roomy: 94,
  speechPx: 38,
} as const;

/** [UI-17]/[UI-15] Compute >=44x44px touch target hitSlop; portrait lower-rail uses bottom: 0 to protect row-0 cards. */
const hitSlopFor = (w: number, h: number, noBottomBleed = false) => {
  const dx = Math.max(0, Math.ceil((44 - w) / 2));
  const needY = Math.max(0, 44 - h);
  if (noBottomBleed) return { top: needY, bottom: 0, left: dx, right: dx };
  const dy = Math.ceil(needY / 2);
  return { top: dy, bottom: dy, left: dx, right: dx };
};

/** 1-time session flag for the unobtrusive hold-to-inspect mid-Set tooltip ([UI-15]). */
let hudInspectTipShown = false;
const NOOP = () => {};

export const resetHudInspectTipForTest = () => {
  hudInspectTipShown = false;
};

/** Mode-agnostic HUD & pause chrome overrides so any higher-level mode can wrap AdventureRun. */
export interface FightChromeOptions {
  /** Replaces the 3-star challenge strip with a custom status banner (e.g. Act/Floor label) */
  statusBanner?: { icon: IconName; text: string; testID?: string };
  /** Subtitle line shown in the Pause modal */
  pauseSubtitle?: string;
  /** Always show damage, Power & passive chips regardless of campaign progression */
  alwaysShowHudStats?: boolean;
  /** Disable mid-fight Restart button (e.g. roguelike stakes) */
  allowRestart?: boolean;
  /** True when timing out counts as a defeat rather than a 1★ survival (e.g. Starfall Summit) */
  requireKnockoutToWin?: boolean;
  /** True for starless modes so KillCam uses knockout/untouched copy instead of 1–3★ tiers */
  starlessVictory?: boolean;
  /** True when the current fight is an Elite encounter (Starfall Summit) */
  isEliteEncounter?: boolean;
  quitLabel?: string;
  quitHint?: string;
}

interface Props {
  level: LevelDef;
  save: AdventureSave;
  seed: number;
  autoPlayer?: boolean;
  onFinish: (run: RunState, tape: FightTape) => void;
  /** The player retreated or restarted: the fight as it stood */
  onQuit: (run: RunState, tape: FightTape) => void;
  onRestart: (run: RunState, tape: FightTape) => void;
  onCoachMarkSeen: (mechanicId: string) => void;
  /** Play the fight's effects (and hold the clock while they play). Off: numbers only, nothing waits. */
  effects?: boolean;
  onToggleEffects?: () => void;
  /** Optional engine overrides (persistent HP, uncapped loadout, custom weapon builds) */
  runOverrides?: RunOverrides;
  /** Optional relief / Tailwind / Cauldron Wager run options ([GP-10] / [GP-16]) */
  relief?: RunReliefOptions;
  /** Optional explicit feature set (defaults to campaign progression for `level`) */
  featuresOverride?: Set<FeatureFlag>;
  /** Optional mode-agnostic HUD & pause chrome overrides */
  chrome?: FightChromeOptions;
  /** [OB-13] Record a defeat once and display DefeatOverlay in-place over the paused board */
  onDefeatRecorded?: (run: RunState, tape: FightTape) => RecordedDefeat;
  /** [OB-13] Open full LevelResults breakdown from DefeatOverlay without re-recording telemetry */
  onShowDefeatBreakdown?: (run: RunState, recorded: RecordedDefeat) => void;
  /** [OB-13] Commit staged defeat telemetry and return fresh save/relief for `<250ms` in-place retry */
  onDefeatRetryStart?: () => { save: AdventureSave; relief: RunReliefOptions };
  /** [OB-13] Jump from DefeatOverlay directly into Camp (optionally to Skill Tree, Workshop, Armory, or Bounties) */
  onDefeatCamp?: (tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => void;
  /** [OB-13] Return to the World Map from DefeatOverlay */
  onDefeatMap?: () => void;
  /** [OB-13] Toggle Friendly Tailwind directly from DefeatOverlay */
  onToggleTailwind?: (active: boolean) => void;
  /** True when mounted as a quick retry (skips opening FIGHT! banner & foe taunt) */
  initialIsRetry?: boolean;
  /** [TP-12] Optional label & direct return handler when 1-4D Training Lab was launched from Camp or LevelPreview */
  sandboxReturnLabel?: string;
  onSandboxReturn?: () => void;
  /** Optional decoupled 2P Co-Op session (Starfall Summit Duo; zero WebSocket dependency) */
  coopSession?: CoopCombatSession;
  /** Optional rival pace trace (ONLY set on explicit "Challenge [Friend]" runs for a quiet HP-bar pace pip). */
  challengeRival?: {
    replayId: string;
    displayName: string;
    paceTrace: readonly PaceTracePoint[];
  } | null;
}

const parryCounterForDummyMode = (mode?: DummyMode): ParryRequirement => {
  switch (mode) {
    case 'counter_color':
      return { kind: 'color', color: 'red' };
    case 'counter_shape':
      return { kind: 'shape', shape: 'oval' };
    case 'counter_rainbow':
      return { kind: 'all_different' };
    default:
      return { kind: 'any' };
  }
};

/** A tip the player has to accept. The fight is paused while one is showing. */
interface Tip {
  id: string;
  title: string;
  text: string;
  icon: React.ComponentProps<typeof Icon>['name'];
  anchor?: 'top' | 'bottom';
  /** e.g. "Tip 2 of 3" */
  label?: string;
  /** The tip is about this fighter's own passives: shown only while playing them */
  fighter?: CharacterName;
}

/** First-time tips for each run event (several mechanics may wait on the same event). */
const COACH_BY_EVENT = new Map<RunEventType, Tip[]>();
for (const m of Object.values(MECHANICS)) {
  if (!m.coachMark) continue;
  const tip: Tip = { id: COACH_KEYS.event(m.id), title: m.title, text: m.coachMark.text, icon: m.icon, fighter: FIGHTERS.find(f => f.signature === m.id)?.name };
  COACH_BY_EVENT.set(m.coachMark.on, [...(COACH_BY_EVENT.get(m.coachMark.on) ?? []), tip]);
}

const AdventureRun: React.FC<Props> = ({
  level,
  save,
  seed,
  autoPlayer,
  onFinish,
  onQuit,
  onRestart,
  onCoachMarkSeen,
  effects = true,
  onToggleEffects,
  runOverrides,
  relief,
  featuresOverride,
  chrome,
  onDefeatRecorded,
  onShowDefeatBreakdown,
  onDefeatRetryStart,
  onDefeatCamp,
  onDefeatMap,
  onToggleTailwind,
  initialIsRetry = false,
  sandboxReturnLabel,
  onSandboxReturn,
  coopSession,
  challengeRival,
}) => {
  recordComponentRender('AdventureRun');
  const isCoop = Boolean(coopSession || runOverrides?.isCoop);
  const coopSessionRef = useRef(coopSession);
  coopSessionRef.current = coopSession;
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  // The save the fight started from and every action sent to it: enough to replay the fight (engine/replay.ts)
  const [startSave, setStartSave] = useState(save);
  const [activeRelief, setActiveRelief] = useState(relief);
  const [isRetry, setIsRetry] = useState(initialIsRetry);
  const [attemptKey, setAttemptKey] = useState(0);
  const [defeatOverlay, setDefeatOverlay] = useState<{ run: RunState; recorded: RecordedDefeat } | null>(null);
  const [defeatFreezeActive, setDefeatFreezeActive] = useState(false);
  const defeatHandledRef = useRef(false);
  const defeatFreezeStartedRef = useRef(false);
  const finaleFiredRef = useRef(false);
  const finishedFiredRef = useRef(false);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finaleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // [FX-23] Unified Beat.onLand sync bus state for MultiplierIgnition & KillCamOverlay
  const [leadLandSeq, setLeadLandSeq] = useState(0);
  const [leadImpactMs, setLeadImpactMs] = useState<number>(FX_TIMING.flightMs);
  const [lethalLanded, setLethalLanded] = useState(false);
  const pendingDamageRef = useRef(0);
  // [OB-11] Dynamic 1-4D Back Field resolves only traits & features unlocked in save
  const effectiveLevel = useMemo(() => resolvePracticeLevel(level, startSave), [level, startSave]);
  const effectiveOverrides = useMemo<RunOverrides | undefined>(() => {
    if (!runOverrides && !isCoop) return undefined;
    return isCoop ? { ...runOverrides, isCoop: true } : runOverrides;
  }, [runOverrides, isCoop]);
  const [run, setRun] = useState(() => {
    const resolved = resolvePracticeLevel(level, save);
    const resolvedFeatures = featuresOverride ?? resolvePracticeFeatures(level, save);
    return createRun(resolved, save, {
      seed,
      ...(resolvedFeatures ? { features: resolvedFeatures } : {}),
      ...(effectiveOverrides ? { overrides: effectiveOverrides } : {}),
      ...(relief ? { relief } : {}),
    });
  });
  const runRef = useRef(run);
  runRef.current = run;
  const recorder = useRef(new FightRecorder(seed));
  const pendingCoopParryRef = useRef<{ perfect: boolean; staggerMs: number } | null>(null);
  const pendingCoopSynergyRef = useRef<Partial<SynergyCounters>>({});
  const [coopOutboundTick, setCoopOutboundTick] = useState(0);
  // Reduce here, synchronously, so each recorded action is paired with exactly the state it was applied to
  const dispatch = useCallback((a: RunAction) => {
    const before = runRef.current;
    recorder.current.record(a, before);
    const next = runReducer(before, a);
    runRef.current = next;
    if (next !== before) {
      if (coopSessionRef.current) {
        let queuedOutbound = false;
        if (a.type === 'MATCH' && next.parriesLanded > before.parriesLanded) {
          const perfect = next.perfectParriesLanded > before.perfectParriesLanded;
          const staggerMs = next.parry?.phase === 'staggered' ? next.parry.msLeft : 0;
          pendingCoopParryRef.current = { perfect, staggerMs };
          queuedOutbound = true;
        }
        if (a.type !== 'COOP_SYNC_SYNERGY' && a.type !== 'COOP_SYNC_BOSS') {
          for (const key of Object.keys(next.synergy) as SynergyAttrId[]) {
            const delta = next.synergy[key] - before.synergy[key];
            if (delta > 0) {
              pendingCoopSynergyRef.current[key] = (pendingCoopSynergyRef.current[key] ?? 0) + delta;
              queuedOutbound = true;
            }
          }
        }
        if (queuedOutbound) setCoopOutboundTick(t => t + 1);
      }
      setRun(next);
    }
  }, []);
  const recordingOf = useCallback((): FightTape => ({
    recording: recorder.current.toJSON(),
    save: startSave,
    choices: recorder.current.choicesJSON(),
  }), [startSave]);
  const [paused, setPaused] = useState(false);
  /** [UI-21] Global SettingsSheet opened from Pause → "All Settings" (the fight stays paused underneath) */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** [UI-23] Keyboard card-slot hotkey + Backspace clear, handed to GameBoard's tap path */
  const [keyCardSlot, setKeyCardSlot] = useState<{ index: number; seq: number } | null>(null);
  const [clearSelectionTrigger, setClearSelectionTrigger] = useState(0);
  const [hudHeight, setHudHeight] = useState(150);
  const [hintTrigger, setHintTrigger] = useState(0);
  const [lastMatchTime, setLastMatchTime] = useState(Date.now());
  const [megaFlash, setMegaFlash] = useState(0);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const stageWidthRef = useRef(375);
  stageWidthRef.current = stage.w > 0 ? stage.w : 375;
  /** A weapon on the belt the player tapped to read about (the fight waits) */
  const [inspect, setInspect] = useState<Weapon | null>(null);
  /** Another HUD chip/bar/goal was tapped to inspect (the fight waits) */
  const [hudInspect, setHudInspect] = useState<HudInspectTarget | null>(null);
  /** [UI-15] 1-time subtle tip teaching hold-to-inspect mid-Set on portrait touchscreens */
  const [showInspectGuardTip, setShowInspectGuardTip] = useState(false);
  /** The first evolution ever: its cut-in also points at the belt timer */
  const [evolutionHint, setEvolutionHint] = useState(false);
  const [boardSelectedCount, setBoardSelectedCount] = useState(0);
  const [boardSelectedCards, setBoardSelectedCards] = useState<Card[]>([]);
  const [mistakeNote, setMistakeNote] = useState<string | null>(null);
  const [mistakeCards, setMistakeCards] = useState<Card[] | null>(null);
  // The Set just made: the companion shows why it was one, trait by trait, until the next pick (coach.ts)
  const [lastSet, setLastSet] = useState<Card[] | null>(null);
  const [coachDismissed, setCoachDismissed] = useState(false);
  /** Per-fight stuck-assist counter (credits once per match where a rescue hint was shown) */
  const [assistsUsed, setAssistsUsed] = useState(0);
  const assistShownThisMatchRef = useRef(false);
  const [eventBannerNote, setEventBannerNote] = useState<string | null>(null);
  const [boardCue, setBoardCue] = useState<{
    seq: number;
    kind: 'board_wipe' | 'slot_empower' | 'shading_on' | 'shading_quenched';
    label: string;
  } | null>(null);
  const boardCueSeqRef = useRef(0);
  // Keep stage height monotonic during an attempt so shrinking 12 -> 9 -> 6 cards never jumps the HUD mid-fight
  const [maxStageBoardRows, setMaxStageBoardRows] = useState(() => Math.max(1, Math.ceil(run.board.length / 3)));
  useEffect(() => {
    setMaxStageBoardRows(Math.max(1, Math.ceil(runRef.current.board.length / 3)));
  }, [attemptKey]);
  const liveBoardRowsForFloor = Math.max(1, Math.ceil(run.board.length / 3));
  useEffect(() => {
    setMaxStageBoardRows(prev => (liveBoardRowsForFloor > prev ? liveBoardRowsForFloor : prev));
  }, [liveBoardRowsForFloor]);
  const anchors = useAnchors();
  const [tips, setTips] = useState<Tip[]>([]);
  const tip = tips[0] ?? null;
  const pushTip = useCallback((t: Tip) => setTips(q => (q.some(x => x.id === t.id) ? q : [...q, t])), []);
  const seenCoach = useRef(new Set(save.seenCoachMarks));
  /** [OB-08] Evolutions that already showed their cut-in once (repeat awakenings use non-blocking banner) */
  const seenCutInEvosRef = useRef<Set<string>>(new Set(save.discoveredEvolutions));
  const timeouts = useRef<ReturnType<typeof setTimeout>[]>([]);
  const biome = getBiome(effectiveLevel.biome);
  const ended = run.status === 'won' || run.status === 'lost';
  /** A practice fight never ends by itself: the player leaves with Done */
  const practice = !!effectiveLevel.rules.sandbox;
  const isDevBuild = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
  const [devOverrides, setDevOverrides] = useState<DevOverrides>(() => getDevOverrides());
  useEffect(() => (isDevBuild ? subscribeDevOverrides(setDevOverrides) : undefined), [isDevBuild]);
  const [dummyMode, setDummyMode] = useState<DummyMode>('immortal');
  const activeEvoCount = useMemo(
    () => activeWeaponEvolutions(run.weaponEvolutions).length,
    [run.weaponEvolutions]
  );
  const liveEvolutions = useMemo(
    () => buildAllLiveEvolutions(run.weaponEvolutions, { colorblind }),
    [run.weaponEvolutions, colorblind]
  );
  const liveEvoByWeapon = useMemo(
    () => new Map(liveEvolutions.map(e => [e.weaponId, e])),
    [liveEvolutions]
  );
  const beltWeaponIds = useMemo(() => run.weapons.map(w => w.id), [run.weapons]);
  const buildTheme = useMemo(
    () => deriveBuildTheme(run.weapons.map(w => w.id), activeEvoCount),
    [run.weapons, activeEvoCount]
  );

  useEffect(() => () => timeouts.current.forEach(clearTimeout), []);

  // [OB-15] + [OB-19]: Coaching-first opening! Suppress taunt on 1-1 & retries; cap at 900ms on mechanic-intro levels.
  const isFirstLevel = effectiveLevel.id === MAIN_LEVELS[0].id;
  const isMechanicIntroLevel = !startSave.seenMechanics.includes(effectiveLevel.introduces);
  const rawTaunt = effectiveLevel.rules.sandbox
    ? undefined
    : (run.wave === 0 && STORY_RAIDER_TAUNTS[effectiveLevel.id]
      ? STORY_RAIDER_TAUNTS[effectiveLevel.id]
      : effectiveLevel.foes[run.wave]?.taunt);
  const tauntDurationMs = isFirstLevel || isRetry ? 0 : isMechanicIntroLevel ? INTRO_TAUNT_MS : FOE_TAUNT_MS;
  const taunt = tauntDurationMs > 0 ? rawTaunt : undefined;
  const [taunting, setTaunting] = useState(!!taunt);
  useEffect(() => {
    setTaunting(Boolean(taunt && tauntDurationMs > 0));
  }, [run.wave, taunt, tauntDurationMs, attemptKey]);

  // If the player starts picking right away, cede the stage to live guidance at once
  useEffect(() => {
    if (taunting && (boardSelectedCount > 0 || run.matches > 0)) {
      setTaunting(false);
    }
  }, [taunting, boardSelectedCount, run.matches]);

  // The bell: a banner across the board as the fight opens (skipped on instant retries per [OB-13])
  const [opening, setOpening] = useState(!initialIsRetry);
  const openingBellFiredRef = useRef(false);
  useEffect(() => {
    if (isRetry) {
      setOpening(false);
      return;
    }
    openingBellFiredRef.current = false;
    setOpening(true);
  }, [isRetry, attemptKey]);

  // Pause opening & foe-taunt dismiss timers whenever backgrounded or paused so zero
  // React re-renders or StageBubble animations fire in a hidden tab.
  useEffect(() => {
    if (!taunting || !taunt || tauntDurationMs <= 0 || !appActive || paused) return;
    const t = setTimeout(() => setTaunting(false), tauntDurationMs);
    return () => clearTimeout(t);
  }, [taunting, taunt, tauntDurationMs, appActive, paused]);

  useEffect(() => {
    if (!opening || isRetry || !appActive || paused) return;
    const t = setTimeout(() => setOpening(false), 1100);
    return () => clearTimeout(t);
  }, [opening, isRetry, appActive, paused]);

  const openingBoardRect = anchors.rect('board');
  const hasOpeningBoardRect = Boolean(openingBoardRect);
  useEffect(() => {
    if (!opening || isRetry || practice || openingBellFiredRef.current) return;
    if (effects && !hasOpeningBoardRect) return;
    openingBellFiredRef.current = true;
    // Sync opening bell chime to the exact visual slam frame of the FIGHT! banner (delay 120ms + 48ms slam arrival)
    const slamDelayMs = effects ? 168 : 0;
    const bell = setTimeout(() => {
      band.cue('wave');
    }, slamDelayMs);
    return () => clearTimeout(bell);
  }, [opening, isRetry, practice, effects, hasOpeningBoardRect, attemptKey]);

  // Dev only: expose the live run so browser scripts can play end-to-end
  useEffect(() => {
    if (__DEV__ && Platform.OS === 'web') (window as unknown as { __nshapesRun?: RunState }).__nshapesRun = run;
  }, [run]);
  // Dev only: `__nshapesFx.slow = 8` plays the effects in slow motion
  useEffect(() => {
    if (__DEV__ && Platform.OS === 'web') (window as unknown as { __nshapesFx?: typeof fxClock }).__nshapesFx = fxClock;
  }, []);
  const later = useCallback((fn: () => void, ms: number) => {
    timeouts.current.push(setTimeout(fn, ms));
  }, []);

  // Music: the band follows the fight (src/audio/director.ts says what each state sounds like).
  // Battle arrangement for this biome, boss arrangement for bosses.
  const arrangement = level.isBoss ? 'boss' : biome.music;
  const timeTotal = useRef(run.timeLeft);
  const moodNow = (r: RunState, halted: boolean) =>
    moodOf(r, { arrangement, paused: halted, timeTotal: timeTotal.current, glassWindowMs: gearModifiers(r).glassWindowMs });
  useEffect(() => {
    band.enterFight(moodNow(runRef.current, false));
    return () => band.leaveFight();
  }, [arrangement]); // eslint-disable-line react-hooks/exhaustive-deps
  const spotlight = useSpotlightOptional();
  const spotlightFrozen = Boolean(spotlight?.isActive);
  const stageOriginRef = useRef<View | null>(null);
  const attachStageRootRef = useCallback(
    (node: View | null) => {
      stageOriginRef.current = node;
      anchors.rootRef(node);
    },
    [anchors]
  );

  useEffect(() => {
    if (run.status === 'won' || run.status === 'lost') return;
    if (band.inFight) {
      band.setMood(
        moodNow(run, paused || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || spotlightFrozen)
      );
    }
  }, [run, paused, tip, inspect, hudInspect, spotlightFrozen]); // eslint-disable-line react-hooks/exhaustive-deps

  const halted = paused || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || spotlightFrozen;
  const playing = run.status === 'playing' && !halted;

  // Auto-pause active timed fights whenever the user leaves the app/tab (solo only; co-op stays live)
  useEffect(() => {
    if (!appActive && !isCoop && run.status === 'playing' && !practice) {
      setPaused(true);
    }
  }, [appActive, isCoop, run.status, practice]);

  // Zero blocking start-of-fight popups: guidance is shown live above the board while you play!
  // (Practice Arena renders a persistent non-dismissing banner in the HUD below.)
  useEffect(() => {
    const m = MECHANICS[level.introduces];
    if (m) {
      const key = COACH_KEYS.fightStart(m.id);
      if (!seenCoach.current.has(key)) {
        seenCoach.current.add(key);
        onCoachMarkSeen(key);
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Low-time tick sound
  const secondsLeft = run.timeLeft !== null ? Math.ceil(run.timeLeft) : null;
  const hasHearts = run.hearts !== null && run.maxHearts !== null && run.maxHearts > 0;
  const fighterHealth = hasHearts ? run.hearts! : (run.status === 'lost' ? 0 : 3);
  const fighterMaxHealth = hasHearts ? run.maxHearts! : 3;
  const isParryWindup = run.parry?.phase === 'windup';
  const totalOvershields = (run.shields ?? 0) + (run.waveShields ?? 0);
  const hasShieldBuffer = run.stats.graces > 0 || totalOvershields > 0;
  const conductor = useFighterConductor({
    health: fighterHealth,
    maxHealth: fighterMaxHealth,
    remainingTime: secondsLeft ?? undefined,
    score: run.foeMaxHp - run.foeHp,
    targetScore: run.foeMaxHp,
    isActiveRound: playing,
    isParryWindow: isParryWindup,
    hasShield: hasShieldBuffer,
  });
  const fighterMood = run.status === 'won' ? 'victory' : run.status === 'lost' || run.caged ? 'defeat' : conductor.mood;

  const ui = run.foe.getUIModifiers();
  const inactivityRatio = ui.showInactivityBar
    ? ui.showInactivityBar.current / Math.max(1, ui.showInactivityBar.max)
    : 0;
  const enemyConductor = useEnemyConductor({
    enemyName: run.foeName,
    hp: run.foeHp,
    maxHp: run.foeMaxHp,
    isBoss: level.isBoss,
    inactivityRatio,
    isActiveCombat: playing,
  });
  const enemyMood = run.status === 'lost' ? 'victory' : enemyConductor.mood;

  const {
    triggerEntrance,
    triggerMatch,
    triggerMistake,
    triggerHint,
    setSelectedCount,
    setIsBoardIdle,
  } = conductor;
  const { triggerReaction: triggerEnemyReaction } = enemyConductor;
  useEffect(() => {
    triggerEntrance();
    // Stagger foe arrival behind fighter (`OVERLAP.secondaryMs` = 64ms) for clean left-to-right staging
    const t = setTimeout(() => triggerEnemyReaction('entrance'), OVERLAP.secondaryMs);
    return () => clearTimeout(t);
  }, [triggerEntrance, triggerEnemyReaction, attemptKey]);

  // [FX-01] Foe impact transform collision removed: EnemyAvatar is the single transform owner.
  // [FX-18] Unified deterministic, viewport-scaled, ScreenShakeStorage- & ReducedMotion-gated combat shake + victory push-in.
  const { triggerCombatShake, cancelCombatShake, shakeValues } = useCombatShake({
    enabled: effects,
    reduced: reducedMotion,
    stageW: stage.w || 375,
  });
  const victoryZoom = useSharedValue(1);
  const victoryPanY = useSharedValue(0);

  useEffect(() => () => {
    cancelCombatShake();
    cancelAnimation(victoryZoom);
    cancelAnimation(victoryPanY);
    if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    if (finaleTimerRef.current) clearTimeout(finaleTimerRef.current);
  }, [cancelCombatShake, victoryZoom, victoryPanY]);

  // [FX-23] Unified Beat.onLand sync bus: coordinates MultiplierIgnition slam, KillCamOverlay,
  // viewport-scaled combat shake, creature reactions, fighter vocal calls, and impact haptics.
  const onLand = (beat: Beat) => {
    const { row, tier } = beat;
    const evType = beat.event.type;

    if (beat.lead) {
      setLeadLandSeq(s => s + 1);
    }
    if (beat.damage > 0) {
      pendingDamageRef.current = Math.max(0, pendingDamageRef.current - beat.damage);
    }
    if (
      runRef.current.status === 'won' &&
      ((beat.damage > 0 && pendingDamageRef.current <= 0) || evType === 'foe_defeated')
    ) {
      setLethalLanded(true);
    }

    const shakeKind = evType === 'board_wipe' ? 'large' : combatShakeKindOf(evType, tier);
    if (!beat.quiet && shakeKind) {
      triggerCombatShake(shakeKind, stageWidthRef.current);
    }
    if (tier === 3 && effects && !reducedMotion && runRef.current.status === 'playing') setMegaFlash(f => f + 1);
    if (evType === 'parry' || evType === 'perfect_parry') {
      conductor.triggerParry(evType === 'perfect_parry');
    } else if (evType === 'thick_hide' || evType === 'free_mistake' || evType === 'shield_blocked') {
      conductor.triggerBlock();
    } else if (evType === 'hurt' || evType === 'foe_strike') {
      conductor.triggerReaction('pain', { emotion: 'pain_wince' });
    } else if (
      evType === 'slot_empower' ||
      evType === 'shading_on' ||
      evType === 'shading_quenched' ||
      evType === 'board_wipe'
    ) {
      conductor.triggerPowerup();
    } else {
      switch (row.fighter) {
        case 'ecstatic': conductor.triggerReaction('ecstatic'); break;
        case 'pain': conductor.triggerReaction('pain', { emotion: 'pain_wince' }); break;
        case 'heal': conductor.triggerHeal(); break;
        case 'powerup': conductor.triggerPowerup(); break;
        case 'entrance': triggerEntrance(); break;
      }
    }
    switch (row.enemy) {
      case 'criticalHit':
        triggerEnemyReaction('crit_pain', { hitTier: tier, hitKind: hitKindOf(evType), moveKind: evType });
        break;
      case 'hit':
        triggerEnemyReaction('pain', { hitTier: tier, hitKind: hitKindOf(evType), moveKind: evType });
        break;
      case 'gloat': triggerEnemyReaction('taunt'); break;
      case 'attack': triggerEnemyReaction('attack'); break;
      case 'regen': triggerEnemyReaction('regen'); break;
      case 'entrance': triggerEnemyReaction('entrance'); break;
    }
    // [AU-07]: Short scale-locked fighter vocal calls (1.8s per-fighter cooldown enforced in band)
    if (typeof band?.fighterCall === 'function') {
      if (evType === 'parry' || evType === 'perfect_parry') {
        band.fighterCall(runRef.current.fighter, 'signature');
      } else if (evType === 'hurt' || evType === 'foe_strike' || row.fighter === 'pain') {
        band.fighterCall(runRef.current.fighter, 'hurt');
      } else if (row.fighter === 'ecstatic' || tier >= 2) {
        band.fighterCall(runRef.current.fighter, 'cheer');
      }
    }
    // [AU-21]: Impact-synced priority-scaled combat haptics aligned to exact beat landing frame
    if (evType === 'perfect_parry') {
      void triggerParryHaptic(true);
    } else if (evType === 'parry') {
      void triggerParryHaptic(false);
    } else if (evType === 'foe_defeated') {
      void triggerKoHaptic(Boolean(level.isBoss) || runRef.current.lastSetIgnition?.parryKind === 'perfect');
    } else if (evType === 'hurt' || evType === 'foe_strike') {
      void triggerHurtHaptic();
    } else if (evType === 'heal' || evType === 'breather') {
      void triggerHealHaptic();
    } else if (evType === 'evolution_start') {
      void triggerEvolutionHaptic();
    } else if (row.damage || beat.damage > 0) {
      void triggerImpactHaptic(tier);
    }
  };

  // The stage plays each move as a cascade; the band plays each stretch of it as it starts, in step with it
  const fx = useFightFx({
    anchors,
    reduced: !effects,
    onSegment: segment => {
      const slip = playSounds(
        soundsFor(segment.events, { weapons: runRef.current.weapons.map(w => w.id), combo: runRef.current.combo }),
        segment.stride
      );
      const clampedSlip = typeof slip === 'number' && Number.isFinite(slip) ? Math.max(0, Math.min(32, slip)) : 0;
      const leadBeat = segment.beats.find(b => b.lead);
      if (leadBeat) {
        const plannedImpact = leadBeat.land > 0 ? leadBeat.land + clampedSlip : flightFor(band.gridMs) + clampedSlip;
        setLeadImpactMs(plannedImpact);
      }
      return slip;
    },
    onLand,
  });

  // The fight clock stands still while a cascade plays, a cut-in waits, or the app is backgrounded.
  // In 2P Co-Op, cascades stay non-blocking so remote sync never stalls either player's clock.
  const ticking = appActive && playing && (isCoop || !fx.busy);
  const clockHeld = !isCoop && fx.busy;
  useEffect(() => {
    if (!ticking) return;
    const stopTrack = registerInterval('AdventureRun.clock');
    const iv = setInterval(() => dispatch({ type: 'TICK', ms: TICK_MS }), TICK_MS);
    return () => {
      clearInterval(iv);
      stopTrack();
    };
  }, [ticking, dispatch]);

  // Fresh events → a script for the stage, and first-time coach marks
  const lastEventId = useRef(0);
  useEffect(() => {
    const fresh = run.events.filter(e => e.id > lastEventId.current);
    if (fresh.length === 0) return;
    lastEventId.current = fresh[fresh.length - 1].id;
    // The cards of the Set itself are still in their slots: hand them to the stage so it can throw them at the foe
    const thrownIds = new Set(run.replacing);
    const staged = fresh.map(e =>
      (e.type === 'hit' && !e.text || e.type === 'rainbow' || e.type === 'surge_hit') && e.slots && !e.cards
        ? { ...e, cards: e.slots.map(i => (run.board[i] && thrownIds.has(run.board[i].id) && !isCardSticky(run.board[i]) ? run.board[i] : null)) }
        : e
    );
    const fightEnded = run.status === 'won' || run.status === 'lost';
    // [OB-08] Repeat awakenings use non-blocking EvolutionBanner (first awakening plays full Cut-In)
    const bannerOnlyEvolutions = new Set(seenCutInEvosRef.current);
    const nextScript = scriptFor(staged, {
      weapons: run.weapons,
      gridMs: band.gridMs,
      reduced: !effects,
      skipCutIn: fightEnded,
      bannerOnlyEvolutions,
      bannerOnlyRecipes: bannerOnlyEvolutions,
      forceBanner: isCoop,
    });
    const addedDamage = nextScript.segments.reduce(
      (sum, seg) => sum + (seg.kind === 'beats' ? seg.beats.reduce((d, b) => d + b.damage, 0) : 0),
      0
    );
    if (addedDamage > 0) pendingDamageRef.current += addedDamage;
    fx.play(nextScript);
    for (const e of fresh) {
      if (
        e.type === 'board_wipe' ||
        e.type === 'slot_empower' ||
        e.type === 'shading_on' ||
        e.type === 'shading_quenched'
      ) {
        boardCueSeqRef.current += 1;
        const seq = boardCueSeqRef.current;
        const label =
          e.type === 'board_wipe'
            ? 'BOARD WIPE!'
            : e.type === 'slot_empower'
              ? e.text ?? 'SLOTS EMPOWERED!'
              : e.type === 'shading_on'
                ? 'SHADING ON!'
                : 'SHADING QUENCHED!';
        setBoardCue({ seq, kind: e.type, label });
        later(() => setBoardCue(cur => (cur?.seq === seq ? null : cur)), 340);
      }
      if (e.type === 'evolution_start') {
        const eid = evolutionIdOfEvent(e);
        if (eid) {
          seenCutInEvosRef.current.add(eid);
        }
      }
      if (!fightEnded && !isCoop && e.type === 'evolution_start' && !seenCoach.current.has(COACH_KEYS.evolution)) {
        seenCoach.current.add(COACH_KEYS.evolution);
        onCoachMarkSeen(COACH_KEYS.evolution);
        const eid = evolutionIdOfEvent(e);
        const evoDef = eid ? getWeaponEvolution(eid) : undefined;
        const durSec = Math.max(1, Math.round((evoDef?.durationMs ?? 18_000) / 1000));
        // With effects on, the cut-in itself explains the evolution
        if (effects) setEvolutionHint(true);
        else {
          pushTip({
            id: COACH_KEYS.evolution,
            title: `${evoDef?.name ?? 'Evolution'} awakened!`,
            text: evoDef?.oneShot
              ? `1-Shot Finisher: ${evoDef.tagline} Watch the gold bar on your weapon belt.`
              : `For ${durSec} seconds: ${evoDef?.tagline ?? 'your evolved weapon is live.'} Watch the gold timer bar on your weapon belt.`,
            icon: evoDef?.icon ?? 'lorc/crystal-shine',
            anchor: 'top',
            label: 'Evolution',
          });
        }
      }
      if (e.type === 'power_up' && !seenCoach.current.has(COACH_KEYS.weaponGrowth)) {
        seenCoach.current.add(COACH_KEYS.weaponGrowth);
        onCoachMarkSeen(COACH_KEYS.weaponGrowth);
        const msg = 'Weapon grew stronger for this fight! Tap your belt to see how.';
        setEventBannerNote(msg);
        later(() => setEventBannerNote(prev => (prev === msg ? null : prev)), 4500);
      }
      for (const cm of COACH_BY_EVENT.get(e.type) ?? []) {
        // A fighter's own tip is for that fighter (everyone chains Combos; only Sly Fox is paid for them)
        if (cm.fighter && cm.fighter !== run.fighter) continue;
        if (seenCoach.current.has(cm.id)) continue;
        seenCoach.current.add(cm.id);
        onCoachMarkSeen(cm.id);
        // Show reactive tips in the live non-blocking coach banner instead of freezing the board
        setEventBannerNote(cm.text);
        later(() => setEventBannerNote(prev => (prev === cm.text ? null : prev)), 4500);
      }
    }
    dispatch({ type: 'CLEAR_EVENTS', upTo: lastEventId.current - 20 });
  }, [run.events]); // eslint-disable-line react-hooks/exhaustive-deps

  // Where everything is on screen can change with the board, the belt and the chips
  useEffect(() => {
    anchors.measure();
  }, [anchors, run.board.length, run.weapons.length, activeEvoCount, run.status, stage.w, stage.h, hudHeight]);
  const slotRef = useCallback((index: number) => anchors.ref(`slot:${index}`), [anchors]);

  // End of run → [FX-08] Stakes-split KillCamOverlay (victory) or 300 ms DefeatFreezeOverlay → DefeatOverlay (defeat)
  const endedAtRef = useRef<number | null>(null);
  const slowMoCinema = effects && !reducedMotion && !practice;
  const victoryImpactDelay = run.lastSetIgnition?.lethal ? SLOWMO_IMPACT_DELAY_MS : 0;
  const isVictoryRun = (s: RunState) => s.status === 'won' && (!chrome?.requireKnockoutToWin || s.endReason === 'defeated');
  const fightVictory = isVictoryRun(run);
  const previousBestStars = startSave.stars[level.id] ?? 0;
  const victoryStars = chrome?.starlessVictory ? null : computeStars(run);
  const isEliteFight = Boolean(chrome?.isEliteEncounter || level.branchOf);
  const killCamMode = resolveKillCamMode({
    isBoss: Boolean(level.isBoss),
    isElite: isEliteFight,
    previousBestStars,
    stars: victoryStars,
  });
  const killCamHoldMs = SLOWMO_HOLD_MS + (level.isBoss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
  const fatalSource = useMemo(
    () => (ended && !fightVictory && !practice ? resolveFatalSource(run) : null),
    [ended, fightVictory, practice, run]
  );

  const fireFinaleOnce = useCallback((won: boolean) => {
    if (finaleFiredRef.current) return;
    finaleFiredRef.current = true;
    band.finale(won);
  }, []);

  const handleKillCamImpact = useCallback(() => {
    if (!slowMoCinema || killCamMode !== 'full') return;
    if (level.isBoss) {
      triggerCombatShake('large', stageWidthRef.current);
    }
    victoryZoom.value = withSequence(
      withTiming(1.045, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
      withDelay(killCamHoldMs - MS.hero * 0.72, withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
    );
    victoryPanY.value = withSequence(
      withTiming(10, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
      withDelay(killCamHoldMs - MS.hero * 0.72, withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
    );
    if (finaleTimerRef.current) clearTimeout(finaleTimerRef.current);
    finaleTimerRef.current = setTimeout(() => {
      finaleTimerRef.current = null;
      fireFinaleOnce(true);
    }, killCamHoldMs);
  }, [slowMoCinema, killCamMode, level.isBoss, triggerCombatShake, victoryZoom, victoryPanY, killCamHoldMs, fireFinaleOnce]);

  const handleKillCamSkip = useCallback(() => {
    if (finishedFiredRef.current) return;
    finishedFiredRef.current = true;
    finaleFiredRef.current = true; // KillCamOverlay invokes band.finale(true) on skip
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (finaleTimerRef.current) {
      clearTimeout(finaleTimerRef.current);
      finaleTimerRef.current = null;
    }
    cancelAnimation(victoryZoom);
    cancelAnimation(victoryPanY);
    victoryZoom.value = 1;
    victoryPanY.value = 0;
    onFinish(runRef.current, recordingOf());
  }, [onFinish, recordingOf, victoryZoom, victoryPanY]);

  const handleDefeatFreezeComplete = useCallback(() => {
    setDefeatFreezeActive(false);
    if (defeatHandledRef.current || finishedFiredRef.current) return;
    if (!practice && onDefeatRecorded) {
      defeatHandledRef.current = true;
      const recorded = onDefeatRecorded(runRef.current, recordingOf());
      setDefeatOverlay({ run: runRef.current, recorded });
    } else {
      finishedFiredRef.current = true;
      onFinish(runRef.current, recordingOf());
    }
  }, [practice, onDefeatRecorded, onFinish, recordingOf]);

  useEffect(() => {
    if (!ended) return;
    endedAtRef.current = Date.now();
    const won = isVictoryRun(run);
    // Full KillCam holds band.finale(true) until impact + killCamHoldMs (or tap-to-skip)
    if (won && slowMoCinema && killCamMode === 'full') {
      // Safety fallback in case KillCam impact callback didn't fire (e.g. non-flying win)
      if (finaleTimerRef.current) clearTimeout(finaleTimerRef.current);
      finaleTimerRef.current = setTimeout(() => {
        finaleTimerRef.current = null;
        fireFinaleOnce(true);
      }, victoryImpactDelay + killCamHoldMs + 160);
      return () => {
        if (finaleTimerRef.current) {
          clearTimeout(finaleTimerRef.current);
          finaleTimerRef.current = null;
        }
      };
    }
    fireFinaleOnce(won);
  }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps
  const { cutIn: fxCutIn, dismissCutIn: fxDismissCutIn } = fx;
  useEffect(() => {
    // If a fight ends while an Evolution cut-in is open or queued, dismiss it so victory/defeat flows smoothly
    if (ended && fxCutIn) {
      setEvolutionHint(false);
      fxDismissCutIn();
    }
  }, [ended, fxCutIn, fxDismissCutIn]);
  useEffect(() => {
    // The last cascade plays out first; hand off right as KillCam finishes or trigger 300 ms DefeatFreezeOverlay!
    if (!ended || fx.busy || finishedFiredRef.current) return;
    const won = isVictoryRun(runRef.current);
    if (!won && !practice) {
      if (!defeatFreezeStartedRef.current && !defeatHandledRef.current) {
        defeatFreezeStartedRef.current = true;
        setDefeatFreezeActive(true);
      }
      return;
    }
    const targetMs = slowMoCinema
      ? killCamMode === 'full'
        ? victoryImpactDelay + killCamHoldMs + SLOWMO_RELEASE_MS + SLOWMO_SETTLE_PAD_MS
        : victoryImpactDelay + SLOWMO_BRISK_TOTAL_MS
      : SLOWMO_REDUCED_TOTAL_MS;
    const elapsed = endedAtRef.current ? Date.now() - endedAtRef.current : 0;
    const wait = Math.max(80, targetMs - elapsed);
    if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    finishTimerRef.current = setTimeout(() => {
      finishTimerRef.current = null;
      if (finishedFiredRef.current) return;
      finishedFiredRef.current = true;
      onFinish(runRef.current, recordingOf());
    }, wait);
    return () => {
      if (finishTimerRef.current) {
        clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
    };
  }, [ended, fx.busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep DefeatOverlay's Tailwind toggle synced when parent updates `save.tailwindActive`
  useEffect(() => {
    setDefeatOverlay(cur =>
      cur && cur.recorded.result.save.tailwindActive !== save.tailwindActive
        ? {
            ...cur,
            recorded: {
              ...cur.recorded,
              result: {
                ...cur.recorded.result,
                save: { ...cur.recorded.result.save, tailwindActive: save.tailwindActive },
              },
            },
          }
        : cur
    );
  }, [save.tailwindActive]);

  // [OB-13] `<250ms` in-place retry: fresh seed, fresh recorder, skips ScreenTransition, FIGHT! banner, and foe taunt
  const handleInstantRetry = useCallback(
    () => {
      const refreshed = onDefeatRetryStart?.();
      const nextSave = refreshed?.save ?? save;
      const nextRelief = refreshed?.relief ?? activeRelief;
      const nextSeed = randomSeed();
      const nextLevel = resolvePracticeLevel(level, nextSave);
      const nextFeatures = featuresOverride ?? resolvePracticeFeatures(level, nextSave);
      const nextRun = createRun(nextLevel, nextSave, {
        seed: nextSeed,
        ...(nextFeatures ? { features: nextFeatures } : {}),
        ...(runOverrides ? { overrides: runOverrides } : {}),
        ...(nextRelief ? { relief: nextRelief } : {}),
      });
      timeouts.current.forEach(clearTimeout);
      timeouts.current = [];
      if (finishTimerRef.current) {
        clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }
      if (finaleTimerRef.current) {
        clearTimeout(finaleTimerRef.current);
        finaleTimerRef.current = null;
      }
      recorder.current = new FightRecorder(nextSeed);
      lastEventId.current = 0;
      endedAtRef.current = null;
      defeatHandledRef.current = false;
      defeatFreezeStartedRef.current = false;
      finaleFiredRef.current = false;
      finishedFiredRef.current = false;
      pendingDamageRef.current = 0;
      saidRemarks.current.clear();
      saidFoeBarks.current.clear();
      timeTotal.current = nextRun.timeLeft;
      runRef.current = nextRun;
      setStartSave(nextSave);
      setActiveRelief(nextRelief);
      setRun(nextRun);
      setDefeatOverlay(null);
      setDefeatFreezeActive(false);
      setLethalLanded(false);
      setLeadLandSeq(0);
      setIsRetry(true);
      setAttemptKey(k => k + 1);
      setOpening(false);
      setTaunting(false);
      setPaused(false);
      setMistakeNote(null);
      setMistakeCards(null);
      setLastSet(null);
      setAssistsUsed(0);
      assistShownThisMatchRef.current = false;
      setEventBannerNote(null);
      setRemark(null);
      setFoeBark(null);
      setBoardSelectedCount(0);
      setBoardSelectedCards([]);
      setLastMatchTime(Date.now());
      band.enterFight(moodNow(nextRun, false));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onDefeatRetryStart, save, activeRelief, level, featuresOverride, runOverrides]
  );

  // [OB-16] Auto-advance waves with a non-blocking banner instead of an intermission modal
  const autoWaveIntermission = run.status === 'intermission' && !fx.busy;
  useEffect(() => {
    if (!autoWaveIntermission || paused) return;
    band.cue('wave');
    const t = setTimeout(() => dispatch({ type: 'NEXT_WAVE' }), AUTO_WAVE_MS);
    return () => clearTimeout(t);
  }, [autoWaveIntermission, paused, dispatch]);

  const markSurgeGuidedProgress = useCallback(() => {
    if (!seenCoach.current.has(COACH_KEYS.surgeGuided1)) {
      seenCoach.current.add(COACH_KEYS.surgeGuided1);
      onCoachMarkSeen(COACH_KEYS.surgeGuided1);
    } else if (!seenCoach.current.has(COACH_KEYS.surgeGuided2)) {
      seenCoach.current.add(COACH_KEYS.surgeGuided2);
      onCoachMarkSeen(COACH_KEYS.surgeGuided2);
    }
  }, [onCoachMarkSeen]);

  const prevSurgeActiveRef = useRef(false);
  useEffect(() => {
    const active = Boolean(run.surge?.active);
    if (prevSurgeActiveRef.current && !active) {
      markSurgeGuidedProgress();
    }
    prevSurgeActiveRef.current = active;
  }, [run.surge?.active, markSurgeGuidedProgress]);

  const handleMatch = useCallback((cards: Card[], rewards: CardReward[], effects?: WeaponEffectResult, info?: { hinted: boolean }) => {
    setLastMatchTime(Date.now());
    setMistakeNote(null);
    setMistakeCards(null);
    setEventBannerNote(null);
    if (assistShownThisMatchRef.current) {
      assistShownThisMatchRef.current = false;
      setAssistsUsed(c => c + 1);
    }
    if (runRef.current.surge?.active) markSurgeGuidedProgress();
    const graceUsed = rewards.some(r => r.effectType === 'grace');
    const isMegaMatch =
      Boolean(effects?.explosiveCards.length) ||
      Boolean(effects?.laserCards.length) ||
      Boolean(effects?.ricochetCards.length) ||
      cards.length > 3;
    const didHeal = rewards.some(r => (r.healing ?? 0) > 0) || Boolean(effects?.bonusHealing);
    triggerMatch({
      isGraceMatch: graceUsed,
      isMegaMatch,
      didHeal,
      useThrow: !graceUsed && !didHeal && !isMegaMatch,
    });
    dispatch({ type: 'MATCH', cards, rewards, effects, hinted: info?.hinted });
    // [FX-21] Picked Set cards refill right after thrown flight (260 ms); collateral weapon blasts refill at 460 ms
    const picked = cards.slice(0, 3);
    const pickedIds = picked.map(c => c.id);
    const collateralIds = cards.slice(3).map(c => c.id);
    later(() => dispatch({ type: 'REPLACE', ids: pickedIds }), REPLACE_DELAY_MS);
    if (collateralIds.length > 0) {
      later(() => dispatch({ type: 'REPLACE', ids: collateralIds }), REPLACE_COLLATERAL_DELAY_MS);
    }
    setLastSet(picked);
    later(() => setLastSet(cur => (cur === picked ? null : cur)), LAST_SET_MS);
  }, [dispatch, triggerMatch, later, markSurgeGuidedProgress]);

  // Defensive Grace Save ([GP-04]): consumes 1 Grace, spares heart, cycles 3 cards, 0 base Set damage
  const handleGraceSave = useCallback((cards: Card[]) => {
    setLastMatchTime(Date.now());
    setMistakeNote(null);
    setMistakeCards(null);
    setEventBannerNote(null);
    if (assistShownThisMatchRef.current) {
      assistShownThisMatchRef.current = false;
      setAssistsUsed(c => c + 1);
    }
    triggerMatch({ isGraceMatch: true, isMegaMatch: false, didHeal: false });
    dispatch({ type: 'GRACE_SAVE', cards });
    const ids = cards.map(c => c.id);
    later(() => dispatch({ type: 'REPLACE', ids }), REPLACE_DELAY_MS);
  }, [dispatch, triggerMatch, later]);

  const handleInvalid = useCallback((cards: Card[]) => {
    triggerMistake({ isInvalidSet: true });
    triggerEnemyReaction('taunt');
    setMistakeNote(explainInvalidPick(cards, runRef.current.attributes, runRef.current.fighter, getColorblindMode()));
    setMistakeCards(cards);
    setLastSet(null);
    dispatch({ type: 'INVALID', cards });
    const ids = cards.map(c => c.id);
    later(() => dispatch({ type: 'REPLACE', ids }), REPLACE_INVALID_DELAY_MS);
  }, [dispatch, triggerMistake, triggerEnemyReaction, later]);

  const handleBurn = useCallback((card: Card) => dispatch({ type: 'BURN', card }), [dispatch]);
  const handlePeekShell = useCallback(
    (cardId: string) => {
      sfx('click');
      dispatch({ type: 'PEEK_SHELL', cardId });
    },
    [dispatch]
  );
  const handleUseHint = useCallback(() => {
    if (runRef.current.manualHintCardIds.length > 0 || runRef.current.stats.hints <= 0) return;
    triggerHint();
    dispatch({ type: 'USE_HINT' });
    band.cue('hint');
  }, [dispatch, triggerHint]);

  const screenStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeValues.translateX.value },
      { translateY: shakeValues.translateY.value + victoryPanY.value },
      { rotate: `${shakeValues.rotateDeg.value}deg` },
      { scale: victoryZoom.value },
    ],
  }));
  // Damage still in the air has not come off the bar yet (nor has that of events the stage is about to be handed)
  const incoming = effects ? run.events.reduce((sum, e) => (e.id > lastEventId.current && EVENT_FX[e.type]?.damage ? sum + (e.amount ?? 0) : sum), 0) : 0;
  const shownHp = Math.min(run.foeMaxHp, Math.round(run.foeHp + fx.pendingDamage + incoming));
  const challenge = challengeProgress(run);
  const gearMods = gearModifiers(run);
  const comboLive = run.elapsedMs - run.lastMatchAtMs <= comboWindowMs(run);
  const purityLive = run.features.has('purity') && run.purityChain > 0 && run.lastDiffCount < run.attributes.length;
  const enemyCounters = useMemo(
    () => activeEnemyCounters({ foe: run.foe, stats: run.stats, baseChances: run.baseChances }),
    [run.foe, run.stats, run.baseChances]
  );

  const allowLockedCurseMatch =
    !run.blankEvolutionRules &&
    Boolean(gearMods.matchLockedCursesWithHeart) &&
    (run.hearts === null || run.hearts >= 2);
  const mirrorActive = (gearMods.mirrorDamage ?? 0) > 0;
  const mirrorDepth = Math.round(gearMods.mirrorDepth ?? 0);
  const mirrorSymmetricAxis = Boolean(gearMods.mirrorSymmetricAxis);
  const tightropeActive = (gearMods.tightropeDamage ?? 0) > 0;
  const mirrorCardIds = useMemo(() => {
    if (!mirrorActive || run.gear.lastSetSlots.length === 0) return undefined;
    const slots = [run.gear.lastSetSlots, ...run.gear.mirrorMemory.slice(0, mirrorDepth)].flat();
    const ids = new Set<string>();
    for (const idx of slots) {
      const id = run.board[idx]?.id;
      if (id) ids.add(id);
      if (mirrorSymmetricAxis) {
        const symIdx = Math.floor(idx / 3) * 3 + (2 - (idx % 3));
        const symId = run.board[symIdx]?.id;
        if (symId) ids.add(symId);
      }
    }
    return ids.size > 0 ? ids : undefined;
  }, [mirrorActive, mirrorDepth, mirrorSymmetricAxis, run.board, run.gear.lastSetSlots, run.gear.mirrorMemory]);
  const tightropeCardIds = useMemo(() => {
    if (!tightropeActive || run.gear.lastSetSlots.length === 0) return undefined;
    const ids = new Set<string>();
    for (const idx of run.gear.lastSetSlots) {
      const selfId = run.board[idx]?.id;
      if (selfId) ids.add(selfId);
      for (const adj of getAdjacentIndices(idx, run.board.length)) {
        const adjId = run.board[adj]?.id;
        if (adjId) ids.add(adjId);
      }
    }
    return ids.size > 0 ? ids : undefined;
  }, [tightropeActive, run.board, run.gear.lastSetSlots]);
  const hasHotPotatoCard = useMemo(() => run.board.some(c => !!c.hot), [run.board]);
  const potatoAtMs = hasHotPotatoCard && run.gear.potatoAtMs > 0 ? run.gear.potatoAtMs : undefined;
  const hasTimedGambleCard = useMemo(
    () =>
      run.board.some(
        c =>
          c.thornAt !== undefined ||
          c.fuseAt !== undefined ||
          c.cursedUntil !== undefined ||
          c.fogFlipAt !== undefined ||
          c.emberUntil !== undefined ||
          c.veiledFlashUntilMs !== undefined ||
          (!!c.hot && run.gear.potatoAtMs > 0)
      ),
    [run.board, run.gear.potatoAtMs]
  );
  const gambleClockMs = hasTimedGambleCard ? Math.floor(run.elapsedMs / 1000) * 1000 : null;
  const hasBackgroundAttribute = run.attributes.includes('background');
  const emberWhiteHotMs = run.passives.includes('crucible_blaze')
    ? Math.max(1000, passiveTuningOf(run, 'ember.whiteHotMs') || 2500)
    : undefined;
  const canPeekShell =
    run.passives.includes('three_shell_finale') &&
    run.status === 'playing' &&
    !run.caged &&
    !halted &&
    !fx.cutIn;
  const cardBoardOverlay = useMemo<CardBoardOverlay>(
    () => ({
      mirrorCardIds,
      tightropeCardIds,
      potatoAtMs,
      backgroundAttributeActive: hasBackgroundAttribute,
      bounty: run.gear.bounty,
      emberWhiteHotMs,
      onPeekShell: canPeekShell ? handlePeekShell : undefined,
    }),
    [
      mirrorCardIds,
      tightropeCardIds,
      potatoAtMs,
      hasBackgroundAttribute,
      run.gear.bounty,
      emberWhiteHotMs,
      canPeekShell,
      handlePeekShell,
    ]
  );
  // Adventure delegates ALL Echo Sets to `run.ts`'s canonical `autoSet` funnel (live-UI / headless parity).
  const boardPlayerStats = useMemo(
    () => (run.stats.echoChance ? { ...run.stats, echoChance: 0 } : run.stats),
    [run.stats]
  );
  const leavePractice = useCallback(() => {
    music.stop();
    if (onSandboxReturn) {
      onSandboxReturn();
      return;
    }
    onFinish(runRef.current, recordingOf());
  }, [onSandboxReturn, onFinish, recordingOf]);

  const trainingLabActions = useMemo<TrainingLabActions>(
    () => ({
      onSwapFighter: fighter => dispatch({ type: 'DEV_SWAP_LOADOUT', fighter }),
      onToggleWeapon: weaponId => dispatch({ type: 'DEV_SWAP_LOADOUT', toggleWeaponId: weaponId }),
      onTriggerEvo: () => dispatch({ type: 'DEV_TRIGGER_EVO' }),
      onAdvanceEvo: () => dispatch({ type: 'DEV_ADVANCE_EVO' }),
      onTriggerParry: mode =>
        dispatch({ type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: parryCounterForDummyMode(mode ?? dummyMode) }),
      onToggleSurge: () => dispatch({ type: 'DEV_TOGGLE_SURGE' }),
      onChangeDummyMode: mode => {
        setDummyMode(mode);
        if (mode === 'immortal') {
          dispatch({ type: 'DEV_TRIGGER_PARRY', clear: true });
          if (runRef.current.surge?.active) dispatch({ type: 'DEV_TOGGLE_SURGE', active: false });
        } else if (mode === 'surge_drill') {
          dispatch({ type: 'DEV_TRIGGER_PARRY', clear: true });
          dispatch({ type: 'DEV_TOGGLE_SURGE', active: true });
        } else {
          if (runRef.current.surge?.active) dispatch({ type: 'DEV_TOGGLE_SURGE', active: false });
          dispatch({ type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: parryCounterForDummyMode(mode) });
        }
      },
      onResetDummy: () => dispatch({ type: 'DEV_RESET_DUMMY' }),
      onReturn: leavePractice,
    }),
    [dispatch, dummyMode, leavePractice]
  );

  const debugActions = useMemo<FightDebugActions>(
    () => ({
      onSetFoeHp: hp => dispatch({ type: 'DEV_SET_FOE_HP', hp }),
      onToggleFreezeClock: () => dispatch({ type: 'DEV_FREEZE_CLOCK' }),
      onTriggerEvo: () => dispatch({ type: 'DEV_TRIGGER_EVO' }),
      onAdvanceEvo: () => dispatch({ type: 'DEV_ADVANCE_EVO' }),
      onForceParry: window => dispatch({ type: 'DEV_TRIGGER_PARRY', window }),
      onForceSurge: () => dispatch({ type: 'DEV_TOGGLE_SURGE' }),
      onHotSwapWeapon: (weaponId, lv) => dispatch({ type: 'DEV_SWAP_LOADOUT', weaponId, weaponLevel: lv }),
      onSetHearts: hearts => dispatch({ type: 'DEV_SET_HEARTS', hearts }),
    }),
    [dispatch]
  );

  const movesChip = run.movesLeft !== null && (
    <View
      testID="run-moves-left"
      style={[st.stat, run.movesLeft <= 2 && st.statWarn]}
      accessibilityLabel={`${run.movesLeft} ${run.movesLeft === 1 ? 'Match' : 'Matches'} left`}
    >
      <Icon name="lorc/archery-target" size={13} color={INK} />
      <Text style={st.statText}>
        {run.movesLeft} {run.movesLeft === 1 ? 'Match' : 'Matches'} left
      </Text>
    </View>
  );
  const showDamageHud = chrome?.alwaysShowHudStats ? true : shouldShowDamageNumbers(level, startSave);
  const showPassivesHud = chrome?.alwaysShowHudStats ? true : shouldShowPassiveHud(level, startSave);
  const { replayRelevantCombatGuide } = useCombatSpotlights({
    run,
    level: effectiveLevel,
    anchors,
    stageOriginRef,
    autoPlayer,
    isCoop,
    isSpire: Boolean(chrome),
    practice,
    ended,
    opening,
    fxBusy: fx.busy,
    blockedByModal: paused || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || settingsOpen || Boolean(fx.cutIn),
    evolutionCutInActive: Boolean(fx.cutIn),
    showPassivesHud,
    showDamageHud,
    sacrificeUnlocked: isSacrificeUnlocked(level) && run.hearts !== null && run.maxHearts !== null,
    showInactivityBar: Boolean(ui.showInactivityBar),
  });
  const parryCounterAvailable = useMemo(() => {
    if (!run.parry || run.parry.phase !== 'windup' || run.parry.spec.counter.kind === 'any') return true;
    return boardHasCounterSet(run.board, run.attributes, run.parry.spec.counter);
  }, [run.parry, run.board, run.attributes]);

  // ── Starfall Summit 2P Co-Op Combat Synchronization (zero WebSocket coupling) ──
  const [localGiftSets, setLocalGiftSets] = useState(0);
  const [allyReaction, setAllyReaction] = useState<FighterAvatarReactionEvent | null>(null);
  const [coopToast, setCoopToast] = useState<string | null>(null);
  const allyReactionSeqRef = useRef(0);
  const seenInboundEventIdsRef = useRef<Set<string>>(new Set());
  const lastSyncedBossHpRef = useRef<number | null>(null);
  const lastSyncedBossMaxHpRef = useRef<number | null>(null);
  const lastSyncedParryKeyRef = useRef<string | null>(null);
  const prevPropLocalCagedRef = useRef<boolean>(Boolean(coopSession?.state.localCaged));
  const lastReportedDmgRef = useRef(run.totalDamage);
  const unackedLocalDmgRef = useRef(0);
  const lastReportedMatchesRef = useRef(run.matches);
  const lastReportedHeartRef = useRef<{ hearts: number; maxHearts: number; caged: boolean } | null>(null);
  const lastReportedCounterRef = useRef<boolean | null>(null);
  const coopOutcomeReportedRef = useRef(false);

  const pulseAllyReaction = useCallback((type: FighterAvatarReactionEvent['type']) => {
    allyReactionSeqRef.current += 1;
    setAllyReaction({ type, id: allyReactionSeqRef.current });
  }, []);

  const showCoopCallout = useCallback(
    (msg: string) => {
      setCoopToast(msg);
      later(() => setCoopToast(cur => (cur === msg ? null : cur)), 3000);
    },
    [later]
  );

  // Outbound: local damage & local gift charge meter
  useEffect(() => {
    if (!coopSession) return;
    const dmgDelta = Math.round(run.totalDamage - lastReportedDmgRef.current);
    const matchDelta = run.matches - lastReportedMatchesRef.current;
    if (matchDelta > 0) {
      lastReportedMatchesRef.current = run.matches;
      const cap = coopSession.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX;
      setLocalGiftSets(c => Math.min(cap, c + matchDelta));
    }
    if (dmgDelta > 0) {
      lastReportedDmgRef.current = run.totalDamage;
      unackedLocalDmgRef.current += dmgDelta;
      coopSession.callbacks.onDealDamage({
        amount: dmgDelta,
        combo: run.combo,
        isRainbow: Boolean(matchDelta > 0 && run.lastSetIgnition?.math.rainbow),
        isSet: matchDelta > 0,
      });
    }
  }, [coopSession, run.totalDamage, run.matches, run.combo, run.lastSetIgnition]);

  // Outbound: local Parry / Perfect Parry and Synergy counter increments (never echoes remote syncs)
  useEffect(() => {
    if (!coopSession) return;
    const parryOut = pendingCoopParryRef.current;
    if (parryOut) {
      pendingCoopParryRef.current = null;
      coopSession.callbacks.onParryLanded(parryOut);
    }
    const synOut = pendingCoopSynergyRef.current;
    if (Object.keys(synOut).length > 0) {
      pendingCoopSynergyRef.current = {};
      coopSession.callbacks.onSynergyDelta(synOut);
    }
  }, [coopSession, coopOutboundTick]);

  // Outbound: local hearts & Golden Cage state transitions
  useEffect(() => {
    if (!coopSession || run.hearts === null || run.maxHearts === null) return;
    const cur = {
      hearts: run.hearts,
      maxHearts: run.maxHearts,
      caged: Boolean(run.caged),
    };
    const prev = lastReportedHeartRef.current;
    if (prev && prev.hearts === cur.hearts && prev.maxHearts === cur.maxHearts && prev.caged === cur.caged) {
      return;
    }
    lastReportedHeartRef.current = cur;
    if (prev !== null) {
      coopSession.callbacks.onHeartStateChange(cur);
    }
  }, [coopSession, run.hearts, run.maxHearts, run.caged]);

  // Outbound: board counter availability during Parry wind-up (for duo fairness stall)
  const inParryWindup = run.parry?.phase === 'windup';
  useEffect(() => {
    if (!coopSession) return;
    if (!inParryWindup) {
      lastReportedCounterRef.current = null;
      return;
    }
    if (lastReportedCounterRef.current !== parryCounterAvailable) {
      lastReportedCounterRef.current = parryCounterAvailable;
      coopSession.callbacks.onBoardCounterStatus(parryCounterAvailable);
    }
  }, [coopSession, inParryWindup, parryCounterAvailable]);

  // Outbound: notify co-op session once when fight settles
  useEffect(() => {
    if (!coopSession || !ended || coopOutcomeReportedRef.current) return;
    coopOutcomeReportedRef.current = true;
    coopSession.callbacks.onCoopFightOutcome?.(isVictoryRun(run) ? 'won' : 'lost', run);
  }, [coopSession, ended, run]); // eslint-disable-line react-hooks/exhaustive-deps

  // Inbound: consume authoritative event pulses, boss HP, parry state, shared synergy, cage & outcome
  useEffect(() => {
    if (!coopSession) return;
    const cs = coopSession.state;

    // 1. Consume deduplicated inbound event pulses first (so ally_hit pairs atomically with boss HP drop)
    let syncedBossInPulse = false;
    for (const ev of cs.inboundEvents) {
      if (seenInboundEventIdsRef.current.has(ev.id)) continue;
      seenInboundEventIdsRef.current.add(ev.id);
      if (seenInboundEventIdsRef.current.size > 240) {
        const first = seenInboundEventIdsRef.current.values().next().value;
        if (first !== undefined) seenInboundEventIdsRef.current.delete(first);
      }

      if (ev.kind === 'ally_hit') {
        const who = shortCoopName(ev.allyName ?? cs.allyName);
        const dmg = Math.max(1, Math.round(ev.amount));
        syncedBossInPulse = true;
        lastSyncedBossHpRef.current = cs.sharedBossHp;
        lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
        setTaunting(false);
        dispatch({
          type: 'COOP_SYNC_BOSS',
          foeHp: cs.sharedBossHp,
          foeMaxHp: cs.sharedBossMaxHp,
          allyHit: { amount: dmg, allyName: who, isRainbow: ev.isRainbow },
        });
        pulseAllyReaction(ev.isBig || ev.isRainbow || dmg >= 30 ? 'ecstatic' : 'throw');
        showCoopCallout(ev.isRainbow ? `${who} RAINBOW +${dmg}!` : `${who} landed +${dmg}!`);
      } else if (ev.kind === 'cross_parry') {
        const who = shortCoopName(ev.allyName ?? cs.allyName);
        syncedBossInPulse = true;
        lastSyncedBossHpRef.current = cs.sharedBossHp;
        lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
        setTaunting(false);
        dispatch({
          type: 'COOP_SYNC_BOSS',
          foeHp: cs.sharedBossHp,
          foeMaxHp: cs.sharedBossMaxHp,
          parry: {
            phase: 'staggered',
            msLeft: ev.staggerMs ?? cs.sharedParryMsLeft,
            durationMs: ev.staggerMs ?? cs.sharedParryDurationMs,
            crossParry: { perfect: ev.perfect, allyName: who },
          },
        });
        pulseAllyReaction('ecstatic');
        showCoopCallout(ev.perfect ? `${who} PERFECT CROSS-PARRY!` : `${who} CROSS-PARRIED!`);
      } else if (ev.kind === 'gift_received') {
        const who = shortCoopName(ev.fromName ?? cs.allyName);
        dispatch({ type: 'COOP_RECEIVE_GIFT', gift: ev.gift, fromName: who });
        pulseAllyReaction('joy');
        if (ev.gift === 'heal') {
          conductor.triggerHeal();
          void triggerHealHaptic();
          showCoopCallout(`${who} sent +1 ♥ HEAL!`);
        } else if (ev.gift === 'wild_card') {
          conductor.triggerPowerup();
          showCoopCallout(`${who} sent a WILD CARD!`);
        } else {
          conductor.triggerPowerup();
          showCoopCallout(`${who} CLEANSED your board!`);
        }
      } else if (ev.kind === 'ally_rescued') {
        const who = shortCoopName(ev.rescuedName ?? cs.allyName);
        if (ev.isLocal) {
          dispatch({ type: 'COOP_SET_CAGED', caged: false, rescuedByName: shortCoopName(cs.allyName) });
          conductor.triggerHeal();
          void triggerHealHaptic();
          showCoopCallout(`${shortCoopName(cs.allyName)} broke your cage! +2 ♥`);
        } else {
          pulseAllyReaction('ecstatic');
          showCoopCallout(`${who} broke free!`);
        }
      } else if (ev.kind === 'ally_emote') {
        const who = shortCoopName(ev.fromName ?? cs.allyName);
        const phrase = COOP_EMOTE_LABELS[ev.emote] ?? `says "${ev.emote}"`;
        pulseAllyReaction('joy');
        showCoopCallout(`${who} ${phrase}`);
      }
    }

    // 2. Reconcile authoritative shared Boss HP & Parry state (e.g. reconnect SNAPSHOT or server updates)
    const hpChangedFromServer =
      lastSyncedBossHpRef.current !== cs.sharedBossHp ||
      lastSyncedBossMaxHpRef.current !== cs.sharedBossMaxHp;
    const parryKey = cs.sharedParryPhase
      ? `${cs.sharedParryPhase}:${Math.round((cs.sharedParryMsLeft ?? 0) / 500)}`
      : null;
    const parryChangedFromServer = parryKey !== null && lastSyncedParryKeyRef.current !== parryKey;

    if (!syncedBossInPulse && (hpChangedFromServer || parryChangedFromServer)) {
      const prevServerHp = lastSyncedBossHpRef.current;
      const isInitialSync = prevServerHp === null;
      if (prevServerHp !== null && cs.sharedBossHp < prevServerHp) {
        unackedLocalDmgRef.current = Math.max(0, unackedLocalDmgRef.current - (prevServerHp - cs.sharedBossHp));
      }
      lastSyncedBossHpRef.current = cs.sharedBossHp;
      lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
      if (parryKey !== null) lastSyncedParryKeyRef.current = parryKey;
      const upwardGap = cs.sharedBossHp - runRef.current.foeHp;
      const shouldApplyHp =
        cs.sharedBossHp === 0 ||
        cs.sharedBossMaxHp !== runRef.current.foeMaxHp ||
        cs.sharedBossHp < runRef.current.foeHp ||
        (!isInitialSync && hpChangedFromServer && upwardGap > unackedLocalDmgRef.current);
      if (shouldApplyHp || parryChangedFromServer) {
        dispatch({
          type: 'COOP_SYNC_BOSS',
          foeHp: shouldApplyHp ? cs.sharedBossHp : runRef.current.foeHp,
          foeMaxHp: cs.sharedBossMaxHp,
          ...(parryChangedFromServer && cs.sharedParryPhase
            ? {
                parry: {
                  phase: cs.sharedParryPhase,
                  msLeft: cs.sharedParryMsLeft,
                  durationMs: cs.sharedParryDurationMs,
                },
              }
            : {}),
        });
      }
    }

    // 3. Reconcile party-wide Synergy Graph counters
    if (cs.sharedSynergy) {
      const hasIncrease = (Object.entries(cs.sharedSynergy) as [SynergyAttrId, number | undefined][]).some(
        ([k, v]) => typeof v === 'number' && v > (runRef.current.synergy[k] ?? 0)
      );
      if (hasIncrease) {
        dispatch({ type: 'COOP_SYNC_SYNERGY', counters: cs.sharedSynergy });
      }
    }

    // 4. Reconcile authoritative local Golden Cage state (transitions only — never overrides optimistic cage)
    const prevPropCaged = prevPropLocalCagedRef.current;
    prevPropLocalCagedRef.current = cs.localCaged;
    if (cs.localCaged && !runRef.current.caged) {
      dispatch({ type: 'COOP_SET_CAGED', caged: true });
    } else if (prevPropCaged && !cs.localCaged && runRef.current.caged) {
      dispatch({ type: 'COOP_SET_CAGED', caged: false, rescuedByName: cs.allyName });
      conductor.triggerHeal();
      void triggerHealHaptic();
      showCoopCallout(`${cs.allyName} broke your cage! +2 ♥`);
    }

    // 5. Reconcile authoritative room fight outcome (both caged, shared timeout, or authoritative KO)
    if (cs.sharedOutcome === 'lost' && runRef.current.status === 'playing') {
      dispatch({ type: 'COOP_FORCE_DEFEAT', reason: cs.sharedDefeatReason ?? 'both_caged' });
    } else if (cs.sharedOutcome === 'won' && runRef.current.status === 'playing') {
      dispatch({ type: 'COOP_SYNC_BOSS', foeHp: 0, foeMaxHp: cs.sharedBossMaxHp });
    }
  }, [coopSession, dispatch, pulseAllyReaction, showCoopCallout, conductor]);

  const handleSendCoopGift = useCallback(
    (gift: CoopCombatGiftKind) => {
      const cs = coopSessionRef.current;
      if (!cs) return;
      setLocalGiftSets(0);
      sfx('click');
      conductor.triggerPowerup();
      cs.callbacks.onSendGift(gift);
      const who = shortCoopName(cs.state.allyName);
      showCoopCallout(
        gift === 'heal'
          ? `Sent +1 ♥ Heal to ${who}!`
          : gift === 'wild_card'
            ? `Sent WILD CARD to ${who}!`
            : `Cleansed ${who}'s board!`
      );
    },
    [conductor, showCoopCallout]
  );

  const handleCageCheer = useCallback((emote: string) => {
    sfx('click');
    coopSessionRef.current?.callbacks.onSendEmote?.(emote);
  }, []);

  // [OB-10] Live Set-Parry & Counter-Parry onboarding StageBubble callout on first wind-up / golden window / counter
  useEffect(() => {
    if (ended || practice) return;
    const callout = parryOnboardingCallout(run.parry, {
      colorblind,
      seenWindup: seenCoach.current.has(COACH_KEYS.parryFirstWindup),
      seenPerfect: seenCoach.current.has(COACH_KEYS.parryFirstPerfect),
      seenCounter: seenCoach.current.has(COACH_KEYS.counterParryFirst),
    });
    if (!callout) return;
    seenCoach.current.add(callout.key);
    onCoachMarkSeen(callout.key);
    setEventBannerNote(callout.text);
    later(() => setEventBannerNote(prev => (prev === callout.text ? null : prev)), 4500);
  }, [run.parry?.phase, run.parry?.warned, run.parry?.msLeft, ended, practice, colorblind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Non-blocking StageBubble callout the first time any equipped weapon hits Almost-Ready
  const hasAlmostReadyEvo = run.weaponEvolutions.some(e => e.phase === 'charging' && e.almostReady);
  useEffect(() => {
    if (ended || practice || !hasAlmostReadyEvo) return;
    const callout = evoAlmostOnboardingCallout(run, {
      seenEvoAlmost: seenCoach.current.has(EVO_ALMOST_COACH_KEY),
      colorblind,
    });
    if (!callout) return;
    seenCoach.current.add(callout.key);
    onCoachMarkSeen(callout.key);
    setEventBannerNote(callout.text);
    later(() => setEventBannerNote(prev => (prev === callout.text ? null : prev)), 4500);
  }, [hasAlmostReadyEvo, ended, practice, colorblind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tactical Sacrifice / Redraw ([GP-05]): unlocked from 2-6 onward (and practice) when hearts > 1
  const sacrificeUnlocked = isSacrificeUnlocked(level) && run.hearts !== null && run.maxHearts !== null;
  const sacrificeTimed = run.timeLeft !== null;
  const sacrificeCdSec = Math.ceil((run.sacrificeCooldownMs ?? 0) / 1000);
  const sacrificeOnCooldown = sacrificeTimed ? sacrificeCdSec > 0 : Boolean(run.sacrificeUsedThisWave);
  const canSacrifice =
    playing &&
    !fx.cutIn &&
    sacrificeUnlocked &&
    run.hearts !== null &&
    run.hearts > 1 &&
    !sacrificeOnCooldown;
  const handleSacrifice = useCallback(() => {
    if (!canSacrifice) return;
    sfx('hit');
    triggerMistake({ isInvalidSet: false });
    setMistakeNote(null);
    setMistakeCards(null);
    setEventBannerNote(null);
    dispatch({ type: 'SACRIFICE', cardIds: boardSelectedCards.map(c => c.id) });
  }, [canSacrifice, dispatch, triggerMistake, boardSelectedCards]);

  // [UI-23] Desktop web keyboard controls on the shared z-priority stack:
  // SettingsSheet (MODAL, mounted last) > Pause / HUD inspectors (MODAL) > board (SCREEN).
  // Board keys never fire beneath Pause, inspectors, tips, cut-ins, wave intermission or defeat.
  const inspectorOpen = Boolean(inspect) || Boolean(hudInspect);
  const keyboardBoardBlocked =
    ended ||
    spotlightFrozen ||
    Boolean(run.caged) ||
    Boolean(defeatOverlay) ||
    defeatFreezeActive ||
    Boolean(tip) ||
    Boolean(fx.cutIn) ||
    run.status === 'intermission';
  useKeyboardNav({
    enabled: !keyboardBoardBlocked && !paused && !inspectorOpen,
    priority: KEY_PRIORITY.SCREEN,
    onCancel: () => setPaused(true),
    onHint: run.features.has('hints')
      ? () => {
          if (playing && run.stats.hints > 0 && !ui.disableManualHint && run.manualHintCardIds.length === 0) {
            setHintTrigger(t => t + 1);
          }
        }
      : undefined,
    // `S` is Sacrifice wherever Sacrifice exists; elsewhere it stays a card-slot key
    onSacrifice: sacrificeUnlocked ? handleSacrifice : undefined,
    onClear: () => setClearSelectionTrigger(t => t + 1),
    onCardSlot: index => {
      if (!playing || fx.cutIn || index >= run.board.length) return;
      setKeyCardSlot(prev => ({ index, seq: (prev?.seq ?? 0) + 1 }));
    },
  });
  useKeyboardNav({
    enabled: inspectorOpen && !paused,
    priority: KEY_PRIORITY.MODAL,
    onCancel: () => {
      setInspect(null);
      setHudInspect(null);
    },
  });
  useKeyboardNav({
    enabled: paused && !settingsOpen,
    priority: KEY_PRIORITY.MODAL,
    onCancel: () => setPaused(false),
  });
  const effectiveMistakeNote =
    mistakeCards && mistakeCards.length === 3
      ? explainInvalidPick(mistakeCards, run.attributes, run.fighter, colorblind)
      : mistakeNote;
  const consecutiveLosses = consecutiveLossesFor(startSave, effectiveLevel.id);
  const surgeGuidedCount =
    (seenCoach.current.has(COACH_KEYS.surgeGuided1) ? 1 : 0) +
    (seenCoach.current.has(COACH_KEYS.surgeGuided2) ? 1 : 0);
  const liveGuidance = useMemo(
    () =>
      computeLiveGuidance(run, {
        selectedCount: boardSelectedCount,
        selectedCards: boardSelectedCards,
        mistakeNote: effectiveMistakeNote,
        mistakeCards,
        seenIntro: coachDismissed || Boolean(chrome),
        noAssist: ui.disableAutoHint === true,
        colorblind,
        consecutiveLosses,
        surgeGuidedCount,
        assistsUsed,
      }),
    [run, boardSelectedCount, boardSelectedCards, effectiveMistakeNote, mistakeCards, coachDismissed, chrome, ui.disableAutoHint, colorblind, consecutiveLosses, surgeGuidedCount, assistsUsed]
  );
  useEffect(() => {
    if (liveGuidance?.kind === 'rescue') {
      assistShownThisMatchRef.current = true;
    }
  }, [liveGuidance?.kind, run.matches]);
  const activeGlowIds = useMemo(
    () => (liveGuidance && liveGuidance.glowIds.length > 0 ? liveGuidance.glowIds : undefined),
    [liveGuidance]
  );
  const activeDimIds = useMemo(
    () => (liveGuidance && liveGuidance.dimIds.length > 0 ? liveGuidance.dimIds : undefined),
    [liveGuidance]
  );
  // Dev only: the cards being pointed at, so browser scripts can follow a lesson
  useEffect(() => {
    if (__DEV__ && Platform.OS === 'web') (window as unknown as { __nshapesLit?: string[] }).__nshapesLit = activeGlowIds ?? [];
  }, [activeGlowIds]);
  // [OB-15] Passing remarks from your fighter: queued cleanly and auto-dismiss timer ONLY ticks while actually visible!
  const [remark, setRemark] = useState<string | null>(null);
  const saidRemarks = useRef(new Set<string>());
  const remarks = fightRemarks(run, challenge.met);
  const nextRemark = remarks.find(r => !saidRemarks.current.has(r.key));
  useEffect(() => {
    if (!nextRemark) return;
    saidRemarks.current.add(nextRemark.key);
    setRemark(nextRemark.text);
  }, [nextRemark?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // [OB-15] Short Boss/Elite mid-fight reaction bark at 50% HP or Staggered
  const [foeBark, setFoeBark] = useState<string | null>(null);
  const saidFoeBarks = useRef(new Set<string>());
  const nextFoeBark = foeMidFightBark(run);
  useEffect(() => {
    if (!nextFoeBark || saidFoeBarks.current.has(nextFoeBark.key)) return;
    saidFoeBarks.current.add(nextFoeBark.key);
    setFoeBark(nextFoeBark.text);
  }, [nextFoeBark?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // What went wrong with a pick is said at once (it beats a first-time tip about the same moment);
  // then tips, then guidance, then remarks
  const explaining = liveGuidance?.kind === 'mistake';
  const coachText = (explaining ? liveGuidance?.message : eventBannerNote ?? liveGuidance?.message ?? remark) ?? null;
  const coachKind = explaining ? 'mistake' : eventBannerNote ? 'event' : liveGuidance ? liveGuidance.kind : 'cheer';
  // While the rule is new, a strip above the board checks one trait at a time: the cards the companion is talking
  // about, else the Set just made (until the next card is picked)
  const traitChecks = showsTraitChecks(effectiveLevel);
  const checks =
    liveGuidance?.pills ??
    (boardSelectedCount === 1 && boardSelectedCards[0]
      ? describeSingleCardTraits(boardSelectedCards[0], run.attributes, colorblind)
      : boardSelectedCount === 0
        ? checksOfSet(lastSet, run.attributes, colorblind)
        : undefined);
  // Responsive layout: on landscape viewports (>= 560px wide) dock HUD in a left rail so the board gets full height
  const { height: windowH } = useWindowDimensions();
  const modalMaxH = Math.max(220, Math.round((stage.h > 0 ? stage.h : windowH) * 0.92) - 16);
  const isWide = stage.w >= STAGE.wideFrom && stage.w > stage.h;
  const isShortLandscape = isWide && stage.h > 0 && stage.h < 540;
  const isShortPhone = !isWide && stage.h > 0 && stage.h <= 700;
  const hudPanelW = isWide
    ? stage.w < 760
      ? Math.min(272, Math.max(236, Math.round(stage.w * 0.39)))
      : stage.w < 980
        ? Math.min(340, Math.max(280, Math.round(stage.w * 0.36)))
        : Math.min(390, Math.max(350, Math.round(stage.w * 0.305)))
    : stage.w > 0
      ? stage.w
      : 375;

  // The stage height is fixed against shrink so shrinking 12 -> 9 -> 6 cards never jumps the HUD mid-fight.
  // [UI-13] Reserve generous >=72px card height on 5-6 row mobile portrait boards.
  const boardRows = Math.max(1, Math.ceil(run.board.length / 3));
  const stageLayoutRows = Math.max(maxStageBoardRows, boardRows);
  const compactBoardRows = !isWide && stageLayoutRows >= 5;
  const isCompactGrid = run.board.length <= 9;
  const idealCardH = stage.w > 0 ? (Math.min(stage.w, 560) - 36) / 3 / 0.82 : 140;
  const chromePx = STAGE.chromePx + (traitChecks ? TRAIT_CHECKS_HEIGHT + 4 : 0) + (showDamageHud ? 28 : 0) + (run.parry || run.surge ? 25 : 0);
  const stageH = isWide
    ? isShortLandscape
      ? Math.min(STAGE.wideH, Math.max(68, Math.round(stage.h * 0.195)))
      : STAGE.wideH
    : stageLayoutRows >= 5
      ? (isShortPhone ? STAGE.minShort : STAGE.min)
      : stageLayoutRows === 4
        ? (isShortPhone ? 60 : STAGE.minMid)
        : stage.h > 0
          ? Math.round(
              Math.max(
                76,
                Math.min(
                  effectiveLevel.id === '1-1' ? STAGE.maxGuide : STAGE.maxSparse,
                  stage.h - insets.top - chromePx - stageLayoutRows * (idealCardH + 5)
                )
              )
            )
          : 96;
  const roomyStage = (isWide && !isShortLandscape) || stageH >= STAGE.roomy;
  const compactStage = !roomyStage;
  const fighterSize = roomyStage
    ? Math.round(
        Math.max(
          58,
          Math.min(
            isWide ? (effectiveLevel.isBoss ? 90 : 104) : (effectiveLevel.isBoss ? 64 : 70),
            stageH - (run.hearts !== null ? 24 : 14)
          )
        )
      )
    : isShortLandscape
      ? Math.round(Math.max(36, Math.min(44, stageH - (run.hearts !== null ? 24 : 10))))
      : Math.round(Math.max(40, Math.min(effectiveLevel.isBoss ? 44 : 50, stageH - 6)));
  // [UI-06] Amplify Boss foeSize differential (>=1.4x fighterSize on all viewports) & Elite boost (1.2x).
  const baseFoeSize = roomyStage
    ? Math.round(Math.min(isWide ? 108 : 74, stageH - 18))
    : isShortLandscape
      ? Math.round(Math.max(36, Math.min(46, stageH - 12)))
      : Math.round(Math.max(40, Math.min(50, stageH - 6)));
  const foeSize = effectiveLevel.isBoss
    ? Math.max(
        Math.ceil(fighterSize * 1.4),
        roomyStage ? Math.round(Math.min(isWide ? 124 : 96, stageH - 4)) : Math.round(Math.min(62, stageH + 8))
      )
    : isEliteFight
      ? Math.max(Math.ceil(fighterSize * 1.2), baseFoeSize)
      : baseFoeSize;
  // While the foe is taunting (or barking mid-fight), it speaks on its side
  const foeSpeechText = taunting && taunt ? taunt : foeBark;
  const foeTalking = !!foeSpeechText && !explaining && !ended;
  // On compact stages, wait until active damage callouts clear before showing transient event tips / passing remarks
  const holdTransientBubble =
    compactStage &&
    (fx.busy || fx.beats.length > 0) &&
    !foeTalking &&
    !explaining &&
    coachKind !== 'lesson' &&
    coachKind !== 'rescue';

  // [OB-15] Visibility-gated remark & foe-bark timers so compact-phone cascades never starve passing quips!
  const remarkVisible = appActive && remark !== null && coachText === remark && !ended && !halted && !holdTransientBubble && (isWide || !foeTalking);
  useEffect(() => {
    if (!remarkVisible || !remark) return;
    const text = remark;
    const t = setTimeout(() => setRemark(cur => (cur === text ? null : cur)), 2600);
    return () => clearTimeout(t);
  }, [remarkVisible, remark]);

  const foeBarkVisible = appActive && foeBark !== null && !(taunting && taunt) && !ended && !halted && !explaining && !(compactStage && (fx.busy || fx.beats.length > 0));
  useEffect(() => {
    if (!foeBarkVisible || !foeBark) return;
    const text = foeBark;
    const t = setTimeout(() => setFoeBark(cur => (cur === text ? null : cur)), 2200);
    return () => clearTimeout(t);
  }, [foeBarkVisible, foeBark]);

  const fighterBubbleNode =
    coachText && !ended && !holdTransientBubble ? (
      <StageBubble
        testID="run-coach-banner"
        speaker={run.fighter}
        text={coachText}
        kind={coachKind}
        tail={roomyStage ? 'down' : 'left'}
        compact={compactStage}
        maxTextLines={isShortLandscape ? 3 : undefined}
        onPress={
          // A lesson stays up; anything else can be tapped away
          coachKind !== 'lesson' && coachKind !== 'rescue'
            ? () => {
                setCoachDismissed(true);
                setEventBannerNote(null);
                setMistakeNote(null);
                setMistakeCards(null);
                setLastSet(null);
                setRemark(null);
              }
            : undefined
        }
      />
    ) : null;

  const foeBubbleNode = foeTalking ? (
    <StageBubble
      testID={taunting && taunt ? 'run-foe-taunt' : 'run-foe-bark'}
      speaker={run.foeName}
      text={`“${foeSpeechText}”`}
      kind="foe"
      tail={roomyStage ? 'down-right' : 'right'}
      compact={compactStage}
      maxTextLines={isShortLandscape ? 3 : undefined}
      enterDelayMs={opening && !isRetry && taunting && effects ? 200 : 0}
    />
  ) : null;

  // [OB-15] On roomy wide desktop, render fighter tip (left) and foe taunt/bark (right) simultaneously!
  // On narrow short-landscape rails, show one bubble at a time so speech never squishes into a tall column.
  // Suppress StageBubble while a Spotlight Coach overlay is open to prevent stacked double-popups.
  const coachBubble = spotlightFrozen
    ? null
    : isWide && !isShortLandscape && fighterBubbleNode && foeBubbleNode
      ? (
        <View style={st.dualSpeechRow} pointerEvents="box-none">
          <View style={st.dualSpeechHalf}>{fighterBubbleNode}</View>
          <View style={st.dualSpeechHalf}>{foeBubbleNode}</View>
        </View>
      )
      : (foeBubbleNode ?? fighterBubbleNode);
  const hasRichResources =
    (showPassivesHud && run.passives.length > 0) ||
    run.features.has('graces') ||
    totalOvershields > 0 ||
    run.features.has('coins') ||
    run.features.has('hints') ||
    sacrificeUnlocked;
  const hasResourceRow =
    run.movesLeft !== null ||
    practice ||
    secondsLeft !== null ||
    hasRichResources;
  const hasBeltDock = run.weapons.length > 0;
  // In sparse early fights (e.g. 1-2..1-4: moves + 1-3 weapons, no passives/coins/hints), merge moves + belt into ONE row
  const useSingleSparseRow = !hasRichResources && (hasResourceRow || run.weapons.length > 0);
  // Flow synergy chips right beside a small weapon belt (<= 3 weapons, e.g. Summit Act 1!) to kill empty right-side voids
  const inlineSynergyOnBelt =
    !useSingleSparseRow &&
    hasBeltDock &&
    run.weapons.length > 0 &&
    run.weapons.length <= 3;
  const selfShadingActive = Boolean(run.shadingOverrideUntilMs && run.shadingOverrideUntilMs > run.elapsedMs);
  const selfShadingSecs = selfShadingActive
    ? Math.max(1, Math.ceil((run.shadingOverrideUntilMs! - run.elapsedMs) / 1000))
    : 0;
  const totalSlotBonus = useMemo(
    () => (run.slotBonus ?? []).reduce((sum, v) => sum + (v > 0 ? v : 0), 0),
    [run.slotBonus]
  );
  const hasAnyStickyCard = useMemo(
    () => run.board.some(c => !c.isDud && !c.isFaceDown && isCardSticky(c)),
    [run.board]
  );
  const hasAnySynergyItems =
    purityLive ||
    Boolean(run.simplified) ||
    run.doubleNext > 0 ||
    run.nextSetMultiplier > 1 ||
    selfShadingActive ||
    totalSlotBonus > 0 ||
    hasTrickGearChips(gearMods);
  const hasSynergyChips = !inlineSynergyOnBelt && hasAnySynergyItems;
  // [UI-15] Protect mobile portrait thumb-zone during active Parry wind-ups or card selection
  const thumbZoneGuarded = !isWide && (run.parry?.phase === 'windup' || boardSelectedCount > 0);
  const openHudInspect = useCallback(
    (target: HudInspectTarget) => {
      sfx('click');
      if (!isWide && !hudInspectTipShown) {
        hudInspectTipShown = true;
        setShowInspectGuardTip(true);
      } else {
        setShowInspectGuardTip(false);
      }
      setHudInspect(target);
    },
    [isWide]
  );
  const openWeaponInspect = useCallback(
    (weapon: Weapon) => {
      sfx('click');
      if (!isWide && !hudInspectTipShown) {
        hudInspectTipShown = true;
        setShowInspectGuardTip(true);
      } else {
        setShowInspectGuardTip(false);
      }
      setInspect(weapon);
    },
    [isWide]
  );
  // [UI-13] Collapse ChallengeStrip into top-bar star badge once met/failed on 5-6 row portrait boards
  const collapseChallengeToTopBar =
    !practice && !chrome?.statusBanner && level.id !== '1-1' && compactBoardRows && (challenge.met || challenge.failed);

  const beltReservedRightPx =
    useSingleSparseRow && (run.movesLeft !== null || practice || secondsLeft !== null) ? 116 : 0;
  const dualThreat = Boolean(run.parry && run.surge) && !isWide;
  const boardMaxWidth = isWide
    ? isShortLandscape
      ? Math.min(boardRows <= 2 ? 480 : 640, Math.max(320, Math.round((stage.h - 12) * (boardRows >= 5 ? 1.18 : 1.1))))
      : Math.min(boardRows <= 2 ? 560 : 760, Math.max(460, Math.round((stage.h - 20) * (boardRows <= 2 ? 0.86 : 0.94))))
    : undefined;
  // Cap vertical stretch on 6-card (2×3) and 9-card (3×3) compact boards so cards stay balanced & centered with zero clipped hitboxes
  const compactBoardMaxHeight = useMemo(() => {
    if (!isCompactGrid || stage.w <= 0) return undefined;
    const availW = isWide
      ? Math.min(boardMaxWidth ?? 560, Math.max(260, stage.w - hudPanelW - 24))
      : Math.min(stage.w - 8, 560);
    const colW = Math.max(72, (availW - 20) / 3);
    const aspect = boardRows <= 2 ? 1.32 : 1.38;
    return Math.round(boardRows * (colW * aspect) + Math.max(0, boardRows - 1) * 5 + 10);
  }, [isCompactGrid, stage.w, isWide, boardMaxWidth, hudPanelW, boardRows]);
  const handleSelectedCount = useCallback((c: number) => {
    setBoardSelectedCount(c);
    setSelectedCount(c);
  }, [setSelectedCount]);
  const handleBoardIdle = useCallback((idle: boolean) => {
    setIsBoardIdle(idle);
  }, [setIsBoardIdle]);
  const foeAvatarEnemy = useMemo(
    () => ({ name: run.foeName, icon: run.foeIcon, tier: run.foe.tier }),
    [run.foeName, run.foeIcon, run.foe.tier]
  );
  const railHitSlop = hitSlopFor(44, 24, !isWide);

  const renderSynergyItems = () => (
    <>
      <GearChips
        run={run}
        mods={gearMods}
        guardPress={thumbZoneGuarded}
        noBottomBleed={!isWide}
        onInspectWeapon={id => {
          const w = run.weapons.find(x => x.id === id);
          if (w) openWeaponInspect(w);
        }}
      />
      {purityLive && (
        <TouchableOpacity
          testID="run-purity-chip"
          style={[st.purityChip, run.purityChain >= 2 && st.purityChipHot]}
          onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'purity' })}
          onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'purity' }) : undefined}
          delayLongPress={250}
          hitSlop={railHitSlop}
          activeOpacity={thumbZoneGuarded ? 1 : 0.75}
          accessibilityRole="button"
          accessibilityLabel={`Purity chain times ${Math.max(1, run.purityChain)}, next needs ${run.lastDiffCount + 1} or more varied traits`}
        >
          <Icon name="lorc/lightning-branches" size={12} color={run.purityChain >= 2 ? TONE.upside : INK} />
          <Text style={[st.purityChipText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            Purity ×{Math.max(1, run.purityChain)} · {run.lastDiffCount + 1}+ varied
          </Text>
        </TouchableOpacity>
      )}
      {run.doubleNext > 0 && (
        <TouchableOpacity
          testID="run-double-chip"
          style={[st.purityChip, st.purityChipHot]}
          onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'double' })}
          onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'double' }) : undefined}
          delayLongPress={250}
          hitSlop={railHitSlop}
          activeOpacity={thumbZoneGuarded ? 1 : 0.75}
          accessibilityRole="button"
        >
          <Text style={[st.purityChipText, { fontSize: scaleText(11, textScale) }]}>NEXT ×2{run.doubleNext > 1 ? ` (${run.doubleNext})` : ''}</Text>
        </TouchableOpacity>
      )}
      {run.nextSetMultiplier > 1 && (
        <TouchableOpacity
          testID="run-charged-chip"
          style={[st.purityChip, { backgroundColor: '#FFE8CC', borderColor: COLORS.impactOrange }]}
          onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'charged' })}
          onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'charged' }) : undefined}
          delayLongPress={250}
          hitSlop={railHitSlop}
          activeOpacity={thumbZoneGuarded ? 1 : 0.75}
          accessibilityRole="button"
        >
          <Text style={[st.purityChipText, { fontSize: scaleText(11, textScale) }]}>SET ×{run.nextSetMultiplier}</Text>
        </TouchableOpacity>
      )}
      {selfShadingActive && (
        <View testID="run-shading-override-chip" style={st.shadingOverrideChip}>
          <Icon name="lorc/layered-armor" size={11} color="#5B21B6" noShadow />
          <Text style={[st.shadingOverrideText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            Shading ON · {selfShadingSecs}s
          </Text>
        </View>
      )}
      {totalSlotBonus > 0 && (
        <View
          testID="run-slot-power-chip"
          style={st.slotPowerHudChip}
          accessibilityLabel={`Permanent board slot power total plus ${Math.round(totalSlotBonus)}`}
        >
          <Icon name="lorc/anvil-impact" size={11} color="#92400E" noShadow />
          <Text style={[st.slotPowerHudText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            Slots +{Math.round(totalSlotBonus)}
          </Text>
        </View>
      )}
      {run.simplified && (
        <TouchableOpacity
          testID="run-simplified-chip"
          style={[st.purityChip, st.purityChipHot]}
          onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'simplified' })}
          onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'simplified' }) : undefined}
          delayLongPress={250}
          hitSlop={railHitSlop}
          activeOpacity={thumbZoneGuarded ? 1 : 0.75}
          accessibilityRole="button"
        >
          <Icon name="lorc/third-eye" size={12} color={TONE.upside} />
          <Text style={[st.purityChipText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            All {run.simplified.attribute} {formatCardTraitValue(run.simplified.attribute, run.simplified.value, colorblind)}{run.simplified.also ? ` + ${run.simplified.also.attribute} ${formatCardTraitValue(run.simplified.also.attribute, run.simplified.also.value, colorblind)}` : ''} · {Math.ceil(run.simplified.remainingMs / 1000)}s
          </Text>
        </TouchableOpacity>
      )}
    </>
  );

  const parryBarNode = run.parry ? (
    <SpotlightTarget
      id="combat:parry-bar"
      style={
        isWide
          ? st.threatRowSlot
          : dualThreat
            ? { flex: 1.45, minWidth: 0 }
            : { flex: 1, minWidth: 0 }
      }
    >
      {thumbZoneGuarded ? (
        <TouchableOpacity
          testID="run-parry-guard"
          onPress={NOOP}
          onLongPress={() => openHudInspect({ kind: 'foe' })}
          delayLongPress={250}
          hitSlop={{ top: 18, bottom: 0, left: 4, right: 4 }}
          activeOpacity={1}
          accessibilityRole="button"
          accessibilityLabel="Hold to inspect foe parry details"
          style={{ flex: 1, minWidth: 0 }}
        >
          <ParryIntentBar
            parry={run.parry}
            active={ticking}
            counterAvailable={parryCounterAvailable}
            compact={dualThreat}
            effects={effects}
          />
        </TouchableOpacity>
      ) : (
        <ParryIntentBar
          parry={run.parry}
          active={ticking}
          counterAvailable={parryCounterAvailable}
          compact={dualThreat}
          effects={effects}
          onPress={() => openHudInspect({ kind: 'foe' })}
        />
      )}
    </SpotlightTarget>
  ) : null;

  const threatRail = (run.parry || run.surge) ? (
    <View style={isWide ? st.threatRailStacked : st.threatRail}>
      {parryBarNode}
      {run.surge && (
        <SpotlightTarget
          id="combat:surge-bar"
          style={isWide ? st.threatRowSlot : { flex: 1, minWidth: 0 }}
        >
          <SurgeBar surge={run.surge} active={ticking} compact={dualThreat} effects={effects} />
        </SpotlightTarget>
      )}
    </View>
  ) : null;

  return (
    <AnchorsProvider value={anchors} quiet={!effects}>
    <Animated.View
      style={[
        st.root,
        isWide && st.rootWide,
        {
          backgroundColor: biome.colors.sky,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
        screenStyle,
      ]}
      onLayout={e => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {/* What every anchor is measured against: the stage's own top-left corner */}
      <View ref={attachStageRootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />
      {/* ── HUD ─────────────────────────────────────────── */}
      <View
        style={[
          st.hud,
          (isShortPhone || compactBoardRows) && st.hudCompact,
          isWide && [st.hudWide, isShortLandscape && st.hudWideShort, { width: hudPanelW }],
        ]}
        onLayout={e => setHudHeight(e.nativeEvent.layout.height)}
      >
        {/* Who you are fighting, inline Summit act/floor badge, and HP */}
        <View style={st.hudTop}>
          <TouchableOpacity
            testID="run-pause"
            onPress={() => setPaused(true)}
            hitSlop={hitSlopFor(36, 36)}
            style={st.pauseBtn}
            accessibilityRole="button"
            accessibilityLabel="Pause"
          >
            <Text style={st.pauseText}>II</Text>
          </TouchableOpacity>
          <SpotlightTarget id="combat:foe-bar" style={{ flex: 1, minWidth: 0 }}>
          <TouchableOpacity
            testID="run-foe-inspect"
            onPress={() => openHudInspect({ kind: 'foe' })}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            style={{ flex: 1, minWidth: 0, gap: 2 }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`Inspect foe: ${run.foeName}`}
          >
            <View style={st.foeNameRow}>
              <Text style={[st.foeName, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{run.foeName}</Text>
              {level.isBoss && <Text style={st.bossTag}>BOSS</Text>}
              {level.foes.length > 1 && <Text style={st.wave}>Wave {run.wave + 1}/{level.foes.length}</Text>}
              {collapseChallengeToTopBar && (
                <SpotlightTarget id="combat:goal-chip">
                <TouchableOpacity
                  testID="run-challenge-collapsed"
                  onPress={() => openHudInspect({ kind: 'challenge' })}
                  hitSlop={hitSlopFor(44, 22)}
                  style={[st.collapsedChallengePill, challenge.met && st.challengeMet, challenge.failed && { opacity: 0.6 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Three star goal: ${formatChallengeText(challenge.text, colorblind)}${challenge.met ? ', met' : ', missed'}`}
                >
                  <Text style={st.challengeStar}>★★★</Text>
                  {challenge.met && <Icon name="lorc/checked-shield" size={12} color={COLORS.tealSurface} />}
                </TouchableOpacity>
                </SpotlightTarget>
              )}
              {chrome?.statusBanner ? (
                <View style={st.statusPill} testID={chrome.statusBanner.testID}>
                  <Icon name={chrome.statusBanner.icon} size={11} color={TONE.upside} />
                  <Text style={st.statusPillText} numberOfLines={1}>{chrome.statusBanner.text}</Text>
                </View>
              ) : !collapseChallengeToTopBar ? (
                <Text style={st.foeHpTag} testID="run-foe-hp-label" numberOfLines={1}>
                  {practice ? 'PRACTICE DUMMY' : 'ENEMY HP'}
                </Text>
              ) : null}
            </View>
            <HpBar
              hp={shownHp}
              max={run.foeMaxHp}
              endless={practice}
              rivalPacePct={
                challengeRival && challengeRival.paceTrace.length >= 2 && !practice
                  ? samplePaceHpPct(challengeRival.paceTrace, run.elapsedMs)
                  : null
              }
              rivalName={challengeRival?.displayName}
            />
            {ui.showInactivityBar && (
              <SpotlightTarget id="combat:inactivity-bar">
              <View style={st.idleTrack}>
                <View
                  style={[
                    st.idleFill,
                    {
                      transform: [
                        { scaleX: Math.max(0.0001, Math.min(1, ui.showInactivityBar.current / Math.max(1, ui.showInactivityBar.max))) },
                      ],
                    },
                  ]}
                />
              </View>
              </SpotlightTarget>
            )}
          </TouchableOpacity>
          </SpotlightTarget>
        </View>

        {/* Battle stage (painted paper-cut tabletop diorama backdrop) */}
        <View testID="run-stage" style={[st.stage, compactStage && st.stageCompact, { height: stageH, backgroundColor: biome.colors.sky }]}>
          <View pointerEvents="none" style={st.stageClip}>
            <StageBackdrop
              biomeId={effectiveLevel.biome}
              skyColor={biome.colors.sky}
              groundColor={biome.colors.ground}
              inkColor={biome.colors.ink}
              compact={compactStage}
            />
          </View>
          {/* Co-Op inbound callout toast anchored cleanly at top-center edge below Boss HP bar */}
          {coopToast && !ended && (
            <View pointerEvents="none" style={st.coopToastWrap} testID="coop-callout-toast">
              <View style={st.coopToastPill}>
                <Icon name="lorc/two-shadows" size={10} color="#0F766E" noShadow />
                <Text style={st.coopToastText} numberOfLines={1}>
                  {coopToast}
                </Text>
              </View>
            </View>
          )}
          {/* On roomy stages, speech bubble floats cleanly near the top without reserving blank sky when silent */}
          {roomyStage && coachBubble && <View style={st.stageSpeechOverlay} pointerEvents="box-none">{coachBubble}</View>}
          <View style={st.stageFloor}>
            <View style={coopSession ? st.stageHeroesGroup : undefined}>
              <View style={[st.stageSide, compactStage && !isShortLandscape && st.stageSideCompact]}>
                <Anchor name="fighter">
                  <View style={{ position: 'relative', width: fighterSize, height: fighterSize }}>
                    <FighterBuildAura
                      theme={buildTheme}
                      size={fighterSize}
                      quiet={!effects || reducedMotion}
                      testID="adventure-run-fighter-aura"
                    />
                    <FighterAvatar
                      testID="adventure-run-fighter"
                      character={run.fighter}
                      size={fighterSize}
                      health={fighterHealth}
                      maxHealth={fighterMaxHealth}
                      mood={fighterMood}
                      reaction={conductor.reaction}
                      streak={conductor.streak}
                      isParryWindow={isParryWindup}
                      hasShield={hasShieldBuffer}
                      cheerReleaseMs={leadImpactMs}
                      animate={appActive}
                      quiet={!effects}
                      interactive
                    />
                  </View>
                </Anchor>
                {run.hearts !== null && run.maxHearts !== null ? (
                  <Anchor name="hearts">
                    <Hearts
                      hearts={run.hearts}
                      max={run.maxHearts}
                      compact={compactStage}
                      showYouLabel={!coopSession && !isShortLandscape}
                      inlineCompact={compactStage && !isShortLandscape}
                    />
                  </Anchor>
                ) : !coopSession && roomyStage ? (
                  <View style={st.youTagPill} testID="run-player-you-tag">
                    <Text style={st.youTagText}>YOU</Text>
                  </View>
                ) : null}
              </View>
              {coopSession && (
                <CoopAllyHud
                  allyFighter={coopSession.state.allyFighter}
                  allyName={coopSession.state.allyName}
                  allyHearts={coopSession.state.allyHearts}
                  allyMaxHearts={coopSession.state.allyMaxHearts}
                  allyCaged={coopSession.state.allyCaged}
                  allyRescueProgress={coopSession.state.allyRescueProgress}
                  allyRescueNeeded={coopSession.state.allyRescueNeeded}
                  allyConnected={coopSession.state.allyConnected}
                  allyCombo={coopSession.state.allyCombo}
                  allyWardrobe={coopSession.state.allyWardrobe}
                  allyReaction={allyReaction}
                  heroSize={fighterSize}
                  compact={compactStage}
                  effects={effects}
                  ended={ended}
                  giftCharge={coopSession.state.giftCharge ?? localGiftSets}
                  giftChargeMax={coopSession.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX}
                  onSendGift={handleSendCoopGift}
                  giftsDisabled={Boolean(run.caged) || halted}
                />
              )}
            </View>

            <View style={[st.stageMiddle, compactStage && st.stageMiddleCompact, compactStage && coachBubble ? st.stageMiddleCompactBubble : null]}>
              {compactStage && coachBubble ? (
                <View style={st.compactBubbleSlot} pointerEvents="box-none">{coachBubble}</View>
              ) : ((run.combo > 1 && comboLive) || (practice && run.matches > 0)) ? (
                <View style={st.counters}>
                  {run.combo > 1 && comboLive && (
                    <Anchor name="combo">
                      <View testID="run-combo" style={st.comboPill} accessibilityLabel={`Combo ×${run.combo}`}>
                        <Text style={st.comboText}>×{run.combo}</Text>
                      </View>
                    </Anchor>
                  )}
                  {practice && run.matches > 0 && <Text testID="run-per-set" style={st.counterDim} accessibilityLabel={`${Math.round(run.totalDamage / run.matches)} damage per Set on average`}>avg {Math.round(run.totalDamage / run.matches)} damage</Text>}
                </View>
              ) : null}
            </View>

            <Anchor name="foe">
              <View style={st.foeStageWrap}>
                {effectiveLevel.isBoss && (
                  <View
                    testID="run-boss-aura"
                    pointerEvents="none"
                    style={[
                      st.bossShadowHalo,
                      {
                        width: Math.round(foeSize * 0.88),
                        height: Math.max(9, Math.round(foeSize * 0.16)),
                        borderRadius: Math.round(foeSize * 0.44),
                      },
                    ]}
                  />
                )}
                <EnemyAvatar
                  testID="adventure-run-enemy"
                  enemy={foeAvatarEnemy}
                  size={foeSize}
                  hp={run.foeHp}
                  maxHp={run.foeMaxHp}
                  mood={enemyMood}
                  reaction={enemyConductor.reaction}
                  hitTier={enemyConductor.reaction?.hitTier}
                  hitKind={enemyConductor.reaction?.hitKind}
                  hideImpactStars={true}
                  animate={appActive}
                  quiet={!effects}
                  interactive
                />
              </View>
            </Anchor>
          </View>
        </View>

        {/* Scrollable lower HUD body in landscape left-rail (unified ScrollView prevents SpotlightTarget remounts on rotation) */}
        <ScrollView
          style={isWide ? st.hudWideScroll : st.hudPortraitBody}
          contentContainerStyle={[
            st.hudBodyContent,
            (isShortPhone || compactBoardRows) && st.hudBodyCompact,
            isWide && st.hudWideBodyContent,
            isShortLandscape && st.hudShortLandscapeBodyContent,
          ]}
          scrollEnabled={isWide}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
        {/* Locked Zero-Orphan Resource & Belt Rails */}
        {useSingleSparseRow ? (
          <View style={st.sparseRow}>
            {run.movesLeft !== null && (secondsLeft === null ? <Anchor name="clock">{movesChip}</Anchor> : movesChip)}
            {practice && (
              <Anchor name="clock">
                <View testID="run-no-clock" style={st.stat} accessibilityLabel="No clock">
                  <Icon name="lorc/stopwatch" size={13} color={INK} />
                  <Text style={st.statText}>∞</Text>
                </View>
              </Anchor>
            )}
            {secondsLeft !== null && (
              <Anchor name="clock">
                <View
                  testID="run-clock"
                  accessibilityLabel={`${secondsLeft} seconds left${clockHeld ? ', waiting for effects' : ''}`}
                  style={[st.stat, secondsLeft <= 10 && st.statWarn, ui.timerSpeedMultiplier && ui.timerSpeedMultiplier > 1 ? { borderColor: COLORS.impactOrange } : null, clockHeld && st.statHeld]}
                >
                  <Icon name="lorc/stopwatch" size={13} color={clockHeld ? COLORS.logicTeal : INK} />
                  <Text style={st.statText}>{secondsLeft}s</Text>
                </View>
              </Anchor>
            )}
            <SpotlightTarget id="combat:weapon-belt" enabled={run.weapons.length > 0} style={{ flexShrink: 1 }}>
              <GearBelt
                weapons={run.weapons}
                evolutions={liveEvolutions}
                growth={run.growth}
                ignition={run.lastSetIgnition}
                counters={enemyCounters}
                active={ticking}
                effects={effects}
                reduced={!effects}
                width={hudPanelW}
                reservedRightPx={beltReservedRightPx}
                guardPress={thumbZoneGuarded}
                noBottomBleed={!isWide}
                onInspect={openWeaponInspect}
              />
            </SpotlightTarget>
          </View>
        ) : (
          <>
            {hasResourceRow && (
              <View style={[st.resourceRow, isShortLandscape && st.resourceRowWrap]}>
                <View style={[st.resourceLeft, isShortLandscape && st.resourceLeftWrap]}>
                  {run.movesLeft !== null && (secondsLeft === null ? <Anchor name="clock">{movesChip}</Anchor> : movesChip)}
                  {practice && (
                    <Anchor name="clock">
                      <View testID="run-no-clock" style={st.stat} accessibilityLabel="No clock">
                        <Icon name="lorc/stopwatch" size={13} color={INK} />
                        <Text style={st.statText}>∞</Text>
                      </View>
                    </Anchor>
                  )}
                  {secondsLeft !== null && (
                    <Anchor name="clock">
                      <View
                        testID="run-clock"
                        accessibilityLabel={`${secondsLeft} seconds left${clockHeld ? ', waiting for effects' : ''}`}
                        style={[st.stat, secondsLeft <= 10 && st.statWarn, ui.timerSpeedMultiplier && ui.timerSpeedMultiplier > 1 ? { borderColor: COLORS.impactOrange } : null, clockHeld && st.statHeld]}
                      >
                        <Icon name="lorc/stopwatch" size={13} color={clockHeld ? COLORS.logicTeal : INK} />
                        <Text style={st.statText}>{secondsLeft}s</Text>
                      </View>
                    </Anchor>
                  )}
                  {showPassivesHud && run.passives.map(id => (
                    <Anchor key={id} name={`passive:${id}`}>
                      <PassiveChip
                        id={id}
                        run={run}
                        active={ticking}
                        effects={effects}
                        collapseIdle={!isWide}
                        guardPress={thumbZoneGuarded}
                        noBottomBleed={!isWide}
                        onPress={() => openHudInspect({ kind: 'passive', id })}
                      />
                    </Anchor>
                  ))}
                  {run.features.has('graces') && (
                    <Anchor name="graces">
                      <TouchableOpacity
                        testID="run-graces-chip"
                        style={st.stat}
                        onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'graces' })}
                        onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'graces' }) : undefined}
                        delayLongPress={250}
                        hitSlop={hitSlopFor(38, 24, !isWide)}
                        activeOpacity={thumbZoneGuarded ? 1 : 0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`${run.stats.graces} Graces (forgive off-by-1 trait)`}
                      >
                        <Icon name="lorc/clover" size={13} color={COLORS.tealSurface} />
                        <Text style={st.statText}>{run.stats.graces}</Text>
                      </TouchableOpacity>
                    </Anchor>
                  )}
                  {totalOvershields > 0 && (
                    <TouchableOpacity
                      testID="run-shields-chip"
                      style={[st.stat, st.shieldChip]}
                      onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'shields' })}
                      onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'shields' }) : undefined}
                      delayLongPress={250}
                      hitSlop={hitSlopFor(38, 24, !isWide)}
                      activeOpacity={thumbZoneGuarded ? 1 : 0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`${totalOvershields} Overshield${totalOvershields === 1 ? '' : 's'} (blocks any 1 heart loss)`}
                    >
                      <Icon name="lorc/checked-shield" size={13} color="#1D4ED8" />
                      <Text style={[st.statText, st.shieldChipText]}>{totalOvershields}</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={[st.resourceRight, isShortLandscape && st.resourceRightWrap]}>
                  {run.features.has('coins') && <Anchor name="coins"><CoinPill coins={run.coins} compact /></Anchor>}
                  {sacrificeUnlocked && (
                    <SpotlightTarget id="combat:sacrifice-btn">
                    <TouchableOpacity
                      testID="run-sacrifice"
                      onPress={handleSacrifice}
                      disabled={!canSacrifice}
                      hitSlop={hitSlopFor(44, 30, !isWide)}
                      activeOpacity={0.75}
                      style={[
                        st.sacrificeBtn,
                        boardSelectedCards.length > 0 && canSacrifice && st.sacrificeBtnArmed,
                        !canSacrifice && { opacity: 0.4 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={
                        sacrificeOnCooldown
                          ? sacrificeTimed
                            ? `Sacrifice cooling down, ${sacrificeCdSec} seconds left`
                            : 'Sacrifice already used this wave'
                          : run.hearts !== null && run.hearts <= 1
                            ? 'Sacrifice requires more than 1 heart'
                            : 'Sacrifice 1 heart to redraw 3 cards and deal 18 shockwave damage'
                      }
                    >
                      <Icon name="lorc/recycle" size={12} color="#991B1B" />
                      <Text style={st.sacrificeText} numberOfLines={1}>
                        {sacrificeOnCooldown
                          ? (sacrificeTimed ? `${sacrificeCdSec}s` : 'USED')
                          : isWide && !isShortLandscape
                            ? 'SACRIFICE 1♥'
                            : 'SWAP 1♥'}
                      </Text>
                    </TouchableOpacity>
                    </SpotlightTarget>
                  )}
                  {run.features.has('hints') && (
                    <Anchor name="hint">
                      <TouchableOpacity
                        testID="run-hint"
                        onPress={() => run.stats.hints > 0 && !ui.disableManualHint && run.manualHintCardIds.length === 0 && setHintTrigger(t => t + 1)}
                        hitSlop={hitSlopFor(44, 30, !isWide)}
                        style={[st.hintBtn, (run.stats.hints <= 0 || ui.disableManualHint || run.manualHintCardIds.length > 0) && { opacity: 0.4 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Use hint"
                      >
                        <Icon name="lorc/light-bulb" size={14} color={INK} />
                        <Text style={st.statText}>{run.stats.hints}</Text>
                      </TouchableOpacity>
                    </Anchor>
                  )}
                </View>
              </View>
            )}

            {hasBeltDock && (
              <View style={[st.beltDockRow, inlineSynergyOnBelt && st.beltDockRowWrap]}>
                <SpotlightTarget id="combat:weapon-belt" enabled={run.weapons.length > 0} style={{ flexShrink: 1 }}>
                  <GearBelt
                    weapons={run.weapons}
                    evolutions={liveEvolutions}
                    growth={run.growth}
                    ignition={run.lastSetIgnition}
                    counters={enemyCounters}
                    active={ticking}
                    effects={effects}
                    reduced={!effects}
                    width={hudPanelW}
                    reservedRightPx={beltReservedRightPx}
                    guardPress={thumbZoneGuarded}
                    noBottomBleed={!isWide}
                    onInspect={openWeaponInspect}
                  />
                </SpotlightTarget>
                {inlineSynergyOnBelt && hasAnySynergyItems ? (
                  <View style={st.inlineSynergyDock}>{renderSynergyItems()}</View>
                ) : null}
              </View>
            )}
          </>
        )}

        {/* Live Trick trackers, Escalating Purity, board effects & armed Evolution chip */}
        {hasSynergyChips && (
          <View style={st.synergyRow}>{renderSynergyItems()}</View>
        )}

        {practice ? (
          <TrainingLabBar
            save={startSave}
            run={run}
            dummyMode={dummyMode}
            returnLabel={sandboxReturnLabel ?? 'Done'}
            returnTestID={onSandboxReturn ? 'training-lab-return' : 'run-done'}
            actions={trainingLabActions}
          />
        ) : !chrome?.statusBanner && level.id !== '1-1' && !collapseChallengeToTopBar ? (
          <SpotlightTarget id="combat:goal-chip">
            <ChallengeStrip
              text={formatChallengeText(challenge.text, colorblind)}
              met={challenge.met}
              failed={challenge.failed}
              guardPress={thumbZoneGuarded}
              noBottomBleed={!isWide}
              onPress={() => openHudInspect({ kind: 'challenge' })}
            />
          </SpotlightTarget>
        ) : null}

        {/* The rule, one cell per trait, while it is new (always the same height: the board never moves) */}
        {traitChecks && (
          <SpotlightTarget id="combat:trait-checks">
            <TraitChecks attributes={run.attributes} checks={ended ? null : checks} added={traitAddedBy(level)} />
          </SpotlightTarget>
        )}

        {/* Docked Balatro-style Score Equation Bar (slim 1-row BASE × MULT = damage bar; tap or ? for full breakdown) */}
        {showDamageHud && (
          <SpotlightTarget id="combat:score-bar">
            <MultiplierIgnition
              ignition={run.lastSetIgnition}
              run={run}
              enabled={effects}
              wide={isWide}
              compact={isWide && hudPanelW < 365}
              landSeq={leadLandSeq}
              impactMs={leadImpactMs}
              guardPress={thumbZoneGuarded}
              onPress={() => openHudInspect({ kind: 'score' })}
            />
          </SpotlightTarget>
        )}

        {/* Unified Threat Rail docked cleanly inside the HUD frame (zero gap moat above the board!) */}
        {threatRail}

        {/* Desktop landscape sidebar: Live Build Console fills lower sidebar cleanly (tap any weapon for canonical WeaponExplainer) */}
        {isWide && run.weapons.length > 0 && (
          <View style={[st.wideConsole, !isShortLandscape && st.wideConsoleGrow, isShortLandscape && st.wideConsoleCompact]}>
            {run.weapons.length > 0 && (
              <View style={st.wideConsoleBlock}>
                <Text style={st.wideConsoleEyebrow}>EQUIPPED WEAPONS ({run.weapons.length}) · TAP TO INSPECT</Text>
                <View style={st.wideWeaponGrid}>
                  {run.weapons.map(w => {
                    const lv = run.weaponBuilds[w.id]?.level ?? 1;
                    const stacks = run.growth ? growthStacks(run.growth, w.id) : 0;
                    const ctr = counterForWeapon(w, enemyCounters);
                    const evo = liveEvoByWeapon.get(w.id);
                    const evoActive = evo?.phase === 'active';
                    const evoCooldown = evo?.phase === 'cooldown';
                    const evoAlmost = Boolean(evo?.phase === 'charging' && evo.almostReady);
                    const evoSecs = evoActive ? Math.max(0, Math.ceil(evo!.activeRemainingMs / 1000)) : 0;
                    const evoCdSecs = evoCooldown ? Math.max(1, Math.ceil(evo!.cooldownRemainingMs / 1000)) : 0;
                    const evoPct = evo
                      ? evoActive
                        ? Math.max(0, Math.min(1, evo.activeRemainingMs / Math.max(1, evo.activeDurationMs)))
                        : evoCooldown
                          ? Math.max(0, Math.min(1, evo.cooldownRemainingMs / Math.max(1, EVOLUTION_CHASSIS?.defaultCooldownMs ?? 3000)))
                          : Math.max(0, Math.min(1, evo.progress / Math.max(1, evo.target)))
                      : 0;
                    const evoUrgent = evoActive && evoSecs <= 5;
                    return (
                      <TouchableOpacity
                        key={w.id}
                        testID={`wide-weapon-${w.id}`}
                        style={[
                          st.wideWeaponRow,
                          isShortLandscape && st.wideWeaponRowCompact,
                          evoAlmost && st.wideWeaponRowAlmost,
                          evoActive && st.wideWeaponRowEvolved,
                          evoCooldown && st.wideWeaponRowCooldown,
                          ctr && !evoActive && st.wideWeaponRowCountered,
                        ]}
                        onPress={() => openWeaponInspect(w)}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`Inspect ${w.name}`}
                      >
                        <View style={st.wideWeaponHead}>
                          <WeaponAvatar weapon={w} size={20} />
                          <Text style={st.wideWeaponName} numberOfLines={1}>
                            {w.name}{weaponLevelSuffix(lv)}
                          </Text>
                          {ctr && <Text style={st.wideWeaponCounter}>−{ctr.reduction}%</Text>}
                          {stacks > 0 && <Text style={st.wideWeaponStack}>+{Math.round(stacks)}</Text>}
                        </View>
                        {evo && (
                          <View style={st.wideEvoBlock}>
                            <View style={st.wideEvoLine}>
                              <Icon
                                name={evoActive ? evo.icon : evoCooldown ? 'lorc/hourglass' : 'lorc/crystal-shine'}
                                size={10}
                                color={evoUrgent ? COLORS.impactRed : evoAlmost ? '#B45309' : evoCooldown ? '#6B7280' : '#6D28D9'}
                                noShadow
                              />
                              <Text
                                style={[
                                  st.wideEvoText,
                                  evoAlmost && st.wideEvoTextAlmost,
                                  evoUrgent && st.wideEvoTextUrgent,
                                  evoCooldown && st.wideEvoTextCooldown,
                                ]}
                                numberOfLines={1}
                              >
                                {evoActive
                                  ? `${evo.evolutionName} · ${evoSecs}s`
                                  : evoCooldown
                                    ? `Cooldown · ${evoCdSecs}s`
                                    : evoAlmost
                                      ? `${evo.conditionShort} · ${Math.max(1, evo.target - evo.progress)} LEFT!`
                                      : `${evo.conditionShort} · ${evo.progress}/${evo.target}`}
                              </Text>
                            </View>
                            <View style={st.wideEvoTrack}>
                              <View
                                style={[
                                  st.wideEvoFill,
                                  {
                                    transform: [{ scaleX: evoPct }],
                                    backgroundColor: evoUrgent
                                      ? COLORS.impactRed
                                      : evoAlmost
                                        ? '#D97706'
                                        : evoCooldown
                                          ? '#6B7280'
                                          : '#7C3AED',
                                  },
                                ]}
                              />
                            </View>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>
        )}
        </ScrollView>
      </View>

      {/* ── Board ───────────────────────────────────────── */}
      <View
        testID="run-board-wrap"
        style={[
          st.boardWrap,
          isWide && st.boardWrapWide,
          isShortLandscape && st.boardWrapShortLandscape,
          isCompactGrid && st.boardWrapCompact,
        ]}
      >
        <View
          ref={anchors.ref('board')}
          collapsable={false}
          onLayout={anchors.measure}
          style={[
            st.boardInner,
            !isWide && st.boardInnerPortraitClip,
            boardMaxWidth ? { maxWidth: boardMaxWidth } : null,
            compactBoardMaxHeight ? { maxHeight: compactBoardMaxHeight } : null,
            isDevBuild && devOverrides.layers.dimBoard && { opacity: 0.35 },
          ]}
        >
          {/* Evolution / Shading pulse: a glow behind the cards, never a card border */}
          {activeEvoCount > 0 && <EvolutionGlow active={playing && appActive} effects={effects} />}
          {(run.surge?.active || selfShadingActive) && <SurgeGlow active={playing && appActive} effects={effects} />}
          {run.frozenMs > 0 && (
            <View style={st.frozen} pointerEvents="none">
              <Icon name="lorc/snowflake-1" size={18} color="#1D4ED8" />
              <Text style={st.frozenText}>FROZEN {Math.ceil(run.frozenMs / 1000)}s</Text>
            </View>
          )}
          <CardBoardProvider overlay={cardBoardOverlay} clockMs={gambleClockMs}>
            <GameBoard
              key={attemptKey}
              cards={run.board}
              connections={run.connections}
              onMatch={handleMatch}
              onGraceSave={handleGraceSave}
              allowSelectClogged={canSacrifice}
              allowLockedCurseMatch={allowLockedCurseMatch}
              onInvalidSelection={handleInvalid}
              playerStats={boardPlayerStats}
              skipEchoRoll
              bounty={run.gear.bounty}
              weapons={run.weapons}
              procAccum={run.procAccum}
              isPlayerTurn={run.status === 'playing' && !run.caged && !halted && !fx.cutIn}
              activeAttributes={run.attributes}
              onUseHint={handleUseHint}
              triggerHint={hintTrigger}
              manualHintCardIds={run.manualHintCardIds}
              onCardBurn={handleBurn}
              isPaused={!ticking}
              lastMatchTime={lastMatchTime}
              autoPlayer={autoPlayer}
              enemy={run.foe}
              hideEnemyOverlay
              tutorialGlowCardIds={activeGlowIds}
              dimmedCardIds={activeDimIds}
              dimmedOpacity={liveGuidance?.dimOpacity}
              onSelectedCountChange={handleSelectedCount}
              onSelectedCardsChange={setBoardSelectedCards}
              onBoardIdleChange={handleBoardIdle}
              slotRef={slotRef}
              onSlotLayout={anchors.measure}
              quietRewards
              effects={effects}
              triggerCardSlot={keyCardSlot}
              triggerClearSelection={clearSelectionTrigger}
              disableSleepyIdle={practice || isFirstLevel}
            />
          </CardBoardProvider>
          {/* Pixel-aligned non-interactive board socket & Sticky overlay (zero hitbox impact!) */}
          {(totalSlotBonus > 0 || hasAnyStickyCard) && (
            <BoardSlotOverlay
              board={run.board}
              slotBonus={run.slotBonus}
              rows={boardRows}
              effects={effects}
              reduced={reducedMotion}
            />
          )}
          {/* Crisp <= 300 ms GPU-only flash for Board Wipe, Slot Empower, Shading ON / Quenched */}
          {boardCue && (
            <BoardCueFlash
              key={boardCue.seq}
              kind={boardCue.kind}
              label={boardCue.label}
              effects={effects}
              reduced={reducedMotion}
            />
          )}
          {coopSession && Boolean(run.caged) && !ended && (
            <CoopCageOverlay
              visible={Boolean(run.caged)}
              allyName={coopSession.state.allyName}
              rescueProgress={coopSession.state.rescueProgress}
              rescueNeeded={coopSession.state.rescueNeeded}
              effects={effects}
              onCheer={handleCageCheer}
            />
          )}
        </View>
      </View>

      {/* Everything that is playing right now */}
      {!(isDevBuild && devOverrides.layers.hideFx) && (
        <FxStage fx={fx} anchors={anchors} size={stage} effects={effects} hideWeaponNameTags suppressKoBanner={fightVictory && !practice} />
      )}
      <KillCamOverlay
        ignition={run.lastSetIgnition}
        victory={fightVictory && !practice}
        stars={victoryStars}
        endReason={run.endReason}
        damageReceived={run.roundStats.damageReceived}
        mistakes={run.mistakes}
        hasHearts={hasHearts}
        heartsLeft={run.hearts}
        isBoss={Boolean(level.isBoss)}
        isElite={isEliteFight}
        impactDelayMs={victoryImpactDelay}
        cinemaMode={killCamMode}
        triggerNow={fightVictory && !practice ? (run.lastSetIgnition?.lethal && slowMoCinema ? lethalLanded : true) : false}
        onImpact={handleKillCamImpact}
        onSkip={handleKillCamSkip}
        anchors={anchors}
        stageSize={stage}
        enabled={effects && !practice}
        reduced={reducedMotion}
      />
      {/* [FX-08] 300 ms Defeat Freeze-Frame + crimson fatal-source ring handing off at 0 ms into DefeatOverlay */}
      <DefeatFreezeOverlay
        active={defeatFreezeActive}
        fatal={fatalSource}
        anchors={anchors}
        stageSize={stage}
        enabled={effects && !practice}
        reduced={reducedMotion}
        onComplete={handleDefeatFreezeComplete}
      />
      {opening && effects && !practice && anchors.rect('board') && (
        <View style={st.openingLayer} pointerEvents="none" testID="run-opening">
          <Banner rect={anchors.rect('board')!} text={level.isBoss ? 'BOSS FIGHT!' : 'FIGHT!'} color={level.isBoss ? '#9F1239' : COLORS.deepOnyx} delay={120} />
        </View>
      )}
      {/* Non-blocking wave transition banner between waves ([OB-16]) */}
      {autoWaveIntermission && anchors.rect('board') && (
        <View style={st.openingLayer} pointerEvents="none" testID="run-wave-banner">
          <Banner rect={anchors.rect('board')!} text={`WAVE ${run.wave + 2}!`} color={COLORS.deepOnyx} delay={0} />
        </View>
      )}
      {!ended && fx.cutIn && (() => {
        const entries: EvolutionCutInEntry[] = [];
        for (const id of fx.cutIn.recipes) {
          const def = getWeaponEvolution(id);
          if (!def) continue;
          const rt = run.weaponEvolutions.find(e => e.evoId === id);
          const weapon = run.weapons.find(w => w.id === def.weaponId);
          const durationSec = Math.max(1, Math.round((rt?.durationMs ?? def.durationMs) / 1000));
          entries.push({ evolution: def, weapon, durationSec });
        }
        if (entries.length === 0) return null;
        return (
          <EvolutionCutIn
            key={fx.cutIn.key}
            evolutions={entries}
            weapons={run.weapons}
            size={stage}
            onDone={() => { setEvolutionHint(false); fx.dismissCutIn(); }}
            autoDismissMs={autoPlayer ? 1600 : undefined}
            hint={evolutionHint ? 'Watch the gold timer bar right on your weapon belt!' : undefined}
          />
        );
      })()}
      {/* Repeat or effects-off awakenings get a crisp non-blocking banner ([OB-08] + [AU-13]) */}
      {!ended && fx.banner && (() => {
        const entries: EvolutionBannerEntry[] = [];
        for (const id of fx.banner.recipes) {
          const def = getWeaponEvolution(id);
          if (!def) continue;
          const rt = run.weaponEvolutions.find(e => e.evoId === id);
          const weapon = run.weapons.find(w => w.id === def.weaponId);
          const secs = Math.max(1, Math.round((rt?.durationMs ?? def.durationMs) / 1000));
          entries.push({ id: def.id, name: def.name, icon: def.icon, text: def.tagline, seconds: secs, weapon });
        }
        if (entries.length === 0) return null;
        return (
          <View style={[st.bannerWrap, { top: insets.top + hudHeight / 2 }]} pointerEvents="none">
            <EvolutionBanner entries={entries} seq={fx.banner.key} />
          </View>
        );
      })()}
      <MegaFlash trigger={megaFlash} enabled={effects} stageW={stage.w || 375} />

      {/* Tip: pauses the fight until accepted. The part it talks about stays lit. */}
      {tip && !ended && (() => {
        const hudBottom = insets.top + hudHeight;
        const aboutHud = tip.anchor !== 'bottom';
        const availBelowHud = stage.h > 0 ? stage.h - hudBottom - insets.bottom : 400;
        const centerTip = isWide || (aboutHud && availBelowHud < 240);
        const maxTipH = stage.h > 0 ? Math.max(180, stage.h - insets.top - insets.bottom - 24) : undefined;
        return (
          <>
            {/* dim everything except what the tip is pointing at */}
            <View
              style={[
                st.tipDim,
                isWide
                  ? aboutHud
                    ? { top: 0, bottom: 0, left: hudPanelW, right: 0 }
                    : { top: 0, bottom: 0, left: 0, width: hudPanelW }
                  : centerTip
                    ? { top: 0, bottom: 0 }
                    : aboutHud
                      ? { top: hudBottom, bottom: 0 }
                      : { top: 0, height: hudBottom },
              ]}
            />
            <View
              style={[
                st.tipWrap,
                centerTip
                  ? {
                      top: insets.top + 8,
                      bottom: Math.max(insets.bottom, 8),
                      left: isWide && aboutHud ? hudPanelW : insets.left,
                      right: insets.right,
                      justifyContent: 'center',
                    }
                  : aboutHud
                    ? { top: hudBottom + 2 }
                    : { bottom: Math.max(insets.bottom, 12) + 8 },
              ]}
              pointerEvents="box-none"
            >
              {aboutHud && !centerTip && <View style={st.tipArrow} />}
              <View style={[st.tipCard, maxTipH ? { maxHeight: maxTipH } : null]}>
                <View style={st.tipRule} />
                <View style={st.tipBody}>
                  <ScrollView style={st.tipScroll} contentContainerStyle={st.tipScrollContent} bounces={false} showsVerticalScrollIndicator={false}>
                    <View style={st.tipHead}>
                      <View style={st.tipIcon}><Icon name={tip.icon} size={22} color={INK} /></View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={st.tipEyebrow}>{tip.label ?? 'Tip'}</Text>
                        <Text style={st.tipTitle}>{tip.title}</Text>
                      </View>
                    </View>
                    <Text style={st.tipText}>{tip.text}</Text>
                  </ScrollView>
                  <TouchableOpacity testID="tip-ok" onPress={() => { sfx('click'); setTips(q => q.slice(1)); }} style={st.tipBtn} activeOpacity={0.85}>
                    <Text style={st.tipBtnText}>Got it</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </>
        );
      })()}

      {/* [OB-13] In-place Defeat Overlay for `<250ms` instant retry without ScreenTransition */}
      {defeatOverlay && (
        <DefeatOverlay
          level={effectiveLevel}
          run={defeatOverlay.run}
          result={defeatOverlay.recorded.result}
          onRetry={() => handleInstantRetry()}
          onFullBreakdown={() => {
            const cur = defeatOverlay;
            setDefeatOverlay(null);
            onShowDefeatBreakdown?.(cur.run, cur.recorded);
          }}
          onCamp={tab => {
            setDefeatOverlay(null);
            onDefeatCamp?.(tab);
          }}
          onMap={() => {
            setDefeatOverlay(null);
            onDefeatMap?.();
          }}
          onToggleTailwind={onToggleTailwind}
        />
      )}

      <MotionModal
        visible={paused && !settingsOpen}
        interactive={paused && !settingsOpen}
        transparent
        onRequestClose={() => setPaused(false)}
      >
        <View style={st.overlay}>
          <TouchableOpacity testID="pause-backdrop" style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setPaused(false)} accessibilityLabel="Resume fight" />
          <PopIn style={[st.panel, { maxHeight: modalMaxH }]}>
            <Text style={st.panelTitle}>PAUSED</Text>
            <Text style={[st.panelSub, { fontSize: scaleText(14, textScale) }]}>
              {chrome?.pauseSubtitle ?? `${formatBattleTitle(level.id)} · ${formatVsFoe(run.foeName, practice)}`}
            </Text>
            <ScrollView style={st.panelScroll} contentContainerStyle={st.panelScrollContent} bounces={false} showsVerticalScrollIndicator={false}>
              {/* [UI-13]/[UI-03] Fight stats moved out of active play into Pause summary with registered Icon */}
              {showDamageHud && (run.totalDamage > 0 || run.biggestHit > 0 || run.matches > 0) && (
                <View style={st.pauseStatsRow} testID="pause-battle-summary">
                  <View style={st.pauseStatPill} testID="pause-total-damage">
                    <Icon name="lorc/crossed-swords" size={14} color={INK} />
                    <Text style={st.pauseStatText}>{run.totalDamage} damage</Text>
                  </View>
                  {run.biggestHit > 0 && (
                    <View style={st.pauseStatPill} testID="pause-biggest-hit">
                      <Text style={st.pauseStatText}>best hit {run.biggestHit}</Text>
                    </View>
                  )}
                  <View style={st.pauseStatPill}>
                    <Text style={st.pauseStatText}>{run.matches} Sets</Text>
                  </View>
                </View>
              )}
              {run.weapons.length > 0 && (
                <View style={st.gearRow}>
                  {run.weapons.map((w, i) => {
                    const wLv = run.weaponBuilds[w.id]?.level ?? 1;
                    return (
                      <TouchableOpacity
                        key={i}
                        style={st.gearChip}
                        onPress={() => { setPaused(false); openWeaponInspect(w); }}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`Inspect ${w.name}`}
                      >
                        <WeaponAvatar weapon={w} size={20} />
                        <Text style={st.gearText} numberOfLines={1}>{w.name}{weaponLevelSuffix(wLv)}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
              <Btn
                testID="pause-spotlight-guide"
                small
                variant="secondary"
                icon="lorc/light-bulb"
                label="Explain what’s on screen"
                onPress={() => {
                  setPaused(false);
                  replayRelevantCombatGuide();
                }}
              />
              {/* [UI-21] 1-tap Music / SFX / Haptics + All Settings without leaving the fight */}
              <PauseAudioPills onOpenAllSettings={() => setSettingsOpen(true)} />
              {onToggleEffects && (
                <Btn
                  testID="toggle-effects"
                  small
                  variant="secondary"
                  label={effects ? 'Effects: on' : 'Effects: off'}
                  onPress={onToggleEffects}
                />
              )}
              {chrome?.allowRestart !== false && (
                <Btn label={practice ? 'Start over' : 'Restart'} variant="secondary" onPress={() => { setPaused(false); onRestart(runRef.current, recordingOf()); }} />
              )}
              {practice ? (
                <>
                  <Btn testID="pause-done" label="Done practicing" variant="secondary" onPress={() => { setPaused(false); leavePractice(); }} />
                  <Text style={st.panelHint}>Practice only: nothing here is banked, and nothing is lost.</Text>
                </>
              ) : (
                <>
                  <Btn testID="pause-retreat" label={chrome?.quitLabel ?? 'Retreat to map'} variant="secondary" onPress={() => { setPaused(false); music.stop(); onQuit(runRef.current, recordingOf()); }} />
                  <Text style={st.panelHint}>
                    {chrome?.quitHint ??
                      (startSave.coinsUnlocked
                        ? 'Retreating forfeits this attempt (if you made 5+ Sets, you keep 50% of coins earned this fight).'
                        : 'Retreating forfeits this attempt.')}
                  </Text>
                </>
              )}
              {onToggleEffects && (
                <Text style={st.panelHint}>
                  {effects ? 'Effects on: the clock waits while they play.' : 'Effects off: numbers only, and the clock never waits.'}
                </Text>
              )}
            </ScrollView>
            <Btn testID="pause-resume" label="Resume" onPress={() => setPaused(false)} />
          </PopIn>
        </View>
      </MotionModal>

      {/* [UI-21] Global SettingsSheet from Pause → All Settings; closing it returns to Pause (the fight waits) */}
      {settingsOpen && (
        <SettingsSheet
          visible
          onClose={() => setSettingsOpen(false)}
          showReset={false}
          effectsOn={onToggleEffects ? effects : undefined}
          onToggleEffects={onToggleEffects}
        />
      )}

      {/* A weapon from the belt, explained (the fight waits; 1-tap dimmed backdrop dismiss per [UI-15]) */}
      <MotionModal visible={!!inspect} interactive={!!inspect} transparent onRequestClose={() => setInspect(null)}>
        <View style={st.overlay} testID="weapon-inspect-modal">
          <TouchableOpacity testID="inspect-backdrop" style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setInspect(null)} accessibilityLabel="Close weapon details" />
          <PopIn style={[st.panel, { padding: 12, maxHeight: modalMaxH }]}>
            <ScrollView style={st.panelScroll} contentContainerStyle={st.panelScrollContent} bounces={false} showsVerticalScrollIndicator={false}>
              {inspect && (() => {
                const liveIdx = run.weapons.findIndex(w => w.id === inspect.id);
                const liveWeapon = liveIdx >= 0 ? run.weapons[liveIdx] : inspect;
                const inspectMirrorTarget =
                  liveWeapon.id === UNDERSTUDY_ID
                    ? liveIdx > 0 && run.weapons[liveIdx - 1]?.id !== UNDERSTUDY_ID
                      ? run.weapons[liveIdx - 1]
                      : null
                    : undefined;
                return (
                  <WeaponExplainer
                    weapon={liveWeapon}
                    build={run.weaponBuilds[inspect.id]}
                    growth={run.growth}
                    counter={counterForWeapon(liveWeapon, enemyCounters)}
                    evolutionMode="live"
                    liveEvolution={liveEvoByWeapon.get(liveWeapon.id) ?? null}
                    equippedEvolutionId={run.equippedEvolutions?.[liveWeapon.id] ?? null}
                    unlockedEvolutionIds={run.unlockedWeaponEvolutions}
                    beltSynergyIds={beltSynergyAttrSetWithOrder(beltWeaponIds, liveWeapon.id)}
                    mirroredWeapon={inspectMirrorTarget}
                    evolutionLabTier={startSave.upgrades?.evolution_lab ?? 0}
                    defaultOpen
                  />
                );
              })()}
              {showInspectGuardTip && (
                <View style={st.inspectGuardTip} testID="hud-inspect-guard-tip">
                  <Icon name="lorc/light-bulb" size={14} color="#92400E" />
                  <Text style={st.inspectGuardTipText}>Tip: Hold any chip or tap ? on the Score bar to inspect mid-Set.</Text>
                </View>
              )}
            </ScrollView>
            <Btn testID="inspect-close" label="Back to the fight" onPress={() => setInspect(null)} />
          </PopIn>
        </View>
      </MotionModal>

      {/* [TP-11] Dev-only live fight tuning drawer */}
      {isDevBuild && (
        <FightDebugDrawer
          run={run}
          clockFrozen={Boolean(run.devClockFrozen)}
          actions={debugActions}
        />
      )}

      {/* HUD inspector: foe / passive / ★★★ goal / evolution / buff (the fight waits) */}
      <HudInspector
        target={hudInspect}
        run={run}
        shownHp={shownHp}
        challenge={challenge}
        knownEvolutions={new Set([...startSave.discoveredEvolutions, ...(run.forgedEvolutions ?? [])])}
        showGuardTip={showInspectGuardTip}
        onClose={() => setHudInspect(null)}
      />
    </Animated.View>
    </AnchorsProvider>
  );
};

/**
 * The foe's HP: [FX-24] GPU-composited `scaleX` bar + non-resetting pale damage trail
 * (zero per-frame Yoga/CSS layout `width` recalculation). A practice dummy's bar reads ∞.
 */
const HpBar: React.FC<{
  hp: number;
  max: number;
  endless?: boolean;
  rivalPacePct?: number | null;
  rivalName?: string;
}> = ({ hp, max, endless, rivalPacePct = null, rivalName }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const pct = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
  const fill = useSharedValue(pct);
  const trail = useSharedValue(pct);
  const trailTargetRef = useRef(pct);
  const trailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const prevTarget = trailTargetRef.current;
    trailTargetRef.current = pct;

    if (!appActive || reducedMotion) {
      if (trailTimerRef.current) {
        clearTimeout(trailTimerRef.current);
        trailTimerRef.current = null;
      }
      cancelAnimation(fill);
      cancelAnimation(trail);
      fill.value = pct;
      trail.value = pct;
      return;
    }

    const rising = pct > prevTarget;
    fill.value = withTiming(pct, { duration: MS.feedback, easing: EASE.enter });
    if (rising) {
      if (trailTimerRef.current) {
        clearTimeout(trailTimerRef.current);
        trailTimerRef.current = null;
      }
      cancelAnimation(trail);
      trail.value = pct;
    } else if (!trailTimerRef.current) {
      // Non-resetting catch-up timer so rapid multi-beat cascades smoothly drain trail instead of freezing forever
      trailTimerRef.current = setTimeout(() => {
        trailTimerRef.current = null;
        trail.value = withTiming(trailTargetRef.current, { duration: MS.move, easing: EASE.ui });
      }, 220);
    } else {
      // Trail catch-up is already scheduled; when it fires it will read the latest trailTargetRef.current
    }
  }, [pct, appActive, reducedMotion, fill, trail]);

  useEffect(() => () => {
    if (trailTimerRef.current) {
      clearTimeout(trailTimerRef.current);
      trailTimerRef.current = null;
    }
    cancelAnimation(fill);
    cancelAnimation(trail);
  }, [fill, trail]);

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fill.value <= 0.001 ? 0 : 1,
    transform: [{ scaleX: Math.max(0.0001, fill.value) }],
  }));
  const trailStyle = useAnimatedStyle(() => ({
    opacity: trail.value <= 0.001 ? 0 : 1,
    transform: [{ scaleX: Math.max(0.0001, trail.value) }],
  }));
  return (
    <View testID="run-foe-hp" style={st.hpTrack} accessibilityLabel={endless ? 'Foe health: endless' : `Foe health ${hp} of ${max}`}>
      <Animated.View testID="run-foe-hp-trail" style={[st.hpFill, st.hpTrail, trailStyle]} />
      <Animated.View
        testID="run-foe-hp-fill"
        style={[
          st.hpFill,
          { backgroundColor: endless ? COLORS.redSurface : pct > 0.5 ? COLORS.redSurface : pct > 0.25 ? COLORS.orangeSurface : '#B91C1C' },
          fillStyle,
        ]}
      />
      {!endless && rivalPacePct !== null && (
        <View
          testID="run-rival-pace-pip"
          pointerEvents="none"
          accessibilityLabel={rivalName ? `${rivalName}'s pace marker` : 'Rival pace marker'}
          style={[
            st.rivalPacePip,
            { left: `${Math.max(2, Math.min(98, Math.round(rivalPacePct * 100)))}%` },
          ]}
        />
      )}
      {endless ? (
        <Text style={[st.hpText, st.hpEndless]}>∞</Text>
      ) : (
        <View style={st.hpTextPill} pointerEvents="none">
          <Text style={st.hpText}>{`${hp} / ${max}`}</Text>
        </View>
      )}
    </View>
  );
};

/**
 * The ★★★ goal, under the fight. It jumps each time it moves forward ("1/2"),
 * and turns teal with a tick when it is met, so progress toward the third
 * star is felt as it happens and not only read on the results screen.
 */
const ChallengeStrip: React.FC<{
  text: string;
  met: boolean;
  failed: boolean;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ text, met, failed, guardPress = false, noBottomBleed = false, onPress }) => {
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const pop = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    // (not on the way in: only when the words change during the fight)
    if (first.current) {
      first.current = false;
      return;
    }
    if (failed) return;
    if (!reducedMotion) {
      cancelAnimation(pop);
      pop.value = withSequence(
        withTiming(met ? 1.1 : 1.05, { duration: 80, easing: EASE.enter }),
        withSpring(1, SPRING.snappy)
      );
    }
    if (met) band.cue('star', { amount: 3 });
    return () => cancelAnimation(pop);
  }, [text, met, failed, reducedMotion, pop]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <TouchableOpacity
      testID="run-challenge"
      onPress={guardPress ? NOOP : onPress}
      onLongPress={guardPress ? onPress : undefined}
      delayLongPress={250}
      hitSlop={hitSlopFor(180, 24, noBottomBleed)}
      disabled={!onPress}
      activeOpacity={guardPress ? 1 : 0.75}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`Three star goal: ${text}${met ? ', done' : ''}`}
    >
      <Animated.View style={[st.challenge, met && st.challengeMet, failed && { opacity: 0.55 }, style]}>
        <Text style={st.challengeStar}>★★★</Text>
        <Text style={[st.challengeText, { fontSize: scaleText(11, textScale) }, failed && { textDecorationLine: 'line-through' }]} numberOfLines={1}>{text}</Text>
        {met && <Icon name="lorc/checked-shield" size={14} color={COLORS.tealSurface} />}
      </Animated.View>
    </TouchableOpacity>
  );
};

/** Live tuned Combo window matching engine `comboWindowMs`. */
const comboWindowMs = (run: RunState): number =>
  comboWindowFor(
    run.passives.includes('combo') ? passiveTuningOf(run, 'combo.windowMs') : DEFAULT_COMBO_WINDOW_MS,
    run.attributes.length
  );

/** Unified live Patience window matching engine `patientWindowMs` (5000ms base, floor 2500ms). */
const patientWindowMsOf = (run: RunState): number => {
  const pt = gearModifiers(run).passiveTuning;
  const directDelta = pt?.['patience.windowMs'] ?? 0;
  const legacyPerTraitDelta = pt?.['patience.msPerTrait'] ?? 0;
  return Math.max(MIN_PATIENCE_MS, BASE_PATIENCE_MS + directDelta + legacyPerTraitDelta * run.attributes.length);
};

/** March Hare trait-scaled `[minMs, maxMs]` Beat Pocket window matching engine `beatPocketFor`. */
const beatPocketWindowOf = (run: RunState): { minMs: number; maxMs: number } => {
  const traits = run.attributes.length;
  const baseMin = passiveTuningOf(run, 'beat.minMs') || 2200;
  const baseMax = passiveTuningOf(run, 'beat.maxMs') || 4400;
  if (traits <= 2) return { minMs: Math.max(1000, baseMin - 400), maxMs: Math.max(2500, baseMax - 400) };
  if (traits === 3) return { minMs: Math.max(1200, baseMin), maxMs: Math.max(2800, baseMax) };
  if (traits === 4) return { minMs: Math.max(1400, baseMin + 400), maxMs: Math.max(3200, baseMax + 900) };
  return { minMs: Math.max(1600, baseMin + 800), maxMs: Math.max(3600, baseMax + 1800) };
};

type PassiveChipTone = 'default' | 'lit' | 'hot' | 'safe' | 'warn' | 'danger';

/**
 * March Hare live pulsing Beat Pocket meter (`RUSH / ON BEAT / DRAG` + Harmony 0–5).
 * Driven strictly off `run.passive.hareBeatElapsedMs` (zero Date.now(), zero useFrameCallback)
 * with GPU-composited `transform`/`opacity` pulse gated on `useAppActive()`.
 */
const HareBeatChip: React.FC<{
  run: RunState;
  active: boolean;
  effects: boolean;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ run, active, effects, guardPress = false, noBottomBleed = false, onPress }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const def = getPassive('four_four_pocket');
  const p = run.passive;
  const { minMs, maxMs } = beatPocketWindowOf(run);
  const elapsed = p.hareBeatElapsedMs;
  const maxStacks = Math.max(1, Math.round(passiveTuningOf(run, 'beat.maxStacks') || 5));
  const isWaveOpener = run.setsThisWave === 0;
  const isHalfBeat =
    !isWaveOpener &&
    passiveTuningOf(run, 'beat.halfBeatEnabled') > 0 &&
    elapsed >= 900 &&
    elapsed <= 1300;
  const zone: 'RUSH' | 'ON BEAT' | 'DRAG' =
    isWaveOpener || isHalfBeat || (elapsed >= minMs && elapsed <= maxMs)
      ? 'ON BEAT'
      : elapsed < minMs
        ? 'RUSH'
        : 'DRAG';

  const spanMs = Math.max(maxMs + 900, 1000);
  const progress = isWaveOpener
    ? (minMs + maxMs) / (2 * spanMs)
    : Math.max(0.03, Math.min(1, elapsed / spanMs));
  const pocketStartPct = Math.round((minMs / spanMs) * 100);
  const pocketWidthPct = Math.max(12, Math.round(((maxMs - minMs) / spanMs) * 100));

  const pulseScale = useSharedValue(1);
  const pulseOpacity = useSharedValue(1);
  const shouldPulse = active && appActive && effects && !reducedMotion && zone === 'ON BEAT';

  useEffect(() => {
    cancelAnimation(pulseScale);
    cancelAnimation(pulseOpacity);
    if (!shouldPulse) {
      pulseScale.value = 1;
      pulseOpacity.value = 1;
      return () => {
        cancelAnimation(pulseScale);
        cancelAnimation(pulseOpacity);
      };
    }
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.26, { duration: 240, easing: EASE.pop }),
        withTiming(0.94, { duration: 240, easing: EASE.drift })
      ),
      -1,
      false
    );
    pulseOpacity.value = withRepeat(
      withTiming(0.62, { duration: 240, easing: EASE.drift }),
      -1,
      true
    );
    return () => {
      cancelAnimation(pulseScale);
      cancelAnimation(pulseOpacity);
    };
  }, [shouldPulse, pulseScale, pulseOpacity]);

  const beatPipStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
    transform: [{ scale: pulseScale.value }],
  }));

  const chipStyle =
    zone === 'ON BEAT'
      ? st.passiveToneSafe
      : zone === 'DRAG'
        ? st.passiveToneWarn
        : st.passiveToneLit;
  const pipColor =
    zone === 'ON BEAT' ? '#059669' : zone === 'DRAG' ? '#DC2626' : '#D97706';
  const textColor =
    zone === 'ON BEAT' ? '#065F46' : zone === 'DRAG' ? '#991B1B' : INK;
  const label = `${zone} · H${p.hareHarmony}/${maxStacks}`;

  return (
    <TouchableOpacity
      testID="run-passive-four_four_pocket"
      onPress={guardPress ? NOOP : onPress}
      onLongPress={guardPress ? onPress : undefined}
      delayLongPress={250}
      hitSlop={hitSlopFor(92, 24, noBottomBleed)}
      disabled={!onPress}
      activeOpacity={guardPress ? 1 : 0.75}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: true }}
      style={[st.stat, st.hareBeatChip, chipStyle]}
      accessibilityLabel={`${def.name}: ${zone}, Harmony ${p.hareHarmony} of ${maxStacks}${p.hareFermataShield ? ', Fermata shield ready' : ''}`}
    >
      <Animated.View
        testID="run-hare-beat-pip"
        style={[st.hareBeatPip, { backgroundColor: pipColor }, beatPipStyle]}
      />
      <Icon name={def.icon} size={13} color={textColor} />
      <View style={st.hareBeatCol}>
        <Text style={[st.statText, { fontSize: scaleText(11, textScale), color: textColor }]} numberOfLines={1}>
          {label}
        </Text>
        <View style={st.harePocketTrack} pointerEvents="none">
          <View
            style={[
              st.harePocketZone,
              { left: `${pocketStartPct}%`, width: `${pocketWidthPct}%` },
            ]}
          />
          <View
            style={[
              st.harePocketFill,
              { backgroundColor: pipColor, transform: [{ scaleX: progress }] },
            ]}
          />
        </View>
      </View>
      {p.hareFermataShield && (
        <Icon name="lorc/checked-shield" size={11} color="#0F766E" noShadow />
      )}
    </TouchableOpacity>
  );
};

/** One passive's live state. Lit when primed/active; collapses idle state into a compact dim indicator on portrait ([UI-13]). */
const PassiveChip: React.FC<{
  id: PassiveId;
  run: RunState;
  active?: boolean;
  effects?: boolean;
  collapseIdle?: boolean;
  guardPress?: boolean;
  noBottomBleed?: boolean;
  onPress?: () => void;
}> = ({ id, run, active = true, effects = true, collapseIdle = false, guardPress = false, noBottomBleed = false, onPress }) => {
  const textScale = useTextScale();
  if (id === 'four_four_pocket') {
    return (
      <HareBeatChip
        run={run}
        active={active}
        effects={effects}
        guardPress={guardPress}
        noBottomBleed={noBottomBleed}
        onPress={onPress}
      />
    );
  }
  const def = getPassive(id);
  const p = run.passive;
  const sinceSet = run.elapsedMs - run.lastMatchAtMs;
  const sinceRealSet = (run.realElapsedMs ?? run.elapsedMs) - (run.lastMatchRealMs ?? run.lastMatchAtMs);
  let label = '';
  let lit = false;
  let alwaysExpanded = false;
  let tone: PassiveChipTone = 'default';
  switch (id) {
    case 'nine_lives': {
      const waveShield = run.waveShields ?? 0;
      if (waveShield > 0) {
        label = p.nineLivesLeft > 0 ? `shield · ${p.nineLivesLeft}` : 'shield';
        lit = true;
      } else {
        label = p.nineLivesLeft > 0 ? `${p.nineLivesLeft} life` : 'used';
        lit = p.nineLivesLeft > 0;
      }
      break;
    }
    case 'scrappy': {
      const missing = run.hearts !== null && run.maxHearts !== null ? Math.max(0, run.maxHearts - run.hearts) : 0;
      const total = passiveTuningOf(run, 'scrappy.base') + missing * passiveTuningOf(run, 'scrappy.perHeart');
      label = `+${total}`;
      lit = missing > 0;
      break;
    }
    case 'combo': {
      const live = run.combo > 0 && sinceSet <= comboWindowMs(run);
      label = live ? `×${run.combo}` : 'combo';
      lit = live;
      break;
    }
    case 'hot_streak': {
      const mult = Math.round(Math.max(1, passiveTuningOf(run, 'hotStreak.multiplier') || 1.35) * 100) / 100;
      label = p.hotStreak ? `×${mult} ready` : 'streak';
      lit = p.hotStreak;
      break;
    }
    case 'grudge': {
      const dmg = p.grudge * passiveTuningOf(run, 'grudge.damage');
      label = p.grudge > 0 ? `+${dmg}` : 'calm';
      lit = p.grudge > 0;
      break;
    }
    case 'thick_hide': {
      const sh = (run.waveShields ?? 0) + (run.shields ?? 0);
      label = sh > 0 ? `${sh} shield` : 'spent';
      lit = sh > 0;
      break;
    }
    case 'patience': {
      const wait = patientWindowMsOf(run) - sinceRealSet;
      label = wait <= 0 ? 'ready' : `${Math.ceil(wait / 1000)}s`;
      lit = wait <= 2000;
      break;
    }
    case 'deep_freeze': label = run.frozenMs > 0 ? `${Math.ceil(run.frozenMs / 1000)}s` : 'rainbow'; lit = run.frozenMs > 0; break;
    case 'zoomies': label = `in ${p.zoomiesIn}`; lit = p.zoomiesIn <= 2; break;
    case 'fetch': label = 'fetch'; lit = false; break;
    case 'big_scoop': label = `in ${p.scoopIn}`; lit = p.scoopIn <= 2; break;
    case 'tidal_counter':
      if (run.parry?.phase === 'staggered') {
        label = 'stagger!';
        lit = true;
      } else if (run.parry?.phase === 'windup') {
        label = 'counter!';
        lit = true;
      } else {
        label = p.tidalCounters > 0 ? `${p.tidalCounters}× wave` : 'ready';
        lit = false;
      }
      break;
    case 'living_monument': {
      alwaysExpanded = true;
      const cairns = run.board.filter(c => !c.isDud && (c.cairnTier ?? 0) > 0);
      const count = cairns.length;
      const topTier = cairns.reduce((mx, c) => Math.max(mx, c.cairnTier ?? 0), 0);
      const minErosion = cairns.reduce((mn, c) => Math.min(mn, c.cairnErosion ?? 99), 99);
      const maxTier = Math.min(4, Math.max(2, Math.round(passiveTuningOf(run, 'cairn.maxTier') || 3)));
      if (count > 0) {
        const readyShatter = topTier >= maxTier || count >= 2;
        label = `${count} Cairn${count === 1 ? '' : 's'} · T${topTier}${readyShatter ? '★' : ''}`;
        lit = true;
        tone = readyShatter ? 'hot' : minErosion <= 1 ? 'warn' : 'lit';
      } else {
        label = '0 Cairns';
        lit = false;
      }
      break;
    }
    case 'crucible_blaze': {
      alwaysExpanded = true;
      const whMs = Math.max(1000, passiveTuningOf(run, 'ember.whiteHotMs') || 2500);
      const embers = run.board.filter(
        c => !c.isDud && (c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0)
      );
      const whiteHot = embers.filter(c =>
        c.emberUntil !== undefined ? c.emberUntil - run.elapsedMs <= whMs : c.emberSetsLeft === 1
      ).length;
      const ashDuds = run.board.filter(
        c => c.isDud && (c.ashSetsLeft !== undefined || c.ashUntil !== undefined)
      ).length;
      if (whiteHot > 0) {
        label = ashDuds > 0 ? `${embers.length} HOT! · ${ashDuds} Ash` : `${embers.length} HOT!`;
        lit = true;
        tone = 'hot';
      } else if (embers.length > 0) {
        label =
          ashDuds > 0
            ? `${embers.length} Ember · ${ashDuds} Ash`
            : `${embers.length} Ember${embers.length === 1 ? '' : 's'}`;
        lit = true;
        tone = 'lit';
      } else if (ashDuds > 0) {
        label = `${ashDuds} Ash Dud`;
        lit = true;
        tone = 'warn';
      } else {
        label = '0 Embers';
        lit = false;
      }
      break;
    }
    case 'chromatic_ladder': {
      alwaysExpanded = true;
      const rung = p.prismRung;
      const prevDiff = p.prismPrevDiff;
      const rungBadge = rung >= 3 ? `R${rung}★` : rung > 0 ? `R${rung}` : '1→2→3★';
      if (p.prismFreeNote) {
        label = `${rungBadge} · FREE`;
        lit = true;
        tone = 'safe';
      } else if (prevDiff > 0) {
        label = `${rungBadge} · ≠${prevDiff}`;
        lit = true;
        tone = rung >= 3 ? 'hot' : 'lit';
      } else {
        label = '1→2→3★';
        lit = false;
      }
      break;
    }
    case 'counterfeit_stamp': {
      alwaysExpanded = true;
      const every = Math.max(1, Math.round(passiveTuningOf(run, 'contraband.stampEvery') || 3));
      const graces = run.stats.graces;
      if (p.stampReady) {
        label = `STAMP READY · ${graces}G`;
        lit = true;
        tone = 'safe';
      } else {
        label = `Stamp ${p.stampProgress}/${every} · ${graces}G`;
        lit = graces > 0 || p.stampProgress > 0;
        tone = lit ? 'lit' : 'default';
      }
      break;
    }
    case 'three_shell_finale': {
      alwaysExpanded = true;
      const veiledCount = run.board.filter(c => !c.isDud && c.veiled).length;
      const previewCount = run.board.filter(
        c => !c.isDud && !c.veiled && c.veiledFlashUntilMs !== undefined
      ).length;
      if (veiledCount > 0) {
        label = `3rd ×2 · ${veiledCount} Shell${veiledCount === 1 ? '' : 's'}`;
        lit = true;
        tone = 'hot';
      } else if (previewCount > 0) {
        label = `3rd ×2 · ${previewCount} Flash`;
        lit = true;
        tone = 'lit';
      } else {
        label = '3rd Tap ×2';
        lit = false;
      }
      break;
    }
    case 'voltaic_storm': {
      alwaysExpanded = true;
      if (p.stormTier === 0) {
        label = 'CALM · Bolt';
        lit = false;
      } else {
        const tierLabel = p.stormTier === 2 ? 'SUPERCELL +2' : 'STORM +1';
        const countdown =
          run.timeLeft !== null || p.stormMsLeft > 0
            ? `${Math.max(0, Math.ceil(p.stormMsLeft / 1000))}s`
            : `${p.stormSetsLeft}S`;
        label = p.stormSatisfied ? `${tierLabel} · ${countdown} ✓` : `${tierLabel} · ${countdown}!`;
        lit = true;
        tone = p.stormSatisfied ? 'safe' : 'warn';
      }
      break;
    }
    case 'coiled_ambush': {
      alwaysExpanded = true;
      const step = p.viperFlurryStep;
      if (step === 0) {
        const maxCoil = Math.max(1.1, passiveTuningOf(run, 'viper.coilMaxMult') || 1.5);
        const full = p.viperCoilMult >= maxCoil - 0.01;
        label = full ? `COIL ${p.viperCoilMult.toFixed(2)}×!` : `Coil ${p.viperCoilMult.toFixed(2)}×`;
        lit = p.viperCoilMult > 1.05;
        tone = full ? 'hot' : lit ? 'lit' : 'default';
      } else {
        const secs = (Math.max(0, p.viperChainMsLeft) / 1000).toFixed(1);
        if (step === 1) {
          label = `SET 2 NOW! ${secs}s`;
          lit = true;
          tone = 'danger';
        } else if (step === 2) {
          const m3 = Math.round((passiveTuningOf(run, 'viper.thirdStrikeMult') || 2.0) * 10) / 10;
          label = `SET 3: ${m3}× · ${secs}s`;
          lit = true;
          tone = 'hot';
        } else {
          const m4 = Math.round((passiveTuningOf(run, 'viper.fourthStrikeMult') || 2.5) * 10) / 10;
          label = `SET 4: ${m4}× · ${secs}s`;
          lit = true;
          tone = 'hot';
        }
      }
      break;
    }
  }
  const compactIdle = collapseIdle && !lit && !alwaysExpanded;
  const toneStyle =
    tone === 'danger'
      ? st.passiveToneDanger
      : tone === 'warn'
        ? st.passiveToneWarn
        : tone === 'hot'
          ? st.passiveToneHot
          : tone === 'safe'
            ? st.passiveToneSafe
            : lit
              ? st.passiveToneLit
              : null;
  const iconAndTextColor =
    tone === 'danger'
      ? '#FFFFFF'
      : tone === 'warn'
        ? '#991B1B'
        : tone === 'safe'
          ? '#065F46'
          : INK;
  return (
    <TouchableOpacity
      testID={`run-passive-${id}`}
      onPress={guardPress ? NOOP : onPress}
      onLongPress={guardPress ? onPress : undefined}
      delayLongPress={250}
      hitSlop={hitSlopFor(compactIdle ? 24 : 44, 24, noBottomBleed)}
      disabled={!onPress}
      activeOpacity={guardPress ? 1 : 0.75}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={{ expanded: !compactIdle }}
      style={[
        st.stat,
        toneStyle,
        compactIdle && st.passiveIdlePip,
        !lit && !compactIdle && { opacity: alwaysExpanded ? 0.88 : 0.6 },
      ]}
      accessibilityLabel={`${def.name}: ${label}`}
    >
      <Icon name={def.icon} size={13} color={iconAndTextColor} />
      {!compactIdle && (
        <Text
          style={[st.statText, { fontSize: scaleText(11, textScale), color: iconAndTextColor }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
};

/** Riveted warm gold/amber Permanent Board-Slot Power badge that pops cleanly when empowered. */
const SlotPowerBadge: React.FC<{
  slotIndex: number;
  bonus: number;
  effects: boolean;
  reduced: boolean;
}> = ({ slotIndex, bonus, effects, reduced }) => {
  const prevBonus = useRef(bonus);
  const pop = useSharedValue(1);

  useEffect(() => {
    if (bonus > prevBonus.current && effects && !reduced) {
      cancelAnimation(pop);
      pop.value = withSequence(
        withTiming(1.24, { duration: MS.feedback, easing: EASE.pop }),
        withSpring(1, SPRING.snappy)
      );
    }
    prevBonus.current = bonus;
  }, [bonus, effects, reduced, pop]);

  useEffect(() => () => cancelAnimation(pop), [pop]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pop.value }],
  }));

  return (
    <Animated.View
      testID={`slot-power-badge-${slotIndex}`}
      pointerEvents="none"
      accessibilityLabel={`Permanent slot power plus ${Math.round(bonus)}`}
      style={[st.slotPowerBadge, animStyle]}
    >
      <Icon name="lorc/anvil-impact" size={9.5} color="#78350F" noShadow />
      <Text style={st.slotPowerBadgeText}>+{Math.round(bonus)}</Text>
    </Animated.View>
  );
};

/**
 * Pixel-aligned non-interactive grid layered inside `boardInner` (mirrors `GameBoard`'s
 * exact `padding: 5, gap: 5`, `rows × 3` flex cells) to render:
 *   1. Permanent Board-Slot Power (`slotBonus[idx] > 0`) gold socket frame + bottom-center anvil badge
 *      — visually anchored to the board socket itself, distinct from temporary `card.bonusPoints` Card Power on the card face.
 *   2. Unified Sticky Card (`isCardSticky(card)`) tactile dashed amber slot rim across Piñata, Tar Pit,
 *      Monolith, Enemy Armored, and Chain Gang (paired with the unified Sticky boot chip on `Card`).
 */
const BoardSlotOverlay: React.FC<{
  board: readonly Card[];
  slotBonus?: readonly number[];
  rows: number;
  effects: boolean;
  reduced: boolean;
}> = ({ board, slotBonus, rows, effects, reduced }) => (
  <View pointerEvents="none" style={st.slotOverlayGrid} testID="board-slot-overlay">
    {Array.from({ length: rows }).map((_, rowIdx) => (
      <View key={rowIdx} style={st.slotOverlayRow}>
        {[0, 1, 2].map(colIdx => {
          const slotIdx = rowIdx * 3 + colIdx;
          const card = board[slotIdx];
          const bonus = slotBonus?.[slotIdx] ?? 0;
          const isSticky = Boolean(card && !card.isDud && !card.isFaceDown && isCardSticky(card));
          return (
            <View key={slotIdx} style={st.slotOverlayCell}>
              {bonus > 0 && (
                <>
                  <View style={st.slotPowerSocketRim} testID={`slot-power-frame-${slotIdx}`} />
                  <View style={st.slotPowerBadgeAnchor}>
                    <SlotPowerBadge slotIndex={slotIdx} bonus={bonus} effects={effects} reduced={reduced} />
                  </View>
                </>
              )}
              {isSticky && (
                <View style={st.stickyCardRim} testID={`slot-sticky-frame-${slotIdx}`} />
              )}
            </View>
          );
        })}
      </View>
    ))}
  </View>
);

const BOARD_CUE_PALETTE = {
  board_wipe: { bg: 'rgba(220, 38, 38, 0.24)', border: '#DC2626', pillBg: '#991B1B', icon: 'skoll/nuclear-bomb' as IconName },
  slot_empower: { bg: 'rgba(245, 158, 11, 0.20)', border: '#D97706', pillBg: '#92400E', icon: 'lorc/anvil-impact' as IconName },
  shading_on: { bg: 'rgba(124, 58, 237, 0.22)', border: '#7C3AED', pillBg: '#5B21B6', icon: 'lorc/layered-armor' as IconName },
  shading_quenched: { bg: 'rgba(14, 165, 233, 0.20)', border: '#0284C7', pillBg: '#0369A1', icon: 'delapouite/sparkles' as IconName },
} as const;

/** Crisp <= 300 ms GPU-only one-shot overlay for Board Wipe, Slot Empower, and Shading transitions (zero FX_BUDGET drag). */
const BoardCueFlash: React.FC<{
  kind: 'board_wipe' | 'slot_empower' | 'shading_on' | 'shading_quenched';
  label: string;
  effects: boolean;
  reduced: boolean;
}> = ({ kind, label, effects, reduced }) => {
  const palette = BOARD_CUE_PALETTE[kind];
  const opacity = useSharedValue(effects && !reduced ? 0 : 0.9);
  const scale = useSharedValue(effects && !reduced ? 0.92 : 1);

  useEffect(() => {
    if (!effects || reduced) {
      opacity.value = withSequence(
        withTiming(0.85, { duration: 40, easing: EASE.ui }),
        withDelay(180, withTiming(0, { duration: 80, easing: EASE.exitSoft }))
      );
      scale.value = 1;
      return () => {
        cancelAnimation(opacity);
        cancelAnimation(scale);
      };
    }
    opacity.value = withSequence(
      withTiming(1, { duration: 70, easing: EASE.enter }),
      withDelay(110, withTiming(0, { duration: 120, easing: EASE.exitSoft }))
    );
    scale.value = withSequence(
      withTiming(1.03, { duration: 90, easing: EASE.pop }),
      withTiming(1, { duration: 190, easing: EASE.exitSoft })
    );
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(scale);
    };
  }, [effects, reduced, opacity, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      testID={`board-cue-${kind}`}
      style={[
        st.boardCueOverlay,
        { backgroundColor: palette.bg, borderColor: palette.border },
        animStyle,
      ]}
    >
      <View style={[st.boardCuePill, { backgroundColor: palette.pillBg }]}>
        <Icon name={palette.icon} size={13} color={COLORS.actionYellow} noShadow />
        <Text style={st.boardCueText}>{label}</Text>
      </View>
    </Animated.View>
  );
};

/** Soft pulsing glow behind the board while an evolution runs ([FX-14] gated on appActive, effects & reducedMotion). */
const EvolutionGlow: React.FC<{ active: boolean; effects?: boolean }> = ({ active, effects = true }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const shouldPulse = active && appActive && effects && !reducedMotion;
  const o = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(o);
    if (!shouldPulse) {
      if (!appActive) {
        o.value = 0.32;
      } else {
        o.value = withTiming(0.32, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      }
      return () => cancelAnimation(o);
    }
    o.value = withSequence(
      withTiming(0.24, { duration: MS.quick, easing: EASE.ui }),
      withRepeat(withTiming(0.54, { duration: 680, easing: EASE.drift }), -1, true)
    );
    return () => cancelAnimation(o);
  }, [shouldPulse, appActive, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View testID="evolution-glow" pointerEvents="none" style={[st.glow, style]} />;
};

/**
 * Shading Surge meter: [FX-24] 60fps GPU `scaleX` fill interpolated over `TICK_MS`,
 * plus [FX-14] border-accent rim pulse gated strictly on `active && appActive && effects && !reducedMotion`
 * (zero text scaling jitter).
 */
const SurgeBar: React.FC<{
  surge: NonNullable<RunState['surge']>;
  active: boolean;
  compact?: boolean;
  effects?: boolean;
}> = ({
  surge,
  active,
  compact = false,
  effects = true,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const secs = Math.ceil(surge.msLeft / 1000);
  const durationMs = surge.active ? SURGE_RULES.surgeMs : SURGE_RULES.calmMs;
  const fill = Math.max(0, Math.min(1, surge.active ? surge.msLeft / SURGE_RULES.surgeMs : 1 - surge.msLeft / SURGE_RULES.calmMs));
  const imminent = !surge.active && surge.msLeft <= SURGE_RULES.warnMs;

  const fillSv = useSharedValue(fill);
  const prevSurgeActiveRef = useRef(surge.active);
  const glideActive = active && appActive && effects && !reducedMotion && durationMs > 0;

  useEffect(() => {
    const phaseChanged = prevSurgeActiveRef.current !== surge.active;
    prevSurgeActiveRef.current = surge.active;

    if (!glideActive) {
      cancelAnimation(fillSv);
      fillSv.value = fill;
      return;
    }

    if (phaseChanged || Math.abs(fillSv.value - fill) > 0.14) {
      cancelAnimation(fillSv);
      fillSv.value = fill;
    }

    const delta = TICK_MS / durationMs;
    const nextFill = surge.active ? Math.max(0, fill - delta) : Math.min(1, fill + delta);
    fillSv.value = withTiming(nextFill, { duration: TICK_MS, easing: EASE.linear });

    return () => cancelAnimation(fillSv);
  }, [fill, surge.active, durationMs, glideActive, fillSv]);

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fillSv.value <= 0.001 ? 0 : 1,
    transform: [{ scaleX: Math.max(0.0001, fillSv.value) }],
  }));

  // Border-accent pulse overlay (GPU opacity only — never scales bar text!)
  const rimPulse = useSharedValue(0);
  const shouldPulse = active && appActive && effects && !reducedMotion && (imminent || surge.active);
  useEffect(() => {
    if (!shouldPulse) {
      cancelAnimation(rimPulse);
      rimPulse.value = imminent || surge.active ? 0.45 : 0;
      return;
    }
    rimPulse.value = 0.2;
    rimPulse.value = withRepeat(withTiming(0.95, { duration: MS.move, easing: EASE.drift }), -1, true);
    return () => cancelAnimation(rimPulse);
  }, [shouldPulse, imminent, surge.active, rimPulse]);
  const rimStyle = useAnimatedStyle(() => ({ opacity: rimPulse.value }));

  const fullLabel = surge.active
    ? `SHADING SURGE · SETS ×${SURGE_RULES.multiplier} · ${secs}s`
    : imminent
      ? `SURGE IN ${secs}s · GET READY`
      : `Shading surge in ${secs}s`;
  const label = compact
    ? surge.active
      ? `×${SURGE_RULES.multiplier} SURGE ${secs}s`
      : imminent
        ? `SURGE ${secs}s!`
        : `Surge ${secs}s`
    : fullLabel;
  return (
    <View
      testID="run-surge-bar"
      accessibilityLabel={fullLabel}
      style={[
        st.surgeBar,
        compact && st.surgeBarCompact,
        surge.active && st.surgeBarLive,
        imminent && st.surgeBarSoon,
      ]}
    >
      <Animated.View
        testID="surge-bar-fill"
        pointerEvents="none"
        style={[st.surgeFill, surge.active && st.surgeFillLive, fillStyle]}
      />
      {(imminent || surge.active) && (
        <Animated.View
          pointerEvents="none"
          testID="surge-bar-pulse-ring"
          style={[st.surgePulseRing, surge.active && st.surgePulseRingLive, rimStyle]}
        />
      )}
      <Icon name="lorc/stone-block" size={compact ? 11 : 13} color={surge.active ? '#FFFFFF' : TONE.surge} />
      <Text style={[st.surgeText, compact && st.surgeTextCompact, surge.active && { color: '#FFFFFF' }]} numberOfLines={1}>{label}</Text>
    </View>
  );
};

const SurgeGlow: React.FC<{ active: boolean; effects?: boolean }> = ({ active, effects = true }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const shouldPulse = active && appActive && effects && !reducedMotion;
  const o = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(o);
    if (!shouldPulse) {
      if (!appActive) {
        o.value = 0.28;
      } else {
        o.value = withTiming(0.28, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      }
      return () => cancelAnimation(o);
    }
    o.value = withSequence(
      withTiming(0.2, { duration: MS.quick, easing: EASE.ui }),
      withRepeat(withTiming(0.48, { duration: 540, easing: EASE.drift }), -1, true)
    );
    return () => cancelAnimation(o);
  }, [shouldPulse, appActive, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View testID="surge-glow" pointerEvents="none" style={[st.glow, { backgroundColor: TONE.surge }, style]} />;
};

/** Your hearts, under your fighter on a roomy stage or beside them on a compact stage. */
const Hearts: React.FC<{
  hearts: number;
  max: number;
  compact?: boolean;
  showYouLabel?: boolean;
  inlineCompact?: boolean;
}> = ({
  hearts,
  max,
  compact = false,
  showYouLabel = false,
  inlineCompact = compact,
}) => {
  if (max > 5 || (compact && max > 3)) {
    return (
      <View
        style={[st.heartsPill, compact && st.heartsPillCompact, inlineCompact && st.heartsPillInline]}
        accessibilityLabel={`Your hearts: ${hearts} of ${max}`}
      >
        {showYouLabel && <Text style={st.heartsYouTag}>YOU</Text>}
        <Heart size={compact ? 11 : 13} />
        <Text style={[st.heartsText, compact && st.heartsTextCompact]}>{hearts}/{max}</Text>
      </View>
    );
  }
  return (
    <View
      style={[st.heartsPill, compact && st.heartsPillCompact, inlineCompact && st.heartsPillInline]}
      accessibilityLabel={`Your hearts: ${hearts} of ${max}`}
    >
      {showYouLabel && <Text style={st.heartsYouTag}>YOU</Text>}
      {Array.from({ length: max }).map((_, i) => (
        <Heart key={i} size={compact ? 11 : 13} filled={i < hearts} />
      ))}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1 },
  rootWide: { flexDirection: 'row' },
  hud: { backgroundColor: COLORS.canvasWhite, borderBottomWidth: 2, borderBottomColor: INK, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 3, gap: 3.5, zIndex: 20 },
  hudCompact: { paddingTop: 3, paddingBottom: 2, gap: 2.5 },
  hudWide: { borderBottomWidth: 0, borderRightWidth: 2, borderRightColor: INK, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12, gap: 8, justifyContent: 'flex-start', minHeight: 0, overflow: 'hidden' },
  hudWideShort: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 6, gap: 5 },
  hudPortraitBody: { flexGrow: 0, flexShrink: 0, overflow: 'visible' },
  hudWideScroll: { flex: 1, minHeight: 0 },
  hudBodyContent: { gap: 3.5 },
  hudBodyCompact: { gap: 2.5 },
  hudWideBodyContent: { gap: 7, flexGrow: 1 },
  hudShortLandscapeBodyContent: { gap: 4 },
  hudTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  foeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  foeHpTag: { marginLeft: 'auto', flexShrink: 1, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7, color: '#991B1B', backgroundColor: '#FEE2E2', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  bossTag: { fontWeight: '900', fontSize: 11, letterSpacing: 1, color: INK, backgroundColor: COLORS.actionYellow, borderWidth: 1.5, borderColor: INK, borderRadius: 4, paddingHorizontal: 4.5, overflow: 'hidden' },
  collapsedChallengePill: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 1 },
  statusPill: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '58%', backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1, borderColor: '#C9C2B8', paddingHorizontal: 6, paddingVertical: 1 },
  statusPillText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  // The battle stage: a strip of the world the fight happens in
  stage: { borderRadius: 12, borderWidth: 2, borderColor: INK, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 3, overflow: 'visible' },
  stageCompact: { borderRadius: 10, paddingHorizontal: 7, paddingTop: 2, paddingBottom: 2 },
  // (the sky gradient, horizon silhouette, and ground are clipped cleanly to the stage's rounded corners)
  stageClip: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 10, overflow: 'hidden' },
  stageSpeechOverlay: { position: 'absolute', top: 4, left: 8, right: 8, zIndex: 20 },
  coopToastWrap: { position: 'absolute', top: -10, left: 10, right: 10, alignItems: 'center', zIndex: 40 },
  coopToastPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F0FDFA', borderRadius: 999, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 8, paddingVertical: 1.5, maxWidth: '84%' },
  coopToastText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', color: '#115E59' },
  dualSpeechRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  dualSpeechHalf: { flex: 1, minWidth: 0 },
  stageFloor: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  stageHeroesGroup: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, flexShrink: 1, minWidth: 0 },
  stageSide: { alignItems: 'center', gap: 2 },
  stageSideCompact: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  stageMiddle: { flex: 1, minWidth: 0, alignSelf: 'stretch', justifyContent: 'center', alignItems: 'center', paddingBottom: 3 },
  stageMiddleCompact: { justifyContent: 'flex-start', paddingTop: 2, paddingBottom: 10 },
  stageMiddleCompactBubble: { justifyContent: 'center', paddingTop: 1, paddingBottom: 2 },
  compactBubbleSlot: { width: '100%', zIndex: 25, alignItems: 'center', justifyContent: 'center' },
  foeStageWrap: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end' },
  bossShadowHalo: { position: 'absolute', bottom: -1, backgroundColor: 'rgba(18, 18, 18, 0.32)' },
  pauseBtn: { width: 36, height: 36, borderRadius: 8, borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  pauseText: { fontWeight: '900', fontSize: 13, color: INK, letterSpacing: -1 },
  heartsPill: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5.5, paddingVertical: 1, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite },
  heartsPillCompact: { paddingHorizontal: 4.5, paddingVertical: 0.5 },
  heartsPillInline: { marginBottom: 3, marginLeft: 2 },
  heartsYouTag: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5, color: COLORS.tealSurface, marginRight: 2 },
  youTagPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: '#FFFBEB' },
  youTagText: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.7, color: COLORS.tealSurface },
  heartsText: { fontWeight: '900', color: INK, fontSize: 11, fontVariant: ['tabular-nums'] },
  heartsTextCompact: { fontSize: 11 },
  foeName: { fontWeight: '900', fontSize: 13.5, color: INK, flexShrink: 1 },
  wave: { fontWeight: '900', fontSize: 11, color: INK, letterSpacing: 0.5 },
  hpTrack: { height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: INK, backgroundColor: '#F1E9E0', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  hpFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left center' },
  rivalPacePip: { position: 'absolute', top: 1, bottom: 1, width: 4, marginLeft: -2, borderRadius: 2, backgroundColor: COLORS.actionYellow, borderWidth: 1, borderColor: INK, zIndex: 4 },
  hpTrail: { backgroundColor: '#FFE9A8' },
  hpTextPill: { backgroundColor: 'rgba(255, 253, 247, 0.9)', paddingHorizontal: 6, borderRadius: 3 },
  hpText: { textAlign: 'center', fontWeight: '900', fontSize: 11, color: INK, fontVariant: ['tabular-nums'] },
  hpEndless: { fontSize: 15, lineHeight: 16, color: COLORS.canvasWhite },
  doneBtn: { backgroundColor: COLORS.actionYellow, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 2 },
  doneText: { fontWeight: '900', fontSize: 11, letterSpacing: 1, color: INK },
  idleTrack: { height: 4, borderRadius: 2, backgroundColor: '#EEE', overflow: 'hidden', position: 'relative' },
  idleFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: COLORS.impactOrange, transformOrigin: 'left center' },
  counters: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', columnGap: 5, rowGap: 1, paddingHorizontal: 4 },
  counter: { fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  counterHot: { color: COLORS.orangeSurface },
  comboPill: { backgroundColor: COLORS.orangeSurface, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 0.5 },
  comboText: { fontSize: 11.5, fontWeight: '900', color: COLORS.canvasWhite, fontVariant: ['tabular-nums'] },
  counterDim: { fontSize: 11, fontWeight: '800', color: 'rgba(56, 56, 56, 0.86)', fontVariant: ['tabular-nums'] },
  glow: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 14, backgroundColor: '#FDE68A' },
  bannerWrap: { position: 'absolute', left: 0, right: 0, zIndex: 250 },
  openingLayer: { ...StyleSheet.absoluteFillObject, zIndex: 245 },
  sparseRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'nowrap' },
  resourceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  resourceRowWrap: { flexWrap: 'wrap', rowGap: 3 },
  resourceLeft: { flexDirection: 'row', alignItems: 'center', gap: 3.5, flex: 1, minWidth: 0, flexWrap: 'nowrap' },
  resourceLeftWrap: { flexGrow: 0, flexShrink: 1, flexWrap: 'wrap', rowGap: 3 },
  resourceRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  resourceRightWrap: { marginLeft: 'auto', flexWrap: 'wrap', rowGap: 3 },
  beltDockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  beltDockRowWrap: { flexWrap: 'wrap', justifyContent: 'flex-start', rowGap: 3 },
  inlineSynergyDock: { flex: 1, minWidth: 120, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 3.5 },
  rightDock: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3.5, flexShrink: 0 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 24, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite, flexShrink: 1 },
  passiveIdlePip: { width: 24, height: 24, paddingHorizontal: 0, justifyContent: 'center', opacity: 0.45, flexShrink: 0 },
  passiveToneLit: { backgroundColor: '#FFF1C7', borderColor: INK },
  passiveToneHot: { backgroundColor: '#FEF08A', borderColor: '#B45309' },
  passiveToneSafe: { backgroundColor: '#D1FAE5', borderColor: '#047857' },
  passiveToneWarn: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  passiveToneDanger: { backgroundColor: COLORS.redSurface, borderColor: '#7F1D1D' },
  hareBeatChip: { gap: 4, paddingHorizontal: 7, paddingVertical: 2 },
  hareBeatPip: { width: 7, height: 7, borderRadius: 3.5, flexShrink: 0 },
  hareBeatCol: { flexShrink: 1, minWidth: 0, gap: 1.5 },
  harePocketTrack: { height: 3.5, borderRadius: 2, backgroundColor: 'rgba(18, 18, 18, 0.14)', overflow: 'hidden', position: 'relative' },
  harePocketZone: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(5, 150, 105, 0.36)' },
  harePocketFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 2, transformOrigin: 'left center' },
  statWarn: { backgroundColor: '#FFE1DE', borderColor: COLORS.impactRed },
  statHeld: { backgroundColor: '#D4F4EE', borderColor: COLORS.logicTeal },
  shieldChip: { backgroundColor: '#DBEAFE', borderColor: '#1D4ED8' },
  shieldChipText: { color: '#1E3A8A' },
  statText: { flexShrink: 1, fontWeight: '900', color: INK, fontSize: 11, fontVariant: ['tabular-nums'] },
  hintBtn: { flexDirection: 'row', alignItems: 'center', gap: 2.5, minHeight: 30, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: INK, backgroundColor: COLORS.actionYellow },
  sacrificeBtn: { flexDirection: 'row', alignItems: 'center', gap: 2.5, minHeight: 30, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#991B1B', backgroundColor: '#FEE2E2' },
  sacrificeBtnArmed: { backgroundColor: '#FECACA', borderColor: '#7F1D1D' },
  sacrificeText: { flexShrink: 1, fontWeight: '900', color: '#991B1B', fontSize: 11, fontVariant: ['tabular-nums'] },
  synergyRow: { flexDirection: 'row', alignItems: 'center', gap: 3.5, flexWrap: 'wrap' },
  purityChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6.5, paddingVertical: 1.5 },
  purityChipHot: { backgroundColor: '#CCFBF1', borderColor: TONE.upside },
  purityChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  shadingOverrideChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: '#EDE9FE', borderRadius: 999, borderWidth: 1.5, borderColor: '#6D28D9', paddingHorizontal: 6.5, paddingVertical: 1.5 },
  shadingOverrideText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#4C1D95' },
  slotPowerHudChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: '#FEF3C7', borderRadius: 999, borderWidth: 1.5, borderColor: '#B45309', paddingHorizontal: 6.5, paddingVertical: 1.5 },
  slotPowerHudText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#78350F', fontVariant: ['tabular-nums'] },
  evoChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: TONE.comboPale, borderRadius: 999, borderWidth: 1.5, borderColor: TONE.violet, paddingHorizontal: 6.5, paddingVertical: 1.5 },
  evoChipReady: { backgroundColor: COLORS.actionYellow, borderColor: INK },
  evoChipText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK },
  frozen: { position: 'absolute', top: 10, alignSelf: 'center', zIndex: 60, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#DBEAFE', borderWidth: 2, borderColor: '#1D4ED8', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  frozenText: { fontWeight: '900', fontSize: 12, color: '#1D4ED8', letterSpacing: 1 },
  challenge: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 22, backgroundColor: COLORS.paperBeige, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2 },
  challengeMet: { backgroundColor: '#D4F4EE' },
  challengeStar: { color: '#E0A800', fontSize: 11, fontWeight: '900' },
  challengeText: { flex: 1, fontSize: 11, fontWeight: '700', color: INK },
  practiceBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F3EFE6', borderRadius: 6, borderWidth: 1, borderColor: '#C9C2B8', paddingHorizontal: 8, paddingVertical: 4 },
  practiceBannerText: { flex: 1, flexShrink: 1, fontSize: 11, lineHeight: 15, fontWeight: '700', color: INK },
  threatRail: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  threatRailStacked: { flexDirection: 'column', gap: 5 },
  threatRowSlot: { flexDirection: 'row', width: '100%' },
  wideConsole: { backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', padding: 10, gap: 10 },
  wideConsoleGrow: { flex: 1 },
  wideConsoleCompact: { flexShrink: 0, padding: 6, gap: 6 },
  wideConsoleBlock: { gap: 5 },
  wideConsoleEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: TONE.spent },
  wideWeaponGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  wideWeaponRow: { width: '48.5%', flexDirection: 'column', gap: 4, backgroundColor: COLORS.canvasWhite, borderRadius: 7, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 5, minHeight: 38 },
  wideWeaponRowCompact: { paddingHorizontal: 5, paddingVertical: 3.5, minHeight: 30, gap: 2.5 },
  wideWeaponRowAlmost: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  wideWeaponRowEvolved: { backgroundColor: COLORS.actionYellow, borderColor: INK },
  wideWeaponRowCooldown: { backgroundColor: '#E5E7EB', borderColor: '#9CA3AF' },
  wideWeaponRowCountered: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  wideWeaponHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  wideWeaponName: { flex: 1, minWidth: 0, fontSize: 11, fontWeight: '800', color: INK },
  wideWeaponCounter: { fontSize: 11, fontWeight: '900', color: '#B91C1C', fontVariant: ['tabular-nums'] },
  wideWeaponStack: { fontSize: 11, fontWeight: '900', color: INK, backgroundColor: COLORS.actionYellow, borderRadius: 4, paddingHorizontal: 3.5, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  wideEvoBlock: { gap: 2 },
  wideEvoLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  wideEvoText: { flex: 1, flexShrink: 1, fontSize: 9.5, fontWeight: '800', color: '#4C1D95', fontVariant: ['tabular-nums'] },
  wideEvoTextAlmost: { color: '#92400E', fontWeight: '900' },
  wideEvoTextUrgent: { color: '#B91C1C', fontWeight: '900' },
  wideEvoTextCooldown: { color: '#4B5563' },
  wideEvoTrack: { height: 3, borderRadius: 1.5, backgroundColor: 'rgba(18, 18, 18, 0.14)', overflow: 'hidden' },
  wideEvoFill: { width: '100%', height: '100%', borderRadius: 1.5, transformOrigin: 'left center' },
  // [UI-15] 8px non-interactive dead-zone buffer below st.hud on mobile portrait + top clip on boardInner
  boardWrap: { flex: 1, minWidth: 0, minHeight: 0, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 4 },
  boardWrapWide: { padding: 12, alignItems: 'center', justifyContent: 'center' },
  boardWrapShortLandscape: { padding: 6 },
  boardWrapCompact: { justifyContent: 'center', alignItems: 'center' },
  boardInner: { flex: 1, width: '100%', minHeight: 0, position: 'relative' },
  boardInnerPortraitClip: { overflow: 'hidden' },
  slotOverlayGrid: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, padding: 5, gap: 5, zIndex: 24 },
  slotOverlayRow: { flex: 1, flexDirection: 'row', gap: 5, minHeight: 0 },
  slotOverlayCell: { flex: 1, minWidth: 0, minHeight: 0, position: 'relative' },
  slotPowerSocketRim: { position: 'absolute', left: -1, right: -1, top: -1, bottom: -1, borderRadius: 12, borderWidth: 2, borderColor: '#D97706', backgroundColor: 'rgba(245, 158, 11, 0.08)' },
  slotPowerBadgeAnchor: { position: 'absolute', left: 0, right: 0, bottom: -3, alignItems: 'center' },
  slotPowerBadge: { flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: '#FEF3C7', borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#B45309', paddingHorizontal: 6, paddingVertical: 1 },
  slotPowerBadgeText: { fontSize: 11, fontWeight: '900', color: '#78350F', fontVariant: ['tabular-nums'] },
  stickyCardRim: { position: 'absolute', left: 1, right: 1, top: 1, bottom: 1, borderRadius: 11, borderWidth: 2.5, borderStyle: 'dashed', borderColor: '#B45309' },
  boardCueOverlay: { position: 'absolute', left: 4, right: 4, top: 4, bottom: 4, borderRadius: 12, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', zIndex: 35 },
  boardCuePill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, borderWidth: 2, borderColor: INK, paddingHorizontal: 12, paddingVertical: 5 },
  boardCueText: { fontSize: 12.5, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.8 },
  surgeBar: { flex: 1, minWidth: 0, minHeight: 22, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: TONE.surgePale, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 1, gap: 4 },
  surgeBarCompact: { flex: 1, paddingHorizontal: 6 },
  surgeBarSoon: { borderColor: TONE.surge },
  surgeBarLive: { borderColor: TONE.surge, backgroundColor: '#9D174D' },
  surgeFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#FBCFE8', transformOrigin: 'left center' },
  surgeFillLive: { backgroundColor: TONE.surge },
  surgePulseRing: { ...StyleSheet.absoluteFillObject, borderRadius: 999, borderWidth: 2, borderColor: TONE.surge },
  surgePulseRingLive: { borderColor: '#FFFDF5' },
  surgeText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
  surgeTextCompact: { fontSize: 11, letterSpacing: 0.1 },
  tipDim: { position: 'absolute', left: 0, right: 0, zIndex: 299, backgroundColor: 'rgba(10,10,10,0.5)' },
  tipWrap: { position: 'absolute', left: 0, right: 0, zIndex: 300, alignItems: 'center', paddingHorizontal: 12 },
  tipArrow: { width: 18, height: 18, backgroundColor: COLORS.actionYellow, transform: [{ rotate: '45deg' }], marginBottom: -11, alignSelf: 'flex-start', marginLeft: 70 },
  tipCard: { width: '100%', maxWidth: 460, backgroundColor: DARK.panel, borderRadius: 14, borderWidth: 1, borderColor: DARK.goldEdge(0.4), overflow: 'hidden', flexShrink: 1 },
  tipRule: { height: 4, backgroundColor: COLORS.actionYellow },
  tipBody: { padding: 16, gap: 12, flexShrink: 1 },
  tipScroll: { flexShrink: 1, minHeight: 0 },
  tipScrollContent: { gap: 10 },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tipIcon: { width: 42, height: 42, borderRadius: 10, backgroundColor: COLORS.actionYellow, alignItems: 'center', justifyContent: 'center' },
  tipEyebrow: { color: COLORS.actionYellow, fontWeight: '800', letterSpacing: 2, fontSize: 11, textTransform: 'uppercase' },
  tipTitle: { color: COLORS.canvasWhite, fontWeight: '900', fontSize: 20 },
  tipText: { color: DARK.text, fontSize: 16, lineHeight: 23 },
  tipBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 8, paddingVertical: 12, alignItems: 'center' },
  tipBtnText: { color: INK, fontWeight: '900', letterSpacing: 1.5, textTransform: 'uppercase' },
  overlay: { flex: 1, backgroundColor: 'rgba(18,18,18,0.6)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  modalTargetWrap: { width: '100%', maxWidth: 420, maxHeight: '92%', flexShrink: 1 },
  panel: { width: '100%', maxWidth: 420, maxHeight: '92%', backgroundColor: COLORS.canvasWhite, borderRadius: 14, borderWidth: 3, borderBottomWidth: 7, borderColor: INK, padding: 16, gap: 10, overflow: 'hidden' },
  panelScroll: { flexShrink: 1, minHeight: 0 },
  panelScrollContent: { gap: 10 },
  panelTitle: { fontSize: 24, fontWeight: '900', color: INK, textAlign: 'center' },
  panelSub: { fontSize: 14, color: INK, textAlign: 'center', opacity: 0.85 },
  panelHint: { fontSize: 12, color: INK, opacity: 0.65, textAlign: 'center' },
  pauseStatsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pauseStatPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 9, paddingVertical: 3 },
  pauseStatText: { fontSize: 12, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  inspectGuardTip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF3C7', borderRadius: 8, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 10, paddingVertical: 6 },
  inspectGuardTipText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#92400E' },
  gearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  gearChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 2, borderColor: INK, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4, maxWidth: 170, minHeight: 32 },
  gearText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  pickCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2.5, borderBottomWidth: 4, borderRadius: 10, padding: 10, backgroundColor: COLORS.canvasWhite },
  pickIcon: { width: 46, height: 46, borderRadius: 8, borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  pickName: { fontWeight: '900', color: INK, fontSize: 15 },
  pickRarity: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  pickDesc: { fontSize: 13, color: INK, opacity: 0.85 },
});

export default AdventureRun;
