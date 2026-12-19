import { MANNEQUIN, MOCHI_BLUSH } from '../mannequin';
import { HIGHLIGHT, INK, SW, SW_OUTER, buildArmParts, buildOutwardUpperArm, circle, ellipse, inkedPaw, mirrorShapesX, path, rim, strokePath, tone } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#D3B9A0', base: '#BC9E82', shadow: '#997C62',
  secondaryLit: '#FFFDF8', secondary: '#F5EDE0', secondaryShadow: '#DCD0BE',
  accent: '#C5AF9B', marking: '#7A6352', cheek: MOCHI_BLUSH,
  iris: INK, lidFill: '#7A6352', stroke: INK,
} as const;

const SLOTH_SHADOW = '#967A60';
const SLOTH_PAW_GRADIENT = tone('#C9AD93', '#BC9E82', '#9A7D64');

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 40.4, eyeSpan: 24, templeX: 24, rightTempleX: 76, angle: 0, eyeRadius: 4.1 },
  hat: { x: 50, y: 21.2, bandWidth: 34, angle: 0, earMode: 'front' },
  neck: { x: 50, y: 57.5, width: 40 },
  torso: { x: 50, y: 73.2, width: 60, height: 31 },
  handR: { x: 82.0, y: 74.2, angle: 14 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 49.0, scale: 0.86, kind: 'mammal' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.0 21.2, 74.8 29.0, 76.8 41.2 C 77.8 48.2, 74.8 54.4, 68.4 57.2 C 63.0 58.2, 56.8 58.4, 50 58.4 C 43.2 58.4, 37.0 58.2, 31.6 57.2 C 25.2 54.4, 22.2 48.2, 23.2 41.2 C 25.2 29.0, 36.0 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 31.6 57.2 C 25.2 54.4, 22.2 48.2, 23.2 41.2 C 25.2 29.0, 36.0 21.2, 50 21.2 C 64.0 21.2, 74.8 29.0, 76.8 41.2 C 77.8 48.2, 74.8 54.4, 68.4 57.2', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  ellipse(41.4, 25.2, 4.0, 1.5, { fill: '#F9F2E2', opacity: 0.18, transform: 'rotate(-18 41.4 25.2)', skipInSilhouette: true }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.0 21.2, 74.8 29.0, 76.8 41.2 C 77.8 48.2, 74.8 54.4, 68.4 57.2 C 63.0 58.2, 56.8 58.4, 50 58.4 C 43.2 58.4, 37.0 58.2, 31.6 57.2 C 25.2 54.4, 22.2 48.2, 23.2 41.2 C 25.2 29.0, 36.0 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 30.8 52.8 C 39.6 57.6, 60.4 57.6, 69.2 52.8 C 60.4 55.8, 39.6 55.8, 30.8 52.8 Z', { fill: SLOTH_SHADOW, opacity: 0.4, skipInSilhouette: true }),
  rim('M 38.0 24.6 C 42.4 22.8, 48.0 22.2, 53.6 22.8', { stroke: HIGHLIGHT, strokeWidth: 1.9, opacity: 0.38 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 50 31.4 C 46.8 28.0, 32.8 27.6, 27.8 38.0 C 25.2 44.0, 27.6 52.4, 36.4 55.2 C 41.2 56.6, 45.6 56.8, 50 56.8 C 54.4 56.8, 58.8 56.6, 63.6 55.2 C 72.4 52.4, 74.8 44.0, 72.2 38.0 C 67.2 27.6, 53.2 28.0, 50 31.4 Z', { fill: 'secondary', stroke: '#8B7360', strokeWidth: 1.35, lineJoin: 'round', skipInSilhouette: true, facePlane: true }),
  path('M 27.6 46.8 C 26.8 41.6, 30.4 35.8, 36.8 35.2 C 42.2 34.8, 45.6 38.0, 44.8 41.8 C 44.0 44.8, 39.2 46.4, 34.4 47.4 C 30.8 48.2, 28.0 48.4, 27.6 46.8 Z', { fill: 'marking', stroke: 'none', skipInSilhouette: true, facePlane: true }),
  path('M 72.4 46.8 C 73.2 41.6, 69.6 35.8, 63.2 35.2 C 57.8 34.8, 54.4 38.0, 55.2 41.8 C 56.0 44.8, 60.8 46.4, 65.6 47.4 C 69.2 48.2, 72.0 48.4, 72.4 46.8 Z', { fill: 'marking', stroke: 'none', skipInSilhouette: true, facePlane: true }),
  ellipse(50, 47.2, 5.8, 4.5, { fill: 'accent', opacity: 0.78, skipInSilhouette: true, facePlane: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [];

const EAR_FRONT: readonly RigShapeSpec[] = [];

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  ellipse(50, 45.0, 3.3, 2.05, { fill: 'stroke', skipInSilhouette: true }),
  ellipse(48.9, 44.3, 0.95, 0.45, { fill: '#F9F2E2', opacity: 0.34, skipInSilhouette: true }),
];

const TAIL: readonly RigShapeSpec[] = [
  path('M 73.2 80.4 C 77.6 79.6, 80.2 82.8, 78.6 85.4 C 77.0 87.6, 73.6 87.2, 71.8 85.6 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.5, lineJoin: 'round' }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  ellipse(50, 84.4, 3.6, 2.5, { fill: 'primary', stroke: 'stroke', strokeWidth: 2.5 }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 29.8 54.6 C 21.0 62.0, 18.8 76.2, 24.4 84.8 C 29.4 89.2, 38.8 90.0, 50 90.0 C 61.2 90.0, 70.6 89.2, 75.6 84.8 C 81.2 76.2, 79.0 62.0, 70.2 54.6 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 72.0 60.0 C 78.8 68.4, 78.2 81.0, 71.4 86.2 C 64.6 89.4, 48.0 89.6, 38.6 88.2 C 54.2 88.2, 67.4 84.0, 71.6 74.8 C 73.4 70.2, 73.2 64.4, 72.0 60.0 Z', { fill: SLOTH_SHADOW, opacity: 0.36, skipInSilhouette: true }),
  ellipse(50, 74.6, 15.2, 10.6, { fill: '#CEB298', opacity: 0.52, skipInSilhouette: true, frontOnly: true }),
  path('M 31.2 84.8 C 40.6 89.0, 59.4 89.0, 68.8 84.8 C 59.4 87.4, 40.6 87.4, 31.2 84.8 Z', { fill: SLOTH_SHADOW, opacity: 0.38, skipInSilhouette: true, backOnly: true }),
];

const buildSlothUpperArm = (side: -1 | 1): readonly RigShapeSpec[] =>
  buildOutwardUpperArm(side, { sDx: 22.0, sy: 64.0, eDx: 27.8, ey: 69.0 });

function buildSlothClaws(xp: (dx: number) => number, baseY: number, spread = 0): readonly RigShapeSpec[] {
  return [
    path(`M ${xp(2.2)} ${baseY - 1.2} Q ${xp(5.8 + spread)} ${baseY - 0.8} ${xp(6.8 + spread)} ${baseY + 1.0} Q ${xp(4.6 + spread * 0.5)} ${baseY + 1.4} ${xp(1.8)} ${baseY + 0.4} Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.55, lineJoin: 'round' }),
    path(`M ${xp(1.4)} ${baseY + 0.4} Q ${xp(5.0 + spread)} ${baseY + 1.4} ${xp(5.8 + spread)} ${baseY + 3.2} Q ${xp(3.6 + spread * 0.5)} ${baseY + 3.2} ${xp(0.6)} ${baseY + 1.6} Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.55, lineJoin: 'round' }),
    path(`M ${xp(0.2)} ${baseY + 1.6} Q ${xp(3.4 + spread)} ${baseY + 3.0} ${xp(3.8 + spread)} ${baseY + 4.8} Q ${xp(1.8)} ${baseY + 4.4} ${xp(-0.8)} ${baseY + 2.4} Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.55, lineJoin: 'round' }),
  ];
}

function buildSlothForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 27.8, px = 50 + side * 31.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const elbowBridge: RigShapeSpec[] = [
    circle(ex, 69.0, 3.95, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(2.0)} 65.6 C ${xp(1.8)} 68.0, ${xp(3.2)} 70.6, ${xp(2.2)} 73.4 L ${xp(-2.4)} 75.4 C ${xp(-3.8)} 74.0, ${x(-2.8)} 73.2, ${x(-1.8)} 72.8 Z`, { gradient: SLOTH_PAW_GRADIENT, stroke: 'none' }),
    strokePath(`M ${x(2.0)} 65.8 C ${xp(1.2)} 67.6, ${xp(2.8)} 69.8, ${xp(2.8)} 71.8`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.8)} 72.8 C ${xp(-2.8)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.2`, 'stroke', 2.15, { lineCap: 'round' }),
  ];
  if (gesture === 'fist' || gesture === 'guard') return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.2)} 73.6, ${xp(5.0)} 77.6, ${xp(2.4)} 78.2 L ${xp(-0.2)} 78.4 C ${xp(-3.0)} 78.4, ${xp(-4.0)} 76.2, ${xp(-2.6)} 75.2`, { gradient: SLOTH_PAW_GRADIENT }, 2.35, [...buildSlothClaws(xp, 75.4, -0.8)])];
  if (gesture === 'point') return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.0)} 73.4, ${xp(4.8)} 76.0, ${xp(2.6)} 76.8 C ${xp(0.4)} 77.6, ${xp(-3.4)} 76.6, ${xp(-2.6)} 75.2`, { gradient: SLOTH_PAW_GRADIENT }, 2.3, [path(`M ${xp(1.8)} 74.8 Q ${xp(5.6)} 77.2 ${xp(6.8)} 81.2 Q ${xp(3.8)} 80.6 ${xp(0.8)} 76.6 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.75, lineJoin: 'round' })])];
  const spread = gesture === 'wave' ? 1.1 : 0;
  const d = `M ${xp(2.8)} 71.8 C ${xp(4.8)} 73.8, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.4)} 77.8, ${xp(-3.4)} 76.4, ${xp(-2.6)} 75.0`;
  return [
    ...elbowBridge,
    ...buildSlothClaws(xp, 75.0, spread),
    path(`${d} Z`, { gradient: SLOTH_PAW_GRADIENT, stroke: 'none' }),
    strokePath(d, 'stroke', SW, { lineCap: 'round', lineJoin: 'round' }),
  ];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  circle(36.4, 85.4, 4.8, { fill: 'primary', stroke: 'none' }),
  path('M 41.2 86.0 Q 45.2 85.4 46.6 86.6 Q 44.4 87.6 41.2 87.4 Z', { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.5, lineJoin: 'round' }),
  strokePath('M 41.2 86.0 Q 45.2 85.4 46.6 86.6 Q 44.4 87.6 41.2 87.4', 'stroke', 1.45, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
  path('M 41.4 87.6 Q 45.6 87.6 46.8 89.0 Q 44.2 89.8 41.0 89.2 Z', { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.5, lineJoin: 'round' }),
  strokePath('M 41.4 87.6 Q 45.6 87.6 46.8 89.0 Q 44.2 89.8 41.0 89.2', 'stroke', 1.45, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
  path('M 40.8 89.4 Q 44.4 89.8 45.4 91.2 Q 42.8 91.6 39.8 90.6 Z', { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.5, lineJoin: 'round' }),
  strokePath('M 40.8 89.4 Q 44.4 89.8 45.4 91.2 Q 42.8 91.6 39.8 90.6', 'stroke', 1.45, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
  path('M 30.8 84.8 C 30.0 89.4, 32.4 91.6, 37.0 91.6 C 41.2 91.6, 42.8 89.4, 42.2 85.0 Z', { gradient: SLOTH_PAW_GRADIENT, stroke: 'stroke', strokeWidth: SW, lineJoin: 'round' }),
  strokePath('M 42.2 85.4 C 42.6 88.8, 41.2 91.2, 38.6 91.5', 'stroke', 1.9, { lineCap: 'round', skipInSilhouette: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const SLEEPY_SLOTH_RIG: CharacterAppearanceDef = {
  id: 'sleepy_sloth',
  name: 'Sleepy Sloth',
  tagline: 'Cozy warm-taupe mochi sloth with a creamy heart face mask, diagonal cocoa eye bands, and three curved claws',
  icon: 'caro-asercion/sloth',
  massClass: 'heavy',
  defaultEyeStyle: 'sleepy_lids',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 3100, breathIntensity: 0.034, tailCycleMs: 2400,
    tailWagDeg: 6, earSwayDeg: 3, idleTiltDeg: 1.6,
  },
  personality: {
    tempoScale: 0.84, squashElasticity: 1.18, secondaryStiffness: 0.8,
    secondaryDamping: 0.94, idleQuirk: 'sloth_cozy_doze', defaultAdditiveTilt: -0.6,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, armBack: { x: 28.0, y: 64.0 }, forearmBack: { x: 22.2, y: 69.0 },
    armFront: { x: 72.0, y: 64.0 }, forearmFront: { x: 77.8, y: 69.0 }, legBack: { x: 36.4, y: 86.5 },
    legFront: { x: 63.6, y: 86.5 }, tail: { x: 74, y: 82 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  liveArm: {
    shoulderDx: 21.6, shoulderY: 63.8, upperLen: 9.8, foreLen: 9.4,
    restUpperDeg: 14, restForeDeg: -10, shoulderRadius: 3.45, elbowRadius: 3.1,
    wristRadius: 2.6, tipStyle: 'claw_3', fill: 'primary', tipAccentFill: 'secondary',
    tipAccentFrac: 0.34, strokeWidth: SW, restPawOpen: 0.42, restBaseDeg: 40,
    baseOpenDeg: 106, maxLiftDeg: 124,
  },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK, torsoBase: TORSO_BASE,
    ...buildArmParts(buildSlothUpperArm, buildSlothForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
