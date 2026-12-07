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
import { COLORS } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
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
      <View style={st.headerRow}>
        <View style={st.leftCol}>
          <View style={st.titleLine}>
            <Icon name={spec.icon} size={14} color={meta.color} noShadow />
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
          <View style={[st.counterPill, { borderColor: meta.color }]}>
            <Text style={[st.counterPillText, { color: meta.color }]} numberOfLines={1}>
              COUNTER: {meta.shortLabel}
            </Text>
          </View>
          <Text style={st.chevron} importantForAccessibility="no">
            {expanded ? '▴' : '▾'}
          </Text>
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
    backgroundColor: '#FAF7F2',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5DDD2',
    paddingHorizontal: 8,
    paddingVertical: 6.5,
    minHeight: 40,
    justifyContent: 'center',
  },
  cardNew: {
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: '#E6C27A',
  },
  cardCompact: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 4,
  },
  leftCol: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 100,
    gap: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  newPill: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 4,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  newPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.3,
  },
  title: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: -0.2,
    color: INK,
    flexShrink: 1,
  },
  metaSub: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B6258',
    fontVariant: ['tabular-nums'],
    paddingLeft: 18,
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
    maxWidth: '100%',
  },
  counterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.25,
    backgroundColor: COLORS.canvasWhite,
  },
  counterPillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  chevron: {
    fontSize: 11,
    fontWeight: '900',
    color: '#78716C',
  },
  detailWrap: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#EAE2D6',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '600',
    color: '#57534E',
  },
});

export default ParryPreviewCard;
