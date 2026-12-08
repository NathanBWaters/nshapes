/**
 * Prism Deck — Balatro-Style Shop Between Blinds.
 *
 * Compact Brotato-style horizontal shop rows, collapsed empty inventory summary strip
 * (~200px recovered above the fold), slim payout bar, and single-line sticky footer.
 */
import React, { useContext, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import {
  PaperTextureLayer,
  PaperTitle,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { WeaponArtwork } from '@/components/weapons/WeaponArtwork';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  CHARM_BY_ID,
  PATTERN_HAND_BY_ID,
  SPELL_BY_ID,
  VICTORY_ANTE,
  VOUCHER_BY_ID,
  getPatternHandStats,
  getSynergiesForCharm,
} from '@/prism';
import type { CharmRole, PrismRun } from '@/prism';
import PrismDeckModal from './PrismDeckModal';
import PrismJokerBelt from './PrismJokerBelt';
import { PRISM_THEME, playPrismSfx, roleColor } from './prismTheme';

export interface PrismShopProps {
  run: PrismRun;
  onBuyCharm: (offerIndex: number) => void;
  onBuyStarChart: (offerIndex: number) => void;
  onBuySpell: (offerIndex: number) => void;
  onBuyVoucher: () => void;
  onReroll: () => void;
  onReorderCharm: (fromIndex: number, toIndex: number) => void;
  onSellCharm: (index: number) => void;
  onLeaveShop: () => void;
  onOpenPause: () => void;
}

const ROLE_LABELS: Record<CharmRole, string> = {
  chips: '+Chips',
  mult: '+Mult',
  xmult: '×Mult',
  econ: 'Gold',
  utility: 'Utility',
};

const RARITY_LABELS: Record<'common' | 'uncommon' | 'rare', string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
};

const ARTWORK_RARITY: Record<'common' | 'uncommon' | 'rare', 'common' | 'rare' | 'epic'> = {
  common: 'common',
  uncommon: 'rare',
  rare: 'epic',
};

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const PrismShop: React.FC<PrismShopProps> = ({
  run,
  onBuyCharm,
  onBuyStarChart,
  onBuySpell,
  onBuyVoucher,
  onReroll,
  onReorderCharm,
  onSellCharm,
  onLeaveShop,
  onOpenPause,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width } = useWindowDimensions();
  const isWide = width >= 820;
  const isNarrowPhone = width < 380;

  const [deckModalOpen, setDeckModalOpen] = useState(false);

  const shop = run.shop;
  const ownedCharmIds = useMemo(
    () => new Set(run.charms.map(c => c.charmId)),
    [run.charms]
  );

  if (!shop) return null;

  const charmBeltFull = run.charms.length >= run.maxCharms;
  const spellPocketFull = run.spells.length >= run.maxSpells;
  const canReroll = run.gold >= shop.rerollCost;
  const isAfterBoss = run.blindIndex >= 2;
  const payout = run.lastBlindPayout;
  const inventoryEmpty = run.charms.length === 0 && run.spells.length === 0;
  const webPointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as never) : undefined;

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {/* Full-bleed dark forest-felt construction-paper tabletop */}
      <PaperTextureLayer tone="felt" opacity={0.85} />
      <View style={styles.tableTrimStitch} pointerEvents="none" />

      {/* Crisp Single-Row Top Shop Header */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <Icon name="lorc/cash" size={18} color={PRISM_THEME.gold} noShadow />
          <PaperTitle
            text="PRISM SHOP"
            size={isNarrowPhone ? 15 : 18}
            color={PAPER.gold}
            outlineColor={PAPER.ink}
            extrudeColor="#081A16"
            outlineWidth={2}
            extrudeDepth={2}
            align="left"
          />
          <Text style={styles.shopSub} numberOfLines={1}>
            {run.isEndless ? `Endless A${run.ante}` : `Ante ${run.ante}/${VICTORY_ANTE}`}
          </Text>
          {shop.discountedFromTag && (
            <View style={styles.discountChip}>
              <Text style={styles.discountChipText}>50% OFF</Text>
            </View>
          )}
        </View>

        <View style={styles.headerRight}>
          <View style={styles.goldPill}>
            <Text style={styles.goldPillText}>${run.gold}</Text>
          </View>
          <Pressable
            testID="prism-shop-pause"
            accessibilityRole="button"
            accessibilityLabel="Pause Menu"
            hitSlop={6}
            onPress={() => {
              playPrismSfx('click');
              onOpenPause();
            }}
            style={({ pressed }) => [styles.pauseBtn, pressed && styles.pressed, webPointer]}
          >
            <Icon name="lorc/gear-hammer" size={17} color={PRISM_THEME.textPrimary} noShadow />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          {/* Slim Payout Receipt */}
          {payout && (
            <View style={styles.payoutBar} testID="prism-shop-payout">
              <Text style={styles.payoutItem}>Base +${payout.blindReward}</Text>
              <Text style={styles.payoutSep}>·</Text>
              <Text style={styles.payoutItem}>Unused Hands +${payout.unusedHandsGold}</Text>
              <Text style={styles.payoutSep}>·</Text>
              <Text style={styles.payoutItem}>Interest +${payout.interestGold}</Text>
              {payout.charmBonusGold > 0 && (
                <>
                  <Text style={styles.payoutSep}>·</Text>
                  <Text style={styles.payoutItem}>Charms +${payout.charmBonusGold}</Text>
                </>
              )}
              {payout.investmentTagGold > 0 && (
                <>
                  <Text style={styles.payoutSep}>·</Text>
                  <Text style={styles.payoutItem}>Investment +${payout.investmentTagGold}</Text>
                </>
              )}
              <Text style={styles.payoutSep}>=</Text>
              <Text style={styles.payoutTotal}>+${payout.totalGold}</Text>
            </View>
          )}

          {/* Inventory Summary: collapses empty Charms + Spells into ONE slim 34px strip */}
          {inventoryEmpty ? (
            <View style={styles.emptyInventoryStrip}>
              <View style={styles.emptyInvGroup}>
                <Icon name="lorc/belt-buckles" size={13} color={PRISM_THEME.textMuted} noShadow />
                <Text style={styles.emptyInvText}>Charms 0/{run.maxCharms}</Text>
              </View>
              <Text style={styles.emptyInvSep}>·</Text>
              <View style={styles.emptyInvGroup}>
                <Icon name="lorc/crystal-wand" size={13} color={PRISM_THEME.textMuted} noShadow />
                <Text style={styles.emptyInvText}>Spells 0/{run.maxSpells}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.ownedInventoryWrap}>
              {run.charms.length > 0 && (
                <PrismJokerBelt
                  run={run}
                  canReorder
                  canSell
                  onReorder={onReorderCharm}
                  onSell={onSellCharm}
                  compact={!isWide}
                />
              )}

              {run.spells.length > 0 && (
                <View style={styles.heldSpellsBar}>
                  <Icon name="lorc/crystal-wand" size={13} color={PRISM_THEME.utilityTeal} noShadow />
                  <Text style={styles.heldSpellsLabel}>
                    SPELLS {run.spells.length}/{run.maxSpells}
                  </Text>
                  <View style={styles.heldSpellsRow}>
                    {run.spells.map(sp => {
                      const def = SPELL_BY_ID[sp.spellId];
                      return (
                        <View key={sp.instanceId} style={styles.heldSpellChip}>
                          <Icon name={def.icon} size={13} color={def.accentColor} noShadow />
                          <Text style={styles.heldSpellText}>{def.name}</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Toast */}
          {run.lastToast && (
            <View style={styles.toastStrip}>
              <Icon name="delapouite/sparkles" size={14} color={PRISM_THEME.gold} noShadow />
              <Text style={styles.toastText}>{run.lastToast}</Text>
            </View>
          )}

          {/* SHELF 1: CHARMS (Compact Brotato-style horizontal rows on mobile; 3-col on wide) */}
          <View style={styles.shelfSection}>
            <View style={styles.shelfHeaderRow}>
              <Text style={styles.shelfTitle}>CHARMS</Text>
              <Text style={styles.shelfSub}>
                Belt {run.charms.length}/{run.maxCharms} · Triggers L → R
              </Text>
            </View>
            <View style={[styles.shelfGrid, isWide && styles.shelfGrid3Col]}>
              {shop.charms.map((offer, idx) => {
                const def = CHARM_BY_ID[offer.charmId];
                if (!def) return null;
                const synergies = getSynergiesForCharm(def.id);
                const completedSynergy = synergies.find(pair => {
                  const partner = pair.charmA === def.id ? pair.charmB : pair.charmA;
                  return ownedCharmIds.has(partner);
                });
                const potentialSynergy = !completedSynergy ? synergies[0] : null;
                const potentialPartnerId = potentialSynergy
                  ? potentialSynergy.charmA === def.id
                    ? potentialSynergy.charmB
                    : potentialSynergy.charmA
                  : null;
                const canAfford = run.gold >= offer.price;
                const disabled = offer.sold || charmBeltFull || !canAfford;
                const rColor = roleColor(def.role);
                const priceLabel = offer.sold
                  ? 'SOLD'
                  : charmBeltFull
                    ? 'Full'
                    : offer.price === 0 || offer.freeFromTag
                      ? 'FREE!'
                      : `$${offer.price}`;

                return (
                  <Pressable
                    key={`${offer.charmId}-${idx}`}
                    testID={`prism-shop-charm-${idx}`}
                    accessibilityRole="button"
                    accessibilityState={{ disabled }}
                    disabled={disabled}
                    onPress={() => {
                      if (disabled) return;
                      playPrismSfx('buy');
                      onBuyCharm(idx);
                    }}
                    style={({ pressed }) => [
                      styles.charmOfferCard,
                      isWide && styles.charmOfferCardWide,
                      completedSynergy && !offer.sold && styles.synergyOfferCard,
                      offer.sold && styles.offerCardSold,
                      !offer.sold && disabled && styles.offerCardUnaffordable,
                      pressed && !disabled && styles.pressed,
                      !disabled && webPointer,
                    ]}
                  >
                    {/* Glowing SYNERGY! strip when paired with an owned charm */}
                    {completedSynergy && !offer.sold && (
                      <View style={styles.synergyBanner} testID={`prism-shop-synergy-${idx}`}>
                        <Icon name={completedSynergy.icon} size={13} color={PRISM_THEME.feltBg} noShadow />
                        <Text style={styles.synergyBannerText}>
                          SYNERGY! {completedSynergy.name} — {completedSynergy.description}
                        </Text>
                      </View>
                    )}

                    <View style={[styles.charmBodyRow, isWide && styles.charmBodyColWide]}>
                      <View style={styles.artworkTile}>
                        {def.artworkWeaponId ? (
                          <WeaponArtwork name={def.artworkWeaponId} rarity={ARTWORK_RARITY[def.rarity]} />
                        ) : (
                          <Icon name={def.icon} size={24} color={def.accentColor} noShadow />
                        )}
                      </View>

                      <View style={styles.charmMetaCol}>
                        <View style={styles.charmTitleLine}>
                          <Text style={styles.offerName} numberOfLines={1}>
                            {def.name}
                          </Text>
                          <View style={[styles.roleTag, { backgroundColor: 'rgba(11, 31, 28, 0.7)' }]}>
                            <Text style={[styles.roleTagText, { color: rColor }]}>
                              {ROLE_LABELS[def.role]}
                            </Text>
                          </View>
                          <Text style={styles.rarityText}>{RARITY_LABELS[def.rarity]}</Text>
                        </View>

                        <Text style={styles.offerDescCompact}>
                          {def.description}
                        </Text>

                        {potentialSynergy && potentialPartnerId && !offer.sold && (
                          <Text style={styles.synergyHintText} numberOfLines={1}>
                            Pairs with {CHARM_BY_ID[potentialPartnerId]?.name ?? potentialPartnerId}
                          </Text>
                        )}
                      </View>

                      <View
                        style={[
                          styles.priceTagPill,
                          isWide && styles.priceTagWide,
                          offer.sold && styles.priceBtnSold,
                          !offer.sold && !disabled && styles.priceBtnBuyable,
                        ]}
                      >
                        <Text
                          style={[
                            styles.priceTagText,
                            !offer.sold && !disabled && styles.priceBtnTextBuyable,
                          ]}
                          numberOfLines={1}
                        >
                          {priceLabel}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* SHELF 2 & 3: STAR CHARTS (2) & SPELLS (2-3) */}
          <View style={[styles.splitRow, isWide && styles.splitRowWide]}>
            {/* Star Charts */}
            <View style={[styles.shelfSection, isWide && styles.splitCol]}>
              <View style={styles.shelfHeaderRow}>
                <Text style={styles.shelfTitle}>STAR CHARTS</Text>
                <Text style={styles.shelfSub}>Permanent Hand upgrades</Text>
              </View>
              <View style={styles.stackGap}>
                {shop.starCharts.map((offer, idx) => {
                  const hand = PATTERN_HAND_BY_ID[offer.handId];
                  const curLv = run.handLevels[offer.handId] ?? 1;
                  const nextLv = curLv + offer.levelsGranted;
                  const curStats = getPatternHandStats(offer.handId, curLv);
                  const nextStats = getPatternHandStats(offer.handId, nextLv);
                  const disabled = offer.sold || run.gold < offer.price;

                  return (
                    <Pressable
                      key={`${offer.handId}-${idx}`}
                      testID={`prism-shop-chart-${idx}`}
                      accessibilityRole="button"
                      accessibilityState={{ disabled }}
                      disabled={disabled}
                      onPress={() => {
                        if (disabled) return;
                        playPrismSfx('buy');
                        onBuyStarChart(idx);
                      }}
                      style={({ pressed }) => [
                        styles.compactOfferCard,
                        offer.sold && styles.offerCardSold,
                        !offer.sold && disabled && styles.offerCardUnaffordable,
                        pressed && !disabled && styles.pressed,
                        !disabled && webPointer,
                      ]}
                    >
                      <View style={styles.smallIconTile}>
                        <Icon name="delapouite/falling-star" size={20} color={hand.accentColor} noShadow />
                      </View>
                      <View style={styles.compactMid}>
                        <View style={styles.compactTitleRow}>
                          <Text style={styles.offerName} numberOfLines={1}>
                            {hand.name}
                          </Text>
                          <Text style={styles.levelJumpText}>
                            Lv.{curLv} → Lv.{nextLv}
                          </Text>
                        </View>
                        <Text style={styles.statJumpText}>
                          {curStats.chips}×{curStats.mult} →{' '}
                          <Text style={styles.statJumpHighlight}>
                            {nextStats.chips}C × {nextStats.mult}M
                          </Text>
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.priceTagPill,
                          !offer.sold && !disabled && styles.priceBtnBuyable,
                        ]}
                      >
                        <Text
                          style={[
                            styles.priceTagText,
                            !offer.sold && !disabled && styles.priceBtnTextBuyable,
                          ]}
                        >
                          {offer.sold ? 'SOLD' : `$${offer.price}`}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Spells */}
            <View style={[styles.shelfSection, isWide && styles.splitCol]}>
              <View style={styles.shelfHeaderRow}>
                <Text style={styles.shelfTitle}>SPELLS</Text>
                <Text style={styles.shelfSub}>
                  Pocket {run.spells.length}/{run.maxSpells}
                </Text>
              </View>
              <View style={styles.stackGap}>
                {shop.spells.map((offer, idx) => {
                  const def = SPELL_BY_ID[offer.spellId];
                  const disabled = offer.sold || spellPocketFull || run.gold < offer.price;

                  return (
                    <Pressable
                      key={`${offer.spellId}-${idx}`}
                      testID={`prism-shop-spell-${idx}`}
                      accessibilityRole="button"
                      accessibilityState={{ disabled }}
                      disabled={disabled}
                      onPress={() => {
                        if (disabled) return;
                        playPrismSfx('buy');
                        onBuySpell(idx);
                      }}
                      style={({ pressed }) => [
                        styles.compactOfferCard,
                        offer.sold && styles.offerCardSold,
                        !offer.sold && disabled && styles.offerCardUnaffordable,
                        pressed && !disabled && styles.pressed,
                        !disabled && webPointer,
                      ]}
                    >
                      <View style={styles.smallIconTile}>
                        <Icon name={def.icon} size={20} color={def.accentColor} noShadow />
                      </View>
                      <View style={styles.compactMid}>
                        <View style={styles.compactTitleRow}>
                          <Text style={styles.offerName} numberOfLines={1}>
                            {def.name}
                          </Text>
                          <Text style={styles.spellShortText}>{def.shortLabel}</Text>
                        </View>
                        <Text style={styles.offerDescCompact}>
                          {def.description}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.priceTagPill,
                          !offer.sold && !disabled && styles.priceBtnBuyable,
                        ]}
                      >
                        <Text
                          style={[
                            styles.priceTagText,
                            !offer.sold && !disabled && styles.priceBtnTextBuyable,
                          ]}
                        >
                          {offer.sold
                            ? 'SOLD'
                            : spellPocketFull
                              ? 'Full'
                              : `$${offer.price}`}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* SHELF 4: ANTE VOUCHER (1 slot) */}
          <View style={styles.shelfSection}>
            <View style={styles.shelfHeaderRow}>
              <Text style={styles.shelfTitle}>ANTE VOUCHER</Text>
              <Text style={styles.shelfSub}>1 permanent upgrade per Ante</Text>
            </View>
            {shop.voucher ? (
              (() => {
                const vDef = VOUCHER_BY_ID[shop.voucher.voucherId];
                const disabled = shop.voucher.sold || run.gold < shop.voucher.price;
                return (
                  <View style={styles.voucherOuter}>
                    <WashiTape
                      variant="lavender"
                      angle={-3}
                      width={58}
                      height={14}
                      style={styles.voucherTape}
                    />
                    <Pressable
                      testID="prism-shop-voucher"
                      accessibilityRole="button"
                      accessibilityState={{ disabled }}
                      disabled={disabled}
                      onPress={() => {
                        if (disabled) return;
                        playPrismSfx('big_hit');
                        onBuyVoucher();
                      }}
                      style={({ pressed }) => [
                        styles.voucherCard,
                        shop.voucher?.sold && styles.offerCardSold,
                        !shop.voucher?.sold && disabled && styles.offerCardUnaffordable,
                        pressed && !disabled && styles.pressed,
                        !disabled && webPointer,
                      ]}
                    >
                      <View style={styles.smallIconTile}>
                        <Icon name={vDef.icon} size={22} color={vDef.accentColor} noShadow />
                      </View>
                      <View style={styles.compactMid}>
                        <View style={styles.compactTitleRow}>
                          <Text style={styles.offerName} numberOfLines={1}>
                            {vDef.name}
                          </Text>
                          <Text style={styles.permInlineLabel}>PERMANENT</Text>
                        </View>
                        <Text style={styles.offerDescCompact}>
                          {vDef.description}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.priceTagPill,
                          !shop.voucher.sold && !disabled && styles.priceBtnBuyable,
                        ]}
                      >
                        <Text
                          style={[
                            styles.priceTagText,
                            !shop.voucher.sold && !disabled && styles.priceBtnTextBuyable,
                          ]}
                        >
                          {shop.voucher.sold ? 'OWNED' : `$${shop.voucher.price}`}
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                );
              })()
            ) : (
              <View style={styles.voucherClaimedCard} testID="prism-shop-voucher">
                <Icon name="lorc/checked-shield" size={16} color={PRISM_THEME.econGreen} noShadow />
                <Text style={styles.voucherClaimedText}>
                  This Ante&apos;s Voucher has been claimed.
                </Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Crisp Single-Line Sticky Footer Action Bar */}
      <View
        style={[
          styles.footerBar,
          { paddingBottom: Math.max(10, insets.bottom) },
        ]}
      >
        <StitchedButton
          testID="prism-shop-reroll"
          accessibilityLabel={`Reroll shop for ${shop.rerollCost} dollars`}
          variant="teal"
          size="md"
          disabled={!canReroll}
          onPress={() => {
            if (!canReroll) return;
            playPrismSfx('reroll');
            onReroll();
          }}
        >
          <View style={styles.footerBtnInner}>
            <Icon name="lorc/cycle" size={14} color="#FFFFFF" noShadow />
            <Text style={styles.rerollBtnText} numberOfLines={1}>
              Reroll ${shop.rerollCost}
            </Text>
          </View>
        </StitchedButton>

        <StitchedButton
          testID="prism-shop-deck"
          accessibilityLabel="Open Deck and Pattern Hands viewer"
          variant="dark"
          size="md"
          onPress={() => {
            playPrismSfx('click');
            setDeckModalOpen(true);
          }}
        >
          <View style={styles.footerBtnInner}>
            <Icon name="delapouite/stack" size={14} color={PAPER.cream} noShadow />
            <Text style={styles.deckBtnText} numberOfLines={1}>
              Deck
            </Text>
          </View>
        </StitchedButton>

        <View style={styles.leaveBtnWrap}>
          <StitchedButton
            testID="prism-shop-leave"
            variant="gold"
            size="md"
            fullWidth
            staples={!isNarrowPhone}
            label={isAfterBoss ? `Next Ante ${run.ante + 1} →` : 'Next Blind →'}
            textStyle={styles.leaveBtnText}
            onPress={() => {
              playPrismSfx('click');
              onLeaveShop();
            }}
          />
        </View>
      </View>

      <PrismDeckModal
        visible={deckModalOpen}
        run={run}
        initialTab="deck"
        onClose={() => setDeckModalOpen(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PRISM_THEME.feltBg,
    position: 'relative',
  },
  tableTrimStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(215, 190, 150, 0.16)',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 50,
    backgroundColor: 'rgba(11, 32, 28, 0.78)',
    borderBottomWidth: 1.5,
    borderBottomColor: PRISM_THEME.stitchFelt,
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  shopSub: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  discountChip: {
    backgroundColor: 'rgba(56, 217, 155, 0.22)',
    borderWidth: 1,
    borderColor: PRISM_THEME.econGreen,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  discountChipText: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.econGreen,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  goldPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    borderBottomWidth: 2.5,
    borderBottomColor: PRISM_THEME.goldEdge,
  },
  goldPillText: {
    fontSize: 15,
    fontWeight: '900',
    color: PAPER.ink,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  pauseBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 2.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 20,
    alignItems: 'center',
  },
  innerWrap: {
    width: '100%',
    maxWidth: 1020,
    gap: 10,
  },
  payoutBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    borderBottomWidth: 3,
    borderBottomColor: PAPER.kraftRim,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    ...PAPER_SHADOW.sm,
  },
  payoutItem: {
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  payoutSep: {
    fontSize: 11,
    color: PAPER.kraftRim,
  },
  payoutTotal: {
    fontSize: 12,
    fontWeight: '900',
    color: '#8E620C',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  emptyInventoryStrip: {
    minHeight: 32,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyInvGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  emptyInvText: {
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  emptyInvSep: {
    fontSize: 12,
    color: 'rgba(178, 200, 192, 0.4)',
  },
  ownedInventoryWrap: {
    gap: 8,
  },
  heldSpellsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  heldSpellsLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: PRISM_THEME.utilityTeal,
    fontFamily: MONO_FONT,
  },
  heldSpellsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  heldSpellChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: PRISM_THEME.feltDeep,
  },
  heldSpellText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  toastStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 222, 0, 0.12)',
  },
  toastText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  shelfSection: {
    gap: 7,
  },
  shelfHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 6,
  },
  shelfTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: PRISM_THEME.gold,
  },
  shelfSub: {
    fontSize: 11,
    color: PRISM_THEME.textMuted,
  },
  shelfGrid: {
    gap: 8,
  },
  shelfGrid3Col: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  charmOfferCard: {
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderTopColor: PAPER_RIM.dark,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 10,
    gap: 7,
    ...PAPER_SHADOW.sm,
  },
  charmOfferCardWide: {
    flex: 1,
  },
  synergyOfferCard: {
    borderWidth: 2,
    borderColor: PRISM_THEME.gold,
    borderBottomColor: PRISM_THEME.goldEdge,
    backgroundColor: PRISM_THEME.feltElevated,
  },
  offerCardSold: {
    opacity: 0.42,
    borderBottomWidth: 1.5,
  },
  offerCardUnaffordable: {
    opacity: 0.72,
  },
  synergyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  synergyBannerText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
  },
  charmBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  charmBodyColWide: {
    flexDirection: 'column',
    alignItems: 'stretch',
    flex: 1,
  },
  artworkTile: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltDeep,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  charmMetaCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  charmTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  offerName: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  roleTag: {
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  roleTagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  rarityText: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
  },
  synergyHintText: {
    fontSize: 11,
    color: PRISM_THEME.xMultPurple,
    fontWeight: '700',
  },
  splitRow: {
    gap: 10,
  },
  splitRowWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  splitCol: {
    flex: 1,
  },
  stackGap: {
    gap: 8,
  },
  compactOfferCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 10,
    ...PAPER_SHADOW.sm,
  },
  smallIconTile: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltDeep,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  compactMid: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  compactTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  levelJumpText: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.chipsBlue,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  statJumpText: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  statJumpHighlight: {
    color: PRISM_THEME.textPrimary,
    fontWeight: '800',
  },
  spellShortText: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.econGreen,
  },
  offerDescCompact: {
    fontSize: 12,
    lineHeight: 16,
    color: PRISM_THEME.textMuted,
  },
  priceTagPill: {
    minWidth: 56,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  priceTagWide: {
    marginTop: 'auto',
    width: '100%',
  },
  priceBtnBuyable: {
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.goldEdge,
  },
  priceBtnSold: {
    backgroundColor: PRISM_THEME.feltDeep,
  },
  priceTagText: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  priceBtnTextBuyable: {
    color: PAPER.ink,
  },
  voucherOuter: {
    position: 'relative',
    marginTop: 5,
  },
  voucherTape: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    zIndex: 10,
  },
  voucherCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PRISM_THEME.feltElevated,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(198, 142, 254, 0.72)',
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 10,
    paddingTop: 12,
    ...PAPER_SHADOW.sm,
  },
  permInlineLabel: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.xMultPurple,
    letterSpacing: 0.4,
  },
  voucherClaimedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    backgroundColor: PRISM_THEME.feltDeep,
  },
  voucherClaimedText: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
    fontWeight: '700',
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingTop: 9,
    backgroundColor: PRISM_THEME.feltDeep,
    borderTopWidth: 1.5,
    borderTopColor: PRISM_THEME.stitchFelt,
  },
  footerBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  rerollBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFFFF',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  deckBtnText: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PAPER.cream,
    flexShrink: 1,
  },
  leaveBtnWrap: {
    flex: 1,
    minWidth: 0,
  },
  leaveBtnText: {
    fontSize: 13.5,
    letterSpacing: 0.3,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});

export default PrismShop;
