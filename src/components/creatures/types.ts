import type { StyleProp, ViewStyle } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import type { MassClass } from '@/utils/motion';

export type BlinkStage = 0 | 1 | 2;
export type CreatureMassClass = MassClass;
export interface GazeOffset { x: number; y: number }

export interface CreatureBlinkProps {
  blinkStage?: BlinkStage;
  lidClose?: SharedValue<number>;
  isBlinking?: boolean;
}

/** Additive impulse channels layered on top of continuous simulation without resetting phase. */
export interface ReactionChannels {
  bodyTx: SharedValue<number>; bodyTy: SharedValue<number>; reactionScaleY: SharedValue<number>;
  bodyRotate: SharedValue<number>; headRotate: SharedValue<number>; headTy: SharedValue<number>;
  leftEarExtra: SharedValue<number>; rightEarExtra: SharedValue<number>; tailExtra: SharedValue<number>;
  pawBounce: SharedValue<number>; pawTx?: SharedValue<number>; pawRotate?: SharedValue<number>;
  headTx?: SharedValue<number>; scaleX?: SharedValue<number>; bodySkewX?: SharedValue<number>;
}

export interface CreatureJointPivots {
  head: GazeOffset; leftEar: GazeOffset; rightEar: GazeOffset; tail: GazeOffset; paws: GazeOffset;
}

export interface CreaturePartStyles {
  bodyStyle?: StyleProp<ViewStyle>; headStyle?: StyleProp<ViewStyle>; leftEarStyle?: StyleProp<ViewStyle>;
  rightEarStyle?: StyleProp<ViewStyle>; tailStyle?: StyleProp<ViewStyle>; pawStyle?: StyleProp<ViewStyle>;
}

export const DEFAULT_CREATURE_PIVOTS: CreatureJointPivots = {
  head: { x: 50, y: 50 }, leftEar: { x: 32, y: 30 }, rightEar: { x: 68, y: 30 }, tail: { x: 70, y: 76 }, paws: { x: 50, y: 78 },
};
