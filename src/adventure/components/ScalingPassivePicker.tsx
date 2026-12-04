/**
 * Shared 1-of-3 Late-Term Scaling Passive ("Scaling Stance") selector.
 *
 * Reused across Adventure Camp (`SkillTree.tsx`), Starfall Summit (`SpireFighterPicker.tsx`),
 * and any fighter loadout surface so the player can inspect & freely swap strictly 1 active
 * late-term scaling stance per fighter with zero clutter and crystal-clear lock/active states.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from '@/components/Icon';
import { sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import type { CharacterName } from '@/types';
import type { ScalingPassiveDef, ScalingPassiveId } from '../types';
import {
  SCALING_PASSIVE_UNLOCK_STARS,
  isScalingPassiveUnlocked,
  scalingPassivesForFighter,
} from '../data/passives';
import { SYNERGY_ATTR_META } from '../ui/synergyMeta';
import { INK } from './ui';

const STANCE_ROMAN = ['I', 'II', 'III'] as const;

export interface ScalingPassivePickerProps {
  fighter: CharacterName;
  activeId: ScalingPassiveId | null;
  /** Total campaign stars earned (ignored when `allUnlocked` is true, e.g. Starfall Summit / Practice). */
  starsEarned?: number;
  /** True in Starfall Summit & Practice Sandbox so all 3 stances are immediately selectable. */
  allUnlocked?: boolean;
  /** Compact visual density for pre-run setup cards. */
  compact?: boolean;
  /** Called when the player selects an unlocked stance. */
  onSelect: (id: ScalingPassiveId) => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const StanceCard: React.FC<{
  def: ScalingPassiveDef;
  active: boolean;
  unlocked: boolean;
  compact: boolean;
  onPress: () => void;
}> = ({ def, active, unlocked, compact, onPress }) => {
  const accent = def.accent ?? '#7C3AED';
  return (
    <TouchableOpacity
      testID={`scaling-passive-option-${def.id}`}
      disabled={!unlocked}
      onPress={() => {
        if (!unlocked) return;
        sfx('click');
        onPress();
      }}
      activeOpacity={0.82}
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled: !unlocked }}
      accessibilityLabel={`${def.name}, Scaling Stance ${STANCE_ROMAN[def.slotIndex]}${
        active ? ', active' : unlocked ? ', available' : `, unlocks at ${def.unlockStars} stars`
      }. ${def.tagline}`}
      style={[
        st.card,
        compact && st.cardCompact,
        active && [st.cardActive, { borderColor: accent }],
        !unlocked && st.cardLocked,
      ]}
    >
      <View style={st.cardTop}>
        <View
          style={[
            st.iconBadge,
            compact && st.iconBadgeCompact,
            active && { backgroundColor: accent, borderColor: INK },
            !unlocked && st.iconBadgeLocked,
          ]}
        >
          <Icon
            name={unlocked ? def.icon : 'lorc/padlock'}
            size={compact ? 15 : 17}
            color={active ? COLORS.canvasWhite : unlocked ? INK : '#6B7280'}
            noShadow
          />
        </View>
        <View style={st.titleCol}>
          <View style={st.nameRow}>
            <Text style={[st.name, compact && st.nameCompact]} numberOfLines={1}>
              {def.name}
            </Text>
            {active ? (
              <View style={[st.statusPill, { backgroundColor: accent }]} testID={`scaling-passive-active-${def.id}`}>
                <Text style={st.statusPillText}>ACTIVE</Text>
              </View>
            ) : !unlocked ? (
              <View style={st.lockPill}>
                <Icon name="lorc/flat-star" size={10} color="#B45309" noShadow />
                <Text style={st.lockPillText}>{def.unlockStars}★</Text>
              </View>
            ) : (
              <View style={st.pickPill}>
                <Text style={st.pickPillText}>PICK</Text>
              </View>
            )}
          </View>
          <View style={st.synergyRow}>
            {def.synergyTags.map(tag => {
              const meta = SYNERGY_ATTR_META[tag];
              if (!meta) return null;
              return (
                <View
                  key={tag}
                  style={[st.synChip, { backgroundColor: meta.paleBg, borderColor: meta.color }]}
                >
                  <Icon name={meta.icon} size={10} color={meta.color} noShadow />
                  <Text style={st.synChipText} numberOfLines={1}>
                    {meta.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
      <Text style={[st.tagline, compact && st.taglineCompact, !unlocked && st.taglineLocked]}>
        {def.tagline}
      </Text>
    </TouchableOpacity>
  );
};

export const ScalingPassivePicker: React.FC<ScalingPassivePickerProps> = ({
  fighter,
  activeId,
  starsEarned = 0,
  allUnlocked = false,
  compact = false,
  onSelect,
  testID = 'scaling-passive-picker',
  style,
}) => {
  const stances = scalingPassivesForFighter(fighter);
  const firstUnlock = SCALING_PASSIVE_UNLOCK_STARS[0];
  const anyUnlocked = allUnlocked || starsEarned >= firstUnlock;

  if (!anyUnlocked) {
    return (
      <View testID={`${testID}-locked-teaser`} style={[st.teaser, style]}>
        <Icon name="lorc/crystal-shine" size={15} color="#7C3AED" noShadow />
        <Text style={st.teaserText}>
          <Text style={st.bold}>Scaling Stances</Text> unlock at {firstUnlock}★ (World 2) — pick 1 of 3 late-game paths for {fighter}.
        </Text>
      </View>
    );
  }

  return (
    <View testID={testID} style={[st.wrap, compact && st.wrapCompact, style]}>
      <View style={st.headerRow}>
        <View style={st.headerLeft}>
          <Icon name="lorc/crystal-shine" size={14} color="#7C3AED" noShadow />
          <Text style={st.eyebrow}>SCALING STANCE · PICK 1 OF 3</Text>
        </View>
        <Text style={st.hint}>Free swap</Text>
      </View>
      <View style={[st.list, compact && st.listCompact]}>
        {stances.map(def => {
          const unlocked = isScalingPassiveUnlocked(starsEarned, def.id, allUnlocked);
          const active = unlocked && activeId === def.id;
          return (
            <StanceCard
              key={def.id}
              def={def}
              active={active}
              unlocked={unlocked}
              compact={compact}
              onPress={() => onSelect(def.id)}
            />
          );
        })}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  bold: { fontWeight: '900' },
  teaser: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  teaserText: { flex: 1, fontSize: 12, lineHeight: 16, color: INK },
  wrap: {
    gap: 7,
    backgroundColor: '#FAF7F2',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#D6CFC4',
    padding: 10,
  },
  wrapCompact: { padding: 8, gap: 6 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1, minWidth: 0 },
  eyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#5B21B6',
    flexShrink: 1,
  },
  hint: { fontSize: 10.5, fontWeight: '700', color: INK, opacity: 0.6 },
  list: { gap: 7 },
  listCompact: { gap: 6 },
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: '#C9C2B8',
    padding: 9,
    gap: 6,
  },
  cardCompact: { padding: 7, gap: 4 },
  cardActive: {
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 4,
  },
  cardLocked: {
    backgroundColor: '#F3F4F6',
    borderColor: '#D1D5DB',
    borderBottomWidth: 2,
    opacity: 0.78,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconBadgeCompact: { width: 28, height: 28, borderRadius: 7 },
  iconBadgeLocked: { backgroundColor: '#E5E7EB', borderColor: '#9CA3AF' },
  titleCol: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  name: { flex: 1, flexShrink: 1, fontSize: 13.5, fontWeight: '900', color: INK },
  nameCompact: { fontSize: 12.5 },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: INK,
  },
  statusPillText: { fontSize: 9.5, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.5 },
  pickPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: '#A8A29E',
    backgroundColor: COLORS.paperBeige,
  },
  pickPillText: { fontSize: 9.5, fontWeight: '800', color: INK, letterSpacing: 0.4 },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
  },
  lockPillText: { fontSize: 10, fontWeight: '900', color: '#92400E', fontVariant: ['tabular-nums'] },
  synergyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  synChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  synChipText: { flexShrink: 1, fontSize: 10, fontWeight: '800', color: INK },
  tagline: { fontSize: 12, lineHeight: 16.5, color: INK, opacity: 0.9 },
  taglineCompact: { fontSize: 11.5, lineHeight: 15.5 },
  taglineLocked: { opacity: 0.65 },
});

export default ScalingPassivePicker;
