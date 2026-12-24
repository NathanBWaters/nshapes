/** CosmeticThumb: the painted picture of a Style Store item, in the colour that was picked, or an empty slot. */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Circle, Line, Path, Svg } from 'react-native-svg';
import { LivingItemThumb } from '@/heroes/LivingItem';
import { dyeOf, wornOf, type WornItemId } from '@/heroes/wardrobe';
import type { CosmeticColorSet, CosmeticItemDef } from '@/rig/types';

export interface CosmeticThumbProps {
  item: CosmeticItemDef | null;
  colors?: CosmeticColorSet;
  size?: number;
  testID?: string;
}

export const CosmeticThumb: React.FC<CosmeticThumbProps> = memo(function CosmeticThumb({ item, colors, size = 52, testID }) {
  if (!item) {
    const noneIconSize = Math.round(size * 0.72);
    return (
      <View testID={testID ?? 'cosmetic-thumb-none'} style={[styles.emptyWrap, { width: size, height: size }]}>
        <Svg width={noneIconSize} height={noneIconSize} viewBox="0 0 32 32">
          <Circle cx={16} cy={16} r={12} fill="rgba(41, 105, 106, 0.10)" stroke="#2D7878" strokeWidth={3.1} />
          <Path d="M 8.4 10.6 A 9.6 9.6 0 0 1 20.6 7.4" fill="none" stroke="#7FCAC5" strokeWidth={1.3} strokeLinecap="round" />
          <Line x1={7.8} y1={7.8} x2={24.2} y2={24.2} stroke="#2D7878" strokeWidth={3.1} strokeLinecap="round" />
          <Line x1={9.4} y1={8.6} x2={23.2} y2={22.4} stroke="#62B6B0" strokeWidth={1.05} strokeLinecap="round" />
        </Svg>
      </View>
    );
  }

  const painted = wornOf(item);
  return (
    <View testID={testID ?? `cosmetic-thumb-${item.id}`} style={[styles.wrap, { width: size, height: size }]}>
      {painted && <LivingItemThumb id={item.id as WornItemId} def={painted} dye={dyeOf(item, colors)} size={Math.round(size * 1.08)} />}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  emptyWrap: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
});

export default CosmeticThumb;
