/**
 * Prism Deck — Classic 3-Blind Ante Selector (Small, Big, Boss).
 *
 * Clean single-row header, ultra-slim empty Charm bar, zero duplicated Blind titles,
 * and flattened Blind cards so Small, Big, and Boss Blinds scan at a glance.
 */
import React, { useContext, useState } from 'react';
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
  PaperRibbon,
  PaperTextureLayer,
  StitchedButton,
  TornBanner,
  WashiTape,
  type PaperRibbonTone,
} from '@/components/papercraft';
import { PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  BOSS_BLIND_BY_ID,
  DAILY_MUTATOR_BY_ID,
  SKIP_TAG_BY_ID,
  VICTORY_ANTE,
} from '@/prism';
import type { BlindOffer, PrismRun } from '@/prism';
import PrismDeckModal from './PrismDeckModal';
import PrismJokerBelt from './PrismJokerBelt';
import { PRISM_THEME, formatScore, playPrismSfx } from './prismTheme';

export interface PrismBlindSelectProps {
  run: PrismRun;
  onPlayBlind: () => void;
  onSkipBlind: () => void;
  onReorderCharm: (fromIndex: number, toIndex: number) => void;
  onSellCharm: (index: number) => void;
  onOpenPause: () => void;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const PrismBlindSelect: React.FC<PrismBlindSelectProps> = ({
  run,
  onPlayBlind,
  onSkipBlind,
  onReorderCharm,
  onSellCharm,
  onOpenPause,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width } = useWindowDimensions();
  const isWide = width >= 820;

  const [deckModalOpen, setDeckModalOpen] = useState(false);
  const [deckTab, setDeckTab] = useState<'deck' | 'hands'>('deck');

  const mutator = run.dailyMutatorId ? DAILY_MUTATOR_BY_ID[run.dailyMutatorId] : null;

  const pendingBadges: string[] = [];
  if (run.pendingTags.investmentCount > 0) {
    pendingBadges.push(`Investment: +$${run.pendingTags.investmentCount * 15} after Boss`);
  }
  if (run.pendingTags.freeRareCharmNextShop) {
    pendingBadges.push('Next Shop: Free Rare Charm');
  }
  if (run.pendingTags.couponHalfOffNextShop) {
    pendingBadges.push('Next Shop: 50% OFF');
  }
  if (run.pendingTags.bonusHandsNextBlind > 0) {
    pendingBadges.push(`Next Blind: +${run.pendingTags.bonusHandsNextBlind} Hands`);
  }

  const openViewer = (tab: 'deck' | 'hands') => {
    playPrismSfx('click');
    setDeckTab(tab);
    setDeckModalOpen(true);
  };

  const webPointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as never) : undefined;

  const renderBlindCard = (offer: BlindOffer, idx: number) => {
    const isCurrent = idx === run.blindIndex && offer.status === 'upcoming';
    const isCleared = offer.status === 'cleared';
    const isSkipped = offer.status === 'skipped';
    const isLocked = idx > run.blindIndex && offer.status === 'upcoming';
    const isBoss = offer.kind === 'boss';
    const bossDef = offer.bossId ? BOSS_BLIND_BY_ID[offer.bossId] : null;
    const tagDef = offer.skipTagId ? SKIP_TAG_BY_ID[offer.skipTagId] : null;

    const cardIcon = isBoss
      ? bossDef?.icon ?? 'lorc/dragon-head'
      : offer.kind === 'big'
        ? 'lorc/crown-coin'
        : 'delapouite/token';
    const accent = isBoss
      ? bossDef?.accentColor ?? PRISM_THEME.multRed
      : offer.kind === 'big'
        ? PRISM_THEME.gold
        : PRISM_THEME.chipsBlue;

    const statusRibbon: { text: string; tone: PaperRibbonTone } = isCurrent
      ? { text: 'UP NEXT', tone: 'gold' }
      : isCleared
        ? { text: 'CLEARED ✓', tone: 'sage' }
        : isSkipped
          ? { text: 'SKIPPED', tone: 'cream' }
          : { text: isBoss ? 'BOSS' : 'UPCOMING', tone: isBoss ? 'crimson' : 'navy' };

    return (
      <View
        key={`${offer.kind}-${idx}`}
        style={[styles.blindCardOuter, isWide && styles.blindCardWide]}
      >
        {isCurrent && (
          <WashiTape
            variant={isBoss ? 'lavender' : 'gold'}
            angle={-3}
            width={62}
            height={14}
            style={styles.blindTapeTop}
          />
        )}
        <View
          testID={`prism-blind-card-${offer.kind}`}
          style={[
            styles.blindCard,
            isCurrent && styles.blindCardActive,
            (isCleared || isSkipped) && styles.blindCardDone,
            isLocked && styles.blindCardLocked,
            isBoss && isCurrent && { borderColor: accent },
          ]}
        >
          <PaperTextureLayer tone="felt" opacity={0.42} />
          <View style={styles.cardTopRim} pointerEvents="none" />
          <View
            style={[
              styles.cardStitchInner,
              isCurrent && styles.cardStitchGold,
            ]}
            pointerEvents="none"
          />

          {/* Single Crisp Header Row: Icon + Title + Status Ribbon + Target Score inline */}
          <View style={styles.blindHeaderRow}>
            <View style={styles.blindIconTile}>
              <Icon name={cardIcon} size={22} color={accent} noShadow />
            </View>

            <View style={styles.blindTitleBlock}>
              <View style={styles.blindTitleLine}>
                <Text style={styles.blindName} numberOfLines={1}>
                  {offer.name}
                </Text>
                <PaperRibbon
                  tone={statusRibbon.tone}
                  size="xs"
                  notches="right"
                  stitched={isCurrent}
                  label={statusRibbon.text}
                  textStyle={styles.statusRibbonText}
                />
              </View>
              <Text style={styles.blindRewardText}>
                <Text style={styles.goldText}>+${offer.rewardGold}</Text>
                {isCurrent ? ' + Hands & Interest' : ' reward'}
              </Text>
            </View>

            <View style={styles.scoreCol}>
              <Text style={styles.scoreCaption}>TARGET</Text>
              <Text style={[styles.scoreVal, isBoss && styles.scoreValBoss]}>
                {formatScore(offer.targetScore)}
              </Text>
            </View>
          </View>

          {/* Boss Rule (crimson construction-paper warning strip) */}
          {isBoss && bossDef && (
            <View style={styles.bossRuleStrip}>
              <Icon name="lorc/laser-warning" size={14} color={bossDef.accentColor} noShadow />
              <Text style={styles.bossRuleText}>
                <Text style={styles.bossRuleShort}>{bossDef.shortRule}</Text>
                {' — '}
                {bossDef.description}
              </Text>
            </View>
          )}

          {/* Active Blind Actions */}
          {isCurrent ? (
            <View style={styles.blindBtnStack}>
              <StitchedButton
                testID="prism-play-blind"
                variant="gold"
                size="md"
                fullWidth
                staples
                label={`Play ${offer.kind === 'boss' ? 'Boss Blind' : offer.name}`}
                onPress={() => {
                  playPrismSfx('play');
                  onPlayBlind();
                }}
              />

              {!isBoss && tagDef && (
                <StitchedButton
                  testID="prism-skip-blind"
                  accessibilityLabel={`Skip for ${tagDef.name}`}
                  variant="dark"
                  size="md"
                  fullWidth
                  onPress={() => {
                    playPrismSfx('reroll');
                    onSkipBlind();
                  }}
                >
                  <View style={styles.skipBtnInner}>
                    <View style={styles.skipBtnTopLine}>
                      <Icon name={tagDef.icon} size={15} color={tagDef.accentColor} noShadow />
                      <Text style={styles.skipBlindText}>Skip for {tagDef.name}</Text>
                    </View>
                    <Text style={styles.skipBlindSub}>
                      {tagDef.description} · Skips Gold &amp; Shop
                    </Text>
                  </View>
                </StitchedButton>
              )}
            </View>
          ) : !isBoss && tagDef ? (
            /* Upcoming / Done Small or Big Blind: clean wrapping Skip Tag preview */
            <View style={styles.upcomingTagRow}>
              <View style={styles.upcomingTagIcon}>
                <Icon name={tagDef.icon} size={14} color={tagDef.accentColor} noShadow />
              </View>
              <Text style={styles.upcomingTagText}>
                <Text style={styles.upcomingTagName}>{tagDef.name}: </Text>
                {tagDef.description}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingBottom: Math.max(12, insets.bottom),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <PaperTextureLayer tone="felt" opacity={0.85} />
      <View style={styles.tableTrimStitch} pointerEvents="none" />

      {/* Single-Row Top Header: Ante · $Gold on left; compact Deck, Hands, Gear on right */}
      <View style={styles.headerBar}>
        <View style={styles.headerLeft}>
          <Icon
            name={run.isEndless ? 'various-artists/infinity' : 'delapouite/prism'}
            size={15}
            color={run.isEndless ? PRISM_THEME.xMultPurple : PRISM_THEME.gold}
            noShadow
          />
          <Text style={styles.anteText} numberOfLines={1}>
            {run.isEndless ? `Endless ${run.ante}` : `Ante ${run.ante}/${VICTORY_ANTE}`}
          </Text>
          <Text style={styles.headerDot}>·</Text>
          <Text style={styles.moneyText}>${run.gold}</Text>
        </View>

        <View style={styles.headerRight}>
          <Pressable
            testID="prism-blind-deck-btn"
            accessibilityRole="button"
            accessibilityLabel={`Open Deck viewer, ${run.deck.length} cards`}
            hitSlop={4}
            onPress={() => openViewer('deck')}
            style={({ pressed }) => [styles.hudChip, pressed && styles.pressed, webPointer]}
          >
            <Icon name="delapouite/stack" size={14} color={PRISM_THEME.textPrimary} noShadow />
            <Text style={styles.hudChipText}>Deck</Text>
          </Pressable>

          <Pressable
            testID="prism-blind-hands-btn"
            accessibilityRole="button"
            accessibilityLabel="Open Pattern Hands reference"
            hitSlop={4}
            onPress={() => openViewer('hands')}
            style={({ pressed }) => [styles.hudChip, pressed && styles.pressed, webPointer]}
          >
            <Icon name="lorc/poker-hand" size={14} color={PRISM_THEME.gold} noShadow />
            <Text style={styles.hudChipText}>Hands</Text>
          </Pressable>

          <Pressable
            testID="prism-blind-pause"
            accessibilityRole="button"
            accessibilityLabel="Pause Menu"
            hitSlop={6}
            onPress={() => {
              playPrismSfx('click');
              onOpenPause();
            }}
            style={({ pressed }) => [styles.iconOnlyBtn, pressed && styles.pressed, webPointer]}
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
          {/* Daily Mutator Torn-Paper Banner (only on Daily runs) */}
          {mutator && (
            <TornBanner
              tone="gold"
              tape="stripe"
              icon={mutator.icon}
              text={`${mutator.name}: ${mutator.description}`}
            />
          )}

          {/* Ultra-Slim Empty Charm Dots OR Owned Reorderable Charm Belt */}
          <PrismJokerBelt
            run={run}
            canReorder
            canSell
            onReorder={onReorderCharm}
            onSell={onSellCharm}
            compact
          />

          {/* Toast & Active Pending Tag Effects */}
          {run.lastToast && (
            <View style={styles.toastBar}>
              <Icon name="delapouite/sparkles" size={14} color={PRISM_THEME.gold} noShadow />
              <Text style={styles.toastText}>{run.lastToast}</Text>
            </View>
          )}

          {pendingBadges.length > 0 && (
            <View style={styles.pendingRow}>
              {pendingBadges.map(badge => (
                <View key={badge} style={styles.pendingChip}>
                  <Text style={styles.pendingChipText}>{badge}</Text>
                </View>
              ))}
            </View>
          )}

          {/* 3-Blind Stack / Wide Row */}
          <View style={[styles.blindsWrap, isWide && styles.blindsWrapWide]}>
            {run.anteBlinds.map((offer, idx) => renderBlindCard(offer, idx))}
          </View>
        </View>
      </ScrollView>

      <PrismDeckModal
        visible={deckModalOpen}
        run={run}
        initialTab={deckTab}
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
    flexWrap: 'nowrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 50,
    backgroundColor: 'rgba(11, 32, 28, 0.78)',
    borderBottomWidth: 1.5,
    borderBottomColor: PRISM_THEME.stitchFelt,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  anteText: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  headerDot: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.textMuted,
  },
  moneyText: {
    fontSize: 15,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  hudChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 9,
    borderRadius: 8,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 2.5,
    borderBottomColor: PRISM_THEME.feltDeep,
  },
  hudChipText: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  iconOnlyBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    alignItems: 'center',
  },
  innerWrap: {
    width: '100%',
    maxWidth: 1020,
    gap: 10,
  },
  toastBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltElevated,
    borderWidth: 1.25,
    borderColor: PRISM_THEME.goldDark,
  },
  toastText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  pendingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pendingChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: 'rgba(76, 195, 247, 0.16)',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(76, 195, 247, 0.45)',
  },
  pendingChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.chipsBlue,
  },
  blindsWrap: {
    gap: 14,
  },
  blindsWrapWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  blindCardOuter: {
    position: 'relative',
  },
  blindTapeTop: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    zIndex: 12,
  },
  blindCard: {
    position: 'relative',
    flex: 1,
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 4,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 14,
    gap: 12,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  blindCardWide: {
    flex: 1,
  },
  blindCardActive: {
    borderWidth: 2,
    borderColor: PRISM_THEME.gold,
    borderBottomColor: PRISM_THEME.goldEdge,
    backgroundColor: PRISM_THEME.feltElevated,
  },
  blindCardDone: {
    opacity: 0.56,
  },
  blindCardLocked: {
    opacity: 0.8,
  },
  cardTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.dark,
    zIndex: 5,
  },
  cardStitchInner: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 11,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  cardStitchGold: {
    borderColor: PRISM_THEME.stitchGold,
  },
  blindHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 2,
  },
  blindIconTile: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blindTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  blindTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  blindName: {
    fontSize: 16,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  statusRibbonText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  blindRewardText: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
  },
  goldText: {
    color: PRISM_THEME.gold,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  scoreCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  scoreCaption: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: PRISM_THEME.textMuted,
  },
  scoreVal: {
    fontSize: 22,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  scoreValBoss: {
    color: PRISM_THEME.multRed,
  },
  bossRuleStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(201, 59, 54, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(244, 80, 107, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    zIndex: 2,
  },
  bossRuleText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: PRISM_THEME.textMuted,
  },
  bossRuleShort: {
    fontWeight: '900',
    color: '#FFE4E6',
  },
  blindBtnStack: {
    marginTop: 'auto',
    gap: 8,
    zIndex: 2,
  },
  skipBtnInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    width: '100%',
  },
  skipBtnTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  skipBlindText: {
    fontSize: 13,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.gold,
  },
  skipBlindSub: {
    fontSize: 11,
    color: PRISM_THEME.textMuted,
    textAlign: 'center',
    lineHeight: 15,
  },
  upcomingTagRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: PRISM_THEME.stitchFelt,
    zIndex: 2,
  },
  upcomingTagIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  upcomingTagText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
    color: PRISM_THEME.textMuted,
  },
  upcomingTagName: {
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});

export default PrismBlindSelect;
