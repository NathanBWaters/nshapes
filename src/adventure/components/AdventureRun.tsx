/**
 * One fight. Wraps GameBoard with the adventure HUD, battle stage, effects stage, and modals.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useSharedValue, useAnimatedStyle, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import SvgDefault from 'react-native-svg';
import CardView, { CardBoardProvider, type CardBoardOverlay } from '@/components/Card';
import GameBoard, { resolveBoardColumns } from '@/components/GameBoard';
import HintButton from '@/components/HintButton';
import Icon, { type IconName } from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { CorrugatedFrame, CraftIcon, PaperTextureLayer, PaperTitle, WeaponArtIcon } from '@/components/papercraft';
import { NB3_BATTLE_UI_ASSETS } from '@/components/papercraft/nb3BattleUiAssets';
import { RollingNumber } from '@/components/RollingNumber';
import { PauseAudioPills, SettingsSheet } from '@/components/SettingsSheet';
import { SongSwitcherPill } from '@/components/SongSwitcherPill';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import type { WardrobeLoadout } from '@/rig/types';
import { useAppActive } from '@/hooks/useAppActive';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useCombatShake } from '@/hooks/useCombatShake';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import {
  selectionHaptic, triggerCounterExplosionHaptic, triggerEvolutionHaptic, triggerHaptic,
  triggerHealHaptic, triggerHurtHaptic, triggerImpactHaptic, triggerKoHaptic,
} from '@/utils/haptics';
import { formatCardTraitValue, formatChallengeText, getColorblindMode, useColorblind } from '@/utils/cardColors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { storage } from '@/utils/storage';
import { hasMmkv, safeStorageRemove } from '@/utils/storageHelpers';
import { EASE, MS, OVERLAP, type HitKind } from '@/utils/motion';
import { recordComponentRender, registerInterval } from '@/utils/perfWatchdog';
import { resolveDefeatBulletTimeMs, useFinisherBannerDelayMs, useFinisherNormalLeadMs, useFinisherSlowMoEaseMs, useFinisherSlowMoHoldMs } from '@/utils/fxSettingsStorage';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { Card, CardReward, CharacterName, Weapon } from '@/types';
import { getAdjacentIndices, type WeaponEffectResult } from '@/utils/weaponEffects';
import { band, sfx } from '@/audio';
import { moodOf, playSounds, soundsFor } from '@/audio/fightAudio';
import type { AdventureSave, CoopCombatSession, FeatureFlag, LevelDef, ParryRequirement, PassiveId, RunEventType, RunReliefOptions, RunState } from '../types';
import { activeEnemyCounters, computeStars, createRun, HINT_COOLDOWN_MS, isSacrificeUnlocked, passiveTuningOf, runReducer, type RunAction, type RunOverrides } from '../engine/run';
import { COOP_GIFT_CHARGE_MAX, useCoopFightSync } from '../hooks/useCoopFightSync';
import { PassiveChip, comboWindowMs, formatMonkeyTapMult, hitSlopFor, monkeyTapWeightsOf, NOOP } from './PassiveChips';
import { BOARD_CUE_TOTAL_MS, BoardCueFlash, BoardSlotOverlay, EvolutionGlow, SurgeBar, SurgeGlow } from './BoardOverlays';
import { dimensionStepMultiplier, effectiveDimensions, pickSurgeTrait } from '../engine/dimensions';
import { pendulumHalfSlots } from '../engine/gear';
import { boardHasCounterSet } from '../engine/parry';
import { allSets, canMatchLockedCurse, isSelectable } from '../engine/sets';
import {
  advanceEarlyPatternTracker,
  createEarlyPatternTracker,
  matchesTutorialPattern,
  tutorialMissingPattern,
  type EarlyPatternTracker,
} from '../engine/openingTutorial';
import { randomSeed } from '../engine/rng';
import { FightRecorder, type FightTape } from '../engine/replay';
import { challengeProgress, evaluateChallenge, evaluateLevelChallenges } from '../engine/challenges';
import { COACH_KEYS, isLevelCleared, isMapAndCampUnlocked, type ResultApplication } from '../progress';
import { buildBeltLiveBadges, GearChips, gearModifiers, hasTrickGearChips } from './GearChips';
import { growthStacks } from '../data/weaponGrowth';
import { MECHANICS } from '../data/mechanics';
import { getBiome } from '../data/biomes';
import { FIGHTERS } from '../data/fighters';
import { MAIN_LEVELS } from '../data/levels';
import { STORY_RAIDER_TAUNTS } from '../data/story';
import { formatBattleTitle, formatVsFoe } from '../battleLabels';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import {
  detectTriggeredWeaponIds,
  pickFirstUnseenTriggeredWeapon,
  snapshotWeaponTriggerState,
  weaponFirstTriggerCoachKey,
  weaponFirstTriggerCopy,
  type WeaponTriggerSnapshot,
} from '../data/weaponFirstTriggerCopy';
import { getWeaponEvolution } from '../data/evolutions';
import { weaponLevelSuffix } from '../data/armory';
import { consecutiveLossesFor } from '../data/relief';
import {
  EVO_ALMOST_COACH_KEY,
  FIRST_MISMATCH_PAUSE_COACH_KEY,
  assistCapFor,
  assistCardsFor,
  assistStepsFor,
  checksOfSet,
  computeLiveGuidance,
  describeSingleCardTraits,
  evaluateTripleTraits,
  evoAlmostOnboardingCallout,
  explainInvalidPick,
  fightRemarks,
  foeMidFightBark,
  parryOnboardingCallout,
  primedSwappedWeaponIds,
  resolvePracticeFeatures,
  resolvePracticeLevel,
  shouldAllowDamageBarInspect,
  shouldShowDamageNumbers,
  shouldShowPassiveHud,
  showsTraitChecks,
  traitAddedBy,
} from '../coach';
import { SURGE_RULES } from '../data/rules';
import StageBackdrop from './StageBackdrop';
import { StageAtmosphereOverlay } from './StageAtmosphereOverlay';
import StageBubble from './StageBubble';
import SetExamplesModal from './SetExamplesModal';
import PatternNudgeModal, { type PatternNudgePayload } from './PatternNudgeModal';
import TraitChecks, { TRAIT_CHECKS_HEIGHT } from './TraitChecks';
import type { SetExampleGuideId } from '../data/setExamples';
import { EVOLUTION_CHASSIS, activeWeaponEvolutions, liveRulesBundle } from '../engine/sources';
import { isCardSticky } from '../engine/cardPredicates';
import { Anchor, AnchorsProvider, EVENT_FX, EvolutionCutIn, FX_TIMING, FxStage, GearBelt, KillCamOverlay, MultiplierIgnition, SLOWMO_REDUCED_TOTAL_MS, SLOWMO_RELEASE_MS, SLOWMO_SETTLE_PAD_MS, fxClock, scriptFor, setBulletTime, useAnchors, useFightFx, type Beat } from '../fx';
import { fxMs } from '../fx/clock';
import type { EvolutionCutInEntry } from '../fx/EvolutionCutIn';
import { combatShakeKindOf, hitKindOf } from '../fx/catalog';
import { SLOWMO_BOSS_EXTRA_HOLD_MS, SLOWMO_BRISK_TOTAL_MS, resolveKillCamMode } from '../fx/KillCamOverlay';
import { evolutionIdOfEvent, flightFor } from '../fx/script';
import { counterForWeapon, type BeltSwapBadge } from '../fx/GearBelt';
import { buildEvolutionLiveState, isLiveEvoPermanent, resolveEvolutionLifecycle, type EvolutionLiveStateVM } from '../ui/evolutionViewModel';
import { swapsForWeapon } from '../swaps/resolve';
import { beltSynergyAttrSetWithOrder } from '../loadout';
import { Banner } from '../fx/visuals';
import { AnimatedDisclosure, Btn, INK, PopIn, TONE, TactilePressable } from './ui';
import { ChallengeStrip, CompactChallengePill, Hearts, HpBar, MovesLeftBadge } from './BattleHudShared';
import { EvolutionBanner, MegaFlash, type EvolutionBannerEntry } from './RunFx';
import DefeatFreezeOverlay, { DEFEAT_FREEZE_MS, resolveFatalSource } from './DefeatFreezeOverlay';
import DefeatOverlay from './DefeatOverlay';
import WeaponExplainer from './WeaponExplainer';
import HudInspector, { type HudInspectTarget } from './HudInspector';
import { EvoHudPill } from '@/components/EvoBadge';
import { useEvoCounterExplainer } from './EvoCounterExplainer';
import ParryIntentBar, { COUNTER_BAR_TRAY_COMPACT_H, COUNTER_BAR_TRAY_H } from './ParryIntentBar';
import WeaponFirstTriggerBanner from './WeaponFirstTriggerBanner';
import CoopAllyHud from './CoopAllyHud';
import CoopCageOverlay from './CoopCageOverlay';
import { getDevOverrides, subscribeDevOverrides, type DevOverrides } from '../engine/devOverrides';
import FightDebugDrawer, { type FightDebugActions } from './FightDebugDrawer';
import TrainingLabBar, { type DummyMode, type TrainingLabActions } from './TrainingLabBar';
import FighterTutorialBar from './FighterTutorialBar';
import { advanceFighterTutorialTracker, computeFighterTutorialGuidance, createFighterTutorialTracker, type FighterTutorialTracker } from '../fighterTutorials';
import { SpotlightStorage, SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { useCombatSpotlights } from '@/spotlight/useCombatSpotlights';
import { samplePaceHpPct, type PaceTracePoint } from '@/social/protocol';

const CAN_RENDER_SVG_CARDS =
  typeof (SvgDefault as unknown) === 'function' ||
  typeof (SvgDefault as unknown) === 'string' ||
  (typeof (SvgDefault as unknown) === 'object' && SvgDefault !== null && '$$typeof' in (SvgDefault as object));

const TICK_MS = 250;
const REPLACE_DELAY_MS = 220;
const REPLACE_COLLATERAL_DELAY_MS = 280;
const REPLACE_INVALID_DELAY_MS = 340;
const FOE_TAUNT_MS = 2400;
const INTRO_TAUNT_MS = 900;
const AUTO_WAVE_MS = 740;
const LAST_SET_MS = 4800;
const SWAP_CONFIRM_MS = 3000;
const GUARD_HINT_TOAST_MS = 2200;
const WEAPON_FIRST_TRIGGER_HOLD_MS = 2400;
const WEAPON_FIRST_TRIGGER_SLOW_MULT = 2.4;
const MOVES_LIMIT_INTRO_COACH_KEY = 'moves_limit_intro_1_2';
const MOVES_LIMIT_CALLOUT_MS = 5500;
const MOVES_LOW_NUDGE_MS = 2600;

export interface RecordedDefeat {
  result: ResultApplication;
  bestDpm: number | null;
  fightId: string;
  recordAt: number;
  recording?: FightTape['recording'];
  startSave?: AdventureSave;
}

const WIDE_STAGE_PASSIVES = new Set<PassiveId>(['four_four_pocket']);
const STAGE = { minShort: 48, min: 54, minMid: 66, wideH: 156, wideFrom: 560, maxGuide: 248, maxSparse: 242, chromePx: 92, roomy: 94, speechPx: 38 } as const;

const HUD_INSPECT_TIP_STORAGE_KEY = 'trioevo:hud_inspect_tip_seen';
let hudInspectTipShown = false;

const isHudInspectTipSeen = (): boolean => {
  if (hudInspectTipShown) return true;
  if (hasMmkv(storage, 'string')) {
    try {
      if (storage.getString(HUD_INSPECT_TIP_STORAGE_KEY) === '1') {
        hudInspectTipShown = true;
        return true;
      }
    } catch { /* ignore */ }
  }
  return false;
};

const markHudInspectTipSeen = (): void => {
  hudInspectTipShown = true;
  if (hasMmkv(storage, 'string')) {
    try { storage.set(HUD_INSPECT_TIP_STORAGE_KEY, '1'); } catch { /* ignore */ }
  }
};

export const resetHudInspectTipForTest = () => {
  hudInspectTipShown = false;
  safeStorageRemove(storage, HUD_INSPECT_TIP_STORAGE_KEY);
};

export interface FightChromeOptions {
  statusBanner?: { icon: IconName; text: string; testID?: string };
  pauseSubtitle?: string;
  alwaysShowHudStats?: boolean;
  allowRestart?: boolean;
  requireKnockoutToWin?: boolean;
  starlessVictory?: boolean;
  isEliteEncounter?: boolean;
  quitLabel?: string;
  quitHint?: string;
}

const EMPTY_REPLAY_WARDROBE: WardrobeLoadout = createEmptyLoadout();

export interface AdventureRunReplayDriver {
  initialState: RunState;
  action?: RunAction;
  selectedSlots?: readonly number[];
  pickSchedule?: { preRollMs: number; tapTimesMs: readonly number[]; commitAtMs: number } | null;
  loadoutOverride?: WardrobeLoadout | null;
  highlightBadge?: { badge: string; damage: number; isClincher?: boolean } | null;
  speed?: number;
  cleanStage?: boolean;
  suppressMusic?: boolean;
}

interface Props {
  level: LevelDef;
  save: AdventureSave;
  seed: number;
  autoPlayer?: boolean;
  onFinish: (run: RunState, tape: FightTape) => void;
  onQuit: (run: RunState, tape: FightTape) => void;
  onExitToMenu?: (run: RunState, tape: FightTape) => void;
  onRestart: (run: RunState, tape: FightTape) => void;
  onCoachMarkSeen: (mechanicId: string) => void;
  effects?: boolean;
  onToggleEffects?: () => void;
  runOverrides?: RunOverrides;
  relief?: RunReliefOptions;
  featuresOverride?: Set<FeatureFlag>;
  chrome?: FightChromeOptions;
  onDefeatRecorded?: (run: RunState, tape: FightTape) => RecordedDefeat;
  onShowDefeatBreakdown?: (run: RunState, recorded: RecordedDefeat) => void;
  onDefeatRetryStart?: (opts?: { tailwindActive?: boolean }) => { save: AdventureSave; relief: RunReliefOptions };
  onDefeatCamp?: (tab?: 'fighters' | 'workshop' | 'armory' | 'bounties') => void;
  onDefeatMap?: () => void;
  onToggleTailwind?: (active: boolean) => void;
  initialIsRetry?: boolean;
  sandboxReturnLabel?: string;
  onSandboxReturn?: () => void;
  fighterTutorial?: CharacterName;
  coopSession?: CoopCombatSession;
  challengeRival?: { replayId: string; displayName: string; paceTrace: readonly PaceTracePoint[] } | null;
  replayDriver?: AdventureRunReplayDriver | null;
}

const parryCounterForDummyMode = (mode?: DummyMode): ParryRequirement => {
  if (mode === 'counter_color') return { kind: 'color', color: 'red' };
  if (mode === 'counter_shape') return { kind: 'shape', shape: 'oval' };
  if (mode === 'counter_rainbow') return { kind: 'all_different' };
  return { kind: 'any' };
};

interface Tip {
  id: string;
  title: string;
  text: string;
  icon: React.ComponentProps<typeof Icon>['name'];
  anchor?: 'top' | 'bottom';
  label?: string;
  fighter?: CharacterName;
}

const COACH_BY_EVENT = new Map<RunEventType, Tip[]>();
for (const m of Object.values(MECHANICS)) {
  if (!m.coachMark) continue;
  const tip: Tip = { id: COACH_KEYS.event(m.id), title: m.title, text: m.coachMark.text, icon: m.icon, fighter: FIGHTERS.find(f => f.signature === m.id)?.name };
  COACH_BY_EVENT.set(m.coachMark.on, [...(COACH_BY_EVENT.get(m.coachMark.on) ?? []), tip]);
}

const BOARD_CUE_LABELS: Record<'board_wipe' | 'slot_empower' | 'shading_on' | 'shading_quenched', string> = {
  board_wipe: 'BOARD WIPE!',
  slot_empower: 'SLOTS EMPOWERED!',
  shading_on: 'SHADING ON!',
  shading_quenched: 'SHADING QUENCHED!',
};

const SNARE_TAP_GUARD_TEXT = "Don't tap the web! Match the green card it points to!";
const SNARE_TAP_GUARD_MS = 3200;
const SNARE_TAP_GUARD_COACH_KEY = 'snare_tap_guard_first';

const clearTimerRef = (ref: React.MutableRefObject<ReturnType<typeof setTimeout> | null>) => {
  if (ref.current) {
    clearTimeout(ref.current);
    ref.current = null;
  }
};

const SmoothScaleBar: React.FC<{
  pct: number;
  style: StyleProp<ViewStyle>;
  color?: string;
  animate: boolean;
}> = ({ pct, style, color, animate }) => {
  const clamped = Math.max(0.0001, Math.min(1, pct));
  const scaleX = useSharedValue(clamped);

  useEffect(() => {
    cancelAnimation(scaleX);
    if (!animate) {
      scaleX.value = clamped;
      return;
    }
    scaleX.value = withTiming(clamped, { duration: fxMs(MS.quick), easing: EASE.ui });
    return () => cancelAnimation(scaleX);
  }, [clamped, animate, scaleX]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: scaleX.value }],
  }));

  return <Animated.View style={[style, color ? { backgroundColor: color } : null, animStyle]} />;
};

const TipOverlayModal: React.FC<{
  tip: Tip | null;
  visible: boolean;
  onClose: () => void;
  insets: { top: number; bottom: number; left: number; right: number };
  effectiveHudHeight: number;
  stageH: number;
  isWide: boolean;
  hudPanelW: number;
}> = ({ tip, visible, onClose, insets, effectiveHudHeight, stageH, isWide, hudPanelW }) => {
  const lastTipRef = useRef<Tip | null>(tip);
  if (tip) lastTipRef.current = tip;
  const shown = tip ?? lastTipRef.current;
  const modal = useModalMotion(visible && Boolean(shown), { travelY: 14 });
  if (!modal.rendered || !shown) return null;

  const hudBottom = insets.top + effectiveHudHeight;
  const aboutHud = shown.anchor !== 'bottom';
  const availBelowHud = stageH > 0 ? stageH - hudBottom - insets.bottom : 400;
  const centerTip = isWide || (aboutHud && availBelowHud < 240);
  const maxTipH = stageH > 0 ? Math.max(180, stageH - insets.top - insets.bottom - 24) : undefined;

  return (
    <MotionModal visible={modal.rendered} interactive={visible} transparent onRequestClose={onClose}>
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Animated.View
          style={[
            st.tipDim,
            isWide
              ? (aboutHud ? { top: 0, bottom: 0, left: hudPanelW, right: 0 } : { top: 0, bottom: 0, left: 0, width: hudPanelW })
              : centerTip
                ? { top: 0, bottom: 0 }
                : aboutHud
                  ? { top: hudBottom, bottom: 0 }
                  : { top: 0, height: hudBottom },
            modal.backdropStyle,
          ]}
        />
        <View
          style={[
            st.tipWrap,
            centerTip
              ? { top: insets.top + 8, bottom: Math.max(insets.bottom, 8), left: isWide && aboutHud ? hudPanelW : insets.left, right: insets.right, justifyContent: 'center' }
              : aboutHud
                ? { top: hudBottom + 2 }
                : { bottom: Math.max(insets.bottom, 12) + 8 },
          ]}
          pointerEvents="box-none"
        >
          {aboutHud && !centerTip && <Animated.View style={[st.tipArrow, modal.panelStyle]} />}
          <Animated.View style={[st.tipCard, maxTipH ? { maxHeight: maxTipH } : null, modal.panelStyle]}>
            <PaperTextureLayer tone="navy" opacity={0.68} />
            <View pointerEvents="none" style={st.tipStitch} />
            <View style={st.tipRule} />
            <View style={st.tipBody}>
              <ScrollView style={st.tipScroll} contentContainerStyle={st.tipScrollContent} bounces={false} showsVerticalScrollIndicator={false}>
                <View style={st.tipHead}>
                  <View style={st.tipIcon}><Icon name={shown.icon} size={22} color={INK} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.tipEyebrow}>{shown.label ?? 'Tip'}</Text>
                    <Text style={st.tipTitle}>{shown.title}</Text>
                  </View>
                </View>
                <Text style={st.tipText}>{shown.text}</Text>
              </ScrollView>
              <TactilePressable testID="tip-ok" onPress={onClose} pressScale={0.97} translateY={1} hitSlop={0} style={st.tipBtn}>
                <Text style={st.tipBtnText}>Got it</Text>
              </TactilePressable>
            </View>
          </Animated.View>
        </View>
      </View>
    </MotionModal>
  );
};

const AdventureRun: React.FC<Props> = ({
  level, save, seed, autoPlayer, onFinish, onQuit, onExitToMenu, onRestart, onCoachMarkSeen,
  effects = true, onToggleEffects, runOverrides, relief, featuresOverride, chrome,
  onDefeatRecorded, onShowDefeatBreakdown, onDefeatRetryStart, onDefeatCamp, onDefeatMap, onToggleTailwind,
  initialIsRetry = false, sandboxReturnLabel, onSandboxReturn, fighterTutorial, coopSession, challengeRival, replayDriver = null,
}) => {
  recordComponentRender('AdventureRun');
  const isReplay = Boolean(replayDriver);
  const isReplayClean = Boolean(replayDriver?.cleanStage);
  const isCoop = Boolean(coopSession || runOverrides?.isCoop);
  const insets = usePWASafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();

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
  const [leadLandSeq, setLeadLandSeq] = useState(0);
  const [leadImpactMs, setLeadImpactMs] = useState<number>(FX_TIMING.flightMs);
  const pendingDamageRef = useRef(0);

  const effectiveLevel = useMemo(() => (fighterTutorial ? level : resolvePracticeLevel(level, startSave)), [fighterTutorial, level, startSave]);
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
    tutorialCompleteCueRef.current = false;
    setTutorialTracker(fighterTutorial ? createFighterTutorialTracker(fighterTutorial) : null);
  }, [fighterTutorial, attemptKey]);
  useEffect(() => {
    if (!fighterTutorial) return;
    setTutorialTracker(prev => advanceFighterTutorialTracker(prev ?? createFighterTutorialTracker(fighterTutorial), run));
  }, [fighterTutorial, run]);

  const runRef = useRef(run);
  runRef.current = run;
  const recorder = useRef(new FightRecorder(seed));
  const notifyCoopOutboundRef = useRef<((action: RunAction, before: RunState, next: RunState) => void) | null>(null);
  const idlePauseStartRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const dispatch = useCallback((a: RunAction, meta?: { pickOffsetsMs?: readonly number[] }) => {
    let before = runRef.current;
    // Flush any wall-clock time spent paused on a calm untimed board before reducing player actions
    if (a.type !== 'TICK' && idlePauseStartRef.current !== null) {
      const pausedMs = Date.now() - idlePauseStartRef.current;
      idlePauseStartRef.current = null;
      if (pausedMs >= 50 && before.status === 'playing' && !before.devClockFrozen) {
        const tickAction: RunAction = { type: 'TICK', ms: Math.min(pausedMs, 600_000) };
        recorder.current.record(tickAction, before);
        const ticked = runReducer(before, tickAction);
        runRef.current = ticked;
        if (ticked !== before) {
          notifyCoopOutboundRef.current?.(tickAction, before, ticked);
          before = ticked;
        }
      }
    }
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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyCardSlot, setKeyCardSlot] = useState<{ index: number; seq: number } | null>(null);
  const [clearSelectionTrigger, setClearSelectionTrigger] = useState(0);
  const [hudHeight, setHudHeight] = useState(150);
  const [topBarHeight, setTopBarHeight] = useState(0);
  const [hintTrigger, setHintTrigger] = useState(0);
  const [megaFlash, setMegaFlash] = useState(0);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const stageWidthRef = useRef(375);
  stageWidthRef.current = stage.w > 0 ? stage.w : 375;
  const [inspect, setInspect] = useState<Weapon | null>(null);
  const [hudInspect, setHudInspect] = useState<HudInspectTarget | null>(null);
  const [evoExplainerPaused, setEvoExplainerPaused] = useState(false);
  const [pendingFirstEvoIntro, setPendingFirstEvoIntro] = useState<{ evoLabel?: string; evoCounter: number } | null>(null);
  const [swapArmed, setSwapArmed] = useState(false);
  const swapArmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [guardHintToast, setGuardHintToast] = useState<string | null>(null);
  const guardHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [snareWarningToast, setSnareWarningToast] = useState<string | null>(null);
  const snareWarningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSnareWarnAtRef = useRef(0);
  const [activeFirstTrigger, setActiveFirstTrigger] = useState<{ weapon: Weapon; story: string } | null>(null);
  const weaponFirstTriggerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const weaponSlowPrevRef = useRef<number | null>(null);
  const weaponTriggerSnapRef = useRef<WeaponTriggerSnapshot>(snapshotWeaponTriggerState(run));
  const [movesIntroCallout, setMovesIntroCallout] = useState<string | null>(null);
  const movesIntroTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [movesLowNudge, setMovesLowNudge] = useState<string | null>(null);
  const movesLowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLowNudgeMovesRef = useRef<number | null>(null);
  const [invalidDuringDrought, setInvalidDuringDrought] = useState(false);
  const { openEvoExplainer, registerFightContext } = useEvoCounterExplainer();
  const [showInspectGuardTip, setShowInspectGuardTip] = useState(false);
  const [evolutionHint, setEvolutionHint] = useState(false);
  const [boardSelectedCount, setBoardSelectedCount] = useState(0);
  const [boardSelectedCards, setBoardSelectedCards] = useState<Card[]>([]);
  const boardSelectedCardsRef = useRef<Card[]>([]);
  const [mistakeNote, setMistakeNote] = useState<string | null>(null);
  const [mistakeCards, setMistakeCards] = useState<Card[] | null>(null);
  const [firstMismatchCards, setFirstMismatchCards] = useState<Card[] | null>(null);
  const firstMismatchCardsRef = useRef<Card[] | null>(firstMismatchCards);
  firstMismatchCardsRef.current = firstMismatchCards;

  const canAutoShowExamples = !autoPlayer && !isReplayClean && !isCoop && !effectiveLevel.rules.sandbox && !chrome;
  const isNumberDebutLevel = effectiveLevel.introduces === 'attr_number' && traitAddedBy(effectiveLevel) === 'number';
  const resolveInitialExamplesGuide = (): SetExampleGuideId | null => {
    if (!canAutoShowExamples || initialIsRetry) return null;
    if (run.openingTutorial?.phase === 'color') return 'color';
    if (isNumberDebutLevel && !save.seenCoachMarks.includes(COACH_KEYS.numberExamplesGuide)) return 'number';
    return null;
  };
  const [activeExamplesGuide, setActiveExamplesGuide] = useState<SetExampleGuideId | null>(resolveInitialExamplesGuide);
  const [examplesReviewMode, setExamplesReviewMode] = useState(false);
  const [pendingExamplesGuide, setPendingExamplesGuide] = useState<SetExampleGuideId | null>(null);
  const shownExamplesRef = useRef<Set<SetExampleGuideId>>(new Set(activeExamplesGuide ? [activeExamplesGuide] : []));
  const initialExamplesGuideRef = useRef<boolean>(Boolean(activeExamplesGuide));
  const [activePatternNudge, setActivePatternNudge] = useState<PatternNudgePayload | null>(null);
  const [pendingPatternNudge, setPendingPatternNudge] = useState<PatternNudgePayload | null>(null);
  const shownPatternNudgesRef = useRef<Set<string>>(new Set());
  const earlyPatternTrackerRef = useRef<EarlyPatternTracker>(createEarlyPatternTracker());
  const blastTutorialBannerShownRef = useRef(false);
  const dismissPatternNudge = useCallback(() => { setActivePatternNudge(null); }, []);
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

  const [lastSet, setLastSet] = useState<Card[] | null>(null);
  const [coachDismissed, setCoachDismissed] = useState(false);
  const [assistsUsed, setAssistsUsed] = useState(0);
  const assistShownThisMatchRef = useRef(false);
  const [eventBannerNote, setEventBannerNote] = useState<string | null>(null);
  const eventBannerTtlRef = useRef(4500);
  const showEventBanner = useCallback((text: string, ttlMs = 4500) => {
    eventBannerTtlRef.current = ttlMs;
    setEventBannerNote(text);
  }, []);
  const [boardCue, setBoardCue] = useState<{ seq: number; kind: 'board_wipe' | 'slot_empower' | 'shading_on' | 'shading_quenched'; label: string } | null>(null);
  const boardCueSeqRef = useRef(0);
  const [maxStageBoardRows, setMaxStageBoardRows] = useState(() => Math.max(1, Math.ceil(run.board.length / 3)));
  useEffect(() => { setMaxStageBoardRows(Math.max(1, Math.ceil(runRef.current.board.length / 3))); }, [attemptKey]);
  const liveBoardRowsForFloor = Math.max(1, Math.ceil(run.board.length / 3));
  useEffect(() => { setMaxStageBoardRows(prev => (liveBoardRowsForFloor > prev ? liveBoardRowsForFloor : prev)); }, [liveBoardRowsForFloor]);

  const anchors = useAnchors();
  const [tips, setTips] = useState<Tip[]>([]);
  const tip = isReplayClean ? null : (tips[0] ?? null);
  const seenCoach = useRef(new Set(save.seenCoachMarks));
  useEffect(() => {
    for (const k of save.seenCoachMarks) seenCoach.current.add(k);
  }, [save.seenCoachMarks]);
  const seenCutInEvosRef = useRef<Set<string>>(new Set(save.discoveredEvolutions));
  const timeouts = useRef<ReturnType<typeof setTimeout>[]>([]);
  const biome = getBiome(effectiveLevel.biome);
  const ended = run.status === 'won' || run.status === 'lost';
  const practice = !!effectiveLevel.rules.sandbox;
  const isDevBuild = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);
  const [devOverrides, setDevOverrides] = useState<DevOverrides>(() => getDevOverrides());
  useEffect(() => (isDevBuild ? subscribeDevOverrides(setDevOverrides) : undefined), [isDevBuild]);
  const [dummyMode, setDummyMode] = useState<DummyMode>('immortal');
  const activeEvoCount = useMemo(() => activeWeaponEvolutions(run.weaponEvolutions).length, [run.weaponEvolutions]);
  const liveEvolutions = useMemo<EvolutionLiveStateVM[]>(
    () =>
      run.weaponEvolutions
        .map(rt => buildEvolutionLiveState(rt, { colorblind, weaponSwaps: run.weaponSwaps }))
        .filter((vm): vm is EvolutionLiveStateVM => vm !== null),
    [run.weaponEvolutions, colorblind, run.weaponSwaps]
  );
  const liveEvoByWeapon = useMemo(() => new Map(liveEvolutions.map(e => [e.weaponId, e])), [liveEvolutions]);
  const primedSwaps = useMemo(() => primedSwappedWeaponIds(run), [run]);
  const swapBadgeByWeapon = useMemo(() => {
    const map = new Map<string, BeltSwapBadge>();
    for (const s of run.weaponSwaps ?? []) {
      const prev = map.get(s.weaponId);
      const source: BeltSwapBadge['source'] =
        prev?.source === 'blueprint' || s.source === 'blueprint'
          ? 'blueprint'
          : s.source === 'lens'
            ? 'lens'
            : 'summit_forge';
      map.set(s.weaponId, { source, primed: primedSwaps.has(s.weaponId) });
    }
    return map;
  }, [run.weaponSwaps, primedSwaps]);
  const [swappedTriggerWeaponId, setSwappedTriggerWeaponId] = useState<string | null>(null);
  useEffect(() => {
    setSwappedTriggerWeaponId(null);
  }, [attemptKey]);
  const handleSwapFirstTriggerShown = useCallback(() => {
    if (seenCoach.current.has(COACH_KEYS.swapFirstTrigger)) return;
    seenCoach.current.add(COACH_KEYS.swapFirstTrigger);
    onCoachMarkSeen(COACH_KEYS.swapFirstTrigger);
  }, [onCoachMarkSeen]);
  const beltWeaponIds = useMemo(() => run.weapons.map(w => w.id), [run.weapons]);
  const buildTheme = useMemo(() => deriveBuildTheme(run.weapons.map(w => w.id), activeEvoCount), [run.weapons, activeEvoCount]);
  useEffect(() => () => timeouts.current.forEach(clearTimeout), []);

  const isFirstLevel = effectiveLevel.id === MAIN_LEVELS[0].id;
  const isMechanicIntroLevel = !startSave.seenMechanics.includes(effectiveLevel.introduces);
  const rawTaunt = effectiveLevel.rules.sandbox
    ? undefined
    : run.wave === 0 && STORY_RAIDER_TAUNTS[effectiveLevel.id]
      ? STORY_RAIDER_TAUNTS[effectiveLevel.id]
      : effectiveLevel.foes[run.wave]?.taunt;
  const tauntDurationMs = isFirstLevel || isRetry ? 0 : isMechanicIntroLevel ? INTRO_TAUNT_MS : FOE_TAUNT_MS;
  const taunt = tauntDurationMs > 0 ? rawTaunt : undefined;
  const [taunting, setTaunting] = useState(!!taunt);
  useEffect(() => { setTaunting(Boolean(taunt && tauntDurationMs > 0)); }, [run.wave, taunt, tauntDurationMs, attemptKey]);
  useEffect(() => { if (taunting && (boardSelectedCount > 0 || run.matches > 0)) setTaunting(false); }, [taunting, boardSelectedCount, run.matches]);

  const [opening, setOpening] = useState(!initialIsRetry && !activeExamplesGuide);
  const openingBellFiredRef = useRef(false);
  useEffect(() => {
    if (isRetry || (attemptKey === 0 && initialExamplesGuideRef.current)) { setOpening(false); return; }
    openingBellFiredRef.current = false;
    setOpening(true);
  }, [isRetry, attemptKey]);

  useEffect(() => {
    if (!taunting || !taunt || tauntDurationMs <= 0 || !appActive || paused || Boolean(activeExamplesGuide)) return;
    const t = setTimeout(() => setTaunting(false), tauntDurationMs);
    return () => clearTimeout(t);
  }, [taunting, taunt, tauntDurationMs, appActive, paused, activeExamplesGuide]);

  useEffect(() => {
    if (!opening || isRetry || !appActive || paused || Boolean(activeExamplesGuide)) return;
    const t = setTimeout(() => setOpening(false), fxMs(1100));
    return () => clearTimeout(t);
  }, [opening, isRetry, appActive, paused, activeExamplesGuide]);

  const hasOpeningBoardRect = Boolean(anchors.rect('board'));
  useEffect(() => {
    if (!opening || isRetry || practice || openingBellFiredRef.current || (effects && !hasOpeningBoardRect)) return;
    openingBellFiredRef.current = true;
    const bell = setTimeout(() => band.cue('wave'), effects ? fxMs(168) : 0);
    return () => clearTimeout(bell);
  }, [opening, isRetry, practice, effects, hasOpeningBoardRect, attemptKey]);

  useEffect(() => { if (__DEV__ && Platform.OS === 'web') (window as unknown as { __trioevoRun?: RunState }).__trioevoRun = run; }, [run]);
  useEffect(() => { if (__DEV__ && Platform.OS === 'web') (window as unknown as { __trioevoFx?: typeof fxClock }).__trioevoFx = fxClock; }, []);
  const later = useCallback((fn: () => void, ms: number) => { timeouts.current.push(setTimeout(fn, ms)); }, []);

  const arrangement = level.isBoss ? 'boss' : biome.music;
  const timeTotal = useRef(run.timeLeft);
  const moodNow = (r: RunState, haltedNow: boolean) =>
    moodOf(r, { arrangement, paused: haltedNow, timeTotal: timeTotal.current, glassWindowMs: gearModifiers(r).glassWindowMs });
  useEffect(() => {
    if (replayDriver?.suppressMusic) return;
    band.enterFight(moodNow(runRef.current, false));
    return () => band.leaveFight();
  }, [arrangement, replayDriver?.suppressMusic]); // eslint-disable-line react-hooks/exhaustive-deps

  const spotlight = useSpotlightOptional();
  const spotlightFrozen = Boolean(spotlight?.isBlockingActive);
  useEffect(() => {
    if (!eventBannerNote || spotlightFrozen || paused || !appActive) return;
    const text = eventBannerNote;
    const t = setTimeout(() => setEventBannerNote(prev => (prev === text ? null : prev)), eventBannerTtlRef.current);
    return () => clearTimeout(t);
  }, [eventBannerNote, spotlightFrozen, paused, appActive]);

  const stageOriginRef = useRef<View | null>(null);
  const attachStageRootRef = useCallback((node: View | null) => {
    stageOriginRef.current = node;
    anchors.rootRef(node);
  }, [anchors]);

  useEffect(() => {
    registerFightContext({
      fighter: run.fighter,
      evoCounter: run.evoCounter ?? 0,
      onPause: () => setEvoExplainerPaused(true),
      onResume: () => setEvoExplainerPaused(false),
    });
  }, [registerFightContext, run.fighter, run.evoCounter]);
  useEffect(() => () => registerFightContext(null), [registerFightContext]);

  const anyModalPause = paused || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || evoExplainerPaused || Boolean(activeExamplesGuide) || Boolean(activePatternNudge) || Boolean(activeFirstTrigger) || spotlightFrozen || isFeedbackOpen;
  useEffect(() => {
    if (run.status === 'won' || run.status === 'lost') return;
    if (band.inFight) band.setMood(moodNow(run, anyModalPause));
  }, [run, anyModalPause]); // eslint-disable-line react-hooks/exhaustive-deps

  const halted =
    paused || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || evoExplainerPaused ||
    (Boolean(firstMismatchCards) && !ended) || (Boolean(activeExamplesGuide) && !ended) ||
    (Boolean(activePatternNudge) && !ended) || (Boolean(activeFirstTrigger) && !ended) || spotlightFrozen || isFeedbackOpen;
  const playing = run.status === 'playing' && !halted;
  // Hold WakeLock only during live timed or Co-Op fights (never while paused, inspecting, ended, or untimed idle)
  useKeepAwake(!halted && !ended && (run.timeLeft !== null || isCoop), 'trioevo-fight');

  useEffect(() => {
    if (!appActive && !isCoop && run.status === 'playing' && !practice) setPaused(true);
  }, [appActive, isCoop, run.status, practice]);

  useEffect(() => {
    const m = MECHANICS[level.introduces];
    if (m) {
      const key = COACH_KEYS.fightStart(m.id);
      if (!seenCoach.current.has(key)) { seenCoach.current.add(key); onCoachMarkSeen(key); }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [replayClockOffsetSec, setReplayClockOffsetSec] = useState<number>(() => {
    if (!replayDriver?.pickSchedule || replayDriver.initialState.timeLeft === null) return 0;
    const rawLeadSec = Math.max(0, replayDriver.pickSchedule.commitAtMs / 1000);
    return Math.min(rawLeadSec, Math.max(0, (replayDriver.initialState.timeCap ?? Infinity) - replayDriver.initialState.timeLeft));
  });

  const effectiveTimeLeft = run.timeLeft !== null ? run.timeLeft + (isReplay ? replayClockOffsetSec : 0) : null;
  const secondsLeft = effectiveTimeLeft !== null ? Math.ceil(effectiveTimeLeft) : null;
  const hasHearts = run.hearts !== null && run.maxHearts !== null && run.maxHearts > 0;
  const fighterHealth = hasHearts ? run.hearts! : (run.status === 'lost' ? 0 : 3);
  const fighterMaxHealth = hasHearts ? run.maxHearts! : 3;
  const isParryWindup = run.parry?.phase === 'windup';
  const totalOvershields = (run.shields ?? 0) + (run.waveShields ?? 0);
  const hasShieldBuffer = totalOvershields > 0;

  const conductor = useFighterConductor({
    health: fighterHealth, maxHealth: fighterMaxHealth, remainingTime: secondsLeft ?? undefined,
    score: run.foeMaxHp - run.foeHp, targetScore: run.foeMaxHp, isActiveRound: playing,
    isParryWindow: isParryWindup, hasShield: hasShieldBuffer,
  });
  const fighterMood = run.status === 'won' ? 'victory' : run.status === 'lost' || run.caged ? 'defeat' : conductor.mood;

  const ui = run.foe.getUIModifiers();
  const inactivityRatio = ui.showInactivityBar ? ui.showInactivityBar.current / Math.max(1, ui.showInactivityBar.max) : 0;
  const enemyConductor = useEnemyConductor({
    enemyName: run.foeName, hp: run.foeHp, maxHp: run.foeMaxHp, isBoss: level.isBoss, inactivityRatio, isActiveCombat: playing,
  });
  const enemyMood = run.status === 'lost' ? 'victory' : enemyConductor.mood;

  const { triggerEntrance, triggerMatch, triggerMistake, triggerHint, setSelectedCount, setIsBoardIdle } = conductor;
  const { triggerReaction: triggerEnemyReaction } = enemyConductor;
  useEffect(() => {
    triggerEntrance();
    const t = setTimeout(() => triggerEnemyReaction('entrance'), OVERLAP.secondaryMs);
    return () => clearTimeout(t);
  }, [triggerEntrance, triggerEnemyReaction, attemptKey]);

  const { triggerCombatShake, cancelCombatShake, shakeValues } = useCombatShake({ enabled: effects, reduced: reducedMotion, stageW: stage.w || 375 });
  const victoryZoom = useSharedValue(1);

  const restoreWeaponSlowMo = useCallback(() => {
    if (weaponSlowPrevRef.current !== null) {
      fxClock.slow = weaponSlowPrevRef.current;
      weaponSlowPrevRef.current = null;
    }
  }, []);

  const dismissFirstTrigger = useCallback(() => {
    clearTimerRef(weaponFirstTriggerTimerRef);
    restoreWeaponSlowMo();
    setActiveFirstTrigger(null);
  }, [restoreWeaponSlowMo]);

  const dismissMovesIntroCallout = useCallback(() => {
    clearTimerRef(movesIntroTimerRef);
    setMovesIntroCallout(null);
  }, []);

  const clearEndTimers = useCallback(() => {
    clearTimerRef(finishTimerRef);
    clearTimerRef(finaleTimerRef);
    clearTimerRef(defeatStrikeTimerRef);
    clearTimerRef(swapArmTimerRef);
    clearTimerRef(guardHintTimerRef);
    clearTimerRef(snareWarningTimerRef);
    clearTimerRef(weaponFirstTriggerTimerRef);
    clearTimerRef(movesIntroTimerRef);
    clearTimerRef(movesLowTimerRef);
  }, []);

  useEffect(() => () => {
    unmountedRef.current = true;
    setBulletTime(false);
    restoreWeaponSlowMo();
    cancelCombatShake();
    cancelAnimation(victoryZoom);
    clearEndTimers();
  }, [restoreWeaponSlowMo, cancelCombatShake, victoryZoom, clearEndTimers]);

  const onLand = (beat: Beat) => {
    const { row, tier } = beat;
    const evType = beat.event.type;
    if (beat.lead) setLeadLandSeq(s => s + 1);
    if (beat.damage > 0) pendingDamageRef.current = Math.max(0, pendingDamageRef.current - beat.damage);

    const shakeKind = evType === 'board_wipe' ? 'large' : combatShakeKindOf(evType, tier);
    if (!beat.quiet && shakeKind) triggerCombatShake(shakeKind, stageWidthRef.current);
    if (tier === 3 && effects && !reducedMotion && runRef.current.status === 'playing') setMegaFlash(f => f + 1);

    if (evType === 'parry' || evType === 'perfect_parry') conductor.triggerParry(evType === 'perfect_parry');
    else if (evType === 'thick_hide' || evType === 'free_mistake' || evType === 'shield_blocked') conductor.triggerBlock();
    else if (evType === 'hurt' || evType === 'foe_strike') conductor.triggerReaction('pain', { emotion: 'pain_wince' });
    else if (evType === 'slot_empower' || evType === 'shading_on' || evType === 'shading_quenched' || evType === 'board_wipe') conductor.triggerPowerup();
    else if (row.fighter === 'heal') conductor.triggerHeal();
    else if (row.fighter === 'powerup') conductor.triggerPowerup();
    else if (row.fighter === 'entrance') triggerEntrance();
    else if (row.fighter === 'pain') conductor.triggerReaction('pain', { emotion: 'pain_wince' });
    else if (row.fighter === 'ecstatic' || row.fighter === 'parry' || row.fighter === 'perfect_parry') conductor.triggerReaction(row.fighter);

    const hitDamage = beat.displayDamage ?? beat.damage;
    if (row.enemy === 'criticalHit' || row.enemy === 'hit') {
      triggerEnemyReaction(row.enemy === 'criticalHit' ? 'crit_pain' : 'pain', {
        hitTier: tier, hitKind: hitKindOf(evType), moveKind: evType, damage: hitDamage, isLeadBeat: beat.lead,
      });
    } else if (row.enemy === 'gloat') triggerEnemyReaction('taunt');
    else if (row.enemy === 'attack' || row.enemy === 'regen' || row.enemy === 'entrance') triggerEnemyReaction(row.enemy);

    if (typeof band?.fighterCall === 'function') {
      if (evType === 'parry' || evType === 'perfect_parry') band.fighterCall(runRef.current.fighter, 'signature');
      else if (evType === 'hurt' || evType === 'foe_strike' || row.fighter === 'pain') band.fighterCall(runRef.current.fighter, 'hurt');
      else if (row.fighter === 'ecstatic' || tier >= 2) band.fighterCall(runRef.current.fighter, 'cheer');
    }

    if (evType === 'perfect_parry' || evType === 'parry') void triggerCounterExplosionHaptic?.(evType === 'perfect_parry');
    else if (evType === 'foe_defeated') void triggerKoHaptic?.(Boolean(level.isBoss) || runRef.current.lastSetIgnition?.parryKind === 'perfect');
    else if (evType === 'hurt' || evType === 'foe_strike') void triggerHurtHaptic?.();
    else if (evType === 'heal' || evType === 'breather') void triggerHealHaptic?.();
    else if (evType === 'evolution_start') void triggerEvolutionHaptic?.();
    else if (evType === 'board_wipe' || evType === 'bomb' || evType === 'trap_sprung' || evType === 'evolution_ascend') void triggerHaptic?.('heavy');
    else if (row.damage || beat.damage > 0) void triggerImpactHaptic?.(tier);
  };

  const fx = useFightFx({
    anchors,
    reduced: !effects,
    onSegment: segment => {
      const paceScale = replayDriver?.speed && replayDriver.speed > 0 ? replayDriver.speed : 1;
      const slip = playSounds(
        soundsFor(segment.events, { weapons: runRef.current.weapons.map(w => w.id), combo: runRef.current.combo }),
        segment.stride,
        paceScale,
      );
      const clampedSlip = typeof slip === 'number' && Number.isFinite(slip) ? Math.max(0, Math.min(32, slip)) : 0;
      const leadBeat = segment.beats.find(b => b.lead);
      if (leadBeat) setLeadImpactMs((leadBeat.land > 0 ? leadBeat.land : flightFor(band.gridMs)) + clampedSlip);
      return slip;
    },
    onLand,
  });

  const ticking = appActive && playing && (isCoop || !fx.busy);
  const clockHeld = !isCoop && fx.busy;
  const consecutiveLosses = consecutiveLossesFor(startSave, effectiveLevel.id);
  const quietMs = run.elapsedMs - run.lastMatchAtMs;
  const assistCap = assistCapFor(run.level);
  const assistCapped = assistCap !== null && assistsUsed >= assistCap;
  const assistSteps = assistStepsFor(run.level, consecutiveLosses);
  const assistTier =
    ui.disableAutoHint === true || assistCapped
      ? 0
      : assistCardsFor(run.level, quietMs, consecutiveLosses);
  const hasPendingAssist =
    Boolean(assistSteps && assistSteps.length > 0) &&
    !assistCapped &&
    ui.disableAutoHint !== true &&
    assistTier < (assistSteps?.length ?? 0);
  const clockGearMods = gearModifiers(run);
  const needsFastTick =
    isCoop ||
    (run.timeLeft !== null && run.timeLeft <= 11) ||
    (run.parry !== null && (run.parry.phase === 'windup' || run.parry.msLeft <= 2000)) ||
    (run.surge !== null && (run.surge.active || run.surge.msLeft <= SURGE_RULES.warnMs + 1500)) ||
    run.frozenMs > 0 ||
    (run.hintCooldownMs ?? 0) > 0 ||
    (run.sacrificeCooldownMs ?? 0) > 0 ||
    run.simplified !== null ||
    run.timeBombIds.length > 0 ||
    Boolean(ui.showInactivityBar) ||
    run.combo > 0 ||
    Boolean((clockGearMods.glassDamage && !run.gear.glassBroken) || clockGearMods.potatoDamage) ||
    run.weaponEvolutions.some(
      e => (e.phase === 'active' && !e.permanent && e.activeRemainingMs > 0) || e.phase === 'cooldown'
    ) ||
    run.board.some(c =>
      Boolean(
        c.hasBomb ||
          c.hasCountdown ||
          c.isFaceDown ||
          c.fogFlipAt !== undefined ||
          c.cursedUntil !== undefined ||
          c.thornAt !== undefined ||
          c.fuseAt !== undefined ||
          c.emberUntil !== undefined ||
          c.ashUntil !== undefined ||
          c.veiledFlashUntilMs !== undefined
      )
    ) ||
    run.passives.includes('four_four_pocket') ||
    run.passives.includes('coiled_ambush') ||
    (run.passives.includes('voltaic_storm') && run.passive.stormTier > 0) ||
    (run.passives.includes('patience') &&
      (run.realElapsedMs ?? run.elapsedMs) - (run.lastMatchRealMs ?? run.lastMatchAtMs) < 12000);
  const waveFoeDef = effectiveLevel.foes[run.wave];
  const hasTickingFoe = Boolean(waveFoeDef?.enemy || waveFoeDef?.hydraPhase !== undefined);
  const hasPendingIdleRule = liveRulesBundle(run).idleRules.some(kr => !run.ruleState[kr.key]?.fired);
  const hasHintsDroughtWatch = Boolean(
    run.features.has('hints') &&
      run.stats.hints > 0 &&
      !practice &&
      !isReplayClean &&
      quietMs < 16_000
  );
  const needsSlowTick =
    run.timeLeft !== null ||
    run.parry !== null ||
    run.surge !== null ||
    hasTickingFoe ||
    hasPendingAssist ||
    hasPendingIdleRule ||
    hasHintsDroughtWatch ||
    Boolean(challengeRival && challengeRival.paceTrace.length >= 2 && !practice);
  const tickIntervalMs: number | null = needsFastTick ? TICK_MS : needsSlowTick ? 1000 : null;

  useEffect(() => {
    if (!ticking || isReplay) {
      idlePauseStartRef.current = null;
      return;
    }
    if (tickIntervalMs === null) {
      idlePauseStartRef.current = Date.now();
      return () => {
        if (idlePauseStartRef.current !== null && !unmountedRef.current) {
          const pausedMs = Date.now() - idlePauseStartRef.current;
          idlePauseStartRef.current = null;
          if (pausedMs >= 50 && runRef.current.status === 'playing' && !runRef.current.devClockFrozen) {
            dispatch({ type: 'TICK', ms: Math.min(pausedMs, 600_000) });
          }
        } else {
          idlePauseStartRef.current = null;
        }
      };
    }
    idlePauseStartRef.current = null;
    const stopTrack = registerInterval('AdventureRun.clock');
    const iv = setInterval(() => dispatch({ type: 'TICK', ms: tickIntervalMs }), tickIntervalMs);
    return () => { clearInterval(iv); stopTrack(); };
  }, [ticking, isReplay, tickIntervalMs, dispatch]);

  const lastEventId = useRef(
    replayDriver?.initialState
      ? replayDriver.initialState.events.reduce((m, e) => Math.max(m, e.id), replayDriver.initialState.eventSeq ?? 0)
      : 0
  );
  useEffect(() => {
    const fresh = run.events.filter(e => e.id > lastEventId.current);
    if (fresh.length === 0) return;
    lastEventId.current = fresh[fresh.length - 1].id;
    const thrownIds = new Set(run.replacing);
    const hasPinataSpawnInBatch = fresh.some(e => e.type === 'pinata' && Boolean(e.slots?.length));
    const staged = fresh
      .filter(e => !(hasPinataSpawnInBatch && e.type === 'rule' && !e.slots?.length && !e.amount && /piñata/i.test(e.text ?? '')))
      .map(e =>
        ((e.type === 'hit' && !e.text) || e.type === 'rainbow' || e.type === 'surge_hit') && e.slots && !e.cards
          ? { ...e, cards: e.slots.map(i => (run.board[i] && thrownIds.has(run.board[i].id) && !isCardSticky(run.board[i]) ? run.board[i] : null)) }
          : e
      );
    const fightEnded = run.status === 'won' || run.status === 'lost';
    const isFinishingBlow = run.status === 'won' && (!chrome?.requireKnockoutToWin || run.endReason === 'defeated');
    const bannerOnlyEvolutions = new Set(seenCutInEvosRef.current);
    const stagedHasLead = staged.some(e => !e.text && (e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit'));
    const nextScript = scriptFor(staged, {
      weapons: run.weapons, gridMs: band.gridMs, reduced: !effects, skipCutIn: fightEnded,
      bannerOnlyEvolutions, bannerOnlyRecipes: bannerOnlyEvolutions, forceBanner: isCoop, isFinishingBlow,
      turnDamage: stagedHasLead ? run.lastSetIgnition?.turnDamage : undefined,
    });
    const addedDamage = nextScript.segments.reduce((sum, seg) => sum + (seg.kind === 'beats' ? seg.beats.reduce((d, b) => d + b.damage, 0) : 0), 0);
    if (addedDamage > 0) pendingDamageRef.current += addedDamage;

    const prevTriggerSnap = weaponTriggerSnapRef.current;
    const nextTriggerSnap = snapshotWeaponTriggerState(run);
    weaponTriggerSnapRef.current = nextTriggerSnap;

    const canCelebrateWeaponTrigger =
      !autoPlayer &&
      !isReplay &&
      !practice &&
      !isCoop &&
      !fighterTutorial &&
      !fightEnded &&
      !nextScript.segments.some(s => s.kind === 'cutIn');

    if (canCelebrateWeaponTrigger) {
      const triggeredIds = detectTriggeredWeaponIds(prevTriggerSnap, run, fresh);
      const unseenWeaponId = pickFirstUnseenTriggeredWeapon(triggeredIds, seenCoach.current);
      if (unseenWeaponId) {
        const wIdx = run.weapons.findIndex(w => w.id === unseenWeaponId);
        const weapon = wIdx >= 0 ? run.weapons[wIdx] : undefined;
        const mirroredName =
          unseenWeaponId === UNDERSTUDY_ID && wIdx > 0 && run.weapons[wIdx - 1]?.id !== UNDERSTUDY_ID
            ? run.weapons[wIdx - 1]?.name
            : null;
        const story = weaponFirstTriggerCopy(unseenWeaponId, mirroredName);
        if (weapon && story) {
          const coachKey = weaponFirstTriggerCoachKey(unseenWeaponId);
          seenCoach.current.add(coachKey);
          onCoachMarkSeen(coachKey);
          if (effects && !reducedMotion) {
            if (weaponSlowPrevRef.current === null) {
              weaponSlowPrevRef.current = fxClock.slow;
            }
            fxClock.slow = Math.max(weaponSlowPrevRef.current, WEAPON_FIRST_TRIGGER_SLOW_MULT);
          }
          setActiveFirstTrigger({ weapon, story });
          clearTimerRef(weaponFirstTriggerTimerRef);
          weaponFirstTriggerTimerRef.current = setTimeout(() => {
            weaponFirstTriggerTimerRef.current = null;
            restoreWeaponSlowMo();
            setActiveFirstTrigger(null);
          }, WEAPON_FIRST_TRIGGER_HOLD_MS);
        }
      }
    }

    fx.play(nextScript);

    for (const e of fresh) {
      if (e.type === 'board_wipe' || e.type === 'slot_empower' || e.type === 'shading_on' || e.type === 'shading_quenched') {
        const seq = ++boardCueSeqRef.current;
        const label = e.type === 'slot_empower' ? (e.text ?? BOARD_CUE_LABELS.slot_empower) : BOARD_CUE_LABELS[e.type];
        setBoardCue({ seq, kind: e.type, label });
        later(() => setBoardCue(cur => (cur?.seq === seq ? null : cur)), fxMs(BOARD_CUE_TOTAL_MS + 20));
      }
      if (e.type === 'evolution_start') {
        const eid = evolutionIdOfEvent(e);
        if (eid) seenCutInEvosRef.current.add(eid);
        if (!fightEnded && !isCoop && !seenCoach.current.has(COACH_KEYS.evolution)) {
          seenCoach.current.add(COACH_KEYS.evolution);
          onCoachMarkSeen(COACH_KEYS.evolution);
          if (effects) setEvolutionHint(true);
        }
        if (!fightEnded && !isCoop && !practice && !autoPlayer && !replayDriver && !seenCoach.current.has(COACH_KEYS.evoCounterIntro)) {
          seenCoach.current.add(COACH_KEYS.evoCounterIntro);
          onCoachMarkSeen(COACH_KEYS.evoCounterIntro);
          SpotlightStorage.markSeen('combat_evolution_ignited');
          const evoLabel = e.text;
          const currentEvoCount = Math.max(1, run.evoCounter ?? 1);
          setPendingFirstEvoIntro({ evoLabel, evoCounter: currentEvoCount });
        }
        if (
          !fightEnded &&
          !isCoop &&
          !swappedTriggerWeaponId &&
          !seenCoach.current.has(COACH_KEYS.swapFirstTrigger) &&
          eid
        ) {
          const evoWid = getWeaponEvolution(eid)?.weaponId;
          if (evoWid && swapsForWeapon(run.weaponSwaps, evoWid).length > 0) {
            setSwappedTriggerWeaponId(evoWid);
          }
        }
      }
      if (
        !fightEnded &&
        !isCoop &&
        !swappedTriggerWeaponId &&
        !seenCoach.current.has(COACH_KEYS.swapFirstTrigger) &&
        e.source?.includes('#swap')
      ) {
        const mWeapon = /^w\d+:([^#:]+)/.exec(e.source);
        const mEvo = /^evo:([^#:]+):/.exec(e.source);
        const wid = mWeapon?.[1] ?? mEvo?.[1] ?? run.weaponSwaps?.[0]?.weaponId ?? null;
        if (wid) setSwappedTriggerWeaponId(wid);
      }
      if (e.type === 'blast' && run.openingTutorial?.phase === 'weapon' && !blastTutorialBannerShownRef.current) {
        blastTutorialBannerShownRef.current = true;
        showEventBanner('BOOM! All-Circle matches trigger Blast Powder — every touching card explodes!', 5500);
      }
      if (e.type === 'power_up' && !seenCoach.current.has(COACH_KEYS.weaponGrowth)) {
        seenCoach.current.add(COACH_KEYS.weaponGrowth);
        onCoachMarkSeen(COACH_KEYS.weaponGrowth);
        showEventBanner('Weapon grew stronger for this fight! Tap your belt to see how.');
      }
      for (const cm of COACH_BY_EVENT.get(e.type) ?? []) {
        if ((cm.fighter && cm.fighter !== run.fighter) || seenCoach.current.has(cm.id)) continue;
        seenCoach.current.add(cm.id);
        onCoachMarkSeen(cm.id);
        showEventBanner(cm.text);
      }
    }
    dispatch({ type: 'CLEAR_EVENTS', upTo: lastEventId.current - 20 });
  }, [run.events]); // eslint-disable-line react-hooks/exhaustive-deps

  const isMovesOnlyLevel = run.movesLeft !== null && run.timeLeft === null;
  useEffect(() => {
    if (
      effectiveLevel.id !== '1-2' ||
      !isMovesOnlyLevel ||
      autoPlayer ||
      isReplay ||
      practice ||
      isCoop ||
      ended ||
      run.movesLeft === null ||
      seenCoach.current.has(MOVES_LIMIT_INTRO_COACH_KEY)
    ) {
      return;
    }
    seenCoach.current.add(MOVES_LIMIT_INTRO_COACH_KEY);
    onCoachMarkSeen(MOVES_LIMIT_INTRO_COACH_KEY);
    setMovesIntroCallout(`${run.movesLeft} matches to knock out ${run.foeName}!`);
    clearTimerRef(movesIntroTimerRef);
    movesIntroTimerRef.current = setTimeout(() => {
      movesIntroTimerRef.current = null;
      setMovesIntroCallout(null);
    }, MOVES_LIMIT_CALLOUT_MS);
    return () => clearTimerRef(movesIntroTimerRef);
  }, [effectiveLevel.id, isMovesOnlyLevel, autoPlayer, isReplay, practice, isCoop, ended, attemptKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (movesIntroCallout && run.matches > 0) {
      clearTimerRef(movesIntroTimerRef);
      setMovesIntroCallout(null);
    }
  }, [movesIntroCallout, run.matches]);

  useEffect(() => {
    if (!isMovesOnlyLevel || ended || practice || isReplayClean || run.movesLeft === null || run.movesLeft <= 0 || run.movesLeft > 3) {
      clearTimerRef(movesLowTimerRef);
      lastLowNudgeMovesRef.current = null;
      setMovesLowNudge(null);
      return;
    }
    if (lastLowNudgeMovesRef.current === run.movesLeft) return;
    lastLowNudgeMovesRef.current = run.movesLeft;
    const text = run.movesLeft === 1 ? 'Final match!' : `${run.movesLeft} matches left!`;
    setMovesLowNudge(text);
    clearTimerRef(movesLowTimerRef);
    if (run.movesLeft > 1) {
      movesLowTimerRef.current = setTimeout(() => {
        movesLowTimerRef.current = null;
        setMovesLowNudge(null);
      }, MOVES_LOW_NUDGE_MS);
    }
    return () => clearTimerRef(movesLowTimerRef);
  }, [isMovesOnlyLevel, run.movesLeft, ended, practice, isReplayClean, attemptKey]);

  const coopAllyCount = coopSession?.state.allies?.length ?? (coopSession ? 1 : 0);
  useEffect(() => { anchors.measure(); }, [anchors, run.board.length, run.weapons.length, activeEvoCount, run.status, stage.w, stage.h, hudHeight, topBarHeight, coopAllyCount]);
  const slotRef = useCallback((index: number) => anchors.ref(`slot:${index}`), [anchors]);

  const endedAtRef = useRef<number | null>(null);
  const slowMoCinema = effects && !reducedMotion && !practice;
  const finisherHoldMs = useFinisherSlowMoHoldMs();
  const finisherNormalLeadMs = useFinisherNormalLeadMs();
  const finisherEaseMs = useFinisherSlowMoEaseMs();
  const finisherBannerDelayMs = useFinisherBannerDelayMs();
  const victoryImpactDelay = slowMoCinema ? finisherNormalLeadMs : 0;
  const isVictoryRun = (s: RunState) => s.status === 'won' && (!chrome?.requireKnockoutToWin || s.endReason === 'defeated');
  const fightVictory = isVictoryRun(run);
  const victoryStars = chrome?.starlessVictory ? null : computeStars(run);
  const isEliteFight = Boolean(chrome?.isEliteEncounter || level.branchOf);
  const previousBestStars = startSave.stars?.[effectiveLevel.id] ?? 0;
  const killCamMode = slowMoCinema
    ? resolveKillCamMode({
        isBoss: Boolean(level.isBoss),
        isElite: isEliteFight,
        previousBestStars,
        stars: victoryStars,
      })
    : 'brisk';
  const killCamHoldMs = finisherHoldMs + (level.isBoss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
  const defeatBulletTimeMs = resolveDefeatBulletTimeMs(finisherHoldMs);
  const fatalSource = useMemo(() => (ended && !fightVictory && !practice ? resolveFatalSource(run) : null), [ended, fightVictory, practice, run]);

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
      withDelay(killCamHoldMs - MS.hero * 0.72, withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.enterSoft }))
    );
    clearTimerRef(finaleTimerRef);
    finaleTimerRef.current = setTimeout(() => { finaleTimerRef.current = null; fireFinaleOnce(true); }, killCamHoldMs);
  }, [slowMoCinema, killCamMode, level.isBoss, triggerCombatShake, victoryZoom, killCamHoldMs, fireFinaleOnce]);

  const handleKillCamSkip = useCallback(() => {
    if (finishedFiredRef.current) return;
    finishedFiredRef.current = true;
    finaleFiredRef.current = true;
    setBulletTime(false);
    clearEndTimers();
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    onFinish(runRef.current, recordingOf());
  }, [onFinish, recordingOf, victoryZoom, clearEndTimers]);

  const handleDefeatFreezeComplete = useCallback(() => {
    setBulletTime(false);
    clearTimerRef(defeatStrikeTimerRef);
    cancelAnimation(victoryZoom);
    victoryZoom.value = withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.enterSoft });
    setDefeatFreezeActive(false);
    fireFinaleOnce(false);
    if (defeatHandledRef.current || finishedFiredRef.current) return;
    if (!practice && onDefeatRecorded) {
      defeatHandledRef.current = true;
      setDefeatOverlay({ run: runRef.current, recorded: onDefeatRecorded(runRef.current, recordingOf()) });
    } else {
      finishedFiredRef.current = true;
      onFinish(runRef.current, recordingOf());
    }
  }, [practice, onDefeatRecorded, onFinish, recordingOf, fireFinaleOnce, victoryZoom]);

  useEffect(() => {
    if (!ended || isReplayClean) return;
    if (firstMismatchCardsRef.current) { firstMismatchCardsRef.current = null; setFirstMismatchCards(null); }
    endedAtRef.current = Date.now();
    const won = isVictoryRun(run);
    if (won && slowMoCinema && killCamMode === 'full') {
      clearTimerRef(finaleTimerRef);
      finaleTimerRef.current = setTimeout(() => { finaleTimerRef.current = null; fireFinaleOnce(true); }, victoryImpactDelay + killCamHoldMs + 160);
      return () => clearTimerRef(finaleTimerRef);
    }
    if (!won && !practice && slowMoCinema) {
      const isInstantClockOut =
        fatalSource?.anchor === 'clock' || (run.timeLeft !== null && run.timeLeft <= 0) || (run.movesLeft !== null && run.movesLeft <= 0);
      const strikeDelayMs = isInstantClockOut ? 0 : 130;
      const engageTarantinoDefeat = () => {
        if (defeatFreezeStartedRef.current || defeatHandledRef.current || finishedFiredRef.current) return;
        defeatFreezeStartedRef.current = true;
        band.slowMoDefeat({ defeat: true });
        triggerCombatShake('medium', stageWidthRef.current);
        victoryZoom.value = withSequence(
          withTiming(1.015, { duration: MS.hero * 0.65, easing: EASE.enterSoft }),
          withDelay(Math.max(120, defeatBulletTimeMs - MS.hero * 0.65 - SLOWMO_RELEASE_MS), withTiming(1, { duration: SLOWMO_RELEASE_MS, easing: EASE.enterSoft }))
        );
        setDefeatFreezeActive(true);
      };
      if (strikeDelayMs === 0) engageTarantinoDefeat();
      else {
        clearTimerRef(defeatStrikeTimerRef);
        defeatStrikeTimerRef.current = setTimeout(() => { defeatStrikeTimerRef.current = null; engageTarantinoDefeat(); }, strikeDelayMs);
      }
      return () => clearTimerRef(defeatStrikeTimerRef);
    }
    fireFinaleOnce(won);
  }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps

  const { cutIn: fxCutIn, dismissCutIn: fxDismissCutIn } = fx;
  useEffect(() => {
    if (ended && fxCutIn) { setEvolutionHint(false); fxDismissCutIn(); }
  }, [ended, fxCutIn, fxDismissCutIn]);
  useEffect(() => {
    if (!ended) return;
    setPaused(false); setInspect(null); setHudInspect(null); setSettingsOpen(false);
    setPendingFirstEvoIntro(null);
    clearTimerRef(swapArmTimerRef); setSwapArmed(false);
    clearTimerRef(guardHintTimerRef); setGuardHintToast(null);
    clearTimerRef(snareWarningTimerRef); setSnareWarningToast(null);
    clearTimerRef(weaponFirstTriggerTimerRef); restoreWeaponSlowMo(); setActiveFirstTrigger(null);
    clearTimerRef(movesIntroTimerRef); setMovesIntroCallout(null);
    clearTimerRef(movesLowTimerRef); setMovesLowNudge(null); lastLowNudgeMovesRef.current = null;
    setInvalidDuringDrought(false);
    firstMismatchCardsRef.current = null; setFirstMismatchCards(null);
    setActiveExamplesGuide(null); setPendingExamplesGuide(null); setActivePatternNudge(null); setPendingPatternNudge(null); setTips([]);
  }, [ended, restoreWeaponSlowMo]);
  useEffect(() => {
    if (!ended || fx.busy || finishedFiredRef.current || isReplayClean) return;
    if (!isVictoryRun(runRef.current) && !practice) {
      if (!slowMoCinema && !defeatFreezeStartedRef.current && !defeatHandledRef.current) {
        defeatFreezeStartedRef.current = true;
        setDefeatFreezeActive(true);
      }
      return;
    }
    const targetMs = slowMoCinema
      ? killCamMode === 'full' ? victoryImpactDelay + killCamHoldMs + SLOWMO_RELEASE_MS + SLOWMO_SETTLE_PAD_MS : victoryImpactDelay + SLOWMO_BRISK_TOTAL_MS
      : SLOWMO_REDUCED_TOTAL_MS;
    const wait = Math.max(80, targetMs - (endedAtRef.current ? Date.now() - endedAtRef.current : 0));
    clearTimerRef(finishTimerRef);
    finishTimerRef.current = setTimeout(() => {
      finishTimerRef.current = null;
      if (finishedFiredRef.current) return;
      finishedFiredRef.current = true;
      onFinish(runRef.current, recordingOf());
    }, wait);
    return () => clearTimerRef(finishTimerRef);
  }, [ended, fx.busy]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setDefeatOverlay(cur =>
      cur && cur.recorded.result.save.tailwindActive !== save.tailwindActive
        ? { ...cur, recorded: { ...cur.recorded, result: { ...cur.recorded.result, save: { ...cur.recorded.result.save, tailwindActive: save.tailwindActive } } } }
        : cur
    );
  }, [save.tailwindActive]);

  const handleInstantRetry = useCallback((opts?: { tailwindActive?: boolean }) => {
    const refreshed = onDefeatRetryStart?.(opts);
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
    clearEndTimers();
    setBulletTime(false);
    restoreWeaponSlowMo();
    fx.reset?.();
    cancelCombatShake();
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    recorder.current = new FightRecorder(nextSeed);
    lastEventId.current = 0; endedAtRef.current = null;
    defeatHandledRef.current = false; defeatFreezeStartedRef.current = false;
    finaleFiredRef.current = false; finishedFiredRef.current = false;
    pendingDamageRef.current = 0; prevSurgeActiveRef.current = false;
    saidRemarks.current.clear(); saidFoeBarks.current.clear();
    timeTotal.current = nextRun.timeLeft;
    runRef.current = nextRun;
    setStartSave(nextSave); setActiveRelief(nextRelief); setRun(nextRun);
    setDefeatOverlay(null); setDefeatFreezeActive(false); setLeadLandSeq(0); setLeadImpactMs(FX_TIMING.flightMs);
    setMegaFlash(0); setIsRetry(true); setAttemptKey(k => k + 1);
    setOpening(false); setTaunting(false); setPaused(false); setInspect(null); setHudInspect(null);
    setSettingsOpen(false); setEvolutionHint(false); setCoachDismissed(false);
    setPendingFirstEvoIntro(null);
    clearTimerRef(swapArmTimerRef); setSwapArmed(false);
    clearTimerRef(guardHintTimerRef); setGuardHintToast(null);
    clearTimerRef(snareWarningTimerRef); setSnareWarningToast(null);
    setActiveFirstTrigger(null);
    weaponTriggerSnapRef.current = snapshotWeaponTriggerState(nextRun);
    setMovesIntroCallout(null);
    setMovesLowNudge(null); lastLowNudgeMovesRef.current = null;
    setInvalidDuringDrought(false);
    firstMismatchCardsRef.current = null; setFirstMismatchCards(null);
    setActiveExamplesGuide(null); setPendingExamplesGuide(null); setActivePatternNudge(null); setPendingPatternNudge(null); setTips([]); setBoardCue(null);
    shownPatternNudgesRef.current.clear();
    earlyPatternTrackerRef.current = createEarlyPatternTracker();
    blastTutorialBannerShownRef.current = false;
    setMistakeNote(null); setMistakeCards(null); setLastSet(null);
    setAssistsUsed(0); assistShownThisMatchRef.current = false;
    setEventBannerNote(null); setRemark(null); setFoeBark(null);
    setBoardSelectedCount(0); setBoardSelectedCards([]);
    band.enterFight(moodNow(nextRun, false));
  }, [onDefeatRetryStart, save, activeRelief, level, featuresOverride, effectiveOverrides, fx, cancelCombatShake, victoryZoom, clearEndTimers]); // eslint-disable-line react-hooks/exhaustive-deps

  const autoWaveIntermission = run.status === 'intermission' && !fx.busy;
  useEffect(() => {
    if (!autoWaveIntermission || halted || !appActive) return;
    band.cue('wave');
    const t = setTimeout(() => dispatch({ type: 'NEXT_WAVE' }), fxMs(AUTO_WAVE_MS));
    return () => clearTimeout(t);
  }, [autoWaveIntermission, halted, appActive, dispatch]);

  const markSurgeGuidedProgress = useCallback(() => {
    for (const k of [COACH_KEYS.surgeGuided1, COACH_KEYS.surgeGuided2]) {
      if (!seenCoach.current.has(k)) { seenCoach.current.add(k); onCoachMarkSeen(k); break; }
    }
  }, [onCoachMarkSeen]);

  const prevSurgeActiveRef = useRef(false);
  useEffect(() => {
    const active = Boolean(run.surge?.active);
    if (prevSurgeActiveRef.current && !active) markSurgeGuidedProgress();
    prevSurgeActiveRef.current = active;
  }, [run.surge?.active, markSurgeGuidedProgress]);

  const scheduleMatchRefill = useCallback((cards: Card[], collateralIds: string[]) => {
    const picked = cards.slice(0, 3);
    const pickedIds = picked.map(c => c.id);
    later(() => dispatch({ type: 'REPLACE', ids: pickedIds }), fxMs(REPLACE_DELAY_MS));
    if (collateralIds.length > 0) later(() => dispatch({ type: 'REPLACE', ids: collateralIds }), fxMs(REPLACE_COLLATERAL_DELAY_MS));
    setLastSet(picked);
    later(() => setLastSet(cur => (cur === picked ? null : cur)), fxMs(LAST_SET_MS));
  }, [dispatch, later]);

  const clearTransientFeedbackForMatch = useCallback(() => {
    setMistakeNote(null); setMistakeCards(null); setEventBannerNote(null);
    setInvalidDuringDrought(false);
    clearTimerRef(snareWarningTimerRef); setSnareWarningToast(null);
    clearTimerRef(swapArmTimerRef); setSwapArmed(false);
    if (assistShownThisMatchRef.current) { assistShownThisMatchRef.current = false; setAssistsUsed(c => c + 1); }
    if (runRef.current.surge?.active) markSurgeGuidedProgress();
  }, [markSurgeGuidedProgress]);

  const handleMatch = useCallback((cards: Card[], rewards: CardReward[], fxRes?: WeaponEffectResult, info?: { hinted: boolean; pickOffsetsMs?: [number, number, number] }) => {
    clearTransientFeedbackForMatch();
    const curRun = runRef.current;
    if (
      canAutoShowExamples &&
      !curRun.openingTutorial &&
      (effectiveLevel.id === '1-1' || effectiveLevel.id === '1-2' || effectiveLevel.id === '1-3')
    ) {
      const { next, nudge } = advanceEarlyPatternTracker(earlyPatternTrackerRef.current, cards.slice(0, 3), curRun.attributes);
      earlyPatternTrackerRef.current = next;
      if (nudge) {
        const key = `early:${nudge}`;
        if (!shownPatternNudgesRef.current.has(key)) {
          shownPatternNudgesRef.current.add(key);
          setPendingPatternNudge({ direction: nudge, context: 'combine' });
        }
      }
    }
    const isMegaMatch = Boolean(fxRes?.explosiveCards.length || fxRes?.laserCards.length || fxRes?.ricochetCards.length || cards.length > 3);
    const didHeal = rewards.some(r => (r.healing ?? 0) > 0) || Boolean(fxRes?.bonusHealing);
    triggerMatch({ isMegaMatch, didHeal, useThrow: !didHeal && !isMegaMatch });
    dispatch({ type: 'MATCH', cards, rewards, effects: fxRes, hinted: info?.hinted }, info?.pickOffsetsMs ? { pickOffsetsMs: info.pickOffsetsMs } : undefined);
    scheduleMatchRefill(cards, cards.slice(3).map(c => c.id));
  }, [clearTransientFeedbackForMatch, canAutoShowExamples, effectiveLevel.id, dispatch, triggerMatch, scheduleMatchRefill]);

  const handleContrabandMatch = useCallback((cards: Card[], info?: { pickOffsetsMs?: [number, number, number] }) => {
    clearTransientFeedbackForMatch();
    triggerMatch({ isMegaMatch: false, didHeal: false, useThrow: true });
    dispatch({ type: 'MATCH', cards, contraband: true }, info?.pickOffsetsMs ? { pickOffsetsMs: info.pickOffsetsMs } : undefined);
    const pickedIds = new Set(cards.slice(0, 3).map(c => c.id));
    scheduleMatchRefill(cards, runRef.current.replacing.filter(id => !pickedIds.has(id)));
  }, [clearTransientFeedbackForMatch, dispatch, triggerMatch, scheduleMatchRefill]);

  const replayFiredRef = useRef(false);
  useEffect(() => {
    if (!replayDriver || replayFiredRef.current) return;
    replayFiredRef.current = true;
    const prevSlow = fxClock.slow;
    const replaySpeed = replayDriver.speed && replayDriver.speed > 0 ? replayDriver.speed : 1;
    fxClock.slow = 1 / replaySpeed;
    band?.setSfxPace?.(replaySpeed);
    const slots = replayDriver.selectedSlots ?? [];
    const schedule = replayDriver.pickSchedule;
    const tapTimes = schedule?.tapTimesMs ?? (slots.length >= 3 ? [500, 680, 860] : [500, 680]);
    const commitAtMs = schedule?.commitAtMs ?? (tapTimes.length > 0 ? tapTimes[tapTimes.length - 1] + 80 : 500);
    const localTimers: ReturnType<typeof setTimeout>[] = [];

    if (replayDriver.initialState.timeLeft !== null && commitAtMs > 0) {
      const startOffsetSec = Math.min(commitAtMs / 1000, Math.max(0, (replayDriver.initialState.timeCap ?? Infinity) - replayDriver.initialState.timeLeft));
      for (let elapsed = 100; elapsed < commitAtMs; elapsed += 100) {
        const remaining = Math.max(0, startOffsetSec - elapsed / 1000);
        localTimers.push(setTimeout(() => setReplayClockOffsetSec(remaining), elapsed));
      }
    }
    const tapCount = Math.min(3, slots.length, tapTimes.length);
    for (let i = 0; i < tapCount; i++) {
      const slotIdx = slots[i];
      const seq = i + 1;
      localTimers.push(setTimeout(() => { if (i === 0) anchors.measure(); setKeyCardSlot({ index: slotIdx, seq }); }, Math.max(0, Math.round(tapTimes[i]))));
    }
    localTimers.push(setTimeout(() => {
      setReplayClockOffsetSec(0); anchors.measure(); setClearSelectionTrigger(c => c + 1);
      const action = replayDriver.action;
      if (action?.type === 'MATCH') {
        if (action.contraband) handleContrabandMatch(action.cards);
        else handleMatch(action.cards, action.rewards ?? [], action.effects, action.hinted !== undefined ? { hinted: action.hinted } : undefined);
      } else if (action) dispatch(action);
    }, Math.max(0, Math.round(commitAtMs))));

    return () => { localTimers.forEach(clearTimeout); fxClock.slow = prevSlow; band?.setSfxPace?.(1); };
  }, [replayDriver, anchors, handleMatch, handleContrabandMatch, dispatch]);

  const handleInvalid = useCallback((cards: Card[]) => {
    const prevRun = runRef.current;
    dispatch({ type: 'INVALID', cards });
    const nextRun = runRef.current;
    if (nextRun.matches > prevRun.matches && nextRun.mistakes === prevRun.mistakes) {
      setMistakeNote(null); setMistakeCards(null); setEventBannerNote(null);
      triggerMatch({ isMegaMatch: false, didHeal: false, useThrow: true });
      const pickedIds = new Set(cards.slice(0, 3).map(c => c.id));
      scheduleMatchRefill(cards, nextRun.replacing.filter(id => !pickedIds.has(id)));
      return;
    }
    triggerMistake({ isInvalidSet: true });
    triggerEnemyReaction('taunt');
    if (
      nextRun.features.has('hints') &&
      nextRun.stats.hints > 0 &&
      nextRun.elapsedMs - nextRun.lastMatchAtMs >= 10_000
    ) {
      setInvalidDuringDrought(true);
    }
    setMistakeNote(explainInvalidPick(cards, nextRun.attributes, nextRun.fighter, getColorblindMode()));
    setMistakeCards(cards);
    setLastSet(null);

    const isRunEnded = nextRun.status === 'lost' || nextRun.status === 'won';
    if (!isRunEnded && runRef.current.status === 'playing' && cards.length === 3 && !autoPlayer && !isCoop && !practice && !seenCoach.current.has(FIRST_MISMATCH_PAUSE_COACH_KEY)) {
      seenCoach.current.add(FIRST_MISMATCH_PAUSE_COACH_KEY);
      onCoachMarkSeen(FIRST_MISMATCH_PAUSE_COACH_KEY);
      firstMismatchCardsRef.current = cards;
      setFirstMismatchCards(cards);
      return;
    }
    if (!isRunEnded) {
      const ids = cards.map(c => c.id);
      later(() => dispatch({ type: 'REPLACE', ids }), fxMs(REPLACE_INVALID_DELAY_MS));
    }
  }, [dispatch, triggerMatch, triggerMistake, triggerEnemyReaction, scheduleMatchRefill, later, autoPlayer, isCoop, practice, onCoachMarkSeen]);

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
  const handlePeekShell = useCallback((cardId: string) => { sfx('click'); void selectionHaptic?.(); dispatch({ type: 'PEEK_SHELL', cardId }); }, [dispatch]);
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
    setInvalidDuringDrought(false);
    void triggerHaptic?.('light');
    dispatch({ type: 'USE_HINT' });
    band.cue('hint');
  }, [dispatch, triggerHint, coopSession?.state.localMovesExhausted]);

  const screenStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeValues.translateX.value },
      { translateY: shakeValues.translateY.value },
      { rotate: `${shakeValues.rotateDeg.value}deg` },
      { scale: victoryZoom.value },
    ],
  }));

  const incoming = effects ? run.events.reduce((sum, e) => (e.id > lastEventId.current && EVENT_FX[e.type]?.damage ? sum + (e.amount ?? 0) : sum), 0) : 0;
  const levelChallengeEvals = evaluateLevelChallenges(run);
  const activeChallengeEvals = levelChallengeEvals.filter(ev => ev.active);
  const starRule = run.level.starRule;
  const dualActiveChallenges = activeChallengeEvals.length === 2 && !run.parry && !run.surge ? activeChallengeEvals : null;
  const dualGoals = dualActiveChallenges
    ? {
        star2: { text: dualActiveChallenges[0].progressText, met: dualActiveChallenges[0].met, failed: dualActiveChallenges[0].failed, isPreservation: dualActiveChallenges[0].isPreservation },
        star3: { text: dualActiveChallenges[1].progressText, met: dualActiveChallenges[1].met, failed: dualActiveChallenges[1].failed, isPreservation: dualActiveChallenges[1].isPreservation },
        star2Label: `+${dualActiveChallenges[0].challenge.stars}`,
        star3Label: `+${dualActiveChallenges[1].challenge.stars}`,
      }
    : activeChallengeEvals.length === 0 && starRule?.kind === 'goals'
      ? { star2: evaluateChallenge(run, starRule.star2), star3: evaluateChallenge(run, starRule.star3), star2Label: undefined, star3Label: undefined }
      : null;
  const primaryActiveEval =
    activeChallengeEvals.find(ev => !ev.met && !ev.failed && ev.challenge.mode === 'always_on') ??
    activeChallengeEvals.find(ev => !ev.met && !ev.failed) ??
    activeChallengeEvals.find(ev => ev.met) ?? activeChallengeEvals[0] ?? null;
  const liveMetChallengeCount = activeChallengeEvals.filter(ev => ev.met).length;
  const liveEarnedStarsNow = activeChallengeEvals.reduce((sum, ev) => sum + (ev.met ? ev.challenge.stars : 0), 0);
  const allMultiMet = activeChallengeEvals.length > 1 && liveMetChallengeCount === activeChallengeEvals.length;
  const challenge = dualActiveChallenges
    ? dualGoals!.star3
    : primaryActiveEval
      ? allMultiMet
        ? { text: `All ${activeChallengeEvals.length} Challenges met (+${liveEarnedStarsNow}★)`, met: true, failed: false, isPreservation: activeChallengeEvals.some(ev => ev.isPreservation) }
        : { text: primaryActiveEval.progressText, met: primaryActiveEval.met, failed: primaryActiveEval.failed, isPreservation: primaryActiveEval.isPreservation }
      : dualGoals ? dualGoals.star3 : challengeProgress(run);
  const challengeStarLabel = dualActiveChallenges
    ? dualGoals!.star3Label
    : primaryActiveEval ? `+${allMultiMet ? liveEarnedStarsNow : primaryActiveEval.challenge.stars}` : undefined;
  const allGoalsMet = activeChallengeEvals.length > 0 ? liveMetChallengeCount === activeChallengeEvals.length : dualGoals ? dualGoals.star2.met && dualGoals.star3.met : challenge.met;
  const allGoalsSettled = activeChallengeEvals.length > 0 ? activeChallengeEvals.every(ev => ev.met || ev.failed) : dualGoals ? (dualGoals.star2.met || dualGoals.star2.failed) && (dualGoals.star3.met || dualGoals.star3.failed) : challenge.met || challenge.failed;

  const gearMods = useMemo(() => gearModifiers(run), [run.weapons, run.weaponEvolutions, run.growth, run.board.length, run.blankEvolutionRules]); // eslint-disable-line react-hooks/exhaustive-deps
  const beltLiveBadges = useMemo(() => buildBeltLiveBadges(run, gearMods), [run, gearMods]);
  const comboLive = run.elapsedMs - run.lastMatchAtMs <= comboWindowMs(run);
  const purityLive = run.features.has('purity') && run.purityChain > 0 && run.lastDiffCount < run.attributes.length;
  const enemyCounters = useMemo(() => activeEnemyCounters({ foe: run.foe, stats: run.stats, baseChances: run.baseChances }), [run.foe, run.stats, run.baseChances]);

  const allowLockedCurseMatch = !run.blankEvolutionRules && Boolean(gearMods.matchLockedCursesWithHeart) && (run.hearts === null || run.hearts >= 2);
  const mirrorActive = (gearMods.mirrorDamage ?? 0) > 0;
  const mirrorDepth = Math.round(gearMods.mirrorDepth ?? 0);
  const mirrorSymmetricAxis = Boolean(gearMods.mirrorSymmetricAxis);
  const tightropeActive = (gearMods.tightropeDamage ?? 0) > 0;
  const bingoActive = (gearMods.bingoDamage ?? 0) > 0;
  const pendulumActive = (gearMods.pendulumDamage ?? 0) > 0;
  const bingoStampedCardIds = useMemo(() => {
    if (!bingoActive || !run.gear.bingoStamps?.length) return undefined;
    const ids = new Set<string>();
    for (const idx of run.gear.bingoStamps) {
      const id = run.board[idx]?.id;
      if (id) ids.add(id);
    }
    return ids.size > 0 ? ids : undefined;
  }, [bingoActive, run.board, run.gear.bingoStamps]);
  const pendulumTargetCardIds = useMemo(() => {
    if (!pendulumActive || !run.gear.pendulumSide) return undefined;
    const ids = new Set<string>();
    for (const idx of pendulumHalfSlots(run.gear.pendulumSide, run.board.length)) {
      const id = run.board[idx]?.id;
      if (id) ids.add(id);
    }
    return ids.size > 0 ? ids : undefined;
  }, [pendulumActive, run.board, run.gear.pendulumSide]);
  const mirrorCardIds = useMemo(() => {
    if (!mirrorActive || run.gear.lastSetSlots.length === 0) return undefined;
    const ids = new Set<string>();
    for (const idx of [run.gear.lastSetSlots, ...run.gear.mirrorMemory.slice(0, mirrorDepth)].flat()) {
      const id = run.board[idx]?.id;
      if (id) ids.add(id);
      if (mirrorSymmetricAxis) {
        const symId = run.board[Math.floor(idx / 3) * 3 + (2 - (idx % 3))]?.id;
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
  const hasTimedGambleCard = useMemo(() =>
    run.board.some(c => c.thornAt !== undefined || c.fuseAt !== undefined || c.cursedUntil !== undefined || c.fogFlipAt !== undefined || c.emberUntil !== undefined || (Boolean(c.isDud) && c.ashUntil !== undefined) || c.veiledFlashUntilMs !== undefined || (!!c.hot && run.gear.potatoAtMs > 0)),
    [run.board, run.gear.potatoAtMs]
  );
  const gambleClockMs = hasTimedGambleCard ? Math.floor(run.elapsedMs / 500) * 500 : null;
  const hasBackgroundAttribute = run.attributes.includes('background');
  const emberWhiteHotMs = run.passives.includes('crucible_blaze') ? Math.max(1000, passiveTuningOf(run, 'ember.whiteHotMs') || 2000) : undefined;
  const canPeekShell =
    run.passives.includes('three_shell_finale') && run.status === 'playing' && !run.caged &&
    !(isCoop && run.movesLeft !== null && run.movesLeft <= 0) && !coopSession?.state.localMovesExhausted && !halted && !fx.cutIn;
  const monkeyWeights = run.passives.includes('third_card_crown') ? monkeyTapWeightsOf(run) : null;
  const monkeyEarlyLabel = monkeyWeights ? formatMonkeyTapMult(monkeyWeights.earlyW) : undefined;
  const monkeyThirdLabel = monkeyWeights ? formatMonkeyTapMult(monkeyWeights.thirdW) : undefined;
  const trioTapLabels = useMemo<readonly [string, string, string] | undefined>(
    () => (monkeyEarlyLabel && monkeyThirdLabel ? [monkeyEarlyLabel, monkeyEarlyLabel, monkeyThirdLabel] : undefined),
    [monkeyEarlyLabel, monkeyThirdLabel]
  );
  const cardBoardOverlay = useMemo<CardBoardOverlay>(() => ({
    mirrorCardIds, tightropeCardIds, bingoStampedCardIds, pendulumTargetCardIds, potatoAtMs, backgroundAttributeActive: hasBackgroundAttribute,
    bounty: run.gear.bounty, emberWhiteHotMs, onPeekShell: canPeekShell ? handlePeekShell : undefined, trioTapLabels,
  }), [mirrorCardIds, tightropeCardIds, bingoStampedCardIds, pendulumTargetCardIds, potatoAtMs, hasBackgroundAttribute, run.gear.bounty, emberWhiteHotMs, canPeekShell, handlePeekShell, trioTapLabels]);
  const boardPlayerStats = useMemo(() => (run.stats.echoChance ? { ...run.stats, echoChance: 0 } : run.stats), [run.stats]);

  const leavePractice = useCallback(() => {
    band?.cushion?.(2.2);
    if (onSandboxReturn) { onSandboxReturn(); return; }
    onFinish(runRef.current, recordingOf());
  }, [onSandboxReturn, onFinish, recordingOf]);

  const trainingLabActions = useMemo<TrainingLabActions>(() => ({
    onSwapFighter: fighter => dispatch({ type: 'DEV_SWAP_LOADOUT', fighter }),
    onToggleWeapon: weaponId => dispatch({ type: 'DEV_SWAP_LOADOUT', toggleWeaponId: weaponId }),
    onTriggerEvo: () => dispatch({ type: 'DEV_TRIGGER_EVO' }),
    onAdvanceEvo: () => dispatch({ type: 'DEV_ADVANCE_EVO' }),
    onTriggerParry: mode => dispatch({ type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: parryCounterForDummyMode(mode ?? dummyMode) }),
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
  }), [dispatch, dummyMode, leavePractice]);

  const debugActions = useMemo<FightDebugActions>(() => ({
    onSetFoeHp: hp => dispatch({ type: 'DEV_SET_FOE_HP', hp }),
    onToggleFreezeClock: () => dispatch({ type: 'DEV_FREEZE_CLOCK' }),
    onTriggerEvo: () => dispatch({ type: 'DEV_TRIGGER_EVO' }),
    onAdvanceEvo: () => dispatch({ type: 'DEV_ADVANCE_EVO' }),
    onForceParry: window => dispatch({ type: 'DEV_TRIGGER_PARRY', window }),
    onForceSurge: () => dispatch({ type: 'DEV_TOGGLE_SURGE' }),
    onHotSwapWeapon: (weaponId, lv) => dispatch({ type: 'DEV_SWAP_LOADOUT', weaponId, weaponLevel: lv }),
    onSetHearts: hearts => dispatch({ type: 'DEV_SET_HEARTS', hearts }),
  }), [dispatch]);

  const isFirstTimeTutorialNoGear = Boolean(level.rules.noGear) && !isLevelCleared(startSave, level.id);
  const showDamageHud = chrome?.alwaysShowHudStats ? true : (!isFirstTimeTutorialNoGear && shouldShowDamageNumbers(level, startSave)) || Boolean(run.openingTutorial?.damageBarUnlocked);
  const canInspectScoreBar = !run.openingTutorial && (chrome?.alwaysShowHudStats ? true : shouldAllowDamageBarInspect(level, startSave));
  const showCoinsHud = run.features.has('coins') && (Boolean(chrome?.alwaysShowHudStats) || Boolean(startSave.coinsUnlocked)) && !isFirstTimeTutorialNoGear;
  const hasAnyEvoUnlocked = Boolean(chrome?.alwaysShowHudStats) || (startSave.unlockedWeaponEvolutions?.length ?? 0) > 0 || run.weaponEvolutions.length > 0;
  const showPassivesHud = chrome?.alwaysShowHudStats ? true : shouldShowPassiveHud(level, startSave);

  const { replayRelevantCombatGuide } = useCombatSpotlights({
    run, level: effectiveLevel, anchors, stageOriginRef, autoPlayer: Boolean(autoPlayer || isReplayClean),
    isCoop, isSpire: Boolean(chrome), practice, ended, opening, fxBusy: fx.busy,
    blockedByModal: isReplayClean || paused || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || evoExplainerPaused || Boolean(pendingFirstEvoIntro) || Boolean(firstMismatchCards) || Boolean(activeExamplesGuide) || Boolean(pendingExamplesGuide) || Boolean(activePatternNudge) || Boolean(pendingPatternNudge) || Boolean(activeFirstTrigger) || settingsOpen || Boolean(fx.cutIn) || isFeedbackOpen,
    evolutionCutInActive: Boolean(fx.cutIn),
    suppressEvoIgnitedSpotlight: !isCoop && (Boolean(pendingFirstEvoIntro) || evoExplainerPaused || seenCoach.current.has(COACH_KEYS.evoCounterIntro)),
    showPassivesHud, showDamageHud, canInspectScoreBar,
    sacrificeUnlocked: isSacrificeUnlocked(level) && run.hearts !== null && run.maxHearts !== null,
    showInactivityBar: Boolean(ui.showInactivityBar),
    swappedTriggerWeaponId,
    swapFirstTriggerSeen: seenCoach.current.has(COACH_KEYS.swapFirstTrigger),
    onSwapFirstTriggerShown: handleSwapFirstTriggerShown,
    quietMs,
  });

  useEffect(() => {
    if (
      !pendingFirstEvoIntro ||
      fx.cutIn ||
      fx.busy ||
      ended ||
      paused ||
      spotlightFrozen ||
      spotlight?.isActive ||
      inspect ||
      hudInspect ||
      evoExplainerPaused ||
      activeExamplesGuide ||
      pendingExamplesGuide ||
      activePatternNudge ||
      pendingPatternNudge ||
      activeFirstTrigger ||
      firstMismatchCards ||
      tip ||
      settingsOpen ||
      isFeedbackOpen
    ) {
      return;
    }
    const payload = pendingFirstEvoIntro;
    setPendingFirstEvoIntro(null);
    openEvoExplainer({
      fighter: runRef.current.fighter,
      evoCounter: Math.max(payload.evoCounter, runRef.current.evoCounter ?? 1),
      firstTime: true,
      triggeredEvoName: payload.evoLabel,
    });
  }, [
    pendingFirstEvoIntro, fx.cutIn, fx.busy, ended, paused, spotlightFrozen, spotlight?.isActive,
    inspect, hudInspect, evoExplainerPaused, activeExamplesGuide, pendingExamplesGuide,
    activePatternNudge, pendingPatternNudge, activeFirstTrigger, firstMismatchCards, tip, settingsOpen, isFeedbackOpen, openEvoExplainer,
  ]);

  const parryPhase = run.parry?.phase;
  const parryCounter = run.parry?.spec.counter;
  const allowLockedCurseParry = canMatchLockedCurse(run);
  const parryCounterAvailable = useMemo(() => {
    if (parryPhase !== 'windup' || !parryCounter || parryCounter.kind === 'any') return true;
    const liveBoard = run.replacing.length > 0 ? run.board.filter(c => !run.replacing.includes(c.id)) : run.board;
    return boardHasCounterSet(liveBoard, run.attributes, parryCounter, undefined, allowLockedCurseParry);
  }, [parryPhase, parryCounter, run.board, run.replacing, run.attributes, allowLockedCurseParry]);
  const surgeNextTrait = run.surge ? (run.surge.surgeTrait ?? pickSurgeTrait(run)) : null;
  const surgeStepMult = run.surge
    ? run.surge.active
      ? dimensionStepMultiplier(
          run.surge.surgeTrait
            ? effectiveDimensions({ attributes: run.attributes.filter(a => a !== run.surge!.surgeTrait), simplified: run.simplified })
            : Math.max(1, effectiveDimensions(run) - 1),
          effectiveDimensions(run)
        )
      : dimensionStepMultiplier(effectiveDimensions(run), effectiveDimensions(run) + 1)
    : 4;

  const clearTaunting = useCallback(() => setTaunting(false), []);
  const handleAllyImpact = useCallback((hitKind: HitKind, damage?: number) => {
    if (runRef.current.status !== 'playing') return;
    triggerEnemyReaction('pain', { hitTier: 0, hitKind, moveKind: 'hit', damage, isLeadBeat: true });
  }, [triggerEnemyReaction]);
  const {
    localGiftSets, allyReaction, allyReactionPlayerId, allyVolleys, allyPendingDamage, coopToast,
    notifyCoopOutbound, handleSendCoopGift, handleCageCheer,
  } = useCoopFightSync({
    coopSession, run, runRef, ended, isVictory: fightVictory, inParryWindup: run.parry?.phase === 'windup',
    parryCounterAvailable, dispatch, later, onClearTaunting: clearTaunting, effects, reducedMotion,
    onAllyImpact: handleAllyImpact, conductor,
  });
  notifyCoopOutboundRef.current = notifyCoopOutbound;
  const shownHp = Math.min(run.foeMaxHp, Math.round(run.foeHp + fx.pendingDamage + incoming + allyPendingDamage));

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
    showEventBanner(callout.text, 4500);
  }, [run.parry?.phase, run.parry?.warned, run.parry?.msLeft, ended, practice, colorblind, showEventBanner]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasAlmostReadyEvo = run.weaponEvolutions.some(e => e.phase === 'charging' && e.almostReady);
  useEffect(() => {
    if (ended || practice || !hasAlmostReadyEvo) return;
    const callout = evoAlmostOnboardingCallout(run, { seenEvoAlmost: seenCoach.current.has(EVO_ALMOST_COACH_KEY), colorblind });
    if (!callout) return;
    seenCoach.current.add(callout.key);
    onCoachMarkSeen(callout.key);
    showEventBanner(callout.text, 4500);
  }, [hasAlmostReadyEvo, ended, practice, colorblind, showEventBanner]); // eslint-disable-line react-hooks/exhaustive-deps

  const sacrificeUnlocked = !fighterTutorial && !isReplayClean && isSacrificeUnlocked(level) && run.hearts !== null && run.maxHearts !== null;
  const sacrificeTimed = run.timeLeft !== null;
  const sacrificeCdSec = Math.ceil((run.sacrificeCooldownMs ?? 0) / 1000);
  const sacrificeOnCooldown = sacrificeTimed ? sacrificeCdSec > 0 : Boolean(run.sacrificeUsedThisWave);
  const canSacrifice = playing && !fx.cutIn && sacrificeUnlocked && run.hearts !== null && run.hearts > 1 && !sacrificeOnCooldown;
  const disarmSwap = useCallback(() => {
    clearTimerRef(swapArmTimerRef);
    setSwapArmed(false);
  }, []);
  useEffect(() => {
    if (!canSacrifice || ended || paused) disarmSwap();
  }, [canSacrifice, ended, paused, disarmSwap]);
  const handleSacrifice = useCallback(() => {
    if (!canSacrifice) return;
    disarmSwap();
    void triggerHaptic?.('warning');
    triggerMistake({ isInvalidSet: false });
    setMistakeNote(null); setMistakeCards(null); setEventBannerNote(null);
    dispatch({ type: 'SACRIFICE', cardIds: boardSelectedCardsRef.current.map(c => c.id) });
  }, [canSacrifice, disarmSwap, dispatch, triggerMistake]);
  const handleSacrificeButtonPress = useCallback(() => {
    if (!canSacrifice) return;
    if (!swapArmed) {
      sfx('click');
      void selectionHaptic?.();
      setSwapArmed(true);
      clearTimerRef(swapArmTimerRef);
      swapArmTimerRef.current = setTimeout(() => {
        swapArmTimerRef.current = null;
        setSwapArmed(false);
      }, SWAP_CONFIRM_MS);
      return;
    }
    handleSacrifice();
  }, [canSacrifice, swapArmed, handleSacrifice]);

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

  const inspectorOpen = Boolean(inspect) || Boolean(hudInspect) || evoExplainerPaused;
  const keyboardBoardBlocked =
    ended || isReplay || isFeedbackOpen || spotlightFrozen || Boolean(run.caged) || Boolean(defeatOverlay) || defeatFreezeActive ||
    Boolean(firstMismatchCards) || Boolean(activeExamplesGuide) || Boolean(activePatternNudge) || Boolean(activeFirstTrigger) || Boolean(tip) || Boolean(fx.cutIn) || run.status === 'intermission';

  useKeyboardNav({
    enabled: !keyboardBoardBlocked && !paused && !inspectorOpen,
    priority: KEY_PRIORITY.SCREEN,
    onCancel: () => setPaused(true),
    onHint: run.features.has('hints') ? () => { if (canUseHint) setHintTrigger(t => t + 1); } : undefined,
    onSacrifice: sacrificeUnlocked ? handleSacrificeButtonPress : undefined,
    onClear: () => setClearSelectionTrigger(t => t + 1),
    onCardSlot: index => { if (playing && !fx.cutIn && index < run.board.length) setKeyCardSlot(prev => ({ index, seq: (prev?.seq ?? 0) + 1 })); },
  });
  const closeMismatchKey = () => { sfx('click'); dismissFirstMismatch(); };
  const closeTipKey = () => { sfx('click'); setTips(q => q.slice(1)); };
  useKeyboardNav({ enabled: Boolean(firstMismatchCards) && !isReplay, priority: KEY_PRIORITY.MODAL, onConfirm: closeMismatchKey, onCancel: closeMismatchKey });
  useKeyboardNav({ enabled: Boolean(activeFirstTrigger) && !ended && !isReplay, priority: KEY_PRIORITY.MODAL, onConfirm: dismissFirstTrigger, onCancel: dismissFirstTrigger });
  useKeyboardNav({ enabled: Boolean(tip) && !ended && !isReplay && !paused && !firstMismatchCards && !activeExamplesGuide, priority: KEY_PRIORITY.MODAL, onConfirm: closeTipKey, onCancel: closeTipKey });
  useKeyboardNav({ enabled: (Boolean(inspect) || Boolean(hudInspect)) && !paused && !evoExplainerPaused && !isReplay, priority: KEY_PRIORITY.MODAL, onCancel: () => { setInspect(null); setHudInspect(null); } });
  useKeyboardNav({ enabled: paused && !settingsOpen && !isReplay, priority: KEY_PRIORITY.MODAL, onCancel: () => setPaused(false) });

  useAndroidBackHandler(() => {
    if (evoExplainerPaused || isFeedbackOpen) return false;
    if (settingsOpen) { setSettingsOpen(false); return true; }
    if (inspect) { setInspect(null); return true; }
    if (hudInspect) { closeHudInspect(); return true; }
    if (firstMismatchCards) { dismissFirstMismatch(); return true; }
    if (activeFirstTrigger) { dismissFirstTrigger(); return true; }
    if (tip) { setTips(q => q.slice(1)); return true; }
    if (activeExamplesGuide) { dismissExamplesGuide(); return true; }
    if (activePatternNudge) { dismissPatternNudge(); return true; }
    if (paused) { setPaused(false); return true; }
    if (!ended && !defeatOverlay && !defeatFreezeActive && !fx.cutIn && !spotlightFrozen) {
      setPaused(true);
    }
    return true;
  }, !isReplay);

  const effectiveMistakeNote = mistakeCards && mistakeCards.length === 3 ? explainInvalidPick(mistakeCards, run.attributes, run.fighter, colorblind) : mistakeNote;
  const surgeGuidedCount = (seenCoach.current.has(COACH_KEYS.surgeGuided1) ? 1 : 0) + (seenCoach.current.has(COACH_KEYS.surgeGuided2) ? 1 : 0);
  const tutorialGuidance = useMemo(
    () => fighterTutorial && tutorialTracker && !isReplayClean
      ? computeFighterTutorialGuidance(runRef.current, tutorialTracker, {
          selectedCount: boardSelectedCount, selectedCards: boardSelectedCards,
          mistakeNote: effectiveMistakeNote, mistakeCards, colorblind, returnLabel: sandboxReturnLabel,
        })
      : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on board/action state instead of raw `run` so calm ticks skip recalculation
    [fighterTutorial, tutorialTracker, isReplayClean, run.status, run.board, run.replacing, run.attributes, run.matches, run.mistakes, run.parry?.phase, run.passive, run.weapons, boardSelectedCount, boardSelectedCards, effectiveMistakeNote, mistakeCards, colorblind, sandboxReturnLabel]
  );
  useEffect(() => { if (tutorialTracker) { setMistakeNote(null); setMistakeCards(null); } }, [tutorialTracker?.stepIndex, tutorialTracker?.completed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tutorialTracker?.completed && !tutorialCompleteCueRef.current) { tutorialCompleteCueRef.current = true; sfx('confirm'); } }, [tutorialTracker?.completed]);
  const wantsTutorialParry = Boolean(tutorialGuidance?.wantsParryWindup);
  useEffect(() => {
    if (wantsTutorialParry && playing && run.replacing.length === 0) dispatch({ type: 'DEV_TRIGGER_PARRY', window: 'windup', counter: { kind: 'any' } });
  }, [wantsTutorialParry, playing, run.replacing.length, run.parry?.phase, dispatch]);

  const traitChecks = showsTraitChecks(effectiveLevel) || Boolean(tutorialGuidance?.showTraitChecks);
  const needsSelectionDetails =
    !isReplayClean &&
    (Boolean(fighterTutorial) ||
      (!run.level.rules.sandbox &&
        (isFirstLevel || traitChecks || Boolean(effectiveMistakeNote) ||
          (Boolean(run.surge?.active) && ui.disableAutoHint !== true && surgeGuidedCount < 2) ||
          (ui.disableAutoHint !== true && assistTier > 0))));
  const needsSelectionDetailsRef = useRef(needsSelectionDetails);
  needsSelectionDetailsRef.current = needsSelectionDetails;
  useEffect(() => {
    if (needsSelectionDetails) {
      const held = boardSelectedCardsRef.current;
      setBoardSelectedCards(held); setBoardSelectedCount(held.length); setSelectedCount(held.length);
    }
  }, [needsSelectionDetails, setSelectedCount]);

  const surgeActive = Boolean(run.surge?.active);
  const surgeNudgeReady = Boolean(
    run.surge?.active &&
      ui.disableAutoHint !== true &&
      surgeGuidedCount < 2 &&
      SURGE_RULES.surgeMs - run.surge.msLeft >= 5000 &&
      quietMs >= 5000
  );
  const liveGuidance = useMemo(
    () => isReplayClean ? null : tutorialGuidance ? tutorialGuidance.hint : computeLiveGuidance(runRef.current, {
      selectedCount: boardSelectedCount, selectedCards: boardSelectedCards, mistakeNote: effectiveMistakeNote, mistakeCards,
      seenIntro: coachDismissed || Boolean(chrome), noAssist: ui.disableAutoHint === true, colorblind, consecutiveLosses, surgeGuidedCount, assistsUsed,
      seenSwapFirstTrigger: seenCoach.current.has(COACH_KEYS.swapFirstTrigger),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on granular board/status/quantized assist milestones so calm ticks never recompute O(N^3) allSets()
    [
      isReplayClean, tutorialGuidance, run.status, run.level, run.fighter, run.foeName, run.board, run.replacing,
      run.attributes, run.matches, run.foeHp, run.movesLeft, run.challengeMet, run.openingTutorial, run.lastSetIgnition,
      run.weaponSwaps, swappedTriggerWeaponId,
      surgeActive, surgeNudgeReady, assistTier, boardSelectedCount, boardSelectedCards, effectiveMistakeNote, mistakeCards,
      coachDismissed, chrome, ui.disableAutoHint, colorblind, consecutiveLosses, surgeGuidedCount, assistsUsed,
    ]
  );
  useEffect(() => { if (liveGuidance?.kind === 'rescue') assistShownThisMatchRef.current = true; }, [liveGuidance?.kind, run.matches]);
  const glowKey = liveGuidance && liveGuidance.glowIds.length > 0 ? liveGuidance.glowIds.join('|') : '';
  const activeGlowIds = useMemo(() => (glowKey ? glowKey.split('|') : undefined), [glowKey]);
  const dimKey = liveGuidance && liveGuidance.dimIds.length > 0 ? liveGuidance.dimIds.join('|') : '';
  const activeDimIds = useMemo(() => (dimKey ? dimKey.split('|') : undefined), [dimKey]);

  const tutorialPhase = run.openingTutorial?.phase ?? null;
  useEffect(() => {
    if (!tutorialPhase) return;
    setLastSet(null); setMistakeNote(null); setMistakeCards(null);
    if (canAutoShowExamples && (tutorialPhase === 'color' || tutorialPhase === 'shape' || tutorialPhase === 'combine') && !shownExamplesRef.current.has(tutorialPhase)) {
      setPendingExamplesGuide(tutorialPhase);
    }
  }, [tutorialPhase, canAutoShowExamples]);

  useEffect(() => {
    if (!pendingExamplesGuide || fx.busy || ended || paused || Boolean(firstMismatchCards) || Boolean(activeExamplesGuide) || Boolean(activeFirstTrigger) || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || spotlightFrozen) return;
    shownExamplesRef.current.add(pendingExamplesGuide);
    setExamplesReviewMode(false);
    setActiveExamplesGuide(pendingExamplesGuide);
    setPendingExamplesGuide(null);
  }, [pendingExamplesGuide, fx.busy, ended, paused, firstMismatchCards, activeExamplesGuide, activeFirstTrigger, tip, inspect, hudInspect, spotlightFrozen]);

  const tutorialPatternNudge = run.openingTutorial?.pendingPatternNudge ?? null;
  useEffect(() => {
    if (!canAutoShowExamples || !tutorialPatternNudge) return;
    if (tutorialPhase !== 'color' && tutorialPhase !== 'shape' && tutorialPhase !== 'combine') return;
    const key = `${tutorialPhase}:${tutorialPatternNudge}`;
    if (shownPatternNudgesRef.current.has(key)) return;
    shownPatternNudgesRef.current.add(key);
    setPendingPatternNudge({ direction: tutorialPatternNudge, context: tutorialPhase });
  }, [canAutoShowExamples, tutorialPatternNudge, tutorialPhase]);

  useEffect(() => {
    if (!pendingPatternNudge || fx.busy || ended || paused || Boolean(firstMismatchCards) || Boolean(activeExamplesGuide) || Boolean(pendingExamplesGuide) || Boolean(activePatternNudge) || Boolean(activeFirstTrigger) || Boolean(tip) || Boolean(inspect) || Boolean(hudInspect) || spotlightFrozen) return;
    setActivePatternNudge(pendingPatternNudge);
    setPendingPatternNudge(null);
  }, [pendingPatternNudge, fx.busy, ended, paused, firstMismatchCards, activeExamplesGuide, pendingExamplesGuide, activePatternNudge, activeFirstTrigger, tip, inspect, hudInspect, spotlightFrozen]);

  const availableExamplesGuide: SetExampleGuideId | null =
    tutorialPhase === 'color' || tutorialPhase === 'shape' || tutorialPhase === 'combine' ? tutorialPhase : isNumberDebutLevel ? 'number' : null;
  const reopenExamplesGuide = useCallback(() => {
    if (!availableExamplesGuide || ended) return;
    sfx('click'); setExamplesReviewMode(true); setActiveExamplesGuide(availableExamplesGuide);
  }, [availableExamplesGuide, ended]);

  const autoPlayerPreferredCardIds = useMemo<string[] | undefined>(() => {
    if (!autoPlayer || !run.openingTutorial) return undefined;
    const missing = tutorialMissingPattern(run.openingTutorial);
    if (!missing) return undefined;
    const available = run.board.filter(c => isSelectable(c) && !run.replacing.includes(c.id));
    return allSets(available, run.attributes).find(s => matchesTutorialPattern(s, run.attributes, missing))?.map(c => c.id);
  }, [autoPlayer, run.openingTutorial, run.board, run.replacing, run.attributes]);

  useEffect(() => { if (__DEV__ && Platform.OS === 'web') (window as unknown as { __trioevoLit?: string[] }).__trioevoLit = activeGlowIds ?? []; }, [activeGlowIds]);

  const [remark, setRemark] = useState<string | null>(null);
  const saidRemarks = useRef(new Set<string>());
  const remarks = useMemo(() => fightRemarks(run, allGoalsMet), [run.status, run.level, run.fighter, run.hearts, run.maxHearts, run.foeHp, run.foeMaxHp, run.foeName, run.wave, run.combo, allGoalsMet]); // eslint-disable-line react-hooks/exhaustive-deps
  const nextRemark = remarks.find(r => !saidRemarks.current.has(r.key));
  useEffect(() => { if (!nextRemark) return; saidRemarks.current.add(nextRemark.key); setRemark(nextRemark.text); }, [nextRemark?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const [foeBark, setFoeBark] = useState<string | null>(null);
  const saidFoeBarks = useRef(new Set<string>());
  const nextFoeBark = useMemo(() => foeMidFightBark(run), [run.status, run.level, run.foe.tier, run.parry?.phase, run.foeHp, run.foeMaxHp, run.wave]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!nextFoeBark || saidFoeBarks.current.has(nextFoeBark.key)) return; saidFoeBarks.current.add(nextFoeBark.key); setFoeBark(nextFoeBark.text); }, [nextFoeBark?.key]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const { height: windowH } = useWindowDimensions();
  const modalMaxH = Math.max(220, Math.round((stage.h > 0 ? stage.h : windowH) * 0.92) - 16);
  const isWide = stage.w >= STAGE.wideFrom && stage.w > stage.h;
  const isShortLandscape = isWide && stage.h > 0 && stage.h < 540;
  const isShortPhone = !isWide && stage.h > 0 && stage.h <= 700;
  const hudPanelW = isWide
    ? stage.w < 760 ? Math.min(272, Math.max(236, Math.round(stage.w * 0.39)))
      : stage.w < 980 ? Math.min(340, Math.max(280, Math.round(stage.w * 0.36)))
      : Math.min(390, Math.max(350, Math.round(stage.w * 0.305)))
    : stage.w > 0 ? stage.w : 375;

  const hasThreeColGeometry = useMemo(
    () => Boolean(run.level.rules.hazards?.snares) || run.board.some(c => Boolean(c.isGiant || c.giantHostId || c.snare)),
    [run.level.rules.hazards?.snares, run.board]
  );
  const boardColumns = typeof resolveBoardColumns === 'function'
    ? resolveBoardColumns(run.board.length, isShortLandscape, hasThreeColGeometry)
    : 3;
  const boardRows = Math.max(1, Math.ceil(run.board.length / boardColumns));
  const stageLayoutRows = Math.max(maxStageBoardRows, boardRows);
  const compactBoardRows = !isWide && stageLayoutRows >= 5;
  const isCompactGrid = run.board.length <= 9;
  const idealCardH = stage.w > 0
    ? stageLayoutRows <= 3 ? ((Math.min(stage.w, 560) - 36) / 3) * 1.06 : (Math.min(stage.w, 560) - 36) / 3 / 0.82
    : 126;
  const parryReservedPx = run.parry ? (isShortPhone ? COUNTER_BAR_TRAY_COMPACT_H : COUNTER_BAR_TRAY_H) : 0;
  const chromePx = STAGE.chromePx + (traitChecks ? TRAIT_CHECKS_HEIGHT + 4 : 0) + (showDamageHud || run.surge ? 28 : 0) + parryReservedPx;
  const stageH = isWide
    ? isShortLandscape ? Math.min(STAGE.wideH, Math.max(68, Math.round(stage.h * 0.195))) : STAGE.wideH
    : stageLayoutRows >= 5 ? (isShortPhone ? STAGE.minShort : STAGE.min)
    : stageLayoutRows === 4 ? (isShortPhone ? 58 : stage.h >= 780 ? 114 : STAGE.minMid)
    : stage.h > 0 ? Math.round(Math.max(86, Math.min(effectiveLevel.id === '1-1' ? STAGE.maxGuide : STAGE.maxSparse, stage.h - insets.top - insets.bottom - chromePx - stageLayoutRows * (idealCardH + 6))))
    : 112;
  const roomyStage = (isWide && !isShortLandscape) || stageH >= STAGE.roomy;
  const compactStage = !roomyStage;
  const portraitHeroCap = stageH >= 155 ? (effectiveLevel.isBoss ? 76 : 94) : (effectiveLevel.isBoss ? 64 : 76);
  const portraitFoeCap = stageH >= 155 ? 108 : 88;
  const fighterSize = roomyStage
    ? Math.round(Math.max(58, Math.min(isWide ? (effectiveLevel.isBoss ? 90 : 104) : portraitHeroCap, stageH - (run.hearts !== null ? 24 : 14))))
    : isShortLandscape ? Math.round(Math.max(36, Math.min(44, stageH - (run.hearts !== null ? 24 : 10))))
    : Math.round(Math.max(40, Math.min(effectiveLevel.isBoss ? 44 : 50, stageH - 6)));
  const baseFoeSize = roomyStage
    ? Math.round(Math.min(isWide ? 116 : portraitFoeCap, stageH - 8))
    : isShortLandscape ? Math.round(Math.max(36, Math.min(48, stageH - 10)))
    : Math.round(Math.max(42, Math.min(54, stageH - 4)));
  const foeSize = effectiveLevel.isBoss
    ? Math.max(Math.ceil(fighterSize * 1.4), roomyStage ? Math.round(Math.min(isWide ? 124 : stageH >= 155 ? 116 : 96, stageH - 4)) : Math.round(Math.min(62, stageH + 8)))
    : isEliteFight ? Math.max(Math.ceil(fighterSize * 1.2), baseFoeSize) : baseFoeSize;

  const foeSpeechText = taunting && taunt ? taunt : foeBark;
  const foeTalking = !!foeSpeechText && !explaining && !ended;
  const holdTransientBubble = compactStage && (fx.busy || fx.beats.length > 0) && !foeTalking && !explaining && coachKind !== 'lesson' && coachKind !== 'rescue';

  const remarkVisible = appActive && remark !== null && coachText === remark && !ended && !halted && !holdTransientBubble && !foeTalking;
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

  const bubbleSuppressed = Boolean(spotlight?.isActive || isReplayClean || activeExamplesGuide || activePatternNudge);
  const fighterBubbleSpec = coachText && !ended && !holdTransientBubble ? {
    testID: 'run-coach-banner',
    speaker: run.fighter,
    text: coachText,
    kind: coachKind as React.ComponentProps<typeof StageBubble>['kind'],
    tail: (roomyStage ? 'down' : 'left') as 'down' | 'left',
    enterDelayMs: 0,
    isFoe: false,
    onPress: coachKind !== 'lesson' && coachKind !== 'rescue'
      ? () => { setCoachDismissed(true); setEventBannerNote(null); setMistakeNote(null); setMistakeCards(null); setLastSet(null); setRemark(null); }
      : undefined,
  } : null;
  const foeBubbleSpec = foeTalking ? {
    testID: taunting && taunt ? 'run-foe-taunt' : 'run-foe-bark',
    speaker: run.foeName,
    text: `“${foeSpeechText}”`,
    kind: 'foe' as React.ComponentProps<typeof StageBubble>['kind'],
    tail: (roomyStage ? 'down-right' : 'right') as 'down-right' | 'right',
    enterDelayMs: opening && !isRetry && taunting && effects ? 200 : 0,
    isFoe: true,
    onPress: undefined,
  } : null;
  const activeBubbleSpec = bubbleSuppressed ? null : (foeBubbleSpec ?? fighterBubbleSpec);
  const lastBubbleSpecRef = useRef(activeBubbleSpec);
  if (activeBubbleSpec) lastBubbleSpecRef.current = activeBubbleSpec;
  const shownBubbleSpec = activeBubbleSpec ?? lastBubbleSpecRef.current;
  const coachBubble = shownBubbleSpec ? (
    <StageBubble
      visible={Boolean(activeBubbleSpec)}
      testID={shownBubbleSpec.testID} speaker={shownBubbleSpec.speaker} text={shownBubbleSpec.text} kind={shownBubbleSpec.kind}
      tail={shownBubbleSpec.tail} compact={compactStage} constrained={roomyStage && !isWide}
      maxTextLines={isShortLandscape ? 3 : undefined} enterDelayMs={shownBubbleSpec.enterDelayMs}
      onPress={shownBubbleSpec.onPress}
    />
  ) : null;

  const hasRichResources = (showPassivesHud && run.passives.length > 0) || totalOvershields > 0 || run.features.has('coins') || run.features.has('hints') || sacrificeUnlocked;
  const hasResourceRow = run.movesLeft !== null || practice || secondsLeft !== null || hasRichResources;
  const hasBeltDock = run.weapons.length > 0;
  const useSingleSparseRow = !hasRichResources && (hasResourceRow || run.weapons.length > 0);
  const inlineSynergyOnBelt = !useSingleSparseRow && hasBeltDock && run.weapons.length > 0 && run.weapons.length <= 3;
  const selfShadingActive = Boolean(run.shadingOverrideUntilMs && run.shadingOverrideUntilMs > run.elapsedMs);
  const selfShadingSecs = selfShadingActive ? Math.max(1, Math.ceil((run.shadingOverrideUntilMs! - run.elapsedMs) / 1000)) : 0;
  const totalSlotBonus = useMemo(() => (run.slotBonus ?? []).reduce((sum, v) => sum + (v > 0 ? v : 0), 0), [run.slotBonus]);
  const hasAnyStickyCard = useMemo(() => run.board.some(c => !c.isDud && !c.isFaceDown && isCardSticky(c)), [run.board]);
  const turtleSlot = run.passive.turtleSlot;
  const turtleSpotDamage = run.passive.turtleSpotDamage;
  const turtleSpotMisses = run.passive.turtleSpotMisses;
  const turtleSpotOverlay = useMemo(() => {
    if (turtleSlot === null || turtleSlot < 0 || turtleSlot >= run.board.length) return null;
    return {
      slot: turtleSlot,
      damage: turtleSpotDamage,
      misses: turtleSpotMisses,
      maxMisses: Math.max(1, Math.round(passiveTuningOf(runRef.current, 'cairn.shatterMisses') || 3)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passiveTuningOf reads runRef.current, invalidated by weaponEvolutions & blankEvolutionRules
  }, [turtleSlot, turtleSpotDamage, turtleSpotMisses, run.board.length, run.weaponEvolutions, run.blankEvolutionRules]);
  const hasAnySynergyItems = purityLive || Boolean(run.simplified) || run.doubleNext > 0 || run.nextSetMultiplier > 1 || selfShadingActive || totalSlotBonus > 0 || hasTrickGearChips(gearMods);
  const hasSynergyChips = !inlineSynergyOnBelt && hasAnySynergyItems;
  const thumbZoneGuarded = !isWide && (run.parry?.phase === 'windup' || boardSelectedCount > 0);
  const handleGuardedChipTap = useCallback(() => {
    void selectionHaptic?.();
    setGuardHintToast('Hold chip to inspect mid-Match');
    clearTimerRef(guardHintTimerRef);
    guardHintTimerRef.current = setTimeout(() => {
      guardHintTimerRef.current = null;
      setGuardHintToast(null);
    }, GUARD_HINT_TOAST_MS);
  }, []);
  useEffect(() => {
    if (!thumbZoneGuarded && guardHintToast) {
      clearTimerRef(guardHintTimerRef);
      setGuardHintToast(null);
    }
  }, [thumbZoneGuarded, guardHintToast]);

  const noteInspectTip = useCallback(() => {
    if (!isWide && !isHudInspectTipSeen()) { markHudInspectTipSeen(); setShowInspectGuardTip(true); }
    else setShowInspectGuardTip(false);
  }, [isWide]);
  const openHudInspect = useCallback((target: HudInspectTarget) => {
    sfx('click');
    clearTimerRef(guardHintTimerRef);
    setGuardHintToast(null);
    if (target.kind === 'score') {
      spotlight?.notifyTargetActivated('combat:score-bar');
      if (runRef.current.openingTutorial && !runRef.current.openingTutorial.breakdownInspected) dispatch({ type: 'TUTORIAL_MARK_INSPECTED' });
    }
    noteInspectTip();
    setHudInspect(target);
  }, [spotlight, dispatch, noteInspectTip]);
  const openWeaponInspect = useCallback((weapon: Weapon) => { sfx('click'); clearTimerRef(guardHintTimerRef); setGuardHintToast(null); noteInspectTip(); setInspect(weapon); }, [noteInspectTip]);
  const openWeaponFeedback = useCallback((weapon: Weapon) => {
    if (!isDevBuild) return;
    sfx('confirm');
    openItemFeedback({
      targetType: 'weapon', targetId: weapon.id, equippedEvolutionId: save.equippedEvolutions?.[weapon.id] ?? null,
      fightContext: { mode: chrome ? 'spire' : 'adventure', levelId: level.id, fighter: save.selectedFighter, equippedWeapons: run.weapons.map(w => w.id), damageDealt: Math.round(run.totalDamage) },
    });
  }, [isDevBuild, openItemFeedback, save.equippedEvolutions, save.selectedFighter, chrome, level.id, run.weapons, run.totalDamage]);

  const usePortrait4Band = !isWide;
  const isUltraNarrowPortrait = usePortrait4Band && stage.w > 0 && stage.w < 360;
  const showChallenge = !practice && !chrome?.statusBanner && level.id !== '1-1';
  const collapseChallengeToTopBar = showChallenge && compactBoardRows && allGoalsSettled;
  const stageHeroPassives = usePortrait4Band && !coopSession && !fighterTutorial && showPassivesHud ? run.passives.filter(id => !WIDE_STAGE_PASSIVES.has(id)) : [];
  const overflowPassives = usePortrait4Band && showPassivesHud ? (coopSession || fighterTutorial ? run.passives : run.passives.filter(id => WIDE_STAGE_PASSIVES.has(id))) : [];
  const showPortraitOverflowRow = usePortrait4Band && (overflowPassives.length > 0 || (Boolean(coopSession) && totalOvershields > 0) || hasAnySynergyItems);
  const challengeInTopBar = usePortrait4Band && showChallenge && !dualGoals && (Boolean(run.surge) || compactBoardRows || showPortraitOverflowRow || Boolean(run.parry));
  const hasUnifiedDamageSurge = usePortrait4Band && !practice && showDamageHud && Boolean(run.surge);
  const hasUnifiedDamageChallenge = usePortrait4Band && !practice && showDamageHud && !run.surge && showChallenge && !challengeInTopBar && !dualGoals;
  const portraitRightReserve = usePortrait4Band ? (run.features.has('hints') ? 60 : 0) + (sacrificeUnlocked ? (isUltraNarrowPortrait ? 52 : 100) : 0) + (showCoinsHud && run.coins > 0 ? 54 : 0) + 12 : 0;
  const showPortraitActionDock = usePortrait4Band && (hasBeltDock || run.features.has('hints') || sacrificeUnlocked || (showCoinsHud && run.coins > 0));
  const beltReservedRightPx = usePortrait4Band
    ? portraitRightReserve
    : useSingleSparseRow && (run.movesLeft !== null || practice || secondsLeft !== null) ? (run.movesLeft !== null ? 142 : 116) : 0;
  const boardMaxWidth = isWide
    ? isShortLandscape
      ? boardColumns >= 4
        ? Math.min(boardColumns >= 5 ? 760 : 680, Math.max(380, Math.round((stage.h - 12) * (boardColumns / Math.max(2, boardRows)) * 1.15)))
        : Math.min(boardRows <= 2 ? 480 : 640, Math.max(320, Math.round((stage.h - 12) * (boardRows >= 5 ? 1.18 : 1.1))))
      : Math.min(boardRows <= 2 ? 560 : 760, Math.max(460, Math.round((stage.h - 20) * (boardRows <= 2 ? 0.86 : 0.94))))
    : undefined;
  const compactBoardMaxHeight = useMemo(() => {
    if (!isCompactGrid || stage.w <= 0) return undefined;
    const availW = isWide ? Math.min(boardMaxWidth ?? 560, Math.max(260, stage.w - hudPanelW - 24)) : Math.min(stage.w - 18, 560);
    const colW = Math.max(72, (availW - 32) / boardColumns);
    return Math.round(boardRows * (colW * (boardRows <= 2 ? 1.06 : 1.05)) + Math.max(0, boardRows - 1) * 8 + 14);
  }, [isCompactGrid, stage.w, isWide, boardMaxWidth, hudPanelW, boardColumns, boardRows]);

  const openScoreInspect = useCallback(() => openHudInspect({ kind: 'score' }), [openHudInspect]);
  const openFoeInspect = useCallback(() => openHudInspect({ kind: 'foe' }), [openHudInspect]);
  const scoreBarPress = canInspectScoreBar ? openScoreInspect : undefined;
  const closeHudInspect = useCallback(() => setHudInspect(null), []);
  const handleSelectedCount = useCallback((c: number) => {
    if (needsSelectionDetailsRef.current) { setBoardSelectedCount(c); setSelectedCount(c); return; }
    const next = c > 0 ? 1 : 0;
    setBoardSelectedCount(prev => ((prev > 0 ? 1 : 0) === next ? prev : next));
    setSelectedCount(next);
  }, [setSelectedCount]);
  const handleSnareTapWarning = useCallback((_card: Card, _safeTarget: Card | null) => {
    const now = Date.now();
    if (now - lastSnareWarnAtRef.current < 150) return;
    lastSnareWarnAtRef.current = now;
    const isSnareIntro = effectiveLevel.id === '2-5' || effectiveLevel.introduces === 'snares';
    if (!isSnareIntro && seenCoach.current.has(SNARE_TAP_GUARD_COACH_KEY)) return;
    if (!seenCoach.current.has(SNARE_TAP_GUARD_COACH_KEY)) {
      seenCoach.current.add(SNARE_TAP_GUARD_COACH_KEY);
      onCoachMarkSeen(SNARE_TAP_GUARD_COACH_KEY);
    }
    void selectionHaptic?.();
    setSnareWarningToast(SNARE_TAP_GUARD_TEXT);
    clearTimerRef(snareWarningTimerRef);
    snareWarningTimerRef.current = setTimeout(() => {
      snareWarningTimerRef.current = null;
      setSnareWarningToast(null);
    }, SNARE_TAP_GUARD_MS);
  }, [effectiveLevel.id, effectiveLevel.introduces, onCoachMarkSeen]);

  const handleSelectedCards = useCallback((cards: Card[]) => {
    const prevIds = new Set(boardSelectedCardsRef.current.map(c => c.id));
    boardSelectedCardsRef.current = cards;
    if (needsSelectionDetailsRef.current) setBoardSelectedCards(cards);
    if (cards.length >= 1 && cards.length <= 2) {
      const newlyPickedSnare = cards.find(c => Boolean(c.snare) && !prevIds.has(c.id));
      if (newlyPickedSnare) handleSnareTapWarning(newlyPickedSnare, null);
    }
  }, [handleSnareTapWarning]);
  const handleStageLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    setStage(prev => (prev.w === width && prev.h === height ? prev : { w: width, h: height }));
  }, []);
  const handleHudLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    const { height } = e.nativeEvent.layout;
    setHudHeight(prev => (prev === height ? prev : height));
  }, []);
  const handleTopBarLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    const { height } = e.nativeEvent.layout;
    setTopBarHeight(prev => (prev === height ? prev : height));
  }, []);
  const knownEvolutions = useMemo(() => new Set([...startSave.discoveredEvolutions, ...(run.forgedEvolutions ?? [])]), [startSave.discoveredEvolutions, run.forgedEvolutions]);
  const handleBoardIdle = useCallback((idle: boolean) => setIsBoardIdle(idle), [setIsBoardIdle]);
  const foeAvatarEnemy = useMemo(() => ({ name: run.foeName, icon: run.foeIcon, tier: run.foe.tier }), [run.foeName, run.foeIcon, run.foe.tier]);
  const railHitSlop = hitSlopFor(44, 24, !isWide);

  const guardBuffPress = (which: 'purity' | 'double' | 'charged' | 'simplified' | 'shields') => ({
    onPress: thumbZoneGuarded ? handleGuardedChipTap : () => openHudInspect({ kind: 'buff', which }),
    onLongPress: thumbZoneGuarded ? () => openHudInspect({ kind: 'buff', which }) : undefined,
    delayLongPress: 250,
    activeOpacity: thumbZoneGuarded ? 0.88 : 0.75,
    accessibilityRole: 'button' as const,
  });

  const renderShieldChip = (micro: boolean, noBottomBleed: boolean) =>
    totalOvershields > 0 ? (
      <TouchableOpacity
        testID="run-shields-chip"
        style={[micro ? st.stageMicroChip : st.stat, st.shieldChip]}
        {...guardBuffPress('shields')}
        hitSlop={hitSlopFor(micro ? 34 : 38, micro ? 22 : 24, noBottomBleed)}
        accessibilityLabel={`${totalOvershields} Overshield${totalOvershields === 1 ? '' : 's'} (blocks any 1 heart loss)`}
      >
        <CraftIcon name="shield" size={14} />
        <Text style={[st.statText, st.shieldChipText]}>{totalOvershields}</Text>
      </TouchableOpacity>
    ) : null;

  const renderPassiveChips = (ids: readonly PassiveId[], collapseIdle: boolean, noBottomBleed: boolean) =>
    ids.map(id => (
      <Anchor key={id} name={`passive:${id}`}>
        <PassiveChip id={id} run={run} active={ticking} effects={effects} collapseIdle={collapseIdle} guardPress={thumbZoneGuarded} noBottomBleed={noBottomBleed} onPress={() => openHudInspect({ kind: 'passive', id })} />
      </Anchor>
    ));

  const renderTimeAndMoves = (topBar: boolean) => {
    const pillStyle = topBar ? st.topClockPill : st.stat;
    const textStyle = topBar ? st.topClockText : st.statText;
    return (
      <>
        {run.movesLeft !== null && (secondsLeft === null ? (
          <Anchor name="clock"><MovesLeftBadge movesLeft={run.movesLeft} effects={effects} compact={topBar} active={ticking} movesOnly highlight={Boolean(movesIntroCallout)} /></Anchor>
        ) : (
          <MovesLeftBadge movesLeft={run.movesLeft} effects={effects} compact={topBar} active={ticking} movesOnly={false} />
        ))}
        {practice && (
          <Anchor name="clock">
            <View testID="run-no-clock" style={pillStyle} accessibilityLabel="No clock">
              <CraftIcon name="stopwatch" size={13} />
              <Text style={textStyle}>∞</Text>
            </View>
          </Anchor>
        )}
        {secondsLeft !== null && (
          <Anchor name="clock">
            <View
              testID="run-clock"
              accessibilityLabel={`${secondsLeft} seconds left${clockHeld ? ', waiting for effects' : ''}`}
              style={[pillStyle, secondsLeft <= 10 && st.statWarn, ui.timerSpeedMultiplier && ui.timerSpeedMultiplier > 1 ? { borderColor: COLORS.impactOrange } : null, clockHeld && st.statHeld]}
            >
              <CraftIcon name="stopwatch" size={13} />
              <Text style={[textStyle, topBar && secondsLeft <= 10 && st.topClockTextWarn]}>{secondsLeft}s</Text>
            </View>
          </Anchor>
        )}
      </>
    );
  };

  const renderGearBelt = (noBottomBleed: boolean) => (
    <SpotlightTarget id="combat:weapon-belt" enabled={run.weapons.length > 0} style={{ flexShrink: 1 }}>
      <GearBelt
        weapons={run.weapons} evolutions={liveEvolutions} swapBadges={swapBadgeByWeapon} growth={run.growth} liveBadges={beltLiveBadges} ignition={run.lastSetIgnition}
        counters={enemyCounters} active={ticking} effects={effects} reduced={!effects} width={hudPanelW}
        reservedRightPx={beltReservedRightPx} guardPress={thumbZoneGuarded} noBottomBleed={noBottomBleed}
        onInspect={openWeaponInspect} onFeedback={isDevBuild ? openWeaponFeedback : undefined}
      />
    </SpotlightTarget>
  );

  const renderScoreBar = (wideBar: boolean, compactBar: boolean, targetStyle?: StyleProp<ViewStyle>) => (
    <SpotlightTarget id="combat:score-bar" style={targetStyle}>
      <MultiplierIgnition
        ignition={run.lastSetIgnition} run={run} enabled={effects && !reducedMotion} wide={wideBar} compact={compactBar}
        landSeq={leadLandSeq} impactMs={leadImpactMs} guardPress={thumbZoneGuarded} onPress={scoreBarPress}
      />
    </SpotlightTarget>
  );

  const renderActionControls = (portraitDock: boolean) => {
    const verb = 'Swap';
    return (
      <>
        {showCoinsHud && (
          <Anchor name="coins">
            {!portraitDock || run.coins > 0 ? (
              <View style={portraitDock ? st.coinChipQuiet : st.coinChip} accessibilityLabel={`${run.coins.toLocaleString()} coins`}>
                <CraftIcon name="coin" size={14} />
                <RollingNumber testID="run-coins" value={run.coins} durationMs={fxMs(MS.quick)} popOnChange={effects && !reducedMotion} style={st.coinChipText} />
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
              onPress={handleSacrificeButtonPress}
              disabled={!canSacrifice}
              hitSlop={hitSlopFor(44, 30, portraitDock)}
              activeOpacity={0.75}
              style={[
                st.sacrificeBtn,
                boardSelectedCount > 0 && canSacrifice && st.sacrificeBtnArmed,
                swapArmed && canSacrifice && st.sacrificeBtnConfirm,
                !canSacrifice && { opacity: 0.4 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                sacrificeOnCooldown
                  ? sacrificeTimed ? `${verb} cooling down, ${sacrificeCdSec} seconds left` : `${verb} already used this wave`
                  : run.hearts !== null && run.hearts <= 1 ? `${verb} requires more than 1 heart`
                  : swapArmed ? 'Tap again to confirm spending 1 heart to redraw 3 cards'
                  : `${verb} 1 heart to redraw 3 cards and deal 18 shockwave damage`
              }
            >
              <CraftIcon name="recycle" size={13} />
              <Text style={[st.sacrificeText, swapArmed && canSacrifice && st.sacrificeTextConfirm]} numberOfLines={1}>
                {sacrificeOnCooldown
                  ? (sacrificeTimed ? `${sacrificeCdSec}s` : 'USED')
                  : swapArmed && canSacrifice
                    ? (isUltraNarrowPortrait ? '-1♥?' : 'CONFIRM -1♥?')
                    : isUltraNarrowPortrait ? '1♥' : 'SWAP 1♥'}
              </Text>
            </TouchableOpacity>
          </SpotlightTarget>
        )}
        {run.features.has('hints') && !isReplayClean && (
          <Anchor name="hint">
            <HintButton
              testID="run-hint" cooldownTestID="run-hint-cooldown" hints={run.stats.hints} disabled={!canUseHint}
              cooldownMs={hintCooldownMs} cooldownTotalMs={HINT_COOLDOWN_MS} variant="adventure" animated={effects}
              droughtCallout={Boolean(
                playing &&
                !ended &&
                !practice &&
                canUseHint &&
                run.stats.hints > 0 &&
                (quietMs >= 15_000 || (invalidDuringDrought && quietMs >= 10_000))
              )}
              hitSlop={hitSlopFor(44, 30, portraitDock)} onPress={() => canUseHint && setHintTrigger(t => t + 1)}
            />
          </Anchor>
        )}
      </>
    );
  };

  const renderChallengeStrip = (noBottomBleed: boolean) => (
    <SpotlightTarget id="combat:goal-chip">
      <ChallengeStrip
        text={formatChallengeText(challenge.text, colorblind)}
        met={challenge.met}
        failed={challenge.failed}
        isPreservation={challenge.isPreservation}
        starLabel={challengeStarLabel}
        secondaryGoal={dualGoals ? { text: formatChallengeText(dualGoals.star2.text, colorblind), met: dualGoals.star2.met, failed: dualGoals.star2.failed, isPreservation: dualGoals.star2.isPreservation } : undefined}
        secondaryStarLabel={dualGoals?.star2Label}
        guardPress={thumbZoneGuarded}
        noBottomBleed={noBottomBleed}
        onPress={() => openHudInspect({ kind: 'challenge' })}
        onGuardedTap={handleGuardedChipTap}
      />
    </SpotlightTarget>
  );

  const practiceBarNode = practice ? (
    fighterTutorial && tutorialGuidance ? (
      <FighterTutorialBar
        fighter={fighterTutorial} stepIndex={tutorialGuidance.stepIndex} totalSteps={tutorialGuidance.totalSteps}
        stepGoal={tutorialGuidance.stepGoal} completed={tutorialGuidance.completed} returnLabel={sandboxReturnLabel ?? 'Done'} onDone={leavePractice}
      />
    ) : (
      <TrainingLabBar
        save={startSave} run={run} dummyMode={dummyMode} returnLabel={sandboxReturnLabel ?? 'Done'}
        returnTestID={onSandboxReturn ? 'training-lab-return' : 'run-done'} actions={trainingLabActions}
      />
    )
  ) : null;

  const traitChecksNode = traitChecks ? (
    <SpotlightTarget id="combat:trait-checks">
      <TraitChecks
        attributes={run.attributes}
        checks={ended ? null : checks}
        added={tutorialGuidance?.addedTrait ?? (run.openingTutorial?.phase === 'shape' ? 'shape' : traitAddedBy(level))}
        onPress={availableExamplesGuide && !ended ? reopenExamplesGuide : undefined}
      />
    </SpotlightTarget>
  ) : null;

  const renderSynergyItems = () => {
    const chipFont = { fontSize: scaleText(11, textScale) };
    return (
      <>
        <GearChips
          run={run} mods={gearMods} guardPress={thumbZoneGuarded} noBottomBleed={!isWide}
          onInspectWeapon={id => { const w = run.weapons.find(x => x.id === id); if (w) openWeaponInspect(w); }}
        />
        {purityLive && (
          <TouchableOpacity testID="run-purity-chip" style={[st.purityChip, run.purityChain >= 2 && st.purityChipHot]} {...guardBuffPress('purity')} hitSlop={railHitSlop}
            accessibilityLabel={`Purity chain times ${Math.max(1, run.purityChain)}, next needs ${run.lastDiffCount + 1} or more different traits`}>
            <Icon name="lorc/lightning-branches" size={12} color={run.purityChain >= 2 ? TONE.upside : INK} noShadow />
            <Text style={[st.purityChipText, chipFont]} numberOfLines={1}>Purity ×{Math.max(1, run.purityChain)} · {run.lastDiffCount + 1}+ different</Text>
          </TouchableOpacity>
        )}
        {run.doubleNext > 0 && (
          <TouchableOpacity testID="run-double-chip" style={[st.purityChip, st.purityChipHot]} {...guardBuffPress('double')} hitSlop={railHitSlop}>
            <Text style={[st.purityChipText, chipFont]}>NEXT ×2{run.doubleNext > 1 ? ` (${run.doubleNext})` : ''}</Text>
          </TouchableOpacity>
        )}
        {run.nextSetMultiplier > 1 && (
          <TouchableOpacity testID="run-charged-chip" style={[st.purityChip, { backgroundColor: '#FFE8CC', borderColor: COLORS.impactOrange }]} {...guardBuffPress('charged')} hitSlop={railHitSlop}>
            <Text style={[st.purityChipText, chipFont]}>MATCH ×{run.nextSetMultiplier}</Text>
          </TouchableOpacity>
        )}
        {selfShadingActive && (
          <View testID="run-shading-override-chip" style={st.shadingOverrideChip}>
            <Icon name="lorc/layered-armor" size={11} color="#5B21B6" noShadow />
            <Text style={[st.shadingOverrideText, chipFont]} numberOfLines={1}>Shading ON · {selfShadingSecs}s</Text>
          </View>
        )}
        {totalSlotBonus > 0 && (
          <View testID="run-slot-power-chip" style={st.slotPowerHudChip} accessibilityLabel={`Permanent board slot power total plus ${Math.round(totalSlotBonus)}`}>
            <Icon name="lorc/anvil-impact" size={11} color="#92400E" noShadow />
            <Text style={[st.slotPowerHudText, chipFont]} numberOfLines={1}>Slots +{Math.round(totalSlotBonus)}</Text>
          </View>
        )}
        {run.simplified && (
          <TouchableOpacity testID="run-simplified-chip" style={[st.purityChip, st.purityChipHot]} {...guardBuffPress('simplified')} hitSlop={railHitSlop}>
            <CraftIcon name="eye" size={13} />
            <Text style={[st.purityChipText, chipFont]} numberOfLines={1}>
              All {run.simplified.attribute} {formatCardTraitValue(run.simplified.attribute, run.simplified.value, colorblind)}
              {run.simplified.also ? ` + ${run.simplified.also.attribute} ${formatCardTraitValue(run.simplified.also.attribute, run.simplified.also.value, colorblind)}` : ''} · {Math.ceil(run.simplified.remainingMs / 1000)}s
            </Text>
          </TouchableOpacity>
        )}
      </>
    );
  };

  const parryProps = run.parry ? {
    parry: run.parry, active: ticking,
    counterAvailable: parryCounterAvailable, compact: isShortPhone || isShortLandscape, effects,
    onTraySettled: anchors.measure,
  } : null;
  const bottomCounterBarNode = parryProps ? (
    <View style={[st.counterTrayWrap, boardMaxWidth ? { maxWidth: boardMaxWidth } : null]}>
      <Anchor name="counterBar" style={st.counterTrayAnchor}>
        <SpotlightTarget id="combat:parry-bar" style={st.counterTrayAnchor}>
          <ParryIntentBar {...parryProps} guardPress={thumbZoneGuarded} onPress={openFoeInspect} onGuardedTap={handleGuardedChipTap} />
        </SpotlightTarget>
      </Anchor>
    </View>
  ) : null;

  const threatRail = run.surge ? (
    <View style={isWide ? st.threatRailStacked : st.threatRail}>
      <SpotlightTarget id="combat:surge-bar" style={isWide ? st.threatRowSlot : { flex: 1, minWidth: 0 }}>
        <SurgeBar surge={run.surge} active={ticking} nextTrait={surgeNextTrait} stepMultiplier={surgeStepMult} compact={false} effects={effects} />
      </SpotlightTarget>
    </View>
  ) : null;

  const effectiveHudHeight = (usePortrait4Band ? topBarHeight : 0) + hudHeight;
  const showTopChallengeSlot = challengeInTopBar || (!usePortrait4Band && collapseChallengeToTopBar);
  const rivalPacePct = challengeRival && challengeRival.paceTrace.length >= 2 && !practice ? samplePaceHpPct(challengeRival.paceTrace, run.elapsedMs) : null;

  const hudTopBar = (
    <View style={[st.hudTop, usePortrait4Band && st.hudTopPortrait]}>
      {!isReplayClean && (
        <TactilePressable testID="run-pause" onPress={() => setPaused(true)} pressScale={0.94} translateY={1} hitSlop={hitSlopFor(36, 36)} style={st.pauseBtn} accessibilityRole="button" accessibilityLabel="Pause">
          <Image source={NB3_BATTLE_UI_ASSETS.battlePauseBtn} resizeMode="contain" accessibilityIgnoresInvertColors style={st.nb3FullImg} />
        </TactilePressable>
      )}
      <SpotlightTarget id="combat:foe-bar" style={{ flex: 1, minWidth: 0 }}>
        <View style={showTopChallengeSlot ? { flex: 1, minWidth: 0, gap: 2 } : st.foeInspectFull}>
          <View style={st.foeNameRow}>
            <TactilePressable testID="run-foe-inspect" onPress={() => openHudInspect({ kind: 'foe' })} pressScale={0.985} translateY={1} hitSlop={{ top: 6, bottom: 2, left: 2, right: 2 }}
              style={st.foeNameTap} accessibilityRole="button" accessibilityLabel={`Inspect foe: ${run.foeName}`}>
              <Text style={[st.foeName, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{run.foeName}</Text>
              {level.isBoss && (
                <View style={[st.bossTag, usePortrait4Band && st.bossTagCompact]}>
                  <Text style={[st.bossTagText, usePortrait4Band && st.bossTagTextCompact]}>BOSS</Text>
                </View>
              )}
              {level.foes.length > 1 && (
                <View style={st.waveWrap}>
                  <Text style={st.wave}>{usePortrait4Band ? `W${run.wave + 1}/${level.foes.length}` : `Wave ${run.wave + 1}/${level.foes.length}`}</Text>
                </View>
              )}
            </TactilePressable>
            <View style={st.hudTopRight}>
              {!replayDriver?.highlightBadge && (run.weaponEvolutions.length > 0 || (run.evoCounter ?? 0) > 0) && (!isUltraNarrowPortrait || (run.evoCounter ?? 0) > 0) && (
                <EvoHudPill count={run.evoCounter ?? 0} compact highlightPulse={(run.evoCounter ?? 0) > 0}
                  onPress={() => openEvoExplainer({ fighter: run.fighter, evoCounter: run.evoCounter ?? 0 })} />
              )}
              {replayDriver?.highlightBadge ? (
                <View style={st.replayBadgeGroup} testID="replay-stage-highlight-badge">
                  <View style={[st.replayBadgePill, replayDriver.highlightBadge.isClincher && st.replayBadgePillClincher]}>
                    <Icon name={replayDriver.highlightBadge.isClincher ? 'lorc/crown' : 'lorc/bright-explosion'} size={11} color={replayDriver.highlightBadge.isClincher ? COLORS.actionYellow : INK} noShadow />
                    <Text style={[st.replayBadgeText, replayDriver.highlightBadge.isClincher && st.replayBadgeTextClincher]} numberOfLines={1}>{replayDriver.highlightBadge.badge}</Text>
                  </View>
                  <View style={st.replayDmgPill}>
                    <Text style={st.replayDmgText} numberOfLines={1}>{Math.round(replayDriver.highlightBadge.damage)} damage</Text>
                  </View>
                </View>
              ) : showTopChallengeSlot ? (
                challengeInTopBar ? (
                  <SpotlightTarget id="combat:goal-chip">
                    <CompactChallengePill text={formatChallengeText(challenge.text, colorblind)} met={challenge.met} failed={challenge.failed}
                      isPreservation={challenge.isPreservation} starLabel={challengeStarLabel} ultraCompact={isUltraNarrowPortrait} guardPress={thumbZoneGuarded} noBottomBleed={false} onPress={() => openHudInspect({ kind: 'challenge' })} onGuardedTap={handleGuardedChipTap} />
                  </SpotlightTarget>
                ) : (
                  <SpotlightTarget id="combat:goal-chip">
                    <TactilePressable testID="run-challenge-collapsed" onPress={() => openHudInspect({ kind: 'challenge' })} pressScale={0.96} translateY={1} hitSlop={hitSlopFor(44, 22)}
                      style={[st.collapsedChallengePill, allGoalsMet && st.challengeMet, !allGoalsMet && challenge.failed && { opacity: 0.6 }]}
                      accessibilityRole="button" accessibilityLabel={`Challenge goal: ${formatChallengeText(challenge.text, colorblind)}${allGoalsMet ? ', met' : ''}`}>
                      <Text style={st.challengeStar}>{activeChallengeEvals.length > 0 ? `★ ${liveMetChallengeCount}/${activeChallengeEvals.length}` : '★'}</Text>
                      {allGoalsMet && <CraftIcon name="check-badge" size={13} />}
                    </TactilePressable>
                  </SpotlightTarget>
                )
              ) : chrome?.statusBanner ? (
                <View style={st.statusPill} testID={chrome.statusBanner.testID}>
                  <Icon name={chrome.statusBanner.icon} size={11} color={TONE.upside} noShadow />
                  <Text style={st.statusPillText} numberOfLines={1}>{chrome.statusBanner.text}</Text>
                </View>
              ) : null}
              {usePortrait4Band && renderTimeAndMoves(true)}
            </View>
          </View>
          <TactilePressable onPress={() => openHudInspect({ kind: 'foe' })} pressScale={0.99} translateY={1} hitSlop={0} accessibilityRole="button"
            accessibilityLabel={showTopChallengeSlot ? `Inspect foe health: ${shownHp} of ${run.foeMaxHp}` : `Inspect foe: ${run.foeName} HP`}>
            <HpBar hp={shownHp} max={run.foeMaxHp} endless={practice} isBoss={level.isBoss} rivalPacePct={rivalPacePct} rivalName={challengeRival?.displayName} effects={effects} />
          </TactilePressable>
          {ui.showInactivityBar && (
            <SpotlightTarget id="combat:inactivity-bar">
              <View style={st.idleTrack}>
                <SmoothScaleBar
                  pct={ui.showInactivityBar.current / Math.max(1, ui.showInactivityBar.max)}
                  style={st.idleFill}
                  animate={effects && !reducedMotion && appActive}
                />
              </View>
            </SpotlightTarget>
          )}
        </View>
      </SpotlightTarget>
    </View>
  );

  const resolveEvoList = (ids: readonly string[]) => {
    const out: { def: NonNullable<ReturnType<typeof getWeaponEvolution>>; weapon: Weapon | undefined; lc: ReturnType<typeof resolveEvolutionLifecycle>; durationSec?: number; ascensionTier?: number }[] = [];
    for (const id of ids) {
      const def = getWeaponEvolution(id);
      if (!def) continue;
      const rt = run.weaponEvolutions.find(e => e.evoId === id);
      const weapon = run.weapons.find(w => w.id === def.weaponId);
      const lc = resolveEvolutionLifecycle(def);
      out.push({
        def, weapon, lc,
        durationSec: lc === 'timed' ? Math.max(1, Math.round((rt?.durationMs ?? def.durationMs) / 1000)) : undefined,
        ascensionTier: lc === 'permanent' ? Math.max(1, rt?.ascensionTier ?? 1) : undefined,
      });
    }
    return out;
  };

  const renderModalShell = (opts: {
    visible: boolean;
    onClose: () => void;
    overlayTestID?: string;
    backdropTestID?: string;
    backdropLabel?: string;
    panelExtraStyle?: StyleProp<ViewStyle>;
    textureOpacity?: number;
    children: React.ReactNode;
  }) => (
    <MotionModal visible={opts.visible} interactive={opts.visible} transparent onRequestClose={opts.onClose}>
      <View style={st.overlay} testID={opts.overlayTestID}>
        {opts.backdropTestID && (
          <TouchableOpacity testID={opts.backdropTestID} style={StyleSheet.absoluteFill} activeOpacity={1} onPress={opts.onClose} accessibilityLabel={opts.backdropLabel} />
        )}
        <PopIn style={[st.panelWrap, { maxHeight: modalMaxH }]}>
          <CorrugatedFrame innerTone="cream" stitched showStackedPages={false} framePadding={7} corrugatedDepth={6} style={st.frameOuter} innerStyle={[st.panel, opts.panelExtraStyle, { maxHeight: modalMaxH - 16 }]}>
            <PaperTextureLayer tone="cream" opacity={opts.textureOpacity ?? 0.42} />
            {opts.children}
          </CorrugatedFrame>
        </PopIn>
      </View>
    </MotionModal>
  );

  const stageLive = appActive && !halted && !ended && !defeatOverlay && !fx.cutIn;
  const lastCoopToastRef = useRef<string | null>(coopToast);
  if (coopToast) lastCoopToastRef.current = coopToast;
  const shownCoopToast = coopToast ?? lastCoopToastRef.current;
  const frozenSecsNow = run.frozenMs > 0 ? Math.ceil(run.frozenMs / 1000) : 0;
  const lastFrozenSecsRef = useRef(0);
  if (frozenSecsNow > 0) lastFrozenSecsRef.current = frozenSecsNow;
  const shownFrozenSecs = frozenSecsNow > 0 ? frozenSecsNow : lastFrozenSecsRef.current;
  const lastDefeatOverlayRef = useRef(defeatOverlay);
  if (defeatOverlay) lastDefeatOverlayRef.current = defeatOverlay;
  const activeDefeatOverlay = defeatOverlay ?? lastDefeatOverlayRef.current;

  return (
    <AnchorsProvider value={anchors} quiet={!effects} skipFoeJump>
    <View style={[st.root, { backgroundColor: '#EFE6D5', paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }]} onLayout={handleStageLayout}>
      <PaperTextureLayer tone="cream" opacity={0.46} />
      <View ref={attachStageRootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />
      {usePortrait4Band && (
        <View style={st.hudTopPinned} onLayout={handleTopBarLayout}>
          <PaperTextureLayer tone="cream" opacity={0.52} />
          {hudTopBar}
        </View>
      )}
      <Animated.View style={[st.combatCanvas, isWide && st.rootWide, screenStyle]}>
        <View style={[st.hud, usePortrait4Band && st.hudPortrait, (isShortPhone || compactBoardRows) && st.hudCompact, isWide && [st.hudWide, isShortLandscape && st.hudWideShort, { width: hudPanelW }]]} onLayout={handleHudLayout}>
          <PaperTextureLayer tone={usePortrait4Band ? 'kraft' : 'cream'} opacity={usePortrait4Band ? 0.44 : 0.45} />
          {!usePortrait4Band && hudTopBar}

          <View testID="run-stage" style={[st.stage, compactStage && st.stageCompact, usePortrait4Band && st.stageFullBleed, { height: stageH, backgroundColor: biome.colors.sky }]}>
            <View pointerEvents="none" style={[st.stageClip, usePortrait4Band && st.stageClipFullBleed]}>
              <StageBackdrop biomeId={effectiveLevel.biome} skyColor={biome.colors.sky} groundColor={biome.colors.ground} inkColor={biome.colors.ink} compact={compactStage} hideBottomLip={usePortrait4Band && showPortraitActionDock} isLive={stageLive} />
            </View>
            <View style={st.stageFloor}>
              <View style={coopSession ? st.stageHeroesGroup : undefined}>
                <View style={[st.stageSide, (usePortrait4Band ? !coopSession : compactStage && !isShortLandscape) && st.stageSideCompact]}>
                  <Anchor name="fighter">
                    <View style={{ position: 'relative', width: fighterSize, height: fighterSize }}>
                      <FighterBuildAura theme={buildTheme} size={fighterSize} quiet={!effects || reducedMotion || !stageLive} pulseKey={run.matches} testID="adventure-run-fighter-aura" />
                      <FighterAvatar
                        testID="adventure-run-fighter" character={run.fighter} size={fighterSize} health={fighterHealth} maxHealth={fighterMaxHealth}
                        mood={fighterMood} reaction={conductor.reaction} streak={conductor.streak} isParryWindow={isParryWindup} hasShield={hasShieldBuffer}
                        cheerReleaseMs={leadImpactMs}
                        biomeId={effectiveLevel.biome} restingFacing="right" cadence="storybook"
                        loadoutOverride={replayDriver ? (replayDriver.loadoutOverride === null ? EMPTY_REPLAY_WARDROBE : replayDriver.loadoutOverride) : undefined}
                        animate={stageLive} quiet={!effects} interactive={!isReplayClean}
                      />
                    </View>
                  </Anchor>
                  {usePortrait4Band && !coopSession ? (
                    (run.hearts !== null && run.maxHearts !== null) || stageHeroPassives.length > 0 || totalOvershields > 0 ? (
                      <View style={st.heroStageMeta}>
                        {run.hearts !== null && run.maxHearts !== null && (
                          <Anchor name="hearts"><Hearts hearts={run.hearts} max={run.maxHearts} compact={compactStage} showYouLabel={false} inlineCompact={false} /></Anchor>
                        )}
                        {(stageHeroPassives.length > 0 || totalOvershields > 0) && (
                          <View style={st.heroStageChips}>
                            {renderPassiveChips(stageHeroPassives, !fighterTutorial, true)}
                            {renderShieldChip(true, true)}
                          </View>
                        )}
                      </View>
                    ) : null
                  ) : run.hearts !== null && run.maxHearts !== null ? (
                    <Anchor name="hearts">
                      <Hearts hearts={run.hearts} max={run.maxHearts} compact={compactStage} showYouLabel={!coopSession && !isShortLandscape} inlineCompact={compactStage && !isShortLandscape} />
                    </Anchor>
                  ) : !coopSession && roomyStage ? (
                    <View style={st.youTagPill} testID="run-player-you-tag"><Text style={st.youTagText}>YOU</Text></View>
                  ) : null}
                </View>
                {coopSession && (
                  <CoopAllyHud
                    allyFighter={coopSession.state.allyFighter} allyName={coopSession.state.allyName} allyHearts={coopSession.state.allyHearts}
                    allyMaxHearts={coopSession.state.allyMaxHearts} allyCaged={coopSession.state.allyCaged} allyMovesExhausted={coopSession.state.allyMovesExhausted}
                    allyRescueProgress={coopSession.state.allyRescueProgress} allyRescueNeeded={coopSession.state.allyRescueNeeded} allyConnected={coopSession.state.allyConnected}
                    allyCombo={coopSession.state.allyCombo} allyWardrobe={coopSession.state.allyWardrobe} allies={coopSession.state.allies}
                    allyReaction={allyReaction} allyReactionPlayerId={allyReactionPlayerId} heroSize={fighterSize} biomeId={effectiveLevel.biome} compact={compactStage}
                    effects={effects} ended={ended} giftCharge={coopSession.state.giftCharge ?? localGiftSets}
                    giftChargeMax={coopSession.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX} onSendGift={handleSendCoopGift}
                    giftsDisabled={Boolean(run.caged) || halted}
                  />
                )}
              </View>

              <View style={[st.stageMiddle, compactStage && st.stageMiddleCompact, compactStage && !usePortrait4Band && activeBubbleSpec ? st.stageMiddleCompactBubble : null]}>
                {compactStage && !usePortrait4Band && activeBubbleSpec && coachBubble ? (
                  <View style={st.compactBubbleSlot} pointerEvents="box-none">{coachBubble}</View>
                ) : ((run.combo > 1 && comboLive) || (practice && run.matches > 0)) ? (
                  <View style={st.counters}>
                    {run.combo > 1 && comboLive && (
                      <Anchor name="combo"><View testID="run-combo" style={st.comboPill} accessibilityLabel={`Combo ×${run.combo}`}><Text style={st.comboText}>×{run.combo}</Text></View></Anchor>
                    )}
                    {practice && run.matches > 0 && (
                      <RollingNumber testID="run-per-set" value={Math.round(run.totalDamage / run.matches)} format={n => `avg ${Math.round(n)} damage`}
                        durationMs={fxMs(MS.quick)} style={st.counterDim} accessibilityLabel={`${Math.round(run.totalDamage / run.matches)} damage per Match on average`} />
                    )}
                  </View>
                ) : null}
              </View>

              <Anchor name="foe" skipFoeJump>
                <View style={[st.foeStageWrap, !isWide && roomyStage && st.foeStageWrapRoomy]}>
                  {effectiveLevel.isBoss && (
                    <View testID="run-boss-aura" pointerEvents="none" style={[st.bossShadowHalo, { width: Math.round(foeSize * 0.88), height: Math.max(9, Math.round(foeSize * 0.16)), borderRadius: Math.round(foeSize * 0.44) }]} />
                  )}
                  <EnemyAvatar
                    testID="adventure-run-enemy" enemy={foeAvatarEnemy} size={foeSize} hp={run.foeHp} maxHp={run.foeMaxHp} mood={enemyMood}
                    variant="full" reaction={enemyConductor.reaction} lastHitDamage={enemyConductor.lastHitDamage} hitReactionNonce={enemyConductor.hitReactionNonce}
                    hitTier={enemyConductor.reaction?.hitTier} hitKind={enemyConductor.reaction?.hitKind} hideImpactStars animate={stageLive} quiet={!effects} interactive
                  />
                </View>
              </Anchor>
            </View>
            <View pointerEvents="none" style={[st.stageClip, usePortrait4Band && st.stageClipFullBleed, st.stageAtmosLayer]}>
              <StageAtmosphereOverlay biomeId={effectiveLevel.biome} compact={compactStage} isLive={stageLive} />
            </View>
            {roomyStage && coachBubble && (
              <View style={[st.stageSpeechOverlay, !isWide && !shownBubbleSpec?.isFoe && st.stageSpeechOverlayClearSun]} pointerEvents="box-none">{coachBubble}</View>
            )}
            {compactStage && usePortrait4Band && coachBubble && (
              <View
                style={[
                  st.compactBubbleOverlay,
                  {
                    left: fighterSize + (shownBubbleSpec?.isFoe && !coopSession && (run.hearts !== null || stageHeroPassives.length > 0 || totalOvershields > 0) ? (isUltraNarrowPortrait ? 38 : 64) : 10),
                    right: foeSize + 10,
                    alignItems: shownBubbleSpec?.isFoe ? 'flex-end' : 'center',
                  },
                ]}
                pointerEvents="box-none"
              >
                {coachBubble}
              </View>
            )}
            <View pointerEvents="none" style={st.coopToastWrap}>
              <AnimatedDisclosure visible={Boolean(coopToast) && !ended} travelY={-4} testID="coop-callout-toast">
                {shownCoopToast ? (
                  <View style={st.coopToastPill}>
                    <CraftIcon name="people" size={11} />
                    <Text style={st.coopToastText} numberOfLines={1}>{shownCoopToast}</Text>
                  </View>
                ) : null}
              </AnimatedDisclosure>
            </View>
          </View>

          {usePortrait4Band && (
            showPortraitActionDock ? (
              <View style={st.stageApron}>
                <View pointerEvents="none" style={st.stageApronBg}>
                  <View style={st.stageApronImgPin}>
                    <Image source={NB3_BATTLE_UI_ASSETS.battleStageApron} resizeMode="cover" accessibilityIgnoresInvertColors style={st.nb3FullImg} />
                  </View>
                </View>
                <View style={[st.actionDockRow, compactStage ? st.actionDockOverlapCompact : st.actionDockOverlap]}>
                  {hasBeltDock ? renderGearBelt(true) : <View style={{ flex: 1 }} />}
                  <View style={st.actionDockRight}>{renderActionControls(true)}</View>
                </View>
              </View>
            ) : showCoinsHud ? (
              <Anchor name="coins"><View style={st.coinAnchorGhost} pointerEvents="none" /></Anchor>
            ) : null
          )}

          <ScrollView
            style={isWide ? st.hudWideScroll : st.hudPortraitBody}
            contentContainerStyle={[st.hudBodyContent, usePortrait4Band && st.hudBodyPortrait, (isShortPhone || compactBoardRows) && st.hudBodyCompact, isWide && st.hudWideBodyContent, isShortLandscape && st.hudShortLandscapeBodyContent]}
            scrollEnabled={isWide} showsVerticalScrollIndicator={false} bounces={false}
          >
            {usePortrait4Band ? (
              <View style={[st.portraitLowerBands, (isShortPhone || compactBoardRows) && st.portraitLowerBandsCompact]}>
                {showPortraitOverflowRow && (
                  <View style={st.synergyRow}>
                    {renderPassiveChips(overflowPassives, !fighterTutorial, true)}
                    {coopSession && renderShieldChip(false, true)}
                    {hasAnySynergyItems && renderSynergyItems()}
                  </View>
                )}
                {traitChecksNode}
                {practice ? (
                  <>
                    {practiceBarNode}
                    {showDamageHud && renderScoreBar(false, true)}
                    {threatRail}
                  </>
                ) : hasUnifiedDamageSurge ? (
                  <View style={st.statusParryRow}>
                    {renderScoreBar(false, true, { flex: 1.5, minWidth: 0 })}
                    <SpotlightTarget id="combat:surge-bar" style={{ flex: 0.84, minWidth: 0 }}>
                      <SurgeBar surge={run.surge!} active={ticking} nextTrait={surgeNextTrait} stepMultiplier={surgeStepMult} compact effects={effects} />
                    </SpotlightTarget>
                  </View>
                ) : hasUnifiedDamageChallenge ? (
                  <View style={st.statusParryRow}>
                    {renderScoreBar(false, true, { flex: 1.48, minWidth: 0 })}
                    <SpotlightTarget id="combat:goal-chip" style={{ flexShrink: 0 }}>
                      <CompactChallengePill text={formatChallengeText(challenge.text, colorblind)} met={challenge.met} failed={challenge.failed}
                        isPreservation={challenge.isPreservation} starLabel={challengeStarLabel} guardPress={thumbZoneGuarded} noBottomBleed tall onPress={() => openHudInspect({ kind: 'challenge' })} onGuardedTap={handleGuardedChipTap} />
                    </SpotlightTarget>
                  </View>
                ) : (
                  <>
                    {showChallenge && !challengeInTopBar && renderChallengeStrip(true)}
                    {showDamageHud && renderScoreBar(false, true)}
                    {threatRail}
                  </>
                )}
              </View>
            ) : (
              <>
                {useSingleSparseRow ? (
                  <View style={st.sparseRow}>
                    {renderTimeAndMoves(false)}
                    {renderGearBelt(false)}
                  </View>
                ) : (
                  <>
                    {hasResourceRow && (
                      <View style={[st.resourceRow, st.resourceRowWrap]}>
                        <View style={[st.resourceLeft, st.resourceLeftWrap]}>
                          {renderTimeAndMoves(false)}
                          {showPassivesHud && renderPassiveChips(run.passives, false, false)}
                          {renderShieldChip(false, false)}
                        </View>
                        <View style={[st.resourceRight, st.resourceRightWrap]}>
                          {renderActionControls(false)}
                        </View>
                      </View>
                    )}
                    {hasBeltDock && (
                      <View style={[st.beltDockRow, inlineSynergyOnBelt && st.beltDockRowWrap]}>
                        {renderGearBelt(false)}
                        {inlineSynergyOnBelt && hasAnySynergyItems ? <View style={st.inlineSynergyDock}>{renderSynergyItems()}</View> : null}
                      </View>
                    )}
                  </>
                )}
                {hasSynergyChips && <View style={st.synergyRow}>{renderSynergyItems()}</View>}
                {practice ? practiceBarNode : showChallenge && !collapseChallengeToTopBar ? renderChallengeStrip(false) : null}
                {traitChecksNode}
                {showDamageHud && renderScoreBar(isWide, isWide && hudPanelW < 365)}
                {threatRail}
              </>
            )}
            {isWide && run.weapons.length > 0 && (
              <View style={[st.wideConsole, !isShortLandscape && st.wideConsoleGrow, isShortLandscape && st.wideConsoleCompact]}>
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
                        ? Math.max(0, Math.min(1, evoActive ? (evoPerm ? evoOcProg / evoOcTarget : evoOneShot ? 1 : evo.activeRemainingMs / Math.max(1, evo.activeDurationMs)) : evoCooldown ? evo.cooldownRemainingMs / Math.max(1, EVOLUTION_CHASSIS?.defaultCooldownMs ?? 3000) : evo.progress / Math.max(1, evo.target)))
                        : 0;
                      const evoUrgent = Boolean(evoActive && !evoPerm && !evoOneShot && evoSecs <= 5);
                      return (
                        <TactilePressable
                          key={w.id} testID={`wide-weapon-${w.id}`}
                          pressScale={0.98} translateY={1} hitSlop={0}
                          style={[st.wideWeaponRow, isShortLandscape && st.wideWeaponRowCompact, evoAlmost && st.wideWeaponRowAlmost, evoActive && st.wideWeaponRowEvolved, evoCooldown && st.wideWeaponRowCooldown, ctr && !evoActive && st.wideWeaponRowCountered]}
                          onPress={() => openWeaponInspect(w)} accessibilityRole="button" accessibilityLabel={`Inspect ${w.name}`}
                        >
                          <View style={st.wideWeaponHead}>
                            <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={20} />
                            <Text style={st.wideWeaponName} numberOfLines={1}>{w.name}{weaponLevelSuffix(lv)}</Text>
                            {swapBadgeByWeapon.has(w.id) && (
                              <View
                                testID={`wide-swap-pip-${w.id}`}
                                style={[
                                  st.wideSwapPip,
                                  swapBadgeByWeapon.get(w.id)?.source === 'blueprint'
                                    ? st.wideSwapPipGold
                                    : st.wideSwapPipTeal,
                                ]}
                              >
                                <Icon
                                  name={
                                    swapBadgeByWeapon.get(w.id)?.source === 'blueprint'
                                      ? 'lorc/trophy'
                                      : 'delapouite/card-exchange'
                                  }
                                  size={9}
                                  color="#FFFFFF"
                                  noShadow
                                />
                              </View>
                            )}
                            {ctr && <Text style={st.wideWeaponCounter}>÷3</Text>}
                            {beltLiveBadges?.[w.id] ? (
                              <Text style={st.wideWeaponLiveCold} testID={`wide-live-${w.id}`}>{beltLiveBadges[w.id]!.text}</Text>
                            ) : stacks > 0 ? (
                              <Text style={st.wideWeaponStack}>+{Math.round(stacks)}</Text>
                            ) : null}
                          </View>
                          {evo && (
                            <View style={st.wideEvoBlock}>
                              <View style={st.wideEvoLine}>
                                <Icon name={evoActive ? evo.icon : evoCooldown ? 'lorc/hourglass' : 'lorc/crystal-shine'} size={10} color={evoUrgent ? COLORS.impactRed : evoAlmost ? '#B45309' : evoCooldown ? '#6B7280' : '#6D28D9'} noShadow />
                                <Text style={[st.wideEvoText, evoAlmost && st.wideEvoTextAlmost, evoUrgent && st.wideEvoTextUrgent, evoCooldown && st.wideEvoTextCooldown]} numberOfLines={1}>
                                  {evoActive
                                    ? evoPerm ? `${evo.evolutionName} · Tier ${evoTier} (${evoOcProg}/${evoOcTarget})` : evoOneShot ? `${evo.evolutionName} · One-Shot` : `${evo.evolutionName} · ${evoSecs}s`
                                    : evoCooldown ? `Cooldown · ${evoCdSecs}s`
                                    : evoAlmost ? `${evo.conditionShort} · ${Math.max(1, evo.target - evo.progress)} LEFT!`
                                    : `${evo.conditionShort} · ${evo.progress}/${evo.target}`}
                                </Text>
                              </View>
                              <View style={st.wideEvoTrack}>
                                <SmoothScaleBar
                                  pct={evoPct}
                                  style={st.wideEvoFill}
                                  color={evoUrgent ? COLORS.impactRed : evoAlmost || evoOverchargeAlmost ? '#D97706' : evoCooldown ? '#6B7280' : '#7C3AED'}
                                  animate={effects && !reducedMotion && appActive}
                                />
                              </View>
                            </View>
                          )}
                        </TactilePressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            )}
            {isWide && !isShortLandscape && stage.w >= 900 && (
              <View style={st.wideSongRow}><SongSwitcherPill compact testID="hud-song-switcher" /></View>
            )}
          </ScrollView>
        </View>

        <View testID="run-board-wrap" style={[st.boardWrap, isWide && st.boardWrapWide, isShortLandscape && st.boardWrapShortLandscape, isCompactGrid && st.boardWrapCompact, isCompactGrid && !isWide && st.boardWrapCompactPortrait]}>
          <View ref={anchors.ref('board')} collapsable={false} onLayout={anchors.measure}
            style={[st.boardInner, !isWide && st.boardInnerPortraitClip, boardMaxWidth ? { maxWidth: boardMaxWidth } : null, compactBoardMaxHeight ? { maxHeight: compactBoardMaxHeight } : null, isDevBuild && devOverrides.layers.dimBoard && { opacity: 0.35 }]}>
            <EvolutionGlow visible={activeEvoCount > 0} active={playing && appActive} effects={effects} />
            <SurgeGlow visible={Boolean(run.surge?.active || selfShadingActive)} active={playing && appActive} effects={effects} />
            <View pointerEvents="none" style={st.frozenWrap}>
              <AnimatedDisclosure visible={frozenSecsNow > 0} travelY={-4}>
                <View style={st.frozen}>
                  <Icon name="lorc/snowflake-1" size={18} color="#1D4ED8" noShadow />
                  <Text style={st.frozenText}>FROZEN {shownFrozenSecs}s</Text>
                </View>
              </AnimatedDisclosure>
            </View>
            <CardBoardProvider overlay={cardBoardOverlay} clockMs={gambleClockMs}>
              <GameBoard
                key={attemptKey} cards={run.board} columns={boardColumns} connections={run.connections} onMatch={handleMatch} onContrabandMatch={handleContrabandMatch}
                canForgeNearMiss={run.passives.includes('counterfeit_stamp') && run.passive.stampReady} allowSelectClogged={canSacrifice}
                allowLockedCurseMatch={allowLockedCurseMatch} onInvalidSelection={handleInvalid} onSnareTapWarning={handleSnareTapWarning}
                showBombDefuseHint={(effectiveLevel.id === '2-4' || effectiveLevel.introduces === 'time_bombs') && run.trapsDefused === 0}
                playerStats={boardPlayerStats} skipEchoRoll
                bounty={run.gear.bounty} weapons={run.weapons} procAccum={run.procAccum}
                isPlayerTurn={run.status === 'playing' && !run.caged && !coopSession?.state.localMovesExhausted && !halted && !fx.cutIn}
                activeAttributes={run.attributes} onUseHint={handleUseHint} triggerHint={hintTrigger} manualHintCardIds={run.manualHintCardIds}
                onCardBurn={handleBurn} isPaused={!ticking} autoPlayer={autoPlayer} disableManualHint={Boolean(ui.disableManualHint)}
                tutorialGlowCardIds={activeGlowIds} autoPlayerPreferredCardIds={autoPlayerPreferredCardIds} dimmedCardIds={activeDimIds}
                dimmedOpacity={liveGuidance?.dimOpacity} onSelectedCountChange={handleSelectedCount} onSelectedCardsChange={handleSelectedCards}
                onBoardIdleChange={handleBoardIdle} slotRef={slotRef} onSlotLayout={anchors.measure} quietRewards effects={effects}
                triggerCardSlot={keyCardSlot} triggerClearSelection={clearSelectionTrigger} replacingCardIds={run.replacing} externalMatchedCardIds={replayDriver ? run.replacing : undefined}
                suppressAutoCommit={isReplay} disableSleepyIdle={practice || isFirstLevel || isReplay}
              />
            </CardBoardProvider>
            {(totalSlotBonus > 0 || hasAnyStickyCard || Boolean(turtleSpotOverlay)) && (
              <BoardSlotOverlay
                board={run.board}
                slotBonus={run.slotBonus}
                rows={boardRows}
                columns={boardColumns}
                effects={effects}
                reduced={reducedMotion}
                turtleSpot={turtleSpotOverlay}
              />
            )}
            {movesIntroCallout && !ended && (
              <View pointerEvents="box-none" style={st.movesToastWrap}>
                <TactilePressable
                  testID="moves-limit-callout"
                  onPress={dismissMovesIntroCallout}
                  pressScale={0.98}
                  translateY={1}
                  hitSlop={0}
                  accessibilityRole="button"
                  accessibilityLabel={`${movesIntroCallout} Tap to dismiss.`}
                  style={st.movesIntroCallout}
                >
                  <Icon name="lorc/crossed-swords" size={14} color="#92400E" noShadow />
                  <Text style={[st.movesIntroCalloutText, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>
                    {movesIntroCallout}
                  </Text>
                </TactilePressable>
              </View>
            )}
            {movesLowNudge && !movesIntroCallout && !ended && !snareWarningToast && !guardHintToast && (
              <View
                testID="moves-low-nudge"
                pointerEvents="none"
                accessibilityLiveRegion="polite"
                style={[st.movesLowNudge, run.movesLeft === 1 && st.movesLowNudgeFinal]}
              >
                <Icon
                  name={run.movesLeft === 1 ? 'lorc/laser-warning' : 'lorc/crossed-swords'}
                  size={13}
                  color={run.movesLeft === 1 ? '#FFFDF7' : '#78350F'}
                  noShadow
                />
                <Text
                  style={[
                    st.movesLowNudgeText,
                    run.movesLeft === 1 && st.movesLowNudgeTextFinal,
                    { fontSize: scaleText(11.5, textScale) },
                  ]}
                  numberOfLines={1}
                >
                  {movesLowNudge}
                </Text>
              </View>
            )}
            {snareWarningToast && !ended && (
              <View testID="hud-snare-warning-toast" pointerEvents="none" accessibilityLiveRegion="assertive" style={st.snareWarningToast}>
                <Icon name="lorc/wolf-trap" size={14} color="#FFFDF7" noShadow />
                <Text style={[st.snareWarningToastText, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={2}>{snareWarningToast}</Text>
              </View>
            )}
            {guardHintToast && !ended && (
              <View testID="hud-guard-hint-toast" pointerEvents="none" accessibilityLiveRegion="polite" style={st.guardHintToast}>
                <CraftIcon name="lightbulb" size={12} />
                <Text style={[st.guardHintToastText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{guardHintToast}</Text>
              </View>
            )}
            {boardCue && <BoardCueFlash key={boardCue.seq} kind={boardCue.kind} label={boardCue.label} effects={effects} reduced={reducedMotion} />}
            {coopSession?.state.localMovesExhausted && !ended && !run.caged && (
              <View testID="coop-moves-exhausted-banner" pointerEvents="none" accessibilityRole="alert" accessibilityLabel="Out of moves — cheering teammates on!" style={st.coopMovesBanner}>
                <Icon name="delapouite/party-popper" size={16} color={PAPER.teal} noShadow />
                <Text style={[st.coopMovesBannerText, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>Out of Moves — Cheering teammates on!</Text>
              </View>
            )}
            {coopSession && (
              <CoopCageOverlay visible={Boolean(run.caged) && !ended} allyName={coopSession.state.allyName} rescueProgress={coopSession.state.rescueProgress} rescueNeeded={coopSession.state.rescueNeeded} effects={effects} onCheer={handleCageCheer} />
            )}
          </View>
          {bottomCounterBarNode}
        </View>
      </Animated.View>

      {!(isDevBuild && devOverrides.layers.hideFx) && (
        <FxStage fx={fx} allyVolleys={allyVolleys} anchors={anchors} size={stage} effects={effects} hideWeaponNameTags suppressKoBanner={fightVictory && !practice && !isReplayClean} />
      )}
      {!isReplayClean && (
        <>
          <KillCamOverlay
            ignition={run.lastSetIgnition} victory={fightVictory && !practice} stars={victoryStars}
            allChallengesMastered={victoryStars !== null && levelChallengeEvals.length > 0 && levelChallengeEvals.every(ev => ev.active && ev.met)}
            endReason={run.endReason} damageReceived={run.roundStats.damageReceived} mistakes={run.mistakes}
            hasHearts={hasHearts} heartsLeft={run.hearts} isBoss={Boolean(level.isBoss)} isElite={isEliteFight}
            impactDelayMs={victoryImpactDelay} holdMs={finisherHoldMs} bannerDelayMs={finisherBannerDelayMs} easeInMs={finisherEaseMs}
            cinemaMode={killCamMode} triggerNow={fightVictory && !practice ? (slowMoCinema ? undefined : true) : false}
            onImpact={handleKillCamImpact} onSkip={handleKillCamSkip} anchors={anchors} stageSize={stage} enabled={effects && !practice} reduced={reducedMotion}
          />
          <DefeatFreezeOverlay
            active={defeatFreezeActive} fatal={fatalSource} anchors={anchors} stageSize={stage} enabled={effects && !practice}
            reduced={reducedMotion} timeLeft={run.timeLeft} bulletTime={slowMoCinema}
            durationMs={slowMoCinema ? defeatBulletTimeMs : DEFEAT_FREEZE_MS} onComplete={handleDefeatFreezeComplete}
          />
        </>
      )}
      {opening && effects && !practice && anchors.rect('board') && (
        <View style={st.openingLayer} pointerEvents="none" testID="run-opening">
          <Banner rect={anchors.rect('board')!} text={level.isBoss ? 'BOSS FIGHT!' : 'FIGHT!'} color={level.isBoss ? PAPER.crimson : PAPER.gold} delay={120} />
        </View>
      )}
      {autoWaveIntermission && anchors.rect('board') && (
        <View style={st.openingLayer} pointerEvents="none" testID="run-wave-banner">
          <Banner rect={anchors.rect('board')!} text={`WAVE ${run.wave + 2}!`} color={PAPER.teal} delay={0} />
        </View>
      )}
      {!ended && fx.cutIn && (() => {
        const list = resolveEvoList(fx.cutIn.recipes);
        if (list.length === 0) return null;
        const entries: EvolutionCutInEntry[] = list.map(x => ({ evolution: x.def, weapon: x.weapon, durationSec: x.durationSec, ascensionTier: x.ascensionTier }));
        const cutInHint = evolutionHint
          ? list[0].lc === 'one_shot'
            ? 'Your One-Shot evolution is armed on your weapon belt!'
            : 'Stays active all fight! Keep triggering it to boost its Tier on your weapon belt.'
          : undefined;
        return <EvolutionCutIn key={fx.cutIn.key} evolutions={entries} weapons={run.weapons} size={stage} onDone={() => { setEvolutionHint(false); fx.dismissCutIn(); }} autoDismissMs={autoPlayer ? 1600 : undefined} hint={cutInHint} />;
      })()}
      {!ended && fx.banner && (() => {
        const list = resolveEvoList(fx.banner.recipes);
        if (list.length === 0) return null;
        const entries: EvolutionBannerEntry[] = list.map(x => ({
          id: x.def.id, name: x.def.name, icon: x.def.icon, text: x.def.tagline,
          seconds: x.durationSec, lifecycle: x.lc, ascensionTier: x.ascensionTier, oneShot: x.lc === 'one_shot', weapon: x.weapon,
        }));
        return <View style={[st.bannerWrap, { top: insets.top + effectiveHudHeight / 2 }]} pointerEvents="none"><EvolutionBanner entries={entries} seq={fx.banner.key} /></View>;
      })()}
      <MegaFlash trigger={megaFlash} enabled={effects} stageW={stage.w || 375} />

      {activeFirstTrigger && !ended && (
        <WeaponFirstTriggerBanner
          weapon={activeFirstTrigger.weapon}
          story={activeFirstTrigger.story}
          effects={effects}
          onDismiss={dismissFirstTrigger}
        />
      )}

      <TipOverlayModal
        tip={tip}
        visible={Boolean(tip) && !ended}
        onClose={closeTipKey}
        insets={insets}
        effectiveHudHeight={effectiveHudHeight}
        stageH={stage.h}
        isWide={isWide}
        hudPanelW={hudPanelW}
      />

      {activeDefeatOverlay && (
        <DefeatOverlay
          visible={Boolean(defeatOverlay)}
          level={effectiveLevel} run={activeDefeatOverlay.run} result={activeDefeatOverlay.recorded.result}
          retryLabel={isCoop ? (coopSession?.state.isHost === false ? 'WAITING FOR HOST…' : 'RETRY WITH PARTY') : undefined}
          retryDisabled={Boolean(isCoop && coopSession?.state.isHost === false)}
          onRetry={() => {
            if (!defeatOverlay) return;
            if (isCoop) {
              if (coopSession?.state.isHost !== false) { const cur = defeatOverlay; setDefeatOverlay(null); onRestart(cur.run, recordingOf()); }
              return;
            }
            handleInstantRetry();
          }}
          onRetryWithTailwind={() => {
            if (!defeatOverlay) return;
            if (isCoop) {
              if (coopSession?.state.isHost !== false) { onToggleTailwind?.(true); const cur = defeatOverlay; setDefeatOverlay(null); onRestart(cur.run, recordingOf()); }
              return;
            }
            handleInstantRetry({ tailwindActive: true });
          }}
          onFullBreakdown={() => { if (!defeatOverlay) return; const cur = defeatOverlay; setDefeatOverlay(null); onShowDefeatBreakdown?.(cur.run, cur.recorded); }}
          onCamp={tab => { if (!defeatOverlay) return; setDefeatOverlay(null); onDefeatCamp?.(tab); }}
          onMap={() => { if (!defeatOverlay) return; setDefeatOverlay(null); onDefeatMap?.(); }}
          onToggleTailwind={onToggleTailwind}
        />
      )}

      {renderModalShell({
        visible: paused && !settingsOpen,
        onClose: () => setPaused(false),
        backdropTestID: 'pause-backdrop',
        backdropLabel: 'Resume fight',
        panelExtraStyle: isShortLandscape ? st.panelCompactLandscape : undefined,
        children: (
          <>
            <PaperTitle text="PAUSED" size={isShortLandscape ? 'sm' : 'md'} color={PAPER.ink} style={st.pauseTitleWrap} />
            <Text style={[st.panelSub, { fontSize: scaleText(isShortLandscape ? 12.5 : 14, textScale) }]} numberOfLines={1}>
              {chrome?.pauseSubtitle ?? (fighterTutorial ? `${fighterTutorial} Tutorial · Practice Dummy` : `${formatBattleTitle(level.id)} · ${formatVsFoe(run.foeName, practice)}`)}
            </Text>
            <ScrollView
              style={[st.panelScroll, { maxHeight: Math.max(96, modalMaxH - (isShortLandscape ? 148 : 196)) }]}
              contentContainerStyle={[st.panelScrollContent, isShortLandscape && st.panelScrollContentCompact]}
              bounces={false}
              showsVerticalScrollIndicator={isShortLandscape}
            >
              {showDamageHud && (run.totalDamage > 0 || run.biggestHit > 0 || run.matches > 0) && (
                <View style={st.pauseStatsRow} testID="pause-battle-summary">
                  <View style={st.pauseStatPill} testID="pause-total-damage"><CraftIcon name="swords" size={14} /><Text style={st.pauseStatText}>{run.totalDamage} damage</Text></View>
                  {run.biggestHit > 0 && <View style={st.pauseStatPill} testID="pause-biggest-hit"><Text style={st.pauseStatText}>best hit {run.biggestHit}</Text></View>}
                  <View style={st.pauseStatPill}><Text style={st.pauseStatText}>{run.matches} {run.matches === 1 ? 'Match' : 'Matches'}</Text></View>
                </View>
              )}
              {run.weapons.length > 0 && (
                <View style={st.gearRow}>
                  {run.weapons.map((w, i) => (
                    <TactilePressable key={i} style={st.gearChip} pressScale={0.96} translateY={1} hitSlop={0} onPress={() => { setPaused(false); openWeaponInspect(w); }} accessibilityRole="button" accessibilityLabel={`Inspect ${w.name}`}>
                      <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={20} />
                      <Text style={st.gearText} numberOfLines={1}>{w.name}{weaponLevelSuffix(run.weaponBuilds[w.id]?.level ?? 1)}</Text>
                    </TactilePressable>
                  ))}
                </View>
              )}
              <Btn testID="pause-spotlight-guide" small variant="secondary" icon="lorc/light-bulb" label="Explain what’s on screen" onPress={() => { setPaused(false); replayRelevantCombatGuide(); }} />
              <PauseAudioPills onOpenAllSettings={() => setSettingsOpen(true)} />
              {onToggleEffects && <Btn testID="toggle-effects" small variant="secondary" label={effects ? 'Effects: on' : 'Effects: off'} onPress={onToggleEffects} />}
              {!isShortLandscape && chrome?.allowRestart !== false && <Btn testID="pause-restart" label={practice ? 'Start over' : 'Restart'} variant="secondary" onPress={() => { setPaused(false); onRestart(runRef.current, recordingOf()); }} />}
              {practice ? (
                <>
                  {!isShortLandscape && <Btn testID="pause-done" label="Done practicing" variant="secondary" onPress={() => { setPaused(false); leavePractice(); }} />}
                  <Text style={st.panelHint}>Practice only: nothing here is banked, and nothing is lost.</Text>
                </>
              ) : !chrome?.quitLabel && !isMapAndCampUnlocked(startSave) && level.id === '1-1' ? (
                <>
                  {!isShortLandscape && onExitToMenu && <Btn testID="pause-main-menu" label="Back to menu" variant="secondary" onPress={() => { setPaused(false); band?.cushion?.(2.2); onExitToMenu(runRef.current, recordingOf()); }} />}
                  <Text style={st.panelHint}>Restart deals a fresh board — nothing is lost.</Text>
                </>
              ) : (
                <>
                  {!isShortLandscape && <Btn testID="pause-retreat" label={chrome?.quitLabel ?? (isMapAndCampUnlocked(startSave) ? 'Retreat to map' : 'Back to briefing')} variant="secondary" onPress={() => { setPaused(false); band?.cushion?.(2.2); onQuit(runRef.current, recordingOf()); }} />}
                  <Text style={st.panelHint}>
                    {chrome?.quitHint ?? (startSave.coinsUnlocked ? 'Retreating forfeits this attempt (if you made 5+ matches, you keep 50% of coins earned this fight).' : 'Leaving forfeits this attempt.')}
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
            {isShortLandscape ? (
              <View style={st.pauseFooterRow}>
                {chrome?.allowRestart !== false && (
                  <View style={st.pauseFooterSlot}>
                    <Btn testID="pause-restart" small label={practice ? 'Start over' : 'Restart'} variant="secondary" onPress={() => { setPaused(false); onRestart(runRef.current, recordingOf()); }} />
                  </View>
                )}
                {practice ? (
                  <View style={st.pauseFooterSlot}>
                    <Btn testID="pause-done" small label="Done" variant="secondary" onPress={() => { setPaused(false); leavePractice(); }} />
                  </View>
                ) : !chrome?.quitLabel && !isMapAndCampUnlocked(startSave) && level.id === '1-1' ? (
                  onExitToMenu ? (
                    <View style={st.pauseFooterSlot}>
                      <Btn testID="pause-main-menu" small label="Menu" variant="secondary" onPress={() => { setPaused(false); band?.cushion?.(2.2); onExitToMenu(runRef.current, recordingOf()); }} />
                    </View>
                  ) : null
                ) : (
                  <View style={st.pauseFooterSlot}>
                    <Btn testID="pause-retreat" small label={chrome?.quitLabel ?? 'Retreat'} variant="secondary" onPress={() => { setPaused(false); band?.cushion?.(2.2); onQuit(runRef.current, recordingOf()); }} />
                  </View>
                )}
                <View style={st.pauseFooterPrimary}>
                  <Btn testID="pause-resume" small label="Resume" onPress={() => setPaused(false)} />
                </View>
              </View>
            ) : (
              <View style={st.pauseFooterWrap}>
                <Btn testID="pause-resume" label="Resume" onPress={() => setPaused(false)} />
              </View>
            )}
          </>
        ),
      })}

      <SetExamplesModal guideId={ended ? null : activeExamplesGuide} fighter={run.fighter} reviewMode={examplesReviewMode} onDismiss={dismissExamplesGuide} />
      <PatternNudgeModal nudge={ended ? null : activePatternNudge} fighter={run.fighter} onDismiss={dismissPatternNudge} />

      {renderModalShell({
        visible: Boolean(firstMismatchCards) && !ended,
        onClose: dismissFirstMismatch,
        overlayTestID: 'first-mismatch-modal',
        panelExtraStyle: st.mismatchPanel,
        children: (
          <>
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
                          <Text style={st.mismatchFallbackText} numberOfLines={2}>{describeSingleCardTraits(c, run.attributes, colorblind).map(p => p.label).join(' · ')}</Text>
                        </View>
                      )}
                    </View>
                  ))}
                </View>
                <TraitChecks attributes={run.attributes} checks={evaluateTripleTraits(firstMismatchCards, run.attributes, colorblind)} added={traitAddedBy(level)} />
                <Text style={st.mismatchExplain} testID="first-mismatch-explain">{explainInvalidPick(firstMismatchCards, run.attributes, run.fighter, colorblind)}</Text>
                <Text style={st.mismatchRule}>Each trait must be ALL the same or ALL different across the 3 cards — never 2 alike and 1 odd!</Text>
              </>
            )}
            <Btn testID="first-mismatch-dismiss" label="Got it!" onPress={closeMismatchKey} />
          </>
        ),
      })}

      <SettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} showReset={false} effectsOn={onToggleEffects ? effects : undefined} onToggleEffects={onToggleEffects} />

      {renderModalShell({
        visible: !!inspect,
        onClose: () => setInspect(null),
        overlayTestID: 'weapon-inspect-modal',
        backdropTestID: 'inspect-backdrop',
        backdropLabel: 'Close weapon details',
        panelExtraStyle: { padding: 12 },
        textureOpacity: 0.4,
        children: (
          <>
            <ScrollView style={st.panelScroll} contentContainerStyle={st.panelScrollContent} bounces={false} showsVerticalScrollIndicator={false}>
              {inspect && (() => {
                const liveIdx = run.weapons.findIndex(w => w.id === inspect.id);
                const liveWeapon = liveIdx >= 0 ? run.weapons[liveIdx] : inspect;
                const inspectMirrorTarget = liveWeapon.id === UNDERSTUDY_ID
                  ? (liveIdx > 0 && run.weapons[liveIdx - 1]?.id !== UNDERSTUDY_ID ? run.weapons[liveIdx - 1] : null)
                  : undefined;
                return (
                  <WeaponExplainer
                    weapon={liveWeapon} build={run.weaponBuilds[inspect.id]} growth={run.growth} counter={counterForWeapon(liveWeapon, enemyCounters)}
                    evolutionMode={hasAnyEvoUnlocked ? 'live' : 'none'} liveEvolution={liveEvoByWeapon.get(liveWeapon.id) ?? null}
                    evoCounter={run.evoCounter ?? 0} equippedEvolutionId={run.equippedEvolutions?.[liveWeapon.id] ?? null}
                    unlockedEvolutionIds={run.unlockedWeaponEvolutions} evolutionUnlockContext={run.level.id.startsWith('spire-') ? 'summit' : 'adventure'}
                    beltSynergyIds={beltSynergyAttrSetWithOrder(beltWeaponIds, liveWeapon.id)} mirroredWeapon={inspectMirrorTarget}
                    evolutionLabTier={startSave.upgrades?.evolution_lab ?? 0}
                    activeSwap={swapsForWeapon(run.weaponSwaps, liveWeapon.id)}
                    defaultOpen
                  />
                );
              })()}
              {showInspectGuardTip && (
                <View style={st.inspectGuardTip} testID="hud-inspect-guard-tip">
                  <CraftIcon name="lightbulb" size={14} />
                  <Text style={st.inspectGuardTipText}>Tip: Hold any chip or tap ? on the Damage bar to inspect mid-Match.</Text>
                </View>
              )}
            </ScrollView>
            <Btn testID="inspect-close" label="Back to the fight" onPress={() => setInspect(null)} />
          </>
        ),
      })}

      {isDevBuild && !isReplayClean && <FightDebugDrawer run={run} clockFrozen={Boolean(run.devClockFrozen)} actions={debugActions} />}

      <HudInspector target={hudInspect} run={run} shownHp={shownHp} challenge={challenge} secondaryChallenge={dualGoals?.star2} save={startSave} knownEvolutions={knownEvolutions} showGuardTip={showInspectGuardTip} onClose={closeHudInspect} />
    </View>
    </AnchorsProvider>
  );
};

const CHIP_BASE: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 22, maxWidth: '100%', borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 6.5, paddingVertical: 1.5 };
const TABULAR_SM = { flexShrink: 1, fontSize: 11, fontVariant: ['tabular-nums'] as ('tabular-nums')[] };

const st = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  combatCanvas: { flex: 1, minHeight: 0 },
  rootWide: { flexDirection: 'row' },
  hudTopPinned: { position: 'relative', backgroundColor: '#FAF4E6', borderBottomWidth: 1.5, borderBottomColor: '#C8B08E', paddingVertical: 3, zIndex: 256, ...PAPER_SHADOW.sm },
  hud: { position: 'relative', backgroundColor: PAPER.cream, borderBottomWidth: 1.5, borderBottomColor: '#C2A67E', paddingHorizontal: 8, paddingTop: 3, paddingBottom: 4, gap: 3, zIndex: 20, ...PAPER_SHADOW.sm },
  hudPortrait: { backgroundColor: '#DFCCB0', paddingHorizontal: 0, paddingTop: 0, paddingBottom: 4, gap: 0, borderBottomWidth: 1.75, borderBottomColor: '#BDA078', ...PAPER_SHADOW.md },
  hudCompact: { paddingVertical: 2.5, gap: 2 },
  hudWide: { borderBottomWidth: 0, borderRightWidth: 2, borderRightColor: PAPER.kraftRim, padding: 12, gap: 8, justifyContent: 'flex-start', minHeight: 0, overflow: 'hidden' },
  hudWideShort: { paddingHorizontal: 8, paddingVertical: 6, gap: 5 },
  hudPortraitBody: { flexGrow: 0, flexShrink: 0, overflow: 'visible' },
  hudWideScroll: { flex: 1, minHeight: 0 },
  hudBodyContent: { gap: 3 },
  hudBodyPortrait: { gap: 0 },
  hudBodyCompact: { gap: 2 },
  hudWideBodyContent: { gap: 7, flexGrow: 1 },
  hudShortLandscapeBodyContent: { gap: 4 },
  hudTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hudTopPortrait: { paddingHorizontal: 8, paddingBottom: 2 },
  foeInspectFull: { flex: 1, minWidth: 0, minHeight: 36, gap: 2, justifyContent: 'center' },
  foeNameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  foeNameTap: { flex: 1, minWidth: 0, minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 4 },
  hudTopRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  topClockPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2.5, minWidth: 42, height: 21, paddingHorizontal: 6, borderRadius: 999, backgroundColor: PAPER.cream, borderWidth: 1.25, borderBottomWidth: 2, borderColor: PAPER.kraftDark, flexShrink: 0, ...PAPER_SHADOW.sm },
  topClockText: { fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  topClockTextWarn: { color: PAPER.crimsonDark },
  bossTag: { backgroundColor: PAPER.gold, borderWidth: 1.2, borderColor: PAPER.goldEdge, borderRadius: 4, paddingHorizontal: 4.5, paddingVertical: 0.5, overflow: 'hidden', flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  bossTagCompact: { paddingHorizontal: 4, paddingVertical: 0.5 },
  bossTagText: { fontWeight: '900', fontSize: 11, letterSpacing: 0.8, color: INK },
  bossTagTextCompact: { fontSize: 11, letterSpacing: 0.4 },
  collapsedChallengePill: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2, borderColor: PAPER.kraftDark, paddingHorizontal: 6, paddingVertical: 1, ...PAPER_SHADOW.sm },
  statusPill: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '58%', backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.2, borderBottomWidth: 2, borderColor: PAPER.kraftDark, paddingHorizontal: 6, paddingVertical: 1 },
  statusPillText: { ...TABULAR_SM, flexShrink: 1, fontWeight: '800', color: INK },
  stage: { borderRadius: 11, borderWidth: 2, borderBottomWidth: 3, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.corrugated, paddingHorizontal: 8, paddingTop: 3, paddingBottom: 7, overflow: 'visible', ...PAPER_SHADOW.sm },
  stageCompact: { borderRadius: 9, paddingHorizontal: 7, paddingTop: 2, paddingBottom: 6 },
  stageFullBleed: { borderRadius: 0, borderLeftWidth: 0, borderRightWidth: 0, borderTopWidth: 1.5, borderBottomWidth: 0, paddingHorizontal: 10, paddingBottom: 12 },
  stageClipFullBleed: { borderRadius: 0 },
  stageApron: { position: 'relative', zIndex: 25, backgroundColor: '#8E6A43', borderBottomWidth: 2.5, borderBottomColor: '#634628', paddingHorizontal: 10, paddingBottom: 3, overflow: 'visible', ...PAPER_SHADOW.md },
  stageApronBg: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  stageApronImgPin: { position: 'absolute', top: 0, left: 0, right: 0, height: 92 },
  portraitLowerBands: { position: 'relative', zIndex: 35, paddingHorizontal: 8, paddingTop: 3.5, gap: 3 },
  portraitLowerBandsCompact: { paddingTop: 2.5, gap: 2 },
  heroStageMeta: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-end', gap: 2.5, paddingBottom: 2, flexShrink: 1 },
  heroStageChips: { flexDirection: 'row', alignItems: 'center', gap: 3, flexWrap: 'nowrap' },
  stageMicroChip: { flexDirection: 'row', alignItems: 'center', gap: 2.5, height: 22, paddingHorizontal: 6, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2, borderColor: '#D2C0A4', backgroundColor: PAPER.stickerWhite, ...PAPER_SHADOW.sm },
  stageClip: { ...StyleSheet.absoluteFillObject, borderRadius: 10, overflow: 'hidden' },
  stageAtmosLayer: { zIndex: 10 },
  stageSpeechOverlay: { position: 'absolute', top: 14, left: 8, right: 8, zIndex: 20 },
  stageSpeechOverlayClearSun: { left: 96, right: 10 },
  compactBubbleOverlay: { position: 'absolute', top: 2, bottom: 2, zIndex: 25, justifyContent: 'center', alignItems: 'center' },
  coopToastWrap: { position: 'absolute', top: -10, left: 10, right: 10, alignItems: 'center', zIndex: 40 },
  coopToastPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F0FDFA', borderRadius: 999, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 8, paddingVertical: 1.5, maxWidth: '84%' },
  coopToastText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#115E59' },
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
  youTagPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.cream },
  youTagText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: COLORS.tealSurface },
  foeName: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, color: INK, flexShrink: 1 },
  waveWrap: { flexShrink: 0 },
  wave: { fontWeight: '900', fontSize: 11, color: PAPER.inkMuted, letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
  idleTrack: { height: 6, borderRadius: 3, backgroundColor: '#EEE', overflow: 'hidden', position: 'relative' },
  idleFill: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.impactOrange, transformOrigin: 'left center' },
  counters: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', columnGap: 5, rowGap: 1, paddingHorizontal: 4 },
  comboPill: { backgroundColor: COLORS.orangeSurface, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 6, paddingVertical: 0.5 },
  comboText: { fontSize: 11.5, fontWeight: '900', color: COLORS.canvasWhite, fontVariant: ['tabular-nums'] },
  counterDim: { fontSize: 11, fontWeight: '800', color: 'rgba(56, 56, 56, 0.86)', fontVariant: ['tabular-nums'] },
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
  stat: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 24, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite, flexShrink: 1 },
  statWarn: { backgroundColor: '#FFE1DE', borderColor: COLORS.impactRed },
  statHeld: { backgroundColor: '#D4F4EE', borderColor: COLORS.logicTeal },
  shieldChip: { backgroundColor: PAPER.stickerWhite, borderColor: '#D2C0A4', borderBottomColor: '#AE9676' },
  shieldChipText: { color: INK },
  statText: { ...TABULAR_SM, flexShrink: 1, fontWeight: '900', color: INK },
  coinChip: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 24, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite },
  coinChipText: { ...TABULAR_SM, flexShrink: 1, fontFamily: MONO_FONT, fontWeight: '900', color: INK },
  sacrificeBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 30, paddingHorizontal: 7.5, paddingVertical: 2, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.8, borderColor: '#B55B54', borderBottomColor: '#8B352F', backgroundColor: '#FCE9E6', ...PAPER_SHADOW.sm },
  sacrificeBtnArmed: { backgroundColor: '#FAD4CE', borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark },
  sacrificeBtnConfirm: { backgroundColor: '#991B1B', borderColor: '#450A0A', borderBottomColor: '#450A0A' },
  sacrificeText: { ...TABULAR_SM, flexShrink: 1, fontWeight: '900', color: '#991B1B' },
  sacrificeTextConfirm: { color: '#FFFDF7' },
  synergyRow: { flexDirection: 'row', alignItems: 'center', gap: 3.5, flexWrap: 'wrap' },
  purityChip: { ...CHIP_BASE, backgroundColor: COLORS.paperBeige, borderColor: INK },
  purityChipHot: { backgroundColor: '#CCFBF1', borderColor: TONE.upside },
  purityChipText: { ...TABULAR_SM, flexShrink: 1, fontWeight: '800', color: INK },
  shadingOverrideChip: { ...CHIP_BASE, backgroundColor: '#EDE9FE', borderColor: '#6D28D9' },
  shadingOverrideText: { ...TABULAR_SM, flexShrink: 1, fontWeight: '900', color: '#4C1D95' },
  slotPowerHudChip: { ...CHIP_BASE, backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  slotPowerHudText: { ...TABULAR_SM, flexShrink: 1, fontWeight: '900', color: '#78350F' },
  frozenWrap: { position: 'absolute', top: 10, left: 0, right: 0, alignItems: 'center', zIndex: 60 },
  frozen: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#DBEAFE', borderWidth: 2, borderColor: '#1D4ED8', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  frozenText: { fontWeight: '900', fontSize: 12, color: '#1D4ED8', letterSpacing: 1, fontVariant: ['tabular-nums'] },
  challengeMet: { backgroundColor: '#D4F4EE' },
  challengeStar: { color: '#7D4D00', fontSize: 11, fontWeight: '900' },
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
  wideSwapPip: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wideSwapPipTeal: { backgroundColor: '#0F766E' },
  wideSwapPipGold: { backgroundColor: '#D97706' },
  wideWeaponCounter: { fontSize: 11, fontWeight: '900', color: '#B91C1C', fontVariant: ['tabular-nums'] },
  wideWeaponStack: { fontSize: 11, fontWeight: '900', color: INK, backgroundColor: COLORS.actionYellow, borderRadius: 4, paddingHorizontal: 3.5, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  wideWeaponLiveCold: { fontSize: 11, fontWeight: '900', color: '#0F3A60', backgroundColor: '#DBEAFE', borderRadius: 4, borderWidth: 1, borderColor: '#1D4ED8', paddingHorizontal: 4, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  wideEvoBlock: { gap: 2 },
  wideEvoLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  wideEvoText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#4C1D95', fontVariant: ['tabular-nums'] },
  wideEvoTextAlmost: { color: '#92400E', fontWeight: '900' },
  wideEvoTextUrgent: { color: '#B91C1C', fontWeight: '900' },
  wideEvoTextCooldown: { color: '#4B5563' },
  wideEvoTrack: { height: 3, borderRadius: 1.5, backgroundColor: 'rgba(18, 18, 18, 0.14)', overflow: 'hidden' },
  wideEvoFill: { width: '100%', height: '100%', borderRadius: 1.5, transformOrigin: 'left center' },
  boardWrap: { flex: 1, minWidth: 0, minHeight: 0, paddingHorizontal: 4, paddingTop: 10, paddingBottom: 4, backgroundColor: 'transparent' },
  boardWrapWide: { padding: 12, alignItems: 'center', justifyContent: 'center' },
  boardWrapShortLandscape: { padding: 6 },
  boardWrapCompact: { justifyContent: 'flex-start', alignItems: 'center' },
  boardWrapCompactPortrait: { paddingHorizontal: 9 },
  boardInner: { flex: 1, width: '100%', minHeight: 0, position: 'relative' },
  boardInnerPortraitClip: { overflow: 'hidden' },
  counterTrayWrap: { width: '100%', paddingHorizontal: 2, zIndex: 45 },
  counterTrayAnchor: { width: '100%' },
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
  panel: { width: '100%', padding: 16, gap: 10, overflow: 'hidden' },
  panelCompactLandscape: { paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  pauseTitleWrap: { alignSelf: 'center', zIndex: 2 },
  panelScroll: { flexShrink: 1, minHeight: 0, zIndex: 2, overflow: 'hidden' },
  panelScrollContent: { gap: 10, paddingBottom: 4 },
  panelScrollContentCompact: { gap: 7, paddingBottom: 6 },
  pauseFooterWrap: { position: 'relative', zIndex: 5, paddingTop: 2 },
  pauseFooterRow: { position: 'relative', zIndex: 5, flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 },
  pauseFooterSlot: { flex: 1, minWidth: 0 },
  pauseFooterPrimary: { flex: 1.25, minWidth: 0 },
  panelSub: { fontSize: 14, color: PAPER.inkMuted, textAlign: 'center', fontWeight: '700', zIndex: 2 },
  panelHint: { fontSize: 12, color: PAPER.inkMuted, opacity: 0.8, textAlign: 'center' },
  pauseStatsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pauseStatPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.creamDeep, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.kraftDark, paddingHorizontal: 9, paddingVertical: 3 },
  pauseStatText: { fontSize: 12, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  inspectGuardTip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FAF0CA', borderRadius: 8, borderWidth: 1.5, borderColor: PAPER.goldDark, paddingHorizontal: 10, paddingVertical: 6 },
  inspectGuardTipText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#7D4E10' },
  gearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  gearChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, maxWidth: 170, minHeight: 32 },
  gearText: { ...TABULAR_SM, flexShrink: 1, fontWeight: '800', color: INK },
  mismatchPanel: { gap: 10, padding: 16 },
  mismatchHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  mismatchTitle: { fontSize: 18, fontWeight: '900', color: '#991B1B' },
  mismatchCardsRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, height: 104 },
  mismatchCardBox: { width: 78, height: 100 },
  mismatchFallbackCard: { flex: 1, borderRadius: 10, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center', padding: 6 },
  mismatchFallbackText: { fontSize: 11, fontWeight: '900', color: INK, textAlign: 'center' },
  mismatchExplain: { fontSize: 14.5, fontWeight: '900', color: INK, textAlign: 'center', lineHeight: 20 },
  mismatchRule: { fontSize: 12, fontWeight: '700', color: '#57534E', textAlign: 'center', lineHeight: 17 },
  replayBadgeGroup: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  replayBadgePill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, backgroundColor: COLORS.actionYellow, borderWidth: 1.5, borderColor: INK, flexShrink: 1 },
  replayBadgePillClincher: { backgroundColor: INK },
  replayBadgeText: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: INK },
  replayBadgeTextClincher: { color: COLORS.actionYellow },
  replayDmgPill: { paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 999, backgroundColor: '#15803D', borderWidth: 1.5, borderColor: '#0F5132', flexShrink: 0 },
  replayDmgText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, fontVariant: ['tabular-nums'] },
  guardHintToast: { position: 'absolute', top: 6, alignSelf: 'center', maxWidth: '94%', zIndex: 70, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FAF0CA', borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldDark, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, ...PAPER_SHADOW.md },
  guardHintToastText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#5C3A06' },
  movesToastWrap: { position: 'absolute', top: 6, left: 0, right: 0, zIndex: 68, alignItems: 'center' },
  movesIntroCallout: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '92%', backgroundColor: '#FEF3C7', borderWidth: 2, borderBottomWidth: 3, borderColor: '#D97706', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, ...PAPER_SHADOW.md },
  movesIntroCalloutText: { flexShrink: 1, fontSize: 12, fontWeight: '900', color: '#78350F' },
  movesLowNudge: { position: 'absolute', top: 6, alignSelf: 'center', maxWidth: '88%', zIndex: 66, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FDE68A', borderWidth: 1.75, borderBottomWidth: 2.75, borderColor: '#D97706', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, ...PAPER_SHADOW.md },
  movesLowNudgeFinal: { backgroundColor: PAPER.crimson, borderColor: '#FBBF24' },
  movesLowNudgeText: { flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: '#78350F' },
  movesLowNudgeTextFinal: { color: '#FFFDF7' },
  snareWarningToast: { position: 'absolute', top: 8, alignSelf: 'center', maxWidth: '94%', zIndex: 74, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#991B1B', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#FCA5A5', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 6, ...PAPER_SHADOW.md },
  snareWarningToastText: { flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: '#FFFDF7' },
  coopMovesBanner: { position: 'absolute', top: 12, alignSelf: 'center', maxWidth: '92%', zIndex: 62, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: PAPER.cream, borderWidth: 2, borderColor: PAPER.teal, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 7, ...PAPER_SHADOW.md },
  coopMovesBannerText: { fontWeight: '900', color: PAPER.tealDark, flexShrink: 1 },
});

export default AdventureRun;
