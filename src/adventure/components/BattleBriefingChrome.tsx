/**
 * Shared Before-Battle UI Chrome reused across Adventure Mode (`LevelPreview`)
 * AND Starfall Summit (`SpireEncounterPreview`).
 *
 * Centralizes the header, gliding folder-tab bar, rule pills, goal/challenge
 * cards, loadout summary strip, and sticky footer so visual restyles apply
 * identically across both modes.
 */
import React, { useCallback, useId } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Defs, Ellipse, LinearGradient, Path, Stop, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import {
  CraftIcon,
  ManilaTabs,
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  WashiTape,
  type CraftIconName,
  type ManilaTabItem,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import {
  NB3_BATTLE_UI_ASSETS,
  NB3_BATTLE_UI_SLICES,
} from '@/components/papercraft/nb3BattleUiAssets';
import { sfx } from '@/audio';
import type { AttributeName, CharacterName, Weapon } from '@/types';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { FoeDisplay } from '../data/foes';
import { getFighter } from '../data/fighters';
import { getPassive, getScalingPassive } from '../data/passives';
import type { ScalingPassiveId } from '../types';
import type { SynergyBeltLink } from '../ui/synergyMeta';
import { PassiveCraftIcon, SynergySummaryChips } from './SharedCards';
import { INK, TONE } from './ui';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_PATH = isSvgEl(Svg) && isSvgEl(Path);
const HAS_SVG_ELLIPSE = isSvgEl(Ellipse);
const HAS_SVG_GRAD = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

export const BATTLE_ATTR_ICONS: Record<AttributeName, IconName> = {
  shape: 'lorc/diamond-hard',
  color: 'lorc/crystal-shine',
  number: 'lorc/cycle',
  shading: 'lorc/stone-block',
  background: 'lorc/field',
};

export const formatBattleAttributes = (attrs: readonly AttributeName[]): string => {
  if (attrs.length <= 2) return 'Shapes & Colors';
  if (attrs.length === 3) return 'Shapes, Colors & Numbers';
  if (attrs.length === 4) return 'Shapes, Colors, Numbers & Shading';
  return 'All 5 Card Traits';
};

export const BATTLE_BRIEFING_STYLES = StyleSheet.create({
  bodyScroll: { flexShrink: 1, minHeight: 0, backgroundColor: 'transparent' },
  body: { paddingHorizontal: 12, paddingVertical: 5, gap: 5 },
  bodyCompactLandscape: { padding: 8, gap: 5 },
  section: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 1.2,
    fontSize: 11,
    color: PAPER.inkMuted,
    marginTop: 0,
  },
  bubble: {
    alignSelf: 'flex-start',
    backgroundColor: 'transparent',
    paddingVertical: 1,
  },
  bubbleInline: { alignSelf: 'stretch' },
  bubbleText: {
    fontFamily: BODY_FONT,
    fontStyle: 'italic',
    color: PAPER.ink,
    opacity: 0.88,
    fontSize: 11.5,
    lineHeight: 15,
  },
});

export interface BattleBriefingHeaderProps {
  biomeSky: string;
  biomeInk: string;
  eyebrow: string;
  title: string;
  foe: FoeDisplay;
  foeTone?: 'normal' | 'boss' | 'elite' | 'practice';
  foeMood?: 'idle' | 'menacing' | 'enraged';
  foeCue?: number;
  foeLightweight?: boolean;
  enemyTestID?: string;
  hpBadgeText?: string | null;
  hpTestID?: string;
  subtitleTag?: string | null;
  subtitleStyle?: 'practice' | 'muted';
  metaExtra?: React.ReactNode;
  taunt?: string | null;
  headerRight?: React.ReactNode;
  compactLandscape?: boolean;
  /** Ultra-slim 1-row header (e.g. when viewing Loadout / Gear tab so belt sits above the fold). */
  compact?: boolean;
  /** Render the compact header as a standalone elevated card floating above the folder frame (`t1_out_06.jpg`). */
  floating?: boolean;
}

const cleanHpBadgeText = (raw: string | null | undefined, foeName: string): string | null => {
  if (!raw) return null;
  // Strip redundant foe name repetition (e.g. "Cinder Toad: 483 HP" or "Masked Bandit's HP: 473" -> "483 HP")
  const trimmed = raw.trim();
  const colonPrefix = `${foeName}:`;
  if (trimmed.startsWith(colonPrefix)) {
    return trimmed.slice(colonPrefix.length).trim();
  }
  const possessivePrefix = `${foeName}'s HP:`;
  if (trimmed.startsWith(possessivePrefix)) {
    const num = trimmed.slice(possessivePrefix.length).trim();
    return /HP$/i.test(num) ? num : `${num} HP`;
  }
  return trimmed;
};

/** Small swallowtail cream speech quote ribbon for enemy taunts (`02-level-briefing`). */
const TauntQuoteRibbon: React.FC<{ taunt: string; fontSize: number }> = ({ taunt, fontSize }) => (
  <View style={st.tauntRibbonRow}>
    <View style={st.tauntRibbonBody}>
      <PaperTextureLayer tone="cream" opacity={0.44} blendMode="multiply" borderRadius={3} />
      <Text style={[BATTLE_BRIEFING_STYLES.bubbleText, st.tauntRibbonText, { fontSize }]}>
        “{taunt}”
      </Text>
    </View>
    {HAS_SVG_PATH && (
      <View pointerEvents="none" style={st.tauntRibbonNotch}>
        <Svg width={8} height="100%" viewBox="0 0 10 22" preserveAspectRatio="none">
          <Path
            d="M 0 0 L 10 0 L 4 11 L 10 22 L 0 22 Z"
            fill={PAPER.cream}
            stroke="#CFC0A4"
            strokeWidth={1}
          />
          <Path d="M 0 1 L 2.2 1 L 2.2 21 L 0 21 Z" fill={PAPER.cream} />
        </Svg>
      </View>
    )}
  </View>
);

/** Cut-paper 2-sparkle golden flourish beside STAR GOALS (`t1_out_05.jpg`). */
const GoalsSparkles: React.FC = () =>
  HAS_SVG_PATH ? (
    <View pointerEvents="none" style={st.goalsSparkleWrap}>
      <Svg width={24} height={18} viewBox="0 0 24 18">
        <Path
          d="M 9 1 L 11.1 6.2 L 16.5 8 L 11.1 9.8 L 9 15 L 6.9 9.8 L 1.5 8 L 6.9 6.2 Z"
          fill={PAPER.gold}
          stroke="#C58B16"
          strokeWidth={0.9}
          strokeLinejoin="round"
        />
        <Path
          d="M 19 8.5 L 20.1 11.3 L 23 12.4 L 20.1 13.5 L 19 16.3 L 17.9 13.5 L 15 12.4 L 17.9 11.3 Z"
          fill={PAPER.goldLight}
          stroke="#C58B16"
          strokeWidth={0.8}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  ) : (
    <CraftIcon name="star" size={14} />
  );

export const BattleBriefingHeader: React.FC<BattleBriefingHeaderProps> = ({
  biomeSky,
  biomeInk,
  eyebrow,
  title,
  foe,
  foeTone = 'normal',
  foeMood = 'menacing',
  foeCue = 0,
  foeLightweight = false,
  enemyTestID = 'preview-enemy-avatar',
  hpBadgeText,
  hpTestID = 'preview-enemy-hp',
  subtitleTag,
  subtitleStyle = 'muted',
  metaExtra,
  taunt,
  headerRight,
  compactLandscape = false,
  compact = false,
  floating = false,
}) => {
  const textScale = useTextScale();
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW > 0 && winW < 360;
  const rawHdrId = useId();
  const sunGradId = `b-hdr-sun-${rawHdrId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const reaction = foeCue > 0 ? { type: 'entrance' as const, id: foeCue } : null;
  const slimMode = compactLandscape || compact;
  const displayHp = cleanHpBadgeText(hpBadgeText, foe.name);
  const useShortRibbonEyebrow = eyebrow.trim().length <= 14;
  const eyebrowRibbonTone =
    foeTone === 'boss'
      ? 'crimson'
      : foeTone === 'elite'
        ? 'purple'
        : foeTone === 'practice'
          ? 'gold'
          : 'sage';

  if (slimMode) {
    return (
      <View style={[st.compactHeaderOuter, floating && st.compactHeaderFloating]}>
        <View style={[st.compactHeaderNb3Host, floating && st.compactHeaderNb3HostFloating]}>
          <NineSlicePlate
            source={NB3_BATTLE_UI_ASSETS.briefingSheetCream}
            slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
            edgeWidth={{ top: 15, right: 15, bottom: 16, left: 15 }}
            style={st.compactHeaderPlate}
          />
          <View style={[st.compactHeaderCard, floating && st.compactHeaderCardFloating, isNarrow && st.compactHeaderCardNarrow]}>
            <View style={[st.compactHeaderRow, isNarrow && st.compactHeaderRowNarrow]}>
              <View
                style={[
                  st.foePortraitCompact,
                  isNarrow && st.foePortraitCompactNarrow,
                  foeTone === 'boss' && st.foeBossCompact,
                  foeTone === 'elite' && st.foeEliteCompact,
                  foeTone === 'practice' && st.foePracticeCompact,
                ]}
              >
                <View style={st.foeCompactCenter}>
                  <EnemyAvatar
                    testID={enemyTestID}
                    enemy={foe}
                    size={isNarrow ? 48 : floating ? 60 : 52}
                    mood={foeMood}
                    reaction={reaction}
                    lightweight={foeLightweight}
                    showStandeeBase={false}
                    interactive
                  />
                </View>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={st.compactTitleLine}>
                  <Text style={[st.levelIdCompact, isNarrow && st.levelIdCompactNarrow, { color: PAPER.ink }]} numberOfLines={1}>
                    {eyebrow}
                  </Text>
                  <Text
                    style={[st.levelNameCompact, isNarrow && st.levelNameCompactNarrow]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {title}
                  </Text>
                </View>
                <View style={st.metaRow}>
                  {displayHp ? (
                    <PaperRibbon
                      testID={hpTestID}
                      tone="crimson"
                      notches="right"
                      size="xs"
                    >
                      <CraftIcon name="swords" size={13} />
                      <Text style={st.hpRibbonTextCompact} numberOfLines={1}>
                        {displayHp}
                      </Text>
                    </PaperRibbon>
                  ) : subtitleTag ? (
                    <Text
                      style={subtitleStyle === 'practice' ? st.practiceTag : st.foeName}
                      numberOfLines={1}
                    >
                      {subtitleTag}
                    </Text>
                  ) : null}
                  {metaExtra}
                </View>
              </View>
              {headerRight && <View style={[st.headerRightRow, st.headerRightRowCompact]}>{headerRight}</View>}
            </View>
          </View>
        </View>
      </View>
    );
  }

  const useMeadowHeaderStage = !biomeSky || !biomeSky.startsWith('rgba(251');
  const isSageHeader =
    useMeadowHeaderStage &&
    (biomeSky === '#E8F6E3' || biomeSky === '#EEF8EA' || biomeSky === '#F1F8E9' || !biomeSky);
  const resolvedHeaderBg = isSageHeader ? '#D6E3CA' : biomeSky;

  return (
    <View style={st.headerOuter}>
      {/* Subtle peeking cream paper card edge tucked beneath non-sage headers (sage NB3 plate includes authentic peeking edge + plaid tape) */}
      {!isSageHeader && <View pointerEvents="none" style={st.headerPeekingEdge} />}

      <View style={[st.header, isSageHeader ? st.headerSageNb3 : { backgroundColor: resolvedHeaderBg }]}>
        {isSageHeader ? (
          <NineSlicePlate
            source={NB3_BATTLE_UI_ASSETS.briefingHeaderSage}
            slice={NB3_BATTLE_UI_SLICES.briefingHeaderSage.slice}
            edgeWidth={{ top: 40, right: 16, bottom: 20, left: 54 }}
            style={st.headerSagePlate}
          />
        ) : (
          <View pointerEvents="none" style={st.headerBgClip}>
            <PaperTextureLayer tone="cream" opacity={0.42} blendMode="multiply" />
            {useMeadowHeaderStage && HAS_SVG_PATH && (
              <Svg
                width="100%"
                height="100%"
                viewBox="0 0 360 112"
                preserveAspectRatio="none"
                style={StyleSheet.absoluteFill}
              >
                {HAS_SVG_GRAD && (
                  <Defs>
                    <LinearGradient id={sunGradId} x1="0" y1="0" x2="0.4" y2="1">
                      <Stop offset="0" stopColor="#ECF5E7" stopOpacity="0.16" />
                      <Stop offset="0.55" stopColor="#CFE3C6" stopOpacity="0.04" />
                      <Stop offset="1" stopColor="#A9C59E" stopOpacity="0.2" />
                    </LinearGradient>
                  </Defs>
                )}
                <Path
                  d="M 0 0 H 360 V 112 H 0 Z"
                  fill={HAS_SVG_GRAD ? `url(#${sunGradId})` : '#CFE3C6'}
                  fillOpacity={HAS_SVG_GRAD ? 1 : 0.2}
                />
                <Path
                  d="M 0 90 Q 92 78 188 88 T 360 82 V 112 H 0 Z"
                  fill="#B1CCA5"
                  fillOpacity={0.22}
                />
                {HAS_SVG_ELLIPSE && (
                  <Ellipse cx={50} cy={96} rx={34} ry={6.8} fill={PAPER.ink} fillOpacity={0.18} />
                )}
              </Svg>
            )}
            <View style={st.headerTopRim} />
          </View>
        )}

        {headerRight && <View style={st.headerRightAbsolute}>{headerRight}</View>}

        <View style={st.foeRow}>
          <View
            style={[
              st.foeStandeeWrap,
              isNarrow && st.foeStandeeWrapNarrow,
              foeTone === 'boss' && st.foeBossStandee,
              foeTone === 'elite' && st.foeEliteStandee,
              foeTone === 'practice' && st.foePracticeStandee,
            ]}
          >
            <EnemyAvatar
              testID={enemyTestID}
              enemy={foe}
              size={isNarrow ? (foeTone === 'boss' ? 92 : 86) : foeTone === 'boss' ? 114 : 108}
              mood={foeMood}
              reaction={reaction}
              lightweight={foeLightweight}
              showStandeeBase={false}
              interactive
            />
          </View>
          <View style={st.headerInfoCol}>
            <View style={[st.topEyebrowRow, Boolean(headerRight) && (isNarrow ? st.topEyebrowRowWithRightNarrow : st.topEyebrowRowWithRight)]}>
              {useShortRibbonEyebrow ? (
                <PaperRibbon
                  tone={eyebrowRibbonTone}
                  notches="right"
                  size="xs"
                  label={eyebrow}
                  textStyle={st.eyebrowRibbonText}
                />
              ) : (
                <Text style={[st.levelId, { color: biomeInk }]} numberOfLines={1}>
                  {eyebrow}
                </Text>
              )}
            </View>
            <Text
              style={[
                st.levelName,
                Boolean(headerRight) && (isNarrow ? st.levelNameWithRightNarrow : st.levelNameWithRight),
                { fontSize: scaleText(isNarrow ? 15 : 18, textScale) },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {title}
            </Text>
            <View style={st.metaRow}>
              {displayHp ? (
                <PaperRibbon
                  testID={hpTestID}
                  tone="crimson"
                  notches="right"
                  size="xs"
                >
                  <CraftIcon name="swords" size={14} />
                  <Text style={st.hpRibbonText} numberOfLines={1}>
                    {displayHp}
                  </Text>
                </PaperRibbon>
              ) : subtitleTag ? (
                <Text style={subtitleStyle === 'practice' ? st.practiceTag : st.foeName} numberOfLines={1}>
                  {subtitleTag}
                </Text>
              ) : null}
              {metaExtra}
            </View>
            {taunt ? (
              <TauntQuoteRibbon taunt={taunt} fontSize={scaleText(9.6, textScale)} />
            ) : null}
          </View>
        </View>
      </View>

      {/* Non-sage biomes keep standalone diagonal plaid washi tape */}
      {!isSageHeader && (
        <WashiTape
          variant="plaid"
          angle={-26}
          width={70}
          height={18}
          opacity={0.82}
          style={st.headerCornerTape}
        />
      )}
    </View>
  );
};

export interface BriefingTabItem<T extends string> {
  id: T;
  label: string;
  /** Optional cel-shaded CraftIcon (preferred over monochrome `icon`). */
  craftIcon?: CraftIconName;
  /** Optional size override for `craftIcon`. */
  craftIconSize?: number;
  /** Legacy registered monochrome icon (backward-compatible). */
  icon?: IconName;
  testID?: string;
}

export function BattleBriefingTabs<T extends string>({
  tabs,
  activeTab,
  onSelectTab,
  compactLandscape = false,
  testID = 'preview-tabs',
}: {
  tabs: readonly BriefingTabItem<T>[];
  activeTab: T;
  onSelectTab: (tab: T) => void;
  resetKey?: string | number;
  compactLandscape?: boolean;
  testID?: string;
  indicatorTestID?: string;
}) {
  const manilaItems: ManilaTabItem[] = tabs.map(t => ({
    key: t.id,
    label: t.label,
    craftIcon: t.craftIcon,
    craftIconSize: t.craftIconSize,
    icon: t.icon,
    testID: t.testID,
  }));

  const handleSelect = useCallback(
    (key: string) => {
      if (key === activeTab) return;
      sfx('click');
      onSelectTab(key as T);
    },
    [activeTab, onSelectTab]
  );

  return (
    <View style={[st.tabBarWrap, compactLandscape && st.tabBarCompactLandscape]}>
      <ManilaTabs
        testID={testID}
        tabs={manilaItems}
        activeKey={activeTab}
        onSelect={handleSelect}
        variant="cream"
        compact={compactLandscape}
        style={st.manilaTabsBar}
      />
    </View>
  );
}

const condenseHeartsLabel = (raw: string): string => {
  const cleaned = raw
    .replace(/^Your Hearts:\s*/i, '')
    .replace(/\s*\([^)]*\)\s*/g, '')
    .trim();
  if (/refill automatically/i.test(cleaned)) return 'Refill';
  if (/can't lose/i.test(cleaned)) return '∞';
  return cleaned || raw;
};

export const BattleRulePill: React.FC<{
  icon?: IconName;
  customIcon?: React.ReactNode;
  text: string;
}> = ({ icon, customIcon, text }) => (
  <View style={st.rule}>
    {customIcon ?? (icon ? <Icon name={icon} size={14} color={INK} /> : null)}
    <Text style={st.ruleText} numberOfLines={1}>{text}</Text>
  </View>
);

export const BattleRulesStrip: React.FC<{
  primaryIcon: IconName;
  primaryText: string;
  heartsText: string;
  attributes: readonly AttributeName[];
  extraPills?: React.ReactNode;
  testID?: string;
}> = ({ primaryIcon, primaryText, heartsText, attributes, extraPills, testID }) => {
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW > 0 && winW < 360;
  const shortHearts = condenseHeartsLabel(heartsText);
  return (
    <View
      style={st.rulesRibbonWrap}
      testID={testID}
      accessibilityLabel={`${primaryText}, ${heartsText}, ${formatBattleAttributes(attributes)}`}
    >
      <View style={st.rulesNb3Host}>
        <NineSlicePlate
          source={NB3_BATTLE_UI_ASSETS.briefingRulesRibbon}
          slice={NB3_BATTLE_UI_SLICES.briefingRulesRibbon.slice}
          edgeWidth={isNarrow ? { top: 10, right: 18, bottom: 11, left: 18 } : NB3_BATTLE_UI_SLICES.briefingRulesRibbon.edgeWidth}
          style={st.rulesNb3Plate}
        />
        <View style={[st.rulesInner, isNarrow && st.rulesInnerNarrow]}>
          <View style={st.ruleItem}>
            {primaryIcon === 'lorc/archery-target' ? (
              <CraftIcon name="target" size={isNarrow ? 14 : 16} />
            ) : primaryIcon === 'lorc/stopwatch' ? (
              <CraftIcon name="stopwatch" size={isNarrow ? 14 : 16} />
            ) : (
              <Icon name={primaryIcon} size={13} color={PAPER.ink} noShadow />
            )}
            <Text style={[st.ruleText, isNarrow && st.ruleTextNarrow]} numberOfLines={1}>{primaryText}</Text>
          </View>
          <Text style={st.ruleDot}>•</Text>
          <View style={st.ruleItem}>
            <CraftIcon name="heart" size={isNarrow ? 13 : 15} />
            <Text style={[st.ruleText, isNarrow && st.ruleTextNarrow]} numberOfLines={1}>{shortHearts}</Text>
          </View>
          <Text style={st.ruleDot}>•</Text>
          <View style={st.ruleItem}>
            <CraftIcon name="shapes-trio" size={isNarrow ? 14 : 16} />
            <Text style={[st.ruleText, isNarrow && st.ruleTextNarrow]} numberOfLines={1}>{`${attributes.length} traits`}</Text>
          </View>
          {extraPills}
        </View>
      </View>
    </View>
  );
};

export const BattleGoalsHeader: React.FC<{
  title: string;
  hint?: string;
}> = ({ title, hint }) => (
  <View style={st.rewardsHeader}>
    <View style={st.rewardsTitleRow}>
      <Text style={BATTLE_BRIEFING_STYLES.section}>{title}</Text>
      <GoalsSparkles />
    </View>
    {hint ? <Text style={st.cumulativeHint}>{hint}</Text> : null}
  </View>
);

export const BattleGoalCard: React.FC<{
  leading: React.ReactNode;
  text: string;
  subtext?: string | null;
  trailing?: React.ReactNode;
  done?: boolean;
  footer?: React.ReactNode;
  testID?: string;
}> = ({ leading, text, subtext, trailing, done = false, footer, testID }) =>
  done ? (
    <PaperSurface
      testID={testID}
      tone="creamDeep"
      elevation="none"
      radius={10}
      borderWidth={1}
      borderColor="#D8CAB4"
      contentStyle={st.goal}
    >
      <View style={st.goalTop}>
        {leading}
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={[st.goalText, st.goalTextDone]}>{text}</Text>
          {subtext ? <Text style={st.goalSubtext}>{subtext}</Text> : null}
        </View>
        {trailing}
      </View>
      {footer ? <View style={st.goalRewards}>{footer}</View> : null}
    </PaperSurface>
  ) : (
    <View testID={testID} style={st.goalNb3Host}>
      <NineSlicePlate
        source={NB3_BATTLE_UI_ASSETS.briefingGoalCard}
        slice={NB3_BATTLE_UI_SLICES.briefingGoalCard.slice}
        edgeWidth={NB3_BATTLE_UI_SLICES.briefingGoalCard.edgeWidth}
        style={st.goalNb3Plate}
      />
      <View style={st.goal}>
        <View style={st.goalTop}>
          {leading}
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Text style={st.goalText}>{text}</Text>
            {subtext ? <Text style={st.goalSubtext}>{subtext}</Text> : null}
          </View>
          {trailing}
        </View>
        {footer ? <View style={st.goalRewards}>{footer}</View> : null}
      </View>
    </View>
  );

export interface LoadoutSummarySlot {
  key: string | number;
  testID?: string;
  weapon?: Weapon;
  accessibleEmptyLabel?: string;
  onPress?: () => void;
}

export const BattleLoadoutSummaryCard: React.FC<{
  fighter: CharacterName;
  scalingPassive?: ScalingPassiveId | null;
  subtitle?: string;
  ctaLabel?: string;
  onOpenLoadout: () => void;
  showPassives?: boolean;
  slots?: readonly LoadoutSummarySlot[];
  synergies?: readonly SynergyBeltLink[];
  showEvolutionStatus?: boolean;
  armedEvoCount?: number;
  testID?: string;
  headTestID?: string;
  passivesTestID?: string;
  slotsTestID?: string;
  synergiesTestID?: string;
}> = ({
  fighter,
  scalingPassive,
  subtitle = 'Tap Weapon Belt to swap',
  ctaLabel = 'Weapon Belt ›',
  onOpenLoadout,
  showPassives = true,
  slots = [],
  synergies = [],
  showEvolutionStatus = false,
  armedEvoCount = 0,
  testID = 'preview-loadout-summary',
  headTestID = 'preview-open-loadout',
  passivesTestID = 'preview-passives',
  slotsTestID = 'preview-charm-slots',
  synergiesTestID,
}) => {
  const fighterDef = getFighter(fighter);
  const stance = getScalingPassive(scalingPassive);
  return (
    <PaperSurface
      testID={testID}
      tone="creamDeep"
      stitched
      stitchInset={3.5}
      radius={12}
      elevation="sm"
      borderColor="#CEBC9E"
      contentStyle={st.summaryCard}
    >
      <TouchableOpacity
        testID={headTestID}
        onPress={() => {
          sfx('click');
          onOpenLoadout();
        }}
        activeOpacity={0.85}
        style={st.summaryHead}
        accessibilityRole="button"
        accessibilityLabel={`Open ${fighter}'s weapon belt`}
      >
        <FighterAvatar character={fighter} size={48} mood="idle" animate={false} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.summaryTitle} numberOfLines={1}>
            {fighter}
          </Text>
          <Text style={st.summaryHint} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <View style={st.summaryCta}>
          <View pointerEvents="none" style={st.summaryCtaStitch} />
          <Text style={st.summaryCtaText}>{ctaLabel}</Text>
        </View>
      </TouchableOpacity>

      {showPassives && (
        <View style={st.summaryPassives} testID={passivesTestID}>
          {fighterDef.passives.map(id => {
            const p = getPassive(id);
            return (
              <View key={id} style={st.summaryPassiveChip}>
                <PassiveCraftIcon icon={p.icon} size={13} color={PAPER.ink} />
                <Text style={st.summaryPassiveText} numberOfLines={1}>
                  {p.name}
                </Text>
              </View>
            );
          })}
          {stance && (
            <View
              testID={`preview-scaling-passive-${stance.id}`}
              style={[st.summaryPassiveChip, st.summaryScalingChip, { borderColor: stance.accent ?? '#7C3AED' }]}
            >
              <PassiveCraftIcon icon={stance.icon} size={13} color={stance.accent ?? '#7C3AED'} />
              <Text style={[st.summaryPassiveText, { color: stance.accent ?? '#5B21B6' }]} numberOfLines={1}>
                {stance.name}
              </Text>
            </View>
          )}
        </View>
      )}

      {slots.length > 0 && (
        <View style={st.slotRow} testID={slotsTestID}>
          {slots.map(slot =>
            slot.weapon ? (
              <TouchableOpacity
                key={slot.key}
                testID={slot.testID}
                onPress={slot.onPress ?? onOpenLoadout}
                hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                style={[st.slot, st.slotSmall, st.slotEquippedBase]}
                accessibilityLabel={`${slot.weapon.name} equipped`}
              >
                <WeaponAvatar weapon={slot.weapon} size={28} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                key={slot.key}
                testID={slot.testID}
                onPress={slot.onPress ?? onOpenLoadout}
                hitSlop={{ top: 5, bottom: 5, left: 5, right: 5 }}
                style={[st.slot, st.slotSmall]}
                accessibilityLabel={slot.accessibleEmptyLabel ?? 'Empty weapon slot'}
              >
                <Text style={st.slotEmpty}>+</Text>
              </TouchableOpacity>
            )
          )}
        </View>
      )}

      {(synergies.length > 0 || showEvolutionStatus) && (
        <View style={{ gap: 5 }} testID={synergiesTestID}>
          {synergies.length > 0 && <SynergySummaryChips links={synergies} />}
          {showEvolutionStatus && (
            <Text style={st.summaryEvo}>
              {armedEvoCount > 0
                ? `${armedEvoCount} weapon evolution${armedEvoCount === 1 ? '' : 's'} ready`
                : 'No evolution ready yet'}
            </Text>
          )}
        </View>
      )}
    </PaperSurface>
  );
};

export const BattleBriefingFooter: React.FC<{
  statusBanner?: React.ReactNode;
  compactLandscape?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ statusBanner, compactLandscape = false, style, children }) => (
  <View style={[st.footer, compactLandscape && st.footerCompactLandscape, style]}>
    <PaperTextureLayer tone="kraft" opacity={0.4} blendMode="multiply" />
    <View pointerEvents="none" style={st.footerStitchTop} />
    {statusBanner}
    <View style={st.footerActions}>{children}</View>
  </View>
);

const st = StyleSheet.create({
  headerOuter: {
    position: 'relative',
    marginBottom: 2,
  },
  headerPeekingEdge: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: -2.5,
    height: 9,
    borderRadius: 6,
    backgroundColor: PAPER.cream,
    borderWidth: 1,
    borderColor: '#C9B596',
    transform: [{ rotate: '0.6deg' }],
  },
  header: {
    position: 'relative',
    paddingHorizontal: 9,
    paddingTop: 8,
    paddingBottom: 7,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(116, 134, 102, 0.42)',
    borderBottomWidth: 2.5,
    borderBottomColor: 'rgba(102, 118, 88, 0.48)',
    overflow: 'visible',
    zIndex: 6,
    ...PAPER_SHADOW.sm,
  },
  headerSageNb3: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 11,
    paddingTop: 10,
    paddingBottom: 10,
    shadowOpacity: 0,
    elevation: 0,
  },
  headerSagePlate: {
    top: -8,
    left: -9,
    right: -4,
    bottom: -6,
    zIndex: 0,
  },
  headerBgClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 10.5,
    overflow: 'hidden',
  },
  headerTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.light,
    zIndex: 4,
  },
  headerCornerTape: {
    position: 'absolute',
    top: -6,
    left: -14,
    zIndex: 12,
  },
  compactHeaderOuter: {
    marginBottom: 2,
  },
  compactHeaderFloating: {
    marginBottom: 8,
    zIndex: 20,
  },
  compactHeaderNb3Host: {
    position: 'relative',
    overflow: 'visible',
  },
  compactHeaderNb3HostFloating: {
    ...PAPER_SHADOW.md,
  },
  compactHeaderPlate: {
    top: -3,
    left: -3,
    right: -3,
    bottom: -4,
    zIndex: 0,
  },
  compactHeaderCard: {
    position: 'relative',
    zIndex: 2,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  compactHeaderCardFloating: {
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  compactHeaderCardNarrow: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  headerInfoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2.5,
  },
  topEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  topEyebrowRowWithRight: {
    paddingRight: 84,
  },
  topEyebrowRowWithRightNarrow: {
    paddingRight: 66,
  },
  headerRightAbsolute: {
    position: 'absolute',
    top: 7,
    right: 9,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    zIndex: 14,
  },
  eyebrowRibbonText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  compactHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compactHeaderRowNarrow: { gap: 5 },
  compactTitleLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    flexWrap: 'nowrap',
  },
  levelId: {
    flex: 1,
    flexShrink: 1,
    marginRight: 4,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 1.1,
    fontSize: 11,
  },
  levelIdCompact: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 0.6,
    fontSize: 12,
    flexShrink: 1,
  },
  levelIdCompactNarrow: {
    fontSize: 11,
    letterSpacing: 0.3,
  },
  levelNameCompact: {
    flex: 1,
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  levelNameCompactNarrow: {
    fontSize: 13,
  },
  headerRightRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, flexShrink: 0 },
  headerRightRowCompact: { alignItems: 'center' },
  foeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, zIndex: 3 },
  foeStandeeWrap: {
    width: 78,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'visible',
  },
  foeStandeeWrapNarrow: {
    width: 62,
    height: 76,
  },
  foeBossStandee: {
    width: 94,
    height: 94,
    borderRadius: 47,
    backgroundColor: 'rgba(242, 199, 68, 0.35)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
  },
  foeEliteStandee: {
    borderRadius: 45,
    backgroundColor: 'rgba(91, 35, 51, 0.22)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.crimsonDark,
  },
  foePracticeStandee: {
    borderRadius: 45,
    backgroundColor: 'rgba(246, 227, 168, 0.45)',
  },
  foePortraitCompact: {
    width: 56,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'visible',
  },
  foePortraitCompactNarrow: {
    width: 44,
    height: 42,
  },
  foeCompactCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -4,
  },
  foeBossCompact: {
    borderRadius: 23,
    backgroundColor: 'rgba(242, 199, 68, 0.35)',
  },
  foeEliteCompact: {
    borderRadius: 23,
    backgroundColor: 'rgba(91, 35, 51, 0.18)',
  },
  foePracticeCompact: {
    borderRadius: 23,
    backgroundColor: 'rgba(246, 227, 168, 0.4)',
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  hpRibbonText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  hpRibbonTextCompact: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  practiceTag: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: PAPER.ink,
    opacity: 0.8,
  },
  levelName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '900',
    color: PAPER.ink,
  },
  levelNameWithRight: {
    paddingRight: 84,
  },
  levelNameWithRightNarrow: {
    paddingRight: 46,
  },
  foeName: { fontSize: 13, fontWeight: '700', color: PAPER.ink, opacity: 0.8 },
  tauntRibbonRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginTop: 1,
    ...PAPER_SHADOW.sm,
  },
  tauntRibbonBody: {
    position: 'relative',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1,
    borderColor: '#CFC0A4',
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
    paddingLeft: 5.5,
    paddingRight: 4,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  tauntRibbonText: {
    position: 'relative',
    zIndex: 2,
    color: PAPER.ink,
    fontWeight: '600',
    letterSpacing: -0.2,
    lineHeight: 13.5,
    opacity: 0.92,
    flexShrink: 1,
  },
  tauntRibbonNotch: {
    width: 8,
    justifyContent: 'center',
    marginLeft: -0.5,
    flexShrink: 0,
  },
  goalsSparkleWrap: {
    width: 24,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  tabBarWrap: {
    paddingTop: 2,
    paddingHorizontal: 3,
    marginBottom: -2,
    backgroundColor: 'transparent',
    zIndex: 14,
  },
  tabBarCompactLandscape: {
    paddingTop: 2,
  },
  manilaTabsBar: {
    paddingHorizontal: 4,
  },

  rulesRibbonWrap: {
    alignItems: 'stretch',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  rulesNb3Host: {
    position: 'relative',
    alignSelf: 'stretch',
    minHeight: 33,
    justifyContent: 'center',
  },
  rulesNb3Plate: {
    top: -3,
    left: -3,
    right: -3,
    bottom: -4,
    zIndex: 0,
  },
  rulesRibbon: {
    alignSelf: 'center',
    maxWidth: '100%',
  },
  rulesInner: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 11,
    paddingVertical: 5,
    paddingHorizontal: 26,
  },
  rulesInnerNarrow: {
    flexWrap: 'nowrap',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 16,
  },
  ruleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  ruleDot: {
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.kraftRim,
    opacity: 0.7,
  },
  rule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.creamDeep,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D8C7AE',
  },
  ruleText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontWeight: '800',
    fontSize: 11.5,
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  ruleTextNarrow: {
    fontSize: 10.5,
  },
  attrIconRow: { flexDirection: 'row', gap: 1.5 },

  rewardsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 0,
  },
  rewardsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cumulativeHint: { fontSize: 11, fontWeight: '700', color: PAPER.teal },
  goalNb3Host: {
    position: 'relative',
    overflow: 'visible',
  },
  goalNb3Plate: {
    top: -3,
    left: -3,
    right: -3,
    bottom: -4,
    zIndex: 0,
  },
  goal: {
    position: 'relative',
    zIndex: 2,
    gap: 3.5,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
  },
  goalTop: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  goalText: { fontFamily: BODY_FONT, fontWeight: '800', color: PAPER.ink, fontSize: 12.5 },
  goalTextDone: { opacity: 0.56 },
  goalSubtext: { fontSize: 11, fontWeight: '700', color: PAPER.teal },
  goalRewards: { flexDirection: 'row', gap: 4.5, flexWrap: 'wrap' },

  summaryCard: {
    padding: 11,
    gap: 8,
  },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  summaryTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  summaryHint: { fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  summaryCta: {
    position: 'relative',
    backgroundColor: PAPER.goldLight,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 10,
    paddingVertical: 5,
    ...PAPER_SHADOW.sm,
  },
  summaryCtaStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.4)',
  },
  summaryCtaText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.3,
  },
  summaryPassives: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  summaryPassiveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#D4C3A8',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  summaryScalingChip: {
    backgroundColor: '#FFF8DF',
    borderWidth: 1.5,
  },
  summaryPassiveText: { fontSize: 11, fontWeight: '800', color: PAPER.ink, flexShrink: 1 },
  summaryEvo: { fontSize: 11, fontWeight: '800', color: TONE.combo },
  slotRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  slot: {
    width: 42,
    height: 42,
    borderRadius: 9,
    borderWidth: 1.75,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.kraftLight,
    position: 'relative',
  },
  slotSmall: { width: 38, height: 38 },
  slotEquippedBase: {
    borderColor: '#3D8C57',
    borderStyle: 'solid',
    backgroundColor: PAPER.cream,
    borderBottomWidth: 2.5,
    ...PAPER_SHADOW.sm,
  },
  slotEmpty: { color: PAPER.kraftRim, fontWeight: '900', fontSize: 18 },

  footer: {
    position: 'relative',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    borderTopWidth: 1.5,
    borderTopColor: '#D2BC99',
    backgroundColor: '#ECDFC7',
    overflow: 'visible',
  },
  footerStitchTop: {
    position: 'absolute',
    top: 3,
    left: 10,
    right: 10,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 86, 52, 0.34)',
    zIndex: 2,
  },
  footerCompactLandscape: { paddingHorizontal: 12, paddingVertical: 7 },
  footerActions: { position: 'relative', zIndex: 3, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
