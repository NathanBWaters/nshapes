import React from 'react';
import { Circle, G, Line, Path } from 'react-native-svg';
import { COLORS } from '@/utils/colors';
import { BlinkStage, GazeOffset } from './types';

export const resolveBlinkStage = (blinkStage?: BlinkStage, isBlinking?: boolean): BlinkStage =>
  blinkStage !== undefined ? blinkStage : isBlinking ? 2 : 0;

export function eyeGazeShift(gazeOffset: GazeOffset | undefined, radius: number) {
  const gx = (gazeOffset?.x ?? 0) * radius * 0.34;
  const gy = (gazeOffset?.y ?? 0) * radius * 0.28;
  return { gx, gy, hx: gx * 1.24, hy: gy * 1.24 };
}

interface EyeShapeProps { cx: number; cy: number; r: number; stroke: string }

interface HalfBlinkProps {
  cx: number; cy: number; r: number; stroke?: string; irisColor?: string;
  lidFill?: string; darkMask?: boolean; gazeOffset?: GazeOffset;
}

export function HalfBlinkLidEye({
  cx, cy, r, stroke = COLORS.slateCharcoal, irisColor = COLORS.slateCharcoal,
  lidFill, darkMask = false, gazeOffset,
}: HalfBlinkProps) {
  const { gx, gy } = eyeGazeShift(gazeOffset, r);
  const lidY = cy - r * 0.1;
  const lidCtrlY = cy + r * 0.22;
  return (
    <G>
      {darkMask && <Path d={`M ${cx - r * 1.15} ${lidY} A ${r * 1.15} ${r * 1.05} 0 0 0 ${cx + r * 1.15} ${lidY} Z`} fill="#FFFFFF" />}
      <Path d={`M ${cx - r * 0.96 + gx * 0.5} ${lidY + 0.15} A ${r * 0.96} ${r * 0.92} 0 0 0 ${cx + r * 0.96 + gx * 0.5} ${lidY + 0.15} Z`} fill={irisColor} />
      <Circle cx={cx - r * 0.28 + gx * 0.6} cy={cy + r * 0.36 + gy * 0.35} r={r * 0.22} fill="#FFFFFF" opacity={0.9} />
      {lidFill && <Path d={`M ${cx - r * 1.18} ${lidY} A ${r * 1.18} ${r * 1.05} 0 0 1 ${cx + r * 1.18} ${lidY} Q ${cx} ${lidCtrlY} ${cx - r * 1.18} ${lidY} Z`} fill={lidFill} />}
      <Path d={`M ${cx - r * 1.24} ${lidY} Q ${cx} ${lidCtrlY} ${cx + r * 1.24} ${lidY}`} stroke={stroke} strokeWidth={2.9} strokeLinecap="round" fill="none" />
    </G>
  );
}

export const ShutBlinkEye = ({ cx, cy, r, stroke = COLORS.slateCharcoal }: Omit<EyeShapeProps, 'stroke'> & { stroke?: string }) => (
  <Path d={`M ${cx - r * 1.15} ${cy + 0.45} Q ${cx} ${cy + r * 0.58} ${cx + r * 1.15} ${cy + 0.45}`} stroke={stroke} strokeWidth={2.8} strokeLinecap="round" fill="none" />
);

export interface BlinkLidEyeProps extends HalfBlinkProps {
  blinkStage?: BlinkStage;
  isBlinking?: boolean;
  children?: React.ReactNode;
}

export function BlinkLidEye({ blinkStage, isBlinking, children, ...rest }: BlinkLidEyeProps) {
  const stage = resolveBlinkStage(blinkStage, isBlinking);
  if (stage === 2) return <ShutBlinkEye cx={rest.cx} cy={rest.cy} r={rest.r} stroke={rest.stroke} />;
  if (stage === 1) return <HalfBlinkLidEye {...rest} />;
  return <>{children ?? null}</>;
}

export const WinceChevronEye = ({ cx, cy, r, stroke, side }: EyeShapeProps & { side: 'left' | 'right' }) => {
  const dir = side === 'left' ? -1 : 1;
  return <Path d={`M ${cx + dir * r * 1.15} ${cy - r * 0.95} L ${cx - dir * r * 0.95} ${cy} L ${cx + dir * r * 1.15} ${cy + r * 0.95}`} stroke={stroke} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
};

export function KoCrossEye({ cx, cy, r, backingRadius }: Omit<EyeShapeProps, 'stroke'> & { backingRadius?: number }) {
  const d = r * 0.95;
  return (
    <G>
      {backingRadius !== undefined && <Circle cx={cx} cy={cy} r={backingRadius} fill="#FFFFFF" />}
      <Line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} stroke={COLORS.slateCharcoal} strokeWidth={2.8} strokeLinecap="round" />
      <Line x1={cx + d} y1={cy - d} x2={cx - d} y2={cy + d} stroke={COLORS.slateCharcoal} strokeWidth={2.8} strokeLinecap="round" />
    </G>
  );
}

export const SleepyLidEye = ({ cx, cy, r, stroke, irisColor }: EyeShapeProps & { irisColor: string }) => (
  <G>
    <Path d={`M ${cx - r * 1.1} ${cy} A ${r * 1.05} ${r * 0.95} 0 0 0 ${cx + r * 1.1} ${cy} Z`} fill={irisColor} />
    <Line x1={cx - r * 1.25} y1={cy - 0.3} x2={cx + r * 1.25} y2={cy - 0.3} stroke={stroke} strokeWidth={2.8} strokeLinecap="round" />
  </G>
);

export const CrescentEye = ({ cx, cy, r, stroke }: EyeShapeProps) => (
  <Path d={`M ${cx - r * 1.2} ${cy + r * 0.45} Q ${cx} ${cy - r * 1.25} ${cx + r * 1.2} ${cy + r * 0.45}`} stroke={stroke} strokeWidth={3} strokeLinecap="round" fill="none" />
);
