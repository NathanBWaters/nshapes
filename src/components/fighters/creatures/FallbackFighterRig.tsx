import React from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import Icon, { IconName } from '@/components/Icon';
import { RigLayerStack } from '@/components/creatures/RigLayers';
import type { PartStyle } from '@/components/creatures/useCreatureMotion';
import { COLORS } from '@/utils/colors';

interface FallbackFighterRigProps {
  size: number;
  icon?: IconName;
  headStyle?: PartStyle;
}

export const FallbackFighterRig: React.FC<FallbackFighterRigProps> = ({
  size,
  icon = 'lorc/cat',
  headStyle,
}) => (
  <RigLayerStack>
    <Animated.View style={[styles.center, headStyle]}>
      <Icon name={icon} size={Math.round(size * 0.78)} color={COLORS.slateCharcoal} />
    </Animated.View>
  </RigLayerStack>
);

const styles = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
