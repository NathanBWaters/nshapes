/**
 * Summit Peak Shop — Converters & Board Weapons, Progressive Carrying Stats,
 * PostHog Floor Fun Rating (`RoundFunPrompt`), Synergy Pivot Highlights,
 * Interactive Run Board Blueprint, Permanent Morph Forge, and Co-Op Ready/Gift support.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { PaperTextureLayer, WeaponArtIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/adventure/components/ui';
import type { FunRating, FunTag } from '@/analytics/fightEvent';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  enemyForLabFloor,
  getLabFighterPassive,
  LAB_RARITIES,
  LAB_RARITY_MAP,
  LAB_RELIC_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import {
  computeLabLiveStats,
  formatLabStatValue,
  getVisibleLabAttributes,
  isLabStatOverflow,
  LAB_EVOLVE_SHOP_COST,
  LAB_GRID_COLS,
  LAB_HEAL_COST,
  LAB_LINK_FORGE_COST,
  LAB_MAX_ACTIVE_LINKS,
  LAB_MAX_WEAPONS,
  LAB_SLOT_FORGE_COST,
  LAB_VOICE_MAP,
  relicCount,
  targetLabBoardSize,
} from './engine';
import { LabScopeBadge, LabScopeLegend } from './LabScopeBadge';
import type { LabRunState } from './types';

const TRAIT_SHORT_LABEL: Record<string, string> = {
  shape: 'Shape',
  color: 'Color',
  number: 'Number',
  shading: 'Shading',
};

export interface LabShopViewProps {
  run: LabRunState;
  funRating: FunRating | null;
  funTags: FunTag[];
  onRateFight: (rating: FunRating | null, tags: FunTag[]) => void;
  onBuyOffer: (index: number) => void;
  onToggleLock: (index: number) => void;
  onReroll: () => void;
  onForgeSlot: (slotIndex: number) => void;
  onForgeLink: () => void;
  onEvolveWeapon: (weaponId: string) => void;
  onHeal: () => void;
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
  onForgeSlot,
  onForgeLink,
  onEvolveWeapon,
  onHeal,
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
  const shop = run.shop;
  const stats = useMemo(() => computeLabLiveStats(run, null), [run]);
  const visibleAttrs = useMemo(() => getVisibleLabAttributes(run, null, stats, null), [run, stats]);
  const fighterPassive = useMemo(() => getLabFighterPassive(run.fighter), [run.fighter]);
  const nextEnemy = useMemo(() => enemyForLabFloor(run.floor), [run.floor]);
  const boardSize = useMemo(() => targetLabBoardSize(run), [run]);
  const rows = Math.max(2, Math.ceil(boardSize / LAB_GRID_COLS));

  const unevolvedWeapons = useMemo(
    () => run.weapons.filter(id => !run.evolvedWeapons.includes(id)),
    [run.weapons, run.evolvedWeapons]
  );

  if (!shop) return null;

  const isFreeReroll = shop.freeRerollsLeft > 0;
  const effectiveRerollCost = isFreeReroll ? 0 : shop.rerollCost;
  const healAmount = 2 + relicCount(run, 'medic-pouch');
  const showCoopGiftBtn = Boolean(onSendShopGift && isCoop !== false);

  return (
    <ScrollView
      style={st.scroll}
      contentContainerStyle={st.content}
      showsVerticalScrollIndicator={false}
      testID="lab-shop-view"
    >
      {/* Top Bar */}
      <View style={st.headerRow}>
        <TactilePressable onPress={onExit} style={st.backBtn} testID="lab-shop-exit">
          <Icon name="lorc/return-arrow" size={14} color={INK} noShadow />
          <Text style={st.backBtnText}>Menu</Text>
        </TactilePressable>
        <View style={st.headerStats}>
          {stats.shields > 0 && (
            <View style={st.statPillShield}>
              <Icon name="lorc/checked-shield" size={13} color="#15803D" noShadow />
              <Text style={st.statPillShieldText}>{stats.shields}</Text>
            </View>
          )}
          <View style={st.statPillGold} testID="lab-shop-coins">
            <Icon name="lorc/crown-coin" size={14} color="#A16207" noShadow />
            <Text style={st.statPillGoldText}>{run.coins}¢</Text>
          </View>
          <View style={st.statPillHeart}>
            <Icon name="lorc/shining-heart" size={13} color="#DC2626" noShadow />
            <Text style={st.statPillHeartText}>{run.hearts}/{run.maxHearts}</Text>
          </View>
        </View>
      </View>

      {/* Co-Op Party Status Banner */}
      {coopBanner ? <View style={st.coopSlot}>{coopBanner}</View> : null}

      {/* Build & Match Receipt Quick-Inspect Bar */}
      <View style={st.inspectBarRow}>
        <TactilePressable
          testID="lab-shop-build-btn"
          onPress={onOpenBuild}
          style={st.inspectActionBtn}
          accessibilityRole="button"
          accessibilityLabel="Inspect your full build, weapons, and relics"
        >
          <Icon name="lorc/gems" size={14} color="#0F766E" noShadow />
          <Text style={st.inspectActionText} numberOfLines={1}>
            My Build ({run.weapons.length}W · {run.relics.length}R)
          </Text>
        </TactilePressable>
        {run.lastFloorHistory.length > 0 && (
          <TactilePressable
            testID="lab-shop-breakdown-btn"
            onPress={onOpenBreakdown}
            style={st.inspectReceiptBtn}
            accessibilityRole="button"
            accessibilityLabel="Inspect last floor match breakdown receipt"
          >
            <Icon name="lorc/scroll-unfurled" size={14} color="#B45309" noShadow />
            <Text style={st.inspectReceiptText} numberOfLines={1}>
              Match Receipt ({run.lastFloorHistory.length})
            </Text>
          </TactilePressable>
        )}
      </View>

      {/* Carryover Celebration Banner */}
      {run.lastVictory && (
        <View style={[st.victoryCard, PAPER_SHADOW.sm]} testID="lab-victory-carryover">
          <PaperTextureLayer tone="cream" opacity={0.35} borderRadius={14} />
          <View style={st.victoryTop}>
            <Icon name="lorc/trophy" size={18} color="#B45309" noShadow />
            <Text style={st.victoryTitle} numberOfLines={1}>
              FLOOR {run.lastVictory.floor} CLEARED · {run.lastVictory.enemyName.toUpperCase()}
            </Text>
          </View>
          <View style={st.carryoverChips}>
            <View style={st.carryChipGold}>
              <Text style={st.carryChipText}>+{run.lastVictory.coinReward}¢ Reward</Text>
            </View>
            {run.lastVictory.longestChainSteps >= 4 && (
              <View style={st.carryChipIndigo}>
                <Text style={st.carryChipText}>{run.lastVictory.longestChainSteps}-Step Chain!</Text>
              </View>
            )}
            {run.lastVictory.hardenedSlotPower > 0 && (
              <View style={st.carryChipAmber}>
                <Text style={st.carryChipText}>+{run.lastVictory.hardenedSlotPower} Slot Power Hardened!</Text>
              </View>
            )}
            {run.lastVictory.gainedStartingLinks > 0 && (
              <View style={st.carryChipTeal}>
                <Text style={st.carryChipText}>+1 Permanent Starting Link!</Text>
              </View>
            )}
            {run.lastVictory.earnedFreeEvo && (
              <View style={st.carryChipPurple}>
                <Text style={st.carryChipText}>FREE Permanent Evolution Earned!</Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Co-Op Floor Damage Comparison Card */}
      {coopComparisonCard ? <View style={st.coopSlot}>{coopComparisonCard}</View> : null}

      {/* Compact PostHog Fun Rating Prompt (merges in-place into staged fight_ended!) */}
      {run.lastVictory && (
        <RoundFunPrompt
          compact
          title="Was that floor fun?"
          rating={funRating}
          tags={funTags}
          onChange={onRateFight}
          testIDPrefix="lab-fun"
        />
      )}

      {/* Active Fighter Passive Reminder */}
      <View style={[st.heroStrip, { borderColor: `${fighterPassive.accent}77` }]}>
        <Icon name={fighterPassive.icon} size={18} color={fighterPassive.accent} noShadow />
        <View style={st.heroStripCol}>
          <Text style={[st.heroStripTitle, { color: fighterPassive.accent }]} numberOfLines={1}>
            {run.fighter} · {fighterPassive.title}
          </Text>
          <Text style={st.heroStripBody}>{fighterPassive.summary}</Text>
        </View>
      </View>

      {/* Live Persistent Carrying Stats (Progressive Disclosure: only shows active stats!) */}
      <View style={st.sectionBlock}>
        <Text style={st.sectionHeader}>YOUR SUMMIT PEAK STATS</Text>
        <View style={st.attrGrid} testID="lab-shop-stats">
          {visibleAttrs.map(attr => {
            const val = formatLabStatValue(attr.id, stats, null, false);
            const overflow = isLabStatOverflow(attr.id, stats);
            return (
              <View
                key={attr.id}
                testID={`lab-shop-stat-${attr.id}`}
                style={[
                  st.attrPill,
                  { backgroundColor: attr.bg, borderColor: overflow ? '#EA580C' : `${attr.color}55` },
                  overflow && st.attrPillOverflow,
                ]}
              >
                <Icon name={attr.icon} size={13} color={attr.color} noShadow />
                <Text style={[st.attrLabel, { color: attr.color }]}>{attr.short}</Text>
                <Text style={[st.attrVal, { color: INK }]}>{val}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* Converter & Weapon Shop */}
      <View style={st.sectionBlock}>
        <View style={st.sectionHeaderRow}>
          <Text style={st.sectionHeader}>CONVERTERS &amp; BOARD WEAPONS</Text>
          <View style={st.shopMiniActions}>
            <TactilePressable
              testID="lab-shop-reroll"
              onPress={onReroll}
              disabled={run.coins < effectiveRerollCost}
              style={[
                st.miniBtn,
                isFreeReroll && st.miniBtnFree,
                run.coins < effectiveRerollCost && st.miniBtnDisabled,
              ]}
            >
              <Icon name="delapouite/rolling-dices" size={13} color={isFreeReroll ? '#FFFFFF' : INK} noShadow />
              <Text style={[st.miniBtnText, isFreeReroll && st.miniBtnTextFree]} numberOfLines={1}>
                {isFreeReroll ? 'Free Reroll!' : `Reroll ${shop.rerollCost}¢`}
              </Text>
            </TactilePressable>
            <TactilePressable
              testID="lab-shop-heal"
              onPress={onHeal}
              disabled={shop.healed || run.coins < LAB_HEAL_COST || run.hearts >= run.maxHearts}
              style={[
                st.miniBtn,
                (shop.healed || run.coins < LAB_HEAL_COST || run.hearts >= run.maxHearts) && st.miniBtnDisabled,
              ]}
            >
              <Icon name="lorc/shining-heart" size={12} color="#DC2626" noShadow />
              <Text style={st.miniBtnText} numberOfLines={1}>
                {shop.healed ? 'Healed' : `+${healAmount} ♥ (${LAB_HEAL_COST}¢)`}
              </Text>
            </TactilePressable>
            {showCoopGiftBtn && (
              <TactilePressable
                testID="lab-shop-gift-ally"
                onPress={onSendShopGift}
                disabled={Boolean(shopGiftSent)}
                style={[
                  st.miniBtn,
                  st.miniBtnGift,
                  shopGiftSent && st.miniBtnDisabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel={shopGiftSent ? 'Gift sent to ally' : 'Gift +15 coins to ally'}
              >
                <Icon name="delapouite/present" size={13} color={shopGiftSent ? '#64748B' : '#6D28D9'} noShadow />
                <Text style={[st.miniBtnText, st.miniBtnTextGift]} numberOfLines={1}>
                  {shopGiftSent ? 'Gift Sent!' : 'Gift +15¢ to Ally'}
                </Text>
              </TactilePressable>
            )}
          </View>
        </View>

        {/* Clear 1-Line Persistence Key + Live Rarity Odds & Luck Bar */}
        <LabScopeLegend testID="lab-shop-scope-legend" />

        <View style={st.rarityOddsBar} testID="lab-shop-rarity-odds">
          <View style={st.luckTag}>
            <Icon name="lorc/clover" size={12} color="#15803D" noShadow />
            <Text style={st.luckTagText}>LUCK +{stats.luck}</Text>
          </View>
          <View style={st.oddsRow}>
            {LAB_RARITIES.map((rm, idx) => {
              const pct = shop.rarityOdds[idx] ?? 0;
              return (
                <View key={rm.tier} style={[st.oddsChip, { backgroundColor: rm.bg, borderColor: rm.border }]}>
                  <Text style={[st.oddsChipText, { color: rm.color }]}>
                    {rm.label.slice(0, 3).toUpperCase()} {pct}%
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={st.offersGrid}>
          {shop.offers.map((offer, idx) => {
            const isRelic = offer.kind === 'relic';
            const relic = isRelic ? LAB_RELIC_MAP.get(offer.itemId) : undefined;
            const weapon = !isRelic ? LAB_WEAPON_MAP.get(offer.itemId) : undefined;
            const name = relic?.name ?? weapon?.name ?? offer.itemId;
            const summary = relic?.summary ?? weapon?.summary ?? '';
            const icon = relic?.icon ?? weapon?.icon ?? 'lorc/gems';
            const accent = relic?.accent ?? weapon?.accent ?? '#0F766E';
            const rarityMeta = LAB_RARITY_MAP[offer.rarity];
            const itemScope = relic?.scope ?? weapon?.scope ?? 'run';
            const canAfford = !offer.sold && run.coins >= offer.price;
            const beltFull = !isRelic && run.weapons.length >= LAB_MAX_WEAPONS;
            const tradeoffText = offer.tradeoffLabel ?? relic?.tradeoffLabel ?? weapon?.tradeoffLabel;

            return (
              <View
                key={offer.id}
                style={[
                  st.offerCard,
                  PAPER_SHADOW.sm,
                  { borderColor: offer.sold ? PAPER.kraftRim : rarityMeta.border, borderWidth: offer.rarity >= 3 && !offer.sold ? 2 : 1.5 },
                  offer.locked && !offer.sold && st.offerCardLocked,
                  offer.sold && st.offerCardSold,
                ]}
              >
                {offer.synergyCallout && !offer.sold && (
                  <View style={[st.synergyBanner, { backgroundColor: accent }]}>
                    <Icon name="delapouite/sparkles" size={12} color="#FFFDF7" noShadow />
                    <Text style={st.synergyBannerText} numberOfLines={1}>{offer.synergyCallout}</Text>
                  </View>
                )}
                <View style={st.offerBody}>
                  <View style={st.offerTopRow}>
                    <TactilePressable
                      testID={`lab-shop-offer-${idx}`}
                      onPress={() => onBuyOffer(idx)}
                      disabled={!canAfford || beltFull}
                      style={[st.offerBuyArea, (!canAfford || beltFull) && !offer.sold && st.offerCardDim]}
                    >
                      <View style={[st.offerIconWrap, { backgroundColor: rarityMeta.bg, borderColor: rarityMeta.border }]}>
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
                      </View>
                      <View style={st.offerTitleCol}>
                        <View style={st.offerTagRow}>
                          <View style={[st.rarityBadge, { backgroundColor: rarityMeta.bg, borderColor: rarityMeta.border }]}>
                            <Text style={[st.rarityBadgeText, { color: rarityMeta.color }]}>{rarityMeta.label.toUpperCase()}</Text>
                          </View>
                          <LabScopeBadge scope={itemScope} compact testID={`lab-shop-scope-${idx}`} />
                          <Text style={st.offerKindTag} numberOfLines={1}>
                            {isRelic
                              ? relic?.bridgeLabel ?? 'RELIC'
                              : weapon?.isBoardShaper
                                ? `BOARD SHAPER (${run.weapons.length}/${LAB_MAX_WEAPONS})`
                                : `WEAPON (${run.weapons.length}/${LAB_MAX_WEAPONS})`}
                          </Text>
                        </View>
                        <Text style={st.offerName} numberOfLines={1}>{name}</Text>
                      </View>
                      <View style={[st.priceTag, offer.sold && st.priceTagSold, !canAfford && !offer.sold && st.priceTagNoCoins]}>
                        <Text style={[st.priceText, !canAfford && !offer.sold && st.priceTextNoCoins]}>
                          {offer.sold ? 'OWNED' : `${offer.price}¢`}
                        </Text>
                      </View>
                    </TactilePressable>

                    {!offer.sold && (
                      <TactilePressable
                        testID={`lab-shop-lock-${idx}`}
                        onPress={() => onToggleLock(idx)}
                        style={[st.lockBtn, offer.locked && st.lockBtnActive]}
                        accessibilityRole="button"
                        accessibilityLabel={offer.locked ? `Unlock ${name}` : `Lock ${name} for next floor`}
                      >
                        <Icon name="lorc/padlock" size={14} color={offer.locked ? '#FFFDF7' : INK} noShadow />
                      </TactilePressable>
                    )}
                  </View>

                  {!!tradeoffText && !offer.sold && (
                    <View style={st.tradeoffRow}>
                      <View style={st.tradeoffBadge}>
                        <Text style={st.tradeoffBadgeText}>TRADE-OFF: {tradeoffText}</Text>
                      </View>
                      {offer.locked && (
                        <View style={st.lockedPill}>
                          <Text style={st.lockedPillText}>LOCKED · PRICE FROZEN</Text>
                        </View>
                      )}
                    </View>
                  )}
                  {!tradeoffText && offer.locked && !offer.sold && (
                    <View style={st.tradeoffRow}>
                      <View style={st.lockedPill}>
                        <Text style={st.lockedPillText}>LOCKED · PRICE FROZEN</Text>
                      </View>
                    </View>
                  )}

                  <Text style={st.offerSummary}>{summary}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </View>

      {/* Interactive Persistent Board Blueprint Workshop */}
      <View style={[st.blueprintCard, PAPER_SHADOW.sm]}>
        <PaperTextureLayer tone="cream" opacity={0.35} borderRadius={14} />
        <View style={st.sectionHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.sectionHeader}>RUN BOARD BLUEPRINT (PERSISTS EVERY FLOOR!)</Text>
            <Text style={st.blueprintHint}>
              Tap any board square below to stamp +3 permanent Slot Power ({LAB_SLOT_FORGE_COST}¢).
            </Text>
          </View>
          <TactilePressable
            testID="lab-forge-link"
            onPress={onForgeLink}
            disabled={run.coins < LAB_LINK_FORGE_COST || run.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS}
            style={[
              st.linkForgeBtn,
              (run.coins < LAB_LINK_FORGE_COST || run.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS) && st.miniBtnDisabled,
            ]}
          >
            <Icon name="lorc/linked-rings" size={14} color="#0F766E" noShadow />
            <Text style={st.linkForgeText}>+1 Start Link ({LAB_LINK_FORGE_COST}¢)</Text>
          </TactilePressable>
        </View>

        <View style={st.miniGrid}>
          {Array.from({ length: rows }).map((_, r) => (
            <View key={r} style={st.miniRow}>
              {Array.from({ length: LAB_GRID_COLS }).map((__, c) => {
                const idx = r * LAB_GRID_COLS + c;
                if (idx >= boardSize) return <View key={idx} style={st.miniCellSpacer} />;
                const power = Math.round(run.slotPower[idx] ?? 0);
                const canForge = run.coins >= LAB_SLOT_FORGE_COST;
                return (
                  <TactilePressable
                    key={idx}
                    testID={`lab-blueprint-slot-${idx}`}
                    onPress={() => onForgeSlot(idx)}
                    disabled={!canForge}
                    style={[
                      st.miniCell,
                      power >= 30
                        ? st.miniCellTier4
                        : power >= 12
                          ? st.miniCellTier3
                          : power >= 5
                            ? st.miniCellTier2
                            : power > 0
                              ? st.miniCellTier1
                              : null,
                      !canForge && st.miniCellDim,
                    ]}
                  >
                    <Icon
                      name="lorc/anvil"
                      size={12}
                      color={power >= 30 ? '#BE123C' : power >= 12 ? '#6D28D9' : power > 0 ? '#B45309' : '#94A3B8'}
                      noShadow
                    />
                    <Text style={[st.miniCellVal, power > 0 && st.miniCellValHot]}>
                      {power > 0 ? `+${power}` : '+3'}
                    </Text>
                  </TactilePressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {/* Permanent Weapon Evolution Forge */}
      {unevolvedWeapons.length > 0 && (
        <View style={[st.evoCard, PAPER_SHADOW.sm]}>
          <View style={st.sectionHeaderRow}>
            <Text style={st.sectionHeader}>
              PERMANENT WEAPON MORPHS {run.freeEvoTokens > 0 ? `(${run.freeEvoTokens} FREE TOKEN!)` : `(${LAB_EVOLVE_SHOP_COST}¢)`}
            </Text>
            <LabScopeBadge scope="run" compact />
          </View>
          <Text style={st.blueprintHint}>
            Permanently upgrades a weapon&apos;s board behavior for the rest of the run — active from Match 1!
          </Text>
          <View style={st.evoList}>
            {unevolvedWeapons.map(wid => {
              const w = LAB_WEAPON_MAP.get(wid);
              if (!w) return null;
              const isFree = run.freeEvoTokens > 0;
              const canEvolve = isFree || run.coins >= LAB_EVOLVE_SHOP_COST;
              return (
                <TactilePressable
                  key={wid}
                  testID={`lab-evolve-${wid}`}
                  onPress={() => onEvolveWeapon(wid)}
                  disabled={!canEvolve}
                  style={[st.evoRow, !canEvolve && st.miniBtnDisabled]}
                >
                  <WeaponArtIcon
                    weaponId={LAB_VOICE_MAP[w.id] ?? w.id}
                    fallbackIcon={w.icon}
                    size={22}
                    color={w.accent}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={st.evoRowTitle}>{w.name} → {w.evoName}</Text>
                    <Text style={st.evoRowDesc}>{w.evoSummary}</Text>
                  </View>
                  <View style={[st.evoCostPill, isFree && st.evoCostPillFree]}>
                    <Text style={[st.evoCostText, isFree && st.evoCostTextFree]}>
                      {isFree ? 'FREE' : `${LAB_EVOLVE_SHOP_COST}¢`}
                    </Text>
                  </View>
                </TactilePressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Next Floor Preview + CTA */}
      <View style={st.nextPreviewRow}>
        <Text style={st.nextPreviewText}>
          Next Traits: {nextEnemy.startTraits.map(t => TRAIT_SHORT_LABEL[t] ?? t).join(' · ')}
          {nextEnemy.shiftTraits ? ` → Shifts mid-fight!` : ''}
        </Text>
      </View>
      <TactilePressable
        testID="lab-shop-next-floor"
        onPress={onNextFloor}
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
          {coopNextFloorLabel ?? `START FLOOR ${run.floor} · ${nextEnemy.name.toUpperCase()} (${nextEnemy.hp} HP)`}
        </Text>
      </TactilePressable>
    </ScrollView>
  );
};

const st = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 14, paddingBottom: 34, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingHorizontal: 10, paddingVertical: 6,
  },
  backBtnText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: INK },
  inspectBarRow: { flexDirection: 'row', gap: 8 },
  inspectActionBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#CCFBF1', borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#0F766E',
    paddingHorizontal: 10, paddingVertical: 8,
  },
  inspectActionText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: '#115E59' },
  inspectReceiptBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#FEF3C7', borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#D97706',
    paddingHorizontal: 10, paddingVertical: 8,
  },
  inspectReceiptText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: '#78350F' },
  headerStats: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  statPillShield: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#DCFCE7', borderRadius: 999, borderWidth: 1.5, borderColor: '#15803D',
    paddingHorizontal: 9, paddingVertical: 5,
  },
  statPillShieldText: { fontFamily: MONO_FONT, fontSize: 13, fontWeight: '900', color: '#166534' },
  statPillGold: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#FEF9C3', borderRadius: 999, borderWidth: 1.5, borderColor: '#CA8A04',
    paddingHorizontal: 11, paddingVertical: 5,
  },
  statPillGoldText: { fontFamily: MONO_FONT, fontSize: 13.5, fontWeight: '900', color: '#713F12', fontVariant: ['tabular-nums'] },
  statPillHeart: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FEE2E2', borderRadius: 999, borderWidth: 1.5, borderColor: '#DC2626',
    paddingHorizontal: 10, paddingVertical: 5,
  },
  statPillHeartText: { fontFamily: MONO_FONT, fontSize: 13, fontWeight: '900', color: '#991B1B', fontVariant: ['tabular-nums'] },
  victoryCard: {
    position: 'relative', backgroundColor: '#FFFBEB', borderRadius: 14,
    borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#D97706', padding: 12, gap: 8,
  },
  victoryTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  victoryTitle: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: '#78350F', letterSpacing: 0.4, flexShrink: 1 },
  carryoverChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  carryChipGold: { backgroundColor: '#FEF08A', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3.5 },
  carryChipIndigo: { backgroundColor: '#E0E7FF', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3.5 },
  carryChipAmber: { backgroundColor: '#FFEDD5', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3.5 },
  carryChipTeal: { backgroundColor: '#CCFBF1', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3.5 },
  carryChipPurple: { backgroundColor: '#EDE9FE', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3.5 },
  carryChipText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: INK },
  heroStrip: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: '#FFFDF7', borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 10, paddingVertical: 8,
  },
  heroStripCol: { flex: 1, minWidth: 0, gap: 1 },
  heroStripTitle: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900' },
  heroStripBody: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '600', color: '#3F3022' },
  sectionBlock: { gap: 7 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  sectionHeader: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7, color: PAPER.inkMuted },
  attrGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  attrPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: 8, borderWidth: 1.2, paddingHorizontal: 8, paddingVertical: 4,
  },
  attrPillOverflow: { borderWidth: 2 },
  attrLabel: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900' },
  attrVal: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  shopMiniActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  miniBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: PAPER.cream, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim,
    paddingHorizontal: 8, paddingVertical: 4.5,
  },
  miniBtnFree: { backgroundColor: '#A16207', borderColor: '#713F12' },
  miniBtnGift: { backgroundColor: '#EDE9FE', borderColor: '#7C3AED' },
  miniBtnDisabled: { opacity: 0.45 },
  miniBtnText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  miniBtnTextFree: { color: '#FFFFFF' },
  miniBtnTextGift: { color: '#5B21B6' },
  coopSlot: { width: '100%' },
  offersGrid: { gap: 8 },
  rarityOddsBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6,
    backgroundColor: '#FFFDF7', borderRadius: 10, borderWidth: 1.2, borderColor: PAPER.kraftRim,
    paddingHorizontal: 9, paddingVertical: 5,
  },
  luckTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  luckTagText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: '#15803D' },
  oddsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  oddsChip: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1.5 },
  oddsChipText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900' },
  offerCard: {
    backgroundColor: '#FFFDF7', borderRadius: 13, borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: PAPER.kraftRim,
    overflow: 'hidden',
  },
  offerCardLocked: { backgroundColor: '#FFFBEB', borderColor: '#B45309', borderWidth: 2 },
  offerCardSold: { opacity: 0.52 },
  offerCardDim: { opacity: 0.65 },
  synergyBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 3.5,
  },
  synergyBannerText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.4, flexShrink: 1 },
  offerBody: { padding: 10, gap: 6 },
  offerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  offerBuyArea: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, minWidth: 0 },
  offerIconWrap: {
    width: 38, height: 38, borderRadius: 10, borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center',
  },
  offerTitleCol: { flex: 1, minWidth: 0 },
  offerTagRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  rarityBadge: { borderRadius: 5, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1 },
  rarityBadgeText: { fontFamily: MONO_FONT, fontSize: 8, fontWeight: '900', letterSpacing: 0.3 },
  offerKindTag: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '800', color: PAPER.inkMuted, flexShrink: 1 },
  tradeoffRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  tradeoffBadge: {
    backgroundColor: '#FFE4E6', borderRadius: 5, borderWidth: 1, borderColor: '#BE123C',
    paddingHorizontal: 6, paddingVertical: 1.5,
  },
  tradeoffBadgeText: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', color: '#9F1239' },
  lockedPill: {
    backgroundColor: '#FEF3C7', borderRadius: 5, borderWidth: 1, borderColor: '#B45309',
    paddingHorizontal: 6, paddingVertical: 1.5,
  },
  lockedPillText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', color: '#92400E' },
  lockBtn: {
    width: 32, height: 32, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center',
  },
  lockBtnActive: { backgroundColor: '#B45309', borderColor: '#78350F' },
  offerName: { fontFamily: DISPLAY_FONT, fontSize: 14.5, fontWeight: '900', color: INK },
  priceTag: {
    backgroundColor: '#FEF08A', borderRadius: 8, borderWidth: 1.5, borderColor: '#CA8A04',
    paddingHorizontal: 9, paddingVertical: 4,
  },
  priceTagSold: { backgroundColor: '#E2E8F0', borderColor: '#94A3B8' },
  priceTagNoCoins: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  priceText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: INK },
  priceTextNoCoins: { color: '#991B1B' },
  nextPreviewRow: { alignItems: 'center', paddingTop: 2 },
  nextPreviewText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '800', color: '#5A442C' },
  offerSummary: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: '#3F3022' },
  blueprintCard: {
    position: 'relative', backgroundColor: PAPER.cream, borderRadius: 14,
    borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim, padding: 11, gap: 8,
  },
  blueprintHint: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '600', color: PAPER.inkMuted },
  linkForgeBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#CCFBF1', borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#0F766E',
    paddingHorizontal: 9, paddingVertical: 5,
  },
  linkForgeText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: '#0F766E' },
  miniGrid: { gap: 6 },
  miniRow: { flexDirection: 'row', gap: 6 },
  miniCellSpacer: { flex: 1, height: 38 },
  miniCell: {
    flex: 1, height: 38, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
  },
  miniCellTier1: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  miniCellTier2: { backgroundColor: '#FEF08A', borderColor: '#A16207' },
  miniCellTier3: { backgroundColor: '#EDE9FE', borderColor: '#7C3AED' },
  miniCellTier4: { backgroundColor: '#FFE4E6', borderColor: '#BE123C', borderWidth: 2 },
  miniCellDim: { opacity: 0.55 },
  miniCellVal: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '800', color: '#64748B' },
  miniCellValHot: { color: INK, fontWeight: '900' },
  evoCard: {
    backgroundColor: '#F5F3FF', borderRadius: 14, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#7C3AED',
    padding: 11, gap: 7,
  },
  evoList: { gap: 6 },
  evoRow: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1.5, borderColor: '#C4B5FD', padding: 9,
  },
  evoRowTitle: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: '#4C1D95' },
  evoRowDesc: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '600', color: '#3F3022' },
  evoCostPill: {
    backgroundColor: '#FEF08A', borderRadius: 8, borderWidth: 1.5, borderColor: '#CA8A04',
    paddingHorizontal: 8, paddingVertical: 4,
  },
  evoCostPillFree: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  evoCostText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: INK },
  evoCostTextFree: { color: '#FFFFFF' },
  nextFloorBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#0F766E', borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, borderColor: '#134E4A',
    paddingVertical: 14, paddingHorizontal: 16,
  },
  nextFloorBtnReady: {
    backgroundColor: '#15803D', borderColor: '#14532D',
  },
  nextFloorText: {
    flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 14.5, fontWeight: '900',
    color: '#FFFDF7', letterSpacing: 0.6, textAlign: 'center',
  },
});
