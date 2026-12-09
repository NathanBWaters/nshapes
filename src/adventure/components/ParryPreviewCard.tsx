/**
 * Shared pre-battle Set-Parry briefing row.
 *
 * Reused in Adventure Mode (`LevelPreview.tsx`), in-fight `HudInspector.tsx`,
 * and Starfall Summit (`SpireEncounterPreview.tsx` / `SpireMap.tsx`) so players
 * ALWAYS know the foe's telegraphed strike and Counter requirement up front.
 *
 * Progressive disclosure:
 *   - First encounter (`isNew === true`): starts expanded with a warm highlight
 *     and 1 concise onboarding reminder.
 *   - Returning players (`isNew === false`): collapses to a calm 1-line warm
 *     parchment row (`~42px` tall) that expands smoothly on tap.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { sfx } from '@/audio';
import Icon from '@/components/Icon';
import { CraftIcon, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import type { ParrySpec } from '../types';
import { PARRY_RULES, parryPenaltyText } from '../data/parry';
import { INK } from './ui';

interface Props {
  spec: ParrySpec;
  compact?: boolean;
  /** True on a player's first-ever Timing Parry or specific Counter-Parry fight */
  isNew?: boolean;
  /** Optional initial expanded override (defaults to `isNew`) */
  defaultExpanded?: boolean;
  testID?: string;
}

const shortPenaltyLabel = (spec: ParrySpec): string => {
  const full = parryPenaltyText(spec.penalty, spec.penaltyAmount);
  if (spec.penalty === 'heart') return `−${spec.penaltyAmount ?? 1}♥`;
  if (spec.penalty === 'time') return `−${spec.penaltyAmount ?? 8}s`;
  if (spec.penalty === 'glancing') return 'glancing';
  return full.replace(/^Unparried:\s*/i, '').replace('non-lethal', "won't KO");
};

const formatCounterAction = (label: string): string => {
  const trimmed = label.trim();
  const article = /^[aeiou]/i.test(trimmed) ? 'an' : 'a';
  return /match$/i.test(trimmed)
    ? `Make ${article} ${trimmed}`
    : `Make ${article} ${trimmed} match`;
};

const parryCraftIconFor = (iconName: string): CraftIconName | null => {
  if (/fire|flame|ember|inferno|burn/i.test(iconName)) return 'flame';
  if (/sword|blade|claw|slash|swipe|fang/i.test(iconName)) return 'swords';
  if (/shield|guard|aegis/i.test(iconName)) return 'shield';
  if (/skull|death/i.test(iconName)) return 'skull';
  if (/eye|gaze/i.test(iconName)) return 'eye';
  return null;
};

const ParryPreviewCard: React.FC<Props> = ({
  spec,
  compact = false,
  isNew = false,
  defaultExpanded,
  testID = 'preview-parry-card',
}) => {
  const colorblind = useColorblind();
  const initialOpen = defaultExpanded ?? isNew;
  const [expanded, setExpanded] = useState<boolean>(initialOpen);

  useEffect(() => {
    setExpanded(defaultExpanded ?? isNew);
  }, [defaultExpanded, isNew, spec.attackName]);

  const meta = formatParryCounterMeta(spec.counter, colorblind);
  const isSpecific = spec.counter.kind !== 'any';
  const windupSec = Math.round(spec.windupMs / 1000);
  const penaltyShort = shortPenaltyLabel(spec);
  const staggerBonusPct = Math.round((PARRY_RULES.staggerDamageMult - 1) * 100);
  const helperCopy = isSpecific
    ? `${formatCounterAction(meta.label)} during wind-up to Parry — Gold Zone stuns (+${staggerBonusPct}% & +${PARRY_RULES.staggerFlatBonus} bonus damage)!`
    : `Match inside the Gold Zone for a PERFECT Parry — stuns the enemy so your next hits deal +${staggerBonusPct}% and +${PARRY_RULES.staggerFlatBonus} bonus damage!`;

  const craftIcon = parryCraftIconFor(spec.icon);

  return (
    <TouchableOpacity
      testID={testID}
      onPress={() => {
        sfx('click');
        setExpanded(v => !v);
      }}
      activeOpacity={0.82}
      hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${spec.attackName}, ${windupSec} seconds, ${penaltyShort}, Counter: ${meta.shortLabel}. Tap to ${expanded ? 'hide' : 'show'} parry details`}
      style={[st.card, isNew && st.cardNew, compact && st.cardCompact]}
    >
      <PaperTextureLayer tone="cream" opacity={0.38} borderRadius={10} />
      <View pointerEvents="none" style={st.cardTopRim} />
      {isNew && <View pointerEvents="none" style={st.cardNewStitch} />}
      <View style={st.headerRow}>
        <View style={st.leftCol}>
          <View style={st.titleLine}>
            {craftIcon ? (
              <CraftIcon name={craftIcon} size={16} />
            ) : (
              <Icon name={spec.icon} size={15} color={meta.color} noShadow />
            )}
            {isNew && (
              <View testID="parry-new-badge" style={st.newPill}>
                <Text style={st.newPillText}>NEW</Text>
              </View>
            )}
            <Text style={st.title} numberOfLines={1}>
              {spec.attackName}
            </Text>
          </View>
          <Text style={st.metaSub} numberOfLines={1}>
            {windupSec}s · {penaltyShort}
          </Text>
        </View>

        <View style={st.rightGroup}>
          <View
            style={[
              st.counterPill,
              isSpecific
                ? { borderColor: meta.color, backgroundColor: PAPER.cream }
                : st.counterPillGold,
            ]}
          >
            <PaperTextureLayer tone="cream" opacity={0.24} borderRadius={6} />
            <View
              pointerEvents="none"
              style={[
                st.counterPillStitch,
                { borderColor: isSpecific ? 'rgba(92, 68, 44, 0.28)' : 'rgba(138, 96, 18, 0.50)' },
              ]}
            />
            <Text
              style={[
                st.counterPillText,
                { color: isSpecific ? meta.color : PAPER.ink },
              ]}
              numberOfLines={1}
            >
              COUNTER: {meta.shortLabel}
            </Text>
          </View>
        </View>
      </View>

      {expanded && (
        <View style={st.detailWrap}>
          <Text style={st.helperText}>{helperCopy}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const st = StyleSheet.create({
  card: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#CBB592',
    borderBottomColor: '#AC926B',
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 42,
    justifyContent: 'center',
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  cardTopRim: {
    position: 'absolute',
    top: 0,
    left: 2,
    right: 2,
    height: 1.2,
    backgroundColor: PAPER_RIM.light,
  },
  cardNew: {
    backgroundColor: '#FFF9E4',
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
    ...PAPER_SHADOW.md,
  },
  cardNewStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(182, 132, 24, 0.45)',
  },
  cardCompact: {
    paddingHorizontal: 8,
    paddingVertical: 6.5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 5,
  },
  leftCol: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 100,
    gap: 1.5,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  newPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  newPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.4,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.1,
    color: PAPER.ink,
    flexShrink: 1,
  },
  metaSub: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
    paddingLeft: 20,
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
    maxWidth: '100%',
  },
  counterPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    paddingHorizontal: 8.5,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  counterPillGold: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
  },
  counterPillStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 4.5,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  counterPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  detailWrap: {
    marginTop: 7,
    paddingTop: 7,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#D6C4A8',
  },
  helperText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
});

export default ParryPreviewCard;
