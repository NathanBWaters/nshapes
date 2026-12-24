/** What is being rated: the item's own Summit card, or the hero with their passive. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { LabItemCard, labItemInfo } from '@/lab/LabItemCard';
import { COLORS } from '@/utils/colors';
import type { FeedbackCatalogItem } from '../catalog';
import { fbSt } from './feedbackUi';

export const FeedbackItemCard: React.FC<{ item: FeedbackCatalogItem }> = ({ item }) => {
  const testID = `feedback-preview-${item.targetType}-${item.targetId}`;
  const info = item.lab ? labItemInfo(item.lab.kind, item.lab.id, item.lab.evolved) : null;
  if (info) return <LabItemCard item={info} layout="row" evolved={item.lab?.evolved} testID={testID} />;
  return (
    <View style={fbSt.card} testID={testID}>
      <View style={st.head}>
        {item.hero ? <FighterAvatar character={item.hero} size={52} mood="idle" framed /> : null}
        <View style={fbSt.flex1Col}>
          <Text style={st.title}>{item.name}</Text>
          <Text style={st.subtitle}>{item.subtitle}</Text>
        </View>
      </View>
      <Text style={st.body}>{item.copyText}</Text>
    </View>
  );
};

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontWeight: '900', color: COLORS.deepOnyx },
  subtitle: { fontSize: 12, fontWeight: '600', color: '#6E6257' },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.slateCharcoal },
});
