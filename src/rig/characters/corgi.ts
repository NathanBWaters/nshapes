import { MANNEQUIN } from '../mannequin';
import { INK, SW, SW_OUTER, buildArmParts, circle, ellipse, mirrorShapesX, path, rim, strokePath } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#F5C27D', base: '#E8A85B', shadow: '#CC863B',
  secondaryLit: '#FFFDF7', secondary: '#FAF3E6', secondaryShadow: '#E7DAC2',
  accent: '#8299B8', marking: '#E9B5A8', cheek: '#E48F88',
  iris: INK, lidFill: '#E8A85B', darkEyeMask: false,
  stroke: INK,
} as const;

const CEL_SHADOW = '#C67E36';
const CREAM_SHADOW = '#DCC9AA';

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 41.2, eyeSpan: 22, templeX: 23, rightTempleX: 77, angle: 0, eyeRadius: 4.7 },
  hat: { x: 50, y: 21.5, bandWidth: 35, angle: 0, earMode: 'between' },
  neck: { x: 50, y: 57.5, width: 38 },
  torso: { x: 50, y: 70.6, width: 60, height: 28.5 },
  handR: { x: 65.4, y: 82.4, angle: 12 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 47.6, scale: 1.04, kind: 'canine' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 21.5 C 63.8 21.5, 72.6 29.2, 74.6 39 C 77.6 41.4, 79 42.8, 78.6 43.8 L 76.4 45.4 C 78.4 46.8, 78.8 47.8, 78 48.6 C 72.6 55, 62.8 58.2, 50 58.2 C 37.2 58.2, 27.4 55, 22 48.6 C 21.2 47.8, 21.6 46.8, 23.6 45.4 L 21.4 43.8 C 21 42.8, 22.4 41.4, 25.4 39 C 27.4 29.2, 36.2 21.5, 50 21.5 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  rim('M 38.4 26.2 C 42.4 24.8, 48.0 24.6, 53.6 25.2', { strokeWidth: 1.9, opacity: 0.22 }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 21.5 C 63.8 21.5, 72.6 29.2, 74.6 39 C 77.6 41.4, 79 42.8, 78.6 43.8 L 76.4 45.4 C 78.4 46.8, 78.8 47.8, 78 48.6 C 72.6 55, 62.8 58.2, 50 58.2 C 37.2 58.2, 27.4 55, 22 48.6 C 21.2 47.8, 21.6 46.8, 23.6 45.4 L 21.4 43.8 C 21 42.8, 22.4 41.4, 25.4 39 C 27.4 29.2, 36.2 21.5, 50 21.5 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 28 52.4 C 36.5 57.0, 63.5 57.0, 72 52.4 C 63.5 55.2, 36.5 55.2, 28 52.4 Z', { fill: CEL_SHADOW, opacity: 0.28, skipInSilhouette: true }),
  rim('M 38.4 26.2 C 42.4 24.8, 48.0 24.6, 53.6 25.2', { strokeWidth: 1.9, opacity: 0.22 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 23.4 47.8 C 29.0 47.8, 37.2 47.0, 50 46.8 C 62.8 47.0, 71.0 47.8, 76.6 47.8 C 71.8 54.0, 62.2 57.0, 50 57.0 C 37.8 57.0, 28.2 54.0, 23.4 47.8 Z', { fill: 'secondary', skipInSilhouette: true }),
  path('M 43.6 22.6 C 44.8 29.2, 44.4 38.2, 40.4 44.5 C 36.6 46.4, 34.4 49.4, 36.4 53.0 C 40.2 55.2, 44.8 56.2, 50 56.2 C 55.2 56.2, 59.8 55.2, 63.6 53.0 C 65.6 49.4, 63.4 46.4, 59.6 44.5 C 55.6 38.2, 55.2 29.2, 56.4 22.6 Z', { fill: 'secondary', skipInSilhouette: true, facePlane: true }),
  path('M 31 54.2 C 38.5 57.2, 61.5 57.2, 69 54.2 C 61.5 56.0, 38.5 56.0, 31 54.2 Z', { fill: CREAM_SHADOW, opacity: 0.62, skipInSilhouette: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [
  path('M 32.2 40.6 C 27.6 38.0, 24.4 33.8, 22.0 29.2 C 17.0 21.8, 17.4 12.2, 24.4 10.6 C 32.0 9.2, 39.8 17.2, 43.2 26.8 C 44.0 33.8, 39.8 40.8, 32.2 40.6 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.9, lineJoin: 'round' }),
  path('M 28.0 31.8 C 22.2 23.6, 22.6 14.4, 27.0 13.4 C 31.8 12.4, 37.4 19.2, 39.6 26.2 Z', { fill: 'marking', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 28.2 28.6 L 31.2 26.8 L 29.8 25.6 L 33.4 24.6 L 32.0 23.4 L 35.8 24.0', 'stroke', 1.5, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, frontOnly: true }),
];

const EAR_FRONT = mirrorShapesX(EAR_BACK);

const SNOUT_OVERLAY: CharacterAppearanceDef['parts']['snoutOverlay'] = (ctx) => [
  path('M 46.8 44.4 C 46.8 43.1, 53.2 43.1, 53.2 44.4 C 53.2 46.1, 51.1 47.4, 50 47.4 C 48.9 47.4, 46.8 46.1, 46.8 44.4 Z', { fill: 'stroke', skipInSilhouette: true }),
  ...(ctx.emotion === 'neutral' || ctx.emotion === 'confident' || ctx.emotion === 'focused' ? [
    {
    kind: 'path' as const,
    d: 'M 47.6 53.2 Q 50 54.5 52.4 53.2',
    fill: 'none' as const,
    stroke: CREAM_SHADOW,
    strokeWidth: 1.65,
    lineCap: 'round' as const,
    skipInSilhouette: true,
  },
  ] : []),
];

const TAIL: readonly RigShapeSpec[] = [
  circle(79.2, 78.2, 6.1, { fill: 'primary', stroke: 'stroke', strokeWidth: 2.6 }),
  circle(80.8, 76.9, 3.1, { fill: 'secondary', skipInSilhouette: true }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  circle(50, 77.6, 6.2, { fill: 'primary', stroke: 'stroke', strokeWidth: 2.7 }),
  circle(50, 76.4, 3.1, { fill: 'secondary', skipInSilhouette: true }),
  path('M 45.8 80.6 C 48.2 82.8, 51.8 82.8, 54.2 80.6 C 51.8 81.6, 48.2 81.6, 45.8 80.6 Z', { fill: CEL_SHADOW, opacity: 0.4, skipInSilhouette: true }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 30.8 55.5 C 21 62.5, 17.6 76, 22.8 84.5 C 27.8 89.4, 38.2 90.4, 50 90.4 C 61.8 90.4, 72.2 89.4, 77.2 84.5 C 82.4 76, 79 62.5, 69.2 55.5 C 63.0 49.0, 37.0 49.0, 30.8 55.5 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 22.4 70.5 C 19.6 78.8, 24 86.2, 32 88.6 C 27 83.8, 25 77.2, 26 70.8 Z', { fill: CEL_SHADOW, opacity: 0.34, skipInSilhouette: true }),
  path('M 77.6 70.5 C 80.4 78.8, 76 86.2, 68 88.6 C 73 83.8, 75 77.2, 74 70.8 Z', { fill: CEL_SHADOW, opacity: 0.34, skipInSilhouette: true }),
  path('M 30 85.0 C 40 89.2, 60 89.2, 70 85.0 C 60 87.6, 40 87.6, 30 85.0 Z', { fill: CEL_SHADOW, opacity: 0.36, skipInSilhouette: true, backOnly: true }),
  ellipse(50, 58.6, 20, 4.2, { fill: CEL_SHADOW, opacity: 0.18, skipInSilhouette: true, frontOnly: true }),
  path('M 34.4 56.6 C 32.0 63.5, 32.8 71.2, 35.4 74.2 L 37.2 72.2 C 38.4 79.4, 42.4 84.8, 46 85.8 L 47.6 84.2 C 49.2 86.6, 50.8 86.6, 52.4 84.2 L 54 85.8 C 57.6 84.8, 61.6 79.4, 62.8 72.2 L 64.6 74.2 C 67.2 71.2, 68.0 63.5, 65.6 56.6 Z', { fill: 'secondary', skipInSilhouette: true, frontOnly: true }),
  path('M 41 85.2 C 45 87.6, 55 87.6, 59 85.2 C 55 86.4, 45 86.4, 41 85.2 Z', { fill: CREAM_SHADOW, opacity: 0.62, skipInSilhouette: true, frontOnly: true }),
];

const PUP_PAD_PINK = '#F0A4A0';

function buildCorgiUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 20, ex = 50 + side * 18.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2), xe = (dx: number) => +(ex + side * dx).toFixed(2);
  return [
    circle(sx, 64.5, 4.5, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(-3.7)} 65.4 L ${xe(-3.6)} 74.0 A 3.8 3.8 0 0 ${side > 0 ? 0 : 1} ${xe(3.8)} 74.0 L ${x(4.1)} 64.0 Z`, { fill: 'primary', stroke: 'none' }),
    circle(ex, 74, 3.8, { fill: 'primary', stroke: 'none' }),
    strokePath(`M ${x(3.4)} 66.2 C ${x(3.9)} 69.0, ${xe(4.0)} 71.6, ${xe(3.8)} 74.2`, 'stroke', 2.2, { lineCap: 'round' }),
    strokePath(`M ${x(-3.4)} 68.8 C ${xe(-3.5)} 70.8, ${xe(-3.7)} 72.4, ${xe(-3.6)} 74.2`, 'stroke', 1.5, { lineCap: 'round', skipInSilhouette: true }),
  ];
}

function buildCorgiForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 18.5, px = 50 + side * 15.2;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const wristBase: RigShapeSpec[] = [
    circle(ex, 74, 3.75, { fill: 'primary', stroke: 'none' }),
    path(`M ${x(3.7)} 73.8 C ${x(3.7)} 77.2, ${xp(3.9)} 80.2, ${xp(3.3)} 82.6 L ${xp(-3.3)} 82.6 C ${xp(-3.9)} 80.0, ${x(-3.7)} 77.0, ${x(-3.6)} 73.8 Z`, { fill: 'primary', stroke: 'none' }),
    path(`M ${xp(-3.7)} 79.0 Q ${xp(0)} 79.8 ${xp(3.7)} 78.8 L ${xp(3.5)} 82.6 L ${xp(-3.5)} 82.6 Z`, { fill: 'secondary', skipInSilhouette: true }),
    strokePath(`M ${x(3.7)} 74.0 C ${x(3.75)} 77.0, ${xp(3.9)} 79.8, ${xp(3.5)} 81.6`, 'stroke', 2.35, { lineCap: 'round' }),
    strokePath(`M ${x(-3.55)} 74.6 C ${x(-3.7)} 77.2, ${xp(-3.8)} 79.8, ${xp(-3.5)} 81.6`, 'stroke', 1.55, { lineCap: 'round', skipInSilhouette: true }),
  ];
  if (gesture === 'wave') return [...wristBase, path(`M ${xp(-3.8)} 80.6 C ${xp(-5.6)} 82.2, ${xp(-4.6)} 85.4, ${xp(-2.4)} 84.8 C ${xp(-1.6)} 86.6, ${xp(1.4)} 86.6, ${xp(2.2)} 84.8 C ${xp(4.4)} 85.6, ${xp(5.6)} 82.8, ${xp(3.8)} 80.6 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2, lineJoin: 'round' }), ellipse(px, 82.8, 2.1, 1.45, { fill: PUP_PAD_PINK, skipInSilhouette: true })];
  if (gesture === 'fist') return [...wristBase, path(`M ${xp(-4.2)} 80.6 C ${xp(-5.4)} 82.2, ${xp(-4.6)} 85.8, ${xp(-1.6)} 86.0 L ${xp(2.2)} 86.0 C ${xp(4.8)} 85.8, ${xp(5.4)} 82.6, ${xp(3.8)} 80.4 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.4, lineJoin: 'round' }), strokePath(`M ${xp(-3.6)} 82.2 C ${xp(-1.4)} 83.0, ${xp(0.4)} 82.6, ${xp(1.2)} 81.6 M ${xp(0.2)} 85.2 L ${xp(0.4)} 83.2 M ${xp(2.4)} 85.0 L ${xp(2.4)} 83.2`, 'stroke', 1.3, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'clap') return [...wristBase, ellipse(xp(-0.5), 83.0, 4.5, 3.1, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2 }), ellipse(xp(-0.5), 83.2, 2.2, 1.4, { fill: PUP_PAD_PINK, skipInSilhouette: true })];
  if (gesture === 'cheek') return [...wristBase, path(`M ${xp(-4.0)} 80.6 C ${xp(-5.4)} 83.0, ${xp(-3.2)} 86.2, ${xp(0.4)} 86.0 C ${xp(3.8)} 85.8, ${xp(5.2)} 83.0, ${xp(3.6)} 80.6 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2, lineJoin: 'round' }), strokePath(`M ${xp(-1.6)} 85.2 L ${xp(-1.4)} 83.2 M ${xp(1.2)} 85.2 L ${xp(1.2)} 83.2`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'point') return [...wristBase, path(`M ${xp(-3.8)} 80.6 C ${xp(-4.8)} 82.8, ${xp(-3.6)} 85.2, ${xp(-1.4)} 85.0 L ${xp(-1.0)} 88.8 C ${xp(-0.8)} 90.2, ${xp(1.4)} 90.2, ${xp(1.6)} 88.6 L ${xp(1.8)} 84.8 C ${xp(4.2)} 84.6, ${xp(4.8)} 82.4, ${xp(3.6)} 80.4 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.2, lineJoin: 'round' }), strokePath(`M ${xp(-2.6)} 82.8 Q ${xp(-0.8)} 83.6 ${xp(0.8)} 83.0`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'guard') return [...wristBase, path(`M ${xp(-4.2)} 80.6 L ${xp(-4.6)} 85.0 C ${xp(-4.4)} 86.8, ${xp(3.2)} 86.8, ${xp(3.8)} 84.8 L ${xp(4.2)} 80.6 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.3, lineJoin: 'round' }), strokePath(`M ${xp(-1.8)} 85.8 L ${xp(-1.8)} 83.2 M ${xp(0.8)} 85.8 L ${xp(0.8)} 83.2`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true })];
  return [
    ...wristBase,
    path(`M ${xp(-3.8)} 80.6 C ${xp(-4.4)} 84.4, ${xp(-2.4)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.8)} 87.2, ${xp(4.4)} 84.4, ${xp(3.6)} 80.6 Z`, { fill: 'secondary', stroke: 'none' }),
    strokePath(`M ${xp(-3.6)} 81.2 C ${xp(-4.2)} 84.4, ${xp(-2.2)} 87.2, ${xp(0.2)} 87.2 C ${xp(2.8)} 87.2, ${xp(4.4)} 84.4, ${xp(3.6)} 81.2`, 'stroke', 2.35, { lineCap: 'round', lineJoin: 'round' }),
    strokePath(`M ${xp(-1.4)} 86.6 L ${xp(-1.2)} 84.4 M ${xp(1.2)} 86.6 L ${xp(1.2)} 84.4`, 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true }),
  ];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  ellipse(32.0, 86.8, 6.6, 4.4, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.5 }),
  ellipse(32.0, 86.8, 6.6, 4.4, { fill: 'none', stroke: 'stroke', strokeWidth: 2.2, skipInSilhouette: true }),
  strokePath('M 29.4 88.6 L 30.0 86.4 M 32.2 89.0 L 32.4 86.6', 'stroke', 1.25, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const CORGI: CharacterAppearanceDef = {
  id: 'corgi',
  name: 'Corgi',
  tagline: 'Fluffy star-eyed pup with giant radar ears, white socks, and zoomie hops',
  icon: 'delapouite/sitting-dog',
  massClass: 'nimble',
  defaultEyeStyle: 'star_eyes',
  cheekStyle: 'oval',
  motion: {
    breathCycleMs: 1720, breathIntensity: 0.038, tailCycleMs: 560,
    tailWagDeg: 20, earSwayDeg: 10, idleTiltDeg: 2.6,
  },
  personality: {
    tempoScale: 1.12, squashElasticity: 1.14, secondaryStiffness: 1.14,
    secondaryDamping: 0.86, idleQuirk: 'corgi_double_bounce', defaultAdditiveTilt: 1.0,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, earBack: { x: 36.2, y: 31.2 }, earFront: { x: 63.8, y: 31.2 },
    armBack: { x: 30, y: 63.5 }, forearmBack: { x: 31.5, y: 73 }, armFront: { x: 70, y: 63.5 },
    forearmFront: { x: 68.5, y: 73 }, legBack: { x: 33.0, y: 85.0 }, legFront: { x: 67.0, y: 85.0 },
    tail: { x: 74.2, y: 78.5 },
  },
  liveArm: {
    shoulderDx: 19.6, shoulderY: 62.8, upperLen: 9.8, foreLen: 9.4,
    shoulderRadius: 3.35, elbowRadius: 3.1, wristRadius: 2.85, fill: 'primary',
    tipAccentFill: 'secondary', tipAccentFrac: 0.4, tipStyle: 'plush_paw', strokeWidth: SW,
    baseOpenDeg: 112, maxLiftDeg: 130, restUpperDeg: 18, restForeDeg: -10,
    restPawOpen: 0.35,
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK,
    torsoBase: TORSO_BASE, ...buildArmParts(buildCorgiUpperArm, buildCorgiForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
