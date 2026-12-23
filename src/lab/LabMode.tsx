/**
 * Summit Peak (`src/lab/LabMode.tsx`) — Flagship Roguelike Build-Craft Mode (Solo + 2–8P Co-Op).
 *
 * Consolidates Adventure Mode's papercraft craft, visual polish & Co-Op infrastructure:
 *  - 15 Playable TrioEvo Heroes (1:1 roster: 1 signature passive + 2 starter weapons)
 *  - 19 Live Run Attributes with Progressive Disclosure (incl. 2×/3× Crits & Vitality/Overheal!)
 *  - Shared Adventure Mode UI: `StageBackdrop`, `StageAtmosphereOverlay`, `HpBar`,
 *    `WeaponArtIcon`, `KillCamOverlay`, `DefeatFreezeOverlay`, `BattleDamageStory`, `DopamineCanvas`
 *  - Full 2–8P Co-Op Multiplayer via `useCoopLab` (`SpireCoopLobby`, `SpireCoopBanner`,
 *    `CoopAllyHud`, `CoopCageOverlay`, `CoopDamageComparisonCard`, `CoopAllyVolleyOverlay`)
 *  - Single wide PostHog `fight_ended` event (`mode: 'lab'`) + `RoundFunPrompt` enjoyment ratings
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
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
import { PaperTextureLayer, WeaponArtIcon } from '@/components/papercraft';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import { HpBar } from '@/adventure/components/BattleHudShared';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import CoopCageOverlay from '@/adventure/components/CoopCageOverlay';
import DefeatFreezeOverlay, { type FatalSourceInfo } from '@/adventure/components/DefeatFreezeOverlay';
import { StageAtmosphereOverlay } from '@/adventure/components/StageAtmosphereOverlay';
import StageBackdrop from '@/adventure/components/StageBackdrop';
import { INK, TactilePressable } from '@/adventure/components/ui';
import { getBiome } from '@/adventure/data/biomes';
import { allSets } from '@/adventure/engine/sets';
import { AnchorsProvider, useAnchors } from '@/adventure/fx/anchors';
import { fxMs, setBulletTime } from '@/adventure/fx/clock';
import { buildCoopAllyStagePayload } from '@/adventure/fx/coopAllyVolley';
import { CoopAllyVolleyOverlay } from '@/adventure/fx/CoopAllyVolleyOverlay';
import { DopamineCanvas, type DopamineBurstPayload } from '@/adventure/fx/dopamineMax';
import KillCamOverlay, {
  SLOWMO_BOSS_EXTRA_HOLD_MS,
  SLOWMO_REDUCED_TOTAL_MS,
  SLOWMO_RELEASE_MS,
  SLOWMO_SETTLE_PAD_MS,
} from '@/adventure/fx/KillCamOverlay';
import { Stamp, Starburst } from '@/adventure/fx/visuals';
import type { BiomeId, CoopAllyStatus, SetIgnition } from '@/adventure/types';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { band, sfx, type FightMood } from '@/audio';
import { NO_ALERTS } from '@/audio/director';
import { useAppActive } from '@/hooks/useAppActive';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import SpireCoopBanner from '@/spire/components/SpireCoopBanner';
import SpireCoopLobby from '@/spire/components/SpireCoopLobby';
import { SpotlightStorage, SpotlightTarget, useSpotlightOptional, useSpotlightTarget, type TargetRect } from '@/spotlight';
import { measureViewWindowRect } from '@/spotlight/SpotlightContext';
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
  enemyForLabFloor,
  getLabFighterPassive,
  LAB_FIGHTER_PASSIVES,
  LAB_RELIC_MAP,
  LAB_SCOPE_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import { buildLabClimbDamageStory, describeLabDamageSource } from './damageStory';
import {
  advanceAfterLabFloorWin,
  applyCoopLabBossHp,
  applyCoopLabGift,
  applyLabMistake,
  buildLabKillCamIgnition,
  buyLabShopOffer,
  claimLabTreasureChoice,
  computeLabLiveStats,
  continueLabEndless,
  createLabRunForFighter,
  createLabTreasurePreview,
  evolveLabWeapon,
  formatLabStatValue,
  generateLabShop,
  getVisibleLabAttributes,
  healLabRun,
  isLabCardMarked,
  isLabStatOverflow,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  LAB_VOICE_MAP,
  reorderLabWeapon,
  rerollLabShop,
  resolveLabMatch,
  retryLabFloor,
  skipLabTreasureChest,
  startLabFloor,
  toggleLabShopLock,
  type ResolveLabMatchResult,
} from './engine';
import { LabBuildDrawer, type LabDrawerTab } from './LabBuildDrawer';
import { buildLabStepVfxBundle, type LabImpactStampSpec } from './labDopamine';
import { LabBoardOverlay, LabChainTicker, LabHiddenChestUnderlay } from './LabChainOverlay';
import { LabEvoModal } from './LabEvoModal';
import { LabScopeBadge, LabScopeLegend } from './LabScopeBadge';
import { LabShopView } from './LabShopView';
import { LabTreasureChestModal } from './LabTreasureChestModal';
import { useCoopLab } from './useCoopLab';
import type { ChainStep, LabEffectScope, LabFightState, LabRunState } from './types';

const LAB_COOP_RULES: readonly { icon: IconName; color: string; text: string }[] = [
  { icon: 'lorc/crossed-swords', color: '#B45309', text: 'Shared boss HP & battle timer scaled cleanly for 2–8 players!' },
  { icon: 'delapouite/sparkles', color: '#0F766E', text: 'Watch live ally particle volleys slam the enemy beside your own chains.' },
  { icon: 'delapouite/present', color: '#6D28D9', text: 'Ready up together in the Shop, gift Coins, and revive caged allies on clear!' },
];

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

const GearRailChip: React.FC<{
  testID: string;
  icon: IconName;
  weaponArtId?: string;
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
}> = memo(function GearRailChip({
  testID,
  icon,
  weaponArtId,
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
        {weaponArtId ? (
          <WeaponArtIcon weaponId={weaponArtId} fallbackIcon={icon} size={22} color={accent} />
        ) : (
          <Icon name={icon} size={16} color={accent} noShadow />
        )}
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
  devChestTrigger?: boolean;
  devStartInShop?: boolean;
}

export const LabMode: React.FC<LabModeProps> = ({
  onExit,
  initialCoopCode,
  initialCoopServer,
  initialFighter,
  devAutoStart,
  devSeed,
  devForceHiddenChestSlot,
  devOpenChestNow,
  devChestTrigger,
  devStartInShop,
}) => {
  const insets = usePWASafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const { width: windowW, height: windowH } = useWindowDimensions();
  const spotlight = useSpotlightOptional();
  const stageOriginRef = useRef<View | null>(null);

  const [setupMode, setSetupMode] = useState<'solo' | 'coop'>(() => (initialCoopCode ? 'coop' : 'solo'));
  const [selectedFighter, setSelectedFighter] = useState<CharacterName>(initialFighter ?? 'Orange Tabby');
  const selectedFighterRef = useRef<CharacterName>(selectedFighter);
  selectedFighterRef.current = selectedFighter;
  const launchedFightIdRef = useRef<string | null>(null);
  const devBootState = useMemo(() => {
    if (!devAutoStart) return null;
    const seed = devSeed ?? 4242;
    const fresh = createLabRunForFighter(initialFighter ?? 'Orange Tabby', seed);
    const { run: rawRun, fight: rawFight } = startLabFloor(fresh, {
      forceHiddenChestSlot: devForceHiddenChestSlot,
    });
    if (devStartInShop) {
      const wonFight: LabFightState = { ...rawFight, foeHp: 0, status: 'won' };
      const shopRun = advanceAfterLabFloorWin(rawRun, wonFight);
      return { run: shopRun, fight: null };
    }
    const nextRun: LabRunState = devOpenChestNow
      ? { ...rawRun, pendingTreasure: createLabTreasurePreview(rawRun, rawFight.floor, devForceHiddenChestSlot ?? 4) }
      : rawRun;
    const nextFight: LabFightState = devOpenChestNow
      ? { ...rawFight, hiddenChestSlot: null, hiddenChestFound: true }
      : rawFight;
    return { run: nextRun, fight: nextFight };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [run, setRun] = useState<LabRunState | null>(() => devBootState?.run ?? null);
  const [fight, setFight] = useState<LabFightState | null>(() => devBootState?.fight ?? null);
  const [fastMode, setFastMode] = useState(false);
  const [shopGiftSent, setShopGiftSent] = useState(false);
  const [coopToast, setCoopToast] = useState<string | null>(null);
  const [manualEvoOpen, setManualEvoOpen] = useState(false);
  const [dismissedFreeEvoFloor, setDismissedFreeEvoFloor] = useState<number | null>(null);
  const [defeatFreeze, setDefeatFreeze] = useState<{
    fatal: FatalSourceInfo;
    nextRun: LabRunState;
    nextFight: LabFightState;
  } | null>(null);
  const defeatFreezeRef = useRef(defeatFreeze);
  defeatFreezeRef.current = defeatFreeze;
  const [chainIdx, setChainIdx] = useState(-1);
  const [chainPlaying, setChainPlaying] = useState(false);
  const [displayHp, setDisplayHp] = useState(() => devBootState?.fight?.foeHp ?? 0);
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
      setManualEvoOpen(false);
      setDismissedFreeEvoFloor(null);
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

      const fid = stageLabFight(res.run, res.fight, {
        outcome: 'won',
        endReason: 'ko',
        isCoop: coopRef.current?.isCoop,
        coopPartySize: coopRef.current?.partySize,
      });
      setLastFightId(fid);
      setFunRating(null);
      setFunTags([]);
      setShopGiftSent(false);

      const nextAfterWin = advanceAfterLabFloorWin(res.run, res.fight);
      if (coopRef.current?.isCoop) {
        coopRef.current.submitFloorBreakdown(coopRef.current.snapshot?.fight?.fightId, res.run, res.fight);
        coopRef.current.syncBuildState(nextAfterWin);
        coopRef.current.saveLocalRun(nextAfterWin);
      }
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

  // ── Shared 2–8P Co-Op Session Hook (`useCoopLab`) ────────────────────────
  const showTransientCoopToast = useCallback((msg: string) => {
    setCoopToast(msg);
    const t = setTimeout(() => setCoopToast(null), 3200);
    chainTimersRef.current.push(t);
  }, []);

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
      }
    ) => {
      clearChainTimers();
      clearKillCamTimer();
      setBulletTime(false);
      setDefeatFreeze(null);
      killCamRef.current = null;
      setKillCam(null);
      setDrawerTab(null);
      setShopGiftSent(false);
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
      const { run: nextRun, fight: rawFight } = startLabFloor(alignedRun, {
        foeMaxHpOverride,
        coopPartySize: partySizeOverride,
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
      setRun(syncedRun);
      setFight(nextFight);
      setDisplayHp(nextFight.foeHp);
      setChainIdx(-1);
      setChainPlaying(false);
      setRunningDamage(0);
      setRunningCoins(0);
      setManualHintIds([]);
      setInspectItem(null);
      setShieldNotice(false);
      setDopamineBursts([]);
      setImpactStamps([]);
      setTraitShiftNotice(null);
      return { nextRun: syncedRun, nextFight };
    },
    [clearChainTimers, clearKillCamTimer]
  );

  const coop = useCoopLab({
    fighter: selectedFighter,
    initialCoopCode,
    coopServer: initialCoopServer,
    onServerPhaseChange: snap => {
      const localPid = coopRef.current?.localPlayerId ?? '';
      const localPlayer = snap.players.find(p => p.playerId === localPid);
      const authFighter = localPlayer?.fighter ?? selectedFighterRef.current;

      if (snap.phase === 'lobby') {
        launchedFightIdRef.current = null;
        if (runRef.current) {
          clearChainTimers();
          clearKillCamTimer();
          setBulletTime(false);
          setDefeatFreeze(null);
          killCamRef.current = null;
          setKillCam(null);
          setDrawerTab(null);
          setRun(null);
          setFight(null);
          setSetupMode('coop');
        }
        return;
      }

      if (snap.phase === 'fight') {
        const targetFloor = Math.max(1, snap.floor || 1);
        const partySz = Math.max(1, snap.players.length);
        const enemy = enemyForLabFloor(targetFloor);
        // Only the effective party host kicks off START_FIGHT when the DO enters 'fight' without an active fight.
        // Local floor launch happens exactly once inside onFightStarted when the server broadcasts FIGHT_STARTED.
        if (!snap.fight && coopRef.current?.isHost) {
          coopRef.current.startFloorFight({
            floor: targetFloor,
            foeName: enemy.name,
            foeMaxHp: enemy.hp * partySz,
            timerSec: enemy.timerSec,
          });
        }
        return;
      }

      if (snap.phase === 'shop') {
        const curRun = runRef.current;
        if (curRun?.phase === 'victory') {
          const endlessRun = continueLabEndless(curRun);
          setRun(endlessRun);
          setFight(null);
          coopRef.current?.saveLocalRun(endlessRun);
        } else if (!curRun) {
          // Rejoined mid-shop (e.g. after browser refresh): restore saved run or build a clean floor-aligned Shop!
          const restored = coopRef.current?.loadLocalRun(snap.code);
          const targetFloor = Math.max(1, snap.floor || 2);
          if (restored && restored.phase === 'shop' && restored.shop && restored.floor === targetFloor) {
            setRun(restored);
          } else {
            const base = restored ?? createLabRunForFighter(authFighter, snap.seed || 4242);
            const alignedShop = generateLabShop(
              { ...base, floor: targetFloor, phase: 'shop', hearts: Math.max(1, base.hearts) },
              0,
              base.lockedShopOffers,
            ).run;
            setRun(alignedShop);
            coopRef.current?.saveLocalRun(alignedShop);
          }
          setFight(null);
        } else if (curRun.phase === 'fight' && !killCamRef.current) {
          const curFight = fightRef.current;
          const nextAfterWin = curFight
            ? advanceAfterLabFloorWin(curRun, { ...curFight, foeHp: 0, status: 'won' })
            : generateLabShop({ ...curRun, floor: Math.max(curRun.floor, snap.floor || curRun.floor + 1), phase: 'shop' }, 0, curRun.lockedShopOffers).run;
          setRun(nextAfterWin);
          setFight(null);
          coopRef.current?.saveLocalRun(nextAfterWin);
        }
        return;
      }

      if ((snap.phase === 'victory' || snap.phase === 'defeat') && !runRef.current) {
        const restored = coopRef.current?.loadLocalRun(snap.code) ?? createLabRunForFighter(authFighter, snap.seed || 4242);
        setRun({ ...restored, floor: Math.max(1, snap.floor || restored.floor), phase: snap.phase });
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
      const pendingWinRun = killCamRef.current?.nextRunAfterWin;
      const restored = pendingWinRun ?? runRef.current ?? coopRef.current?.loadLocalRun(snap.code);
      const baseRun =
        restored && restored.fighter === authFighter
          ? restored
          : createLabRunForFighter(authFighter, snap.seed || 4242);
      const isReconnectMidFight =
        coopFight.bossHp < coopFight.bossMaxHp || Boolean(localPlayer?.caged);
      const { nextRun } = launchCoopFloorLocally(
        baseRun,
        targetFloor,
        coopFight.bossMaxHp,
        Math.max(1, snap.players.length),
        {
          liveBossHp: coopFight.bossHp,
          liveTimerMs: coopFight.timerRemainingMs,
          localCaged: Boolean(localPlayer?.caged),
          ...(isReconnectMidFight && localPlayer ? { localHearts: localPlayer.hearts } : {}),
        },
      );
      coopRef.current?.reportHearts(nextRun.hearts, nextRun.maxHearts, 0);
      coopRef.current?.saveLocalRun(nextRun);
    },
    onBossHpSync: (hp, maxHp) => {
      const curRun = runRef.current;
      const curFight = fightRef.current;
      if (!curRun || !curFight || curFight.status !== 'playing') return;
      const synced = applyCoopLabBossHp(curRun, curFight, hp, maxHp);
      setRun(synced.run);
      setFight(synced.fight);
      setDisplayHp(synced.fight.foeHp);
      if (synced.traitShifted && synced.fight.traitShiftBanner) {
        setTraitShiftNotice(synced.fight.traitShiftBanner);
        const clearB = setTimeout(() => setTraitShiftNotice(null), 3200);
        chainTimersRef.current.push(clearB);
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
          lastFloorSourceDamage: { ...lostFight.sourceDamage },
          lastFloorSourceCoins: { ...lostFight.sourceCoins },
          lastFloorSourceTriggers: { ...lostFight.sourceTriggers },
          floorDamageHistory: [
            ...(curRun.floorDamageHistory ?? []),
            {
              floor: lostFight.floor,
              foeName: lostFight.enemy.name,
              totalDamage: lostFight.damageDealt,
              bySource: { ...lostFight.sourceDamage },
            },
          ],
        };
        coopRef.current?.saveLocalRun(lostRun);
        triggerLabDefeatFreeze(
          isTimeout
            ? { anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' }
            : { anchor: 'hearts', tag: 'PARTY CAGED!', icon: 'lorc/broken-heart' },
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
      setRun(applied.run);
      setFight(applied.fight);
      sfx('confirm');
      showTransientCoopToast(`${fromName}: ${applied.label}`);
    },
    onShopGiftReceived: (payload, fromName) => {
      const coinMatch = /\+(\d+)¢/.exec(payload.label ?? '');
      const bonusCoins = coinMatch ? Math.max(5, Number(coinMatch[1])) : 15;
      const healBonus = payload.giftType === 'heal' ? Math.max(0, Math.round(payload.healAmount ?? 0)) : 0;
      setRun(prev =>
        prev
          ? {
              ...prev,
              coins: prev.coins + bonusCoins,
              hearts: healBonus > 0 ? Math.min(prev.maxHearts, prev.hearts + healBonus) : prev.hearts,
              attrs: { ...prev.attrs, totalCoinsEarned: prev.attrs.totalCoinsEarned + bonusCoins },
            }
          : prev
      );
      sfx('coin');
      showTransientCoopToast(
        healBonus > 0
          ? `${fromName} gifted +${bonusCoins}¢ & +${healBonus} ♥!`
          : `${fromName} gifted you +${bonusCoins}¢!`
      );
    },
  });
  const coopRef = useRef(coop);
  coopRef.current = coop;

  // Keep Lobby fighter selection in sync with server-assigned fighter (e.g. Guest auto-assigned distinct fighter or reconnect).
  useEffect(() => {
    if (coop.isCoop && coop.snapshot?.phase === 'lobby' && coop.localPlayer?.fighter) {
      setSelectedFighter(coop.localPlayer.fighter);
    }
  }, [coop.isCoop, coop.snapshot?.phase, coop.localPlayer?.fighter]);

  // Persist local Summit Peak build whenever Shop state mutates so browser refreshes mid-shop are 100% lossless!
  useEffect(() => {
    if (coop.isCoop && run && run.phase === 'shop') {
      coop.saveLocalRun(run);
    }
  }, [coop, run]);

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
      const enemy = enemyForLabFloor(targetFloor);
      coop.startFloorFight({
        floor: targetFloor,
        foeName: enemy.name,
        foeMaxHp: enemy.hp * Math.max(1, coop.partySize),
        timerSec: enemy.timerSec,
      });
    }
  }, [coop]);

  // Trigger Defeat Freeze Overlay before entering Defeat Recap (mirrors Adventure Mode!)
  const triggerLabDefeatFreeze = useCallback(
    (fatal: FatalSourceInfo, lostRun: LabRunState, lostFight: LabFightState, endReason: 'timeout' | 'hearts') => {
      if (defeatFreezeRef.current) return;
      clearChainTimers();
      setDrawerTab(null);
      setInspectItem(null);
      const fid = stageLabFight(lostRun, lostFight, {
        outcome: 'lost',
        endReason,
        isCoop: coopRef.current?.isCoop,
        coopPartySize: coopRef.current?.partySize,
      });
      setLastFightId(fid);
      setFunRating(null);
      setFunTags([]);
      setFight(lostFight);
      setDefeatFreeze({ fatal, nextRun: lostRun, nextFight: lostFight });
    },
    [clearChainTimers]
  );

  const completeDefeatFreeze = useCallback(() => {
    const pending = defeatFreezeRef.current;
    defeatFreezeRef.current = null;
    setDefeatFreeze(null);
    setBulletTime(false);
    if (pending) {
      setRun(pending.nextRun);
      setFight(pending.nextFight);
    }
  }, []);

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
    launchedFightIdRef.current = null;
    if (curRun && curFight && curFight.status === 'playing' && curFight.matches > 0) {
      stageLabFight(curRun, curFight, { outcome: 'left', endReason: 'left' });
    }
    commitLabFight('lab_exit');
    onExit();
  }, [clearChainTimers, clearKillCamTimer, onExit, victoryZoom]);

  const startFighterRun = useCallback((fighter: CharacterName, seedOverride?: number, openChestNow?: boolean) => {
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
    const seed = seedOverride ?? (Math.floor(Date.now() % 100000) || 4242);
    const fresh = createLabRunForFighter(fighter, seed);
    const { run: rawRun, fight: rawFight } = startLabFloor(fresh, {
      forceHiddenChestSlot: devForceHiddenChestSlot,
    });
    const nextRun: LabRunState = openChestNow
      ? { ...rawRun, pendingTreasure: createLabTreasurePreview(rawRun, rawFight.floor, devForceHiddenChestSlot ?? 4) }
      : rawRun;
    const nextFight: LabFightState = openChestNow
      ? { ...rawFight, hiddenChestSlot: null, hiddenChestFound: true }
      : rawFight;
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
  }, [clearChainTimers, clearKillCamTimer, devForceHiddenChestSlot, victoryZoom]);

  const handleDevTriggerChest = useCallback(() => {
    const curRun = runRef.current;
    const curFight = fightRef.current;
    if (!curRun || !curFight || curRun.pendingTreasure) return;
    const slot = curFight.hiddenChestSlot ?? devForceHiddenChestSlot ?? 4;
    setRun({ ...curRun, pendingTreasure: createLabTreasurePreview(curRun, curFight.floor, slot) });
    setFight({ ...curFight, hiddenChestSlot: null, hiddenChestFound: true });
  }, [devForceHiddenChestSlot]);

  const handleClaimTreasureChoice = useCallback(
    (choiceIndex: number) => {
      const curRun = runRef.current;
      const curFight = fightRef.current;
      if (!curRun?.pendingTreasure) return;
      const claimed = claimLabTreasureChoice(curRun, curFight, choiceIndex);
      if (!claimed.claimed) return;
      setRun(claimed.run);
      if (claimed.fight) {
        setFight(claimed.fight);
      }
      if (coopRef.current?.isCoop) {
        if (claimed.run.hearts !== curRun.hearts || claimed.run.maxHearts !== curRun.maxHearts) {
          coopRef.current.reportHearts(claimed.run.hearts, claimed.run.maxHearts, claimed.fight?.streak ?? 0);
        }
        coopRef.current.syncBuildState(claimed.run);
        coopRef.current.saveLocalRun(claimed.run);
      }
      const claimedKind = claimed.claimed.kind;
      const claimedId = claimed.claimed.itemId;
      const bumpTimer = setTimeout(() => {
        anchors.measure();
        anchors.bump(claimedKind === 'weapon' ? `weapon:${claimedId}` : `passive:${claimedId}`);
      }, 60);
      chainTimersRef.current.push(bumpTimer);
    },
    [anchors]
  );

  const handleSkipTreasureChest = useCallback(() => {
    const curRun = runRef.current;
    if (!curRun?.pendingTreasure) return;
    const next = skipLabTreasureChest(curRun);
    setRun(next);
    if (coopRef.current?.isCoop) {
      coopRef.current.syncBuildState(next);
      coopRef.current.saveLocalRun(next);
    }
  }, []);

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

  // Countdown timer (paused during chain/KillCam/drawer/Treasure Chest/Spotlight in Solo; anchored to server clock in Co-Op!)
  const pendingTreasure = run?.pendingTreasure ?? null;
  const hasPendingTreasure = Boolean(pendingTreasure);
  const showTreasureModal = Boolean(pendingTreasure && !chainPlaying && !isKillCamActive && !defeatFreeze);
  const spotlightFrozen = Boolean(spotlight?.isBlockingActive);
  const isClockRunning = Boolean(
    appActive &&
      run?.phase === 'fight' &&
      fight?.status === 'playing' &&
      !isKillCamActive &&
      !defeatFreeze &&
      (coop.isCoop || (!chainPlaying && !drawerTab && !spotlightFrozen && !hasPendingTreasure))
  );
  useEffect(() => {
    if (!isClockRunning) return;
    const stopTrack = registerInterval('LabMode.clock');
    const iv = setInterval(() => {
      setFight(prev => {
        if (!prev || prev.status !== 'playing') return prev;
        let nextLeft = Math.max(0, prev.timeLeftMs - 250);
        if (coopRef.current?.isCoop && coopRef.current.sharedTimerSync) {
          const sync = coopRef.current.sharedTimerSync;
          const elapsedSinceSync = Math.max(0, Date.now() - sync.receivedAtMs);
          nextLeft = Math.max(0, sync.remainingMs - elapsedSinceSync);
        }
        if (nextLeft <= 0) {
          if (coopRef.current?.isCoop) {
            coopRef.current.reportTimeout();
            return { ...prev, timeLeftMs: 0, elapsedMs: prev.elapsedMs + 250 };
          }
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
              floorDamageHistory: [
                ...(curRun.floorDamageHistory ?? []),
                {
                  floor: lostFight.floor,
                  foeName: lostFight.enemy.name,
                  totalDamage: lostFight.damageDealt,
                  bySource: { ...lostFight.sourceDamage },
                },
              ],
            };
            triggerLabDefeatFreeze(
              { anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' },
              lostRun,
              lostFight,
              'timeout'
            );
          } else {
            setRun(r => (r ? { ...r, phase: 'defeat' } : r));
          }
          return lostFight;
        }
        return { ...prev, timeLeftMs: nextLeft, elapsedMs: prev.elapsedMs + 250 };
      });
    }, 250);
    return () => { clearInterval(iv); stopTrack(); };
  }, [isClockRunning, triggerLabDefeatFreeze]);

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
    const timeBefore = fight.timeLeftMs;
    const heartsBefore = run.hearts;
    const res = resolveLabMatch(run, fight, trio);
    if (!res.valid) return;

    // In Co-Op, keep local fight alive at >= 1 HP until the Durable Object confirms lethal KO via FIGHT_ENDED
    // so both players enter KillCam & Shop in exact lockstep with zero false premature wins.
    const isCoopMatch = Boolean(coopRef.current?.isCoop);
    const effectiveFoeDefeated = isCoopMatch ? false : res.foeDefeated;
    const syncedFight: LabFightState =
      isCoopMatch && res.foeDefeated
        ? { ...res.fight, status: 'playing', foeHp: Math.max(1, res.fight.foeHp) }
        : res.fight;

    // Report match damage, clock deltas & heart heals to Co-Op Durable Object!
    if (isCoopMatch && coopRef.current) {
      const topStep = [...res.steps].sort((a, b) => b.damageDelta - a.damageDelta)[0];
      if (res.totalDamage > 0) {
        coopRef.current.reportMatchDamage({
          amount: res.totalDamage,
          combo: syncedFight.streak,
          isRainbow: res.isRainbow,
          dominantSourceRef: topStep?.sourceRef,
        });
      }
      const gainedSec = Math.round((syncedFight.timeLeftMs - timeBefore) / 1000);
      if (gainedSec > 0) coopRef.current.reportTimeDelta(gainedSec);
      if (res.run.hearts !== heartsBefore) {
        coopRef.current.reportHearts(res.run.hearts, res.run.maxHearts, syncedFight.streak);
      }
    }

    setRun(res.run);
    setFight(syncedFight);
    anchors.measure();
    chainNonceRef.current += 1;

    if (syncedFight.traitShiftBanner) {
      setTraitShiftNotice(syncedFight.traitShiftBanner);
      const clearBanner = setTimeout(() => setTraitShiftNotice(null), 3200);
      chainTimersRef.current.push(clearBanner);
    }

    const steps = res.steps;
    if (steps.length === 0) {
      setDisplayHp(syncedFight.foeHp);
      return;
    }

    const finalizeChain = () => {
      clearChainTimers();
      settleActionRef.current = null;
      setChainIdx(steps.length - 1);
      setChainPlaying(false);
      setDisplayHp(syncedFight.foeHp);
      setRunningDamage(res.totalDamage);
      setRunningCoins(res.totalCoins);
      if (effectiveFoeDefeated && !killCamRef.current) {
        // Player skipped midway or 1-step KO — fire finishing explosion + real slow-mo KillCam!
        const finalStep = steps[steps.length - 1];
        emitStepDopamine(finalStep, steps.length - 1, syncedFight.board.length, true, res.isRainbow);
        triggerLabKillCam(res);
      }
    };

    if (reducedMotion || steps.length === 1) {
      playCascadeStepAudio(steps[0], 0, steps.length, {
        streak: syncedFight.streak,
        isRainbow: res.isRainbow,
        fighter: res.run.fighter,
      });
      const shakeAmp = emitStepDopamine(steps[0], 0, syncedFight.board.length, effectiveFoeDefeated, res.isRainbow);
      if (shakeAmp > 0) triggerBoardShake(shakeAmp);
      setHitNonce(n => n + 1);
      setLastHitDmg(res.totalDamage);
      clearChainTimers();
      settleActionRef.current = null;
      setChainIdx(steps.length - 1);
      setChainPlaying(false);
      setDisplayHp(syncedFight.foeHp);
      setRunningDamage(res.totalDamage);
      setRunningCoins(res.totalCoins);
      if (effectiveFoeDefeated) {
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
      const isFinishingStep = effectiveFoeDefeated && idx === steps.length - 1;
      const t = setTimeout(() => {
        setChainIdx(idx);
        setRunningDamage(dmgAtStep);
        setRunningCoins(coinsAtStep);
        setDisplayHp(Math.max(isCoopMatch ? 1 : 0, hpBefore - dmgAtStep));
        playCascadeStepAudio(step, idx, steps.length, {
          streak: syncedFight.streak,
          isRainbow: res.isRainbow,
          fighter: res.run.fighter,
        });
        const shakeAmp = emitStepDopamine(step, idx, syncedFight.board.length, isFinishingStep, res.isRainbow);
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
    if (!run || !fight || fight.status !== 'playing' || fight.caged || defeatFreezeRef.current) return;
    const res = applyLabMistake(run, fight, { isCoop: coopRef.current?.isCoop });
    if (coopRef.current?.isCoop) {
      coopRef.current.reportHearts(res.run.hearts, res.run.maxHearts, 0);
    }
    if (res.shielded) {
      setRun(res.run);
      setFight(res.fight);
      try { band.cue('shield'); } catch { sfx('confirm'); }
      triggerHaptic('medium');
      setShieldNotice(true);
      const t = setTimeout(() => setShieldNotice(false), 1400);
      chainTimersRef.current.push(t);
    } else if (res.phoenixSaved) {
      setRun(res.run);
      setFight(res.fight);
      setDisplayHp(res.fight.foeHp);
      try { band.cue('blast', { popDelaysMs: [0], popSlots: [4] }); } catch { sfx('confirm'); }
      triggerHaptic('heavy');
      triggerBoardShake(7);
      showTransientCoopToast('Phoenix Feather restored 2 Hearts!');
    } else if (res.caged) {
      setRun(res.run);
      setFight(res.fight);
      try { band.cue('hurt'); } catch { sfx('hurt'); }
      triggerHaptic('error');
      triggerBoardShake(6);
    } else {
      try { band.cue('hurt'); } catch { sfx('hurt'); }
      triggerHaptic('error');
      triggerBoardShake(6);
      if (res.defeated) {
        triggerLabDefeatFreeze(
          { anchor: 'hearts', tag: 'NO HEARTS!', icon: 'lorc/broken-heart' },
          res.run,
          res.fight,
          'hearts'
        );
      } else {
        setRun(res.run);
        setFight(res.fight);
      }
    }
  }, [run, fight, showTransientCoopToast, triggerBoardShake, triggerLabDefeatFreeze]);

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
    if (coopRef.current?.isCoop) {
      sfx('confirm');
      coopRef.current.syncBuildState(run);
      coopRef.current.setShopReady(!coopRef.current.localReadyInShop);
      return;
    }
    commitLabFight('lab_next_floor');
    sfx('confirm');
    clearChainTimers();
    clearKillCamTimer();
    setBulletTime(false);
    setDefeatFreeze(null);
    cancelAnimation(victoryZoom);
    victoryZoom.value = 1;
    killCamRef.current = null;
    setKillCam(null);
    setDrawerTab(null);
    setManualEvoOpen(false);
    setDismissedFreeEvoFloor(null);
    const { run: nextRun, fight: nextFight } = startLabFloor(run, {
      forceHiddenChestSlot: devForceHiddenChestSlot,
    });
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
  }, [run, clearChainTimers, clearKillCamTimer, devForceHiddenChestSlot, victoryZoom]);

  const handleRetryFloor = useCallback(() => {
    if (!run || coopRef.current?.isCoop) return;
    const retried = retryLabFloor(run);
    if (!retried) return;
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
    setKillCam(null);
    setDrawerTab(null);
    setManualEvoOpen(false);
    setRun(retried.run);
    setFight(retried.fight);
    setDisplayHp(retried.fight.foeHp);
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
  }, [run, spotlight, clearChainTimers, clearKillCamTimer, victoryZoom]);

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

  const coopAlliesHudData: CoopAllyStatus[] = useMemo(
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

  const unevolvedShopWeapons = useMemo(
    () => (run ? run.weapons.filter(id => !run.evolvedWeapons.includes(id)) : []),
    [run]
  );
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
    if (!triggerSpotlightTour || phase !== 'fight' || fightStatus !== 'playing') return;
    if (chainPlaying || isKillCamActive || Boolean(defeatFreeze) || drawerTab !== null || spotlightActive || hasPendingTreasure) return;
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
    chainPlaying, isKillCamActive, defeatFreeze, drawerTab, spotlightActive, hasPendingTreasure,
    hiddenChestSlotIdx, pinataSlotIdx, markedSlotIdx, anchors, spotlightSpeaker, coop.isCoop,
  ]);

  // Trigger Shop, Dedicated Free Evo, and Defeat Retry spotlights once on first encounter!
  const runPhase = run?.phase ?? null;
  const runFloor = run?.floor ?? 0;
  const runFreeEvoTokens = run?.freeEvoTokens ?? 0;
  const runRetriesLeft = run?.retriesLeft ?? 0;
  const runFighter = run?.fighter ?? selectedFighter;

  useEffect(() => {
    if (!triggerSpotlightTour || !runPhase || spotlightActive || hasPendingTreasure) return;
    const seen = (id: string) => Boolean(seenSpotlightIds?.includes(id)) || SpotlightStorage.hasSeen(id);
    if (runPhase === 'shop' && showEvoWindow && runFreeEvoTokens > 0 && !seen('lab_evo_intro')) {
      const t = setTimeout(() => {
        triggerSpotlightTour('lab_evo_intro', { speaker: runFighter });
      }, 220);
      return () => clearTimeout(t);
    }
    if (runPhase === 'shop' && !showEvoWindow && !seen('lab_shop_intro')) {
      const t = setTimeout(() => {
        triggerSpotlightTour('lab_shop_intro', { speaker: runFighter });
      }, 260);
      return () => clearTimeout(t);
    }
    if (runPhase === 'defeat' && !coop.isCoop && runRetriesLeft > 0 && !seen('lab_floor_retry')) {
      const t = setTimeout(() => {
        triggerSpotlightTour('lab_floor_retry', { speaker: runFighter });
      }, 240);
      return () => clearTimeout(t);
    }
  }, [
    triggerSpotlightTour, seenSpotlightIds, runPhase, runFloor, runFreeEvoTokens,
    runRetriesLeft, runFighter, showEvoWindow, spotlightActive, hasPendingTreasure, coop.isCoop,
  ]);

  const containerStyle = [
    st.root,
    { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
  ];

  // ── 1. Summit Peak 1:1 Character Select + Solo / 2–8P Co-Op Lobby ──────────
  if (!run || run.phase === 'setup') {
    const starterWeapons = selectedPassive.starterWeapons
      .map(wid => LAB_WEAPON_MAP.get(wid))
      .filter((w): w is NonNullable<typeof w> => Boolean(w));

    const renderFighterGridAndLoadout = () => (
      <>
        {/* Compact 5×3 Character Grid — All 15 Heroes Visible At Once! */}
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
                  if (coop.isCoop) coop.selectFighter(fp.fighter);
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

        {/* Selected Hero Loadout Card (Passive + 2 Starter Weapons + Scope Badges!) */}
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

          <View style={st.starterWeaponsBlock}>
            <Text style={st.starterWeaponsLabel}>STARTER WEAPONS ({starterWeapons.length})</Text>
            {starterWeapons.map(w => (
              <View key={w.id} style={st.starterWeaponRow} testID={`lab-starter-weapon-${w.id}`}>
                <View style={[st.starterWeaponIcon, { borderColor: `${w.accent}77` }]}>
                  <WeaponArtIcon weaponId={LAB_VOICE_MAP[w.id] ?? w.id} fallbackIcon={w.icon} size={22} color={w.accent} />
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
      </>
    );

    return (
      <View style={containerStyle} testID="lab-setup-screen">
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <ScrollView contentContainerStyle={st.setupContent} showsVerticalScrollIndicator={false}>
          <View style={st.setupHeaderRow}>
            <TactilePressable
              onPress={() => {
                if (coop.isCoop) coop.leaveRoom();
                handleExitToMenu();
              }}
              style={st.backBtn}
              testID="lab-back-menu"
            >
              <Icon name="lorc/return-arrow" size={14} color={INK} noShadow />
              <Text style={st.backBtnText}>Main Menu</Text>
            </TactilePressable>
            {setupMode === 'solo' && (
              <TactilePressable
                onPress={handleSurpriseFighter}
                style={st.surpriseBtn}
                testID="lab-surprise-fighter"
              >
                <Icon name="delapouite/rolling-dices" size={14} color="#FFFDF7" noShadow />
                <Text style={st.surpriseBtnText}>RANDOM HERO</Text>
              </TactilePressable>
            )}
          </View>

          <View style={st.setupTitleBlock}>
            <Text style={st.setupTitle}>SUMMIT PEAK</Text>
            <Text style={st.setupSub}>
              Pick a hero — each starts with 1 passive &amp; 2 signature weapons. Stack synergies, 2× Crits &amp; converters in the Shop!
            </Text>
          </View>

          {/* Solo | 2–8P Co-Op Mode Switcher */}
          <View style={st.modeTabsRow} testID="lab-mode-tabs">
            <TactilePressable
              testID="lab-mode-solo"
              onPress={() => {
                sfx('click');
                if (coop.isCoop) coop.leaveRoom();
                setSetupMode('solo');
              }}
              style={[st.modeTabBtn, setupMode === 'solo' && st.modeTabBtnActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: setupMode === 'solo' }}
            >
              <Icon name="lorc/crossed-swords" size={14} color={setupMode === 'solo' ? '#FFFDF7' : INK} noShadow />
              <Text style={[st.modeTabText, setupMode === 'solo' && st.modeTabTextActive]} numberOfLines={1}>
                Solo Climb
              </Text>
            </TactilePressable>
            <TactilePressable
              testID="lab-mode-coop"
              onPress={() => {
                sfx('click');
                setSetupMode('coop');
              }}
              style={[st.modeTabBtn, setupMode === 'coop' && st.modeTabBtnActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: setupMode === 'coop' }}
            >
              <Icon name="lorc/linked-rings" size={14} color={setupMode === 'coop' ? '#FFFDF7' : INK} noShadow />
              <Text style={[st.modeTabText, setupMode === 'coop' && st.modeTabTextActive]} numberOfLines={1}>
                2–8P Co-Op
              </Text>
            </TactilePressable>
          </View>

          {setupMode === 'coop' ? (
            <SpireCoopLobby
              mode="lab"
              hideAscension
              title="Summit Peak Party"
              subtitle="Shared floor HP & clock, 2×–8× party scaling, live ally volleys & synced Shop ready-up!"
              rulesSummary={LAB_COOP_RULES}
              startButtonLabel="START PEAK CLIMB"
              roomCode={coop.roomCode}
              connectionState={coop.connectionState}
              errorMessage={coop.errorMessage}
              isHost={coop.isHost}
              localPlayer={coop.localPlayer}
              allyPlayer={coop.allyPlayer}
              allyPlayers={coop.allyPlayers}
              selectedFighter={selectedFighter}
              initialCoopCode={initialCoopCode}
              coopServer={initialCoopServer}
              canStartClimb={coop.canStartClimb}
              startingClimb={coop.startingClimb}
              onSelectFighter={f => {
                setSelectedFighter(f);
                coop.selectFighter(f);
              }}
              onCreateRoom={() => { void coop.createRoom(); }}
              onJoinRoom={coop.joinRoom}
              onLeaveRoom={coop.leaveRoom}
              onKickPlayer={coop.kickPlayer}
              onClearError={coop.clearError}
              onToggleReady={coop.toggleReady}
              onStartClimb={() => coop.startClimb()}
              renderFighterPicker={renderFighterGridAndLoadout}
            />
          ) : (
            <>
              {renderFighterGridAndLoadout()}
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
            </>
          )}
        </ScrollView>
      </View>
    );
  }

  // ── 2. Summit Peak Dedicated Free Evolution Window OR Visual-First Shop ───
  if (run.phase === 'shop') {
    if (showEvoWindow) {
      return (
        <View style={containerStyle}>
          <PaperTextureLayer tone="cream" opacity={0.42} />
          <LabEvoModal
            run={run}
            onEvolveWeapon={wid => {
              try { band.cue('levelUp'); } catch { sfx('levelup'); }
              setRun(prev => {
                if (!prev) return prev;
                const next = evolveLabWeapon(prev, wid);
                if (coop.isCoop && next.maxHearts !== prev.maxHearts) {
                  coop.reportHearts(next.hearts, next.maxHearts, 0);
                }
                return next;
              });
              setManualEvoOpen(false);
            }}
            onDismiss={() => {
              sfx('click');
              setManualEvoOpen(false);
              if (run.freeEvoTokens > 0) setDismissedFreeEvoFloor(run.floor);
            }}
          />
        </View>
      );
    }

    const shopReadyLabel = coop.isCoop
      ? coop.localReadyInShop
        ? `WAITING FOR PARTY (${coop.readyCountInShop}/${coop.partySize})…`
        : `READY FOR FLOOR ${run.floor} (${coop.readyCountInShop}/${coop.partySize})`
      : undefined;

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
            setRun(prev => {
              if (!prev) return prev;
              const next = buyLabShopOffer(prev, idx);
              if (coop.isCoop && next.maxHearts !== prev.maxHearts) {
                coop.reportHearts(next.hearts, next.maxHearts, 0);
              }
              return next;
            });
          }}
          onToggleLock={idx => {
            sfx('click');
            setRun(prev => (prev ? toggleLabShopLock(prev, idx) : prev));
          }}
          onReroll={() => {
            try { band.cue('reelSpin'); } catch { sfx('click'); }
            setRun(prev => (prev ? rerollLabShop(prev) : prev));
          }}
          onOpenEvoModal={() => {
            sfx('click');
            setManualEvoOpen(true);
          }}
          onHeal={() => {
            sfx('heart');
            setRun(prev => {
              if (!prev) return prev;
              const next = healLabRun(prev);
              if (coop.isCoop) coop.reportHearts(next.hearts, next.maxHearts, 0);
              return next;
            });
          }}
          onReorderWeapon={(fromIdx, toIdx) => {
            sfx('click');
            setRun(prev => (prev ? reorderLabWeapon(prev, fromIdx, toIdx) : prev));
          }}
          onOpenBuild={() => handleOpenDrawer('build')}
          onOpenBreakdown={() => handleOpenDrawer('breakdown')}
          onNextFloor={handleStartNextFloor}
          onExit={() => {
            if (coop.isCoop) coop.leaveRoom();
            handleExitToMenu();
          }}
          isCoop={coop.isCoop}
          coopBanner={
            coop.isCoop && coop.roomCode ? (
              <SpireCoopBanner
                roomCode={coop.roomCode}
                connectionState={coop.connectionState}
                ally={coop.allyPlayer}
                allies={coop.allyPlayers}
                phaseReadyByPlayer={coop.snapshot?.phaseReady}
                notice={coopToast ?? coop.bannerToast}
                errorMessage={coop.errorMessage}
                canContinueWithoutOffline={coop.canForceAdvanceShop}
                onContinueWithoutOffline={() => coop.setShopReady(true, true)}
                isHost={coop.isHost}
                onLeaveRoom={() => { coop.leaveRoom(); handleExitToMenu(); }}
                onKickPlayer={coop.kickPlayer}
              />
            ) : undefined
          }
          coopComparisonCard={
            coop.isCoop && coop.lastFloorComparison ? (
              <CoopDamageComparisonCard
                comparison={coop.lastFloorComparison}
                title={`FLOOR ${run.lastFloorNumber ?? run.floor - 1} PARTY DAMAGE`}
                testID="lab-shop-coop-damage"
              />
            ) : undefined
          }
          coopNextFloorLabel={shopReadyLabel}
          coopNextFloorActive={coop.localReadyInShop}
          onSendShopGift={
            coop.isCoop && !shopGiftSent && run.coins >= 15
              ? () => {
                  if (coop.sendShopGift(15)) {
                    sfx('coin');
                    setShopGiftSent(true);
                    setRun(prev => (prev ? { ...prev, coins: Math.max(0, prev.coins - 15) } : prev));
                    showTransientCoopToast('Sent +15¢ to your ally!');
                  }
                }
              : undefined
          }
          shopGiftSent={shopGiftSent}
        />
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={null}
          onReorderWeapon={(fromIdx, toIdx) => {
            sfx('click');
            setRun(prev => (prev ? reorderLabWeapon(prev, fromIdx, toIdx) : prev));
          }}
          onClose={() => setDrawerTab(null)}
        />
        {showTreasureModal && pendingTreasure && (
          <LabTreasureChestModal
            chest={pendingTreasure}
            onClaimChoice={handleClaimTreasureChoice}
            onSkipForCoins={handleSkipTreasureChest}
          />
        )}
      </View>
    );
  }

  // ── 3. Victory / Defeat Recap (Consolidated with BattleDamageStory!) ──────
  if (run.phase === 'victory' || run.phase === 'defeat') {
    const won = run.phase === 'victory';
    return (
      <View style={containerStyle} testID={`lab-${run.phase}-screen`}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <ScrollView contentContainerStyle={st.endContent} showsVerticalScrollIndicator={false}>
          <View style={[st.endCard, PAPER_SHADOW.md]}>
            <FighterAvatar character={run.fighter} size={64} mood={won ? 'victory' : 'defeat'} lightweight paperCutout />
            <Text style={st.endTitle}>{won ? 'SUMMIT PEAK CONQUERED!' : 'CLIMB ENDED'}</Text>
            <Text style={st.endSub}>
              {won
                ? `${run.fighter} conquered all ${LAB_FINAL_FLOOR} floors of Summit Peak!`
                : `${run.fighter} reached Floor ${run.floor} · ${run.stats.floorsCleared} floors cleared.`}
            </Text>
            <View style={st.endStatsGrid}>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalDamage}</Text><Text style={st.endStatLbl}>Total DMG</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.biggestChainDamage}</Text><Text style={st.endStatLbl}>Best Chain</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalCrits ?? 0}</Text><Text style={st.endStatLbl}>Crits (2×+)</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalBlasts + run.stats.totalLasers + run.stats.totalRicochets}</Text><Text style={st.endStatLbl}>Procs</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalHeals ?? 0}</Text><Text style={st.endStatLbl}>Heals ♥</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.relics.length}</Text><Text style={st.endStatLbl}>Relics</Text></View>
            </View>

            {/* Consolidated Adventure-Grade Climb Damage Graph! */}
            {climbDamageStory && climbDamageStory.totalDamage > 0 && (
              <View style={st.endStoryWrap}>
                <BattleDamageStory
                  story={climbDamageStory}
                  title="CLIMB DAMAGE REPORT"
                  defaultExpanded
                  slotBonus={run.slotPower}
                  resolveSourceCopy={src => describeLabDamageSource(src.id, run)}
                  muted
                  testID="lab-climb-damage-story"
                />
              </View>
            )}

            {/* Co-Op Party Damage Comparison */}
            {coop.isCoop && coop.climbComparison && (
              <View style={st.endStoryWrap}>
                <CoopDamageComparisonCard
                  comparison={coop.climbComparison}
                  title="PARTY CLIMB DAMAGE"
                  testID="lab-end-coop-damage"
                />
              </View>
            )}

            {/* PostHog Fun Rating Prompt on Victory / Defeat */}
            <View style={st.endFunWrap}>
              <RoundFunPrompt
                title="How fun was this Summit Peak run?"
                rating={funRating}
                tags={funTags}
                onChange={handleRateFight}
                testIDPrefix="lab-fun"
              />
            </View>

            <View style={st.endButtons}>
              {!won && !coop.isCoop && (run.retriesLeft ?? 0) > 0 && (
                <SpotlightTarget id="lab:retry-floor">
                  <TactilePressable
                    testID="lab-retry-floor"
                    onPress={handleRetryFloor}
                    style={[st.retryFloorBtn, PAPER_SHADOW.md]}
                    accessibilityRole="button"
                    accessibilityLabel={`Retry Floor ${run.floor} (${run.retriesLeft} retries left)`}
                  >
                    <Icon name="lorc/return-arrow" size={16} color="#FFFDF7" noShadow />
                    <Text style={st.retryFloorBtnText}>
                      RETRY FLOOR {run.floor} ({run.retriesLeft} LEFT)
                    </Text>
                  </TactilePressable>
                </SpotlightTarget>
              )}
              {!won && !coop.isCoop && (run.retriesLeft ?? 0) <= 0 && (
                <View style={st.noRetriesPill} testID="lab-no-retries">
                  <Text style={st.noRetriesText}>0 Floor Retries Remaining</Text>
                </View>
              )}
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
                    <Text style={st.endReceiptBtnText} numberOfLines={1}>Damage Graph</Text>
                  </TactilePressable>
                )}
              </View>
              {won && (!coop.isCoop || coop.isHost) && (
                <TactilePressable
                  testID="lab-continue-endless"
                  onPress={() => {
                    commitLabFight('lab_endless');
                    sfx('confirm');
                    if (coop.isCoop) {
                      coop.startEndlessShop(run.floor + 1);
                    }
                    setRun(prev => (prev ? continueLabEndless(prev) : prev));
                  }}
                  style={[st.primaryBtn, { backgroundColor: '#7C3AED', borderColor: '#4C1D95' }]}
                >
                  <Text style={st.primaryBtnText}>CONTINUE TO ENDLESS (FLOOR 7+)</Text>
                </TactilePressable>
              )}
              {coop.isCoop && coop.isHost && (
                <TactilePressable
                  testID="lab-coop-rematch"
                  onPress={() => {
                    commitLabFight('lab_coop_rematch');
                    sfx('confirm');
                    coop.returnToLobby();
                  }}
                  style={st.primaryBtn}
                >
                  <Text style={st.primaryBtnText}>BACK TO PARTY LOBBY (REMATCH)</Text>
                </TactilePressable>
              )}
              {coop.isCoop && !coop.isHost && (
                <Text style={st.endSub}>
                  {won
                    ? 'Waiting for Host to continue to Endless (Floor 7+) or return to Party Lobby…'
                    : 'Waiting for Host to start a Rematch in Party Lobby…'}
                </Text>
              )}
              <TactilePressable
                testID="lab-play-again"
                onPress={() => {
                  commitLabFight('lab_play_again');
                  if (coop.isCoop) coop.leaveRoom();
                  launchedFightIdRef.current = null;
                  setRun(null);
                  setFight(null);
                }}
                style={coop.isCoop ? st.secondaryBtn : st.primaryBtn}
              >
                <Text style={coop.isCoop ? st.secondaryBtnText : st.primaryBtnText}>
                  {coop.isCoop ? 'Leave Party & Pick Another Hero' : 'PICK ANOTHER HERO'}
                </Text>
              </TactilePressable>
              <TactilePressable
                testID="lab-end-menu"
                onPress={() => {
                  if (coop.isCoop) coop.leaveRoom();
                  handleExitToMenu();
                }}
                style={st.secondaryBtn}
              >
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
          onReorderWeapon={(fromIdx, toIdx) => {
            sfx('click');
            setRun(prev => (prev ? reorderLabWeapon(prev, fromIdx, toIdx) : prev));
          }}
          onClose={() => setDrawerTab(null)}
        />
        {showTreasureModal && pendingTreasure && (
          <LabTreasureChestModal
            chest={pendingTreasure}
            onClaimChoice={handleClaimTreasureChoice}
            onSkipForCoins={handleSkipTreasureChest}
          />
        )}
      </View>
    );
  }

  // ── 4. Live Battle Screen (Full-Screen Adventure-Style Responsive Board!) ─
  if (!fight || !liveStats) return null;

  const secsLeft = Math.ceil(fight.timeLeftMs / 1000);
  const clockColor = secsLeft <= 15 ? '#DC2626' : INK;
  const fighterPassive = getLabFighterPassive(run.fighter);
  const fighterFiring = livePlayingStep?.sourceRef === `fighter:${run.fighter}`;
  const stageBiomeId = resolveStageBiomeId(fight.enemy.biome);
  const stageBiome = getBiome(stageBiomeId);

  const viewW = stageSize.w > 0 ? stageSize.w : windowW;
  const viewH = stageSize.h > 0 ? stageSize.h : windowH;
  const isWide = viewW >= 760 && viewW > viewH;
  const isShortPhone = !isWide && viewH > 0 && viewH <= 700;
  const hudPanelW = isWide
    ? viewW < 980
      ? Math.min(340, Math.max(280, Math.round(viewW * 0.36)))
      : Math.min(390, Math.max(340, Math.round(viewW * 0.31)))
    : undefined;
  const boardRows = Math.max(1, Math.ceil(fight.board.length / LAB_GRID_COLS));
  const boardMaxWidth = isWide
    ? Math.min(boardRows <= 2 ? 560 : 740, Math.max(460, Math.round((viewH - 20) * (boardRows <= 2 ? 0.86 : 0.94))))
    : undefined;

  const hudChromeContent = (
    <>
      {/* Top HUD Bar */}
      <View style={st.topHud}>
        <TactilePressable
          onPress={() => {
            if (coop.isCoop) coop.leaveRoom();
            handleExitToMenu();
          }}
          style={st.hudBackBtn}
          testID="lab-fight-exit"
        >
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
          <View style={st.hudHeartPill} ref={anchors.ref('hearts')} collapsable={false}>
            <Icon name="lorc/shining-heart" size={12} color="#DC2626" noShadow />
            <Text style={st.hudHeartText}>{run.hearts}</Text>
          </View>
          <View style={st.hudCoinPill} ref={anchors.ref('coins')} collapsable={false} testID="lab-hud-coins">
            <Icon name="lorc/crown-coin" size={12} color="#A16207" noShadow />
            <Text style={st.hudCoinText}>{run.coins}¢</Text>
          </View>
          <View style={st.hudTimePill} ref={anchors.ref('clock')} collapsable={false}>
            <Text style={[st.hudTimeText, { color: clockColor }]}>{secsLeft}s</Text>
          </View>
          <TactilePressable
            testID="lab-hint-btn"
            onPress={handleUseHint}
            disabled={run.hints <= 0 || Boolean(fight.caged)}
            style={[st.hudHintBtn, (run.hints <= 0 || fight.caged) && { opacity: 0.4 }]}
          >
            <Icon name="lorc/sheikah-eye" size={12} color="#0284C7" noShadow />
            <Text style={st.hudHintText}>{run.hints}</Text>
          </TactilePressable>
        </View>
      </View>

      {coop.isCoop && coop.roomCode && (
        <SpireCoopBanner
          roomCode={coop.roomCode}
          connectionState={coop.connectionState}
          ally={coop.allyPlayer}
          allies={coop.allyPlayers}
          notice={coopToast ?? coop.bannerToast}
          errorMessage={coop.errorMessage}
          isHost={coop.isHost}
          onLeaveRoom={() => { coop.leaveRoom(); handleExitToMenu(); }}
          onKickPlayer={coop.kickPlayer}
        />
      )}

      {/* Adventure-Grade Biome Battle Stage (Real NB3 Backdrop + Shared HpBar + Co-Op Allies!) */}
      <View style={[st.stageBar, isShortPhone && st.stageBarCompact, PAPER_SHADOW.sm]}>
        <StageBackdrop
          biomeId={stageBiome.id}
          skyColor={stageBiome.colors.sky}
          groundColor={stageBiome.colors.ground}
          inkColor={stageBiome.colors.ink}
          compact
          hideBottomLip
          isLive={fight.status === 'playing' && appActive}
        />

        <View style={st.stageHeroesSide}>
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
              style={[st.avatarWrap, isShortPhone && st.avatarWrapCompact]}
              accessibilityRole="button"
              accessibilityLabel={`Inspect ${run.fighter} passive`}
            >
              <FighterAvatar
                character={run.fighter}
                size={isShortPhone ? 46 : 54}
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

          {coop.isCoop && coop.allyPlayer && (
            <CoopAllyHud
              allyFighter={coop.allyPlayer.fighter}
              allyName={coop.allyPlayer.name}
              allyHearts={coop.allyPlayer.hearts}
              allyMaxHearts={coop.allyPlayer.maxHearts}
              allyCaged={Boolean(coop.allyPlayer.caged)}
              allyConnected={coop.allyPlayer.connected}
              allyCombo={coop.allyPlayer.combo}
              allyWardrobe={toWireWardrobe(coop.allyPlayer.wardrobe)}
              allies={coopAlliesHudData}
              heroSize={40}
              biomeId={stageBiome.id}
              compact
              ended={fight.status !== 'playing'}
              giftCharge={coop.giftCharge}
              giftChargeMax={coop.giftChargeMax}
              onSendGift={(gift, targetId) => {
                if (coop.sendCombatGift(gift, targetId)) {
                  sfx('confirm');
                  showTransientCoopToast('Sent combat gift to ally!');
                }
              }}
              giftsDisabled={Boolean(fight.caged)}
            />
          )}
        </View>

        <View style={st.hpColumn}>
          <View style={st.hpTitleRow}>
            <Text style={st.enemyNameText} numberOfLines={1}>{fight.enemy.name}</Text>
          </View>
          <View testID="lab-enemy-hp">
            <HpBar
              hp={displayHp}
              max={fight.foeMaxHp}
              isBoss={fight.enemy.isBoss}
              reduced={Boolean(reducedMotion)}
            />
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

        <View style={[st.avatarWrap, isShortPhone && st.avatarWrapCompact]} ref={anchors.ref('foe')} collapsable={false}>
          <EnemyAvatar
            enemy={fight.enemy.enemy}
            size={isShortPhone ? 48 : 58}
            hp={displayHp}
            maxHp={fight.foeMaxHp}
            hitReactionNonce={hitNonce}
            lastHitDamage={lastHitDmg}
            lightweight
            paperCutout
            showStandeeBase
          />
        </View>

        <StageAtmosphereOverlay
          biomeId={stageBiome.id}
          compact
          isLive={fight.status === 'playing' && appActive}
        />
      </View>

      {/* Progressive Live Stat Strip — single horizontal row on portrait so board fills screen! */}
      {isWide ? (
        <View style={st.liveStatsRow} testID="lab-live-stats">
          {visibleLiveAttrs.map(attr => {
            const isLit = livePlayingStep?.highlightAttr === attr.id;
            const valueStr = formatLabStatValue(attr.id, liveStats, fight, true);
            const isOverflow = isLabStatOverflow(attr.id, liveStats);
            const tempBonus =
              attr.id === 'blast' ? liveStats.tempBlastBonusPct
                : attr.id === 'fire' ? liveStats.tempFireBonusPct
                  : attr.id === 'laser' ? liveStats.tempLaserBonusPct
                    : attr.id === 'ricochet' ? liveStats.tempRicochetBonusPct
                      : attr.id === 'echo' ? liveStats.tempEchoBonusPct
                        : attr.id === 'crit' ? liveStats.tempCritBonusPct : 0;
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
                <Icon name={attr.icon} size={12} color={isLit ? '#FFFFFF' : attr.color} noShadow />
                <Text style={[st.liveAttrShort, { color: isLit ? '#FFFFFF' : attr.color }]}>{attr.short}</Text>
                <Text style={[st.liveAttrVal, { color: isLit ? '#FFFFFF' : INK }]}>{valueStr}</Text>
                {tempBonus > 0 && !isLit && <Text style={st.liveAttrWaveAdd}>+{tempBonus}w</Text>}
              </View>
            );
          })}
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.liveStatsScroll}
          style={st.liveStatsScrollWrap}
          testID="lab-live-stats"
        >
          {visibleLiveAttrs.map(attr => {
            const isLit = livePlayingStep?.highlightAttr === attr.id;
            const valueStr = formatLabStatValue(attr.id, liveStats, fight, true);
            const isOverflow = isLabStatOverflow(attr.id, liveStats);
            const tempBonus =
              attr.id === 'blast' ? liveStats.tempBlastBonusPct
                : attr.id === 'fire' ? liveStats.tempFireBonusPct
                  : attr.id === 'laser' ? liveStats.tempLaserBonusPct
                    : attr.id === 'ricochet' ? liveStats.tempRicochetBonusPct
                      : attr.id === 'echo' ? liveStats.tempEchoBonusPct
                        : attr.id === 'crit' ? liveStats.tempCritBonusPct : 0;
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
                <Icon name={attr.icon} size={11.5} color={isLit ? '#FFFFFF' : attr.color} noShadow />
                <Text style={[st.liveAttrShort, { color: isLit ? '#FFFFFF' : attr.color }]}>{attr.short}</Text>
                <Text style={[st.liveAttrVal, { color: isLit ? '#FFFFFF' : INK }]}>{valueStr}</Text>
                {tempBonus > 0 && !isLit && <Text style={st.liveAttrWaveAdd}>+{tempBonus}w</Text>}
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Weapon Belt + Converter Relic Rail + Full "My Build" Drawer Button */}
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
          <GearRailChip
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
                <GearRailChip
                  testID={`lab-belt-weapon-${wid}`}
                  icon={w.icon}
                  weaponArtId={LAB_VOICE_MAP[wid] ?? wid}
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
                <GearRailChip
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
        </TactilePressable>
      )}

      {/* Step-by-Step Causal Chain Ticker (Tap Total for Weapon Damage Graph & Match Receipt!) */}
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
    </>
  );

  return (
    <AnchorsProvider value={anchors}>
      <View
        style={containerStyle}
        ref={setFightRootRef}
        onLayout={handleStageLayout}
        collapsable={false}
        testID="lab-fight-screen"
      >
        <PaperTextureLayer tone="cream" opacity={0.42} />

        <Animated.View style={[st.stageZoomWrap, isWide && st.stageZoomWrapWide, stageZoomStyle]}>
          {isWide ? (
            <ScrollView
              style={[st.hudWideCol, hudPanelW ? { width: hudPanelW } : null]}
              contentContainerStyle={st.hudWideContent}
              showsVerticalScrollIndicator={false}
              onScrollEndDrag={() => anchors.measure()}
              onMomentumScrollEnd={() => anchors.measure()}
            >
              {hudChromeContent}
            </ScrollView>
          ) : (
            <View style={st.hudPortraitCol}>
              {hudChromeContent}
            </View>
          )}

          {/* Full-Screen Responsive Adventure-Style Board Container (flex: 1 fills remaining screen!) */}
          <View style={[st.boardWrap, isWide && st.boardWrapWide]} testID="lab-board-wrap">
            <Animated.View
              ref={anchors.ref('board')}
              collapsable={false}
              onLayout={anchors.measure}
              style={[st.boardInner, boardMaxWidth ? { maxWidth: boardMaxWidth } : null, boardShakeStyle]}
              onTouchStart={chainPlaying ? settleChainImmediately : undefined}
            >
              <LabHiddenChestUnderlay
                boardLength={fight.board.length}
                columns={LAB_GRID_COLS}
                hiddenChestSlot={fight.hiddenChestSlot}
              />
              <GameBoard
                cards={fight.board}
                onMatch={handleMatch}
                onInvalidSelection={handleInvalidSelection}
                onMatchStart={settleChainImmediately}
                playerStats={BASE_BOARD_STATS}
                weapons={EMPTY_WEAPONS}
                isPlayerTurn={fight.status === 'playing' && !fight.caged && !spotlightFrozen && !hasPendingTreasure}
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
                hiddenChestSlot={fight.hiddenChestSlot}
              />
              {coop.isCoop && (
                <CoopCageOverlay
                  visible={Boolean(fight.caged)}
                  allyName={coop.allyPlayers.length > 1 ? 'your allies' : (coop.allyPlayer?.name ?? 'your ally')}
                  onCheer={msg => coop.sendEmote('cheer', msg)}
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

        {/* Real Main-Game Slow-Motion KO Finisher (`KillCamOverlay` + `setBulletTime`!) */}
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

        {/* "My Summit Build" + Consolidated Weapon Damage Graph & Match Breakdown Receipt Drawer */}
        <LabBuildDrawer
          visible={drawerTab !== null}
          initialTab={drawerTab ?? 'build'}
          run={run}
          fight={fight}
          onReorderWeapon={(fromIdx, toIdx) => {
            sfx('click');
            setRun(prev => (prev ? reorderLabWeapon(prev, fromIdx, toIdx) : prev));
          }}
          onClose={() => setDrawerTab(null)}
        />

        {/* Mid-Fight Hidden Treasure Chest Reveal & Pick-1-of-3 Free Item Draft Modal */}
        {showTreasureModal && pendingTreasure && (
          <LabTreasureChestModal
            chest={pendingTreasure}
            onClaimChoice={handleClaimTreasureChoice}
            onSkipForCoins={handleSkipTreasureChest}
          />
        )}

        {/* Dev-only deterministic trigger for motion-loop capture (`/dev/lab?view=chest-trigger`) */}
        {devChestTrigger && !pendingTreasure && (
          <TactilePressable
            testID="lab-dev-open-chest"
            onPress={handleDevTriggerChest}
            style={{ position: 'absolute', bottom: 4, right: 4, width: 12, height: 12, opacity: 0.01, zIndex: 99 }}
            accessibilityRole="button"
            accessibilityLabel="Dev trigger hidden chest"
          >
            <View />
          </TactilePressable>
        )}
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
  modeTabsRow: { flexDirection: 'row', gap: 8 },
  modeTabBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#FFFDF7', borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingVertical: 8, paddingHorizontal: 10,
  },
  modeTabBtnActive: { backgroundColor: '#0F766E', borderColor: '#134E4A' },
  modeTabText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: INK },
  modeTabTextActive: { color: '#FFFDF7' },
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
  stageZoomWrap: { flex: 1, minHeight: 0 },
  stageZoomWrapWide: { flexDirection: 'row' },
  hudPortraitCol: { paddingHorizontal: 8, paddingTop: 4, gap: 4, flexShrink: 0, width: '100%' },
  hudWideCol: { flexGrow: 0, flexShrink: 0, borderRightWidth: 1.5, borderRightColor: PAPER.kraftRim },
  hudWideContent: { padding: 10, gap: 7 },
  boardWrap: { flex: 1, minWidth: 0, minHeight: 0, paddingHorizontal: 4, paddingTop: 4, paddingBottom: 4, alignItems: 'center' },
  boardWrapWide: { padding: 12, justifyContent: 'center' },
  boardInner: { flex: 1, width: '100%', minHeight: 0, position: 'relative' },
  stageBarCompact: { paddingVertical: 3 },
  avatarWrapCompact: { width: 48, height: 48 },
  liveStatsScrollWrap: { flexGrow: 0, flexShrink: 0 },
  liveStatsScroll: { flexDirection: 'row', alignItems: 'center', gap: 4.5, paddingVertical: 1 },
  retryFloorBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
    backgroundColor: '#D97706', borderRadius: 13, borderWidth: 2, borderBottomWidth: 4, borderColor: '#92400E',
    paddingVertical: 13, paddingHorizontal: 14,
  },
  retryFloorBtnText: { fontFamily: DISPLAY_FONT, fontSize: 14.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.6 },
  noRetriesPill: {
    backgroundColor: '#F1F5F9', borderRadius: 9, borderWidth: 1.2, borderColor: '#CBD5E1',
    paddingVertical: 6, alignItems: 'center',
  },
  noRetriesText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '800', color: '#64748B' },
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
    position: 'relative', overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFDF7', borderRadius: 13, borderWidth: 1.8, borderBottomWidth: 3.5, borderColor: PAPER.kraftDark,
    paddingHorizontal: 8, paddingVertical: 6,
  },
  stageHeroesSide: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, zIndex: 2 },
  avatarWrap: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', position: 'relative', zIndex: 2 },
  fighterStageBadge: {
    position: 'absolute', bottom: -4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6, zIndex: 15,
  },
  hpColumn: { flex: 1, gap: 4, zIndex: 2 },
  hpTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  enemyNameText: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK, flexShrink: 1, backgroundColor: 'rgba(255,253,247,0.82)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
  hpNumbersText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#991B1B', fontVariant: ['tabular-nums'], backgroundColor: 'rgba(255,253,247,0.85)', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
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
  gearRailRow: { minHeight: 46, flexDirection: 'row', alignItems: 'flex-end', gap: 5 },
  buildDrawerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#0F766E', borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#134E4A',
    paddingHorizontal: 8, height: 34, flexShrink: 0,
  },
  buildDrawerBtnText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: '#FFFDF7' },
  gearRailScroll: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 14, paddingHorizontal: 4 },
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
  endStoryWrap: { width: '100%', marginVertical: 4 },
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
