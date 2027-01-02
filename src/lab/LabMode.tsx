/**
 * Summit Peak (`src/lab/LabMode.tsx`) — the whole game, alone or with up to 8 players.
 *
 * What it puts together:
 *  - 15 Playable TrioEvo Heroes (1:1 roster: 1 signature passive + 2 starter weapons)
 *  - 19 Live Run Attributes with Progressive Disclosure (incl. 2×/3× Crits & Vitality/Overheal!)
 *  - Shared fight UI: `StageBackdrop`, `StageAtmosphereOverlay`, `HpBar`,
 *    `WeaponArtIcon`, `KillCamOverlay`, `DefeatFreezeOverlay`, `BattleDamageStory`, `DopamineCanvas`
 *  - Up to 8 friends via `useCoopLab`: the team (`LabTeamScreen`), everybody in the fight's stage (`CoopTeamRow`),
 *    who is who (`CoopTeamPage`), out of hearts (`CoopCageOverlay`), the wait after the Shop (`LabTeamWait`)
 *  - Single wide PostHog `fight_ended` event (`mode: 'lab'`) + `RoundFunPrompt` enjoyment ratings
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { PaperTextureLayer } from '@/components/papercraft';
import BattleDamageStory from '@/components/damageStory/BattleDamageStory';
import { CoopTeamPage } from '@/coop/components/CoopTeamPage';
import { CoopTeamRow } from '@/coop/components/CoopTeamRow';
import { CoopCageOverlay } from '@/coop/components/CoopCageOverlay';
import DefeatFreezeOverlay, { type FatalSourceInfo } from '@/fx/DefeatFreezeOverlay';
import { AnchorsProvider, useAnchors } from '@/fx/anchors';
import { fxMs, setBulletTime } from '@/fx/clock';
import { ALLY_VOLLEY_MAX_FLIGHT_MS, buildCoopAllyStagePayload } from '@/fx/coopAllyVolley';
import { CoopAllyVolleyOverlay } from '@/fx/CoopAllyVolleyOverlay';
import { DopamineCanvas } from '@/fx/dopamineMax/DopamineCanvas';
import type { DopamineBurstPayload } from '@/fx/dopamineMax/types';
import KillCamOverlay, {
  SLOWMO_BOSS_EXTRA_HOLD_MS, SLOWMO_REDUCED_TOTAL_MS, SLOWMO_RELEASE_MS, SLOWMO_SETTLE_PAD_MS, type KnockoutBlow,
} from '@/fx/KillCamOverlay';
import { Stamp, Starburst } from '@/fx/visuals';
import type { BiomeId } from '@/utils/biomes';
import type { CoopAllyStatus } from '@/coop/types';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { band, sfx, type FightMood } from '@/audio';
import { NO_ALERTS } from '@/audio/director';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useAppActive } from '@/hooks/useAppActive';
import { subscribeAppActive } from '@/utils/appLifecycle';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CoopDamageComparisonCard } from '@/coop/components/CoopDamageComparisonCard';
import { SpotlightStorage, useSpotlightOptional, useSpotlightTarget, type TargetRect } from '@/spotlight';
import { measureViewWindowRect } from '@/spotlight/SpotlightContext';
import {
  FightEffectsStorage,
  ScreenShakeStorage,
  useFastChains,
  useFinisherBannerDelayMs,
  useFinisherNormalLeadMs,
  useFinisherSlowMoEaseMs,
  useFinisherSlowMoHoldMs,
} from '@/utils/fxSettingsStorage';
import { triggerHaptic } from '@/utils/haptics';
import type { Rect } from '@/fx/types';
import { BIG_NUMBER, CHEST_FLY, EASE, MS, exitMs } from '@/utils/motion';
import { LazySettingsSheet } from '@/utils/lazyRegistry';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { registerInterval } from '@/utils/perfWatchdog';
import {
  flushCrazyGamesDataSync,
  isCrazyGamesBuild,
  isCrazyGamesChatDisabled,
  requestMidgameAd,
  requestRewardedAd,
  setGameplayActive,
  subscribeCrazyGamesChatDisabled,
  triggerHappytime,
} from '@/platform/crazygames';
import type { AttributeName, Card, CharacterName } from '@/types';
import {
  commitLabFight,
  getLastLabFightId,
  rateLabFight,
  stageLabFight,
  syncStagedLabPostShop,
} from './analytics';
import { canAutoBuyNow } from './autoBuy';
import { LAB_WEAPON_MAP } from './catalog';
import { buildLabClimbDamageStory } from './damageStory';
import { labDifficulty, labDifficultyFromWire, labEnemyFor } from './difficulty';
import { labSourceCopy } from './LabBullets';
import * as engineMod from './engine';
import {
  addFloorToStats,
  advanceAfterLabFloorWin,
  applyCoopLabBossHp,
  applyCoopLabGift,
  applyLabMistake,
  buyLabShopOffer,
  canUseHintWithDare,
  claimLabTreasureChoice,
  computeLabLiveStats,
  continueLabEndless,
  createLabRunForFighter,
  createLabTreasurePreview,
  enterLabShop,
  evolveLabWeaponBranch,
  findValidLabSets,
  getLabWeaponEvoBranch,
  getLabWeaponLevel,
  hasLabWeapon,
  isLabCardMarked,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  LAB_VOICE_MAP,
  pickLabHintSet,
  prepareRetryLabFloorRun,
  PURE_OPTICS_BLOCKED_WEAPONS,
  reorderLabWeapon,
  rerollLabShop,
  resolveLabMatch,
  skipLabTreasureChest,
  startLabFloor,
  tickLabFightEnemy,
  toggleLabShopLock,
  unevolvedOwnedWeaponIds,
  type LabFightRuntimeState,
  type LabRunRuntimeState,
  type ResolveLabMatchResult,
} from './engine';
import {
  createLabFightRecorder,
  finalizeLabRecording,
  recordLabAction,
  type LabFightRecorder,
  type LabReplayStartOpts,
} from './replay';
import { LabBoard } from './LabBoard';
import { LabBuildDrawer, type LabDrawerTab } from './LabBuildDrawer';
import { LabChestFlight } from './LabChestFlight';
import { LabPlaceArt } from './LabPlace';
import { buildLabStepVfxBundle, type LabImpactStampSpec } from './labDopamine';
import {
  computeAdaptiveChainSchedule,
  shouldPlayChainStepAudio,
} from './LabChainOverlay';
import { LabEvoModal } from './LabEvoModal';
import type { CrewClimber } from './crewStory';
import { LabEndScreen } from './LabEndScreen';
import { bigHeat, type BigHeat, type BigNumberState } from './bigNumber';
import { LAB_CHEST_BADGE, comboAt } from './combo';
import { stepCues } from './stepSound';
import { atLv, WEAPON_UPGRADES } from './weaponUpgrades';
import { dealtBy } from './credit';
import { landsOf, tellChain } from './story';
import { LabBigNumber } from './LabBigNumber';
import { LabFightHud, type LabInspect } from './LabFightHud';
import { answerDemoQuiz, demoAnswer, demoLesson, demoMistake, nextDemoQuestion, playDemoSet, startDemo, turnDemoPage, type DemoState } from './demo';
import { DEMO_TICKS_MS, LabDemoCoach } from './LabDemoCoach';
import { LabDemoRule, LabSetLesson } from './LabSetLesson';
import { LAB_FIRST_HERO } from './signatures';
import { LabSetQuiz } from './LabSetQuiz';
import { livePick } from './livePick';
import { LabPausePage } from './LabPausePage';
import { explainHero, useItemExplain } from './LabItemExplain';
import { LabMissSheet } from './LabMissSheet';
import { missOf, MissSheetStorage, type LabMiss } from './missSheet';
import { foeHasSomethingToSay, LabFoeIntro } from './LabFoeIntro';
import { LabWinScreen } from './LabWinScreen';
import { LabDifficultyScreen } from './LabDifficultyScreen';
import { LabAsk, type LabQuestion } from './LabAsk';
import { LabTeamScreen, nameFriends } from './LabTeamScreen';
import { LabTeamNews, LabTeamWait } from './LabTeamWait';
import { LabSetupScreen } from './LabSetupScreen';
import { LabShopView } from './LabShopView';
import { LabTreasureChestModal } from './LabTreasureChestModal';
import { countClimb, countPractice, forgetLessons, getSummitOnboardingStage, isPracticing, loadSummitProgress, markDemoDone, markTaught, rememberPick, subscribeSummitProgressChange, traitsToTeach, winSummit } from './progress';
import type { SetTrait } from './setCheck';
import { clearLabRun, loadLabRun, saveLabRun, subscribeLabRunChange } from './runSave';
import {
  clampCoopBossPhaseDamage,
  computeCoopFloorBossHp,
  computeCoopPersonalDmgShare,
  computeCoopRequiredTraits,
  scaleCoopPartyTimeDelta,
  useCoopLab,
} from './useCoopLab';
import type { ChainStep, LabDifficultyId, LabEnemyAbilityId, LabFightState, LabRequiredTrait, LabRunState } from './types';

const resolveStageBiomeId = (biome: LabFightState['enemy']['biome']): BiomeId =>
  biome === 'meadow' || biome === 'woods' || biome === 'canyon' || biome === 'peaks' || biome === 'summit'
    ? biome
    : 'summit';

type CoopWireWardrobe = Partial<Record<'hat' | 'eyewear' | 'neck' | 'outfit' | 'cape' | 'prop', string>>;
const toWireWardrobe = (
  w?: {
    hat?: string | null;
    eyewear?: string | null;
    neck?: string | null;
    outfit?: string | null;
    cape?: string | null;
    prop?: string | null;
  } | null
): CoopWireWardrobe | null => {
  if (!w) return null;
  const out: CoopWireWardrobe = {};
  if (w.hat) out.hat = w.hat;
  if (w.eyewear) out.eyewear = w.eyewear;
  if (w.neck) out.neck = w.neck;
  if (w.outfit) out.outfit = w.outfit;
  if (w.cape) out.cape = w.cape;
  if (w.prop) out.prop = w.prop;
  return Object.keys(out).length > 0 ? out : null;
};


// ─── Audio Mood & Harmonic Ascending Cascade Helpers ─────────────────────────

/** Relaxed keeps its clock quiet until the very end: no ticking, no red. */
const CALM_CLOCK_SECS = 10;
const hasCalmClock = (run: LabRunState): boolean => labDifficulty(run.difficulty).gentleFoes;

const buildLabFightMood = (run: LabRunState, fight: LabFightState, hp: number): FightMood => {
  const secs = Math.ceil(fight.timeLeftMs / 1000);
  const hpFrac = Math.max(0, Math.min(1, hp / Math.max(1, fight.foeMaxHp)));
  return {
    arrangement: fight.enemy.biome,
    boss: fight.enemy.isBoss,
    status: fight.status === 'playing' ? 'playing' : fight.status,
    paused: false,
    hearts: run.hearts,
    maxHearts: run.maxHearts,
    timeLeft: hasCalmClock(run) && secs > CALM_CLOCK_SECS ? null : secs,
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
  opts: { streak: number; isRainbow: boolean; fighter: CharacterName; pitchStep?: number }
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
      // Every reason takes the number a step up the ladder. A price does not.
      if (stepIdx > 0 && !step.bad) {
        const ladderStep = Math.min(12, Math.max(1, opts.pitchStep ?? stepIdx + 1));
        band.cue('multStep', { slot: 0, amount: ladderStep });
      }
      const slots = step.affectedSlots.slice(0, 6);
      for (const { cue, amount, pops } of stepCues(step, stepIdx === totalSteps - 1)) {
        band.cue(cue, { ...(amount === undefined ? {} : { amount }), ...(pops ? { popDelaysMs: slots.map((_, i) => i * 22), popSlots: slots } : {}) });
      }

      if (stepIdx === totalSteps - 1 && totalSteps >= 4) {
        // Heard when the number lands on the board, not when it is thrown up.
        band.cue('multSlam', { amount: Math.min(3, Math.floor(totalSteps / 3)), afterMs: BIG_NUMBER.liftMs + BIG_NUMBER.dropMs });
      }
    }
  } catch { /* audio optional in headless/test */ }
};

/** Periodic mid-fight autosave cadence during active countdown ticks (ms). */
const MID_FIGHT_AUTOSAVE_MS = 2000;

/** The first Sets of a climb are all "the best yet": the word waits until it means something. */
const SETS_BEFORE_BEST = 4;

// ─── Main Summit Peak Component ──────────────────────────────────────────────

export interface LabModeProps {
  onExit: () => void;
  initialCoopCode?: string;
  initialCoopServer?: string;
  initialFighter?: CharacterName;
  /** Dev/Studio-only helpers (used exclusively by `/dev/lab` & motion-loop verification). */
  devAutoStart?: boolean;
  devSeed?: number;
  devForceHiddenChestSlot?: number;
  devOpenChestNow?: boolean;
  /** Go on with the climb saved on this device, at the start of its floor or in its shop. */
  resume?: boolean;
  /** Open on the party tab. */
  party?: boolean;
  /** From CrazyGames `SDK.game.isInstantMultiplayer`: auto-open a joinable room. */
  instantMultiplayer?: boolean;
  /** A new player's first minutes: the guided fight, and then the hero pick. */
  demo?: boolean;
  /** Dev pages teach nobody, unless asked to. */
  devLearn?: boolean;
  /** Dev only (`/dev/lab`): start from this exact moment of a climb. */
  devBoot?: { run: LabRunState; fight: LabFightState | null; demo?: DemoState; crew?: CrewClimber[]; screen?: 'win' | 'foe' };
}

/** Somebody who is stuck is pointed at the light bulb. The board never shows an answer nobody asked for. */
const STUCK_MS = 25000;
/** What a fight has above its board on a phone, more or less: how high the cards are depends on it. */
const FIGHT_TOP_ABOUT = 170;
/**
 * A card grows with the room, but never so wide that its symbols swim in it. Low cards may be wider: three symbols side
 * by side need it.
 */
const boardWidthFor = (rows: number, h: number, room: number): number => {
  const cardH = h / rows;
  return Math.round(Math.min(room, Math.max(300, cardH * (rows <= 2 ? 1 : cardH < 120 ? 1.7 : 1.25) * LAB_GRID_COLS)));
};
/** How long the word about the hint stays for somebody who knows the game. */
const STUCK_SAYS_MS = 5000;
/** Two misses in one fight bring the Match check back for that fight. */
const MISSES_FOR_HELP = 2;
const COLOR_AND_SHAPE: readonly AttributeName[] = ['color', 'shape'];

const tellChainSafe = (steps: readonly ChainStep[], run?: LabRunState): ChainStep[] =>
  (tellChain as (s: readonly ChainStep[], r?: LabRunState) => ChainStep[])(steps, run);

const comboAtSafe = (steps: readonly ChainStep[], idx: number, run?: LabRunState): ReturnType<typeof comboAt> =>
  (comboAt as (s: readonly ChainStep[], i: number, r?: LabRunState) => ReturnType<typeof comboAt>)(steps, idx, run);

const weaponStepNameSafe = (run: LabRunState, wid: string): string => {
  const fn = (engineMod as { weaponStepName?: (r: LabRunState, id: string) => string }).weaponStepName;
  if (typeof fn === 'function') return fn(run, wid);
  const w = LAB_WEAPON_MAP.get(wid);
  if (!w) return wid;
  const branch = run.evolvedBranches?.[wid] ?? (run.evolvedWeapons.includes(wid) ? 'A' : undefined);
  return branch === 'B' ? w.evolutionB.name : branch === 'A' ? w.evolutionA.name : w.name;
};
/** Every trait that will count on a floor, also after the foe changes them. */
const floorTraits = (
  floor: number,
  difficulty?: LabDifficultyId,
  traitPlan?: LabRunState['floorTraitPlan']
): AttributeName[] => {
  const foe = labEnemyFor(floor, difficulty, traitPlan ? { traitPlan } : undefined);
  return [...new Set([...foe.startTraits, ...(foe.shiftTraits ?? [])])];
};

/** How long the demo waits before it lights one, two and three cards of an answer. */
const DEMO_HELP_MS = [7000, 11000, 15000] as const;
/** Time to read the last word of a lesson before its new board is dealt. The end of the quiz says the rule once more. */
const DEMO_TURN_MS = 1700, DEMO_PRIZE_MS = 3600;

/** What a new climb is made with: the difficulty, and the signature items you have won. */
const climbRules = (difficulty: LabDifficultyId, extraRequiredTraits?: readonly LabRequiredTrait[]) => {
  const progress = loadSummitProgress();
  return {
    difficulty,
    unlockedItems: progress.items,
    isFirstRun: progress.climbs === 0,
    ...(extraRequiredTraits && extraRequiredTraits.length > 0 ? { extraRequiredTraits } : null),
  };
};

/** Consistent Co-Op alien picker matching `createLabRunForFighter` (`usedSlugs` accumulated across F1..targetFloor-1). */
const pickCoopEnemyForFloor = (targetFloor: number, difficulty: LabDifficultyId, seed: number) => {
  const usedSlugs = new Set<string>();
  for (let f = 1; f < targetFloor && f <= 5; f++) {
    usedSlugs.add(labEnemyFor(f, difficulty, { seed, usedSlugs }).enemy.alienSlug);
  }
  return labEnemyFor(targetFloor, difficulty, { seed, usedSlugs });
};

/** Enters Shop with Plump Pig shop interest + Pending Chest handling via exported `enterLabShop`. */
const enterCoopShop = (run: LabRunState): LabRunState => enterLabShop(run);

/** What a foe does that hurts (or that a Shield stops), and what else is worth a word. */
const FOE_HURTS: ReadonlySet<string> = new Set(['stall_strike', 'bomb_explode', 'brain_zap', 'spike_hit']);
const FOE_NEWS: ReadonlySet<string> = new Set(['board_shrink', 'frost_lock', 'frost_thaw', 'bomb_plant', 'boss_stagger', 'chrono_shift', 'clock_thief', 'squad_member_ko']);

export const LabMode: React.FC<LabModeProps> = ({
  onExit,
  initialCoopCode,
  initialCoopServer,
  initialFighter,
  devAutoStart,
  devSeed,
  devForceHiddenChestSlot,
  devOpenChestNow,
  devLearn = false,
  devBoot,
  resume,
  party = false,
  instantMultiplayer = false,
  demo: opensDemo = false,
}) => {
  const insets = usePWASafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const { width: windowW, height: windowH } = useWindowDimensions();
  const spotlight = useSpotlightOptional();
  const stageOriginRef = useRef<View | null>(null);

  const [setupMode, setSetupMode] = useState<'solo' | 'coop'>(() => (initialCoopCode || party ? 'coop' : 'solo'));
  /** A climb opened by a dev page is a look at one moment: it must never replace the player's own. */
  const keepsRef = useRef(!devBoot && !devAutoStart && !opensDemo);
  const teaches = useCallback(() => (keepsRef.current || devLearn) && !SpotlightStorage.isDisabled(), [devLearn]);
  /** A trait that counts for the first time is shown before the button that leads to it does anything. */
  const [lesson, setLesson] = useState<{ fresh: SetTrait[]; all: readonly AttributeName[]; floor: number; go: () => void } | null>(null);
  const withLesson = useCallback((traits: readonly AttributeName[], floor: number, go: () => void, known: readonly AttributeName[] = []) => {
    const fresh = teaches() ? traitsToTeach(traits).filter(t => !known.includes(t)) : [];
    if (!fresh.length) { go(); return; }
    sfx('click');
    setLesson({ fresh, all: traits, floor, go });
  }, [teaches]);
  /** Lessons a guest closed without reading them. */
  const skippedLessonRef = useRef<SetTrait[]>([]);
  const launchedFightIdRef = useRef<string | null>(null);
  const devBootState = useMemo((): { run: LabRunState; fight: LabFightState | null; demo?: DemoState } | null => {
    if (devBoot) return devBoot;
    if (opensDemo) return startDemo();
    if (resume && !initialCoopCode) return loadLabRun();
    if (!devAutoStart) return null;
    const seed = devSeed ?? 4242;
    const fresh = createLabRunForFighter(initialFighter ?? 'Orange Tabby', seed);
    const { run: rawRun, fight: rawFight } = startLabFloor(fresh, {
      forceHiddenChestSlot: devForceHiddenChestSlot,
    });
    if (!devOpenChestNow) return { run: rawRun, fight: rawFight };
    const found = { ...rawRun, pendingTreasure: createLabTreasurePreview(rawRun, rawFight.floor, devForceHiddenChestSlot ?? 4) };
    return { run: advanceAfterLabFloorWin(found, { ...rawFight, foeHp: 0, status: 'won' }), fight: null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [selectedFighter, setSelectedFighter] = useState<CharacterName>(() => {
    if (devBootState?.run.fighter) return devBootState.run.fighter;
    const p = loadSummitProgress();
    return initialFighter ?? (p.lastHero && p.heroes.includes(p.lastHero) ? p.lastHero : LAB_FIRST_HERO);
  });
  const selectedFighterRef = useRef<CharacterName>(selectedFighter);
  selectedFighterRef.current = selectedFighter;
  const [difficulty, setDifficulty] = useState<LabDifficultyId>(
    () => devBootState?.run.difficulty ?? loadSummitProgress().lastDifficulty
  );
  /** The hero is picked: how hard is the next screen. */
  const [pickingDifficulty, setPickingDifficulty] = useState(false);
  /** The next foe: on the way to the fight, or a look at it from the Shop. */
  const [foeScreen, setFoeScreen] = useState<'next' | 'peek' | null>(devBoot?.screen === 'foe' ? 'next' : null);
  /** The floor whose foe has been seen: nobody is shown the same one twice. */
  const metFoeRef = useRef('');
  const difficultyRef = useRef(difficulty);
  difficultyRef.current = difficulty;

  const [run, setRun] = useState<LabRunState | null>(() => devBootState?.run ?? null);
  const [fight, setFight] = useState<LabFightState | null>(() => devBootState?.fight ?? null);
  /** Set true ONLY when the player explicitly clears/finishes a solo climb so unmount never resurrects it. */
  const clearedRunRef = useRef(false);
  /** Pre-computed post-win state held while a killing-blow chain finishes playing into KillCam. */
  const pendingWinRunRef = useRef<{ chainId: number; nextRun: LabRunState } | null>(null);
  /** Last fight elapsedMs persisted during active ticking (throttles timer autosaves to `MID_FIGHT_AUTOSAVE_MS`). */
  const lastFightSaveElapsedMsRef = useRef<number>(devBootState?.fight?.elapsedMs ?? 0);
  // Preserves dev showcase seeded bomb fuses (e.g. /dev/lab?view=fight&states=true) even when previewed on Standard difficulty.
  const initialDevBombsRef = useRef(
    (devBoot?.fight as LabFightRuntimeState | null | undefined)?.enemyRuntime?.activeBombs ?? []
  );
  const [demo, setDemo] = useState<DemoState | null>(() => devBootState?.demo ?? null);
  const demoRef = useRef(demo);
  demoRef.current = demo;
  /** When the demo's last Set was made. */
  const demoSetAtRef = useRef(0);
  /** The hero pick right after the demo says so. */
  const [welcome, setWelcome] = useState(false);
  /** Chains at double speed: picked on the pause page, and kept. */
  const fastMode = useFastChains();
  /** The break, or with friends the menu (`LabPausePage`). */
  const [paused, setPaused] = useState(false);
  /** Settings, over the pause page. Not loaded before somebody asks for it. */
  const [settings, setSettings] = useState<'never' | 'open' | 'closed'>('never');
  const [coopToast, setCoopToast] = useState<string | null>(null);
  /** Who is on the team, and the question before you leave it. */
  const [teamOpen, setTeamOpen] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState<LabQuestion | null>(null);
  const [manualEvoOpen, setManualEvoOpen] = useState(false);
  const [dismissedFreeEvoFloor, setDismissedFreeEvoFloor] = useState<number | null>(null);
  const [adBusy, setAdBusy] = useState(false);
  const adBusyRef = useRef(false);
  const rewardedRetryUsedRef = useRef(false);
  const [rewardedRetryUsedRunId, setRewardedRetryUsedRunId] = useState<string | null>(null);
  const [rewardedAdNotice, setRewardedAdNotice] = useState<string | null>(null);
  const [chatDisabled, setChatDisabled] = useState<boolean>(() => isCrazyGamesChatDisabled());
  useEffect(() => {
    setChatDisabled(isCrazyGamesChatDisabled());
    return subscribeCrazyGamesChatDisabled(setChatDisabled);
  }, []);
  const [defeatFreeze, setDefeatFreeze] = useState<{
    fatal: FatalSourceInfo;
    nextRun: LabRunState;
    nextFight: LabFightState;
  } | null>(null);
  const defeatFreezeRef = useRef(defeatFreeze);
  defeatFreezeRef.current = defeatFreeze;
  const [chainIdx, setChainIdx] = useState(-1);
  const [chainPlaying, setChainPlaying] = useState(false);
  const [activeStepStrideMs, setActiveStepStrideMs] = useState<number | undefined>(undefined);
  const chainPlayingRef = useRef(chainPlaying);
  chainPlayingRef.current = chainPlaying;
  const [displayHp, setDisplayHp] = useState(() => devBootState?.fight?.foeHp ?? 0);
  const [displaySquadIdx, setDisplaySquadIdx] = useState(() => devBootState?.fight?.squadIndex ?? 0);
  const [koVisualIdx, setKoVisualIdx] = useState<number | null>(null);
  /** The Set's total in the middle of the board, while a chain plays and a moment after. */
  const [bigNumber, setBigNumber] = useState<BigNumberState | null>(null);
  const [manualHintIds, setManualHintIds] = useState<string[]>(() => devBootState?.fight?.activeHintCardIds ?? []);
  /** Tracks card IDs explicitly revealed by pressing the Hint button so submitting them applies 1-tier Hint step-down. */
  const hintedCardIdsRef = useRef<string[]>(devBootState?.fight?.activeHintCardIds ?? []);
  /** Pure-data deterministic fight recorder (ref-only: zero extra renders on hot paths). */
  const recorderRef = useRef<LabFightRecorder | null>(
    devBootState?.run && devBootState?.fight && !devBootState.demo
      ? createLabFightRecorder(devBootState.run, devBootState.fight)
      : null
  );
  const startFloorRecorder = useCallback((preStartRun: LabRunState, startOpts?: LabReplayStartOpts) => {
    recorderRef.current = createLabFightRecorder(preStartRun, startOpts);
  }, []);
  const startFightRecorder = useCallback((r: LabRunState, f: LabFightState) => {
    recorderRef.current = createLabFightRecorder(r, f);
  }, []);
  const takeFinalizedRecording = useCallback((r: LabRunState, f: LabFightState) => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (!rec) return null;
    try {
      return finalizeLabRecording(rec, r, f);
    } catch {
      return null;
    }
  }, []);
  const [hitNonce, setHitNonce] = useState(0);
  const [lastHitDmg, setLastHitDmg] = useState<number | null>(null);
  const [shieldNotice, setShieldNotice] = useState(false);
  const [lastFightId, setLastFightId] = useState<string | null>(null);
  const [funRating, setFunRating] = useState<FunRating | null>(null);
  const [funTags, setFunTags] = useState<FunTag[]>([]);
  const [drawerTab, setDrawerTab] = useState<LabDrawerTab | null>(null);
  /** A wrong pick that is being explained (`LabMissSheet`). Alone, the clock stands still from the moment it happens. */
  const [miss, setMiss] = useState<LabMiss | null>(null);
  /** The pick that took the last heart: it is explained over the end of the climb, after the slow motion. */
  const fatalMissRef = useRef<LabMiss | null>(null);
  const [hudInspect, setHudInspect] = useState<LabInspect | null>(null);

  // Real Main-Game Clair-Obscur Slow-Mo KO Finisher (`KillCamOverlay` + `setBulletTime`!)
  interface LabKillCamState {
    blow: KnockoutBlow;
    isBoss: boolean;
    isElite: boolean;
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
  /** From the blow until "YOU WIN!" needs the middle of the board. */
  const winWordsAtMs = finisherNormalLeadMs + (finisherBannerDelayMs >= 0 ? Math.min(finisherBannerDelayMs, finisherHoldMs) : finisherHoldMs) - exitMs(MS.quick);

  // Real TrioEvo Main-Game "Dopamine Max" Anchors + Full-Screen Particle Stage!
  const anchors = useAnchors();
  const setFightRootRef = useCallback(
    (node: View | null) => {
      stageOriginRef.current = node;
      anchors.rootRef(node);
    },
    [anchors]
  );
  const slotRef = useCallback((index: number) => anchors.ref(`slot:${index}`), [anchors]);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [dopamineBursts, setDopamineBursts] = useState<DopamineBurstPayload[]>([]);
  const [impactStamps, setImpactStamps] = useState<LabImpactStampSpec[]>([]);
  const [traitShiftNotice, setTraitShiftNotice] = useState<string | null>(null);
  /** New traits on the same Set that hurt: first why the heart went, then the traits. */
  const nextNoticeRef = useRef<string | null>(null);
  // Each word goes away by itself. Their timers used to be the chain's, which stops them all when it ends: the word stayed.
  useEffect(() => {
    if (!traitShiftNotice) { nextNoticeRef.current = null; return; }
    const t = setTimeout(() => { setTraitShiftNotice(nextNoticeRef.current); nextNoticeRef.current = null; }, nextNoticeRef.current ? 2000 : 2600);
    return () => clearTimeout(t);
  }, [traitShiftNotice]);
  useEffect(() => {
    if (!shieldNotice) return;
    const t = setTimeout(() => setShieldNotice(false), 1400);
    return () => clearTimeout(t);
  }, [shieldNotice]);
  const chainNonceRef = useRef(0);
  /** A chest on its way from its card to your hero: `from` and `to` are known once it sets off. */
  const [chestTrip, setChestTrip] = useState<{ from: Rect; to: Rect } | 'soon' | null>(null);
  const [chestNotice, setChestNotice] = useState(false);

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
      return bundle.shakeAmplitude;
    },
    [anchors]
  );

  const chainTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const friendLandsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { friendLandsRef.current.forEach(clearTimeout); }, []);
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
      if (reducedMotion || !ScreenShakeStorage.get()) return;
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

  /** With friends: what your own Set still has to land. The bar shows the health you all share, and this on top. */
  const toLandRef = useRef(0);
  const clearChainTimers = useCallback(() => {
    chainTimersRef.current.forEach(clearTimeout);
    chainTimersRef.current = [];
    toLandRef.current = 0;
  }, []);
  const showSharedHp = useCallback(() => {
    const shared = fightRef.current;
    if (shared?.status !== 'playing') return;
    setDisplayHp(Math.min(shared.foeMaxHp, Math.max(1, shared.foeHp + toLandRef.current)));
    if (toLandRef.current === 0) { setDisplaySquadIdx(shared.squadIndex ?? 0); setKoVisualIdx(null); }
  }, []);

  /** The demo is over (won, or skipped): on to picking who climbs. */
  const finishDemo = useCallback((won: boolean) => {
    // Somebody who plays it to the end wants to be shown things: the lessons, the first Shop and the tips come back too.
    if (won) { forgetLessons(); SpotlightStorage.forgetSeen(); }
    markDemoDone();
    keepsRef.current = !devBoot && !devAutoStart;
    const { lastHero, lastDifficulty } = loadSummitProgress();
    setSelectedFighter(lastHero ?? LAB_FIRST_HERO);
    setDifficulty(lastDifficulty);
    demoRef.current = null;
    runRef.current = null;
    fightRef.current = null;
    pendingWinRunRef.current = null;
    setWelcome(won);
    setDemo(null);
    setRun(null);
    setFight(null);
    setManualHintIds([]);
    hintedCardIdsRef.current = [];
    setActiveStepStrideMs(undefined);
    setBigNumber(null);
    setDopamineBursts([]);
    setImpactStamps([]);
  }, [devBoot, devAutoStart]);

  const completeKillCam = useCallback(() => {
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    const pending = killCamRef.current;
    killCamRef.current = null;
    pendingWinRunRef.current = null;
    setKillCam(null);
    setBigNumber(null);
    if (pending && demoRef.current) { finishDemo(true); return; }
    if (pending) {
      setManualEvoOpen(false);
      setDismissedFreeEvoFloor(null);
      runRef.current = pending.nextRunAfterWin;
      fightRef.current = null;
      setRun(pending.nextRunAfterWin);
      setFight(null);
      setDopamineBursts([]);
      setImpactStamps([]);
    }
  }, [clearKillCamTimer, finishDemo, victoryZoom]);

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

  /** "WIN!" hits the table. */
  const handleWinSlam = useCallback(() => {
    triggerBoardShake(7);
    triggerHaptic('heavy');
    try { band.cue('multSlam'); } catch { sfx('confirm'); }
  }, [triggerBoardShake]);

  const triggerLabKillCam = useCallback(
    (res: ResolveLabMatchResult, precomputedNextRun?: LabRunState) => {
      if (killCamRef.current) return;
      clearKillCamTimer();
      setDrawerTab(null);

      const recording = takeFinalizedRecording(res.run, res.fight);
      const isCoopWin = Boolean(coopRef.current?.isCoop);
      const fid = stageLabFight(res.run, res.fight, {
        outcome: 'won',
        endReason: 'ko',
        isCoop: isCoopWin,
        coopPartySize: coopRef.current?.partySize,
        coopPartnerHeroes: isCoopWin
          ? coopRef.current?.allyPlayers.map(a => a.fighter)
          : undefined,
        coopPersonalDmgShare: isCoopWin
          ? computeCoopPersonalDmgShare(
              coopRef.current?.snapshot?.fight?.damageByPlayer,
              coopRef.current?.localPlayerId,
              res.fight.damageDealt,
              res.fight.foeMaxHp,
            )
          : undefined,
        recording,
      });
      setLastFightId(fid);
      setFunRating(null);
      setFunTags([]);

      const matchedPending =
        pendingWinRunRef.current && pendingWinRunRef.current.chainId === res.fight.lastChainId
          ? pendingWinRunRef.current.nextRun
          : null;
      pendingWinRunRef.current = null;
      const nextAfterWin = precomputedNextRun ?? matchedPending ?? advanceAfterLabFloorWin(res.run, res.fight);
      if (nextAfterWin.phase === 'victory' || res.fight.enemy.isBoss || res.fight.enemy.isElite) {
        triggerHappytime();
      }
      // The prizes and the climb are safe before the slow motion ends, so closing the app here loses nothing.
      if (keepsRef.current && nextAfterWin.phase === 'victory') winSummit(nextAfterWin);
      if (keepsRef.current && !coopRef.current?.isCoop && !demoRef.current) saveLabRun(nextAfterWin, null);
      if (coopRef.current?.isCoop) {
        coopRef.current.submitFloorBreakdown(coopRef.current.snapshot?.fight?.fightId, res.run, res.fight);
        coopRef.current.syncBuildState(nextAfterWin);
        coopRef.current.saveLocalRun(nextAfterWin);
      }
      const nextCam: LabKillCamState = {
        blow: { id: res.fight.lastChainId, damage: res.totalDamage },
        isBoss: res.fight.enemy.isBoss,
        isElite: res.fight.enemy.isElite,
        heartsLeft: res.run.hearts,
        nextRunAfterWin: nextAfterWin,
      };
      killCamRef.current = nextCam;
      setKillCam(nextCam);
      setChestTrip(null);
      // In a party the server says when the foe falls: the number that was up makes way for the win like any last blow's.
      // Without movement the words are there from the first frame, so the number is gone from it too.
      setBigNumber(prev => (reducedMotion ? null : prev && !prev.ko && !prev.leaving ? { ...prev, ko: true, final: true, holdMs: winWordsAtMs } : prev));

      const holdDur = Math.max(400, finisherHoldMs) + (nextCam.isBoss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
      const totalWaitMs = reducedMotion
        ? fxMs(SLOWMO_REDUCED_TOTAL_MS)
        : fxMs(finisherNormalLeadMs + holdDur + SLOWMO_RELEASE_MS + SLOWMO_SETTLE_PAD_MS);
      killCamTimerRef.current = setTimeout(completeKillCam, totalWaitMs);
    },
    [clearKillCamTimer, completeKillCam, finisherHoldMs, finisherNormalLeadMs, reducedMotion, takeFinalizedRecording, winWordsAtMs]
  );

  // ── Shared 2–8P Co-Op Session Hook (`useCoopLab`) ────────────────────────
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTransientCoopToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setCoopToast(msg);
    toastTimerRef.current = setTimeout(() => setCoopToast(null), 3200);
  }, []);
  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);

  const launchCoopFloorLocally = useCallback(
    (
      baseRun: LabRunState,
      targetFloor: number,
      foeMaxHpOverride?: number,
      partySizeOverride?: number,
      liveSync?: {
        liveBossHp?: number;
        liveTimerMs?: number;
        localCaged?: boolean;
        localHearts?: number;
        rejoining?: boolean;
        /** The party lost this floor and tries it again. */
        retrying?: boolean;
      }
    ) => {
      clearChainTimers();
      clearKillCamTimer();
      setBulletTime(false);
      setDefeatFreeze(null);
      killCamRef.current = null;
      setKillCam(null);
      setDrawerTab(null);
        hintedCardIdsRef.current = [];
      setActiveStepStrideMs(undefined);
      const syncedHearts =
        typeof liveSync?.localHearts === 'number'
          ? Math.max(0, Math.min(baseRun.maxHearts, liveSync.localHearts))
          : baseRun.hearts;
      const alignedRun: LabRunState = {
        ...baseRun,
        floor: targetFloor,
        phase: 'fight',
        hearts: liveSync?.localCaged ? 0 : Math.max(1, syncedHearts),
      };
      if (!liveSync?.rejoining && baseRun.phase === 'shop') {
        syncStagedLabPostShop(getLastLabFightId(), baseRun, { leftInShop: false });
        commitLabFight('lab_coop_next_floor');
      }
      const { run: nextRun, fight: rawFight } = startLabFloor(alignedRun, {
        foeMaxHpOverride,
        coopPartySize: partySizeOverride,
        rejoining: liveSync?.rejoining,
        preserveEntrySnapshot: liveSync?.retrying,
      });
      let nextFight: LabFightState = {
        ...rawFight,
        ...(typeof liveSync?.liveTimerMs === 'number' && Number.isFinite(liveSync.liveTimerMs)
          ? { timeLeftMs: Math.max(0, Math.round(liveSync.liveTimerMs)) }
          : {}),
        ...(liveSync?.localCaged ? { caged: true } : {}),
      };
      let syncedRun = nextRun;
      if (
        typeof liveSync?.liveBossHp === 'number' &&
        Number.isFinite(liveSync.liveBossHp) &&
        liveSync.liveBossHp < nextFight.foeHp
      ) {
        const applied = applyCoopLabBossHp(syncedRun, nextFight, liveSync.liveBossHp, nextFight.foeMaxHp);
        syncedRun = applied.run;
        nextFight = applied.fight;
      }
      const hasLiveMidFightSync = Boolean(
        liveSync?.rejoining ||
          liveSync?.localCaged ||
          typeof liveSync?.liveBossHp === 'number' ||
          typeof liveSync?.liveTimerMs === 'number'
      );
      if (hasLiveMidFightSync) {
        startFightRecorder(syncedRun, nextFight);
      } else {
        startFloorRecorder(alignedRun, {
          foeMaxHpOverride,
          coopPartySize: partySizeOverride,
        });
      }
      runRef.current = syncedRun;
      fightRef.current = nextFight;
      setRun(syncedRun);
      setFight(nextFight);
      setDisplayHp(nextFight.foeHp);
      setDisplaySquadIdx(nextFight.squadIndex ?? 0);
      setKoVisualIdx(null);
      setChainIdx(-1);
      setChainPlaying(false);
      setBigNumber(null);
      setManualHintIds([]);
      setShieldNotice(false);
      setDopamineBursts([]);
      setImpactStamps([]);
      setTraitShiftNotice(null);
      return { nextRun: syncedRun, nextFight };
    },
    [clearChainTimers, clearKillCamTimer, startFightRecorder, startFloorRecorder]
  );

  /** Whatever was going on is over: everybody is back on the team page. */
  const backToTeam = () => {
    launchedFightIdRef.current = null;
    if (!runRef.current) return;
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    setDefeatFreeze(null);
    killCamRef.current = null;
    setKillCam(null);
    setDrawerTab(null);
    setFoeScreen(null);
    setLesson(null);
    setTeamOpen(false);
    setLeaveAsk(null);
    setRun(null);
    setFight(null);
    setSetupMode('coop');
  };
  const coop = useCoopLab({
    onTeamLost: () => { setLesson(null); backToTeam(); },
    fighter: selectedFighter,
    initialCoopCode,
    coopServer: initialCoopServer,
    onServerPhaseChange: snap => {
      const localPid = coopRef.current?.localPlayerId ?? '';
      const localPlayer = snap.players.find(p => p.playerId === localPid);
      const authFighter = localPlayer?.fighter ?? selectedFighterRef.current;

      if (snap.phase === 'lobby') {
        backToTeam();
        return;
      }

      if (snap.phase === 'fight') {
        const targetFloor = Math.max(1, snap.floor || 1);
        const enemy = pickCoopEnemyForFloor(targetFloor, labDifficultyFromWire(snap), snap.seed);
        // Only the effective party host kicks off START_FIGHT when the DO enters 'fight' without an active fight.
        // Local floor launch happens exactly once inside onFightStarted when the server broadcasts FIGHT_STARTED.
        if (!snap.fight && coopRef.current?.isHost) {
          coopRef.current.startFloorFight({
            floor: targetFloor,
            foeName: enemy.name,
            foeMaxHp: computeCoopFloorBossHp(
              enemy.hp,
              snap.players,
              coopRef.current.localPlayerId,
              runRef.current?.relics,
            ),
            timerSec: enemy.timerSec,
          });
        }
        return;
      }

      if (snap.phase === 'shop') {
        const curRun = runRef.current;
        const coopReqTraits = computeCoopRequiredTraits(snap.players.map(p => p.fighter));
        if (curRun?.phase === 'victory') {
          const endlessRun = continueLabEndless(curRun);
          runRef.current = endlessRun;
          fightRef.current = null;
          setRun(endlessRun);
          setFight(null);
          coopRef.current?.saveLocalRun(endlessRun);
        } else if (!curRun) {
          // Rejoined mid-shop (e.g. after browser refresh): restore saved run or build a clean floor-aligned Shop!
          const restored = coopRef.current?.loadLocalRun(snap.code);
          const targetFloor = Math.max(1, snap.floor || 2);
          if (restored && restored.phase === 'shop' && (restored.shop || restored.pendingTreasure) && restored.floor === targetFloor) {
            runRef.current = restored;
            setRun(restored);
          } else {
            const base =
              restored ??
              createLabRunForFighter(
                authFighter,
                snap.seed || 4242,
                climbRules(labDifficultyFromWire(snap), coopReqTraits)
              );
            const alignedShop = enterCoopShop({
              ...base,
              floor: targetFloor,
              phase: 'shop',
              hearts: Math.max(1, base.hearts),
            });
            runRef.current = alignedShop;
            setRun(alignedShop);
            coopRef.current?.saveLocalRun(alignedShop);
          }
          fightRef.current = null;
          setFight(null);
        } else if (curRun.phase === 'fight' && !killCamRef.current) {
          const curFight = fightRef.current;
          const nextAfterWin = curFight
            ? advanceAfterLabFloorWin(curRun, { ...curFight, foeHp: 0, status: 'won' })
            : enterCoopShop({
                ...curRun,
                floor: Math.max(curRun.floor, snap.floor || curRun.floor + 1),
                phase: 'shop',
              });
          runRef.current = nextAfterWin;
          fightRef.current = null;
          setRun(nextAfterWin);
          setFight(null);
          coopRef.current?.saveLocalRun(nextAfterWin);
        }
        return;
      }

      if ((snap.phase === 'victory' || snap.phase === 'defeat') && !runRef.current) {
        const coopReqTraits = computeCoopRequiredTraits(snap.players.map(p => p.fighter));
        const restored =
          coopRef.current?.loadLocalRun(snap.code) ??
          createLabRunForFighter(
            authFighter,
            snap.seed || 4242,
            climbRules(labDifficultyFromWire(snap), coopReqTraits)
          );
        const endRun = { ...restored, floor: Math.max(1, snap.floor || restored.floor), phase: snap.phase };
        runRef.current = endRun;
        fightRef.current = null;
        setRun(endRun);
        setFight(null);
      }
    },
    onFightStarted: (coopFight, snap) => {
      if (launchedFightIdRef.current === coopFight.fightId) return;
      launchedFightIdRef.current = coopFight.fightId;
      const targetFloor = Math.max(1, snap.floor || 1);
      const localPid = coopRef.current?.localPlayerId ?? '';
      const localPlayer = snap.players.find(p => p.playerId === localPid);
      const authFighter = localPlayer?.fighter ?? selectedFighterRef.current;
      const coopReqTraits = computeCoopRequiredTraits(snap.players.map(p => p.fighter));
      const pendingWinRun = killCamRef.current?.nextRunAfterWin;
      // The host tries the lost floor again: everybody is back where they stood when it began, with full hearts.
      const lostRun = runRef.current;
      const retrying = Boolean(lostRun && lostRun.floor === targetFloor && (lostRun.phase === 'defeat' || fightRef.current?.status === 'lost'));
      if (retrying && lostRun) {
        commitLabFight('lab_retry_floor');
        setLastFightId(null);
        setFunRating(null);
        setFunTags([]);
        const again = prepareRetryLabFloorRun({ ...lostRun, retriesLeft: Math.max(1, lostRun.retriesLeft ?? 0) }) ?? lostRun;
        const { nextRun } = launchCoopFloorLocally(again, targetFloor, coopFight.bossMaxHp, Math.max(1, snap.players.length), { retrying: true });
        coopRef.current?.reportHearts(nextRun.hearts, nextRun.maxHearts, 0);
        coopRef.current?.saveLocalRun(nextRun);
        return;
      }
      const restored = pendingWinRun ?? runRef.current ?? coopRef.current?.loadLocalRun(snap.code);
      const baseRun =
        restored && restored.fighter === authFighter
          ? restored
          : createLabRunForFighter(
              authFighter,
              snap.seed || 4242,
              climbRules(labDifficultyFromWire(snap), coopReqTraits)
            );
      const isReconnectMidFight =
        coopFight.bossHp < coopFight.bossMaxHp || Boolean(localPlayer?.caged);
      // The page was closed on this very floor: its saved climb has already been paid for getting here.
      const rejoining = !pendingWinRun && !runRef.current && baseRun === restored && baseRun.phase === 'fight' && baseRun.floor === targetFloor;
      const { nextRun } = launchCoopFloorLocally(
        baseRun,
        targetFloor,
        coopFight.bossMaxHp,
        Math.max(1, snap.players.length),
        {
          liveBossHp: coopFight.bossHp,
          liveTimerMs: coopFight.timerRemainingMs,
          localCaged: Boolean(localPlayer?.caged),
          rejoining,
          ...(isReconnectMidFight && localPlayer ? { localHearts: localPlayer.hearts } : {}),
        },
      );
      coopRef.current?.reportHearts(nextRun.hearts, nextRun.maxHearts, 0);
      coopRef.current?.saveLocalRun(nextRun);
    },
    onBossHpSync: (hp, maxHp, from, amount) => {
      const curRun = runRef.current;
      const curFight = fightRef.current;
      if (!curRun || !curFight || curFight.status !== 'playing') return;
      const synced = applyCoopLabBossHp(curRun, curFight, hp, maxHp);
      runRef.current = synced.run;
      fightRef.current = synced.fight;
      setRun(synced.run);
      setFight(synced.fight);
      const friends = amount > 0 && from !== '' && from !== coopRef.current?.localPlayer?.playerId;
      if (friends) {
        // A friend's Set flies across the stage first. Then the bar goes down and the foe feels it, as with your own.
        friendLandsRef.current.push(setTimeout(() => {
          if (fightRef.current?.status !== 'playing') return;
          showSharedHp();
          setHitNonce(n => n + 1);
          setLastHitDmg(amount);
        }, Platform.OS === 'web' && !reducedMotion ? ALLY_VOLLEY_MAX_FLIGHT_MS : 0));
        if (friendLandsRef.current.length > 24) friendLandsRef.current.shift();
      } else showSharedHp();
      if (synced.traitShifted && synced.fight.traitShiftBanner) {
        setTraitShiftNotice(synced.fight.traitShiftBanner);
      }
    },
    onFightEnded: (outcome, nextPhase, snap) => {
      const curRun = runRef.current;
      const curFight = fightRef.current;
      if (!curRun || !curFight) return;
      if (outcome === 'victory') {
        clearChainTimers();
        settleActionRef.current = null;
        setChainPlaying(false);
        const revivedHearts = curRun.hearts <= 0 ? 1 : curRun.hearts;
        const wonRun: LabRunState = { ...curRun, hearts: revivedHearts };
        const wonFight: LabFightState = { ...curFight, foeHp: 0, caged: false, status: 'won' };
        setDisplayHp(0);
        if (!killCamRef.current) {
          triggerLabKillCam({
            valid: true,
            run: wonRun,
            fight: wonFight,
            steps: wonFight.lastChain,
            totalDamage: wonFight.lastChainTotalDamage || 40,
            totalCoins: wonFight.lastChainTotalCoins,
            foeDefeated: true,
            isRainbow: false,
          });
        }
      } else if (outcome === 'defeat' || nextPhase === 'defeat') {
        const defeatReason = snap.fight?.defeatReason;
        const isTimeout = defeatReason === 'timeout' || curFight.timeLeftMs <= 0;
        const lostFight: LabFightState = { ...curFight, status: 'lost', timeLeftMs: isTimeout ? 0 : curFight.timeLeftMs };
        const lostRun: LabRunState = {
          ...curRun,
          phase: 'defeat',
          lastFloorNumber: lostFight.floor,
          lastFloorEnemyName: lostFight.enemy.name,
          lastFloorHistory: [...lostFight.matchHistory],
          lastFloorSourceDamage: dealtBy(curRun, lostFight),
          lastFloorSourceCoins: { ...lostFight.sourceCoins },
          lastFloorSourceTriggers: { ...lostFight.sourceTriggers },
          floorDamageHistory: [
            ...(curRun.floorDamageHistory ?? []),
            {
              floor: lostFight.floor,
              foeName: lostFight.enemy.name,
              totalDamage: lostFight.damageDealt,
              bySource: dealtBy(curRun, lostFight),
            },
          ],
        };
        coopRef.current?.saveLocalRun(lostRun);
        triggerLabDefeatFreeze(
          isTimeout
            ? { anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' }
            : { anchor: 'hearts', tag: 'OUT OF HEARTS!', icon: 'lorc/broken-heart' },
          lostRun,
          lostFight,
          isTimeout ? 'timeout' : 'hearts',
        );
      }
    },
    onGiftReceived: (gift, fromName) => {
      const curRun = runRef.current;
      const curFight = fightRef.current;
      if (!curRun || !curFight || curFight.status !== 'playing') return;
      const applied = applyCoopLabGift(curRun, curFight, gift);
      runRef.current = applied.run;
      fightRef.current = applied.fight;
      setRun(applied.run);
      setFight(applied.fight);
      sfx('confirm');
      const got = applied.run.hearts > curRun.hearts ? 'a heart' : gift === 'wild_card' ? 'a card of every color' : gift === 'heal' ? 'a shield' : 'help';
      showTransientCoopToast(`${fromName} gave you ${got}!`);
    },
  });
  /** The page about your hero opened from the tapped hero inspect card. Alone, the clock waits for it. */
  const itemExplain = useItemExplain({ topInset: insets.top, bottomInset: insets.bottom, clockRuns: coop.isCoop });
  const { forget: forgetItemExplain } = itemExplain;
  // The hero page closes when the fight ends, and when a finisher (kill cam or defeat freeze) takes the screen.
  const finisherOn = Boolean(killCam) || Boolean(defeatFreeze);
  useEffect(() => {
    if (run?.phase !== 'fight' || finisherOn) forgetItemExplain();
  }, [run?.phase, finisherOn, forgetItemExplain]);
  const coopRef = useRef(coop);
  coopRef.current = coop;

  // Keep Lobby fighter selection in sync with server-assigned fighter (e.g. Guest auto-assigned distinct fighter or reconnect).
  useEffect(() => {
    if (coop.isCoop && coop.snapshot?.phase === 'lobby' && coop.localPlayer?.fighter) {
      setSelectedFighter(coop.localPlayer.fighter);
    }
  }, [coop.isCoop, coop.snapshot?.phase, coop.localPlayer?.fighter]);

  // A new room starts on the host's own last difficulty.
  const inLobby = coop.snapshot?.phase === 'lobby';
  const { roomCode, isHost, chooseDifficulty } = coop;
  const toldRoomRef = useRef<string | null>(null);
  useEffect(() => {
    if (!roomCode || !isHost || !inLobby || toldRoomRef.current === roomCode) return;
    toldRoomRef.current = roomCode;
    chooseDifficulty(difficultyRef.current);
  }, [roomCode, isHost, inLobby, chooseDifficulty]);

  // Persist local Summit Peak build whenever Shop state mutates so browser refreshes mid-shop are 100% lossless!
  useEffect(() => {
    if (coop.isCoop && run && run.phase === 'shop') {
      coop.saveLocalRun(run);
    }
  }, [coop, run]);

  // Every shop change is saved, so a climb comes back exactly as it was left.
  useEffect(() => {
    if (keepsRef.current && !coop.isCoop && run?.phase === 'shop') saveLabRun(run, null);
  }, [coop.isCoop, run]);

  // Keep local fight caged/revived status in lockstep with authoritative server player state.
  useEffect(() => {
    if (!coop.isCoop || !coop.localPlayer || !fight || fight.status !== 'playing') return;
    const serverCaged = Boolean(coop.localPlayer.caged);
    if (Boolean(fight.caged) !== serverCaged) {
      setFight(prev => (prev && prev.status === 'playing' ? { ...prev, caged: serverCaged } : prev));
      if (!serverCaged && run && run.hearts <= 0) {
        const revived = Math.max(1, Math.min(run.maxHearts, coop.localPlayer.hearts || 1));
        setRun(prev => (prev ? { ...prev, hearts: revived } : prev));
      }
    }
  }, [coop.isCoop, coop.localPlayer, fight, run]);

  // Ensure Host kicks off Floor 1 / next floor FIGHT_STARTED cleanly when DO enters 'fight' without an active fight
  useEffect(() => {
    if (!coop.isCoop || !coop.isHost || !coop.snapshot) return;
    if (coop.snapshot.phase === 'fight' && !coop.snapshot.fight) {
      const targetFloor = Math.max(1, coop.snapshot.floor || 1);
      const enemy = pickCoopEnemyForFloor(targetFloor, labDifficultyFromWire(coop.snapshot), coop.snapshot.seed);
      coop.startFloorFight({
        floor: targetFloor,
        foeName: enemy.name,
        foeMaxHp: computeCoopFloorBossHp(
          enemy.hp,
          coop.snapshot.players,
          coop.localPlayerId,
          runRef.current?.relics,
        ),
        timerSec: enemy.timerSec,
      });
    }
  }, [coop]);

  // Trigger Defeat Freeze Overlay before entering Defeat Recap
  const triggerLabDefeatFreeze = useCallback(
    (fatal: FatalSourceInfo, lostRun: LabRunState, lostFight: LabFightState, endReason: 'timeout' | 'hearts') => {
      if (defeatFreezeRef.current) return;
      clearChainTimers();
      setDrawerTab(null);
      const recording = takeFinalizedRecording(lostRun, lostFight);
      const isCoopLoss = Boolean(coopRef.current?.isCoop);
      const fid = stageLabFight(lostRun, lostFight, {
        outcome: 'lost',
        endReason,
        isCoop: isCoopLoss,
        coopPartySize: coopRef.current?.partySize,
        coopPartnerHeroes: isCoopLoss
          ? coopRef.current?.allyPlayers.map(a => a.fighter)
          : undefined,
        coopPersonalDmgShare: isCoopLoss
          ? computeCoopPersonalDmgShare(
              coopRef.current?.snapshot?.fight?.damageByPlayer,
              coopRef.current?.localPlayerId,
              lostFight.damageDealt,
              lostFight.foeMaxHp,
            )
          : undefined,
        recording,
      });
      if (keepsRef.current && !coopRef.current?.isCoop) saveLabRun(lostRun, lostFight);
      setLastFightId(fid);
      setFunRating(null);
      setFunTags([]);
      setFight(lostFight);
      setDefeatFreeze({ fatal, nextRun: lostRun, nextFight: lostFight });
    },
    [clearChainTimers, takeFinalizedRecording]
  );

  /**
   * Synchronously persists the exact authoritative solo Summit Peak state (live mid-fight board/HP/clock/traps/hints,
   * Treasure Chest, Shop, retryable Defeat, or post-KO transition) so Back/pause, tab switch, reload, or app close
   * always resumes right where the player left off.
   */
  const persistSoloClimbNow = useCallback((override?: { run?: LabRunState | null; fight?: LabFightState | null; flushCloud?: boolean }) => {
    if (!keepsRef.current || coopRef.current?.isCoop || demoRef.current || clearedRunRef.current) return;
    const maybeFlush = () => {
      if (override?.flushCloud) flushCrazyGamesDataSync();
    };
    if (killCamRef.current) {
      saveLabRun(killCamRef.current.nextRunAfterWin, null);
      maybeFlush();
      return;
    }
    if (pendingWinRunRef.current) {
      saveLabRun(pendingWinRunRef.current.nextRun, null);
      maybeFlush();
      return;
    }
    if (defeatFreezeRef.current) {
      saveLabRun(defeatFreezeRef.current.nextRun, defeatFreezeRef.current.nextFight);
      maybeFlush();
      return;
    }
    const curRun = override && 'run' in override ? (override.run ?? null) : runRef.current;
    const curFight = override && 'fight' in override ? (override.fight ?? null) : fightRef.current;
    if (!curRun || curRun.phase === 'setup') return;
    if (curRun.phase === 'fight') {
      if (!curFight) return;
      if (curFight.status === 'won') {
        const nextAfterWin = advanceAfterLabFloorWin(curRun, curFight);
        if (nextAfterWin.phase === 'victory') winSummit(nextAfterWin);
        saveLabRun(nextAfterWin, null);
        maybeFlush();
        return;
      }
      if (curFight.status === 'playing') {
        lastFightSaveElapsedMsRef.current = curFight.elapsedMs;
        saveLabRun(curRun, curFight);
        maybeFlush();
      }
      return;
    }
    if (curRun.phase === 'shop' || curRun.phase === 'victory') {
      saveLabRun(curRun, null);
      maybeFlush();
      return;
    }
    if (curRun.phase === 'defeat') {
      saveLabRun(curRun, curFight);
      maybeFlush();
    }
  }, []);

  /** Synchronously applies a Shop / Chest / Evo / Build mutation and persists it immediately for solo runs. */
  const applyRunMutation = useCallback(
    (updater: (prev: LabRunState) => LabRunState): LabRunState | null => {
      const prev = runRef.current;
      if (!prev) return null;
      const next = updater(prev);
      if (next === prev) return prev;
      if (next.freeEvoTokens > prev.freeEvoTokens) {
        setDismissedFreeEvoFloor(null);
      }
      clearedRunRef.current = false;
      runRef.current = next;
      setRun(next);
      if (keepsRef.current && !coopRef.current?.isCoop && !demoRef.current) {
        if (next.phase === 'shop') {
          saveLabRun(next, null);
        } else if (next.phase === 'fight' && fightRef.current?.status === 'playing') {
          lastFightSaveElapsedMsRef.current = fightRef.current.elapsedMs;
          saveLabRun(next, fightRef.current);
        } else if (next.phase === 'defeat') {
          saveLabRun(next, fightRef.current);
        }
      }
      return next;
    },
    []
  );

  // Save synchronously whenever the browser tab hides/unloads (`pagehide`, `visibilitychange`, `freeze`)
  // or the mobile app backgrounds, flushing cloud sync immediately after writing.
  useEffect(() => subscribeAppActive(active => {
    if (!active) persistSoloClimbNow({ flushCloud: true });
  }), [persistSoloClimbNow]);

  const completeDefeatFreeze = useCallback(() => {
    const pending = defeatFreezeRef.current;
    defeatFreezeRef.current = null;
    setDefeatFreeze(null);
    setBulletTime(false);
    if (pending) {
      runRef.current = pending.nextRun;
      fightRef.current = pending.nextFight;
      setRun(pending.nextRun);
      setFight(pending.nextFight);
      if (fatalMissRef.current) setMiss(fatalMissRef.current);
    }
    fatalMissRef.current = null;
  }, []);

  useEffect(() => () => {
    persistSoloClimbNow({ flushCloud: true });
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
  }, [clearChainTimers, clearKillCamTimer, persistSoloClimbNow, shakeX, victoryZoom]);

  // Real TrioEvo Music lifecycle: warm camp music in Setup/Shop, biome battle music in Fight!
  const phase = run?.phase ?? 'setup';
  const fightKey = run && fight && phase === 'fight' ? `${run.seed}-${fight.floor}` : null;
  const isKillCamActive = Boolean(killCam);
  useEffect(() => { setChestTrip(null); setChestNotice(false); }, [fightKey]);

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

  useEffect(() => {
    if (!lastFightId || !run || run.phase !== 'shop' || !run.stats.activeShopLog) return;
    syncStagedLabPostShop(lastFightId, run, { leftInShop: true });
  }, [lastFightId, run]);

  const handleExitToMenu = useCallback(() => {
    const curRun = runRef.current;
    const curFight = fightRef.current;
    const activeKillCam = killCamRef.current;
    const activePendingWin = pendingWinRunRef.current;
    const activeDefeatFreeze = defeatFreezeRef.current;
    const isCoopExit = Boolean(coopRef.current?.isCoop);

    // Persist exact live state BEFORE clearing animation/transition refs so Back acts as a true lossless pause
    // across mid-fight, Treasure Chest, Shop, retryable Defeat, Floor 6 Victory (preserving Endless!), and mid-KO transitions.
    // Explicitly starting a "New climb" is what clears a completed Victory climb.
    if (keepsRef.current && !isCoopExit && !demoRef.current) {
      persistSoloClimbNow({ flushCloud: true });
      if (activeKillCam) {
        runRef.current = activeKillCam.nextRunAfterWin;
        fightRef.current = null;
      } else if (activePendingWin) {
        runRef.current = activePendingWin.nextRun;
        fightRef.current = null;
      } else if (activeDefeatFreeze) {
        runRef.current = activeDefeatFreeze.nextRun;
        fightRef.current = activeDefeatFreeze.nextFight;
      }
    }

    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    killCamRef.current = null;
    pendingWinRunRef.current = null;
    setKillCam(null);
    setDrawerTab(null);
    setRewardedAdNotice(null);
    hintedCardIdsRef.current = [];
    setActiveStepStrideMs(undefined);
    launchedFightIdRef.current = null;

    // Co-Op rooms cannot pause, so exiting mid-fight records `left`; solo Back pauses cleanly without emitting
    // duplicate `left` events for a resumed fight (abandonment is recorded only if replaced by a New Climb).
    if (isCoopExit && curRun && curFight && curFight.status === 'playing' && curFight.matches > 0) {
      const recording = takeFinalizedRecording(curRun, curFight);
      stageLabFight(curRun, curFight, {
        outcome: 'left',
        endReason: 'left',
        isCoop: true,
        coopPartySize: coopRef.current?.partySize,
        coopPartnerHeroes: coopRef.current?.allyPlayers.map(a => a.fighter),
        coopPersonalDmgShare: computeCoopPersonalDmgShare(
          coopRef.current?.snapshot?.fight?.damageByPlayer,
          coopRef.current?.localPlayerId,
          curFight.damageDealt,
          curFight.foeMaxHp,
        ),
        recording,
      });
    } else {
      recorderRef.current = null;
    }
    commitLabFight('lab_exit');
    onExit();
  }, [clearChainTimers, clearKillCamTimer, onExit, persistSoloClimbNow, takeFinalizedRecording, victoryZoom]);

  const startFighterRun = useCallback((fighter: CharacterName, seedOverride?: number) => {
    // If replacing a paused solo fight that already had progress, record that single abandon once.
    if (keepsRef.current && !coopRef.current?.isCoop) {
      const prevSaved = loadLabRun();
      if (
        prevSaved &&
        prevSaved.run.phase === 'fight' &&
        prevSaved.fight &&
        prevSaved.fight.status === 'playing' &&
        prevSaved.fight.matches > 0
      ) {
        stageLabFight(prevSaved.run, prevSaved.fight, {
          outcome: 'left',
          endReason: 'left',
          isCoop: false,
          coopPartySize: 1,
        });
      }
    }
    commitLabFight('lab_new_run');
    sfx('confirm');
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    clearedRunRef.current = false;
    killCamRef.current = null;
    pendingWinRunRef.current = null;
    setKillCam(null);
    setDrawerTab(null);
    rewardedRetryUsedRef.current = false;
    setRewardedAdNotice(null);
    hintedCardIdsRef.current = [];
    setActiveStepStrideMs(undefined);
    settleActionRef.current = null;
    const seed = seedOverride ?? (Math.floor(Date.now() % 100000) || 4242);
    const fresh = createLabRunForFighter(fighter, seed, climbRules(difficultyRef.current));
    const startOpts: LabReplayStartOpts = { forceHiddenChestSlot: devForceHiddenChestSlot };
    const { run: nextRun, fight: nextFight } = startLabFloor(fresh, startOpts);
    startFloorRecorder(fresh, startOpts);
    try { band.fighterCall(nextRun.fighter, 'signature'); } catch { /* audio optional */ }
    runRef.current = nextRun;
    fightRef.current = nextFight;
    lastFightSaveElapsedMsRef.current = nextFight.elapsedMs;
    if (keepsRef.current) { countClimb(fighter, difficultyRef.current); saveLabRun(nextRun, nextFight, { force: true }); }
    setRun(nextRun);
    setFight(nextFight);
    setDisplayHp(nextFight.foeHp);
    setChainIdx(-1);
    setChainPlaying(false);
    setBigNumber(null);
    setManualHintIds([]);
    setShieldNotice(false);
    setLastFightId(null);
    setFunRating(null);
    setFunTags([]);
    setDopamineBursts([]);
    setImpactStamps([]);
    setTraitShiftNotice(null);
  }, [clearChainTimers, clearKillCamTimer, devForceHiddenChestSlot, startFloorRecorder, victoryZoom]);

  const [chestClaimRejectRev, setChestClaimRejectRev] = useState(0);

  const handleClaimTreasureChoice = useCallback((choiceIndex: number) => {
    const curRun = runRef.current;
    if (!curRun) return;
    const { run: next, claimed } = claimLabTreasureChoice(curRun, choiceIndex);
    if (!claimed) {
      setChestClaimRejectRev(n => n + 1);
      return;
    }
    clearedRunRef.current = false;
    runRef.current = next;
    setRun(next);
    if (!coopRef.current?.isCoop) {
      if (keepsRef.current && !demoRef.current) saveLabRun(next, null);
      return;
    }
    if (next.hearts !== curRun.hearts || next.maxHearts !== curRun.maxHearts) coopRef.current.reportHearts(next.hearts, next.maxHearts, 0);
    coopRef.current.syncBuildState(next);
  }, []);

  const handleSkipTreasureChest = useCallback(() => {
    applyRunMutation(prev => skipLabTreasureChest(prev));
  }, [applyRunMutation]);

  // The setup screen reads the cast and the waiting climb each time it opens or storage syncs externally.
  const atSetup = !run || run.phase === 'setup';
  const [setupStorageRev, setSetupStorageRev] = useState(0);
  useEffect(() => {
    if (!atSetup) return;
    const bump = () => setSetupStorageRev(n => n + 1);
    const unsubRun = subscribeLabRunChange(bump);
    const unsubProg = subscribeSummitProgressChange(bump);
    let unsubWin: (() => void) | undefined;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onStorage = (ev: StorageEvent) => {
        const k = ev.key ?? '';
        if (!ev.key || k.includes('lab_run') || k.includes('summit_progress')) bump();
      };
      window.addEventListener('storage', onStorage);
      unsubWin = () => window.removeEventListener('storage', onStorage);
    }
    return () => {
      unsubRun();
      unsubProg();
      unsubWin?.();
    };
  }, [atSetup]);
  const progress = useMemo(() => { void atSetup; void setupStorageRev; return loadSummitProgress(); }, [atSetup, setupStorageRev]);
  const waiting = useMemo(() => { void setupStorageRev; return atSetup && keepsRef.current ? loadLabRun() : null; }, [atSetup, setupStorageRev]);
  const pickDifficulty = useCallback((id: LabDifficultyId) => {
    sfx('click');
    // The climb may start in this very tap, before anything is drawn again.
    difficultyRef.current = id;
    setDifficulty(id);
    if (keepsRef.current) rememberPick(selectedFighterRef.current, id);
  }, []);
  const resumeWaiting = useCallback(() => {
    if (!waiting) return;
    sfx('confirm');
    clearedRunRef.current = false;
    pendingWinRunRef.current = null;
    if (waiting.fight) {
      startFightRecorder(waiting.run, waiting.fight);
    } else {
      recorderRef.current = null;
    }
    runRef.current = waiting.run;
    fightRef.current = waiting.fight;
    lastFightSaveElapsedMsRef.current = waiting.fight?.elapsedMs ?? 0;
    const restoredHints = waiting.fight?.activeHintCardIds ?? [];
    hintedCardIdsRef.current = restoredHints;
    setManualHintIds(restoredHints);
    setSelectedFighter(waiting.run.fighter);
    if (waiting.run.difficulty) setDifficulty(waiting.run.difficulty);
    setRun(waiting.run);
    setFight(waiting.fight);
    setDisplayHp(waiting.fight?.foeHp ?? 0);
    setDisplaySquadIdx(waiting.fight?.squadIndex ?? 0);
    setKoVisualIdx(null);
    setChainIdx(-1);
    setChainPlaying(false);
    setBigNumber(null);
    setShieldNotice(false);
    setTraitShiftNotice(null);
    setDopamineBursts([]);
    setImpactStamps([]);
  }, [waiting, startFightRecorder]);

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

  // The phone stays awake while you look for a Set.
  useKeepAwake(run?.phase === 'fight' && fight?.status === 'playing');

  // ── Learning the traits (the same alone and in a party: nothing here is told to the server) ──
  const fightTraits = fight?.activeAttributes;
  const isDemo = Boolean(demo);
  const learning = Boolean(!isDemo && fight && fightTraits && teaches() && (isPracticing(fightTraits) || fight.mistakes >= MISSES_FOR_HELP));
  const newcomer = Boolean(!isDemo && fight && fight.floor <= 2 && teaches() && isPracticing(COLOR_AND_SHAPE));
  /** The first fight of a first climb begins with the first Set, not with a clock. */
  const waitsForFirstSet = newcomer && fight?.floor === 1 && fight.matches === 0;
  const [stuck, setStuck] = useState(false);
  // Everybody is told of the hint once in a long look. It stays for a learner; anybody else has read it in a moment. To wait
  // is what the sloth is about.
  const stuckBeat = !isDemo && fight?.status === 'playing' && !chainPlaying && !isKillCamActive && appActive && !paused && (learning || run?.fighter !== 'Sleepy Sloth') ? `${fight.floor}:${fight.matches}:${fight.mistakes}` : null;
  useEffect(() => {
    setStuck(false);
    if (!stuckBeat) return;
    const timers = [setTimeout(() => setStuck(true), STUCK_MS)];
    if (!learning) timers.push(setTimeout(() => setStuck(false), STUCK_MS + STUCK_SAYS_MS));
    return () => timers.forEach(clearTimeout);
  }, [learning, stuckBeat]);
  // What was picked belongs to its own board.
  const pickPage = `${run?.phase ?? ''}:${fight?.floor ?? 0}:${demo?.lesson ?? ''}`;
  useEffect(() => { livePick.clear(); return () => livePick.clear(); }, [pickPage]);
  // A party moves on without waiting for a reader: what belongs to another fight (also the same floor, tried again) is put away.
  const missFloor = `${run?.phase === 'shop' || run?.phase === 'setup' ? 'out' : 'in'}:${run?.floor ?? 0}:${run?.stats?.retriesUsed ?? 0}:${demo?.lesson ?? ''}`;
  const [missPage, setMissPage] = useState(missFloor);
  if (missPage !== missFloor) {
    setMissPage(missFloor);
    setMiss(null);
  }
  // So does a break: left open after its fight, it would hold the clock of the next one.
  if (paused && (run?.phase !== 'fight' || missPage !== missFloor)) setPaused(false);
  const closeMiss = useCallback(() => {
    sfx('click');
    livePick.forget();
    setMiss(null);
  }, []);
  // In a party the fight starts when the party is ready: a lesson never keeps anyone out of it.
  const inFight = run?.phase === 'fight';
  useEffect(() => { if (inFight) { setLesson(null); setFoeScreen(null); setPickingDifficulty(false); } }, [inFight]);

  /** What the foe just did, on its clock or after a Set: a word over the board, and a sound and a shake when it hurt. */
  const sayFoeEvents = useCallback((events: readonly { type: string; message: string; heartsDelta?: number; byAbility?: LabEnemyAbilityId }[]) => {
    const hurt = events.find(e => FOE_HURTS.has(e.type));
    const said = hurt ?? events.find(e => FOE_NEWS.has(e.type));
    if (!said) return;
    if (hurt && (hurt.heartsDelta ?? 0) < 0) {
      try { band.cue('hurt'); } catch { sfx('hurt'); }
      triggerHaptic('error');
      triggerBoardShake(5.5);
    } else if (hurt) {
      try { band.cue('shield'); } catch { sfx('confirm'); }
      setShieldNotice(true);
      return;
    } else if (said.type === 'frost_lock' || said.type === 'board_shrink') {
      try { band.cue('shield'); } catch { sfx('confirm'); }
      triggerHaptic('light');
    }
    setTraitShiftNotice(said.message);
  }, [triggerBoardShake]);

  // Countdown timer + enemy ability / trap engine (`tickLabFightEnemy`):
  // Paused during chain/KillCam/drawer/Spotlight in Solo; anchored to server clock in Co-Op!
  const spotlightFrozen = Boolean(spotlight?.isBlockingActive);
  // Report CrazyGames live gameplay state (never fires on tab blur/focus; idempotent).
  const isLiveGameplay = Boolean(
    run?.phase === 'fight' &&
      fight?.status === 'playing' &&
      !isKillCamActive &&
      !defeatFreeze &&
      !drawerTab &&
      !miss &&
      !paused &&
      !itemExplain.isOpen &&
      !lesson &&
      !spotlightFrozen
  );
  useEffect(() => {
    setGameplayActive(isLiveGameplay);
  }, [isLiveGameplay]);
  useEffect(() => () => { setGameplayActive(false); }, []);

  const isClockRunning = Boolean(
    appActive &&
      run?.phase === 'fight' &&
      fight?.status === 'playing' &&
      !isKillCamActive &&
      !defeatFreeze &&
      !demo &&
      (coop.isCoop || !waitsForFirstSet) &&
      (coop.isCoop || (!chainPlaying && !drawerTab && !miss && !paused && !itemExplain.isOpen && !spotlightFrozen))
  );
  useEffect(() => {
    if (!isClockRunning) return;
    const stopTrack = registerInterval('LabMode.clock');
    const iv = setInterval(() => {
      const curFight = fightRef.current;
      const curRun = runRef.current;
      if (!curFight || !curRun || curFight.status !== 'playing') return;

      const isCoop = Boolean(coopRef.current?.isCoop);
      const partySize = isCoop ? Math.max(1, coopRef.current?.partySize ?? 1) : 1;
      const chainActive = chainPlayingRef.current;

      const tick = tickLabFightEnemy(curFight, curRun, 250, {
        isChainPlaying: chainActive,
        partySize,
        coopMode: isCoop,
      });
      if (recorderRef.current) {
        recorderRef.current = recordLabAction(recorderRef.current, {
          type: 'TICK',
          ms: 250,
          isChainPlaying: chainActive,
          partySize,
          coopMode: isCoop,
        });
      }

      let nextFight: LabFightState = tick.fight;
      const nextRun: LabRunState = tick.run;

      // With friends the clock runs on while your chain plays, but you do not have the board back yet:
      // that time is not yours, so it never makes a Set slow, nor counts as waiting.
      if (isCoop && chainActive) {
        nextFight = { ...nextFight, lastMatchAtMs: nextFight.lastMatchAtMs + 250 };
      }

      // In Co-Op reconcile the shared party timer against server sync
      if (isCoop && coopRef.current?.sharedTimerSync) {
        const sync = coopRef.current.sharedTimerSync;
        const elapsedSinceSync = Math.max(0, Date.now() - sync.receivedAtMs);
        const syncedLeft = Math.max(0, sync.remainingMs - elapsedSinceSync);
        nextFight = {
          ...nextFight,
          timeLeftMs: syncedLeft,
          timerTotalMs: Math.max(nextFight.timerTotalMs, syncedLeft),
        };
        if (syncedLeft <= 0) {
          coopRef.current.reportTimeout();
        }
      }

      sayFoeEvents(tick.events);
      if (tick.events.some(e => e.type === 'board_shrink' || e.type === 'frost_lock' || e.type === 'bomb_plant')) anchors.measure();

      // Phoenix Feather's free Blast, when it was the foe's clock that hurt.
      const blast = tick.fight.foeHp < curFight.foeHp ? curFight.foeHp - tick.fight.foeHp : 0;
      if (blast > 0) {
        const clampedBlast = isCoop ? clampCoopBossPhaseDamage(curFight, blast) : blast;
        if (isCoop && clampedBlast > 0) coopRef.current?.reportMatchDamage({ amount: clampedBlast, combo: 0, isRainbow: false, dominantSourceRef: 'relic:phoenix-feather' });
        setDisplayHp(tick.fight.foeHp + toLandRef.current);
        setDisplaySquadIdx(tick.fight.squadIndex ?? 0);
      }

      if (nextFight.traitShifted && !curFight.traitShifted && nextFight.traitShiftBanner) {
        setTraitShiftNotice(nextFight.traitShiftBanner);
      }

      const tickNineLivesRevived = Boolean(nextFight.nineLivesUsedThisFight && !curFight.nineLivesUsedThisFight);
      const tickPhoenixRevived = Boolean(nextFight.phoenixUsedThisFight && !curFight.phoenixUsedThisFight);
      if (tickNineLivesRevived || tickPhoenixRevived) {
        showTransientCoopToast(
          tickNineLivesRevived
            ? 'Nine Lives: back on your feet!'
            : 'Phoenix Feather: back with 1 heart!'
        );
      }

      if (isCoop && nextRun.hearts !== curRun.hearts) {
        coopRef.current?.reportHearts(nextRun.hearts, nextRun.maxHearts, 0);
      }

      // Phoenix Feather's reactive board wipe can KO the foe during an enemy tick: finish cleanly instead of soft-locking at 0 HP!
      if (!isCoop && nextFight.status === 'won') {
        fightRef.current = nextFight;
        runRef.current = nextRun;
        setRun(nextRun);
        setFight(nextFight);
        setDisplayHp(0);
        setDisplaySquadIdx(nextFight.squadIndex ?? 0);
        triggerLabKillCam({
          valid: true,
          run: nextRun,
          fight: nextFight,
          steps: nextFight.lastChain,
          totalDamage: Math.max(1, blast),
          totalCoins: 0,
          foeDefeated: true,
          isRainbow: false,
        });
        return;
      }

      if (tick.caged && !curFight.caged) {
        try { band.cue('hurt'); } catch { sfx('hurt'); }
        triggerHaptic('error');
        triggerBoardShake(6);
        // Report 0 hearts to Co-Op server so server cages this player in lockstep (prevents Lethal Trap uncage desync!)
        if (isCoop) {
          coopRef.current?.reportHearts(0, nextRun.maxHearts, 0);
        }
        fightRef.current = nextFight;
        runRef.current = nextRun;
        setRun(nextRun);
        setFight(nextFight);
        return;
      }

      if (tick.defeated && !isCoop) {
        fightRef.current = nextFight;
        runRef.current = nextRun;
        sfx('gameOver');
        if (tick.lethalTrapExpired) {
          triggerLabDefeatFreeze(
            { anchor: 'board', tag: 'TRAP TRIGGERED!', icon: 'delapouite/time-dynamite' },
            nextRun,
            nextFight,
            'hearts'
          );
        } else if (tick.timedOut) {
          triggerLabDefeatFreeze(
            { anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' },
            nextRun,
            nextFight,
            'timeout'
          );
        } else {
          triggerLabDefeatFreeze(
            { anchor: 'hearts', tag: 'NO HEARTS!', icon: 'lorc/broken-heart' },
            nextRun,
            nextFight,
            'hearts'
          );
        }
        return;
      }

      fightRef.current = nextFight;
      setFight(nextFight);
      const runMutated =
        nextRun.hearts !== curRun.hearts ||
        nextRun.coins !== curRun.coins ||
        nextRun.deck !== curRun.deck ||
        nextRun.phase !== curRun.phase ||
        nextFight.nineLivesUsedThisFight !== curFight.nineLivesUsedThisFight ||
        nextFight.phoenixUsedThisFight !== curFight.phoenixUsedThisFight ||
        nextRun.attrs.nineLives !== curRun.attrs.nineLives ||
        (nextRun as LabRunRuntimeState).dareRuntime !== (curRun as LabRunRuntimeState).dareRuntime;
      if (runMutated) {
        runRef.current = nextRun;
        setRun(nextRun);
      }
      if (!isCoop && nextFight.status === 'playing') {
        const elapsedSinceSave = nextFight.elapsedMs - lastFightSaveElapsedMsRef.current;
        if (tick.events.length > 0 || runMutated || elapsedSinceSave >= MID_FIGHT_AUTOSAVE_MS || elapsedSinceSave < 0) {
          persistSoloClimbNow({ run: runMutated ? nextRun : curRun, fight: nextFight });
        }
      }
    }, 250);
    return () => { clearInterval(iv); stopTrack(); };
  }, [isClockRunning, anchors, persistSoloClimbNow, sayFoeEvents, showTransientCoopToast, triggerBoardShake, triggerLabDefeatFreeze, triggerLabKillCam]);

  const handleOpenDrawer = useCallback(
    (tab: LabDrawerTab) => {
      if (killCamRef.current) return;
      sfx('click');
      settleChainImmediately();
      setDrawerTab(tab);
    },
    [settleChainImmediately]
  );

  /** Back on the board: the chain jumps to its end and the number gets out of the way. */
  const handleBoardTouch = useCallback(() => {
    settleChainImmediately();
    setBigNumber(prev => (prev && !prev.ko && !prev.leaving ? { ...prev, leaving: true } : prev));
  }, [settleChainImmediately]);
  const pauseFight = useCallback(() => {
    if (killCamRef.current || defeatFreezeRef.current || demoRef.current) return;
    sfx('click');
    settleChainImmediately();
    // That was the last blow: the win comes first.
    if (killCamRef.current) return;
    setHudInspect(null);
    setPaused(true);
  }, [settleChainImmediately]);
  // Somebody who looks away from the app comes back to a page that waits, not to a clock that runs.
  const breaksByItself = Boolean(!coop.isCoop && !demo && run?.phase === 'fight' && fight?.status === 'playing' && !isKillCamActive && !defeatFreeze && !drawerTab && !miss && !itemExplain.isOpen && !spotlightFrozen);
  const breaksRef = useRef(breaksByItself);
  breaksRef.current = breaksByItself;
  useEffect(() => {
    if (appActive || coopRef.current?.isCoop || !breaksRef.current) return;
    settleChainImmediately();
    if (!killCamRef.current) setPaused(true);
  }, [appActive, settleChainImmediately]);
  const clearBigNumber = useCallback((id: number) => setBigNumber(prev => (prev?.id === id ? null : prev)), []);
  const slamBoard = useCallback((heat: BigHeat) => triggerBoardShake(BIG_NUMBER.slamShakePx[heat]), [triggerBoardShake]);

  const landChest = useCallback(() => {
    setChestTrip(null);
    setChestNotice(true);
    try { band.cue('weaponGet'); } catch { sfx('confirm'); }
    triggerHaptic('medium');
  }, []);
  /** Its step of the chain: the chest leaves its card. */
  const sendChest = useCallback((slot: number) => {
    const from = anchors.rect(`slot:${slot}`), to = anchors.rect('chest');
    if (reducedMotion || !from || !to) landChest();
    else setChestTrip({ from, to });
  }, [anchors, landChest, reducedMotion]);
  useEffect(() => {
    if (!chestNotice) return;
    const t = setTimeout(() => setChestNotice(false), CHEST_FLY.noticeMs);
    return () => clearTimeout(t);
  }, [chestNotice]);

  const handleMatch = useCallback((affectedCards: Card[]) => {
    if (!run || !fight || fight.status !== 'playing' || killCamRef.current) return;
    settleChainImmediately();
    setManualHintIds([]);
    setShieldNotice(false);

    const trio = affectedCards.slice(0, 3);
    const lesson = demoRef.current;
    if (lesson?.turning) return;
    const hpBefore = fight.foeHp;
    const timeBefore = fight.timeLeftMs;
    const heartsBefore = run.hearts;
    const bestBefore = run.stats.totalMatches >= SETS_BEFORE_BEST ? run.stats.biggestChainDamage : Infinity;
    const isCoopMatch = Boolean(coopRef.current?.isCoop);
    const usedHint =
      !lesson &&
      hintedCardIdsRef.current.length === 3 &&
      trio.length === 3 &&
      trio.every(c => hintedCardIdsRef.current.includes(c.id));
    hintedCardIdsRef.current = [];
    const played = lesson ? playDemoSet(lesson, run, fight, trio) : null;
    const matchPartySize = isCoopMatch ? Math.max(1, coopRef.current?.partySize ?? 1) : 1;
    const res = played?.result ?? resolveLabMatch(run, fight, trio, {
      hinted: usedHint,
      coopMode: isCoopMatch,
      partySize: matchPartySize,
    });
    if (!res.valid) return;
    if (!lesson && recorderRef.current) {
      recorderRef.current = recordLabAction(
        recorderRef.current,
        {
          type: 'MATCH',
          cards: trio,
          hinted: usedHint,
          ...(isCoopMatch ? { coopMode: true, partySize: matchPartySize } : {}),
          atMs: fight.elapsedMs,
        },
        { fight }
      );
    }
    livePick.judge(trio, true);
    if (played) { demoSetAtRef.current = Date.now(); setDemo(played.demo); }
    else if (keepsRef.current) countPractice(fight.activeAttributes);

    // In Co-Op, keep local fight alive at >= 1 HP until the Durable Object confirms lethal KO via FIGHT_ENDED
    // so both players enter KillCam & Shop in exact lockstep with zero false premature wins.
    const effectiveFoeDefeated = isCoopMatch ? false : res.foeDefeated;
    const rawSyncedFight: LabFightState =
      isCoopMatch && res.foeDefeated
        ? { ...res.fight, status: 'playing', foeHp: Math.max(1, res.fight.foeHp) }
        : res.fight;
    const syncedFight: LabFightState = rawSyncedFight.activeHintCardIds
      ? { ...rawSyncedFight, activeHintCardIds: undefined }
      : rawSyncedFight;

    // Report match damage, clock deltas & heart heals to Co-Op Durable Object!
    if (isCoopMatch && coopRef.current) {
      const topStep = [...res.steps].sort((a, b) => b.damageDelta - a.damageDelta)[0];
      const reportedDamage = clampCoopBossPhaseDamage(fight, res.totalDamage);
      if (reportedDamage > 0) {
        coopRef.current.reportMatchDamage({
          amount: reportedDamage,
          combo: syncedFight.streak,
          isRainbow: res.isRainbow,
          dominantSourceRef: topStep?.sourceRef,
        });
      }
      const rawGainedSec = (syncedFight.timeLeftMs - timeBefore) / 1000;
      const scaledGainedSec = rawGainedSec > 0 ? scaleCoopPartyTimeDelta(rawGainedSec, matchPartySize) : 0;
      if (scaledGainedSec > 0) coopRef.current.reportTimeDelta(scaledGainedSec);
      if (syncedFight.caged && !fight.caged) {
        coopRef.current.reportHearts(0, res.run.maxHearts, 0);
      } else if (res.run.hearts !== heartsBefore) {
        coopRef.current.reportHearts(res.run.hearts, res.run.maxHearts, syncedFight.streak);
      }
    }

    // A spike or a Brain can take the last heart: the board stands still first, as after a wrong pick.
    if (!isCoopMatch && !effectiveFoeDefeated && syncedFight.status === 'lost' && !lesson) {
      setDisplayHp(syncedFight.foeHp);
      sayFoeEvents(res.foeEvents ?? []);
      try { band.cue('hurt'); } catch { sfx('hurt'); }
      triggerHaptic('error');
      triggerBoardShake(7);
      triggerLabDefeatFreeze({ anchor: 'hearts', tag: 'NO HEARTS!', icon: 'lorc/broken-heart' }, res.run, syncedFight, 'hearts');
      return;
    }

    runRef.current = res.run;
    fightRef.current = syncedFight;
    setRun(res.run);
    setFight(syncedFight);
    // Persist immediately after every solo match — even before a multi-step KO chain finishes playing —
    // so pausing, reloading, or closing the app never loses a Set or a floor win.
    let precomputedWinRun: LabRunState | undefined;
    if (effectiveFoeDefeated && !lesson && !isCoopMatch) {
      precomputedWinRun = advanceAfterLabFloorWin(res.run, res.fight);
      pendingWinRunRef.current = { chainId: res.fight.lastChainId, nextRun: precomputedWinRun };
      if (keepsRef.current) {
        if (precomputedWinRun.phase === 'victory') winSummit(precomputedWinRun);
        saveLabRun(precomputedWinRun, null);
      }
    } else if (!lesson && !isCoopMatch && syncedFight.status === 'playing') {
      persistSoloClimbNow({ run: res.run, fight: syncedFight });
    }
    const prevSquadIdx = fight.squadIndex ?? 0;
    const nextSquadIdx = syncedFight.squadIndex ?? 0;
    const midSquadKo = !effectiveFoeDefeated && nextSquadIdx > prevSquadIdx ? res.squadKo : undefined;
    anchors.measure();
    chainNonceRef.current += 1;
    if (!lesson) {
      sayFoeEvents(midSquadKo ? (res.foeEvents ?? []).filter(e => e.type !== 'squad_member_ko') : (res.foeEvents ?? []));
    }

    nextNoticeRef.current = null;
    if (syncedFight.traitShiftBanner) {
      const heartGone = !lesson && (res.foeEvents ?? []).some(e => FOE_HURTS.has(e.type) && (e.heartsDelta ?? 0) < 0);
      if (heartGone) nextNoticeRef.current = syncedFight.traitShiftBanner;
      else setTraitShiftNotice(syncedFight.traitShiftBanner);
    }

    const steps = tellChainSafe(res.steps, res.run);
    // A chest found by the last blow needs no trip: it is opened in a moment.
    const chestStep = effectiveFoeDefeated || run.pendingTreasure ? undefined : steps.find(st => st.badge === LAB_CHEST_BADGE);
    let chestSent = !chestStep;
    if (chestStep) setChestTrip('soon');
    const chestGoes = () => {
      if (chestSent || !chestStep) return;
      chestSent = true;
      sendChest(chestStep.affectedSlots[0]);
    };
    if (steps.length === 0) {
      setDisplayHp(syncedFight.foeHp);
      setDisplaySquadIdx(nextSquadIdx);
      setKoVisualIdx(null);
      return;
    }

    // The number in the middle of the board. In a party your Set is measured against your part of the foe.
    const activeTargetMaxHp = fight.squadMaxHps?.[prevSquadIdx] ?? fight.foeMaxHp;
    const myFoeHp = Math.max(1, activeTargetMaxHp / (isCoopMatch ? Math.max(1, coopRef.current?.partySize ?? 1) : 1));
    const bigId = chainNonceRef.current;
    const showTotal = (idx: number, total: number, coins: number, final: boolean) => {
      if (total <= 0) return;
      const share = total / myFoeHp;
      const heat = bigHeat(share);
      if (final) {
        triggerHaptic(heat >= 3 ? 'heavy' : 'medium');
        if (heat >= 3 && !lesson) triggerHappytime();
      }
      else if (idx > 0 && steps[idx].damageDelta !== 0) triggerHaptic('light');
      setBigNumber({
        id: bigId, beat: idx, total, coins, combo: comboAtSafe(steps, idx, res.run), share, final, best: !lesson && total > bestBefore, ko: effectiveFoeDefeated, leaving: false,
        holdMs: effectiveFoeDefeated && !reducedMotion
          ? winWordsAtMs
          : fastMode ? BIG_NUMBER.holdFastMs
            : (heat >= 3 ? BIG_NUMBER.holdBigMs : BIG_NUMBER.holdMs) + Math.min(BIG_NUMBER.holdSeatsMaxMs, new Set(steps.map(st => st.sourceRef)).size * BIG_NUMBER.holdPerSeatMs),
      });
    };
    let totalShown = false;
    const showFinalTotal = () => {
      if (totalShown) return;
      totalShown = true;
      showTotal(steps.length - 1, res.totalDamage, res.totalCoins, true);
    };

    const playMidSquadKoHandoff = (immediate: boolean) => {
      if (!midSquadKo) {
        setDisplaySquadIdx(nextSquadIdx);
        setKoVisualIdx(null);
        return;
      }
      const koMsg = `${midSquadKo.name} KO! ${midSquadKo.remaining} ${midSquadKo.remaining === 1 ? 'foe' : 'foes'} left!`;
      if (immediate || reducedMotion) {
        setDisplaySquadIdx(nextSquadIdx);
        setKoVisualIdx(null);
        setTraitShiftNotice(koMsg);
        return;
      }
      setKoVisualIdx(prevSquadIdx);
      setTraitShiftNotice(koMsg);
      triggerHaptic('heavy');
      triggerBoardShake(7);
      anchors.bump('foe');
      try { band.cue('blast'); } catch { sfx('levelup'); }
      settleActionRef.current = () => {
        clearChainTimers();
        if (isCoopMatch) { showSharedHp(); return; }
        setDisplayHp(syncedFight.foeHp);
        setDisplaySquadIdx(nextSquadIdx);
        setKoVisualIdx(null);
      };
      const handoffTimer = setTimeout(() => {
        settleActionRef.current = null;
        setDisplaySquadIdx(nextSquadIdx);
        setKoVisualIdx(null);
      }, 420);
      chainTimersRef.current.push(handoffTimer);
    };

    const finalizeChain = (skipped = false) => {
      clearChainTimers();
      settleActionRef.current = null;
      setChainIdx(steps.length - 1);
      setChainPlaying(false);
      setActiveStepStrideMs(undefined);
      if (isCoopMatch) showSharedHp();
      else setDisplayHp(syncedFight.foeHp);
      showFinalTotal();
      chestGoes();
      if (effectiveFoeDefeated && !killCamRef.current) {
        // Player skipped midway or 1-step KO — fire finishing explosion + real slow-mo KillCam!
        const finalStep = steps[steps.length - 1];
        emitStepDopamine(finalStep, steps.length - 1, syncedFight.board.length, true, res.isRainbow);
        triggerLabKillCam(res, precomputedWinRun);
      } else {
        playMidSquadKoHandoff(skipped);
      }
    };

    if (reducedMotion || steps.length === 1) {
      // All at once: the hit as a whole, not its first beat.
      playCascadeStepAudio(res.steps[0], 0, res.steps.length, {
        streak: syncedFight.streak,
        isRainbow: res.isRainbow,
        fighter: res.run.fighter,
        pitchStep: 1,
      });
      const shakeAmp = emitStepDopamine(res.steps[0], 0, syncedFight.board.length, effectiveFoeDefeated, res.isRainbow);
      if (shakeAmp > 0) triggerBoardShake(shakeAmp);
      setHitNonce(n => n + 1);
      setLastHitDmg(res.totalDamage);
      clearChainTimers();
      settleActionRef.current = null;
      setChainIdx(steps.length - 1);
      setChainPlaying(false);
      setActiveStepStrideMs(undefined);
      setDisplayHp(syncedFight.foeHp);
      showFinalTotal();
      chestGoes();
      if (effectiveFoeDefeated) {
        triggerLabKillCam(res, precomputedWinRun);
      } else {
        playMidSquadKoHandoff(Boolean(reducedMotion));
      }
      return;
    }

    setChainPlaying(true);
    settleActionRef.current = () => finalizeChain(true);
    const schedule = computeAdaptiveChainSchedule(steps, fastMode);
    let cumDmg = 0;
    let cumLanded = 0;
    let cumCoins = 0;
    const allLands = steps.reduce((sum, step) => sum + landsOf(step), 0);
    if (isCoopMatch) toLandRef.current = allLands;

    steps.forEach((step, idx) => {
      const dmgAtStep = (cumDmg += step.damageDelta);
      const landed = landsOf(step);
      const landedAtStep = (cumLanded += landed);
      const coinsAtStep = (cumCoins += step.coinsDelta);
      const isFinishingStep = effectiveFoeDefeated && idx === steps.length - 1;
      const stepStride = schedule.stridesMs[idx];
      const pitchStep = schedule.pitchSteps[idx];
      const t = setTimeout(() => {
        setChainIdx(idx);
        setActiveStepStrideMs(stepStride);
        if (idx === steps.length - 1) showFinalTotal();
        else showTotal(idx, dmgAtStep, coinsAtStep, false);
        if (step === chestStep) chestGoes();
        if (isCoopMatch) { toLandRef.current = Math.max(0, allLands - landedAtStep); showSharedHp(); }
        else setDisplayHp(Math.max((played || midSquadKo) ? syncedFight.foeHp : 0, hpBefore - landedAtStep));
        if (shouldPlayChainStepAudio(idx, steps.length, stepStride, step)) {
          playCascadeStepAudio(step, idx, steps.length, {
            streak: syncedFight.streak,
            isRainbow: res.isRainbow,
            fighter: res.run.fighter,
            pitchStep,
          });
        }
        const shakeAmp = emitStepDopamine(step, idx, syncedFight.board.length, isFinishingStep, res.isRainbow);
        if (landed > 0) {
          setHitNonce(n => n + 1);
          setLastHitDmg(landed);
        }
        if (shakeAmp > 0) triggerBoardShake(shakeAmp);
        if (isFinishingStep) {
          // Immediately engage KillCamOverlay so its ~160ms normal-speed lead catches these fresh explosion particles in bullet-time slow-mo!
          clearChainTimers();
          settleActionRef.current = null;
          setChainPlaying(false);
          setActiveStepStrideMs(undefined);
          setDisplayHp(0);
          triggerLabKillCam(res, precomputedWinRun);
        } else if (idx === steps.length - 1) {
          const endTimer = setTimeout(() => finalizeChain(false), fastMode ? 90 : Math.min(200, Math.max(90, stepStride)));
          chainTimersRef.current.push(endTimer);
        }
      }, schedule.delaysMs[idx]);
      chainTimersRef.current.push(t);
    });
  }, [run, fight, fastMode, reducedMotion, anchors, clearChainTimers, emitStepDopamine, persistSoloClimbNow, winWordsAtMs, sayFoeEvents, sendChest, settleChainImmediately, showSharedHp, triggerBoardShake, triggerLabDefeatFreeze, triggerLabKillCam]);

  const handleInvalidSelection = useCallback((trio: Card[]) => {
    if (!run || !fight || fight.status !== 'playing' || fight.caged || defeatFreezeRef.current) return;
    livePick.judge(trio, false);
    const why = MissSheetStorage.get() ? missOf(trio, fight.activeAttributes) : null;
    if (demoRef.current) {
      setMiss(why);
      // Nothing to lose here: say what the three cards were. After a second miss in a row, light three that work.
      const again = demoRef.current.tone === 'oops';
      setDemo(demoMistake(demoRef.current, trio));
      if (again) setManualHintIds((demoAnswer(demoRef.current, fight.board) ?? []).map(c => c.id));
      return;
    }
    const isCoopMistake = Boolean(coopRef.current?.isCoop);
    const mistakePartySize = isCoopMistake ? Math.max(1, coopRef.current?.partySize ?? 1) : 1;
    const res = applyLabMistake(run, fight, {
      isCoop: isCoopMistake,
      partySize: mistakePartySize,
    });
    if (recorderRef.current) {
      recorderRef.current = recordLabAction(
        recorderRef.current,
        { type: 'MISTAKE', isCoop: isCoopMistake, partySize: mistakePartySize, atMs: fight.elapsedMs },
        { fight }
      );
    }
    if (isCoopMistake && coopRef.current) {
      coopRef.current.reportHearts(res.run.hearts, res.run.maxHearts, 0);
      // The clock is shared, so scale per-player Clock Thief drain by party size.
      const rawStolenSec = (fight.timeLeftMs - res.fight.timeLeftMs) / 1000;
      const scaledStolenSec = rawStolenSec > 0 ? scaleCoopPartyTimeDelta(-rawStolenSec, mistakePartySize) : 0;
      if (scaledStolenSec < 0) coopRef.current.reportTimeDelta(scaledStolenSec);
    }
    sayFoeEvents((res.events ?? []).filter(e => e.type === 'clock_thief'));
    // Alone the last heart ends the climb first. In a party it means waiting for a friend: time enough to read.
    if (res.defeated) fatalMissRef.current = why;
    else setMiss(why);
    if (res.shielded) {
      runRef.current = res.run;
      fightRef.current = res.fight;
      setRun(res.run);
      setFight(res.fight);
      persistSoloClimbNow({ run: res.run, fight: res.fight });
      try { band.cue('shield'); } catch { sfx('confirm'); }
      triggerHaptic('medium');
      setShieldNotice(true);
    } else if (res.phoenixSaved) {
      const phoenixBlast = res.fight.foeHp < fight.foeHp ? fight.foeHp - res.fight.foeHp : 0;
      if (isCoopMistake && phoenixBlast > 0) {
        const clampedBlast = clampCoopBossPhaseDamage(fight, phoenixBlast);
        if (clampedBlast > 0) {
          coopRef.current?.reportMatchDamage({ amount: clampedBlast, combo: 0, isRainbow: false, dominantSourceRef: 'relic:phoenix-feather' });
        }
      }
      runRef.current = res.run;
      fightRef.current = res.fight;
      setRun(res.run);
      setFight(res.fight);
      setDisplayHp(res.fight.foeHp);
      setDisplaySquadIdx(res.fight.squadIndex ?? 0);
      if (res.fight.traitShifted && !fight.traitShifted && res.fight.traitShiftBanner) {
        setTraitShiftNotice(res.fight.traitShiftBanner);
      }
      try { band.cue('blast', { popDelaysMs: [0], popSlots: [4] }); } catch { sfx('confirm'); }
      triggerHaptic('heavy');
      triggerBoardShake(7);
      showTransientCoopToast(res.run.relics.includes('nine-lives') && res.fight.nineLivesUsedThisFight && !fight.nineLivesUsedThisFight ? 'Nine Lives: back on your feet!' : 'Phoenix Feather: back with 1 heart!');
      if (!isCoopMistake && res.fight.status === 'won') {
        triggerLabKillCam({
          valid: true,
          run: res.run,
          fight: res.fight,
          steps: res.fight.lastChain,
          totalDamage: Math.max(1, phoenixBlast),
          totalCoins: 0,
          foeDefeated: true,
          isRainbow: false,
        });
      } else {
        persistSoloClimbNow({ run: res.run, fight: res.fight });
      }
    } else if (res.caged) {
      runRef.current = res.run;
      fightRef.current = res.fight;
      setRun(res.run);
      setFight(res.fight);
      try { band.cue('hurt'); } catch { sfx('hurt'); }
      triggerHaptic('error');
      triggerBoardShake(6);
    } else {
      try { band.cue('hurt'); } catch { sfx('hurt'); }
      triggerHaptic('error');
      triggerBoardShake(6);
      const snowHitMult =
        getLabWeaponEvoBranch(run, 'snowball') === 'B'
          ? atLv(WEAPON_UPGRADES.snowball.evoBHitMult, getLabWeaponLevel(run, 'snowball'))
          : 1;
      const melted =
        Math.round((run.attrs.snowballDmg ?? 0) * snowHitMult) -
        Math.round((res.run.attrs.snowballDmg ?? 0) * snowHitMult);
      const crystal = run.relics.includes('flawless-crystal') && (fight.flawlessStacks ?? 0) > 0;
      if (!res.defeated && (melted > 0 || crystal)) {
        showTransientCoopToast([melted > 0 ? `${weaponStepNameSafe(run, 'snowball')} melts: −${melted} damage` : '', crystal ? 'Flawless Crystal starts again' : ''].filter(Boolean).join('. '));
      }
      if (res.defeated) {
        triggerLabDefeatFreeze(
          { anchor: 'hearts', tag: 'NO HEARTS!', icon: 'lorc/broken-heart' },
          res.run,
          res.fight,
          'hearts'
        );
      } else {
        runRef.current = res.run;
        fightRef.current = res.fight;
        setRun(res.run);
        setFight(res.fight);
        persistSoloClimbNow({ run: res.run, fight: res.fight });
      }
    }
  }, [run, fight, persistSoloClimbNow, sayFoeEvents, showTransientCoopToast, triggerBoardShake, triggerLabDefeatFreeze, triggerLabKillCam]);

  // The demo turns its own pages, and lights a card at a time for anyone who is still looking.
  const demoTurning = Boolean(demo?.turning);
  useEffect(() => {
    if (!demoTurning || chainPlaying) return;
    // The ticks of the last Set keep their full time too.
    const wait = demoRef.current?.quiz ? DEMO_PRIZE_MS : Math.max(DEMO_TURN_MS, demoSetAtRef.current + DEMO_TICKS_MS - Date.now());
    const t = setTimeout(() => {
      const d = demoRef.current, curRun = runRef.current, curFight = fightRef.current;
      if (!d?.turning || !curRun || !curFight) return;
      const next = turnDemoPage(d, curRun, curFight);
      setDemo(next.demo);
      setRun(next.run);
      setFight(next.fight);
      setBigNumber(null);
      try { band.cue(next.run.weapons.length > curRun.weapons.length ? 'levelUp' : 'twinkle'); } catch { sfx('confirm'); }
      if (next.run.weapons.length > curRun.weapons.length) setTimeout(() => anchors.measure(), 60);
    }, wait);
    return () => clearTimeout(t);
  }, [demoTurning, chainPlaying, anchors]);
  const demoQuiz = Boolean(demo?.quiz);
  const demoBeat = demo ? `${demo.lesson}:${demo.sets}` : null;
  useEffect(() => {
    if (!demoBeat || demoQuiz || demoTurning || chainPlaying || isKillCamActive || !appActive) return;
    const timers = DEMO_HELP_MS.map((ms, i) => setTimeout(() => {
      const d = demoRef.current, curFight = fightRef.current;
      if (!d || !curFight || curFight.status !== 'playing') return;
      const answer = demoAnswer(d, curFight.board);
      if (answer) setManualHintIds(prev => (prev.length > i ? prev : answer.slice(0, i + 1).map(c => c.id)));
    }, ms));
    return () => timers.forEach(clearTimeout);
  }, [demoBeat, demoQuiz, demoTurning, chainPlaying, isKillCamActive, appActive]);
  const skipDemo = useCallback(() => {
    if (killCamRef.current) return;
    sfx('click');
    clearChainTimers();
    settleActionRef.current = null;
    setChainPlaying(false);
    const curRun = runRef.current, curFight = fightRef.current;
    if (curRun && curFight && curFight.matches > 0) {
      stageLabFight(curRun, curFight, {
        outcome: 'left',
        endReason: 'left',
        isCoop: false,
        coopPartySize: 1,
        coopPartnerHeroes: [],
      });
    }
    commitLabFight('lab_demo_skip');
    finishDemo(false);
  }, [clearChainTimers, finishDemo]);

  const handleUseHint = useCallback(() => {
    if (!run || !fight || run.hints <= 0 || fight.status !== 'playing' || fight.caged) return;
    const dareRt = (fight as LabFightRuntimeState).dareRuntime ?? (run as LabRunRuntimeState).dareRuntime;
    if (!canUseHintWithDare(dareRt)) return;
    // Never burn a 2nd Hint when a valid 3-card Set is already highlighted on the current board.
    if (manualHintIds.length === 3) {
      const boardById = new Map(fight.board.map(c => [c.id, c]));
      const activeHintCards = manualHintIds.map(id => boardById.get(id)).filter((c): c is Card => Boolean(c));
      if (activeHintCards.length === 3 && findValidLabSets(activeHintCards, fight.activeAttributes).length > 0) {
        return;
      }
    }
    const orchardFreeSets = findValidLabSets(fight.board, fight.activeAttributes, { avoidOrchard: true });
    const sets = orchardFreeSets.length > 0 ? orchardFreeSets : findValidLabSets(fight.board, fight.activeAttributes);
    const chosenSet = pickLabHintSet(fight, run, sets);
    if (!chosenSet) return;
    try { band.cue('hint'); } catch { sfx('hint'); }
    const ids = chosenSet.map(c => c.id);
    if (recorderRef.current) {
      const hintSlots = chosenSet.map(c => fight.board.findIndex(bc => bc.id === c.id));
      recorderRef.current = recordLabAction(
        recorderRef.current,
        {
          type: 'HINT',
          ...(hintSlots.length === 3 && hintSlots.every(i => i >= 0)
            ? { slots: [hintSlots[0], hintSlots[1], hintSlots[2]] as [number, number, number] }
            : {}),
          atMs: fight.elapsedMs,
        },
        { fight }
      );
    }
    hintedCardIdsRef.current = ids;
    setManualHintIds(ids);
    const nextRun: LabRunState = { ...run, hints: Math.max(0, run.hints - 1) };
    const nextFight: LabFightState = { ...fight, hintsUsed: fight.hintsUsed + 1, activeHintCardIds: ids };
    runRef.current = nextRun;
    fightRef.current = nextFight;
    setRun(nextRun);
    setFight(nextFight);
    persistSoloClimbNow({ run: nextRun, fight: nextFight });
  }, [run, fight, manualHintIds, persistSoloClimbNow]);

  const climbOn = useCallback(() => {
    if (!run) return;
    if (coopRef.current?.isCoop) {
      sfx('confirm');
      coopRef.current.syncBuildState(run);
      coopRef.current.setShopReady(!coopRef.current.localReadyInShop);
      return;
    }
    syncStagedLabPostShop(lastFightId ?? getLastLabFightId(), run, { leftInShop: false });
    commitLabFight('lab_next_floor');
    sfx('confirm');
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    setDefeatFreeze(null);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    killCamRef.current = null;
    pendingWinRunRef.current = null;
    clearedRunRef.current = false;
    setKillCam(null);
    setDrawerTab(null);
    setManualEvoOpen(false);
    setDismissedFreeEvoFloor(null);
    rewardedRetryUsedRef.current = false;
    setRewardedAdNotice(null);
    const startOpts: LabReplayStartOpts = {
      forceHiddenChestSlot: devForceHiddenChestSlot,
    };
    const { run: nextRun, fight: nextFight } = startLabFloor(run, startOpts);
    startFloorRecorder(run, startOpts);
    runRef.current = nextRun;
    fightRef.current = nextFight;
    lastFightSaveElapsedMsRef.current = nextFight.elapsedMs;
    if (keepsRef.current) saveLabRun(nextRun, nextFight);
    setRun(nextRun);
    setFight(nextFight);
    setDisplayHp(nextFight.foeHp);
    setChainIdx(-1);
    setChainPlaying(false);
    setActiveStepStrideMs(undefined);
    setBigNumber(null);
    setManualHintIds([]);
    hintedCardIdsRef.current = [];
    setShieldNotice(false);
    setLastFightId(null);
    setFunRating(null);
    setFunTags([]);
    setDopamineBursts([]);
    setImpactStamps([]);
    setTraitShiftNotice(null);
  }, [run, lastFightId, clearChainTimers, clearKillCamTimer, devForceHiddenChestSlot, startFloorRecorder, victoryZoom]);

  const handleStartNextFloor = useCallback(() => {
    if (!run) return;
    // Taking "ready" back never opens a lesson.
    if (coopRef.current?.isCoop && coopRef.current.localReadyInShop) { climbOn(); return; }
    const foeKey = `${run.runId}:${run.floor}`;
    const meetFoe = () => {
      if (metFoeRef.current === foeKey || !foeHasSomethingToSay(run)) { climbOn(); return; }
      sfx('click');
      setFoeScreen('next');
    };
    withLesson(floorTraits(run.floor, run.difficulty, run.floorTraitPlan), run.floor, meetFoe);
  }, [run, climbOn, withLesson]);

  const executeRetryFloor = useCallback((grantExtraRetry = false) => {
    if (!run || coopRef.current?.isCoop) return;
    const retrySource = grantExtraRetry ? { ...run, retriesLeft: (run.retriesLeft ?? 0) + 1 } : run;
    const retryPreRun = prepareRetryLabFloorRun(retrySource);
    if (!retryPreRun) return;
    const startOpts: LabReplayStartOpts = { preserveEntrySnapshot: true };
    const retried = startLabFloor(retryPreRun, startOpts);
    startFloorRecorder(retryPreRun, startOpts);
    commitLabFight('lab_retry_floor');
    sfx('confirm');
    spotlight?.dismissTransient();
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    setDefeatFreeze(null);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    killCamRef.current = null;
    pendingWinRunRef.current = null;
    clearedRunRef.current = false;
    setKillCam(null);
    setDrawerTab(null);
    setManualEvoOpen(false);
    // Keep `rewardedRetryUsedRef` set across a rewarded retry floor so dying or tapping
    // "New climb" right after never stacks a midgame ad between the same two floors.
    if (!grantExtraRetry) rewardedRetryUsedRef.current = false;
    setRewardedAdNotice(null);
    runRef.current = retried.run;
    fightRef.current = retried.fight;
    lastFightSaveElapsedMsRef.current = retried.fight.elapsedMs;
    if (keepsRef.current) saveLabRun(retried.run, retried.fight);
    setRun(retried.run);
    setFight(retried.fight);
    setDisplayHp(retried.fight.foeHp);
    setDisplaySquadIdx(retried.fight.squadIndex ?? 0);
    setKoVisualIdx(null);
    setChainIdx(-1);
    setChainPlaying(false);
    setActiveStepStrideMs(undefined);
    setBigNumber(null);
    setManualHintIds([]);
    hintedCardIdsRef.current = [];
    setShieldNotice(false);
    setLastFightId(null);
    setFunRating(null);
    setFunTags([]);
    setDopamineBursts([]);
    setImpactStamps([]);
    setTraitShiftNotice(null);
  }, [run, spotlight, clearChainTimers, clearKillCamTimer, startFloorRecorder, victoryZoom]);

  const runWithOptionalMidgameAd = useCallback((action: () => void, opts?: { skipAd?: boolean }) => {
    if (!isCrazyGamesBuild() || coopRef.current?.isCoop || demoRef.current || opts?.skipAd || rewardedRetryUsedRef.current) {
      rewardedRetryUsedRef.current = false;
      action();
      return;
    }
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    setAdBusy(true);
    void requestMidgameAd().finally(() => {
      adBusyRef.current = false;
      setAdBusy(false);
      rewardedRetryUsedRef.current = false;
      action();
    });
  }, []);

  const handleRetryFloor = useCallback(() => {
    const party = coopRef.current;
    if (party?.isCoop) {
      const snap = party.snapshot;
      if (!run || !party.isHost || !snap || snap.phase !== 'defeat') return;
      sfx('confirm');
      const enemy = pickCoopEnemyForFloor(run.floor, labDifficultyFromWire(snap), snap.seed);
      party.startFloorFight({
        floor: run.floor,
        foeName: enemy.name,
        foeMaxHp: computeCoopFloorBossHp(enemy.hp, snap.players, party.localPlayerId, run.relics),
        timerSec: enemy.timerSec,
      });
      return;
    }
    runWithOptionalMidgameAd(() => executeRetryFloor(false));
  }, [run, executeRetryFloor, runWithOptionalMidgameAd]);

  const handleRewardedRetryFloor = useCallback(() => {
    if (!isCrazyGamesBuild() || !run || coopRef.current?.isCoop || demoRef.current || adBusyRef.current) return;
    if (rewardedRetryUsedRunId === run.runId) return;
    adBusyRef.current = true;
    setAdBusy(true);
    setRewardedAdNotice(null);
    void requestRewardedAd().then((outcome) => {
      adBusyRef.current = false;
      setAdBusy(false);
      // Grant +1 retry strictly in `adFinished` (`outcome.completed === true`), NEVER in `adError`.
      if (outcome.completed) {
        rewardedRetryUsedRef.current = true;
        setRewardedRetryUsedRunId(run.runId);
        executeRetryFloor(true);
      } else if (outcome.errorCode && outcome.errorCode !== 'adsDisabled' && outcome.errorCode !== 'adblock') {
        setRewardedAdNotice('No ad available right now');
      }
    });
  }, [executeRetryFloor, rewardedRetryUsedRunId, run]);

  /** Who climbed and what they did, for the end screen. Your own numbers include the floor you fell on. */
  const endCrew = useMemo<readonly CrewClimber[]>(() => {
    if (!run || (run.phase !== 'victory' && run.phase !== 'defeat')) return [];
    if (devBoot?.crew) return devBoot.crew;
    const mine = run.phase === 'defeat' && fight ? addFloorToStats(run.stats, fight) : run.stats;
    const stats = { ...mine, coinsEarned: run.attrs.totalCoinsEarned };
    if (coop.isCoop && coop.crew.length > 0) return coop.crew.map(c => (c.isLocal ? { ...c, stats } : c));
    return [{ id: 'you', name: run.fighter, hero: run.fighter, isLocal: true, color: '#2D8A8A', stats }];
  }, [run, fight, coop.isCoop, coop.crew, devBoot]);

  const climbDamageStory = useMemo(
    () => (run ? buildLabClimbDamageStory(run, fight) : null),
    [run, fight]
  );

  const resolvedAllyVolleys = useMemo(
    () =>
      coop.isCoop
        ? coop.allyVolleys.map(v => buildCoopAllyStagePayload(v, anchors)).filter((x): x is NonNullable<typeof x> => Boolean(x))
        : [],
    [coop.isCoop, coop.allyVolleys, anchors]
  );

  const friendsInFight: CoopAllyStatus[] = useMemo(
    () =>
      coop.allyPlayers.map(a => ({
        playerId: a.playerId,
        fighter: a.fighter,
        name: a.name,
        hearts: a.hearts,
        maxHearts: a.maxHearts,
        caged: Boolean(a.caged),
        rescueProgress: a.rescueProgress ?? 0,
        rescueNeeded: a.rescueNeeded ?? 3,
        connected: a.connected,
        combo: a.combo,
        wardrobe: toWireWardrobe(a.wardrobe),
      })),
    [coop.allyPlayers]
  );

  const friendHits = useMemo(() => coop.allyVolleys.map(v => ({ id: v.id, playerId: v.allyPlayerId, amount: Math.round(v.amount) })), [coop.allyVolleys]);
  /** A gift goes to the friend who needs it most: a heart for whoever has lost one, else a card of every color. */
  const gift = useMemo(() => {
    if (!coop.canSendGift) return null;
    const open = coop.allyPlayers.filter(a => a.connected && !a.caged).sort((a, b) => a.hearts - b.hearts);
    const hurt = open.find(a => a.hearts < a.maxHearts);
    return hurt ? { kind: 'heal' as const, to: hurt } : open[0] ? { kind: 'wild_card' as const, to: open[0] } : null;
  }, [coop.canSendGift, coop.allyPlayers]);

  const liveStats = useMemo(() => (run ? computeLabLiveStats(run, fight) : null), [run, fight]);
  const lastChain = fight?.lastChain;
  const toldChain = useMemo(() => tellChainSafe(lastChain ?? [], run ?? undefined), [lastChain, run]);
  const activeStep: ChainStep | null = useMemo(() => {
    return toldChain[chainIdx] ?? null;
  }, [toldChain, chainIdx]);
  /** What is happening on the cards: a reason for the number leaves them as they were. */
  const stepOnCards = useMemo(() => (chainPlaying ? toldChain.slice(0, chainIdx + 1).reverse().find(st => st.kind !== 'boost' || landsOf(st) > 0) ?? null : null), [toldChain, chainIdx, chainPlaying]);
  const livePlayingStep: ChainStep | null = chainPlaying ? activeStep : null;

  // Live Bomb / Lethal Trap countdown seconds keyed by board slot index (undefined when none active!)
  const bombCountdowns = useMemo<Readonly<Record<number, number>> | undefined>(() => {
    if (!fight || phase !== 'fight') return undefined;
    const rtFight = fight as LabFightRuntimeState;
    const bombs = rtFight.enemyRuntime?.activeBombs;
    const dareRt = rtFight.dareRuntime ?? (run as LabRunRuntimeState | null)?.dareRuntime;
    const bombedChest = dareRt?.bombedChest;
    const lethalTrap = dareRt?.lethalTrap;
    const devBombs = initialDevBombsRef.current;
    const out: Record<number, number> = {};
    if (bombs) {
      for (const b of bombs) {
        out[b.slot] = Math.max(0, Math.ceil((b.armedAtMs + b.fuseMs - fight.elapsedMs) / 1000));
      }
    }
    if (devBombs.length > 0) {
      for (const b of devBombs) {
        if (out[b.slot] === undefined && fight.board[b.slot]?.isTrapBomb) {
          out[b.slot] = Math.max(1, Math.ceil((b.armedAtMs + b.fuseMs - fight.elapsedMs) / 1000));
        }
      }
    }
    if (bombedChest) {
      out[bombedChest.slot] = Math.max(0, Math.ceil((bombedChest.armedAtMs + bombedChest.fuseMs - fight.elapsedMs) / 1000));
    }
    if (lethalTrap) {
      out[lethalTrap.slot] = Math.max(0, Math.ceil((lethalTrap.armedAtMs + lethalTrap.fuseMs - fight.elapsedMs) / 1000));
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }, [fight, run, phase]);


  // ── Spotlight Coach Integration (Auto-Piñata, Marked Cards, Shop Intro, Free Evo, Retries!) ──
  const spotlightSpeaker = run?.fighter ?? selectedFighter;
  const setSpotlightSpeaker = spotlight?.setSpeaker;
  const dismissSpotlightTransient = spotlight?.dismissTransient;

  useEffect(() => {
    setSpotlightSpeaker?.(spotlightSpeaker);
  }, [setSpotlightSpeaker, spotlightSpeaker]);

  useEffect(() => {
    dismissSpotlightTransient?.();
  }, [phase, dismissSpotlightTransient]);

  useEffect(() => () => {
    dismissSpotlightTransient?.();
  }, [dismissSpotlightTransient]);

  const pinataSlotIdx = useMemo(() => {
    if (!fight || phase !== 'fight') return -1;
    return fight.board.findIndex(c => (c.bounty ?? 0) > 0 && (c.health ?? 1) > 1);
  }, [fight, phase]);

  const markedSlotIdx = useMemo(() => {
    if (!fight || phase !== 'fight') return -1;
    return fight.board.findIndex(c => isLabCardMarked(c) && !((c.bounty ?? 0) > 0 && (c.health ?? 1) > 1));
  }, [fight, phase]);

  const hiddenChestSlotIdx = useMemo(() => {
    if (!fight || phase !== 'fight') return -1;
    return typeof fight.hiddenChestSlot === 'number' && fight.hiddenChestSlot >= 0 ? fight.hiddenChestSlot : -1;
  }, [fight, phase]);

  const measureLabSlotRect = useCallback(async (slotIdx: number): Promise<TargetRect | null> => {
    if (slotIdx < 0) return null;
    if (typeof anchors.measureLive === 'function') {
      const live = await anchors.measureLive(`slot:${slotIdx}`);
      if (live && live.width > 0 && live.height > 0) return live;
    }
    const local = anchors.rect(`slot:${slotIdx}`);
    if (!local || local.w <= 0 || local.h <= 0) {
      anchors.measure();
      return null;
    }
    const origin = await measureViewWindowRect(stageOriginRef.current, 0, false);
    return origin ? { x: origin.x + local.x, y: origin.y + local.y, width: local.w, height: local.h } : null;
  }, [anchors]);

  useSpotlightTarget('lab:card-pinata', {
    enabled: phase === 'fight' && pinataSlotIdx >= 0,
    measure: () => measureLabSlotRect(pinataSlotIdx),
  });
  useSpotlightTarget('lab:card-marked', {
    enabled: phase === 'fight' && markedSlotIdx >= 0,
    measure: () => measureLabSlotRect(markedSlotIdx),
  });
  useSpotlightTarget('lab:card-hidden-chest', {
    enabled: phase === 'fight' && hiddenChestSlotIdx >= 0,
    measure: () => measureLabSlotRect(hiddenChestSlotIdx),
  });

  const unevolvedShopWeapons = useMemo(() => {
    if (!run) return [];
    const opticsOn = run.relics.includes('pure-optics-rig');
    return unevolvedOwnedWeaponIds(run).filter(id => !(opticsOn && PURE_OPTICS_BLOCKED_WEAPONS.has(id)));
  }, [run]);
  const showEvoWindow = Boolean(
    run &&
      run.phase === 'shop' &&
      unevolvedShopWeapons.length > 0 &&
      (manualEvoOpen || (run.freeEvoTokens > 0 && dismissedFreeEvoFloor !== run.floor))
  );

  // Trigger in-fight board spotlights (Auto-Piñata & Marked Bonus Cards — keyed on structural fight fields, NOT 250ms timer ticks!)
  const fightStatus = fight?.status ?? null;
  const fightFloor = fight?.floor ?? 0;
  const fightMatches = fight?.matches ?? 0;
  const spotlightActive = Boolean(spotlight?.isActive);
  const triggerSpotlightTour = spotlight?.triggerTour;
  const seenSpotlightIds = spotlight?.persisted.seenIds;

  useEffect(() => {
    if (!triggerSpotlightTour || demoRef.current || phase !== 'fight' || fightStatus !== 'playing') return;
    if (chainPlaying || isKillCamActive || Boolean(defeatFreeze) || drawerTab !== null || miss || paused || itemExplain.isOpen || spotlightActive) return;
    // First the rule, then the extras.
    if (newcomer && fightMatches < 2) return;
    const seen = (id: string) => Boolean(seenSpotlightIds?.includes(id)) || SpotlightStorage.hasSeen(id);
    if (hiddenChestSlotIdx >= 0 && !seen('lab_hidden_chest')) {
      const t = setTimeout(() => {
        anchors.measure();
        triggerSpotlightTour('lab_hidden_chest', { speaker: spotlightSpeaker, nonBlocking: coop.isCoop });
      }, 260);
      return () => clearTimeout(t);
    }
    if (pinataSlotIdx >= 0 && !seen('lab_pinata_auto')) {
      const t = setTimeout(() => {
        anchors.measure();
        triggerSpotlightTour('lab_pinata_auto', { speaker: spotlightSpeaker, nonBlocking: coop.isCoop });
      }, 280);
      return () => clearTimeout(t);
    }
    if (markedSlotIdx >= 0 && !seen('lab_marked_card')) {
      const t = setTimeout(() => {
        anchors.measure();
        triggerSpotlightTour('lab_marked_card', { speaker: spotlightSpeaker, nonBlocking: coop.isCoop });
      }, 320);
      return () => clearTimeout(t);
    }
  }, [
    triggerSpotlightTour, seenSpotlightIds, phase, fightStatus, fightFloor, fightMatches,
    chainPlaying, isKillCamActive, defeatFreeze, drawerTab, miss, paused, itemExplain.isOpen, spotlightActive,
    hiddenChestSlotIdx, pinataSlotIdx, markedSlotIdx, anchors, spotlightSpeaker, coop.isCoop, newcomer,
  ]);

  // Trigger Shop, Dedicated Free Evo, and Defeat Retry spotlights once on first encounter!
  const runPhase = run?.phase ?? null;
  const runFloor = run?.floor ?? 0;
  const runFreeEvoTokens = run?.freeEvoTokens ?? 0;
  const runRetriesLeft = run?.retriesLeft ?? 0;
  const runFighter = run?.fighter ?? selectedFighter;
  const lessonOpen = lesson !== null;
  /** The first Shop stays a simple one until you leave it. */
  const [firstShopFloor, setFirstShopFloor] = useState(0);
  const firstShop = runPhase === 'shop' && !SpotlightStorage.isDisabled() && (firstShopFloor === runFloor || !SpotlightStorage.hasSeen('lab_shop_intro'));
  const runCoins = run?.coins ?? 0;
  const shopTooDear = Boolean(run?.shop?.offers.some(o => !o.sold && !o.locked && o.price > runCoins));
  const shopOnboardingStage: 1 | 2 | 3 = firstShop ? 1 : getSummitOnboardingStage(progress, run?.difficulty ?? difficulty);
  const shopCanAutoBuy = Boolean(run && runPhase === 'shop' && canAutoBuyNow(run, shopOnboardingStage));
  /**
   * A floor won right here opens the win screen, and the chest and the Shop wait behind it. A climb that is picked up
   * again in its Shop, or a party that has moved on, has nothing to celebrate.
   */
  const [phaseBefore, setPhaseBefore] = useState(runPhase);
  const [winOpen, setWinOpen] = useState(devBoot?.screen === 'win');
  if (runPhase !== phaseBefore) {
    setPhaseBefore(runPhase);
    setWinOpen(phaseBefore === 'fight' && runPhase === 'shop' && Boolean(run?.lastVictory));
  }
  /** The win, a chest to open and the next foe stand before everything the Shop has to say. */
  const shopCovered = winOpen || foeScreen !== null || Boolean(run?.phase === 'shop' && run.pendingTreasure);

  useEffect(() => {
    if (!triggerSpotlightTour || !runPhase || spotlightActive || shopCovered) return;
    const seen = (id: string) => Boolean(seenSpotlightIds?.includes(id)) || SpotlightStorage.hasSeen(id);
    if (runPhase === 'shop' && showEvoWindow && runFreeEvoTokens > 0 && !seen('lab_evo_intro')) {
      const t = setTimeout(() => {
        triggerSpotlightTour('lab_evo_intro', { speaker: runFighter });
      }, 220);
      return () => clearTimeout(t);
    }
    if (runPhase === 'shop' && !showEvoWindow && !lessonOpen && !seen('lab_shop_intro')) {
      const t = setTimeout(() => {
        if (!triggerSpotlightTour('lab_shop_intro', { speaker: runFighter, bodyOverride: `You have ${runCoins} coins.` })) return;
        setFirstShopFloor(runFloor);
      }, 260);
      return () => clearTimeout(t);
    }
    if (runPhase === 'shop' && !showEvoWindow && !lessonOpen && !firstShop && shopCanAutoBuy && !seen('lab_shop_auto_buy')) {
      const t = setTimeout(() => { triggerSpotlightTour('lab_shop_auto_buy', { speaker: runFighter }); }, 260);
      return () => clearTimeout(t);
    }
    if (runPhase === 'shop' && !showEvoWindow && !lessonOpen && !firstShop && shopOnboardingStage >= 2 && shopTooDear && !seen('lab_shop_lock')) {
      const t = setTimeout(() => { triggerSpotlightTour('lab_shop_lock', { speaker: runFighter }); }, 260);
      return () => clearTimeout(t);
    }
    if (runPhase === 'defeat' && !miss && !coop.isCoop && runRetriesLeft > 0 && !seen('lab_floor_retry')) {
      const t = setTimeout(() => {
        triggerSpotlightTour('lab_floor_retry', { speaker: runFighter });
      }, 240);
      return () => clearTimeout(t);
    }
  }, [
    triggerSpotlightTour, seenSpotlightIds, runPhase, runFloor, runFreeEvoTokens,
    runRetriesLeft, runFighter, showEvoWindow, spotlightActive, shopCovered, coop.isCoop,
    lessonOpen, runCoins, shopCanAutoBuy, shopTooDear, shopOnboardingStage, firstShop, miss,
  ]);

  // Clear open HUD inspect card on a new Set or floor change (never on portrait <-> landscape / Split-View rotation!).
  const fightMatchCount = fight?.matchHistory.length ?? 0;
  useEffect(() => { setHudInspect(null); }, [fightMatchCount, runFloor, phase]);

  // Reset cached fight stage size when leaving battle so rotating in Shop starts the next fight with fresh dimensions.
  useEffect(() => {
    if (phase !== 'fight') setStageSize({ w: 0, h: 0 });
  }, [phase]);

  // Re-measure fight anchors whenever viewport size or orientation shifts (tablets, foldables, iPad Split View).
  useEffect(() => {
    if (phase === 'fight') anchors.measure();
  }, [phase, windowW, windowH, anchors]);

  // Android hardware/gesture Back pauses cleanly instead of closing the app abruptly (dismisses inline popovers first).
  useAndroidBackHandler(() => {
    if (hudInspect) {
      setHudInspect(null);
      return true;
    }
    if (inFight && !demo && !isKillCamActive && !defeatFreeze) {
      pauseFight();
      return true;
    }
    if (lesson && !inFight) {
      sfx('click');
      setLesson(null);
      return true;
    }
    if (foeScreen && !inFight) {
      sfx('click');
      setFoeScreen(null);
      return true;
    }
    if (pickingDifficulty && !inFight && (!run || run.phase === 'setup')) {
      sfx('click');
      setPickingDifficulty(false);
      return true;
    }
    if (winOpen) {
      sfx('click');
      setWinOpen(false);
      return true;
    }
    if (showEvoWindow && run) {
      sfx('click');
      setManualEvoOpen(false);
      if (run.freeEvoTokens > 0) setDismissedFreeEvoFloor(run.floor);
      return true;
    }
    askToLeaveRef.current();
    return true;
  }, drawerTab === null && !miss && !paused && !itemExplain.isOpen && !(run?.phase === 'shop' && Boolean(run.pendingTreasure)) && !teamOpen && !leaveAsk);

  const askToLeaveRef = useRef<() => void>(() => {});
  /** Filled in by the board: picks the card on a spot. */
  const tapRef = useRef<((slot: number) => void) | null>(null);
  useKeyboardNav({
    enabled: inFight && fight?.status === 'playing' && drawerTab === null && !miss && !paused && !itemExplain.isOpen && !teamOpen && !leaveAsk && !isKillCamActive && !defeatFreeze && !spotlightFrozen,
    priority: KEY_PRIORITY.SCREEN,
    onCancel: () => { if (hudInspect) setHudInspect(null); else pauseFight(); },
    onHint: () => { if (!demo) handleUseHint(); },
    onCardSlot: slot => { if (chainPlaying || bigNumber) handleBoardTouch(); tapRef.current?.(slot); },
  });

  const missSheet = (
    <LabMissSheet
      miss={isKillCamActive || defeatFreeze ? null : miss}
      onGotIt={closeMiss}
      onNever={demo ? undefined : () => {
        MissSheetStorage.set(false);
        closeMiss();
        showTransientCoopToast('You can turn this on again in Settings');
      }}
      clockRuns={coop.isCoop && run?.phase === 'fight'}
      afterMs={run?.phase === 'fight' ? undefined : MS.hero}
      reduced={Boolean(reducedMotion)}
      topInset={insets.top}
      bottomInset={insets.bottom}
    />
  );

  const containerStyle = [
    st.root,
    { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
  ];
  /** Every place paints under the status bar, and its dock reaches down over the home indicator. */
  const placeStyle = [containerStyle, { paddingTop: 0, paddingBottom: 0 }];
  const partyTraits = floorTraits(1, labDifficultyFromWire(coop.snapshot));
  const leaveToMenu = () => {
    if (coop.isCoop) coop.leaveRoom();
    handleExitToMenu();
  };
  /** One tap on the arrow never takes you away from your friends in the middle of a climb. */
  const askToLeave = () => {
    if (!coop.isCoop || !coop.allyPlayers.length || !run || run.phase === 'victory' || run.phase === 'defeat') { leaveToMenu(); return; }
    sfx('click');
    setLeaveAsk({ title: 'Leave your friends?', line: 'They climb on. You can come back for a while.', stay: 'Keep playing', go: 'Leave', onGo: leaveToMenu });
  };
  const askToRemove = coop.isHost
    ? (f: { playerId: string; name: string }) => setLeaveAsk({ title: `Take ${f.name} off the team?`, stay: `Keep ${f.name}`, go: 'Take off', onGo: () => coop.kickPlayer(f.playerId) })
    : undefined;
  const offline = coop.isCoop && coop.connectionState === 'reconnecting' ? 'Connecting again. Your Matches still count!' : null;
  const friendNews = coopToast ?? coop.bannerToast;
  const overTeam = coop.isCoop && (
    <>
      <LabTeamNews text={offline ? 'Connecting again...' : friendNews} offline={Boolean(offline)} topInset={insets.top} />
      <CoopTeamPage open={teamOpen} onClose={() => { sfx('click'); setTeamOpen(false); }} me={coop.localPlayer} friends={coop.allyPlayers} code={coop.roomCode}
        onRemove={askToRemove} />
      <LabAsk question={leaveAsk} onClose={() => setLeaveAsk(null)} testID="coop-ask" />
    </>
  );

  const pickFighter = (f: CharacterName) => {
    sfx('click');
    try { band.fighterCall(f, 'signature'); } catch { /* audio optional */ }
    setSelectedFighter(f);
  };
  askToLeaveRef.current = askToLeave;

  // ── A trait you have not met, before the fight that has it ──
  if (lesson && !inFight) {
    return (
      <View style={placeStyle}>
        <LabSetLesson
          fresh={lesson.fresh}
          all={lesson.all}
          floor={run ? lesson.floor : undefined}
          hero={run?.fighter ?? selectedFighter}
          onDone={() => { markTaught(lesson.fresh); setLesson(null); lesson.go(); }}
          onBack={() => {
            sfx('click');
            setLesson(null);
            // In a team nobody gets stuck on a lesson they do not want: closed is done, until the next app start.
            if (setupMode === 'coop' && !coop.isHost && !run) { skippedLessonRef.current = [...skippedLessonRef.current, ...lesson.fresh]; lesson.go(); }
          }}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      </View>
    );
  }

  // ── How hard: the last thing to pick before a climb of your own ──
  if ((!run || run.phase === 'setup') && pickingDifficulty && setupMode === 'solo') {
    return (
      <View style={placeStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabDifficultyScreen
          fighter={selectedFighter}
          suggested={difficulty}
          firstTime={Object.keys(progress.wins).length === 0}
          onPick={id => {
            pickDifficulty(id);
            withLesson(floorTraits(1, id), 1, () => startFighterRun(selectedFighter), COLOR_AND_SHAPE);
          }}
          onBack={() => { sfx('click'); setPickingDifficulty(false); }}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      </View>
    );
  }

  // ── With friends: bring them in, and set off together ──
  if ((!run || run.phase === 'setup') && setupMode === 'coop') {
    return (
      <View style={placeStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabTeamScreen
          coop={coop}
          fighter={selectedFighter}
          onPick={f => { pickFighter(f); if (coop.isCoop) coop.selectFighter(f); }}
          progress={progress}
          difficulty={coop.isCoop ? labDifficultyFromWire(coop.snapshot) : difficulty}
          onDifficulty={id => { sfx('click'); setDifficulty(id); coop.chooseDifficulty(id); }}
          initialCode={initialCoopCode}
          server={initialCoopServer}
          instant={instantMultiplayer}
          learns={teaches() && traitsToTeach(partyTraits).some(t => !skippedLessonRef.current.includes(t))}
          onIn={() => withLesson(partyTraits, 1, () => coop.setReady(true), skippedLessonRef.current)}
          onStart={() => withLesson(partyTraits, 1, () => coop.startClimb())}
          onExit={() => {
            if (coop.isCoop) coop.leaveRoom();
            if (party || initialCoopCode) { handleExitToMenu(); return; }
            sfx('click');
            // A hero borrowed for the team stays with the team.
            if (!progress.heroes.includes(selectedFighter)) setSelectedFighter(progress.heroes[0]);
            setSetupMode('solo');
          }}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      </View>
    );
  }

  // ── Pick a hero for a climb of your own ──
  if (!run || run.phase === 'setup') {
    return (
      <View style={placeStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabSetupScreen
          fighter={selectedFighter}
          topInset={insets.top}
          bottomInset={insets.bottom}
          onPick={pickFighter}
          onFriends={() => { sfx('click'); setSetupMode('coop'); }}
          progress={progress}
          welcome={welcome}
          waiting={waiting ? `floor ${waiting.run.floor} as ${waiting.run.fighter}` : null}
          onResume={resumeWaiting}
          onStart={() => { sfx('confirm'); setPickingDifficulty(true); }}
          onExit={leaveToMenu}
        />
      </View>
    );
  }

  // ── The floor is won: its own screen, before the chest and the Shop ──
  if (run.phase === 'shop' && winOpen) {
    return (
      <View style={placeStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabWinScreen
          run={run}
          onNext={() => { sfx('confirm'); setWinOpen(false); }}
          onExit={askToLeave}
          topInset={insets.top}
          bottomInset={insets.bottom}
        >
          {coop.isCoop && coop.lastFloorComparison && (
            <CoopDamageComparisonCard brief comparison={coop.lastFloorComparison} testID="lab-win-coop-damage" />
          )}
          {!newcomer && <RoundFunPrompt compact slim title="Was that floor fun?" rating={funRating} tags={funTags} onChange={handleRateFight} testIDPrefix="lab-fun" />}
        </LabWinScreen>
        {overTeam}
      </View>
    );
  }

  // ── The chest you found on the floor you just won, before anything of the Shop ──
  if (run.phase === 'shop' && run.pendingTreasure) {
    return (
      <View style={placeStyle}>
        <LabPlaceArt place="cave" />
        <LabTreasureChestModal key={`${run.pendingTreasure.id}-${chestClaimRejectRev}`} chest={run.pendingTreasure} run={run} onClaimChoice={handleClaimTreasureChoice} onSkipForCoins={handleSkipTreasureChest}
          topInset={insets.top} bottomInset={insets.bottom} />
      </View>
    );
  }

  // ── You are done and your friends are not ──
  if (run.phase === 'shop' && coop.isCoop && coop.localReadyInShop) {
    return (
      <View style={placeStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabTeamWait
          me={coop.localPlayer}
          friends={coop.allyPlayers}
          floor={run.floor}
          onGoWithout={coop.canForceAdvanceShop ? () => { sfx('confirm'); coop.setShopReady(true, true); } : undefined}
          onKeepShopping={() => { sfx('click'); coop.setShopReady(false); }}
          onTeam={() => { sfx('click'); setTeamOpen(true); }}
          onExit={askToLeave}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
        {overTeam}
      </View>
    );
  }

  // ── Who comes next: between the Shop's button and the fight, or a look from the Shop ──
  if (run.phase === 'shop' && foeScreen) {
    const goBack = () => { sfx('click'); setFoeScreen(null); };
    return (
      <View style={placeStyle}>
        <LabFoeIntro
          run={run}
          coop={coop.isCoop}
          peek={foeScreen === 'peek'}
          onGo={() => {
            metFoeRef.current = `${run.runId}:${run.floor}`;
            if (foeScreen === 'peek') { goBack(); return; }
            setFoeScreen(null);
            climbOn();
          }}
          onBack={goBack}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      </View>
    );
  }

  // ── 2. Summit Peak Dedicated Free Evolution Window OR Visual-First Shop ───
  if (run.phase === 'shop') {
    if (showEvoWindow) {
      const handlePickEvoBranch = (wid: string, branch: 'A' | 'B') => {
        try { band.cue('levelUp'); } catch { sfx('levelup'); }
        const prev = runRef.current;
        const next = applyRunMutation(cur => evolveLabWeaponBranch(cur, wid, branch));
        if (next && prev && next !== prev && coop.isCoop) {
          if (next.maxHearts !== prev.maxHearts || next.hearts !== prev.hearts) {
            coop.reportHearts(next.hearts, next.maxHearts, 0);
          }
          coop.syncBuildState(next);
        }
        setManualEvoOpen(false);
      };
      return (
        <View style={placeStyle}>
          <PaperTextureLayer tone="cream" opacity={0.42} />
          <LabEvoModal
            run={run}
            topInset={insets.top}
            bottomInset={insets.bottom}
            onPickBranch={handlePickEvoBranch}
            onDismiss={() => {
              sfx('click');
              setManualEvoOpen(false);
              if (run.freeEvoTokens > 0) setDismissedFreeEvoFloor(run.floor);
            }}
          />
        </View>
      );
    }

    const done = coop.allyPlayers.filter(a => a.phaseReady && a.connected);
    const friendsWait = coop.isCoop && done.length ? `${nameFriends(done)} ${done.length === 1 ? 'is' : 'are'} ready` : null;

    const handleShopBuyWithHeart = (offerIndex: number, opts?: { targetSlot?: number }) => {
      const prev = runRef.current;
      const offer = prev?.shop?.offers[offerIndex];
      const wasUpgrade = Boolean(prev && offer && offer.kind === 'weapon' && hasLabWeapon(prev, offer.itemId));
      const next = applyRunMutation(cur => buyLabShopOffer(cur, offerIndex, { payWithHeart: true, targetSlot: opts?.targetSlot }));
      if (!next || !prev || next === prev) return;
      try { band.cue(wasUpgrade ? 'levelUp' : 'register'); } catch { sfx(wasUpgrade ? 'levelup' : 'heart'); }
      if (coop.isCoop) {
        coop.reportHearts(next.hearts, next.maxHearts, 0);
        coop.syncBuildState(next);
      }
    };

    return (
      <View style={placeStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabShopView
          run={run}
          first={firstShop}
          onSeeFoe={() => { sfx('click'); setFoeScreen('peek'); }}
          onboardingStage={getSummitOnboardingStage(progress, run.difficulty)}
          onBuyOffer={(idx, opts) => {
            const prev = runRef.current;
            const offer = prev?.shop?.offers[idx];
            const wasUpgrade = Boolean(prev && offer && offer.kind === 'weapon' && hasLabWeapon(prev, offer.itemId));
            const next = applyRunMutation(cur => buyLabShopOffer(cur, idx, opts));
            if (next && prev && next !== prev) {
              const buyStreak = opts?.buyStreak;
              if (wasUpgrade && offer && getLabWeaponLevel(next, offer.itemId) > getLabWeaponLevel(prev, offer.itemId)) {
                try { band.cue('levelUp'); } catch { sfx('levelup'); }
              } else {
                try { band.cue('register', buyStreak ? { amount: buyStreak } : undefined); } catch { sfx('coin'); }
              }
              spotlight?.notifyTargetActivated('lab:shop-offers');
              if (coop.isCoop) {
                if (next.maxHearts !== prev.maxHearts || next.hearts !== prev.hearts) {
                  coop.reportHearts(next.hearts, next.maxHearts, 0);
                }
                coop.syncBuildState(next);
              }
            }
          }}
          onBuyWithHeart={handleShopBuyWithHeart}
          onAutoBuyStart={() => {
            SpotlightStorage.markSeen('lab_shop_auto_buy');
            spotlight?.notifyTargetActivated('lab:shop-auto-buy');
          }}
          onToggleLock={idx => {
            sfx('click');
            applyRunMutation(cur => toggleLabShopLock(cur, idx));
          }}
          onReroll={() => {
            const prev = runRef.current;
            const next = applyRunMutation(cur => rerollLabShop(cur));
            if (next && prev && next !== prev) {
              try { band.cue('redeal'); } catch { sfx('deal'); }
              spotlight?.notifyTargetActivated('lab:shop-roll');
              if (next.hearts !== prev.hearts && coop.isCoop) coop.reportHearts(next.hearts, next.maxHearts, 0);
            }
          }}
          onOpenEvoModal={() => {
            sfx('click');
            setManualEvoOpen(true);
          }}
          onOpenBuild={() => handleOpenDrawer('build')}
          onNextFloor={handleStartNextFloor}
          onExit={askToLeave}
          friendsWait={friendsWait}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={null}
          onReorderWeapon={(fromIdx, toIdx) => {
            sfx('click');
            applyRunMutation(cur => reorderLabWeapon(cur, fromIdx, toIdx));
          }}
          onClose={() => setDrawerTab(null)}
        />
        {overTeam}
      </View>
    );
  }

  // ── 3. Victory / Defeat Recap (Consolidated with BattleDamageStory!) ──────
  if (run.phase === 'victory' || run.phase === 'defeat') {
    return (
      <View style={placeStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabEndScreen
          run={run}
          foeHpLeft={fight?.foeHp ?? 0}
          fightEnemy={fight?.enemy ?? null}
          defeatedSquadCount={fight?.squadIndex ?? 0}
          fightId={lastFightId ?? getLastLabFightId()}
          coop={{ on: coop.isCoop, host: coop.isHost, leader: coop.allyPlayers.find(a => a.role === 'host')?.name }}
          crew={endCrew}
          topInset={insets.top}
          bottomInset={insets.bottom}
          adBusy={adBusy}
          rewardedAdNotice={rewardedAdNotice}
          onRetry={handleRetryFloor}
          onRewardedRetry={!coop.isCoop && !demo && rewardedRetryUsedRunId !== run.runId ? handleRewardedRetryFloor : undefined}
          onEndless={() => {
            runWithOptionalMidgameAd(() => {
              commitLabFight('lab_endless');
              sfx('confirm');
              if (coop.isCoop) coop.startEndlessShop(run.floor + 1);
              applyRunMutation(cur => continueLabEndless(cur));
            });
          }}
          onRematch={() => {
            commitLabFight('lab_coop_rematch');
            sfx('confirm');
            coop.returnToLobby();
          }}
          onNewClimb={() => {
            runWithOptionalMidgameAd(() => {
              commitLabFight('lab_play_again');
              if (coop.isCoop) coop.leaveRoom();
              launchedFightIdRef.current = null;
              if (keepsRef.current && !coop.isCoop) {
                clearedRunRef.current = true;
                clearLabRun();
              }
              runRef.current = null;
              fightRef.current = null;
              setRun(null);
              setFight(null);
            });
          }}
          onExit={leaveToMenu}
          onBuild={() => handleOpenDrawer('build')}
          ask={<RoundFunPrompt compact title="Was that climb fun?" rating={funRating} tags={funTags} onChange={handleRateFight} testIDPrefix="lab-fun" />}
        >
          {climbDamageStory && climbDamageStory.totalDamage > 0 && (
            <BattleDamageStory
              story={climbDamageStory}
              title="Your damage"
              defaultExpanded={windowH >= 700}
              slotBonus={run.slotPower}
              resolveSourceCopy={labSourceCopy(run)}
              muted
              testID="lab-climb-damage-story"
            />
          )}
          {coop.isCoop && coop.climbComparison && (
            <CoopDamageComparisonCard comparison={coop.climbComparison} title="Who did how much" testID="lab-end-coop-damage" />
          )}
        </LabEndScreen>
        {missSheet}
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={fight}
          onReorderWeapon={(fromIdx, toIdx) => {
            sfx('click');
            applyRunMutation(cur => reorderLabWeapon(cur, fromIdx, toIdx));
          }}
          onClose={() => setDrawerTab(null)}
        />
      </View>
    );
  }

  // ── 4. Live Battle Screen (the board fills the screen) ─
  if (!fight || !liveStats) return null;

  const secsLeft = Math.ceil(fight.timeLeftMs / 1000);
  const viewW = stageSize.w > 0 ? stageSize.w : windowW;
  const viewH = stageSize.h > 0 ? stageSize.h : windowH;
  // A phone on its side or an unfolded one has no height for a header above the cards.
  const isWide = viewW > viewH && (viewW >= 760 || (viewW >= 560 && viewH <= 560));
  const isShortPhone = viewH > 0 && viewH <= (isWide ? 500 : 700), isTablet = !isWide && viewW >= 680;
  const hudPanelW = isWide ? (viewW < 760 ? 300 : viewW < 980 ? 340 : Math.min(430, Math.round(viewW * 0.3))) : undefined;
  const boardMaxWidth = boardWidthFor(Math.max(1, Math.ceil(fight.board.length / LAB_GRID_COLS)), viewH - (isWide ? insets.bottom + 16 : FIGHT_TOP_ABOUT), viewW - (hudPanelW ?? 0));
  /** Alone the clock waits for whoever reads something else: the cards wait with their faces down. */
  const faceDown = !coop.isCoop && (paused || drawerTab !== null || itemExplain.isOpen);

  const boardRect = bigNumber ? anchors.rect('board') : null;

  const hud = (
    <LabFightHud
      run={run}
      fight={fight}
      anchors={anchors}
      biomeId={resolveStageBiomeId(fight.enemy.biome)}
      displayHp={displayHp}
      hitNonce={hitNonce}
      lastHitDmg={lastHitDmg}
      displaySquadIdx={displaySquadIdx}
      koVisualIdx={koVisualIdx}
      step={livePlayingStep}
      onPause={pauseFight}
      onOpenBuild={() => handleOpenDrawer('build')}
      onExit={askToLeave}
      demo={demo ? <LabDemoCoach demo={demo} /> : undefined}
      onSkipDemo={skipDemo}
      learning={learning}
      calm={newcomer}
      hotSecs={hasCalmClock(run) ? CALM_CLOCK_SECS : undefined}
      inspect={hudInspect}
      onInspectChange={setHudInspect}
      onExplainHero={() => {
        setHudInspect(null);
        itemExplain.explain(explainHero(run.fighter));
      }}
      tip={waitsForFirstSet ? 'Find any Match to hurt the foe!' : newcomer && fight.floor === 1 && fight.matches === 1 ? 'Your weapons work by themselves!' : stuck && run.hints > 0 && !manualHintIds.length ? 'Stuck? Tap Hint!' : null}
      onHint={handleUseHint}
      shieldNotice={shieldNotice}
      traitNotice={traitShiftNotice}
      chest={Boolean(run.pendingTreasure) && !chestTrip}
      chestNotice={chestNotice}
      live={fight.status === 'playing' && appActive}
      reduced={Boolean(reducedMotion)}
      topInset={isWide ? 2 : insets.top}
      roomW={hudPanelW ?? viewW}
      roomH={viewH}
      wide={isWide}
      coop={coop.isCoop}
      news={friendNews}
      offline={offline}
      team={coop.isCoop && coop.allyPlayers.length ? room => (
        <CoopTeamRow friends={friendsInFight} hits={friendHits} room={room} size={isShortPhone ? 46 : friendsInFight.length > 2 ? 54 : isTablet ? 92 : 66} onOpen={() => { sfx('click'); setTeamOpen(true); }}
          giftFor={gift?.to.name} onGift={() => { if (gift && coop.sendCombatGift(gift.kind, gift.to.playerId)) sfx('confirm'); }}
          live={fight.status === 'playing' && appActive} reduced={Boolean(reducedMotion)} />
      ) : undefined}
    />
  );

  return (
    <AnchorsProvider value={anchors}>
      <View
        style={isWide ? containerStyle : [containerStyle, { paddingTop: 0 }]}
        ref={setFightRootRef}
        onLayout={handleStageLayout}
        collapsable={false}
        testID="lab-fight-screen"
      >
        <PaperTextureLayer tone="cream" opacity={0.42} />

        <Animated.View style={[st.stageZoomWrap, isWide && st.stageZoomWrapWide, stageZoomStyle]}>
          {isWide ? <View style={[st.hudWideCol, { width: hudPanelW }]}>{hud}</View> : hud}

          {/* Full-Screen Responsive Board Container (flex: 1 fills remaining screen!) */}
          <View style={[st.boardWrap, isWide && st.boardWrapWide]} testID="lab-board-wrap">
            <Animated.View
              ref={anchors.ref('board')}
              collapsable={false}
              onLayout={anchors.measure}
              style={[st.boardInner, boardMaxWidth ? { maxWidth: boardMaxWidth } : null, boardShakeStyle]}
              pointerEvents={miss ? 'none' : 'auto'}
              onTouchStart={chainPlaying || bigNumber ? handleBoardTouch : undefined}
              {...(Platform.OS === 'web' && bigNumber && !chainPlaying ? { onPointerDown: handleBoardTouch } : null)}
            >
              {demo && demoLesson(demo).id === 'rule' ? (
                <LabDemoRule topInset={insets.top} bottomInset={insets.bottom} onGo={() => {
                  if (!demo || !run || !fight) return;
                  const next = turnDemoPage(demo, run, fight);
                  setDemo(next.demo);
                  setFight(next.fight);
                }} />
              ) : demo?.quiz ? (
                <LabSetQuiz quiz={demo.quiz} bomb over={demo.turning} onAnswer={isSet => setDemo(d => (d ? answerDemoQuiz(d, isSet) : d))} onNext={() => setDemo(d => (d ? nextDemoQuestion(d) : d))} />
              ) : <>
              <LabBoard
                run={run}
                fight={fight}
                step={stepOnCards}
                stepDurationMs={chainPlaying ? activeStepStrideMs : undefined}
                isPlayerTurn={fight.status === 'playing' && !fight.caged && !spotlightFrozen && !demoTurning && !faceDown}
                onMatch={handleMatch}
                onMatchStart={settleChainImmediately}
                onInvalidSelection={handleInvalidSelection}
                onSelectionChange={livePick.picked}
                hintCardIds={manualHintIds}
                keepMissed={isDemo || learning}
                faceDown={faceDown}
                tapRef={tapRef}
                slotRef={slotRef}
                onSlotLayout={anchors.measure}
                bombCountdowns={bombCountdowns}
              />
              </>}
              {coop.isCoop && (
                <CoopCageOverlay
                  visible={Boolean(fight.caged)}
                  friends={coop.allyPlayers.length > 1 ? 'Your friends' : (coop.allyPlayer?.name ?? 'Your friend')}
                  many={coop.allyPlayers.length > 1}
                  onCheer={chatDisabled ? undefined : (msg => coop.sendEmote('cheer', msg))}
                />
              )}
            </Animated.View>
          </View>
        </Animated.View>

        {/* Full-Screen Main-Game Dopamine Max Particle, Explosion, Laser, Lightning & Ally Volley Stage! */}
        {stageSize.w > 0 && stageSize.h > 0 && (
          <View pointerEvents="none" style={st.dopamineOverlay} testID="lab-dopamine-stage">
            <DopamineCanvas
              bursts={dopamineBursts}
              allyVolleys={Platform.OS === 'web' && !reducedMotion ? resolvedAllyVolleys : undefined}
              width={stageSize.w}
              height={stageSize.h}
              active={phase === 'fight'}
              reduced={Boolean(reducedMotion)}
              edgeBounce
            />
            {(Platform.OS !== 'web' || Boolean(reducedMotion)) && resolvedAllyVolleys.length > 0 && (
              <CoopAllyVolleyOverlay
                volleys={resolvedAllyVolleys}
                mode={reducedMotion ? 'reduced' : 'classic'}
              />
            )}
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

        {bigNumber && boardRect && (
          <View pointerEvents="none" style={[st.bigNumber, bigNumber.ko && st.bigNumberKo]}>
            <LabBigNumber key={bigNumber.id} state={bigNumber} board={boardRect} onSlam={slamBoard} onGone={clearBigNumber} reduced={Boolean(reducedMotion) || !FightEffectsStorage.get()} />
          </View>
        )}

        {chestTrip && chestTrip !== 'soon' && (
          <View pointerEvents="none" style={st.chestFlight}><LabChestFlight from={chestTrip.from} to={chestTrip.to} onLand={landChest} /></View>
        )}

        {/* Real Main-Game Slow-Motion KO Finisher (`KillCamOverlay` + `setBulletTime`!) */}
        <KillCamOverlay
          blow={killCam?.blow ?? null}
          heartsLeft={killCam?.heartsLeft ?? run.hearts}
          foeName={fight.enemy.name}
          isBoss={Boolean(killCam?.isBoss)}
          isElite={Boolean(killCam?.isElite)}
          impactDelayMs={finisherNormalLeadMs}
          holdMs={finisherHoldMs}
          bannerDelayMs={finisherBannerDelayMs}
          easeInMs={finisherEaseMs}
          onImpact={handleKillCamImpact}
          onWinSlam={handleWinSlam}
          onSkip={completeKillCam}
          anchors={anchors}
          stageSize={stageSize}
          reduced={Boolean(reducedMotion)}
        />

        {/* Real Main-Game Slow-Motion Defeat Freeze (`DefeatFreezeOverlay`!) */}
        <DefeatFreezeOverlay
          active={Boolean(defeatFreeze)}
          fatal={defeatFreeze?.fatal ?? null}
          anchors={anchors}
          stageSize={stageSize}
          enabled
          reduced={Boolean(reducedMotion)}
          timeLeft={secsLeft}
          bulletTime
          onComplete={completeDefeatFreeze}
        />
        {missSheet}
        {itemExplain.page}
        <LabPausePage open={paused} onClose={() => { sfx('click'); setPaused(false); }} onSettings={() => { sfx('click'); setSettings('open'); }}
          onLeave={() => { setPaused(false); askToLeave(); }} floor={run.floor} hero={run.fighter} traits={fight.activeAttributes} clockRuns={coop.isCoop} topInset={insets.top} bottomInset={insets.bottom} />
        {settings !== 'never' && (
          <LazyModalBoundary><LazySettingsSheet visible={settings === 'open'} onClose={() => setSettings('closed')} showReset={false} /></LazyModalBoundary>
        )}
        {coop.isCoop && (
          <>
            <CoopTeamPage open={teamOpen} onClose={() => { sfx('click'); setTeamOpen(false); }} me={coop.localPlayer} friends={coop.allyPlayers} code={coop.roomCode}
              damage={coop.snapshot?.fight?.damageByPlayer} onRemove={askToRemove} clockRuns />
            <LabAsk question={leaveAsk} onClose={() => setLeaveAsk(null)} testID="coop-ask" />
          </>
        )}

        {/* "My Summit Build" + Consolidated Weapon Damage Graph & Match Breakdown Receipt Drawer */}
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={fight}
          onReorderWeapon={(fromIdx, toIdx) => {
            sfx('click');
            applyRunMutation(cur => reorderLabWeapon(cur, fromIdx, toIdx));
          }}
          clockRuns={coop.isCoop}
          onClose={() => setDrawerTab(null)}
        />
      </View>
    </AnchorsProvider>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7EFD8', position: 'relative' },
  stageZoomWrap: { flex: 1, minHeight: 0 },
  stageZoomWrapWide: { flexDirection: 'row' },
  hudWideCol: { flexGrow: 0, flexShrink: 0, borderRightWidth: 3, borderRightColor: '#8A6239' },
  boardWrap: { flex: 1, minWidth: 0, minHeight: 0, paddingHorizontal: 4, paddingTop: 4, paddingBottom: 4, alignItems: 'center' },
  boardWrapWide: { padding: 8, justifyContent: 'center' },
  boardInner: { flex: 1, width: '100%', minHeight: 0, position: 'relative' },
  dopamineOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 45,
    overflow: 'visible',
  },
  bigNumber: { ...StyleSheet.absoluteFillObject, zIndex: 46, overflow: 'visible' },
  chestFlight: { ...StyleSheet.absoluteFillObject, zIndex: 47, overflow: 'visible' },
  /** Over the slow motion (255): it is the blow everyone is looking at. */
  bigNumberKo: { zIndex: 256 },
});

export default LabMode;
