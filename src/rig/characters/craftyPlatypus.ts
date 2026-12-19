import { MANNEQUIN, MOCHI_BLUSH } from '../mannequin';
import { HIGHLIGHT, INK, SW, SW_OUTER, buildArmParts, circle, ellipse, inkedPaw, mirrorShapesX, path, rim, strokePath, tone } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#A3B2BC', base: '#8796A0', shadow: '#697882',
  secondaryLit: '#EFF4F7', secondary: '#D7DFE4', secondaryShadow: '#B4C0C8',
  accent: '#5D6972', marking: '#424C54', cheek: MOCHI_BLUSH,
  iris: INK, lidFill: '#788791', stroke: INK,
} as const;

const SLATE_SHADOW = '#66757F';
const BILL_GRADIENT = tone('#74828C', '#5D6972', '#4A555E');
const FLIPPER_GRADIENT = tone('#6E7C86', '#5D6972', '#475159');
const PLATY_WRIST_GRADIENT = tone('#8796A0', '#75848E', '#5D6972', { x1: '0.5', y1: '0', x2: '0.5', y2: '1', stops: [{ offset: 0, color: '#8796A0' }, { offset: 0.45, color: '#8796A0' }, { offset: 0.78, color: '#65727B' }, { offset: 1, color: '#5D6972' }] });

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 39.6, eyeSpan: 24, templeX: 25, rightTempleX: 75, angle: 0, eyeRadius: 4.5 },
  hat: { x: 50, y: 21.2, bandWidth: 34, angle: 0, earMode: 'front' },
  neck: { x: 50, y: 57.5, width: 39 },
  torso: { x: 50, y: 73.2, width: 58, height: 31 },
  handR: { x: 81.8, y: 74.0, angle: 14 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 51.0, scale: 0.78, kind: 'beak_short' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 63.0 21.2, 72.2 28.4, 74.2 38.6 C 76.2 41.4, 77.4 44.6, 76.4 48.2 C 74.4 54.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 25.6 54.4, 23.6 48.2 C 22.6 44.6, 23.8 41.4, 25.8 38.6 C 27.8 28.4, 37.0 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 33.4 55.6 C 27.6 53.6, 24.4 50.8, 23.6 48.2 C 22.6 44.6, 23.8 41.4, 25.8 38.6 C 27.8 28.4, 37.0 21.2, 50 21.2 C 63.0 21.2, 72.2 28.4, 74.2 38.6 C 76.2 41.4, 77.4 44.6, 76.4 48.2 C 75.6 50.8, 72.4 53.6, 66.6 55.6', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  ellipse(41.6, 25.6, 4.2, 1.65, { fill: '#F9F2E2', opacity: 0.2, transform: 'rotate(-18 41.6 25.6)', skipInSilhouette: true }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 63.0 21.2, 72.2 28.4, 74.2 38.6 C 76.2 41.4, 77.4 44.6, 76.4 48.2 C 74.4 54.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 25.6 54.4, 23.6 48.2 C 22.6 44.6, 23.8 41.4, 25.8 38.6 C 27.8 28.4, 37.0 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 30.8 52.6 C 39.6 57.6, 60.4 57.6, 69.2 52.6 C 60.4 55.8, 39.6 55.8, 30.8 52.6 Z', { fill: SLATE_SHADOW, opacity: 0.4, skipInSilhouette: true }),
  rim('M 38.2 24.8 C 42.6 22.8, 48.0 22.2, 53.6 22.8', { stroke: HIGHLIGHT, strokeWidth: 1.9, opacity: 0.36 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 71.2 34.4 C 75.8 41.0, 75.2 50.6, 68.0 54.8 C 72.2 49.8, 72.8 41.2, 71.2 34.4 Z', { fill: SLATE_SHADOW, opacity: 0.34, skipInSilhouette: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [];

const EAR_FRONT: readonly RigShapeSpec[] = [];

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  ellipse(50, 52.8, 8.6, 1.8, { fill: SLATE_SHADOW, opacity: 0.48, skipInSilhouette: true }),
  path('M 43.2 43.4 C 45.2 39.8, 54.8 39.8, 56.8 43.4 C 58.6 46.8, 60.8 48.8, 59.8 51.0 C 58.4 53.2, 54.6 53.4, 50 53.4 C 45.4 53.4, 41.6 53.2, 40.2 51.0 C 39.2 48.8, 41.4 46.8, 43.2 43.4 Z', { gradient: BILL_GRADIENT, stroke: 'stroke', strokeWidth: 2.35, lineJoin: 'round', skipInSilhouette: true }),
  strokePath('M 44.4 43.0 C 47.4 41.6, 52.6 41.6, 55.6 43.0', 'stroke', 1.45, { lineCap: 'round', skipInSilhouette: true }),
  ellipse(48.4, 45.4, 3.0, 1.0, { fill: '#97A6B0', opacity: 0.26, skipInSilhouette: true }),
  ellipse(47.2, 49.4, 1.15, 0.72, { fill: 'stroke', transform: 'rotate(14 47.2 49.4)', skipInSilhouette: true }),
  ellipse(52.8, 49.4, 1.15, 0.72, { fill: 'stroke', transform: 'rotate(-14 52.8 49.4)', skipInSilhouette: true }),
];

const TAIL: readonly RigShapeSpec[] = [
  path('M 71.2 86.2 C 81.8 87.2, 92.6 80.6, 95.6 71.4 C 97.4 65.4, 93.4 61.2, 87.0 62.6 C 80.6 64.0, 74.8 70.6, 71.2 78.6 Z', { gradient: FLIPPER_GRADIENT, stroke: 'stroke', strokeWidth: 2.75, lineJoin: 'round' }),
  strokePath('M 79.4 69.2 L 91.6 65.8 M 76.2 74.8 L 93.2 70.2 M 74.2 80.4 L 91.4 75.8 M 77.6 84.6 L 87.4 81.8', 'stroke', 1.35, { opacity: 0.78, lineCap: 'round', skipInSilhouette: true }),
  strokePath('M 81.4 65.8 L 85.4 81.8 M 86.4 63.8 L 90.0 77.6 M 76.8 72.4 L 80.2 84.4', 'stroke', 1.35, { opacity: 0.78, lineCap: 'round', skipInSilhouette: true }),
  strokePath('M 71.2 86.2 C 81.8 87.2, 92.6 80.6, 95.6 71.4 C 97.4 65.4, 93.4 61.2, 87.0 62.6 C 80.6 64.0, 74.8 70.6, 71.2 78.6', 'stroke', 2.75, { lineCap: 'round', lineJoin: 'round' }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  path('M 44.2 84.8 C 41.0 79.4, 41.0 68.8, 44.6 64.2 C 47.4 61.8, 52.6 61.8, 55.4 64.2 C 59.0 68.8, 59.0 79.4, 55.8 84.8 C 53.0 86.4, 47.0 86.4, 44.2 84.8 Z', { gradient: FLIPPER_GRADIENT, stroke: 'stroke', strokeWidth: 2.7, lineJoin: 'round' }),
  strokePath('M 43.2 70.2 L 56.8 68.2 M 42.6 75.8 L 57.4 73.8 M 43.6 81.2 L 56.4 79.4 M 46.6 64.4 L 48.2 84.2 M 52.2 64.4 L 53.6 84.2', 'stroke', 1.3, { opacity: 0.78, lineCap: 'round', skipInSilhouette: true }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 30.8 55.0 C 22.6 61.8, 20.0 75.4, 24.8 84.2 C 29.4 89.0, 38.8 90.0, 50 90.0 C 61.2 90.0, 70.6 89.0, 75.2 84.2 C 80.0 75.4, 77.4 61.8, 69.2 55.0 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 70.8 60.0 C 77.2 68.0, 76.8 80.4, 70.6 85.8 C 64.4 89.2, 48.0 89.4, 38.6 88.2 C 53.8 88.2, 66.6 84.0, 70.6 74.6 C 72.2 70.0, 72.0 64.2, 70.8 60.0 Z', { fill: SLATE_SHADOW, opacity: 0.36, skipInSilhouette: true }),
  path('M 50 60.4 C 61.4 60.4, 68.8 67.2, 68.2 76.8 C 67.6 84.8, 60.0 88.6, 50 88.6 C 40.0 88.6, 32.4 84.8, 31.8 76.8 C 31.2 67.2, 38.6 60.4, 50 60.4 Z', { fill: 'secondary', opacity: 0.96, skipInSilhouette: true, frontOnly: true }),
  path('M 36.2 84.8 C 42.4 88.4, 57.6 88.4, 63.8 84.8 C 57.4 87.0, 42.6 87.0, 36.2 84.8 Z', { fill: '#B6C2CA', opacity: 0.56, skipInSilhouette: true, frontOnly: true }),
  path('M 31.4 84.8 C 40.6 89.0, 59.4 89.0, 68.6 84.8 C 59.4 87.4, 40.6 87.4, 31.4 84.8 Z', { fill: SLATE_SHADOW, opacity: 0.4, skipInSilhouette: true, backOnly: true }),
];

function buildPlatypusUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 21.8, ex = 50 + side * 27.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2), xe = (dx: number) => +(ex + side * dx).toFixed(2);
  return [
    circle(sx, 64.0, 4.4, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(-2.4)} 60.6 L ${xe(1.8)} 65.2 A 4.0 4.0 0 0 ${side > 0 ? 1 : 0} ${xe(-2.0)} 72.6 L ${x(-3.0)} 67.6 Z`, { fill: 'primary', stroke: 'none' }),
    circle(ex, 68.8, 3.9, { fill: 'primary', stroke: 'none' }),
    strokePath(`M ${x(1.6)} 60.2 C ${x(5.0)} 61.8, ${xe(-0.4)} 63.8, ${xe(2.0)} 65.8`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.8)} 68.4 C ${x(1.2)} 70.2, ${xe(-3.4)} 71.6, ${xe(-1.8)} 72.6`, 'stroke', 2.1, { lineCap: 'round' }),
  ];
}

function buildPlatypusForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 27.8, px = 50 + side * 31.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const elbowBridge: RigShapeSpec[] = [
    circle(ex, 68.8, 3.9, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(2.0)} 65.6 C ${xp(1.8)} 67.8, ${xp(3.2)} 70.4, ${xp(2.2)} 73.2 L ${xp(-2.4)} 75.2 C ${xp(-3.8)} 73.8, ${x(-2.8)} 73.2, ${x(-1.8)} 72.6 Z`, { gradient: PLATY_WRIST_GRADIENT, stroke: 'none' }),
    strokePath(`M ${x(2.0)} 65.8 C ${xp(1.2)} 67.6, ${xp(2.8)} 69.8, ${xp(2.8)} 71.8`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.8)} 72.6 C ${xp(-2.8)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.0`, 'stroke', 2.15, { lineCap: 'round' }),
  ];
  if (gesture === 'fist' || gesture === 'guard') return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.2)} 73.6, ${xp(5.0)} 77.6, ${xp(2.4)} 78.2 L ${xp(-0.2)} 78.4 C ${xp(-3.0)} 78.4, ${xp(-4.0)} 76.2, ${xp(-2.6)} 75.0`, { gradient: FLIPPER_GRADIENT }, 2.35, [strokePath(`M ${xp(-0.2)} 77.6 L ${xp(0.0)} 75.2 M ${xp(1.8)} 77.4 L ${xp(1.6)} 75.0`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'point') return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.0)} 73.4, ${xp(4.8)} 76.0, ${xp(3.0)} 76.8 L ${xp(4.0)} 80.6 C ${xp(3.6)} 82.0, ${xp(1.6)} 82.2, ${xp(1.0)} 80.4 L ${xp(0.0)} 77.2 C ${xp(-2.2)} 77.4, ${xp(-3.8)} 76.0, ${xp(-2.6)} 75.0`, { gradient: FLIPPER_GRADIENT }, 2.3)];
  const spread = gesture === 'wave' ? 1.2 : 0;
  return [...elbowBridge, ...inkedPaw(`M ${xp(2.8)} 71.8 C ${xp(5.4 + spread)} 73.6, ${xp(5.4 + spread)} 76.6, ${xp(3.4 + spread * 0.5)} 77.4 C ${xp(2.6)} 79.2, ${xp(0.4)} 79.4, ${xp(-0.6)} 77.6 C ${xp(-2.6 - spread * 0.4)} 78.2, ${xp(-4.2)} 76.4, ${xp(-2.6)} 75.0`, { gradient: FLIPPER_GRADIENT }, SW, [strokePath(`M ${xp(0.0)} 77.2 L ${xp(0.2)} 74.6 M ${xp(2.2)} 76.8 L ${xp(1.8)} 74.4`, 'stroke', 1.2, { lineCap: 'round', skipInSilhouette: true })])];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  path('M 32.6 85.2 Q 37.0 83.8 41.4 85.0 L 42.4 88.8 C 42.8 90.8, 40.4 91.8, 38.0 91.0 C 36.4 92.2, 33.4 92.2, 31.8 91.0 C 29.4 91.6, 27.6 90.8, 28.4 89.2 Z', { gradient: FLIPPER_GRADIENT, stroke: 'stroke', strokeWidth: SW, lineJoin: 'round' }),
  strokePath('M 34.4 90.4 L 35.4 87.4 M 37.8 90.4 L 38.0 87.4', 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const CRAFTY_PLATYPUS_RIG: CharacterAppearanceDef = {
  id: 'crafty_platypus',
  name: 'Crafty Platypus',
  tagline: 'Quirky slate-grey mochi platypus with a broad duckbill, webbed flippers, and a cross-hatched beaver tail',
  icon: 'ui/platypus',
  massClass: 'standard',
  defaultEyeStyle: 'googly_wide',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2450, breathIntensity: 0.036, tailCycleMs: 1650,
    tailWagDeg: 14, earSwayDeg: 5, idleTiltDeg: 2.0,
  },
  personality: {
    tempoScale: 1.06, squashElasticity: 1.2, secondaryStiffness: 0.9,
    secondaryDamping: 0.86, idleQuirk: 'platypus_tail_paddle', defaultAdditiveTilt: 0.8,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, armBack: { x: 28.2, y: 64.0 }, forearmBack: { x: 22.2, y: 68.8 },
    armFront: { x: 71.8, y: 64.0 }, forearmFront: { x: 77.8, y: 68.8 }, legBack: { x: 36.8, y: 86.5 },
    legFront: { x: 63.2, y: 86.5 }, tail: { x: 73, y: 80 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  liveArm: {
    shoulderDx: 21.4, shoulderY: 63.8, upperLen: 9.8, foreLen: 9.2,
    restUpperDeg: 14, restForeDeg: -10, shoulderRadius: 3.35, elbowRadius: 3.0,
    wristRadius: 2.55, tipStyle: 'webbed_3', fill: 'primary', tipAccentFill: 'accent',
    tipAccentFrac: 0.42, strokeWidth: SW, restPawOpen: 0.45, restBaseDeg: 40,
    baseOpenDeg: 108, maxLiftDeg: 130,
  },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK, torsoBase: TORSO_BASE,
    ...buildArmParts(buildPlatypusUpperArm, buildPlatypusForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
