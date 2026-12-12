/**
 * Shared Post-Battle UI Chrome reused across Adventure Mode (`LevelResults`)
 * AND Starfall Summit (`SpireRewardScreen`, `SpireEndScreen`).
 *
 * Centralizes the screen shell, dark-onyx ceremonial hero stage, sunburst,
 * fighter-vs-foe matchup strip, translucent score strip, social action pills,
 * outcome checklist, stat tiles, and sticky bottom footer so styling changes
 * apply identically across both modes.
 */
import React, { useContext, useMemo, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Svg, Circle, Path, G } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { AnimatedInkCheck } from '@/components/InkStrokeDraw';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import {
  CraftIcon,
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  PaperTextureLayer,
  PaperTitle,
  type CraftIconName,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import {
  NB3_BATTLE_UI_ASSETS,
  NB3_BATTLE_UI_SLICES,
} from '@/components/papercraft/nb3BattleUiAssets';
import { band, sfx } from '@/audio';
import { useCharacterLoadout } from '@/context/WardrobeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getEmoteById } from '@/rig/emotes';
import type { WardrobeLoadout } from '@/rig/types';
import type { CharacterName } from '@/types';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { MS } from '@/utils/motion';
import {
  HeroSpotlightHop,
  ResultsCard,
  ScoreTilePop,
  TickAt,
  VictorySeal,
  VictorySunburst,
} from './ResultsMotion';
import { INK } from './ui';

/** Built-in Mashimaro emotes suitable for a victorious Hero Spotlight celebration. */
export const CELEBRATORY_EMOTE_IDS: ReadonlySet<string> = new Set([
  'victory_boogie',
  'happy_zoomies_spin',
  'hero_bow',
  'muscle_flex',
  'cool_shades_flex',
  'bouncy_vibe',
]);

/**
 * Picks the victorious fighter's celebration emote:
 * honors `favoriteEmoteId` when celebratory, else scales by star rank
 * (`victory_boogie` on 3★, `bouncy_vibe` on 2★, `hero_bow` on 1★).
 */
export function resolveVictoryEmoteId(
  favoriteEmoteId: string | null | undefined,
  stars: number
): string {
  if (favoriteEmoteId && CELEBRATORY_EMOTE_IDS.has(favoriteEmoteId)) {
    return favoriteEmoteId;
  }
  if (stars >= 3) return 'victory_boogie';
  if (stars === 2) return 'bouncy_vibe';
  return 'hero_bow';
}

/** Tactile papercraft golden laurel wreath + spotlight halo ring behind the Hero Medallion. */
const GoldenLaurelHalo: React.FC<{ perfect: boolean }> = ({ perfect }) => (
  <Svg
    width={148}
    height={132}
    viewBox="0 0 148 132"
    style={st.laurelSvg}
    pointerEvents="none"
  >
    {/* Subtle luminous outer stitched halo ring */}
    <Circle
      cx={74}
      cy={66}
      r={64}
      fill="none"
      stroke={perfect ? PAPER.goldLight : PAPER.gold}
      strokeWidth={perfect ? 2.5 : 1.8}
      strokeDasharray="6 5"
      opacity={perfect ? 0.78 : 0.48}
    />
    {/* Left golden laurel sprig */}
    <G fill={PAPER.gold} stroke={PAPER.ink} strokeWidth={1.7} strokeLinejoin="round">
      <Path d="M16 92 C7 82, 8 68, 17 72 C22 75, 22 86, 16 92 Z" />
      <Path d="M10 74 C3 62, 7 48, 16 54 C21 58, 18 69, 10 74 Z" fill={PAPER.goldLight} />
      <Path d="M12 54 C8 40, 15 28, 23 36 C26 40, 21 51, 12 54 Z" />
      <Path d="M22 36 C21 23, 30 15, 36 24 C38 29, 31 37, 22 36 Z" fill={PAPER.goldLight} />
    </G>
    {/* Right golden laurel sprig (mirrored) */}
    <G fill={PAPER.gold} stroke={PAPER.ink} strokeWidth={1.7} strokeLinejoin="round">
      <Path d="M132 92 C141 82, 140 68, 131 72 C126 75, 126 86, 132 92 Z" />
      <Path d="M138 74 C145 62, 141 48, 132 54 C127 58, 130 69, 138 74 Z" fill={PAPER.goldLight} />
      <Path d="M136 54 C140 40, 133 28, 125 36 C122 40, 127 51, 136 54 Z" />
      <Path d="M126 36 C127 23, 118 15, 112 24 C110 29, 117 37, 126 36 Z" fill={PAPER.goldLight} />
    </G>
  </Svg>
);

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

export const BATTLE_RESULTS_BODY_STYLE: ViewStyle = {
  paddingHorizontal: 12,
  paddingVertical: 10,
  gap: 8,
  alignItems: 'stretch',
};

export interface BattleResultsShellProps {
  backgroundColor: string;
  cardMaxWidth?: number;
  applyTopInset?: boolean;
  reduced?: boolean;
  stampStars?: number;
  useResultsCard?: boolean;
  scrollRef?: React.RefObject<ScrollView | null>;
  onScrollBeginDrag?: () => void;
  testID?: string;
  footer?: React.ReactNode;
  footerTestID?: string;
  afterCard?: React.ReactNode;
  children: React.ReactNode;
}

export const BattleResultsShell: React.FC<BattleResultsShellProps> = ({
  backgroundColor,
  cardMaxWidth = 460,
  applyTopInset = true,
  reduced = false,
  stampStars = 0,
  useResultsCard = true,
  scrollRef,
  onScrollBeginDrag,
  testID,
  footer,
  footerTestID,
  afterCard,
  children,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const ledgerCard = (
    <View style={st.clipboardNb3Shell}>
      <NineSlicePlate
        source={NB3_BATTLE_UI_ASSETS.briefingClipboardShell}
        slice={NB3_BATTLE_UI_SLICES.briefingClipboardShell.slice}
        edgeWidth={NB3_BATTLE_UI_SLICES.briefingClipboardShell.edgeWidth}
        style={st.clipboardNb3Plate}
      />
      <View style={st.ledgerSheet}>
        <NineSlicePlate
          source={NB3_BATTLE_UI_ASSETS.briefingSheetCream}
          slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
          edgeWidth={NB3_BATTLE_UI_SLICES.briefingSheetCream.edgeWidth}
          style={st.ledgerNb3Plate}
        />
        {children}
      </View>
    </View>
  );

  const card = useResultsCard ? (
    <ResultsCard reduced={reduced} stampStars={stampStars} style={[st.card, { maxWidth: cardMaxWidth }]}>
      {ledgerCard}
    </ResultsCard>
  ) : (
    <View style={[st.card, { maxWidth: cardMaxWidth }]}>{ledgerCard}</View>
  );

  return (
    <View
      testID={testID}
      style={[
        st.root,
        {
          backgroundColor,
          paddingTop: applyTopInset ? insets.top + 6 : 6,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <PaperTextureLayer tone="kraft" opacity={0.28} />
      <ScrollView ref={scrollRef} contentContainerStyle={st.scroll} onScrollBeginDrag={onScrollBeginDrag}>
        {card}
      </ScrollView>
      {footer ? (
        <View
          testID={footerTestID}
          style={[st.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}
        >
          <View pointerEvents="none" style={st.footerTextureClip}>
            <PaperTextureLayer tone="cream" opacity={0.42} />
            <View style={st.footerTopCatchlight} />
          </View>
          <View style={[st.footerInner, { maxWidth: cardMaxWidth }]}>{footer}</View>
        </View>
      ) : null}
      {afterCard}
    </View>
  );
};

export interface HeroMatchupProps {
  fighter: CharacterName;
  health: number;
  maxHealth: number;
  won: boolean;
  cheer?: boolean;
  stars?: number;
  fighterTestID?: string;
  /** Optional frozen/dev wardrobe override (falls back to active WardrobeContext loadout when omitted). */
  loadoutOverride?: WardrobeLoadout | null;
  foe: Parameters<typeof EnemyAvatar>[0]['enemy'];
  foeHp?: number;
  foeMaxHp?: number;
  foeKnockedOut?: boolean;
  foeMood?: 'idle' | 'cornered' | 'victory';
  koTagText?: string;
  foeTestID?: string;
  seal?: { label: string; accent?: 'gold' | 'teal' | 'coral'; at: number } | null;
  /** True once the intro choreography has settled (switches hero tap from skip to extra joy hop). */
  introSettled?: boolean;
  /** Optional callback fired when the player taps the victorious hero post-settle for extra cheer. */
  onHeroCelebrateTap?: () => void;
}

export interface BattleResultsHeroBandProps {
  won: boolean;
  sunburstStars?: number;
  reduced: boolean;
  bannerText: string;
  bannerTestID?: string;
  bannerRight?: React.ReactNode;
  matchup?: HeroMatchupProps | null;
  crestSlot?: React.ReactNode;
  title: string;
  titleTestID?: string;
  titleCompact?: boolean;
  /** Tighter vertical spacing & avatar sizes for 9:16 Highlight Reel cards */
  reelCompact?: boolean;
  subtitle?: string | null;
  subtitleTestID?: string;
  onPress?: () => void;
  children?: React.ReactNode;
}

export const BattleResultsHeroBand: React.FC<BattleResultsHeroBandProps> = ({
  won,
  sunburstStars = 0,
  reduced,
  bannerText,
  bannerTestID,
  bannerRight,
  matchup,
  crestSlot,
  title,
  titleTestID,
  titleCompact = false,
  reelCompact = false,
  subtitle,
  subtitleTestID,
  onPress,
  children,
}) => {
  const osReducedMotion = useReducedMotion();
  const savedHeroLoadout = useCharacterLoadout(matchup?.fighter ?? null);
  const heroLoadout = matchup?.loadoutOverride ?? savedHeroLoadout;
  const [tapBounceCount, setTapBounceCount] = useState(0);

  const heroStars = matchup?.stars ?? sunburstStars;
  const isVictorySpotlight = Boolean(matchup && won && !reelCompact);
  const isIntroSettled = matchup?.introSettled ?? (Boolean(matchup?.cheer) || reduced);

  const celebrationEmote = useMemo(() => {
    if (!isVictorySpotlight) return null;
    // Every 3rd post-settle tap surprises the player with a joyful 360° zoomie spin!
    if (tapBounceCount > 0 && tapBounceCount % 3 === 0) {
      return getEmoteById('happy_zoomies_spin');
    }
    const emoteId = resolveVictoryEmoteId(heroLoadout.favoriteEmoteId, heroStars);
    return getEmoteById(emoteId);
  }, [isVictorySpotlight, heroLoadout.favoriteEmoteId, heroStars, tapBounceCount]);

  const handleHeroSpotlightPress = () => {
    if (!matchup) return;
    if (!isIntroSettled && onPress) {
      onPress();
      return;
    }
    setTapBounceCount(c => c + 1);
    if (typeof band?.fighterCall === 'function') {
      band.fighterCall(matchup.fighter, 'cheer', { bypassCooldown: true });
    }
    matchup.onHeroCelebrateTap?.();
  };

  const heroTitleSize = reelCompact ? 19 : titleCompact || title.length > 15 ? 20 : 26;

  const inner = (
    <>
      <View style={[st.heroBgClip, !won && st.heroBgDefeat]} pointerEvents="none">
        {won ? (
          <>
            <View style={st.heroTheaterSpotlightWrap}>
              <Image
                source={NB3_BATTLE_UI_ASSETS.theaterBg}
                resizeMode="stretch"
                accessibilityIgnoresInvertColors
                style={st.heroTheaterImg}
              />
            </View>
            <View style={st.heroTheaterValanceWrap}>
              <Image
                source={NB3_BATTLE_UI_ASSETS.theaterCurtains}
                resizeMode="stretch"
                accessibilityIgnoresInvertColors
                style={st.heroTheaterImg}
              />
            </View>
          </>
        ) : (
          <PaperTextureLayer tone="walnut" opacity={0.58} />
        )}
        <View style={st.heroTopCatchlight} />
        <View style={st.heroInnerStitch} />
        {won && sunburstStars > 0 && <VictorySunburst stars={sunburstStars} reduced={reduced} />}
        <View style={[st.heroAccentBar, !won && st.heroAccentDefeat]} />
      </View>

      <View style={st.heroTopRow}>
        <PaperRibbon
          testID={bannerTestID}
          label={bannerText}
          tone={won ? 'gold' : 'crimson'}
          size="xs"
          notches="both"
          stitched
          style={st.levelRibbon}
          textStyle={st.levelId}
        />
        {bannerRight ? <View style={st.heroTopRight}>{bannerRight}</View> : null}
      </View>

      {crestSlot}

      {matchup ? (
        isVictorySpotlight ? (
          <View style={st.spotlightStage} testID="results-victory-spotlight">
            {/* Background depth layer: dwarfed, receded defeated enemy (~1/3 hero size) for Sakurai contrast */}
            <View style={st.spotlightFoeAnchor}>
              <View style={st.spotlightFoeBadge}>
                <PaperSticker borderPx={2} showShadow={false}>
                  <EnemyAvatar
                    testID={matchup.foeTestID ?? 'results-enemy-avatar'}
                    enemy={matchup.foe}
                    size={36}
                    hp={matchup.foeHp}
                    maxHp={matchup.foeMaxHp}
                    mood={matchup.foeMood ?? (matchup.foeKnockedOut ? 'cornered' : 'idle')}
                    variant={matchup.foeKnockedOut ? 'full' : 'closeup'}
                    reaction={null}
                    framed={false}
                    animate={!reduced}
                    interactive
                  />
                </PaperSticker>
              </View>
              {matchup.foeKnockedOut && (
                <View testID="results-ko-tag" style={st.spotlightKoTag}>
                  <Text style={st.spotlightKoTagText} numberOfLines={1}>
                    {matchup.koTagText ?? 'K.O.!'}
                  </Text>
                </View>
              )}
            </View>

            {/* Foreground depth layer: oversized 122px circular Champion Medallion with uncropped Mashimaro rig + outfit */}
            <View style={st.spotlightHeroCol}>
              <HeroSpotlightHop
                active={Boolean(matchup.cheer)}
                reduced={reduced}
                tapTrigger={tapBounceCount}
                stars={heroStars}
              >
                <Pressable
                  testID="results-hero-spotlight-btn"
                  onPress={handleHeroSpotlightPress}
                  accessibilityRole="button"
                  accessibilityLabel={`${matchup.fighter} victory celebration`}
                  style={st.medallionPressable}
                >
                  <GoldenLaurelHalo perfect={heroStars >= 3} />
                  <View
                    style={[
                      st.medallionDisc,
                      heroStars >= 3 && st.medallionDiscPerfect,
                    ]}
                    pointerEvents="none"
                  >
                    <View style={st.medallionInnerStitch} />
                  </View>
                  <View style={st.medallionRigWrap}>
                    <FighterAvatar
                      testID={matchup.fighterTestID ?? 'results-fighter-avatar'}
                      character={matchup.fighter}
                      size={118}
                      health={matchup.health}
                      maxHealth={matchup.maxHealth}
                      mood="victory"
                      emotion={heroStars >= 3 ? 'ecstatic_joy' : 'victory_proud'}
                      emote={matchup.cheer && !osReducedMotion ? celebrationEmote : null}
                      emotePlayId={1 + tapBounceCount}
                      reaction={
                        matchup.cheer && !osReducedMotion
                          ? {
                              type: heroStars >= 3 || tapBounceCount > 0 ? 'ecstatic' : 'joy',
                              id: 1 + tapBounceCount,
                            }
                          : null
                      }
                      loadoutOverride={matchup.loadoutOverride ?? undefined}
                      closeup="full"
                      framed={false}
                      animate={!reduced}
                      interactive={false}
                    />
                  </View>
                </Pressable>
              </HeroSpotlightHop>

              {matchup.seal ? (
                <View style={st.spotlightSealWrap} testID="results-player-seal">
                  <VictorySeal
                    label={matchup.seal.label}
                    accent={matchup.seal.accent}
                    at={matchup.seal.at}
                    reduced={reduced}
                  />
                </View>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={[st.matchupRow, reelCompact && st.matchupRowCompact]}>
            <View style={st.playerCol}>
              <View style={[st.championRing, won && sunburstStars > 0 && st.championRingGold]}>
                <FighterAvatar
                  testID={matchup.fighterTestID ?? 'results-fighter-avatar'}
                  character={matchup.fighter}
                  size={reelCompact ? 50 : 66}
                  health={matchup.health}
                  maxHealth={matchup.maxHealth}
                  mood={won ? 'victory' : 'defeat'}
                  reaction={
                    won && matchup.cheer
                      ? { type: (matchup.stars ?? 0) >= 3 ? 'ecstatic' : 'joy', id: 1 }
                      : null
                  }
                  loadoutOverride={matchup.loadoutOverride ?? undefined}
                  framed
                  animate={!reduced}
                  interactive
                />
              </View>
              {matchup.seal ? (
                <View style={st.playerSealWrap} testID="results-player-seal">
                  <VictorySeal
                    label={matchup.seal.label}
                    accent={matchup.seal.accent}
                    at={matchup.seal.at}
                    reduced={reduced}
                  />
                </View>
              ) : null}
            </View>
            <Text style={st.vsBadge}>VS</Text>
            <View style={st.foeWrap}>
              <View style={won && matchup.foeKnockedOut ? st.foeBeaten : undefined}>
                <EnemyAvatar
                  testID={matchup.foeTestID ?? 'results-enemy-avatar'}
                  enemy={matchup.foe}
                  size={reelCompact ? 42 : 52}
                  hp={matchup.foeHp}
                  maxHp={matchup.foeMaxHp}
                  mood={matchup.foeMood ?? (won && matchup.foeKnockedOut ? 'cornered' : won ? 'idle' : 'victory')}
                  variant={won && matchup.foeKnockedOut ? 'full' : 'closeup'}
                  reaction={!won ? { type: 'taunt', id: 1 } : null}
                  framed
                  animate={!reduced}
                  interactive
                />
              </View>
              {won && matchup.foeKnockedOut && (
                <View testID="results-ko-tag" style={st.koTag}>
                  <Text style={st.koTagText}>{matchup.koTagText ?? 'Knocked Out!'}</Text>
                </View>
              )}
            </View>
          </View>
        )
      ) : null}

      {Platform.OS === 'web' ? (
        <PaperTitle
          testID={titleTestID}
          text={title}
          size={heroTitleSize}
          color={won ? '#C8640C' : PAPER.crimson}
          outlineColor={PAPER.stickerWhite}
          extrudeColor={won ? PAPER.goldEdge : PAPER.crimsonDark}
          outlineWidth={2.5}
          extrudeDepth={2.5}
          wrap={title.length > 14}
          style={st.paperTitleWrap}
        />
      ) : (
        <Text
          testID={titleTestID}
          style={[
            st.title,
            (titleCompact || reelCompact) && st.titleCompact,
            !won && st.titleDefeat,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {title}
        </Text>
      )}

      {subtitle ? (
        <Text testID={subtitleTestID} style={st.heroSubtitle}>
          {subtitle}
        </Text>
      ) : null}

      {children}
    </>
  );

  if (onPress) {
    return (
      <Pressable style={[st.heroBand, reelCompact && st.heroBandCompact]} onPress={onPress}>
        {inner}
      </Pressable>
    );
  }
  return <View style={[st.heroBand, reelCompact && st.heroBandCompact]}>{inner}</View>;
};

export interface ResultsScoreTile {
  key: string;
  label: string;
  value: string;
  craftIcon?: CraftIconName;
  subLabel?: string;
  subTestID?: string;
  hotTag?: string;
  hot?: boolean;
  testID?: string;
}

export const BattleResultsScoreStrip: React.FC<{
  tiles: readonly ResultsScoreTile[];
  delayStartMs?: number;
  reduced: boolean;
  testID?: string;
}> = ({ tiles, delayStartMs = 0, reduced, testID }) => (
  <View style={st.heroScoreRow} testID={testID}>
    {tiles.map((tile, i) => (
      <ScoreTilePop
        key={tile.key}
        delayMs={delayStartMs + i * 56}
        reduced={reduced}
        style={[st.heroScoreTile, tile.hot && st.heroScoreTileHot]}
      >
        <View testID={tile.testID} style={{ alignItems: 'center' }}>
          <View style={st.heroScoreLblRow}>
            {tile.craftIcon ? <CraftIcon name={tile.craftIcon} size={12} /> : null}
            <Text style={st.heroScoreLbl} numberOfLines={1}>
              {tile.label}
            </Text>
          </View>
          <Text style={[st.heroScoreVal, tile.hot && st.heroScoreValHot]} numberOfLines={1}>
            {tile.value}
          </Text>
          {tile.hotTag ? (
            <Text style={st.heroScoreTag}>{tile.hotTag}</Text>
          ) : tile.subLabel ? (
            <Text testID={tile.subTestID} style={st.heroScoreBest} numberOfLines={1}>
              {tile.subLabel}
            </Text>
          ) : null}
        </View>
      </ScoreTilePop>
    ))}
  </View>
);

export const BattleResultsSocialBar: React.FC<{
  onShare?: () => void;
  shareLabel?: string;
  onSaveVideo?: () => void;
  videoLabel?: string;
  savingVideo?: boolean;
  videoProgress?: number;
  onOpenLeaderboard?: () => void;
  leaderboardLabel?: string;
  shareNote?: string | null;
  testIDs?: {
    share?: string;
    video?: string;
    leaderboard?: string;
    shareNote?: string;
  };
}> = ({
  onShare,
  shareLabel = 'Share',
  onSaveVideo,
  videoLabel = 'Save Clip',
  savingVideo = false,
  videoProgress = 0,
  onOpenLeaderboard,
  leaderboardLabel = 'Leaderboard',
  shareNote,
  testIDs,
}) => (
  <>
    <View style={st.heroSocialRow}>
      {onShare && (
        <TouchableOpacity
          testID={testIDs?.share}
          onPress={onShare}
          style={st.heroActionPill}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <CraftIcon name="star" size={14} />
          <Text style={st.heroActionTextLight}>{shareLabel}</Text>
        </TouchableOpacity>
      )}
      {onSaveVideo && (
        <TouchableOpacity
          testID={testIDs?.video}
          onPress={onSaveVideo}
          disabled={savingVideo}
          style={st.heroActionPill}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Icon name="delapouite/sparkles" size={13} color={PAPER.cream} />
          <Text style={st.heroActionTextLight}>
            {savingVideo ? `Saving ${Math.round(videoProgress * 100)}%` : videoLabel}
          </Text>
        </TouchableOpacity>
      )}
      {onOpenLeaderboard && (
        <TouchableOpacity
          testID={testIDs?.leaderboard}
          onPress={() => {
            sfx('click');
            onOpenLeaderboard();
          }}
          style={st.heroActionPill}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <CraftIcon name="trophy" size={15} />
          <Text style={st.heroActionTextLight}>{leaderboardLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
    {shareNote ? (
      <Text style={st.shareNote} testID={testIDs?.shareNote}>
        {shareNote}
      </Text>
    ) : null}
  </>
);

export interface OutcomeChecklistRow {
  key: string;
  testID?: string;
  completed: boolean;
  leading: React.ReactNode;
  text: string;
  subtext?: string | null;
  badgeText: string;
  badgeAnimateAtMs?: number;
  checkTestID?: string;
  checkDelayMs?: number;
}

export const OutcomeStatusDot: React.FC<{ completed: boolean; testID?: string }> = ({
  completed,
  testID,
}) => (
  <View
    testID={testID}
    style={[st.statusDot, completed ? st.statusDotDone : st.statusDotMiss]}
  >
    <Text style={[st.statusDotText, completed ? st.statusDotTextDone : st.statusDotTextMiss]}>
      {completed ? '✓' : '✗'}
    </Text>
  </View>
);

export const BattleOutcomeChecklist: React.FC<{
  title?: string;
  showTally?: boolean;
  tallyTestID?: string;
  rows: readonly OutcomeChecklistRow[];
  reduced?: boolean;
  testID?: string;
}> = ({ title, showTally = false, tallyTestID, rows, reduced = false, testID }) => {
  if (rows.length === 0) return null;
  const doneCount = rows.filter(r => r.completed).length;
  const allDone = doneCount === rows.length;
  const noneDone = doneCount === 0;
  return (
    <PaperSurface
      tone="creamDeep"
      stitched
      stitchInset={3}
      radius={RADIUS.module}
      elevation="sm"
      style={st.breakdownSurface}
      contentStyle={st.breakdownBox}
      testID={testID}
    >
      {(title || showTally) && (
        <View style={st.checklistHeader}>
          {title ? (
            <PaperRibbon label={title} tone="cream" size="xs" notches="right" stitched style={st.checklistRibbon} textStyle={st.checklistTitle} />
          ) : (
            <View />
          )}
          {showTally && (
            <View
              testID={tallyTestID}
              style={[
                st.tallyPill,
                allDone ? st.tallyPillAll : noneDone ? st.tallyPillNone : st.tallyPillPartial,
              ]}
            >
              <Text
                style={[
                  st.tallyPillText,
                  allDone ? st.tallyPillTextAll : noneDone ? st.tallyPillTextNone : st.tallyPillTextPartial,
                ]}
              >
                {`${doneCount}/${rows.length} COMPLETE`}
              </Text>
            </View>
          )}
        </View>
      )}
      {rows.map(row => {
        const hasBadgeText = row.badgeText.trim().length > 0;
        const badgeContent = hasBadgeText ? (
          <View style={[st.breakdownBadge, row.completed ? st.breakdownBadgeOk : st.breakdownBadgeMiss]}>
            {row.completed ? (
              <View style={st.breakdownBadgeCheckRow}>
                <AnimatedInkCheck
                  testID={row.checkTestID}
                  size={13}
                  color="#FFFFFF"
                  strokeWidth={3}
                  delayMs={row.badgeAnimateAtMs !== undefined ? 0 : (row.checkDelayMs ?? 0)}
                  durationMs={MS.quick}
                  reduced={reduced}
                />
                <Text style={[st.breakdownBadgeText, st.breakdownBadgeTextOk]}>
                  {row.badgeText}
                </Text>
              </View>
            ) : (
              <Text style={[st.breakdownBadgeText, st.breakdownBadgeTextMiss]}>
                {`✗ ${row.badgeText}`}
              </Text>
            )}
          </View>
        ) : row.completed ? (
          <View style={st.breakdownIconOk}>
            <Text testID={row.checkTestID} style={st.breakdownIconOkText}>
              ✓
            </Text>
          </View>
        ) : (
          <View style={st.breakdownIconMiss}>
            <Text style={st.breakdownIconMissText}>✕</Text>
          </View>
        );
        return (
          <View
            key={row.key}
            style={[
              st.breakdownRow,
              row.completed ? st.breakdownRowEarned : st.breakdownRowMissed,
            ]}
            testID={row.testID}
          >
            {row.leading}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={[st.breakdownGoal, !row.completed && st.breakdownGoalMissed]}
                numberOfLines={2}
              >
                {row.text}
              </Text>
              {row.subtext ? <Text style={st.breakdownSubtext}>{row.subtext}</Text> : null}
            </View>
            {row.badgeAnimateAtMs !== undefined ? (
              <TickAt at={row.badgeAnimateAtMs} reduced={reduced} style={st.breakdownBadgeWrap}>
                {badgeContent}
              </TickAt>
            ) : (
              <View style={st.breakdownBadgeWrap}>{badgeContent}</View>
            )}
          </View>
        );
      })}
    </PaperSurface>
  );
};

export const BattleStatsRow: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}> = ({ children, style }) => <View style={[st.statsRow, style]}>{children}</View>;

export const BattleStatTile: React.FC<{
  icon: IconName;
  craftIcon?: CraftIconName;
  label: string;
  value: string;
  testID?: string;
  hot?: boolean;
  note?: string;
  onPress?: () => void;
}> = ({ icon, craftIcon, label, value, testID, hot, note, onPress }) => {
  const inner = (
    <>
      {craftIcon ? (
        <CraftIcon name={craftIcon} size={20} />
      ) : (
        <Icon name={icon} size={18} color={INK} />
      )}
      <Text style={st.statValue}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
      {note ? <Text style={st.statNote}>{note}</Text> : null}
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity
        style={[st.stat, hot && st.statHot]}
        testID={testID}
        onPress={onPress}
        activeOpacity={0.75}
        accessibilityRole="button"
      >
        {inner}
      </TouchableOpacity>
    );
  }
  return (
    <View style={[st.stat, hot && st.statHot]} testID={testID}>
      {inner}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, position: 'relative' },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  card: {
    width: '100%',
    alignItems: 'stretch',
    overflow: 'visible',
  },
  clipboardNb3Shell: {
    position: 'relative',
    width: '100%',
    padding: 9,
    overflow: 'visible',
  },
  clipboardNb3Plate: {
    top: -6,
    left: -6,
    right: -6,
    bottom: -8,
    zIndex: 0,
  },
  ledgerSheet: {
    position: 'relative',
    zIndex: 2,
    backgroundColor: '#FAF3E4',
    borderRadius: 12,
    alignItems: 'stretch',
    overflow: 'visible',
  },
  ledgerNb3Plate: {
    top: -2,
    left: -2,
    right: -2,
    bottom: -3,
    zIndex: 0,
  },
  heroTheaterImg: {
    width: '100%',
    height: '100%',
  },
  heroTheaterSpotlightWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '185%',
    opacity: 0.78,
  },
  heroTheaterValanceWrap: {
    position: 'absolute',
    top: 0,
    left: -10,
    right: -10,
    height: '80%',
    opacity: 0.65,
  },
  heroBand: {
    position: 'relative',
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 4,
    overflow: 'visible',
    zIndex: 2,
  },
  heroBandCompact: {
    paddingTop: 6,
    paddingBottom: 7,
    paddingHorizontal: 10,
    gap: 3,
  },
  heroBgClip: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: PAPER.navy,
    borderTopLeftRadius: 10.5,
    borderTopRightRadius: 10.5,
    overflow: 'hidden',
  },
  heroBgDefeat: { backgroundColor: '#3A2322' },
  heroTopCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.dark,
    zIndex: 2,
  },
  heroInnerStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 7,
    left: 4,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.24)',
    zIndex: 2,
  },
  heroAccentBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: PAPER.gold,
  },
  heroAccentDefeat: { backgroundColor: PAPER.crimson },
  heroTopRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 0,
  },
  heroTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  levelRibbon: {
    flexShrink: 1,
    maxWidth: '100%',
    alignSelf: 'center',
  },
  levelId: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 0.7,
    fontSize: 10.5,
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  spotlightStage: {
    position: 'relative',
    width: 248,
    minHeight: 130,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 1,
    overflow: 'visible',
  },
  spotlightHeroCol: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
    overflow: 'visible',
  },
  medallionPressable: {
    position: 'relative',
    width: 122,
    height: 122,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  laurelSvg: {
    position: 'absolute',
    top: -5,
    left: -13,
  },
  medallionDisc: {
    position: 'absolute',
    width: 122,
    height: 122,
    borderRadius: 61,
    backgroundColor: PAPER.cream,
    borderWidth: 3.5,
    borderColor: PAPER.kraftRim,
    shadowColor: PAPER.gold,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 5,
  },
  medallionDiscPerfect: {
    backgroundColor: PAPER.stickerWhite,
    borderColor: PAPER.gold,
    shadowColor: PAPER.goldLight,
    shadowOpacity: 0.65,
    shadowRadius: 14,
  },
  medallionInnerStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 56,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  medallionRigWrap: {
    width: 118,
    height: 118,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -6,
    overflow: 'visible',
  },
  spotlightSealWrap: {
    marginTop: -12,
    zIndex: 5,
  },
  spotlightFoeAnchor: {
    position: 'absolute',
    right: 2,
    top: 14,
    zIndex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotlightFoeBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PAPER.creamMuted,
    borderWidth: 2,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.72,
    transform: [{ rotate: '8deg' }],
    overflow: 'visible',
  },
  spotlightKoTag: {
    position: 'absolute',
    bottom: -7,
    alignSelf: 'center',
    backgroundColor: PAPER.crimson,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    transform: [{ rotate: '-6deg' }],
  },
  spotlightKoTagText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.stickerWhite,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  matchupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 2,
  },
  matchupRowCompact: {
    gap: 10,
    marginTop: 1,
  },
  playerCol: { alignItems: 'center', gap: 5 },
  playerSealWrap: { marginTop: -2 },
  championRing: {
    borderRadius: 18,
    padding: 3,
    borderWidth: 2,
    borderColor: 'rgba(251, 246, 234, 0.28)',
  },
  championRingGold: {
    borderColor: PAPER.gold,
    backgroundColor: 'rgba(242, 199, 68, 0.14)',
  },
  vsBadge: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 1.5,
    color: PAPER.kraftLight,
    opacity: 0.88,
  },
  foeWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  foeBeaten: { opacity: 0.72, transform: [{ rotate: '6deg' }] },
  koTag: {
    position: 'absolute',
    bottom: -7,
    alignSelf: 'center',
    backgroundColor: PAPER.crimson,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    transform: [{ rotate: '-4deg' }],
  },
  koTagText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.stickerWhite,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  paperTitleWrap: {
    maxWidth: '100%',
    paddingVertical: 1,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    fontSize: 25,
    letterSpacing: 1.6,
    color: PAPER.goldLight,
    textShadowColor: PAPER.ink,
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 3,
    textAlign: 'center',
    marginTop: 0,
  },
  titleCompact: { fontSize: 20, letterSpacing: 1.2 },
  titleDefeat: { color: '#FF9B94' },
  heroSubtitle: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: PAPER.creamDeep,
    textAlign: 'center',
    lineHeight: 17,
  },

  heroScoreRow: { flexDirection: 'row', gap: 5, alignSelf: 'stretch' },
  heroScoreTile: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    backgroundColor: 'rgba(251, 246, 234, 0.1)',
    borderRadius: 9,
    borderWidth: 1.2,
    borderColor: 'rgba(251, 246, 234, 0.24)',
    paddingVertical: 5,
    paddingHorizontal: 3,
  },
  heroScoreTileHot: {
    backgroundColor: 'rgba(242, 199, 68, 0.18)',
    borderColor: 'rgba(242, 199, 68, 0.65)',
  },
  heroScoreLblRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  heroScoreLbl: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: PAPER.kraftLight,
  },
  heroScoreVal: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: PAPER.stickerWhite,
    fontVariant: ['tabular-nums'],
  },
  heroScoreValHot: { color: PAPER.goldLight },
  heroScoreTag: {
    fontFamily: DISPLAY_FONT,
    fontSize: 8,
    fontWeight: '900',
    color: PAPER.goldLight,
    letterSpacing: 0.5,
  },
  heroScoreBest: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '800',
    color: PAPER.kraftLight,
    opacity: 0.9,
    fontVariant: ['tabular-nums'],
  },
  heroSocialRow: {
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  heroActionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 7,
    borderRadius: 9,
    borderWidth: 1.2,
    borderBottomWidth: 2.5,
    borderColor: 'rgba(251, 246, 234, 0.3)',
    backgroundColor: 'rgba(251, 246, 234, 0.12)',
  },
  heroActionTextLight: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.cream,
    fontVariant: ['tabular-nums'],
  },
  shareNote: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: '#A7F3D0',
    textAlign: 'center',
  },

  breakdownSurface: {
    alignSelf: 'stretch',
  },
  breakdownBox: {
    alignSelf: 'stretch',
    padding: 8,
    gap: 5,
  },
  checklistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 2,
    paddingBottom: 3,
  },
  checklistRibbon: {
    flexShrink: 1,
    maxWidth: '64%',
  },
  checklistTitle: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 1,
    fontSize: 10,
    color: PAPER.ink,
  },
  tallyPill: {
    borderRadius: 999,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tallyPillAll: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  tallyPillPartial: { backgroundColor: '#D7EFEA', borderColor: PAPER.teal },
  tallyPillNone: { backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson },
  tallyPillText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  tallyPillTextAll: { color: '#FFFFFF' },
  tallyPillTextPartial: { color: PAPER.tealDark },
  tallyPillTextNone: { color: PAPER.crimsonDark },
  statusDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusDotDone: { backgroundColor: PAPER.teal },
  statusDotMiss: { backgroundColor: PAPER.roseBanner, borderWidth: 1.5, borderColor: PAPER.crimson },
  statusDotText: { fontSize: 13, fontWeight: '900', lineHeight: 15 },
  statusDotTextDone: { color: '#FFFFFF' },
  statusDotTextMiss: { color: PAPER.crimsonDark },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 8,
    paddingVertical: 6.5,
    paddingHorizontal: 9,
    borderRadius: 9,
    borderWidth: 1.25,
  },
  breakdownRowEarned: {
    backgroundColor: '#EDF6EB',
    borderColor: '#98BE91',
  },
  breakdownRowMissed: {
    backgroundColor: PAPER.cream,
    borderColor: '#DDD0BA',
  },
  breakdownGoal: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  breakdownGoalMissed: {
    color: PAPER.inkMuted,
    fontWeight: '700',
  },
  breakdownSubtext: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    marginTop: 1,
  },
  breakdownBadgeWrap: { flexShrink: 1, maxWidth: '46%' },
  breakdownBadge: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  breakdownBadgeCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  breakdownBadgeOk: {
    backgroundColor: PAPER.teal,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  breakdownBadgeMiss: {
    backgroundColor: PAPER.roseBanner,
    borderWidth: 1,
    borderColor: PAPER.crimson,
  },
  breakdownBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  breakdownBadgeTextOk: { color: '#FFFFFF' },
  breakdownBadgeTextMiss: { color: PAPER.crimsonDark },
  breakdownIconOk: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: PAPER.teal,
    borderWidth: 1,
    borderColor: PAPER.tealDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownIconOkText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
    lineHeight: 15,
  },
  breakdownIconMiss: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: PAPER.roseBanner,
    borderWidth: 1.25,
    borderColor: PAPER.crimson,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownIconMissText: {
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.crimsonDark,
    lineHeight: 13,
  },

  statsRow: { flexDirection: 'row', gap: 6, alignSelf: 'stretch' },
  stat: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    paddingVertical: 6,
    paddingHorizontal: 3,
    ...PAPER_SHADOW.sm,
  },
  statHot: {
    backgroundColor: PAPER.goldLight,
    borderColor: PAPER.goldEdge,
  },
  statValue: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    fontSize: 16,
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.inkMuted,
  },
  statNote: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: PAPER.inkSoft,
  },

  footer: {
    position: 'relative',
    backgroundColor: PAPER.creamDeep,
    borderTopWidth: 2,
    borderTopColor: PAPER.kraftDark,
    paddingHorizontal: 14,
    paddingTop: 9,
    alignItems: 'center',
    ...PAPER_SHADOW.md,
  },
  footerTextureClip: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  footerTopCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.light,
  },
  footerInner: {
    width: '100%',
    gap: 7,
    alignItems: 'stretch',
    zIndex: 2,
  },
});
