/**
 * The Shop: three cards, as in a Treasure Chest, with their prices. Under them Roll and Auto Buy, at the bottom Build
 * and Fight, and nothing has to be scrolled to.
 *
 *  - What the floor brought is on the win screen before it (`LabWinScreen`), who comes next on the foe screen after it
 *    (`LabFoeIntro`), and what you own, fusing, luck and the words are on the Build page (`LabBuildDrawer`).
 *  - A first Shop has the cards, Roll and the way out. Auto Buy joins in the second one, and Lock, Fuse and a look at
 *    the next foe once somebody knows their way around (`stage`).
 *  - Buttons that belong to one card (Lock, pay with a heart, Fuse) are paper tabs on its side.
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
import { RollingNumber } from '@/components/RollingNumber';
import { MotionModal } from '@/components/MotionModal';
import { DockButton, GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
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
import { LAB_SHOP_CRAFT_MAP } from './catalog';
import {
  LAB_SHOP_SIZE,
  canRollLabShop,
  labRollHearts,
  maxLabWeaponsFor,
  targetLabBoardSize,
} from './engine';
import { HERO } from './heroRules';
import { canPayHearts } from './prices';
import { LabBoardForgeModal, type LabBoardForgeStamp } from './LabBoardForgeModal';
import { nextLabFoe } from './LabFoeIntro';
import { fusablePairs } from './LabBuildDrawer';
import { LabItemCard, labItemInfo, LabPriceTag, LabToolButton } from './LabItemCard';
import { useFitDensity } from './useFitDensity';
import { LabPlace, LabTag } from './LabPlace';
import { LabStallNote, StallShelf, StallSign, StallWall } from './LabStall';
import { getSummitOnboardingStage, loadSummitProgress } from './progress';
import { canBuyAndFuse, normalizeWeaponSlots } from './unions';
import type { LabRunState } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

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
        style={[st.buyStampOverlay, buyKind === 'fuse' && st.buyStampFuseOverlay, flashStyle]}
      >
        <Animated.View style={[st.buyStampPill, buyKind === 'fuse' && st.buyStampFusePill, stampStyle]}>
          <Text style={st.buyStampText}>{buyKind === 'fuse' ? '⇄ Fused!' : '✓ Bought'}</Text>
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

/** One small job that belongs to one card: a picture and a word, on a paper tab that sticks out from behind it. */
const CardButton: React.FC<{
  testID: string; icon: 'lock' | 'heart' | 'recycle'; word: string; tone: 'plain' | 'on' | 'heart' | 'fuse'; disabled?: boolean; onPress: () => void; accessibilityLabel: string; selected?: boolean;
  /** On a narrow or short phone. */
  small?: boolean;
}> = ({ testID, icon, word, tone, disabled = false, onPress, accessibilityLabel, selected, small = false }) => {
  const px = small ? (word.length > 5 ? 10 : 11) : 11.5;
  const textScale = useTextScale();
  return (
    <TactilePressable testID={testID} translateY={BTN_PRESS.smallTranslateY} disabled={disabled} onPress={onPress}
      style={[st.side, small && st.sideSmall, st[`side_${tone}`], disabled && st.sideOff]} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={selected === undefined ? { disabled } : { disabled, selected }}>
      <CraftIcon name={icon} size={small ? 16 : 20} />
      <Text style={[st.sideText, st[`sideText_${tone}`], { fontSize: scaleText(px, textScale), lineHeight: Math.round(scaleText(px, textScale) * 1.2) }]} numberOfLines={1}>{word}</Text>
    </TactilePressable>
  );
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
  onBuyAndFuse?: (offerIndex: number, partnerUid: string, opts?: { payWithHeart?: boolean }) => void;
  /** Orange Tabby 9-Lives Blood Shop purchase callback (costs 1 Max Heart instead of coins). */
  onBuyWithHeart?: (offerIndex: number, opts?: { targetSlot?: number }) => void;
  /** How well this player knows the Shop: `1` sees no Lock and no Fuse. */
  onboardingStage?: 1 | 2 | 3;
  /** Optional Co-Op multiplayer Shop integrations (omitted in Solo runs). */
  isCoop?: boolean;
  /** A player's first Shop: the cards, Roll and the way out. */
  first?: boolean;
  /** A look at the next foe before you buy. */
  onSeeFoe?: () => void;
  coopBanner?: React.ReactNode;
  coopNextFloorLabel?: string;
  coopNextFloorActive?: boolean;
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
  onBuyAndFuse,
  onBuyWithHeart,
  onboardingStage,
  isCoop,
  first = false,
  onSeeFoe,
  coopBanner,
  coopNextFloorLabel,
  coopNextFloorActive,
  topInset = 0,
  bottomInset = 0,
}) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const textScale = useTextScale();
  const reducedMotion = useReducedMotion();
  const appActive = useAppActive();
  const [boughtAt, setBoughtAt] = useState(-1);
  const [pendingTilePurchase, setPendingTilePurchase] = useState<PendingTilePurchase | null>(null);
  const [autoBuying, setAutoBuying] = useState(false);
  const [ledgerEntries, setLedgerEntries] = useState<readonly AutoBuyLedgerEntry[]>([]);
  const [ledgerDoneLine, setLedgerDoneLine] = useState<string | null>(null);
  const [ledgerHidden, setLedgerHidden] = useState(false);
  const [buyStamps, setBuyStamps] = useState<readonly number[]>(() => Array.from({ length: LAB_SHOP_SIZE }, () => 0));
  const [buyKinds, setBuyKinds] = useState<readonly ('buy' | 'fuse')[]>(() => Array.from({ length: LAB_SHOP_SIZE }, () => 'buy' as const));
  const [rollPulse, setRollPulse] = useState(0);
  /** Everything Auto Buy did, on a page of its own. */
  const [notesOpen, setNotesOpen] = useState(false);
  const notesModal = useModalMotion(notesOpen);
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

  useEffect(() => {
    stopAutoBuy();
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
  const nextFoe = useMemo(() => nextLabFoe(run), [run]);
  const weaponSlots = useMemo(() => normalizeWeaponSlots(run), [run]);
  const unevolvedWeapons = useMemo(() => {
    const owned = new Set<string>();
    for (const sl of weaponSlots) {
      owned.add(sl.id);
      if (sl.unionPartnerId) owned.add(sl.unionPartnerId);
    }
    return [...owned].filter(id => !run.evolvedWeapons.includes(id));
  }, [weaponSlots, run.evolvedWeapons]);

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
  /** A phone on its side: three small cards beside each other. Everywhere else they stand one above the other. */
  const across = winW > winH && roomH < 560;
  /** Tabs beside the cards (Lock, Fuse, a heart) take room from the words. */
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
  /** Two weapons you own can become one, and you can pay for it: a mark on Build says so. */
  const canFuse = knowsShop && !first && fusablePairs(run).some(p => p.fee <= run.coins);

  /**
   * Somebody new buys one card a Shop and fights on with a full purse. Who has bought fewer than two a Shop is told that
   * there is money for another one. Plump Pig is meant to keep coins.
   */
  const couldBuyMore =
    run.fighter !== 'Plump Pig' &&
    run.stats.shopBuys < 2 * (run.floor - 1) &&
    shop.offers.some(o => !o.sold && run.coins >= o.price && !(o.kind === 'weapon' && beltFullNow) && canPayHearts(run, o.kind, o.itemId));

  /** The card the Lock guide points at: the first one that costs too much. */
  const firstTooDear = shop.offers.findIndex(o => !o.sold && !o.locked && o.price > run.coins);

  const offerCard = (offer: (typeof shop.offers)[number], idx: number) => {
    const item = labItemInfo(offer.kind, offer.itemId);
    if (!item) return null;
    const tileStamp = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId)?.boardTileStamp : undefined;
    const canAfford = run.coins >= offer.price;
    const beltFull = item.kind === 'weapon' && beltFullNow;
    const heartsShort = !offer.sold && !canPayHearts(run, offer.kind, offer.itemId);
    const canBuy = !offer.sold && canAfford && !beltFull && !heartsShort;

    // Orange Tabby pays with a heart instead (never for free cards, or for cards that give hearts).
    const heartPays =
      canPayBloodHeart &&
      !offer.sold &&
      !offer.gift &&
      offer.price > 0 &&
      !beltFull &&
      offer.bloodShopEligible !== false &&
      canPayHearts(run, offer.kind, offer.itemId, 1) &&
      !(offer.kind === 'relic' && MAX_HEART_BLOCKED_IDS.has(offer.itemId));

    const fuse = knowsShop && onBuyAndFuse && offer.kind === 'weapon' && !offer.sold ? canBuyAndFuse(run, offer.itemId, offer.price) : null;
    const match = fuse?.eligible ? fuse.matches[0] : null;
    const fuseWithHeart = Boolean(
      match &&
      isTabbyBloodShop &&
      !offer.gift &&
      offer.price > 0 &&
      run.maxHearts > HERO.tabbyMinMaxHearts &&
      run.hearts > 1 &&
      run.coins < match.totalCost &&
      run.coins >= match.fuseFee
    );
    const locked = Boolean(offer.locked) && !offer.sold;
    const canLock = knowsShop && !offer.sold;

    const buy = () => {
      if (offer.sold || !canBuy) return;
      stopAutoBuy();
      if (tileStamp) {
        sfx('click');
        setPendingTilePurchase({ offerIndex: idx, stamp: tileStamp, price: offer.price, payWithHeart: false });
        return;
      }
      setBoughtAt(idx);
      bumpBuyStamp(idx, 'buy');
      onBuyOffer(idx);
    };

    const card = (
      <ShopOfferMotion index={idx} locked={locked} buyStamp={buyStamps[idx] ?? 0} buyKind={buyKinds[idx] ?? 'buy'} rollWave={shop.rerolls} reducedMotion={reducedMotion} style={st.offerFill}>
        <LabItemCard
          testID={`lab-shop-offer-${idx}`}
          item={{ ...item, rarity: offer.rarity }}
          layout="row"
          density={density}
          style={st.offerFill}
          used={offer.sold}
          dimmed={!offer.sold && !canBuy && !heartPays && !match}
          disabled={!canBuy}
          price={
            <LabPriceTag
              testID={`lab-shop-price-${idx}`}
              slim={tight}
              big={grand}
              locked={locked}
              lockedTestID={locked ? `lab-shop-held-${idx}` : undefined}
              coins={offer.price > 0 ? offer.price : undefined}
              word={offer.sold ? 'Yours' : beltFull ? 'Belt full' : heartsShort ? 'Low hearts' : offer.gift ? 'Free' : undefined}
              tone={offer.sold || beltFull || heartsShort ? 'quiet' : offer.gift ? 'free' : canAfford ? 'gold' : 'cant'}
            />
          }
          onPress={buy}
          accessibilityLabel={offer.sold ? `${item.name}, yours` : offer.gift ? `Take ${item.name} for free` : `Buy ${item.name} for ${offer.price} coins`}
        />
      </ShopOfferMotion>
    );

    return (
      <View key={`slot-${idx}`} style={[st.offer, grand && st.offerGrand, across && st.offerAcross]}>
        <View style={st.offerCard}>
        <SpotlightTarget id={first && idx === boughtAt ? 'lab:shop-bought' : null} style={st.offerFill}>{card}</SpotlightTarget>
        {(canLock || heartPays || match) && (
          <View style={[st.sides, (slimDock || tight) && st.sidesSlim]}>
            {canLock && (
              <SpotlightTarget id={idx === firstTooDear ? 'lab:shop-lock' : null} style={st.sideSlot}>
              <CardButton small={slimDock || tight} testID={`lab-shop-lock-${idx}`} icon="lock" word={locked ? 'Locked' : 'Lock'} tone={locked ? 'on' : 'plain'} selected={locked}
                onPress={() => { stopAutoBuy(); onToggleLock(idx); }}
                accessibilityLabel={locked ? `${item.name} is locked for the next Shop. Unlock it` : `Lock ${item.name} for the next Shop`} />
              </SpotlightTarget>
            )}
            {heartPays && (
              <CardButton small={slimDock || tight} testID={`lab-shop-buy-heart-${idx}`} icon="heart" word="Pay 1" tone="heart"
                onPress={() => {
                  stopAutoBuy();
                  if (tileStamp) {
                    sfx('click');
                    setPendingTilePurchase({ offerIndex: idx, stamp: tileStamp, price: offer.price, payWithHeart: true });
                    return;
                  }
                  setBoughtAt(idx);
                  bumpBuyStamp(idx, 'buy');
                  onBuyWithHeart?.(idx);
                }}
                accessibilityLabel={`Buy ${item.name} for 1 heart`} />
            )}
            {match && (
              <CardButton small={slimDock || tight} testID={`lab-shop-buy-fuse-${idx}`} icon="recycle" word={fuseWithHeart ? `Fuse 1♥` : `Fuse ${match.totalCost}`} tone="fuse" disabled={!match.canAfford && !fuseWithHeart}
                onPress={() => {
                  stopAutoBuy();
                  setBoughtAt(idx);
                  bumpBuyStamp(idx, 'fuse');
                  onBuyAndFuse?.(idx, match.partnerSlot.uid, fuseWithHeart ? { payWithHeart: true } : undefined);
                }}
                accessibilityLabel={
                  fuseWithHeart
                    ? `Buy ${item.name} with 1 heart and fuse into ${match.union.name}${match.fuseFee > 0 ? ` for ${match.fuseFee} coins` : ''}`
                    : `Buy and fuse into ${match.union.name} for ${match.totalCost} coins`
                } />
            )}
          </View>
        )}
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
              <LabTag icon="heart" value={run.hearts} label={`${run.hearts} of ${run.maxHearts} hearts`} hot={run.hearts <= 1} size={tagSize} />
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
        {coopBanner}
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
                tone={isFreeReroll ? 'free' : 'plain'}
                coins={isFreeReroll || noHeartToRoll ? undefined : shop.rerollCost}
                hearts={rollHearts}
                note={noHeartToRoll ? 'Low hearts' : isFreeReroll ? (rollHearts > 0 ? `${rollHearts} heart${rollHearts > 1 ? 's' : ''}` : shop.freeRerollsLeft > 1 ? `Free ×${shop.freeRerollsLeft}` : 'Free') : undefined}
                disabled={!canRollLabShop(run)}
                onPress={() => { stopAutoBuy(); onReroll(); }}
                accessibilityLabel={
                  isFreeReroll
                    ? `Roll new cards for free (${shop.freeRerollsLeft} free ${shop.freeRerollsLeft === 1 ? 'Roll' : 'Rolls'} left)`
                    : `Roll new cards for ${shop.rerollCost} coins${rollHearts > 0 ? ` and ${rollHearts} heart${rollHearts > 1 ? 's' : ''}` : ''}`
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
            badge={canFuse}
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
            sub={!coopNextFloorLabel && couldBuyMore ? 'You can buy more!' : undefined}
            selected={isCoop ? Boolean(coopNextFloorActive) : undefined}
            leading={<CraftIcon name="swords" size={slimDock ? 28 : 38} />}
            onPress={() => { stopAutoBuy(); onNextFloor(); }}
          />
        </SpotlightTarget>
      </ModeDock>

      {/* Everything Auto Buy did in this Shop, newest first. */}
      <MotionModal visible={notesModal.rendered} interactive={!notesModal.closing} onRequestClose={() => setNotesOpen(false)} accessibilityLabel="Shop notes">
        <View style={[st.notesOver, { paddingTop: topInset + 14, paddingBottom: bottomInset + 14 }]} pointerEvents={notesModal.closing ? 'none' : 'auto'}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.notesDark, notesModal.backdropStyle]} />
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setNotesOpen(false)} accessibilityLabel="Close" />
          <Animated.View style={[st.notesPage, notesModal.panelStyle]}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              <LabAutoBuyLedger entries={ledgerEntries} build={buildIdentity} active={autoBuying} doneLine={ledgerDoneLine} totalSpent={ledgerTotals.spent} boughtCount={ledgerTotals.bought}
                reducedMotion={reducedMotion}
                onDismiss={() => { sfx('click'); setNotesOpen(false); }} />
            </ScrollView>
          </Animated.View>
        </View>
      </MotionModal>

      {/* The board, to pick the place of a Board Tile somebody is buying. */}
      {pendingTilePurchase && (
        <LabBoardForgeModal
          visible
          run={run}
          fightBoardSize={targetLabBoardSize(run)}
          pendingStamp={pendingTilePurchase.stamp}
          priceOverride={pendingTilePurchase.price}
          payWithHeart={pendingTilePurchase.payWithHeart}
          onPickSlot={slotIdx => {
            const pending = pendingTilePurchase;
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
  stallShort: { paddingTop: 0, paddingBottom: 5 },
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
  contentTiny: { paddingHorizontal: 9, paddingTop: 6, paddingBottom: 5, gap: 5 },
  contentGrand: { maxWidth: 740, paddingTop: 22, paddingBottom: 18, gap: 18 },
  contentAcross: { maxWidth: 1000, paddingHorizontal: 14, paddingTop: 12, gap: 9 },
  /** Three shelves share the room there is. On a very tall screen they stop growing and stand further apart. */
  offers: { flexGrow: 1, justifyContent: 'space-evenly', gap: 11 },
  offersCompact: { gap: 8 },
  offersTiny: { gap: 5 },
  offersAcross: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'center', gap: 16 },
  offer: { flexGrow: 1, maxHeight: 186 },
  offerGrand: { maxHeight: 268 },
  offerAcross: { flex: 1, minWidth: 0, maxHeight: 200 },
  offerCard: { flexGrow: 1, flexDirection: 'row', alignItems: 'stretch' },
  offerFill: { flex: 1, minWidth: 0, zIndex: 2 },

  /** Tabs stick out from behind the card. */
  sides: { zIndex: 1, width: 50, marginLeft: -5, gap: 6, paddingVertical: 8, justifyContent: 'center' },
  sidesSlim: { width: 45, paddingVertical: 5, gap: 4 },
  sideSlot: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 34, maxHeight: 58 },
  sideSmall: { minHeight: 34, paddingLeft: 5, paddingRight: 0, paddingVertical: 0, borderBottomWidth: 3 },
  side: { flexGrow: 1, flexBasis: 0, minHeight: 38, maxHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 0, paddingLeft: 5, paddingRight: 2, paddingVertical: 2, borderTopRightRadius: 13, borderBottomRightRadius: 13, borderWidth: 1.5, borderLeftWidth: 0, borderBottomWidth: 3.5 },
  side_plain: { backgroundColor: '#EAD7B2', borderColor: '#A98654' },
  side_on: { backgroundColor: '#C8641B', borderColor: '#7F3B0B' },
  side_heart: { backgroundColor: '#F7DDD2', borderColor: '#C07B6B' },
  side_fuse: { backgroundColor: '#DCCDF6', borderColor: '#7E5DBE' },
  sideOff: { opacity: 0.45 },
  sideText: { fontFamily: DISPLAY_FONT, fontWeight: '900' },
  sideText_plain: { color: INK },
  sideText_on: { color: '#FFFDF7' },
  sideText_heart: { color: '#991B1B' },
  sideText_fuse: { color: '#4C1D95' },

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
  buyStampFuseOverlay: { borderColor: '#6D28D9', backgroundColor: 'rgba(237, 233, 254, 0.46)' },
  buyStampPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: '#15803D', borderWidth: 2, borderColor: PAPER.stickerWhite },
  buyStampFusePill: { backgroundColor: '#6D28D9' },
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
