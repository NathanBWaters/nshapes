/**
 * Starfall Summit — Full Merchant Shop.
 *
 * Reuses Adventure's `UPGRADES`, `WeaponExplainer.tsx`, and shared
 * `WeaponOfferRow` / `UpgradeOfferRow` / `WeaponChip` so
 * shopping shares every data spec and UI primitive with Adventure Mode.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { WeaponAvatar } from '@/components/weapons';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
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
import { Btn, Eyebrow, Heart, INK, TONE } from '@/adventure/components/ui';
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
  MAX_SHOP_LOCKS,
  MAX_SUMMIT_WEAPONS,
  maxSpireUpgradeTier,
} from '../engine/runState';
import type { SpireCoopShopConfig, SpireRun, SpireShopState } from '../types';
import SpireBeltBar from './SpireBeltBar';
import SpireSwapPicker from './SpireSwapPicker';
import {
  SPIRE_MOTION_INSTANT,
  SpireCountUp,
  SpireCrossfadeSwap,
  SpireInlineDrawer,
  SpireStaggerItem,
  SpireStatPop,
  SpireTactilePressable,
} from './SpireMotion';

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
  const [inspectWeaponId, setInspectWeaponId] = useState<string | null>(shop.weapons[0]?.weaponId ?? null);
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
  const forgeable = held.filter(w => (run.weaponLevels[w.id] ?? 1) < MAX_WEAPON_LEVEL);
  const lockedCount = countShopLocks(shop);

  useEffect(() => {
    if (pickingForge && (shop.forged || forgeable.length === 0 || run.coins < shop.forgeCost)) {
      setPickingForge(false);
    }
  }, [pickingForge, shop.forged, forgeable.length, run.coins, shop.forgeCost]);

  useEffect(() => {
    setInspectWeaponId(shop.weapons.find(w => !w.sold)?.weaponId ?? shop.weapons[0]?.weaponId ?? null);
  }, [shop.rerolls]); // eslint-disable-line react-hooks/exhaustive-deps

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
    enabled: !coopShop,
    delayMs: 420,
    dismissOnUnmount: true,
  });

  return (
    <View style={st.root} testID="spire-shop">
      <ScrollView ref={shopScrollRef} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={14} hero style={st.headerCard}>
          <View style={st.headerRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Eyebrow text="STARFALL BAZAAR" color={COLORS.actionYellow} />
                <SpotlightHelpButton tourId="spire_shop_intro" compact dark testID="spire-shop-help-btn" />
              </View>
              <Text style={st.title}>Merchant’s Tent</Text>
              <Text style={st.sub}>
                Lock up to {MAX_SHOP_LOCKS} wares to carry across rerolls &amp; your next Shop!
              </Text>
            </View>
            <SpireStatPop value={run.coins}>
              <View style={st.shopCoinPill}>
                <Icon name="lorc/crown-coin" size={16} color={TONE.coinBright} />
                <SpireCountUp target={run.coins} animateChanges ticks={6} style={st.shopCoinText} />
              </View>
            </SpireStatPop>
          </View>
          {lockedCount > 0 && (
            <SpireStatPop value={lockedCount}>
              <View style={st.lockSummary} testID="spire-shop-lock-count">
                <Icon name="lorc/padlock" size={12} color="#1D4ED8" />
                <Text style={st.lockSummaryText}>
                  Locked {lockedCount}/{MAX_SHOP_LOCKS} — held across rerolls &amp; next Merchant visit
                </Text>
              </View>
            </SpireStatPop>
          )}
          {coopShop && (
            <>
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
                  <FighterAvatar character={targetAllyFighter} size={22} animate={false} />
                )}
                <Icon
                  name="delapouite/present"
                  size={14}
                  color={giftMode ? COLORS.canvasWhite : '#0F766E'}
                  noShadow
                />
                <Text style={[st.giftToggleText, giftMode && st.giftToggleTextActive]}>
                  {giftMode
                    ? `GIFT MODE ON · Weapons send to ${targetAllyName}!`
                    : `Gift to ${targetAllyName} (tap to gift weapons)`}
                </Text>
              </SpireTactilePressable>

              {coopAllies.length > 1 && (
                <View style={st.giftTargetsRow} testID="spire-shop-gift-targets">
                  <Text style={st.giftTargetsLabel}>GIFT TARGET:</Text>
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
            </>
          )}
        </SpireStaggerItem>

        {/* Weapons Shelf */}
        <SpireStaggerItem index={0} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
          <View style={st.card}>
            <View style={st.secHead}>
              <View style={st.secTitleRow}>
                <Text style={st.secTitle}>ARMORY WARES</Text>
                {beltFull && (
                  <View style={st.fullPill} testID="spire-shop-belt-full">
                    <Text style={st.fullPillText}>
                      {`BELT ${run.weapons.length}/${MAX_SUMMIT_WEAPONS}`}
                    </Text>
                  </View>
                )}
              </View>
              <SpireTactilePressable
                testID="spire-shop-reroll"
                small
                disabled={run.coins < shop.rerollCost}
                onPress={() => {
                  band.cue('reelSpin');
                  setSwapIdx(null);
                  if (lastUpgraded?.source === 'wares') setLastUpgraded(null);
                  onReroll();
                }}
                style={[st.rerollBtn, run.coins < shop.rerollCost && { opacity: 0.4 }]}
              >
                <Icon name="lorc/cycle" size={13} color={INK} />
                <Text style={st.rerollText}>Reroll {shop.rerollCost}¢</Text>
              </SpireTactilePressable>
            </View>
            <Text style={st.shelfHint}>
              {giftingWeapons
                ? `Tap Gift to send any weapon directly to ${targetAllyName}.`
                : 'Buy new weapons or upgrade held belt gear (max Level 5).'}
            </Text>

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
                  if (synergyAttrs.length > 0) {
                    const top = getSynergyAttrMeta(synergyAttrs[0]);
                    badges.push({
                      icon: top.icon,
                      text:
                        synergyAttrs.length > 1
                          ? `SYNERGY: ${top.label.toUpperCase()} +${synergyAttrs.length - 1}`
                          : `SYNERGY: ${top.label.toUpperCase()}`,
                      bg: top.color,
                    });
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
                        <View style={{ gap: 5 }}>
                          <WeaponOfferRow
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
                              sfx('click');
                              setInspectWeaponId(offer.weaponId);
                              bumpFlourish(fKey);
                            }}
                            right={
                              <View style={st.offerActions}>
                                {lockBtn({
                                  testID: `spire-shop-lock-weapon-${i}`,
                                  locked: offer.locked,
                                  sold: offer.sold,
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
                                      setInspectWeaponId(offer.weaponId);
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
                          {synergyAttrs.length > 0 && (
                            <View style={st.synergyStrip} testID={`spire-shop-synergy-${i}`}>
                              <Text style={st.synergyPrefix}>LINKS WITH BELT:</Text>
                              {synergyAttrs.slice(0, 3).map(attr => {
                                const meta = getSynergyAttrMeta(attr);
                                return (
                                  <View
                                    key={attr}
                                    style={[st.synergyPill, { backgroundColor: meta.paleBg, borderColor: meta.color }]}
                                  >
                                    <Icon name={meta.icon} size={11} color={meta.color} noShadow />
                                    <Text style={st.synergyPillText} numberOfLines={1}>
                                      {meta.label}
                                    </Text>
                                  </View>
                                );
                              })}
                            </View>
                          )}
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

            {inspectedWeapon && inspectedOffer && !inspectedOffer.sold && (
              <SpireCrossfadeSwap swapKey={`${inspectedOffer.weaponId}-${inspectedBuild.level}-${inspectedUpgradeToLevel ?? 'none'}`}>
                <WeaponExplainer
                  weapon={inspectedWeapon}
                  build={inspectedBuild}
                  upgradeToLevel={inspectedUpgradeToLevel}
                  evolutionMode="preview"
                  unlockedEvolutionIds={run.unlockedEvolutions}
                  allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                  evolutionUnlockContext="summit"
                  beltSynergyIds={beltSynergyAttrSet(run.weapons, inspectedOffer.weaponId)}
                  evolutionLabTier={run.upgrades?.evolution_lab ?? 0}
                />
              </SpireCrossfadeSwap>
            )}
          </View>
        </SpireStaggerItem>

        {/* Workshop Upgrades & Services */}
        <SpireStaggerItem index={1} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
          <View style={st.card}>
            <Text style={st.secTitle}>RUN UPGRADES & SERVICES</Text>
            <Text style={st.shelfHint}>
              Permanent run buffs, Trail Tonic heals, and one Forge (+1 Level) synced live with your belt.
            </Text>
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

              {/* Restorative Heal */}
              <SpireStatPop value={shop.healed ? 'used' : run.hearts}>
                <View style={[st.serviceRow, (shop.healed || run.hearts >= run.maxHearts) && { opacity: 0.5 }]}>
                  <View style={st.serviceLeft}>
                    <View style={[st.iconBox, { backgroundColor: '#FEF2F2' }]}><Heart size={20} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={st.itemName}>Trail Tonic (+{shop.healAmount} ♥)</Text>
                      <Text style={st.itemDesc}>
                        {run.hearts >= run.maxHearts ? 'Already at full Hearts.' : `Current: ${run.hearts}/${run.maxHearts} ♥`}
                      </Text>
                    </View>
                  </View>
                  {priceBtn({
                    testID: 'spire-shop-heal',
                    disabled: shop.healed || run.hearts >= run.maxHearts || run.coins < shop.healCost,
                    label: shop.healed ? 'USED' : `${shop.healCost}¢`,
                    onPress: () => { band.cue('heal'); onBuyHeal(); },
                  })}
                </View>
              </SpireStatPop>

              {/* Co-Op Gift Heal to Ally */}
              {coopShop && (
                <SpireStatPop value={coopShop.giftedHeal ? 'gifted' : targetAllyHearts}>
                  <View
                    style={[
                      st.serviceRow,
                      st.giftServiceRow,
                      (coopShop.giftedHeal || targetAllyHearts >= targetAllyMaxHearts) && { opacity: 0.55 },
                    ]}
                  >
                    <View style={st.serviceLeft}>
                      <View style={[st.iconBox, { backgroundColor: '#CCFBF1', borderColor: '#0F766E' }]}>
                        <Icon name="delapouite/present" size={20} color="#0F766E" noShadow />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={st.itemName}>
                          Gift Heal to {targetAllyName} (+{coopShop.giftHealAmount} ♥)
                        </Text>
                        <Text style={st.itemDesc}>
                          {targetAllyHearts >= targetAllyMaxHearts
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
                  name="Forge Weapon (+1 Level)"
                  description="Permanently empower any held weapon for this run."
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
                  <Text style={st.secTitle}>PICK WEAPON TO UPGRADE (+1 LEVEL)</Text>
                  <View style={{ gap: 8 }}>
                    {forgeable.map(w => {
                      const lv = builds[w.id]?.level ?? 1;
                      const nextLv = Math.min(MAX_WEAPON_LEVEL, lv + 1);
                      const baseW = armoryBaseWeapon(w.id) ?? w;
                      return (
                        <SpireTactilePressable
                          key={`${w.id}-${lv}`}
                          testID={`spire-shop-forge-${w.id}`}
                          onPress={() => {
                            band.cue('levelUp');
                            band.fire(w.id, 4);
                            setLastUpgraded({
                              weaponId: w.id,
                              fromLevel: lv,
                              toLevel: nextLv,
                              source: 'forge',
                              seq: ++upgradeSeqRef.current,
                            });
                            onForgeWeapon(w.id);
                            setPickingForge(false);
                          }}
                          style={st.forgeOptionCard}
                        >
                          <View style={st.forgeOptionHead}>
                            <WeaponAvatar weapon={w} size={32} />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={st.itemName} numberOfLines={1}>{w.name}</Text>
                              <Text style={st.forgeLevelLabel}>{`Level ${lv} → Level ${nextLv}`}</Text>
                            </View>
                            <View style={st.forgeCostPill}>
                              <Text style={st.forgeCostPillText}>{`Forge ${shop.forgeCost}¢`}</Text>
                            </View>
                          </View>
                          <WeaponUpgradePreviewStrip
                            weapon={baseW}
                            fromLevel={lv}
                            toLevel={nextLv}
                            compact
                            testID={`spire-shop-forge-preview-${w.id}`}
                          />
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
          </View>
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
                  : 'MY BELT · INSPECT OR SELL (50%)'
                : run.weapons.includes('understudy')
                  ? 'MY BELT · REORDER'
                  : 'MY BELT'
            }
            testIDPrefix="spire-shop-belt"
          />
        )}

        {coopShop && (coopShop.localReady || coopShop.allyReady) && (
          <View style={st.coopReadyStrip} testID="spire-shop-coop-status">
            <Icon
              name={coopShop.localReady && !coopShop.allyReady ? 'lorc/hourglass' : 'lorc/checked-shield'}
              size={14}
              color="#0F766E"
              noShadow
            />
            <Text style={st.coopReadyText}>{coopWaitText}</Text>
          </View>
        )}

        <Btn
          testID="spire-shop-leave"
          label={
            coopShop
              ? coopShop.localReady && !coopShop.allyReady
                ? `Waiting for ${coopShop.allyName}…`
                : coopShop.allyReady
                  ? 'Ready — Continue Together!'
                  : 'Ready to Leave Shop'
              : 'Leave Shop & Continue'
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
        />
      </ScrollView>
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
  root: { flex: 1, backgroundColor: '#2B2118' },
  body: { padding: 14, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  headerCard: { backgroundColor: COLORS.canvasWhite, borderRadius: 14, borderWidth: 3, borderBottomWidth: 6, borderColor: INK, padding: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shopCoinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.canvasWhite,
    borderColor: INK,
    borderWidth: 2,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    minWidth: 64,
  },
  shopCoinText: { fontFamily: MONO_FONT, fontWeight: '900', color: INK, fontSize: 14, fontVariant: ['tabular-nums'] },
  upgradeSlot: { minHeight: 82, justifyContent: 'center' },
  soldStamp: {
    backgroundColor: '#FEF3C7',
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#B45309',
    paddingHorizontal: 9,
    paddingVertical: 5,
    minWidth: 58,
    alignItems: 'center',
  },
  soldStampText: { fontSize: 11, fontWeight: '900', color: '#92400E', letterSpacing: 0.8 },
  title: { fontSize: 21, fontWeight: '900', color: INK, marginTop: 2 },
  sub: { fontSize: 12, color: TONE.spent },
  card: { backgroundColor: COLORS.canvasWhite, borderRadius: 12, borderWidth: 2.5, borderBottomWidth: 5, borderColor: INK, padding: 12, gap: 10 },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  secTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, flexShrink: 1, minWidth: 0 },
  secTitle: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: TONE.spent },
  shelfHint: { fontSize: 11, fontWeight: '600', color: TONE.spent, lineHeight: 15, marginTop: -4 },
  fullPill: { backgroundColor: '#FEF3C7', borderRadius: 4, borderWidth: 1, borderColor: '#D97706', paddingHorizontal: 5, paddingVertical: 1 },
  fullPillText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5, color: '#92400E' },
  rerollBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.paperBeige, borderRadius: 6, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 8, paddingVertical: 4 },
  rerollText: { fontSize: 11, fontWeight: '800', color: INK },
  serviceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 2, borderColor: '#D6CFC4', padding: 8 },
  serviceLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBox: { width: 42, height: 42, borderRadius: 8, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  itemName: { flexShrink: 1, fontSize: 13.5, fontWeight: '900', color: INK },
  itemDesc: { fontSize: 12, color: INK, opacity: 0.85, lineHeight: 16 },
  buyBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 8, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, paddingHorizontal: 10, paddingVertical: 7, minWidth: 58, alignItems: 'center' },
  buyBtnDisabled: { backgroundColor: '#E5E0D8', opacity: 0.55 },
  buyBtnText: { fontSize: 12, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  offerActions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  lockBtn: { width: 32, height: 32, borderRadius: 8, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  lockBtnActive: { backgroundColor: '#2563EB', borderColor: '#1E3A8A' },
  lockSummary: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, backgroundColor: '#EFF6FF', borderRadius: 8, borderWidth: 1.5, borderColor: '#2563EB', paddingHorizontal: 8, paddingVertical: 5 },
  lockSummaryText: { flex: 1, fontSize: 11, fontWeight: '800', color: '#1D4ED8' },
  synergyStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5, paddingLeft: 4 },
  synergyPrefix: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7, color: TONE.upside },
  synergyPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 7, paddingVertical: 2 },
  synergyPillText: { flexShrink: 1, fontSize: 10, fontWeight: '900', color: INK },
  clashBox: { backgroundColor: '#FFFBEB', borderRadius: 8, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 9, paddingVertical: 6, gap: 2 },
  clashText: { fontSize: 11.5, fontWeight: '800', color: '#92400E', lineHeight: 16 },
  forgePicker: { backgroundColor: '#FFFBEB', borderRadius: 10, borderWidth: 2, borderColor: '#D97706', padding: 10, gap: 8 },
  forgeOptionCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 9,
    gap: 7,
  },
  forgeOptionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  forgeLevelLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#B45309',
    fontVariant: ['tabular-nums'],
  },
  forgeCostPill: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  forgeCostPillText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  giftToggleBar: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8, backgroundColor: '#F0FDFA', borderRadius: 9, borderWidth: 2, borderColor: '#0F766E', paddingHorizontal: 10, paddingVertical: 7 },
  giftToggleBarActive: { backgroundColor: '#0F766E', borderColor: INK },
  giftToggleText: { flex: 1, fontSize: 11.5, fontWeight: '900', color: '#0F766E' },
  giftToggleTextActive: { color: COLORS.canvasWhite },
  giftTargetsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  giftTargetsLabel: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.7, color: '#0F766E' },
  giftTargetPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.paperBeige, borderRadius: 999, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 7, paddingVertical: 3 },
  giftTargetPillActive: { backgroundColor: '#0F766E', borderColor: INK },
  giftTargetText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', color: '#0F766E', fontVariant: ['tabular-nums'] },
  giftTargetTextActive: { color: COLORS.canvasWhite },
  giftServiceRow: { backgroundColor: '#F0FDFA', borderColor: '#0F766E' },
  coopReadyStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#CCFBF1', borderRadius: 8, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 10, paddingVertical: 6 },
  coopReadyText: { fontSize: 11.5, fontWeight: '900', color: '#115E59' },
});

export default SpireShop;
