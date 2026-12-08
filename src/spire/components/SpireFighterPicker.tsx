/**
 * Shared Starfall Summit Fighter Picker & Starter Kit Stats Card.
 *
 * Single source of truth reused by BOTH Solo (`SpireSetup.tsx`) and
 * 2P Co-Op Duo (`SpireCoopLobby.tsx`) so all 14 playable fighters, their
 * base stats (Hearts, Coins, Hints, Graces), signature passives, and
 * Lv 2 starter weapons always appear identically across modes.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import type { CharacterName } from '@/types';
import { COLORS } from '@/utils/colors';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { FIGHTERS } from '@/adventure/data/fighters';
import { getArmoryWeapon } from '@/adventure/data/armory';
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

  const avatarSize = compact ? 28 : 32;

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
        <Text
          style={[st.tileName, compact && st.tileNameCompact, selected && st.tileNameSel]}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {name}
        </Text>
      </SpireTactilePressable>
    </Animated.View>
  );
};

export interface SpireFighterKitCardProps {
  fighter: CharacterName;
  testID?: string;
  showSummitBonus?: boolean;
}

/** Starter Kit, Base Stats (HP, Coins, Hints, Graces), Passives & Lv 2 Weapons card. */
export const SpireFighterKitCard: React.FC<SpireFighterKitCardProps> = ({
  fighter,
  testID = 'spire-starter-kit',
  showSummitBonus = false,
}) => {
  const kit = STARTER_KITS[fighter];
  const w1 = getArmoryWeapon(kit.starterWeapon, { [kit.starterWeapon]: { level: 2, tuning: {} } });

  return (
    <SpireCrossfadeSwap swapKey={fighter} fast minOpacity={0.22} style={st.kitCard} testID={testID}>
      <View style={st.kitInner}>
        <View style={st.kitTop}>
          <Text style={st.kitTitle} numberOfLines={1}>{fighter}</Text>
          <View style={st.kitStats}>
            <View style={st.statItem} accessibilityLabel={`${kit.maxHearts} Max Hearts`}>
              <Heart size={12} />
              <Text style={st.kitStatText}>{kit.maxHearts} HP</Text>
            </View>
            <Text style={st.statDot}>·</Text>
            <View style={st.statItem} accessibilityLabel={`${kit.startingCoins} Starting Coins`}>
              <Icon name="lorc/crown-coin" size={12} color={TONE.coinBright} noShadow />
              <Text style={st.kitStatText}>{kit.startingCoins}¢</Text>
            </View>
            <Text style={st.statDot}>·</Text>
            <View style={st.statItem} accessibilityLabel={`${kit.startingHints} Starting Hints`}>
              <Icon name="lorc/light-bulb" size={12} color="#B45309" noShadow />
              <Text style={st.kitStatText}>{kit.startingHints} Hints</Text>
            </View>
            <Text style={st.statDot}>·</Text>
            <View style={st.statItem} accessibilityLabel={`${kit.startingGraces} Starting Graces`}>
              <Icon name="lorc/clover" size={12} color={COLORS.tealSurface} noShadow />
              <Text style={st.kitStatText}>{kit.startingGraces} Graces</Text>
            </View>
          </View>
        </View>

        <FighterPassivesList fighter={fighter} compact style={st.passivesFlat} />

        <View style={st.starterSection}>
          <Text style={st.subSection}>STARTER WEAPON (LEVEL 2)</Text>
          {w1 ? (
            <View key={w1.id} style={st.starterStrip}>
              <WeaponAvatar weapon={w1} size={26} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.starterName} numberOfLines={1}>{w1.name}</Text>
                <Text style={st.starterDesc} numberOfLines={2}>{w1.shortDescription}</Text>
              </View>
            </View>
          ) : null}
        </View>

        {showSummitBonus && (
          <View style={st.summitBonusRow} testID="spire-setup-evo-bonus">
            <Icon name="lorc/crystal-shine" size={13} color={TONE.evoReady} noShadow />
            <Text style={st.summitBonusText}>
              Elites unlock Weapon Evolutions (1 of 3) · Evolutions last +2s longer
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
  fighterWins?: Readonly<Record<string, number>>;
  testIdPrefix: 'spire-fighter' | 'coop-fighter';
  kitTestID: 'spire-starter-kit' | 'coop-fighter-kit';
  title?: string;
  showSummitBonus?: boolean;
  darkFrame?: boolean;
  compactTiles?: boolean;
  gridWrapper?: (grid: React.ReactNode) => React.ReactNode;
}

/** Unified 14-fighter compact 2-row horizontal rail + live Starter Kit & Stats preview card. */
export const SpireFighterPicker: React.FC<SpireFighterPickerProps> = ({
  selectedFighter,
  onSelectFighter,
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

  // Pair fighters into 2-row columns so the first 6–8 fighters show immediately
  // and the full 14-climber roster stays ~148px tall instead of 480px.
  const fighterColumns = useMemo(() => {
    const cols: (typeof FIGHTERS[number] | null)[][] = [];
    for (let i = 0; i < FIGHTERS.length; i += 2) {
      cols.push([FIGHTERS[i] ?? null, FIGHTERS[i + 1] ?? null]);
    }
    return cols;
  }, []);

  const grid = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={st.railScroll}
      contentContainerStyle={[st.railContent, compactTiles && st.railContentCompact]}
    >
      {fighterColumns.map((col, colIdx) => (
        <View key={`col-${colIdx}`} style={[st.railCol, compactTiles && st.railColCompact]}>
          {col.map((f, rowIdx) => {
            if (!f) {
              return (
                <View
                  key={`spacer-${colIdx}-${rowIdx}`}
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
    </ScrollView>
  );

  const wrappedGrid = gridWrapper ? gridWrapper(grid) : grid;

  if (darkFrame) {
    return (
      <View style={st.darkFrame}>
        <View style={st.titleBar}>
          <Text style={st.darkTitle}>{title}</Text>
          <Text style={st.swipeHint}>{`${FIGHTERS.length} · Swipe →`}</Text>
        </View>
        {wrappedGrid}
        <SpireFighterKitCard
          fighter={selectedFighter}
          testID={kitTestID}
          showSummitBonus={showSummitBonus}
        />
      </View>
    );
  }

  return (
    <View style={st.plainWrap}>
      <View style={st.titleBar}>
        <Text style={st.section}>{title}</Text>
        <Text style={st.swipeHint}>{`${FIGHTERS.length} · Swipe →`}</Text>
      </View>
      {wrappedGrid}
      <SpireFighterKitCard
        fighter={selectedFighter}
        testID={kitTestID}
        showSummitBonus={showSummitBonus}
      />
    </View>
  );
};

const st = StyleSheet.create({
  plainWrap: { gap: 8 },
  darkFrame: {
    backgroundColor: '#362A20',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#5B4B3C',
    padding: 12,
    gap: 10,
  },
  titleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  darkTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 1.4, color: COLORS.actionYellow },
  section: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5, color: COLORS.actionYellow },
  swipeHint: { fontSize: 11, fontWeight: '700', color: TONE.onDusk, opacity: 0.72, fontVariant: ['tabular-nums'] },
  railScroll: { width: '100%' },
  railContent: { flexDirection: 'row', gap: 7, paddingVertical: 2, paddingRight: 4 },
  railContentCompact: { gap: 6 },
  railCol: { gap: 7 },
  railColCompact: { gap: 6 },
  tileSlot: { width: 108 },
  tileSlotCompact: { width: 102 },
  tileBtn: {
    position: 'relative',
    width: '100%',
    height: 74,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#382C21',
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#5E4E3F',
    paddingVertical: 4,
    paddingHorizontal: 3,
  },
  tileBtnCompact: {
    backgroundColor: '#2B2118',
    borderRadius: 9,
    borderBottomWidth: 2,
    height: 68,
    gap: 2,
    paddingVertical: 3,
    paddingHorizontal: 3,
  },
  tileBtnSel: {
    backgroundColor: COLORS.canvasWhite,
    borderColor: COLORS.actionYellow,
    borderWidth: 2.5,
    borderBottomWidth: 4,
  },
  tileName: {
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 12.5,
    letterSpacing: -0.15,
    color: TONE.onDusk,
    textAlign: 'center',
    width: '100%',
  },
  tileNameCompact: { fontSize: 11, lineHeight: 12.5 },
  tileNameSel: { color: INK },
  winPill: {
    position: 'absolute',
    top: 3,
    right: 3,
    backgroundColor: 'rgba(22, 20, 18, 0.78)',
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    zIndex: 2,
  },
  winPillSel: {
    backgroundColor: '#FEF3C7',
  },
  winBadge: { fontSize: 9.5, fontWeight: '900', color: COLORS.actionYellow, fontVariant: ['tabular-nums'] },
  winBadgeSel: { color: '#92400E' },
  kitCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 12,
  },
  kitInner: { gap: 8 },
  kitTop: { gap: 4 },
  kitTitle: { fontSize: 17, fontWeight: '900', color: INK },
  kitStats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  statDot: { fontSize: 11, fontWeight: '900', color: '#B8AEA2' },
  kitStatText: { fontSize: 12, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  passivesFlat: {
    backgroundColor: COLORS.paperBeige,
    borderWidth: 0,
    borderRadius: 8,
    padding: 8,
  },
  starterSection: { gap: 4 },
  subSection: { fontSize: 11, fontWeight: '900', letterSpacing: 1, color: TONE.spent },
  starterStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  starterName: { fontSize: 13, fontWeight: '900', color: INK },
  starterDesc: { fontSize: 11.5, color: INK, opacity: 0.82, lineHeight: 15 },
  summitBonusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F5F3FF',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  summitBonusText: { flex: 1, fontSize: 11, fontWeight: '700', color: '#4C1D95', lineHeight: 15 },
});

export default SpireFighterPicker;
