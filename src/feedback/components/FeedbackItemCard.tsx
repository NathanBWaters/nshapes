/**
 * Renders the live preview card for any reviewable item in the Feedback Deck
 * (Weapon -> strictly reuses `WeaponExplainer.tsx`; Evolution / Passive / Fighter
 * -> crisp matching Storybook cards).
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { FighterPassivesList } from '@/adventure/components/SharedCards';
import { scalingPassivesForFighter } from '@/adventure/data/passives';
import { getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import { COLORS, RADIUS } from '@/utils/colors';
import type { FeedbackCatalogItem } from '../catalog';

export interface FeedbackItemCardProps {
  item: FeedbackCatalogItem;
  /** Compact header-only preview for the in-game Quick Feedback modal */
  compact?: boolean;
  /** Hide nested evolutions / late-game passives when rendered alongside dedicated sections on the same page */
  hideRelated?: boolean;
}

export const FeedbackItemCard: React.FC<FeedbackItemCardProps> = ({
  item,
  compact = false,
  hideRelated = false,
}) => {
  if (item.targetType === 'weapon' && item.weapon) {
    if (compact) {
      return (
        <View style={st.card} testID={`feedback-preview-weapon-${item.targetId}`}>
          <View style={st.head}>
            <WeaponAvatar weapon={item.weapon} size={42} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={st.title} numberOfLines={1}>{item.name}</Text>
              <Text style={st.subtitle} numberOfLines={1}>{item.subtitle}</Text>
            </View>
          </View>
          <Text style={st.body}>{item.copyText}</Text>
        </View>
      );
    }
    return (
      <WeaponExplainer
        weapon={item.weapon}
        evolutionMode={hideRelated ? 'none' : 'preview'}
        allEvolutionsUnlocked
        defaultOpen={false}
        disableFeedbackLongPress
        testID={`feedback-deck-weapon-${item.targetId}`}
      />
    );
  }

  if (item.targetType === 'evolution' && item.evolution) {
    const isOneShot = Boolean(item.evolution.oneShot);
    return (
      <View style={st.card} testID={`feedback-preview-evolution-${item.targetId}`}>
        <View style={st.head}>
          <View style={[st.iconBox, { backgroundColor: '#F5F3FF', borderColor: '#7C3AED' }]}>
            <Icon name={item.icon} size={26} color="#6D28D9" noShadow />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={st.titleRow}>
              <Text style={st.title} numberOfLines={1}>{item.name}</Text>
              <View style={[st.pill, isOneShot ? st.pillOneShot : st.pillPermanent]}>
                <Text style={[st.pillText, isOneShot ? st.pillOneShotText : st.pillPermanentText]}>
                  {isOneShot ? 'One-Shot' : 'Permanent'}
                </Text>
              </View>
            </View>
            <Text style={st.subtitle} numberOfLines={1}>
              {item.parentName ? `${item.parentName} Evolution` : 'Weapon Evolution'}
            </Text>
          </View>
        </View>

        {item.conditionText ? (
          <View style={st.condRow}>
            <Icon name="lorc/crystal-shine" size={13} color="#7C3AED" noShadow />
            <Text style={st.condText}>{item.conditionText}</Text>
          </View>
        ) : null}

        <Text style={st.body}>{item.copyText}</Text>

        {!compact && item.synergyIds && item.synergyIds.length > 0 ? (
          <View style={st.tagRow}>
            {item.synergyIds.slice(0, 5).map(id => {
              const meta = getSynergyAttrMeta(id);
              return (
                <View
                  key={id}
                  style={[st.synChip, { backgroundColor: meta.paleBg, borderColor: meta.color }]}
                >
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

  if (item.targetType === 'passive' && item.scalingPassive) {
    const sp = item.scalingPassive;
    const accent = sp.accent ?? '#7C3AED';
    return (
      <View style={st.card} testID={`feedback-preview-passive-${item.targetId}`}>
        <View style={st.head}>
          <View style={[st.iconBox, { backgroundColor: COLORS.paperBeige, borderColor: accent }]}>
            <Icon name={sp.icon} size={24} color={accent} noShadow />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={st.titleRow}>
              <Text style={st.title} numberOfLines={1}>{sp.name}</Text>
              <View style={[st.pill, { backgroundColor: '#F5F3FF', borderColor: accent }]}>
                <Text style={[st.pillText, { color: accent }]}>PASSIVE</Text>
              </View>
            </View>
            <Text style={st.subtitle} numberOfLines={1}>{sp.fighter}</Text>
          </View>
        </View>
        <Text style={st.body}>{sp.tagline}</Text>
        {!compact && sp.synergyTags.length > 0 ? (
          <View style={st.tagRow}>
            {sp.synergyTags.map(id => {
              const meta = getSynergyAttrMeta(id);
              return (
                <View
                  key={id}
                  style={[st.synChip, { backgroundColor: meta.paleBg, borderColor: meta.color }]}
                >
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

  if (item.targetType === 'fighter' && item.fighter) {
    const f = item.fighter;
    const scalingPassives = scalingPassivesForFighter(f.name);
    return (
      <View style={st.card} testID={`feedback-preview-fighter-${item.targetId}`}>
        <View style={st.head}>
          <FighterAvatar character={f.name} size={compact ? 42 : 52} mood="idle" framed />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={st.title} numberOfLines={1}>{f.name}</Text>
            <Text style={st.subtitle} numberOfLines={1}>{item.subtitle}</Text>
          </View>
        </View>
        <Text style={st.body}>{f.blurb}</Text>
        {!compact ? (
          <>
            <FighterPassivesList fighter={f.name} compact />
            {!hideRelated && scalingPassives.length > 0 ? (
              <View style={st.scalingList}>
                <Text style={st.scalingHead}>LATE-GAME PASSIVES</Text>
                {scalingPassives.map(sp => (
                  <Text key={sp.id} style={st.scalingRowText}>
                    • <Text style={{ fontWeight: '800' }}>{sp.name}:</Text> {sp.tagline}
                  </Text>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    );
  }

  return (
    <View style={st.card}>
      <Text style={st.title}>{item.name}</Text>
      <Text style={st.body}>{item.copyText}</Text>
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderColor: COLORS.slateCharcoal,
    padding: 12,
    gap: 8,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6E6257',
  },
  pill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  pillPermanent: {
    backgroundColor: '#F5F3FF',
    borderColor: '#7C3AED',
  },
  pillPermanentText: {
    color: '#6D28D9',
  },
  pillOneShot: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  pillOneShotText: {
    color: '#92400E',
  },
  pillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  condRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FAF5FF',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  condText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#5B21B6',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.slateCharcoal,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  synChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  synText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.slateCharcoal,
  },
  scalingList: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    padding: 8,
    gap: 4,
  },
  scalingHead: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: '#6E6257',
  },
  scalingRowText: {
    fontSize: 12,
    lineHeight: 16.5,
    color: COLORS.slateCharcoal,
  },
});
