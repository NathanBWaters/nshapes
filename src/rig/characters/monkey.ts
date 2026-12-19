import { MANNEQUIN, MOCHI_BLUSH } from '../mannequin';
import { HIGHLIGHT, SW, SW_INNER, SW_OUTER, buildArmParts, circle, ellipse, mirrorShapesX, path, radGrad, rim, strokePath } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const MONKEY_INK = '#231710';

const PALETTE = {
  lit: '#A8723E', base: '#8B5A2B', shadow: '#6E431E',
  secondaryLit: '#FFF3E2', secondary: '#F6DEC2', secondaryShadow: '#DFBF9B',
  accent: '#F59E0B', marking: '#6E431E', cheek: MOCHI_BLUSH,
  iris: MONKEY_INK, lidFill: '#F6DEC2', darkEyeMask: false,
  stroke: MONKEY_INK,
} as const;

const COCOA_SHADOW = '#6E431E';
const PEACH_SHADOW = '#DFBF9B';
const EAR_BOWL_SHADOW = '#E6C49D';
const MONKEY_PAD_ROSE = '#EFA39A';
const AMBER_SHEEN = '#F59E0B';
const BELLY_GLOW = radGrad('50%', '42%', '58%', [{ offset: 0, color: '#FFF7EC', opacity: 0.78 }, { offset: 0.65, color: '#F6DEC2', opacity: 0.24 }, { offset: 1, color: '#DFBF9B', opacity: 0 }]);

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 40.8, eyeSpan: 22, templeX: 23, rightTempleX: 77, angle: 0, eyeRadius: 4.5 },
  hat: { x: 50, y: 21.2, bandWidth: 35, angle: 0, earMode: 'between' },
  neck: { x: 50, y: 57.5, width: 38 },
  torso: { x: 50, y: 72.5, width: 56, height: 31.5 },
  handR: { x: 65.6, y: 81.8, angle: 12 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 47.6, scale: 1.0, kind: 'panda_smile' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 45.4 22.6 C 44.6 17.6, 48.2 14.0, 52.8 14.8 C 55.6 15.4, 56.0 17.8, 53.6 19.0 C 56.2 19.0, 57.0 21.0, 54.6 22.6 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.6, lineJoin: 'round' }),
  path('M 50 21.2 C 64.2 21.2, 76.2 29.4, 77.2 41.8 C 77.8 51.8, 66.8 58.2, 50 58.2 C 33.2 58.2, 22.2 51.8, 22.8 41.8 C 23.8 29.4, 35.8 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 46.8 22.4 C 46.6 19.2, 49.0 16.4, 52.0 16.6 C 53.6 16.8, 54.0 18.4, 52.4 19.6 C 54.0 19.8, 54.8 21.2, 53.4 22.6 Z', { fill: 'primary', stroke: 'none', skipInSilhouette: true }),
  rim('M 36.8 25.6 C 41.2 23.4, 46.8 22.8, 52.6 23.4', { stroke: HIGHLIGHT, strokeWidth: 1.9, opacity: 0.34 }),
  rim('M 47.4 18.2 C 48.6 16.2, 50.8 15.6, 52.8 16.0', { stroke: AMBER_SHEEN, strokeWidth: 1.4, opacity: 0.42 }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 45.4 22.6 C 44.6 17.6, 48.2 14.0, 52.8 14.8 C 55.6 15.4, 56.0 17.8, 53.6 19.0 C 56.2 19.0, 57.0 21.0, 54.6 22.6 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.6, lineJoin: 'round' }),
  path('M 50 21.2 C 64.2 21.2, 76.2 29.4, 77.2 41.8 C 77.8 51.8, 66.8 58.2, 50 58.2 C 33.2 58.2, 22.2 51.8, 22.8 41.8 C 23.8 29.4, 35.8 21.2, 50 21.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 46.8 22.4 C 46.6 19.2, 49.0 16.4, 52.0 16.6 C 53.6 16.8, 54.0 18.4, 52.4 19.6 C 54.0 19.8, 54.8 21.2, 53.4 22.6 Z', { fill: 'primary', stroke: 'none', skipInSilhouette: true }),
  path('M 29.0 52.0 C 38.0 57.2, 62.0 57.2, 71.0 52.0 C 62.0 55.4, 38.0 55.4, 29.0 52.0 Z', { fill: COCOA_SHADOW, opacity: 0.34, skipInSilhouette: true }),
  rim('M 36.8 25.6 C 41.2 23.4, 46.8 22.8, 52.6 23.4', { stroke: HIGHLIGHT, strokeWidth: 1.9, opacity: 0.32 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 50 32.4 C 46.6 27.6, 36.2 26.8, 30.8 32.2 C 26.0 36.8, 25.0 43.4, 27.4 49.0 C 30.8 55.0, 39.4 57.0, 50 57.0 C 60.6 57.0, 69.2 55.0, 72.6 49.0 C 75.0 43.4, 74.0 36.8, 69.2 32.2 C 63.8 26.8, 53.4 27.6, 50 32.4 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true, facePlane: true }),
  path('M 32.4 53.8 C 39.6 56.8, 60.4 56.8, 67.6 53.8 C 60.4 55.6, 39.6 55.6, 32.4 53.8 Z', { fill: PEACH_SHADOW, opacity: 0.62, skipInSilhouette: true, facePlane: true }),
  ellipse(39.2, 31.4, 2.2, 0.9, { fill: AMBER_SHEEN, opacity: 0.22, transform: 'rotate(-14 39.2 31.4)', skipInSilhouette: true, facePlane: true }),
  ellipse(60.8, 31.4, 2.2, 0.9, { fill: AMBER_SHEEN, opacity: 0.22, transform: 'rotate(14 60.8 31.4)', skipInSilhouette: true, facePlane: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [
  ellipse(20.2, 37.8, 8.2, 8.6, { fill: 'primary', stroke: 'stroke', strokeWidth: 2.85, transform: 'rotate(-8 20.2 37.8)' }),
  ellipse(19.6, 38.2, 5.1, 5.5, { fill: 'secondary', stroke: 'none', transform: 'rotate(-8 19.6 38.2)', skipInSilhouette: true, frontOnly: true }),
  path('M 16.0 40.6 C 17.6 43.2, 21.2 43.6, 23.2 41.2 C 21.0 42.2, 18.0 41.8, 16.0 40.6 Z', { fill: EAR_BOWL_SHADOW, opacity: 0.72, skipInSilhouette: true, frontOnly: true }),
  strokePath('M 17.6 35.8 C 20.0 36.2, 21.0 38.4, 19.4 40.4', 'stroke', SW_INNER, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
];

const EAR_FRONT = mirrorShapesX(EAR_BACK);

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  ellipse(50, 45.6, 6.4, 3.1, { fill: '#FFF3E2', opacity: 0.56, skipInSilhouette: true }),
  path('M 47.4 44.3 C 47.4 43.2, 52.6 43.2, 52.6 44.3 C 52.6 45.6, 51.0 46.3, 50 46.3 C 49.0 46.3, 47.4 45.6, 47.4 44.3 Z', { fill: '#4A2E1A', stroke: 'stroke', strokeWidth: 1.35, lineJoin: 'round', skipInSilhouette: true }),
  circle(48.7, 44.8, 0.62, { fill: 'stroke', skipInSilhouette: true }),
  circle(51.3, 44.8, 0.62, { fill: 'stroke', skipInSilhouette: true }),
  ellipse(49.4, 43.8, 0.95, 0.42, { fill: '#F9F2E2', opacity: 0.34, skipInSilhouette: true }),
];

const TAIL_SPIRAL_D = 'M 72.2 80.4 C 80.6 83.0, 89.8 79.2, 92.8 70.6 C 95.4 62.8, 93.0 53.0, 86.4 52.2 C 80.6 51.4, 77.2 56.6, 79.2 61.6 C 80.8 65.4, 85.8 65.8, 87.6 62.2 C 88.6 60.2, 87.2 58.2, 85.4 58.6';

const TAIL: readonly RigShapeSpec[] = [
  strokePath(TAIL_SPIRAL_D, 'stroke', 5.8, { lineCap: 'round', lineJoin: 'round' }),
  strokePath(TAIL_SPIRAL_D, 'primary', 2.8, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
  rim('M 92.2 68.8 C 94.4 62.0, 92.2 54.0, 86.6 52.8', { stroke: '#C58A52', strokeWidth: 1.0, opacity: 0.55 }),
  circle(85.6, 58.6, 1.25, { fill: AMBER_SHEEN, opacity: 0.34, skipInSilhouette: true }),
];

const TAIL_BACK_SPIRAL_D = 'M 50.0 81.4 C 58.2 83.8, 68.4 80.0, 71.8 71.8 C 74.6 64.6, 72.0 55.6, 65.8 55.0 C 60.4 54.4, 57.4 59.4, 59.4 63.8 C 61.0 67.2, 65.4 67.4, 67.0 64.2';

const TAIL_BACK: readonly RigShapeSpec[] = [
  strokePath(TAIL_BACK_SPIRAL_D, 'stroke', 5.8, { lineCap: 'round', lineJoin: 'round' }),
  strokePath(TAIL_BACK_SPIRAL_D, 'primary', 2.8, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 30.8 55.2 C 22.0 62.0, 19.6 75.2, 24.4 83.8 C 28.8 88.6, 38.4 89.6, 50 89.6 C 61.6 89.6, 71.2 88.6, 75.6 83.8 C 80.4 75.2, 78.0 62.0, 69.2 55.2 C 63.0 49.4, 37.0 49.4, 30.8 55.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 23.6 70.0 C 21.2 78.0, 25.0 85.4, 32.6 87.8 C 28.0 83.4, 26.2 76.8, 27.0 70.4 Z', { fill: COCOA_SHADOW, opacity: 0.34, skipInSilhouette: true }),
  path('M 76.4 70.0 C 78.8 78.0, 75.0 85.4, 67.4 87.8 C 72.0 83.4, 73.8 76.8, 73.0 70.4 Z', { fill: COCOA_SHADOW, opacity: 0.34, skipInSilhouette: true }),
  ellipse(50, 58.6, 18.8, 3.8, { fill: COCOA_SHADOW, opacity: 0.24, skipInSilhouette: true, frontOnly: true }),
  ellipse(50, 73.0, 14.6, 12.6, { fill: 'secondary', skipInSilhouette: true, frontOnly: true }),
  ellipse(50, 71.8, 13.4, 11.2, { radialGradient: BELLY_GLOW, skipInSilhouette: true, frontOnly: true }),
  path('M 39.2 82.8 C 44.2 86.2, 55.8 86.2, 60.8 82.8 C 55.8 84.8, 44.2 84.8, 39.2 82.8 Z', { fill: PEACH_SHADOW, opacity: 0.62, skipInSilhouette: true, frontOnly: true }),
  path('M 33.4 55.8 C 41.8 60.4, 58.2 60.4, 66.6 55.8 C 61.6 62.6, 38.4 62.6, 33.4 55.8 Z', { fill: COCOA_SHADOW, opacity: 0.32, skipInSilhouette: true, backOnly: true }),
  path('M 30.8 84.6 C 40.4 88.8, 59.6 88.8, 69.2 84.6 C 59.6 87.2, 40.4 87.2, 30.8 84.6 Z', { fill: COCOA_SHADOW, opacity: 0.36, skipInSilhouette: true, backOnly: true }),
];

function buildMonkeyUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 19.6, ex = 50 + side * 18.4;
  const x = (dx: number) => +(sx + side * dx).toFixed(2), xe = (dx: number) => +(ex + side * dx).toFixed(2);
  return [
    circle(sx, 63.8, 4.35, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(-3.5)} 64.8 L ${xe(-3.5)} 73.4 A 3.7 3.7 0 0 ${side > 0 ? 0 : 1} ${xe(3.7)} 73.4 L ${x(4.0)} 63.4 Z`, { fill: 'primary', stroke: 'none' }),
    circle(ex, 73.4, 3.7, { fill: 'primary', stroke: 'none' }),
    strokePath(`M ${x(3.3)} 65.6 C ${x(3.8)} 68.4, ${xe(3.9)} 71.0, ${xe(3.7)} 73.6`, 'stroke', 2.2, { lineCap: 'round' }),
    strokePath(`M ${x(-3.3)} 68.2 C ${xe(-3.4)} 70.2, ${xe(-3.6)} 71.8, ${xe(-3.5)} 73.6`, 'stroke', 1.5, { lineCap: 'round', skipInSilhouette: true }),
  ];
}

function buildMonkeyForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 18.4, px = 50 + side * 15.6;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const wristBase: RigShapeSpec[] = [
    circle(ex, 73.4, 3.65, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(3.6)} 73.2 C ${x(3.6)} 76.4, ${xp(3.8)} 79.4, ${xp(3.2)} 81.6 L ${xp(-3.2)} 81.6 C ${xp(-3.8)} 79.2, ${x(-3.6)} 76.2, ${x(-3.5)} 73.2 Z`, { fill: 'primary', stroke: 'none' }),
    path(`M ${xp(-3.6)} 78.2 Q ${xp(0)} 79.0 ${xp(3.6)} 78.0 L ${xp(3.4)} 81.6 L ${xp(-3.4)} 81.6 Z`, { fill: 'secondary', skipInSilhouette: true }),
    strokePath(`M ${x(3.6)} 73.4 C ${x(3.65)} 76.4, ${xp(3.8)} 79.2, ${xp(3.4)} 80.8`, 'stroke', 2.35, { lineCap: 'round' }),
    strokePath(`M ${x(-3.45)} 74.0 C ${x(-3.6)} 76.6, ${xp(-3.7)} 79.2, ${xp(-3.4)} 80.8`, 'stroke', 1.55, { lineCap: 'round', skipInSilhouette: true }),
  ];
  if (gesture === 'wave') return [...wristBase, path(`M ${xp(-3.7)} 79.8 C ${xp(-5.5)} 81.4, ${xp(-4.5)} 84.8, ${xp(-2.2)} 84.2 C ${xp(-1.4)} 86.0, ${xp(1.4)} 86.0, ${xp(2.2)} 84.2 C ${xp(4.3)} 85.0, ${xp(5.5)} 82.2, ${xp(3.7)} 79.8 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2, lineJoin: 'round' }), ellipse(px, 82.2, 2.1, 1.4, { fill: MONKEY_PAD_ROSE, skipInSilhouette: true })];
  if (gesture === 'fist') return [...wristBase, path(`M ${xp(-4.0)} 79.8 C ${xp(-5.2)} 81.4, ${xp(-4.4)} 85.0, ${xp(-1.6)} 85.2 L ${xp(2.2)} 85.2 C ${xp(4.6)} 85.0, ${xp(5.2)} 81.8, ${xp(3.6)} 79.6 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.35, lineJoin: 'round' }), strokePath(`M ${xp(-3.4)} 81.4 C ${xp(-1.2)} 82.2, ${xp(0.4)} 81.8, ${xp(1.2)} 80.8 M ${xp(0.2)} 84.4 L ${xp(0.4)} 82.4 M ${xp(2.2)} 84.2 L ${xp(2.2)} 82.4`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'clap') return [...wristBase, ellipse(xp(-0.5), 82.2, 4.5, 3.0, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2 }), ellipse(xp(-0.5), 82.4, 2.15, 1.35, { fill: MONKEY_PAD_ROSE, skipInSilhouette: true })];
  if (gesture === 'cheek') return [...wristBase, path(`M ${xp(-3.8)} 79.8 C ${xp(-5.2)} 82.2, ${xp(-3.0)} 85.4, ${xp(0.4)} 85.2 C ${xp(3.6)} 85.0, ${xp(5.0)} 82.2, ${xp(3.4)} 79.8 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2, lineJoin: 'round' }), strokePath(`M ${xp(-1.4)} 84.4 L ${xp(-1.2)} 82.4 M ${xp(1.2)} 84.4 L ${xp(1.2)} 82.4`, 'stroke', 1.2, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'point') return [...wristBase, path(`M ${xp(-3.6)} 79.8 C ${xp(-4.6)} 82.0, ${xp(-3.4)} 84.4, ${xp(-1.2)} 84.2 L ${xp(-0.9)} 88.2 C ${xp(-0.7)} 89.6, ${xp(1.3)} 89.6, ${xp(1.5)} 88.0 L ${xp(1.7)} 84.0 C ${xp(4.0)} 83.8, ${xp(4.6)} 81.6, ${xp(3.4)} 79.6 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2, lineJoin: 'round' }), strokePath(`M ${xp(-2.4)} 82.0 Q ${xp(-0.6)} 82.8 ${xp(0.8)} 82.2`, 'stroke', 1.2, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'guard') return [...wristBase, path(`M ${xp(-4.0)} 79.8 L ${xp(-4.4)} 84.2 C ${xp(-4.2)} 86.0, ${xp(3.0)} 86.0, ${xp(3.6)} 84.0 L ${xp(4.0)} 79.8 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.3, lineJoin: 'round' }), strokePath(`M ${xp(-1.6)} 84.8 L ${xp(-1.6)} 82.4 M ${xp(0.8)} 84.8 L ${xp(0.8)} 82.4`, 'stroke', 1.2, { lineCap: 'round', skipInSilhouette: true })];
  return [
    ...wristBase,
    path(`M ${xp(-3.6)} 79.8 C ${xp(-4.2)} 83.4, ${xp(-2.2)} 86.0, ${xp(0.2)} 86.0 C ${xp(2.6)} 86.0, ${xp(4.2)} 83.4, ${xp(3.4)} 79.8 Z`, { fill: 'secondary', stroke: 'none' }),
    strokePath(`M ${xp(-3.5)} 80.4 C ${xp(-4.0)} 83.4, ${xp(-2.2)} 86.0, ${xp(0.2)} 86.0 C ${xp(2.6)} 86.0, ${xp(4.2)} 83.4, ${xp(3.4)} 80.4`, 'stroke', 2.35, { lineCap: 'round', lineJoin: 'round' }),
    strokePath(`M ${xp(-1.3)} 85.4 L ${xp(-1.1)} 83.4 M ${xp(1.1)} 85.4 L ${xp(1.1)} 83.4`, 'stroke', 1.2, { lineCap: 'round', skipInSilhouette: true }),
  ];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  path('M 32.0 81.8 C 33.8 80.0, 40.0 80.4, 42.2 83.2 C 43.2 85.8, 43.2 89.2, 42.0 91.4 C 40.6 93.2, 32.6 93.2, 30.6 91.2 C 29.2 89.4, 30.0 85.6, 32.0 81.8 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW, lineJoin: 'round' }),
  path('M 30.6 87.6 C 33.4 85.8, 39.6 85.8, 42.4 87.6 C 42.6 89.8, 41.8 91.6, 40.2 92.4 C 37.8 93.0, 34.2 93.0, 32.0 92.2 C 30.6 91.2, 30.2 89.4, 30.6 87.6 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 34.4 92.0 L 34.8 89.4 M 37.8 92.2 L 37.8 89.6', 'stroke', 1.3, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const MONKEY: CharacterAppearanceDef = {
  id: 'monkey',
  name: 'Monkey',
  tagline: 'Cheeky canopy trickster with big cupped ears, a curly prehensile tail, and a 3rd-card grin',
  icon: 'lorc/monkey',
  massClass: 'nimble',
  defaultEyeStyle: 'cozy_dots',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1780, breathIntensity: 0.04, tailCycleMs: 920,
    tailWagDeg: 14, earSwayDeg: 8, idleTiltDeg: 2.5,
  },
  personality: {
    tempoScale: 1.15, squashElasticity: 1.16, secondaryStiffness: 1.12,
    secondaryDamping: 0.84, idleQuirk: 'monkey_tail_swing', defaultAdditiveTilt: 1.4,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, earBack: { x: 25.0, y: 37.8 }, earFront: { x: 75.0, y: 37.8 },
    armBack: { x: 30.4, y: 63.8 }, forearmBack: { x: 31.6, y: 73.4 }, armFront: { x: 69.6, y: 63.8 },
    forearmFront: { x: 68.4, y: 73.4 }, legBack: { x: 36.2, y: 83.4 }, legFront: { x: 63.8, y: 83.4 },
    tail: { x: 73.2, y: 79.4 },
  },
  liveArm: {
    shoulderDx: 18.8, shoulderY: 62.6, upperLen: 9.8, foreLen: 9.4,
    restUpperDeg: 14, restForeDeg: -14, shoulderRadius: 3.25, elbowRadius: 2.95,
    wristRadius: 2.65, tipStyle: 'plush_paw', fill: 'primary', tipAccentFill: 'secondary',
    tipAccentFrac: 0.38, strokeWidth: SW, showPalmPad: true, restPawOpen: 0.38,
    baseOpenDeg: 106, maxLiftDeg: 132,
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.28 },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK,
    torsoBase: TORSO_BASE, ...buildArmParts(buildMonkeyUpperArm, buildMonkeyForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
