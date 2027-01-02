/**
 * The Shop: three cards, as in a Treasure Chest, with their prices. Under them Roll and Auto Buy, at the bottom Build
 * and Fight, and nothing has to be scrolled to.
 *
 *  - What the floor brought is on the win screen before it (`LabWinScreen`), who comes next on the foe screen after it
 *    (`LabFoeIntro`), and what you own, luck and the words are on the Build page (`LabBuildDrawer`).
 *  - A first Shop has the cards, Roll and the way out. Auto Buy joins in the second one, and Lock and a look at
 *    the next foe once somebody knows their way around (`stage`).
 *  - Buttons that belong to one card (Info, Lock, pay with a heart) are paper tabs on its side. Info is there from the
 *    very first Shop: whoever does not know a card can always ask (`LabItemExplain`).
 *  - It is one market stall (`LabStall`): the awning and its sign on top, a wall of planks with the cards on shelves that
 *    share all the room there is, and the counter with the way on.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { CraftIcon } from '@/components/papercraft';
import Icon from '@/components/Icon';
import { RollingNumber } from '@/components/RollingNumber';
import { MotionModal } from '@/components/MotionModal';
import { DockButton, GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { SpotlightTarget } from '@/spotlight';
import { useAppActive } from '@/hooks/useAppActive';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import {
  BTN_PRESS,
  EASE,
  MS,
  SCALE,
  SHOP_AUTO,
  SPRING,
  STAGGER,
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
import { LAB_CRIMSON_DARE_MAP, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP } from './catalog';
import * as engineMod from './engine';
import {
  LAB_SHOP_SIZE,
  MAX_WEAPON_LEVEL,
  PURE_OPTICS_BLOCKED_CRAFTS,
  PURE_OPTICS_BLOCKED_WEAPONS,
  canRollLabShop,
  canUpgradeLabWeapon,
  getLabWeaponEvoBranch,
  getLabWeaponLevel,
  hasLabWeapon,
  hasNonBlastStickyPayoff,
  isRelicBlockedByPureOptics,
  labRollHearts,
  maxLabWeaponsFor,
  normalizeWeaponSlots,
  relicCount,
  resolveFloorBaseAttributes,
  targetLabBoardSize,
  unevolvedOwnedWeaponIds,
  type LabRunRuntimeState,
} from './engine';
import { HERO } from './heroRules';
import { canPayHearts, heartPrice } from './prices';
import { labWeaponBullets } from './itemBullets';
import { LabBoardForgeModal, type LabBoardForgeStamp } from './LabBoardForgeModal';
import { nextLabFoe } from './LabFoeIntro';
import { cardTabs, LabCardTab } from './LabCardTab';
import { useItemExplain } from './LabItemExplain';
import { LabItemCard, labItemInfo, LabPriceTag, LabToolButton } from './LabItemCard';
import { useFitDensity } from './useFitDensity';
import { LabPlace, LabTag } from './LabPlace';
import { LabStallNote, StallShelf, StallSign, StallWall } from './LabStall';
import { getSummitOnboardingStage, loadSummitProgress } from './progress';
import { getPureOpticsPartialPauseLabel } from './weaponUpgrades';
import type { LabRunState, LabShopOffer, LabWeaponLevel } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

const MAX_HEART_BLOCKED_IDS: ReadonlySet<string> = new Set(['immortal-bloom']);

/** Forward-compatible adapters for single-source-of-truth helpers ported by `port-engine`. */
const engineHelpers = engineMod as {
  canDuplicateShopOffer?: (run: LabRunState, offer: LabShopOffer) => boolean;
  labCraftHasEffect?: (run: LabRunState, craftId: string) => boolean;
  canPayTabbyBloodShop?: (run: LabRunState, offer: LabShopOffer) => boolean;
  tabbyBloodShopHeartCost?: (offer: LabShopOffer) => number;
  isOfferPausedByPureOptics?: (run: LabRunState, kind: LabShopOffer['kind'], itemId: string) => boolean;
};

const isOfferPausedByPureOpticsSafe = (run: LabRunState, kind: LabShopOffer['kind'], itemId: string): boolean => {
  if (relicCount(run, 'pure-optics-rig') <= 0) return false;
  // Tar Detonator only Blasts Sticky cards: with Blast paused it needs another Sticky payoff (matches `isRelicDeadForBuild`).
  if (kind === 'relic' && itemId === 'tar-detonator' && !hasNonBlastStickyPayoff(run)) return true;
  if (typeof engineHelpers.isOfferPausedByPureOptics === 'function') {
    return engineHelpers.isOfferPausedByPureOptics(run, kind, itemId);
  }
  if (kind === 'weapon') return PURE_OPTICS_BLOCKED_WEAPONS.has(itemId);
  if (kind === 'craft') return PURE_OPTICS_BLOCKED_CRAFTS.has(itemId);
  if (kind === 'relic') {
    const def = LAB_RELIC_MAP.get(itemId);
    return Boolean(def && isRelicBlockedByPureOptics(def));
  }
  return false;
};

const canDuplicateShopOfferSafe = (run: LabRunState, offer: LabShopOffer): boolean => {
  if (typeof engineHelpers.canDuplicateShopOffer === 'function') {
    return engineHelpers.canDuplicateShopOffer(run, offer);
  }
  return (run.attrs.nextRelicDuplicate ?? 0) > 0 && !offer.sold && (offer.kind === 'relic' || offer.kind === 'craft');
};

const labCraftHasEffectSafe = (run: LabRunState, craftId: string): boolean => {
  if (typeof engineHelpers.labCraftHasEffect === 'function') {
    return engineHelpers.labCraftHasEffect(run, craftId);
  }
  return true;
};

const tabbyBloodShopHeartCostSafe = (offer: LabShopOffer): number => {
  if (typeof engineHelpers.tabbyBloodShopHeartCost === 'function') {
    return engineHelpers.tabbyBloodShopHeartCost(offer);
  }
  return 1 + Math.max(0, heartPrice(offer.kind, offer.itemId));
};

const canPayTabbyBloodShopSafe = (run: LabRunState, offer: LabShopOffer): boolean => {
  if (typeof engineHelpers.canPayTabbyBloodShop === 'function') {
    return engineHelpers.canPayTabbyBloodShop(run, offer);
  }
  if (offer.sold || offer.gift || offer.price <= 0) return false;
  if (offer.kind === 'relic' && MAX_HEART_BLOCKED_IDS.has(offer.itemId)) return false;
  const cost = tabbyBloodShopHeartCostSafe(offer);
  return canPayHearts(run, offer.kind, offer.itemId, 1) && run.maxHearts - cost >= HERO.tabbyMinMaxHearts;
};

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
  buyKind: 'buy' | 'upgrade';
  buyLabel?: string;
  rollWave: number;
  reducedMotion: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ index, locked, buyStamp, buyKind, buyLabel, rollWave, reducedMotion, style, children }) => {
  const scale = useSharedValue(1);
  const ty = useSharedValue(0);
  const opacity = useSharedValue(1);
  const flashOp = useSharedValue(0);
  const stampScale = useSharedValue<number>(SHOP_AUTO.stampFrom);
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
      stampScale.value = SHOP_AUTO.stampFrom;
      stampScale.value = withSequence(
        withTiming(SHOP_AUTO.stampPop, { duration: MS.feedback, easing: EASE.enter }),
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
    const delay = reducedStaggerDelay(index, LAB_SHOP_SIZE, STAGGER.card, reducedMotion);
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
  const flashStyle = useAnimatedStyle(() => ({ opacity: flashOp.value }));
  const stampStyle = useAnimatedStyle(() => ({ transform: [{ rotate: '-5deg' }, { scale: stampScale.value }] }));

  return (
    <Animated.View style={[style, cardStyle]}>
      {children}
      <Animated.View
        pointerEvents="none"
        style={[st.buyStampOverlay, buyKind === 'upgrade' && st.buyStampUpgradeOverlay, flashStyle]}
      >
        <Animated.View style={[st.buyStampPill, buyKind === 'upgrade' && st.buyStampUpgradePill, stampStyle]}>
          <Text style={st.buyStampText}>{buyKind === 'upgrade' ? (buyLabel ?? '▲ Upgraded!') : '✓ Bought'}</Text>
        </Animated.View>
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

// ─── Props Interface ─────────────────────────────────────────────────────────

export interface LabShopViewProps {
  run: LabRunState;
  onBuyOffer: (index: number, opts?: { payWithHeart?: boolean; targetSlot?: number; buyStreak?: number }) => void;
  onToggleLock: (index: number) => void;
  onReroll: () => void;
  onAutoBuyStart?: () => void;
  onOpenEvoModal?: () => void;
  onOpenBuild: () => void;
  onNextFloor: () => void;
  onExit: () => void;
  /** Orange Tabby 9-Lives Blood Shop purchase callback (costs 1 Max Heart instead of coins). */
  onBuyWithHeart?: (offerIndex: number, opts?: { targetSlot?: number }) => void;
  /** How well this player knows the Shop: `1` sees no Lock. */
  onboardingStage?: 1 | 2 | 3;
  /** Optional Co-Op multiplayer Shop integrations (omitted in Solo runs). */
  /** A player's first Shop: the cards, Roll and the way out. */
  first?: boolean;
  /** A look at the next foe before you buy. */
  onSeeFoe?: () => void;
  /** With friends: who is done shopping already. */
  friendsWait?: string | null;
  /** Safe-area space under the pinned dock. */
  topInset?: number;
  bottomInset?: number;
}

export const LabShopView: React.FC<LabShopViewProps> = ({
  run,
  onBuyOffer,
  onToggleLock,
  onReroll,
  onAutoBuyStart,
  onOpenEvoModal,
  onOpenBuild,
  onNextFloor,
  onExit,
  onBuyWithHeart,
  onboardingStage,
  first = false,
  onSeeFoe,
  friendsWait = null,
  topInset = 0,
  bottomInset = 0,
}) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const textScale = useTextScale();
  const reducedMotion = useReducedMotion();
  const appActive = useAppActive();
  const [boughtAt, setBoughtAt] = useState(-1);
  const [pendingTilePurchase, setPendingTilePurchase] = useState<PendingTilePurchase | null>(null);
  /** Kept while `LabBoardForgeModal` plays its exit animation so it never unmounts mid-tap. */
  const [shownTilePurchase, setShownTilePurchase] = useState<PendingTilePurchase | null>(null);
  if (pendingTilePurchase && shownTilePurchase !== pendingTilePurchase) setShownTilePurchase(pendingTilePurchase);
  const tilePickHandledRef = useRef(false);
  const [autoBuying, setAutoBuying] = useState(false);
  const [ledgerEntries, setLedgerEntries] = useState<readonly AutoBuyLedgerEntry[]>([]);
  const [ledgerDoneLine, setLedgerDoneLine] = useState<string | null>(null);
  const [ledgerHidden, setLedgerHidden] = useState(false);
  const [buyStamps, setBuyStamps] = useState<readonly number[]>(() => Array.from({ length: LAB_SHOP_SIZE }, () => 0));
  const [buyKinds, setBuyKinds] = useState<readonly ('buy' | 'upgrade')[]>(() => Array.from({ length: LAB_SHOP_SIZE }, () => 'buy' as const));
  const [buyLabels, setBuyLabels] = useState<readonly (string | undefined)[]>(() => Array.from({ length: LAB_SHOP_SIZE }, () => undefined));
  const [rollPulse, setRollPulse] = useState(0);
  /** Everything Auto Buy did, on a page of its own. */
  const [notesOpen, setNotesOpen] = useState(false);
  const { explain: explainItem, forget: forgetExplain, page: explainPage } = useItemExplain({ topInset, bottomInset });
  const { explain: explainNoteItem, isOpen: notesExplainOpen, forget: forgetNoteExplain, page: notesExplainPage } = useItemExplain({ topInset, bottomInset });
  const notesModal = useModalMotion(notesOpen);
  // Android Back closes the Shop notes page (its own Info page handles Back first), never the whole climb.
  useAndroidBackHandler(() => {
    if (!notesModal.closing) setNotesOpen(false);
    return true;
  }, notesOpen && !notesExplainOpen);
  const latestRunRef = useRef(run);
  const autoBuyActiveRef = useRef(false);
  const autoBuyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoBuyCtxRef = useRef<AutoBuySessionCtx>({ paidRollsUsed: 0, stepsTaken: 0, stage: 2 });
  const autoBuyStreakRef = useRef(0);
  const autoBuyPrevSnapRef = useRef<string | null>(null);
  const ledgerStepRef = useRef(0);
  const ledgerBoughtRef = useRef(0);
  const ledgerUsedNotesRef = useRef<Set<string>>(new Set());
  const callbacksRef = useRef({ onBuyOffer, onReroll });

  const stage: 1 | 2 | 3 = useMemo(() => {
    if (first) return 1;
    if (onboardingStage) return onboardingStage;
    return getSummitOnboardingStage(loadSummitProgress(), run.difficulty);
  }, [first, onboardingStage, run.difficulty]);

  useEffect(() => {
    latestRunRef.current = run;
  }, [run]);

  useEffect(() => {
    callbacksRef.current = { onBuyOffer, onReroll };
  }, [onBuyOffer, onReroll]);

  const stopAutoBuy = useCallback(() => {
    if (autoBuyTimerRef.current !== null) {
      clearTimeout(autoBuyTimerRef.current);
      autoBuyTimerRef.current = null;
    }
    autoBuyActiveRef.current = false;
    autoBuyPrevSnapRef.current = null;
    setAutoBuying(false);
  }, []);

  const bumpBuyStamp = useCallback((idx: number, kind: 'buy' | 'upgrade' = 'buy', label?: string) => {
    setBuyStamps(prev => prev.map((n, i) => (i === idx ? n + 1 : n)));
    setBuyKinds(prev => prev.map((k, i) => (i === idx ? kind : k)));
    setBuyLabels(prev => prev.map((l, i) => (i === idx ? label : l)));
  }, []);

  const canAutoBuy = useMemo(() => canAutoBuyNow(run, stage), [run, stage]);
  const buildIdentity = useMemo(() => getAutoBuyBuildIdentity(run), [run]);
  const ledgerTotals = useMemo(() => {
    let spent = 0;
    let bought = 0;
    for (const e of ledgerEntries) {
      spent += e.coinsSpent;
      if (e.kind === 'buy' || e.kind === 'upgrade') bought += 1;
    }
    return { spent, bought };
  }, [ledgerEntries]);

  // Cancel Auto Buy cleanly on app background, floor/run switch, or unmount.
  useEffect(() => {
    if (!appActive && autoBuyActiveRef.current) stopAutoBuy();
  }, [appActive, stopAutoBuy]);

  useEffect(() => {
    stopAutoBuy();
    forgetExplain();
    forgetNoteExplain();
    setPendingTilePurchase(null);
    tilePickHandledRef.current = false;
    setLedgerEntries([]);
    setLedgerDoneLine(null);
    setLedgerHidden(false);
    ledgerStepRef.current = 0;
    ledgerBoughtRef.current = 0;
    ledgerUsedNotesRef.current.clear();
  }, [run.runId, run.floor, stopAutoBuy, forgetExplain, forgetNoteExplain]);

  useEffect(() => {
    if (!notesOpen) forgetNoteExplain();
  }, [notesOpen, forgetNoteExplain]);

  useEffect(() => () => { stopAutoBuy(); }, [stopAutoBuy]);

  const shop = run.shop;
  const maxWeapons = maxLabWeaponsFor(run);
  const nextFoe = useMemo(() => nextLabFoe(run), [run]);
  const nextFoeTraits = useMemo(
    () => resolveFloorBaseAttributes(run, nextFoe.startTraits, nextFoe.floor),
    [run, nextFoe]
  );
  const prismVeilExtraTraits = Math.max(0, nextFoeTraits.length - nextFoe.startTraits.length);
  const prismVeilActive = prismVeilExtraTraits > 0;
  const dupCharges = run.attrs.nextRelicDuplicate ?? 0;
  const hookCount = relicCount(run, 'cursed-hook');
  const activeDareDefs = useMemo(
    () => (run.activeDares ?? []).map(id => LAB_CRIMSON_DARE_MAP.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d)),
    [run.activeDares]
  );
  const glassVowActiveThisFloor = Boolean((run as LabRunRuntimeState).dareRuntime?.glassVowActiveThisFloor);
  const hasShopBanners = !first && (prismVeilActive || dupCharges > 0 || activeDareDefs.length > 0);
  const weaponSlots = useMemo(() => normalizeWeaponSlots(run), [run]);
  /** Weapons a free Evolution can still make better (never one Pure Optics Rig has paused). */
  const unevolvedWeapons = useMemo(() => {
    const opticsOn = run.relics.includes('pure-optics-rig');
    return unevolvedOwnedWeaponIds(run).filter(id => !(opticsOn && PURE_OPTICS_BLOCKED_WEAPONS.has(id)));
  }, [run]);

  // An open tile picker closes when its card is rolled away or sold.
  useEffect(() => {
    if (!pendingTilePurchase) return;
    const offer = shop?.offers[pendingTilePurchase.offerIndex];
    const craftDef = offer?.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
    if (!offer || offer.sold || craftDef?.boardTileStamp !== pendingTilePurchase.stamp) setPendingTilePurchase(null);
  }, [shop, pendingTilePurchase]);

  const purseScale = useSharedValue(1);
  const heartScale = useSharedValue(1);
  const prevCoinsRef = useRef(run.coins);
  const prevHeartsRef = useRef(run.hearts);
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

  useEffect(() => () => { cancelAnimation(heartScale); cancelAnimation(purseScale); }, [heartScale, purseScale]);

  const purseAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: purseScale.value }],
  }));
  const heartAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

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
      const stepRollHearts = labRollHearts(cur);
      const title =
        action.meta.reason === 'roll_dodged_danger'
          ? 'Dodged & Rolled'
          : action.wasFree
            ? stepRollHearts > 0
              ? 'Bone Dice Roll'
              : 'Free Roll'
            : 'Fresh Roll';
      const tag =
        stepRollHearts > 0
          ? action.wasFree
            ? `−${stepRollHearts}♥`
            : `${action.cost}¢ · −${stepRollHearts}♥`
          : action.wasFree
            ? 'Free'
            : `${action.cost}¢`;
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
        tag,
        coinsSpent: action.cost,
        tone: action.wasFree && stepRollHearts === 0 ? 'free' : 'roll',
      };
    } else {
      ledgerBoughtRef.current += 1;
      const offer = cur.shop?.offers[action.offerIndex];
      const isWeaponUp = Boolean(offer && offer.kind === 'weapon' && canUpgradeLabWeapon(cur, offer.itemId));
      const dupOffer = Boolean(offer && canDuplicateShopOfferSafe(cur, offer));
      const curLv = isWeaponUp && offer ? getLabWeaponLevel(cur, offer.itemId) : 0;
      const nextLv = (
        offer?.kind === 'weapon'
          ? isWeaponUp
            ? Math.min(MAX_WEAPON_LEVEL, curLv + (dupOffer ? 2 : 1))
            : dupOffer
              ? 2
              : 1
          : 1
      ) as LabWeaponLevel;
      const dupNewWeapon = Boolean(offer?.kind === 'weapon' && !isWeaponUp && dupOffer);
      const evoBr = offer && offer.kind === 'weapon' ? getLabWeaponEvoBranch(cur, offer.itemId) : null;
      const info = offer
        ? labItemInfo(offer.kind, offer.itemId, Boolean(evoBr), evoBr ?? 'A', nextLv)
        : null;
      const name = info?.name ?? 'Upgrade';
      const hCost = offer ? Math.max(0, heartPrice(offer.kind, offer.itemId)) : 0;
      const priceVal = offer?.price ?? 0;
      const isFree = priceVal === 0 && hCost === 0;
      const tag = isFree
        ? 'Free!'
        : priceVal === 0 && hCost > 0
          ? isWeaponUp
            ? `▲ −${hCost}♥`
            : `−${hCost}♥`
          : hCost > 0
            ? isWeaponUp
              ? `▲ ${priceVal}¢ · −${hCost}♥`
              : `${priceVal}¢ · −${hCost}♥`
            : isWeaponUp
              ? `▲ ${priceVal}¢`
              : `${priceVal}¢`;
      const displayItem = info ? { ...info, rarity: offer?.rarity ?? info.rarity } : undefined;
      ledgerEntry = {
        id: entryId,
        kind: isWeaponUp ? 'upgrade' : 'buy',
        title: isWeaponUp ? `▲ ${name} Lv ${nextLv}` : dupNewWeapon ? `${name} Lv ${nextLv}` : name,
        note: formatAutoBuyNote({
          run: cur,
          action,
          itemName: name,
          stepIndex: stepNum,
          usedKeys: ledgerUsedNotesRef.current,
        }),
        tag,
        coinsSpent: priceVal,
        item: displayItem,
        explain: displayItem
          ? {
              item: displayItem,
              ...(evoBr ? { branch: evoBr } : {}),
              ...(offer?.kind === 'weapon' ? { level: nextLv } : {}),
              ...(isWeaponUp ? { upgradeFromLevel: curLv } : {}),
            }
          : undefined,
        tone: isFree ? 'free' : isWeaponUp ? 'upgrade' : 'gold',
      };
    }
    setLedgerEntries(prev => [ledgerEntry, ...prev]);

    const cbs = callbacksRef.current;
    if (action.type === 'roll') {
      setRollPulse(n => n + 1);
      cbs.onReroll();
    } else {
      const offer = cur.shop?.offers[action.offerIndex];
      const isWeaponUp = Boolean(offer && offer.kind === 'weapon' && canUpgradeLabWeapon(cur, offer.itemId));
      const dupOffer = Boolean(offer && canDuplicateShopOfferSafe(cur, offer));
      const curLv = isWeaponUp && offer ? getLabWeaponLevel(cur, offer.itemId) : 0;
      const nextLv = (
        offer?.kind === 'weapon'
          ? isWeaponUp
            ? Math.min(MAX_WEAPON_LEVEL, curLv + (dupOffer ? 2 : 1))
            : dupOffer
              ? 2
              : 1
          : 1
      ) as LabWeaponLevel;
      const dupNewWeapon = Boolean(offer?.kind === 'weapon' && !isWeaponUp && dupOffer);
      const stampAsUpgrade = isWeaponUp || dupNewWeapon;
      autoBuyStreakRef.current += 1;
      setBoughtAt(action.offerIndex);
      bumpBuyStamp(
        action.offerIndex,
        stampAsUpgrade ? 'upgrade' : 'buy',
        stampAsUpgrade ? (nextLv >= MAX_WEAPON_LEVEL ? `MAX Lv ${MAX_WEAPON_LEVEL}!` : `▲ Lv ${nextLv}!`) : undefined
      );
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
    setPendingTilePurchase(null);
    setLedgerHidden(false);
    setLedgerDoneLine(null);
    onAutoBuyStart?.();
    autoBuyActiveRef.current = true;
    autoBuyCtxRef.current = { paidRollsUsed: 0, stepsTaken: 0, stage };
    autoBuyStreakRef.current = 0;
    autoBuyPrevSnapRef.current = null;
    setAutoBuying(true);
    executeAutoBuyStep();
  }, [executeAutoBuyStep, onAutoBuyStart, stage, stopAutoBuy]);

  const isTabbyBloodShop = Boolean(run.bloodShopHearts || run.fighter === 'Orange Tabby');
  const canPayBloodHeart = !first && isTabbyBloodShop && run.maxHearts > HERO.tabbyMinMaxHearts && run.hearts > 1 && Boolean(onBuyWithHeart);
  const knowsShop = stage >= 2;
  /** What is left between the notch and the home bar. */
  const roomH = winH - topInset - bottomInset;
  /** A phone on its side: the cards stand two by two (wide enough to read). Everywhere else they stand one above the other. */
  const across = winW > winH && roomH < 560;
  /** Tabs beside the cards (Info, Lock, a heart) take room from the words. */
  const reach = roomH - (knowsShop || canPayBloodHeart ? 50 : 0);
  const { density, fit } = useFitDensity(across ? 'snug' : winW >= 700 && reach >= 820 ? 'grand' : reach >= 800 ? 'roomy' : reach >= 730 ? 'compact' : reach >= 670 ? 'snug' : 'tight', `${winW}x${roomH}`);

  if (!shop) return null;

  const isFreeReroll = shop.freeRerollsLeft > 0;
  const rollHearts = labRollHearts(run);
  const noHeartToRoll = rollHearts > 0 && run.hearts <= rollHearts;
  // Evolutions happen only with a Free Evolution somebody earned (Elite floors, Master's Anvil).
  const canOpenEvo = Boolean(onOpenEvoModal) && unevolvedWeapons.length > 0 && run.freeEvoTokens > 0;
  const slimDock = winW < 350;
  const tagSize = winW < 360 ? 'slim' : 'normal';
  const short = roomH < 700;
  /** The smallest phones give the stall's place to the cards. */
  const tiny = roomH < 620;
  const grand = density === 'grand';
  const compact = !grand && density !== 'roomy';
  const tight = density === 'tight';
  /** The hero has something to say about what Auto Buy did. */
  const noted = !ledgerHidden && ledgerEntries.length > 0;
  const beltFullNow = weaponSlots.length >= maxWeapons;

  /** Any weapon, relic, or craft on the shelf paused by Pure Optics Rig (re-checked after every buy). */
  const isPausedByOptics = (o: (typeof shop.offers)[number]): boolean =>
    !o.sold && isOfferPausedByPureOpticsSafe(run, o.kind, o.itemId);
  /** A craft on the shelf that can no longer do anything (re-checked after every purchase on this shelf). */
  const isDeadCraft = (o: (typeof shop.offers)[number]): boolean =>
    o.kind === 'craft' && !o.sold && !labCraftHasEffectSafe(run, o.itemId);
  /** Master's Anvil only helps while a weapon is left that no free Evolution you hold can already reach. */
  const isMasterAnvilBlocked = (o: (typeof shop.offers)[number]): boolean =>
    o.kind === 'relic' && !o.sold && o.itemId === 'master-anvil' && unevolvedWeapons.length <= (run.freeEvoTokens ?? 0);
  const anvilPausedByOptics =
    unevolvedWeapons.length === 0 && run.weapons.some(id => !run.evolvedWeapons.includes(id));
  const anvilWord = unevolvedWeapons.length === 0
    ? anvilPausedByOptics
      ? 'Paused'
      : 'All evolved'
    : 'Evolve first';

  /**
   * Somebody new buys one card a Shop and fights on with a full purse. Who has bought fewer than two a Shop is told that
   * there is money for another one. Plump Pig is meant to keep coins.
   */
  const couldBuyMore =
    run.fighter !== 'Plump Pig' &&
    run.stats.shopBuys < 2 * (run.floor - 1) &&
    shop.offers.some(o => {
      if (o.sold || run.coins < o.price || isPausedByOptics(o) || isDeadCraft(o) || isMasterAnvilBlocked(o) || !canPayHearts(run, o.kind, o.itemId)) return false;
      if (o.kind === 'weapon') {
        return hasLabWeapon(run, o.itemId) ? canUpgradeLabWeapon(run, o.itemId) : !beltFullNow;
      }
      return true;
    });

  /** The card the Lock guide points at: the first one that costs too much. */
  const firstTooDear = shop.offers.findIndex(
    o => !o.sold && !o.locked && o.price > run.coins && !isPausedByOptics(o) && !isDeadCraft(o) && !isMasterAnvilBlocked(o)
  );

  const offerCard = (offer: (typeof shop.offers)[number], idx: number) => {
    const isWeapon = offer.kind === 'weapon';
    const ownedWeapon = isWeapon && hasLabWeapon(run, offer.itemId);
    const curWeaponLv = ownedWeapon ? getLabWeaponLevel(run, offer.itemId) : 0;
    const isUpgradeOffer = Boolean(isWeapon && !offer.sold && ownedWeapon && curWeaponLv < MAX_WEAPON_LEVEL);
    const isMaxedWeapon = Boolean(isWeapon && !offer.sold && ownedWeapon && curWeaponLv >= MAX_WEAPON_LEVEL);
    const evoBranch = isWeapon && ownedWeapon ? getLabWeaponEvoBranch(run, offer.itemId) : null;
    const evolved = Boolean(evoBranch);
    // Any weapon, relic, or craft paused by Pure Optics Rig (or a craft the Shop already made useless) cannot be bought.
    const pausedByOptics = isPausedByOptics(offer);
    const deadCraft = isDeadCraft(offer);
    const noUnevolvedAnvil = isMasterAnvilBlocked(offer);
    const canDuplicateOffer = !pausedByOptics && !deadCraft && !noUnevolvedAnvil && canDuplicateShopOfferSafe(run, offer);
    const isDupNewWeapon = Boolean(isWeapon && !offer.sold && !ownedWeapon && canDuplicateOffer);
    const previewLv = (
      isUpgradeOffer
        ? Math.min(MAX_WEAPON_LEVEL, curWeaponLv + (canDuplicateOffer ? 2 : 1))
        : ownedWeapon
          ? curWeaponLv
          : isDupNewWeapon
            ? 2
            : 1
    ) as LabWeaponLevel;
    const item = labItemInfo(offer.kind, offer.itemId, evolved, evoBranch ?? 'A', previewLv);
    if (!item) return null;
    const upgradeFromBullets = isUpgradeOffer
      ? labWeaponBullets(offer.itemId, evolved, evoBranch ?? 'A', curWeaponLv)
      : undefined;
    const tileStamp = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId)?.boardTileStamp : undefined;
    const canAfford = run.coins >= offer.price;
    const beltFull = isWeapon && !ownedWeapon && beltFullNow;
    const heartsShort = !offer.sold && !canPayHearts(run, offer.kind, offer.itemId);
    const canBuy = !offer.sold && canAfford && !beltFull && !isMaxedWeapon && !heartsShort && !pausedByOptics && !deadCraft && !noUnevolvedAnvil;
    const offerUsable = !offer.sold && !pausedByOptics && !deadCraft && !noUnevolvedAnvil && !isMaxedWeapon && !beltFull && !heartsShort;
    const partialPauseLabel = offerUsable
      ? getPureOpticsPartialPauseLabel(run, offer.kind, offer.itemId, evoBranch)
      : null;
    const partialPauseA11y = partialPauseLabel ? `. ${partialPauseLabel.replace(' · ', ' by ')}` : '';
    const stampAsUpgrade = isUpgradeOffer || isDupNewWeapon;
    const weaponBuyStampLabel = stampAsUpgrade
      ? previewLv >= MAX_WEAPON_LEVEL
        ? `MAX Lv ${MAX_WEAPON_LEVEL}!`
        : `▲ Lv ${previewLv}!`
      : undefined;

    const offerHeartCost = offer.sold ? 0 : Math.max(0, heartPrice(offer.kind, offer.itemId));
    const totalBloodHearts = offer.sold ? 0 : tabbyBloodShopHeartCostSafe(offer);

    // Orange Tabby pays with a heart instead (shared single source of truth with `engine.ts`).
    const heartPays =
      canPayBloodHeart &&
      !beltFull &&
      !isMaxedWeapon &&
      !pausedByOptics &&
      !deadCraft &&
      !noUnevolvedAnvil &&
      offer.bloodShopEligible !== false &&
      canPayTabbyBloodShopSafe(run, offer);

    const locked = Boolean(offer.locked) && !offer.sold;
    // Locking keeps a card for the next Shop: never offered on a card nobody could use there (unlocking always works).
    const canLock = knowsShop && !offer.sold && (locked || (!pausedByOptics && !deadCraft && !isMaxedWeapon && !noUnevolvedAnvil));
    const isFreeGift = Boolean(offer.gift) && offer.price === 0;
    const hasHookDiscount =
      !offer.gift && locked && Boolean(offer.lockedFromPrevShop) && offer.preLockPrice !== undefined && offer.preLockPrice > offer.price;
    const hasHookBonus = locked && Boolean(offer.lockedFromPrevShop) && hookCount > 0;
    const hookDiscountPct = hookCount > 0
      ? Math.round((1 - Math.pow(0.65, hookCount)) * 100)
      : hasHookDiscount && offer.preLockPrice
        ? Math.round((1 - offer.price / offer.preLockPrice) * 100)
        : 0;

    const buy = () => {
      if (offer.sold || !canBuy) return;
      stopAutoBuy();
      if (tileStamp) {
        sfx('click');
        tilePickHandledRef.current = false;
        setPendingTilePurchase({ offerIndex: idx, stamp: tileStamp, price: offer.price, payWithHeart: false });
        return;
      }
      setBoughtAt(idx);
      bumpBuyStamp(idx, stampAsUpgrade ? 'upgrade' : 'buy', weaponBuyStampLabel);
      onBuyOffer(idx);
    };

    const cardCorner = (hasHookDiscount || hasHookBonus || canDuplicateOffer) ? (
      <View style={st.offerCornerRow}>
        {(hasHookDiscount || hasHookBonus) && (
          <View testID={`lab-shop-hook-badge-${idx}`} style={st.hookPill}>
            <Text style={[st.hookPillText, { fontSize: scaleText(10.5, textScale) }]} numberOfLines={1}>
              {hasHookDiscount && hasHookBonus
                ? `−${hookDiscountPct}% · +${30 * hookCount}%`
                : hasHookDiscount
                  ? `−${hookDiscountPct}%`
                  : `+${30 * hookCount}% damage`}
            </Text>
          </View>
        )}
        {canDuplicateOffer && (
          <View testID={`lab-shop-dup-badge-${idx}`} style={st.dupPill}>
            <Text style={[st.dupPillText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>×2</Text>
          </View>
        )}
      </View>
    ) : undefined;

    const card = (
      <ShopOfferMotion
        index={idx}
        locked={locked}
        buyStamp={buyStamps[idx] ?? 0}
        buyKind={buyKinds[idx] ?? 'buy'}
        buyLabel={buyLabels[idx]}
        rollWave={shop.rerolls}
        reducedMotion={reducedMotion}
        style={st.offerFill}
      >
        <LabItemCard
          testID={`lab-shop-offer-${idx}`}
          item={{ ...item, rarity: offer.rarity }}
          layout="row"
          density={density}
          style={st.offerFill}
          evolved={evolved}
          level={isWeapon ? previewLv : undefined}
          upgradeFromLevel={isUpgradeOffer ? curWeaponLv : undefined}
          upgradeFromBullets={upgradeFromBullets}
          used={offer.sold}
          dimmed={!offer.sold && !canBuy && !heartPays}
          disabled={!canBuy}
          corner={cardCorner}
          footer={partialPauseLabel ? (
            <View testID={`lab-shop-partial-paused-${idx}`} style={[st.pausedPill, tight && st.pausedPillTight]}>
              <Text style={[st.pausedPillText, { fontSize: scaleText(tight ? 10.5 : 11.5, textScale) }]} numberOfLines={1}>
                {partialPauseLabel}
              </Text>
            </View>
          ) : undefined}
          price={
            <LabPriceTag
              testID={`lab-shop-price-${idx}`}
              slim={tight}
              big={grand}
              locked={locked}
              lockedTestID={locked ? `lab-shop-held-${idx}` : undefined}
              coins={!pausedByOptics && !deadCraft && !noUnevolvedAnvil && offer.price > 0 ? offer.price : undefined}
              strikeCoins={!pausedByOptics && !deadCraft && !noUnevolvedAnvil && hasHookDiscount ? offer.preLockPrice : undefined}
              heartCost={!pausedByOptics && !deadCraft && !noUnevolvedAnvil && !heartsShort && isFreeGift && offerHeartCost > 0 ? offerHeartCost : undefined}
              word={
                offer.sold
                  ? 'Yours'
                  : pausedByOptics
                    ? 'Paused'
                    : deadCraft
                      ? 'Full'
                      : noUnevolvedAnvil
                        ? anvilWord
                        : isMaxedWeapon
                          ? 'Max Lv 5'
                          : beltFull
                            ? 'Belt full'
                            : heartsShort
                              ? 'Low hearts'
                              : isFreeGift
                                ? 'Free'
                                : undefined
              }
              tone={offer.sold || pausedByOptics || deadCraft || noUnevolvedAnvil || beltFull || isMaxedWeapon || heartsShort ? 'quiet' : isFreeGift ? 'free' : canAfford ? 'gold' : 'cant'}
            />
          }
          onPress={buy}
          accessibilityLabel={
            offer.sold
              ? `${item.name}, yours`
              : pausedByOptics
                ? `${item.name}, paused by Pure Optics Rig`
                : deadCraft
                  ? `${item.name}, already full`
                  : noUnevolvedAnvil
                    ? unevolvedWeapons.length === 0
                      ? anvilPausedByOptics
                        ? `${item.name}, paused by Pure Optics Rig`
                        : `${item.name}, all weapons already evolved`
                      : `${item.name}, use your free Evolution first`
                    : isMaxedWeapon
                      ? `${item.name}, already at max level ${MAX_WEAPON_LEVEL}`
                      : beltFull
                        ? `${item.name}, weapon belt full`
                        : heartsShort
                          ? `${item.name}, low hearts`
                          : isUpgradeOffer
                            ? `Upgrade ${item.name} from level ${curWeaponLv} to level ${previewLv} for ${offer.price} coins${hasHookDiscount ? ` (discounted from ${offer.preLockPrice} coins)` : ''}${canDuplicateOffer ? ', duplicated times 2' : ''}${partialPauseA11y}`
                            : isFreeGift
                              ? `Take ${item.name} for free${offerHeartCost > 0 ? ` (costs ${offerHeartCost} max ${offerHeartCost === 1 ? 'heart' : 'hearts'})` : ''}${canDuplicateOffer ? ', duplicated times 2' : ''}${partialPauseA11y}`
                              : `Buy ${item.name} for ${offer.price} coins${hasHookDiscount ? ` (discounted from ${offer.preLockPrice} coins)` : ''}${canDuplicateOffer ? ', duplicated times 2' : ''}${partialPauseA11y}`
          }
        />
      </ShopOfferMotion>
    );

    const tabs = 1 + Number(canLock) + Number(heartPays);
    const smallTabs = slimDock || tight || (compact && tabs > 2);
    /** No room for a word on each: Info and Lock share a row, as pictures. */
    const shareRow = tabs > 3 || (tabs > 2 && smallTabs && textScale > 1);
    const infoTab = (
      <LabCardTab
        small={smallTabs}
        bare={shareRow}
        testID={`lab-shop-why-${idx}`}
        icon="why"
        word="Info"
        tone="why"
        onPress={() => {
          stopAutoBuy();
          explainItem({
            item: { ...item, rarity: offer.rarity },
            ...(evoBranch ? { branch: evoBranch } : {}),
            ...(isWeapon ? { level: previewLv } : {}),
            ...(isUpgradeOffer ? { upgradeFromLevel: curWeaponLv } : {}),
          });
        }}
        accessibilityLabel={`How ${item.name} works`}
      />
    );
    const lockTab = canLock && (
      <SpotlightTarget id={idx === firstTooDear ? 'lab:shop-lock' : null} style={cardTabs.slot}>
        <LabCardTab small={smallTabs} bare={shareRow} testID={`lab-shop-lock-${idx}`} icon="lock" word={locked ? 'Locked' : 'Lock'} tone={locked ? 'on' : 'plain'} selected={locked}
          onPress={() => { stopAutoBuy(); onToggleLock(idx); }}
          accessibilityLabel={locked ? `${item.name} is locked for the next Shop. Unlock it` : `Lock ${item.name} for the next Shop`} />
      </SpotlightTarget>
    );

    return (
      <View key={`slot-${idx}`} testID={`lab-shop-offer-slot-${idx}`} style={[st.offer, grand && st.offerGrand, across && st.offerAcross]}>
        <View style={st.offerCard}>
        <SpotlightTarget id={first && idx === boughtAt ? 'lab:shop-bought' : null} style={st.offerFill}>{card}</SpotlightTarget>
          <View style={[cardTabs.column, smallTabs && cardTabs.slim, shareRow && cardTabs.wide]}>
            {shareRow ? <View style={cardTabs.pair}>{infoTab}{lockTab}</View> : <>{infoTab}{lockTab}</>}
            {heartPays && (
              <LabCardTab small={smallTabs} testID={`lab-shop-buy-heart-${idx}`} icon="heart" word={`Pay ${totalBloodHearts}`} tone="heart"
                onPress={() => {
                  stopAutoBuy();
                  if (tileStamp) {
                    sfx('click');
                    tilePickHandledRef.current = false;
                    setPendingTilePurchase({ offerIndex: idx, stamp: tileStamp, price: offer.price, payWithHeart: true });
                    return;
                  }
                  setBoughtAt(idx);
                  bumpBuyStamp(idx, stampAsUpgrade ? 'upgrade' : 'buy', weaponBuyStampLabel);
                  onBuyWithHeart?.(idx);
                }}
                accessibilityLabel={
                  isUpgradeOffer
                    ? `Upgrade ${item.name} to level ${previewLv} for ${totalBloodHearts} ${totalBloodHearts === 1 ? 'heart' : 'hearts'}${canDuplicateOffer ? ', duplicated times 2' : ''}${partialPauseA11y}`
                    : `Buy ${item.name} for ${totalBloodHearts} ${totalBloodHearts === 1 ? 'heart' : 'hearts'}${canDuplicateOffer ? ', duplicated times 2' : ''}${partialPauseA11y}`
                } />
            )}
          </View>
        </View>
        <StallShelf thin={tight} joined={across} />
      </View>
    );
  };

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
            <Animated.View style={heartAnimStyle}>
              <LabTag
                icon="heart"
                value={`${run.hearts}/${run.maxHearts}`}
                label={`${run.hearts} of ${run.maxHearts} hearts`}
                hot={run.hearts <= 1}
                size={tagSize}
              />
            </Animated.View>
            <SpotlightTarget id="lab:shop-coins">
              <Animated.View style={purseAnimStyle} testID="lab-shop-coins">
                <LabTag icon="coin" label={`${run.coins} coins`} size={tagSize}>
                  <RollingNumber
                    value={run.coins}
                    format={formatCoinTotal}
                    durationMs={autoBuying ? 320 : 520}
                    popOnChange
                    style={StyleSheet.flatten([st.purseText, { fontSize: scaleText(tagSize === 'slim' ? 13 : 14, textScale) }])}
                    testID="lab-shop-coins-total"
                  />
                </LabTag>
              </Animated.View>
            </SpotlightTarget>
          </>
        }
      >
        {(!tiny || noted) && <View style={[st.stall, short && st.stallShort]}>
          <View style={[st.stallSide, short && st.stallSideShort]}><FighterAvatar character={run.fighter} size={short ? 52 : 82} mood={noted ? 'victory' : 'idle'} lightweight paperCutout showStandeeBase /></View>
          {noted ? (
            <LabStallNote entry={ledgerEntries[0]} count={ledgerEntries.length} active={autoBuying} doneLine={ledgerDoneLine} totalSpent={ledgerTotals.spent} small={short} reducedMotion={reducedMotion}
              onOpen={() => { sfx('click'); setNotesOpen(true); }} onDismiss={() => { sfx('click'); setLedgerHidden(true); }} />
          ) : (
            <>
              <StallSign text="Shop" size={short ? 20 : 27} />
              <View style={[st.stallSide, short && st.stallSideShort]}>
                {knowsShop && !first && onSeeFoe && (
                  <TactilePressable testID="lab-shop-see-foe" onPress={() => { stopAutoBuy(); onSeeFoe(); }} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    style={st.foe} accessibilityRole="button" accessibilityLabel={`Next foe: ${nextFoe.name}. See what it does`}>
                    <EnemyAvatar enemy={nextFoe.enemy} size={short ? 46 : 66} mood="idle" animate={false} lightweight paperCutout />
                    <View style={st.foeTag}><Text style={[st.foeTagText, { fontSize: scaleText(11.5, textScale) }]}>Next</Text></View>
                  </TactilePressable>
                )}
              </View>
            </>
          )}
        </View>}
      </LabPlace>

      <View style={st.shelves}>
      <StallWall />
      <ScrollView style={st.scroll} {...fit} bounces={false} contentContainerStyle={[st.content, compact && st.contentCompact, tiny && st.contentTiny, grand && st.contentGrand, across && st.contentAcross]} showsVerticalScrollIndicator={false}>
        {hasShopBanners && (
          <View style={st.shopBanners} testID="lab-shop-status-strip">
            {prismVeilActive && (
              <TactilePressable
                testID="lab-shop-prism-veil-banner"
                translateY={BTN_PRESS.smallTranslateY}
                style={[st.statusPill, st.statusPillPrism]}
                onPress={() => {
                  stopAutoBuy();
                  const pv = labItemInfo('relic', 'prism-veil');
                  if (pv) explainItem({ item: pv });
                }}
                accessibilityRole="button"
                accessibilityLabel={`Prism Veil active: plus 1 trait on Floor ${run.floor} (${nextFoeTraits.length} traits total)`}
              >
                <Icon name="lorc/third-eye" size={14} color="#6D28D9" noShadow />
                <Text style={[st.statusPillText, st.statusPillPrismText, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>
                  +1 trait next floor ({nextFoeTraits.length} traits)
                </Text>
              </TactilePressable>
            )}
            {dupCharges > 0 && (
              <TactilePressable
                testID="lab-shop-mirror-banner"
                translateY={BTN_PRESS.smallTranslateY}
                style={[st.statusPill, st.statusPillMirror]}
                onPress={() => {
                  stopAutoBuy();
                  const dm = labItemInfo('relic', 'duplicator-mirror');
                  if (dm) explainItem({ item: dm });
                }}
                accessibilityRole="button"
                accessibilityLabel={dupCharges > 1 ? `Shop Mirror active: next ${dupCharges} buys are doubled` : 'Shop Mirror active: next buy is doubled'}
              >
                <Icon name="lorc/mirror-mirror" size={14} color="#4338CA" noShadow />
                <Text style={[st.statusPillText, st.statusPillMirrorText, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>
                  {dupCharges > 1 ? `Next ${dupCharges} buys ×2` : 'Next buy ×2'}
                </Text>
              </TactilePressable>
            )}
            {activeDareDefs.map(d => {
              const glassVowCleared = d.id === 'glass_vow' && !glassVowActiveThisFloor;
              const pillLabel = glassVowCleared ? 'Glass Vow · +35%¢' : d.name;
              return (
                <TactilePressable
                  key={d.id}
                  testID={`lab-shop-dare-pill-${d.id}`}
                  translateY={BTN_PRESS.smallTranslateY}
                  style={[st.statusPill, glassVowCleared ? st.statusPillDareWon : st.statusPillDare]}
                  onPress={() => {
                    stopAutoBuy();
                    const di = labItemInfo('dare', d.id);
                    if (di) explainItem({ item: di });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={glassVowCleared ? 'Glass Vow won: +35% coins all climb' : `Active Dare: ${d.name}`}
                >
                  <Icon name={glassVowCleared ? 'delapouite/two-coins' : d.icon} size={13} color={glassVowCleared ? '#15703A' : '#FFFDF7'} noShadow />
                  <Text style={[st.statusPillText, glassVowCleared ? st.statusPillDareWonText : st.statusPillDareText, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
                    {pillLabel}
                  </Text>
                </TactilePressable>
              );
            })}
          </View>
        )}
        <SpotlightTarget id={first ? 'lab:shop-offers' : null} style={[st.offers, compact && st.offersCompact, tiny && st.offersTiny, across && st.offersAcross]}>
          {shop.offers.map(offerCard)}
        </SpotlightTarget>

        <View style={st.tools}>
          <ToolPulseWrap pulse={rollPulse} reducedMotion={reducedMotion} style={st.toolSlot}>
            <SpotlightTarget id="lab:shop-roll" style={st.toolSlot}>
              <LabToolButton
                row
                tight={tight}
                testID="lab-shop-reroll"
                craftIcon="dice"
                label={first ? 'Roll new cards' : 'Roll'}
                tone={noHeartToRoll ? 'plain' : rollHearts > 0 ? 'stop' : isFreeReroll ? 'free' : 'plain'}
                coins={isFreeReroll || noHeartToRoll ? undefined : shop.rerollCost}
                hearts={noHeartToRoll ? 0 : rollHearts}
                note={
                  noHeartToRoll
                    ? 'Low hearts'
                    : isFreeReroll
                      ? shop.freeRerollsLeft > 1
                        ? `Free ×${shop.freeRerollsLeft}`
                        : 'Free'
                      : undefined
                }
                disabled={!canRollLabShop(run)}
                onPress={() => { stopAutoBuy(); onReroll(); }}
                accessibilityLabel={
                  noHeartToRoll
                    ? `Roll new cards unavailable, low hearts (needs more than ${rollHearts} ${rollHearts === 1 ? 'heart' : 'hearts'})`
                    : isFreeReroll
                      ? `Roll new cards for free (${shop.freeRerollsLeft} free ${shop.freeRerollsLeft === 1 ? 'Roll' : 'Rolls'} left)${rollHearts > 0 ? ` and ${rollHearts} ${rollHearts === 1 ? 'heart' : 'hearts'}` : ''}`
                      : `Roll new cards for ${shop.rerollCost} coins${rollHearts > 0 ? ` and ${rollHearts} ${rollHearts === 1 ? 'heart' : 'hearts'}` : ''}`
                }
              />
            </SpotlightTarget>
          </ToolPulseWrap>
          {!first && (
            <SpotlightTarget id="lab:shop-auto-buy" style={st.toolSlot}>
              <LabToolButton
                row
                tight={tight}
                testID="lab-shop-auto-buy"
                craftIcon="wand"
                label={autoBuying ? 'Stop' : 'Auto Buy'}
                note={autoBuying ? 'Buying' : undefined}
                tone={autoBuying ? 'stop' : 'plain'}
                selected={autoBuying}
                disabled={!autoBuying && !canAutoBuy}
                onPress={handleToggleAutoBuy}
                accessibilityLabel={autoBuying ? 'Stop Auto Buy' : 'Auto Buy: automatically buy cards that fit your build and roll'}
              />
            </SpotlightTarget>
          )}
          {canOpenEvo && (
            <View style={st.toolSlot}>
              <LabToolButton row tight={tight} testID="lab-shop-open-evo" craftIcon="sparkles" label="Evolve" tone="free" note={run.freeEvoTokens > 1 ? `Free ×${run.freeEvoTokens}` : 'Free'}
                onPress={() => { stopAutoBuy(); onOpenEvoModal?.(); }} accessibilityLabel="Evolve a weapon for free" />
            </View>
          )}
        </View>
      </ScrollView>
      </View>

      <ModeDock bottomInset={bottomInset} narrow={slimDock}>
        <View style={st.dockLeft} testID="lab-shop-dock-left">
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
            label={`Fight Floor ${run.floor}`}
            sub={couldBuyMore ? 'You can buy more!' : friendsWait ?? undefined}
            leading={<CraftIcon name="swords" size={slimDock ? 28 : 38} />}
            onPress={() => { stopAutoBuy(); onNextFloor(); }}
          />
        </SpotlightTarget>
      </ModeDock>

      {/* Everything Auto Buy did in this Shop, newest first. */}
      {explainPage}
      <MotionModal visible={notesModal.rendered} interactive={!notesModal.closing} onRequestClose={() => { if (!notesExplainOpen) setNotesOpen(false); }} accessibilityLabel="Shop notes">
        <View style={[st.notesOver, { paddingTop: topInset + 14, paddingBottom: bottomInset + 14 }]} pointerEvents={notesModal.closing ? 'none' : 'auto'}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.notesDark, notesModal.backdropStyle]} />
          <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!notesExplainOpen && !notesModal.closing) setNotesOpen(false); }} accessibilityLabel="Close" />
          <Animated.View style={[st.notesPage, notesModal.panelStyle]}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              <LabAutoBuyLedger entries={ledgerEntries} build={buildIdentity} active={autoBuying} doneLine={ledgerDoneLine} totalSpent={ledgerTotals.spent} boughtCount={ledgerTotals.bought}
                reducedMotion={reducedMotion}
                onExplain={explainNoteItem}
                onDismiss={() => { if (notesModal.closing) return; sfx('click'); setNotesOpen(false); }} />
            </ScrollView>
          </Animated.View>
        </View>
        {notesExplainPage}
      </MotionModal>

      {/* The board, to pick the place of a Board Tile somebody is buying. Kept mounted through exit so taps never bleed behind it. */}
      {shownTilePurchase && (
        <LabBoardForgeModal
          visible={pendingTilePurchase !== null}
          run={run}
          fightBoardSize={targetLabBoardSize(run)}
          pendingStamp={shownTilePurchase.stamp}
          priceOverride={shownTilePurchase.price}
          payWithHeart={shownTilePurchase.payWithHeart}
          onPickSlot={slotIdx => {
            const pending = pendingTilePurchase;
            if (!pending || tilePickHandledRef.current) return;
            tilePickHandledRef.current = true;
            setPendingTilePurchase(null);
            setBoughtAt(pending.offerIndex);
            bumpBuyStamp(pending.offerIndex, 'buy');
            if (pending.payWithHeart && onBuyWithHeart) onBuyWithHeart(pending.offerIndex, { targetSlot: slotIdx });
            else onBuyOffer(pending.offerIndex, { targetSlot: slotIdx, ...(pending.payWithHeart ? { payWithHeart: true } : null) });
          }}
          onClose={() => setPendingTilePurchase(null)}
        />
      )}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  stall: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, paddingTop: 2, paddingBottom: 8, width: '100%', maxWidth: 560, alignSelf: 'center' },
  stallShort: { paddingTop: 0, paddingBottom: 2 },
  /** Both sides are as wide, so the sign stays in the middle with or without a foe. */
  stallSide: { width: 96, alignItems: 'center' },
  stallSideShort: { width: 70 },
  foe: { alignItems: 'center' },
  foeTag: { marginTop: -7, paddingHorizontal: 9, paddingVertical: 1, borderRadius: 9, backgroundColor: '#FFFDF7', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#CBB28B' },
  foeTagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  purseText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },

  shelves: { flex: 1, minHeight: 0 },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 13, paddingTop: 14, paddingBottom: 11, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  contentCompact: { paddingHorizontal: 11, paddingTop: 11, paddingBottom: 9, gap: 9 },
  contentTiny: { paddingHorizontal: 9, paddingTop: 4, paddingBottom: 3, gap: 4 },
  contentGrand: { maxWidth: 740, paddingTop: 22, paddingBottom: 18, gap: 18 },
  /** Room under Roll, so the last row always scrolls clear of the dock. */
  contentAcross: { maxWidth: 1000, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 20, gap: 9 },
  /** Three shelves share the room there is. On a very tall screen they stop growing and stand further apart. */
  offers: { flexGrow: 1, justifyContent: 'space-evenly', gap: 11 },
  offersCompact: { gap: 8 },
  offersTiny: { gap: 4 },
  /** Two cards in each row: wide enough for their words to read as lines, never letter by letter. */
  offersAcross: { flexGrow: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', justifyContent: 'center', columnGap: 10, rowGap: 9 },
  offer: { flexGrow: 1, maxHeight: 186 },
  offerGrand: { maxHeight: 268 },
  offerAcross: { flexGrow: 0, flexShrink: 0, width: '48.5%', minWidth: 0, maxHeight: 240 },
  offerCard: { flexGrow: 1, flexDirection: 'row', alignItems: 'stretch' },
  offerFill: { flex: 1, minWidth: 0, zIndex: 2 },
  offerCornerRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  hookPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: '#FEF3C7', borderWidth: 1.25, borderColor: '#B45309' },
  hookPillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#78350F', fontVariant: ['tabular-nums'] },
  dupPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: '#4338CA', borderWidth: 1.25, borderColor: '#C7D2FE' },
  dupPillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  pausedPill: { alignSelf: 'flex-start', marginTop: 3, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: '#F3ECE0', borderWidth: 1, borderColor: '#C9B390' },
  pausedPillTight: { marginTop: 2, paddingHorizontal: 6, paddingVertical: 1 },
  pausedPillText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  shopBanners: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5 },
  statusPillPrism: { backgroundColor: '#F3E8FF', borderColor: '#7C3AED' },
  statusPillMirror: { backgroundColor: '#EEF2FF', borderColor: '#4338CA' },
  statusPillDare: { backgroundColor: '#991B1B', borderColor: '#450A0A' },
  statusPillDareWon: { backgroundColor: '#ECFDF5', borderColor: '#16A34A' },
  statusPillText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900' },
  statusPillPrismText: { color: '#5B21B6' },
  statusPillMirrorText: { color: '#312E81' },
  statusPillDareText: { color: '#FFFDF7' },
  statusPillDareWonText: { color: '#15703A' },

  buyStampOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: '#D97706',
    backgroundColor: 'rgba(254, 243, 199, 0.28)',
    // In the corner: the words of the card stay readable.
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    paddingRight: 8,
    paddingBottom: 8,
    zIndex: 8,
  },
  buyStampUpgradeOverlay: { borderColor: '#15803D', backgroundColor: 'rgba(220, 252, 231, 0.42)' },
  buyStampPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: '#15803D', borderWidth: 2, borderColor: PAPER.stickerWhite },
  buyStampUpgradePill: { backgroundColor: '#15803D', borderColor: '#FEF08A' },
  buyStampText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14.5, color: '#FFFDF7' },

  tools: { flexDirection: 'row', gap: 8 },
  toolSlot: { flex: 1, minWidth: 0 },
  notesOver: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  notesDark: { backgroundColor: 'rgba(24, 17, 10, 0.74)' },
  notesPage: { width: '100%', maxWidth: 460, maxHeight: '100%' },
  dockLeft: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
  plateSlot: { flex: 1, minWidth: 0, maxWidth: 300 },
});

export default LabShopView;
