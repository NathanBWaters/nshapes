import React from 'react';
import { StyleSheet, View } from 'react-native';
import { PAPER_RIM, RADIUS } from '@/utils/colors';

export type CardstockTone = 'light' | 'dark';

export interface CardstockRimProps { tone?: CardstockTone; borderRadius?: number; testID?: string; }

export const CardstockRim: React.FC<CardstockRimProps> = ({ tone = 'light', borderRadius = RADIUS.module, testID = 'cardstock-rim' }) => {
  const insetRadius = Math.max(0, borderRadius - 1);
  return (
    <View pointerEvents="none" testID={testID} style={[styles.topRim, {
      backgroundColor: tone === 'dark' ? PAPER_RIM.dark : PAPER_RIM.light,
      borderTopLeftRadius: insetRadius, borderTopRightRadius: insetRadius,
    }]} />
  );
};

const styles = StyleSheet.create({
  topRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1, zIndex: 20 },
});
