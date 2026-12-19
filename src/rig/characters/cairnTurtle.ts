import { MANNEQUIN, MOCHI_BLUSH } from '../mannequin';
import { HIGHLIGHT, INK, SW, SW_INNER, SW_OUTER, buildArmParts, circle, ellipse, inkedPaw, mirrorShapesX, path, radGrad, rim, strokePath, tone } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#9ECBA9', base: '#7DAE8A', shadow: '#5D8B6B',
  secondaryLit: '#F3FAEE', secondary: '#E6F2DF', secondaryShadow: '#C7DCBE',
  accent: '#6F7A82', marking: '#578263', cheek: MOCHI_BLUSH,
  iris: INK, lidFill: '#7DAE8A', darkEyeMask: false,
  stroke: INK,
} as const;

const JADE_SHADOW = '#5B8869';
const PLASTRON_SHADOW = '#C4D9BA';
const PLASTRON_LINE = '#B4C9AA';
const SHELL_SCUTE_INK = '#495259';
const SHELL_MOSS_SOFT = '#78A377';
const SHELL_MOSS_LIT = '#96BE92';
const GRANITE_SHELL_GRADIENT = tone('#8D98A0', '#6F7A82', '#525C64', { x1: '0.18', y1: '0.08', x2: '0.84', y2: '0.94', stops: [{ offset: 0, color: '#8D98A0' }, { offset: 0.52, color: '#6F7A82' }, { offset: 1, color: '#525C64' }] });
const GRANITE_RIM_GRADIENT = tone('#A6B0B6', '#838E96', '#5D6770', { x1: '0.5', y1: '0', x2: '0.5', y2: '1', stops: [{ offset: 0, color: '#A6B0B6' }, { offset: 0.55, color: '#838E96' }, { offset: 1, color: '#5D6770' }] });
const PLASTRON_GLOW = radGrad('50%', '42%', '56%', [{ offset: 0, color: '#F7FCF4', opacity: 0.8 }, { offset: 0.68, color: '#E6F2DF', opacity: 0.2 }, { offset: 1, color: '#C7DCBE', opacity: 0 }]);

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 41.2, eyeSpan: 22, templeX: 23, rightTempleX: 77, angle: 0, eyeRadius: 4.3 },
  hat: { x: 50, y: 21.5, bandWidth: 36, angle: 0, earMode: 'behind' },
  neck: { x: 50, y: 57.5, width: 39 },
  torso: { x: 50, y: 73.0, width: 58, height: 31 },
  handR: { x: 84.4, y: 71.6, angle: 14 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 47.0, scale: 0.96, kind: 'canine' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.6 21.2, 77.2 29.8, 77.4 42.2 C 77.6 52.4, 67.2 58.2, 50 58.2 C 32.8 58.2, 22.4 52.4, 22.6 42.2 C 22.8 29.8, 35.4 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 33.4 55.6 C 25.6 52.8, 22.4 48.0, 22.6 42.2 C 22.8 29.8, 35.4 21.2, 50 21.2 C 64.6 21.2, 77.2 29.8, 77.4 42.2 C 77.6 48.0, 74.4 52.8, 66.6 55.6', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  path('M 30.8 54.0 C 39.2 58.0, 62.8 57.6, 71.2 51.6 C 75.0 48.4, 76.0 44.0, 75.8 40.4 C 74.2 48.4, 64.5 55.4, 50 56.0 C 41.2 56.4, 35.2 55.4, 30.8 54.0 Z', { fill: JADE_SHADOW, opacity: 0.36, skipInSilhouette: true }),
  strokePath('M 34.4 56.2 C 41.2 58.6, 58.8 58.6, 65.6 56.2', 'stroke', 1.55, { opacity: 0.64, lineCap: 'round', skipInSilhouette: true }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 21.2 C 64.6 21.2, 77.2 29.8, 77.4 42.2 C 77.6 52.4, 67.2 58.2, 50 58.2 C 32.8 58.2, 22.4 52.4, 22.6 42.2 C 22.8 29.8, 35.4 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  ellipse(50.8, 29.0, 4.8, 2.6, { fill: 'marking', opacity: 0.42, transform: 'rotate(-8 50.8 29.0)', skipInSilhouette: true }),
  circle(59.2, 33.4, 1.9, { fill: 'marking', opacity: 0.38, skipInSilhouette: true }),
  circle(41.4, 34.0, 1.5, { fill: 'marking', opacity: 0.36, skipInSilhouette: true }),
  path('M 25.8 50.6 C 33.2 46.8, 41.4 45.4, 50 45.4 C 58.6 45.4, 66.8 46.8, 74.2 50.6 C 70.6 55.8, 62.2 58.2, 50 58.2 C 37.8 58.2, 29.4 55.8, 25.8 50.6 Z', { gradient: GRANITE_SHELL_GRADIENT, stroke: 'stroke', strokeWidth: 2.2, lineJoin: 'round', skipInSilhouette: true }),
  strokePath('M 43.2 46.2 L 40.4 51.8 L 44.2 57.2 M 56.8 46.2 L 59.6 51.8 L 55.8 57.2 M 40.4 51.8 L 30.2 51.8 M 59.6 51.8 L 69.8 51.8', SHELL_SCUTE_INK, SW_INNER, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
  ellipse(41.0, 48.2, 3.4, 1.7, { fill: SHELL_MOSS_SOFT, transform: 'rotate(-14 41.0 48.2)', skipInSilhouette: true }),
  ellipse(58.6, 49.0, 2.9, 1.45, { fill: SHELL_MOSS_LIT, transform: 'rotate(14 58.6 49.0)', skipInSilhouette: true }),
  rim('M 36.2 25.2 C 40.4 22.8, 45.6 22.0, 51.0 22.4', { stroke: HIGHLIGHT, strokeWidth: 2.2, opacity: 0.56 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  ellipse(40.2, 25.6, 4.5, 1.9, { fill: '#F9F2E2', opacity: 0.22, transform: 'rotate(-20 40.2 25.6)', skipInSilhouette: true }),
  circle(46.6, 23.8, 0.95, { fill: '#F9F2E2', opacity: 0.18, skipInSilhouette: true }),
  ellipse(55.6, 26.8, 2.6, 1.5, { fill: 'marking', opacity: 0.36, transform: 'rotate(14 55.6 26.8)', skipInSilhouette: true }),
  circle(59.8, 29.2, 1.1, { fill: 'marking', opacity: 0.32, skipInSilhouette: true }),
  ellipse(40.6, 33.8, 2.5, 1.45, { fill: 'marking', opacity: 0.72, transform: 'rotate(-16 40.6 33.8)', skipInSilhouette: true, facePlane: true }),
  ellipse(59.4, 33.8, 2.5, 1.45, { fill: 'marking', opacity: 0.72, transform: 'rotate(16 59.4 33.8)', skipInSilhouette: true, facePlane: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [];

const EAR_FRONT: readonly RigShapeSpec[] = [];

const TAIL: readonly RigShapeSpec[] = [
  path('M 71.0 79.4 C 77.6 78.2, 82.8 80.2, 83.2 84.4 C 80.2 86.2, 74.8 86.4, 70.6 85.4 Z', { gradient: GRANITE_SHELL_GRADIENT, stroke: 'stroke', strokeWidth: 2.3, lineJoin: 'round' }),
  path('M 77.4 81.4 C 82.6 80.8, 88.2 82.4, 88.8 85.6 C 88.6 88.2, 82.6 88.8, 76.6 87.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.4, lineJoin: 'round' }),
  ellipse(78.6, 81.2, 2.1, 1.15, { fill: SHELL_MOSS_SOFT, transform: 'rotate(12 78.6 81.2)', skipInSilhouette: true }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  path('M 45.2 81.8 C 47.4 80.6, 52.6 80.6, 54.8 81.8 C 54.4 85.4, 52.4 88.4, 50.0 89.2 C 47.6 88.4, 45.6 85.4, 45.2 81.8 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.4, lineJoin: 'round' }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 27.6 54.4 C 21.8 56.2, 16.4 60.4, 15.6 64.6 C 14.2 68.4, 13.8 73.6, 15.8 77.6 C 15.4 81.8, 19.6 86.4, 26.8 87.6 L 73.2 87.6 C 80.4 86.4, 84.6 81.8, 84.2 77.6 C 86.2 73.6, 85.8 68.4, 84.4 64.6 C 83.6 60.4, 78.2 56.2, 72.4 54.4 Z', { gradient: GRANITE_SHELL_GRADIENT, stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 26.4 56.8 C 20.6 59.2, 16.8 64.8, 16.6 72.4 C 16.6 79.4, 20.2 84.6, 26.8 86.2 L 29.8 84.4 C 24.4 82.6, 21.4 77.8, 21.6 71.8 C 21.8 65.4, 24.4 60.4, 29.0 57.6 Z', { gradient: GRANITE_RIM_GRADIENT, stroke: 'none', skipInSilhouette: true }),
  path('M 73.6 56.8 C 79.4 59.2, 83.2 64.8, 83.4 72.4 C 83.4 79.4, 79.8 84.6, 73.2 86.2 L 70.2 84.4 C 75.6 82.6, 78.6 77.8, 78.4 71.8 C 78.2 65.4, 75.6 60.4, 71.0 57.6 Z', { gradient: GRANITE_RIM_GRADIENT, stroke: 'none', skipInSilhouette: true }),
  strokePath('M 15.8 64.6 L 23.0 66.0 M 14.8 72.4 L 22.2 72.4 M 16.2 79.6 L 23.4 78.4 M 84.2 64.6 L 77.0 66.0 M 85.2 72.4 L 77.8 72.4 M 83.8 79.6 L 76.6 78.4', SHELL_SCUTE_INK, SW_INNER, { lineCap: 'round', skipInSilhouette: true }),
  ellipse(21.6, 60.2, 3.1, 1.65, { fill: SHELL_MOSS_SOFT, transform: 'rotate(-28 21.6 60.2)', skipInSilhouette: true }),
  ellipse(78.6, 60.4, 2.9, 1.55, { fill: SHELL_MOSS_LIT, transform: 'rotate(26 78.6 60.4)', skipInSilhouette: true }),
  path('M 31.2 55.2 C 23.2 61.6, 20.6 75.0, 25.0 83.8 C 29.4 88.8, 38.8 89.8, 50 89.8 C 61.2 89.8, 70.6 88.8, 75.0 83.8 C 79.4 75.0, 76.8 61.6, 68.8 55.2 Z', { fill: 'primary', stroke: 'none', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 31.2 55.2 C 23.2 61.6, 20.6 75.0, 25.0 83.8 C 29.4 88.8, 38.8 89.8, 50 89.8 C 61.2 89.8, 70.6 88.8, 75.0 83.8 C 79.4 75.0, 76.8 61.6, 68.8 55.2', 'stroke', SW, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, frontOnly: true }),
  path('M 70.6 60.2 C 76.8 68.0, 76.4 80.2, 70.4 85.6 C 64.2 89.0, 48.0 89.2, 38.8 88.0 C 53.6 88.0, 66.2 83.8, 70.2 74.6 C 71.8 70.0, 71.8 64.4, 70.6 60.2 Z', { fill: JADE_SHADOW, opacity: 0.34, skipInSilhouette: true, frontOnly: true }),
  ellipse(50, 58.6, 19.5, 3.8, { fill: JADE_SHADOW, opacity: 0.24, skipInSilhouette: true, frontOnly: true }),
  path('M 50 58.6 C 61.2 58.6, 69.2 65.2, 68.6 75.6 C 68.0 83.8, 60.4 87.8, 50 87.8 C 39.6 87.8, 32.0 83.8, 31.4 75.6 C 30.8 65.2, 38.8 58.6, 50 58.6 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 50 58.6 C 61.2 58.6, 69.2 65.2, 68.6 75.6 C 68.0 83.8, 60.4 87.8, 50 87.8 C 39.6 87.8, 32.0 83.8, 31.4 75.6 C 30.8 65.2, 38.8 58.6, 50 58.6 Z', PLASTRON_LINE, 1.25, { lineJoin: 'round', skipInSilhouette: true, frontOnly: true }),
  ellipse(50, 72.2, 16.5, 12.6, { radialGradient: PLASTRON_GLOW, skipInSilhouette: true, frontOnly: true }),
  strokePath('M 50 61.4 L 50 84.8 M 36.4 69.2 Q 50 71.2 63.6 69.2 M 35.8 77.6 Q 50 79.4 64.2 77.6', PLASTRON_LINE, 1.15, { opacity: 0.48, lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
  path('M 36.2 84.2 C 42.4 87.8, 57.6 87.8, 63.8 84.2 C 57.4 86.2, 42.6 86.2, 36.2 84.2 Z', { fill: PLASTRON_SHADOW, opacity: 0.56, skipInSilhouette: true, frontOnly: true }),
  strokePath('M 42.0 60.2 L 58.0 60.2 L 64.2 71.2 L 58.0 81.8 L 42.0 81.8 L 35.8 71.2 Z M 42.0 60.2 L 32.0 56.2 M 58.0 60.2 L 68.0 56.2 M 35.8 71.2 L 22.8 72.0 M 64.2 71.2 L 77.2 72.0 M 42.0 81.8 L 32.4 86.0 M 58.0 81.8 L 67.6 86.0', SHELL_SCUTE_INK, SW_INNER, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, backOnly: true }),
  ellipse(44.2, 65.8, 4.6, 2.3, { fill: SHELL_MOSS_SOFT, opacity: 0.82, transform: 'rotate(-16 44.2 65.8)', skipInSilhouette: true, backOnly: true }),
  ellipse(56.6, 75.4, 3.8, 1.9, { fill: SHELL_MOSS_LIT, opacity: 0.78, transform: 'rotate(14 56.6 75.4)', skipInSilhouette: true, backOnly: true }),
];

function buildTurtleUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 22.5, ex = 50 + side * 29.8;
  const x = (dx: number) => +(sx + side * dx).toFixed(2), xe = (dx: number) => +(ex + side * dx).toFixed(2);
  return [
    circle(sx, 63.0, 4.6, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(-2.4)} 59.4 L ${xe(1.8)} 63.4 A 4.1 4.1 0 0 ${side > 0 ? 1 : 0} ${xe(-1.8)} 71.0 L ${x(-3.2)} 66.8 Z`, { fill: 'primary', stroke: 'none' }),
    circle(ex, 67.2, 4.1, { fill: 'primary', stroke: 'none' }),
    strokePath(`M ${x(1.2)} 59.4 C ${x(4.6)} 60.6, ${xe(-1.2)} 62.2, ${xe(1.8)} 63.6`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.8)} 67.6 C ${x(1.6)} 69.2, ${xe(-3.6)} 70.4, ${xe(-1.6)} 71.0`, 'stroke', 2.2, { lineCap: 'round' }),
  ];
}

function buildTurtleForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 29.8, px = 50 + side * 34.4;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const elbowBridge: RigShapeSpec[] = [
    circle(ex, 67.2, 4.05, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(1.8)} 63.6 C ${xp(0.4)} 65.2, ${xp(2.4)} 67.6, ${xp(2.2)} 70.8 L ${xp(-2.4)} 73.2 C ${xp(-4.0)} 72.2, ${x(-3.0)} 71.6, ${x(-1.6)} 71.0 Z`, { fill: 'primary', stroke: 'none' }),
    strokePath(`M ${x(1.8)} 63.6 C ${xp(0.6)} 65.0, ${xp(2.0)} 66.8, ${xp(2.6)} 68.8`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-1.6)} 71.0 C ${xp(-3.0)} 72.0, ${xp(-3.2)} 72.8, ${xp(-2.6)} 73.4`, 'stroke', 2.2, { lineCap: 'round' }),
  ];
  if (gesture === 'wave') return [...elbowBridge, ...inkedPaw(`M ${xp(2.6)} 68.8 C ${xp(5.8)} 70.4, ${xp(5.8)} 74.6, ${xp(3.2)} 74.8 C ${xp(2.8)} 77.4, ${xp(-0.2)} 77.8, ${xp(-1.2)} 75.8 C ${xp(-3.6)} 76.4, ${xp(-4.8)} 74.0, ${xp(-2.6)} 73.4`, { fill: 'primary' }, 2.35, [ellipse(xp(0.6), 72.8, 2.1, 1.45, { fill: 'secondary', skipInSilhouette: true })])];
  if (gesture === 'fist') return [...elbowBridge, ...inkedPaw(`M ${xp(2.6)} 68.8 C ${xp(5.2)} 70.6, ${xp(5.2)} 74.8, ${xp(2.8)} 75.6 L ${xp(-0.4)} 76.0 C ${xp(-3.2)} 76.0, ${xp(-4.4)} 74.2, ${xp(-2.6)} 73.4`, { fill: 'primary' }, 2.45, [strokePath(`M ${xp(-2.0)} 71.8 C ${xp(-0.2)} 72.4, ${xp(1.2)} 72.2, ${xp(2.0)} 71.2 M ${xp(1.0)} 75.0 L ${xp(1.2)} 73.2`, 'stroke', 1.3, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'clap') return [...elbowBridge, ...inkedPaw(`M ${xp(2.6)} 68.8 C ${xp(5.4)} 70.8, ${xp(5.0)} 75.2, ${xp(1.0)} 75.6 C ${xp(-2.2)} 75.8, ${xp(-4.2)} 74.4, ${xp(-2.6)} 73.4`, { fill: 'primary' }, 2.35, [ellipse(xp(0.6), 72.6, 2.1, 1.4, { fill: 'secondary', skipInSilhouette: true })])];
  if (gesture === 'cheek') return [...elbowBridge, ...inkedPaw(`M ${xp(2.6)} 68.8 C ${xp(5.0)} 71.2, ${xp(4.2)} 75.4, ${xp(0.8)} 75.8 C ${xp(-2.2)} 76.0, ${xp(-4.2)} 74.4, ${xp(-2.6)} 73.4`, { fill: 'primary' }, 2.35, [strokePath(`M ${xp(-0.6)} 75.0 L ${xp(-0.4)} 73.2 M ${xp(1.6)} 74.8 L ${xp(1.6)} 73.0`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  if (gesture === 'point') return [...elbowBridge, ...inkedPaw(`M ${xp(2.6)} 68.8 C ${xp(5.0)} 70.6, ${xp(5.0)} 73.2, ${xp(2.8)} 74.0 L ${xp(4.2)} 77.6 C ${xp(4.4)} 79.4, ${xp(2.4)} 80.0, ${xp(1.6)} 78.6 L ${xp(0.0)} 75.0 C ${xp(-2.2)} 75.2, ${xp(-3.8)} 74.2, ${xp(-2.6)} 73.4`, { fill: 'primary' }, 2.35)];
  if (gesture === 'guard') return [...elbowBridge, ...inkedPaw(`M ${xp(2.6)} 68.8 L ${xp(4.6)} 73.8 C ${xp(4.2)} 76.2, ${xp(-2.6)} 76.6, ${xp(-3.4)} 74.6 L ${xp(-2.6)} 73.4`, { fill: 'primary' }, 2.45, [strokePath(`M ${xp(-0.8)} 75.4 L ${xp(-0.6)} 73.2 M ${xp(1.6)} 75.2 L ${xp(1.6)} 73.0`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })])];
  return [...elbowBridge, ...inkedPaw(`M ${xp(2.6)} 68.8 C ${xp(5.0)} 71.0, ${xp(4.6)} 74.6, ${xp(1.6)} 75.2 C ${xp(-0.8)} 75.6, ${xp(-2.6)} 74.8, ${xp(-2.6)} 73.4`, { fill: 'primary' }, SW, [path(`M ${xp(-1.6)} 73.4 C ${xp(0.6)} 74.8, ${xp(2.8)} 74.0, ${xp(3.6)} 72.0 C ${xp(2.4)} 73.4, ${xp(0.4)} 73.6, ${xp(-1.6)} 73.4 Z`, { fill: JADE_SHADOW, opacity: 0.4, skipInSilhouette: true })])];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  circle(36.2, 85.4, 5.2, { fill: 'primary', stroke: 'none' }),
  path('M 30.6 84.4 C 29.8 89.2, 32.0 91.6, 36.6 91.6 C 41.0 91.6, 42.6 89.4, 42.2 84.8 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 30.6 84.8 C 29.8 89.2, 32.0 91.6, 36.6 91.6 C 41.0 91.6, 42.6 89.4, 42.2 85.6', 'stroke', SW, { lineCap: 'round', lineJoin: 'round' }),
  ellipse(34.0, 90.2, 1.4, 0.95, { fill: 'secondary', stroke: 'none', skipInSilhouette: true, frontOnly: true }),
  ellipse(34.0, 90.2, 1.4, 0.95, { fill: 'none', stroke: 'stroke', strokeWidth: 1.05, skipInSilhouette: true, frontOnly: true }),
  ellipse(37.8, 90.4, 1.4, 0.95, { fill: 'secondary', stroke: 'none', skipInSilhouette: true, frontOnly: true }),
  ellipse(37.8, 90.4, 1.4, 0.95, { fill: 'none', stroke: 'stroke', strokeWidth: 1.05, skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const CAIRN_TURTLE_RIG: CharacterAppearanceDef = {
  id: 'cairn_turtle', name: 'Cairn Turtle', icon: 'lorc/turtle',
  tagline: 'Sturdy sage-jade mochi tortoise with a mossy granite cairn shell and zen poise',
  massClass: 'heavy', defaultEyeStyle: 'cozy_dots', cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2550, breathIntensity: 0.036, tailCycleMs: 2100,
    tailWagDeg: 9, earSwayDeg: 4, idleTiltDeg: 1.8,
  },
  personality: {
    tempoScale: 0.84, squashElasticity: 1.12, secondaryStiffness: 0.82,
    secondaryDamping: 0.96, idleQuirk: 'turtle_shell_hunker', defaultAdditiveTilt: -0.6,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, armBack: { x: 27.5, y: 63.0 }, forearmBack: { x: 20.2, y: 67.2 },
    armFront: { x: 72.5, y: 63.0 }, forearmFront: { x: 79.8, y: 67.2 }, legBack: { x: 36.2, y: 86.5 },
    legFront: { x: 63.8, y: 86.5 }, tail: { x: 74, y: 83 },
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  liveArm: {
    shoulderDx: 22.2, shoulderY: 63.0, upperLen: 10.4, foreLen: 9.8,
    restUpperDeg: 14, restForeDeg: -10, shoulderRadius: 3.6, elbowRadius: 3.25,
    wristRadius: 2.85, tipStyle: 'plush_paw', fill: 'primary', strokeWidth: SW,
    restPawOpen: 0.36, restBaseDeg: 52, baseOpenDeg: 106, maxLiftDeg: 124,
  },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, tail: TAIL, tailBack: TAIL_BACK, torsoBase: TORSO_BASE, ...buildArmParts(buildTurtleUpperArm, buildTurtleForearm),
    legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
