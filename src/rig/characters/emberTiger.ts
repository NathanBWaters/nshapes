import { MANNEQUIN, MOCHI_BLUSH } from '../mannequin';
import { HIGHLIGHT, INK, SW, SW_OUTER, buildArmParts, buildOutwardUpperArm, circle, ellipse, inkedPaw, mirrorShapesX, path, rim, strokePath, tone } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#F3B674', base: '#E49A52', shadow: '#C27636',
  secondaryLit: '#FFFDF8', secondary: '#FBF2DF', secondaryShadow: '#DFCEB0',
  accent: '#DF938E', marking: '#3D271C', cheek: MOCHI_BLUSH,
  iris: INK, lidFill: '#D48A45', stroke: INK,
} as const;

const TIGER_SHADOW = '#BD7032';
const CREAM_SHADOW = '#DCCAA8';
const TIGER_NOSE_PINK = '#DF938E';
const TIGER_PAD_ROSE = '#E39790';
const TIGER_WRIST_GRADIENT = tone('#E49A52', '#ECB476', '#FBF2DF', { x1: '0.5', y1: '0', x2: '0.5', y2: '1', stops: [{ offset: 0, color: '#E49A52' }, { offset: 0.45, color: '#E49A52' }, { offset: 0.72, color: '#F5DFC0' }, { offset: 1, color: '#FBF2DF' }] });
const CREAM_PAW_GRADIENT = tone('#FFFDF8', '#FBF2DF', '#E4D4B8');

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 41.2, eyeSpan: 23, templeX: 21, rightTempleX: 79, angle: 0, eyeRadius: 4.3 },
  hat: { x: 50, y: 21.5, bandWidth: 36, angle: 0, earMode: 'between' },
  neck: { x: 50, y: 57.5, width: 39 },
  torso: { x: 50, y: 73.0, width: 58, height: 31 },
  handR: { x: 82.0, y: 74.2, angle: 16 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 48.2, scale: 0.96, kind: 'cat' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.4 21.2, 74.0 27.6, 76.2 37.6 L 80.6 41.2 L 77.8 44.6 L 80.2 47.6 C 75.8 54.0, 64.6 58.2, 50 58.2 C 35.4 58.2, 24.2 54.0, 19.8 47.6 L 22.2 44.6 L 19.4 41.2 L 23.8 37.6 C 26.0 27.6, 35.6 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 33.4 55.8 C 26.6 53.6, 21.8 50.6, 19.8 47.6 L 22.2 44.6 L 19.4 41.2 L 23.8 37.6 C 26.0 27.6, 35.6 21.2, 50 21.2 C 64.4 21.2, 74.0 27.6, 76.2 37.6 L 80.6 41.2 L 77.8 44.6 L 80.2 47.6 C 78.2 50.6, 73.4 53.6, 66.6 55.8', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  ellipse(40.6, 25.4, 4.0, 1.65, { fill: '#F9F2E2', opacity: 0.22, transform: 'rotate(-18 40.6 25.4)', skipInSilhouette: true }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.4 21.2, 74.0 27.6, 76.2 37.6 L 80.6 41.2 L 77.8 44.6 L 80.2 47.6 C 75.8 54.0, 64.6 58.2, 50 58.2 C 35.4 58.2, 24.2 54.0, 19.8 47.6 L 22.2 44.6 L 19.4 41.2 L 23.8 37.6 C 26.0 27.6, 35.6 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 20.6 47.2 L 26.8 49.4 C 25.0 52.2, 22.4 50.2, 20.6 47.2 Z M 79.4 47.2 L 73.2 49.4 C 75.0 52.2, 77.6 50.2, 79.4 47.2 Z', { fill: 'secondary', opacity: 0.84, skipInSilhouette: true }),
  path('M 47.8 21.8 L 52.2 21.8 L 50.6 33.4 L 49.4 33.4 Z M 37.0 24.0 C 41.4 26.0, 44.6 28.0, 46.8 30.8 C 43.2 29.6, 39.2 27.8, 35.2 26.2 Z M 63.0 24.0 C 58.6 26.0, 55.4 28.0, 53.2 30.8 C 56.8 29.6, 60.8 27.8, 64.8 26.2 Z', { fill: 'marking', opacity: 0.85, skipInSilhouette: true }),
  path('M 23.8 39.2 C 28.0 39.8, 31.6 41.2, 34.4 43.0 C 30.6 42.6, 26.8 42.0, 22.8 41.4 Z M 76.2 39.2 C 72.0 39.8, 68.4 41.2, 65.6 43.0 C 69.4 42.6, 73.2 42.0, 77.2 41.4 Z', { fill: 'marking', opacity: 0.8, skipInSilhouette: true }),
  path('M 30.0 52.6 C 39.2 57.6, 60.8 57.6, 70.0 52.6 C 60.8 55.8, 39.2 55.8, 30.0 52.6 Z', { fill: TIGER_SHADOW, opacity: 0.34, skipInSilhouette: true }),
  rim('M 37.6 24.8 C 42.0 22.8, 47.8 22.2, 53.6 22.8', { stroke: HIGHLIGHT, strokeWidth: 2.0, opacity: 0.45 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 21.0 47.2 C 26.2 45.2, 33.0 45.6, 39.0 46.8 C 43.4 45.2, 56.6 45.2, 61.0 46.8 C 67.0 45.6, 73.8 45.2, 79.0 47.2 C 74.6 53.6, 63.8 57.8, 50 57.8 C 36.2 57.8, 25.4 53.6, 21.0 47.2 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true }),
  ellipse(38.2, 40.4, 6.4, 7.4, { fill: 'secondary', transform: 'rotate(-8 38.2 40.4)', skipInSilhouette: true, facePlane: true }),
  ellipse(61.8, 40.4, 6.4, 7.4, { fill: 'secondary', transform: 'rotate(8 61.8 40.4)', skipInSilhouette: true, facePlane: true }),
  ellipse(50, 44.2, 4.0, 2.6, { fill: '#D8965E', opacity: 0.52, skipInSilhouette: true, facePlane: true }),
  path('M 38.4 25.6 C 42.6 23.6, 47.2 22.8, 50.0 22.8 C 52.8 22.8, 57.4 23.6, 61.6 25.6 C 57.4 25.4, 53.4 25.0, 50.0 24.8 C 46.6 25.0, 42.6 25.4, 38.4 25.6 Z', { fill: 'marking', skipInSilhouette: true, facePlane: true }),
  path('M 40.2 29.8 C 44.0 27.6, 47.4 26.2, 50.0 24.4 C 52.6 26.2, 56.0 27.6, 59.8 29.8 C 55.8 29.2, 52.6 28.0, 50.0 26.8 C 47.4 28.0, 44.2 29.2, 40.2 29.8 Z', { fill: 'marking', skipInSilhouette: true, facePlane: true }),
  ellipse(45.6, 31.8, 2.4, 0.95, { fill: 'marking', transform: 'rotate(-36 45.6 31.8)', skipInSilhouette: true, facePlane: true }),
  ellipse(54.4, 31.8, 2.4, 0.95, { fill: 'marking', transform: 'rotate(36 54.4 31.8)', skipInSilhouette: true, facePlane: true }),
  ellipse(40.8, 34.4, 1.3, 1.85, { fill: 'marking', transform: 'rotate(-10 40.8 34.4)', skipInSilhouette: true, facePlane: true }),
  ellipse(59.2, 34.4, 1.3, 1.85, { fill: 'marking', transform: 'rotate(10 59.2 34.4)', skipInSilhouette: true, facePlane: true }),
  path('M 25.0 34.8 C 22.8 40.2, 23.6 46.8, 28.4 51.4 C 26.4 46.2, 25.8 40.6, 27.6 35.4 Z', { fill: 'marking', skipInSilhouette: true, hideOnYawSide: 'left' }),
  path('M 29.4 38.2 C 28.0 42.2, 29.0 46.6, 33.2 49.4 C 31.2 45.4, 30.8 41.8, 31.6 38.6 Z', { fill: 'marking', skipInSilhouette: true, hideOnYawSide: 'left' }),
  path('M 75.0 34.8 C 77.2 40.2, 76.4 46.8, 71.6 51.4 C 73.6 46.2, 74.2 40.6, 72.4 35.4 Z', { fill: 'marking', skipInSilhouette: true, hideOnYawSide: 'right' }),
  path('M 70.6 38.2 C 72.0 42.2, 71.0 46.6, 66.8 49.4 C 68.8 45.4, 69.2 41.8, 68.4 38.6 Z', { fill: 'marking', skipInSilhouette: true, hideOnYawSide: 'right' }),
  path('M 31.4 54.4 C 39.0 57.8, 61.0 57.8, 68.6 54.4 C 61.0 56.6, 39.0 56.6, 31.4 54.4 Z', { fill: CREAM_SHADOW, opacity: 0.62, skipInSilhouette: true }),
  strokePath('M 34.4 56.0 C 41.0 58.4, 59.0 58.4, 65.6 56.0', 'stroke', 1.5, { opacity: 0.62, lineCap: 'round', skipInSilhouette: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [
  path('M 26.8 30.8 C 22.8 26.4, 22.8 18.2, 27.6 15.6 C 32.0 13.4, 37.8 17.6, 39.2 24.0 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.8, lineJoin: 'round' }),
  path('M 28.4 28.6 C 25.8 25.4, 25.8 20.0, 28.8 18.4 C 31.6 17.0, 35.4 19.8, 36.4 24.4 Z', { fill: 'secondary', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 30.2 26.4 L 32.4 25.2 L 31.8 23.8', 'stroke', 1.25, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, frontOnly: true }),
];

const EAR_FRONT = mirrorShapesX(EAR_BACK);

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  path('M 46.2 44.6 C 46.2 43.4, 53.8 43.4, 53.8 44.6 C 53.8 46.2, 51.4 47.6, 50 47.6 C 48.6 47.6, 46.2 46.2, 46.2 44.6 Z', { fill: TIGER_NOSE_PINK, stroke: 'stroke', strokeWidth: 1.65, lineJoin: 'round', skipInSilhouette: true }),
  ellipse(48.8, 44.6, 1.0, 0.45, { fill: '#F9F2E2', opacity: 0.34, skipInSilhouette: true }),
  ellipse(42.4, 48.2, 0.9, 0.48, { fill: 'marking', opacity: 0.72, skipInSilhouette: true }),
  ellipse(57.6, 48.2, 0.9, 0.48, { fill: 'marking', opacity: 0.72, skipInSilhouette: true }),
];

const TAIL: readonly RigShapeSpec[] = [
  path('M 72.2 85.4 C 82.6 87.2, 91.8 81.8, 93.6 70.6 C 94.4 65.2, 91.0 62.0, 87.2 63.4 C 84.4 64.6, 84.2 68.4, 83.4 72.8 C 82.2 78.2, 78.0 80.2, 72.4 79.0 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.75, lineJoin: 'round' }),
  path('M 76.6 79.4 L 79.8 79.0 L 79.6 85.2 L 76.0 85.4 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 82.4 75.8 L 85.8 78.8 L 88.2 76.4 L 84.0 72.8 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 84.6 69.2 L 93.0 71.2 L 93.6 68.0 L 85.2 66.2 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 86.2 64.6 C 88.4 62.2, 93.0 63.2, 93.4 66.6 C 90.8 66.0, 88.2 65.4, 86.2 64.6 Z', { fill: 'marking', skipInSilhouette: true }),
  strokePath('M 72.2 85.4 C 82.6 87.2, 91.8 81.8, 93.6 70.6 C 94.4 65.2, 91.0 62.0, 87.2 63.4 C 84.4 64.6, 84.2 68.4, 83.4 72.8 C 82.2 78.2, 78.0 80.2, 72.4 79.0', 'stroke', 2.75, { lineCap: 'round', lineJoin: 'round' }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  path('M 46.6 83.8 C 45.2 77.6, 45.0 69.0, 47.4 63.6 C 48.8 61.2, 52.6 61.4, 53.6 64.4 C 54.6 68.6, 54.4 77.2, 53.2 83.8 C 51.4 85.4, 48.4 85.4, 46.6 83.8 Z', { fill: 'primary', stroke: 'none' }),
  path('M 46.6 64.2 C 48.2 61.4, 52.6 61.6, 53.6 64.6 L 53.9 67.4 Q 50.0 66.6 46.2 67.4 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 45.8 71.2 L 54.2 71.2 L 54.0 74.2 L 46.0 74.2 Z M 46.2 77.8 L 53.8 77.8 L 53.6 80.6 L 46.4 80.6 Z', { fill: 'marking', skipInSilhouette: true }),
  strokePath('M 46.6 83.8 C 45.2 77.6, 45.0 69.0, 47.4 63.6 C 48.8 61.2, 52.6 61.4, 53.6 64.4 C 54.6 68.6, 54.4 77.2, 53.2 83.8', 'stroke', 2.7, { lineCap: 'round', lineJoin: 'round' }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 30.8 55.2 C 22.8 61.8, 20.4 75.2, 25.0 84.0 C 29.4 88.8, 38.8 89.8, 50 89.8 C 61.2 89.8, 70.6 88.8, 75.0 84.0 C 79.6 75.2, 77.2 61.8, 69.2 55.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 70.8 60.2 C 77.0 68.0, 76.6 80.2, 70.6 85.6 C 64.4 89.0, 48.0 89.2, 38.8 88.0 C 53.8 88.0, 66.4 83.8, 70.4 74.6 C 72.0 70.0, 72.0 64.4, 70.8 60.2 Z', { fill: TIGER_SHADOW, opacity: 0.3, skipInSilhouette: true }),
  path('M 50 58.6 C 61.4 58.6, 68.8 65.8, 68.0 76.4 C 67.2 84.4, 59.8 88.4, 50 88.4 C 40.2 88.4, 32.8 84.4, 32.0 76.4 C 31.2 65.8, 38.6 58.6, 50 58.6 Z', { fill: 'secondary', opacity: 0.96, skipInSilhouette: true, frontOnly: true }),
  path('M 36.2 84.6 C 42.4 88.2, 57.6 88.2, 63.8 84.6 C 57.4 86.8, 42.6 86.8, 36.2 84.6 Z', { fill: CREAM_SHADOW, opacity: 0.58, skipInSilhouette: true, frontOnly: true }),
  path('M 22.8 70.4 C 26.8 70.2, 30.8 71.2, 33.4 72.6 C 30.0 73.2, 26.2 73.2, 22.6 73.0 Z M 23.0 76.8 C 27.6 76.6, 32.2 77.6, 35.2 79.4 C 31.2 80.2, 27.0 80.2, 23.6 79.8 Z M 25.4 82.8 C 29.4 82.6, 33.4 83.6, 36.4 85.2 C 32.8 86.0, 29.2 85.8, 26.4 85.0 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 77.2 70.4 C 73.2 70.2, 69.2 71.2, 66.6 72.6 C 70.0 73.2, 73.8 73.2, 77.4 73.0 Z M 77.0 76.8 C 72.4 76.6, 67.8 77.6, 64.8 79.4 C 68.8 80.2, 73.0 80.2, 76.4 79.8 Z M 74.6 82.8 C 70.6 82.6, 66.6 83.6, 63.6 85.2 C 67.2 86.0, 70.8 85.8, 73.6 85.0 Z', { fill: 'marking', skipInSilhouette: true }),
  path('M 47.4 57.4 C 46.8 66.8, 47.8 76.2, 50.0 82.8 C 52.2 76.2, 53.2 66.8, 52.6 57.4 Z', { fill: 'marking', opacity: 0.88, skipInSilhouette: true, backOnly: true }),
  strokePath('M 30.0 64.2 Q 38.0 66.4 44.2 68.4 M 28.4 71.6 Q 37.2 74.0 43.8 75.8 M 70.0 64.2 Q 62.0 66.4 55.8 68.4 M 71.6 71.6 Q 62.8 74.0 56.2 75.8', 'marking', 2.8, { lineCap: 'round', opacity: 0.88, skipInSilhouette: true, backOnly: true }),
  strokePath('M 26.2 60.4 C 21.8 68.0, 21.4 77.8, 25.0 84.0 M 73.8 60.4 C 78.2 68.0, 78.6 77.8, 75.0 84.0', 'stroke', SW_OUTER, { lineCap: 'round', skipInSilhouette: true }),
];

const buildTigerUpperArm = (side: -1 | 1): readonly RigShapeSpec[] =>
  buildOutwardUpperArm(side, {
    sDx: 21.8, sy: 63.8, eDx: 28.0, ey: 68.8,
    extra: (x) => [path(`M ${x(2.0)} 61.8 C ${x(4.4)} 64.2, ${x(3.0)} 67.0, ${x(0.8)} 68.0 C ${x(1.6)} 65.8, ${x(2.4)} 63.8, ${x(0.8)} 61.6 Z`, { fill: 'marking', skipInSilhouette: true })],
  });

function buildTigerForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 28.0, px = 50 + side * 32.0;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const elbowBridge: RigShapeSpec[] = [
    circle(ex, 68.8, 3.95, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(2.0)} 65.4 C ${xp(1.8)} 67.8, ${xp(3.4)} 70.6, ${xp(2.4)} 73.6 L ${xp(-2.4)} 75.6 C ${xp(-4.0)} 74.0, ${x(-2.8)} 73.2, ${x(-1.8)} 72.6 Z`, { gradient: TIGER_WRIST_GRADIENT, stroke: 'none' }),
    path(`M ${x(1.2)} 66.8 C ${xp(1.2)} 68.8, ${xp(0.0)} 70.6, ${xp(-1.6)} 71.2 C ${xp(-0.2)} 69.6, ${x(0.4)} 68.2, ${x(-0.2)} 66.6 Z`, { fill: 'marking', skipInSilhouette: true }),
    strokePath(`M ${x(2.0)} 65.6 C ${xp(1.2)} 67.4, ${xp(2.8)} 69.6, ${xp(3.0)} 71.6`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.8)} 72.6 C ${xp(-3.0)} 73.6, ${xp(-3.2)} 74.4, ${xp(-2.6)} 75.0`, 'stroke', 2.15, { lineCap: 'round' }),
  ];
  if (gesture === 'wave') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(6.0)} 73.8, ${xp(5.6)} 77.4, ${xp(3.4)} 77.2 C ${xp(3.0)} 79.6, ${xp(0.4)} 80.0, ${xp(-0.8)} 78.0 C ${xp(-3.2)} 78.6, ${xp(-4.4)} 76.0, ${xp(-2.6)} 75.0`, { gradient: CREAM_PAW_GRADIENT }, 2.3, [ellipse(xp(0.6), 75.2, 2.0, 1.4, { fill: TIGER_PAD_ROSE, skipInSilhouette: true })])];
  if (gesture === 'fist') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.4)} 73.4, ${xp(5.4)} 77.2, ${xp(3.2)} 78.0 L ${xp(0.2)} 78.6 C ${xp(-3.0)} 78.6, ${xp(-4.2)} 76.2, ${xp(-2.6)} 75.0`, { gradient: CREAM_PAW_GRADIENT }, 2.4, [strokePath(`M ${xp(-2.0)} 74.4 C ${xp(0.0)} 75.0, ${xp(1.4)} 74.6, ${xp(2.2)} 73.6 M ${xp(1.0)} 77.6 L ${xp(1.2)} 75.6`, 'stroke', 1.35, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'clap') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.4)} 73.6, ${xp(5.0)} 77.6, ${xp(1.0)} 78.0 C ${xp(-2.2)} 78.2, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.0`, { gradient: CREAM_PAW_GRADIENT }, 2.3, [ellipse(xp(0.6), 75.0, 2.0, 1.35, { fill: TIGER_PAD_ROSE, skipInSilhouette: true })])];
  if (gesture === 'cheek') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.2)} 74.6, ${xp(4.2)} 77.8, ${xp(1.0)} 78.2 C ${xp(-2.2)} 78.4, ${xp(-4.0)} 76.4, ${xp(-2.6)} 75.0`, { gradient: CREAM_PAW_GRADIENT }, 2.3, [strokePath(`M ${xp(-0.4)} 77.4 L ${xp(-0.2)} 75.4 M ${xp(1.8)} 77.2 L ${xp(1.8)} 75.4`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'point') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 C ${xp(5.0)} 73.2, ${xp(5.0)} 75.8, ${xp(2.8)} 76.4 L ${xp(3.8)} 80.0 C ${xp(4.0)} 81.8, ${xp(2.0)} 82.4, ${xp(1.2)} 81.0 L ${xp(-0.2)} 77.0 C ${xp(-2.2)} 77.2, ${xp(-3.8)} 76.0, ${xp(-2.6)} 75.0`, { gradient: CREAM_PAW_GRADIENT }, 2.3, [strokePath(`M ${xp(-1.6)} 74.2 Q ${xp(0.2)} 75.0 ${xp(1.6)} 74.4`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'guard') return [...elbowBridge, ...inkedPaw(`M ${xp(3.0)} 71.6 L ${xp(4.4)} 76.2 C ${xp(3.8)} 78.6, ${xp(-2.8)} 78.8, ${xp(-3.4)} 76.8 L ${xp(-2.6)} 75.0`, { gradient: CREAM_PAW_GRADIENT }, 2.4, [strokePath(`M ${xp(-0.8)} 77.6 L ${xp(-0.6)} 75.4 M ${xp(1.6)} 77.4 L ${xp(1.6)} 75.4`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  return [
    ...elbowBridge,
    path(`M ${xp(2.8)} 71.2 C ${xp(4.8)} 73.6, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.4)} 77.8, ${xp(-3.4)} 76.4, ${xp(-2.6)} 74.4 Z`, { gradient: CREAM_PAW_GRADIENT, stroke: 'none' }),
    strokePath(`M ${xp(2.9)} 71.4 C ${xp(4.8)} 73.6, ${xp(4.0)} 77.0, ${xp(1.0)} 77.4 C ${xp(-1.0)} 77.8, ${xp(-2.6)} 76.8, ${xp(-2.8)} 75.0`, 'stroke', SW, { lineCap: 'round', lineJoin: 'round' }),
    strokePath(`M ${xp(-0.4)} 76.8 L ${xp(0.0)} 75.0 M ${xp(1.8)} 76.6 L ${xp(1.8)} 74.8`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true }),
  ];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  path('M 31.6 83.4 C 34.2 82.0, 39.8 82.0, 42.2 83.6 C 43.2 86.2, 43.0 89.4, 41.4 91.0 C 39.6 92.0, 34.6 92.0, 32.4 91.0 C 30.6 89.4, 30.6 86.2, 31.6 83.4 Z', { fill: 'secondary', stroke: 'stroke', strokeWidth: SW, lineJoin: 'round' }),
  strokePath('M 34.8 91.0 L 35.2 88.8 M 38.4 91.2 L 38.4 89.0', 'stroke', 1.3, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const EMBER_TIGER_RIG: CharacterAppearanceDef = {
  id: 'ember_tiger',
  name: 'Ember Tiger',
  tagline: 'Plush golden-amber mochi tiger with bold espresso stripes, tufted cheeks, and a proud striped tail',
  icon: 'delapouite/tiger-head',
  massClass: 'standard',
  defaultEyeStyle: 'diamond_gleam',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2200, breathIntensity: 0.036, tailCycleMs: 1350,
    tailWagDeg: 18, earSwayDeg: 6, idleTiltDeg: 2.0,
  },
  personality: {
    tempoScale: 1.06, squashElasticity: 1.12, secondaryStiffness: 1.1,
    secondaryDamping: 0.88, idleQuirk: 'tiger_ember_prowl', defaultAdditiveTilt: 1.0,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, earBack: { x: 31, y: 24 }, earFront: { x: 69, y: 24 },
    armBack: { x: 28.2, y: 63.8 }, forearmBack: { x: 22.0, y: 68.8 }, armFront: { x: 71.8, y: 63.8 },
    forearmFront: { x: 78.0, y: 68.8 }, legBack: { x: 36.8, y: 86.5 }, legFront: { x: 63.2, y: 86.5 },
    tail: { x: 74, y: 81 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  liveArm: {
    shoulderDx: 21.4, shoulderY: 63.6, upperLen: 10.0, foreLen: 9.4,
    restUpperDeg: 14, restForeDeg: -10, shoulderRadius: 3.4, elbowRadius: 3.1,
    wristRadius: 2.7, tipStyle: 'plush_paw', fill: 'primary', tipAccentFill: 'secondary',
    tipAccentFrac: 0.4, strokeWidth: SW, showPalmPad: true, restPawOpen: 0.38,
    restBaseDeg: 40, baseOpenDeg: 108, maxLiftDeg: 130,
  },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK, torsoBase: TORSO_BASE,
    ...buildArmParts(buildTigerUpperArm, buildTigerForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
