/**
 * Shared pre-battle Set-Parry briefing card.
 *
 * Reused in Adventure Mode (`LevelPreview.tsx`), in-fight `HudInspector.tsx`,
 * and Starfall Spire (`SpireEncounterPreview.tsx`) so players ALWAYS know the
 * foe's telegraphed strike and Counter-Set requirement up front before fighting.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
  testID?: string;
}

const shortPenaltyLabel = (spec: ParrySpec): string => {
  const full = parryPenaltyText(spec.penalty, spec.penaltyAmount);
  if (spec.penalty === 'heart') return `-${spec.penaltyAmount ?? 1}♥`;
  if (spec.penalty === 'time') return `-${spec.penaltyAmount ?? 8}s`;
  if (spec.penalty === 'glancing') return 'glancing';
  return full.replace(/^Unparried:\s*/i, '').replace('non-lethal', "won't KO");
};

const ParryPreviewCard: React.FC<Props> = ({ spec, compact = false, isNew = false, testID = 'preview-parry-card' }) => {
  const colorblind = useColorblind();
  const meta = formatParryCounterMeta(spec.counter, colorblind);
  const isSpecific = spec.counter.kind !== 'any';
  const windupSec = Math.round(spec.windupMs / 1000);
  const penaltyShort = shortPenaltyLabel(spec);
  const staggerBonusPct = Math.round((PARRY_RULES.staggerDamageMult - 1) * 100);
  const staggerBonusLabel = `+${staggerBonusPct}% and +${PARRY_RULES.staggerFlatBonus} bonus damage`;

  return (
    <View testID={testID} style={[st.box, isSpecific && st.boxSpecific, compact && st.boxCompact]}>
      <View style={st.headerRow}>
        <View style={st.titleGroup}>
          <Icon name={spec.icon} size={15} color={meta.color} noShadow />
          {isNew && (
            <View testID="parry-new-badge" style={st.newPill}>
              <Text style={st.newPillText}>NEW</Text>
            </View>
          )}
          <Text style={st.title} numberOfLines={1}>
            {spec.attackName}
          </Text>
          <Text style={st.metaInline} numberOfLines={1}>
            · {windupSec}s · {penaltyShort}
          </Text>
        </View>
        <View style={[st.counterPill, { borderColor: meta.color }]}>
          <Icon name={meta.icon} size={12} color={meta.color} noShadow />
          <Text style={[st.counterPillText, { color: meta.color }]} numberOfLines={1}>
            COUNTER: {meta.shortLabel}
          </Text>
        </View>
      </View>

      <Text style={[st.helperText, isSpecific && st.helperTextSpecific]}>
        Match inside the Gold Zone for a PERFECT Parry — stuns the enemy so your next hits deal {staggerBonusLabel}!
      </Text>
    </View>
  );
};

const st = StyleSheet.create({
  box: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  boxSpecific: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  boxCompact: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  newPill: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  newPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  metaInline: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#991B1B',
    fontVariant: ['tabular-nums'],
  },
  counterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: COLORS.canvasWhite,
  },
  counterPillText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  helperText: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '700',
    color: '#78350F',
  },
  helperTextSpecific: {
    color: '#7F1D1D',
  },
});

export default ParryPreviewCard;
