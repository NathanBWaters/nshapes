import { MANNEQUIN, MOCHI_BLUSH } from '../mannequin';
import { HIGHLIGHT, INK, SW, SW_INNER, SW_OUTER, buildArmParts, buildOutwardUpperArm, circle, ellipse, inkedPaw, mirrorShapesX, path, rim, strokePath, tone } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#BDBDBB', base: '#9FA0A3', shadow: '#7F7C7F',
  secondaryLit: '#FFFDF8', secondary: '#F5EFE6', secondaryShadow: '#DCD1C1',
  accent: '#5D5450', marking: '#423732', cheek: MOCHI_BLUSH,
  iris: '#F5EFE6', lidFill: '#423732', darkEyeMask: true,
  stroke: INK,
} as const;

const SILVER_SHADOW = '#807B7E';
const CREAM_SHADOW = '#DAD0BF';
const CHARCOAL_PAW = '#423732';
const CHARCOAL_KNUCKLE = '#7A6C64';
const BANDIT_PAD_ROSE = '#D88D88';
const BANDIT_WRIST_GRADIENT = tone('#9FA0A3', '#615855', '#423732', { x1: '0.5', y1: '0', x2: '0.5', y2: '1', stops: [{ offset: 0, color: '#9FA0A3' }, { offset: 0.42, color: '#8A8789' }, { offset: 0.68, color: '#514641' }, { offset: 1, color: '#423732' }] });
const CHARCOAL_PAW_GRADIENT = tone('#5A4D47', '#423732', '#312622');

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 41.0, eyeSpan: 24, templeX: 22, rightTempleX: 78, angle: 0, eyeRadius: 4.2 },
  hat: { x: 50, y: 21.5, bandWidth: 36, angle: 0, earMode: 'between' },
  neck: { x: 50, y: 57.5, width: 39 },
  torso: { x: 50, y: 73.0, width: 58, height: 31 },
  handR: { x: 82.2, y: 74.2, angle: 16 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 47.8, scale: 0.98, kind: 'canine' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 63.6 21.2, 72.8 28.4, 75.2 38.6 L 80.2 44.4 C 76.2 52.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 23.8 52.4, 19.8 44.4 L 24.8 38.6 C 27.2 28.4, 36.4 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 33.4 55.6 C 26.8 52.8, 22.0 48.6, 19.8 44.4 L 24.8 38.6 C 27.2 28.4, 36.4 21.2, 50 21.2 C 63.6 21.2, 72.8 28.4, 75.2 38.6 L 80.2 44.4 C 78.0 48.6, 73.2 52.8, 66.6 55.6', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  ellipse(40.4, 25.8, 4.2, 1.75, { fill: '#F9F2E2', opacity: 0.22, transform: 'rotate(-20 40.4 25.8)', skipInSilhouette: true }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 63.6 21.2, 72.8 28.4, 75.2 38.6 L 80.2 44.4 C 76.2 52.4, 64.4 58.2, 50 58.2 C 35.6 58.2, 23.8 52.4, 19.8 44.4 L 24.8 38.6 C 27.2 28.4, 36.4 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 21.0 44.8 L 28.4 48.6 C 26.0 52.0, 23.8 49.8, 21.0 44.8 Z M 79.0 44.8 L 71.6 48.6 C 74.0 52.0, 76.2 49.8, 79.0 44.8 Z', { fill: 'secondary', opacity: 0.78, skipInSilhouette: true }),
  path('M 47.4 21.8 C 46.8 31.0, 47.8 42.0, 50 48.0 C 52.2 42.0, 53.2 31.0, 52.6 21.8 Z', { fill: 'marking', opacity: 0.42, skipInSilhouette: true }),
  path('M 30.0 52.2 C 39.2 57.6, 60.8 57.6, 70.0 52.2 C 60.8 55.6, 39.2 55.6, 30.0 52.2 Z', { fill: SILVER_SHADOW, opacity: 0.36, skipInSilhouette: true }),
  rim('M 37.6 25.0 C 42.0 22.8, 47.8 22.2, 53.6 22.8', { stroke: HIGHLIGHT, strokeWidth: 2.0, opacity: 0.48 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 21.4 44.2 C 25.0 34.4, 34.4 30.8, 44.2 34.0 C 47.2 35.0, 48.4 39.0, 50 39.0 C 51.6 39.0, 52.8 35.0, 55.8 34.0 C 65.6 30.8, 75.0 34.4, 78.6 44.2 C 74.6 52.4, 63.8 57.6, 50 57.6 C 36.2 57.6, 25.4 52.4, 21.4 44.2 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true }),
  path('M 31.0 54.0 C 38.6 57.6, 61.4 57.6, 69.0 54.0 C 61.4 56.4, 38.6 56.4, 31.0 54.0 Z', { fill: CREAM_SHADOW, opacity: 0.66, skipInSilhouette: true }),
  strokePath('M 34.4 55.8 C 41.0 58.4, 59.0 58.4, 65.6 55.8', 'stroke', 1.55, { opacity: 0.66, lineCap: 'round', skipInSilhouette: true }),
  path('M 26.8 43.2 C 26.2 38.0, 32.0 33.8, 39.2 34.8 C 44.6 35.6, 46.6 39.0, 46.0 42.8 C 45.2 46.2, 40.4 47.0, 34.4 46.6 C 29.6 46.2, 27.2 45.2, 26.8 43.2 Z', { fill: 'marking', stroke: 'none', skipInSilhouette: true, facePlane: true }),
  path('M 73.2 43.2 C 73.8 38.0, 68.0 33.8, 60.8 34.8 C 55.4 35.6, 53.4 39.0, 54.0 42.8 C 54.8 46.2, 59.6 47.0, 65.6 46.6 C 70.4 46.2, 72.8 45.2, 73.2 43.2 Z', { fill: 'marking', stroke: 'none', skipInSilhouette: true, facePlane: true }),
  path('M 45.2 29.4 C 46.8 33.4, 48.6 37.8, 50 40.4 C 51.4 37.8, 53.2 33.4, 54.8 29.4 Z', { fill: 'primary', stroke: 'none', skipInSilhouette: true, facePlane: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [
  path('M 24.4 32.4 C 21.8 23.0, 22.8 13.0, 26.8 11.2 C 31.2 9.4, 38.4 16.0, 41.8 23.2 Z', { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.8, lineJoin: 'round' }),
  path('M 25.8 30.8 C 23.8 23.4, 24.6 15.6, 27.6 14.0 C 31.2 12.6, 36.8 17.8, 39.6 23.6 Z', { fill: 'primary', stroke: 'none', skipInSilhouette: true }),
  path('M 27.8 29.0 C 26.2 23.4, 26.6 17.6, 28.6 16.4 C 31.2 15.6, 35.4 19.6, 37.4 23.8 Z', { fill: 'marking', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 30.6 27.2 L 33.4 25.6 L 32.4 24.2 L 35.6 23.4', 'secondary', SW_INNER, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, frontOnly: true }),
];

const EAR_FRONT = mirrorShapesX(EAR_BACK);

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  path('M 47.0 44.6 C 47.0 43.3, 53.0 43.3, 53.0 44.6 C 53.0 46.2, 51.0 47.2, 50 47.2 C 49.0 47.2, 47.0 46.2, 47.0 44.6 Z', { fill: 'stroke', skipInSilhouette: true }),
  ellipse(48.9, 44.3, 1.0, 0.55, { fill: '#F9F2E2', opacity: 0.34, skipInSilhouette: true }),
];

const TAIL: readonly RigShapeSpec[] = [
  path('M 69.8 85.4 C 81.2 87.8, 93.4 81.8, 95.4 71.2 C 96.4 64.6, 92.2 59.8, 86.2 61.2 C 81.0 62.6, 75.8 68.4, 70.6 74.6 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.75, lineJoin: 'round' }),
  path('M 73.2 72.2 C 75.8 75.6, 76.8 80.6, 75.2 85.2 L 79.4 85.6 C 81.4 80.4, 80.2 74.2, 77.2 68.6 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 81.2 64.6 C 84.8 69.2, 86.4 75.8, 84.4 83.2 L 88.8 80.8 C 91.2 74.2, 89.8 67.2, 85.6 62.0 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 89.6 61.2 C 93.8 62.2, 96.2 66.4, 95.2 71.6 C 94.6 74.6, 93.2 77.0, 91.2 79.0 C 92.6 72.6, 91.8 66.2, 89.6 61.2 Z', { fill: 'marking', skipInSilhouette: true }),
  strokePath('M 69.8 85.4 C 81.2 87.8, 93.4 81.8, 95.4 71.2 C 96.4 64.6, 92.2 59.8, 86.2 61.2 C 81.0 62.6, 75.8 68.4, 70.6 74.6', 'stroke', 2.75, { lineCap: 'round', lineJoin: 'round' }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  path('M 44.8 84.0 C 39.4 79.4, 39.0 69.0, 44.2 61.2 C 46.4 58.2, 48.2 57.2, 50.0 56.8 C 51.8 57.2, 53.6 58.2, 55.8 61.2 C 61.0 69.0, 60.6 79.4, 55.2 84.0 C 52.8 85.6, 47.2 85.6, 44.8 84.0 Z', { fill: 'primary', stroke: 'none' }),
  path('M 42.4 78.6 Q 50.0 77.2 57.6 78.6 L 56.6 82.0 Q 50.0 80.8 43.4 82.0 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 40.8 70.6 Q 50.0 68.8 59.2 70.6 L 58.8 74.2 Q 50.0 72.6 41.2 74.2 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 44.2 61.2 C 46.4 58.2, 48.2 57.2, 50.0 56.8 C 51.8 57.2, 53.6 58.2, 55.8 61.2 L 57.6 64.8 Q 50.0 63.6 42.4 64.8 Z', { fill: 'marking', skipInSilhouette: true }),
  strokePath('M 45.2 84.2 C 39.6 79.8, 39.0 69.2, 44.2 61.2 C 46.4 58.2, 48.2 57.2, 50.0 56.8 C 51.8 57.2, 53.6 58.2, 55.8 61.2 C 61.0 69.2, 60.4 79.8, 54.8 84.2', 'stroke', 2.7, { lineCap: 'round', lineJoin: 'round' }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 30.8 55.2 C 22.8 61.8, 20.4 75.2, 25.0 84.0 C 29.4 88.8, 38.8 89.8, 50 89.8 C 61.2 89.8, 70.6 88.8, 75.0 84.0 C 79.6 75.2, 77.2 61.8, 69.2 55.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 70.8 60.2 C 77.0 68.0, 76.6 80.2, 70.6 85.6 C 64.4 89.0, 48.0 89.2, 38.8 88.0 C 53.8 88.0, 66.4 83.8, 70.4 74.6 C 72.0 70.0, 72.0 64.4, 70.8 60.2 Z', { fill: SILVER_SHADOW, opacity: 0.34, skipInSilhouette: true }),
  path('M 50 61.2 C 60.6 61.2, 68.4 67.4, 67.8 76.6 C 67.2 84.2, 59.8 88.0, 50 88.0 C 40.2 88.0, 32.8 84.2, 32.2 76.6 C 31.6 67.4, 39.4 61.2, 50 61.2 Z', { fill: 'secondary', opacity: 0.94, skipInSilhouette: true, frontOnly: true }),
  path('M 36.2 84.4 C 42.4 88.0, 57.6 88.0, 63.8 84.4 C 57.4 86.6, 42.6 86.6, 36.2 84.4 Z', { fill: CREAM_SHADOW, opacity: 0.62, skipInSilhouette: true, frontOnly: true }),
  path('M 34.4 56.2 C 33.4 61.8, 35.6 66.2, 39.2 67.4 L 40.8 65.8 C 42.4 69.8, 45.4 71.8, 48.0 71.6 L 50.0 73.6 L 52.0 71.6 C 54.6 71.8, 57.6 69.8, 59.2 65.8 L 60.8 67.4 C 64.4 66.2, 66.6 61.8, 65.6 56.2 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 34.4 56.2 C 33.4 61.8, 35.6 66.2, 39.2 67.4 L 40.8 65.8 C 42.4 69.8, 45.4 71.8, 48.0 71.6 L 50.0 73.6 L 52.0 71.6 C 54.6 71.8, 57.6 69.8, 59.2 65.8 L 60.8 67.4 C 64.4 66.2, 66.6 61.8, 65.6 56.2', 'stroke', SW_INNER, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, frontOnly: true }),
  path('M 33.6 55.8 C 42.0 60.4, 58.0 60.4, 66.4 55.8 C 61.4 62.6, 38.6 62.6, 33.6 55.8 Z', { fill: SILVER_SHADOW, opacity: 0.36, skipInSilhouette: true, backOnly: true }),
  path('M 47.4 58.6 C 46.8 67.4, 47.8 76.2, 50.0 82.0 C 52.2 76.2, 53.2 67.4, 52.6 58.6 Z', { fill: 'marking', opacity: 0.32, skipInSilhouette: true, backOnly: true }),
];

const buildRaccoonUpperArm = (side: -1 | 1): readonly RigShapeSpec[] =>
  buildOutwardUpperArm(side, { sDx: 21.8, sy: 63.8, eDx: 28.0, ey: 68.8 });

function buildRaccoonForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 28.0, px = 50 + side * 32.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const elbowBridge: RigShapeSpec[] = [
    circle(ex, 68.8, 3.95, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(2.0)} 65.4 C ${xp(1.8)} 67.8, ${xp(3.4)} 70.6, ${xp(2.4)} 73.6 L ${xp(-2.4)} 75.6 C ${xp(-4.0)} 74.0, ${x(-2.8)} 73.2, ${x(-1.8)} 72.6 Z`, { gradient: BANDIT_WRIST_GRADIENT, stroke: 'none' }),
    strokePath(`M ${x(2.0)} 65.6 C ${xp(1.2)} 67.4, ${xp(2.8)} 69.6, ${xp(3.0)} 71.6`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.8)} 72.6 C ${xp(-3.0)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.0`, 'stroke', 2.15, { lineCap: 'round' }),
  ];
  if (gesture === 'wave') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(6.0)} 73.8, ${xp(5.6)} 77.4, ${xp(3.4)} 77.2 C ${xp(3.0)} 79.6, ${xp(0.4)} 80.0, ${xp(-0.8)} 78.0 C ${xp(-3.2)} 78.6, ${xp(-4.4)} 76.0, ${xp(-2.6)} 75.0`, { gradient: CHARCOAL_PAW_GRADIENT }, 2.3, [ellipse(xp(0.6), 75.2, 2.0, 1.4, { fill: BANDIT_PAD_ROSE, skipInSilhouette: true })])];
  if (gesture === 'fist') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.4)} 73.4, ${xp(5.4)} 77.2, ${xp(3.2)} 78.0 L ${xp(0.2)} 78.6 C ${xp(-3.0)} 78.6, ${xp(-4.2)} 76.2, ${xp(-2.6)} 75.0`, { gradient: CHARCOAL_PAW_GRADIENT }, 2.4, [strokePath(`M ${xp(-2.2)} 74.2 C ${xp(-0.2)} 74.8, ${xp(1.2)} 74.6, ${xp(2.0)} 73.6 M ${xp(1.0)} 77.4 L ${xp(1.2)} 75.6`, CHARCOAL_KNUCKLE, 1.3, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'clap') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.4)} 73.6, ${xp(5.0)} 77.6, ${xp(1.0)} 78.0 C ${xp(-2.2)} 78.2, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.0`, { gradient: CHARCOAL_PAW_GRADIENT }, 2.3, [ellipse(xp(0.6), 75.0, 2.0, 1.35, { fill: BANDIT_PAD_ROSE, skipInSilhouette: true })])];
  if (gesture === 'cheek') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.2)} 74.6, ${xp(4.2)} 77.8, ${xp(1.0)} 78.2 C ${xp(-2.2)} 78.4, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.0`, { gradient: CHARCOAL_PAW_GRADIENT }, 2.3, [strokePath(`M ${xp(-0.4)} 77.4 L ${xp(-0.2)} 75.4 M ${xp(1.8)} 77.2 L ${xp(1.8)} 75.4`, CHARCOAL_KNUCKLE, 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'point') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.0)} 73.2, ${xp(5.0)} 75.8, ${xp(2.8)} 76.4 L ${xp(3.8)} 80.0 C ${xp(4.0)} 81.8, ${xp(2.0)} 82.4, ${xp(1.2)} 81.0 L ${xp(-0.2)} 77.0 C ${xp(-2.2)} 77.2, ${xp(-3.8)} 76.0, ${xp(-2.6)} 75.0`, { gradient: CHARCOAL_PAW_GRADIENT }, 2.3, [strokePath(`M ${xp(-1.6)} 74.2 Q ${xp(0.2)} 75.0 ${xp(1.6)} 74.4`, CHARCOAL_KNUCKLE, 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'guard') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 L ${xp(4.4)} 76.2 C ${xp(3.8)} 78.6, ${xp(-2.8)} 78.8, ${xp(-3.4)} 76.8 L ${xp(-2.6)} 75.0`, { gradient: CHARCOAL_PAW_GRADIENT }, 2.4, [strokePath(`M ${xp(-0.8)} 77.6 L ${xp(-0.6)} 75.4 M ${xp(1.6)} 77.4 L ${xp(1.6)} 75.4`, CHARCOAL_KNUCKLE, 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  return [
    ...elbowBridge,
    path(`M ${xp(2.8)} 71.2 C ${xp(4.8)} 73.6, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.4)} 77.8, ${xp(-3.4)} 76.4, ${xp(-2.6)} 74.4 Z`, { gradient: CHARCOAL_PAW_GRADIENT, stroke: 'none' }),
    strokePath(`M ${xp(2.9)} 71.4 C ${xp(4.8)} 73.6, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.0)} 77.8, ${xp(-2.6)} 76.8, ${xp(-2.8)} 75.0`, 'stroke', SW, { lineCap: 'round', lineJoin: 'round' }),
    strokePath(`M ${xp(-0.4)} 76.8 L ${xp(0.0)} 75.0 M ${xp(1.8)} 76.6 L ${xp(1.8)} 74.8`, CHARCOAL_KNUCKLE, 1.2, { lineCap: 'round', skipInSilhouette: true }),
  ];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  path('M 32.0 83.2 C 34.4 82.0, 39.6 82.0, 42.0 83.4 C 43.0 86.2, 42.8 89.4, 41.2 91.0 C 39.4 92.0, 34.6 92.0, 32.6 91.0 C 30.8 89.4, 30.8 86.0, 32.0 83.2 Z', { gradient: CHARCOAL_PAW_GRADIENT, stroke: 'stroke', strokeWidth: SW, lineJoin: 'round' }),
  path('M 32.2 83.4 C 34.6 82.2, 39.4 82.2, 41.8 83.6 C 41.4 85.2, 39.2 85.8, 37.0 85.8 C 34.6 85.8, 32.6 85.0, 32.2 83.4 Z', { fill: '#9FA0A3', stroke: 'none', skipInSilhouette: true }),
  strokePath('M 32.6 85.0 C 34.8 85.8, 39.2 85.8, 41.4 85.0', CHARCOAL_PAW, 1.15, { opacity: 0.55, lineCap: 'round', skipInSilhouette: true }),
  strokePath('M 35.0 91.0 L 35.4 88.8 M 38.4 91.2 L 38.4 89.0', CHARCOAL_KNUCKLE, 1.3, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const BANDIT_RACCOON_RIG: CharacterAppearanceDef = {
  id: 'bandit_raccoon', name: 'Bandit Raccoon', icon: 'delapouite/raccoon-head',
  tagline: 'Fluffy silver-gray mochi trash-panda with a charcoal bandit mask and bouncy ringed tail',
  massClass: 'nimble', defaultEyeStyle: 'cozy_dots', cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2100, breathIntensity: 0.034, tailCycleMs: 1350,
    tailWagDeg: 18, earSwayDeg: 8, idleTiltDeg: 2.3,
  },
  personality: {
    tempoScale: 1.12, squashElasticity: 1.08, secondaryStiffness: 1.14,
    secondaryDamping: 0.88, idleQuirk: 'raccoon_sneaky_sniff', defaultAdditiveTilt: 1.4,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, earBack: { x: 32, y: 26 }, earFront: { x: 68, y: 26 },
    armBack: { x: 28.2, y: 63.8 }, forearmBack: { x: 22.0, y: 68.8 }, armFront: { x: 71.8, y: 63.8 },
    forearmFront: { x: 78.0, y: 68.8 }, legBack: { x: 36.8, y: 86.5 }, legFront: { x: 63.2, y: 86.5 },
    tail: { x: 72, y: 80 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  liveArm: {
    shoulderDx: 21.4, shoulderY: 63.6, upperLen: 10.0, foreLen: 9.4,
    restUpperDeg: 14, restForeDeg: -10, shoulderRadius: 3.35, elbowRadius: 3.05,
    wristRadius: 2.65, tipStyle: 'plush_paw', fill: 'primary', tipAccentFill: 'marking',
    tipAccentFrac: 0.42, strokeWidth: SW, showPalmPad: true, restPawOpen: 0.38,
    restBaseDeg: 40, baseOpenDeg: 108, maxLiftDeg: 130,
  },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK, torsoBase: TORSO_BASE,
    ...buildArmParts(buildRaccoonUpperArm, buildRaccoonForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
