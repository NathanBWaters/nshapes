/**
 * Shared Starfall Summit Fighter Picker & Starter Kit Stats Card.
 *
 * Single source of truth reused by BOTH Solo (`SpireSetup.tsx`) and
 * 2P Co-Op Duo (`SpireCoopLobby.tsx`) so all 14 playable fighters, their
 * base stats (Hearts, Coins, Hints, Graces), signature passives, and
 * Lv 2 starter weapons always appear identically across modes.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import type { CharacterName } from '@/types';
import { COLORS } from '@/utils/colors';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { FIGHTERS } from '@/adventure/data/fighters';
import { defaultScalingPassiveForFighter } from '@/adventure/data/passives';
import { getArmoryWeapon } from '@/adventure/data/armory';
import type { ScalingPassiveId } from '@/adventure/types';
import { ScalingPassivePicker } from '@/adventure/components/ScalingPassivePicker';
import { FighterPassivesList } from '@/adventure/components/SharedCards';
import { Heart, INK, TONE } from '@/adventure/components/ui';
import { STARTER_KITS } from '../data/encounters';
import {
  SPIRE_MOTION_INSTANT,
  SpireCrossfadeSwap,
  SpireLightweightBreath,
  SpireTactilePressable,
} from './SpireMotion';

export interface SpireFighterTileProps {
  name: CharacterName;
  selected: boolean;
  wins?: number;
  reactionSeq: number;
  testID: string;
  compact?: boolean;
  onSelect: () => void;
}

/** Fighter selection card: unselected tiles breathe gently (0 frame loops); selecting plays a snappy lift & joy reaction. */
export const SpireFighterTile: React.FC<SpireFighterTileProps> = ({
  name,
  selected,
  wins = 0,
  reactionSeq,
  testID,
  compact = false,
  onSelect,
}) => {
  const reduced = useReducedMotion();
  const prevSelRef = useRef(selected);
  const liftY = useSharedValue(0);
  const popScale = useSharedValue(1);

  useEffect(() => {
    const justSelected = selected && !prevSelRef.current;
    prevSelRef.current = selected;
    if (!justSelected || reduced || SPIRE_MOTION_INSTANT) return;
    liftY.value = withSequence(
      withTiming(-5, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(0, SPRING.lively)
    );
    popScale.value = withSequence(
      withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.popSoft }),
      withSpring(1, SPRING.snappy)
    );
  }, [selected, reduced, liftY, popScale]);

  useEffect(
    () => () => {
      cancelAnimation(liftY);
      cancelAnimation(popScale);
    },
    [liftY, popScale]
  );

  const hopStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: liftY.value }, { scale: popScale.value }],
  }));

  const avatarSize = compact ? 36 : 42;

  return (
    <Animated.View style={[compact ? st.tileSlotCompact : st.tileSlot, hopStyle]}>
      <SpireTactilePressable
        testID={testID}
        small
        onPress={onSelect}
        style={[st.tileBtn, compact && st.tileBtnCompact, selected && st.tileBtnSel]}
        accessibilityRole="button"
        accessibilityState={{ selected }}
      >
        {wins > 0 && (
          <View
            testID={`${testID}-wins`}
            style={[st.winPill, selected && st.winPillSel]}
            pointerEvents="none"
          >
            <Text style={[st.winBadge, selected && st.winBadgeSel]}>★ {wins}</Text>
          </View>
        )}
        <SpireLightweightBreath keySeed={`${testID}-${name}`} size={avatarSize} active={!selected}>
          <FighterAvatar
            character={name}
            size={avatarSize}
            mood={selected ? 'anticipation' : 'idle'}
            reaction={selected && reactionSeq > 0 ? { type: 'joy', id: reactionSeq } : null}
            animate={selected}
          />
        </SpireLightweightBreath>
        <Text style={[st.tileName, compact && st.tileNameCompact, selected && st.tileNameSel]} numberOfLines={1}>
          {name}
        </Text>
      </SpireTactilePressable>
    </Animated.View>
  );
};

export interface SpireFighterKitCardProps {
  fighter: CharacterName;
  scalingPassive?: ScalingPassiveId | null;
  onSelectScalingPassive?: (id: ScalingPassiveId) => void;
  testID?: string;
  showSummitBonus?: boolean;
}

/** Starter Kit, Base Stats (HP, Coins, Hints, Graces), Passives & Lv 2 Weapons card. */
export const SpireFighterKitCard: React.FC<SpireFighterKitCardProps> = ({
  fighter,
  scalingPassive,
  onSelectScalingPassive,
  testID = 'spire-starter-kit',
  showSummitBonus = false,
}) => {
  const kit = STARTER_KITS[fighter];
  const w1 = getArmoryWeapon(kit.starterWeapon, { [kit.starterWeapon]: { level: 2, tuning: {} } });
  const w2 = getArmoryWeapon(kit.bonusWeapon, { [kit.bonusWeapon]: { level: 2, tuning: {} } });

  return (
    <SpireCrossfadeSwap swapKey={fighter} fast minOpacity={0.22} style={st.kitCard} testID={testID}>
      <View style={{ gap: 8 }}>
        <View style={st.kitTop}>
          <Text style={st.kitTitle}>{fighter}</Text>
          <View style={st.kitStats}>
            <View style={st.statPill} accessibilityLabel={`${kit.maxHearts} Max Hearts`}>
              <Heart size={12} />
              <Text style={st.kitStatText}>{kit.maxHearts} HP</Text>
            </View>
            <View style={st.statPill} accessibilityLabel={`${kit.startingCoins} Starting Coins`}>
              <Icon name="lorc/crown-coin" size={12} color={TONE.coinBright} noShadow />
              <Text style={st.kitStatText}>{kit.startingCoins}¢</Text>
            </View>
            <View style={st.statPill} accessibilityLabel={`${kit.startingHints} Starting Hints`}>
              <Icon name="lorc/light-bulb" size={12} color="#B45309" noShadow />
              <Text style={st.kitStatText}>{kit.startingHints} Hints</Text>
            </View>
            <View style={st.statPill} accessibilityLabel={`${kit.startingGraces} Starting Graces`}>
              <Icon name="lorc/clover" size={12} color={COLORS.tealSurface} noShadow />
              <Text style={st.kitStatText}>{kit.startingGraces} Graces</Text>
            </View>
          </View>
        </View>
        <Text style={st.kitBlurb}>{kit.tagline}</Text>

        <FighterPassivesList
          fighter={fighter}
          compact
          scalingPassive={onSelectScalingPassive ? null : scalingPassive}
        />

        {onSelectScalingPassive && (
          <ScalingPassivePicker
            fighter={fighter}
            activeId={scalingPassive ?? defaultScalingPassiveForFighter(fighter)}
            allUnlocked
            compact
            onSelect={onSelectScalingPassive}
            testID="spire-scaling-passive-picker"
          />
        )}

        <Text style={st.subSection}>STARTER WEAPONS (LEVEL 2)</Text>
        <View style={st.starterRow}>
          {[w1, w2].map(w =>
            w ? (
              <View key={w.id} style={st.starterChip}>
                <WeaponAvatar weapon={w} size={24} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.starterName} numberOfLines={1}>{w.name}</Text>
                  <Text style={st.starterDesc} numberOfLines={2}>{w.shortDescription}</Text>
                </View>
              </View>
            ) : null
          )}
        </View>
        {showSummitBonus && (
          <View style={st.summitBonusRow} testID="spire-setup-evo-bonus">
            <Icon name="lorc/crystal-shine" size={13} color={TONE.evoReady} noShadow />
            <Text style={st.summitBonusText}>
              Elite victories let you awaken 1 of 3 Weapon Evolutions for your belt · Evolution Lab Tier 1 (+2s duration) active.
            </Text>
          </View>
        )}
      </View>
    </SpireCrossfadeSwap>
  );
};

export interface SpireFighterPickerProps {
  selectedFighter: CharacterName;
  onSelectFighter: (fighter: CharacterName) => void;
  scalingPassive?: ScalingPassiveId | null;
  onSelectScalingPassive?: (id: ScalingPassiveId) => void;
  fighterWins?: Readonly<Record<string, number>>;
  testIdPrefix: 'spire-fighter' | 'coop-fighter';
  kitTestID: 'spire-starter-kit' | 'coop-fighter-kit';
  title?: string;
  showSummitBonus?: boolean;
  darkFrame?: boolean;
  compactTiles?: boolean;
  gridWrapper?: (grid: React.ReactNode) => React.ReactNode;
}

/** Unified 14-fighter roster grid + live Starter Kit & Stats preview card. */
export const SpireFighterPicker: React.FC<SpireFighterPickerProps> = ({
  selectedFighter,
  onSelectFighter,
  scalingPassive,
  onSelectScalingPassive,
  fighterWins,
  testIdPrefix,
  kitTestID,
  title = 'CHOOSE YOUR CLIMBER',
  showSummitBonus = false,
  darkFrame = false,
  compactTiles = false,
  gridWrapper,
}) => {
  const [selectReactionSeq, setSelectReactionSeq] = useState(0);
  const selectSeqRef = useRef(0);

  const fighterRows: (typeof FIGHTERS[number] | null)[][] = [];
  for (let i = 0; i < FIGHTERS.length; i += 3) {
    const row: (typeof FIGHTERS[number] | null)[] = FIGHTERS.slice(i, i + 3);
    while (row.length < 3) row.push(null);
    fighterRows.push(row);
  }

  const grid = (
    <View style={[st.fighterGrid, compactTiles && st.fighterGridCompact]}>
      {fighterRows.map((row, rowIdx) => (
        <View key={`row-${rowIdx}`} style={[st.fighterRow, compactTiles && st.fighterGridCompact]}>
          {row.map((f, colIdx) => {
            if (!f) {
              return (
                <View
                  key={`spacer-${rowIdx}-${colIdx}`}
                  style={compactTiles ? st.tileSlotCompact : st.tileSlot}
                />
              );
            }
            const sel = f.name === selectedFighter;
            const wins = fighterWins?.[f.name] ?? 0;
            return (
              <SpireFighterTile
                key={f.name}
                name={f.name}
                selected={sel}
                wins={wins}
                reactionSeq={sel ? selectReactionSeq : 0}
                testID={`${testIdPrefix}-${f.name}`}
                compact={compactTiles}
                onSelect={() => {
                  selectSeqRef.current += 1;
                  setSelectReactionSeq(selectSeqRef.current);
                  onSelectFighter(f.name);
                }}
              />
            );
          })}
        </View>
      ))}
    </View>
  );

  const wrappedGrid = gridWrapper ? gridWrapper(grid) : grid;

  if (darkFrame) {
    return (
      <View style={st.darkFrame}>
        <Text style={st.darkTitle}>{title}</Text>
        {wrappedGrid}
        <SpireFighterKitCard
          fighter={selectedFighter}
          scalingPassive={scalingPassive}
          onSelectScalingPassive={onSelectScalingPassive}
          testID={kitTestID}
          showSummitBonus={showSummitBonus}
        />
      </View>
    );
  }

  return (
    <View style={st.plainWrap}>
      <Text style={st.section}>{title}</Text>
      {wrappedGrid}
      <SpireFighterKitCard
        fighter={selectedFighter}
        scalingPassive={scalingPassive}
        onSelectScalingPassive={onSelectScalingPassive}
        testID={kitTestID}
        showSummitBonus={showSummitBonus}
      />
    </View>
  );
};

const st = StyleSheet.create({
  plainWrap: { gap: 12 },
  darkFrame: {
    backgroundColor: '#3A2D21',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#6B5A49',
    padding: 10,
    gap: 10,
  },
  darkTitle: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.4, color: COLORS.actionYellow },
  section: { fontSize: 11, fontWeight: '900', letterSpacing: 1.8, color: COLORS.actionYellow, marginTop: 2 },
  fighterGrid: { gap: 8 },
  fighterRow: { flexDirection: 'row', gap: 8 },
  fighterGridCompact: { gap: 6 },
  tileSlot: { flex: 1, minWidth: 0 },
  tileSlotCompact: { flex: 1, minWidth: 0 },
  tileBtn: {
    position: 'relative',
    width: '100%',
    minHeight: 84,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#3A2D21',
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: '#6B5A49',
    paddingVertical: 8,
    paddingHorizontal: 3,
  },
  tileBtnCompact: {
    backgroundColor: '#2B2118',
    borderRadius: 9,
    borderBottomWidth: 2,
    minHeight: 74,
    gap: 3,
    paddingVertical: 6,
  },
  tileBtnSel: {
    backgroundColor: COLORS.canvasWhite,
    borderColor: COLORS.actionYellow,
    borderWidth: 3,
    borderBottomWidth: 5,
  },
  tileName: { fontSize: 10.5, fontWeight: '900', color: TONE.onDusk, textAlign: 'center' },
  tileNameCompact: { fontSize: 10 },
  tileNameSel: { color: INK },
  winPill: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(22, 20, 18, 0.72)',
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    zIndex: 2,
  },
  winPillSel: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
  },
  winBadge: { fontSize: 9, fontWeight: '900', color: COLORS.actionYellow, fontVariant: ['tabular-nums'] },
  winBadgeSel: { color: '#92400E' },
  kitCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: INK,
    padding: 12,
    gap: 8,
  },
  kitTop: { gap: 6 },
  kitTitle: { fontSize: 17, fontWeight: '900', color: INK },
  kitStats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  kitStatText: { fontSize: 11.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  kitBlurb: { fontSize: 12, lineHeight: 17, color: INK, opacity: 0.85 },
  subSection: { fontSize: 10, fontWeight: '900', letterSpacing: 1.1, color: TONE.spent, marginTop: 2 },
  starterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  starterChip: {
    flex: 1,
    minWidth: 132,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 7,
  },
  starterName: { fontSize: 12, fontWeight: '900', color: INK },
  starterDesc: { fontSize: 10, color: INK, opacity: 0.8, lineHeight: 13 },
  summitBonusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F5F3FF',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  summitBonusText: { flex: 1, fontSize: 10.5, fontWeight: '800', color: '#4C1D95', lineHeight: 14 },
});

export default SpireFighterPicker;
