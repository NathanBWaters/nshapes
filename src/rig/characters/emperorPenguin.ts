import { MANNEQUIN } from '../mannequin';
import { INK, SW, SW_INNER, SW_OUTER, buildArmParts, circle, ellipse, mirrorShapesX, path, radGrad, rim, strokePath, tone } from '../shapeDsl';
import type { CharacterAppearanceDef, PawGestureId, RigShapeSpec } from '../types';

const PALETTE = {
  lit: '#868FA1', base: '#6B7385', shadow: '#545C6E',
  secondaryLit: '#FFFDF7', secondary: '#FCF6EA', secondaryShadow: '#EAE0CD',
  accent: '#F4A64E', marking: '#A6B0C2', cheek: '#EB9A8F',
  iris: INK, lidFill: '#FCF6EA', darkEyeMask: false,
  stroke: INK,
} as const;

const FOOT_GRADIENT = tone('#FBC278', '#F4A64E', '#D9822D');
const BELLY_GLOW = radGrad('50%', '42%', '56%', [{ offset: 0, color: '#FFFDF9', opacity: 0.74 }, { offset: 0.65, color: '#FCF6EA', opacity: 0.18 }, { offset: 1, color: '#E5D8C0', opacity: 0 }]);
const SLATE_SHADOW = '#525A6C';
const CREAM_SHADOW = '#E3D5BC';

const SOCKETS: CharacterAppearanceDef['sockets'] = {
  eyes: { x: 50, y: 40.4, eyeSpan: 22, templeX: 24, rightTempleX: 76, angle: 0, eyeRadius: 4.5 },
  hat: { x: 50, y: 21.5, bandWidth: 35, angle: 0, earMode: 'behind' },
  neck: { x: 50, y: 57.5, width: 38 },
  torso: { x: 50, y: 68.8, width: 54, height: 26.5 },
  handR: { x: 83.6, y: 76.8, angle: 16 },
  back: { x: 50, y: 58 },
  mouth: { x: 50, y: 47.6, scale: 0.96, kind: 'beak_short' },
};

const HEAD: readonly RigShapeSpec[] = [
  path('M 50 20.6 C 65.8 20.6, 76.8 30.2, 77.2 43.8 C 77.4 50.0, 74.2 54.4, 68.8 56.4 L 31.2 56.4 C 25.8 54.4, 22.6 50.0, 22.8 43.8 C 23.2 30.2, 34.2 20.6, 50 20.6 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 26.6 52.6 C 23.6 50.0, 22.6 47.0, 22.8 43.8 C 23.2 30.2, 34.2 20.6, 50 20.6 C 65.8 20.6, 76.8 30.2, 77.2 43.8 C 77.4 47.0, 76.4 50.0, 73.4 52.6', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  rim('M 30.2 35.0 C 34.0 27.8, 41.0 24.2, 49.0 24.0', { stroke: '#B4BED0', strokeWidth: 2.0, opacity: 0.24 }),
];

const HEAD_BACK: readonly RigShapeSpec[] = [
  path('M 50 20.6 C 65.8 20.6, 76.8 30.2, 77.2 43.8 C 77.4 50.4, 74.0 56.2, 69.6 59.8 Q 50 62.6 30.4 59.8 C 26.0 56.2, 22.6 50.4, 22.8 43.8 C 23.2 30.2, 34.2 20.6, 50 20.6 Z', { fill: 'primary', stroke: 'none' }),
  strokePath('M 25.4 51.4 C 23.4 49.0, 22.6 46.6, 22.8 43.8 C 23.2 30.2, 34.2 20.6, 50 20.6 C 65.8 20.6, 76.8 30.2, 77.2 43.8 C 77.4 46.6, 76.6 49.0, 74.6 51.4', 'stroke', SW_OUTER, { lineCap: 'round', lineJoin: 'round' }),
  path('M 71 28.6 C 77.6 37.0, 77.4 50.0, 70.6 56.2 C 73.8 49.8, 73.8 37.8, 71 28.6 Z', { fill: SLATE_SHADOW, opacity: 0.3, skipInSilhouette: true }),
  rim('M 30.2 35.0 C 34.0 27.8, 41.0 24.2, 49.0 24.0', { stroke: '#B4BED0', strokeWidth: 2.0, opacity: 0.24 }),
];

const MARKINGS: readonly RigShapeSpec[] = [
  path('M 50 34.6 C 48.2 23.2, 27.2 23.4, 25.0 41.8 C 24.4 50.0, 28.2 55.6, 33.4 58.6 Q 50 61.6 66.6 58.6 C 71.8 55.6, 75.6 50.0, 75.0 41.8 C 72.8 23.4, 51.8 23.2, 50 34.6 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true, facePlane: true }),
  strokePath('M 28.0 52.0 C 25.6 48.8, 24.8 45.4, 25.0 41.8 C 27.2 23.4, 48.2 23.2, 50 34.6 C 51.8 23.2, 72.8 23.4, 75.0 41.8 C 75.2 45.4, 74.4 48.8, 72.0 52.0', 'stroke', 1.35, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true, facePlane: true }),
];

const EAR_BACK: readonly RigShapeSpec[] = [];

const EAR_FRONT: readonly RigShapeSpec[] = [];

const BEAK_UPPER: readonly RigShapeSpec[] = [
  path('M 42.8 47.6 C 45.6 43.2, 54.4 43.2, 57.2 47.6 Q 50 49.4 42.8 47.6 Z', { fill: '#F7AC4F', stroke: 'none', skipInSilhouette: true }),
  ellipse(50, 45.8, 3.3, 0.95, { fill: '#FFE2A8', opacity: 0.85, skipInSilhouette: true }),
  strokePath('M 42.8 47.6 C 45.6 43.2, 54.4 43.2, 57.2 47.6', 'stroke', 2.0, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
  strokePath('M 43.4 47.7 Q 50 49.4 56.6 47.7', 'stroke', 1.35, { lineCap: 'round', skipInSilhouette: true }),
];

const BEAK_LOWER: readonly RigShapeSpec[] = [
  ellipse(50, 53.3, 5.0, 1.3, { fill: CREAM_SHADOW, opacity: 0.68, skipInSilhouette: true }),
  path('M 43.0 47.6 Q 50 49.2 57.0 47.6 C 54.4 52.8, 45.6 52.8, 43.0 47.6 Z', { fill: '#EE9538', stroke: 'none', skipInSilhouette: true }),
  strokePath('M 43.0 47.7 C 45.6 52.7, 54.4 52.7, 57.0 47.7', 'stroke', 2.0, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
];

const TAIL: readonly RigShapeSpec[] = [];

const TAIL_BACK: readonly RigShapeSpec[] = [
  path('M 44.8 74.8 C 46.8 72.8, 53.2 72.8, 55.2 74.8 C 55.4 77.6, 52.8 80.4, 50 81.0 C 47.2 80.4, 44.6 77.6, 44.8 74.8 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: 2.4, lineJoin: 'round' }),
  path('M 46.8 77.6 Q 50 79.8 53.2 77.6 Q 50 78.8 46.8 77.6 Z', { fill: SLATE_SHADOW, opacity: 0.42, skipInSilhouette: true }),
];

const TORSO_BASE: readonly RigShapeSpec[] = [
  path('M 31.4 53.4 C 23.4 61.2, 20.6 75.8, 25.4 84.8 C 29.8 89.8, 39.2 90.8, 50 90.8 C 60.8 90.8, 70.2 89.8, 74.6 84.8 C 79.4 75.8, 76.6 61.2, 68.6 53.4 C 63.0 49.4, 37.0 49.4, 31.4 53.4 Z', { fill: 'primary', stroke: 'stroke', strokeWidth: SW_OUTER, lineJoin: 'round' }),
  path('M 71.5 58.8 C 77.6 67.5, 77 80.5, 71 86.2 C 74.2 79.5, 74.2 68.5, 71.5 58.8 Z', { fill: SLATE_SHADOW, opacity: 0.36, skipInSilhouette: true }),
  path('M 32 84.6 C 41 88.8, 59 88.8, 68 84.6 C 59 87.2, 41 87.2, 32 84.6 Z', { fill: SLATE_SHADOW, opacity: 0.42, skipInSilhouette: true, backOnly: true }),
  path('M 34.4 53.5 C 29.0 62.2, 26.8 75.5, 31.6 83.8 C 35.8 88.2, 42.5 89.2, 50 89.2 C 57.5 89.2, 64.2 88.2, 68.4 83.8 C 73.2 75.5, 71.0 62.2, 65.6 53.5 C 61.0 50.2, 39.0 50.2, 34.4 53.5 Z', { fill: 'secondary', stroke: 'none', skipInSilhouette: true, frontOnly: true }),
  ellipse(50, 72, 18.5, 16, { radialGradient: BELLY_GLOW, skipInSilhouette: true, frontOnly: true }),
  strokePath('M 32.8 56.8 C 28.6 64.6, 27.4 76.5, 31.6 83.8 M 67.2 56.8 C 71.4 64.6, 72.6 76.5, 68.4 83.8', 'stroke', SW_INNER, { lineCap: 'round', skipInSilhouette: true, frontOnly: true }),
  path('M 35 84.8 C 41.5 88.8, 58.5 88.8, 65 84.8 C 58.2 87.2, 41.8 87.2, 35 84.8 Z', { fill: CREAM_SHADOW, opacity: 0.68, skipInSilhouette: true, frontOnly: true }),
];

function buildPenguinUpperFlipper(side: -1 | 1): readonly RigShapeSpec[] {
  const sx = 50 + side * 21.5;
  const ex = 50 + side * 28.8;
  const mx = (rightX: number) => +(50 + side * (rightX - 50)).toFixed(2);
  return [
    circle(sx, 60, 4.5, { fill: 'primary', stroke: 'none' }),
    path(`M ${mx(70.8)} 56.4 C ${mx(76.2)} 58.6, ${mx(81.0)} 62.8, ${mx(83.65)} 67.15 L ${mx(74.0)} 71.8 C ${mx(72.0)} 68.4, ${mx(70.2)} 62.8, ${mx(69.2)} 57.4 Z`, { fill: 'primary', stroke: 'none' }),
    circle(ex, 69.5, 4.55, { fill: 'primary', stroke: 'none' }),
    strokePath(`M ${mx(72.4)} 57.2 C ${mx(77.0)} 59.5, ${mx(81.0)} 63.25, ${mx(83.65)} 67.15`, 'stroke', 2.7, { lineCap: 'round' }),
    strokePath(`M ${mx(70.8)} 63.6 C ${mx(71.4)} 66.2, ${mx(72.4)} 69.2, ${mx(74.0)} 71.8`, 'stroke', 2.7, { lineCap: 'round' }),
    ...(side < 0 ? [
      {
      kind: 'rim' as const,
      d: 'M 23.8 61.8 C 21.4 64.2, 19.6 66.6, 18.4 69.0',
      stroke: '#A8B1C4',
      strokeWidth: 1.9,
      opacity: 0.55,
    },
    ] : []),
  ];
}

function buildPenguinLowerFlipper(side: -1 | 1, gesture: PawGestureId): readonly RigShapeSpec[] {
  const ex = 50 + side * 28.8;
  const mx = (rightX: number) => +(50 + side * (rightX - 50)).toFixed(2);
  const x = (dx: number) => +(ex + side * dx).toFixed(2);
  const elbowCap: RigShapeSpec = circle(ex, 69.5, 4.5, { fill: 'primary', stroke: 'none' });
  if (gesture === 'wave') {
    return [elbowCap,
      path(`M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(89.6)} 76.2, ${mx(87.4)} 79.4 C ${mx(84.8)} 82.0, ${mx(78.2)} 79.6, ${mx(74.0)} 71.8 Z`, { fill: 'primary', stroke: 'none' }),
      strokePath(`M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(89.6)} 76.2, ${mx(87.4)} 79.4 C ${mx(84.8)} 82.0, ${mx(78.2)} 79.6, ${mx(74.0)} 71.8`, 'stroke', 2.65, { lineCap: 'round', lineJoin: 'round' }),
      rim(`M ${x(3.0)} 71.4 Q ${x(5.6)} 74.8 ${x(5.2)} 77.4`, { stroke: '#A8B1C4', strokeWidth: 1.6, opacity: 0.55 }),
    ];
  }
  if (gesture === 'fist') {
    return [elbowCap,
      path(`M ${mx(83.65)} 67.15 C ${mx(86.2)} 71.4, ${mx(85.8)} 77.8, ${mx(81.6)} 79.4 C ${mx(77.8)} 80.4, ${mx(74.6)} 76.8, ${mx(74.0)} 71.8 Z`, { fill: 'primary', stroke: 'none' }),
      strokePath(`M ${mx(83.65)} 67.15 C ${mx(86.2)} 71.4, ${mx(85.8)} 77.8, ${mx(81.6)} 79.4 C ${mx(77.8)} 80.4, ${mx(74.6)} 76.8, ${mx(74.0)} 71.8`, 'stroke', 2.65, { lineCap: 'round', lineJoin: 'round' }),
      strokePath(`M ${x(-1.4)} 75.8 Q ${x(1.2)} 77.0 ${x(3.0)} 75.2`, '#A8B1C4', 1.4, { lineCap: 'round', skipInSilhouette: true }),
    ];
  }
  if (gesture === 'clap') return [elbowCap, path(`M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(87.6)} 76.8, ${mx(84.4)} 79.8 C ${mx(81.0)} 81.6, ${mx(76.6)} 78.6, ${mx(74.0)} 71.8 Z`, { fill: 'primary', stroke: 'none' }), strokePath(`M ${mx(83.65)} 67.15 C ${mx(86.8)} 71.4, ${mx(87.6)} 76.8, ${mx(84.4)} 79.8 C ${mx(81.0)} 81.6, ${mx(76.6)} 78.6, ${mx(74.0)} 71.8`, 'stroke', 2.65, { lineCap: 'round', lineJoin: 'round' })];
  if (gesture === 'cheek') return [elbowCap, path(`M ${mx(83.65)} 67.15 C ${mx(86.4)} 71.2, ${mx(86.8)} 76.6, ${mx(83.6)} 79.6 C ${mx(80.6)} 81.2, ${mx(76.4)} 78.4, ${mx(74.0)} 71.8 Z`, { fill: 'primary', stroke: 'none' }), strokePath(`M ${mx(83.65)} 67.15 C ${mx(86.4)} 71.2, ${mx(86.8)} 76.6, ${mx(83.6)} 79.6 C ${mx(80.6)} 81.2, ${mx(76.4)} 78.4, ${mx(74.0)} 71.8`, 'stroke', 2.65, { lineCap: 'round', lineJoin: 'round' })];
  if (gesture === 'point') return [elbowCap, path(`M ${mx(83.65)} 67.15 C ${mx(86.8)} 72.0, ${mx(89.6)} 78.4, ${mx(88.6)} 82.8 C ${mx(87.0)} 84.4, ${mx(82.4)} 81.8, ${mx(78.2)} 77.2 L ${mx(74.0)} 71.8 Z`, { fill: 'primary', stroke: 'none' }), strokePath(`M ${mx(83.65)} 67.15 C ${mx(86.8)} 72.0, ${mx(89.6)} 78.4, ${mx(88.6)} 82.8 C ${mx(87.0)} 84.4, ${mx(82.4)} 81.8, ${mx(78.2)} 77.2 L ${mx(74.0)} 71.8`, 'stroke', 2.65, { lineCap: 'round', lineJoin: 'round' })];
  if (gesture === 'guard') return [elbowCap, path(`M ${mx(83.65)} 67.15 L ${mx(87.6)} 77.6 C ${mx(87.4)} 80.4, ${mx(83.0)} 81.2, ${mx(79.6)} 78.4 L ${mx(74.0)} 71.8 Z`, { fill: 'primary', stroke: 'none' }), strokePath(`M ${mx(83.65)} 67.15 L ${mx(87.6)} 77.6 C ${mx(87.4)} 80.4, ${mx(83.0)} 81.2, ${mx(79.6)} 78.4 L ${mx(74.0)} 71.8`, 'stroke', 2.65, { lineCap: 'round', lineJoin: 'round' })];
  return [
    elbowCap,
    path(`M ${mx(83.65)} 67.15 C ${mx(86.3)} 71.05, ${mx(87.6)} 75.1, ${mx(86.8)} 78.0 C ${mx(85.0)} 81.6, ${mx(78.6)} 78.6, ${mx(74.0)} 71.8 Z`, { fill: 'primary', stroke: 'none' }),
    strokePath(`M ${mx(83.65)} 67.15 C ${mx(86.3)} 71.05, ${mx(87.6)} 75.1, ${mx(86.8)} 78.0 C ${mx(85.0)} 81.6, ${mx(78.6)} 78.6, ${mx(74.0)} 71.8`, 'stroke', 2.7, { lineCap: 'round', lineJoin: 'round' }),
    ...(side > 0 ? [
      {
      kind: 'path' as const,
      d: 'M 84.4 74.0 C 83.8 77.2, 79.6 78.0, 75.2 72.0 C 78.8 75.0, 82.8 75.6, 84.4 74.0 Z',
      fill: SLATE_SHADOW,
      opacity: 0.36,
      skipInSilhouette: true,
    },
    ] : [
      {
      kind: 'rim' as const,
      d: 'M 18.0 69.8 C 16.4 72.0, 15.6 73.6, 15.2 74.8',
      stroke: '#A8B1C4',
      strokeWidth: 1.8,
      opacity: 0.55,
    },
    ]),
  ];
}

const LEG_BACK: readonly RigShapeSpec[] = [
  ellipse(38.4, 89.0, 5.5, 3.1, { gradient: FOOT_GRADIENT, stroke: 'stroke', strokeWidth: SW }),
  ellipse(38.4, 89.0, 5.5, 3.1, { fill: 'none', stroke: 'stroke', strokeWidth: SW, skipInSilhouette: true, backOnly: true }),
  path('M 38.6 92 C 33.4 91.8, 30.8 87.2, 32.2 83.2 C 33.6 81.8, 35.8 83.4, 36.6 84.6 C 37.2 82.2, 39.4 81.6, 40.8 83.4 C 42.2 82.4, 44.6 83.8, 44.6 86.8 C 44.4 90.4, 41.8 92.2, 38.6 92 Z', { gradient: FOOT_GRADIENT, stroke: 'stroke', strokeWidth: SW, lineJoin: 'round', transform: 'rotate(-14 38.4 87.5)', skipInSilhouette: true, frontOnly: true }),
  strokePath('M 38.6 92 C 33.4 91.8, 30.8 87.2, 32.2 83.2 C 33.6 81.8, 35.8 83.4, 36.6 84.6 C 37.2 82.2, 39.4 81.6, 40.8 83.4 C 42.2 82.4, 44.6 83.8, 44.6 86.8 C 44.4 90.4, 41.8 92.2, 38.6 92 Z', 'stroke', SW, { lineJoin: 'round', transform: 'rotate(-14 38.4 87.5)', skipInSilhouette: true, frontOnly: true }),
];

const LEG_FRONT = mirrorShapesX(LEG_BACK);

export const EMPEROR_PENGUIN: CharacterAppearanceDef = {
  id: 'emperor_penguin', name: 'Emperor Penguin', icon: 'delapouite/penguin',
  tagline: 'Friendly blue-slate pear-snowman with wide googly peepers and happy webbed waddle',
  massClass: 'standard', defaultEyeStyle: 'googly_wide', cheekStyle: 'oval',
  motion: {
    breathCycleMs: 2250, breathIntensity: 0.048, tailCycleMs: 2200,
    tailWagDeg: 8, earSwayDeg: 5, idleTiltDeg: 3.3,
  },
  personality: {
    tempoScale: 0.95, squashElasticity: 1.16, secondaryStiffness: 0.94,
    secondaryDamping: 0.86, idleQuirk: 'penguin_waddle_flap', defaultAdditiveTilt: 0,
  },
  palette: PALETTE, bodyScale: { x: 1, y: 1 }, sockets: SOCKETS,
  pivots: {
    ...MANNEQUIN.bones, armBack: { x: 28.5, y: 60 }, forearmBack: { x: 21.2, y: 69.5 },
    armFront: { x: 71.5, y: 60 }, forearmFront: { x: 78.8, y: 69.5 }, legBack: { x: 38.5, y: 87.5 },
    legFront: { x: 61.5, y: 87.5 }, tail: { x: 73, y: 80.5 },
  },
  liveArm: {
    shoulderDx: 21.4, shoulderY: 61.2, upperLen: 10.6, foreLen: 9.8,
    shoulderRadius: 3.45, elbowRadius: 3.0, wristRadius: 1.75, fill: 'primary',
    tipStyle: 'flipper', strokeWidth: SW, baseOpenDeg: 106, maxLiftDeg: 132,
    restBaseDeg: 32, restUpperDeg: 10, restForeDeg: -8, restPawOpen: 0.25,
  },
  faceCrop: { cx: 50, cy: 36, scale: 1.34 },
  parts: {
    head: HEAD, headBack: HEAD_BACK, markings: MARKINGS, earBack: EAR_BACK,
    earFront: EAR_FRONT, beakUpper: BEAK_UPPER, beakLower: BEAK_LOWER, tail: TAIL,
    tailBack: TAIL_BACK, torsoBase: TORSO_BASE, ...buildArmParts(buildPenguinUpperFlipper, buildPenguinLowerFlipper), legBack: LEG_BACK,
    legFront: LEG_FRONT,
  },
};
