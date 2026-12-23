/**
 * Summit Peak Shop (`src/lab/LabShopView.tsx`) — Visual-First, Zero-Clutter Wave Shop.
 *
 * Design highlights:
 *  - ONE single unified Coin Purse on the top-right: flashes the wave payout (`+X¢`) with
 *    rolling total & clinking coin audio for the first 5 seconds, then collapses to total-only
 *    immediately once you buy an item or after 5 seconds (zero giant horizontal top banner,
 *    zero duplicate coin counters!).
 *  - Full rarity-colored card backgrounds (Common parchment, Uncommon sky-blue, Rare purple,
 *    Legendary crimson-gold) — zero rarity label text clutter!
 *  - Price pill tucked cleanly on the top-right of each offer card beside the title, leaving
 *    full width underneath for clear, readable plain-English item descriptions.
 *  - Mobile-friendly Top-Bar `Lock` Mode toggle (tap Lock, then tap any card to save it!).
 *  - Clean 2×2 offer grid + compact 6-slot Equipped Weapons bar (tap to open dedicated
 *    `LabEvoModal`!).
 *  - Spotlight Coach targets (`lab:shop-offers`, `lab:shop-lock`) for effortless onboarding.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { RollingNumber } from '@/components/RollingNumber';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { WeaponArtIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SpotlightTarget } from '@/spotlight';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, exitMs } from '@/utils/motion';
import {
  enemyForLabFloor,
  LAB_RARITIES,
  LAB_RARITY_MAP,
  LAB_RELIC_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import {
  computeLabLiveStats,
  getUnderstudyTargets,
  LAB_EVOLVE_SHOP_COST,
  LAB_HEAL_COST,
  LAB_MAX_WEAPONS,
  LAB_VOICE_MAP,
  relicCount,
} from './engine';
import type { LabRunState } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const WAVE_PAYOUT_SHOW_MS = 5000;

const TRAIT_META: Record<string, { label: string; color: string; bg: string }> = {
  shape: { label: 'Shape', color: '#92400E', bg: '#FEF3C7' },
  color: { label: 'Color', color: '#0F766E', bg: '#CCFBF1' },
  number: { label: 'Count', color: '#1D4ED8', bg: '#DBEAFE' },
  shading: { label: 'Shading', color: '#6D28D9', bg: '#EDE9FE' },
};

const formatCoinTotal = (n: number): string => `${Math.round(n)}¢`;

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
  /** Optional Co-Op multiplayer Shop integrations (omitted in Solo runs). */
  isCoop?: boolean;
  coopBanner?: React.ReactNode;
  coopComparisonCard?: React.ReactNode;
  coopNextFloorLabel?: string;
  coopNextFloorActive?: boolean;
  onSendShopGift?: () => void;
  shopGiftSent?: boolean;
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
  isCoop,
  coopBanner,
  coopComparisonCard,
  coopNextFloorLabel,
  coopNextFloorActive,
  onSendShopGift,
  shopGiftSent,
}) => {
  const { width: winW } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [lockMode, setLockMode] = useState(false);

  const shop = run.shop;
  const stats = useMemo(() => computeLabLiveStats(run, null), [run]);
  const nextEnemy = useMemo(() => enemyForLabFloor(run.floor), [run.floor]);
  const unevolvedWeapons = useMemo(
    () => run.weapons.filter(id => !run.evolvedWeapons.includes(id)),
    [run.weapons, run.evolvedWeapons]
  );

  const lastVic = run.lastVictory;
  const coinReward = lastVic?.coinReward ?? 0;
  const coinsBeforeBank = lastVic?.coinsBeforeReward ?? Math.max(0, run.coins - coinReward);
  const coinsAfterBank = lastVic?.coinsAfterReward ?? coinsBeforeBank + coinReward;
  const victoryFloorKey = lastVic ? `${run.runId}-f${lastVic.floor}` : '';

  const [spentInShop, setSpentInShop] = useState(false);
  const [showWaveDelta, setShowWaveDelta] = useState(() => Boolean(lastVic && coinReward > 0));
  const [animatedPurseValue, setAnimatedPurseValue] = useState(() =>
    !IS_TEST && !reducedMotion && lastVic && coinReward > 0 ? coinsBeforeBank : run.coins
  );
  const playedVictoryKeyRef = useRef<string>('');
  const purseScale = useSharedValue(1);
  const deltaOp = useSharedValue(lastVic && coinReward > 0 ? 1 : 0);

  // Reset Lock Mode and trigger the single top-right 5-second wave payout count-up per floor clear!
  useEffect(() => {
    setLockMode(false);
    setSpentInShop(false);
    const hasPayout = Boolean(victoryFloorKey && coinReward > 0);
    setShowWaveDelta(hasPayout);

    if (!hasPayout) {
      setAnimatedPurseValue(run.coins);
      deltaOp.value = 0;
      return;
    }

    deltaOp.value = 1;
    const timers: ReturnType<typeof setTimeout>[] = [];

    if (!IS_TEST && !reducedMotion && playedVictoryKeyRef.current !== victoryFloorKey) {
      playedVictoryKeyRef.current = victoryFloorKey;
      setAnimatedPurseValue(coinsBeforeBank);
      timers.push(
        setTimeout(() => {
          setAnimatedPurseValue(coinsAfterBank);
          try {
            band.cue('coins', { amount: Math.min(8, Math.max(3, Math.round(coinReward / 12))) });
          } catch {
            sfx('coin');
          }
          cancelAnimation(purseScale);
          purseScale.value = withSequence(
            withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }),
            withSpring(1, SPRING.snappy)
          );
        }, 120)
      );
    } else {
      setAnimatedPurseValue(run.coins);
    }

    // Auto-hide the "+X¢" wave payout badge after 5 seconds so only your clean total remains
    timers.push(
      setTimeout(() => {
        deltaOp.value = withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft });
        timers.push(
          setTimeout(() => {
            setShowWaveDelta(false);
          }, exitMs(MS.quick) + 20)
        );
      }, WAVE_PAYOUT_SHOW_MS)
    );

    return () => {
      timers.forEach(clearTimeout);
      cancelAnimation(purseScale);
      cancelAnimation(deltaOp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.floor, victoryFloorKey]);

  // Keep live coin total in sync and hide the wave payout badge immediately once any coins are spent!
  useEffect(() => {
    if (spentInShop || run.coins !== coinsAfterBank) {
      setAnimatedPurseValue(run.coins);
      if (showWaveDelta && (spentInShop || run.coins < coinsAfterBank)) {
        cancelAnimation(deltaOp);
        deltaOp.value = 0;
        setShowWaveDelta(false);
      }
    }
  }, [run.coins, coinsAfterBank, spentInShop, showWaveDelta, deltaOp]);

  const dismissWaveDeltaNow = () => {
    setSpentInShop(true);
    if (showWaveDelta) {
      cancelAnimation(deltaOp);
      deltaOp.value = 0;
      setShowWaveDelta(false);
    }
  };

  const purseAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: purseScale.value }],
  }));
  const deltaAnimStyle = useAnimatedStyle(() => ({
    opacity: deltaOp.value,
  }));

  if (!shop) return null;

  const isFreeReroll = shop.freeRerollsLeft > 0;
  const effectiveRerollCost = isFreeReroll ? 0 : shop.rerollCost;
  const healAmount = 2 + relicCount(run, 'medic-pouch');
  const showCoopGiftBtn = Boolean(onSendShopGift && isCoop !== false);
  const useTwoCol = winW >= 340;
  const canOpenEvo = Boolean(onOpenEvoModal) && unevolvedWeapons.length > 0;
  const hasFreeEvo = run.freeEvoTokens > 0 && unevolvedWeapons.length > 0;

  return (
    <ScrollView
      style={st.scroll}
      contentContainerStyle={st.content}
      showsVerticalScrollIndicator={false}
      testID="lab-shop-view"
    >
      {/* 1. Compact Header Bar: Back | Hearts & Build (Left) | ONE Unified Top-Right Coin Purse */}
      <View style={st.headerRow}>
        <View style={st.headerLeft}>
          <TactilePressable onPress={onExit} style={st.backBtn} testID="lab-shop-exit">
            <Icon name="lorc/return-arrow" size={14} color={INK} noShadow />
          </TactilePressable>

          <View style={st.statPillHeart}>
            <Icon name="lorc/shining-heart" size={13} color="#DC2626" noShadow />
            <Text style={st.statPillHeartText}>{run.hearts}/{run.maxHearts}</Text>
          </View>

          {stats.shields > 0 && (
            <View style={st.statPillShield}>
              <Icon name="lorc/checked-shield" size={12} color="#15803D" noShadow />
              <Text style={st.statPillShieldText}>{stats.shields}</Text>
            </View>
          )}

          <TactilePressable
            testID="lab-shop-build-btn"
            onPress={onOpenBuild}
            style={st.quickBuildBtn}
            accessibilityRole="button"
            accessibilityLabel="Inspect your full build, weapons, and relics"
          >
            <Icon name="lorc/gems" size={13} color="#0F766E" noShadow />
            <Text style={st.quickBuildText}>{run.weapons.length}W·{run.relics.length}R</Text>
          </TactilePressable>

          {run.lastFloorHistory.length > 0 && (
            <TactilePressable
              testID="lab-shop-breakdown-btn"
              onPress={onOpenBreakdown}
              style={st.quickGraphBtn}
              accessibilityRole="button"
              accessibilityLabel="Inspect last floor damage graph and receipt"
            >
              <Icon name="lorc/scroll-unfurled" size={13} color="#B45309" noShadow />
            </TactilePressable>
          )}
        </View>

        {/* Single Unified Top-Right Coin Counter (5s inline +X¢ wave payout -> total only on buy or after 5s!) */}
        <Animated.View style={[st.topRightPurse, PAPER_SHADOW.sm, purseAnimStyle]} testID="lab-shop-coins">
          {showWaveDelta && coinReward > 0 && (
            <Animated.View style={[st.waveEarnedTag, deltaAnimStyle]} testID="lab-shop-coin-earned">
              <Text style={st.waveEarnedText}>+{coinReward}¢</Text>
            </Animated.View>
          )}
          <View style={st.totalCoinInner}>
            <Icon name="lorc/crown-coin" size={15} color="#A16207" noShadow />
            <RollingNumber
              value={animatedPurseValue}
              format={formatCoinTotal}
              durationMs={520}
              popOnChange
              style={st.statPillGoldText}
              testID="lab-shop-coins-total"
            />
          </View>
        </Animated.View>
      </View>

      {/* Co-Op Party Status Banner */}
      {coopBanner ? <View style={st.coopSlot}>{coopBanner}</View> : null}

      {/* Co-Op Floor Damage Comparison Card */}
      {coopComparisonCard ? <View style={st.coopSlot}>{coopComparisonCard}</View> : null}

      {/* 2. Crisp Shop Action Bar: Lock Mode | Reroll | Heal | Free Evo | Co-Op Gift */}
      <View style={st.actionBar}>
        <SpotlightTarget id="lab:shop-lock">
          <TactilePressable
            testID="lab-shop-lock-mode"
            onPress={() => setLockMode(m => !m)}
            style={[st.actionBtn, lockMode && st.actionBtnLockActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: lockMode }}
            accessibilityLabel={lockMode ? 'Done locking items' : 'Toggle lock mode to save items for next floor'}
          >
            <Icon name="lorc/padlock" size={13} color={lockMode ? '#FFFDF7' : INK} noShadow />
            <Text style={[st.actionBtnText, lockMode && st.actionBtnTextActive]}>
              {lockMode ? 'Done' : 'Lock'}
            </Text>
          </TactilePressable>
        </SpotlightTarget>

        <TactilePressable
          testID="lab-shop-reroll"
          onPress={() => {
            setLockMode(false);
            if (effectiveRerollCost > 0) dismissWaveDeltaNow();
            onReroll();
          }}
          disabled={run.coins < effectiveRerollCost}
          style={[
            st.actionBtn,
            isFreeReroll && st.actionBtnFree,
            run.coins < effectiveRerollCost && st.btnDisabled,
          ]}
        >
          <Icon name="delapouite/rolling-dices" size={13} color={isFreeReroll ? '#FFFDF7' : INK} noShadow />
          <Text style={[st.actionBtnText, isFreeReroll && st.actionBtnTextActive]}>
            {isFreeReroll ? 'Free Roll' : `Roll ${shop.rerollCost}¢`}
          </Text>
        </TactilePressable>

        <TactilePressable
          testID="lab-shop-heal"
          onPress={() => {
            dismissWaveDeltaNow();
            onHeal();
          }}
          disabled={shop.healed || run.coins < LAB_HEAL_COST || run.hearts >= run.maxHearts}
          style={[
            st.actionBtn,
            (shop.healed || run.coins < LAB_HEAL_COST || run.hearts >= run.maxHearts) && st.btnDisabled,
          ]}
        >
          <Icon name="lorc/shining-heart" size={12} color="#DC2626" noShadow />
          <Text style={st.actionBtnText}>
            {shop.healed ? 'Full' : `+${healAmount} ♥ (${LAB_HEAL_COST}¢)`}
          </Text>
        </TactilePressable>

        {hasFreeEvo && onOpenEvoModal && (
          <TactilePressable
            testID="lab-shop-free-evo"
            onPress={onOpenEvoModal}
            style={[st.actionBtn, st.actionBtnEvo]}
          >
            <Icon name="lorc/crystal-shine" size={13} color="#FFFDF7" noShadow />
            <Text style={[st.actionBtnText, st.actionBtnTextActive]}>Free Evo!</Text>
          </TactilePressable>
        )}

        {showCoopGiftBtn && (
          <TactilePressable
            testID="lab-shop-gift-ally"
            onPress={() => {
              dismissWaveDeltaNow();
              onSendShopGift?.();
            }}
            disabled={Boolean(shopGiftSent)}
            style={[st.actionBtn, st.actionBtnGift, shopGiftSent && st.btnDisabled]}
            accessibilityRole="button"
            accessibilityLabel={shopGiftSent ? 'Gift sent to ally' : 'Gift +15 coins to ally'}
          >
            <Icon name="delapouite/present" size={13} color={shopGiftSent ? '#64748B' : '#6D28D9'} noShadow />
            <Text style={[st.actionBtnText, st.actionBtnTextGift]}>
              {shopGiftSent ? 'Sent!' : 'Gift 15¢'}
            </Text>
          </TactilePressable>
        )}
      </View>

      {/* Lock Mode Instruction Strip (only shown while Lock Mode is ON!) */}
      {lockMode && (
        <View style={st.lockModeBanner} testID="lab-lock-mode-banner">
          <Icon name="lorc/padlock" size={13} color="#92400E" noShadow />
          <Text style={st.lockModeBannerText}>Tap any item below to save it for next floor</Text>
        </View>
      )}

      {/* Compact Color-Dot Rarity Odds + Luck Strip (Zero rarity text labels!) */}
      <View style={st.oddsStrip} testID="lab-shop-rarity-odds">
        <View style={st.luckBadge}>
          <Icon name="lorc/clover" size={12} color="#15803D" noShadow />
          <Text style={st.luckText}>+{stats.luck}</Text>
        </View>
        <View style={st.oddsDots}>
          {LAB_RARITIES.map((rm, idx) => {
            const pct = shop.rarityOdds[idx] ?? 0;
            if (pct <= 0) return null;
            return (
              <View key={rm.tier} style={st.oddsDotItem}>
                <View style={[st.oddsDot, { backgroundColor: rm.border }]} />
                <Text style={[st.oddsPctText, { color: rm.color }]}>{pct}%</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* 3. 2×2 Rarity-Colored Shop Offer Grid (Top-Right Price Pill + Full-Width Plain-English Copy!) */}
      <SpotlightTarget id="lab:shop-offers" style={st.offersGrid}>
        {shop.offers.map((offer, idx) => {
          const isRelic = offer.kind === 'relic';
          const relic = isRelic ? LAB_RELIC_MAP.get(offer.itemId) : undefined;
          const weapon = !isRelic ? LAB_WEAPON_MAP.get(offer.itemId) : undefined;
          const name = relic?.name ?? weapon?.name ?? offer.itemId;
          const summary = relic?.summary ?? weapon?.summary ?? '';
          const icon = relic?.icon ?? weapon?.icon ?? 'lorc/gems';
          const accent = relic?.accent ?? weapon?.accent ?? '#0F766E';
          const rarity = LAB_RARITY_MAP[offer.rarity];
          const canAfford = !offer.sold && run.coins >= offer.price;
          const beltFull = !isRelic && run.weapons.length >= LAB_MAX_WEAPONS;
          const isLockSelectable = lockMode && !offer.sold;
          const isBuyDisabled = !isLockSelectable && (!canAfford || beltFull || offer.sold);

          return (
            <TactilePressable
              key={offer.id}
              testID={`lab-shop-offer-${idx}`}
              onPress={() => {
                if (offer.sold) return;
                if (lockMode) {
                  onToggleLock(idx);
                } else if (canAfford && !beltFull) {
                  dismissWaveDeltaNow();
                  onBuyOffer(idx);
                }
              }}
              disabled={isBuyDisabled}
              style={[
                st.offerCard,
                useTwoCol ? st.offerCardHalf : st.offerCardFull,
                PAPER_SHADOW.sm,
                {
                  backgroundColor: offer.sold ? '#EFECE4' : rarity.cardBg,
                  borderColor: offer.sold
                    ? PAPER.kraftRim
                    : offer.locked
                      ? '#B45309'
                      : rarity.border,
                  borderWidth: offer.locked || offer.rarity >= 3 ? 2.2 : 1.8,
                },
                lockMode && !offer.sold && st.offerCardLockHint,
                offer.sold && st.offerCardSold,
                !lockMode && !offer.sold && (!canAfford || beltFull) && st.offerCardDim,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                lockMode
                  ? `${offer.locked ? 'Unsave' : 'Save'} ${name} for next floor`
                  : `Buy ${name} for ${offer.price} coins`
              }
            >
              {/* Synergy ribbon OR Held ribbon */}
              {offer.locked && !offer.sold ? (
                <View style={st.heldRibbon} testID={`lab-shop-held-${idx}`}>
                  <Icon name="lorc/padlock" size={10} color="#FFFDF7" noShadow />
                  <Text style={st.heldRibbonText}>SAVED</Text>
                </View>
              ) : offer.synergyCallout && !offer.sold ? (
                <View style={[st.synRibbon, { backgroundColor: accent }]}>
                  <Icon name="delapouite/sparkles" size={10} color="#FFFDF7" noShadow />
                  <Text style={st.synRibbonText} numberOfLines={1}>SYNERGY</Text>
                </View>
              ) : null}

              <View style={st.offerInner}>
                {/* Top Row: Icon + Name on Left, Compact Price / Buy Pill on TOP-RIGHT! */}
                <View style={st.offerHead}>
                  <View style={[st.offerIconWrap, { backgroundColor: rarity.iconBg, borderColor: rarity.border }]}>
                    {!isRelic ? (
                      <WeaponArtIcon
                        weaponId={LAB_VOICE_MAP[offer.itemId] ?? offer.itemId}
                        fallbackIcon={icon}
                        size={23}
                        color={accent}
                      />
                    ) : (
                      <Icon name={icon} size={19} color={accent} noShadow />
                    )}
                    {offer.rarity === 4 && !offer.sold && (
                      <View style={st.legendStar}>
                        <Icon name="lorc/flat-star" size={9} color="#FEF08A" noShadow />
                      </View>
                    )}
                  </View>

                  <View style={st.offerTitleBox}>
                    <Text style={st.offerName} numberOfLines={2}>{name}</Text>
                    <Text style={st.offerKindMicro} numberOfLines={1}>
                      {isRelic ? 'ITEM' : 'WEAPON'}
                    </Text>
                  </View>

                  <View
                    testID={`lab-shop-price-${idx}`}
                    style={[
                      st.pricePillTopRight,
                      offer.sold && st.pricePillSold,
                      !offer.sold && !canAfford && !lockMode && st.pricePillNoCoins,
                      lockMode && !offer.sold && (offer.locked ? st.pricePillSaved : st.pricePillLockPrompt),
                    ]}
                  >
                    <Text
                      style={[
                        st.priceText,
                        !offer.sold && !canAfford && !lockMode && st.priceTextNoCoins,
                        lockMode && !offer.sold && offer.locked && st.priceTextLight,
                      ]}
                      numberOfLines={1}
                    >
                      {offer.sold
                        ? 'OWNED'
                        : lockMode
                          ? offer.locked ? 'SAVED ✓' : 'SAVE'
                          : beltFull
                            ? 'FULL'
                            : `${offer.price}¢`}
                    </Text>
                  </View>
                </View>

                {/* Full-Width Plain-English Description */}
                <Text style={st.offerSummaryText}>{summary}</Text>
              </View>
            </TactilePressable>
          );
        })}
      </SpotlightTarget>

      {/* 4. Compact 6-Slot Weapon Belt Strip (Tap to Evolve/Inspect + ◀/▶ Belt Reordering & Understudy Indicator!) */}
      <View style={st.weaponBar} testID="lab-shop-weapon-belt">
        {(() => {
          const underIdx = run.weapons.indexOf('understudy');
          const underEvo = run.evolvedWeapons.includes('understudy');
          const underTargets = getUnderstudyTargets(run);
          const underTargetSet = new Set(underTargets);
          let underBanner: { text: string; warn: boolean } | null = null;
          if (underIdx >= 0) {
            const leftId = underIdx > 0 ? run.weapons[underIdx - 1] : null;
            const rightId = underEvo && underIdx + 1 < run.weapons.length ? run.weapons[underIdx + 1] : null;
            const leftName = leftId ? (LAB_WEAPON_MAP.get(leftId)?.name ?? leftId) : null;
            const rightName = rightId ? (LAB_WEAPON_MAP.get(rightId)?.name ?? rightId) : null;
            if (leftName && rightName) {
              underBanner = { text: `⇄ COPIES ${leftName} + ${rightName}`, warn: false };
            } else if (leftName) {
              underBanner = { text: `← COPIES ${leftName}`, warn: false };
            } else if (rightName) {
              underBanner = { text: `→ COPIES ${rightName}`, warn: false };
            } else {
              underBanner = { text: '⚠ MOVE RIGHT TO COPY A WEAPON', warn: true };
            }
          }
          const canReorder = Boolean(onReorderWeapon) && run.weapons.length >= 2;
          return (
            <>
              <View style={st.weaponBarHead}>
                <Text style={st.weaponBarLabel}>WEAPONS ({run.weapons.length}/{LAB_MAX_WEAPONS})</Text>
                {canOpenEvo && (
                  <TactilePressable
                    testID="lab-shop-open-evo"
                    onPress={onOpenEvoModal}
                    style={[st.evoMiniBtn, hasFreeEvo && st.evoMiniBtnFree]}
                  >
                    <Icon name="lorc/crystal-shine" size={11} color={hasFreeEvo ? '#FFFDF7' : '#6D28D9'} noShadow />
                    <Text style={[st.evoMiniBtnText, hasFreeEvo && st.evoMiniBtnTextFree]}>
                      {hasFreeEvo ? `Evolve FREE (${run.freeEvoTokens})` : `Evolve (${LAB_EVOLVE_SHOP_COST}¢)`}
                    </Text>
                  </TactilePressable>
                )}
              </View>
              {underBanner && (
                <View
                  testID="lab-shop-understudy-status"
                  style={[st.understudyPill, underBanner.warn && st.understudyPillWarn]}
                >
                  <Icon
                    name="lorc/two-shadows"
                    size={11}
                    color={underBanner.warn ? '#92400E' : '#5B21B6'}
                    noShadow
                  />
                  <Text
                    style={[st.understudyPillText, underBanner.warn && st.understudyPillTextWarn]}
                    numberOfLines={1}
                  >
                    {underBanner.text}
                  </Text>
                </View>
              )}
              <View style={st.weaponSlotsRow}>
                {Array.from({ length: LAB_MAX_WEAPONS }).map((_, slotIdx) => {
                  const wid = run.weapons[slotIdx];
                  const w = wid ? LAB_WEAPON_MAP.get(wid) : undefined;
                  const evolved = wid ? run.evolvedWeapons.includes(wid) : false;
                  const rarity = w ? LAB_RARITY_MAP[w.rarity] : undefined;
                  if (!w || !rarity) {
                    return (
                      <View key={slotIdx} style={st.weaponSlotCol}>
                        <View style={st.weaponSlotEmpty} />
                      </View>
                    );
                  }
                  const isCopied = underTargetSet.has(wid);
                  const isUnder = wid === 'understudy';
                  return (
                    <View key={wid} style={st.weaponSlotCol}>
                      <TactilePressable
                        testID={`lab-shop-belt-slot-${slotIdx}`}
                        onPress={() => {
                          if (!evolved && canOpenEvo) onOpenEvoModal?.();
                          else onOpenBuild();
                        }}
                        style={[
                          st.weaponSlotFilled,
                          {
                            backgroundColor: rarity.cardBg,
                            borderColor: isCopied || isUnder ? '#7C3AED' : evolved ? '#7C3AED' : rarity.border,
                          },
                          isCopied && st.weaponSlotCopied,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${evolved ? w.evoName : w.name}${evolved ? ' (Evolved)' : ''}`}
                      >
                        <WeaponArtIcon
                          weaponId={LAB_VOICE_MAP[w.id] ?? w.id}
                          fallbackIcon={w.icon}
                          size={22}
                          color={w.accent}
                        />
                        {evolved && (
                          <View style={st.weaponEvoPip}>
                            <Icon name="delapouite/sparkles" size={8} color="#FFFDF7" noShadow />
                          </View>
                        )}
                        {isCopied && (
                          <View style={st.weaponCopyPip}>
                            <Text style={st.weaponCopyPipText}>2×</Text>
                          </View>
                        )}
                      </TactilePressable>
                      {canReorder && (
                        <View style={st.reorderRow}>
                          <TactilePressable
                            testID={`lab-shop-weapon-move-left-${slotIdx}`}
                            disabled={slotIdx === 0}
                            onPress={() => onReorderWeapon?.(slotIdx, slotIdx - 1)}
                            style={[st.reorderArrowBtn, slotIdx === 0 && st.reorderArrowDisabled]}
                            accessibilityRole="button"
                            accessibilityLabel={`Move ${w.name} left`}
                          >
                            <Text style={st.reorderArrowText}>◀</Text>
                          </TactilePressable>
                          <TactilePressable
                            testID={`lab-shop-weapon-move-right-${slotIdx}`}
                            disabled={slotIdx >= run.weapons.length - 1}
                            onPress={() => onReorderWeapon?.(slotIdx, slotIdx + 1)}
                            style={[st.reorderArrowBtn, slotIdx >= run.weapons.length - 1 && st.reorderArrowDisabled]}
                            accessibilityRole="button"
                            accessibilityLabel={`Move ${w.name} right`}
                          >
                            <Text style={st.reorderArrowText}>▶</Text>
                          </TactilePressable>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </>
          );
        })()}
      </View>

      {/* 5. Bold GO Button + Next Enemy Trait Chips */}
      <View style={st.nextFloorBlock}>
        <View style={st.nextTraitRow}>
          <Text style={st.nextEnemyLabel} numberOfLines={1}>
            Next: {nextEnemy.name} · {nextEnemy.hp} HP
          </Text>
          <View style={st.traitChips}>
            {nextEnemy.startTraits.map(t => {
              const tm = TRAIT_META[t] ?? { label: t, color: INK, bg: PAPER.cream };
              return (
                <View key={t} style={[st.traitPill, { backgroundColor: tm.bg }]}>
                  <Text style={[st.traitPillText, { color: tm.color }]}>{tm.label}</Text>
                </View>
              );
            })}
            {nextEnemy.shiftTraits && (
              <View style={[st.traitPill, { backgroundColor: '#EDE9FE' }]}>
                <Text style={[st.traitPillText, { color: '#6D28D9' }]}>Shifts!</Text>
              </View>
            )}
          </View>
        </View>
        <TactilePressable
          testID="lab-shop-next-floor"
          onPress={() => {
            setLockMode(false);
            onNextFloor();
          }}
          style={[st.nextFloorBtn, coopNextFloorActive && st.nextFloorBtnReady, PAPER_SHADOW.md]}
          accessibilityRole="button"
          accessibilityState={isCoop ? { selected: Boolean(coopNextFloorActive) } : undefined}
        >
          <Icon
            name={coopNextFloorActive ? 'lorc/checked-shield' : 'lorc/crossed-swords'}
            size={18}
            color="#FFFDF7"
            noShadow
          />
          <Text style={st.nextFloorText} numberOfLines={2}>
            {coopNextFloorLabel ?? `GO · FLOOR ${run.floor}`}
          </Text>
        </TactilePressable>
      </View>

      {/* 6. Optional PostHog Fun Rating tucked cleanly at bottom */}
      {lastVic && (
        <RoundFunPrompt
          compact
          title="Was that floor fun?"
          rating={funRating}
          tags={funTags}
          onChange={onRateFight}
          testIDPrefix="lab-fun"
        />
      )}
    </ScrollView>
  );
};

const st = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 12, paddingBottom: 28, gap: 9, maxWidth: 540, width: '100%', alignSelf: 'center' },

  // Compact Header (Left: Back + Hearts + Build | Top-Right: ONE Unified Coin Purse!)
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  backBtn: {
    width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
  },
  statPillHeart: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#FEE2E2', borderRadius: 999, borderWidth: 1.5, borderColor: '#DC2626',
    paddingHorizontal: 8, paddingVertical: 4,
  },
  statPillHeartText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: '#991B1B', fontVariant: ['tabular-nums'] },
  statPillShield: {
    flexDirection: 'row', alignItems: 'center', gap: 2.5,
    backgroundColor: '#DCFCE7', borderRadius: 999, borderWidth: 1.5, borderColor: '#15803D',
    paddingHorizontal: 6.5, paddingVertical: 4,
  },
  statPillShieldText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#166534' },
  quickBuildBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3.5,
    backgroundColor: '#CCFBF1', borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#0F766E',
    paddingHorizontal: 7.5, height: 30,
  },
  quickBuildText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: '#115E59' },
  quickGraphBtn: {
    width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FEF3C7', borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#D97706',
  },
  topRightPurse: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF9C3',
    borderRadius: 999,
    borderWidth: 1.8,
    borderBottomWidth: 3,
    borderColor: '#CA8A04',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    flexShrink: 0,
  },
  waveEarnedTag: {
    backgroundColor: '#15803D',
    borderRadius: 999,
    paddingHorizontal: 6.5,
    paddingVertical: 1.5,
  },
  waveEarnedText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#FFFDF7',
    fontVariant: ['tabular-nums'],
  },
  totalCoinInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statPillGoldText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: '#713F12',
    fontVariant: ['tabular-nums'],
  },

  coopSlot: { width: '100%' },

  // Action Bar
  actionBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4.5,
    backgroundColor: '#FFFDF7', borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingHorizontal: 10, paddingVertical: 6.5,
  },
  actionBtnLockActive: { backgroundColor: '#B45309', borderColor: '#78350F' },
  actionBtnFree: { backgroundColor: '#A16207', borderColor: '#713F12' },
  actionBtnEvo: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  actionBtnGift: { backgroundColor: '#EDE9FE', borderColor: '#7C3AED' },
  btnDisabled: { opacity: 0.42 },
  actionBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  actionBtnTextActive: { color: '#FFFDF7' },
  actionBtnTextGift: { color: '#5B21B6' },

  lockModeBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#FEF3C7', borderRadius: 9, borderWidth: 1.5, borderColor: '#D97706',
    paddingVertical: 6, paddingHorizontal: 10,
  },
  lockModeBannerText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#92400E' },

  // Compact Rarity Odds Dots
  oddsStrip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  luckBadge: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  luckText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: '#15803D' },
  oddsDots: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  oddsDotItem: { flexDirection: 'row', alignItems: 'center', gap: 3.5 },
  oddsDot: { width: 8, height: 8, borderRadius: 4 },
  oddsPctText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] },

  // 2×2 Rarity-Colored Offer Grid (Top-Right Price Pill + Full-Width Plain-English Copy!)
  offersGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  offerCard: {
    borderRadius: 14,
    borderBottomWidth: 3.5,
    overflow: 'hidden',
  },
  offerCardHalf: { width: '48.6%' },
  offerCardFull: { width: '100%' },
  offerCardLockHint: { borderStyle: 'dashed' },
  offerCardSold: { opacity: 0.45 },
  offerCardDim: { opacity: 0.68 },
  synRibbon: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingVertical: 2.5, paddingHorizontal: 6,
  },
  synRibbonText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.5 },
  heldRibbon: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    backgroundColor: '#B45309', paddingVertical: 2.5, paddingHorizontal: 6,
  },
  heldRibbonText: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.5 },
  offerInner: { padding: 9, gap: 6, flex: 1 },
  offerHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  offerIconWrap: {
    width: 34, height: 34, borderRadius: 9, borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative',
  },
  legendStar: {
    position: 'absolute', top: -4, right: -4,
    width: 14, height: 14, borderRadius: 7, backgroundColor: '#B91C1C',
    alignItems: 'center', justifyContent: 'center',
  },
  offerTitleBox: { flex: 1, minWidth: 0, gap: 1 },
  offerName: { fontFamily: DISPLAY_FONT, fontSize: 12.5, lineHeight: 15, fontWeight: '900', color: INK },
  offerKindMicro: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '800', color: PAPER.inkMuted, letterSpacing: 0.4 },
  pricePillTopRight: {
    backgroundColor: '#FEF08A', borderRadius: 8, borderWidth: 1.5, borderColor: '#CA8A04',
    paddingHorizontal: 7, paddingVertical: 3, flexShrink: 0, alignSelf: 'flex-start',
  },
  pricePillSold: { backgroundColor: '#E2E8F0', borderColor: '#94A3B8' },
  pricePillNoCoins: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  pricePillLockPrompt: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  pricePillSaved: { backgroundColor: '#B45309', borderColor: '#78350F' },
  priceText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  priceTextNoCoins: { color: '#991B1B' },
  priceTextLight: { color: '#FFFDF7' },
  offerSummaryText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 15.5,
    fontWeight: '600',
    color: '#2E2115',
  },

  // Compact Equipped Weapon Belt
  weaponBar: {
    backgroundColor: '#FFFDF7', borderRadius: 12, borderWidth: 1.5, borderColor: PAPER.kraftRim,
    padding: 8, gap: 6,
  },
  weaponBarHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  weaponBarLabel: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.inkMuted, letterSpacing: 0.5 },
  evoMiniBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#EDE9FE', borderRadius: 7, borderWidth: 1.2, borderColor: '#7C3AED',
    paddingHorizontal: 7, paddingVertical: 2.5,
  },
  evoMiniBtnFree: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  evoMiniBtnText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#5B21B6' },
  evoMiniBtnTextFree: { color: '#FFFDF7' },
  weaponSlotsRow: { flexDirection: 'row', gap: 6 },
  weaponSlotCol: { flex: 1, gap: 3 },
  weaponSlotFilled: {
    height: 38, borderRadius: 9, borderWidth: 1.8,
    alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  weaponSlotCopied: {
    borderWidth: 2.2,
  },
  weaponSlotEmpty: {
    height: 38, borderRadius: 9, borderWidth: 1.3, borderStyle: 'dashed', borderColor: '#CBD5E1',
    backgroundColor: '#F8F5EC',
  },
  weaponEvoPip: {
    position: 'absolute', top: -4, right: -4,
    width: 14, height: 14, borderRadius: 7, backgroundColor: '#7C3AED',
    alignItems: 'center', justifyContent: 'center',
  },
  weaponCopyPip: {
    position: 'absolute', bottom: -4, left: -4,
    backgroundColor: '#6D28D9', borderRadius: 6, paddingHorizontal: 3.5, paddingVertical: 0.5,
  },
  weaponCopyPipText: { fontFamily: MONO_FONT, fontSize: 8, fontWeight: '900', color: '#FFFDF7' },
  understudyPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#EDE9FE', borderRadius: 8, borderWidth: 1.2, borderColor: '#7C3AED',
    paddingHorizontal: 8, paddingVertical: 3.5,
  },
  understudyPillWarn: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  understudyPillText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#5B21B6' },
  understudyPillTextWarn: { color: '#92400E' },
  reorderRow: { flexDirection: 'row', gap: 2, justifyContent: 'center' },
  reorderArrowBtn: {
    flex: 1, height: 18, borderRadius: 5, backgroundColor: '#F1EFE7',
    borderWidth: 1, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center',
  },
  reorderArrowDisabled: { opacity: 0.3 },
  reorderArrowText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', color: INK },

  // Next Floor CTA
  nextFloorBlock: { gap: 6 },
  nextTraitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, paddingHorizontal: 2 },
  nextEnemyLabel: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#4E341B', flexShrink: 1 },
  traitChips: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  traitPill: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  traitPillText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900' },
  nextFloorBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#0F766E', borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, borderColor: '#134E4A',
    paddingVertical: 13, paddingHorizontal: 14,
  },
  nextFloorBtnReady: { backgroundColor: '#15803D', borderColor: '#14532D' },
  nextFloorText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.6 },
});

export default LabShopView;
