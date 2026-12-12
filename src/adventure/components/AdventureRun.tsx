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
import { Image, View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useSharedValue, useAnimatedStyle, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SvgDefault from 'react-native-svg';
import CardView, { CardBoardProvider, type CardBoardOverlay } from '@/components/Card';
import GameBoard from '@/components/GameBoard';
import HintButton from '@/components/HintButton';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, CraftIcon, PaperTextureLayer, PaperTitle } from '@/components/papercraft';
import { NB3_BATTLE_UI_ASSETS } from '@/components/papercraft/nb3BattleUiAssets';
import { RollingNumber } from '@/components/RollingNumber';
import { PauseAudioPills, SettingsSheet } from '@/components/SettingsSheet';
import { SongSwitcherPill } from '@/components/SongSwitcherPill';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import type { WardrobeLoadout } from '@/rig/types';
import { WeaponAvatar } from '@/components/weapons';
import { useAppActive } from '@/hooks/useAppActive';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { useCombatShake } from '@/hooks/useCombatShake';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import {
  triggerEvolutionHaptic,
  triggerHealHaptic,
  triggerHurtHaptic,
  triggerImpactHaptic,
  triggerKoHaptic,
  triggerParryHaptic,
} from '@/utils/haptics';
import { formatCardTraitValue, formatChallengeText, getColorblindMode, useColorblind } from '@/utils/cardColors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { storage } from '@/utils/storage';
import { hasMmkv, safeStorageRemove } from '@/utils/storageHelpers';
import { EASE, MS, OVERLAP, type HitKind } from '@/utils/motion';
import { recordComponentRender, registerInterval } from '@/utils/perfWatchdog';
import {
  resolveDefeatBulletTimeMs,
  useFinisherBannerDelayMs,
  useFinisherNormalLeadMs,
  useFinisherSlowMoEaseMs,
  useFinisherSlowMoHoldMs,
} from '@/utils/fxSettingsStorage';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { Card, CardReward, CharacterName, Weapon } from '@/types';
import { getAdjacentIndices, type WeaponEffectResult } from '@/utils/weaponEffects';
import { band, sfx } from '@/audio';
import { moodOf, playSounds, soundsFor } from '@/audio/fightAudio';
import type {
  AdventureSave,
  CoopCombatSession,
  FeatureFlag,
  LevelDef,
  ParryRequirement,
  PassiveId,
  RunEventType,
  RunReliefOptions,
  RunState,
} from '../types';
import { activeEnemyCounters, computeStars, createRun, HINT_COOLDOWN_MS, isSacrificeUnlocked, passiveTuningOf, runReducer, type RunAction, type RunOverrides } from '../engine/run';
import { COOP_GIFT_CHARGE_MAX, useCoopFightSync } from '../hooks/useCoopFightSync';
import { PassiveChip, comboWindowMs, formatMonkeyTapMult, hitSlopFor, monkeyTapWeightsOf, NOOP } from './PassiveChips';
import { BoardCueFlash, BoardSlotOverlay, EvolutionGlow, SurgeBar, SurgeGlow } from './BoardOverlays';
import { activeLocksOf, adaptParryRequirement, pickSurgeTrait } from '../engine/dimensions';
import { boardHasCounterSet } from '../engine/parry';
import { allSets, isSelectable } from '../engine/sets';
import { matchesTutorialPattern, tutorialMissingPattern } from '../engine/openingTutorial';
import { PARRY_RULES } from '../data/parry';
import { randomSeed } from '../engine/rng';
import { FightRecorder, type FightTape } from '../engine/replay';
import { challengeProgress, evaluateChallenge, evaluateLevelChallenges } from '../engine/challenges';
import { isLevelCleared } from '../progress';
import { GearChips, gearModifiers, hasTrickGearChips } from './GearChips';
import { growthStacks } from '../data/weaponGrowth';
import { MECHANICS } from '../data/mechanics';
import { getBiome } from '../data/biomes';
import { FIGHTERS } from '../data/fighters';
import { MAIN_LEVELS } from '../data/levels';
import { STORY_RAIDER_TAUNTS } from '../data/story';
import { formatBattleTitle, formatVsFoe } from '../battleLabels';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { getWeaponEvolution } from '../data/evolutions';
import { weaponLevelSuffix } from '../data/armory';
import { consecutiveLossesFor } from '../data/relief';
import { COACH_KEYS, isMapAndCampUnlocked, type ResultApplication } from '../progress';
import {
  EVO_ALMOST_COACH_KEY,
  FIRST_MISMATCH_PAUSE_COACH_KEY,
  assistCardsFor,
  checksOfSet,
  computeLiveGuidance,
  describeSingleCardTraits,
  evaluateTripleTraits,
  evoAlmostOnboardingCallout,
  explainInvalidPick,
  fightRemarks,
  foeMidFightBark,
  parryOnboardingCallout,
  resolvePracticeFeatures,
  resolvePracticeLevel,
  shouldAllowDamageBarInspect,
  shouldShowDamageNumbers,
  shouldShowPassiveHud,
  showsTraitChecks,
  traitAddedBy,
} from '../coach';
import StageBackdrop from './StageBackdrop';
import StageBubble from './StageBubble';
import SetExamplesModal from './SetExamplesModal';
import TraitChecks, { TRAIT_CHECKS_HEIGHT } from './TraitChecks';
import type { SetExampleGuideId } from '../data/setExamples';
import { EVOLUTION_CHASSIS, activeWeaponEvolutions } from '../engine/sources';
import { isCardSticky } from '../engine/cardPredicates';
import { Anchor, AnchorsProvider, EVENT_FX, EvolutionCutIn, FX_TIMING, FxStage, GearBelt, KillCamOverlay, MultiplierIgnition, SLOWMO_REDUCED_TOTAL_MS, SLOWMO_RELEASE_MS, SLOWMO_SETTLE_PAD_MS, fxClock, scriptFor, setBulletTime, useAnchors, useFightFx, type Beat } from '../fx';
import { fxMs } from '../fx/clock';
import type { EvolutionCutInEntry } from '../fx/EvolutionCutIn';
import { combatShakeKindOf, hitKindOf } from '../fx/catalog';
import { SLOWMO_BOSS_EXTRA_HOLD_MS, SLOWMO_BRISK_TOTAL_MS } from '../fx/KillCamOverlay';
import { evolutionIdOfEvent, flightFor } from '../fx/script';
import { counterForWeapon } from '../fx/GearBelt';
import { buildAllLiveEvolutions, isLiveEvoPermanent, resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { beltSynergyAttrSetWithOrder } from '../loadout';
import { Banner } from '../fx/visuals';
import { Btn, INK, PopIn, TONE } from './ui';
import {
  ChallengeStrip,
  CompactChallengePill,
  Hearts,
  HpBar,
  MovesLeftBadge,
} from './BattleHudShared';
import { EvolutionBanner, MegaFlash, type EvolutionBannerEntry } from './RunFx';
import DefeatFreezeOverlay, { DEFEAT_FREEZE_MS, resolveFatalSource } from './DefeatFreezeOverlay';
import DefeatOverlay from './DefeatOverlay';
import WeaponExplainer from './WeaponExplainer';
import HudInspector, { type HudInspectTarget } from './HudInspector';
import { EvoHudPill } from '@/components/EvoBadge';
import { useEvoCounterExplainer } from './EvoCounterExplainer';
import ParryIntentBar from './ParryIntentBar';
import { DimensionHud } from './DimensionHud';
import CoopAllyHud from './CoopAllyHud';
import CoopCageOverlay from './CoopCageOverlay';
import { getDevOverrides, subscribeDevOverrides, type DevOverrides } from '../engine/devOverrides';
import FightDebugDrawer, { type FightDebugActions } from './FightDebugDrawer';
import TrainingLabBar, { type DummyMode, type TrainingLabActions } from './TrainingLabBar';
import FighterTutorialBar from './FighterTutorialBar';
import {
  advanceFighterTutorialTracker,
  computeFighterTutorialGuidance,
  createFighterTutorialTracker,
  type FighterTutorialTracker,
} from '../fighterTutorials';
import { SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { useCombatSpotlights } from '@/spotlight/useCombatSpotlights';
import { samplePaceHpPct, type PaceTracePoint } from '@/social/protocol';

/** 1-time coach key for plain-English Stagger explanation */
const FIRST_STAGGER_COACH_KEY = COACH_KEYS.parryFirstStagger;

/** True when default-imported react-native-svg `Svg` is a real/mocked component (guards Jest suites using bare jest.setup.js SVG mock). */
const CAN_RENDER_SVG_CARDS =
  typeof (SvgDefault as unknown) === 'function' ||
  typeof (SvgDefault as unknown) === 'string' ||
  (typeof (SvgDefault as unknown) === 'object' && SvgDefault !== null && '$$typeof' in (SvgDefault as object));

const TICK_MS = 250;
/** Picked Set cards refill right after thrown flight clears slots */
const REPLACE_DELAY_MS = 220;
/** Collateral weapon-destroyed cards refill inside the <= 450 ms board-settle budget */
const REPLACE_COLLATERAL_DELAY_MS = 280;
/** Invalid-pick refill delay right after CardMotion's 300 ms miss-leave fade */
const REPLACE_INVALID_DELAY_MS = 340;

/** How long the foe's taunt is up as a fight (or a wave) opens, before your fighter speaks */
const FOE_TAUNT_MS = 2400;
/** Capped taunt length on mechanic-intro levels so opening coaching shows quickly */
const INTRO_TAUNT_MS = 900;
/** Non-blocking banner hold before auto-advancing between waves */
const AUTO_WAVE_MS = 650;

/** Defeat metadata recorded once by AdventureMode when DefeatOverlay mounts. */
export interface RecordedDefeat {
  result: ResultApplication;
  bestDpm: number | null;
  fightId: string;
  recordAt: number;
  recording?: FightTape['recording'];
  startSave?: AdventureSave;
}

/** How long the checks of the Set just made stay up (they also go as soon as the next card is picked) */
const LAST_SET_MS = 4800;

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
/** Wide interactive passive meters that stay in the overflow strip on portrait rather than crowding the stage */
const WIDE_STAGE_PASSIVES = new Set<PassiveId>(['four_four_pocket']);

const STAGE = {
  minShort: 48,
  min: 54,
  minMid: 66,
  wideH: 156,
  wideFrom: 560,
  maxGuide: 248,
  maxSparse: 242,
  chromePx: 96,
  roomy: 94,
  speechPx: 38,
} as const;

/** Persisted 1-time flag for portrait hold-to-inspect tip (with safe in-memory fallback). */
const HUD_INSPECT_TIP_STORAGE_KEY = 'nshapes:hud_inspect_tip_seen';
let hudInspectTipShown = false;

const isHudInspectTipSeen = (): boolean => {
  if (hudInspectTipShown) return true;
  if (hasMmkv(storage, 'string')) {
    try {
      if (storage.getString(HUD_INSPECT_TIP_STORAGE_KEY) === '1') {
        hudInspectTipShown = true;
        return true;
      }
    } catch {
      // ignore storage read errors
    }
  }
  return false;
};

const markHudInspectTipSeen = (): void => {
  hudInspectTipShown = true;
  if (hasMmkv(storage, 'string')) {
    try {
      storage.set(HUD_INSPECT_TIP_STORAGE_KEY, '1');
    } catch {
      // ignore storage write errors
    }
  }
};

export const resetHudInspectTipForTest = () => {
  hudInspectTipShown = false;
  safeStorageRemove(storage, HUD_INSPECT_TIP_STORAGE_KEY);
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

/** Explicit empty wardrobe used when `replayDriver.loadoutOverride === null` so local cosmetics never leak. */
const EMPTY_REPLAY_WARDROBE: WardrobeLoadout = createEmptyLoadout();

/**
 * Deterministic highlight-clip driver for rendering a recorded match directly
 * through the REAL `AdventureRun` component (exact same HUD, board, cards,
 * anchors, `FxStage`, `DopamineMaxLayer`, conductors, and audio — zero replica).
 */
export interface AdventureRunReplayDriver {
  /** Authentic pre-match `RunState` positioned right before the highlighted move. */
  initialState: RunState;
  /** Exact recorded `RunAction` (`MATCH`, `GRACE_SAVE`, etc.) to fire bit-for-bit deterministically. */
  action?: RunAction;
  /** Board slot indices (`0..17`) of the matched Set cards to visibly tap/highlight before firing. */
  selectedSlots?: readonly number[];
  /** Authentic pre-roll + exact 1-2-3 card selection tap schedule (ms from clip start). */
  pickSchedule?: {
    preRollMs: number;
    tapTimesMs: readonly number[];
    commitAtMs: number;
  } | null;
  /** Optional frozen wardrobe loadout (`null` = bare rig, `undefined` = viewer's local wardrobe). */
  loadoutOverride?: WardrobeLoadout | null;
  /** Optional compact highlight badge displayed in the top-right HUD slot. */
  highlightBadge?: {
    badge: string;
    damage: number;
    isClincher?: boolean;
  } | null;
  /** Playback speed multiplier (`1` normal, `0.7` dramatic clincher). */
  speed?: number;
  /** Hide Pause/Hint/Dev chrome and suppress taunts, coach tips, and finish navigation. */
  cleanStage?: boolean;
  /** Skip looping background music track (used by offline clip renderer to keep SFX/fanfares crisp). */
  suppressMusic?: boolean;
}

interface Props {
  level: LevelDef;
  save: AdventureSave;
  seed: number;
  autoPlayer?: boolean;
  onFinish: (run: RunState, tape: FightTape) => void;
  /** The player retreated or restarted: the fight as it stood */
  onQuit: (run: RunState, tape: FightTape) => void;
  /** Optional direct return to Main Menu (used on 1-1 before the Adventure Map unlocks so players are never trapped). */
  onExitToMenu?: (run: RunState, tape: FightTape) => void;
  onRestart: (run: RunState, tape: FightTape) => void;
  onCoachMarkSeen: (mechanicId: string) => void;
  /** Play the fight's effects (and hold the clock while they play). Off: numbers only, nothing waits. */
  effects?: boolean;
  onToggleEffects?: () => void;
  /** Optional engine overrides (persistent HP, uncapped loadout, custom weapon builds) */
  runOverrides?: RunOverrides;
  /** Optional relief / Tailwind / Cauldron Wager run options */
  relief?: RunReliefOptions;
  /** Optional explicit feature set (defaults to campaign progression for `level`) */
  featuresOverride?: Set<FeatureFlag>;
  /** Optional mode-agnostic HUD & pause chrome overrides */
  chrome?: FightChromeOptions;
  /** Record a defeat once and display DefeatOverlay in-place over the paused board */
  onDefeatRecorded?: (run: RunState, tape: FightTape) => RecordedDefeat;
  /** Open full LevelResults breakdown from DefeatOverlay without re-recording telemetry */
  onShowDefeatBreakdown?: (run: RunState, recorded: RecordedDefeat) => void;
  /** Commit staged defeat telemetry and return fresh save/relief for `<250ms` in-place retry */
  onDefeatRetryStart?: () => { save: AdventureSave; relief: RunReliefOptions };
  /** Jump from DefeatOverlay directly into Camp (optionally to Skill Tree, Workshop, Armory, or Bounties) */
  onDefeatCamp?: (tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => void;
  /** Return to the World Map from DefeatOverlay */
  onDefeatMap?: () => void;
  /** Toggle Friendly Tailwind directly from DefeatOverlay */
  onToggleTailwind?: (active: boolean) => void;
  /** True when mounted as a quick retry (skips opening FIGHT! banner & foe taunt) */
  initialIsRetry?: boolean;
  /** Optional label & direct return handler when 1-4D Training Lab was launched from Camp or LevelPreview */
  sandboxReturnLabel?: string;
  onSandboxReturn?: () => void;
  /** When set, runs a short live-board fighter mechanics tutorial in Practice Mode */
  fighterTutorial?: CharacterName;
  /** Optional decoupled 2P Co-Op session (Starfall Summit Duo; zero WebSocket dependency) */
  coopSession?: CoopCombatSession;
  /** Optional rival pace trace (ONLY set on explicit "Challenge [Friend]" runs for a quiet HP-bar pace pip). */
  challengeRival?: {
    replayId: string;
    displayName: string;
    paceTrace: readonly PaceTracePoint[];
  } | null;
  /** Optional deterministic replay driver so clip rendering mounts the real `AdventureRun` verbatim. */
  replayDriver?: AdventureRunReplayDriver | null;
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
  onExitToMenu,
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
  fighterTutorial,
  coopSession,
  challengeRival,
  replayDriver = null,
}) => {
  recordComponentRender('AdventureRun');
  const isReplay = Boolean(replayDriver);
  const isReplayClean = Boolean(replayDriver?.cleanStage);
  const isCoop = Boolean(coopSession || runOverrides?.isCoop);
  const insets = useSafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  // The save the fight started from and every action sent to it: enough to replay the fight (engine/replay.ts)
  const [startSave, setStartSave] = useState(save);
  const [activeRelief, setActiveRelief] = useState(relief);
  const [isRetry, setIsRetry] = useState(initialIsRetry || Boolean(replayDriver));
  const [attemptKey, setAttemptKey] = useState(0);
  const [defeatOverlay, setDefeatOverlay] = useState<{ run: RunState; recorded: RecordedDefeat } | null>(null);
  const [defeatFreezeActive, setDefeatFreezeActive] = useState(false);
  const defeatHandledRef = useRef(false);
  const defeatFreezeStartedRef = useRef(false);
  const finaleFiredRef = useRef(false);
  const finishedFiredRef = useRef(false);
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finaleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const defeatStrikeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Unified Beat.onLand sync bus state for MultiplierIgnition & KillCamOverlay
  const [leadLandSeq, setLeadLandSeq] = useState(0);
  const [leadImpactMs, setLeadImpactMs] = useState<number>(FX_TIMING.flightMs);
  const pendingDamageRef = useRef(0);
  // Dynamic 1-4D Back Field resolves only traits & features unlocked in save
  // (Fighter tutorials pre-resolve their exact board & feature set cleanly.)
  const effectiveLevel = useMemo(
    () => (fighterTutorial ? level : resolvePracticeLevel(level, startSave)),
    [fighterTutorial, level, startSave]
  );
  const effectiveOverrides = useMemo<RunOverrides | undefined>(() => {
    if (!runOverrides && !isCoop) return undefined;
    return isCoop ? { ...runOverrides, isCoop: true } : runOverrides;
  }, [runOverrides, isCoop]);
  const [run, setRun] = useState(() => {
    if (replayDriver?.initialState) return replayDriver.initialState;
    const resolved = fighterTutorial ? level : resolvePracticeLevel(level, save);
    const resolvedFeatures = featuresOverride ?? resolvePracticeFeatures(level, save);
    return createRun(resolved, save, {
      seed,
      ...(resolvedFeatures ? { features: resolvedFeatures } : {}),
      ...(effectiveOverrides ? { overrides: effectiveOverrides } : {}),
      ...(relief ? { relief } : {}),
    });
  });
  const [tutorialTracker, setTutorialTracker] = useState<FighterTutorialTracker | null>(() =>
    fighterTutorial ? createFighterTutorialTracker(fighterTutorial) : null
  );
  const tutorialCompleteCueRef = useRef(false);
  useEffect(() => {
    if (!fighterTutorial) {
      setTutorialTracker(null);
      tutorialCompleteCueRef.current = false;
      return;
    }
    setTutorialTracker(createFighterTutorialTracker(fighterTutorial));
    tutorialCompleteCueRef.current = false;
  }, [fighterTutorial, attemptKey]);
  useEffect(() => {
    if (!fighterTutorial) return;
    setTutorialTracker(prev =>
      prev ? advanceFighterTutorialTracker(prev, run) : advanceFighterTutorialTracker(createFighterTutorialTracker(fighterTutorial), run)
    );
  }, [fighterTutorial, run]);
  const runRef = useRef(run);
  runRef.current = run;
  const recorder = useRef(new FightRecorder(seed));
  const notifyCoopOutboundRef = useRef<((action: RunAction, before: RunState, next: RunState) => void) | null>(null);
  // Reduce here, synchronously, so each recorded action is paired with exactly the state it was applied to
  const dispatch = useCallback((a: RunAction, meta?: { pickOffsetsMs?: readonly number[] }) => {
    const before = runRef.current;
    recorder.current.record(a, before, meta);
    const next = runReducer(before, a);
    runRef.current = next;
    if (next !== before) {
      notifyCoopOutboundRef.current?.(a, before, next);
      setRun(next);
    }
  }, []);
  const recordingOf = useCallback((): FightTape => ({
    recording: recorder.current.toJSON(),
    save: startSave,
    choices: recorder.current.choicesJSON(),
  }), [startSave]);
  const [paused, setPaused] = useState(false);
  const { isFeedbackOpen, openItemFeedback } = useItemFeedback();
  /** Global SettingsSheet opened from Pause → "All Settings" (the fight stays paused underneath) */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Keyboard card-slot hotkey + Backspace clear, handed to GameBoard's tap path */
  const [keyCardSlot, setKeyCardSlot] = useState<{ index: number; seq: number } | null>(null);
  const [clearSelectionTrigger, setClearSelectionTrigger] = useState(0);
  const [hudHeight, setHudHeight] = useState(150);
  const [topBarHeight, setTopBarHeight] = useState(0);
  const [hintTrigger, setHintTrigger] = useState(0);
  const [megaFlash, setMegaFlash] = useState(0);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const stageWidthRef = useRef(375);
  stageWidthRef.current = stage.w > 0 ? stage.w : 375;
  /** A weapon on the belt the player tapped to read about (the fight waits) */
  const [inspect, setInspect] = useState<Weapon | null>(null);
  /** Another HUD chip/bar/goal was tapped to inspect (the fight waits) */
  const [hudInspect, setHudInspect] = useState<HudInspectTarget | null>(null);
  /** Global Fighter Buddy EVO Counter explainer opened mid-fight (pauses the battle clock) */
  const [evoExplainerPaused, setEvoExplainerPaused] = useState(false);
  const { openEvoExplainer, registerFightContext } = useEvoCounterExplainer();
  /** 1-time subtle tip teaching hold-to-inspect mid-Set on portrait touchscreens */
  const [showInspectGuardTip, setShowInspectGuardTip] = useState(false);
  /** The first evolution ever: its cut-in also points at the belt timer */
  const [evolutionHint, setEvolutionHint] = useState(false);
  const [boardSelectedCount, setBoardSelectedCount] = useState(0);
  const [boardSelectedCards, setBoardSelectedCards] = useState<Card[]>([]);
  const boardSelectedCardsRef = useRef<Card[]>([]);
  const [mistakeNote, setMistakeNote] = useState<string | null>(null);
  const [mistakeCards, setMistakeCards] = useState<Card[] | null>(null);
  /** 1-time paused mismatch lesson on a player's first-ever invalid pick so they clearly see WHY it wasn't a match */
  const [firstMismatchCards, setFirstMismatchCards] = useState<Card[] | null>(null);
  const firstMismatchCardsRef = useRef<Card[] | null>(firstMismatchCards);
  firstMismatchCardsRef.current = firstMismatchCards;
  /** Visual 3-valid / 2-invalid Match Examples modal for 1-1 phases (Color -> Shape -> Combine) & 1-5 Numbers debut */
  const canAutoShowExamples =
    !autoPlayer &&
    !isReplayClean &&
    !isCoop &&
    !effectiveLevel.rules.sandbox &&
    !chrome;
  const isNumberDebutLevel =
    effectiveLevel.introduces === 'attr_number' && traitAddedBy(effectiveLevel) === 'number';
  const resolveInitialExamplesGuide = (): SetExampleGuideId | null => {
    if (!canAutoShowExamples || initialIsRetry) return null;
    if (run.openingTutorial?.phase === 'color') return 'color';
    if (
      isNumberDebutLevel &&
      !save.seenCoachMarks.includes(COACH_KEYS.numberExamplesGuide)
    ) {
      return 'number';
    }
    return null;
  };
  const [activeExamplesGuide, setActiveExamplesGuide] = useState<SetExampleGuideId | null>(resolveInitialExamplesGuide);
  const [examplesReviewMode, setExamplesReviewMode] = useState(false);
  const [pendingExamplesGuide, setPendingExamplesGuide] = useState<SetExampleGuideId | null>(null);
  const shownExamplesRef = useRef<Set<SetExampleGuideId>>(
    new Set(activeExamplesGuide ? [activeExamplesGuide] : [])
  );
  const initialExamplesGuideRef = useRef<boolean>(Boolean(activeExamplesGuide));
  const dismissExamplesGuide = useCallback(() => {
    setExamplesReviewMode(false);
    setActiveExamplesGuide(prev => {
      if (prev === 'number' && !seenCoach.current.has(COACH_KEYS.numberExamplesGuide)) {
        seenCoach.current.add(COACH_KEYS.numberExamplesGuide);
        onCoachMarkSeen(COACH_KEYS.numberExamplesGuide);
      }
      return null;
    });
  }, [onCoachMarkSeen]);
  // The Set just made: the companion shows why it was one, trait by trait, until the next pick (coach.ts)
  const [lastSet, setLastSet] = useState<Card[] | null>(null);
  const [coachDismissed, setCoachDismissed] = useState(false);
  /** Per-fight stuck-assist counter (credits once per match where a rescue hint was shown) */
  const [assistsUsed, setAssistsUsed] = useState(0);
  const assistShownThisMatchRef = useRef(false);
  const [eventBannerNote, setEventBannerNote] = useState<string | null>(null);
  const eventBannerTtlRef = useRef(4500);
  const showEventBanner = useCallback((text: string, ttlMs = 4500) => {
    eventBannerTtlRef.current = ttlMs;
    setEventBannerNote(text);
  }, []);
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
  const tip = isReplayClean ? null : (tips[0] ?? null);
  const seenCoach = useRef(new Set(save.seenCoachMarks));
  /** Evolutions that already showed their cut-in once (repeat awakenings use non-blocking banner) */
  const seenCutInEvosRef = useRef<Set<string>>(new Set(save.discoveredEvolutions));
  const timeouts = useRef<ReturnType<typeof setTimeout>[]>([]);
  const biome = getBiome(effectiveLevel.biome);
  const ended = run.status === 'won' || run.status === 'lost';
  useKeepAwake(!paused && !ended, 'nshapes-fight');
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

  // Coaching-first opening! Suppress taunt on 1-1 & retries; cap at 900ms on mechanic-intro levels.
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

  // The bell: a banner across the board as the fight opens (skipped on instant retries & examples-modal intros)
  const [opening, setOpening] = useState(!initialIsRetry && !activeExamplesGuide);
  const openingBellFiredRef = useRef(false);
  useEffect(() => {
    if (isRetry || (attemptKey === 0 && initialExamplesGuideRef.current)) {
      setOpening(false);
      return;
    }
    openingBellFiredRef.current = false;
    setOpening(true);
  }, [isRetry, attemptKey]);

  // Pause opening & foe-taunt dismiss timers whenever backgrounded, paused, or reading the examples modal
  // so zero React re-renders or StageBubble animations fire unseen.
  useEffect(() => {
    if (!taunting || !taunt || tauntDurationMs <= 0 || !appActive || paused || Boolean(activeExamplesGuide)) return;
    const t = setTimeout(() => setTaunting(false), tauntDurationMs);
    return () => clearTimeout(t);
  }, [taunting, taunt, tauntDurationMs, appActive, paused, activeExamplesGuide]);

  useEffect(() => {
    if (!opening || isRetry || !appActive || paused || Boolean(activeExamplesGuide)) return;
    const t = setTimeout(() => setOpening(false), 1100);
    return () => clearTimeout(t);
  }, [opening, isRetry, appActive, paused, activeExamplesGuide]);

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
    if (replayDriver?.suppressMusic) return;
    band.enterFight(moodNow(runRef.current, false));
    return () => band.leaveFight();
  }, [arrangement, replayDriver?.suppressMusic]); // eslint-disable-line react-hooks/exhaustive-deps
  const spotlight = useSpotlightOptional();
  const spotlightFrozen = Boolean(spotlight?.isActive);

  // Auto-dismiss transient StageBubble notes only while the fight is live (never expire unseen behind a Spotlight overlay)
  useEffect(() => {
    if (!eventBannerNote || spotlightFrozen || paused || !appActive) return;
    const text = eventBannerNote;
    const t = setTimeout(() => {
      setEventBannerNote(prev => (prev === text ? null : prev));
    }, eventBannerTtlRef.current);
    return () => clearTimeout(t);
  }, [eventBannerNote, spotlightFrozen, paused, appActive]);
  const stageOriginRef = useRef<View | null>(null);
  const attachStageRootRef = useCallback(
    (node: View | null) => {
      stageOriginRef.current = node;
      anchors.rootRef(node);
    },
    [anchors]
  );

  useEffect(() => {
    registerFightContext({
      fighter: run.fighter,
      evoCounter: run.evoCounter ?? 0,
      onPause: () => setEvoExplainerPaused(true),
      onResume: () => setEvoExplainerPaused(false),
    });
  }, [registerFightContext, run.fighter, run.evoCounter]);

  useEffect(() => () => registerFightContext(null), [registerFightContext]);

  useEffect(() => {
    if (run.status === 'won' || run.status === 'lost') return;
    if (band.inFight) {
      band.setMood(
        moodNow(
          run,
          paused ||
            Boolean(tip) ||
            Boolean(inspect) ||
            Boolean(hudInspect) ||
            evoExplainerPaused ||
            Boolean(activeExamplesGuide) ||
            spotlightFrozen ||
            isFeedbackOpen
        )
      );
    }
  }, [run, paused, tip, inspect, hudInspect, evoExplainerPaused, activeExamplesGuide, spotlightFrozen, isFeedbackOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const halted =
    paused ||
    Boolean(tip) ||
    Boolean(inspect) ||
    Boolean(hudInspect) ||
    evoExplainerPaused ||
    (Boolean(firstMismatchCards) && !ended) ||
    (Boolean(activeExamplesGuide) && !ended) ||
    spotlightFrozen ||
    isFeedbackOpen;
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

  // In highlight replay mode, visually tick the live countdown clock down across the 500 ms pre-roll
  // and player card-selection window so the real timer counts down live and lands on exact `stateBefore.timeLeft`.
  const [replayClockOffsetSec, setReplayClockOffsetSec] = useState<number>(() => {
    if (!replayDriver?.pickSchedule || replayDriver.initialState.timeLeft === null) return 0;
    const rawLeadSec = Math.max(0, replayDriver.pickSchedule.commitAtMs / 1000);
    const maxLimit = replayDriver.initialState.timeCap ?? Infinity;
    const headroom = Math.max(0, maxLimit - replayDriver.initialState.timeLeft);
    return Math.min(rawLeadSec, headroom);
  });

  // Low-time tick sound
  const effectiveTimeLeft =
    run.timeLeft !== null ? run.timeLeft + (isReplay ? replayClockOffsetSec : 0) : null;
  const secondsLeft = effectiveTimeLeft !== null ? Math.ceil(effectiveTimeLeft) : null;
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

  // Foe impact transform collision removed: EnemyAvatar is the single transform owner.
  // Unified deterministic, viewport-scaled, ScreenShakeStorage- & ReducedMotion-gated combat shake + victory push-in.
  const { triggerCombatShake, cancelCombatShake, shakeValues } = useCombatShake({
    enabled: effects,
    reduced: reducedMotion,
    stageW: stage.w || 375,
  });
  const victoryZoom = useSharedValue(1);
  const victoryPanY = useSharedValue(0);
  const victoryTiltDeg = useSharedValue(0);

  useEffect(() => () => {
    setBulletTime(false);
    cancelCombatShake();
    cancelAnimation(victoryZoom);
    cancelAnimation(victoryPanY);
    cancelAnimation(victoryTiltDeg);
    if (finishTimerRef.current) clearTimeout(finishTimerRef.current);
    if (finaleTimerRef.current) clearTimeout(finaleTimerRef.current);
    if (defeatStrikeTimerRef.current) clearTimeout(defeatStrikeTimerRef.current);
  }, [cancelCombatShake, victoryZoom, victoryPanY, victoryTiltDeg]);

  // Unified Beat.onLand sync bus: coordinates MultiplierIgnition slam, KillCamOverlay,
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
        case 'parry': conductor.triggerReaction('parry'); break;
        case 'perfect_parry': conductor.triggerReaction('perfect_parry'); break;
        case 'pain': conductor.triggerReaction('pain', { emotion: 'pain_wince' }); break;
        case 'heal': conductor.triggerHeal(); break;
        case 'powerup': conductor.triggerPowerup(); break;
        case 'entrance': triggerEntrance(); break;
      }
    }
    const hitDamage = beat.displayDamage ?? beat.damage;
    switch (row.enemy) {
      case 'criticalHit':
        triggerEnemyReaction('crit_pain', {
          hitTier: tier,
          hitKind: hitKindOf(evType),
          moveKind: evType,
          damage: hitDamage,
          isLeadBeat: beat.lead,
        });
        break;
      case 'hit':
        triggerEnemyReaction('pain', {
          hitTier: tier,
          hitKind: hitKindOf(evType),
          moveKind: evType,
          damage: hitDamage,
          isLeadBeat: beat.lead,
        });
        break;
      case 'gloat': triggerEnemyReaction('taunt'); break;
      case 'attack': triggerEnemyReaction('attack'); break;
      case 'regen': triggerEnemyReaction('regen'); break;
      case 'entrance': triggerEnemyReaction('entrance'); break;
    }
    // Short scale-locked fighter vocal calls (1.8s per-fighter cooldown enforced in band)
    if (typeof band?.fighterCall === 'function') {
      if (evType === 'parry' || evType === 'perfect_parry') {
        band.fighterCall(runRef.current.fighter, 'signature');
      } else if (evType === 'hurt' || evType === 'foe_strike' || row.fighter === 'pain') {
        band.fighterCall(runRef.current.fighter, 'hurt');
      } else if (row.fighter === 'ecstatic' || tier >= 2) {
        band.fighterCall(runRef.current.fighter, 'cheer');
      }
    }
    // Impact-synced priority-scaled combat haptics aligned to exact beat landing frame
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
    if (!ticking || isReplay) return;
    const stopTrack = registerInterval('AdventureRun.clock');
    const iv = setInterval(() => dispatch({ type: 'TICK', ms: TICK_MS }), TICK_MS);
    return () => {
      clearInterval(iv);
      stopTrack();
    };
  }, [ticking, isReplay, dispatch]);

  // Fresh events → a script for the stage, and first-time coach marks
  const lastEventId = useRef(
    replayDriver?.initialState
      ? replayDriver.initialState.events.reduce((m, e) => Math.max(m, e.id), replayDriver.initialState.eventSeq ?? 0)
      : 0,
  );
  useEffect(() => {
    const fresh = run.events.filter(e => e.id > lastEventId.current);
    if (fresh.length === 0) return;
    lastEventId.current = fresh[fresh.length - 1].id;
    // The cards of the Set itself are still in their slots: hand them to the stage so it can throw them at the foe.
    // Drop redundant slot-less `Piñata!` rule callouts when a `pinata` event is already in the same batch:
    // the `pinata` event pops `PIÑATA!` directly on the target card slot instead of dropping a duplicate
    // floating pill beneath the weapon belt on top of the goal strip on 375px mobile.
    const thrownIds = new Set(run.replacing);
    const hasPinataSpawnInBatch = fresh.some(e => e.type === 'pinata' && Boolean(e.slots?.length));
    const staged = fresh
      .filter(
        e =>
          !(
            hasPinataSpawnInBatch &&
            e.type === 'rule' &&
            !e.slots?.length &&
            !e.amount &&
            /piñata/i.test(e.text ?? '')
          )
      )
      .map(e =>
        (e.type === 'hit' && !e.text || e.type === 'rainbow' || e.type === 'surge_hit') && e.slots && !e.cards
          ? { ...e, cards: e.slots.map(i => (run.board[i] && thrownIds.has(run.board[i].id) && !isCardSticky(run.board[i]) ? run.board[i] : null)) }
          : e
      );
    const fightEnded = run.status === 'won' || run.status === 'lost';
    const isFinishingBlow = run.status === 'won' && (!chrome?.requireKnockoutToWin || run.endReason === 'defeated');
    // Repeat awakenings use non-blocking EvolutionBanner (first awakening plays full Cut-In)
    const bannerOnlyEvolutions = new Set(seenCutInEvosRef.current);
    const stagedHasLead = staged.some(
      e => !e.text && (e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit')
    );
    const nextScript = scriptFor(staged, {
      weapons: run.weapons,
      gridMs: band.gridMs,
      reduced: !effects,
      skipCutIn: fightEnded,
      bannerOnlyEvolutions,
      bannerOnlyRecipes: bannerOnlyEvolutions,
      forceBanner: isCoop,
      isFinishingBlow,
      turnDamage: stagedHasLead ? run.lastSetIgnition?.turnDamage : undefined,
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
        // With effects on, the cut-in itself explains the evolution (with effects off, combat_evolution_ignited handles it without double-modal stacking)
        if (effects) setEvolutionHint(true);
      }
      if (
        !fightEnded &&
        !isCoop &&
        !practice &&
        !autoPlayer &&
        !replayDriver &&
        e.type === 'evolution_start' &&
        !seenCoach.current.has(COACH_KEYS.evoCounterIntro)
      ) {
        seenCoach.current.add(COACH_KEYS.evoCounterIntro);
        onCoachMarkSeen(COACH_KEYS.evoCounterIntro);
        const evoLabel = e.text;
        const currentEvoCount = Math.max(1, run.evoCounter ?? 1);
        later(() => {
          openEvoExplainer({
            fighter: run.fighter,
            evoCounter: currentEvoCount,
            firstTime: true,
            triggeredEvoName: evoLabel,
          });
        }, effects ? 950 : 80);
      }
      if (e.type === 'power_up' && !seenCoach.current.has(COACH_KEYS.weaponGrowth)) {
        seenCoach.current.add(COACH_KEYS.weaponGrowth);
        onCoachMarkSeen(COACH_KEYS.weaponGrowth);
        showEventBanner('Weapon grew stronger for this fight! Tap your belt to see how.');
      }
      for (const cm of COACH_BY_EVENT.get(e.type) ?? []) {
        // A fighter's own tip is for that fighter (everyone chains Combos; only Sly Fox is paid for them)
        if (cm.fighter && cm.fighter !== run.fighter) continue;
        if (seenCoach.current.has(cm.id)) continue;
        seenCoach.current.add(cm.id);
        onCoachMarkSeen(cm.id);
        // Show reactive tips in the live non-blocking coach banner instead of freezing the board
        showEventBanner(cm.text);
      }
    }
    dispatch({ type: 'CLEAR_EVENTS', upTo: lastEventId.current - 20 });
  }, [run.events]); // eslint-disable-line react-hooks/exhaustive-deps

  // Where everything is on screen can change with the board, the belt, the chips, and Co-Op ally count
  const coopAllyCount = coopSession?.state.allies?.length ?? (coopSession ? 1 : 0);
  useEffect(() => {
    anchors.measure();
  }, [anchors, run.board.length, run.weapons.length, activeEvoCount, run.status, stage.w, stage.h, hudHeight, topBarHeight, coopAllyCount]);
  const slotRef = useCallback((index: number) => anchors.ref(`slot:${index}`), [anchors]);

  // End of run → Tarantino 0.1× bullet-time finisher on EVERY battle win (KillCamOverlay) and loss (DefeatFreezeOverlay)
  const endedAtRef = useRef<number | null>(null);
  const slowMoCinema = effects && !reducedMotion && !practice;
  const finisherHoldMs = useFinisherSlowMoHoldMs();
  const finisherNormalLeadMs = useFinisherNormalLeadMs();
  const finisherEaseMs = useFinisherSlowMoEaseMs();
  const finisherBannerDelayMs = useFinisherBannerDelayMs();
  // Full-speed 1.0× window after match pop before easing into slow-mo (live-tunable via FinisherNormalLeadMsStorage):
  const victoryImpactDelay = slowMoCinema ? finisherNormalLeadMs : 0;
  const isVictoryRun = (s: RunState) => s.status === 'won' && (!chrome?.requireKnockoutToWin || s.endReason === 'defeated');
  const fightVictory = isVictoryRun(run);
  const victoryStars = chrome?.starlessVictory ? null : computeStars(run);
  const isEliteFight = Boolean(chrome?.isEliteEncounter || level.branchOf);
  const killCamMode = slowMoCinema ? 'full' : 'brisk';
  const killCamHoldMs = finisherHoldMs + (level.isBoss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
  const defeatBulletTimeMs = resolveDefeatBulletTimeMs(finisherHoldMs);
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
    triggerCombatShake(level.isBoss ? 'large' : 'medium', stageWidthRef.current);
    victoryZoom.value = withSequence(
      withTiming(1.018, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
      withDelay(killCamHoldMs - MS.hero * 0.72, withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
    );
    victoryPanY.value = withSequence(
      withTiming(0, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
      withDelay(killCamHoldMs - MS.hero * 0.72, withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
    );
    victoryTiltDeg.value = withSequence(
      withTiming(0, { duration: MS.hero * 0.72, easing: EASE.enterSoft }),
      withDelay(killCamHoldMs - MS.hero * 0.72, withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft }))
    );
    if (finaleTimerRef.current) clearTimeout(finaleTimerRef.current);
    finaleTimerRef.current = setTimeout(() => {
      finaleTimerRef.current = null;
      fireFinaleOnce(true);
    }, killCamHoldMs);
  }, [slowMoCinema, killCamMode, level.isBoss, triggerCombatShake, victoryZoom, victoryPanY, victoryTiltDeg, killCamHoldMs, fireFinaleOnce]);

  const handleKillCamSkip = useCallback(() => {
    if (finishedFiredRef.current) return;
    finishedFiredRef.current = true;
    finaleFiredRef.current = true; // KillCamOverlay invokes band.finale(true) on skip
    setBulletTime(false);
    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (finaleTimerRef.current) {
      clearTimeout(finaleTimerRef.current);
      finaleTimerRef.current = null;
    }
    if (defeatStrikeTimerRef.current) {
      clearTimeout(defeatStrikeTimerRef.current);
      defeatStrikeTimerRef.current = null;
    }
    cancelAnimation(victoryZoom);
    cancelAnimation(victoryPanY);
    cancelAnimation(victoryTiltDeg);
    victoryZoom.value = 1;
    victoryPanY.value = 0;
    victoryTiltDeg.value = 0;
    onFinish(runRef.current, recordingOf());
  }, [onFinish, recordingOf, victoryZoom, victoryPanY, victoryTiltDeg]);

  const handleDefeatFreezeComplete = useCallback(() => {
    setBulletTime(false);
    if (defeatStrikeTimerRef.current) {
      clearTimeout(defeatStrikeTimerRef.current);
      defeatStrikeTimerRef.current = null;
    }
    cancelAnimation(victoryZoom);
    cancelAnimation(victoryPanY);
    cancelAnimation(victoryTiltDeg);
    victoryZoom.value = withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft });
    victoryPanY.value = withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft });
    victoryTiltDeg.value = withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft });
    setDefeatFreezeActive(false);
    fireFinaleOnce(false);
    if (defeatHandledRef.current || finishedFiredRef.current) return;
    if (!practice && onDefeatRecorded) {
      defeatHandledRef.current = true;
      const recorded = onDefeatRecorded(runRef.current, recordingOf());
      setDefeatOverlay({ run: runRef.current, recorded });
    } else {
      finishedFiredRef.current = true;
      onFinish(runRef.current, recordingOf());
    }
  }, [practice, onDefeatRecorded, onFinish, recordingOf, fireFinaleOnce, victoryZoom, victoryPanY, victoryTiltDeg]);

  useEffect(() => {
    if (!ended || isReplayClean) return;
    if (firstMismatchCardsRef.current) {
      firstMismatchCardsRef.current = null;
      setFirstMismatchCards(null);
    }
    endedAtRef.current = Date.now();
    const won = isVictoryRun(run);
    // Full Tarantino KillCam holds band.finale(true) until impact + killCamHoldMs (or tap-to-skip)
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
    // Tarantino Loss: quick full-speed strike/explosion beat (130 ms; 0 ms on clock/moves timeout),
    // then snap into 0.1× bullet-time + underwater full-tempo muffled music until DefeatOverlay opens.
    if (!won && !practice && slowMoCinema) {
      const isInstantClockOut =
        fatalSource?.anchor === 'clock' ||
        (run.timeLeft !== null && run.timeLeft <= 0) ||
        (run.movesLeft !== null && run.movesLeft <= 0);
      const strikeDelayMs = isInstantClockOut ? 0 : 130;
      const engageTarantinoDefeat = () => {
        if (defeatFreezeStartedRef.current || defeatHandledRef.current || finishedFiredRef.current) return;
        defeatFreezeStartedRef.current = true;
        band.slowMoDefeat({ defeat: true });
        triggerCombatShake('medium', stageWidthRef.current);
        const holdMs = defeatBulletTimeMs;
        victoryZoom.value = withSequence(
          withTiming(1.015, { duration: MS.hero * 0.65, easing: EASE.enterSoft }),
          withDelay(
            Math.max(120, holdMs - MS.hero * 0.65 - SLOWMO_RELEASE_MS),
            withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft })
          )
        );
        victoryPanY.value = withSequence(
          withTiming(0, { duration: MS.hero * 0.65, easing: EASE.enterSoft }),
          withDelay(
            Math.max(120, holdMs - MS.hero * 0.65 - SLOWMO_RELEASE_MS),
            withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft })
          )
        );
        victoryTiltDeg.value = withSequence(
          withTiming(0, { duration: MS.hero * 0.65, easing: EASE.enterSoft }),
          withDelay(
            Math.max(120, holdMs - MS.hero * 0.65 - SLOWMO_RELEASE_MS),
            withTiming(0, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft })
          )
        );
        setDefeatFreezeActive(true);
      };
      if (strikeDelayMs === 0) {
        engageTarantinoDefeat();
      } else {
        if (defeatStrikeTimerRef.current) clearTimeout(defeatStrikeTimerRef.current);
        defeatStrikeTimerRef.current = setTimeout(() => {
          defeatStrikeTimerRef.current = null;
          engageTarantinoDefeat();
        }, strikeDelayMs);
      }
      return () => {
        if (defeatStrikeTimerRef.current) {
          clearTimeout(defeatStrikeTimerRef.current);
          defeatStrikeTimerRef.current = null;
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
    // Clear any open in-fight modals when the fight ends (e.g., remote Co-Op outcome or fatal invalid pick)
    if (!ended) return;
    setPaused(false);
    setInspect(null);
    setHudInspect(null);
    setSettingsOpen(false);
    firstMismatchCardsRef.current = null;
    setFirstMismatchCards(null);
    setActiveExamplesGuide(null);
    setPendingExamplesGuide(null);
    setTips([]);
  }, [ended]);
  useEffect(() => {
    // The last cascade plays out first; hand off right as KillCam finishes or trigger reduced-motion DefeatFreezeOverlay
    if (!ended || fx.busy || finishedFiredRef.current || isReplayClean) return;
    const won = isVictoryRun(runRef.current);
    if (!won && !practice) {
      // Live Tarantino defeats are launched directly by the quick-strike timer above so particles freeze mid-explosion!
      if (slowMoCinema) return;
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

  // `<250ms` in-place retry: fresh seed, fresh recorder, skips ScreenTransition, FIGHT! banner, and foe taunt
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
        ...(effectiveOverrides ? { overrides: effectiveOverrides } : {}),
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
      if (defeatStrikeTimerRef.current) {
        clearTimeout(defeatStrikeTimerRef.current);
        defeatStrikeTimerRef.current = null;
      }
      setBulletTime(false);
      fx.reset?.();
      cancelCombatShake();
      cancelAnimation(victoryZoom);
      cancelAnimation(victoryPanY);
      cancelAnimation(victoryTiltDeg);
      victoryZoom.value = 1;
      victoryPanY.value = 0;
      victoryTiltDeg.value = 0;
      recorder.current = new FightRecorder(nextSeed);
      lastEventId.current = 0;
      endedAtRef.current = null;
      defeatHandledRef.current = false;
      defeatFreezeStartedRef.current = false;
      finaleFiredRef.current = false;
      finishedFiredRef.current = false;
      pendingDamageRef.current = 0;
      prevSurgeActiveRef.current = false;
      saidRemarks.current.clear();
      saidFoeBarks.current.clear();
      timeTotal.current = nextRun.timeLeft;
      runRef.current = nextRun;
      setStartSave(nextSave);
      setActiveRelief(nextRelief);
      setRun(nextRun);
      setDefeatOverlay(null);
      setDefeatFreezeActive(false);
      setLeadLandSeq(0);
      setLeadImpactMs(FX_TIMING.flightMs);
      setMegaFlash(0);
      setIsRetry(true);
      setAttemptKey(k => k + 1);
      setOpening(false);
      setTaunting(false);
      setPaused(false);
      setInspect(null);
      setHudInspect(null);
      setSettingsOpen(false);
      setEvolutionHint(false);
      setCoachDismissed(false);
      firstMismatchCardsRef.current = null;
      setFirstMismatchCards(null);
      setActiveExamplesGuide(null);
      setPendingExamplesGuide(null);
      setTips([]);
      setBoardCue(null);
      setMistakeNote(null);
      setMistakeCards(null);
      firstMismatchCardsRef.current = null;
      setFirstMismatchCards(null);
      setLastSet(null);
      setAssistsUsed(0);
      assistShownThisMatchRef.current = false;
      setEventBannerNote(null);
      setRemark(null);
      setFoeBark(null);
      setBoardSelectedCount(0);
      setBoardSelectedCards([]);
      band.enterFight(moodNow(nextRun, false));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onDefeatRetryStart, save, activeRelief, level, featuresOverride, effectiveOverrides, fx, cancelCombatShake, victoryZoom, victoryPanY]
  );

  // Auto-advance waves with a non-blocking banner instead of an intermission modal
  const autoWaveIntermission = run.status === 'intermission' && !fx.busy;
  useEffect(() => {
    if (!autoWaveIntermission || halted || !appActive) return;
    band.cue('wave');
    const t = setTimeout(() => dispatch({ type: 'NEXT_WAVE' }), AUTO_WAVE_MS);
    return () => clearTimeout(t);
  }, [autoWaveIntermission, halted, appActive, dispatch]);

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

  const handleMatch = useCallback(
    (
      cards: Card[],
      rewards: CardReward[],
      effects?: WeaponEffectResult,
      info?: { hinted: boolean; pickOffsetsMs?: [number, number, number] },
    ) => {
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
      dispatch(
        { type: 'MATCH', cards, rewards, effects, hinted: info?.hinted },
        info?.pickOffsetsMs ? { pickOffsetsMs: info.pickOffsetsMs } : undefined,
      );
      // Picked Set cards refill right after thrown flight (260 ms); collateral weapon blasts refill at 460 ms
      const picked = cards.slice(0, 3);
      const pickedIds = picked.map(c => c.id);
      const collateralIds = cards.slice(3).map(c => c.id);
      later(() => dispatch({ type: 'REPLACE', ids: pickedIds }), REPLACE_DELAY_MS);
      if (collateralIds.length > 0) {
        later(() => dispatch({ type: 'REPLACE', ids: collateralIds }), REPLACE_COLLATERAL_DELAY_MS);
      }
      setLastSet(picked);
      later(() => setLastSet(cur => (cur === picked ? null : cur)), fxMs(LAST_SET_MS));
    },
    [dispatch, triggerMatch, later, markSurgeGuidedProgress],
  );

  // Defensive Grace Save: consumes 1 Grace, spares heart, cycles 3 cards, 0 base Set damage
  const handleGraceSave = useCallback(
    (cards: Card[], info?: { pickOffsetsMs?: [number, number, number] }) => {
      setMistakeNote(null);
      setMistakeCards(null);
      setEventBannerNote(null);
      if (assistShownThisMatchRef.current) {
        assistShownThisMatchRef.current = false;
        setAssistsUsed(c => c + 1);
      }
      triggerMatch({ isGraceMatch: true, isMegaMatch: false, didHeal: false });
      dispatch(
        { type: 'GRACE_SAVE', cards },
        info?.pickOffsetsMs ? { pickOffsetsMs: info.pickOffsetsMs } : undefined,
      );
      const ids = cards.map(c => c.id);
      later(() => dispatch({ type: 'REPLACE', ids }), REPLACE_DELAY_MS);
    },
    [dispatch, triggerMatch, later],
  );

  // Deterministic highlight replay driver:
  //   1. Holds ~500 ms pre-roll on the live board while the real timer counts down.
  //   2. Taps Card 1 → Card 2 → Card 3 at the player's ACTUAL recorded cadence through GameBoard's
  //      real selection spring, yellow highlight/checkmark, and 1-2-3 ascending chimes.
  //   3. After the 80 ms 3-card confirmation peak, fires the bit-exact recorded RunAction through
  //      `handleMatch` / `handleGraceSave` / `dispatch`.
  const replayFiredRef = useRef(false);
  useEffect(() => {
    if (!replayDriver || replayFiredRef.current) return;
    replayFiredRef.current = true;
    const prevSlow = fxClock.slow;
    const speed = replayDriver.speed && replayDriver.speed > 0 ? replayDriver.speed : 1;
    fxClock.slow = 1 / speed;
    const slots = replayDriver.selectedSlots ?? [];
    const schedule = replayDriver.pickSchedule;
    const tapTimes = schedule?.tapTimesMs ?? (slots.length >= 3 ? [500, 680, 860] : [500, 680]);
    const commitAtMs =
      schedule?.commitAtMs ??
      (tapTimes.length > 0 ? tapTimes[tapTimes.length - 1] + 80 : 500);
    const localTimers: ReturnType<typeof setTimeout>[] = [];

    // Visually count the real countdown timer down during the pre-roll + card-selection window
    if (replayDriver.initialState.timeLeft !== null && commitAtMs > 0) {
      const maxLimit = replayDriver.initialState.timeCap ?? Infinity;
      const startOffsetSec = Math.min(
        commitAtMs / 1000,
        Math.max(0, maxLimit - replayDriver.initialState.timeLeft),
      );
      for (let elapsed = 100; elapsed < commitAtMs; elapsed += 100) {
        const remaining = Math.max(0, startOffsetSec - elapsed / 1000);
        localTimers.push(
          setTimeout(() => {
            setReplayClockOffsetSec(remaining);
          }, elapsed),
        );
      }
    }

    // Tap Card 1, Card 2, AND Card 3 at the exact player cadence through real GameBoard
    const tapCount = Math.min(3, slots.length, tapTimes.length);
    for (let i = 0; i < tapCount; i++) {
      const slotIdx = slots[i];
      const atMs = Math.max(0, Math.round(tapTimes[i]));
      const seq = i + 1;
      localTimers.push(
        setTimeout(() => {
          if (i === 0) anchors.measure();
          setKeyCardSlot({ index: slotIdx, seq });
        }, atMs),
      );
    }

    // Fire the exact recorded action (bit-for-bit identical damage, blasts, lasers, evos, parries, KO)
    localTimers.push(
      setTimeout(() => {
        setReplayClockOffsetSec(0);
        anchors.measure();
        setClearSelectionTrigger(c => c + 1);
        const action = replayDriver.action;
        if (action?.type === 'MATCH') {
          handleMatch(
            action.cards,
            action.rewards ?? [],
            action.effects,
            action.hinted !== undefined ? { hinted: action.hinted } : undefined,
          );
        } else if (action?.type === 'GRACE_SAVE') {
          handleGraceSave(action.cards);
        } else if (action) {
          dispatch(action);
        }
      }, Math.max(0, Math.round(commitAtMs))),
    );

    return () => {
      localTimers.forEach(clearTimeout);
      fxClock.slow = prevSlow;
    };
  }, [replayDriver, anchors, handleMatch, handleGraceSave, dispatch]);

  const handleInvalid = useCallback((cards: Card[]) => {
    const prevRun = runRef.current;
    const prevMatches = prevRun.matches;
    const prevMistakes = prevRun.mistakes;
    dispatch({ type: 'INVALID', cards });
    const nextRun = runRef.current;

    // Bandit Raccoon Contraband Stamp: a 1-trait miss converted into a valid Contraband Match
    // increments `matches` without recording a mistake — never flash mistake UI or first-mismatch-modal!
    const wasContrabandSave = nextRun.matches > prevMatches && nextRun.mistakes === prevMistakes;
    if (wasContrabandSave) {
      setMistakeNote(null);
      setMistakeCards(null);
      setEventBannerNote(null);
      triggerMatch({ isGraceMatch: true, isMegaMatch: false, didHeal: false });
      const picked = cards.slice(0, 3);
      const pickedIds = picked.map(c => c.id);
      const pickedIdSet = new Set(pickedIds);
      const collateralIds = nextRun.replacing.filter(id => !pickedIdSet.has(id));
      later(() => dispatch({ type: 'REPLACE', ids: pickedIds }), REPLACE_DELAY_MS);
      if (collateralIds.length > 0) {
        later(() => dispatch({ type: 'REPLACE', ids: collateralIds }), REPLACE_COLLATERAL_DELAY_MS);
      }
      setLastSet(picked);
      later(() => setLastSet(cur => (cur === picked ? null : cur)), fxMs(LAST_SET_MS));
      return;
    }

    triggerMistake({ isInvalidSet: true });
    triggerEnemyReaction('taunt');
    setMistakeNote(explainInvalidPick(cards, nextRun.attributes, nextRun.fighter, getColorblindMode()));
    setMistakeCards(cards);
    setLastSet(null);

    const isRunEnded = nextRun.status === 'lost' || nextRun.status === 'won';
    const ids = cards.map(c => c.id);
    // On a player's first-ever non-fatal invalid pick (outside auto-player / practice / co-op),
    // pause and show the 3 tapped cards + per-trait ✓/✗ breakdown instead of silently replacing them!
    const shouldPauseFirstMismatch =
      !isRunEnded &&
      runRef.current.status === 'playing' &&
      cards.length === 3 &&
      !autoPlayer &&
      !isCoop &&
      !practice &&
      !seenCoach.current.has(FIRST_MISMATCH_PAUSE_COACH_KEY);
    if (shouldPauseFirstMismatch) {
      seenCoach.current.add(FIRST_MISMATCH_PAUSE_COACH_KEY);
      onCoachMarkSeen(FIRST_MISMATCH_PAUSE_COACH_KEY);
      firstMismatchCardsRef.current = cards;
      setFirstMismatchCards(cards);
      return;
    }
    if (!isRunEnded) {
      later(() => dispatch({ type: 'REPLACE', ids }), REPLACE_INVALID_DELAY_MS);
    }
  }, [dispatch, triggerMatch, triggerMistake, triggerEnemyReaction, later, autoPlayer, isCoop, practice, onCoachMarkSeen]);

  const dismissFirstMismatch = useCallback(() => {
    const prev = firstMismatchCardsRef.current;
    if (!prev) return;
    firstMismatchCardsRef.current = null;
    setFirstMismatchCards(null);
    if (prev.length > 0 && runRef.current.status === 'playing') {
      const ids = prev.map(c => c.id);
      later(() => dispatch({ type: 'REPLACE', ids }), 60);
    }
  }, [dispatch, later]);

  const handleBurn = useCallback((card: Card) => dispatch({ type: 'BURN', card }), [dispatch]);
  const handlePeekShell = useCallback(
    (cardId: string) => {
      sfx('click');
      dispatch({ type: 'PEEK_SHELL', cardId });
    },
    [dispatch]
  );
  const handleUseHint = useCallback(() => {
    if (
      runRef.current.status !== 'playing' ||
      runRef.current.caged ||
      (runRef.current.isCoop && runRef.current.movesLeft !== null && runRef.current.movesLeft <= 0) ||
      Boolean(coopSession?.state.localMovesExhausted) ||
      runRef.current.hintUsedThisSet ||
      runRef.current.manualHintCardIds.length > 0 ||
      runRef.current.stats.hints <= 0 ||
      (runRef.current.hintCooldownMs ?? 0) > 0
    ) {
      return;
    }
    triggerHint();
    dispatch({ type: 'USE_HINT' });
    band.cue('hint');
  }, [dispatch, triggerHint, coopSession?.state.localMovesExhausted]);

  const screenStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeValues.translateX.value },
      { translateY: shakeValues.translateY.value + victoryPanY.value },
      { rotate: `${shakeValues.rotateDeg.value + victoryTiltDeg.value}deg` },
      { scale: victoryZoom.value },
    ],
  }));
  // Damage still in the air has not come off the bar yet (nor has that of events the stage is about to be handed)
  const incoming = effects ? run.events.reduce((sum, e) => (e.id > lastEventId.current && EVENT_FX[e.type]?.damage ? sum + (e.amount ?? 0) : sum), 0) : 0;
  const levelChallengeEvals = evaluateLevelChallenges(run);
  const activeChallengeEvals = levelChallengeEvals.filter(ev => ev.active);
  const starRule = run.level.starRule;
  const dualActiveChallenges =
    activeChallengeEvals.length === 2 && !run.parry && !run.surge
      ? activeChallengeEvals
      : null;
  const dualGoals = dualActiveChallenges
    ? {
        star2: {
          text: dualActiveChallenges[0].progressText,
          met: dualActiveChallenges[0].met,
          failed: dualActiveChallenges[0].failed,
        },
        star3: {
          text: dualActiveChallenges[1].progressText,
          met: dualActiveChallenges[1].met,
          failed: dualActiveChallenges[1].failed,
        },
        star2Label: `+${dualActiveChallenges[0].challenge.stars}`,
        star3Label: `+${dualActiveChallenges[1].challenge.stars}`,
      }
    : activeChallengeEvals.length === 0 && starRule?.kind === 'goals'
      ? {
          star2: evaluateChallenge(run, starRule.star2),
          star3: evaluateChallenge(run, starRule.star3),
          star2Label: undefined,
          star3Label: undefined,
        }
      : null;
  const primaryActiveEval =
    activeChallengeEvals.find(ev => !ev.met && !ev.failed && ev.challenge.mode === 'always_on') ??
    activeChallengeEvals.find(ev => !ev.met && !ev.failed) ??
    activeChallengeEvals.find(ev => ev.met) ??
    activeChallengeEvals[0] ??
    null;
  const liveMetChallengeCount = activeChallengeEvals.filter(ev => ev.met).length;
  const liveEarnedStarsNow = activeChallengeEvals.reduce(
    (sum, ev) => sum + (ev.met ? ev.challenge.stars : 0),
    0
  );
  const challenge = dualActiveChallenges
    ? dualGoals!.star3
    : primaryActiveEval
      ? activeChallengeEvals.length > 1 && liveMetChallengeCount === activeChallengeEvals.length
        ? {
            text: `All ${activeChallengeEvals.length} Challenges met (+${liveEarnedStarsNow}★)`,
            met: true,
            failed: false,
          }
        : {
            text: primaryActiveEval.progressText,
            met: primaryActiveEval.met,
            failed: primaryActiveEval.failed,
          }
      : dualGoals
        ? dualGoals.star3
        : challengeProgress(run);
  const challengeStarLabel = dualActiveChallenges
    ? dualGoals!.star3Label
    : primaryActiveEval
      ? activeChallengeEvals.length > 1 && liveMetChallengeCount === activeChallengeEvals.length
        ? `+${liveEarnedStarsNow}`
        : `+${primaryActiveEval.challenge.stars}`
      : undefined;
  const allGoalsMet =
    activeChallengeEvals.length > 0
      ? liveMetChallengeCount === activeChallengeEvals.length
      : dualGoals
        ? dualGoals.star2.met && dualGoals.star3.met
        : challenge.met;
  const allGoalsSettled =
    activeChallengeEvals.length > 0
      ? activeChallengeEvals.every(ev => ev.met || ev.failed)
      : dualGoals
        ? (dualGoals.star2.met || dualGoals.star2.failed) && (dualGoals.star3.met || dualGoals.star3.failed)
        : challenge.met || challenge.failed;
  const gearMods = useMemo(
    () => gearModifiers(run),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      run.weapons,
      run.weaponEvolutions,
      run.growth,
      run.board.length,
      run.blankEvolutionRules,
    ]
  );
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
          c.ashUntil !== undefined ||
          c.veiledFlashUntilMs !== undefined ||
          (!!c.hot && run.gear.potatoAtMs > 0)
      ),
    [run.board, run.gear.potatoAtMs]
  );
  const gambleClockMs = hasTimedGambleCard ? Math.floor(run.elapsedMs / 500) * 500 : null;
  const hasBackgroundAttribute = run.attributes.includes('background');
  const emberWhiteHotMs = run.passives.includes('crucible_blaze')
    ? Math.max(1000, passiveTuningOf(run, 'ember.whiteHotMs') || 2500)
    : undefined;
  const canPeekShell =
    run.passives.includes('three_shell_finale') &&
    run.status === 'playing' &&
    !run.caged &&
    !(isCoop && run.movesLeft !== null && run.movesLeft <= 0) &&
    !coopSession?.state.localMovesExhausted &&
    !halted &&
    !fx.cutIn;
  const hasMonkeyCrown = run.passives.includes('third_card_crown');
  const monkeyWeights = hasMonkeyCrown ? monkeyTapWeightsOf(run) : null;
  const monkeyEarlyLabel = monkeyWeights ? formatMonkeyTapMult(monkeyWeights.earlyW) : undefined;
  const monkeyThirdLabel = monkeyWeights ? formatMonkeyTapMult(monkeyWeights.thirdW) : undefined;
  const trioTapLabels = useMemo<readonly [string, string, string] | undefined>(
    () =>
      monkeyEarlyLabel && monkeyThirdLabel
        ? [monkeyEarlyLabel, monkeyEarlyLabel, monkeyThirdLabel]
        : undefined,
    [monkeyEarlyLabel, monkeyThirdLabel]
  );
  const cardBoardOverlay = useMemo<CardBoardOverlay>(
    () => ({
      mirrorCardIds,
      tightropeCardIds,
      potatoAtMs,
      backgroundAttributeActive: hasBackgroundAttribute,
      bounty: run.gear.bounty,
      emberWhiteHotMs,
      onPeekShell: canPeekShell ? handlePeekShell : undefined,
      trioTapLabels,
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
      trioTapLabels,
    ]
  );
  // Adventure delegates ALL Echo Sets to `run.ts`'s canonical `autoSet` funnel (live-UI / headless parity).
  const boardPlayerStats = useMemo(
    () => (run.stats.echoChance ? { ...run.stats, echoChance: 0 } : run.stats),
    [run.stats]
  );
  const leavePractice = useCallback(() => {
    band?.cushion?.(2.2);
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
    <MovesLeftBadge movesLeft={run.movesLeft} effects={effects} />
  );
  const isFirstTimeTutorialNoGear = Boolean(level.rules.noGear) && !isLevelCleared(startSave, level.id);
  const showDamageHud = chrome?.alwaysShowHudStats
    ? true
    : (!isFirstTimeTutorialNoGear && shouldShowDamageNumbers(level, startSave)) ||
      Boolean(run.openingTutorial?.damageBarUnlocked);
  const canInspectScoreBar =
    !run.openingTutorial &&
    (chrome?.alwaysShowHudStats ? true : shouldAllowDamageBarInspect(level, startSave));
  const showCoinsHud =
    run.features.has('coins') &&
    (Boolean(chrome?.alwaysShowHudStats) || Boolean(startSave.coinsUnlocked)) &&
    !isFirstTimeTutorialNoGear;
  const hasAnyEvoUnlocked =
    Boolean(chrome?.alwaysShowHudStats) ||
    (startSave.unlockedWeaponEvolutions?.length ?? 0) > 0 ||
    run.weaponEvolutions.length > 0;
  const showPassivesHud = chrome?.alwaysShowHudStats ? true : shouldShowPassiveHud(level, startSave);
  const { replayRelevantCombatGuide } = useCombatSpotlights({
    run,
    level: effectiveLevel,
    anchors,
    stageOriginRef,
    autoPlayer: Boolean(autoPlayer || isReplayClean),
    isCoop,
    isSpire: Boolean(chrome),
    practice,
    ended,
    opening,
    fxBusy: fx.busy,
    blockedByModal:
      isReplayClean ||
      paused ||
      Boolean(tip) ||
      Boolean(inspect) ||
      Boolean(hudInspect) ||
      Boolean(firstMismatchCards) ||
      Boolean(activeExamplesGuide) ||
      Boolean(pendingExamplesGuide) ||
      settingsOpen ||
      Boolean(fx.cutIn) ||
      isFeedbackOpen,
    evolutionCutInActive: Boolean(fx.cutIn),
    showPassivesHud,
    showDamageHud,
    canInspectScoreBar,
    sacrificeUnlocked: isSacrificeUnlocked(level) && run.hearts !== null && run.maxHearts !== null,
    showInactivityBar: Boolean(ui.showInactivityBar),
  });
  const parryPhase = run.parry?.phase;
  const parryCounter = run.parry?.spec.counter;
  const activeLocks = useMemo(
    () => activeLocksOf({ dimension: run.dimension, level: run.level, wave: run.wave }),
    [run.dimension, run.level, run.wave]
  );
  const adaptedParryCounter = useMemo(
    () => (parryCounter ? adaptParryRequirement(parryCounter, run.attributes, activeLocks) : undefined),
    [parryCounter, run.attributes, activeLocks]
  );
  const parryCounterAvailable = useMemo(() => {
    if (parryPhase !== 'windup' || !adaptedParryCounter || adaptedParryCounter.kind === 'any') return true;
    return boardHasCounterSet(run.board, run.attributes, adaptedParryCounter, activeLocks);
  }, [parryPhase, adaptedParryCounter, run.board, run.attributes, activeLocks]);
  const surgeNextTrait = run.surge ? (run.surge.surgeTrait ?? pickSurgeTrait(run)) : null;

  const inParryWindup = run.parry?.phase === 'windup';
  const clearTaunting = useCallback(() => setTaunting(false), []);
  const handleAllyImpact = useCallback(
    (hitKind: HitKind, damage?: number) => {
      if (runRef.current.status !== 'playing') return;
      triggerEnemyReaction('pain', { hitTier: 0, hitKind, moveKind: 'hit', damage, isLeadBeat: true });
    },
    [triggerEnemyReaction]
  );
  const {
    localGiftSets,
    allyReaction,
    allyReactionPlayerId,
    allyVolleys,
    allyPendingDamage,
    coopToast,
    notifyCoopOutbound,
    handleSendCoopGift,
    handleCageCheer,
  } = useCoopFightSync({
    coopSession,
    run,
    runRef,
    ended,
    isVictory: fightVictory,
    inParryWindup,
    parryCounterAvailable,
    dispatch,
    later,
    onClearTaunting: clearTaunting,
    effects,
    reducedMotion,
    onAllyImpact: handleAllyImpact,
    conductor,
  });
  notifyCoopOutboundRef.current = notifyCoopOutbound;
  const shownHp = Math.min(
    run.foeMaxHp,
    Math.round(run.foeHp + fx.pendingDamage + incoming + allyPendingDamage)
  );

  // Live Match-Parry & Counter-Parry onboarding StageBubble callout on first wind-up / golden window / counter / Stagger!
  useEffect(() => {
    if (ended || practice) return;
    if (run.parry?.phase === 'staggered' && !seenCoach.current.has(FIRST_STAGGER_COACH_KEY)) {
      const staggerMsg = `Attack blocked! Foe is STAGGERED — your next matches deal +${PARRY_RULES.staggerFlatBonus} & ×${PARRY_RULES.staggerDamageMult} bonus damage!`;
      seenCoach.current.add(FIRST_STAGGER_COACH_KEY);
      onCoachMarkSeen(FIRST_STAGGER_COACH_KEY);
      showEventBanner(staggerMsg, 5200);
      return;
    }
    const callout = parryOnboardingCallout(run.parry, {
      colorblind,
      seenWindup: seenCoach.current.has(COACH_KEYS.parryFirstWindup),
      seenPerfect: seenCoach.current.has(COACH_KEYS.parryFirstPerfect),
      seenCounter: seenCoach.current.has(COACH_KEYS.counterParryFirst),
    });
    if (!callout) return;
    seenCoach.current.add(callout.key);
    onCoachMarkSeen(callout.key);
    showEventBanner(callout.text, 4500);
  }, [run.parry?.phase, run.parry?.warned, run.parry?.msLeft, ended, practice, colorblind, showEventBanner]); // eslint-disable-line react-hooks/exhaustive-deps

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
    showEventBanner(callout.text, 4500);
  }, [hasAlmostReadyEvo, ended, practice, colorblind, showEventBanner]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tactical Sacrifice / Redraw: unlocked from 2-6 onward (and practice) when hearts > 1
  const sacrificeUnlocked = !fighterTutorial && !isReplayClean && isSacrificeUnlocked(level) && run.hearts !== null && run.maxHearts !== null;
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
    triggerMistake({ isInvalidSet: false });
    setMistakeNote(null);
    setMistakeCards(null);
    setEventBannerNote(null);
    dispatch({ type: 'SACRIFICE', cardIds: boardSelectedCardsRef.current.map(c => c.id) });
  }, [canSacrifice, dispatch, triggerMistake]);

  const hintCooldownMs = run.hintCooldownMs ?? 0;
  const canUseHint =
    playing &&
    !run.caged &&
    !fx.cutIn &&
    run.stats.hints > 0 &&
    hintCooldownMs <= 0 &&
    !ui.disableManualHint &&
    !run.hintUsedThisSet &&
    run.manualHintCardIds.length === 0;
  // Desktop web keyboard controls on the shared z-priority stack:
  // SettingsSheet (MODAL, mounted last) > Pause / HUD inspectors (MODAL) > board (SCREEN).
  // Board keys never fire beneath Pause, inspectors, tips, cut-ins, wave intermission or defeat.
  const inspectorOpen = Boolean(inspect) || Boolean(hudInspect) || evoExplainerPaused;
  const keyboardBoardBlocked =
    ended ||
    spotlightFrozen ||
    Boolean(run.caged) ||
    Boolean(defeatOverlay) ||
    defeatFreezeActive ||
    Boolean(firstMismatchCards) ||
    Boolean(activeExamplesGuide) ||
    Boolean(tip) ||
    Boolean(fx.cutIn) ||
    run.status === 'intermission';
  useKeyboardNav({
    enabled: !keyboardBoardBlocked && !paused && !inspectorOpen,
    priority: KEY_PRIORITY.SCREEN,
    onCancel: () => setPaused(true),
    onHint: run.features.has('hints')
      ? () => {
          if (canUseHint) {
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
    enabled: Boolean(firstMismatchCards),
    priority: KEY_PRIORITY.MODAL,
    onConfirm: () => {
      sfx('click');
      dismissFirstMismatch();
    },
    onCancel: () => {
      sfx('click');
      dismissFirstMismatch();
    },
  });
  useKeyboardNav({
    enabled: Boolean(tip) && !ended && !paused && !firstMismatchCards && !activeExamplesGuide,
    priority: KEY_PRIORITY.MODAL,
    onConfirm: () => {
      sfx('click');
      setTips(q => q.slice(1));
    },
    onCancel: () => {
      sfx('click');
      setTips(q => q.slice(1));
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
  const tutorialGuidance = useMemo(
    () =>
      fighterTutorial && tutorialTracker && !isReplayClean
        ? computeFighterTutorialGuidance(run, tutorialTracker, {
            selectedCount: boardSelectedCount,
            selectedCards: boardSelectedCards,
            mistakeNote: effectiveMistakeNote,
            mistakeCards,
            colorblind,
            returnLabel: sandboxReturnLabel,
          })
        : null,
    [
      fighterTutorial,
      tutorialTracker,
      isReplayClean,
      run,
      boardSelectedCount,
      boardSelectedCards,
      effectiveMistakeNote,
      mistakeCards,
      colorblind,
      sandboxReturnLabel,
    ]
  );
  // Clear transient mistake banner when a fighter tutorial step advances or completes
  useEffect(() => {
    if (!tutorialTracker) return;
    setMistakeNote(null);
    setMistakeCards(null);
  }, [tutorialTracker?.stepIndex, tutorialTracker?.completed]); // eslint-disable-line react-hooks/exhaustive-deps
  // Celebratory chime the moment a fighter tutorial completes
  useEffect(() => {
    if (!tutorialTracker?.completed || tutorialCompleteCueRef.current) return;
    tutorialCompleteCueRef.current = true;
    sfx('confirm');
  }, [tutorialTracker?.completed]);
  // Auto-trigger practice enemy attack wind-ups during parry-focused fighter tutorials (Axolotl)
  const wantsTutorialParry = Boolean(tutorialGuidance?.wantsParryWindup);
  useEffect(() => {
    if (!wantsTutorialParry || !playing || run.replacing.length > 0) return;
    dispatch({ type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
  }, [wantsTutorialParry, playing, run.replacing.length, run.parry?.phase, dispatch]);
  // While the rule is new (or a trait-focused fighter tutorial is running), a strip above the board checks one trait at a time
  const traitChecks = showsTraitChecks(effectiveLevel) || Boolean(tutorialGuidance?.showTraitChecks);
  const needsSelectionDetails =
    !isReplayClean &&
    (Boolean(fighterTutorial) ||
      (!run.level.rules.sandbox &&
        (isFirstLevel ||
          traitChecks ||
          Boolean(effectiveMistakeNote) ||
          (Boolean(run.surge?.active) && ui.disableAutoHint !== true && surgeGuidedCount < 2) ||
          (ui.disableAutoHint !== true &&
            assistCardsFor(run.level, run.elapsedMs - run.lastMatchAtMs, consecutiveLosses) > 0))));
  const needsSelectionDetailsRef = useRef(needsSelectionDetails);
  needsSelectionDetailsRef.current = needsSelectionDetails;
  useEffect(() => {
    if (needsSelectionDetails) {
      const held = boardSelectedCardsRef.current;
      setBoardSelectedCards(held);
      setBoardSelectedCount(held.length);
      setSelectedCount(held.length);
    }
  }, [needsSelectionDetails, setSelectedCount]);
  const liveGuidance = useMemo(
    () =>
      isReplayClean
        ? null
        : tutorialGuidance
          ? tutorialGuidance.hint
          : computeLiveGuidance(run, {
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
    [isReplayClean, tutorialGuidance, run, boardSelectedCount, boardSelectedCards, effectiveMistakeNote, mistakeCards, coachDismissed, chrome, ui.disableAutoHint, colorblind, consecutiveLosses, surgeGuidedCount, assistsUsed]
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
  const tutorialPhase = run.openingTutorial?.phase ?? null;
  useEffect(() => {
    if (!tutorialPhase) return;
    setLastSet(null);
    setMistakeNote(null);
    setMistakeCards(null);
    if (
      canAutoShowExamples &&
      (tutorialPhase === 'color' || tutorialPhase === 'shape' || tutorialPhase === 'combine') &&
      !shownExamplesRef.current.has(tutorialPhase)
    ) {
      setPendingExamplesGuide(tutorialPhase);
    }
  }, [tutorialPhase, canAutoShowExamples]);

  // Open any queued mid-fight phase examples modal (Shape / Combine) cleanly once the prior match cascade finishes
  useEffect(() => {
    if (
      !pendingExamplesGuide ||
      fx.busy ||
      ended ||
      paused ||
      Boolean(firstMismatchCards) ||
      Boolean(activeExamplesGuide) ||
      Boolean(tip) ||
      Boolean(inspect) ||
      Boolean(hudInspect) ||
      spotlightFrozen
    ) {
      return;
    }
    shownExamplesRef.current.add(pendingExamplesGuide);
    setExamplesReviewMode(false);
    setActiveExamplesGuide(pendingExamplesGuide);
    setPendingExamplesGuide(null);
  }, [
    pendingExamplesGuide,
    fx.busy,
    ended,
    paused,
    firstMismatchCards,
    activeExamplesGuide,
    tip,
    inspect,
    hudInspect,
    spotlightFrozen,
  ]);

  const availableExamplesGuide: SetExampleGuideId | null =
    tutorialPhase === 'color' || tutorialPhase === 'shape' || tutorialPhase === 'combine'
      ? tutorialPhase
      : isNumberDebutLevel
        ? 'number'
        : null;
  const reopenExamplesGuide = useCallback(() => {
    if (!availableExamplesGuide || ended) return;
    sfx('click');
    setExamplesReviewMode(true);
    setActiveExamplesGuide(availableExamplesGuide);
  }, [availableExamplesGuide, ended]);

  const autoPlayerPreferredCardIds = useMemo<string[] | undefined>(() => {
    if (!autoPlayer || !run.openingTutorial) return undefined;
    const missing = tutorialMissingPattern(run.openingTutorial);
    if (!missing) return undefined;
    const available = run.board.filter(c => isSelectable(c) && !run.replacing.includes(c.id));
    const target = allSets(available, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, missing));
    return target ? target.map(c => c.id) : undefined;
  }, [autoPlayer, run.openingTutorial, run.board, run.replacing, run.attributes]);

  // Dev only: the cards being pointed at, so browser scripts can follow a lesson
  useEffect(() => {
    if (__DEV__ && Platform.OS === 'web') (window as unknown as { __nshapesLit?: string[] }).__nshapesLit = activeGlowIds ?? [];
  }, [activeGlowIds]);
  // Passing remarks from your fighter: queued cleanly and auto-dismiss timer ONLY ticks while actually visible!
  const [remark, setRemark] = useState<string | null>(null);
  const saidRemarks = useRef(new Set<string>());
  const remarks = useMemo(
    () => fightRemarks(run, allGoalsMet),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      run.status,
      run.level,
      run.fighter,
      run.hearts,
      run.maxHearts,
      run.foeHp,
      run.foeMaxHp,
      run.foeName,
      run.wave,
      run.combo,
      allGoalsMet,
    ]
  );
  const nextRemark = remarks.find(r => !saidRemarks.current.has(r.key));
  useEffect(() => {
    if (!nextRemark) return;
    saidRemarks.current.add(nextRemark.key);
    setRemark(nextRemark.text);
  }, [nextRemark?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Short Boss/Elite mid-fight reaction bark at 50% HP or Staggered
  const [foeBark, setFoeBark] = useState<string | null>(null);
  const saidFoeBarks = useRef(new Set<string>());
  const nextFoeBark = useMemo(
    () => foeMidFightBark(run),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run.status, run.level, run.foe.tier, run.parry?.phase, run.foeHp, run.foeMaxHp, run.wave]
  );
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
  const checks =
    liveGuidance?.pills ??
    (boardSelectedCount === 1 && boardSelectedCards[0]
      ? describeSingleCardTraits(boardSelectedCards[0], run.attributes, colorblind)
      : boardSelectedCount === 0 || (lastSet && (fx.busy || fx.beats.length > 0))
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
  // Reserve generous >=72px card height on 5-6 row mobile portrait boards.
  const boardRows = Math.max(1, Math.ceil(run.board.length / 3));
  const stageLayoutRows = Math.max(maxStageBoardRows, boardRows);
  const compactBoardRows = !isWide && stageLayoutRows >= 5;
  const isCompactGrid = run.board.length <= 9;
  const idealCardH =
    stage.w > 0
      ? stageLayoutRows <= 3
        ? ((Math.min(stage.w, 560) - 36) / 3) * 1.06
        : (Math.min(stage.w, 560) - 36) / 3 / 0.82
      : 126;
  const showDimensionHud =
    !run.openingTutorial &&
    !isReplayClean &&
    (!fighterTutorial || fighterTutorial === 'Chill Capybara' || (run.passive?.stormAddedAttrs?.length ?? 0) > 0) &&
    (Boolean(run.dimension) ||
      Boolean(run.simplified) ||
      (run.passive?.stormAddedAttrs?.length ?? 0) > 0 ||
      Boolean(run.surge) ||
      run.attributes.length >= 1);
  const chromePx =
    STAGE.chromePx +
    (traitChecks ? TRAIT_CHECKS_HEIGHT + 4 : 0) +
    (showDimensionHud ? 26 : 0) +
    (showDamageHud || run.parry || run.surge ? 30 : 0) +
    (Boolean(run.parry && run.surge) ? 26 : 0);
  const stageH = isWide
    ? isShortLandscape
      ? Math.min(STAGE.wideH, Math.max(68, Math.round(stage.h * 0.195)))
      : STAGE.wideH
    : stageLayoutRows >= 5
      ? (isShortPhone ? STAGE.minShort : STAGE.min)
      : stageLayoutRows === 4
        ? (isShortPhone ? 58 : stage.h >= 780 ? 114 : STAGE.minMid)
        : stage.h > 0
          ? Math.round(
              Math.max(
                86,
                Math.min(
                  effectiveLevel.id === '1-1' ? STAGE.maxGuide : STAGE.maxSparse,
                  stage.h - insets.top - chromePx - stageLayoutRows * (idealCardH + 6)
                )
              )
            )
          : 112;
  const roomyStage = (isWide && !isShortLandscape) || stageH >= STAGE.roomy;
  const compactStage = !roomyStage;
  const portraitHeroCap = stageH >= 155 ? (effectiveLevel.isBoss ? 76 : 94) : (effectiveLevel.isBoss ? 64 : 76);
  const portraitFoeCap = stageH >= 155 ? 108 : 88;
  const fighterSize = roomyStage
    ? Math.round(
        Math.max(
          58,
          Math.min(
            isWide ? (effectiveLevel.isBoss ? 90 : 104) : portraitHeroCap,
            stageH - (run.hearts !== null ? 24 : 14)
          )
        )
      )
    : isShortLandscape
      ? Math.round(Math.max(36, Math.min(44, stageH - (run.hearts !== null ? 24 : 10))))
      : Math.round(Math.max(40, Math.min(effectiveLevel.isBoss ? 44 : 50, stageH - 6)));
  // Amplify Boss foeSize differential (>=1.4x fighterSize on all viewports) & Elite boost (1.2x),
  // and give regular foes (~14% visual boost) strong parity opposite Orange Tabby (Ref 07).
  const baseFoeSize = roomyStage
    ? Math.round(Math.min(isWide ? 116 : portraitFoeCap, stageH - 8))
    : isShortLandscape
      ? Math.round(Math.max(36, Math.min(48, stageH - 10)))
      : Math.round(Math.max(42, Math.min(54, stageH - 4)));
  const foeSize = effectiveLevel.isBoss
    ? Math.max(
        Math.ceil(fighterSize * 1.4),
        roomyStage
          ? Math.round(Math.min(isWide ? 124 : stageH >= 155 ? 116 : 96, stageH - 4))
          : Math.round(Math.min(62, stageH + 8))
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

  // Visibility-gated remark & foe-bark timers so compact-phone cascades never starve passing quips!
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
        constrained={roomyStage && !isWide}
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
      constrained={roomyStage && !isWide}
      maxTextLines={isShortLandscape ? 3 : undefined}
      enterDelayMs={opening && !isRetry && taunting && effects ? 200 : 0}
    />
  ) : null;

  // On roomy wide desktop, render fighter tip (left) and foe taunt/bark (right) simultaneously!
  // On narrow short-landscape rails, show one bubble at a time so speech never squishes into a tall column.
  // Suppress StageBubble while a Spotlight Coach or Tutorial Tooltip/Examples overlay is open to prevent stacked double-popups.
  const coachBubble = spotlightFrozen || isReplayClean || Boolean(activeExamplesGuide)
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
  // Protect mobile portrait thumb-zone during active Parry wind-ups or card selection
  const thumbZoneGuarded = !isWide && (run.parry?.phase === 'windup' || boardSelectedCount > 0);
  const openHudInspect = useCallback(
    (target: HudInspectTarget) => {
      sfx('click');
      if (target.kind === 'score') {
        spotlight?.notifyTargetActivated('combat:score-bar');
        if (runRef.current.openingTutorial && !runRef.current.openingTutorial.breakdownInspected) {
          dispatch({ type: 'TUTORIAL_MARK_INSPECTED' });
        }
      }
      if (!isWide && !isHudInspectTipSeen()) {
        markHudInspectTipSeen();
        setShowInspectGuardTip(true);
      } else {
        setShowInspectGuardTip(false);
      }
      setHudInspect(target);
    },
    [isWide, spotlight, dispatch]
  );
  const openWeaponInspect = useCallback(
    (weapon: Weapon) => {
      sfx('click');
      if (!isWide && !isHudInspectTipSeen()) {
        markHudInspectTipSeen();
        setShowInspectGuardTip(true);
      } else {
        setShowInspectGuardTip(false);
      }
      setInspect(weapon);
    },
    [isWide]
  );
  const openWeaponFeedback = useCallback(
    (weapon: Weapon) => {
      sfx('confirm');
      openItemFeedback({
        targetType: 'weapon',
        targetId: weapon.id,
        equippedEvolutionId: save.equippedEvolutions?.[weapon.id] ?? null,
        fightContext: {
          mode: chrome ? 'spire' : 'adventure',
          levelId: level.id,
          fighter: save.selectedFighter,
          equippedWeapons: run.weapons.map(w => w.id),
          damageDealt: Math.round(run.totalDamage),
        },
      });
    },
    [openItemFeedback, save.equippedEvolutions, save.selectedFighter, chrome, level.id, run.weapons, run.totalDamage]
  );
  // Portrait mobile uses a 4-band compressed HUD (Top Perimeter · Stage · Action Dock · Unified Status/Parry Bar)
  // freeing ~85-110px above the 12-card puzzle grid while landscape keeps its scrollable left rail intact.
  const usePortrait4Band = !isWide;
  const showChallenge = !practice && !chrome?.statusBanner && level.id !== '1-1';
  const collapseChallengeToTopBar =
    showChallenge && compactBoardRows && allGoalsSettled;
  const challengeInTopBar =
    usePortrait4Band && showChallenge && !dualGoals && (Boolean(run.parry) || Boolean(run.surge) || compactBoardRows);
  const hasUnifiedDamageParry =
    usePortrait4Band && !practice && showDamageHud && Boolean(run.parry) && !run.surge;
  const hasUnifiedDamageSurge =
    usePortrait4Band && !practice && showDamageHud && Boolean(run.surge) && !run.parry;
  const hasUnifiedDamageChallenge =
    usePortrait4Band && !practice && showDamageHud && !run.parry && !run.surge && showChallenge && !challengeInTopBar && !dualGoals;
  const stageHeroPassives =
    usePortrait4Band && !coopSession && !fighterTutorial && showPassivesHud
      ? run.passives.filter(id => !WIDE_STAGE_PASSIVES.has(id))
      : [];
  const overflowPassives =
    usePortrait4Band && showPassivesHud
      ? (coopSession || fighterTutorial ? run.passives : run.passives.filter(id => WIDE_STAGE_PASSIVES.has(id)))
      : [];
  const portraitRightReserve = usePortrait4Band
    ? (run.features.has('hints') ? 54 : 0) +
      (sacrificeUnlocked ? 76 : 0) +
      (showCoinsHud && run.coins > 0 ? 48 : 0)
    : 0;
  const showPortraitActionDock =
    usePortrait4Band &&
    (hasBeltDock || run.features.has('hints') || sacrificeUnlocked || (showCoinsHud && run.coins > 0));
  const showPortraitOverflowRow =
    usePortrait4Band &&
    (overflowPassives.length > 0 ||
      (Boolean(coopSession) && (run.features.has('graces') || totalOvershields > 0)) ||
      hasAnySynergyItems);

  const beltReservedRightPx = usePortrait4Band
    ? portraitRightReserve
    : useSingleSparseRow && (run.movesLeft !== null || practice || secondsLeft !== null)
      ? run.movesLeft !== null
        ? 142
        : 116
      : 0;
  const dualThreat = Boolean(run.parry && run.surge) && !isWide;
  const boardMaxWidth = isWide
    ? isShortLandscape
      ? Math.min(boardRows <= 2 ? 480 : 640, Math.max(320, Math.round((stage.h - 12) * (boardRows >= 5 ? 1.18 : 1.1))))
      : Math.min(boardRows <= 2 ? 560 : 760, Math.max(460, Math.round((stage.h - 20) * (boardRows <= 2 ? 0.86 : 0.94))))
    : undefined;
  // Cap vertical stretch on 6-card (2×3) and 9-card (3×3) compact boards so cards stay crisp true 1:1 squares (`t1_out_03.jpg`)
  const compactBoardMaxHeight = useMemo(() => {
    if (!isCompactGrid || stage.w <= 0) return undefined;
    const sidePad = isWide ? 24 : 18;
    const availW = isWide
      ? Math.min(boardMaxWidth ?? 560, Math.max(260, stage.w - hudPanelW - sidePad))
      : Math.min(stage.w - sidePad, 560);
    const colW = Math.max(72, (availW - 32) / 3);
    const aspect = boardRows <= 2 ? 1.06 : 1.05;
    return Math.round(boardRows * (colW * aspect) + Math.max(0, boardRows - 1) * 8 + 14);
  }, [isCompactGrid, stage.w, isWide, boardMaxWidth, hudPanelW, boardRows]);
  const openScoreInspect = useCallback(
    () => openHudInspect({ kind: 'score' }),
    [openHudInspect]
  );
  const scoreBarPress = canInspectScoreBar ? openScoreInspect : undefined;
  const closeHudInspect = useCallback(() => setHudInspect(null), []);
  const handleSelectedCount = useCallback(
    (c: number) => {
      if (needsSelectionDetailsRef.current) {
        setBoardSelectedCount(c);
        setSelectedCount(c);
        return;
      }
      // Outside active guidance, only propagate `0 <-> >0` (`hasSelection`) so 2nd card taps trigger 0 AdventureRun re-renders
      const next = c > 0 ? 1 : 0;
      setBoardSelectedCount(prev => ((prev > 0 ? 1 : 0) === next ? prev : next));
      setSelectedCount(next);
    },
    [setSelectedCount]
  );
  const handleSelectedCards = useCallback((cards: Card[]) => {
    boardSelectedCardsRef.current = cards;
    if (needsSelectionDetailsRef.current) {
      setBoardSelectedCards(cards);
    }
  }, []);
  const handleStageLayout = useCallback(
    (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
      const { width, height } = e.nativeEvent.layout;
      setStage(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
    },
    []
  );
  const handleHudLayout = useCallback(
    (e: { nativeEvent: { layout: { height: number } } }) => {
      const { height } = e.nativeEvent.layout;
      setHudHeight(prev => (prev === height ? prev : height));
    },
    []
  );
  const handleTopBarLayout = useCallback(
    (e: { nativeEvent: { layout: { height: number } } }) => {
      const { height } = e.nativeEvent.layout;
      setTopBarHeight(prev => (prev === height ? prev : height));
    },
    []
  );
  const knownEvolutions = useMemo(
    () => new Set([...startSave.discoveredEvolutions, ...(run.forgedEvolutions ?? [])]),
    [startSave.discoveredEvolutions, run.forgedEvolutions]
  );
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
          <Icon name="lorc/lightning-branches" size={12} color={run.purityChain >= 2 ? TONE.upside : INK} noShadow />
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
          <Text style={[st.purityChipText, { fontSize: scaleText(11, textScale) }]}>MATCH ×{run.nextSetMultiplier}</Text>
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
          <CraftIcon name="eye" size={13} />
          <Text style={[st.purityChipText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            All {run.simplified.attribute} {formatCardTraitValue(run.simplified.attribute, run.simplified.value, colorblind)}{run.simplified.also ? ` + ${run.simplified.also.attribute} ${formatCardTraitValue(run.simplified.also.attribute, run.simplified.also.value, colorblind)}` : ''} · {Math.ceil(run.simplified.remainingMs / 1000)}s
          </Text>
        </TouchableOpacity>
      )}
    </>
  );

  const parryCompact = dualThreat || hasUnifiedDamageParry;
  const parryBarNode = run.parry ? (
    <SpotlightTarget
      id="combat:parry-bar"
      style={
        isWide
          ? st.threatRowSlot
          : hasUnifiedDamageParry
            ? { flex: 0.92, minWidth: 0 }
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
            counterOverride={adaptedParryCounter}
            counterAvailable={parryCounterAvailable}
            compact={parryCompact}
            effects={effects}
          />
        </TouchableOpacity>
      ) : (
        <ParryIntentBar
          parry={run.parry}
          active={ticking}
          counterOverride={adaptedParryCounter}
          counterAvailable={parryCounterAvailable}
          compact={parryCompact}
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
          <SurgeBar surge={run.surge} active={ticking} nextTrait={surgeNextTrait} compact={dualThreat} effects={effects} />
        </SpotlightTarget>
      )}
    </View>
  ) : null;

  const effectiveHudHeight = (usePortrait4Band ? topBarHeight : 0) + hudHeight;

  const hudTopBar = (
        <View style={[st.hudTop, usePortrait4Band && st.hudTopPortrait]}>
          {!isReplayClean && (
            <TouchableOpacity
              testID="run-pause"
              onPress={() => setPaused(true)}
              hitSlop={hitSlopFor(36, 36)}
              style={st.pauseBtn}
              accessibilityRole="button"
              accessibilityLabel="Pause"
            >
              <Image
                source={NB3_BATTLE_UI_ASSETS.battlePauseBtn}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={st.nb3FullImg}
              />
            </TouchableOpacity>
          )}
          <SpotlightTarget id="combat:foe-bar" style={{ flex: 1, minWidth: 0 }}>
            {challengeInTopBar || (!usePortrait4Band && collapseChallengeToTopBar) ? (
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={st.foeNameRow}>
                  <TouchableOpacity
                    testID="run-foe-inspect"
                    onPress={() => openHudInspect({ kind: 'foe' })}
                    hitSlop={{ top: 6, bottom: 2, left: 2, right: 2 }}
                    style={st.foeNameTap}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Inspect foe: ${run.foeName}`}
                  >
                    <Text style={[st.foeName, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>
                      {run.foeName}
                    </Text>
                    {level.isBoss && <Text style={st.bossTag}>BOSS</Text>}
                    {level.foes.length > 1 && (
                      <Text style={st.wave}>
                        {usePortrait4Band ? `W${run.wave + 1}/${level.foes.length}` : `Wave ${run.wave + 1}/${level.foes.length}`}
                      </Text>
                    )}
                  </TouchableOpacity>
                  <View style={st.hudTopRight}>
                    {!replayDriver?.highlightBadge &&
                      (run.weaponEvolutions.length > 0 || (run.evoCounter ?? 0) > 0) && (
                        <EvoHudPill
                          count={run.evoCounter ?? 0}
                          compact
                          highlightPulse={(run.evoCounter ?? 0) > 0}
                          onPress={() =>
                            openEvoExplainer({
                              fighter: run.fighter,
                              evoCounter: run.evoCounter ?? 0,
                            })
                          }
                        />
                      )}
                    {replayDriver?.highlightBadge ? (
                      <View style={st.replayBadgeGroup} testID="replay-stage-highlight-badge">
                        <View
                          style={[
                            st.replayBadgePill,
                            replayDriver.highlightBadge.isClincher && st.replayBadgePillClincher,
                          ]}
                        >
                          <Icon
                            name={replayDriver.highlightBadge.isClincher ? 'lorc/crown' : 'lorc/bright-explosion'}
                            size={11}
                            color={replayDriver.highlightBadge.isClincher ? COLORS.actionYellow : INK}
                            noShadow
                          />
                          <Text
                            style={[
                              st.replayBadgeText,
                              replayDriver.highlightBadge.isClincher && st.replayBadgeTextClincher,
                            ]}
                            numberOfLines={1}
                          >
                            {replayDriver.highlightBadge.badge}
                          </Text>
                        </View>
                        <View style={st.replayDmgPill}>
                          <Text style={st.replayDmgText} numberOfLines={1}>
                            {Math.round(replayDriver.highlightBadge.damage)} DMG
                          </Text>
                        </View>
                      </View>
                    ) : challengeInTopBar ? (
                      <SpotlightTarget id="combat:goal-chip">
                        <CompactChallengePill
                          text={formatChallengeText(challenge.text, colorblind)}
                          met={challenge.met}
                          failed={challenge.failed}
                          starLabel={challengeStarLabel}
                          guardPress={thumbZoneGuarded}
                          noBottomBleed={false}
                          onPress={() => openHudInspect({ kind: 'challenge' })}
                        />
                      </SpotlightTarget>
                    ) : (
                      <SpotlightTarget id="combat:goal-chip">
                        <TouchableOpacity
                          testID="run-challenge-collapsed"
                          onPress={() => openHudInspect({ kind: 'challenge' })}
                          hitSlop={hitSlopFor(44, 22)}
                          style={[st.collapsedChallengePill, allGoalsMet && st.challengeMet, !allGoalsMet && challenge.failed && { opacity: 0.6 }]}
                          accessibilityRole="button"
                          accessibilityLabel={`Challenge goal: ${formatChallengeText(challenge.text, colorblind)}${allGoalsMet ? ', met' : ''}`}
                        >
                          <Text style={st.challengeStar}>
                            {activeChallengeEvals.length > 0
                              ? `★ ${liveMetChallengeCount}/${activeChallengeEvals.length}`
                              : '★'}
                          </Text>
                          {allGoalsMet && <CraftIcon name="check-badge" size={13} />}
                        </TouchableOpacity>
                      </SpotlightTarget>
                    )}
                    {/* Always keep real countdown timer & move counter 1:1 visible in portrait (never hidden by replayDriver!) */}
                    {usePortrait4Band && run.movesLeft !== null && (
                      secondsLeft === null ? (
                        <Anchor name="clock">
                          <MovesLeftBadge movesLeft={run.movesLeft} effects={effects} compact />
                        </Anchor>
                      ) : (
                        <MovesLeftBadge movesLeft={run.movesLeft} effects={effects} compact />
                      )
                    )}
                    {usePortrait4Band && practice && (
                      <Anchor name="clock">
                        <View testID="run-no-clock" style={st.topClockPill} accessibilityLabel="No clock">
                          <CraftIcon name="stopwatch" size={13} />
                          <Text style={st.topClockText}>∞</Text>
                        </View>
                      </Anchor>
                    )}
                    {usePortrait4Band && secondsLeft !== null && (
                      <Anchor name="clock">
                        <View
                          testID="run-clock"
                          accessibilityLabel={`${secondsLeft} seconds left${clockHeld ? ', waiting for effects' : ''}`}
                          style={[
                            st.topClockPill,
                            secondsLeft <= 10 && st.statWarn,
                            ui.timerSpeedMultiplier && ui.timerSpeedMultiplier > 1 ? { borderColor: COLORS.impactOrange } : null,
                            clockHeld && st.statHeld,
                          ]}
                        >
                          <CraftIcon name="stopwatch" size={13} />
                          <Text style={[st.topClockText, secondsLeft <= 10 && st.topClockTextWarn]}>
                            {secondsLeft}s
                          </Text>
                        </View>
                      </Anchor>
                    )}
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => openHudInspect({ kind: 'foe' })}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Inspect foe health: ${shownHp} of ${run.foeMaxHp}`}
                >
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
                </TouchableOpacity>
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
              </View>
            ) : (
              <View style={st.foeInspectFull}>
                <View style={st.foeNameRow}>
                  <TouchableOpacity
                    testID="run-foe-inspect"
                    onPress={() => openHudInspect({ kind: 'foe' })}
                    hitSlop={{ top: 6, bottom: 2, left: 2, right: 2 }}
                    style={st.foeNameTap}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Inspect foe: ${run.foeName}`}
                  >
                    <Text style={[st.foeName, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>
                      {run.foeName}
                    </Text>
                    {level.isBoss && <Text style={st.bossTag}>BOSS</Text>}
                    {level.foes.length > 1 && (
                      <Text style={st.wave}>
                        {usePortrait4Band ? `W${run.wave + 1}/${level.foes.length}` : `Wave ${run.wave + 1}/${level.foes.length}`}
                      </Text>
                    )}
                  </TouchableOpacity>
                  <View style={st.hudTopRight}>
                    {!replayDriver?.highlightBadge &&
                      (run.weaponEvolutions.length > 0 || (run.evoCounter ?? 0) > 0) && (
                        <EvoHudPill
                          count={run.evoCounter ?? 0}
                          compact
                          highlightPulse={(run.evoCounter ?? 0) > 0}
                          onPress={() =>
                            openEvoExplainer({
                              fighter: run.fighter,
                              evoCounter: run.evoCounter ?? 0,
                            })
                          }
                        />
                      )}
                    {replayDriver?.highlightBadge ? (
                      <View style={st.replayBadgeGroup} testID="replay-stage-highlight-badge">
                        <View
                          style={[
                            st.replayBadgePill,
                            replayDriver.highlightBadge.isClincher && st.replayBadgePillClincher,
                          ]}
                        >
                          <Icon
                            name={replayDriver.highlightBadge.isClincher ? 'lorc/crown' : 'lorc/bright-explosion'}
                            size={11}
                            color={replayDriver.highlightBadge.isClincher ? COLORS.actionYellow : INK}
                            noShadow
                          />
                          <Text
                            style={[
                              st.replayBadgeText,
                              replayDriver.highlightBadge.isClincher && st.replayBadgeTextClincher,
                            ]}
                            numberOfLines={1}
                          >
                            {replayDriver.highlightBadge.badge}
                          </Text>
                        </View>
                        <View style={st.replayDmgPill}>
                          <Text style={st.replayDmgText} numberOfLines={1}>
                            {Math.round(replayDriver.highlightBadge.damage)} DMG
                          </Text>
                        </View>
                      </View>
                    ) : chrome?.statusBanner ? (
                      <View style={st.statusPill} testID={chrome.statusBanner.testID}>
                        <Icon name={chrome.statusBanner.icon} size={11} color={TONE.upside} noShadow />
                        <Text style={st.statusPillText} numberOfLines={1}>{chrome.statusBanner.text}</Text>
                      </View>
                    ) : null}
                    {usePortrait4Band && run.movesLeft !== null && (
                      secondsLeft === null ? (
                        <Anchor name="clock">
                          <MovesLeftBadge movesLeft={run.movesLeft} effects={effects} compact />
                        </Anchor>
                      ) : (
                        <MovesLeftBadge movesLeft={run.movesLeft} effects={effects} compact />
                      )
                    )}
                    {usePortrait4Band && practice && (
                      <Anchor name="clock">
                        <View testID="run-no-clock" style={st.topClockPill} accessibilityLabel="No clock">
                          <CraftIcon name="stopwatch" size={13} />
                          <Text style={st.topClockText}>∞</Text>
                        </View>
                      </Anchor>
                    )}
                    {usePortrait4Band && secondsLeft !== null && (
                      <Anchor name="clock">
                        <View
                          testID="run-clock"
                          accessibilityLabel={`${secondsLeft} seconds left${clockHeld ? ', waiting for effects' : ''}`}
                          style={[
                            st.topClockPill,
                            secondsLeft <= 10 && st.statWarn,
                            ui.timerSpeedMultiplier && ui.timerSpeedMultiplier > 1 ? { borderColor: COLORS.impactOrange } : null,
                            clockHeld && st.statHeld,
                          ]}
                        >
                          <CraftIcon name="stopwatch" size={13} />
                          <Text style={[st.topClockText, secondsLeft <= 10 && st.topClockTextWarn]}>
                            {secondsLeft}s
                          </Text>
                        </View>
                      </Anchor>
                    )}
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => openHudInspect({ kind: 'foe' })}
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={`Inspect foe: ${run.foeName} HP`}
                >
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
                </TouchableOpacity>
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
              </View>
            )}
          </SpotlightTarget>
        </View>
  );

  return (
    <AnchorsProvider value={anchors} quiet={!effects} skipFoeJump>
    <View
      style={[
        st.root,
        {
          backgroundColor: '#EFE6D5',
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
      onLayout={handleStageLayout}
    >
      <PaperTextureLayer tone="cream" opacity={0.46} />
      {/* What every anchor is measured against: the stage's own top-left corner */}
      <View ref={attachStageRootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />
      {/* Band 1: Pinned Untransformed Top Perimeter Bar on portrait so combat shakes & KillCam never clip or cover Pause / Foe Name / Moves / HP */}
      {usePortrait4Band && (
        <View
          style={st.hudTopPinned}
          onLayout={handleTopBarLayout}
        >
          <PaperTextureLayer tone="cream" opacity={0.52} />
          {hudTopBar}
        </View>
      )}
      <Animated.View style={[st.combatCanvas, isWide && st.rootWide, screenStyle]}>
      {/* ── HUD ─────────────────────────────────────────── */}
      <View
        style={[
          st.hud,
          usePortrait4Band && st.hudPortrait,
          (isShortPhone || compactBoardRows) && st.hudCompact,
          isWide && [st.hudWide, isShortLandscape && st.hudWideShort, { width: hudPanelW }],
        ]}
        onLayout={handleHudLayout}
      >
        <PaperTextureLayer tone={usePortrait4Band ? 'kraft' : 'cream'} opacity={usePortrait4Band ? 0.44 : 0.45} />
        {!usePortrait4Band && hudTopBar}

        {/* Battle stage (full-bleed painted paper-cut tabletop diorama on portrait) */}
        <View
          testID="run-stage"
          style={[
            st.stage,
            compactStage && st.stageCompact,
            usePortrait4Band && st.stageFullBleed,
            { height: stageH, backgroundColor: biome.colors.sky },
          ]}
        >
          <View pointerEvents="none" style={[st.stageClip, usePortrait4Band && st.stageClipFullBleed]}>
            <StageBackdrop
              biomeId={effectiveLevel.biome}
              skyColor={biome.colors.sky}
              groundColor={biome.colors.ground}
              inkColor={biome.colors.ink}
              compact={compactStage}
              hideBottomLip={usePortrait4Band && showPortraitActionDock}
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
          {/* On roomy stages, speech bubble floats cleanly near the top without slicing across the left paper sun */}
          {roomyStage && coachBubble && (
            <View
              style={[
                st.stageSpeechOverlay,
                !isWide && !foeTalking && st.stageSpeechOverlayClearSun,
              ]}
              pointerEvents="box-none"
            >
              {coachBubble}
            </View>
          )}
          {/* On compact portrait stages, float speech bubble cleanly between Hero & Foe so hero-side passive chips never squeeze speaker text */}
          {compactStage && usePortrait4Band && coachBubble && (
            <View
              style={[
                st.compactBubbleOverlay,
                { left: fighterSize + 10, right: foeSize + 10 },
              ]}
              pointerEvents="box-none"
            >
              {coachBubble}
            </View>
          )}
          <View style={st.stageFloor}>
            <View style={coopSession ? st.stageHeroesGroup : undefined}>
              <View style={[st.stageSide, (usePortrait4Band ? !coopSession : compactStage && !isShortLandscape) && st.stageSideCompact]}>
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
                      loadoutOverride={
                        replayDriver
                          ? replayDriver.loadoutOverride === null
                            ? EMPTY_REPLAY_WARDROBE
                            : replayDriver.loadoutOverride
                          : undefined
                      }
                      animate={appActive}
                      quiet={!effects}
                      interactive={!isReplayClean}
                    />
                  </View>
                </Anchor>
                {usePortrait4Band && !coopSession ? (
                  (run.hearts !== null && run.maxHearts !== null) ||
                  stageHeroPassives.length > 0 ||
                  run.features.has('graces') ||
                  totalOvershields > 0 ? (
                    <View style={st.heroStageMeta}>
                      {run.hearts !== null && run.maxHearts !== null && (
                        <Anchor name="hearts">
                          <Hearts
                            hearts={run.hearts}
                            max={run.maxHearts}
                            compact={compactStage}
                            showYouLabel={false}
                            inlineCompact={false}
                          />
                        </Anchor>
                      )}
                      {(stageHeroPassives.length > 0 || run.features.has('graces') || totalOvershields > 0) && (
                        <View style={st.heroStageChips}>
                          {stageHeroPassives.map(id => (
                            <Anchor key={id} name={`passive:${id}`}>
                              <PassiveChip
                                id={id}
                                run={run}
                                active={ticking}
                                effects={effects}
                                collapseIdle={!fighterTutorial}
                                guardPress={thumbZoneGuarded}
                                noBottomBleed
                                onPress={() => openHudInspect({ kind: 'passive', id })}
                              />
                            </Anchor>
                          ))}
                          {run.features.has('graces') && (
                            <Anchor name="graces">
                              <TouchableOpacity
                                testID="run-graces-chip"
                                style={st.stageMicroChip}
                                onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'graces' })}
                                onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'graces' }) : undefined}
                                delayLongPress={250}
                                hitSlop={hitSlopFor(34, 22, true)}
                                activeOpacity={thumbZoneGuarded ? 1 : 0.75}
                                accessibilityRole="button"
                                accessibilityLabel={`${run.stats.graces} Graces (forgive off-by-1 trait)`}
                              >
                                <CraftIcon name="butterfly" size={14} />
                                <Text style={st.statText}>{run.stats.graces}</Text>
                              </TouchableOpacity>
                            </Anchor>
                          )}
                          {totalOvershields > 0 && (
                            <TouchableOpacity
                              testID="run-shields-chip"
                              style={[st.stageMicroChip, st.shieldChip]}
                              onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'shields' })}
                              onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'shields' }) : undefined}
                              delayLongPress={250}
                              hitSlop={hitSlopFor(34, 22, true)}
                              activeOpacity={thumbZoneGuarded ? 1 : 0.75}
                              accessibilityRole="button"
                              accessibilityLabel={`${totalOvershields} Overshield${totalOvershields === 1 ? '' : 's'} (blocks any 1 heart loss)`}
                            >
                              <CraftIcon name="shield" size={14} />
                              <Text style={[st.statText, st.shieldChipText]}>{totalOvershields}</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>
                  ) : null
                ) : run.hearts !== null && run.maxHearts !== null ? (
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
                  allyMovesExhausted={coopSession.state.allyMovesExhausted}
                  allyRescueProgress={coopSession.state.allyRescueProgress}
                  allyRescueNeeded={coopSession.state.allyRescueNeeded}
                  allyConnected={coopSession.state.allyConnected}
                  allyCombo={coopSession.state.allyCombo}
                  allyWardrobe={coopSession.state.allyWardrobe}
                  allies={coopSession.state.allies}
                  allyReaction={allyReaction}
                  allyReactionPlayerId={allyReactionPlayerId}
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

            <View style={[st.stageMiddle, compactStage && st.stageMiddleCompact, compactStage && !usePortrait4Band && coachBubble ? st.stageMiddleCompactBubble : null]}>
              {compactStage && !usePortrait4Band && coachBubble ? (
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
                  {practice && run.matches > 0 && (
                    <RollingNumber
                      testID="run-per-set"
                      value={Math.round(run.totalDamage / run.matches)}
                      format={n => `avg ${Math.round(n)} damage`}
                      durationMs={fxMs(MS.quick)}
                      style={st.counterDim}
                      accessibilityLabel={`${Math.round(run.totalDamage / run.matches)} damage per Match on average`}
                    />
                  )}
                </View>
              ) : null}
            </View>

            <Anchor name="foe" skipFoeJump>
              <View style={[st.foeStageWrap, !isWide && roomyStage && st.foeStageWrapRoomy]}>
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
                  variant="full"
                  reaction={enemyConductor.reaction}
                  lastHitDamage={enemyConductor.lastHitDamage}
                  hitReactionNonce={enemyConductor.hitReactionNonce}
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

        {/* Band 3 (Portrait): Hoisted outside ScrollView so chunky stitched weapon tiles & trigger badges straddle ONE seamless warm corrugated lip (Ref 07) */}
        {usePortrait4Band && (
          showPortraitActionDock ? (
            <View style={st.stageApron}>
              <View pointerEvents="none" style={st.stageApronBg}>
                <View style={st.stageApronImgPin}>
                  <Image
                    source={NB3_BATTLE_UI_ASSETS.battleStageApron}
                    resizeMode="cover"
                    accessibilityIgnoresInvertColors
                    style={st.nb3FullImg}
                  />
                </View>
              </View>
              <View style={[st.actionDockRow, compactStage ? st.actionDockOverlapCompact : st.actionDockOverlap]}>
                {hasBeltDock ? (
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
                      noBottomBleed
                      onInspect={openWeaponInspect}
                      onFeedback={openWeaponFeedback}
                    />
                  </SpotlightTarget>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
                <View style={st.actionDockRight}>
                  {showCoinsHud && (
                    <Anchor name="coins">
                      {run.coins > 0 ? (
                        <View style={st.coinChipQuiet} accessibilityLabel={`${run.coins.toLocaleString()} coins`}>
                          <CraftIcon name="coin" size={14} />
                          <RollingNumber
                            testID="run-coins"
                            value={run.coins}
                            durationMs={fxMs(MS.quick)}
                            popOnChange={effects && !reducedMotion}
                            style={st.coinChipText}
                          />
                        </View>
                      ) : (
                        <View style={st.coinAnchorGhost} pointerEvents="none" />
                      )}
                    </Anchor>
                  )}
                  {sacrificeUnlocked && (
                    <SpotlightTarget id="combat:sacrifice-btn">
                      <TouchableOpacity
                        testID="run-sacrifice"
                        onPress={handleSacrifice}
                        disabled={!canSacrifice}
                        hitSlop={hitSlopFor(44, 30, true)}
                        activeOpacity={0.75}
                        style={[
                          st.sacrificeBtn,
                          boardSelectedCount > 0 && canSacrifice && st.sacrificeBtnArmed,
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
                        <CraftIcon name="recycle" size={13} />
                        <Text style={st.sacrificeText} numberOfLines={1}>
                          {sacrificeOnCooldown ? (sacrificeTimed ? `${sacrificeCdSec}s` : 'USED') : 'SWAP 1♥'}
                        </Text>
                      </TouchableOpacity>
                    </SpotlightTarget>
                  )}
                  {run.features.has('hints') && !isReplayClean && (
                    <Anchor name="hint">
                      <HintButton
                        testID="run-hint"
                        cooldownTestID="run-hint-cooldown"
                        hints={run.stats.hints}
                        disabled={!canUseHint}
                        cooldownMs={hintCooldownMs}
                        cooldownTotalMs={HINT_COOLDOWN_MS}
                        variant="adventure"
                        animated={effects}
                        hitSlop={hitSlopFor(44, 30, true)}
                        onPress={() => canUseHint && setHintTrigger(t => t + 1)}
                      />
                    </Anchor>
                  )}
                </View>
              </View>
            </View>
          ) : showCoinsHud ? (
            <Anchor name="coins">
              <View style={st.coinAnchorGhost} pointerEvents="none" />
            </Anchor>
          ) : null
        )}

        {/* Scrollable lower HUD body in landscape left-rail (unified ScrollView prevents SpotlightTarget remounts on rotation) */}
        <ScrollView
          style={isWide ? st.hudWideScroll : st.hudPortraitBody}
          contentContainerStyle={[
            st.hudBodyContent,
            usePortrait4Band && st.hudBodyPortrait,
            (isShortPhone || compactBoardRows) && st.hudBodyCompact,
            isWide && st.hudWideBodyContent,
            isShortLandscape && st.hudShortLandscapeBodyContent,
          ]}
          scrollEnabled={isWide}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
        {usePortrait4Band ? (
          <>
            <View style={[st.portraitLowerBands, (isShortPhone || compactBoardRows) && st.portraitLowerBandsCompact]}>
            {/* Situational wide-passive / Co-Op passive / live synergy chips (hidden in standard fights) */}
            {showPortraitOverflowRow && (
              <View style={st.synergyRow}>
                {overflowPassives.map(id => (
                  <Anchor key={id} name={`passive:${id}`}>
                    <PassiveChip
                      id={id}
                      run={run}
                      active={ticking}
                      effects={effects}
                      collapseIdle={!fighterTutorial}
                      guardPress={thumbZoneGuarded}
                      noBottomBleed
                      onPress={() => openHudInspect({ kind: 'passive', id })}
                    />
                  </Anchor>
                ))}
                {coopSession && run.features.has('graces') && (
                  <Anchor name="graces">
                    <TouchableOpacity
                      testID="run-graces-chip"
                      style={st.stat}
                      onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'graces' })}
                      onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'graces' }) : undefined}
                      delayLongPress={250}
                      hitSlop={hitSlopFor(38, 24, true)}
                      activeOpacity={thumbZoneGuarded ? 1 : 0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`${run.stats.graces} Graces (forgive off-by-1 trait)`}
                    >
                      <CraftIcon name="butterfly" size={14} />
                      <Text style={st.statText}>{run.stats.graces}</Text>
                    </TouchableOpacity>
                  </Anchor>
                )}
                {coopSession && totalOvershields > 0 && (
                  <TouchableOpacity
                    testID="run-shields-chip"
                    style={[st.stat, st.shieldChip]}
                    onPress={thumbZoneGuarded ? NOOP : () => openHudInspect({ kind: 'buff', which: 'shields' })}
                    onLongPress={thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which: 'shields' }) : undefined}
                    delayLongPress={250}
                    hitSlop={hitSlopFor(38, 24, true)}
                    activeOpacity={thumbZoneGuarded ? 1 : 0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`${totalOvershields} Overshield${totalOvershields === 1 ? '' : 's'} (blocks any 1 heart loss)`}
                  >
                    <CraftIcon name="shield" size={14} />
                    <Text style={[st.statText, st.shieldChipText]}>{totalOvershields}</Text>
                  </TouchableOpacity>
                )}
                {hasAnySynergyItems && renderSynergyItems()}
              </View>
            )}

            {/* The rule, one cell per trait, while it is new (early tutorial levels only) */}
            {traitChecks && (
              <SpotlightTarget id="combat:trait-checks">
                <TraitChecks
                  attributes={run.attributes}
                  checks={ended ? null : checks}
                  added={
                    tutorialGuidance?.addedTrait ??
                    (run.openingTutorial?.phase === 'shape' ? 'shape' : traitAddedBy(level))
                  }
                  onPress={availableExamplesGuide && !ended ? reopenExamplesGuide : undefined}
                />
              </SpotlightTarget>
            )}

            {/* Live Dynamic Enemy Dimensions strip (1D..5D ×4/dim, active features, escalation / gate progress) */}
            {showDimensionHud && (
              <DimensionHud run={run} compact effects={effects} />
            )}

            {/* Band 4: Unified Slim Damage + Parry/Surge/Goal Strip */}
            {practice ? (
              <>
                {fighterTutorial && tutorialGuidance ? (
                  <FighterTutorialBar
                    fighter={fighterTutorial}
                    stepIndex={tutorialGuidance.stepIndex}
                    totalSteps={tutorialGuidance.totalSteps}
                    stepGoal={tutorialGuidance.stepGoal}
                    completed={tutorialGuidance.completed}
                    returnLabel={sandboxReturnLabel ?? 'Done'}
                    onDone={leavePractice}
                  />
                ) : (
                  <TrainingLabBar
                    save={startSave}
                    run={run}
                    dummyMode={dummyMode}
                    returnLabel={sandboxReturnLabel ?? 'Done'}
                    returnTestID={onSandboxReturn ? 'training-lab-return' : 'run-done'}
                    actions={trainingLabActions}
                  />
                )}
                {showDamageHud && (
                  <SpotlightTarget id="combat:score-bar">
                    <MultiplierIgnition
                      ignition={run.lastSetIgnition}
                      run={run}
                      enabled={effects}
                      wide={false}
                      compact
                      landSeq={leadLandSeq}
                      impactMs={leadImpactMs}
                      guardPress={thumbZoneGuarded}
                      onPress={scoreBarPress}
                    />
                  </SpotlightTarget>
                )}
                {threatRail}
              </>
            ) : hasUnifiedDamageParry ? (
              <View style={st.statusParryRow}>
                <SpotlightTarget id="combat:score-bar" style={{ flex: 1.38, minWidth: 0 }}>
                  <MultiplierIgnition
                    ignition={run.lastSetIgnition}
                    run={run}
                    enabled={effects}
                    wide={false}
                    compact
                    landSeq={leadLandSeq}
                    impactMs={leadImpactMs}
                    guardPress={thumbZoneGuarded}
                    onPress={scoreBarPress}
                  />
                </SpotlightTarget>
                {parryBarNode}
              </View>
            ) : hasUnifiedDamageSurge ? (
              <View style={st.statusParryRow}>
                <SpotlightTarget id="combat:score-bar" style={{ flex: 1.38, minWidth: 0 }}>
                  <MultiplierIgnition
                    ignition={run.lastSetIgnition}
                    run={run}
                    enabled={effects}
                    wide={false}
                    compact
                    landSeq={leadLandSeq}
                    impactMs={leadImpactMs}
                    guardPress={thumbZoneGuarded}
                    onPress={scoreBarPress}
                  />
                </SpotlightTarget>
                <SpotlightTarget id="combat:surge-bar" style={{ flex: 0.92, minWidth: 0 }}>
                  <SurgeBar surge={run.surge!} active={ticking} nextTrait={surgeNextTrait} compact effects={effects} />
                </SpotlightTarget>
              </View>
            ) : hasUnifiedDamageChallenge ? (
              <View style={st.statusParryRow}>
                <SpotlightTarget id="combat:score-bar" style={{ flex: 1.48, minWidth: 0 }}>
                  <MultiplierIgnition
                    ignition={run.lastSetIgnition}
                    run={run}
                    enabled={effects}
                    wide={false}
                    compact
                    landSeq={leadLandSeq}
                    impactMs={leadImpactMs}
                    guardPress={thumbZoneGuarded}
                    onPress={scoreBarPress}
                  />
                </SpotlightTarget>
                <SpotlightTarget id="combat:goal-chip" style={{ flexShrink: 0 }}>
                  <CompactChallengePill
                    text={formatChallengeText(challenge.text, colorblind)}
                    met={challenge.met}
                    failed={challenge.failed}
                    starLabel={challengeStarLabel}
                    guardPress={thumbZoneGuarded}
                    noBottomBleed
                    tall
                    onPress={() => openHudInspect({ kind: 'challenge' })}
                  />
                </SpotlightTarget>
              </View>
            ) : (
              <>
                {showChallenge && !challengeInTopBar && (
                  <SpotlightTarget id="combat:goal-chip">
                    <ChallengeStrip
                      text={formatChallengeText(challenge.text, colorblind)}
                      met={challenge.met}
                      failed={challenge.failed}
                      starLabel={challengeStarLabel}
                      secondaryGoal={
                        dualGoals
                          ? {
                              text: formatChallengeText(dualGoals.star2.text, colorblind),
                              met: dualGoals.star2.met,
                              failed: dualGoals.star2.failed,
                            }
                          : undefined
                      }
                      secondaryStarLabel={dualGoals?.star2Label}
                      guardPress={thumbZoneGuarded}
                      noBottomBleed
                      onPress={() => openHudInspect({ kind: 'challenge' })}
                    />
                  </SpotlightTarget>
                )}
                {showDamageHud && (
                  <SpotlightTarget id="combat:score-bar">
                    <MultiplierIgnition
                      ignition={run.lastSetIgnition}
                      run={run}
                      enabled={effects}
                      wide={false}
                      compact
                      landSeq={leadLandSeq}
                      impactMs={leadImpactMs}
                      guardPress={thumbZoneGuarded}
                      onPress={scoreBarPress}
                    />
                  </SpotlightTarget>
                )}
                {threatRail}
              </>
            )}
            </View>
          </>
        ) : (
          <>
        {/* Landscape Left-Rail HUD (unchanged roomy layout) */}
        {useSingleSparseRow ? (
          <View style={st.sparseRow}>
            {run.movesLeft !== null && (secondsLeft === null ? <Anchor name="clock">{movesChip}</Anchor> : movesChip)}
            {practice && (
              <Anchor name="clock">
                <View testID="run-no-clock" style={st.stat} accessibilityLabel="No clock">
                  <CraftIcon name="stopwatch" size={13} />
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
                  <CraftIcon name="stopwatch" size={13} />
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
                noBottomBleed={false}
                onInspect={openWeaponInspect}
                onFeedback={openWeaponFeedback}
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
                        <CraftIcon name="stopwatch" size={13} />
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
                        <CraftIcon name="stopwatch" size={13} />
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
                        collapseIdle={false}
                        guardPress={thumbZoneGuarded}
                        noBottomBleed={false}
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
                        hitSlop={hitSlopFor(38, 24, false)}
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
                      hitSlop={hitSlopFor(38, 24, false)}
                      activeOpacity={thumbZoneGuarded ? 1 : 0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`${totalOvershields} Overshield${totalOvershields === 1 ? '' : 's'} (blocks any 1 heart loss)`}
                    >
                      <CraftIcon name="shield" size={14} />
                      <Text style={[st.statText, st.shieldChipText]}>{totalOvershields}</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={[st.resourceRight, isShortLandscape && st.resourceRightWrap]}>
                  {showCoinsHud && (
                    <Anchor name="coins">
                      <View style={st.coinChip} accessibilityLabel={`${run.coins.toLocaleString()} coins`}>
                        <CraftIcon name="coin" size={14} />
                        <RollingNumber
                          testID="run-coins"
                          value={run.coins}
                          durationMs={fxMs(MS.quick)}
                          popOnChange={effects && !reducedMotion}
                          style={st.coinChipText}
                        />
                      </View>
                    </Anchor>
                  )}
                  {sacrificeUnlocked && (
                    <SpotlightTarget id="combat:sacrifice-btn">
                    <TouchableOpacity
                      testID="run-sacrifice"
                      onPress={handleSacrifice}
                      disabled={!canSacrifice}
                      hitSlop={hitSlopFor(44, 30, false)}
                      activeOpacity={0.75}
                      style={[
                        st.sacrificeBtn,
                        boardSelectedCount > 0 && canSacrifice && st.sacrificeBtnArmed,
                        !canSacrifice && { opacity: 0.4 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={
                        sacrificeOnCooldown
                          ? sacrificeTimed
                            ? `Swap cooling down, ${sacrificeCdSec} seconds left`
                            : 'Swap already used this wave'
                          : run.hearts !== null && run.hearts <= 1
                            ? 'Swap requires more than 1 heart'
                            : 'Swap 1 heart to redraw 3 cards and deal 18 shockwave damage'
                      }
                    >
                      <CraftIcon name="recycle" size={13} />
                      <Text style={st.sacrificeText} numberOfLines={1}>
                        {sacrificeOnCooldown
                          ? (sacrificeTimed ? `${sacrificeCdSec}s` : 'USED')
                          : 'SWAP 1♥'}
                      </Text>
                    </TouchableOpacity>
                    </SpotlightTarget>
                  )}
                  {run.features.has('hints') && !isReplayClean && (
                    <Anchor name="hint">
                      <HintButton
                        testID="run-hint"
                        cooldownTestID="run-hint-cooldown"
                        hints={run.stats.hints}
                        disabled={!canUseHint}
                        cooldownMs={hintCooldownMs}
                        cooldownTotalMs={HINT_COOLDOWN_MS}
                        variant="adventure"
                        animated={effects}
                        hitSlop={hitSlopFor(44, 30, false)}
                        onPress={() => canUseHint && setHintTrigger(t => t + 1)}
                      />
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
                    noBottomBleed={false}
                    onInspect={openWeaponInspect}
                    onFeedback={openWeaponFeedback}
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
          fighterTutorial && tutorialGuidance ? (
            <FighterTutorialBar
              fighter={fighterTutorial}
              stepIndex={tutorialGuidance.stepIndex}
              totalSteps={tutorialGuidance.totalSteps}
              stepGoal={tutorialGuidance.stepGoal}
              completed={tutorialGuidance.completed}
              returnLabel={sandboxReturnLabel ?? 'Done'}
              onDone={leavePractice}
            />
          ) : (
            <TrainingLabBar
              save={startSave}
              run={run}
              dummyMode={dummyMode}
              returnLabel={sandboxReturnLabel ?? 'Done'}
              returnTestID={onSandboxReturn ? 'training-lab-return' : 'run-done'}
              actions={trainingLabActions}
            />
          )
        ) : showChallenge && !collapseChallengeToTopBar ? (
          <SpotlightTarget id="combat:goal-chip">
            <ChallengeStrip
              text={formatChallengeText(challenge.text, colorblind)}
              met={challenge.met}
              failed={challenge.failed}
              starLabel={challengeStarLabel}
              secondaryGoal={
                dualGoals
                  ? {
                      text: formatChallengeText(dualGoals.star2.text, colorblind),
                      met: dualGoals.star2.met,
                      failed: dualGoals.star2.failed,
                    }
                  : undefined
              }
              secondaryStarLabel={dualGoals?.star2Label}
              guardPress={thumbZoneGuarded}
              noBottomBleed={false}
              onPress={() => openHudInspect({ kind: 'challenge' })}
            />
          </SpotlightTarget>
        ) : null}

        {/* The rule, one cell per trait, while it is new (always the same height: the board never moves) */}
        {traitChecks && (
          <SpotlightTarget id="combat:trait-checks">
            <TraitChecks
              attributes={run.attributes}
              checks={ended ? null : checks}
              added={
                tutorialGuidance?.addedTrait ??
                (run.openingTutorial?.phase === 'shape' ? 'shape' : traitAddedBy(level))
              }
              onPress={availableExamplesGuide && !ended ? reopenExamplesGuide : undefined}
            />
          </SpotlightTarget>
        )}

        {/* Live Dynamic Enemy Dimensions strip (landscape left rail) */}
        {showDimensionHud && (
          <DimensionHud run={run} compact={isShortLandscape} effects={effects} />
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
              onPress={scoreBarPress}
            />
          </SpotlightTarget>
        )}

        {/* Unified Threat Rail docked cleanly inside the HUD frame (zero gap moat above the board!) */}
        {threatRail}
          </>
        )}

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
                    const evoPerm = isLiveEvoPermanent(evo);
                    const evoOneShot = Boolean(evo?.oneShot) && !evoPerm;
                    const evoAlmost = Boolean(evo?.phase === 'charging' && evo.almostReady);
                    const evoOverchargeAlmost = Boolean(evoActive && evoPerm && evo?.almostReady);
                    const evoTier = evoActive && evoPerm ? Math.max(1, evo!.ascensionTier ?? (evo!.triggersThisFight > 0 ? evo!.triggersThisFight : 1)) : 0;
                    const evoOcProg = evoActive && evoPerm ? Math.max(0, evo!.overchargeProgress ?? 0) : 0;
                    const evoOcTarget = evoActive && evoPerm ? Math.max(1, evo!.overchargeTarget ?? evo!.target ?? 1) : 1;
                    const evoSecs = evoActive && !evoPerm && !evoOneShot ? Math.max(0, Math.ceil(evo!.activeRemainingMs / 1000)) : 0;
                    const evoCdSecs = evoCooldown ? Math.max(1, Math.ceil(evo!.cooldownRemainingMs / 1000)) : 0;
                    const evoPct = evo
                      ? evoActive
                        ? evoPerm
                          ? Math.max(0, Math.min(1, evoOcProg / evoOcTarget))
                          : evoOneShot
                            ? 1
                            : Math.max(0, Math.min(1, evo.activeRemainingMs / Math.max(1, evo.activeDurationMs)))
                        : evoCooldown
                          ? Math.max(0, Math.min(1, evo.cooldownRemainingMs / Math.max(1, EVOLUTION_CHASSIS?.defaultCooldownMs ?? 3000)))
                          : Math.max(0, Math.min(1, evo.progress / Math.max(1, evo.target)))
                      : 0;
                    const evoUrgent = Boolean(evoActive && !evoPerm && !evoOneShot && evoSecs <= 5);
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
                                  ? evoPerm
                                    ? `${evo.evolutionName} · Tier ${evoTier} (${evoOcProg}/${evoOcTarget})`
                                    : evoOneShot
                                      ? `${evo.evolutionName} · One-Shot`
                                      : `${evo.evolutionName} · ${evoSecs}s`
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
                                      : evoAlmost || evoOverchargeAlmost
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
        {/* Spacious desktop sidebar: unobtrusive 1-tap Soundtrack switcher (mobile portrait uses Pause → PauseAudioPills) */}
        {isWide && !isShortLandscape && stage.w >= 900 && (
          <View style={st.wideSongRow}>
            <SongSwitcherPill compact testID="hud-song-switcher" />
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
          isCompactGrid && !isWide && st.boardWrapCompactPortrait,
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
              <Icon name="lorc/snowflake-1" size={18} color="#1D4ED8" noShadow />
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
              isPlayerTurn={run.status === 'playing' && !run.caged && !coopSession?.state.localMovesExhausted && !halted && !fx.cutIn}
              activeAttributes={run.attributes}
              onUseHint={handleUseHint}
              triggerHint={hintTrigger}
              manualHintCardIds={run.manualHintCardIds}
              onCardBurn={handleBurn}
              isPaused={!ticking}
              autoPlayer={autoPlayer}
              disableManualHint={Boolean(ui.disableManualHint)}
              tutorialGlowCardIds={activeGlowIds}
              autoPlayerPreferredCardIds={autoPlayerPreferredCardIds}
              dimmedCardIds={activeDimIds}
              dimmedOpacity={liveGuidance?.dimOpacity}
              onSelectedCountChange={handleSelectedCount}
              onSelectedCardsChange={handleSelectedCards}
              onBoardIdleChange={handleBoardIdle}
              slotRef={slotRef}
              onSlotLayout={anchors.measure}
              quietRewards
              effects={effects}
              triggerCardSlot={keyCardSlot}
              triggerClearSelection={clearSelectionTrigger}
              externalMatchedCardIds={replayDriver ? run.replacing : undefined}
              suppressAutoCommit={isReplay}
              disableSleepyIdle={practice || isFirstLevel || isReplay}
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
          {coopSession?.state.localMovesExhausted && !ended && !run.caged && (
            <View
              testID="coop-moves-exhausted-banner"
              pointerEvents="none"
              accessibilityRole="alert"
              accessibilityLabel="Out of moves — cheering teammates on!"
              style={st.coopMovesBanner}
            >
              <Icon name="delapouite/party-popper" size={16} color={PAPER.teal} noShadow />
              <Text style={[st.coopMovesBannerText, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>
                Out of Moves — Cheering teammates on!
              </Text>
            </View>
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
      </Animated.View>

      {/* Everything that is playing right now */}
      {!(isDevBuild && devOverrides.layers.hideFx) && (
        <FxStage fx={fx} allyVolleys={allyVolleys} anchors={anchors} size={stage} effects={effects} hideWeaponNameTags suppressKoBanner={fightVictory && !practice && !isReplayClean} />
      )}
      {!isReplayClean && (
        <KillCamOverlay
        ignition={run.lastSetIgnition}
        victory={fightVictory && !practice}
        stars={victoryStars}
        allChallengesMastered={
          victoryStars !== null &&
          levelChallengeEvals.length > 0 &&
          levelChallengeEvals.every(ev => ev.active && ev.met)
        }
        endReason={run.endReason}
        damageReceived={run.roundStats.damageReceived}
        mistakes={run.mistakes}
        hasHearts={hasHearts}
        heartsLeft={run.hearts}
        isBoss={Boolean(level.isBoss)}
        isElite={isEliteFight}
        impactDelayMs={victoryImpactDelay}
        holdMs={finisherHoldMs}
        bannerDelayMs={finisherBannerDelayMs}
        easeInMs={finisherEaseMs}
        cinemaMode={killCamMode}
        triggerNow={
          fightVictory && !practice
            ? slowMoCinema
              ? undefined
              : true
            : false
        }
        onImpact={handleKillCamImpact}
        onSkip={handleKillCamSkip}
        anchors={anchors}
        stageSize={stage}
        enabled={effects && !practice}
        reduced={reducedMotion}
      />
      )}
      {/* Tarantino 0.1× bullet-time defeat freeze-frame + crimson fatal-source ring handing off into DefeatOverlay */}
      {!isReplayClean && (
        <DefeatFreezeOverlay
        active={defeatFreezeActive}
        fatal={fatalSource}
        anchors={anchors}
        stageSize={stage}
        enabled={effects && !practice}
        reduced={reducedMotion}
        timeLeft={run.timeLeft}
        bulletTime={slowMoCinema}
        durationMs={slowMoCinema ? defeatBulletTimeMs : DEFEAT_FREEZE_MS}
        onComplete={handleDefeatFreezeComplete}
      />
      )}
      {opening && effects && !practice && anchors.rect('board') && (
        <View style={st.openingLayer} pointerEvents="none" testID="run-opening">
          <Banner rect={anchors.rect('board')!} text={level.isBoss ? 'BOSS FIGHT!' : 'FIGHT!'} color={level.isBoss ? PAPER.crimson : PAPER.gold} delay={120} />
        </View>
      )}
      {/* Non-blocking wave transition banner between waves */}
      {autoWaveIntermission && anchors.rect('board') && (
        <View style={st.openingLayer} pointerEvents="none" testID="run-wave-banner">
          <Banner rect={anchors.rect('board')!} text={`WAVE ${run.wave + 2}!`} color={PAPER.teal} delay={0} />
        </View>
      )}
      {!ended && fx.cutIn && (() => {
        const entries: EvolutionCutInEntry[] = [];
        for (const id of fx.cutIn.recipes) {
          const def = getWeaponEvolution(id);
          if (!def) continue;
          const rt = run.weaponEvolutions.find(e => e.evoId === id);
          const weapon = run.weapons.find(w => w.id === def.weaponId);
          const lc = resolveEvolutionLifecycle(def);
          const durationSec = lc === 'timed' ? Math.max(1, Math.round((rt?.durationMs ?? def.durationMs) / 1000)) : undefined;
          const ascensionTier = lc === 'permanent' ? Math.max(1, rt?.ascensionTier ?? 1) : undefined;
          entries.push({ evolution: def, weapon, durationSec, ascensionTier });
        }
        if (entries.length === 0) return null;
        const firstLc = resolveEvolutionLifecycle(entries[0].evolution);
        const cutInHint = evolutionHint
          ? firstLc === 'one_shot'
            ? 'Your One-Shot evolution is armed on your weapon belt!'
            : 'Stays active all fight! Keep triggering it to boost its Tier on your weapon belt.'
          : undefined;
        return (
          <EvolutionCutIn
            key={fx.cutIn.key}
            evolutions={entries}
            weapons={run.weapons}
            size={stage}
            onDone={() => { setEvolutionHint(false); fx.dismissCutIn(); }}
            autoDismissMs={autoPlayer ? 1600 : undefined}
            hint={cutInHint}
          />
        );
      })()}
      {/* Repeat or effects-off awakenings get a crisp non-blocking banner */}
      {!ended && fx.banner && (() => {
        const entries: EvolutionBannerEntry[] = [];
        for (const id of fx.banner.recipes) {
          const def = getWeaponEvolution(id);
          if (!def) continue;
          const rt = run.weaponEvolutions.find(e => e.evoId === id);
          const weapon = run.weapons.find(w => w.id === def.weaponId);
          const lc = resolveEvolutionLifecycle(def);
          const secs = lc === 'timed' ? Math.max(1, Math.round((rt?.durationMs ?? def.durationMs) / 1000)) : undefined;
          const ascensionTier = lc === 'permanent' ? Math.max(1, rt?.ascensionTier ?? 1) : undefined;
          entries.push({
            id: def.id,
            name: def.name,
            icon: def.icon,
            text: def.tagline,
            seconds: secs,
            lifecycle: lc,
            ascensionTier,
            oneShot: lc === 'one_shot',
            weapon,
          });
        }
        if (entries.length === 0) return null;
        return (
          <View style={[st.bannerWrap, { top: insets.top + effectiveHudHeight / 2 }]} pointerEvents="none">
            <EvolutionBanner entries={entries} seq={fx.banner.key} />
          </View>
        );
      })()}
      <MegaFlash trigger={megaFlash} enabled={effects} stageW={stage.w || 375} />

      {/* Tip: pauses the fight until accepted. The part it talks about stays lit. */}
      {tip && !ended && (() => {
        const hudBottom = insets.top + effectiveHudHeight;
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
                <PaperTextureLayer tone="navy" opacity={0.68} />
                <View pointerEvents="none" style={st.tipStitch} />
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

      {/* In-place Defeat Overlay for `<250ms` instant retry without ScreenTransition (host-coordinated in Co-Op) */}
      {defeatOverlay && (
        <DefeatOverlay
          level={effectiveLevel}
          run={defeatOverlay.run}
          result={defeatOverlay.recorded.result}
          retryLabel={
            isCoop
              ? coopSession?.state.isHost === false
                ? 'WAITING FOR HOST…'
                : 'RETRY WITH PARTY'
              : undefined
          }
          retryDisabled={Boolean(isCoop && coopSession?.state.isHost === false)}
          onRetry={() => {
            if (isCoop) {
              if (coopSession?.state.isHost !== false) {
                const cur = defeatOverlay;
                setDefeatOverlay(null);
                onRestart(cur.run, recordingOf());
              }
              return;
            }
            handleInstantRetry();
          }}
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
          <PopIn style={[st.panelWrap, { maxHeight: modalMaxH }]}>
            <CorrugatedFrame
              innerTone="cream"
              stitched
              showStackedPages={false}
              framePadding={7}
              corrugatedDepth={6}
              style={st.frameOuter}
              innerStyle={[st.panel, { maxHeight: modalMaxH - 16 }]}
            >
              <PaperTextureLayer tone="cream" opacity={0.42} />
              <PaperTitle text="PAUSED" size="md" color={PAPER.ink} style={st.pauseTitleWrap} />
              <Text style={[st.panelSub, { fontSize: scaleText(14, textScale) }]}>
                {chrome?.pauseSubtitle ??
                  (fighterTutorial
                    ? `${fighterTutorial} Tutorial · Practice Dummy`
                    : `${formatBattleTitle(level.id)} · ${formatVsFoe(run.foeName, practice)}`)}
              </Text>
              <ScrollView style={st.panelScroll} contentContainerStyle={st.panelScrollContent} bounces={false} showsVerticalScrollIndicator={false}>
              {/* Fight stats moved out of active play into Pause summary with registered Icon */}
              {showDamageHud && (run.totalDamage > 0 || run.biggestHit > 0 || run.matches > 0) && (
                <View style={st.pauseStatsRow} testID="pause-battle-summary">
                  <View style={st.pauseStatPill} testID="pause-total-damage">
                    <CraftIcon name="swords" size={14} />
                    <Text style={st.pauseStatText}>{run.totalDamage} damage</Text>
                  </View>
                  {run.biggestHit > 0 && (
                    <View style={st.pauseStatPill} testID="pause-biggest-hit">
                      <Text style={st.pauseStatText}>best hit {run.biggestHit}</Text>
                    </View>
                  )}
                  <View style={st.pauseStatPill}>
                    <Text style={st.pauseStatText}>{run.matches} {run.matches === 1 ? 'Match' : 'Matches'}</Text>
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
              {/* 1-tap Music / SFX / Haptics + All Settings without leaving the fight */}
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
                <Btn testID="pause-restart" label={practice ? 'Start over' : 'Restart'} variant="secondary" onPress={() => { setPaused(false); onRestart(runRef.current, recordingOf()); }} />
              )}
              {practice ? (
                <>
                  <Btn testID="pause-done" label="Done practicing" variant="secondary" onPress={() => { setPaused(false); leavePractice(); }} />
                  <Text style={st.panelHint}>Practice only: nothing here is banked, and nothing is lost.</Text>
                </>
              ) : !chrome?.quitLabel && !isMapAndCampUnlocked(startSave) && level.id === '1-1' ? (
                <>
                  {onExitToMenu && (
                    <Btn
                      testID="pause-main-menu"
                      label="Back to menu"
                      variant="secondary"
                      onPress={() => { setPaused(false); band?.cushion?.(2.2); onExitToMenu(runRef.current, recordingOf()); }}
                    />
                  )}
                  <Text style={st.panelHint}>
                    Restart deals a fresh board — nothing is lost.
                  </Text>
                </>
              ) : (
                <>
                  <Btn
                    testID="pause-retreat"
                    label={chrome?.quitLabel ?? (isMapAndCampUnlocked(startSave) ? 'Retreat to map' : 'Back to briefing')}
                    variant="secondary"
                    onPress={() => { setPaused(false); band?.cushion?.(2.2); onQuit(runRef.current, recordingOf()); }}
                  />
                  <Text style={st.panelHint}>
                    {chrome?.quitHint ??
                      (startSave.coinsUnlocked
                        ? 'Retreating forfeits this attempt (if you made 5+ matches, you keep 50% of coins earned this fight).'
                        : 'Leaving forfeits this attempt.')}
                  </Text>
                </>
              )}
              {onToggleEffects && (
                <Text style={st.panelHint}>
                  {secondsLeft !== null
                    ? (effects ? 'Effects on: the clock waits while they play.' : 'Effects off: numbers only, and the clock never waits.')
                    : (effects ? 'Effects on: animations and battle bursts play in full.' : 'Effects off: numbers only, with instant hits.')}
                </Text>
              )}
              </ScrollView>
              <Btn testID="pause-resume" label="Resume" onPress={() => setPaused(false)} />
            </CorrugatedFrame>
          </PopIn>
        </View>
      </MotionModal>

      {/* Board-first Tutorial Tooltip + Visual Match Examples & 5-Question Quiz (1-1 & 1-5) */}
      <SetExamplesModal
        guideId={ended ? null : activeExamplesGuide}
        fighter={run.fighter}
        reviewMode={examplesReviewMode}
        onDismiss={dismissExamplesGuide}
      />

      {/* 1-time paused mismatch lesson on the player's first invalid pick */}
      <MotionModal
        visible={Boolean(firstMismatchCards) && !ended}
        interactive={Boolean(firstMismatchCards) && !ended}
        transparent
        onRequestClose={dismissFirstMismatch}
      >
        <View style={st.overlay} testID="first-mismatch-modal">
          <PopIn style={[st.panelWrap, { maxHeight: modalMaxH }]}>
            <CorrugatedFrame
              innerTone="cream"
              stitched
              showStackedPages={false}
              framePadding={7}
              corrugatedDepth={6}
              style={st.frameOuter}
              innerStyle={[st.panel, st.mismatchPanel, { maxHeight: modalMaxH - 16 }]}
            >
              <PaperTextureLayer tone="cream" opacity={0.42} />
              <View style={st.mismatchHead}>
                <Icon name="lorc/cross-mark" size={20} color={PAPER.crimsonDark} />
                <Text style={st.mismatchTitle}>Not a Match — Here’s Why</Text>
              </View>
              {firstMismatchCards && firstMismatchCards.length === 3 && (
                <>
                  <View style={st.mismatchCardsRow} testID="first-mismatch-cards">
                    {firstMismatchCards.map(c => (
                      <View key={c.id} style={st.mismatchCardBox} pointerEvents="none">
                        {CAN_RENDER_SVG_CARDS ? (
                          <CardView card={{ ...c, selected: false }} onClick={NOOP} disabled effects={false} />
                        ) : (
                          <View style={st.mismatchFallbackCard}>
                            <Text style={st.mismatchFallbackText} numberOfLines={2}>
                              {describeSingleCardTraits(c, run.attributes, colorblind).map(p => p.label).join(' · ')}
                            </Text>
                          </View>
                        )}
                      </View>
                    ))}
                  </View>
                  <TraitChecks
                    attributes={run.attributes}
                    checks={evaluateTripleTraits(firstMismatchCards, run.attributes, colorblind)}
                    added={traitAddedBy(level)}
                  />
                  <Text style={st.mismatchExplain} testID="first-mismatch-explain">
                    {explainInvalidPick(firstMismatchCards, run.attributes, run.fighter, colorblind)}
                  </Text>
                  <Text style={st.mismatchRule}>
                    Each trait must be ALL the same or ALL different across the 3 cards — never 2 alike and 1 odd!
                  </Text>
                </>
              )}
              <Btn testID="first-mismatch-dismiss" label="Got it!" onPress={() => { sfx('click'); dismissFirstMismatch(); }} />
            </CorrugatedFrame>
          </PopIn>
        </View>
      </MotionModal>

      {/* Global SettingsSheet from Pause → All Settings; closing it returns to Pause (the fight waits) */}
      {settingsOpen && (
        <SettingsSheet
          visible
          onClose={() => setSettingsOpen(false)}
          showReset={false}
          effectsOn={onToggleEffects ? effects : undefined}
          onToggleEffects={onToggleEffects}
        />
      )}

      {/* A weapon from the belt, explained (the fight waits; 1-tap dimmed backdrop dismiss per) */}
      <MotionModal visible={!!inspect} interactive={!!inspect} transparent onRequestClose={() => setInspect(null)}>
        <View style={st.overlay} testID="weapon-inspect-modal">
          <TouchableOpacity testID="inspect-backdrop" style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setInspect(null)} accessibilityLabel="Close weapon details" />
          <PopIn style={[st.panelWrap, { maxHeight: modalMaxH }]}>
            <CorrugatedFrame
              innerTone="cream"
              stitched
              showStackedPages={false}
              framePadding={7}
              corrugatedDepth={6}
              style={st.frameOuter}
              innerStyle={[st.panel, { padding: 12, maxHeight: modalMaxH - 16 }]}
            >
              <PaperTextureLayer tone="cream" opacity={0.4} />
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
                      evolutionMode={hasAnyEvoUnlocked ? 'live' : 'none'}
                      liveEvolution={liveEvoByWeapon.get(liveWeapon.id) ?? null}
                      evoCounter={run.evoCounter ?? 0}
                      equippedEvolutionId={run.equippedEvolutions?.[liveWeapon.id] ?? null}
                      unlockedEvolutionIds={run.unlockedWeaponEvolutions}
                      evolutionUnlockContext={run.level.id.startsWith('spire-') ? 'summit' : 'adventure'}
                      beltSynergyIds={beltSynergyAttrSetWithOrder(beltWeaponIds, liveWeapon.id)}
                      mirroredWeapon={inspectMirrorTarget}
                      evolutionLabTier={startSave.upgrades?.evolution_lab ?? 0}
                      defaultOpen
                    />
                  );
                })()}
                {showInspectGuardTip && (
                  <View style={st.inspectGuardTip} testID="hud-inspect-guard-tip">
                    <CraftIcon name="lightbulb" size={14} />
                    <Text style={st.inspectGuardTipText}>Tip: Hold any chip or tap ? on the Score bar to inspect mid-Match.</Text>
                  </View>
                )}
              </ScrollView>
              <Btn testID="inspect-close" label="Back to the fight" onPress={() => setInspect(null)} />
            </CorrugatedFrame>
          </PopIn>
        </View>
      </MotionModal>

      {/* Dev-only live fight tuning drawer */}
      {isDevBuild && !isReplayClean && (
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
        secondaryChallenge={dualGoals?.star2}
        save={startSave}
        knownEvolutions={knownEvolutions}
        showGuardTip={showInspectGuardTip}
        onClose={closeHudInspect}
      />
    </View>
    </AnchorsProvider>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  combatCanvas: { flex: 1, minHeight: 0 },
  rootWide: { flexDirection: 'row' },
  hudTopPinned: {
    position: 'relative',
    backgroundColor: '#FAF4E6',
    borderBottomWidth: 1.5,
    borderBottomColor: '#C8B08E',
    paddingTop: 4,
    paddingBottom: 4,
    zIndex: 256,
    ...PAPER_SHADOW.sm,
  },
  hud: { position: 'relative', backgroundColor: PAPER.cream, borderBottomWidth: 1.5, borderBottomColor: '#C2A67E', paddingHorizontal: 8, paddingTop: 3, paddingBottom: 4, gap: 3, zIndex: 20, ...PAPER_SHADOW.sm },
  hudPortrait: { backgroundColor: '#DFCCB0', paddingHorizontal: 0, paddingTop: 0, paddingBottom: 6, gap: 0, borderBottomWidth: 1.75, borderBottomColor: '#BDA078', ...PAPER_SHADOW.md },
  hudCompact: { paddingTop: 2.5, paddingBottom: 2.5, gap: 2 },
  hudWide: { borderBottomWidth: 0, borderRightWidth: 2, borderRightColor: PAPER.kraftRim, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12, gap: 8, justifyContent: 'flex-start', minHeight: 0, overflow: 'hidden' },
  hudWideShort: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 6, gap: 5 },
  hudPortraitBody: { flexGrow: 0, flexShrink: 0, overflow: 'visible' },
  hudWideScroll: { flex: 1, minHeight: 0 },
  hudBodyContent: { gap: 3 },
  hudBodyPortrait: { gap: 0 },
  hudBodyCompact: { gap: 2 },
  hudWideBodyContent: { gap: 7, flexGrow: 1 },
  hudShortLandscapeBodyContent: { gap: 4 },
  hudTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hudTopPortrait: { paddingHorizontal: 8, paddingBottom: 3 },
  foeInspectFull: { flex: 1, minWidth: 0, minHeight: 36, gap: 2, justifyContent: 'center' },
  foeNameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  foeNameGroup: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  foeNameTap: { flex: 1, minWidth: 0, minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 4 },
  hudTopRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  topClockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    minWidth: 42,
    height: 21,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: PAPER.cream,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: PAPER.kraftDark,
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  topClockText: { fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  topClockTextWarn: { color: PAPER.crimsonDark },
  bossTag: { fontWeight: '900', fontSize: 11, letterSpacing: 0.8, color: INK, backgroundColor: PAPER.gold, borderWidth: 1.2, borderColor: PAPER.goldEdge, borderRadius: 4, paddingHorizontal: 4.5, overflow: 'hidden' },
  collapsedChallengePill: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2, borderColor: PAPER.kraftDark, paddingHorizontal: 6, paddingVertical: 1, ...PAPER_SHADOW.sm },
  compactChallengePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 21,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: PAPER.cream,
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: PAPER.kraftDark,
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  compactChallengePillTall: {
    height: 29,
    borderRadius: 8,
    paddingHorizontal: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  compactChallengeVal: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  compactChallengeValMet: { color: PAPER.teal },
  statusPill: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '58%', backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.2, borderBottomWidth: 2, borderColor: PAPER.kraftDark, paddingHorizontal: 6, paddingVertical: 1 },
  statusPillText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  // The battle stage: a 3D papercraft-diorama shadowbox window (full-bleed horizontally on portrait!)
  stage: { borderRadius: 11, borderWidth: 2, borderBottomWidth: 3, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.corrugated, paddingHorizontal: 8, paddingTop: 3, paddingBottom: 7, overflow: 'visible', ...PAPER_SHADOW.sm },
  stageCompact: { borderRadius: 9, paddingHorizontal: 7, paddingTop: 2, paddingBottom: 6 },
  stageFullBleed: { borderRadius: 0, borderLeftWidth: 0, borderRightWidth: 0, borderTopWidth: 1.5, borderBottomWidth: 0, paddingHorizontal: 10, paddingBottom: 14 },
  stageClipFullBleed: { borderRadius: 0 },
  // Warm walnut-kraft wooden tabletop theater apron cradling overlapping stitched weapon tiles over ONE seamless corrugated lip (Ref 07)
  stageApron: {
    position: 'relative',
    zIndex: 25,
    backgroundColor: '#8E6A43',
    borderBottomWidth: 2.5,
    borderBottomColor: '#634628',
    paddingHorizontal: 10,
    paddingTop: 0,
    paddingBottom: 3,
    overflow: 'visible',
    ...PAPER_SHADOW.md,
  },
  stageApronBg: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  stageApronImgPin: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 92,
  },
  stageApronCorrugatedTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 10,
    overflow: 'hidden',
    borderTopWidth: 1.35,
    borderTopColor: 'rgba(64, 42, 22, 0.62)',
    borderBottomWidth: 1.6,
    borderBottomColor: 'rgba(44, 26, 12, 0.72)',
    zIndex: 1,
  },
  stageApronCorrugatedDepth: {
    position: 'absolute',
    top: 2,
    bottom: 1.5,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(54, 32, 14, 0.14)',
  },
  stageApronLipShadowDeep: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
    height: 6,
    backgroundColor: 'rgba(36, 20, 8, 0.34)',
  },
  stageApronLipShadow: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
    height: 15,
    backgroundColor: 'rgba(36, 20, 8, 0.18)',
  },
  stageApronCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 246, 224, 0.42)',
  },
  stageApronSeamLeft: {
    position: 'absolute',
    top: 10,
    bottom: 0,
    left: '24%',
    width: 1.2,
    backgroundColor: 'rgba(44, 28, 14, 0.24)',
  },
  stageApronSeamMid: {
    position: 'absolute',
    top: 10,
    bottom: 0,
    left: '58%',
    width: 1.2,
    backgroundColor: 'rgba(44, 28, 14, 0.18)',
  },
  stageApronSeamRight: {
    position: 'absolute',
    top: 10,
    bottom: 0,
    right: '18%',
    width: 1.2,
    backgroundColor: 'rgba(44, 28, 14, 0.24)',
  },
  stageApronStitchLine: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 1.5,
    height: 0,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(232, 206, 166, 0.36)',
  },
  portraitLowerBands: {
    position: 'relative',
    zIndex: 35,
    paddingHorizontal: 8,
    paddingTop: 5,
    gap: 4,
  },
  portraitLowerBandsCompact: {
    paddingTop: 3.5,
    gap: 3,
  },
  heroStageMeta: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-end', gap: 2.5, paddingBottom: 2, flexShrink: 1 },
  heroStageChips: { flexDirection: 'row', alignItems: 'center', gap: 3, flexWrap: 'nowrap' },
  stageMicroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2,
    borderColor: '#D2C0A4',
    backgroundColor: PAPER.stickerWhite,
    ...PAPER_SHADOW.sm,
  },
  // (the sky gradient, horizon silhouette, and ground are clipped cleanly to the stage's rounded corners)
  stageClip: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 10, overflow: 'hidden' },
  stageSpeechOverlay: { position: 'absolute', top: 14, left: 8, right: 8, zIndex: 20 },
  stageSpeechOverlayClearSun: { left: 96, right: 10 },
  compactBubbleOverlay: { position: 'absolute', top: 2, bottom: 2, zIndex: 25, justifyContent: 'center', alignItems: 'center' },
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
  foeStageWrapRoomy: { marginRight: 52 },
  bossShadowHalo: { position: 'absolute', bottom: -1, backgroundColor: 'rgba(18, 18, 18, 0.32)' },
  pauseBtn: { position: 'relative', width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  nb3FullImg: { width: '100%', height: '100%' },
  heartsPill: { flexDirection: 'row', alignItems: 'center', gap: 2.5, paddingHorizontal: 6.5, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2, borderColor: '#D4C2A6', backgroundColor: PAPER.stickerWhite, ...PAPER_SHADOW.sm },
  heartsPillCompact: { paddingHorizontal: 4.5, paddingVertical: 0.5 },
  heartsPillInline: { marginBottom: 3, marginLeft: 2 },
  heartsYouTag: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5, color: COLORS.tealSurface, marginRight: 2 },
  youTagPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.cream },
  youTagText: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.7, color: COLORS.tealSurface },
  heartsText: { fontWeight: '900', color: INK, fontSize: 11, fontVariant: ['tabular-nums'] },
  heartsTextCompact: { fontSize: 11 },
  foeName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, color: INK, flexShrink: 1 },
  wave: { fontWeight: '900', fontSize: 11, color: PAPER.inkMuted, letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
  hpTrack: { height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: '#2B2623', backgroundColor: '#F1E9E0', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  hpFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left center' },
  rivalPacePip: { position: 'absolute', top: 1, bottom: 1, width: 4, marginLeft: -2, borderRadius: 2, backgroundColor: COLORS.actionYellow, borderWidth: 1, borderColor: INK, zIndex: 4 },
  hpTrail: { backgroundColor: '#FFE9A8' },
  hpTextPill: { backgroundColor: 'rgba(255, 253, 247, 0.9)', paddingHorizontal: 6, borderRadius: 3 },
  hpText: { textAlign: 'center', fontWeight: '900', fontSize: 11, color: INK, fontVariant: ['tabular-nums'] },
  hpEndless: { fontSize: 15, lineHeight: 16, color: COLORS.canvasWhite },
  doneBtn: { backgroundColor: COLORS.actionYellow, borderWidth: 2, borderBottomWidth: 3, borderColor: INK, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 2 },
  doneText: { fontWeight: '900', fontSize: 11, letterSpacing: 1, color: INK },
  idleTrack: { height: 6, borderRadius: 3, backgroundColor: '#EEE', overflow: 'hidden', position: 'relative' },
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
  actionDockRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6 },
  actionDockOverlap: { marginTop: -15 },
  actionDockOverlapCompact: { marginTop: -7 },
  actionDockRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0, paddingBottom: 2 },
  coinChipQuiet: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6.5, paddingVertical: 2, borderRadius: 999, backgroundColor: PAPER.stickerWhite, borderWidth: 1.35, borderBottomWidth: 2, borderColor: '#C9B189', ...PAPER_SHADOW.sm },
  coinAnchorGhost: { width: 1, height: 1 },
  statusParryRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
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
  statWarn: { backgroundColor: '#FFE1DE', borderColor: COLORS.impactRed },
  statHeld: { backgroundColor: '#D4F4EE', borderColor: COLORS.logicTeal },
  shieldChip: { backgroundColor: PAPER.stickerWhite, borderColor: '#D2C0A4', borderBottomColor: '#AE9676' },
  shieldChipText: { color: INK },
  statText: { flexShrink: 1, fontWeight: '900', color: INK, fontSize: 11, fontVariant: ['tabular-nums'] },
  coinChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 24, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite },
  coinChipText: { flexShrink: 1, fontFamily: MONO_FONT, fontWeight: '900', color: INK, fontSize: 11, fontVariant: ['tabular-nums'] },
  sacrificeBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 30, paddingHorizontal: 7.5, paddingVertical: 2, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.8, borderColor: '#B55B54', borderBottomColor: '#8B352F', backgroundColor: '#FCE9E6', ...PAPER_SHADOW.sm },
  sacrificeBtnArmed: { backgroundColor: '#FAD4CE', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  sacrificeText: { flexShrink: 1, fontWeight: '900', color: '#991B1B', fontSize: 11, fontVariant: ['tabular-nums'] },
  synergyRow: { flexDirection: 'row', alignItems: 'center', gap: 3.5, flexWrap: 'wrap' },
  purityChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6.5, paddingVertical: 1.5 },
  purityChipHot: { backgroundColor: '#CCFBF1', borderColor: TONE.upside },
  purityChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  shadingOverrideChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: '#EDE9FE', borderRadius: 999, borderWidth: 1.5, borderColor: '#6D28D9', paddingHorizontal: 6.5, paddingVertical: 1.5 },
  shadingOverrideText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#4C1D95', fontVariant: ['tabular-nums'] },
  slotPowerHudChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: '#FEF3C7', borderRadius: 999, borderWidth: 1.5, borderColor: '#B45309', paddingHorizontal: 6.5, paddingVertical: 1.5 },
  slotPowerHudText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#78350F', fontVariant: ['tabular-nums'] },
  evoChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', backgroundColor: TONE.comboPale, borderRadius: 999, borderWidth: 1.5, borderColor: TONE.violet, paddingHorizontal: 6.5, paddingVertical: 1.5 },
  evoChipReady: { backgroundColor: COLORS.actionYellow, borderColor: INK },
  evoChipText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  frozen: { position: 'absolute', top: 10, alignSelf: 'center', zIndex: 60, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#DBEAFE', borderWidth: 2, borderColor: '#1D4ED8', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  frozenText: { fontWeight: '900', fontSize: 12, color: '#1D4ED8', letterSpacing: 1, fontVariant: ['tabular-nums'] },
  dualChallengeWrap: { gap: 2.5 },
  challenge: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 22, backgroundColor: COLORS.paperBeige, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2 },
  challengeMet: { backgroundColor: '#D4F4EE' },
  challengeStar: { color: '#E0A800', fontSize: 11, fontWeight: '900' },
  challengeText: { flex: 1, fontSize: 11, fontWeight: '700', color: INK, fontVariant: ['tabular-nums'] },
  practiceBanner: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F3EFE6', borderRadius: 6, borderWidth: 1, borderColor: '#C9C2B8', paddingHorizontal: 8, paddingVertical: 4 },
  practiceBannerText: { flex: 1, flexShrink: 1, fontSize: 11, lineHeight: 15, fontWeight: '700', color: INK },
  threatRail: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  threatRailStacked: { flexDirection: 'column', gap: 5 },
  threatRowSlot: { flexDirection: 'row', width: '100%' },
  wideConsole: { backgroundColor: PAPER.creamDeep, borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, padding: 10, gap: 10 },
  wideSongRow: { marginTop: 'auto', alignItems: 'flex-start', paddingTop: 4 },
  wideConsoleGrow: { flex: 1 },
  wideConsoleCompact: { flexShrink: 0, padding: 6, gap: 6 },
  wideConsoleBlock: { gap: 5 },
  wideConsoleEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  wideWeaponGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  wideWeaponRow: { width: '48.5%', flexDirection: 'column', gap: 4, backgroundColor: PAPER.cream, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, paddingHorizontal: 6, paddingVertical: 5, minHeight: 38, ...PAPER_SHADOW.sm },
  wideWeaponRowCompact: { paddingHorizontal: 5, paddingVertical: 3.5, minHeight: 30, gap: 2.5 },
  wideWeaponRowAlmost: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  wideWeaponRowEvolved: { backgroundColor: COLORS.actionYellow, borderColor: INK },
  wideWeaponRowCooldown: { backgroundColor: '#E5E7EB', borderColor: '#9CA3AF' },
  wideWeaponRowCountered: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  wideWeaponHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  wideWeaponName: { flex: 1, minWidth: 0, fontSize: 11, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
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
  // Sunlit cream-parchment board tabletop desk (`#EFE6D5`) contrasting cleanly below the warm kraft lower HUD tray (Ref 07)
  boardWrap: { flex: 1, minWidth: 0, minHeight: 0, paddingHorizontal: 4, paddingTop: 10, paddingBottom: 4, backgroundColor: 'transparent' },
  boardWrapWide: { padding: 12, alignItems: 'center', justifyContent: 'center' },
  boardWrapShortLandscape: { padding: 6 },
  boardWrapCompact: { justifyContent: 'flex-start', alignItems: 'center' },
  boardWrapCompactPortrait: { paddingHorizontal: 9 },
  boardInner: { flex: 1, width: '100%', minHeight: 0, position: 'relative' },
  boardInnerPortraitClip: { overflow: 'hidden' },
  tipDim: { position: 'absolute', left: 0, right: 0, zIndex: 299, backgroundColor: 'rgba(10,10,10,0.5)' },
  tipWrap: { position: 'absolute', left: 0, right: 0, zIndex: 300, alignItems: 'center', paddingHorizontal: 12 },
  tipArrow: { width: 18, height: 18, backgroundColor: COLORS.actionYellow, transform: [{ rotate: '45deg' }], marginBottom: -11, alignSelf: 'flex-start', marginLeft: 70 },
  tipCard: { position: 'relative', width: '100%', maxWidth: 460, backgroundColor: PAPER.navy, borderRadius: 16, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.goldDark, overflow: 'hidden', flexShrink: 1, ...PAPER_SHADOW.lg },
  tipStitch: { position: 'absolute', top: 5, right: 5, bottom: 5, left: 5, borderRadius: 11, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(242, 199, 68, 0.45)', zIndex: 1 },
  tipRule: { height: 4, backgroundColor: PAPER.gold },
  tipBody: { position: 'relative', zIndex: 2, padding: 16, gap: 12, flexShrink: 1 },
  tipScroll: { flexShrink: 1, minHeight: 0 },
  tipScrollContent: { gap: 10 },
  tipHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tipIcon: { width: 42, height: 42, borderRadius: 10, backgroundColor: PAPER.gold, borderWidth: 1.5, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center' },
  tipEyebrow: { color: PAPER.gold, fontWeight: '800', letterSpacing: 2, fontSize: 11, textTransform: 'uppercase' },
  tipTitle: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontWeight: '900', fontSize: 20 },
  tipText: { color: '#E8DFD2', fontSize: 15.5, lineHeight: 22.5 },
  tipBtn: { backgroundColor: PAPER.gold, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: PAPER.goldEdge, paddingVertical: 12, alignItems: 'center' },
  tipBtnText: { fontFamily: DISPLAY_FONT, color: INK, fontWeight: '900', letterSpacing: 1.4, textTransform: 'uppercase' },
  overlay: { flex: 1, backgroundColor: 'rgba(34, 24, 16, 0.62)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  panelWrap: { width: '100%', maxWidth: 424, flexShrink: 1 },
  frameOuter: { width: '100%' },
  modalTargetWrap: { width: '100%', maxWidth: 420, maxHeight: '92%', flexShrink: 1 },
  panel: { width: '100%', padding: 16, gap: 10, overflow: 'hidden' },
  pauseTitleWrap: { alignSelf: 'center', zIndex: 2 },
  panelScroll: { flexShrink: 1, minHeight: 0, zIndex: 2 },
  panelScrollContent: { gap: 10 },
  panelTitle: { fontFamily: DISPLAY_FONT, fontSize: 24, fontWeight: '900', color: INK, textAlign: 'center' },
  panelSub: { fontSize: 14, color: PAPER.inkMuted, textAlign: 'center', fontWeight: '700', zIndex: 2 },
  panelHint: { fontSize: 12, color: PAPER.inkMuted, opacity: 0.8, textAlign: 'center' },
  pauseStatsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pauseStatPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.creamDeep, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.kraftDark, paddingHorizontal: 9, paddingVertical: 3 },
  pauseStatText: { fontSize: 12, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  inspectGuardTip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FAF0CA', borderRadius: 8, borderWidth: 1.5, borderColor: PAPER.goldDark, paddingHorizontal: 10, paddingVertical: 6 },
  inspectGuardTipText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#7D4E10' },
  gearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  gearChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, maxWidth: 170, minHeight: 32 },
  gearText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  pickCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2.5, borderBottomWidth: 4, borderRadius: 10, padding: 10, backgroundColor: COLORS.canvasWhite },
  pickIcon: { width: 46, height: 46, borderRadius: 8, borderWidth: 1.5, borderColor: INK, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paperBeige },
  pickName: { fontWeight: '900', color: INK, fontSize: 15 },
  pickRarity: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  pickDesc: { fontSize: 13, color: INK, opacity: 0.85 },
  movesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 28,
    paddingLeft: 4,
    paddingRight: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: '#FEF3C7',
    flexShrink: 0,
  },
  movesBadgeCompact: {
    gap: 4,
    minHeight: 20,
    paddingLeft: 2,
    paddingRight: 6,
    paddingVertical: 1,
    borderWidth: 1.5,
    borderBottomWidth: 1.5,
  },
  movesBadgeLow: {
    backgroundColor: '#FFEDD5',
    borderColor: '#C2410C',
  },
  movesBadgeCritical: {
    backgroundColor: '#DC2626',
    borderColor: '#7F1D1D',
  },
  movesCountPill: {
    minWidth: 22,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  movesCountPillCompact: {
    minWidth: 18,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  movesCountPillLow: {
    backgroundColor: '#EA580C',
  },
  movesCountPillCritical: {
    backgroundColor: COLORS.canvasWhite,
  },
  movesCountText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.actionYellow,
    fontVariant: ['tabular-nums'],
  },
  movesCountTextLow: {
    color: COLORS.canvasWhite,
  },
  movesCountTextCritical: {
    color: '#B91C1C',
  },
  movesLabelText: {
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: INK,
  },
  movesLabelTextLow: {
    color: '#9A3412',
  },
  movesLabelTextCritical: {
    color: COLORS.canvasWhite,
  },
  mismatchPanel: {
    gap: 10,
    padding: 16,
  },
  mismatchHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  mismatchTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#991B1B',
  },
  mismatchCardsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    height: 104,
  },
  mismatchCardBox: {
    width: 78,
    height: 100,
  },
  mismatchFallbackCard: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  mismatchFallbackText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  mismatchExplain: {
    fontSize: 14.5,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
    lineHeight: 20,
  },
  mismatchRule: {
    fontSize: 12,
    fontWeight: '700',
    color: '#57534E',
    textAlign: 'center',
    lineHeight: 17,
  },
  replayBadgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  replayBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 1.5,
    borderColor: INK,
    flexShrink: 1,
  },
  replayBadgePillClincher: {
    backgroundColor: INK,
  },
  replayBadgeText: {
    flexShrink: 1,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: INK,
  },
  replayBadgeTextClincher: {
    color: COLORS.actionYellow,
  },
  replayDmgPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: '#15803D',
    borderWidth: 1.5,
    borderColor: '#0F5132',
    flexShrink: 0,
  },
  replayDmgText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  coopMovesBanner: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    maxWidth: '92%',
    zIndex: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.cream,
    borderWidth: 2,
    borderColor: PAPER.teal,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
    ...PAPER_SHADOW.md,
  },
  coopMovesBannerText: {
    fontWeight: '900',
    color: PAPER.tealDark,
    flexShrink: 1,
  },
});

export default AdventureRun;
