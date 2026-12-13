import React, { createContext, useContext } from 'react';
import { Circle, Ellipse, G, Line, Path } from 'react-native-svg';
import {
  CrescentEye, HalfBlinkLidEye, KoCrossEye, ShutBlinkEye, SleepyLidEye,
  WinceChevronEye, eyeGazeShift, resolveBlinkStage,
} from '@/components/creatures/eyes';
import { useRigVisual } from '@/components/creatures/RigLayers';
import { BlinkStage, GazeOffset } from '@/components/creatures/types';
import { COLORS } from '@/utils/colors';
import { EnemyExpression } from '@/utils/enemyAnimations';

const EnemyBlinkContext = createContext<BlinkStage | undefined>(undefined);

export const EnemyBlinkProvider: React.FC<{ blinkStage: BlinkStage; children: React.ReactNode }> = ({ blinkStage, children }) => (
  <EnemyBlinkContext.Provider value={blinkStage}>{children}</EnemyBlinkContext.Provider>
);

export const useEnemyBlinkStage = (): BlinkStage | undefined => useContext(EnemyBlinkContext);

interface EnemyEyesProps {
  expression: EnemyExpression; blinkStage?: BlinkStage; leftX?: number; rightX?: number;
  y?: number; radius?: number; gazeOffset?: GazeOffset; irisColor?: string;
  darkMask?: boolean; variant?: 'pair' | 'cyclops' | 'spider'; slitPupil?: boolean;
}

export const EnemyEyes: React.FC<EnemyEyesProps> = ({
  expression, blinkStage: propBlinkStage, leftX = 38.5, rightX = 61.5, y = 43,
  radius = 4.6, gazeOffset, irisColor = '#D97706', darkMask = false, variant = 'pair', slitPupil = false,
}) => {
  const { silhouette } = useRigVisual();
  const ctxBlinkStage = useEnemyBlinkStage();
  if (silhouette) return null;

  const stroke = darkMask ? '#FFFFFF' : COLORS.slateCharcoal;
  const { gx, gy, hx, hy } = eyeGazeShift(gazeOffset, radius);
  const blink = resolveBlinkStage(propBlinkStage ?? ctxBlinkStage, expression === 'blink');
  const halfBlink = blink === 1 && expression !== 'ko' && expression !== 'sleepy' && expression !== 'wince';

  const openEye = (
    cx: number, cy: number, r: number, dir: number,
    sR: number, sFill: string, sW: number, iR: number, iFill: string, pR: number,
    slit: boolean, slitRy: number, gR: number, gFill: string, gDx: number, gDy: number,
    bDir: number, bX1: number, bX2: number, bY1: number, bY2: number, bW: number, centerBrow = false
  ) => (
    <G>
      <Circle cx={cx} cy={cy} r={r * sR} fill={sFill} stroke={COLORS.slateCharcoal} strokeWidth={sW} />
      <Circle cx={cx + gx} cy={cy + gy} r={r * iR} fill={iFill} />
      {slit ? <Ellipse cx={cx + gx} cy={cy + gy} rx={r * 0.22} ry={r * slitRy} fill={COLORS.deepOnyx} />
        : <Circle cx={cx + gx} cy={cy + gy} r={r * pR} fill={COLORS.deepOnyx} />}
      <Circle cx={cx - r * gDx + hx} cy={cy - r * gDy + hy} r={r * gR} fill={gFill} />
      {bDir !== 0 ? (
        <Line x1={cx - bDir * r * bX1} y1={cy - r * bY1} x2={cx + bDir * r * bX2} y2={cy - r * bY2} stroke={stroke} strokeWidth={bW} strokeLinecap="round" />
      ) : centerBrow ? (
        <Path d={`M ${cx - r * 1.35} ${cy - r * 1.35} L ${cx} ${cy - r * 0.75} L ${cx + r * 1.35} ${cy - r * 1.35}`} stroke={stroke} strokeWidth={2.9} strokeLinecap="round" fill="none" />
      ) : null}
    </G>
  );

  const renderEye = (cx: number, cy: number, r: number, side: 'left' | 'right' | 'center') => {
    const dir = side === 'right' ? 1 : side === 'left' ? -1 : 0;
    if (expression === 'ko') return <KoCrossEye cx={cx} cy={cy} r={r} backingRadius={darkMask ? r * 1.22 : undefined} />;
    if (expression === 'sleepy') return <SleepyLidEye cx={cx} cy={cy} r={r} stroke={stroke} irisColor={irisColor} />;
    if (expression === 'blink' || blink === 2) return <ShutBlinkEye cx={cx} cy={cy} r={r} stroke={stroke} />;
    if (halfBlink) {
      return (
        <G>
          <HalfBlinkLidEye cx={cx} cy={cy} r={r} stroke={stroke} irisColor={expression === 'enraged' ? '#EF4444' : irisColor} darkMask={darkMask} gazeOffset={gazeOffset} />
          {dir !== 0 && <Line x1={cx - dir * r * 1.1} y1={cy - r * 0.45} x2={cx + dir * r * 1.15} y2={cy - r * 1.05} stroke={stroke} strokeWidth={2.5} strokeLinecap="round" />}
        </G>
      );
    }

    switch (expression) {
      case 'wince':
        return side !== 'center' ? <WinceChevronEye cx={cx} cy={cy} r={r} stroke={stroke} side={side} /> : (
          <G>
            <Path d={`M ${cx - r * 1.2} ${cy - r * 0.7} L ${cx} ${cy + r * 0.2} L ${cx + r * 1.2} ${cy - r * 0.7}`} stroke={stroke} strokeWidth={3} strokeLinecap="round" fill="none" />
            <Path d={`M ${cx - r * 1.1} ${cy + r * 0.75} L ${cx} ${cy + 0.1} L ${cx + r * 1.1} ${cy + r * 0.75}`} stroke={stroke} strokeWidth={2.8} strokeLinecap="round" fill="none" />
          </G>
        );
      case 'wicked_glee':
        return (
          <G>
            <CrescentEye cx={cx} cy={cy} r={r} stroke={stroke} />
            {dir !== 0 && <Line x1={cx - dir * r * 1.1} y1={cy - r * 0.65} x2={cx + dir * r * 1.15} y2={cy - r * 1.4} stroke={stroke} strokeWidth={2.4} strokeLinecap="round" />}
          </G>
        );
      case 'startled':
        return (
          <G>
            <Circle cx={cx} cy={cy} r={r * 1.26} fill="#FFFFFF" stroke={COLORS.slateCharcoal} strokeWidth={2.3} />
            <Circle cx={cx + gx * 1.1} cy={cy + gy * 1.1} r={r * 0.48} fill={COLORS.slateCharcoal} />
            <Circle cx={cx - r * 0.28 + hx} cy={cy - r * 0.28 + hy} r={r * 0.24} fill="#FFFFFF" />
          </G>
        );
      case 'bruised_grit':
        return side === 'right' ? (
          <G>
            <Ellipse cx={cx + 0.5} cy={cy + 0.5} rx={r * 1.4} ry={r * 1.15} fill="#7C3AED" opacity={0.34} />
            <Path d={`M ${cx + r * 1.1} ${cy - r * 0.72} L ${cx - r * 0.85} ${cy + 0.2} L ${cx + r * 1.1} ${cy + r * 0.82}`} stroke={stroke} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </G>
        ) : openEye(cx, cy, r, dir, 1.15, '#FFFFFF', 2.1, 0.76, irisColor, 0.36, false, 0.68, 0.3, '#FFFFFF', 0.28, 0.3, dir || -1, 1.15, 1.2, 0.65, 1.38, 2.8);
      case 'enraged':
        return openEye(cx, cy, r, dir, 1.24, '#FEF2F2', 2.3, 0.86, '#EF4444', 0.38, slitPupil, 0.72, 0.34, '#FFFBEB', 0.3, 0.32, dir, 1.2, 1.28, 0.55, 1.5, 3, true);
      default:
        return openEye(cx, cy, r, dir, 1.15, '#FFFFFF', 2.1, 0.78, irisColor, 0.42, slitPupil, 0.68, 0.32, '#FFFFFF', 0.28, 0.3, dir, 1.12, 1.18, 0.72, 1.35, 2.6);
    }
  };

  if (variant === 'cyclops') return <G>{renderEye((leftX + rightX) / 2, y, radius * 1.65, 'center')}</G>;
  if (variant === 'spider') {
    return (
      <G>
        {renderEye(leftX, y, radius * 0.92, 'left')}
        {renderEye(rightX, y, radius * 0.92, 'right')}
        <Circle cx={leftX - radius * 1.65} cy={y - radius * 0.55} r={radius * 0.48} fill={irisColor} stroke={COLORS.slateCharcoal} strokeWidth={1.5} />
        <Circle cx={rightX + radius * 1.65} cy={y - radius * 0.55} r={radius * 0.48} fill={irisColor} stroke={COLORS.slateCharcoal} strokeWidth={1.5} />
        <Circle cx={leftX - radius * 1.45} cy={y + radius * 0.75} r={radius * 0.36} fill={irisColor} stroke={COLORS.slateCharcoal} strokeWidth={1.3} />
        <Circle cx={rightX + radius * 1.45} cy={y + radius * 0.75} r={radius * 0.36} fill={irisColor} stroke={COLORS.slateCharcoal} strokeWidth={1.3} />
      </G>
    );
  }
  return <G>{renderEye(leftX, y, radius, 'left')}{renderEye(rightX, y, radius, 'right')}</G>;
};
