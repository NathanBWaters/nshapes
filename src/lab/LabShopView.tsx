/**
 * Summit Peak 15-Second Unified Mobile Shop (`src/lab/LabShopView.tsx` — Master Plan v3 §6.5).
 *
 * Designed for crisp <= 20s visits on 375px mobile:
 *  - Top bar: back, climb dots, hearts, unified coin purse (+ transient wave pay delta), and compact `🃏` Deck pill (Stage 2+).
 *  - Next foe preview: traits (`LabTraitChips`), 1-line Enemy Rule Stamp (`enemy.ability.ruleStamp`), and calm Peak Boss Medallion.
 *  - 4 main offers via canonical `LabItemCard` (with Orange Tabby `"Buy 1 ♥"` blood shop chip & inline `"⇄ Buy & Fuse"` chip!).
 *  - 1 slim `88px` Craft & Dare Strip (hidden on Shop 1 / Stage 1; Dare hidden until Stage 3 & 0 Trap Dares on Standard!).
 *  - Tools row: Lock, escalating Roll (`5→10→15→25→40→60→90¢` + Raccoon free rolls), Heal, and Free/Mastered Evolve ONLY (0 paid 32¢ button!).
 *  - Inline weapon belt (`3` Panda / `6` default / `9` Raccoon) with `⇄ Fuse` Union preview!
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { CraftIcon } from '@/components/papercraft';
import { FighterAvatar } from '@/components/fighters';
import { RollingNumber } from '@/components/RollingNumber';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { DockButton, GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { AnimatedDisclosure, INK, TactilePressable } from '@/components/ui';
import { RotatingCaret } from '@/components/hudShared';
import { band, sfx } from '@/audio';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SpotlightTarget } from '@/spotlight';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING, exitMs } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getAvailableCrimsonDares } from './bigBrainEngine';
import { getLabFighterPassive, LAB_CRIMSON_DARES, LAB_RARITIES } from './catalog';
import {
  DECK_INITIAL_SIZE,
  ECHO_WELL_STAMP_COST,
  getShopCraftCost,
  type ShopCraftAction,
} from './deckEngine';
import { labEnemyFor } from './difficulty';
import {
  applyLabBoardForgeSlot,
  computeLabLiveStats,
  getUnderstudyTargets,
  isLabWeaponMastered,
  LAB_HEAL_COST,
  LAB_SLOT_FORGE_COST,
  maxLabWeaponsFor,
  relicCount,
  targetLabBoardSize,
  understudyStatus,
  type LabRunRuntimeState,
} from './engine';
import { HERO } from './heroRules';
import { LabBoardForgeModal, type LabBoardForgeStamp } from './LabBoardForgeModal';
import { LabWordList, labWordsIn } from './LabBullets';
import { LabPeakBossMedallion } from './LabClimbTrail';
import { LabDeckDrawer } from './LabDeckDrawer';
import { LabGrowthStrip } from './LabGrowthStrip';
import {
  labCraftItemInfo,
  labDareItemInfo,
  LabItemArt,
  LabItemCard,
  labItemInfo,
  LabPriceTag,
  LabToolButton,
  LabTraitChips,
  labUnionItemInfo,
} from './LabItemCard';
import { LabPlace, LabSign, LabTag } from './LabPlace';
import { getSummitOnboardingStage, loadSummitProgress } from './progress';
import {
  canBuyAndFuse,
  canFuseWeaponSlots,
  getUnionPreview,
  normalizeWeaponSlots,
  type LabComposedUnion,
} from './unions';
import type { BoardSlotStamp, CrimsonDareDef, CrimsonDareId, LabRunState, LabWeaponSlot } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const WAVE_PAYOUT_SHOW_MS = 5000;
/** The last floor whose pay has been counted into the purse on screen. */
let countedPay = '';

const MAX_HEART_BLOCKED_IDS: ReadonlySet<string> = new Set(['titans-heart', 'immortal-bloom', 'high-tide']);

const formatCoinTotal = (n: number): string => `${Math.round(n)}`;

// ─── Rotating Shop Craft & Forge Catalog ─────────────────────────────────────

interface RotatingCraftSpec {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  goodText: string;
  badText?: string;
  rarity: 1 | 2 | 3 | 4;
  kind: 'craft' | 'forge';
  action?: ShopCraftAction;
  forgeStamp?: LabBoardForgeStamp;
}

const CRAFT_POOL: readonly RotatingCraftSpec[] = [
  {
    id: 'craft-remove-5',
    name: 'Trim 5 Cards',
    icon: 'delapouite/crusher',
    accent: '#475569',
    goodText: 'Remove 5 plain cards from your deck',
    rarity: 1,
    kind: 'craft',
    action: { kind: 'remove_5_trait' },
  },
  {
    id: 'craft-repaint-8',
    name: 'Repaint 8 Cards',
    icon: 'delapouite/paint-roller',
    accent: '#C026D3',
    goodText: 'Repaint 8 cards to match 1 color',
    rarity: 1,
    kind: 'craft',
    action: { kind: 'repaint_8_trait', trait: 'color' },
  },
  {
    id: 'craft-glass-6',
    name: 'Glass Coat ×6',
    icon: 'lorc/crystal-shine',
    accent: '#0284C7',
    goodText: 'Turn 6 cards Glass for ×2 damage',
    badText: '50% shatter chance on manual match',
    rarity: 2,
    kind: 'craft',
    action: { kind: 'glass_coat', count: 6 },
  },
  {
    id: 'craft-gold-4',
    name: 'Gold Dip ×4',
    icon: 'lorc/crown-coin',
    accent: '#A16207',
    goodText: 'Turn 4 cards Gold for 2× coins',
    rarity: 2,
    kind: 'craft',
    action: { kind: 'gold_dip', count: 4 },
  },
  {
    id: 'craft-sticky-7',
    name: 'Sticky Sap ×7',
    icon: 'lorc/flowers',
    accent: '#B45309',
    goodText: 'Make 7 cards Sticky for 2 matches',
    rarity: 2,
    kind: 'craft',
    action: { kind: 'sticky_coat', count: 7 },
  },
  {
    id: 'craft-steel-2',
    name: 'Steel Forge ×2',
    icon: 'lorc/anvil',
    accent: '#475569',
    goodText: 'Forge 2 Steel cards (+30% damage)',
    badText: 'Steel cards cannot be matched',
    rarity: 2,
    kind: 'craft',
    action: { kind: 'steel_forge', count: 2 },
  },
  {
    id: 'craft-wild-2',
    name: '2 Trait Wilds',
    icon: 'delapouite/card-joker',
    accent: '#6D28D9',
    goodText: 'Stamp 2 full-damage Trait Wilds',
    rarity: 3,
    kind: 'craft',
    action: { kind: 'wild_stamp', count: 2 },
  },
  {
    id: 'craft-oil-3',
    name: 'Oil Slick ×3',
    icon: 'delapouite/swamp',
    accent: '#92400E',
    goodText: 'Stamp 3 cards to ignite whole rows',
    rarity: 2,
    kind: 'craft',
    action: { kind: 'pop_off_stamp', stamp: 'oil_slick', count: 3 },
  },
  {
    id: 'craft-powder-3',
    name: 'Powder Seal ×3',
    icon: 'lorc/bright-explosion',
    accent: '#C2410C',
    goodText: 'Stamp 3 cards to blast 4 neighbors',
    rarity: 2,
    kind: 'craft',
    action: { kind: 'pop_off_stamp', stamp: 'powder_seal', count: 3 },
  },
  {
    id: 'craft-prism-3',
    name: 'Prism Stamp ×3',
    icon: 'delapouite/prism',
    accent: '#0369A1',
    goodText: 'Stamp 3 cards to Laser row and column',
    rarity: 3,
    kind: 'craft',
    action: { kind: 'pop_off_stamp', stamp: 'prism_splitter', count: 3 },
  },
  {
    id: 'craft-mirror-3',
    name: 'Mirror Stamp ×3',
    icon: 'lorc/mirror-mirror',
    accent: '#4338CA',
    goodText: 'Stamp 3 cards to copy onto a match',
    rarity: 3,
    kind: 'craft',
    action: { kind: 'pop_off_stamp', stamp: 'mirror_stamp', count: 3 },
  },
  {
    id: 'craft-time-3',
    name: 'Time Crystal ×3',
    icon: 'lorc/hourglass',
    accent: '#0E7490',
    goodText: 'Stamp 3 cards for +8s and 5s freeze',
    rarity: 3,
    kind: 'craft',
    action: { kind: 'pop_off_stamp', stamp: 'time_crystal', count: 3 },
  },
  {
    id: 'craft-retrigger',
    name: 'Retrigger Pack',
    icon: 'lorc/cycle',
    accent: '#0F766E',
    goodText: 'Add +3 ↻ replay stamps to your deck',
    rarity: 4,
    kind: 'craft',
    action: { kind: 'retrigger_pack', stamps: 3 },
  },
  {
    id: 'craft-forge-echo',
    name: 'Echo Well Forge',
    icon: 'lorc/echo-ripples',
    accent: '#6D28D9',
    goodText: 'Stamp 1 tile so Sets replay +1 time',
    rarity: 3,
    kind: 'forge',
    forgeStamp: 'echo_well',
  },
];

const FORGE_POWER_SPEC: RotatingCraftSpec = {
  id: 'forge-spot-power',
  name: 'Board Forge',
  icon: 'lorc/anvil',
  accent: '#9A3412',
  goodText: 'Add +8 Spot Power to any tile',
  rarity: 2,
  kind: 'forge',
  forgeStamp: 'power',
};

const FORGE_CAIRN_SPEC: RotatingCraftSpec = {
  id: 'forge-move-cairn',
  name: 'Move Middle Spot',
  icon: 'delapouite/keystone-crown',
  accent: '#92400E',
  goodText: 'Move your Cairn spot to any tile',
  rarity: 2,
  kind: 'forge',
  forgeStamp: 'cairn',
};

const craftPriceFor = (run: LabRunState, spec: RotatingCraftSpec): number => {
  const couponCount = relicCount(run, 'coupon-clip');
  const heroMult = getLabFighterPassive(run.fighter).shopPriceMult ?? 1;
  const discount = (base: number) => Math.max(1, Math.round(base * heroMult * Math.pow(0.85, couponCount)));
  if (spec.kind === 'forge') {
    if (spec.forgeStamp === 'cairn') return 0;
    if (spec.forgeStamp === 'echo_well') return discount(ECHO_WELL_STAMP_COST);
    return LAB_SLOT_FORGE_COST;
  }
  const rt = run as LabRunRuntimeState;
  const action = spec.action!;
  const effective: ShopCraftAction =
    action.kind === 'remove_5_trait'
      ? { ...action, usesSoFar: rt.craftRemove5Uses ?? 0 }
      : action.kind === 'retrigger_pack'
        ? { ...action, usesSoFar: rt.craftRetriggerPackUses ?? 0 }
        : action;
  return discount(getShopCraftCost(effective));
};

// ─── Props Interface (100% backward-compatible + Master Plan v3 callbacks) ──

export interface LabShopViewProps {
  run: LabRunState;
  funRating: FunRating | null;
  funTags: FunTag[];
  onRateFight: (rating: FunRating | null, tags: FunTag[]) => void;
  onBuyOffer: (index: number) => void;
  onToggleLock: (index: number) => void;
  onReroll: () => void;
  onHeal: () => void;
  onReorderWeapon?: (fromIdx: number, toIdx: number) => void;
  onOpenEvoModal?: () => void;
  onOpenBuild: () => void;
  onOpenBreakdown: () => void;
  onNextFloor: () => void;
  onExit: () => void;
  /** Master Plan v3 optional callbacks (omitted safely by legacy callers until wired in LabMode.tsx). */
  onBuyCraft?: (action: ShopCraftAction, targetSlot?: number) => void;
  onOpenDeck?: () => void;
  onOpenBoardForge?: (stamp?: BoardSlotStamp | 'power') => void;
  /** Optional direct slot-forge handler for standalone callers hosting LabShopView's built-in Board Forge modal. */
  onForgeSlot?: (slotIndex: number, stamp: LabBoardForgeStamp) => void;
  onAcceptDare?: (dareId: CrimsonDareId) => void;
  onFuseWeapons?: (uidA: string, uidB: string) => void;
  onBuyAndFuse?: (offerIndex: number, partnerUid: string, opts?: { payWithHeart?: boolean }) => void;
  /** Orange Tabby 9-Lives Blood Shop purchase callback (costs 1 Max Heart instead of coins). */
  onBuyWithHeart?: (offerIndex: number) => void;
  /** Explicit 3-stage onboarding override (`1`: clean Shop 1 · `2`: Deck + Craft + Fuse · `3`: + Crimson Dares). */
  onboardingStage?: 1 | 2 | 3;
  /** Optional Co-Op multiplayer Shop integrations (omitted in Solo runs). */
  isCoop?: boolean;
  /** A player's first Shop: four cards, Roll, a heart and the way out. The rest waits for the next one. */
  first?: boolean;
  coopBanner?: React.ReactNode;
  coopComparisonCard?: React.ReactNode;
  coopNextFloorLabel?: string;
  coopNextFloorActive?: boolean;
  /** Safe-area space under the pinned dock. */
  topInset?: number;
  bottomInset?: number;
}

export const LabShopView: React.FC<LabShopViewProps> = ({
  run,
  funRating,
  funTags,
  onRateFight,
  onBuyOffer,
  onToggleLock,
  onReroll,
  onHeal,
  onReorderWeapon,
  onOpenEvoModal,
  onOpenBuild,
  onOpenBreakdown,
  onNextFloor,
  onExit,
  onBuyCraft,
  onOpenDeck,
  onOpenBoardForge,
  onForgeSlot,
  onAcceptDare,
  onFuseWeapons,
  onBuyAndFuse,
  onBuyWithHeart,
  onboardingStage,
  isCoop,
  first = false,
  coopBanner,
  coopComparisonCard,
  coopNextFloorLabel,
  coopNextFloorActive,
  topInset = 0,
  bottomInset = 0,
}) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const textScale = useTextScale();
  const reducedMotion = useReducedMotion();
  const [lockMode, setLockMode] = useState(false);
  const [showWords, setShowWords] = useState(false);
  const [boughtAt, setBoughtAt] = useState(-1);
  const [craftPurchasedRoll, setCraftPurchasedRoll] = useState<number | null>(null);
  const [localDeckOpen, setLocalDeckOpen] = useState(false);
  const [localForgeStamp, setLocalForgeStamp] = useState<LabBoardForgeStamp | null>(null);
  const [localForgedRun, setLocalForgedRun] = useState<{ baseRun: LabRunState; forgedRun: LabRunState } | null>(null);
  const [fuseMode, setFuseMode] = useState(false);
  const [fusePickA, setFusePickA] = useState<string | null>(null);
  const [fusePickB, setFusePickB] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);

  const effectiveRun = localForgedRun?.baseRun === run ? localForgedRun.forgedRun : run;

  const stage: 1 | 2 | 3 = useMemo(() => {
    if (first) return 1;
    if (onboardingStage) return onboardingStage;
    return getSummitOnboardingStage(loadSummitProgress(), run.difficulty);
  }, [first, onboardingStage, run.difficulty]);

  const shop = run.shop;
  const maxWeapons = maxLabWeaponsFor(run);
  const [pointed] = useState(() =>
    (shop?.offers ?? []).findIndex(
      o => !o.sold && o.price <= run.coins && (o.kind === 'relic' || run.weapons.length < maxWeapons)
    )
  );
  const stats = useMemo(() => computeLabLiveStats(run, null), [run]);
  const nextEnemy = useMemo(
    () =>
      labEnemyFor(run.floor, run.difficulty, {
        seed: run.seed,
        slug: run.floorEnemySlugs?.[run.floor] ?? (run.floor === 6 ? run.selectedBossSlug : undefined),
        traitPlan: run.floorTraitPlan,
      }),
    [run.floor, run.difficulty, run.seed, run.floorEnemySlugs, run.selectedBossSlug, run.floorTraitPlan]
  );

  const weaponSlots: LabWeaponSlot[] = useMemo(() => normalizeWeaponSlots(run), [run]);
  const unevolvedWeapons = useMemo(
    () => [...new Set(run.weapons)].filter(id => !run.evolvedWeapons.includes(id)),
    [run.weapons, run.evolvedWeapons]
  );
  const masteredUnevolvedCount = useMemo(
    () => unevolvedWeapons.filter(id => isLabWeaponMastered(run, id)).length,
    [run, unevolvedWeapons]
  );

  // All valid Union pairs currently on the belt (Stage 2+ only)
  const beltFusePairs = useMemo(() => {
    if (stage < 2 || weaponSlots.length < 2) return [] as { a: LabWeaponSlot; b: LabWeaponSlot; union: LabComposedUnion; fee: number }[];
    const pairs: { a: LabWeaponSlot; b: LabWeaponSlot; union: LabComposedUnion; fee: number }[] = [];
    for (let i = 0; i < weaponSlots.length; i++) {
      for (let j = i + 1; j < weaponSlots.length; j++) {
        const res = canFuseWeaponSlots(weaponSlots[i], weaponSlots[j], run);
        if (res.ok && res.union) {
          pairs.push({ a: weaponSlots[i], b: weaponSlots[j], union: res.union, fee: res.fee });
        }
      }
    }
    return pairs;
  }, [stage, weaponSlots, run]);

  const eligibleFuseUids = useMemo(() => {
    const set = new Set<string>();
    for (const p of beltFusePairs) {
      set.add(p.a.uid);
      set.add(p.b.uid);
    }
    return set;
  }, [beltFusePairs]);

  const partnerUidsForPickA = useMemo(() => {
    if (!fusePickA) return eligibleFuseUids;
    const set = new Set<string>();
    for (const p of beltFusePairs) {
      if (p.a.uid === fusePickA) set.add(p.b.uid);
      if (p.b.uid === fusePickA) set.add(p.a.uid);
    }
    return set;
  }, [fusePickA, beltFusePairs, eligibleFuseUids]);

  const activeFusePreview = useMemo(() => {
    if (!fuseMode || !fusePickA || !fusePickB) return null;
    const sA = weaponSlots.find(s => s.uid === fusePickA);
    const sB = weaponSlots.find(s => s.uid === fusePickB);
    if (!sA || !sB) return null;
    return getUnionPreview(sA, sB);
  }, [fuseMode, fusePickA, fusePickB, weaponSlots]);

  const lastVic = run.lastVictory;
  const coinReward = lastVic?.coinReward ?? 0;
  const victoryKey = lastVic ? `${run.runId}-f${lastVic.floor}` : '';
  const [paying] = useState(() => Boolean(lastVic && coinReward > 0 && countedPay !== victoryKey && run.coins === lastVic.coinsAfterReward));
  const [counted, setCounted] = useState(() => IS_TEST || reducedMotion || !paying);
  const [payShown, setPayShown] = useState(paying);
  const untouched = run.coins === lastVic?.coinsAfterReward;
  const purse = counted || !untouched ? run.coins : lastVic?.coinsBeforeReward ?? run.coins;
  const purseScale = useSharedValue(1);
  const payOp = useSharedValue(1);

  useEffect(() => {
    if (!paying) return;
    countedPay = victoryKey;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (!IS_TEST && !reducedMotion) {
      timers.push(setTimeout(() => {
        setCounted(true);
        try { band.cue('coins', { amount: Math.min(8, Math.max(3, Math.round(coinReward / 12))) }); } catch { sfx('coin'); }
        purseScale.value = withSequence(withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.snappy));
      }, 120));
    }
    timers.push(setTimeout(() => { payOp.value = withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft }); }, WAVE_PAYOUT_SHOW_MS));
    timers.push(setTimeout(() => setPayShown(false), WAVE_PAYOUT_SHOW_MS + exitMs(MS.quick) + 20));
    return () => { timers.forEach(clearTimeout); cancelAnimation(purseScale); cancelAnimation(payOp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paying]);

  const showPay = payShown && untouched;
  const dismissPay = () => setPayShown(false);

  const purseAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: purseScale.value }],
  }));
  const payStyle = useAnimatedStyle(() => ({ opacity: payOp.value }));

  const rotatingCraft = useMemo(() => {
    const idx = Math.abs((run.seed + run.floor * 17 + (shop?.rerolls ?? 0) * 31) % CRAFT_POOL.length);
    return CRAFT_POOL[idx] ?? CRAFT_POOL[0];
  }, [run.seed, run.floor, shop?.rerolls]);

  // Strict Standard 0-trap gate + Stage 3 gate for Crimson Dares!
  const activeDareDef: CrimsonDareDef | null = useMemo(() => {
    if (stage < 3 || first || !shop?.dareOffer) return null;
    const allowed = getAvailableCrimsonDares(run, run.difficulty ?? 'standard', { shopFloor: run.floor });
    const match = allowed.find(d => d.id === shop.dareOffer);
    if (!match) return null;
    return LAB_CRIMSON_DARES.find(d => d.id === match.id) ?? match;
  }, [stage, first, shop?.dareOffer, run]);

  if (!shop) return null;

  const words = labWordsIn(shop.offers.filter(o => !o.sold).flatMap(o => labItemInfo(o.kind === 'relic' ? 'relic' : 'weapon', o.itemId)?.bullets ?? []));
  const isFreeReroll = shop.freeRerollsLeft > 0;
  const effectiveRerollCost = isFreeReroll ? 0 : shop.rerollCost;
  const healAmount = 2 + relicCount(run, 'medic-pouch');
  const heartsFull = shop.healed || run.hearts >= run.maxHearts;
  // Deleted old 32¢ paid Evolve button: Evolve button lights up ONLY for Free Sparks or Species-Wide Mastery!
  const hasFreeEvo = run.freeEvoTokens > 0;
  const hasMasteredEvo = masteredUnevolvedCount > 0;
  const canOpenEvo = Boolean(onOpenEvoModal) && unevolvedWeapons.length > 0 && (hasFreeEvo || hasMasteredEvo);

  const isTabbyBloodShop = Boolean(run.bloodShopHearts || run.fighter === 'Orange Tabby');
  const canPayBloodHeart = isTabbyBloodShop && run.maxHearts > HERO.tabbyMinMaxHearts && Boolean(onBuyWithHeart);
  const deckCount = run.deck?.length ?? DECK_INITIAL_SIZE;
  const fightBoardSize = targetLabBoardSize(run);

  const narrow = winW < 380;
  const wide = winW >= 760;
  const short = winH < 700;
  const beltFullNow = weaponSlots.length >= maxWeapons;
  const understudy = understudyStatus(run);
  const copied = new Set(getUnderstudyTargets(run));
  const pointAt = first && winH < 780 ? pointed : -1;
  const canPoint = first && pointed >= 0;
  const canReorder = Boolean(onReorderWeapon) && weaponSlots.length >= 2 && run.weapons.includes('understudy');

  const craftUsedThisRoll = craftPurchasedRoll === shop.rerolls;
  const craftCost = craftPriceFor(effectiveRun, rotatingCraft);
  const canAffordCraft = !craftUsedThisRoll && effectiveRun.coins >= craftCost;
  const forgeRightSpec = effectiveRun.fighter === 'Cairn Turtle' ? FORGE_CAIRN_SPEC : FORGE_POWER_SPEC;
  const forgeRightCost = craftPriceFor(effectiveRun, forgeRightSpec);
  const canAffordForgeRight = effectiveRun.coins >= forgeRightCost;

  const openDeckInspector = () => {
    sfx('click');
    if (onOpenDeck) onOpenDeck();
    else setLocalDeckOpen(true);
  };

  const openForgeOverlay = (stamp: LabBoardForgeStamp) => {
    sfx('click');
    if (onOpenBoardForge) onOpenBoardForge(stamp);
    else setLocalForgeStamp(stamp);
  };

  const handleToggleFuseMode = () => {
    sfx('click');
    if (fuseMode) {
      setFuseMode(false);
      setFusePickA(null);
      setFusePickB(null);
      return;
    }
    setLockMode(false);
    setFuseMode(true);
    if (beltFusePairs.length === 1) {
      setFusePickA(beltFusePairs[0].a.uid);
      setFusePickB(beltFusePairs[0].b.uid);
    } else {
      setFusePickA(null);
      setFusePickB(null);
    }
  };

  const handleTapBeltSlot = (slot: LabWeaponSlot) => {
    if (!fuseMode) {
      onOpenBuild();
      return;
    }
    if (!eligibleFuseUids.has(slot.uid)) return;
    sfx('click');
    if (!fusePickA || fusePickA === slot.uid) {
      setFusePickA(fusePickA === slot.uid ? null : slot.uid);
      setFusePickB(null);
      return;
    }
    if (partnerUidsForPickA.has(slot.uid)) {
      setFusePickB(slot.uid);
    } else {
      setFusePickA(slot.uid);
      setFusePickB(null);
    }
  };

  const renderSlotTile = (slot: LabWeaponSlot | undefined, i: number) => {
    if (!slot) return <View key={`empty-${i}`} style={st.slot}><View style={st.slotEmpty} /></View>;
    const evolved = Boolean(slot.evolvedBranch || run.evolvedWeapons.includes(slot.id));
    const item = labItemInfo('weapon', slot.id, evolved, slot.evolvedBranch ?? 'A');
    if (!item) return <View key={slot.uid} style={st.slot}><View style={st.slotEmpty} /></View>;
    const isUnion = Boolean(slot.unionId);
    const isFuseCandidate = fuseMode && partnerUidsForPickA.has(slot.uid);
    const isFuseSelected = fuseMode && (fusePickA === slot.uid || fusePickB === slot.uid);
    const displayName = slot.unionName ?? item.name;
    return (
      <View key={slot.uid} style={st.slot}>
        <TactilePressable
          testID={`lab-shop-belt-slot-${i}`}
          onPress={() => handleTapBeltSlot(slot)}
          style={[
            st.slotBtn,
            copied.has(slot.id) && st.slotCopied,
            isUnion && st.slotUnion,
            isFuseCandidate && st.slotFuseGlow,
            isFuseSelected && st.slotFusePicked,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${displayName}${evolved ? ' (evolved)' : ''}${isUnion ? ' (union)' : ''}${copied.has(slot.id) ? ', copied by the Understudy' : ''}`}
        >
          <LabItemArt item={item} size={narrow ? 38 : 44} evolved={evolved || isUnion} />
          {isUnion && (
            <View style={st.unionPip} pointerEvents="none">
              <Text style={st.unionPipText}>⇄</Text>
            </View>
          )}
        </TactilePressable>
        {canReorder && !fuseMode && (
          <View style={st.moveRow}>
            {([-1, 1] as const).map(step => {
              const off = i + step < 0 || i + step >= weaponSlots.length;
              const dir = step < 0 ? 'left' : 'right';
              return (
                <TactilePressable
                  key={dir}
                  testID={`lab-shop-weapon-move-${dir}-${i}`}
                  disabled={off}
                  onPress={() => onReorderWeapon?.(i, i + step)}
                  hitSlop={{ top: 4, bottom: 8, left: 0, right: 0 }}
                  style={[st.moveBtn, off && st.moveOff]}
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${displayName} ${dir}`}
                >
                  <Text style={st.moveText}>{step < 0 ? '◀' : '▶'}</Text>
                </TactilePressable>
              );
            })}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={st.root} testID="lab-shop-view">
      <LabPlace
        place="stall"
        topInset={topInset}
        onBack={onExit}
        backLabel="Leave the climb"
        backTestID="lab-shop-exit"
        floor={run.floor}
        right={
          <>
            {stats.shields > 0 && (
              <LabTag
                icon="shield"
                value={stats.shields}
                label={`${stats.shields} shields`}
                size={winW < 360 ? 'slim' : 'normal'}
              />
            )}
            <LabTag
              icon="heart"
              value={effectiveRun.hearts}
              label={`${effectiveRun.hearts} of ${effectiveRun.maxHearts} hearts`}
              hot={effectiveRun.hearts <= 1}
              size={stats.shields > 0 && winW < 360 ? 'slim' : 'normal'}
            />
            <SpotlightTarget id="lab:shop-coins">
              <Animated.View style={purseAnimStyle} testID="lab-shop-coins">
                <LabTag icon="coin" label={`${effectiveRun.coins} coins`}>
                  <RollingNumber
                    value={effectiveRun === run ? purse : effectiveRun.coins}
                    format={formatCoinTotal}
                    durationMs={520}
                    popOnChange
                    style={StyleSheet.flatten([st.purseText, { fontSize: scaleText(15, textScale) }])}
                    testID="lab-shop-coins-total"
                  />
                </LabTag>
                {showPay && (
                  <Animated.View style={[st.earned, payStyle]} testID="lab-shop-coin-earned">
                    <Text style={[st.earnedText, { fontSize: scaleText(14, textScale) }]}>+{coinReward}</Text>
                  </Animated.View>
                )}
              </Animated.View>
            </SpotlightTarget>
          </>
        }
      >
        <View style={st.stall}>
          <FighterAvatar character={run.fighter} size={short ? 64 : 80} mood="idle" lightweight paperCutout showStandeeBase />
          <View style={st.stallMiddle}>
            <Text style={[st.nextWord, { fontSize: scaleText(12.5, textScale) }]}>Next foe</Text>
            <LabSign text={nextEnemy.name} size={short ? 14.5 : 16} />
            <LabTraitChips traits={nextEnemy.startTraits} changes={Boolean(nextEnemy.shiftTraits)} />
            {nextEnemy.ability?.ruleStamp ? (
              <View style={st.ruleStamp} testID="lab-shop-enemy-rule">
                <Icon name={nextEnemy.ability.icon} size={13} color={nextEnemy.ability.accent} noShadow />
                <Text style={[st.ruleStampText, { fontSize: scaleText(11, textScale) }]} numberOfLines={2}>
                  {nextEnemy.ability.ruleStamp}
                </Text>
              </View>
            ) : null}
            <LabPeakBossMedallion
              bossSlug={run.selectedBossSlug}
              seed={run.seed}
              compact
              prefix={run.floor >= 6 ? 'Peak Boss:' : 'Peak:'}
              testID="lab-shop-boss-medallion"
            />
          </View>
          <EnemyAvatar enemy={nextEnemy.enemy} size={short ? 68 : 86} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
        </View>
      </LabPlace>

      <ScrollView ref={scrollRef} style={st.scroll} contentContainerStyle={[st.content, wide && st.contentWide]} showsVerticalScrollIndicator={false}>
        {coopBanner}
        {coopComparisonCard}

        {!!lastVic?.grew?.length && <LabGrowthStrip grew={lastVic.grew} floor={lastVic.floor} play={paying && !IS_TEST && !reducedMotion} />}

        {lockMode && (
          <View style={st.lockNote} testID="lab-lock-mode-banner">
            <CraftIcon name="lock" size={18} />
            <Text style={[st.lockNoteText, { fontSize: scaleText(13.5, textScale) }]}>Tap a card to keep it for the next Shop</Text>
          </View>
        )}

        <SpotlightTarget id={canPoint && pointAt < 0 ? 'lab:shop-offers' : null} scrollRef={scrollRef} style={st.offers}>
          {shop.offers.map((offer, idx) => {
            const item = labItemInfo(offer.kind === 'relic' ? 'relic' : 'weapon', offer.itemId);
            if (!item) return null;
            const canAfford = effectiveRun.coins >= offer.price;
            const beltFull = item.kind === 'weapon' && beltFullNow;
            const canBuy = !offer.sold && canAfford && !beltFull;
            const picking = lockMode && !offer.sold;
            const place = wide ? st.offerQuarter : winW >= 340 ? st.offerHalf : st.offerFull;

            // Orange Tabby 9-Lives Blood Shop chip (never on +Max Heart items!)
            const bloodEligible =
              canPayBloodHeart &&
              !offer.sold &&
              !offer.gift &&
              !picking &&
              !beltFull &&
              offer.bloodShopEligible !== false &&
              !(offer.kind === 'relic' && MAX_HEART_BLOCKED_IDS.has(offer.itemId));

            // Inline Buy & Fuse union chip for offered weapons (Stage 2+)
            const buyFuseCheck =
              stage >= 2 && offer.kind === 'weapon' && !offer.sold && !picking
                ? canBuyAndFuse(effectiveRun, offer.itemId, offer.price)
                : null;
            const bestFuseMatch = buyFuseCheck?.eligible ? buyFuseCheck.matches[0] : null;
            const showBuyAndFuse = Boolean(bestFuseMatch && onBuyAndFuse);
            const payFuseWithHeart = Boolean(
              bestFuseMatch &&
              isTabbyBloodShop &&
              effectiveRun.maxHearts > HERO.tabbyMinMaxHearts &&
              effectiveRun.coins < bestFuseMatch.totalCost &&
              effectiveRun.coins >= bestFuseMatch.fuseFee
            );
            const canAffordBuyFuse = Boolean(
              bestFuseMatch && (bestFuseMatch.canAfford || payFuseWithHeart)
            );
            const buyFuseLabel = !bestFuseMatch
              ? ''
              : payFuseWithHeart
                ? (bestFuseMatch.fuseFee > 0 ? `⇄ Fuse (1♥+${bestFuseMatch.fuseFee})` : '⇄ Fuse (1♥)')
                : `⇄ Buy & Fuse (${bestFuseMatch.totalCost})`;

            // Render Buy 1♥ / ⇄ Buy & Fuse as SIBLING buttons below LabItemCard (zero nested <button> DOM error!)
            const stackOfferActions = !wide && bloodEligible && showBuyAndFuse;
            const siblingActions =
              bloodEligible || showBuyAndFuse ? (
                <View style={[st.offerActions, stackOfferActions && st.offerActionsStack]}>
                  {bloodEligible && (
                    <TactilePressable
                      testID={`lab-shop-buy-heart-${idx}`}
                      translateY={BTN_PRESS.smallTranslateY}
                      onPress={() => {
                        dismissPay();
                        setBoughtAt(idx);
                        onBuyWithHeart?.(idx);
                      }}
                      style={[st.bloodBtn, stackOfferActions && st.actionStackedBtn]}
                      accessibilityRole="button"
                      accessibilityLabel={`Buy ${item.name} for 1 Max Heart`}
                    >
                      <CraftIcon name="heart" size={14} />
                      <Text style={[st.bloodBtnText, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
                        Buy 1♥
                      </Text>
                    </TactilePressable>
                  )}
                  {showBuyAndFuse && bestFuseMatch && (
                    <TactilePressable
                      testID={`lab-shop-buy-fuse-${idx}`}
                      translateY={BTN_PRESS.smallTranslateY}
                      disabled={!canAffordBuyFuse}
                      onPress={() => {
                        dismissPay();
                        setBoughtAt(idx);
                        onBuyAndFuse?.(
                          idx,
                          bestFuseMatch.partnerSlot.uid,
                          payFuseWithHeart ? { payWithHeart: true } : undefined
                        );
                      }}
                      style={[
                        st.buyFuseBtn,
                        stackOfferActions && st.actionStackedBtn,
                        payFuseWithHeart && st.buyFuseBloodBtn,
                        !canAffordBuyFuse && st.buyFuseOff,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={
                        payFuseWithHeart
                          ? `Buy ${item.name} with 1 Max Heart and fuse into ${bestFuseMatch.union.name}${bestFuseMatch.fuseFee > 0 ? ` for ${bestFuseMatch.fuseFee} coins` : ''}`
                          : `Buy and fuse into ${bestFuseMatch.union.name} for ${bestFuseMatch.totalCost} coins`
                      }
                    >
                      <Text
                        style={[
                          st.buyFuseText,
                          payFuseWithHeart && st.buyFuseBloodText,
                          { fontSize: scaleText(11.5, textScale) },
                        ]}
                        numberOfLines={1}
                      >
                        {buyFuseLabel}
                      </Text>
                    </TactilePressable>
                  )}
                </View>
              ) : null;

            const card = (
              <LabItemCard
                testID={`lab-shop-offer-${idx}`}
                item={{ ...item, rarity: offer.rarity }}
                style={st.offerFill}
                used={offer.sold}
                dimmed={!offer.sold && !picking && !canBuy && !bloodEligible && !showBuyAndFuse}
                disabled={!picking && !canBuy}
                borderColor={offer.locked && !offer.sold ? '#8A4B0F' : undefined}
                tab={
                  offer.sold
                    ? null
                    : offer.locked
                      ? { text: 'Kept', craftIcon: 'lock', color: '#8A4B0F', testID: `lab-shop-held-${idx}` }
                      : offer.signature
                        ? { text: `Made for ${run.fighter}`, craftIcon: 'star', color: '#A16207', testID: `lab-shop-signature-${idx}` }
                        : offer.fitsHero
                          ? { text: 'Fits your hero', craftIcon: 'star', color: '#6D28D9' }
                          : offer.synergyCallout
                            ? { text: 'Fits your build', craftIcon: 'chain-link', color: '#0F6B62' }
                            : null
                }
                corner={
                  <LabPriceTag
                    testID={`lab-shop-price-${idx}`}
                    coins={offer.price}
                    word={
                      offer.sold
                        ? 'Yours'
                        : picking
                          ? offer.locked
                            ? 'Kept ✓'
                            : 'Keep'
                          : beltFull
                            ? 'Belt full'
                            : offer.gift
                              ? 'Free'
                              : undefined
                    }
                    tone={
                      offer.sold || (beltFull && !picking)
                        ? 'quiet'
                        : picking
                          ? offer.locked
                            ? 'saved'
                            : 'quiet'
                          : offer.gift
                            ? 'free'
                            : canAfford
                              ? 'gold'
                              : 'cant'
                    }
                  />
                }
                onPress={() => {
                  if (offer.sold) return;
                  if (lockMode) onToggleLock(idx);
                  else if (canBuy) {
                    dismissPay();
                    setBoughtAt(idx);
                    onBuyOffer(idx);
                  }
                }}
                accessibilityLabel={
                  offer.sold
                    ? `${item.name}, yours`
                    : lockMode
                      ? `${offer.locked ? 'Stop keeping' : 'Keep'} ${item.name} for the next Shop`
                      : offer.gift
                        ? `Take ${item.name} for free`
                        : `Buy ${item.name} for ${offer.price} coins`
                }
              />
            );
            const offerUnit = (
              <View key={offer.id} style={[place, st.offerCol]}>
                {card}
                {siblingActions}
              </View>
            );
            if (!first) return offerUnit;
            return (
              <SpotlightTarget key={offer.id} id={idx === pointAt ? 'lab:shop-offers' : null} scrollRef={scrollRef} style={place}>
                <SpotlightTarget id={idx === boughtAt ? 'lab:shop-bought' : null} scrollRef={scrollRef} style={[st.offerFill, st.offerCol]}>
                  {card}
                  {siblingActions}
                </SpotlightTarget>
              </SpotlightTarget>
            );
          })}
        </SpotlightTarget>

        {/* Compact Deck + Always-Accessible Board Forge Utility Bar + Craft & Dare Strip (Stage 2+ only!) */}
        {stage >= 2 && !first && (
          <View style={st.craftSection}>
            <View style={st.quickActionRow} testID="lab-shop-quick-bar">
              <TactilePressable
                testID="lab-shop-deck-pill"
                onPress={openDeckInspector}
                translateY={BTN_PRESS.smallTranslateY}
                style={st.quickPill}
                accessibilityRole="button"
                accessibilityLabel={`Inspect your ${deckCount}-card deck`}
              >
                <Icon name="delapouite/stack" size={16} color="#5B3E20" noShadow />
                <Text style={[st.quickPillLabel, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>
                  Deck · {deckCount}
                </Text>
              </TactilePressable>

              <TactilePressable
                testID="lab-shop-forge-pill"
                onPress={() => {
                  if (!canAffordForgeRight) return;
                  dismissPay();
                  openForgeOverlay(forgeRightSpec.forgeStamp ?? 'power');
                }}
                disabled={!canAffordForgeRight}
                translateY={BTN_PRESS.smallTranslateY}
                style={[st.quickPill, st.quickForgePill, !canAffordForgeRight && st.quickPillOff]}
                accessibilityRole="button"
                accessibilityLabel={`${forgeRightSpec.name}: ${forgeRightSpec.goodText}${forgeRightCost > 0 ? `, ${forgeRightCost} coins` : ', free'}`}
              >
                <Icon name={forgeRightSpec.icon} size={16} color={forgeRightSpec.accent} noShadow />
                <Text style={[st.quickPillLabel, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>
                  {run.fighter === 'Cairn Turtle' ? 'Move Spot' : 'Forge'}
                </Text>
                <View style={[st.quickPriceChip, forgeRightCost === 0 && st.quickPriceFree]}>
                  {forgeRightCost > 0 ? <CraftIcon name="coin" size={12} /> : null}
                  <Text style={[st.quickPriceText, forgeRightCost === 0 && st.quickPriceFreeText, { fontSize: scaleText(11.5, textScale) }]}>
                    {forgeRightCost === 0 ? 'Free' : forgeRightCost}
                  </Text>
                </View>
              </TactilePressable>
            </View>

            <View style={st.craftDareStrip} testID="lab-shop-craft-dare-strip">
              <LabItemCard
                testID="lab-shop-craft-tile"
                compact
                layout={wide ? 'row' : 'tile'}
                style={st.stripTile}
                item={labCraftItemInfo({
                  id: rotatingCraft.id,
                  name: rotatingCraft.name,
                  icon: rotatingCraft.icon,
                  accent: rotatingCraft.accent,
                  goodText: rotatingCraft.goodText,
                  badText: rotatingCraft.badText,
                  rarity: rotatingCraft.rarity,
                })}
                tab={{ text: rotatingCraft.kind === 'forge' ? 'Board Forge' : 'Deck Craft', craftIcon: 'gear', color: '#0F6B62' }}
                used={craftUsedThisRoll}
                dimmed={!craftUsedThisRoll && !canAffordCraft}
                disabled={craftUsedThisRoll || !canAffordCraft || (rotatingCraft.kind === 'craft' && !onBuyCraft)}
                corner={
                  <LabPriceTag
                    coins={craftCost > 0 ? craftCost : undefined}
                    word={craftUsedThisRoll ? 'Done' : craftCost === 0 ? 'Free' : undefined}
                    tone={craftUsedThisRoll ? 'quiet' : craftCost === 0 ? 'free' : canAffordCraft ? 'gold' : 'cant'}
                  />
                }
                onPress={() => {
                  if (craftUsedThisRoll || !canAffordCraft) return;
                  dismissPay();
                  if (rotatingCraft.kind === 'forge') {
                    openForgeOverlay(rotatingCraft.forgeStamp ?? 'echo_well');
                  } else if (rotatingCraft.action && onBuyCraft) {
                    setCraftPurchasedRoll(shop.rerolls);
                    onBuyCraft(rotatingCraft.action);
                  }
                }}
                accessibilityLabel={`${rotatingCraft.name}: ${rotatingCraft.goodText}${craftCost > 0 ? `, ${craftCost} coins` : ', free'}`}
              />

              {activeDareDef ? (
                <LabItemCard
                  testID="lab-shop-dare-tile"
                  compact
                  layout={wide ? 'row' : 'tile'}
                  style={st.stripTile}
                  borderColor="#B42318"
                  item={labDareItemInfo(activeDareDef)}
                  tab={{ text: 'Crimson Dare', craftIcon: 'flame', color: '#B42318' }}
                  dimmed={effectiveRun.coins < activeDareDef.price}
                  disabled={effectiveRun.coins < activeDareDef.price || !onAcceptDare}
                  corner={
                    <LabPriceTag
                      coins={activeDareDef.price > 0 ? activeDareDef.price : undefined}
                      word={activeDareDef.price === 0 ? 'Free' : undefined}
                      tone={activeDareDef.price === 0 ? 'free' : effectiveRun.coins >= activeDareDef.price ? 'gold' : 'cant'}
                    />
                  }
                  onPress={() => {
                    if (effectiveRun.coins < activeDareDef.price || !onAcceptDare) return;
                    dismissPay();
                    onAcceptDare(activeDareDef.id);
                  }}
                  accessibilityLabel={`Crimson Dare ${activeDareDef.name}: ${activeDareDef.summary}`}
                />
              ) : (
                <LabItemCard
                  testID="lab-shop-forge-tile"
                  compact
                  layout={wide ? 'row' : 'tile'}
                  style={st.stripTile}
                  item={labCraftItemInfo({
                    id: forgeRightSpec.id,
                    name: forgeRightSpec.name,
                    icon: forgeRightSpec.icon,
                    accent: forgeRightSpec.accent,
                    goodText: forgeRightSpec.goodText,
                    rarity: forgeRightSpec.rarity,
                  })}
                  tab={{ text: 'Board Forge', craftIcon: 'sparkles', color: '#8A4B0F' }}
                  dimmed={!canAffordForgeRight}
                  disabled={!canAffordForgeRight}
                  corner={
                    <LabPriceTag
                      coins={forgeRightCost > 0 ? forgeRightCost : undefined}
                      word={forgeRightCost === 0 ? 'Free' : undefined}
                      tone={forgeRightCost === 0 ? 'free' : canAffordForgeRight ? 'gold' : 'cant'}
                    />
                  }
                  onPress={() => {
                    if (!canAffordForgeRight) return;
                    dismissPay();
                    openForgeOverlay(forgeRightSpec.forgeStamp ?? 'power');
                  }}
                  accessibilityLabel={`${forgeRightSpec.name}: ${forgeRightSpec.goodText}`}
                />
              )}
            </View>
          </View>
        )}

        <View style={st.tools}>
          {!first && (
            <SpotlightTarget id="lab:shop-lock" scrollRef={scrollRef} style={st.toolSlot}>
              <LabToolButton
                testID="lab-shop-lock-mode"
                craftIcon="lock"
                label={lockMode ? 'Done' : 'Lock'}
                note={lockMode ? undefined : 'Free'}
                tone={lockMode ? 'on' : 'plain'}
                selected={lockMode}
                onPress={() => {
                  setFuseMode(false);
                  setLockMode(m => !m);
                }}
                accessibilityLabel={lockMode ? 'Done keeping cards' : 'Lock: keep cards for the next Shop'}
              />
            </SpotlightTarget>
          )}
          <SpotlightTarget id="lab:shop-roll" scrollRef={scrollRef} style={st.toolSlot}>
            <LabToolButton
              testID="lab-shop-reroll"
              craftIcon="dice"
              label="Roll"
              tone={isFreeReroll ? 'free' : 'plain'}
              coins={isFreeReroll ? undefined : shop.rerollCost}
              note={isFreeReroll ? (shop.freeRerollsLeft > 1 ? `Free ×${shop.freeRerollsLeft}` : 'Free') : undefined}
              disabled={run.coins < effectiveRerollCost}
              onPress={() => {
                setLockMode(false);
                if (effectiveRerollCost > 0) dismissPay();
                onReroll();
              }}
              accessibilityLabel={
                isFreeReroll
                  ? `Roll four new cards for free (${shop.freeRerollsLeft} free rolls left)`
                  : `Roll four new cards for ${shop.rerollCost} coins`
              }
            />
          </SpotlightTarget>
          <LabToolButton
            testID="lab-shop-heal"
            craftIcon="heart"
            label={`+${healAmount} ♥`}
            coins={heartsFull ? undefined : LAB_HEAL_COST}
            note={heartsFull ? 'Full' : undefined}
            disabled={heartsFull || run.coins < LAB_HEAL_COST}
            onPress={() => {
              dismissPay();
              onHeal();
            }}
            accessibilityLabel={`Heal ${healAmount} hearts for ${LAB_HEAL_COST} coins`}
          />
          {canOpenEvo && (
            <LabToolButton
              testID="lab-shop-open-evo"
              craftIcon="sparkles"
              label="Evolve"
              tone="free"
              note={hasFreeEvo ? (run.freeEvoTokens > 1 ? `Free ×${run.freeEvoTokens}` : 'Free') : 'Mastered'}
              onPress={() => onOpenEvoModal?.()}
              accessibilityLabel={hasFreeEvo ? 'Evolve a weapon for free' : 'Evolve a mastered weapon for free'}
            />
          )}
        </View>

        {!first && words.length > 0 && (
          <View style={st.words}>
            <TactilePressable
              testID="lab-shop-words"
              onPress={() => setShowWords(w => !w)}
              translateY={0}
              style={st.wordsBtn}
              accessibilityRole="button"
              accessibilityState={{ expanded: showWords }}
            >
              <CraftIcon name="lightbulb" size={20} />
              <Text style={[st.wordsText, { fontSize: scaleText(13.5, textScale) }]}>What do these words mean?</Text>
              <RotatingCaret open={showWords} size={12} color={INK} />
            </TactilePressable>
            <AnimatedDisclosure visible={showWords}>
              <View style={st.wordsList}>
                <LabWordList words={words} testID="lab-shop-word-list" />
              </View>
            </AnimatedDisclosure>
          </View>
        )}

        <View style={st.belt} testID="lab-shop-weapon-belt">
          <View style={st.beltHead}>
            <Text style={[st.beltTitle, { fontSize: scaleText(14.5, textScale) }]}>Your weapons</Text>
            <View style={st.beltHeadRight}>
              {stage >= 2 && beltFusePairs.length > 0 && (
                <TactilePressable
                  testID="lab-shop-fuse-toggle"
                  translateY={BTN_PRESS.smallTranslateY}
                  onPress={handleToggleFuseMode}
                  style={[st.fuseBtn, fuseMode && st.fuseBtnOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: fuseMode }}
                  accessibilityLabel={fuseMode ? 'Cancel weapon fusion' : 'Fuse two weapons into one Union'}
                >
                  <Text style={[st.fuseBtnText, fuseMode && st.fuseBtnTextOn, { fontSize: scaleText(12, textScale) }]}>
                    {fuseMode ? 'Done' : '⇄ Fuse'}
                  </Text>
                </TactilePressable>
              )}
              <Text style={[st.beltCount, { fontSize: scaleText(13, textScale) }]}>
                {weaponSlots.length}/{maxWeapons}
              </Text>
            </View>
          </View>

          {fuseMode && (
            <View style={st.fuseHint} testID="lab-shop-fuse-banner">
              <Text style={[st.fuseHintText, { fontSize: scaleText(12.5, textScale) }]}>
                {!fusePickA
                  ? 'Tap a glowing weapon to start a Union'
                  : !fusePickB
                    ? 'Tap a glowing partner to preview the Union'
                    : 'Tap Fuse to combine and free 1 weapon slot'}
              </Text>
            </View>
          )}

          {understudy && (
            <View testID="lab-shop-understudy-status" style={[st.understudy, understudy.warn && st.understudyWarn]}>
              <Text style={[st.understudyText, understudy.warn && st.understudyTextWarn, { fontSize: scaleText(12.5, textScale) }]}>
                {understudy.text}
              </Text>
            </View>
          )}

          {maxWeapons > 6 ? (
            // Bandit Raccoon 9-slot trenchcoat rack: clean 5 + 4 two-row layout on 375px phones!
            <View style={st.rackRows}>
              <View style={st.slots}>
                {Array.from({ length: 5 }).map((_, i) => renderSlotTile(weaponSlots[i], i))}
              </View>
              <View style={st.slots}>
                {Array.from({ length: maxWeapons - 5 }).map((_, i) => renderSlotTile(weaponSlots[i + 5], i + 5))}
              </View>
            </View>
          ) : (
            <View style={st.slots}>
              {Array.from({ length: maxWeapons }).map((_, i) => renderSlotTile(weaponSlots[i], i))}
            </View>
          )}

          {activeFusePreview && fusePickA && fusePickB && (
            <LabItemCard
              testID="lab-shop-union-preview"
              layout="row"
              evolved
              item={labUnionItemInfo(activeFusePreview.union)}
              tab={{ text: 'Union · Frees 1 slot', craftIcon: 'sparkles', color: '#6D28D9' }}
              corner={
                <LabPriceTag
                  coins={activeFusePreview.fee}
                  tone={run.coins >= activeFusePreview.fee ? 'gold' : 'cant'}
                />
              }
              disabled={run.coins < activeFusePreview.fee || !onFuseWeapons}
              dimmed={run.coins < activeFusePreview.fee}
              onPress={() => {
                if (run.coins < activeFusePreview.fee || !onFuseWeapons) return;
                dismissPay();
                onFuseWeapons(fusePickA, fusePickB);
                setFuseMode(false);
                setFusePickA(null);
                setFusePickB(null);
              }}
              accessibilityLabel={`Fuse into ${activeFusePreview.union.name} for ${activeFusePreview.fee} coins`}
            />
          )}
        </View>

        {!first && (
          <View
            style={st.odds}
            testID="lab-shop-rarity-odds"
            accessible
            accessibilityLabel={`Luck ${stats.luck}. ${LAB_RARITIES.map((r, i) => `${r.label} ${shop.rarityOdds[i] ?? 0}%`).join(', ')}`}
          >
            <Text style={[st.oddsLabel, { fontSize: scaleText(12.5, textScale) }]}>
              Luck <Text style={st.oddsLuck}>+{stats.luck}</Text>
            </Text>
            <View style={st.oddsBar}>
              {LAB_RARITIES.map((r, i) => {
                const pct = shop.rarityOdds[i] ?? 0;
                return pct > 0 ? (
                  <View key={r.tier} style={[st.oddsPart, { flexGrow: Math.max(pct, 9), backgroundColor: r.color }]}>
                    <Text style={[st.oddsPct, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
                      {pct}%
                    </Text>
                  </View>
                ) : null;
              })}
            </View>
          </View>
        )}

        {lastVic && (
          <RoundFunPrompt compact title="Was that floor fun?" rating={funRating} tags={funTags} onChange={onRateFight} testIDPrefix="lab-fun" />
        )}
      </ScrollView>

      <ModeDock bottomInset={bottomInset} narrow={narrow} centered>
        <DockButton testID="lab-shop-build-btn" craftIcon="briefcase" label="My Build" onPress={onOpenBuild} accessibilityLabel="My Build: everything you own" />
        <SpotlightTarget id="lab:shop-fight" style={st.plateSlot}>
          <GoldPlayPlate
            testID="lab-shop-next-floor"
            narrow={narrow}
            label={coopNextFloorLabel ?? `Fight Floor ${run.floor}`}
            labelLines={coopNextFloorLabel ? 2 : 1}
            sub={coopNextFloorLabel ? undefined : `${nextEnemy.hp.toLocaleString('en-US')} health`}
            selected={isCoop ? Boolean(coopNextFloorActive) : undefined}
            leading={<CraftIcon name="swords" size={narrow ? 34 : 40} />}
            onPress={() => {
              setLockMode(false);
              setFuseMode(false);
              onNextFloor();
            }}
          />
        </SpotlightTarget>
        {run.lastFloorHistory.length > 0 && (
          <DockButton
            testID="lab-shop-breakdown-btn"
            craftIcon="target"
            label="Damage"
            onPress={onOpenBreakdown}
            accessibilityLabel="Damage: what each item did last floor"
          />
        )}
      </ModeDock>

      {/* Self-contained fallbacks when parent hasn't hoisted Deck Drawer / Board Forge modals yet */}
      {!onOpenDeck && effectiveRun.deck && (
        <LabDeckDrawer visible={localDeckOpen} deck={effectiveRun.deck} onClose={() => setLocalDeckOpen(false)} />
      )}
      {!onOpenBoardForge && localForgeStamp && (
        <LabBoardForgeModal
          visible={Boolean(localForgeStamp)}
          run={effectiveRun}
          fightBoardSize={fightBoardSize}
          pendingStamp={localForgeStamp}
          onPickSlot={slotIdx => {
            if (onForgeSlot) {
              onForgeSlot(slotIdx, localForgeStamp);
            } else if (localForgeStamp === 'echo_well' && onBuyCraft) {
              onBuyCraft({ kind: 'pop_off_stamp', stamp: 'echo_well' }, slotIdx);
            } else if (
              localForgeStamp === 'power' ||
              localForgeStamp === 'echo_well' ||
              localForgeStamp === 'cairn'
            ) {
              const next = applyLabBoardForgeSlot(effectiveRun, slotIdx, localForgeStamp);
              if (next !== effectiveRun) setLocalForgedRun({ baseRun: run, forgedRun: next });
            }
            setLocalForgeStamp(null);
          }}
          onClose={() => setLocalForgeStamp(null)}
        />
      )}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  scroll: { flex: 1 },
  content: { padding: 12, paddingTop: 18, paddingBottom: 20, gap: 12, maxWidth: 540, width: '100%', alignSelf: 'center' },
  contentWide: { maxWidth: 940 },

  purseText: { fontFamily: MONO_FONT, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  earned: {
    position: 'absolute',
    top: 35,
    right: 2,
    backgroundColor: '#15703A',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
    paddingHorizontal: 9,
    paddingVertical: 1,
  },
  earnedText: { fontFamily: MONO_FONT, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },

  craftSection: { gap: 10, marginTop: 2 },
  quickActionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quickPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 250, 238, 0.96)',
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#BCA380',
  },
  quickForgePill: {
    backgroundColor: '#FEF6E4',
    borderColor: '#B98B58',
  },
  quickPillOff: { opacity: 0.48, borderBottomWidth: 1.5 },
  quickPillLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },
  quickPriceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 8,
    backgroundColor: PAPER.goldLight,
    borderWidth: 1,
    borderColor: PAPER.goldDark,
  },
  quickPriceFree: { backgroundColor: '#15803D', borderColor: '#14532D' },
  quickPriceText: { fontFamily: MONO_FONT, fontWeight: '900', color: '#4A3208', fontVariant: ['tabular-nums'] },
  quickPriceFreeText: { color: '#FFFDF7' },

  stall: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 12, paddingBottom: 5 },
  nextWord: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#FFFDF7',
    textShadowColor: '#3B2C1E',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    marginBottom: -4,
  },
  stallMiddle: { flex: 1, minWidth: 0, alignItems: 'center', alignSelf: 'center', gap: 4 },
  ruleStamp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 250, 238, 0.94)',
    borderRadius: 9,
    borderWidth: 1.2,
    borderColor: '#CDB993',
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  ruleStampText: { flexShrink: 1, fontFamily: BODY_FONT, fontWeight: '800', color: '#3B2C1E', textAlign: 'center' },

  lockNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#FBE7B8',
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#8A4B0F',
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 4,
  },
  lockNoteText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5F320A', flexShrink: 1 },

  offers: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 16 },
  offerCol: { flexDirection: 'column', gap: 6, minWidth: 0 },
  offerFill: { flexGrow: 1 },
  offerFull: { width: '100%' },
  offerHalf: { flexBasis: '46%', flexGrow: 1 },
  offerQuarter: { flexBasis: '22%', flexGrow: 1 },
  offerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  offerActionsStack: { flexDirection: 'column', alignItems: 'stretch', gap: 5 },
  actionStackedBtn: { flex: 0, width: '100%' },
  bloodBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#FDE7E4',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#B42318',
  },
  bloodBtnText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#991B1B' },
  buyFuseBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#EDE9FE',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#6D28D9',
  },
  buyFuseBloodBtn: {
    backgroundColor: '#FCE7F3',
    borderColor: '#BE185D',
  },
  buyFuseOff: { opacity: 0.48, borderBottomWidth: 1.5 },
  buyFuseText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#4C1D95' },
  buyFuseBloodText: { color: '#9D174D' },

  craftDareStrip: { flexDirection: 'row', alignItems: 'stretch', gap: 8, minHeight: 88, marginTop: 4 },
  stripTile: { flex: 1, minWidth: 0, minHeight: 88 },

  tools: { flexDirection: 'row', gap: 8, marginTop: 2 },
  toolSlot: { flex: 1, minWidth: 0 },

  odds: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  oddsLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  oddsLuck: { color: '#15703A' },
  oddsBar: { flex: 1, flexDirection: 'row', height: 21, borderRadius: 7, overflow: 'hidden', borderWidth: 1.5, borderColor: '#8C7354' },
  oddsPart: { flexBasis: 0, minWidth: 30, alignItems: 'center', justifyContent: 'center' },
  oddsPct: { fontFamily: MONO_FONT, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },

  words: { alignSelf: 'stretch' },
  wordsBtn: { alignSelf: 'center', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10 },
  wordsText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  wordsList: { padding: 12, borderRadius: 15, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderColor: '#CDB993' },

  belt: { gap: 8, backgroundColor: PAPER.creamDeep, borderRadius: 15, borderWidth: 1.5, borderColor: '#CDB993', padding: 11 },
  beltHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  beltHeadRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  beltTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  beltCount: { fontFamily: MONO_FONT, fontWeight: '900', color: '#5C4A3A', fontVariant: ['tabular-nums'] },
  fuseBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: '#EDE9FE',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#6D28D9',
  },
  fuseBtnOn: { backgroundColor: '#6D28D9', borderColor: '#4C1D95' },
  fuseBtnText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#4C1D95' },
  fuseBtnTextOn: { color: '#FFFDF7' },
  fuseHint: {
    backgroundColor: '#EDE9FE',
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: '#6D28D9',
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  fuseHintText: { fontFamily: BODY_FONT, fontWeight: '800', color: '#4C1D95', textAlign: 'center' },
  rackRows: { gap: 6 },
  slots: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  slot: { flex: 1, minWidth: 0, alignItems: 'center', gap: 4 },
  slotBtn: {
    position: 'relative',
    minHeight: 46,
    minWidth: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  slotCopied: { borderColor: '#7C3AED' },
  slotUnion: { borderColor: '#C49A3D', backgroundColor: '#FEF3C7' },
  slotFuseGlow: { borderColor: '#7C3AED', backgroundColor: '#EDE9FE' },
  slotFusePicked: { borderColor: '#15803D', backgroundColor: '#DCFCE7' },
  unionPip: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#6D28D9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
    borderColor: '#FFFDF7',
  },
  unionPipText: { fontSize: 10, fontWeight: '900', color: '#FFFDF7' },
  slotEmpty: { width: 42, height: 42, marginTop: 2, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B59B78' },
  moveRow: { flexDirection: 'row', gap: 2 },
  moveBtn: {
    width: 25,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
    borderWidth: 1.2,
    borderBottomWidth: 2.5,
    borderColor: '#BCA380',
    backgroundColor: PAPER.stickerWhite,
  },
  moveOff: { opacity: 0.3 },
  moveText: { fontSize: 11, fontWeight: '900', color: INK },
  understudy: { backgroundColor: '#EDE9FE', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 },
  understudyWarn: { backgroundColor: '#FBE7B8' },
  understudyText: { fontFamily: BODY_FONT, fontWeight: '800', color: '#5B21B6' },
  understudyTextWarn: { color: '#7A3E06' },

  plateSlot: { flex: 1, minWidth: 0, maxWidth: 300 },
});

export default LabShopView;
