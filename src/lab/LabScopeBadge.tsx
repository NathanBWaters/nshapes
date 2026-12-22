/**
 * Contraption Lab — Unified Run-Long vs Wave-Only Persistence Badge & Legend.
 *
 * Gives players instant (<1s) visual clarity on every Weapon, Relic, Fighter Passive,
 * Shop offer, Build card, and Match Breakdown row:
 *  - Gold `GROWS ALL RUN`: permanently stacks stronger across every floor.
 *  - Teal `ALL RUN`: permanent stat, Coin engine, or board rule active every wave.
 *  - Sky Blue `THIS WAVE`: gear stays equipped all run, but its board buildup resets each wave.
 */
import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { LAB_SCOPE_MAP, LAB_SCOPES } from './catalog';
import type { LabEffectScope } from './types';

export interface LabScopeBadgeProps {
  scope: LabEffectScope;
  compact?: boolean;
  testID?: string;
}

export const LabScopeBadge: React.FC<LabScopeBadgeProps> = memo(function LabScopeBadge({
  scope,
  compact = false,
  testID,
}) {
  const meta = LAB_SCOPE_MAP[scope];
  return (
    <View
      testID={testID}
      style={[
        st.pill,
        compact && st.pillCompact,
        { backgroundColor: meta.bg, borderColor: meta.border },
      ]}
    >
      <Icon name={meta.icon} size={compact ? 9 : 10.5} color={meta.color} noShadow />
      <Text style={[st.label, compact && st.labelCompact, { color: meta.color }]} numberOfLines={1}>
        {compact ? meta.short : meta.label}
      </Text>
    </View>
  );
});

export const LabScopeLegend: React.FC<{ testID?: string }> = memo(function LabScopeLegend({ testID }) {
  return (
    <View style={st.legendWrap} testID={testID ?? 'lab-scope-legend'}>
      <Text style={st.legendNote}>
        All weapons &amp; relics stay equipped all run — badges show what their effect carries:
      </Text>
      <View style={st.legendRow}>
        {LAB_SCOPES.map(s => (
          <View key={s.scope} style={st.legendItem}>
            <LabScopeBadge scope={s.scope} compact />
            <Text style={st.legendDesc}>
              {s.scope === 'run_grow'
                ? 'stacks across waves'
                : s.scope === 'run'
                  ? 'always on'
                  : 'resets next wave'}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
});

const st = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    borderRadius: 6,
    borderWidth: 1.2,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  pillCompact: {
    gap: 2.5,
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
  },
  label: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  labelCompact: {
    fontSize: 7.5,
    letterSpacing: 0.2,
  },
  legendWrap: {
    backgroundColor: '#FFFDF7',
    borderRadius: 10,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: '#D6C4A6',
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 4,
  },
  legendNote: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDesc: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '700',
    color: '#4E341B',
  },
});

export default LabScopeBadge;
