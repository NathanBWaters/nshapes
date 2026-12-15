/**
 * Live preview card for any reviewable item in the Feedback Deck / Quick Modal.
 * Weapons strictly reuse `WeaponExplainer.tsx` in full mode.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponArtIcon } from '@/components/papercraft';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { FighterPassivesList } from '@/adventure/components/SharedCards';
import { getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import { COLORS } from '@/utils/colors';
import type { FeedbackCatalogItem } from '../catalog';
import { fbSt, StatusPill } from './feedbackUi';

export interface FeedbackItemCardProps {
  item: FeedbackCatalogItem;
  compact?: boolean;
  hideRelated?: boolean;
}

const CardHeader: React.FC<{
  media: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: { label: string; bg: string; border: string; text: string };
}> = ({ media, title, subtitle, badge }) => (
  <View style={st.head}>
    {media}
    <View style={fbSt.flex1Col}>
      <View style={st.titleRow}>
        <Text style={st.title} numberOfLines={1}>{title}</Text>
        {badge ? <StatusPill {...badge} /> : null}
      </View>
      <Text style={st.subtitle} numberOfLines={1}>{subtitle}</Text>
    </View>
  </View>
);

export const FeedbackItemCard: React.FC<FeedbackItemCardProps> = ({ item, compact = false, hideRelated = false }) => {
  if (item.targetType === 'weapon' && item.weapon) {
    if (!compact) {
      return (
        <WeaponExplainer
          weapon={item.weapon} evolutionMode={hideRelated ? 'none' : 'preview'}
          allEvolutionsUnlocked defaultOpen={false} disableFeedbackLongPress
          testID={`feedback-deck-weapon-${item.targetId}`}
        />
      );
    }
    return (
      <View style={fbSt.card} testID={`feedback-preview-weapon-${item.targetId}`}>
        <CardHeader media={<WeaponArtIcon weaponId={item.weapon.id} fallbackIcon={item.weapon.icon} size={42} />} title={item.name} subtitle={item.subtitle} />
        <Text style={st.body}>{item.copyText}</Text>
      </View>
    );
  }

  if (item.targetType === 'evolution' && item.evolution) {
    const isOneShot = Boolean(item.evolution.oneShot);
    return (
      <View style={fbSt.card} testID={`feedback-preview-evolution-${item.targetId}`}>
        <CardHeader
          media={<View style={[st.iconBox, { backgroundColor: '#F5F3FF', borderColor: '#7C3AED' }]}><Icon name={item.icon} size={26} color="#6D28D9" noShadow /></View>}
          title={item.name}
          subtitle={item.parentName ? `${item.parentName} Evolution` : 'Weapon Evolution'}
          badge={isOneShot ? { label: 'One-Shot', bg: '#FEF3C7', border: '#D97706', text: '#92400E' } : { label: 'Permanent', bg: '#F5F3FF', border: '#7C3AED', text: '#6D28D9' }}
        />
        {item.conditionText ? (
          <View style={st.condRow}>
            <Icon name="lorc/crystal-shine" size={13} color="#7C3AED" noShadow />
            <Text style={st.condText}>{item.conditionText}</Text>
          </View>
        ) : null}
        <Text style={st.body}>{item.copyText}</Text>
        {!compact && item.synergyIds?.length ? (
          <View style={fbSt.rowWrap}>
            {item.synergyIds.slice(0, 5).map(id => {
              const meta = getSynergyAttrMeta(id);
              return (
                <View key={id} style={[st.synChip, { backgroundColor: meta.paleBg, borderColor: meta.color }]}>
                  <Icon name={meta.icon} size={11} color={meta.color} noShadow />
                  <Text style={st.synText}>{meta.label}</Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  }

  if (item.targetType === 'passive' && item.corePassive) {
    const p = item.corePassive;
    return (
      <View style={fbSt.card} testID={`feedback-preview-passive-${item.targetId}`}>
        <CardHeader
          media={<View style={[st.iconBox, { backgroundColor: COLORS.paperBeige, borderColor: '#7C3AED' }]}><Icon name={p.icon} size={24} color="#7C3AED" noShadow /></View>}
          title={p.name}
          subtitle={item.parentName ?? 'Fighter'}
          badge={{ label: 'PASSIVE', bg: '#F5F3FF', border: '#7C3AED', text: '#7C3AED' }}
        />
        <Text style={st.body}>{p.text}</Text>
      </View>
    );
  }

  if (item.targetType === 'fighter' && item.fighter) {
    return (
      <View style={fbSt.card} testID={`feedback-preview-fighter-${item.targetId}`}>
        <CardHeader
          media={<FighterAvatar character={item.fighter.name} size={compact ? 42 : 52} mood="idle" framed />}
          title={item.fighter.name}
          subtitle={item.subtitle}
        />
        <Text style={st.body}>{item.fighter.blurb}</Text>
        {!compact ? <FighterPassivesList fighter={item.fighter.name} compact /> : null}
      </View>
    );
  }

  return (
    <View style={fbSt.card}>
      <Text style={st.title}>{item.name}</Text>
      <Text style={st.body}>{item.copyText}</Text>
    </View>
  );
};

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: { width: 44, height: 44, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  title: { fontSize: 16, fontWeight: '900', color: COLORS.deepOnyx, flexShrink: 1 },
  subtitle: { fontSize: 12, fontWeight: '600', color: '#6E6257' },
  condRow: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FAF5FF', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  condText: { flex: 1, fontSize: 12.5, fontWeight: '700', color: '#5B21B6' },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.slateCharcoal },
  synChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, borderWidth: 1.5 },
  synText: { fontSize: 11, fontWeight: '700', color: COLORS.slateCharcoal },
});
