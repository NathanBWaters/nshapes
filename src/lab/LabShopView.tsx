/**
 * Summit Peak Unified 4-Card Mobile Shop (`src/lab/LabShopView.tsx`).
 *
 * Clean, dead-simple flow on 375px mobile:
 *  - Top bar: back, climb dots, hearts, and unified coin purse (+ transient wave pay delta).
 *  - Next foe (`LabNextFoe`): what it does, in its own speech bubble, and the cards you will match, as a picture.
 *  - ONE unified 4-card Shop grid (Weapons, Relics, Deck/Tile upgrades, and Risk/Dare items — all rolled & locked together;
 *    buying a Board-Tile item opens the live board grid picker right after you tap it!).
 *  - Tools row: Lock, escalating Roll, build-aware Auto Buy (500 ms beat), and Free Evolve ONLY when earned at Floor 3 / Floor 5 Elites.
 *  - Inline weapon belt (`3` Panda / `6` default / `9` Raccoon) with `⇄ Fuse` Union preview.
 *  - Bottom dock: Build (it holds the deck and the damage too) and Fight. Two things to press, so the way on is plain.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { RollingNumber } from '@/components/RollingNumber';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { DockButton, GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { AnimatedDisclosure, INK, TactilePressable } from '@/components/ui';
import { RotatingCaret } from '@/components/hudShared';
import { band, sfx } from '@/audio';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SpotlightTarget } from '@/spotlight';
import { useAppActive } from '@/hooks/useAppActive';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  BTN_PRESS,
  EASE,
  MS,
  SCALE,
  SHOP_AUTO,
  SPRING,
  STAGGER,
  exitMs,
  reducedFadeMs,
  reducedStaggerDelay,
  staySequence,
  stayTiming,
} from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import {
  AUTO_BUY_BEAT_MS,
  canAutoBuyNow,
  chooseNextAutoBuyAction,
  getAutoBuyBuildIdentity,
  type AutoBuySessionCtx,
} from './autoBuy';
import { formatAutoBuyDoneLine, formatAutoBuyNote } from './autoBuyNotes';
import { LabAutoBuyLedger, type AutoBuyLedgerEntry } from './LabAutoBuyLedger';
import { getLabEnemySquad, LAB_RARITIES, LAB_SHOP_CRAFT_MAP } from './catalog';
import { labEnemyFor } from './difficulty';
import { BRAIN_EVERY_SETS, DRACONIS_EVERY_SETS, HYDRA_RAINBOW_MULT } from './enemyEngine';
import {
  canRollLabShop,
  labRollHearts,
  computeLabLiveStats,
  getUnderstudyTargets,
  hasLabWeapon,
  maxLabWeaponsFor,
  targetLabBoardSize,
  understudyStatus,
} from './engine';
import { HERO } from './heroRules';
import { canPayHearts } from './prices';
import { LabBoardForgeModal, type LabBoardForgeStamp } from './LabBoardForgeModal';
import { LabWordList, labWordsIn } from './LabBullets';
import { LabGrowthStrip } from './LabGrowthStrip';
import { LabNextFoe } from './LabNextFoe';
import {
  LabItemArt,
  LabItemCard,
  labItemInfo,
  LabPriceTag,
  LabToolButton,
  labUnionItemInfo,
} from './LabItemCard';
import { LabPlace, LabTag } from './LabPlace';
import { getSummitOnboardingStage, loadSummitProgress } from './progress';
import {
  canBuyAndFuse,
  canFuseWeaponSlots,
  getUnionPreview,
  normalizeWeaponSlots,
  type LabComposedUnion,
} from './unions';
import type { LabRunState, LabWeaponSlot } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const WAVE_PAYOUT_SHOW_MS = 5000;
/** The last floor whose pay has been counted into the purse on screen. */
let countedPay = '';

const MAX_HEART_BLOCKED_IDS: ReadonlySet<string> = new Set(['immortal-bloom', 'high-tide']);

const formatCoinTotal = (n: number): string => `${Math.round(n)}`;

interface PendingTilePurchase {
  offerIndex: number;
  stamp: LabBoardForgeStamp;
  price: number;
  payWithHeart: boolean;
}

// ─── Shop Card, Tool & Belt Motion Wrappers (Transform + Opacity only) ──────

const ShopOfferMotion: React.FC<{
  index: number;
  locked: boolean;
  buyStamp: number;
  buyKind: 'buy' | 'fuse';
  rollWave: number;
  reducedMotion: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ index, locked, buyStamp, buyKind, rollWave, reducedMotion, style, children }) => {
  const scale = useSharedValue(1);
  const ty = useSharedValue(0);
  const opacity = useSharedValue(1);
  const flashOp = useSharedValue(0);
  const stampScale = useSharedValue(0.84);
  const prevBuy = useRef(buyStamp);
  const prevRoll = useRef(rollWave);

  useEffect(() => {
    if (buyStamp <= prevBuy.current) return;
    prevBuy.current = buyStamp;
    if (IS_TEST) return;
    if (!reducedMotion) {
      scale.value = withSequence(
        withTiming(SHOP_AUTO.buyPopScale, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.snappy)
      );
      ty.value = withSequence(
        withTiming(SHOP_AUTO.buyLiftPx, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(0, SPRING.snappy)
      );
      stampScale.value = 0.84;
      stampScale.value = withSequence(
        withTiming(1.06, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.snappy)
      );
    } else {
      stampScale.value = 1;
    }
    const fadeOut = reducedMotion ? reducedFadeMs(200) : 200;
    flashOp.value = staySequence(
      stayTiming(0.96, { duration: 48, easing: EASE.ui }),
      stayTiming(0.96, { duration: 160, easing: EASE.ui }),
      stayTiming(0, { duration: fadeOut, easing: EASE.exitSoft })
    );
  }, [buyStamp, reducedMotion, scale, ty, flashOp, stampScale]);

  useEffect(() => {
    if (rollWave <= prevRoll.current) return;
    prevRoll.current = rollWave;
    if (IS_TEST || locked) return;
    const delay = reducedStaggerDelay(index, 4, STAGGER.card, reducedMotion);
    if (reducedMotion) {
      opacity.value = 0.48;
      opacity.value = stayTiming(1, { duration: reducedFadeMs(SHOP_AUTO.rollDealMs), easing: EASE.ui });
      return;
    }
    opacity.value = SHOP_AUTO.rollStartOpacity;
    ty.value = SHOP_AUTO.rollDropPx;
    scale.value = SHOP_AUTO.rollStartScale;
    opacity.value = withDelay(delay, withTiming(1, { duration: SHOP_AUTO.rollDealMs, easing: EASE.enter }));
    ty.value = withDelay(delay, withTiming(0, { duration: SHOP_AUTO.rollDealMs, easing: EASE.enter }));
    scale.value = withDelay(delay, withTiming(1, { duration: SHOP_AUTO.rollDealMs, easing: EASE.enter }));
  }, [rollWave, locked, index, reducedMotion, opacity, ty, scale]);

  useEffect(() => () => {
    cancelAnimation(scale);
    cancelAnimation(ty);
    cancelAnimation(opacity);
    cancelAnimation(flashOp);
    cancelAnimation(stampScale);
  }, [scale, ty, opacity, flashOp, stampScale]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: ty.value }, { scale: scale.value }],
  }));
  const flashStyle = useAnimatedStyle(() => ({
    opacity: flashOp.value,
    transform: [{ scale: stampScale.value }],
  }));

  return (
    <Animated.View style={[style, cardStyle]}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[st.buyStampOverlay, buyKind === 'fuse' && st.buyStampFuseOverlay, flashStyle]}
      >
        <View style={[st.buyStampPill, buyKind === 'fuse' && st.buyStampFusePill]}>
          <Text style={st.buyStampText}>{buyKind === 'fuse' ? '⇄ Fused!' : '✓ Bought'}</Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
};

const ToolPulseWrap: React.FC<{
  pulse: number;
  reducedMotion: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ pulse, reducedMotion, style, children }) => {
  const scale = useSharedValue(1);
  const prev = useRef(pulse);

  useEffect(() => {
    if (pulse <= prev.current) return;
    prev.current = pulse;
    if (IS_TEST || reducedMotion) return;
    scale.value = withSequence(
      withTiming(SHOP_AUTO.toolPulseScale, { duration: MS.feedback, easing: EASE.ui }),
      withSpring(1, SPRING.snappy)
    );
  }, [pulse, reducedMotion, scale]);

  useEffect(() => () => { cancelAnimation(scale); }, [scale]);

  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
};

const BeltSlotMotion: React.FC<{
  joinKey: string;
  isFresh: boolean;
  reducedMotion: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ joinKey, isFresh, reducedMotion, style, children }) => {
  const scale = useSharedValue(1);
  const animatedKey = useRef<string | null>(isFresh ? null : joinKey);

  useEffect(() => {
    if (!isFresh || animatedKey.current === joinKey) {
      animatedKey.current = joinKey;
      return;
    }
    animatedKey.current = joinKey;
    if (IS_TEST || reducedMotion) return;
    scale.value = SHOP_AUTO.beltJoinScale;
    scale.value = withSpring(1, SPRING.lively);
  }, [joinKey, isFresh, reducedMotion, scale]);

  useEffect(() => () => { cancelAnimation(scale); }, [scale]);

  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
};

// ─── Props Interface ─────────────────────────────────────────────────────────

export interface LabShopViewProps {
  run: LabRunState;
  funRating: FunRating | null;
  funTags: FunTag[];
  onRateFight: (rating: FunRating | null, tags: FunTag[]) => void;
  onBuyOffer: (index: number, opts?: { payWithHeart?: boolean; targetSlot?: number; buyStreak?: number }) => void;
  onToggleLock: (index: number) => void;
  onReroll: () => void;
  onAutoBuyStart?: () => void;
  onReorderWeapon?: (fromIdx: number, toIdx: number) => void;
  onOpenEvoModal?: () => void;
  onOpenBuild: () => void;
  onNextFloor: () => void;
  onExit: () => void;
  onFuseWeapons?: (uidA: string, uidB: string) => void;
  onBuyAndFuse?: (offerIndex: number, partnerUid: string, opts?: { payWithHeart?: boolean }) => void;
  /** Orange Tabby 9-Lives Blood Shop purchase callback (costs 1 Max Heart instead of coins). */
  onBuyWithHeart?: (offerIndex: number, opts?: { targetSlot?: number }) => void;
  /** Explicit 3-stage onboarding override (`1`: clean Shop 1 · `2+`: Fuse unlocked). */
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
  onAutoBuyStart,
  onReorderWeapon,
  onOpenEvoModal,
  onOpenBuild,
  onNextFloor,
  onExit,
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
  const appActive = useAppActive();
  const [lockMode, setLockMode] = useState(false);
  const [showWords, setShowWords] = useState(false);
  const [boughtAt, setBoughtAt] = useState(-1);
  const [pendingTilePurchase, setPendingTilePurchase] = useState<PendingTilePurchase | null>(null);
  const [fuseMode, setFuseMode] = useState(false);
  const [fusePickA, setFusePickA] = useState<string | null>(null);
  const [fusePickB, setFusePickB] = useState<string | null>(null);
  const [autoBuying, setAutoBuying] = useState(false);
  const [ledgerEntries, setLedgerEntries] = useState<readonly AutoBuyLedgerEntry[]>([]);
  const [ledgerDoneLine, setLedgerDoneLine] = useState<string | null>(null);
  const [ledgerHidden, setLedgerHidden] = useState(false);
  const [buyStamps, setBuyStamps] = useState<readonly number[]>([0, 0, 0, 0]);
  const [buyKinds, setBuyKinds] = useState<readonly ('buy' | 'fuse')[]>(['buy', 'buy', 'buy', 'buy']);
  const [rollPulse, setRollPulse] = useState(0);
  const scrollRef = useRef<ScrollView | null>(null);
  const scrollViewportHRef = useRef(0);
  const offersYRef = useRef(0);
  const toolsYRef = useRef(0);
  const ledgerBoxRef = useRef({ y: 0, height: 0 });
  const autoScrollFollowRef = useRef(false);
  const latestRunRef = useRef(run);
  const autoBuyActiveRef = useRef(false);
  const autoBuyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoBuyCtxRef = useRef<AutoBuySessionCtx>({ paidRollsUsed: 0, stepsTaken: 0, stage: 2 });
  const autoBuyStreakRef = useRef(0);
  const autoBuyPrevSnapRef = useRef<string | null>(null);
  const ledgerStepRef = useRef(0);
  const ledgerBoughtRef = useRef(0);
  const ledgerUsedNotesRef = useRef<Set<string>>(new Set());
  const callbacksRef = useRef({ onBuyOffer, onBuyAndFuse, onReroll });

  const stage: 1 | 2 | 3 = useMemo(() => {
    if (first) return 1;
    if (onboardingStage) return onboardingStage;
    return getSummitOnboardingStage(loadSummitProgress(), run.difficulty);
  }, [first, onboardingStage, run.difficulty]);

  useEffect(() => {
    latestRunRef.current = run;
  }, [run]);

  useEffect(() => {
    callbacksRef.current = { onBuyOffer, onBuyAndFuse, onReroll };
  }, [onBuyOffer, onBuyAndFuse, onReroll]);

  const stopAutoBuy = useCallback(() => {
    if (autoBuyTimerRef.current !== null) {
      clearTimeout(autoBuyTimerRef.current);
      autoBuyTimerRef.current = null;
    }
    autoBuyActiveRef.current = false;
    autoBuyPrevSnapRef.current = null;
    setAutoBuying(false);
  }, []);

  const bumpBuyStamp = useCallback((idx: number, kind: 'buy' | 'fuse' = 'buy') => {
    setBuyStamps(prev => prev.map((n, i) => (i === idx ? n + 1 : n)));
    setBuyKinds(prev => prev.map((k, i) => (i === idx ? kind : k)));
  }, []);

  const canAutoBuy = useMemo(() => canAutoBuyNow(run, stage), [run, stage]);
  const buildIdentity = useMemo(() => getAutoBuyBuildIdentity(run), [run]);
  const ledgerTotals = useMemo(() => {
    let spent = 0;
    let bought = 0;
    for (const e of ledgerEntries) {
      spent += e.coinsSpent;
      if (e.kind === 'buy' || e.kind === 'buy_fuse') bought += 1;
    }
    return { spent, bought };
  }, [ledgerEntries]);

  // Cancel Auto Buy cleanly on app background, floor/run switch, or unmount.
  useEffect(() => {
    if (!appActive && autoBuyActiveRef.current) stopAutoBuy();
  }, [appActive, stopAutoBuy]);

  const scrollToFrameLedger = useCallback(
    (animated: boolean) => {
      if (IS_TEST || !autoScrollFollowRef.current) return;
      const vpH = scrollViewportHRef.current;
      const { y: ledY, height: ledH } = ledgerBoxRef.current;
      if (vpH <= 0 || ledY <= 0 || ledH <= 0) return;
      const minY = Math.max(0, offersYRef.current - 6);
      const wantBottomY = ledY + ledH - vpH + 14;
      // Never scroll the Tools row (Stop button) off the top of the screen while Auto Buy is running!
      const maxTopY = toolsYRef.current > 0 ? Math.max(minY, toolsYRef.current - 8) : wantBottomY;
      const targetY = Math.max(minY, Math.min(maxTopY, wantBottomY));
      scrollRef.current?.scrollTo({ y: targetY, animated: animated && !reducedMotion });
    },
    [reducedMotion]
  );

  useEffect(() => {
    stopAutoBuy();
    autoScrollFollowRef.current = false;
    setLedgerEntries([]);
    setLedgerDoneLine(null);
    setLedgerHidden(false);
    ledgerStepRef.current = 0;
    ledgerBoughtRef.current = 0;
    ledgerUsedNotesRef.current.clear();
  }, [run.runId, run.floor, stopAutoBuy]);

  useEffect(() => () => { stopAutoBuy(); }, [stopAutoBuy]);

  const shop = run.shop;
  const maxWeapons = maxLabWeaponsFor(run);
  const [pointed] = useState(() =>
    (shop?.offers ?? []).findIndex(
      o => !o.sold && o.price <= run.coins && (o.kind !== 'weapon' || run.weapons.length < maxWeapons)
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
  const peakBossPreview = useMemo(() => {
    if (first || run.floor >= 6) return null;
    const boss = labEnemyFor(6, run.difficulty, {
      seed: run.seed,
      slug: run.selectedBossSlug,
      traitPlan: run.floorTraitPlan,
    });
    const rule =
      boss.abilityId === 'boss_tri_hydra'
        ? `Rainbows +${Math.round((HYDRA_RAINBOW_MULT - 1) * 100)}%`
        : boss.abilityId === 'boss_all_brains'
          ? `Brain every ${BRAIN_EVERY_SETS} Sets`
          : boss.abilityId === 'boss_chrono_zero'
            ? 'Fast clock +40% / Freeze'
            : boss.abilityId === 'boss_void_maw'
              ? 'Eats cards · Stall −2♥'
              : boss.abilityId === 'boss_quill_star'
                ? '3 crystals block hits'
                : boss.abilityId === 'boss_draconis'
                  ? `Shifts traits every ${DRACONIS_EVERY_SETS} Sets`
                  : boss.ability?.name ?? '';
    return {
      name: boss.name,
      rule,
      icon: boss.ability?.icon ?? 'lorc/crown',
      accent: boss.ability?.accent ?? '#5B21B6',
    };
  }, [first, run.floor, run.difficulty, run.seed, run.selectedBossSlug, run.floorTraitPlan]);

  const weaponSlots: LabWeaponSlot[] = useMemo(() => normalizeWeaponSlots(run), [run]);
  const unevolvedWeapons = useMemo(() => {
    const owned = new Set<string>();
    for (const sl of weaponSlots) {
      owned.add(sl.id);
      if (sl.unionPartnerId) owned.add(sl.unionPartnerId);
    }
    return [...owned].filter(id => !run.evolvedWeapons.includes(id));
  }, [weaponSlots, run.evolvedWeapons]);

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

  // Keep transient Shop selection state coherent if offers reroll/sell or belt slots change externally.
  useEffect(() => {
    if (pendingTilePurchase) {
      const offer = shop?.offers[pendingTilePurchase.offerIndex];
      const craftDef = offer?.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
      if (!offer || offer.sold || craftDef?.boardTileStamp !== pendingTilePurchase.stamp) {
        setPendingTilePurchase(null);
      }
    }
    if (fusePickA && !weaponSlots.some(s => s.uid === fusePickA)) {
      setFusePickA(null);
      setFusePickB(null);
    } else if (fusePickB && !weaponSlots.some(s => s.uid === fusePickB)) {
      setFusePickB(null);
    }
    if (fuseMode && beltFusePairs.length === 0) {
      setFuseMode(false);
    }
  }, [shop, pendingTilePurchase, fusePickA, fusePickB, fuseMode, weaponSlots, beltFusePairs.length]);

  const lastVic = run.lastVictory;
  const coinReward = lastVic?.coinReward ?? 0;
  const victoryKey = lastVic ? `${run.runId}-f${lastVic.floor}` : '';
  const [paying] = useState(() => Boolean(lastVic && coinReward > 0 && countedPay !== victoryKey && run.coins === lastVic.coinsAfterReward));
  const [counted, setCounted] = useState(() => IS_TEST || reducedMotion || !paying);
  const [payShown, setPayShown] = useState(paying);
  const untouched = run.coins === lastVic?.coinsAfterReward;
  const purse = counted || !untouched ? run.coins : lastVic?.coinsBeforeReward ?? run.coins;
  const purseScale = useSharedValue(1);
  const heartScale = useSharedValue(1);
  const payOp = useSharedValue(1);
  const prevCoinsRef = useRef(run.coins);
  const prevHeartsRef = useRef(run.hearts);
  const [initialBeltKeys] = useState<ReadonlySet<string>>(
    () => new Set(weaponSlots.map(s => `${s.uid}:${s.unionId ?? ''}`))
  );

  useEffect(() => {
    if (run.coins < prevCoinsRef.current && !IS_TEST && !reducedMotion) {
      purseScale.value = withSequence(
        withTiming(SHOP_AUTO.toolPulseScale, { duration: MS.feedback, easing: EASE.ui }),
        withSpring(1, SPRING.snappy)
      );
    }
    prevCoinsRef.current = run.coins;
  }, [run.coins, reducedMotion, purseScale]);

  useEffect(() => {
    if (run.hearts > prevHeartsRef.current && !IS_TEST && !reducedMotion) {
      heartScale.value = withSequence(
        withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.snappy)
      );
    }
    prevHeartsRef.current = run.hearts;
  }, [run.hearts, reducedMotion, heartScale]);

  useEffect(() => () => { cancelAnimation(heartScale); }, [heartScale]);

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
  const heartAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));
  const payStyle = useAnimatedStyle(() => ({ opacity: payOp.value }));

  const executeAutoBuyStep = useCallback(() => {
    if (!autoBuyActiveRef.current) return;
    const cur = latestRunRef.current;
    const snap = `${cur.coins}:${cur.hearts}:${cur.stats.shopBuys}:${cur.stats.shopRerolls}:${cur.shop?.rerolls ?? 0}`;
    if (autoBuyPrevSnapRef.current !== null && autoBuyPrevSnapRef.current === snap) {
      stopAutoBuy();
      return;
    }
    const action = chooseNextAutoBuyAction(cur, autoBuyCtxRef.current);
    if (!action) {
      stopAutoBuy();
      if (ledgerStepRef.current > 0) {
        setLedgerDoneLine(
          formatAutoBuyDoneLine({
            run: cur,
            boughtCount: ledgerBoughtRef.current,
          })
        );
      }
      return;
    }
    autoBuyPrevSnapRef.current = snap;
    autoBuyCtxRef.current = {
      ...autoBuyCtxRef.current,
      stepsTaken: autoBuyCtxRef.current.stepsTaken + 1,
      paidRollsUsed:
        action.type === 'roll' && (cur.shop?.freeRerollsLeft ?? 0) <= 0
          ? autoBuyCtxRef.current.paidRollsUsed + 1
          : autoBuyCtxRef.current.paidRollsUsed,
    };

    const stepNum = ledgerStepRef.current + 1;
    ledgerStepRef.current = stepNum;
    const entryId = `${cur.runId}-f${cur.floor}-s${stepNum}`;
    let ledgerEntry: AutoBuyLedgerEntry;

    if (action.type === 'roll') {
      const title =
        action.meta.reason === 'roll_dodged_danger'
          ? 'Dodged & Rolled'
          : action.wasFree
            ? 'Free Roll'
            : 'Fresh Roll';
      ledgerEntry = {
        id: entryId,
        kind: 'roll',
        title,
        note: formatAutoBuyNote({
          run: cur,
          action,
          itemName: title,
          stepIndex: stepNum,
          usedKeys: ledgerUsedNotesRef.current,
        }),
        tag: action.wasFree ? 'Free' : `${action.cost}¢`,
        coinsSpent: action.cost,
        tone: action.wasFree ? 'free' : 'roll',
      };
    } else if (action.type === 'buy_fuse') {
      ledgerBoughtRef.current += 1;
      const offer = cur.shop?.offers[action.offerIndex];
      const info = offer ? labItemInfo(offer.kind, offer.itemId) : null;
      const unionTitle = action.meta.unionName ?? info?.name ?? 'Union';
      ledgerEntry = {
        id: entryId,
        kind: 'buy_fuse',
        title: `⇄ ${unionTitle}`,
        note: formatAutoBuyNote({
          run: cur,
          action,
          itemName: unionTitle,
          stepIndex: stepNum,
          usedKeys: ledgerUsedNotesRef.current,
        }),
        tag: action.totalCost > 0 ? `⇄ ${action.totalCost}¢` : '⇄ Fused',
        coinsSpent: action.totalCost,
        item: info ? { ...info, rarity: offer?.rarity ?? info.rarity } : undefined,
        tone: 'fuse',
      };
    } else {
      ledgerBoughtRef.current += 1;
      const offer = cur.shop?.offers[action.offerIndex];
      const info = offer ? labItemInfo(offer.kind, offer.itemId) : null;
      const name = info?.name ?? 'Upgrade';
      const isFree = Boolean(offer?.gift || (offer?.price ?? 0) === 0);
      ledgerEntry = {
        id: entryId,
        kind: 'buy',
        title: name,
        note: formatAutoBuyNote({
          run: cur,
          action,
          itemName: name,
          stepIndex: stepNum,
          usedKeys: ledgerUsedNotesRef.current,
        }),
        tag: isFree ? 'Free!' : `${offer?.price ?? 0}¢`,
        coinsSpent: offer?.price ?? 0,
        item: info ? { ...info, rarity: offer?.rarity ?? info.rarity } : undefined,
        tone: isFree ? 'free' : 'gold',
      };
    }
    setLedgerEntries(prev => [ledgerEntry, ...prev]);

    const cbs = callbacksRef.current;
    if (action.type === 'roll') {
      setRollPulse(n => n + 1);
      cbs.onReroll();
    } else if (action.type === 'buy_fuse') {
      autoBuyStreakRef.current += 1;
      setBoughtAt(action.offerIndex);
      bumpBuyStamp(action.offerIndex, 'fuse');
      cbs.onBuyAndFuse?.(action.offerIndex, action.partnerUid);
    } else {
      autoBuyStreakRef.current += 1;
      setBoughtAt(action.offerIndex);
      bumpBuyStamp(action.offerIndex, 'buy');
      cbs.onBuyOffer(action.offerIndex, {
        ...(action.targetSlot !== undefined ? { targetSlot: action.targetSlot } : null),
        buyStreak: autoBuyStreakRef.current,
      });
    }

    autoBuyTimerRef.current = setTimeout(executeAutoBuyStep, AUTO_BUY_BEAT_MS);
  }, [bumpBuyStamp, stopAutoBuy]);

  const handleToggleAutoBuy = useCallback(() => {
    if (autoBuyActiveRef.current) {
      sfx('click');
      stopAutoBuy();
      if (ledgerStepRef.current > 0) {
        setLedgerDoneLine('Paused — the shelf is all yours!');
      }
      return;
    }
    const cur = latestRunRef.current;
    if (!canAutoBuyNow(cur, stage)) return;
    setLockMode(false);
    setFuseMode(false);
    setPendingTilePurchase(null);
    setPayShown(false);
    setLedgerHidden(false);
    setLedgerDoneLine(null);
    onAutoBuyStart?.();
    autoBuyActiveRef.current = true;
    autoScrollFollowRef.current = true;
    autoBuyCtxRef.current = { paidRollsUsed: 0, stepsTaken: 0, stage };
    autoBuyStreakRef.current = 0;
    autoBuyPrevSnapRef.current = null;
    setAutoBuying(true);
    // Start framed cleanly on the offer cards + tools; as Shop Notes unfolds below Tools,
    // `scrollToFrameLedger` glides down so the newest rationale stays cleanly in view!
    if (!IS_TEST && offersYRef.current > 0) {
      scrollRef.current?.scrollTo({ y: Math.max(0, offersYRef.current - 6), animated: false });
    }
    executeAutoBuyStep();
  }, [executeAutoBuyStep, onAutoBuyStart, stage, stopAutoBuy]);

  if (!shop) return null;

  const activeOffers = shop.offers.filter(o => !o.sold);
  const words = labWordsIn(activeOffers.flatMap(o => labItemInfo(o.kind, o.itemId)?.bullets ?? []));
  if (
    stage >= 2 &&
    onBuyAndFuse &&
    activeOffers.some(o => o.kind === 'weapon' && canBuyAndFuse(run, o.itemId, o.price).eligible) &&
    !words.includes('fuse')
  ) {
    words.push('fuse');
  }
  const isFreeReroll = shop.freeRerollsLeft > 0;
  const effectiveRerollCost = isFreeReroll ? 0 : shop.rerollCost;
  const rollHearts = labRollHearts(run);
  const noHeartToRoll = rollHearts > 0 && run.hearts <= rollHearts;
  // Evolutions happen ONLY via earned Free Evolution Sparks (Floor 3 Elite, Floor 5 Elite, Endless Elites, or Master's Anvil at Floor 3+)!
  const hasFreeEvo = run.freeEvoTokens > 0;
  const canOpenEvo = Boolean(onOpenEvoModal) && unevolvedWeapons.length > 0 && hasFreeEvo;

  const isTabbyBloodShop = Boolean(run.bloodShopHearts || run.fighter === 'Orange Tabby');
  const canPayBloodHeart = isTabbyBloodShop && run.maxHearts > HERO.tabbyMinMaxHearts && run.hearts > 1 && Boolean(onBuyWithHeart);
  const fightBoardSize = targetLabBoardSize(run);

  const narrow = winW < 380;
  /** Two things share the dock, so only the smallest phones need the small ones. */
  const slimDock = winW < 350;
  /** The tools (Lock, Roll, Auto Buy, Evolve) stack icon-over-label on phones and sit side-by-side on wider views. */
  const coreToolCount = first ? 2 : 3;
  const evoInOwnRow = canOpenEvo && winW < 440;
  const inlineToolCount = coreToolCount + (canOpenEvo && !evoInOwnRow ? 1 : 0);
  const toolsInRow = inlineToolCount <= 3 ? winW >= 360 : winW >= 500;
  const tightTools = !toolsInRow && inlineToolCount >= 4 && winW < 365;
  const tagSize = winW < 360 ? 'slim' : 'normal';
  const wide = winW >= 760;
  const short = winH < 700;
  const beltFullNow = weaponSlots.length >= maxWeapons;
  const understudy = understudyStatus(run);
  const copied = new Set(getUnderstudyTargets(run));
  const pointAt = first && winH < 780 ? pointed : -1;
  const canPoint = first && pointed >= 0;
  const canReorder = Boolean(onReorderWeapon) && weaponSlots.length >= 2 && hasLabWeapon(run, 'understudy');

  const handleToggleFuseMode = () => {
    stopAutoBuy();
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
    const joinKey = `${slot.uid}:${slot.unionId ?? ''}`;
    const isFresh = !initialBeltKeys.has(joinKey);
    return (
      <BeltSlotMotion key={`belt-slot-${i}`} joinKey={joinKey} isFresh={isFresh} reducedMotion={reducedMotion} style={st.slot}>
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
                  onPress={() => { stopAutoBuy(); onReorderWeapon?.(i, i + step); }}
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
      </BeltSlotMotion>
    );
  };

  /**
   * Somebody new buys one card a Shop and fights on with a full purse. Who has bought fewer than two a Shop is told that
   * there is money for another one. Plump Pig is meant to keep coins.
   */
  const couldBuyMore =
    run.fighter !== 'Plump Pig' &&
    run.stats.shopBuys < 2 * (run.floor - 1) &&
    shop.offers.some(o => !o.sold && run.coins >= o.price && !(o.kind === 'weapon' && beltFullNow) && canPayHearts(run, o.kind, o.itemId));

  return (
    <View style={st.root} testID="lab-shop-view">
      <LabPlace
        place="stall"
        topInset={topInset}
        onBack={() => { stopAutoBuy(); onExit(); }}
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
                size={tagSize}
              />
            )}
            <Animated.View style={heartAnimStyle}>
              <LabTag
                icon="heart"
                value={run.hearts}
                label={`${run.hearts} of ${run.maxHearts} hearts`}
                hot={run.hearts <= 1}
                size={tagSize}
              />
            </Animated.View>
            <SpotlightTarget id="lab:shop-coins">
              <Animated.View style={purseAnimStyle} testID="lab-shop-coins">
                <LabTag icon="coin" label={`${run.coins} coins`} size={tagSize}>
                  <RollingNumber
                    value={purse}
                    format={formatCoinTotal}
                    durationMs={autoBuying ? 320 : 520}
                    popOnChange
                    style={StyleSheet.flatten([st.purseText, { fontSize: scaleText(tagSize === 'slim' ? 13 : 14, textScale) }])}
                    testID="lab-shop-coins-total"
                  />
                </LabTag>
                {showPay && (
                  <Animated.View style={[st.earned, tagSize === 'slim' && st.earnedSlim, payStyle]} testID="lab-shop-coin-earned">
                    <Text style={[st.earnedText, { fontSize: scaleText(14, textScale) }]}>+{coinReward}</Text>
                  </Animated.View>
                )}
              </Animated.View>
            </SpotlightTarget>
          </>
        }
      >
        <LabNextFoe run={run} foe={nextEnemy} short={short} narrow={winW < 360} coop={Boolean(coopBanner)} />
      </LabPlace>

      <ScrollView
        ref={scrollRef}
        style={st.scroll}
        contentContainerStyle={[st.content, wide && st.contentWide]}
        onLayout={e => { scrollViewportHRef.current = e.nativeEvent.layout.height; }}
        onScrollBeginDrag={() => { autoScrollFollowRef.current = false; }}
        showsVerticalScrollIndicator={false}
      >
        {coopBanner}
        {coopComparisonCard}

        {!!lastVic?.grew?.length && <LabGrowthStrip grew={lastVic.grew} play={paying && !IS_TEST && !reducedMotion} />}

        {peakBossPreview && (
          <View
            style={st.peakBossBar}
            testID="lab-shop-peak-boss-preview"
            accessible
            accessibilityLabel={`Floor 6 Peak Boss: ${peakBossPreview.name}. ${peakBossPreview.rule}`}
          >
            <Icon name={peakBossPreview.icon} size={14} color={peakBossPreview.accent} noShadow />
            <Text style={[st.peakBossText, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>
              <Text style={st.peakBossLead}>Floor 6 Boss: </Text>
              {peakBossPreview.name}
              {peakBossPreview.rule ? ` · ${peakBossPreview.rule}` : ''}
            </Text>
          </View>
        )}

        {lockMode && (
          <View style={st.lockNote} testID="lab-lock-mode-banner">
            <CraftIcon name="lock" size={18} />
            <Text style={[st.lockNoteText, { fontSize: scaleText(13.5, textScale) }]}>Tap a card to keep it for the next Shop</Text>
          </View>
        )}

        <View onLayout={e => { offersYRef.current = e.nativeEvent.layout.y; }}>
        <SpotlightTarget id={canPoint && pointAt < 0 ? 'lab:shop-offers' : null} scrollRef={scrollRef} style={st.offers}>
          {shop.offers.map((offer, idx) => {
            const item = labItemInfo(offer.kind, offer.itemId);
            if (!item) return null;
            const craftDef = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
            const tileStamp = craftDef?.boardTileStamp;
            const canAfford = run.coins >= offer.price;
            const beltFull = item.kind === 'weapon' && beltFullNow;
            const heartsShort = !offer.sold && !canPayHearts(run, offer.kind, offer.itemId);
            const canBuy = !offer.sold && canAfford && !beltFull && !heartsShort;
            const picking = lockMode && !offer.sold;
            const place = wide ? st.offerQuarter : winW >= 340 ? st.offerHalf : st.offerFull;

            // Orange Tabby 9-Lives Blood Shop chip (never on +Max Heart items or 0¢ free items!)
            const bloodEligible =
              canPayBloodHeart &&
              !offer.sold &&
              !offer.gift &&
              offer.price > 0 &&
              !picking &&
              !beltFull &&
              offer.bloodShopEligible !== false &&
              canPayHearts(run, offer.kind, offer.itemId, 1) &&
              !(offer.kind === 'relic' && MAX_HEART_BLOCKED_IDS.has(offer.itemId));

            // Inline Buy & Fuse union chip for offered weapons (Stage 2+)
            const buyFuseCheck =
              stage >= 2 && offer.kind === 'weapon' && !offer.sold && !picking
                ? canBuyAndFuse(run, offer.itemId, offer.price)
                : null;
            const bestFuseMatch = buyFuseCheck?.eligible ? buyFuseCheck.matches[0] : null;
            const showBuyAndFuse = Boolean(bestFuseMatch && onBuyAndFuse);
            const payFuseWithHeart = Boolean(
              bestFuseMatch &&
              isTabbyBloodShop &&
              !offer.gift &&
              offer.price > 0 &&
              run.maxHearts > HERO.tabbyMinMaxHearts &&
              run.hearts > 1 &&
              run.coins < bestFuseMatch.totalCost &&
              run.coins >= bestFuseMatch.fuseFee
            );
            const canAffordBuyFuse = Boolean(
              bestFuseMatch && (bestFuseMatch.canAfford || payFuseWithHeart)
            );
            const buyFuseLabel = !bestFuseMatch
              ? ''
              : payFuseWithHeart
                ? (bestFuseMatch.fuseFee > 0 ? `⇄ Fuse (1♥+${bestFuseMatch.fuseFee})` : '⇄ Fuse (1♥)')
                : `⇄ Buy & Fuse (${bestFuseMatch.totalCost})`;

            // Render Or pay 1 heart / ⇄ Buy & Fuse as SIBLING buttons below LabItemCard (zero nested <button> DOM error!)
            const stackOfferActions = !wide && bloodEligible && showBuyAndFuse;
            const siblingActions =
              bloodEligible || showBuyAndFuse ? (
                <View style={[st.offerActions, stackOfferActions && st.offerActionsStack]}>
                  {bloodEligible && (
                    <TactilePressable
                      testID={`lab-shop-buy-heart-${idx}`}
                      translateY={BTN_PRESS.smallTranslateY}
                      onPress={() => {
                        stopAutoBuy();
                        dismissPay();
                        if (tileStamp) {
                          sfx('click');
                          setPendingTilePurchase({ offerIndex: idx, stamp: tileStamp, price: offer.price, payWithHeart: true });
                          return;
                        }
                        setBoughtAt(idx);
                        bumpBuyStamp(idx, 'buy');
                        onBuyWithHeart?.(idx);
                      }}
                      style={[st.bloodBtn, stackOfferActions && st.actionStackedBtn]}
                      accessibilityRole="button"
                      accessibilityLabel={`Buy ${item.name} for 1 heart`}
                    >
                      <Text style={[st.bloodBtnText, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>
                        Or pay 1
                      </Text>
                      <CraftIcon name="heart" size={17} />
                    </TactilePressable>
                  )}
                  {showBuyAndFuse && bestFuseMatch && (
                    <TactilePressable
                      testID={`lab-shop-buy-fuse-${idx}`}
                      translateY={BTN_PRESS.smallTranslateY}
                      disabled={!canAffordBuyFuse}
                      onPress={() => {
                        stopAutoBuy();
                        dismissPay();
                        setBoughtAt(idx);
                        bumpBuyStamp(idx, 'fuse');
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
                          ? `Buy ${item.name} with 1 heart and fuse into ${bestFuseMatch.union.name}${bestFuseMatch.fuseFee > 0 ? ` for ${bestFuseMatch.fuseFee} coins` : ''}`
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
                corner={
                  <LabPriceTag
                    testID={`lab-shop-price-${idx}`}
                    locked={!offer.sold && !picking && Boolean(offer.locked)}
                    lockedTestID={!offer.sold && Boolean(offer.locked) ? `lab-shop-held-${idx}` : undefined}
                    coins={offer.price > 0 ? offer.price : undefined}
                    word={
                      offer.sold
                        ? 'Yours'
                        : picking
                          ? offer.locked
                            ? 'Kept ✓'
                            : 'Keep'
                          : beltFull
                            ? 'Belt full'
                            : heartsShort
                              ? 'Low hearts'
                              : offer.gift
                              ? 'Free'
                              : undefined
                    }
                    tone={
                      offer.sold || ((beltFull || heartsShort) && !picking)
                        ? 'quiet'
                        : picking
                          ? offer.locked
                            ? 'saved'
                            : 'quiet'
                          : offer.locked
                            ? 'saved'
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
                  stopAutoBuy();
                  if (lockMode) onToggleLock(idx);
                  else if (canBuy) {
                    dismissPay();
                    if (tileStamp) {
                      sfx('click');
                      setPendingTilePurchase({ offerIndex: idx, stamp: tileStamp, price: offer.price, payWithHeart: false });
                      return;
                    }
                    setBoughtAt(idx);
                    bumpBuyStamp(idx, 'buy');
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
            const animatedCard = (
              <ShopOfferMotion
                index={idx}
                locked={Boolean(offer.locked)}
                buyStamp={buyStamps[idx] ?? 0}
                buyKind={buyKinds[idx] ?? 'buy'}
                rollWave={shop.rerolls}
                reducedMotion={reducedMotion}
                style={st.offerFill}
              >
                {card}
              </ShopOfferMotion>
            );
            const offerUnit = (
              <View key={`slot-${idx}`} style={[place, st.offerCol]}>
                {animatedCard}
                {siblingActions}
              </View>
            );
            if (!first) return offerUnit;
            return (
              <SpotlightTarget key={`slot-${idx}`} id={idx === pointAt ? 'lab:shop-offers' : null} scrollRef={scrollRef} style={place}>
                <SpotlightTarget id={idx === boughtAt ? 'lab:shop-bought' : null} scrollRef={scrollRef} style={[st.offerFill, st.offerCol]}>
                  {animatedCard}
                  {siblingActions}
                </SpotlightTarget>
              </SpotlightTarget>
            );
          })}
        </SpotlightTarget>
        </View>

        <View style={st.toolsWrap} onLayout={e => { toolsYRef.current = e.nativeEvent.layout.y; }}>
          <View style={[st.tools, tightTools && st.toolsTight]}>
            {!first && (
              <SpotlightTarget id="lab:shop-lock" scrollRef={scrollRef} style={st.toolSlot}>
                <LabToolButton
                  row={toolsInRow}
                  tight={tightTools}
                  testID="lab-shop-lock-mode"
                  craftIcon="lock"
                  label={lockMode ? 'Done' : 'Lock'}
                  note={lockMode ? undefined : 'Free'}
                  tone={lockMode ? 'on' : 'plain'}
                  selected={lockMode}
                  onPress={() => {
                    stopAutoBuy();
                    setFuseMode(false);
                    setLockMode(m => !m);
                  }}
                  accessibilityLabel={lockMode ? 'Done keeping cards' : 'Lock: keep cards for the next Shop'}
                />
              </SpotlightTarget>
            )}
            <ToolPulseWrap pulse={rollPulse} reducedMotion={reducedMotion} style={st.toolSlot}>
              <SpotlightTarget id="lab:shop-roll" scrollRef={scrollRef} style={st.toolFill}>
                <LabToolButton
                  row={toolsInRow}
                  tight={tightTools}
                  testID="lab-shop-reroll"
                  craftIcon="dice"
                  label="Roll"
                  tone={isFreeReroll ? 'free' : 'plain'}
                  coins={isFreeReroll || noHeartToRoll ? undefined : shop.rerollCost}
                  hearts={rollHearts}
                  note={noHeartToRoll ? 'Low hearts' : isFreeReroll ? (rollHearts > 0 ? `${rollHearts} heart${rollHearts > 1 ? 's' : ''}` : shop.freeRerollsLeft > 1 ? `Free ×${shop.freeRerollsLeft}` : 'Free') : undefined}
                  disabled={!canRollLabShop(run)}
                  onPress={() => {
                    stopAutoBuy();
                    setLockMode(false);
                    if (effectiveRerollCost > 0) dismissPay();
                    onReroll();
                  }}
                  accessibilityLabel={
                    isFreeReroll
                      ? `Roll four new cards for free (${shop.freeRerollsLeft} free rolls left)`
                      : `Roll four new cards for ${shop.rerollCost} coins${rollHearts > 0 ? ` and ${rollHearts} heart${rollHearts > 1 ? 's' : ''}` : ''}`
                  }
                />
              </SpotlightTarget>
            </ToolPulseWrap>
            <SpotlightTarget id="lab:shop-auto-buy" scrollRef={scrollRef} style={st.toolSlot}>
              <LabToolButton
                row={toolsInRow}
                tight={tightTools}
                testID="lab-shop-auto-buy"
                craftIcon="wand"
                label={autoBuying ? 'Stop' : 'Auto Buy'}
                note={autoBuying ? 'Buying' : undefined}
                tone={autoBuying ? 'stop' : 'plain'}
                selected={autoBuying}
                disabled={!autoBuying && !canAutoBuy}
                onPress={handleToggleAutoBuy}
                accessibilityLabel={
                  autoBuying
                    ? 'Stop Auto Buy'
                    : 'Auto Buy: automatically buy cards that fit your build and roll'
                }
              />
            </SpotlightTarget>
            {canOpenEvo && !evoInOwnRow && (
              <LabToolButton
                row={toolsInRow}
                tight={tightTools}
                testID="lab-shop-open-evo"
                craftIcon="sparkles"
                label="Evolve"
                tone="free"
                note={run.freeEvoTokens > 1 ? `Free ×${run.freeEvoTokens}` : 'Free'}
                onPress={() => { stopAutoBuy(); onOpenEvoModal?.(); }}
                accessibilityLabel="Evolve a weapon for free"
              />
            )}
          </View>
          {canOpenEvo && evoInOwnRow && (
            <LabToolButton
              row
              testID="lab-shop-open-evo"
              craftIcon="sparkles"
              label="Evolve a weapon"
              tone="free"
              note={run.freeEvoTokens > 1 ? `Free ×${run.freeEvoTokens}` : 'Free'}
              onPress={() => { stopAutoBuy(); onOpenEvoModal?.(); }}
              accessibilityLabel="Evolve a weapon for free"
            />
          )}
        </View>

        {!ledgerHidden && ledgerEntries.length > 0 && (
          <View
            onLayout={e => {
              ledgerBoxRef.current = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height };
              scrollToFrameLedger(ledgerEntries.length > 1);
            }}
          >
            <LabAutoBuyLedger
              entries={ledgerEntries}
              build={buildIdentity}
              active={autoBuying}
              doneLine={ledgerDoneLine}
              totalSpent={ledgerTotals.spent}
              boughtCount={ledgerTotals.bought}
              reducedMotion={reducedMotion}
              onDismiss={() => {
                sfx('click');
                autoScrollFollowRef.current = false;
                setLedgerHidden(true);
              }}
            />
          </View>
        )}

        {!first && words.length > 0 && (
          <View style={st.words}>
            <TactilePressable
              testID="lab-shop-words"
              onPress={() => {
                sfx('click');
                setShowWords(w => !w);
              }}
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

      <ModeDock bottomInset={bottomInset} narrow={slimDock}>
        <View style={[st.dockLeftGroup, slimDock && st.dockLeftGroupNarrow]} testID="lab-shop-dock-left">
          <DockButton
            testID="lab-shop-build-btn"
            compact={slimDock}
            craftIcon="briefcase"
            label="Build"
            onPress={() => { stopAutoBuy(); onOpenBuild(); }}
            accessibilityLabel="Build: everything you own, your deck and your damage"
          />
        </View>
        <SpotlightTarget id="lab:shop-fight" style={st.plateSlot}>
          <GoldPlayPlate
            testID="lab-shop-next-floor"
            narrow={slimDock}
            label={coopNextFloorLabel ?? `Fight Floor ${run.floor}`}
            labelLines={coopNextFloorLabel ? 2 : 1}
            sub={
              coopNextFloorLabel
                ? undefined
                : couldBuyMore
                  ? 'You can buy more!'
                  : (() => {
                      const count = getLabEnemySquad(nextEnemy).length;
                      return count > 1
                        ? `${count} foes · ${nextEnemy.hp.toLocaleString('en-US')} total`
                        : `${nextEnemy.hp.toLocaleString('en-US')} health`;
                    })()
            }
            selected={isCoop ? Boolean(coopNextFloorActive) : undefined}
            leading={<CraftIcon name="swords" size={slimDock ? 28 : 38} />}
            onPress={() => {
              stopAutoBuy();
              setLockMode(false);
              setFuseMode(false);
              onNextFloor();
            }}
          />
        </SpotlightTarget>
      </ModeDock>

      {/* Live board-tile picker shown ONLY right after clicking & buying a Board-Tile Shop item! */}
      {pendingTilePurchase && (
        <LabBoardForgeModal
          visible
          run={run}
          fightBoardSize={fightBoardSize}
          pendingStamp={pendingTilePurchase.stamp}
          priceOverride={pendingTilePurchase.price}
          payWithHeart={pendingTilePurchase.payWithHeart}
          onPickSlot={slotIdx => {
            const pending = pendingTilePurchase;
            setPendingTilePurchase(null);
            setBoughtAt(pending.offerIndex);
            bumpBuyStamp(pending.offerIndex, 'buy');
            if (pending.payWithHeart && onBuyWithHeart) {
              onBuyWithHeart(pending.offerIndex, { targetSlot: slotIdx });
            } else {
              onBuyOffer(pending.offerIndex, {
                targetSlot: slotIdx,
                ...(pending.payWithHeart ? { payWithHeart: true } : null),
              });
            }
          }}
          onClose={() => setPendingTilePurchase(null)}
        />
      )}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  scroll: { flex: 1 },
  content: { padding: 12, paddingTop: 13, paddingBottom: 20, gap: 12, maxWidth: 540, width: '100%', alignSelf: 'center' },
  contentWide: { maxWidth: 940 },

  purseText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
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
  earnedSlim: { top: 26 },
  earnedText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },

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
  peakBossBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F3EEFF',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  peakBossLead: { color: '#5B21B6' },
  peakBossText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },

  offers: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 12 },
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
    minHeight: 36,
    paddingVertical: 4,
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
    minHeight: 36,
    paddingVertical: 4,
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

  buyStampOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: '#D97706',
    backgroundColor: 'rgba(254, 243, 199, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 8,
  },
  buyStampFuseOverlay: {
    borderColor: '#6D28D9',
    backgroundColor: 'rgba(237, 233, 254, 0.46)',
  },
  buyStampPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#15803D',
    borderWidth: 2,
    borderColor: PAPER.stickerWhite,
  },
  buyStampFusePill: {
    backgroundColor: '#6D28D9',
  },
  buyStampText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 13,
    color: '#FFFDF7',
  },

  toolsWrap: { gap: 8, marginTop: 2 },
  tools: { flexDirection: 'row', gap: 8 },
  toolsTight: { gap: 5 },
  toolSlot: { flex: 1, minWidth: 0 },
  toolFill: { flex: 1, minWidth: 0 },

  odds: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  oddsLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  oddsLuck: { color: '#15703A' },
  oddsBar: { flex: 1, flexDirection: 'row', height: 21, borderRadius: 7, overflow: 'hidden', borderWidth: 1.5, borderColor: '#8C7354' },
  oddsPart: { flexBasis: 0, minWidth: 30, alignItems: 'center', justifyContent: 'center' },
  oddsPct: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },

  words: { alignSelf: 'stretch' },
  wordsBtn: { alignSelf: 'center', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10 },
  wordsText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  wordsList: { padding: 12, borderRadius: 15, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderColor: '#CDB993' },

  belt: { gap: 8, backgroundColor: PAPER.creamDeep, borderRadius: 15, borderWidth: 1.5, borderColor: '#CDB993', padding: 11 },
  beltHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  beltHeadRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  beltTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  beltCount: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5C4A3A', fontVariant: ['tabular-nums'] },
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

  dockLeftGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  dockLeftGroupNarrow: { gap: 3 },
  plateSlot: { flex: 1, minWidth: 0, maxWidth: 300 },
});

export default LabShopView;
