/**
 * Summit Peak Shop (`src/lab/LabShopView.tsx`) — Visual-First, Zero-Clutter Wave Shop.
 *
 * Redesigned directly from live playtest feedback:
 *  - Adventure-Mode `<CoinBankAnimation>` flying gold coins + clinking SFX on floor clear!
 *  - Full rarity-colored card backgrounds (Common parchment, Uncommon sky-blue, Rare purple,
 *    Legendary crimson-gold) — zero rarity label text clutter!
 *  - 2–3 ultra-scannable color-coded stat bullets per card (readable in <1s, zero prose walls!)
 *  - Mobile-friendly Top-Bar `Lock` Mode toggle (removes confusing per-card padlocks; tap Lock,
 *    then tap any card to hold it for next floor!).
 *  - Clean 2×2 offer grid + compact 6-slot Equipped Weapons bar (tap to open dedicated
 *    `LabEvoModal`!). Zero inline Blueprint grid & zero inline Evolution prose wall.
 *  - Spotlight Coach targets (`lab:shop-offers`, `lab:shop-lock`) for effortless first-time onboarding.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Icon from '@/components/Icon';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { WeaponArtIcon } from '@/components/papercraft';
import CoinBankAnimation from '@/adventure/components/CoinBankAnimation';
import { INK, TactilePressable } from '@/adventure/components/ui';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { SpotlightTarget } from '@/spotlight';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  enemyForLabFloor,
  LAB_RARITIES,
  LAB_RARITY_MAP,
  LAB_RELIC_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import {
  computeLabLiveStats,
  LAB_EVOLVE_SHOP_COST,
  LAB_HEAL_COST,
  LAB_MAX_WEAPONS,
  LAB_VOICE_MAP,
  relicCount,
} from './engine';
import { getLabRelicStatLines, getLabWeaponStatLines } from './itemStats';
import type { LabItemStatLine, LabRunState } from './types';

const TRAIT_META: Record<string, { label: string; color: string; bg: string }> = {
  shape: { label: 'Shape', color: '#92400E', bg: '#FEF3C7' },
  color: { label: 'Color', color: '#0F766E', bg: '#CCFBF1' },
  number: { label: 'Count', color: '#1D4ED8', bg: '#DBEAFE' },
  shading: { label: 'Shading', color: '#6D28D9', bg: '#EDE9FE' },
};

const statToneColor = (tone: LabItemStatLine['tone']): string => {
  switch (tone) {
    case 'pos': return '#166534';
    case 'neg': return '#B91C1C';
    case 'synergy': return '#5B21B6';
    default: return '#334155';
  }
};

export interface LabShopViewProps {
  run: LabRunState;
  funRating: FunRating | null;
  funTags: FunTag[];
  onRateFight: (rating: FunRating | null, tags: FunTag[]) => void;
  onBuyOffer: (index: number) => void;
  onToggleLock: (index: number) => void;
  onReroll: () => void;
  onHeal: () => void;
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
  const [lockMode, setLockMode] = useState(false);

  const shop = run.shop;
  const stats = useMemo(() => computeLabLiveStats(run, null), [run]);
  const nextEnemy = useMemo(() => enemyForLabFloor(run.floor), [run.floor]);
  const unevolvedWeapons = useMemo(
    () => run.weapons.filter(id => !run.evolvedWeapons.includes(id)),
    [run.weapons, run.evolvedWeapons]
  );

  // Exit Lock Mode cleanly whenever a new floor's shop arrives
  useEffect(() => {
    setLockMode(false);
  }, [run.floor]);

  if (!shop) return null;

  const isFreeReroll = shop.freeRerollsLeft > 0;
  const effectiveRerollCost = isFreeReroll ? 0 : shop.rerollCost;
  const healAmount = 2 + relicCount(run, 'medic-pouch');
  const showCoopGiftBtn = Boolean(onSendShopGift && isCoop !== false);
  const useTwoCol = winW >= 340;
  const canOpenEvo = Boolean(onOpenEvoModal) && unevolvedWeapons.length > 0;
  const hasFreeEvo = run.freeEvoTokens > 0 && unevolvedWeapons.length > 0;

  const lastVic = run.lastVictory;
  const coinReward = lastVic?.coinReward ?? 0;
  const coinsBeforeBank = lastVic?.coinsBeforeReward ?? Math.max(0, run.coins - coinReward);
  const coinsAfterBank = lastVic?.coinsAfterReward ?? coinsBeforeBank + coinReward;

  return (
    <ScrollView
      style={st.scroll}
      contentContainerStyle={st.content}
      showsVerticalScrollIndicator={false}
      testID="lab-shop-view"
    >
      {/* 1. Compact Header Bar: Menu | Coins | Hearts | Build | Graph */}
      <View style={st.headerRow}>
        <TactilePressable onPress={onExit} style={st.backBtn} testID="lab-shop-exit">
          <Icon name="lorc/return-arrow" size={14} color={INK} noShadow />
        </TactilePressable>

        <View style={st.headerStats}>
          <View style={st.statPillGold} testID="lab-shop-coins">
            <Icon name="lorc/crown-coin" size={14} color="#A16207" noShadow />
            <Text style={st.statPillGoldText}>{run.coins}¢</Text>
          </View>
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
        </View>

        <View style={st.headerQuickBtns}>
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
      </View>

      {/* Co-Op Party Status Banner */}
      {coopBanner ? <View style={st.coopSlot}>{coopBanner}</View> : null}

      {/* 2. Adventure-Mode Coin Bank Animation (Flying Gold Coins + Clinking SFX!) */}
      {lastVic && coinReward > 0 && (
        <View style={st.coinBankWrap} testID="lab-victory-carryover">
          <CoinBankAnimation
            key={`bank-f${lastVic.floor}`}
            coinsEarned={coinReward}
            coinsBefore={coinsBeforeBank}
            coinsAfter={coinsAfterBank}
            earnedLabel={`FLOOR ${lastVic.floor} CLEAR`}
            purseLabel="YOUR COINS"
            subtitle={
              lastVic.hardenedSlotPower > 0
                ? `+${lastVic.hardenedSlotPower} permanent Slot Power hardened!`
                : undefined
            }
            tone="paper"
            playAudio
            testID="lab-coin-bank"
          />
        </View>
      )}

      {/* Co-Op Floor Damage Comparison Card */}
      {coopComparisonCard ? <View style={st.coopSlot}>{coopComparisonCard}</View> : null}

      {/* 3. Crisp Shop Action Bar: Lock Mode | Reroll | Heal | Free Evo | Co-Op Gift */}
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
          onPress={onHeal}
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
            onPress={onSendShopGift}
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

      {/* 4. 2×2 Rarity-Colored Shop Offer Grid (Zero prose walls, zero rarity text badges!) */}
      <SpotlightTarget id="lab:shop-offers" style={st.offersGrid}>
        {shop.offers.map((offer, idx) => {
          const isRelic = offer.kind === 'relic';
          const relic = isRelic ? LAB_RELIC_MAP.get(offer.itemId) : undefined;
          const weapon = !isRelic ? LAB_WEAPON_MAP.get(offer.itemId) : undefined;
          const name = relic?.name ?? weapon?.name ?? offer.itemId;
          const icon = relic?.icon ?? weapon?.icon ?? 'lorc/gems';
          const accent = relic?.accent ?? weapon?.accent ?? '#0F766E';
          const rarity = LAB_RARITY_MAP[offer.rarity];
          const statLines = isRelic
            ? getLabRelicStatLines(offer.itemId)
            : getLabWeaponStatLines(offer.itemId, false);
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
                {/* Top: Icon + Name */}
                <View style={st.offerHead}>
                  <View style={[st.offerIconWrap, { backgroundColor: rarity.iconBg, borderColor: rarity.border }]}>
                    {!isRelic ? (
                      <WeaponArtIcon
                        weaponId={LAB_VOICE_MAP[offer.itemId] ?? offer.itemId}
                        fallbackIcon={icon}
                        size={24}
                        color={accent}
                      />
                    ) : (
                      <Icon name={icon} size={20} color={accent} noShadow />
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
                </View>

                {/* Middle: 2–3 Color-Coded Scannable Stat Lines (ZERO prose paragraphs!) */}
                <View style={st.statBlock}>
                  {statLines.map((line, lineIdx) => (
                    <Text
                      key={lineIdx}
                      style={[st.statBullet, { color: statToneColor(line.tone) }]}
                      numberOfLines={2}
                    >
                      {line.text}
                    </Text>
                  ))}
                </View>

                {/* Bottom: Clean Price Pill / Lock Prompt */}
                <View style={st.offerFooter}>
                  <View
                    style={[
                      st.pricePill,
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
                    >
                      {offer.sold
                        ? 'OWNED'
                        : lockMode
                          ? offer.locked ? 'SAVED ✓' : 'TAP TO SAVE'
                          : beltFull
                            ? '6/6 FULL'
                            : `${offer.price}¢`}
                    </Text>
                  </View>
                </View>
              </View>
            </TactilePressable>
          );
        })}
      </SpotlightTarget>

      {/* 5. Compact 6-Slot Weapon Belt Strip (Tap any unevolved weapon to open Evolution Window!) */}
      <View style={st.weaponBar} testID="lab-shop-weapon-belt">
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
        <View style={st.weaponSlotsRow}>
          {Array.from({ length: LAB_MAX_WEAPONS }).map((_, slotIdx) => {
            const wid = run.weapons[slotIdx];
            const w = wid ? LAB_WEAPON_MAP.get(wid) : undefined;
            const evolved = wid ? run.evolvedWeapons.includes(wid) : false;
            const rarity = w ? LAB_RARITY_MAP[w.rarity] : undefined;
            if (!w || !rarity) {
              return <View key={slotIdx} style={st.weaponSlotEmpty} />;
            }
            return (
              <TactilePressable
                key={wid}
                onPress={() => {
                  if (!evolved && canOpenEvo) onOpenEvoModal?.();
                  else onOpenBuild();
                }}
                style={[
                  st.weaponSlotFilled,
                  { backgroundColor: rarity.cardBg, borderColor: evolved ? '#7C3AED' : rarity.border },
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
              </TactilePressable>
            );
          })}
        </View>
      </View>

      {/* 6. Bold GO Button + Next Enemy Trait Chips */}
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

      {/* 7. Optional PostHog Fun Rating tucked cleanly at bottom */}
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

  // Header
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  backBtn: {
    width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
  },
  headerStats: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statPillGold: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FEF9C3', borderRadius: 999, borderWidth: 1.5, borderColor: '#CA8A04',
    paddingHorizontal: 10, paddingVertical: 4.5,
  },
  statPillGoldText: { fontFamily: MONO_FONT, fontSize: 13.5, fontWeight: '900', color: '#713F12', fontVariant: ['tabular-nums'] },
  statPillHeart: {
    flexDirection: 'row', alignItems: 'center', gap: 3.5,
    backgroundColor: '#FEE2E2', borderRadius: 999, borderWidth: 1.5, borderColor: '#DC2626',
    paddingHorizontal: 9, paddingVertical: 4.5,
  },
  statPillHeartText: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: '#991B1B', fontVariant: ['tabular-nums'] },
  statPillShield: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#DCFCE7', borderRadius: 999, borderWidth: 1.5, borderColor: '#15803D',
    paddingHorizontal: 7, paddingVertical: 4.5,
  },
  statPillShieldText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: '#166534' },
  headerQuickBtns: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  quickBuildBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#CCFBF1', borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#0F766E',
    paddingHorizontal: 8, height: 32,
  },
  quickBuildText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: '#115E59' },
  quickGraphBtn: {
    width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FEF3C7', borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#D97706',
  },

  coopSlot: { width: '100%' },
  coinBankWrap: { width: '100%' },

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

  // 2×2 Color-Coded Offer Grid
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
  offerInner: { padding: 9, gap: 7, flex: 1, justifyContent: 'space-between' },
  offerHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  offerIconWrap: {
    width: 38, height: 38, borderRadius: 10, borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative',
  },
  legendStar: {
    position: 'absolute', top: -4, right: -4,
    width: 15, height: 15, borderRadius: 7.5, backgroundColor: '#B91C1C',
    alignItems: 'center', justifyContent: 'center',
  },
  offerTitleBox: { flex: 1, minWidth: 0, gap: 1 },
  offerName: { fontFamily: DISPLAY_FONT, fontSize: 13, lineHeight: 15.5, fontWeight: '900', color: INK },
  offerKindMicro: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '800', color: PAPER.inkMuted, letterSpacing: 0.4 },
  statBlock: { gap: 2.5 },
  statBullet: { fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 14.5, fontWeight: '800' },
  offerFooter: { flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 2 },
  pricePill: {
    backgroundColor: '#FEF08A', borderRadius: 8, borderWidth: 1.5, borderColor: '#CA8A04',
    paddingHorizontal: 10, paddingVertical: 3.5,
  },
  pricePillSold: { backgroundColor: '#E2E8F0', borderColor: '#94A3B8' },
  pricePillNoCoins: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  pricePillLockPrompt: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  pricePillSaved: { backgroundColor: '#B45309', borderColor: '#78350F' },
  priceText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  priceTextNoCoins: { color: '#991B1B' },
  priceTextLight: { color: '#FFFDF7' },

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
  weaponSlotFilled: {
    flex: 1, height: 38, borderRadius: 9, borderWidth: 1.8,
    alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  weaponSlotEmpty: {
    flex: 1, height: 38, borderRadius: 9, borderWidth: 1.3, borderStyle: 'dashed', borderColor: '#CBD5E1',
    backgroundColor: '#F8F5EC',
  },
  weaponEvoPip: {
    position: 'absolute', top: -4, right: -4,
    width: 14, height: 14, borderRadius: 7, backgroundColor: '#7C3AED',
    alignItems: 'center', justifyContent: 'center',
  },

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
