/**
 * Shared Before-Battle UI Chrome reused across Adventure Mode (`LevelPreview`)
 * AND Starfall Summit (`SpireEncounterPreview`).
 *
 * Centralizes the header, gliding folder-tab bar, rule pills, goal/challenge
 * cards, loadout summary strip, and sticky footer so visual restyles apply
 * identically across both modes.
 */
import React, { useCallback } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Path, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import {
  ManilaTabs,
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  WashiTape,
  type ManilaTabItem,
} from '@/components/papercraft';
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
import { SynergySummaryChips } from './SharedCards';
import { Heart, INK, TONE } from './ui';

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
  bodyScroll: { flexShrink: 1, minHeight: 0, backgroundColor: PAPER.cream },
  body: { paddingHorizontal: 14, paddingVertical: 8, gap: 7 },
  bodyCompactLandscape: { padding: 10, gap: 6 },
  section: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 1.2,
    fontSize: 11.5,
    color: PAPER.inkMuted,
    marginTop: 2,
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
    opacity: 0.86,
    fontSize: 12,
    lineHeight: 16,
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

/** Small swallowtail cream speech quote ribbon for enemy taunts (`t1_out_05.jpg`). */
const TauntQuoteRibbon: React.FC<{ taunt: string; fontSize: number }> = ({ taunt, fontSize }) => (
  <View style={st.tauntRibbonRow}>
    <View style={st.tauntRibbonBody}>
      <Text
        style={[BATTLE_BRIEFING_STYLES.bubbleText, st.tauntRibbonText, { fontSize }]}
        numberOfLines={2}
      >
        “{taunt}”
      </Text>
    </View>
    <View pointerEvents="none" style={st.tauntRibbonNotch}>
      <Svg width={10} height="100%" viewBox="0 0 10 22" preserveAspectRatio="none">
        <Path
          d="M 0 0 L 10 0 L 4 11 L 10 22 L 0 22 Z"
          fill={PAPER.cream}
          stroke="#D4C5AA"
          strokeWidth={1}
        />
        <Path d="M 0 1 L 2 1 L 2 21 L 0 21 Z" fill={PAPER.cream} />
      </Svg>
    </View>
  </View>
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
}) => {
  const textScale = useTextScale();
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
      <View style={st.compactHeaderOuter}>
        <PaperSurface
          tone="cream"
          stitched
          stitchInset={3.5}
          radius={13}
          elevation="sm"
          borderColor="#CEBC9E"
          contentStyle={st.compactHeaderCard}
        >
          <View style={st.compactHeaderRow}>
            <View
              style={[
                st.foePortraitCompact,
                foeTone === 'boss' && st.foeBossCompact,
                foeTone === 'elite' && st.foeEliteCompact,
                foeTone === 'practice' && st.foePracticeCompact,
              ]}
            >
              <EnemyAvatar
                testID={enemyTestID}
                enemy={foe}
                size={36}
                mood={foeMood}
                reaction={reaction}
                lightweight={foeLightweight}
                showStandeeBase={false}
                interactive
              />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <View style={st.compactTitleLine}>
                <Text style={[st.levelIdCompact, { color: PAPER.ink }]} numberOfLines={1}>
                  {eyebrow}
                </Text>
                <Text style={st.levelNameCompact} numberOfLines={1}>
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
                    icon="lorc/crossed-swords"
                    label={displayHp}
                    textStyle={st.hpRibbonTextCompact}
                  />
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
            {headerRight && <View style={st.headerRightRow}>{headerRight}</View>}
          </View>
        </PaperSurface>
      </View>
    );
  }

  return (
    <View style={st.headerOuter}>
      {/* Subtle peeking cream paper card edge tucked beneath the pastel header */}
      <View pointerEvents="none" style={st.headerPeekingEdge} />

      <View style={[st.header, { backgroundColor: biomeSky || PAPER.sageHeader }]}>
        <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" />
        <View pointerEvents="none" style={st.headerTopRim} />

        <View style={st.foeRow}>
          <View
            style={[
              st.foeStandeeWrap,
              foeTone === 'boss' && st.foeBossStandee,
              foeTone === 'elite' && st.foeEliteStandee,
              foeTone === 'practice' && st.foePracticeStandee,
            ]}
          >
            <EnemyAvatar
              testID={enemyTestID}
              enemy={foe}
              size={foeTone === 'boss' ? 62 : 56}
              mood={foeMood}
              reaction={reaction}
              lightweight={foeLightweight}
              showStandeeBase={false}
              interactive
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <View style={st.topEyebrowRow}>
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
              {headerRight && <View style={st.headerRightRow}>{headerRight}</View>}
            </View>
            <Text style={[st.levelName, { fontSize: scaleText(19, textScale) }]} numberOfLines={1}>
              {title}
            </Text>
            <View style={st.metaRow}>
              {displayHp ? (
                <PaperRibbon
                  testID={hpTestID}
                  tone="crimson"
                  notches="right"
                  size="xs"
                  icon="lorc/crossed-swords"
                  label={displayHp}
                  textStyle={st.hpRibbonText}
                />
              ) : subtitleTag ? (
                <Text style={subtitleStyle === 'practice' ? st.practiceTag : st.foeName} numberOfLines={1}>
                  {subtitleTag}
                </Text>
              ) : null}
              {metaExtra}
            </View>
            {taunt ? (
              <TauntQuoteRibbon taunt={taunt} fontSize={scaleText(11.5, textScale)} />
            ) : null}
          </View>
        </View>
      </View>

      {/* Diagonal pastel plaid washi tape pinning top-left corner (`t1_out_05.jpg`) */}
      <WashiTape
        variant="plaid"
        angle={-28}
        width={62}
        height={16}
        style={st.headerCornerTape}
      />
    </View>
  );
};

export interface BriefingTabItem<T extends string> {
  id: T;
  label: string;
  icon: IconName;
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
  const shortHearts = condenseHeartsLabel(heartsText);
  return (
    <View
      style={st.rulesRibbonWrap}
      testID={testID}
      accessibilityLabel={`${primaryText}, ${heartsText}, ${formatBattleAttributes(attributes)}`}
    >
      <PaperRibbon
        tone="cream"
        notches="both"
        stitched
        size="md"
        style={st.rulesRibbon}
      >
        <View style={st.rulesInner}>
          <View style={st.ruleItem}>
            <Icon name={primaryIcon} size={13} color={PAPER.ink} noShadow />
            <Text style={st.ruleText} numberOfLines={1}>{primaryText}</Text>
          </View>
          <Text style={st.ruleDot}>•</Text>
          <View style={st.ruleItem}>
            <Heart size={13} />
            <Text style={st.ruleText} numberOfLines={1}>{shortHearts}</Text>
          </View>
          <Text style={st.ruleDot}>•</Text>
          <View style={st.ruleItem}>
            <View style={st.attrIconRow}>
              {attributes.map(a => (
                <Icon key={a} name={BATTLE_ATTR_ICONS[a]} size={11} color={PAPER.ink} noShadow />
              ))}
            </View>
            <Text style={st.ruleText} numberOfLines={1}>{`${attributes.length} traits`}</Text>
          </View>
          {extraPills}
        </View>
      </PaperRibbon>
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
      <Icon name="delapouite/sparkles" size={14} color={PAPER.goldDark} noShadow />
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
}> = ({ leading, text, subtext, trailing, done = false, footer, testID }) => (
  <View style={[st.goal, !done && PAPER_SHADOW.sm, done && st.goalDone]} testID={testID}>
    <View style={st.goalTop}>
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={[st.goalText, done && st.goalTextDone]}>{text}</Text>
        {subtext ? <Text style={st.goalSubtext}>{subtext}</Text> : null}
      </View>
      {trailing}
    </View>
    {footer ? <View style={st.goalRewards}>{footer}</View> : null}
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
                <Icon name={p.icon} size={13} color={PAPER.ink} />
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
              <Icon name={stance.icon} size={13} color={stance.accent ?? '#7C3AED'} />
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
                <WeaponAvatar weapon={slot.weapon} size={24} />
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
    <View pointerEvents="none" style={st.footerStitchTop} />
    {statusBanner}
    <View style={st.footerActions}>{children}</View>
  </View>
);

const st = StyleSheet.create({
  headerOuter: {
    position: 'relative',
    marginBottom: 4,
  },
  headerPeekingEdge: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: -3,
    height: 10,
    borderRadius: 6,
    backgroundColor: PAPER.cream,
    borderWidth: 1,
    borderColor: '#C9B596',
    transform: [{ rotate: '0.7deg' }],
  },
  header: {
    position: 'relative',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(122, 98, 70, 0.36)',
    borderBottomWidth: 2.5,
    borderBottomColor: 'rgba(110, 86, 58, 0.44)',
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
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
    top: -4,
    left: -12,
    zIndex: 12,
  },
  compactHeaderOuter: {
    marginBottom: 4,
  },
  compactHeaderCard: {
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  topEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  eyebrowRibbonText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  compactHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
  levelNameCompact: {
    flex: 1,
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  headerRightRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  foeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 3 },
  foeStandeeWrap: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'visible',
  },
  foeBossStandee: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(242, 199, 68, 0.35)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
  },
  foeEliteStandee: {
    borderRadius: 32,
    backgroundColor: 'rgba(91, 35, 51, 0.22)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.crimsonDark,
  },
  foePracticeStandee: {
    borderRadius: 32,
    backgroundColor: 'rgba(246, 227, 168, 0.45)',
  },
  foePortraitCompact: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'visible',
  },
  foeBossCompact: {
    borderRadius: 20,
    backgroundColor: 'rgba(242, 199, 68, 0.35)',
  },
  foeEliteCompact: {
    borderRadius: 20,
    backgroundColor: 'rgba(91, 35, 51, 0.18)',
  },
  foePracticeCompact: {
    borderRadius: 20,
    backgroundColor: 'rgba(246, 227, 168, 0.4)',
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  hpRibbonText: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  hpRibbonTextCompact: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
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
    fontSize: 19,
    fontWeight: '900',
    color: PAPER.ink,
  },
  foeName: { fontSize: 13, fontWeight: '700', color: PAPER.ink, opacity: 0.8 },
  tauntRibbonRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginTop: 2,
    ...PAPER_SHADOW.sm,
  },
  tauntRibbonBody: {
    flexShrink: 1,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1,
    borderColor: '#D4C5AA',
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
    paddingLeft: 10,
    paddingRight: 22,
    paddingVertical: 3.5,
  },
  tauntRibbonText: {
    color: PAPER.ink,
    fontWeight: '600',
    opacity: 0.9,
  },
  tauntRibbonNotch: {
    width: 10,
    justifyContent: 'center',
    marginLeft: -1,
  },

  tabBarWrap: {
    paddingTop: 5,
    paddingHorizontal: 4,
    backgroundColor: 'transparent',
    zIndex: 5,
  },
  tabBarCompactLandscape: {
    paddingTop: 3,
  },
  manilaTabsBar: {
    paddingHorizontal: 4,
  },

  rulesRibbonWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 1,
  },
  rulesRibbon: {
    alignSelf: 'center',
    maxWidth: '100%',
  },
  rulesInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 5,
    paddingVertical: 2,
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
  attrIconRow: { flexDirection: 'row', gap: 1.5 },

  rewardsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  rewardsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cumulativeHint: { fontSize: 11, fontWeight: '700', color: PAPER.teal },
  goal: {
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 11,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#DDD0BA',
    borderBottomColor: '#CBB89A',
    backgroundColor: PAPER.cream,
  },
  goalDone: {
    backgroundColor: PAPER.creamDeep,
    borderColor: '#D6C8B2',
    borderBottomWidth: 1.5,
  },
  goalTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  goalText: { fontFamily: BODY_FONT, fontWeight: '800', color: PAPER.ink, fontSize: 13 },
  goalTextDone: { opacity: 0.56 },
  goalSubtext: { fontSize: 11, fontWeight: '700', color: PAPER.teal },
  goalRewards: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },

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
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    borderTopWidth: 1.5,
    borderTopColor: '#D6C4A5',
    backgroundColor: PAPER.creamDeep,
  },
  footerStitchTop: {
    position: 'absolute',
    top: 3,
    left: 10,
    right: 10,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(92, 68, 44, 0.24)',
  },
  footerCompactLandscape: { paddingHorizontal: 12, paddingVertical: 7 },
  footerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
