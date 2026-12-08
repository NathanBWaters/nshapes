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
import {
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { WeaponAvatar } from '@/components/weapons';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { FIGHTERS, getFighter } from '@/adventure/data/fighters';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getPassive } from '@/adventure/data/passives';
import { Heart, TONE } from '@/adventure/components/ui';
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

  const avatarSize = compact ? 30 : 38;

  return (
    <Animated.View style={[compact ? st.tileSlotCompact : st.tileSlot, hopStyle]}>
      <SpireTactilePressable
        testID={testID}
        small
        onPress={onSelect}
        style={[
          st.tileBtn,
          compact && st.tileBtnCompact,
          selected ? st.tileBtnSel : st.tileBtnIdle,
        ]}
        accessibilityRole="button"
        accessibilityState={{ selected }}
      >
        {/* Double-rimmed inner cardstock stitch */}
        <View
          pointerEvents="none"
          style={[
            st.tileInnerRim,
            selected ? st.tileInnerRimSel : st.tileInnerRimIdle,
          ]}
        />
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
          <PaperSticker borderPx={2.2} showShadow>
            <FighterAvatar
              character={name}
              size={avatarSize}
              mood={selected ? 'anticipation' : 'idle'}
              reaction={selected && reactionSeq > 0 ? { type: 'joy', id: reactionSeq } : null}
              animate={selected}
            />
          </PaperSticker>
        </SpireLightweightBreath>
        <Text
          style={[st.tileName, compact && st.tileNameCompact, selected && st.tileNameSel]}
          numberOfLines={1}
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
  const fighterDef = getFighter(fighter);
  const w1 = getArmoryWeapon(kit.starterWeapon, { [kit.starterWeapon]: { level: 2, tuning: {} } });

  return (
    <View style={st.dossierHost} testID={testID}>
      {/* Diagonal translucent washi tape pinning both top corners onto the walnut craft board */}
      <WashiTape
        variant="cream"
        angle={-36}
        width={48}
        height={15}
        opacity={0.9}
        style={st.tapeTopLeft}
      />
      <WashiTape
        variant="cream"
        angle={36}
        width={48}
        height={15}
        opacity={0.9}
        style={st.tapeTopRight}
      />

      <PaperSurface
        tone="cream"
        elevation="md"
        radius={14}
        borderWidth={1.5}
        borderColor="#D6C4A4"
        style={st.kitCard}
        contentStyle={st.kitCardContent}
      >
        <SpireCrossfadeSwap swapKey={fighter} fast minOpacity={0.22}>
          <View style={st.kitInner}>
            <View style={st.kitTop}>
              <Text style={st.kitTitle} numberOfLines={1}>{fighter}</Text>
              <View style={st.kitStats}>
                <View style={st.statItem} accessibilityLabel={`${kit.maxHearts} Max Hearts`}>
                  <Heart size={13} />
                  <Text style={st.kitStatText}>{kit.maxHearts} HP</Text>
                </View>
                <Text style={st.statDot}>·</Text>
                <View style={st.statItem} accessibilityLabel={`${kit.startingCoins} Starting Coins`}>
                  <Icon name="lorc/crown-coin" size={13} color={TONE.coinBright} noShadow />
                  <Text style={st.kitStatText}>{kit.startingCoins}¢</Text>
                </View>
                <Text style={st.statDot}>·</Text>
                <View style={st.statItem} accessibilityLabel={`${kit.startingHints} Starting Hints`}>
                  <Icon name="lorc/light-bulb" size={13} color="#C26A18" noShadow />
                  <Text style={st.kitStatText}>{kit.startingHints} Hints</Text>
                </View>
                <Text style={st.statDot}>·</Text>
                <View style={st.statItem} accessibilityLabel={`${kit.startingGraces} Starting Graces`}>
                  <Icon name="lorc/clover" size={13} color={COLORS.tealSurface} noShadow />
                  <Text style={st.kitStatText}>{kit.startingGraces} Graces</Text>
                </View>
              </View>
            </View>

            {/* Dashed-stitched passive callout boxes */}
            <View style={st.passivesStack}>
              {fighterDef.passives.map(pid => {
                const passive = getPassive(pid);
                return (
                  <View key={pid} style={st.passiveCard}>
                    <View style={st.passiveIconWrap}>
                      <Icon name={passive.icon} size={15} color={PAPER.walnut} noShadow />
                    </View>
                    <View style={st.passiveCopy}>
                      <Text style={st.passiveName}>{passive.name}</Text>
                      <Text style={st.passiveText}>{passive.text}</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Starter Weapon section with notched cream ribbon */}
            <View style={st.starterSection}>
              <PaperRibbon
                label="STARTER WEAPON (LEVEL 2)"
                tone="cream"
                notches="right"
                stitched
                size="xs"
                style={st.starterRibbon}
                textStyle={st.starterRibbonText}
              />
              {w1 ? (
                <View key={w1.id} style={st.starterStrip}>
                  <PaperSticker borderPx={2} showShadow>
                    <WeaponAvatar weapon={w1} size={32} />
                  </PaperSticker>
                  <View style={st.starterCopy}>
                    <Text style={st.starterName} numberOfLines={1}>{w1.name}</Text>
                    <Text style={st.starterDesc} numberOfLines={2}>{w1.shortDescription}</Text>
                  </View>
                </View>
              ) : null}
            </View>

            {showSummitBonus && (
              <View style={st.summitBonusWrap}>
                <TornBanner
                  testID="spire-setup-evo-bonus"
                  tone="lavender"
                  tape="cream"
                  tapePosition="sides"
                  icon="lorc/crystal-shine"
                  text="Elites unlock Weapon Evolutions (1 of 3) · Evolutions last +2s longer"
                  contentStyle={st.summitBonusContent}
                  textStyle={st.summitBonusText}
                />
              </View>
            )}
          </View>
        </SpireCrossfadeSwap>
      </PaperSurface>
    </View>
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

/** Unified 15-fighter compact 2-row horizontal rail + live Starter Kit & Stats preview card. */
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
  // and the full climber roster stays compact and browsable.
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
      <PaperSurface
        tone="walnut"
        stitched
        radius={14}
        elevation="sm"
        borderColor={PAPER.walnutBorder}
        contentStyle={st.darkFrameContent}
      >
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
      </PaperSurface>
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
  plainWrap: { gap: 10 },
  darkFrameContent: {
    padding: 12,
    gap: 10,
  },
  titleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  darkTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: PAPER.goldLight,
  },
  section: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.3,
    color: PAPER.goldLight,
  },
  swipeHint: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: PAPER.cream,
    opacity: 0.85,
    fontVariant: ['tabular-nums'],
  },
  railScroll: { width: '100%' },
  railContent: { flexDirection: 'row', gap: 8, paddingVertical: 3, paddingRight: 4 },
  railContentCompact: { gap: 6 },
  railCol: { gap: 8 },
  railColCompact: { gap: 6 },
  tileSlot: { width: 108 },
  tileSlotCompact: { width: 102 },
  tileBtn: {
    position: 'relative',
    width: '100%',
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 3,
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 6,
    ...PAPER_SHADOW.sm,
  },
  tileBtnCompact: {
    borderRadius: 10,
    height: 70,
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 5,
  },
  tileBtnIdle: {
    backgroundColor: '#EFE4CE',
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#C5AF8E',
    borderBottomColor: '#9E825D',
  },
  tileBtnSel: {
    backgroundColor: '#FFF3C4',
    borderColor: PAPER.gold,
    borderBottomColor: PAPER.goldEdge,
    borderWidth: 2.5,
    borderBottomWidth: 4.5,
    ...PAPER_SHADOW.md,
  },
  tileInnerRim: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderRadius: 8,
    borderWidth: 1.1,
    borderStyle: 'dashed',
  },
  tileInnerRimIdle: {
    borderColor: 'rgba(138, 108, 72, 0.34)',
  },
  tileInnerRimSel: {
    borderColor: 'rgba(176, 122, 18, 0.62)',
  },
  tileName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    lineHeight: 13.5,
    letterSpacing: -0.1,
    color: PAPER.ink,
    textAlign: 'center',
    width: '100%',
  },
  tileNameCompact: { fontSize: 11, lineHeight: 13 },
  tileNameSel: { color: PAPER.ink, fontWeight: '900' },
  winPill: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: PAPER.walnut,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    zIndex: 4,
  },
  winPillSel: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
  },
  winBadge: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.goldLight,
    fontVariant: ['tabular-nums'],
  },
  winBadgeSel: { color: PAPER.ink },
  dossierHost: {
    position: 'relative',
    marginTop: 6,
    overflow: 'visible',
  },
  tapeTopLeft: {
    position: 'absolute',
    top: -6,
    left: -8,
    zIndex: 16,
  },
  tapeTopRight: {
    position: 'absolute',
    top: -6,
    right: -8,
    zIndex: 16,
  },
  kitCard: {
    borderBottomWidth: 3.5,
    borderBottomColor: '#B89F7A',
  },
  kitCardContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  kitInner: { gap: 9 },
  kitTop: { gap: 4 },
  kitTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 20,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.2,
  },
  kitStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
  },
  statDot: { fontSize: 12, fontWeight: '900', color: '#BCA88C' },
  kitStatText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  passivesStack: {
    gap: 7,
  },
  passiveCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    backgroundColor: '#F5ECDC',
    borderRadius: 10,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#C5B091',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  passiveIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: '#EAE0CA',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  passiveCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1.5,
  },
  passiveName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
  },
  passiveText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
    lineHeight: 16,
  },
  starterSection: {
    gap: 5,
    marginTop: 2,
  },
  starterRibbon: {
    alignSelf: 'flex-start',
  },
  starterRibbonText: {
    fontSize: 10.5,
    letterSpacing: 0.9,
    color: PAPER.ink,
  },
  starterStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EFE3CE',
    borderRadius: 10,
    borderWidth: 1.25,
    borderColor: '#D5C09F',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  starterCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  starterName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  starterDesc: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
    lineHeight: 15.5,
  },
  summitBonusWrap: {
    paddingHorizontal: 6,
    marginTop: 2,
  },
  summitBonusContent: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    gap: 7,
  },
  summitBonusText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: '#3F2768',
    lineHeight: 15,
  },
});

export default SpireFighterPicker;
