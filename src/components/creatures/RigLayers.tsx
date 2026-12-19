import React, { createContext, useContext, useId } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { G, Svg } from 'react-native-svg';
import { OverheadShadeDefs, applyOverheadLightingTree, toSilhouetteTree } from '@/components/illustration/primitives';
import type { BiomeId } from '@/adventure/types';
import { CreaturePartStyles } from './types';

export type CreatureFacing = 'front' | 'left' | 'right';
export type CreatureScaleTier = 'standard' | 'elite' | 'boss';

export interface RigVisualContextValue {
  silhouette: boolean;
  facing: CreatureFacing;
  overheadLighting: boolean;
  scaleTier: CreatureScaleTier;
  biomeId?: BiomeId;
}

const RigVisualContext = createContext<RigVisualContextValue>({
  silhouette: false, facing: 'front', overheadLighting: false, scaleTier: 'standard', biomeId: undefined,
});

export const RigVisualProvider: React.FC<Partial<RigVisualContextValue> & { children: React.ReactNode }> = ({
  silhouette = false, facing = 'front', overheadLighting = false, scaleTier = 'standard', biomeId, children,
}) => (
  <RigVisualContext.Provider value={{ silhouette, facing, overheadLighting, scaleTier, biomeId }}>
    {children}
  </RigVisualContext.Provider>
);

export const useRigVisual = (): RigVisualContextValue => useContext(RigVisualContext);

export const RigLayerStack: React.FC<Partial<RigVisualContextValue> & { children: React.ReactNode }> = ({
  children, silhouette, facing, overheadLighting, scaleTier, biomeId,
}) => {
  const inherited = useRigVisual();
  const content = <View style={StyleSheet.absoluteFill} pointerEvents="none">{children}</View>;
  if (
    silhouette === undefined &&
    facing === undefined &&
    overheadLighting === undefined &&
    scaleTier === undefined &&
    biomeId === undefined
  ) {
    return content;
  }
  return (
    <RigVisualProvider
      silhouette={silhouette ?? inherited.silhouette}
      facing={facing ?? inherited.facing}
      overheadLighting={overheadLighting ?? inherited.overheadLighting}
      scaleTier={scaleTier ?? inherited.scaleTier}
      biomeId={biomeId ?? inherited.biomeId}
    >
      {content}
    </RigVisualProvider>
  );
};

type RigPartRole = 'tail' | 'body' | 'leftEar' | 'rightEar' | 'head' | 'paws';
const LEFT_FACING_TRANSFORMS: Record<RigPartRole, string> = {
  tail: 'translate(3.2, -0.4)', body: 'translate(-1.0, 0)', leftEar: 'translate(-2.2, -0.6)',
  rightEar: 'translate(1.8, 0.5)', head: 'translate(-2.8, 0)', paws: 'translate(-1.8, 0)',
};

export const RigLayer: React.FC<{
  style?: StyleProp<ViewStyle>; part?: RigPartRole; skipAutoLighting?: boolean; skipFacingOffset?: boolean; children: React.ReactNode;
}> = (props) => {
  const { silhouette, facing, overheadLighting, scaleTier } = useRigVisual();
  const gradId = `oh-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const shouldAutoLight = overheadLighting && !silhouette && !props.skipAutoLighting;
  const processed = silhouette
    ? toSilhouetteTree(props.children)
    : shouldAutoLight ? applyOverheadLightingTree(props.children, gradId, scaleTier === 'boss') : props.children;
  const partTransform = facing === 'left' && !props.skipFacingOffset ? (props.part ? LEFT_FACING_TRANSFORMS[props.part] : 'translate(-2.0, 0)') : undefined;
  const svg = (
    <Svg width="100%" height="100%" viewBox="0 0 100 100">
      {shouldAutoLight && <OverheadShadeDefs id={gradId} />}
      {partTransform ? <G transform={partTransform}>{processed}</G> : processed}
    </Svg>
  );
  return 'style' in props
    ? <Animated.View style={[StyleSheet.absoluteFill, props.style]}>{svg}</Animated.View>
    : <View style={StyleSheet.absoluteFill}>{svg}</View>;
};

export const RigLayers: React.FC<{
  partStyles: CreaturePartStyles;
  tail: React.ReactNode; body: React.ReactNode; leftEar: React.ReactNode;
  rightEar: React.ReactNode; head: React.ReactNode; paws: React.ReactNode;
  earsInFront?: boolean; skipAutoLighting?: boolean; skipFacingOffset?: boolean;
}> = ({ partStyles, tail, body, leftEar, rightEar, head, paws, earsInFront = false, skipAutoLighting, skipFacingOffset }) => {
  const { bodyStyle, tailStyle, leftEarStyle, rightEarStyle, headStyle, pawStyle } = partStyles;
  const shared = { skipAutoLighting, skipFacingOffset };
  const ears = (
    <>
      <RigLayer part="leftEar" style={leftEarStyle} {...shared}>{leftEar}</RigLayer>
      <RigLayer part="rightEar" style={rightEarStyle} {...shared}>{rightEar}</RigLayer>
    </>
  );
  return (
    <RigLayerStack>
      <RigLayer part="tail" style={tailStyle} {...shared}>{tail}</RigLayer>
      {!earsInFront && ears}
      {bodyStyle !== undefined ? <RigLayer part="body" style={bodyStyle} {...shared}>{body}</RigLayer> : <RigLayer part="body" {...shared}>{body}</RigLayer>}
      {earsInFront && ears}
      <RigLayer part="head" style={headStyle} {...shared}>{head}</RigLayer>
      <RigLayer part="paws" style={pawStyle} {...shared}>{paws}</RigLayer>
    </RigLayerStack>
  );
};
