import React, { memo, useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { WeaponArtwork } from '@/components/weapons/WeaponArtwork';
import type { WeaponRarity } from '@/types';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { SPRING } from '@/utils/motion';
import {
  CHARM_BY_ID,
  getActiveSynergies,
  getCharmSellValue,
  getCharmStatusLabel,
  getSynergiesForCharm,
} from '../data/charms';
import type { CharmDef, CharmRarity, OwnedCharm, PrismRun } from '../types';
import {
  PRISM_THEME,
  playPrismSfx,
  roleBadgeLabel,
  roleColor,
} from './prismTheme';

export interface PrismJokerBeltProps {
  run: PrismRun;
  triggeredCharmIds?: readonly string[];
  disabledCharmIndex?: number | null;
  canReorder?: boolean;
  canSell?: boolean;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  onSell?: (index: number) => void;
  compact?: boolean;
}

const mapRarityToArtwork = (rarity: CharmRarity): WeaponRarity => {
  if (rarity === 'rare') return 'epic';
  if (rarity === 'uncommon') return 'rare';
  return 'common';
};

const RARITY_COLOR: Record<CharmRarity, string> = {
  common: '#94A3B8',
  uncommon: '#38BDF8',
  rare: '#C084FC',
};

const CharmSlotCard: React.FC<{
  owned: OwnedCharm;
  def: CharmDef;
  index: number;
  statusLabel: string;
  triggered: boolean;
  disabled: boolean;
  selected: boolean;
  compact: boolean;
  onPress: () => void;
}> = memo(function CharmSlotCard({
  owned,
  def,
  index,
  statusLabel,
  triggered,
  disabled,
  selected,
  compact,
  onPress,
}) {
  const popScale = useSharedValue(1);

  useEffect(() => {
    if (triggered && !disabled) {
      popScale.value = withSequence(
        withSpring(1.07, SPRING.lively),
        withSpring(1, SPRING.snappy)
      );
    } else {
      popScale.value = withSpring(1, SPRING.snappy);
    }
  }, [triggered, disabled, popScale]);

  useEffect(() => {
    return () => cancelAnimation(popScale);
  }, [popScale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: popScale.value }],
  }));

  const rColor = roleColor(def.role);
  const shattered = owned.charmId === 'glass-sword' && Boolean(owned.state.shattered);
  const webCursor = Platform.OS === 'web' ? ({ cursor: 'pointer' } as const) : undefined;

  if (compact) {
    return (
      <Animated.View style={animStyle}>
        <TouchableOpacity
          testID={`prism-charm-slot-${index}`}
          accessibilityRole="button"
          accessibilityLabel={`${def.name}, ${roleBadgeLabel(def.role)}${disabled ? ', disabled' : ''}${triggered ? ', active' : ''}`}
          activeOpacity={0.85}
          onPress={onPress}
          style={[
            styles.slotCardCompactRow,
            triggered && !disabled && styles.slotCardTriggered,
            selected && styles.slotCardSelected,
            disabled && styles.slotCardDisabled,
            webCursor,
          ]}
        >
          <View style={styles.artBoxCompact}>
            {def.artworkWeaponId ? (
              <WeaponArtwork name={def.artworkWeaponId} rarity={mapRarityToArtwork(def.rarity)} />
            ) : (
              <View style={styles.iconEmblem}>
                <Icon name={def.icon} size={18} color={def.accentColor} noShadow />
              </View>
            )}
          </View>

          <View style={styles.compactChipMeta}>
            <Text style={styles.charmNameCompact} numberOfLines={1} ellipsizeMode="tail">
              {def.name}
            </Text>
            <View style={styles.compactChipSubRow}>
              <View style={[styles.rolePill, { backgroundColor: rColor }]}>
                <Text style={styles.rolePillText}>{roleBadgeLabel(def.role)}</Text>
              </View>
              {disabled ? (
                <Text style={styles.compactEclipsedText} numberOfLines={1}>
                  Eclipsed
                </Text>
              ) : (
                <Text
                  style={[styles.compactStatusText, triggered && styles.statusTextTriggered]}
                  numberOfLines={1}
                >
                  {statusLabel || `#${index + 1}`}
                </Text>
              )}
            </View>
          </View>
        </TouchableOpacity>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={animStyle}>
      <TouchableOpacity
        testID={`prism-charm-slot-${index}`}
        accessibilityRole="button"
        accessibilityLabel={`${def.name}, ${roleBadgeLabel(def.role)}${disabled ? ', disabled' : ''}${triggered ? ', active' : ''}`}
        activeOpacity={0.85}
        onPress={onPress}
        style={[
          styles.slotCard,
          styles.slotCardNormal,
          triggered && !disabled && styles.slotCardTriggered,
          selected && styles.slotCardSelected,
          disabled && styles.slotCardDisabled,
          webCursor,
        ]}
      >
        {/* Warm top catchlight & subtle corner-stitched inner plaque seam */}
        <View style={styles.slotTopRim} pointerEvents="none" />
        <View
          style={[
            styles.slotStitch,
            (triggered || selected) && !disabled && styles.slotStitchGold,
          ]}
          pointerEvents="none"
        />

        {/* Slot order & Role pill */}
        <View style={styles.slotTopRow}>
          <Text style={styles.slotIndexText}>#{index + 1}</Text>
          <View style={[styles.rolePill, { backgroundColor: rColor }]}>
            <Text style={styles.rolePillText}>{roleBadgeLabel(def.role)}</Text>
          </View>
        </View>

        {/* Artwork or registered Icon */}
        <View style={styles.artBox}>
          {def.artworkWeaponId ? (
            <WeaponArtwork name={def.artworkWeaponId} rarity={mapRarityToArtwork(def.rarity)} />
          ) : (
            <View style={styles.iconEmblem}>
              <Icon
                name={def.icon}
                size={26}
                color={def.accentColor}
                noShadow
              />
            </View>
          )}
        </View>

        {/* Name (2 lines so long Charm titles like Alchemist's Flask never clip) */}
        <Text
          style={styles.charmName}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {def.name}
        </Text>

        {/* Live dynamic status */}
        {statusLabel.length > 0 && (
          <Text
            style={[
              styles.statusText,
              triggered && !disabled && styles.statusTextTriggered,
              disabled && styles.statusTextDisabled,
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {statusLabel}
          </Text>
        )}

        {/* Disabled (Boss Eclipse) badge */}
        {disabled && (
          <View style={styles.disabledBanner} pointerEvents="none">
            <Icon name="lorc/moon" size={11} color="#E0E7FF" noShadow />
            <Text style={styles.disabledBannerText}>ECLIPSED</Text>
          </View>
        )}

        {/* Shattered Glass Sword overlay */}
        {!disabled && shattered && (
          <View style={styles.shatteredPip} pointerEvents="none">
            <Icon name="lorc/shattered-glass" size={11} color="#FCA5A5" noShadow />
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
});

const PrismJokerBelt: React.FC<PrismJokerBeltProps> = ({
  run,
  triggeredCharmIds = [],
  disabledCharmIndex = null,
  canReorder = true,
  canSell = true,
  onReorder,
  onSell,
  compact = false,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [activeSynergyInspect, setActiveSynergyInspect] = useState<string | null>(null);

  const safeSelectedIndex =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < run.charms.length
      ? selectedIndex
      : null;

  const activeSynergies = getActiveSynergies(run);
  const triggeredSet = new Set(triggeredCharmIds);
  const emptyCount = Math.max(0, run.maxCharms - run.charms.length);

  const inspectedOwned = safeSelectedIndex !== null ? run.charms[safeSelectedIndex] : null;
  const inspectedDef = inspectedOwned ? CHARM_BY_ID[inspectedOwned.charmId] : null;
  const inspectedSynergies = inspectedDef ? getSynergiesForCharm(inspectedDef.id) : [];
  const inspectedStatus = inspectedOwned ? getCharmStatusLabel(inspectedOwned, run) : '';
  const inspectedDisabled = safeSelectedIndex !== null && disabledCharmIndex === safeSelectedIndex;

  const handleToggleSlot = (idx: number) => {
    playPrismSfx('click');
    setActiveSynergyInspect(null);
    setSelectedIndex(prev => (prev === idx ? null : idx));
  };

  const handleMoveLeft = () => {
    if (safeSelectedIndex === null || safeSelectedIndex <= 0 || !onReorder) return;
    playPrismSfx('click');
    const nextIdx = safeSelectedIndex - 1;
    onReorder(safeSelectedIndex, nextIdx);
    setSelectedIndex(nextIdx);
  };

  const handleMoveRight = () => {
    if (safeSelectedIndex === null || safeSelectedIndex >= run.charms.length - 1 || !onReorder) return;
    playPrismSfx('click');
    const nextIdx = safeSelectedIndex + 1;
    onReorder(safeSelectedIndex, nextIdx);
    setSelectedIndex(nextIdx);
  };

  const handleSell = () => {
    if (safeSelectedIndex === null || !onSell) return;
    playPrismSfx('sell');
    onSell(safeSelectedIndex);
    setSelectedIndex(null);
  };

  const inspectedSynergyDetail = activeSynergyInspect
    ? activeSynergies.find(s => s.id === activeSynergyInspect) ?? null
    : null;

  // Ultra-slim borderless dot bar when compact & 0 charms owned (no big placeholder box)
  if (compact && run.charms.length === 0) {
    return (
      <View style={styles.compactEmptyStrip}>
        <View style={styles.emptyLeft}>
          <Icon name="lorc/belt-buckles" size={12} color={PRISM_THEME.textMuted} noShadow />
          <Text style={styles.emptyTitle}>CHARMS</Text>
          <Text style={styles.emptyCount}>0/{run.maxCharms}</Text>
        </View>
        <View style={styles.emptyDotsRow}>
          {Array.from({ length: run.maxCharms }).map((_, idx) => (
            <View key={`charm-dot-${idx}`} style={styles.emptySlotDot} />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      <PaperTextureLayer tone="felt" opacity={0.42} />
      <View style={styles.trayTopRim} pointerEvents="none" />
      <View style={[styles.trayStitch, compact && styles.trayStitchCompact]} pointerEvents="none" />

      {/* Header row (shown on desktop, and on compact mobile when Synergies or 2+ Charms exist so L → R order stays visible) */}
      {(!compact || activeSynergies.length > 0 || run.charms.length >= 2) && (
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Icon name="lorc/belt-buckles" size={14} color={PRISM_THEME.gold} noShadow />
            <Text style={styles.headerTitle}>CHARMS</Text>
            <Text style={styles.countText}>
              {run.charms.length}/{run.maxCharms}
            </Text>
            {run.charms.length >= 2 && (
              <Text style={styles.orderHint}>· Scores L → R</Text>
            )}
          </View>

          {activeSynergies.length > 0 && (
            <View style={styles.synergyRow}>
              {activeSynergies.map(syn => {
                const isOpen = activeSynergyInspect === syn.id;
                return (
                  <TouchableOpacity
                    key={syn.id}
                    testID={`prism-synergy-${syn.id}`}
                    activeOpacity={0.85}
                    onPress={() => {
                      playPrismSfx('click');
                      setSelectedIndex(null);
                      setActiveSynergyInspect(prev => (prev === syn.id ? null : syn.id));
                    }}
                    style={[
                      styles.synergyPill,
                      { borderColor: syn.accentColor },
                      isOpen && styles.synergyPillActive,
                    ]}
                  >
                    <Icon name={syn.icon} size={12} color={PRISM_THEME.gold} noShadow />
                    <Text style={styles.synergyPillText} numberOfLines={1}>
                      {syn.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* Active Synergy quick detail banner */}
      {inspectedSynergyDetail && (
        <View style={styles.synergyDetailBox}>
          <View style={styles.synergyDetailHeader}>
            <Icon name={inspectedSynergyDetail.icon} size={15} color={PRISM_THEME.gold} noShadow />
            <Text style={styles.synergyDetailTitle} numberOfLines={1}>
              Synergy Active: {inspectedSynergyDetail.name}
            </Text>
            <TouchableOpacity
              onPress={() => setActiveSynergyInspect(null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.closeX}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.synergyDetailDesc}>{inspectedSynergyDetail.description}</Text>
        </View>
      )}

      {/* Horizontal Charm Belt */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.beltScroll, compact && styles.beltScrollCompact]}
      >
        {compact && activeSynergies.length === 0 && run.charms.length < 2 && (
          <View style={styles.compactInlineBadge}>
            <Icon name="lorc/belt-buckles" size={12} color={PRISM_THEME.gold} noShadow />
            <Text style={styles.compactInlineCount}>
              {run.charms.length}/{run.maxCharms}
            </Text>
          </View>
        )}

        {run.charms.map((owned, idx) => {
          const def = CHARM_BY_ID[owned.charmId];
          if (!def) return null;
          const isDisabled = disabledCharmIndex === idx;
          const isTriggered = triggeredSet.has(owned.charmId);
          return (
            <CharmSlotCard
              key={owned.instanceId}
              owned={owned}
              def={def}
              index={idx}
              statusLabel={getCharmStatusLabel(owned, run)}
              triggered={isTriggered}
              disabled={isDisabled}
              selected={safeSelectedIndex === idx}
              compact={compact}
              onPress={() => handleToggleSlot(idx)}
            />
          );
        })}

        {!compact &&
          Array.from({ length: emptyCount }).map((_, idx) => (
            <View
              key={`empty-${idx}`}
              style={[styles.emptySlot, styles.slotCardNormal]}
            >
              <Icon name="delapouite/prism" size={18} color="rgba(159, 184, 174, 0.25)" noShadow />
              <Text style={styles.emptySlotText}>Empty</Text>
            </View>
          ))}
      </ScrollView>

      {/* Inline Charm Inspector Panel (flattened, zero nested borders) */}
      {inspectedOwned && inspectedDef && safeSelectedIndex !== null && (
        <View testID="prism-charm-inspector" style={styles.inspector}>
          <View style={styles.inspectorHeader}>
            <View style={styles.inspectorArt}>
              {inspectedDef.artworkWeaponId ? (
                <WeaponArtwork
                  name={inspectedDef.artworkWeaponId}
                  rarity={mapRarityToArtwork(inspectedDef.rarity)}
                />
              ) : (
                <Icon name={inspectedDef.icon} size={28} color={inspectedDef.accentColor} noShadow />
              )}
            </View>

            <View style={styles.inspectorMeta}>
              <View style={styles.inspectorTitleRow}>
                <Text style={styles.inspectorName} numberOfLines={1}>
                  {inspectedDef.name}
                </Text>
                <View style={[styles.rolePill, { backgroundColor: roleColor(inspectedDef.role) }]}>
                  <Text style={styles.rolePillText}>{roleBadgeLabel(inspectedDef.role)}</Text>
                </View>
                <Text style={[styles.rarityText, { color: RARITY_COLOR[inspectedDef.rarity] }]}>
                  {inspectedDef.rarity.toUpperCase()}
                </Text>
              </View>

              <Text style={styles.inspectorDesc}>{inspectedDef.description}</Text>

              {inspectedStatus.length > 0 && (
                <Text style={[styles.inspectorStatus, inspectedDisabled && styles.statusTextDisabled]}>
                  Live: {inspectedStatus}
                </Text>
              )}
            </View>

            <TouchableOpacity
              accessibilityLabel="Close charm inspector"
              onPress={() => setSelectedIndex(null)}
              style={styles.inspectorCloseBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.closeX}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Synergy partner hint */}
          {inspectedSynergies.length > 0 && (
            <View style={styles.synergyHintList}>
              {inspectedSynergies.map(syn => {
                const partnerId = syn.charmA === inspectedDef.id ? syn.charmB : syn.charmA;
                const partnerDef = CHARM_BY_ID[partnerId];
                const isPairActive = activeSynergies.some(a => a.id === syn.id);
                return (
                  <View
                    key={syn.id}
                    style={[styles.synergyHintRow, isPairActive && styles.synergyHintRowActive]}
                  >
                    <Icon name={syn.icon} size={13} color={isPairActive ? PRISM_THEME.gold : PRISM_THEME.textMuted} noShadow />
                    <Text style={styles.synergyHintText}>
                      <Text style={styles.synergyHintBold}>
                        {isPairActive ? `✓ ${syn.name}` : `Synergy (${syn.name})`}
                      </Text>
                      {` + ${partnerDef?.name ?? partnerId}: ${syn.description}`}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Reorder & Sell Controls */}
          {((canReorder && onReorder) || (canSell && onSell)) && (
            <View style={styles.inspectorActions}>
              {canReorder && onReorder && (
                <>
                  <View style={styles.reorderBtnWrap}>
                    <StitchedButton
                      testID="prism-charm-move-left"
                      accessibilityLabel="Move charm left"
                      disabled={safeSelectedIndex <= 0}
                      onPress={handleMoveLeft}
                      variant="dark"
                      size="md"
                      fullWidth
                      label="← Left"
                      textStyle={styles.inspectorBtnText}
                    />
                  </View>

                  <View style={styles.reorderBtnWrap}>
                    <StitchedButton
                      testID="prism-charm-move-right"
                      accessibilityLabel="Move charm right"
                      disabled={safeSelectedIndex >= run.charms.length - 1}
                      onPress={handleMoveRight}
                      variant="dark"
                      size="md"
                      fullWidth
                      label="Right →"
                      textStyle={styles.inspectorBtnText}
                    />
                  </View>
                </>
              )}

              {canSell && onSell && (
                <View style={styles.sellBtnWrap}>
                  <StitchedButton
                    testID="prism-charm-sell"
                    accessibilityLabel={`Sell ${inspectedDef.name} for $${getCharmSellValue(inspectedDef.id)}`}
                    onPress={handleSell}
                    variant="crimson"
                    size="md"
                    fullWidth
                    icon="lorc/cash"
                    label={`Sell (+$${getCharmSellValue(inspectedDef.id)})`}
                    textStyle={styles.inspectorBtnText}
                  />
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  containerCompact: {
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: 10,
    borderBottomWidth: 2.5,
    gap: 5,
  },
  trayTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.dark,
    zIndex: 5,
  },
  trayStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  trayStitchCompact: {
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 7,
  },
  slotTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: PAPER_RIM.dark,
  },
  slotStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
  },
  slotStitchGold: {
    borderColor: PRISM_THEME.stitchGold,
  },
  compactEmptyStrip: {
    minHeight: 22,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  emptyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  emptyTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
    letterSpacing: 0.9,
  },
  emptyCount: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(178, 200, 192, 0.72)',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  emptyDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  emptySlotDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(178, 200, 192, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(178, 200, 192, 0.32)',
  },
  beltScrollCompact: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 0,
  },
  compactInlineBadge: {
    height: 44,
    paddingHorizontal: 7,
    borderRadius: 8,
    backgroundColor: PRISM_THEME.feltDeep,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  compactInlineCount: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  slotCardCompactRow: {
    height: 44,
    minWidth: 124,
    maxWidth: 164,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.feltElevated,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingHorizontal: 6,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compactChipMeta: {
    flex: 1,
    gap: 2,
  },
  compactChipSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  compactStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    flexShrink: 1,
  },
  compactEclipsedText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#A5B4FC',
    flexShrink: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    letterSpacing: 1.1,
  },
  countText: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  orderHint: {
    fontSize: 11,
    fontWeight: '600',
    color: PRISM_THEME.textMuted,
  },
  synergyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  synergyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(242, 201, 76, 0.14)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 180,
  },
  synergyPillActive: {
    backgroundColor: 'rgba(242, 201, 76, 0.26)',
  },
  synergyPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.brassLight,
    flexShrink: 1,
  },
  synergyDetailBox: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 10,
    padding: 8,
    gap: 4,
  },
  synergyDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  synergyDetailTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  synergyDetailDesc: {
    fontSize: 12,
    color: PRISM_THEME.textPrimary,
    lineHeight: 16,
  },
  beltScroll: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
    paddingVertical: 2,
  },
  slotCard: {
    borderRadius: 11,
    backgroundColor: PRISM_THEME.feltElevated,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 7,
    alignItems: 'center',
    justifyContent: 'space-between',
    position: 'relative',
    overflow: 'hidden',
  },
  slotCardNormal: {
    width: 118,
    minHeight: 98,
  },
  slotCardTriggered: {
    borderColor: PRISM_THEME.gold,
    borderBottomColor: PRISM_THEME.goldEdge,
    borderWidth: 2,
    backgroundColor: '#254C42',
    shadowColor: PRISM_THEME.gold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 5,
  },
  slotCardSelected: {
    borderColor: PRISM_THEME.brassLight,
    borderBottomColor: PRISM_THEME.goldDark,
    borderWidth: 2,
    backgroundColor: '#224E42',
  },
  slotCardDisabled: {
    opacity: 0.48,
    borderColor: '#6366F1',
  },
  slotTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  slotIndexText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
  },
  rolePill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 0.8,
    borderColor: 'rgba(255, 253, 245, 0.55)',
  },
  rolePillText: {
    fontSize: 10,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
  },
  artBox: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
  },
  artBoxCompact: {
    width: 28,
    height: 28,
  },
  iconEmblem: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
    backgroundColor: 'rgba(7, 22, 17, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  charmName: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
    textAlign: 'center',
    width: '100%',
    lineHeight: 13,
    minHeight: 26,
  },
  charmNameCompact: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    textAlign: 'center',
    width: '100%',
  },
  statusTextTriggered: {
    color: PRISM_THEME.gold,
  },
  statusTextDisabled: {
    color: '#A5B4FC',
  },
  disabledBanner: {
    position: 'absolute',
    bottom: 22,
    left: 4,
    right: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: 'rgba(49, 46, 129, 0.92)',
    borderRadius: 5,
    paddingVertical: 2,
  },
  disabledBannerText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#E0E7FF',
    letterSpacing: 0.4,
  },
  shatteredPip: {
    position: 'absolute',
    top: 22,
    right: 5,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(127, 29, 29, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySlot: {
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    backgroundColor: 'rgba(11, 32, 28, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  emptySlotText: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(189, 209, 200, 0.45)',
  },
  inspector: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    padding: 10,
    gap: 8,
    zIndex: 2,
  },
  inspectorHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  inspectorArt: {
    width: 42,
    height: 42,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.feltElevated,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  inspectorMeta: {
    flex: 1,
    gap: 3,
  },
  inspectorTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  inspectorName: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  rarityText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  inspectorDesc: {
    fontSize: 12,
    color: PRISM_THEME.textPrimary,
    lineHeight: 17,
  },
  inspectorStatus: {
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  inspectorCloseBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeX: {
    fontSize: 15,
    fontWeight: '900',
    color: PRISM_THEME.textMuted,
  },
  synergyHintList: {
    gap: 4,
  },
  synergyHintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(26, 58, 48, 0.45)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  synergyHintRowActive: {
    backgroundColor: 'rgba(242, 201, 76, 0.14)',
  },
  synergyHintText: {
    flex: 1,
    fontSize: 11,
    color: PRISM_THEME.textMuted,
    lineHeight: 16,
  },
  synergyHintBold: {
    fontWeight: '800',
    color: PRISM_THEME.brassLight,
  },
  inspectorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  reorderBtnWrap: {
    flex: 1,
    minWidth: 92,
  },
  sellBtnWrap: {
    flex: 1.15,
    minWidth: 114,
  },
  inspectorBtnText: {
    fontSize: 12.5,
    letterSpacing: 0.3,
  },
});

export default PrismJokerBelt;
