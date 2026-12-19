import { MANNEQUIN, MOCHI_BLUSH } from '../mannequin';
import { HIGHLIGHT, INK, SW, SW_OUTER, buildArmParts, buildOutwardUpperArm, circle, ellipse, inkedPaw, mirrorShapesX, path, rim, strokePath, tone } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#FCE1E2', base: '#F4C5C6', shadow: '#DEA2A6',
  secondaryLit: '#FFF5F5', secondary: '#FADADB', secondaryShadow: '#E3B0B2',
  accent: '#E99F9A', marking: '#926E68', cheek: MOCHI_BLUSH,
  iris: INK, lidFill: '#EAB3B5', stroke: INK,
} as const;

const PIG_SHADOW = '#DCA0A4';
const HOOF_GRADIENT = tone('#A9847D', '#926E68', '#74544F');
const PIG_WRIST_GRADIENT = tone('#F4C5C6', '#F4C5C6', '#E5B2B5');

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 39.8, eyeSpan: 24, templeX: 22, rightTempleX: 78, angle: 0, eyeRadius: 4.5 },
  hat: { x: 50, y: 21.5, bandWidth: 36, angle: 0, earMode: 'between' },
  neck: { x: 50, y: 57.5, width: 40 },
  torso: { x: 50, y: 73.2, width: 60, height: 31 },
  handR: { x: 82.0, y: 74.0, angle: 16 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 50.8, scale: 0.84, kind: 'mammal' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.2 21.2, 74.4 28.4, 76.0 37.8 C 78.6 41.0, 79.8 44.6, 78.8 48.2 C 76.2 54.4, 65.0 58.2, 50 58.2 C 35.0 58.2, 23.8 54.4, 21.2 48.2 C 20.2 44.6, 21.4 41.0, 24.0 37.8 C 25.6 28.4, 35.8 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 32.8 55.6 C 26.2 53.4, 22.4 50.8, 21.2 48.2 C 20.2 44.6, 21.4 41.0, 24.0 37.8 C 25.6 28.4, 35.8 21.2, 50 21.2 C 64.2 21.2, 74.4 28.4, 76.0 37.8 C 78.6 41.0, 79.8 44.6, 78.8 48.2 C 77.6 50.8, 73.8 53.4, 67.2 55.6', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  ellipse(41.2, 25.6, 4.8, 1.75, { fill: '#F9F2E2', opacity: 0.22, transform: 'rotate(-18 41.2 25.6)', skipInSilhouette: true }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.2 21.2, 74.4 28.4, 76.0 37.8 C 78.6 41.0, 79.8 44.6, 78.8 48.2 C 76.2 54.4, 65.0 58.2, 50 58.2 C 35.0 58.2, 23.8 54.4, 21.2 48.2 C 20.2 44.6, 21.4 41.0, 24.0 37.8 C 25.6 28.4, 35.8 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 29.8 52.6 C 39.2 57.6, 60.8 57.6, 70.2 52.6 C 60.8 55.8, 39.2 55.8, 29.8 52.6 Z', { fill: PIG_SHADOW, opacity: 0.42, skipInSilhouette: true }),
  rim('M 37.2 24.8 C 42.0 22.8, 48.0 22.2, 54.0 22.8', { stroke: HIGHLIGHT, strokeWidth: 2.0, opacity: 0.54 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 73.2 34.4 C 78.4 41.0, 77.6 50.8, 69.2 55.0 C 73.8 50.0, 74.8 41.2, 73.2 34.4 Z', { fill: PIG_SHADOW, opacity: 0.36, skipInSilhouette: true }),
  strokePath('M 35.2 55.8 C 41.6 58.2, 58.4 58.2, 64.8 55.8', 'stroke', 1.45, { opacity: 0.56, lineCap: 'round', skipInSilhouette: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [
  path('M 38.4 23.4 C 35.6 17.6, 30.8 17.2, 27.0 20.6 C 24.6 22.8, 21.8 23.6, 22.0 27.6 C 22.2 31.2, 24.8 32.8, 28.4 31.6 C 31.8 30.4, 34.0 26.8, 35.2 24.4 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.75, lineJoin: 'round' }),
  path('M 34.2 24.2 C 31.4 26.8, 28.4 29.8, 25.0 30.2 C 26.2 27.6, 29.0 25.0, 32.2 23.4 Z', { fill: PIG_SHADOW, opacity: 0.65, skipInSilhouette: true, frontOnly: true }),
  strokePath('M 34.4 24.0 C 31.8 26.2, 30.0 28.8, 28.6 31.2', 'stroke', 1.85, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
];

const EAR_FRONT = mirrorShapesX(EAR_BACK);

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  ellipse(50, 45.6, 7.4, 4.5, { fill: 'accent', stroke: 'stroke', strokeWidth: 2.15, skipInSilhouette: true }),
  ellipse(48.2, 43.3, 3.1, 0.9, { fill: '#F9F2E2', opacity: 0.26, skipInSilhouette: true }),
  ellipse(47.4, 45.8, 1.15, 2.0, { fill: 'stroke', skipInSilhouette: true }),
  ellipse(52.6, 45.8, 1.15, 2.0, { fill: 'stroke', skipInSilhouette: true }),
];

const TAIL: readonly RigShapeSpec[] = [
  strokePath('M 74.6 80.2 C 80.2 82.8, 86.2 80.4, 86.4 76.2 C 86.6 73.2, 83.2 72.4, 82.2 75.0 C 81.4 77.4, 84.4 81.0, 89.2 80.6 C 91.6 80.4, 93.4 78.8, 94.2 77.0', 'stroke', 5.4, { lineCap: 'round', lineJoin: 'round' }),
  strokePath('M 74.6 80.2 C 80.2 82.8, 86.2 80.4, 86.4 76.2 C 86.6 73.2, 83.2 72.4, 82.2 75.0 C 81.4 77.4, 84.4 81.0, 89.2 80.6 C 91.6 80.4, 93.4 78.8, 94.2 77.0', 'primary', 2.2, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  strokePath('M 46.8 81.2 C 49.4 83.2, 53.8 81.4, 53.6 77.8 C 53.4 75.0, 49.6 74.2, 48.6 76.6 C 47.8 78.6, 51.0 81.2, 55.2 79.8', 'stroke', 5.2, { lineCap: 'round', lineJoin: 'round' }),
  strokePath('M 46.8 81.2 C 49.4 83.2, 53.8 81.4, 53.6 77.8 C 53.4 75.0, 49.6 74.2, 48.6 76.6 C 47.8 78.6, 51.0 81.2, 55.2 79.8', 'primary', 2.1, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 30.2 55.0 C 21.4 61.6, 19.2 75.2, 24.4 84.2 C 29.2 89.0, 38.8 90.0, 50 90.0 C 61.2 90.0, 70.8 89.0, 75.6 84.2 C 80.8 75.2, 78.6 61.6, 69.8 55.0 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 71.4 60.0 C 78.0 68.0, 77.6 80.6, 71.0 86.0 C 64.4 89.4, 48.0 89.6, 38.4 88.2 C 54.0 88.2, 67.2 84.0, 71.2 74.6 C 72.8 70.0, 72.6 64.2, 71.4 60.0 Z', { fill: PIG_SHADOW, opacity: 0.42, skipInSilhouette: true }),
  ellipse(50, 75.2, 16.5, 11.4, { fill: 'secondary', opacity: 0.62, skipInSilhouette: true, frontOnly: true }),
  path('M 31.2 85.0 C 40.6 89.2, 59.4 89.2, 68.8 85.0 C 59.4 87.6, 40.6 87.6, 31.2 85.0 Z', { fill: PIG_SHADOW, opacity: 0.4, skipInSilhouette: true, backOnly: true }),
];

const buildPigUpperArm = (side: -1 | 1): readonly RigShapeSpec[] =>
  buildOutwardUpperArm(side, { sDx: 22.0, sy: 64.0, eDx: 28.0, ey: 69.0 });

function buildPigForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 28.0, px = 50 + side * 32.0;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const elbowBridge: RigShapeSpec[] = [
    circle(ex, 69.0, 3.95, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(2.0)} 65.6 C ${xp(1.8)} 68.0, ${xp(3.2)} 70.6, ${xp(2.2)} 73.4 L ${xp(-2.4)} 75.4 C ${xp(-3.8)} 74.0, ${x(-2.8)} 73.4, ${x(-1.8)} 72.8 Z`, { gradient: PIG_WRIST_GRADIENT, stroke: 'none' }),
    strokePath(`M ${x(2.0)} 65.8 C ${xp(1.2)} 67.6, ${xp(2.8)} 69.8, ${xp(2.8)} 71.8`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.8)} 72.8 C ${xp(-2.8)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.2`, 'stroke', 2.15, { lineCap: 'round' }),
  ];
  if (gesture === 'wave' || gesture === 'clap') return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.6)} 73.8, ${xp(5.0)} 77.6, ${xp(2.4)} 78.2 L ${xp(1.2)} 76.2 L ${xp(0.0)} 78.4 C ${xp(-2.6)} 78.2, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.2`, { gradient: HOOF_GRADIENT }, 2.3)];
  if (gesture === 'fist' || gesture === 'guard') return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.2)} 73.6, ${xp(5.0)} 77.6, ${xp(2.6)} 78.4 L ${xp(-0.2)} 78.6 C ${xp(-3.0)} 78.6, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.2`, { gradient: HOOF_GRADIENT }, 2.4, [strokePath(`M ${xp(1.2)} 78.2 L ${xp(1.0)} 75.6`, 'stroke', 1.5, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'point') return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.0)} 73.4, ${xp(4.8)} 76.2, ${xp(3.0)} 77.0 L ${xp(3.6)} 80.4 C ${xp(3.4)} 81.8, ${xp(1.6)} 82.0, ${xp(1.0)} 80.4 L ${xp(0.0)} 77.2 C ${xp(-2.2)} 77.4, ${xp(-3.8)} 76.2, ${xp(-2.6)} 75.2`, { gradient: HOOF_GRADIENT }, 2.3)];
  return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.6 C ${xp(4.8)} 73.8, ${xp(4.2)} 76.8, ${xp(2.0)} 77.6 L ${xp(0.8)} 75.6 L ${xp(-0.4)} 77.8 C ${xp(-2.2)} 77.8, ${xp(-3.4)} 76.4, ${xp(-2.6)} 74.8`, { gradient: HOOF_GRADIENT }, SW)];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  path('M 32.0 84.4 C 31.0 89.2, 33.2 91.6, 37.0 91.6 C 40.8 91.6, 42.8 89.4, 42.2 84.4 L 39.2 83.2 L 37.2 85.4 L 35.0 83.2 Z', { gradient: HOOF_GRADIENT, stroke: 'stroke', strokeWidth: SW, lineJoin: 'round' }),
  strokePath('M 32.0 84.4 L 35.0 83.2 L 37.2 85.4 L 39.2 83.2 L 42.2 84.4', 'stroke', 1.9, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const PLUMP_PIG_RIG: CharacterAppearanceDef = {
  id: 'plump_pig',
  name: 'Plump Pig',
  tagline: 'Ultra-plump rosy mochi piglet with folded floppy ears, oval snout, cleft trotters, and a springy curly tail',
  icon: 'lorc/pig-face',
  massClass: 'heavy',
  defaultEyeStyle: 'googly_wide',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2750, breathIntensity: 0.036, tailCycleMs: 1100,
    tailWagDeg: 14, earSwayDeg: 7, idleTiltDeg: 2.0,
  },
  personality: {
    tempoScale: 0.88, squashElasticity: 1.24, secondaryStiffness: 0.96,
    secondaryDamping: 0.85, idleQuirk: 'pig_snout_wiggle', defaultAdditiveTilt: 0.6,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, earBack: { x: 32, y: 24 }, earFront: { x: 68, y: 24 },
    armBack: { x: 28.0, y: 64.0 }, forearmBack: { x: 22.0, y: 69.0 }, armFront: { x: 72.0, y: 64.0 },
    forearmFront: { x: 78.0, y: 69.0 }, legBack: { x: 36.8, y: 86.5 }, legFront: { x: 63.2, y: 86.5 },
    tail: { x: 75, y: 79 },
  },
  faceCrop: { cx: 50, cy: 37, scale: 1.32 },
  liveArm: {
    shoulderDx: 21.6, shoulderY: 63.8, upperLen: 9.8, foreLen: 9.4,
    restUpperDeg: 14, restForeDeg: -10, shoulderRadius: 3.55, elbowRadius: 3.2,
    wristRadius: 2.7, tipStyle: 'plush_paw', fill: 'primary', tipAccentFill: 'marking',
    tipAccentFrac: 0.38, strokeWidth: SW, restPawOpen: 0.34, restBaseDeg: 40,
    baseOpenDeg: 106, maxLiftDeg: 126,
  },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK, torsoBase: TORSO_BASE,
    ...buildArmParts(buildPigUpperArm, buildPigForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
