/**
 * Starfall Summit — Full Merchant Shop.
 *
 * Reuses Adventure's `UPGRADES`, `WeaponExplainer.tsx`, and shared
 * `WeaponOfferRow` / `UpgradeOfferRow` / `WeaponChip` so
 * shopping shares every data spec and UI primitive with Adventure Mode.
 */
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import {
  CorrugatedFrame,
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  StitchedButton,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, OVERLAP, SCALE, SPRING, STAGGER, STAYS, reducedMs } from '@/utils/motion';
import { armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import { getUpgrade } from '@/adventure/data/upgrades';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { beltSynergyAttrSet, getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  WeaponUpgradeCelebration,
  WeaponUpgradePreviewStrip,
} from '@/adventure/components/WeaponUpgradeDelta';
import {
  UpgradeOfferRow,
  WeaponOfferRow,
  type OfferBadge,
} from '@/adventure/components/SharedCards';
import { Heart, INK } from '@/adventure/components/ui';
import { band, sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import {
  buildSpireWeaponBuilds,
  clashesWithBelt,
  spireHeldWeapons,
  spireWeaponSynergyOverlap,
} from '../engine/bridge';
import {
  countShopLocks,
  hasSpireOneHpLock,
  MAX_SHOP_LOCKS,
  MAX_SUMMIT_WEAPONS,
  maxSpireUpgradeTier,
} from '../engine/runState';
import type { SpireCoopShopConfig, SpireRun, SpireShopState } from '../types';
import SpireBeltBar from './SpireBeltBar';
import SpireSwapPicker from './SpireSwapPicker';
import {
  SPIRE_MOTION_INSTANT,
  SpireCrossfadeSwap,
  SpireInlineDrawer,
  SpireModalShell,
  SpireStaggerItem,
  SpireStatPop,
  SpireTactilePressable,
} from './SpireMotion';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

interface Props {
  run: SpireRun;
  shop: SpireShopState;
  onBuyWeapon: (index: number, replaceWeaponId?: string) => void;
  onBuyUpgrade: (index: number) => void;
  onBuyHeal: () => void;
  onForgeWeapon: (weaponId: string) => void;
  onReroll: () => void;
  onToggleLock?: (kind: 'weapon' | 'upgrade', index: number) => void;
  onSellWeapon?: (weaponId: string) => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onLeave: () => void;
  coopShop?: SpireCoopShopConfig;
}

const SpireShop: React.FC<Props> = ({
  run,
  shop,
  onBuyWeapon,
  onBuyUpgrade,
  onBuyHeal,
  onForgeWeapon,
  onReroll,
  onToggleLock,
  onSellWeapon,
  onReorderWeapon,
  onSelectEvolution,
  onLeave,
  coopShop,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const [inspectWeaponId, setInspectWeaponId] = useState<string | null>(null);
  const [pickingForge, setPickingForge] = useState(false);
  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const [giftMode, setGiftMode] = useState(false);
  const [selectedAllyId, setSelectedAllyId] = useState<string | null>(null);
  const [flourishMap, setFlourishMap] = useState<Record<string, number>>({});
  const [lastUpgraded, setLastUpgraded] = useState<{
    weaponId: string;
    fromLevel: number;
    toLevel: number;
    source: 'wares' | 'forge';
    seq: number;
  } | null>(null);
  const upgradeSeqRef = useRef(0);
  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  const oneHpLocked = hasSpireOneHpLock(run);
  const giftingWeapons = Boolean(coopShop && giftMode);

  const coopAllies = coopShop?.allies ?? [];
  const selectedAlly =
    coopAllies.find(a => a.playerId === selectedAllyId) ??
    coopAllies.find(a => a.connected) ??
    coopAllies[0] ??
    null;
  const targetAllyName = selectedAlly?.name ?? coopShop?.allyName ?? 'Ally';
  const targetAllyFighter = selectedAlly?.fighter ?? coopShop?.allyFighter;
  const targetAllyHearts = selectedAlly?.hearts ?? coopShop?.allyHearts ?? 5;
  const targetAllyMaxHearts = selectedAlly?.maxHearts ?? coopShop?.allyMaxHearts ?? 5;
  const targetAllyConnected = selectedAlly?.connected ?? coopShop?.allyConnected ?? false;
  const targetAllyId = selectedAlly?.playerId;
  const coopWaitText = coopShop
    ? coopShop.localReady && !coopShop.allyReady
      ? (coopShop.totalPlayers ?? 2) > 2
        ? `Waiting for ${coopShop.allyName} (${coopShop.readyCount ?? 1}/${coopShop.totalPlayers} ready)…`
        : `Waiting for ${coopShop.allyName} to finish shopping…`
      : (coopShop.totalPlayers ?? 2) > 2
        ? 'All allies ready to leave ✓'
        : `${coopShop.allyName} is ready to leave ✓`
    : '';

  const bumpFlourish = (key: string) =>
    setFlourishMap(prev => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));

  const inspectedOffer = shop.weapons.find(o => o.weaponId === inspectWeaponId);
  const inspectedHeldLv =
    inspectedOffer && run.weapons.includes(inspectedOffer.weaponId)
      ? (run.weaponLevels[inspectedOffer.weaponId] ?? 1)
      : undefined;
  const inspectedIsUpgrade = Boolean(
    !giftingWeapons &&
      inspectedOffer &&
      !inspectedOffer.sold &&
      inspectedHeldLv !== undefined &&
      inspectedHeldLv < MAX_WEAPON_LEVEL
  );
  const inspectedBuild = {
    level: inspectedIsUpgrade && inspectedHeldLv !== undefined ? inspectedHeldLv : (inspectedOffer?.level ?? 1),
    tuning: {},
  };
  const inspectedUpgradeToLevel =
    inspectedIsUpgrade && inspectedOffer && inspectedHeldLv !== undefined
      ? Math.min(MAX_WEAPON_LEVEL, Math.max(inspectedOffer.level, inspectedHeldLv + 1))
      : undefined;
  const inspectedWeapon = inspectedOffer
    ? getArmoryWeapon(inspectedOffer.weaponId, { [inspectedOffer.weaponId]: inspectedBuild })
    : undefined;

  const held = spireHeldWeapons(run);
  const builds = buildSpireWeaponBuilds(run);
  // Lv 1..4 upgrade +1 Level; maxed Lv 5 weapons Starforge (+1 uncapped Mastery ★ stack)
  const forgeable = held;
  const allMaxedForStarforge =
    held.length > 0 && held.every(w => (run.weaponLevels[w.id] ?? 1) >= MAX_WEAPON_LEVEL);
  const lockedCount = countShopLocks(shop);

  useEffect(() => {
    if (pickingForge && (shop.forged || forgeable.length === 0 || run.coins < shop.forgeCost)) {
      setPickingForge(false);
    }
  }, [pickingForge, shop.forged, forgeable.length, run.coins, shop.forgeCost]);

  useEffect(() => {
    setInspectWeaponId(null);
  }, [shop.rerolls]);

  const priceBtn = (opts: { testID: string; disabled: boolean; label: string; onPress: () => void }) => {
    if (opts.label === 'SOLD' || opts.label === 'USED' || opts.label === 'DONE') {
      return <SoldStampPill testID={opts.testID} label={opts.label} />;
    }
    return (
      <SpireTactilePressable
        testID={opts.testID}
        small
        disabled={opts.disabled}
        onPress={opts.onPress}
        style={[st.buyBtn, opts.disabled && st.buyBtnDisabled]}
      >
        <Text style={st.buyBtnText}>{opts.label}</Text>
      </SpireTactilePressable>
    );
  };

  const lockBtn = (opts: {
    testID: string;
    locked?: boolean;
    sold?: boolean;
    onPress: () => void;
  }) => {
    if (!onToggleLock || opts.sold) return null;
    const atCap = !opts.locked && lockedCount >= MAX_SHOP_LOCKS;
    return (
      <SpireTactilePressable
        testID={opts.testID}
        small
        disabled={atCap}
        onPress={() => {
          sfx('click');
          opts.onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={opts.locked ? 'Unlock item' : 'Lock item for next shop'}
        style={[st.lockBtn, opts.locked && st.lockBtnActive, atCap && st.buyBtnDisabled]}
      >
        <Icon name="lorc/padlock" size={14} color={opts.locked ? COLORS.canvasWhite : INK} />
      </SpireTactilePressable>
    );
  };

  const shopScrollRef = useRef<ScrollView | null>(null);
  useAutoSpotlight({
    tourId: 'spire_shop_intro',
    speaker: run.fighter,
    enabled: !coopShop && !inspectWeaponId,
    delayMs: 420,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });

  const healFull = run.hearts >= run.maxHearts;
  const healDisabled = shop.healed || healFull || run.coins < shop.healCost;
  const healBtnLabel = shop.healed
    ? 'Healed'
    : healFull
      ? 'Full ♥'
      : `+${shop.healAmount} · ${shop.healCost}¢`;

  return (
    <View style={st.root} testID="spire-shop">
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.hubBg}
        slice={NB3_SUMMIT_SLICES.hubBg.slice}
        edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth}
      />
      <ScrollView ref={shopScrollRef} contentContainerStyle={st.body}>
        {/* Crisp single-line Merchant Header Strip (coins already live in SpireHeader!) */}
        <View style={st.headerStrip}>
          <View style={st.headerTitleGroup}>
            <View style={{ width: 28, height: 28 }}>
              <Image
                source={NB3_SUMMIT_ASSETS.iconCoin}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={{ width: '100%', height: '100%' }}
              />
            </View>
            <Text style={st.title} numberOfLines={1}>Merchant’s Tent</Text>
            {lockedCount > 0 && (
              <SpireStatPop value={lockedCount}>
                <View style={st.lockSummary} testID="spire-shop-lock-count">
                  <Icon name="lorc/padlock" size={11} color={PAPER.skyBanner} noShadow />
                  <Text style={st.lockSummaryText}>{`${lockedCount}/${MAX_SHOP_LOCKS}`}</Text>
                </View>
              </SpireStatPop>
            )}
          </View>
          <View style={st.headerActions}>
            {!coopShop && (
              <SpotlightHelpButton tourId="spire_shop_intro" compact dark testID="spire-shop-help-btn" />
            )}
            <SpireTactilePressable
              testID="spire-shop-reroll"
              small
              disabled={run.coins < shop.rerollCost}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              onPress={() => {
                band.cue('reelSpin');
                setSwapIdx(null);
                if (lastUpgraded?.source === 'wares') setLastUpgraded(null);
                onReroll();
              }}
              style={[st.rerollBtn, run.coins < shop.rerollCost && { opacity: 0.45 }]}
            >
              <NineSlicePlate
                source={NB3_SUMMIT_ASSETS.ranksGold}
                slice={NB3_SUMMIT_SLICES.ranksGold.slice}
                edgeWidth={{ top: 8, right: 12, bottom: 9, left: 12 }}
              />
              <Icon name="lorc/cycle" size={13} color={PAPER.ink} noShadow />
              <Text style={st.rerollText}>Reroll {shop.rerollCost}¢</Text>
            </SpireTactilePressable>
          </View>
        </View>

        {coopShop && (
          <View style={st.coopGiftWrap}>
            <SpireTactilePressable
              testID="spire-shop-gift-toggle"
              small
              accessibilityRole="button"
              accessibilityState={{ selected: giftMode }}
              onPress={() => {
                sfx('click');
                setSwapIdx(null);
                setGiftMode(prev => !prev);
              }}
              style={[st.giftToggleBar, giftMode && st.giftToggleBarActive]}
            >
              {targetAllyFighter && (
                <FighterAvatar character={targetAllyFighter} size={20} animate={false} />
              )}
              <Icon
                name="delapouite/present"
                size={14}
                color={giftMode ? '#FFFFFF' : PAPER.teal}
                noShadow
              />
              <Text style={[st.giftToggleText, giftMode && st.giftToggleTextActive]} numberOfLines={1}>
                {giftMode
                  ? `GIFT MODE ON · Sends to ${targetAllyName}`
                  : `Gift to ${targetAllyName}`}
              </Text>
            </SpireTactilePressable>

            {coopAllies.length > 1 && (
              <View style={st.giftTargetsRow} testID="spire-shop-gift-targets">
                <Text style={st.giftTargetsLabel}>TARGET:</Text>
                {coopAllies.map(ally => {
                  const active = ally.playerId === targetAllyId;
                  return (
                    <SpireTactilePressable
                      key={ally.playerId}
                      testID={`spire-shop-gift-target-${ally.playerId}`}
                      small
                      onPress={() => {
                        sfx('click');
                        setSelectedAllyId(ally.playerId);
                      }}
                      style={[st.giftTargetPill, active && st.giftTargetPillActive]}
                    >
                      <FighterAvatar character={ally.fighter} size={18} animate={false} />
                      <Text
                        style={[st.giftTargetText, active && st.giftTargetTextActive]}
                        numberOfLines={1}
                      >
                        {`${ally.name.split(' ')[0]} · ${ally.hearts}/${ally.maxHearts}♥`}
                      </Text>
                    </SpireTactilePressable>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* Weapons Shelf */}
        <SpireStaggerItem index={0} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
          <View style={st.cardTapeHost}>
            <WashiTape variant="cream" angle={-20} width={42} height={13} style={st.cardTapeTL} />
            <PaperSurface
              tone="cream"
              stitched
              elevation="md"
              radius={14}
              borderWidth={2}
              borderColor={PAPER.kraftRim}
              contentStyle={st.cardInner}
            >
              <View style={st.secHead}>
                <View style={st.secTitleRow}>
                  <PaperRibbon tone="gold" size="xs" notches="right" label="ARMORY WARES" />
                  {beltFull && (
                    <View style={st.fullPill} testID="spire-shop-belt-full">
                      <Text style={st.fullPillText}>
                        {`BELT ${run.weapons.length}/${MAX_SUMMIT_WEAPONS}`}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={st.tapHint}>Tap item for details</Text>
              </View>
              {giftingWeapons && (
                <Text style={st.shelfHint}>
                  {`Tap Gift to send any weapon directly to ${targetAllyName}.`}
                </Text>
              )}

            {lastUpgraded?.source === 'wares' && (() => {
              const upgradedBase = armoryBaseWeapon(lastUpgraded.weaponId);
              if (!upgradedBase) return null;
              return (
                <WeaponUpgradeCelebration
                  key={lastUpgraded.seq}
                  weapon={upgradedBase}
                  fromLevel={lastUpgraded.fromLevel}
                  toLevel={lastUpgraded.toLevel}
                  sourceLabel="ARMORY UPGRADE!"
                  onDismiss={() => setLastUpgraded(null)}
                  testID="spire-shop-upgrade-celebration"
                />
              );
            })()}

            <SpireCrossfadeSwap swapKey={`wares-${shop.rerolls}`}>
              <View style={{ gap: 8 }}>
                {shop.weapons.map((offer, i) => {
                  const isHeld = run.weapons.includes(offer.weaponId);
                  const heldLv = isHeld ? (run.weaponLevels[offer.weaponId] ?? 1) : undefined;
                  const isMaxed = !offer.sold && !giftingWeapons && heldLv !== undefined && heldLv >= MAX_WEAPON_LEVEL;
                  const isUpgrade = !offer.sold && !giftingWeapons && heldLv !== undefined && !isMaxed;
                  const targetLv =
                    heldLv !== undefined
                      ? Math.min(MAX_WEAPON_LEVEL, Math.max(offer.level, heldLv + 1))
                      : offer.level;
                  const baseWeapon = armoryBaseWeapon(offer.weaponId);
                  const needsSwap = !offer.sold && !giftingWeapons && beltFull && !isUpgrade && !isMaxed;
                  const w = getArmoryWeapon(offer.weaponId, { [offer.weaponId]: { level: offer.level, tuning: {} } });
                  if (!w) return null;
                  const afford = !offer.sold && !isMaxed && run.coins >= offer.price;
                  const synergyAttrs = offer.sold || isUpgrade || isMaxed ? [] : spireWeaponSynergyOverlap(run, offer.weaponId);
                  const clashes = offer.sold || isUpgrade || isMaxed ? [] : clashesWithBelt(run.weapons, offer.weaponId);
                  const badges: OfferBadge[] = [];
                  if (offer.locked && !offer.sold) badges.push({ text: 'LOCKED', bg: '#2563EB' });
                  if (offer.onSale && !offer.sold) badges.push({ text: 'SALE', bg: '#DC2626' });
                  if (isMaxed) {
                    badges.push({ text: 'MAXED (Lv 5)', bg: '#6B7280' });
                  } else if (isUpgrade && heldLv !== undefined) {
                    badges.push({ icon: 'delapouite/upgrade', text: `Level ${heldLv} → ${targetLv}`, bg: '#D97706' });
                  }
                  if (clashes.length > 0) {
                    badges.push({
                      icon: 'lorc/laser-warning',
                      text:
                        clashes.length > 1
                          ? `CLASHES WITH ${clashes[0].partnerName.toUpperCase()} +${clashes.length - 1}`
                          : `CLASHES WITH ${clashes[0].partnerName.toUpperCase()}`,
                      bg: '#B45309',
                    });
                  }
                  const btnLabel = offer.sold
                    ? 'SOLD'
                    : isMaxed
                      ? 'MAX'
                      : giftingWeapons
                        ? `Gift ${offer.price}¢`
                        : needsSwap
                          ? `Swap ${offer.price}¢`
                          : isUpgrade
                            ? `Upgrade ${offer.price}¢`
                            : `${offer.price}¢`;
                  const fKey = `${shop.rerolls}-${offer.weaponId}-${i}`;
                  return (
                    <SpireStaggerItem key={`${offer.weaponId}-${i}`} index={i} count={shop.weapons.length} gapMs={STAGGER.card} distance={8}>
                      <SpotlightTarget id="spire:shop-weapons" enabled={i === 0} scrollRef={shopScrollRef}>
                      <SpireStatPop value={offer.sold ? 'sold' : offer.locked ? 'locked' : 'open'}>
                        <View style={{ gap: 4 }}>
                          <WeaponOfferRow
                            testID={`spire-shop-offer-${i}`}
                            weapon={w}
                            level={offer.level}
                            badges={
                              giftingWeapons && !offer.sold
                                ? [{ icon: 'delapouite/present', text: `GIFT → ${targetAllyName.toUpperCase()}`, bg: '#0F766E' }, ...badges]
                                : badges
                            }
                            focused={inspectWeaponId === offer.weaponId}
                            dimmed={offer.sold}
                            triggerKey={flourishMap[fKey]}
                            onPress={() => {
                              if (offer.sold) return;
                              sfx('click');
                              setInspectWeaponId(offer.weaponId);
                              bumpFlourish(fKey);
                            }}
                            right={
                              <View style={st.offerActions}>
                                {lockBtn({
                                  testID: `spire-shop-lock-weapon-${i}`,
                                  locked: offer.locked,
                                  sold: offer.sold || isMaxed,
                                  onPress: () => onToggleLock?.('weapon', i),
                                })}
                                {priceBtn({
                                  testID: giftingWeapons ? `spire-shop-gift-weapon-${i}` : `spire-shop-weapon-${i}`,
                                  disabled: !afford || (giftingWeapons && !targetAllyConnected),
                                  label: btnLabel,
                                  onPress: () => {
                                    if (giftingWeapons && coopShop) {
                                      band.cue('register');
                                      band.fire(w.id, 4);
                                      bumpFlourish(fKey);
                                      setSwapIdx(null);
                                      if (targetAllyId !== undefined) {
                                        coopShop.onGiftWeaponToAlly(i, targetAllyId);
                                      } else {
                                        coopShop.onGiftWeaponToAlly(i);
                                      }
                                      return;
                                    }
                                    if (needsSwap) {
                                      sfx('click');
                                      setSwapIdx(prev => (prev === i ? null : i));
                                      return;
                                    }
                                    band.cue(isUpgrade ? 'levelUp' : 'register');
                                    band.fire(w.id, 4);
                                    bumpFlourish(fKey);
                                    setSwapIdx(null);
                                    if (isUpgrade && heldLv !== undefined) {
                                      setLastUpgraded({
                                        weaponId: offer.weaponId,
                                        fromLevel: heldLv,
                                        toLevel: targetLv,
                                        source: 'wares',
                                        seq: ++upgradeSeqRef.current,
                                      });
                                    }
                                    onBuyWeapon(i);
                                  },
                                })}
                              </View>
                            }
                          />
                          {isUpgrade && heldLv !== undefined && baseWeapon && (
                            <WeaponUpgradePreviewStrip
                              weapon={baseWeapon}
                              fromLevel={heldLv}
                              toLevel={targetLv}
                              compact
                              testID={`spire-shop-upgrade-preview-${i}`}
                            />
                          )}
                          {!giftingWeapons && needsSwap && afford && (
                            <SpireSwapPicker
                              visible={swapIdx === i}
                              run={run}
                              incomingWeaponId={offer.weaponId}
                              incomingLevel={offer.level}
                              price={offer.price}
                              testIDPrefix="spire-shop-swap"
                              onConfirmSwap={dropId => {
                                band.cue('register');
                                band.fire(w.id, 4);
                                bumpFlourish(fKey);
                                setSwapIdx(null);
                                onBuyWeapon(i, dropId);
                              }}
                              onCancel={() => {
                                sfx('click');
                                setSwapIdx(null);
                              }}
                            />
                          )}
                          {synergyAttrs.length > 0 && (() => {
                            const primary = getSynergyAttrMeta(synergyAttrs[0]);
                            const labelList = synergyAttrs
                              .slice(0, 3)
                              .map(attr => getSynergyAttrMeta(attr).label)
                              .join(' · ');
                            return (
                              <View style={st.synergyStrip} testID={`spire-shop-synergy-${i}`}>
                                <Icon name={primary.icon} size={11} color={primary.color} noShadow />
                                <Text style={[st.synergyText, { color: primary.color }]} numberOfLines={1}>
                                  {`Synergy: ${labelList}`}
                                </Text>
                              </View>
                            );
                          })()}
                          {clashes.length > 0 && (
                            <View style={st.clashBox} testID={`spire-shop-clash-${i}`}>
                              {clashes.map(c => (
                                <View key={c.partnerId} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                  <Icon name="lorc/laser-warning" size={12} color="#92400E" noShadow />
                                  <Text style={[st.clashText, { flex: 1 }]}>
                                    Clash with {c.partnerName}: {c.reason}
                                  </Text>
                                </View>
                              ))}
                            </View>
                          )}
                        </View>
                      </SpireStatPop>
                      </SpotlightTarget>
                    </SpireStaggerItem>
                  );
                })}
              </View>
            </SpireCrossfadeSwap>
            </PaperSurface>
          </View>
        </SpireStaggerItem>

        {/* Workshop Upgrades & Forge */}
        <SpireStaggerItem index={1} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
          <PaperSurface
            tone="cream"
            stitched
            elevation="md"
            radius={14}
            borderWidth={2}
            borderColor={PAPER.kraftRim}
            contentStyle={st.cardInner}
          >
            <PaperRibbon tone="terracotta" size="xs" notches="right" label="UPGRADES & FORGE" />
            <View style={{ gap: 8 }}>
              {shop.upgrades.map((u, i) => {
                const def = getUpgrade(u.upgradeId);
                const cur = run.upgrades?.[u.upgradeId] ?? 0;
                const max = maxSpireUpgradeTier(u.upgradeId);
                const maxed = cur >= max;
                const nextTier = Math.min(max, cur + 1);
                const afford = !u.sold && !maxed && run.coins >= u.price;
                const tierLabel = u.sold
                  ? `${def.name} (Tier ${Math.min(cur, max)}/${max})`
                  : `${def.name} (Tier ${nextTier}/${max}${u.locked ? ' · Locked' : ''})`;
                const desc = u.sold
                  ? cur >= max
                    ? `MAXED · ${def.description(max)}`
                    : `Owned · ${def.description(cur)}`
                  : maxed
                    ? `MAXED · ${def.description(max)}`
                    : cur > 0
                      ? `${def.description(cur)} → ${def.description(nextTier)}`
                      : def.description(1);
                return (
                  <SpireStatPop key={u.upgradeId} value={u.sold ? 'sold' : cur} style={st.upgradeSlot}>
                    <UpgradeOfferRow
                      icon={def.icon}
                      name={tierLabel}
                      description={desc}
                      dimmed={u.sold || maxed}
                      right={
                        <View style={st.offerActions}>
                          {lockBtn({
                            testID: `spire-shop-lock-upgrade-${i}`,
                            locked: u.locked,
                            sold: u.sold || maxed,
                            onPress: () => onToggleLock?.('upgrade', i),
                          })}
                          {priceBtn({
                            testID: `spire-shop-upgrade-${i}`,
                            disabled: !afford,
                            label: u.sold ? 'SOLD' : maxed ? 'MAX' : `${u.price}¢`,
                            onPress: () => { band.cue('register'); onBuyUpgrade(i); },
                          })}
                        </View>
                      }
                    />
                  </SpireStatPop>
                );
              })}

              {/* Co-Op Gift Heal to Ally */}
              {coopShop && (
                <SpireStatPop value={coopShop.giftedHeal ? 'gifted' : targetAllyHearts}>
                  <View
                    style={[
                      st.serviceRow,
                      st.giftServiceRow,
                      (coopShop.giftedHeal || targetAllyMaxHearts <= 1 || targetAllyHearts >= targetAllyMaxHearts) && { opacity: 0.55 },
                    ]}
                  >
                    <View style={st.serviceLeft}>
                      <View style={[st.iconBox, { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal }]}>
                        <Icon name="delapouite/present" size={20} color={PAPER.teal} noShadow />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={st.itemName}>
                          Gift Heal to {targetAllyName} (+{coopShop.giftHealAmount} ♥)
                        </Text>
                        <Text style={st.itemDesc}>
                          {targetAllyMaxHearts <= 1
                            ? `${targetAllyName} is locked at 1/1 ♥ (Glass Cannon).`
                            : targetAllyHearts >= targetAllyMaxHearts
                              ? `${targetAllyName} is at full Hearts.`
                              : `${targetAllyName}: ${targetAllyHearts}/${targetAllyMaxHearts} ♥`}
                        </Text>
                      </View>
                    </View>
                    {priceBtn({
                      testID: 'spire-shop-gift-heal',
                      disabled:
                        coopShop.giftedHeal ||
                        !targetAllyConnected ||
                        targetAllyMaxHearts <= 1 ||
                        targetAllyHearts >= targetAllyMaxHearts ||
                        run.coins < coopShop.giftHealCost,
                      label: coopShop.giftedHeal ? 'USED' : `Gift ${coopShop.giftHealCost}¢`,
                      onPress: () => {
                        band.cue('heal');
                        if (targetAllyId !== undefined) {
                          coopShop.onGiftHealToAlly(targetAllyId);
                        } else {
                          coopShop.onGiftHealToAlly();
                        }
                      },
                    })}
                  </View>
                </SpireStatPop>
              )}

              {/* Weapon Forge Service */}
              <SpotlightTarget id="spire:shop-forge" scrollRef={shopScrollRef}>
              <SpireStatPop value={shop.forged ? 'done' : 'ready'}>
                <UpgradeOfferRow
                  icon="lorc/anvil"
                  name={allMaxedForStarforge ? 'Starforge Weapon (+1 ★ Mastery)' : 'Forge Weapon (+1 Level)'}
                  description={
                    allMaxedForStarforge
                      ? 'Starforge any maxed Lv 5 weapon (+1 Mastery ★: ×1.25 scaling rate).'
                      : 'Empower any held weapon (+1 Level, or Starforge ★ past Lv 5).'
                  }
                  dimmed={shop.forged || forgeable.length === 0}
                  right={priceBtn({
                    testID: 'spire-shop-forge-toggle',
                    disabled: shop.forged || forgeable.length === 0 || run.coins < shop.forgeCost,
                    label: shop.forged ? 'DONE' : `${shop.forgeCost}¢`,
                    onPress: () => { sfx('click'); setPickingForge(p => !p); },
                  })}
                />
              </SpireStatPop>
              </SpotlightTarget>

              <SpireInlineDrawer visible={pickingForge && !shop.forged} style={st.forgePicker}>
                <View style={{ gap: 8 }}>
                  <Text style={st.secTitle}>
                    {allMaxedForStarforge ? 'PICK WEAPON TO STARFORGE (+1 ★ MASTERY)' : 'PICK WEAPON TO FORGE (+1 LEVEL / ★)'}
                  </Text>
                  <View style={{ gap: 8 }}>
                    {forgeable.map(w => {
                      const lv = builds[w.id]?.level ?? 1;
                      const isStarforge = lv >= MAX_WEAPON_LEVEL;
                      const curStacks = run.weaponStarforge?.[w.id] ?? 0;
                      const nextStacks = curStacks + 1;
                      const nextRate = Math.round(Math.pow(1.25, nextStacks) * 100) / 100;
                      const nextLv = Math.min(MAX_WEAPON_LEVEL, lv + 1);
                      const baseW = armoryBaseWeapon(w.id) ?? w;
                      return (
                        <SpireTactilePressable
                          key={`${w.id}-${lv}-${curStacks}`}
                          testID={`spire-shop-forge-${w.id}`}
                          onPress={() => {
                            band.cue('levelUp');
                            band.fire(w.id, 4);
                            if (!isStarforge) {
                              setLastUpgraded({
                                weaponId: w.id,
                                fromLevel: lv,
                                toLevel: nextLv,
                                source: 'forge',
                                seq: ++upgradeSeqRef.current,
                              });
                            } else {
                              setLastUpgraded(null);
                            }
                            onForgeWeapon(w.id);
                            setPickingForge(false);
                          }}
                          style={st.forgeOptionCard}
                        >
                          <NineSlicePlate
                            source={NB3_HUB_ASSETS.cardCream}
                            slice={NB3_HUB_SLICES.cardCream.slice}
                            edgeWidth={{ top: 10, right: 10, bottom: 11, left: 10 }}
                          />
                          <View style={st.forgeOptionHead}>
                            <WeaponArtIcon
                              weaponId={w.id}
                              fallbackIcon={w.icon}
                              size={36}
                              testID={`spire-shop-forge-art-${w.id}`}
                            />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={st.itemName} numberOfLines={1}>{w.name}</Text>
                              <Text style={st.forgeLevelLabel}>
                                {isStarforge
                                  ? `Lv ${MAX_WEAPON_LEVEL} · Starforge ★${curStacks} → ★${nextStacks} (×${nextRate} scaling)`
                                  : `Level ${lv} → Level ${nextLv}`}
                              </Text>
                            </View>
                            <View style={st.forgeCostPill}>
                              <Text style={st.forgeCostPillText}>
                                {`${isStarforge ? 'Starforge' : 'Forge'} ${shop.forgeCost}¢`}
                              </Text>
                            </View>
                          </View>
                          {!isStarforge && (
                            <WeaponUpgradePreviewStrip
                              weapon={baseW}
                              fromLevel={lv}
                              toLevel={nextLv}
                              compact
                              testID={`spire-shop-forge-preview-${w.id}`}
                            />
                          )}
                        </SpireTactilePressable>
                      );
                    })}
                  </View>
                </View>
              </SpireInlineDrawer>

              {lastUpgraded?.source === 'forge' && (() => {
                const forgedBase = armoryBaseWeapon(lastUpgraded.weaponId);
                if (!forgedBase) return null;
                return (
                  <WeaponUpgradeCelebration
                    key={lastUpgraded.seq}
                    weapon={forgedBase}
                    fromLevel={lastUpgraded.fromLevel}
                    toLevel={lastUpgraded.toLevel}
                    sourceLabel="FORGE COMPLETE!"
                    onDismiss={() => setLastUpgraded(null)}
                    testID="spire-shop-upgrade-celebration"
                  />
                );
              })()}
            </View>
          </PaperSurface>
        </SpireStaggerItem>

        {/* Held Belt: Reorder & Sell (50% refund) */}
        {(onSellWeapon || onReorderWeapon) && (
          <SpireBeltBar
            run={run}
            unlockedEvolutionIds={run.unlockedEvolutions}
            onReorder={onReorderWeapon}
            onSelectEvolution={onSelectEvolution}
            onSell={
              onSellWeapon
                ? wId => {
                    setSwapIdx(null);
                    onSellWeapon(wId);
                  }
                : undefined
            }
            title={
              onSellWeapon
                ? run.weapons.includes('understudy')
                  ? 'MY BELT · REORDER OR SELL (50%)'
                  : 'MY BELT · SELL (50%)'
                : run.weapons.includes('understudy')
                  ? 'MY BELT · REORDER'
                  : 'MY BELT'
            }
            testIDPrefix="spire-shop-belt"
          />
        )}
      </ScrollView>

      {/* Slim Sticky Bottom Dock: Quick Trail Tonic Heal + Dominant Leave Shop CTA */}
      <View style={[st.bottomDock, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <PaperTextureLayer tone="walnut" opacity={0.7} />
        <View pointerEvents="none" style={st.dockTopStitch} />
        {coopShop && (coopShop.localReady || coopShop.allyReady) && (
          <View style={st.coopBannerHost}>
            <TornBanner
              tone="sage"
              icon={coopShop.localReady && !coopShop.allyReady ? 'lorc/hourglass' : 'lorc/checked-shield'}
              testID="spire-shop-coop-status"
              contentStyle={st.coopBannerInner}
            >
              <Text style={st.coopReadyText}>{coopWaitText}</Text>
            </TornBanner>
          </View>
        )}
        <View style={st.dockRow}>
          {!oneHpLocked && (
            <SpireTactilePressable
              testID="spire-shop-heal"
              small
              disabled={healDisabled}
              onPress={() => { band.cue('heal'); onBuyHeal(); }}
              accessibilityRole="button"
              accessibilityLabel={`Trail Tonic: heal +${shop.healAmount} hearts (${run.hearts}/${run.maxHearts}) for ${shop.healCost} coins`}
              style={[st.healDockBtn, healDisabled && st.healDockBtnDisabled]}
            >
              <Heart size={15} />
              <Text style={st.healDockText} numberOfLines={1}>{healBtnLabel}</Text>
            </SpireTactilePressable>
          )}

          <StitchedButton
            testID="spire-shop-leave"
            variant="gold"
            size="md"
            fullWidth
            label={
              coopShop
                ? coopShop.localReady && !coopShop.allyReady
                  ? `Waiting for ${coopShop.allyName}…`
                  : coopShop.allyReady
                    ? 'Continue Together'
                    : 'Ready to Leave'
                : 'Leave Shop'
            }
            icon={
              coopShop
                ? coopShop.localReady && !coopShop.allyReady
                  ? 'lorc/hourglass'
                  : 'lorc/checked-shield'
                : 'lorc/mountaintop'
            }
            disabled={Boolean(coopShop && coopShop.localReady && !coopShop.allyReady)}
            onPress={() => { sfx('confirm'); onLeave(); }}
            style={{ flex: 1 }}
          />
        </View>
      </View>

      {/* On-Tap Weapon Detail Sheet (strictly reuses WeaponExplainer.tsx!) */}
      <SpireModalShell
        visible={Boolean(inspectedWeapon && inspectedOffer && !inspectedOffer.sold)}
        onClose={() => setInspectWeaponId(null)}
        backdropLabel="Close weapon details"
        overlayStyle={st.modalOverlay}
        sheetStyle={st.detailSheet}
        overlayTestID="spire-shop-inspect-modal"
        footer={
          <View style={st.detailFooter}>
            <StitchedButton
              testID="spire-shop-inspect-close"
              variant="cream"
              size="sm"
              fullWidth
              label="Done"
              onPress={() => {
                sfx('click');
                setInspectWeaponId(null);
              }}
            />
          </View>
        }
      >
        {inspectedWeapon && inspectedOffer && !inspectedOffer.sold && (
          <CorrugatedFrame
            innerTone="cream"
            stitched
            showStackedPages={false}
            framePadding={6}
            corrugatedDepth={5}
            style={st.detailFrame}
          >
            <ScrollView contentContainerStyle={st.detailBody}>
              <WeaponExplainer
                weapon={inspectedWeapon}
                build={inspectedBuild}
                upgradeToLevel={inspectedUpgradeToLevel}
                defaultOpen
                evolutionMode="preview"
                unlockedEvolutionIds={run.unlockedEvolutions}
                allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                evolutionUnlockContext="summit"
                beltSynergyIds={beltSynergyAttrSet(run.weapons, inspectedOffer.weaponId)}
                evolutionLabTier={run.upgrades?.evolution_lab ?? 0}
              />
            </ScrollView>
          </CorrugatedFrame>
        )}
      </SpireModalShell>
    </View>
  );
};

/** Ink-stamped SOLD / USED / DONE badge that slams down with playful tilt when bought. */
const SoldStampPill: React.FC<{ testID: string; label: string }> = ({ testID, label }) => {
  const reduced = useReducedMotion();
  const s = useSharedValue(SPIRE_MOTION_INSTANT || reduced ? 1 : SCALE.slam);
  const rot = useSharedValue(SPIRE_MOTION_INSTANT || reduced ? -4 : -14);
  const op = useSharedValue(SPIRE_MOTION_INSTANT ? 1 : 0);

  useEffect(() => {
    if (SPIRE_MOTION_INSTANT) return;
    if (reduced) {
      s.value = 1;
      rot.value = -4;
      op.value = withTiming(1, { duration: reducedMs(MS.feedback), easing: EASE.ui, ...STAYS });
      return;
    }
    op.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
    s.value = withSequence(
      withTiming(0.92, { duration: MS.feedback, easing: EASE.impact }),
      withSpring(1, SPRING.playful)
    );
    rot.value = withSpring(-4, SPRING.playful);
    return () => {
      cancelAnimation(s);
      cancelAnimation(rot);
      cancelAnimation(op);
    };
  }, [reduced, s, rot, op]);

  const anim = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ scale: s.value }, { rotate: `${rot.value}deg` }],
  }));

  return (
    <Animated.View
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: true }}
      style={[st.soldStamp, anim]}
    >
      <Text style={st.soldStampText}>{label}</Text>
    </Animated.View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER.walnut, position: 'relative' },
  body: { padding: 14, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center', paddingBottom: 24, zIndex: 2 },
  headerStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 2,
  },
  headerTitleGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.cream },
  coopGiftWrap: { gap: 6 },
  upgradeSlot: { minHeight: 74, justifyContent: 'center' },
  soldStamp: {
    backgroundColor: PAPER.roseBanner,
    borderRadius: 7,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.crimson,
    paddingHorizontal: 9,
    paddingVertical: 5,
    minWidth: 56,
    alignItems: 'center',
  },
  soldStampText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark, letterSpacing: 0.7 },
  cardTapeHost: { position: 'relative', paddingTop: 4 },
  cardTapeTL: { position: 'absolute', top: -2, left: 10, zIndex: 10 },
  cardInner: {
    padding: 13,
    gap: 10,
  },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  secTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flexShrink: 1, minWidth: 0 },
  secTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: PAPER.inkMuted },
  tapHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  shelfHint: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.teal, lineHeight: 15, marginTop: -4 },
  fullPill: {
    backgroundColor: PAPER.goldBanner,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  fullPillText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.5, color: '#6D460A' },
  rerollBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  rerollText: { position: 'relative', zIndex: 2, fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    borderRadius: 10,
    padding: 9,
  },
  serviceLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.ink },
  itemDesc: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16 },
  buyBtn: {
    backgroundColor: PAPER.gold,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    borderBottomColor: '#9B7012',
    paddingHorizontal: 10,
    paddingVertical: 7,
    minWidth: 56,
    alignItems: 'center',
    ...PAPER_SHADOW.sm,
  },
  buyBtnDisabled: { backgroundColor: PAPER.creamMuted, borderColor: PAPER.kraftDark, borderBottomColor: PAPER.kraftDark, opacity: 0.55 },
  buyBtnText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  offerActions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  lockBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBtnActive: { backgroundColor: '#2563EB', borderColor: '#1E3A8A' },
  lockSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.navySurface,
    borderWidth: 1,
    borderColor: PAPER.navyBorder,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  lockSummaryText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.skyBanner, fontVariant: ['tabular-nums'] },
  synergyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 6,
    paddingVertical: 1,
  },
  synergyText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800' },
  clashBox: {
    backgroundColor: '#FBF2D6',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 2,
  },
  clashText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#7C4B0C', lineHeight: 16 },
  forgePicker: {
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 11,
    padding: 10,
    gap: 8,
  },
  forgeOptionCard: {
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.kraftDark,
    padding: 9,
    gap: 7,
    ...PAPER_SHADOW.sm,
  },
  forgeOptionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  forgeLevelLabel: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#8A5A10',
    fontVariant: ['tabular-nums'],
  },
  forgeCostPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  forgeCostPillText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  giftToggleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#EEF7F2',
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.teal,
    borderBottomColor: PAPER.tealDark,
    paddingHorizontal: 10,
    paddingVertical: 8,
    ...PAPER_SHADOW.sm,
  },
  giftToggleBarActive: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  giftToggleText: { flex: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.teal },
  giftToggleTextActive: { color: '#FFFFFF' },
  giftTargetsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  giftTargetsLabel: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7, color: PAPER.sageHeader },
  giftTargetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  giftTargetPillActive: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  giftTargetText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.teal, fontVariant: ['tabular-nums'] },
  giftTargetTextActive: { color: '#FFFFFF' },
  giftServiceRow: { backgroundColor: '#EEF7F2', borderColor: PAPER.teal },
  bottomDock: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: PAPER.walnut,
    borderTopWidth: 2,
    borderTopColor: PAPER.corrugatedDark,
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 8,
  },
  dockTopStitch: {
    position: 'absolute',
    top: 2,
    left: 6,
    right: 6,
    height: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
    zIndex: 2,
  },
  coopBannerHost: {
    position: 'relative',
    zIndex: 2,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  coopBannerInner: { justifyContent: 'center', paddingVertical: 4 },
  dockRow: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  healDockBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: PAPER.roseBanner,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: PAPER.crimson,
    borderBottomColor: PAPER.crimsonDark,
    paddingHorizontal: 11,
    paddingVertical: 8,
    ...PAPER_SHADOW.sm,
  },
  healDockBtnDisabled: {
    backgroundColor: PAPER.creamMuted,
    borderColor: PAPER.kraftDark,
    borderBottomColor: PAPER.kraftDark,
    opacity: 0.65,
  },
  healDockText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  coopReadyText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.tealDark },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(34, 24, 16, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  detailSheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    backgroundColor: 'transparent',
    borderRadius: 18,
    overflow: 'hidden',
  },
  detailFrame: {
    flexShrink: 1,
  },
  detailBody: { padding: 12 },
  detailFooter: {
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 4,
  },
});

export default SpireShop;
