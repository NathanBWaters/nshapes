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
  CraftIcon,
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  PaperTextureLayer,
  TornBanner,
  WashiTape,
  type CraftIconName,
} from '@/components/papercraft';
import { WeaponAvatar } from '@/components/weapons';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import type { PassiveId } from '@/adventure/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { FIGHTERS, getFighter } from '@/adventure/data/fighters';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getPassive } from '@/adventure/data/passives';
import { STARTER_KITS } from '../data/encounters';
import {
  SPIRE_MOTION_INSTANT,
  SpireCrossfadeSwap,
  SpireLightweightBreath,
  SpireTactilePressable,
} from './SpireMotion';

/** Maps every fighter passive to a cel-shaded papercraft CraftIcon (zero monochrome cat/fist silhouettes). */
const PASSIVE_CRAFT_ICON: Readonly<Partial<Record<PassiveId, CraftIconName>>> = {
  nine_lives: 'paw',
  scrappy: 'fist',
  combo: 'flame',
  hot_streak: 'flame',
  grudge: 'fist',
  thick_hide: 'shield',
  patience: 'stopwatch',
  deep_freeze: 'sparkles',
  zoomies: 'paw',
  fetch: 'paw',
  big_scoop: 'sparkles',
  tidal_counter: 'shield',
  living_monument: 'shield',
  crucible_blaze: 'flame',
  chromatic_ladder: 'sparkles',
  counterfeit_stamp: 'tag',
  three_shell_finale: 'jester',
  voltaic_storm: 'sparkles',
  coiled_ambush: 'stopwatch',
  four_four_pocket: 'music-note',
  third_card_crown: 'crown',
};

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

  const avatarSize = compact ? 37 : 48;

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
        <PaperTextureLayer
          tone="cream"
          opacity={selected ? 0.34 : 0.56}
          blendMode={selected ? 'multiply' : 'normal'}
          borderRadius={9}
        />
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
            <CraftIcon name="star" size={10} />
            <Text style={[st.winBadge, selected && st.winBadgeSel]}>{wins}</Text>
          </View>
        )}
        <SpireLightweightBreath keySeed={`${testID}-${name}`} size={avatarSize} active={!selected}>
          <PaperSticker borderPx={1.8} showShadow>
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
      {/* Translucent angled beige masking tape pinning top-left & top-right notebook corners */}
      <WashiTape
        variant="cream"
        angle={-38}
        width={48}
        height={15}
        opacity={0.78}
        style={st.tapeTopLeft}
      />
      <WashiTape
        variant="cream"
        angle={38}
        width={48}
        height={15}
        opacity={0.78}
        style={st.tapeTopRight}
      />

      <PaperSurface
        tone="cream"
        tornBottom
        elevation="md"
        radius={5}
        borderWidth={1.25}
        borderColor="#D4BE9A"
        style={st.kitCard}
        contentStyle={st.kitCardContent}
      >
        <SpireCrossfadeSwap swapKey={fighter} fast minOpacity={0.22}>
          <View style={st.kitInner}>
            <View style={st.kitTop}>
              <Text style={st.kitTitle} numberOfLines={1}>{fighter}</Text>
              <View style={st.kitStats}>
                <View style={st.statItem} accessibilityLabel={`${kit.maxHearts} Max Hearts`}>
                  <CraftIcon name="heart" size={15} />
                  <Text style={st.kitStatText}>{kit.maxHearts} HP</Text>
                </View>
                <Text style={st.statDot}>·</Text>
                <View style={st.statItem} accessibilityLabel={`${kit.startingCoins} Starting Coins`}>
                  <CraftIcon name="coin" size={15} />
                  <Text style={st.kitStatText}>{kit.startingCoins}¢</Text>
                </View>
                <Text style={st.statDot}>·</Text>
                <View style={st.statItem} accessibilityLabel={`${kit.startingHints} Starting Hints`}>
                  <CraftIcon name="lightbulb" size={15} />
                  <Text style={st.kitStatText}>{kit.startingHints} Hints</Text>
                </View>
                <Text style={st.statDot}>·</Text>
                <View style={st.statItem} accessibilityLabel={`${kit.startingGraces} Starting Graces`}>
                  <CraftIcon name="butterfly" size={16} />
                  <Text style={st.kitStatText}>{kit.startingGraces} Graces</Text>
                </View>
              </View>
            </View>

            {/* Dashed-stitched warm cream passive callout boxes with cel-shaded CraftIcons */}
            <View style={st.passivesStack}>
              {fighterDef.passives.map(pid => {
                const passive = getPassive(pid);
                const craftPassiveIcon = PASSIVE_CRAFT_ICON[pid];
                return (
                  <View key={pid} style={st.passiveCard}>
                    <PaperTextureLayer tone="cream" opacity={0.36} blendMode="multiply" borderRadius={7} />
                    <View style={st.passiveHeadRow}>
                      {craftPassiveIcon ? (
                        <CraftIcon name={craftPassiveIcon} size={16} />
                      ) : (
                        <Icon name={passive.icon} size={14} color={PAPER.walnut} noShadow />
                      )}
                      <Text style={st.passiveName}>{passive.name}</Text>
                    </View>
                    <Text style={st.passiveText}>{passive.text}</Text>
                  </View>
                );
              })}
            </View>

            {/* Integrated STARTER WEAPON well: flush top cream ribbon tab overlapping warm kraft tray */}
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
                  <PaperTextureLayer tone="kraft" opacity={0.32} blendMode="multiply" borderRadius={6} />
                  <View pointerEvents="none" style={st.starterStripStitch} />
                  <WeaponAvatar weapon={w1} size={42} />
                  <View style={st.starterCopy}>
                    <Text style={st.starterName} numberOfLines={1}>{w1.name}</Text>
                    <Text style={st.starterDesc} numberOfLines={2}>{w1.shortDescription}</Text>
                  </View>
                </View>
              ) : null}
            </View>

            {showSummitBonus && (
              <View style={st.summitBonusWrap}>
                {/* Translucent outer-corner masking tape strips pinning the lavender evolution note */}
                <WashiTape
                  variant="cream"
                  angle={-40}
                  width={30}
                  height={11}
                  opacity={0.72}
                  style={st.bonusTapeTL}
                />
                <WashiTape
                  variant="cream"
                  angle={-40}
                  width={30}
                  height={11}
                  opacity={0.72}
                  style={st.bonusTapeBR}
                />
                <TornBanner
                  testID="spire-setup-evo-bonus"
                  tone="lavender"
                  tape={false}
                  contentStyle={st.summitBonusContent}
                >
                  <View style={st.summitBonusStitchBox}>
                    <View style={st.summitBonusRow}>
                      <CraftIcon name="sparkles" size={12} />
                      <Text
                        style={st.summitBonusText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        Elites unlock Weapon Evolutions (1 of 3) · Evolutions last +2s longer
                      </Text>
                    </View>
                  </View>
                </TornBanner>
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
  railContent: { flexDirection: 'row', gap: 7, paddingVertical: 2, paddingRight: 4 },
  railContentCompact: { gap: 6 },
  railCol: { gap: 7 },
  railColCompact: { gap: 6 },
  tileSlot: { width: 112 },
  tileSlotCompact: { width: 100 },
  tileBtn: {
    position: 'relative',
    width: '100%',
    height: 84,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 6,
    ...PAPER_SHADOW.sm,
  },
  tileBtnCompact: {
    borderRadius: 10,
    height: 72,
    gap: 2,
    paddingVertical: 4,
    paddingHorizontal: 5,
  },
  tileBtnIdle: {
    backgroundColor: '#EFE6D5',
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: '#C4AB86',
    borderBottomColor: '#987B54',
  },
  tileBtnSel: {
    backgroundColor: '#FDE89D',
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
    borderRadius: 7.5,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  tileInnerRimIdle: {
    borderColor: '#BCA381',
  },
  tileInnerRimSel: {
    borderColor: '#C48A18',
  },
  tileName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 13,
    letterSpacing: -0.15,
    color: PAPER.ink,
    textAlign: 'center',
    paddingHorizontal: 2,
    width: '100%',
  },
  tileNameCompact: { fontSize: 11, lineHeight: 13 },
  tileNameSel: { color: PAPER.ink, fontWeight: '900' },
  winPill: {
    position: 'absolute',
    top: 4,
    right: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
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
    marginTop: 7,
    overflow: 'visible',
  },
  tapeTopLeft: {
    position: 'absolute',
    top: -4,
    left: -10,
    zIndex: 16,
  },
  tapeTopRight: {
    position: 'absolute',
    top: -4,
    right: -10,
    zIndex: 16,
  },
  kitCard: {},
  kitCardContent: {
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 9,
  },
  kitInner: { gap: 7 },
  kitTop: { gap: 4 },
  kitTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 21,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.15,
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
    gap: 6,
  },
  passiveCard: {
    position: 'relative',
    gap: 1.5,
    backgroundColor: '#F2E7D3',
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#BDA380',
    paddingVertical: 6.5,
    paddingHorizontal: 9.5,
    overflow: 'hidden',
  },
  passiveHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  passiveName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12.6,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  passiveText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: -0.1,
    color: PAPER.inkMuted,
    lineHeight: 14.5,
    paddingLeft: 22,
  },
  starterSection: {
    marginTop: 2,
  },
  starterRibbon: {
    alignSelf: 'flex-start',
    marginBottom: -11,
    marginLeft: -13,
    zIndex: 6,
  },
  starterRibbonText: {
    fontSize: 10.2,
    letterSpacing: 0.75,
    color: PAPER.ink,
  },
  starterStrip: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: PAPER.kraftTray,
    borderRadius: 7,
    borderTopLeftRadius: 2,
    borderWidth: 1.25,
    borderColor: '#CCAFA0',
    borderTopColor: '#C9B18C',
    borderBottomColor: '#BFA47D',
    paddingTop: 15,
    paddingBottom: 8,
    paddingHorizontal: 11,
    overflow: 'hidden',
  },
  starterStripStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(158, 127, 86, 0.36)',
  },
  starterCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1.5,
  },
  starterName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: PAPER.ink,
  },
  starterDesc: {
    fontFamily: BODY_FONT,
    fontSize: 11.8,
    fontWeight: '600',
    color: PAPER.inkMuted,
    lineHeight: 15.5,
  },
  summitBonusWrap: {
    position: 'relative',
    marginTop: 2,
    marginHorizontal: -6,
    overflow: 'visible',
  },
  bonusTapeTL: {
    position: 'absolute',
    top: 0,
    left: -10,
    zIndex: 10,
  },
  bonusTapeBR: {
    position: 'absolute',
    bottom: 0,
    right: -10,
    zIndex: 10,
  },
  summitBonusContent: {
    paddingVertical: 1.5,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  summitBonusStitchBox: {
    width: '100%',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#A98FD2',
    paddingVertical: 3.5,
    paddingHorizontal: 3,
  },
  summitBonusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
    width: '100%',
  },
  summitBonusText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 8.95,
    fontWeight: '700',
    letterSpacing: -0.34,
    color: '#392263',
    lineHeight: 13,
    textAlign: 'center',
  },
});

export default SpireFighterPicker;
