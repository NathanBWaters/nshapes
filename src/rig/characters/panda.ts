import { MANNEQUIN } from '../mannequin';
import { INK, SW, SW_INNER, SW_OUTER, buildArmParts, circle, ellipse, path, rim, strokePath } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#FFFFFF', base: '#FCFBF7', shadow: '#EAE4DA',
  secondaryLit: '#545158', secondary: '#3B383B', secondaryShadow: '#2A272B',
  accent: '#8D8966', marking: '#3B383B', cheek: '#BE6E6A',
  iris: '#FCFBF7', lidFill: '#3B383B', darkEyeMask: true,
  stroke: INK,
} as const;

const PAPER_SHADOW = '#E4DDD1';

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 41.2, eyeSpan: 25, templeX: 21, rightTempleX: 79, angle: 0, eyeRadius: 3.65 },
  hat: { x: 50, y: 20.1, bandWidth: 38, angle: 0, earMode: 'between' },
  neck: { x: 50, y: 57.5, width: 40 },
  torso: { x: 50, y: 72.5, width: 60, height: 32 },
  handR: { x: 72.8, y: 78.2, angle: 12 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 48.0, scale: 1.04, kind: 'panda_smile' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 19.8 C 65.2 19.8, 76.2 28.6, 79.4 42.4 C 81.2 49.4, 78.2 55.2, 71.0 57.6 C 65.2 58.8, 57.8 59.0, 50 59.0 C 42.2 59.0, 34.8 58.8, 29.0 57.6 C 21.8 55.2, 18.8 49.4, 20.6 42.4 C 23.8 28.6, 34.8 19.8, 50 19.8 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 28.5 54.0 C 37 57.4, 63 57.4, 71.5 54.0 C 63 56.2, 37 56.2, 28.5 54.0 Z', { fill: PAPER_SHADOW, opacity: 0.72, skipInSilhouette: true }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 19.8 C 65.2 19.8, 76.2 28.6, 79.4 42.4 C 81.2 49.4, 78.2 55.2, 71.0 57.6 C 65.2 58.8, 57.8 59.0, 50 59.0 C 42.2 59.0, 34.8 58.8, 29.0 57.6 C 21.8 55.2, 18.8 49.4, 20.6 42.4 C 23.8 28.6, 34.8 19.8, 50 19.8 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 26 52.0 C 36 57.4, 64 57.4, 74 52.0 C 64 55.8, 36 55.8, 26 52.0 Z', { fill: PAPER_SHADOW, opacity: 0.72, skipInSilhouette: true }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  ellipse(36.8, 41.0, 7.9, 8.1, { fill: '#3B383B', stroke: 'none', transform: 'rotate(23 36.8 41.0)', skipInSilhouette: true, facePlane: true }),
  ellipse(63.2, 41.0, 7.9, 8.1, { fill: '#3B383B', stroke: 'none', transform: 'rotate(-23 63.2 41.0)', skipInSilhouette: true, facePlane: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [
  circle(28.2, 22.0, 9.0, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.9 }),
  rim('M 23.4 18.8 C 25.0 16.6, 27.6 15.8, 30.0 16.4', { stroke: '#7A767E', strokeWidth: 1.7, opacity: 0.28 }),
];

const EAR_FRONT: readonly RigShapeSpec[] = [
  circle(71.8, 22.0, 9.0, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.9 }),
  rim('M 70.0 16.4 C 72.4 15.8, 75.0 16.6, 76.6 18.8', { stroke: '#7A767E', strokeWidth: 1.7, opacity: 0.24 }),
];

const SNOUT_OVERLAY: readonly RigShapeSpec[] = [
  strokePath('M 48.0 42.6 Q 50 41.6 52.0 42.6', 'stroke', SW_INNER, { lineCap: 'round', skipInSilhouette: true }),
  path('M 47.4 45.0 C 47.4 43.9, 52.6 43.9, 52.6 45.0 C 52.6 46.2, 50.9 47.1, 50 47.1 C 49.1 47.1, 47.4 46.2, 47.4 45.0 Z', { fill: 'secondary', stroke: 'stroke', strokeWidth: 1.6, lineJoin: 'round', skipInSilhouette: true }),
];

const TAIL: readonly RigShapeSpec[] = [
  circle(22.4, 80.2, 5.2, { fill: 'primary', stroke: 'stroke', strokeWidth: 2.65 }),
];

const TAIL_BACK: readonly RigShapeSpec[] = [
  circle(50, 80.6, 5.8, { fill: 'primary', stroke: 'stroke', strokeWidth: 2.65 }),
  path('M 46.2 83.4 C 48.4 85.4, 51.6 85.4, 53.8 83.4 C 51.6 84.4, 48.4 84.4, 46.2 83.4 Z', { fill: PAPER_SHADOW, opacity: 0.72, skipInSilhouette: true }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 29.5 55.2 C 21.4 62.2, 18.6 76, 23.8 84.5 C 28.8 89.4, 38.8 90.4, 50 90.4 C 61.2 90.4, 71.2 89.4, 76.2 84.5 C 81.4 76, 78.6 62.2, 70.5 55.2 C 64.2 48.4, 35.8 48.4, 29.5 55.2 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 29.1 55.2 C 25.2 58.6, 22.5 63.5, 21.4 68.8 Q 50 64.4 78.6 68.8 C 77.5 63.5, 74.8 58.6, 70.9 55.2 C 64.2 48.4, 35.8 48.4, 29.1 55.2 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true }),
  path('M 21.4 67.6 Q 50 63.2 78.6 67.6 C 78.8 69.2, 78.8 70.2, 78.6 71.0 Q 50 74.2 21.4 71.0 C 21.2 70.2, 21.2 69.2, 21.4 67.6 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true, backOnly: true }),
  path('M 33.5 85.8 C 41 89.2, 59 89.2, 66.5 85.8 C 59 87.8, 41 87.8, 33.5 85.8 Z', { fill: PAPER_SHADOW, opacity: 0.72, skipInSilhouette: true }),
];

const CHARCOAL_DETAIL = '#6D6872';

function buildPandaUpperArm(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 23.5, ex = 50 + side * 26.5;
  const x = (dx: number) => +(sx + side * dx).toFixed(2), xe = (dx: number) => +(ex + side * dx).toFixed(2);
  return [
    circle(sx, 63, 5.0, { fill: 'secondary', stroke: 'none' }),
    path(`M ${x(-3.8)} 64.4 L ${xe(-3.9)} 71.0 A 4.2 4.2 0 0 ${side > 0 ? 0 : 1} ${xe(4.2)} 71.0 L ${x(4.6)} 62.4 Z`, { fill: 'secondary', stroke: 'none' }),
    circle(ex, 71, 4.2, { fill: 'secondary', stroke: 'none' }),
    strokePath(`M ${x(3.0)} 59.0 C ${x(5.6)} 61.6, ${xe(4.8)} 66.2, ${xe(4.2)} 71.4`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-3.5)} 66.2 C ${xe(-4.0)} 68.2, ${xe(-4.2)} 69.8, ${xe(-4.0)} 71.4`, 'stroke', 1.9, { lineCap: 'round' }),
  ];
}

function buildPandaForearm(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 26.5, px = 50 + side * 22.8;
  const x = (dx: number) => +(ex + side * dx).toFixed(2), xp = (dx: number) => +(px + side * dx).toFixed(2);
  const wristBase: RigShapeSpec[] = [
    circle(ex, 71, 4.15, { fill: 'secondary', stroke: 'none' }),
    path(`M ${x(4.1)} 70.8 C ${x(4.3)} 73.8, ${xp(4.2)} 76.6, ${xp(3.5)} 78.4 L ${xp(-3.5)} 78.4 C ${xp(-4.3)} 76.4, ${x(-4.0)} 73.6, ${x(-3.9)} 70.8 Z`, { fill: 'secondary', stroke: 'none' }),
    strokePath(`M ${x(4.1)} 71.2 C ${x(4.3)} 73.8, ${xp(4.2)} 76.2, ${xp(3.7)} 77.6`, 'stroke', SW, { lineCap: 'round' }),
    strokePath(`M ${x(-3.8)} 71.6 C ${x(-4.0)} 74.0, ${xp(-4.1)} 76.0, ${xp(-3.7)} 77.4`, 'stroke', 2.0, { lineCap: 'round' }),
  ];
  if (gesture === 'wave') return [...wristBase, path(`M ${xp(-4.0)} 76.4 C ${xp(-5.8)} 78.0, ${xp(-4.8)} 81.6, ${xp(-2.4)} 81.0 C ${xp(-1.6)} 82.8, ${xp(1.6)} 82.8, ${xp(2.4)} 81.0 C ${xp(4.6)} 81.8, ${xp(5.8)} 78.8, ${xp(4.0)} 76.4 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.35, lineJoin: 'round' }), ellipse(px, 79.0, 2.3, 1.65, { fill: 'primary', skipInSilhouette: true })];
  if (gesture === 'fist') return [...wristBase, path(`M ${xp(-4.4)} 76.4 C ${xp(-5.6)} 78.2, ${xp(-4.8)} 82.0, ${xp(-1.6)} 82.2 L ${xp(2.4)} 82.2 C ${xp(5.0)} 82.0, ${xp(5.6)} 78.6, ${xp(4.0)} 76.2 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.45, lineJoin: 'round' }), strokePath(`M ${xp(-3.6)} 78.2 C ${xp(-1.4)} 79.0, ${xp(0.4)} 78.8, ${xp(1.4)} 77.6 M ${xp(0.2)} 81.2 L ${xp(0.4)} 79.4 M ${xp(2.6)} 81.0 L ${xp(2.6)} 79.4`, CHARCOAL_DETAIL, 1.35, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'clap') return [...wristBase, ellipse(xp(-0.5), 78.8, 4.8, 3.3, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.35 }), ellipse(xp(-0.5), 79.0, 2.4, 1.55, { fill: 'primary', skipInSilhouette: true })];
  if (gesture === 'cheek') return [...wristBase, path(`M ${xp(-4.2)} 76.4 C ${xp(-5.6)} 79.0, ${xp(-3.4)} 82.4, ${xp(0.4)} 82.2 C ${xp(4.0)} 82.0, ${xp(5.4)} 79.0, ${xp(3.8)} 76.4 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.35, lineJoin: 'round' }), strokePath(`M ${xp(-1.5)} 81.4 L ${xp(-1.3)} 79.4 M ${xp(1.3)} 81.4 L ${xp(1.3)} 79.4`, CHARCOAL_DETAIL, 1.3, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'point') return [...wristBase, path(`M ${xp(-4.0)} 76.4 C ${xp(-5.0)} 78.8, ${xp(-3.8)} 81.4, ${xp(-1.4)} 81.2 L ${xp(-1.0)} 85.0 C ${xp(-0.8)} 86.5, ${xp(1.5)} 86.5, ${xp(1.7)} 84.8 L ${xp(1.9)} 81.0 C ${xp(4.4)} 80.8, ${xp(5.0)} 78.4, ${xp(3.8)} 76.2 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.35, lineJoin: 'round' }), strokePath(`M ${xp(-2.6)} 78.8 Q ${xp(-0.8)} 79.6 ${xp(0.8)} 79.0`, CHARCOAL_DETAIL, 1.3, { lineCap: 'round', skipInSilhouette: true })];
  if (gesture === 'guard') return [...wristBase, path(`M ${xp(-4.4)} 76.4 L ${xp(-4.8)} 81.0 C ${xp(-4.6)} 82.8, ${xp(3.4)} 82.8, ${xp(4.0)} 80.8 L ${xp(4.4)} 76.4 Z`, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.4, lineJoin: 'round' }), strokePath(`M ${xp(-1.8)} 81.6 L ${xp(-1.8)} 79.4 M ${xp(0.8)} 81.6 L ${xp(0.8)} 79.4`, CHARCOAL_DETAIL, 1.3, { lineCap: 'round', skipInSilhouette: true })];
  return [
    ...wristBase,
    path(`M ${xp(-4.0)} 76.4 C ${xp(-4.8)} 80.0, ${xp(-2.6)} 82.0, ${xp(0.2)} 82.0 C ${xp(3.0)} 82.0, ${xp(4.6)} 80.0, ${xp(3.8)} 76.4 Z`, { fill: 'secondary', stroke: 'none' }),
    strokePath(`M ${xp(-3.9)} 76.8 C ${xp(-4.6)} 80.0, ${xp(-2.6)} 82.0, ${xp(0.2)} 82.0 C ${xp(3.0)} 82.0, ${xp(4.6)} 80.0, ${xp(3.8)} 76.8`, 'stroke', SW, { lineCap: 'round', lineJoin: 'round' }),
    strokePath(`M ${xp(-1.4)} 81.4 L ${xp(-1.2)} 79.4 M ${xp(1.2)} 81.4 L ${xp(1.2)} 79.4`, CHARCOAL_DETAIL, 1.3, { lineCap: 'round', skipInSilhouette: true }),
  ];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  ellipse(28.8, 85.4, 8.8, 7.4, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.8, transform: 'rotate(-16 28.8 85.4)' }),
  ellipse(29.5, 87.2, 3.7, 2.9, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.4, skipInSilhouette: true, frontOnly: true }),
  circle(25.2, 82.8, 1.35, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true, frontOnly: true }),
  circle(28.8, 81.4, 1.35, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true, frontOnly: true }),
  circle(32.4, 82.8, 1.35, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT: readonly RigShapeSpec[] = [
  ellipse(71.2, 85.4, 8.8, 7.4, { fill: 'secondary', stroke: 'stroke', strokeWidth: 2.8, transform: 'rotate(16 71.2 85.4)' }),
  ellipse(70.5, 87.2, 3.7, 2.9, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.4, skipInSilhouette: true, frontOnly: true }),
  circle(67.6, 82.8, 1.35, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true, frontOnly: true }),
  circle(71.2, 81.4, 1.35, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true, frontOnly: true }),
  circle(74.8, 82.8, 1.35, { fill: 'primary', stroke: 'stroke', strokeWidth: 1.1, skipInSilhouette: true, frontOnly: true }),
];

export const PANDA: CharacterAppearanceDef = {
  id: 'panda', name: 'Panda', icon: 'delapouite/panda',
  tagline: 'Chubby mochi dumpling gambler with diamond gleam eyes and lucky paw pads',
  massClass: 'heavy', defaultEyeStyle: 'diamond_gleam', cheekStyle: 'hashes',
  motion: {
    breathCycleMs: 1920, breathIntensity: 0.048, tailCycleMs: 1700,
    tailWagDeg: 8, earSwayDeg: 5, idleTiltDeg: 2.6,
  },
  personality: {
    tempoScale: 0.85, squashElasticity: 1.25, secondaryStiffness: 0.8,
    secondaryDamping: 0.95, idleQuirk: 'panda_belly_rock', defaultAdditiveTilt: -1.0,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, earBack: { x: 32, y: 26 }, earFront: { x: 68, y: 26 },
    armBack: { x: 26.5, y: 63 }, forearmBack: { x: 23.5, y: 71 }, armFront: { x: 73.5, y: 63 },
    forearmFront: { x: 76.5, y: 71 }, legBack: { x: 29, y: 86 }, legFront: { x: 71, y: 86 },
    tail: { x: 24.5, y: 80 },
  },
  liveArm: {
    shoulderDx: 19.6, shoulderY: 61.6, upperLen: 8.8, foreLen: 8.2,
    shoulderRadius: 3.65, elbowRadius: 3.4, wristRadius: 3.1, fill: 'secondary',
    tipStyle: 'plush_paw', strokeWidth: SW, baseOpenDeg: 112, maxLiftDeg: 126,
    restUpperDeg: 18, restForeDeg: -10, restPawOpen: 0.42,
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.32 },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, snoutOverlay: SNOUT_OVERLAY, tail: TAIL, tailBack: TAIL_BACK,
    torsoBase: TORSO_BASE, ...buildArmParts(buildPandaUpperArm, buildPandaForearm), legBack: LEG_BACK, legFront: LEG_FRONT,
  },
};
