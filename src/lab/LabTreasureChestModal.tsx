/**
 * Summit Peak: the Treasure Chest you found on the floor you just won, opened on its own screen before the Shop. Pick 1 of 3.
 *
 * 4-Beat Motion Choreography (built strictly on `src/utils/motion.ts` tokens + GPU `transform`/`opacity` only):
 *   Beat 1 (f0–f14 · 0–224ms):  Dark storybook vignette dims over the painted cave (`MS.quick`); oversized papercraft
 *                               chest slams into dead center on `EASE.impact` with volume-preserving squash (`volumeScale`).
 *   Beat 2 (f15–f34 · 240–544ms): Anticipation crouch + 3-swing pressure shudder as golden light blazes from the lid seam.
 *   Beat 3 (f35 · 560ms):       DECISIVE LID EXPLOSION — hinged lid blasts open (`-52°`, `EASE.pop`), chest stretches on
 *                               `SPRING.playful`, golden sunburst + shockwave ring + 14 parabolic coins/gems erupt over dark scrim!
 *   Beat 4 (f39–f64 · 624–1024ms): Chest glides smoothly upward (`EASE.enterSoft`) while 3 rarity-tinted cards fan out
 *                               staggered (`STAGGER.item`, `EASE.popSoft`) straight from the chest's golden light.
 *   Claim Exit (160ms):         Chosen card pops triumphantly (`scale 1.06`) while siblings & backdrop exit smoothly (`exitMs`).
 *
 * Tap anywhere during Beats 1–3 to fast-forward straight to the open chest + 3 cards.
 * Full `--reduced` motion path: crisp opacity fade straight to open chest + 3 selectable cards + calm fade exit.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Icon from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { TactilePressable } from '@/components/ui';
import { band, sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  EASE,
  MS,
  SPRING,
  STAGGER,
  exitMs,
  reducedFadeMs,
  stayDelay,
  stayTiming,
  volumeScale,
} from '@/utils/motion';
import { triggerHaptic } from '@/utils/haptics';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_RELIC_MAP } from './catalog';
import {
  canUpgradeLabWeapon,
  getLabWeaponEvoBranch,
  getLabWeaponLevel,
  hasLabWeapon,
  hasNonBlastStickyPayoff,
  isOfferPausedByPureOptics,
  maxLabWeaponsFor,
  MAX_WEAPON_LEVEL,
  PURE_OPTICS_BLOCKED_WEAPONS,
  relicCount,
  unevolvedOwnedWeaponIds,
} from './engine';
import { labWeaponBullets } from './itemBullets';
import { cardTabs, LabCardTab } from './LabCardTab';
import { LabItemCard, LabPriceTag, labItemInfo } from './LabItemCard';
import { useItemExplain, type ExplainedItem } from './LabItemExplain';
import { BurstMote, type BurstMoteSpec } from './LabBurstMote';
import { canPayHearts, heartPrice } from './prices';
import { useFitDensity, type CardDensity } from './useFitDensity';
import { getPureOpticsPartialPauseLabel } from './weaponUpgrades';
import type { LabPendingTreasureChest, LabRarity, LabRunState, LabTreasureChestChoice, LabWeaponLevel } from './types';

type ChestRunLike = Pick<LabRunState, 'relics'> & Partial<Omit<LabRunState, 'relics'>>;
type ExtendedChestChoice = LabTreasureChestChoice & { branch?: 'A' | 'B' };

const resolveChestChoice = (
  raw: LabTreasureChestChoice,
  run?: ChestRunLike
): {
  resolved: ExplainedItem;
  isWeapon: boolean;
  isUpgrade: boolean;
  curLv: number;
  previewLv: LabWeaponLevel;
  evolved: boolean;
  prevBullets: ReturnType<typeof labWeaponBullets>;
} | null => {
  const choice = raw as ExtendedChestChoice;
  const isWeapon = choice.kind === 'weapon';
  const fullRun = run?.weapons ? (run as LabRunState) : undefined;
  const ownedWeapon = Boolean(fullRun && isWeapon && hasLabWeapon(fullRun, choice.itemId));
  const curLv = ownedWeapon && fullRun ? getLabWeaponLevel(fullRun, choice.itemId) : 0;
  const isUpgrade = ownedWeapon && curLv < MAX_WEAPON_LEVEL;
  const evoBranch = isWeapon
    ? (ownedWeapon && fullRun ? getLabWeaponEvoBranch(fullRun, choice.itemId) : null) ?? choice.branch ?? undefined
    : undefined;
  const evolved = Boolean(evoBranch);
  const previewLv = (isUpgrade ? curLv + 1 : ownedWeapon ? curLv : 1) as LabWeaponLevel;
  const item = labItemInfo(choice.kind, choice.itemId, evolved, evoBranch ?? 'A', previewLv);
  if (!item) return null;
  const prevBullets = isUpgrade ? labWeaponBullets(choice.itemId, evolved, evoBranch ?? 'A', curLv) : undefined;
  return {
    resolved: {
      item: { ...item, rarity: choice.rarity },
      ...(evoBranch ? { branch: evoBranch } : {}),
      ...(isWeapon ? { level: previewLv } : {}),
      ...(isUpgrade ? { upgradeFromLevel: curLv } : {}),
    },
    isWeapon,
    isUpgrade,
    curLv,
    previewLv,
    evolved,
    prevBullets,
  };
};

export interface LabTreasureChestModalProps {
  chest: LabPendingTreasureChest;
  /** Optional Treasure Map coin bonus (+20¢ per copy) granted on open (claim or skip). */
  mapBonusCoins?: number;
  /** Optional run used for weapon Lv 1–5 previews, heart-cost affordability, and Treasure Map bonus fallback. */
  run?: ChestRunLike;
  onClaimChoice: (choiceIndex: number) => void;
  onSkipForCoins: () => void;
  topInset?: number;
  bottomInset?: number;
}

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

// Exact beat timestamps (ms) matching our Motion Brief (`1f = 16ms`)
const LAND_MS = 160; // f10 — chest lands dead-center with impact squash
const SHUDDER_START_MS = 240; // f15 — pressure shudder + golden seam glow
const POP_MS = 560; // f35 — ONE decisive lid explosion + sunburst + coin fountain
const LIFT_START_MS = 624; // f39 — chest glides up to crown the 3 emerging cards
const CARDS_START_MS = 672; // f42 — 3 staggered rarity-tinted free item cards fan out
const CLAIM_EXIT_MS = exitMs(MS.move); // ~168ms snappy exit celebration (0 POP-OUT!)

const chestAuraForRarity = (rarity: LabRarity): { ray: string; glow: string; ring: string; badgeBg: string; label: string } => {
  if (rarity === 4) {
    return { ray: '#FDE047', glow: '#EF4444', ring: '#FCA5A5', badgeBg: '#B91C1C', label: 'LEGENDARY TREASURE!' };
  }
  if (rarity === 3) {
    return { ray: '#FDE047', glow: '#A855F7', ring: '#DDD6FE', badgeBg: '#6D28D9', label: 'RARE TREASURE!' };
  }
  return { ray: '#FEF08A', glow: '#F59E0B', ring: '#FDE047', badgeBg: '#B45309', label: 'HIDDEN TREASURE!' };
};

const BURST_MOTES: readonly BurstMoteSpec[] = [
  { id: 0, dx: -148, dy: -24, arcLift: 74, spinDeg: -240, delayMs: 0, size: 19, kind: 'coin', color: '#FACC15' },
  { id: 1, dx: -112, dy: -66, arcLift: 98, spinDeg: 180, delayMs: 18, size: 17, kind: 'star', color: '#FEF08A' },
  { id: 2, dx: -74, dy: -32, arcLift: 112, spinDeg: -200, delayMs: 10, size: 18, kind: 'gem', color: '#38BDF8' },
  { id: 3, dx: -36, dy: -78, arcLift: 122, spinDeg: 220, delayMs: 28, size: 16, kind: 'coin', color: '#FDE047' },
  { id: 4, dx: 2, dy: -94, arcLift: 128, spinDeg: -160, delayMs: 16, size: 18, kind: 'star', color: '#FFFFFF' },
  { id: 5, dx: 40, dy: -74, arcLift: 118, spinDeg: 240, delayMs: 24, size: 17, kind: 'gem', color: '#C084FC' },
  { id: 6, dx: 78, dy: -36, arcLift: 108, spinDeg: -210, delayMs: 8, size: 19, kind: 'coin', color: '#FACC15' },
  { id: 7, dx: 116, dy: -62, arcLift: 96, spinDeg: 190, delayMs: 20, size: 17, kind: 'star', color: '#FEF08A' },
  { id: 8, dx: 150, dy: -20, arcLift: 76, spinDeg: -250, delayMs: 4, size: 19, kind: 'coin', color: '#F59E0B' },
  { id: 9, dx: -132, dy: 28, arcLift: 58, spinDeg: 160, delayMs: 36, size: 15, kind: 'star', color: '#FDE047' },
  { id: 10, dx: 134, dy: 26, arcLift: 56, spinDeg: -170, delayMs: 34, size: 15, kind: 'star', color: '#FDE047' },
  { id: 11, dx: -52, dy: 14, arcLift: 86, spinDeg: 210, delayMs: 44, size: 16, kind: 'coin', color: '#FDE047' },
  { id: 12, dx: 54, dy: 12, arcLift: 84, spinDeg: -210, delayMs: 42, size: 16, kind: 'gem', color: '#FB7185' },
  { id: 13, dx: 0, dy: -56, arcLift: 138, spinDeg: 180, delayMs: 32, size: 16, kind: 'coin', color: '#FACC15' },
];

type ChoiceBlockReason = 'hearts' | 'paused' | 'maxed' | 'belt_full' | 'all_evolved' | 'evolve_first' | 'max_stacks' | 'unavailable';

/** Same pause as the Shop's: a Chest never hands out something Pure Optics Rig has switched off. */
const isChoicePausedByPureOptics = (choice: LabTreasureChestChoice, run: ChestRunLike): boolean => {
  if (relicCount(run as LabRunState, 'pure-optics-rig') <= 0) return false;
  if (choice.kind === 'relic' && choice.itemId === 'tar-detonator' && run.weapons && !hasNonBlastStickyPayoff(run as LabRunState)) {
    return true;
  }
  return isOfferPausedByPureOptics(run, choice.kind, choice.itemId);
};

/** Weapons a free Evolution can still make better (never one Pure Optics Rig has paused). */
const evolvableWeaponCount = (run: LabRunState): number => {
  const opticsOn = relicCount(run, 'pure-optics-rig') > 0;
  return unevolvedOwnedWeaponIds(run).filter(id => !(opticsOn && PURE_OPTICS_BLOCKED_WEAPONS.has(id))).length;
};

const choiceBlockReason = (
  choice: LabTreasureChestChoice | undefined,
  run?: ChestRunLike
): ChoiceBlockReason | null => {
  if (!choice) return 'unavailable';
  if (run && run.hearts !== undefined && run.maxHearts !== undefined) {
    if (!canPayHearts({ hearts: run.hearts, maxHearts: run.maxHearts }, choice.kind, choice.itemId)) {
      return 'hearts';
    }
  }
  if (run && isChoicePausedByPureOptics(choice, run)) return 'paused';
  if (choice.kind === 'weapon' && run?.weapons) {
    const fullRun = run as LabRunState;
    if (hasLabWeapon(fullRun, choice.itemId)) {
      if (!canUpgradeLabWeapon(fullRun, choice.itemId)) return 'maxed';
    } else if (fullRun.fighter && fullRun.weapons.length >= maxLabWeaponsFor(fullRun)) {
      return 'belt_full';
    }
  }
  if (choice.kind === 'relic' && run) {
    const def = LAB_RELIC_MAP.get(choice.itemId);
    if (!def) return 'unavailable';
    if (def.maxStacks !== undefined && relicCount(run as LabRunState, choice.itemId) >= def.maxStacks) {
      return 'max_stacks';
    }
    if (choice.itemId === 'master-anvil') {
      if (run.floor !== undefined && run.floor < 3) return 'unavailable';
      if (run.weapons) {
        const evolvable = evolvableWeaponCount(run as LabRunState);
        if (evolvable === 0) {
          const evolved = run.evolvedWeapons ?? [];
          return run.weapons.some(id => !evolved.includes(id)) ? 'paused' : 'all_evolved';
        }
        if (evolvable <= (run.freeEvoTokens ?? 0)) return 'evolve_first';
      }
    }
  }
  return null;
};

const BLOCK_WORD: Readonly<Record<ChoiceBlockReason, string>> = {
  hearts: 'Low hearts',
  paused: 'Paused',
  maxed: 'Max Lv 5',
  belt_full: 'Belt full',
  all_evolved: 'All evolved',
  evolve_first: 'Evolve first',
  max_stacks: 'Yours',
  unavailable: 'Unavailable',
};

/** Staggered rarity-colored draft card emerging straight out of the chest's golden glow. */
const TreasureChoiceCard: React.FC<{
  choice: LabPendingTreasureChest['choices'][number];
  run?: ChestRunLike;
  index: number;
  visible: boolean;
  blockReason: ChoiceBlockReason | null;
  claimingState: 'idle' | 'chosen' | 'dismissed';
  explainOpen: boolean;
  reduced: boolean;
  compact: boolean;
  smallTab: boolean;
  density: CardDensity;
  onClaim: () => void;
  onExplain: (item: ExplainedItem) => void;
}> = memo(function TreasureChoiceCard({ choice, run, index, visible, blockReason, claimingState, explainOpen, reduced, compact, smallTab, density, onClaim, onExplain }) {
  const textScale = useTextScale();
  const prog = useSharedValue(visible ? 1 : 0);
  const op = useSharedValue(visible ? 1 : 0);
  const claimScale = useSharedValue(1);

  useEffect(() => {
    cancelAnimation(prog);
    cancelAnimation(op);
    if (!visible) {
      prog.value = 0;
      op.value = 0;
      return;
    }
    if (reduced || IS_TEST) {
      prog.value = 1;
      op.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return;
    }
    const delayMs = index * STAGGER.item;
    prog.value = 0;
    op.value = 0;
    prog.value = withDelay(delayMs, withTiming(1, { duration: MS.move, easing: EASE.popSoft }));
    op.value = stayDelay(delayMs, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    return () => {
      cancelAnimation(prog);
      cancelAnimation(op);
    };
  }, [visible, reduced, index, prog, op]);

  useEffect(() => {
    cancelAnimation(claimScale);
    if (claimingState === 'idle') {
      claimScale.value = 1;
      return;
    }
    if (reduced || IS_TEST) {
      op.value = withTiming(0, { duration: reducedFadeMs(CLAIM_EXIT_MS), easing: EASE.exitSoft });
      return;
    }
    if (claimingState === 'chosen') {
      claimScale.value = withSequence(
        withTiming(1.06, { duration: 64, easing: EASE.pop }),
        withTiming(0.92, { duration: CLAIM_EXIT_MS - 64, easing: EASE.exitSoft })
      );
      op.value = withDelay(48, withTiming(0, { duration: CLAIM_EXIT_MS - 48, easing: EASE.exitSoft }));
    } else {
      claimScale.value = withTiming(0.92, { duration: 112, easing: EASE.exitSoft });
      op.value = withTiming(0, { duration: 112, easing: EASE.exitSoft });
    }
    return () => cancelAnimation(claimScale);
  }, [claimingState, reduced, claimScale, op]);

  const startTilt = index === 0 ? -4.5 : index === 2 ? 4.5 : 0;
  const animStyle = useAnimatedStyle(() => {
    const t = prog.value;
    const inv = 1 - t;
    return {
      opacity: op.value,
      transform: [
        { translateY: inv * 34 },
        { scale: (0.8 + t * 0.2) * claimScale.value },
        { rotate: `${inv * startTilt}deg` },
      ],
    };
  });

  const meta = resolveChestChoice(choice, run);
  if (!meta) return null;
  const { resolved, isWeapon, isUpgrade, curLv, previewLv, evolved, prevBullets } = meta;
  const { item } = resolved;
  const canPay = blockReason === null;
  const partialPauseLabel = canPay
    ? getPureOpticsPartialPauseLabel(run, choice.kind, choice.itemId, resolved.branch ?? null)
    : null;
  const partialPauseA11y = partialPauseLabel ? `. ${partialPauseLabel.replace(' · ', ' by ')}` : '';
  const choiceHeartCost = Math.max(0, heartPrice(choice.kind, choice.itemId));
  const locked = !visible || claimingState !== 'idle' || explainOpen;
  const cardDisabled = locked || !canPay;
  const blockedA11y =
    blockReason === 'hearts'
      ? `${item.name}, low hearts${choiceHeartCost > 0 ? ` (needs more than ${choiceHeartCost} ${choiceHeartCost === 1 ? 'heart' : 'hearts'})` : ''}`
      : blockReason === 'maxed'
        ? `${item.name}, already at max level ${MAX_WEAPON_LEVEL}`
        : blockReason === 'belt_full'
          ? `${item.name}, weapon belt full`
          : blockReason === 'all_evolved'
            ? `${item.name}, all weapons already evolved`
            : blockReason === 'evolve_first'
              ? `${item.name}, use your free Evolution first`
              : blockReason === 'paused'
                ? `${item.name}, paused by Pure Optics Rig`
                : blockReason === 'max_stacks'
                  ? `${item.name}, already owned`
                  : `${item.name}, unavailable`;
  return (
    <Animated.View style={[compact ? st.choiceCardWrapFull : st.choiceCardWrapThird, cardTabs.row, animStyle]}>
      <View style={cardTabs.card}>
      <LabItemCard
        testID={`lab-treasure-choice-${index}`}
        item={item}
        layout={compact ? 'row' : 'tile'}
        density={density}
        style={compact ? undefined : st.choiceTall}
        evolved={evolved}
        level={isWeapon ? previewLv : undefined}
        upgradeFromLevel={isUpgrade ? curLv : undefined}
        upgradeFromBullets={prevBullets}
        borderColor={claimingState === 'chosen' ? '#FACC15' : undefined}
        dimmed={!canPay}
        footer={partialPauseLabel ? (
          <View testID={`lab-treasure-partial-paused-${index}`} style={[st.pausedPill, density === 'tight' && st.pausedPillTight]}>
            <Text style={[st.pausedPillText, { fontSize: scaleText(density === 'tight' ? 10.5 : 11.5, textScale) }]} numberOfLines={1}>
              {partialPauseLabel}
            </Text>
          </View>
        ) : undefined}
        price={
          <LabPriceTag
            testID={`lab-treasure-price-${index}`}
            word={blockReason ? BLOCK_WORD[blockReason] : 'FREE'}
            tone={canPay ? 'free' : 'quiet'}
            slim={density === 'tight'}
            heartCost={(canPay || (blockReason === 'hearts' && !compact)) && choiceHeartCost > 0 ? choiceHeartCost : undefined}
          />
        }
        onPress={onClaim}
        disabled={cardDisabled}
        accessibilityLabel={
          !canPay
            ? blockedA11y
            : isUpgrade
              ? `Upgrade ${item.name} from level ${curLv} to level ${previewLv} for free${partialPauseA11y}`
              : `Take ${item.name} for free${choiceHeartCost > 0 ? ` (costs ${choiceHeartCost} max ${choiceHeartCost === 1 ? 'heart' : 'hearts'})` : ''}${partialPauseA11y}`
        }
      />
      </View>
      <View style={[cardTabs.column, smallTab && cardTabs.slim]}>
        <LabCardTab
          testID={`lab-treasure-why-${index}`}
          icon="why"
          word="Info"
          tone="why"
          small={smallTab}
          disabled={locked}
          onPress={() => onExplain(resolved)}
          accessibilityLabel={`How ${item.name} works`}
        />
      </View>
    </Animated.View>
  );
});

export const LabTreasureChestModal: React.FC<LabTreasureChestModalProps> = ({
  chest,
  mapBonusCoins,
  run,
  onClaimChoice,
  onSkipForCoins,
  topInset = 0,
  bottomInset = 0,
}) => {
  const bonusCoins = Math.max(
    0,
    Math.round(mapBonusCoins ?? chest.mapBonusCoins ?? (run ? relicCount(run as LabRunState, 'treasure-map') * 20 : 0)),
  );
  const totalSkipCoins = chest.skipCoins + bonusCoins;
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const { width: winW, height: winH } = useWindowDimensions();
  /** What is left between the notch and the home bar: chest, three cards and the coins fit in it, nothing scrolls. */
  const roomH = winH - topInset - bottomInset;
  const across = winW > winH && roomH < 560;
  const tinyScreen = roomH < 620;
  const shortScreen = roomH < 720;
  /** Room for the open lid on a phone. */
  const phoneScreen = !shortScreen && roomH < 900;
  const compactCards = !across && winW < 640;
  const { density, fit } = useFitDensity(
    across ? 'tight' : roomH < 640 ? 'tight' : roomH < 720 ? 'snug' : roomH < 830 ? 'compact' : 'roomy',
    `${winW}x${roomH}`
  );
  const cardDensity: CardDensity = compactCards ? density : across ? 'tight' : shortScreen ? 'compact' : 'roomy';
  const smallTab = cardDensity === 'tight' || cardDensity === 'snug' || across || (!compactCards && winW < 760);
  const edge = shortScreen ? 8 : 16;
  const { explain, isOpen: explainOpen, forget: forgetExplain, page: explainPage } = useItemExplain({ topInset, bottomInset });
  const aura = useMemo(() => chestAuraForRarity(chest.peakRarity), [chest.peakRarity]);

  const [isOpen, setIsOpen] = useState(Boolean(reduced || IS_TEST));
  const [cardsReady, setCardsReady] = useState(Boolean(reduced || IS_TEST));
  const [burstActive, setBurstActive] = useState(false);
  const [claiming, setClaiming] = useState<number | 'skip' | null>(null);
  const claimingRef = useRef<number | 'skip' | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Animated shared values (100% GPU transform + opacity)
  const backdropOp = useSharedValue(0);
  const heroLiftY = useSharedValue(reduced || IS_TEST ? 0 : 126);
  const heroScale = useSharedValue(reduced || IS_TEST ? 1 : 1.24);
  const chestY = useSharedValue(reduced || IS_TEST ? 0 : -92);
  const chestScaleY = useSharedValue(reduced || IS_TEST ? 1 : 1.12);
  const chestRot = useSharedValue(0);
  const lidRot = useSharedValue(reduced || IS_TEST ? -52 : 0);
  const lidY = useSharedValue(reduced || IS_TEST ? -4 : 0);
  const seamGlowOp = useSharedValue(reduced || IS_TEST ? 0.92 : 0);
  const raysOp = useSharedValue(reduced || IS_TEST ? 0.85 : 0);
  const raysScale = useSharedValue(reduced || IS_TEST ? 1 : 0.36);
  const raysRot = useSharedValue(0);
  const ringScale = useSharedValue(0.32);
  const ringOp = useSharedValue(0);
  const titleOp = useSharedValue(reduced || IS_TEST ? 1 : 0);
  const titleY = useSharedValue(reduced || IS_TEST ? 0 : 14);
  const skipOp = useSharedValue(reduced || IS_TEST ? 1 : 0);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const snapToOpenAndCards = useCallback(() => {
    if (claimingRef.current !== null) return;
    clearTimers();
    cancelAnimation(heroLiftY);
    cancelAnimation(heroScale);
    cancelAnimation(chestY);
    cancelAnimation(chestScaleY);
    cancelAnimation(chestRot);
    cancelAnimation(lidRot);
    cancelAnimation(lidY);
    cancelAnimation(seamGlowOp);
    cancelAnimation(raysOp);
    cancelAnimation(raysScale);
    cancelAnimation(titleOp);
    cancelAnimation(titleY);
    cancelAnimation(skipOp);
    backdropOp.value = 1;
    heroLiftY.value = 0;
    heroScale.value = 1;
    chestY.value = 0;
    chestScaleY.value = 1;
    chestRot.value = 0;
    lidRot.value = -52;
    lidY.value = -4;
    seamGlowOp.value = 0.92;
    raysOp.value = 0.88;
    raysScale.value = 1;
    titleOp.value = 1;
    titleY.value = 0;
    skipOp.value = 1;
    setIsOpen(true);
    setCardsReady(true);
  }, [
    clearTimers, backdropOp, heroLiftY, heroScale, chestY, chestScaleY, chestRot,
    lidRot, lidY, seamGlowOp, raysOp, raysScale, titleOp, titleY, skipOp,
  ]);

  const canPayChoice = useCallback(
    (choice: LabTreasureChestChoice | undefined): boolean => choiceBlockReason(choice, run) === null,
    [run]
  );

  const handleSelectChoice = useCallback(
    (idx: number) => {
      if (claimingRef.current !== null || explainOpen) return;
      if (!canPayChoice(chest.choices[idx])) return;
      forgetExplain();
      if (IS_TEST) {
        onClaimChoice(idx);
        return;
      }
      claimingRef.current = idx;
      setClaiming(idx);
      clearTimers();
      try { band.cue('boonGain'); } catch { sfx('levelup'); }
      triggerHaptic('medium');

      const exitDur = reduced ? reducedFadeMs(CLAIM_EXIT_MS) : CLAIM_EXIT_MS;
      titleOp.value = withTiming(0, { duration: Math.round(exitDur * 0.7), easing: EASE.exitSoft });
      skipOp.value = withTiming(0, { duration: Math.round(exitDur * 0.6), easing: EASE.exitSoft });
      raysOp.value = withTiming(0, { duration: exitDur, easing: EASE.exitSoft });
      backdropOp.value = withDelay(
        Math.round(exitDur * 0.25),
        withTiming(0, { duration: Math.round(exitDur * 0.75), easing: EASE.exitSoft })
      );
      if (!reduced) {
        heroScale.value = withTiming(0.84, { duration: exitDur, easing: EASE.exitSoft });
      }
      timersRef.current.push(
        setTimeout(() => {
          onClaimChoice(idx);
        }, exitDur)
      );
    },
    [canPayChoice, chest.choices, clearTimers, explainOpen, forgetExplain, onClaimChoice, reduced, titleOp, skipOp, raysOp, backdropOp, heroScale]
  );

  const handleSelectSkip = useCallback(() => {
    if (claimingRef.current !== null || explainOpen) return;
    forgetExplain();
    if (IS_TEST) {
      onSkipForCoins();
      return;
    }
    claimingRef.current = 'skip';
    setClaiming('skip');
    clearTimers();
    sfx('coin');
    triggerHaptic('light');

    const exitDur = reduced ? reducedFadeMs(CLAIM_EXIT_MS) : CLAIM_EXIT_MS;
    titleOp.value = withTiming(0, { duration: Math.round(exitDur * 0.7), easing: EASE.exitSoft });
    skipOp.value = withTiming(0, { duration: Math.round(exitDur * 0.7), easing: EASE.exitSoft });
    raysOp.value = withTiming(0, { duration: exitDur, easing: EASE.exitSoft });
    backdropOp.value = withTiming(0, { duration: exitDur, easing: EASE.exitSoft });
    if (!reduced) {
      heroScale.value = withTiming(0.86, { duration: exitDur, easing: EASE.exitSoft });
    }
    timersRef.current.push(
      setTimeout(() => {
        onSkipForCoins();
      }, exitDur)
    );
  }, [clearTimers, explainOpen, forgetExplain, onSkipForCoins, reduced, titleOp, skipOp, raysOp, backdropOp, heroScale]);

  useEffect(() => {
    clearTimers();
    forgetExplain();
    claimingRef.current = null;
    setClaiming(null);

    if (reduced || IS_TEST) {
      backdropOp.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      heroLiftY.value = 0;
      heroScale.value = 1;
      chestY.value = 0;
      chestScaleY.value = 1;
      chestRot.value = 0;
      lidRot.value = -52;
      lidY.value = -4;
      seamGlowOp.value = 0.92;
      raysOp.value = 0.85;
      raysScale.value = 1;
      titleOp.value = 1;
      titleY.value = 0;
      skipOp.value = 1;
      setIsOpen(true);
      setCardsReady(true);
      try { band.cue('levelUp'); } catch { sfx('levelup'); }
      return () => clearTimers();
    }

    setIsOpen(false);
    setCardsReady(false);
    setBurstActive(false);

    // Beat 1: Dark vignette dims over the cave; oversized chest slams dead-center with impact squash (0–224ms)
    backdropOp.value = 0;
    backdropOp.value = stayTiming(1, { duration: MS.quick, easing: EASE.ui });
    heroLiftY.value = 126;
    heroScale.value = 1.24;

    chestY.value = -92;
    chestY.value = withTiming(0, { duration: LAND_MS, easing: EASE.impact });

    chestScaleY.value = 1.14;
    chestScaleY.value = withSequence(
      withDelay(LAND_MS, withTiming(0.76, { duration: 64, easing: EASE.enter })),
      withSpring(1, SPRING.snappy)
    );

    // Beat 2: Anticipation crouch, 3-swing pressure shudder & blazing golden lid seam (240–544ms)
    chestRot.value = 0;
    chestRot.value = withDelay(
      SHUDDER_START_MS,
      withSequence(
        withTiming(-8.5, { duration: 64, easing: EASE.state }),
        withTiming(10.5, { duration: 72, easing: EASE.state }),
        withTiming(-9.5, { duration: 68, easing: EASE.state }),
        withTiming(6.5, { duration: 56, easing: EASE.state }),
        withTiming(0, { duration: 52, easing: EASE.ui })
      )
    );
    lidRot.value = 0;
    lidRot.value = withDelay(
      SHUDDER_START_MS,
      withSequence(
        withTiming(-7, { duration: 136, easing: EASE.state }),
        withTiming(-2, { duration: 88, easing: EASE.state }),
        withTiming(-9, { duration: 86, easing: EASE.state })
      )
    );
    seamGlowOp.value = 0;
    seamGlowOp.value = withDelay(SHUDDER_START_MS, withTiming(1, { duration: POP_MS - SHUDDER_START_MS, easing: EASE.enterSoft }));

    // Beat 1 land audio ON f10 (160ms)
    timersRef.current.push(
      setTimeout(() => {
        try { band.cue('parry'); } catch { sfx('confirm'); }
        triggerHaptic('medium');
      }, LAND_MS)
    );

    // Beat 2 tension sparkle audio ON f16 & f26
    timersRef.current.push(
      setTimeout(() => {
        try { band.cue('twinkle'); } catch { /* audio optional */ }
      }, SHUDDER_START_MS + 16)
    );
    timersRef.current.push(
      setTimeout(() => {
        try { band.cue('multStep', { slot: 0, amount: 5 }); } catch { /* audio optional */ }
      }, SHUDDER_START_MS + 170)
    );

    // Beat 3: DECISIVE LID EXPLOSION ON f35 (560ms)!
    timersRef.current.push(
      setTimeout(() => {
        setIsOpen(true);
        setBurstActive(true);
        try {
          band.cue('levelUp');
          band.cue('coins', { amount: 6 });
        } catch {
          sfx('levelup');
        }
        triggerHaptic('heavy');

        lidRot.value = withTiming(-52, { duration: MS.quick, easing: EASE.pop });
        lidY.value = withTiming(-4, { duration: MS.quick, easing: EASE.pop });
        chestScaleY.value = withSequence(
          withTiming(1.22, { duration: 84, easing: EASE.enter }),
          withSpring(1, SPRING.playful)
        );
        raysOp.value = withTiming(0.92, { duration: MS.quick, easing: EASE.ui });
        raysScale.value = withTiming(1, { duration: MS.move, easing: EASE.popSoft });
        raysRot.value = withTiming(64, { duration: 6000, easing: EASE.linear });

        ringScale.value = 0.32;
        ringOp.value = 0.96;
        ringScale.value = withTiming(2.35, { duration: MS.move + 90, easing: EASE.enter });
        ringOp.value = withTiming(0, { duration: MS.move + 90, easing: EASE.exitSoft });
      }, POP_MS)
    );

    // Beat 4a: Chest glides gracefully up from center stage into header crown (f39 · 624ms)
    timersRef.current.push(
      setTimeout(() => {
        heroLiftY.value = withTiming(0, { duration: MS.move, easing: EASE.enterSoft });
        heroScale.value = withTiming(1, { duration: MS.move, easing: EASE.enterSoft });
        titleOp.value = stayTiming(1, { duration: MS.quick, easing: EASE.ui });
        titleY.value = withTiming(0, { duration: MS.quick, easing: EASE.popSoft });
      }, LIFT_START_MS)
    );

    // Beat 4b: 3 Rarity-Colored Free Item Cards fan out staggered (f42 · 672ms)
    timersRef.current.push(
      setTimeout(() => {
        setCardsReady(true);
        skipOp.value = stayDelay(STAGGER.item * 2, stayTiming(1, { duration: MS.quick, easing: EASE.ui }));
      }, CARDS_START_MS)
    );

    return () => {
      clearTimers();
      cancelAnimation(backdropOp);
      cancelAnimation(heroLiftY);
      cancelAnimation(heroScale);
      cancelAnimation(chestY);
      cancelAnimation(chestScaleY);
      cancelAnimation(chestRot);
      cancelAnimation(lidRot);
      cancelAnimation(lidY);
      cancelAnimation(seamGlowOp);
      cancelAnimation(raysOp);
      cancelAnimation(raysScale);
      cancelAnimation(raysRot);
      cancelAnimation(ringScale);
      cancelAnimation(ringOp);
      cancelAnimation(titleOp);
      cancelAnimation(titleY);
      cancelAnimation(skipOp);
    };
  }, [
    chest.id,
    reduced,
    clearTimers,
    forgetExplain,
    backdropOp,
    heroLiftY,
    heroScale,
    chestY,
    chestScaleY,
    chestRot,
    lidRot,
    lidY,
    seamGlowOp,
    raysOp,
    raysScale,
    raysRot,
    ringScale,
    ringOp,
    titleOp,
    titleY,
    skipOp,
  ]);

  // Android hardware/gesture Back skips intro beats, absorbs Back once cards are ready, and yields to ? Info
  useAndroidBackHandler(() => {
    if (!cardsReady) snapToOpenAndCards();
    return true;
  }, !explainOpen);

  // Escape/Space/Enter skips opening animation (never accidentally discards free loot or fights with open Info modal!)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (explainOpen) return;
      if ((e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') && !cardsReady) {
        snapToOpenAndCards();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardsReady, explainOpen, snapToOpenAndCards]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOp.value }));
  const heroStageStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: heroLiftY.value }, { scale: heroScale.value }],
  }));
  const chestBodyStyle = useAnimatedStyle(() => {
    const vol = volumeScale(chestScaleY.value, 0.72, 0.72, 1.3);
    return {
      transform: [
        { translateY: chestY.value },
        { rotate: `${chestRot.value}deg` },
        { scaleX: vol.scaleX },
        { scaleY: vol.scaleY },
      ],
    };
  });
  const lidStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: lidY.value },
      { rotate: `${lidRot.value}deg` },
    ],
  }));
  const seamStyle = useAnimatedStyle(() => ({ opacity: seamGlowOp.value }));
  const raysStyle = useAnimatedStyle(() => ({
    opacity: raysOp.value,
    transform: [{ scale: raysScale.value }, { rotate: `${raysRot.value}deg` }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOp.value,
    transform: [{ scale: ringScale.value }],
  }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleOp.value,
    transform: [{ translateY: titleY.value }],
  }));
  const skipStyle = useAnimatedStyle(() => ({
    opacity: skipOp.value,
  }));

  return (
    <Animated.View style={[st.overlay, backdropStyle]} testID="lab-treasure-modal">
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={!cardsReady ? snapToOpenAndCards : undefined}
        accessibilityLabel={!cardsReady ? 'Skip treasure chest opening animation' : undefined}
      />

      <ScrollView
        style={st.scroll}
        {...fit}
        contentContainerStyle={[st.scrollContent, { paddingTop: edge + topInset, paddingBottom: edge + bottomInset }]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={[st.stageColumn, !compactCards && (across ? st.stageColumnAcross : st.stageColumnWide), shortScreen && st.stageColumnShort]}>
          {/* Hero Treasure Chest Stage — Dead-center over dark vignette, then rises smoothly to crown the 3 cards! */}
          <Animated.View style={[st.heroStageWrap, shortScreen && st.heroStageShort, (tinyScreen || across) && st.heroStageTiny, phoneScreen && st.heroStagePhone, heroStageStyle]}>
            <Pressable
              onPress={!cardsReady ? snapToOpenAndCards : undefined}
              style={[st.heroStage, shortScreen && st.heroStageSmall, (tinyScreen || across) && st.heroStageSmallest, phoneScreen && st.heroStageMedium]}
              testID="lab-treasure-chest-hero"
            >
              {/* Soft Golden Halo Disc Behind Chest */}
              <Animated.View pointerEvents="none" style={[st.haloDisc, { backgroundColor: aura.glow }, raysStyle]} />

              {/* Radiant Rotating Sunburst Rays (Blazing against dark vignette!) */}
              <Animated.View pointerEvents="none" style={[st.raysWrap, raysStyle]}>
                {Array.from({ length: 12 }).map((_, i) => (
                  <View
                    key={i}
                    style={[st.rayBar, { backgroundColor: aura.ray, transform: [{ rotate: `${i * 15}deg` }] }]}
                  />
                ))}
              </Animated.View>

              {/* Expanding Golden Shockwave Ring */}
              <Animated.View pointerEvents="none" style={[st.shockRing, { borderColor: aura.ring }, ringStyle]} />

              {/* 14 Parabolic Coins, Gems & Sparkle Stars Erupting from Chest */}
              <View pointerEvents="none" style={st.motesOrigin}>
                {BURST_MOTES.map(m => (
                  <BurstMote key={m.id} spec={m} active={burstActive} reduced={Boolean(reduced)} />
                ))}
              </View>

              {/* Handcrafted Layered Papercraft Treasure Chest (Base + Radiant Hoard + True Hinged Lid) */}
              <Animated.View style={[st.chestWrap, chestBodyStyle]} testID={isOpen ? 'lab-chest-opened' : 'lab-chest-closed'}>
                {/* Blazing golden seam / interior bloom */}
                <Animated.View pointerEvents="none" style={[st.chestAuraGlow, { backgroundColor: aura.glow }, seamStyle]} />

                {/* Chest Base & Overflowing Shimmering Treasure Hoard */}
                <Svg width={156} height={124} viewBox="0 0 132 106" style={st.chestBaseSvg}>
                  <Defs>
                    <LinearGradient id="woodBody" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#B45309" />
                      <Stop offset="0.55" stopColor="#78350F" />
                      <Stop offset="1" stopColor="#451A03" />
                    </LinearGradient>
                    <LinearGradient id="goldBand" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#FEF08A" />
                      <Stop offset="0.5" stopColor="#F59E0B" />
                      <Stop offset="1" stopColor="#B45309" />
                    </LinearGradient>
                    <LinearGradient id="lootGlow" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#FFFDF7" />
                      <Stop offset="0.45" stopColor="#FEF08A" />
                      <Stop offset="1" stopColor="#F59E0B" />
                    </LinearGradient>
                  </Defs>

                  {/* Ground drop shadow */}
                  <Ellipse cx={66} cy={100} rx={54} ry={6.5} fill="rgba(0, 0, 0, 0.42)" />

                  {/* Open treasure interior hoard (revealed as hinged lid blasts back!) */}
                  <Path
                    d="M20 46 Q44 20 66 22 Q88 20 112 46 L108 56 L24 56 Z"
                    fill="url(#lootGlow)"
                    stroke="#B45309"
                    strokeWidth={2}
                  />
                  <Circle cx={42} cy={42} r={8} fill="#FACC15" stroke="#92400E" strokeWidth={1.6} />
                  <Circle cx={58} cy={36} r={9} fill="#FEF08A" stroke="#92400E" strokeWidth={1.6} />
                  <Circle cx={75} cy={38} r={8.5} fill="#F59E0B" stroke="#92400E" strokeWidth={1.6} />
                  <Circle cx={91} cy={43} r={7.5} fill="#FDE047" stroke="#92400E" strokeWidth={1.6} />
                  <Path d="M66 23 L71 32 L66 40 L61 32 Z" fill="#A855F7" stroke="#4C1D95" strokeWidth={1.4} />
                  <Path d="M48 28 L52 34 L48 39 L44 34 Z" fill="#38BDF8" stroke="#0C4A6E" strokeWidth={1.2} />
                  <Path d="M84 29 L88 35 L84 40 L80 35 Z" fill="#FB7185" stroke="#881337" strokeWidth={1.2} />

                  {/* Chest Lower Wooden Box */}
                  <Rect
                    x={16}
                    y={46}
                    width={100}
                    height={50}
                    rx={10}
                    fill="url(#woodBody)"
                    stroke="#1C120A"
                    strokeWidth={3}
                  />
                  {/* Plank seam line */}
                  <Path d="M18 71 L114 71" stroke="#2C1404" strokeWidth={2} strokeOpacity={0.6} />

                  {/* Left & Right Brass Straps */}
                  <Rect x={26} y={46} width={14} height={50} fill="url(#goldBand)" stroke="#1C120A" strokeWidth={2.2} />
                  <Rect x={92} y={46} width={14} height={50} fill="url(#goldBand)" stroke="#1C120A" strokeWidth={2.2} />
                  {/* Top Rim Collar */}
                  <Rect x={14} y={44} width={104} height={9} rx={4} fill="url(#goldBand)" stroke="#1C120A" strokeWidth={2.4} />

                  {/* Center Brass Lock Plate */}
                  <Rect x={55} y={48} width={22} height={24} rx={6} fill="url(#goldBand)" stroke="#1C120A" strokeWidth={2.4} />
                  <Circle cx={66} cy={58} r={3.6} fill="#1C120A" />
                  <Path d="M64.2 60 L67.8 60 L69 67 L63 67 Z" fill="#1C120A" />
                </Svg>

                {/* Independently Animated Hinged Papercraft Lid (anchored tightly at back-left hinge!) */}
                <Animated.View style={[st.chestLidWrap, lidStyle]}>
                  <Svg width={156} height={54} viewBox="0 0 132 46">
                    <Defs>
                      <LinearGradient id="woodLid" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#D97706" />
                        <Stop offset="1" stopColor="#78350F" />
                      </LinearGradient>
                      <LinearGradient id="goldLidBand" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor="#FEF08A" />
                        <Stop offset="0.55" stopColor="#F59E0B" />
                        <Stop offset="1" stopColor="#B45309" />
                      </LinearGradient>
                    </Defs>
                    <Path
                      d="M14 40 L14 22 Q14 6 34 6 L98 6 Q118 6 118 22 L118 40 Z"
                      fill="url(#woodLid)"
                      stroke="#1C120A"
                      strokeWidth={3}
                    />
                    <Rect x={26} y={7} width={14} height={33} rx={3} fill="url(#goldLidBand)" stroke="#1C120A" strokeWidth={2.2} />
                    <Rect x={92} y={7} width={14} height={33} rx={3} fill="url(#goldLidBand)" stroke="#1C120A" strokeWidth={2.2} />
                    <Rect x={12} y={33} width={108} height={9} rx={4} fill="url(#goldLidBand)" stroke="#1C120A" strokeWidth={2.4} />
                    <Rect x={58} y={30} width={16} height={13} rx={4} fill="url(#goldLidBand)" stroke="#1C120A" strokeWidth={2.2} />
                  </Svg>
                </Animated.View>
              </Animated.View>
            </Pressable>
          </Animated.View>

          {/* Celebratory Ribbon & Subtitle */}
          <Animated.View style={[st.titleBlock, titleStyle]}>
            <View style={[st.ribbonPill, PAPER_SHADOW.md, { backgroundColor: aura.badgeBg }]}>
              <Icon name="lorc/locked-chest" size={14} color="#FEF08A" noShadow />
              <Text style={[st.ribbonText, { fontSize: scaleText(14, textScale) }]}>{aura.label}</Text>
            </View>
            <Text style={[st.subtitle, { fontSize: scaleText(12.5, textScale) }]}>Pick one</Text>
            {bonusCoins > 0 && (
              <View testID="lab-treasure-map-bonus" style={[st.mapBonusPill, PAPER_SHADOW.sm]}>
                <Icon name="lorc/treasure-map" size={14} color="#78350F" noShadow />
                <Text style={[st.mapBonusText, { fontSize: scaleText(12, textScale) }]}>
                  {`Treasure Map: +${bonusCoins} coins`}
                </Text>
              </View>
            )}
          </Animated.View>

          {/* 3 Staggered Rarity-Colored Free Item Cards */}
          <View style={[st.choicesRow, compactCards && st.choicesCol]} testID="lab-treasure-choices">
            {chest.choices.map((choice, idx) => (
              <TreasureChoiceCard
                key={choice.id}
                choice={choice}
                run={run}
                index={idx}
                visible={cardsReady}
                blockReason={choiceBlockReason(choice, run)}
                claimingState={
                  claiming === null ? 'idle' : claiming === idx ? 'chosen' : 'dismissed'
                }
                explainOpen={explainOpen}
                reduced={Boolean(reduced)}
                compact={compactCards}
                smallTab={smallTab}
                density={cardDensity}
                onClaim={() => handleSelectChoice(idx)}
                onExplain={explain}
              />
            ))}
          </View>

          {/* Fallback Recycle Option (for players who want Coins instead of a trade-off!) */}
          <Animated.View style={[st.skipWrap, skipStyle]} pointerEvents={cardsReady && claiming === null && !explainOpen ? 'auto' : 'none'}>
            <TactilePressable
              testID="lab-treasure-skip"
              onPress={handleSelectSkip}
              disabled={!cardsReady || claiming !== null || explainOpen}
              style={[st.skipBtn, PAPER_SHADOW.sm]}
              accessibilityRole="button"
              accessibilityLabel={`Take ${totalSkipCoins} coins instead`}
            >
              <CraftIcon name="coin" size={20} />
              <Text style={[st.skipBtnText, { fontSize: scaleText(12.5, textScale) }]}>
                {`Take ${totalSkipCoins} coins instead`}
              </Text>
            </TactilePressable>
          </Animated.View>
        </View>
      </ScrollView>
      {explainPage}
      <StatusBar style="light" />
    </Animated.View>
  );
};

const st = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 85,
    backgroundColor: 'rgba(18, 12, 7, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: { width: '100%' },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  stageColumn: {
    width: '100%',
    maxWidth: 580,
    alignItems: 'center',
    gap: 10,
  },
  stageColumnWide: {
    maxWidth: 820,
  },
  stageColumnAcross: {
    maxWidth: 920,
    gap: 6,
  },
  stageColumnShort: { gap: 6 },
  heroStageShort: { height: 112 },
  heroStageSmall: { transform: [{ translateY: 12 }, { scale: 0.6 }] },
  heroStageTiny: { height: 72 },
  heroStageSmallest: { transform: [{ translateY: 9 }, { scale: 0.4 }] },
  heroStagePhone: { height: 140 },
  heroStageMedium: { transform: [{ translateY: 14 }, { scale: 0.78 }] },
  heroStageWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  heroStage: {
    height: 148,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  haloDisc: {
    position: 'absolute',
    width: 172,
    height: 172,
    borderRadius: 86,
    opacity: 0.24,
  },
  raysWrap: {
    position: 'absolute',
    width: 310,
    height: 310,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rayBar: {
    position: 'absolute',
    width: 16,
    height: 310,
    borderRadius: 8,
    opacity: 0.34,
  },
  shockRing: {
    position: 'absolute',
    width: 126,
    height: 126,
    borderRadius: 63,
    borderWidth: 5,
  },
  motesOrigin: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 14,
  },
  chestWrap: {
    width: 156,
    height: 124,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  chestAuraGlow: {
    position: 'absolute',
    width: 122,
    height: 36,
    top: 44,
    borderRadius: 20,
    opacity: 0.42,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 0 28px 14px rgba(251, 191, 36, 0.78), 0 0 12px 6px rgba(254, 240, 138, 0.92)' } as object)
      : {}),
  },
  chestBaseSvg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  chestLidWrap: {
    position: 'absolute',
    top: 12,
    left: 0,
    width: 156,
    height: 54,
    transformOrigin: '19px 44px',
  },
  titleBlock: {
    alignItems: 'center',
    gap: 4,
    zIndex: 14,
  },
  ribbonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 2,
    borderColor: '#FEF08A',
  },
  ribbonText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFDF7',
    letterSpacing: 0.8,
  },
  subtitle: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FEF3C7',
    textAlign: 'center',
  },
  mapBonusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: '#FEF08A',
    borderWidth: 1.5,
    borderColor: '#CA8A04',
  },
  mapBonusText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: '#78350F',
    fontVariant: ['tabular-nums'],
  },
  choicesRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    marginTop: 2,
    zIndex: 6,
  },
  choicesCol: {
    flexDirection: 'column',
    gap: 8,
  },
  choiceCardWrapThird: {
    flex: 1,
    minWidth: 0,
  },
  choiceTall: { flex: 1 },
  choiceCardWrapFull: {
    width: '100%',
  },
  pausedPill: {
    alignSelf: 'flex-start',
    marginTop: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#F3ECE0',
    borderWidth: 1,
    borderColor: '#C9B390',
  },
  pausedPillTight: {
    marginTop: 2,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  pausedPillText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '800',
    color: '#6B5744',
  },
  skipWrap: {
    alignItems: 'center',
    marginTop: 4,
    zIndex: 6,
  },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFDF7',
    borderWidth: 1.6,
    borderBottomWidth: 3,
    borderColor: '#D97706',
  },
  skipBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: '#78350F',
  },
});

export default LabTreasureChestModal;
