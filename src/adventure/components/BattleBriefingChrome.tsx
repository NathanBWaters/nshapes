/**
 * Shared Before-Battle UI Chrome reused across Adventure Mode (`LevelPreview`)
 * AND Starfall Summit (`SpireEncounterPreview`).
 *
 * Centralizes the header, gliding folder-tab bar, rule pills, goal/challenge
 * cards, loadout summary strip, and sticky footer so visual restyles apply
 * identically across both modes.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { sfx } from '@/audio';
import type { AttributeName, CharacterName, Weapon } from '@/types';
import { COLORS } from '@/utils/colors';
import { SPRING } from '@/utils/motion';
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
  bodyScroll: { flexShrink: 1, minHeight: 0 },
  body: { padding: 16, gap: 12 },
  bodyCompactLandscape: { padding: 10, gap: 8 },
  section: { fontWeight: '900', letterSpacing: 2, fontSize: 12, color: INK, marginTop: 4 },
  bubble: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 2,
    borderColor: INK,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginLeft: 20,
  },
  bubbleInline: { marginLeft: 0, alignSelf: 'stretch' },
  bubbleText: { fontStyle: 'italic', color: INK, fontSize: 13 },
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
}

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
}) => {
  const textScale = useTextScale();
  const reaction = foeCue > 0 ? { type: 'entrance' as const, id: foeCue } : null;

  return (
    <View
      style={[
        st.header,
        compactLandscape && st.headerCompactLandscape,
        { backgroundColor: biomeSky },
      ]}
    >
      {compactLandscape ? (
        <View style={st.compactHeaderRow}>
          <View
            style={[
              st.foePortraitCompact,
              foeTone === 'boss' && st.foeBossCompact,
              foeTone === 'elite' && st.foeElite,
              foeTone === 'practice' && st.foePractice,
            ]}
          >
            <EnemyAvatar
              testID={enemyTestID}
              enemy={foe}
              size={34}
              mood={foeMood}
              reaction={reaction}
              lightweight={foeLightweight}
              interactive
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={st.compactTitleLine}>
              <Text style={[st.levelIdCompact, { color: biomeInk }]} numberOfLines={1}>
                {eyebrow}
              </Text>
              <Text style={st.levelNameCompact} numberOfLines={1}>
                {title}
              </Text>
            </View>
            <View style={st.metaRow}>
              {hpBadgeText ? (
                <View style={[st.enemyHpBadge, st.enemyHpBadgeCompact]} testID={hpTestID}>
                  <Icon name="lorc/crossed-swords" size={12} color="#991B1B" />
                  <Text style={st.enemyHpTextCompact} numberOfLines={1}>
                    {hpBadgeText}
                  </Text>
                </View>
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
      ) : (
        <>
          <View style={st.topEyebrowRow}>
            <Text style={[st.levelId, { color: biomeInk }]} numberOfLines={1}>
              {eyebrow}
            </Text>
            {headerRight && <View style={st.headerRightRow}>{headerRight}</View>}
          </View>
          <View style={st.foeRow}>
            <View
              style={[
                st.foePortrait,
                foeTone === 'boss' && st.foeBoss,
                foeTone === 'elite' && st.foeElite,
                foeTone === 'practice' && st.foePractice,
              ]}
            >
              <EnemyAvatar
                testID={enemyTestID}
                enemy={foe}
                size={foeTone === 'boss' ? 88 : 80}
                mood={foeMood}
                reaction={reaction}
                lightweight={foeLightweight}
                interactive
              />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
              <Text style={[st.levelName, { fontSize: scaleText(24, textScale) }]}>
                {title}
              </Text>
              <View style={st.metaRow}>
                {hpBadgeText ? (
                  <View style={st.enemyHpBadge} testID={hpTestID}>
                    <Icon name="lorc/crossed-swords" size={14} color="#991B1B" />
                    <Text style={st.enemyHpText}>{hpBadgeText}</Text>
                  </View>
                ) : subtitleTag ? (
                  <Text style={subtitleStyle === 'practice' ? st.practiceTag : st.foeName}>
                    {subtitleTag}
                  </Text>
                ) : null}
                {metaExtra}
              </View>
            </View>
          </View>
          {taunt ? (
            <View style={BATTLE_BRIEFING_STYLES.bubble}>
              <Text style={[BATTLE_BRIEFING_STYLES.bubbleText, { fontSize: scaleText(13, textScale) }]}>
                “{taunt}”
              </Text>
            </View>
          ) : null}
        </>
      )}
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
  resetKey,
  compactLandscape = false,
  testID = 'preview-tabs',
  indicatorTestID = 'preview-tab-indicator',
}: {
  tabs: readonly BriefingTabItem<T>[];
  activeTab: T;
  onSelectTab: (tab: T) => void;
  resetKey?: string | number;
  compactLandscape?: boolean;
  testID?: string;
  indicatorTestID?: string;
}) {
  const reduced = useReducedMotion();
  const [tabRects, setTabRects] = useState<Partial<Record<T, { x: number; width: number }>>>({});
  const tabIndicatorX = useSharedValue(0);
  const hasSnappedTabRef = useRef(false);

  const handleTabLayout = useCallback((tab: T, x: number, width: number) => {
    setTabRects(prev => {
      const cur = prev[tab];
      if (cur && Math.abs(cur.x - x) < 0.5 && Math.abs(cur.width - width) < 0.5) return prev;
      return { ...prev, [tab]: { x, width } };
    });
  }, []);

  useEffect(() => {
    hasSnappedTabRef.current = false;
  }, [resetKey]);

  const activeTabRect = tabRects[activeTab];
  const pillWidth = activeTabRect?.width ?? 0;

  useEffect(() => {
    if (!activeTabRect) return;
    if (!hasSnappedTabRef.current || reduced) {
      cancelAnimation(tabIndicatorX);
      tabIndicatorX.value = activeTabRect.x;
      hasSnappedTabRef.current = true;
      return;
    }
    tabIndicatorX.value = withSpring(activeTabRect.x, SPRING.snappy);
  }, [activeTabRect, reduced, tabIndicatorX]);

  useEffect(() => () => cancelAnimation(tabIndicatorX), [tabIndicatorX]);

  const tabIndicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tabIndicatorX.value }],
  }));

  return (
    <View style={[st.tabBar, compactLandscape && st.tabBarCompactLandscape]} testID={testID}>
      {pillWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          testID={indicatorTestID}
          style={[
            st.tabIndicatorPill,
            compactLandscape && st.tabIndicatorPillCompact,
            { width: pillWidth },
            tabIndicatorStyle,
          ]}
        />
      )}
      {tabs.map(t => {
        const selected = activeTab === t.id;
        return (
          <TouchableOpacity
            key={t.id}
            testID={t.testID}
            disabled={selected}
            onLayout={e => handleTabLayout(t.id, e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
            onPress={() => {
              sfx('click');
              onSelectTab(t.id);
            }}
            style={[
              st.tabBtn,
              compactLandscape && st.tabBtnCompactLandscape,
              selected
                ? pillWidth > 0
                  ? st.tabBtnActiveOverPill
                  : st.tabBtnActive
                : pillWidth > 0
                  ? st.tabBtnInactiveOverPill
                  : st.tabBtnInactive,
            ]}
            activeOpacity={0.85}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled: selected }}
          >
            <Icon name={t.icon} size={14} color={selected ? INK : '#57534E'} noShadow />
            <Text style={[st.tabBtnText, !selected && st.tabBtnTextInactive]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export const BattleRulePill: React.FC<{
  icon?: IconName;
  customIcon?: React.ReactNode;
  text: string;
}> = ({ icon, customIcon, text }) => (
  <View style={st.rule}>
    {customIcon ?? (icon ? <Icon name={icon} size={18} color={INK} /> : null)}
    <Text style={st.ruleText}>{text}</Text>
  </View>
);

export const BattleRulesStrip: React.FC<{
  primaryIcon: IconName;
  primaryText: string;
  heartsText: string;
  attributes: readonly AttributeName[];
  extraPills?: React.ReactNode;
  testID?: string;
}> = ({ primaryIcon, primaryText, heartsText, attributes, extraPills, testID }) => (
  <View style={st.rules} testID={testID}>
    <BattleRulePill icon={primaryIcon} text={primaryText} />
    <BattleRulePill customIcon={<Heart size={16} />} text={heartsText} />
    <BattleRulePill
      customIcon={
        <View style={st.attrIconRow}>
          {attributes.map(a => (
            <Icon key={a} name={BATTLE_ATTR_ICONS[a]} size={14} color={INK} />
          ))}
        </View>
      }
      text={formatBattleAttributes(attributes)}
    />
    {extraPills}
  </View>
);

export const BattleGoalsHeader: React.FC<{
  title: string;
  hint?: string;
}> = ({ title, hint }) => (
  <View style={st.rewardsHeader}>
    <Text style={BATTLE_BRIEFING_STYLES.section}>{title}</Text>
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
  <View style={[st.goal, done && st.goalDone]} testID={testID}>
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
    <View style={st.summaryCard} testID={testID}>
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
          <Text style={st.summaryCtaText}>{ctaLabel}</Text>
        </View>
      </TouchableOpacity>

      {showPassives && (
        <View style={st.summaryPassives} testID={passivesTestID}>
          {fighterDef.passives.map(id => {
            const p = getPassive(id);
            return (
              <View key={id} style={st.summaryPassiveChip}>
                <Icon name={p.icon} size={13} color={INK} />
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
    </View>
  );
};

export const BattleBriefingFooter: React.FC<{
  statusBanner?: React.ReactNode;
  compactLandscape?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ statusBanner, compactLandscape = false, style, children }) => (
  <View style={[st.footer, compactLandscape && st.footerCompactLandscape, style]}>
    {statusBanner}
    <View style={st.footerActions}>{children}</View>
  </View>
);

const st = StyleSheet.create({
  header: {
    padding: 16,
    gap: 10,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  headerCompactLandscape: { paddingHorizontal: 12, paddingVertical: 6, gap: 0 },
  topEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  compactHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compactTitleLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexWrap: 'nowrap',
  },
  levelId: {
    flex: 1,
    flexShrink: 1,
    marginRight: 6,
    fontWeight: '900',
    letterSpacing: 1.5,
    fontSize: 12,
  },
  levelIdCompact: { fontWeight: '900', letterSpacing: 1, fontSize: 10.5, flexShrink: 1 },
  levelNameCompact: { flex: 1, flexShrink: 1, fontSize: 15, fontWeight: '900', color: INK },
  headerRightRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  foeRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  foePortrait: {
    width: 98,
    height: 98,
    borderRadius: 49,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foePortraitCompact: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  foeBoss: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: COLORS.actionYellow,
  },
  foeBossCompact: { backgroundColor: COLORS.actionYellow },
  foeElite: { backgroundColor: '#5B2333', borderColor: COLORS.deepOnyx },
  foePractice: { backgroundColor: '#F6E3A8' },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  enemyHpBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEE2E2',
    borderWidth: 1.5,
    borderColor: '#DC2626',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  enemyHpBadgeCompact: { paddingHorizontal: 7, paddingVertical: 1.5, gap: 4 },
  enemyHpText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#991B1B',
    fontVariant: ['tabular-nums'],
  },
  enemyHpTextCompact: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
    color: '#991B1B',
    fontVariant: ['tabular-nums'],
  },
  practiceTag: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: INK,
    opacity: 0.8,
  },
  levelName: { fontSize: 24, fontWeight: '900', color: INK },
  foeName: { fontSize: 14, fontWeight: '700', color: INK, opacity: 0.8 },

  tabBar: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 0,
    backgroundColor: '#E5DFD5',
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  tabBarCompactLandscape: { paddingHorizontal: 10, paddingTop: 4 },
  tabIndicatorPill: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: -2,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    zIndex: 0,
  },
  tabIndicatorPillCompact: { top: 4 },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderWidth: 2,
    borderBottomWidth: 0,
    paddingHorizontal: 10,
  },
  tabBtnCompactLandscape: { minHeight: 32, paddingHorizontal: 8 },
  tabBtnActive: {
    backgroundColor: COLORS.canvasWhite,
    borderColor: INK,
    marginBottom: -2,
    paddingBottom: 2,
  },
  tabBtnActiveOverPill: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    marginBottom: -2,
    paddingBottom: 2,
    zIndex: 1,
  },
  tabBtnInactive: { backgroundColor: '#E5DFD5', borderColor: '#BDB5A8', marginBottom: 0 },
  tabBtnInactiveOverPill: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    marginBottom: 0,
    zIndex: 1,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.3,
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  tabBtnTextInactive: { color: '#57534E', fontWeight: '800' },

  rules: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  rule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.paperBeige,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
  },
  ruleText: { fontWeight: '800', fontSize: 13, color: INK },
  attrIconRow: { flexDirection: 'row', gap: 1 },

  rewardsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  cumulativeHint: { fontSize: 11.5, fontWeight: '700', color: '#0F766E' },
  goal: {
    gap: 6,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  goalDone: { backgroundColor: '#F4F1EC', borderColor: TONE.spentEdge },
  goalTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  goalText: { fontWeight: '800', color: INK, fontSize: 14 },
  goalTextDone: { opacity: 0.6 },
  goalSubtext: { fontSize: 11, fontWeight: '700', color: '#0F766E' },
  goalRewards: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },

  summaryCard: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
    padding: 10,
    gap: 8,
  },
  summaryHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  summaryTitle: { fontSize: 14, fontWeight: '900', color: INK, flexShrink: 1 },
  summaryHint: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.65, flexShrink: 1 },
  summaryCta: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  summaryCtaText: { fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.8 },
  summaryPassives: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  summaryPassiveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#C5BCB0',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  summaryScalingChip: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
  },
  summaryPassiveText: { fontSize: 11, fontWeight: '800', color: INK, flexShrink: 1 },
  summaryEvo: { fontSize: 11, fontWeight: '800', color: TONE.combo },
  slotRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  slot: {
    width: 42,
    height: 42,
    borderRadius: 8,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: TONE.spentEdge,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.paperBeige,
    position: 'relative',
  },
  slotSmall: { width: 38, height: 38 },
  slotEquippedBase: {
    borderColor: '#0F766E',
    borderStyle: 'solid',
    backgroundColor: '#ECFDF5',
  },
  slotEmpty: { color: TONE.spent, fontWeight: '900', fontSize: 18 },

  footer: {
    padding: 14,
    gap: 8,
    borderTopWidth: 2,
    borderTopColor: INK,
    backgroundColor: COLORS.paperBeige,
  },
  footerCompactLandscape: { paddingHorizontal: 12, paddingVertical: 7 },
  footerActions: { flexDirection: 'row', gap: 8 },
});
