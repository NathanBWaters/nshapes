import { ALIEN_EYEWEAR } from './alienEyewear';
import { computeEyewearFit, EyewearFitMetrics, MOCHI_HIGHLIGHT, MOCHI_INK, MOCHI_STROKE } from '../mannequin';
import { CosmeticItemDef, RigShapeSpec } from '../types';

const INK = MOCHI_INK;
const SW_FINE = MOCHI_STROKE.delicate;

/** Soft subtle cheek shadow tucked beneath eyewear lenses so frames sit physically on the face. */
function lensShadow(cx: number, cy: number, rx: number, ry = 1.15, opacity = 0.16): RigShapeSpec {
  return {
    kind: 'ellipse',
    cx: r2(cx),
    cy: r2(cy),
    rx: r2(rx),
    ry: r2(ry),
    fill: INK,
    opacity,
    skipInSilhouette: true,
  };
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Translucent sweeping anime/storybook lens glint overlay driven by `animatedMode: 'lens_glint'`. */
function buildLensGlintLayer(
  fit: EyewearFitMetrics,
  glintColor: string,
  includeLeft = true
): readonly RigShapeSpec[] {
  const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
  // Tightly centered around each lens center so `lensGlintStyle` horizontal sweep stays inside rims!
  const hw = lw * 0.28;
  const hh = lh * 0.34;
  const makePair = (cx: number, cy: number): readonly RigShapeSpec[] => [
    {
      kind: 'line',
      x1: r2(cx - hw * 0.65),
      y1: r2(cy + hh * 0.72),
      x2: r2(cx + hw * 0.25),
      y2: r2(cy - hh * 0.72),
      stroke: glintColor,
      strokeWidth: 1.85,
      opacity: 0.76,
      skipInSilhouette: true,
    },
    {
      kind: 'line',
      x1: r2(cx - hw * 0.05),
      y1: r2(cy + hh * 0.62),
      x2: r2(cx + hw * 0.62),
      y2: r2(cy - hh * 0.52),
      stroke: glintColor,
      strokeWidth: 0.95,
      opacity: 0.48,
      skipInSilhouette: true,
    },
  ];
  return eyeGroup(fit, [
    ...(includeLeft ? makePair(lc.x, lc.y) : []),
    ...makePair(rc.x, rc.y),
  ]);
}

function eyeGroup(
  fit: EyewearFitMetrics,
  children: readonly RigShapeSpec[],
  yOffset = 1.9
): readonly RigShapeSpec[] {
  const shift = Math.abs(yOffset) > 0.01 ? `translate(0 ${yOffset})` : '';
  const transform = [shift, fit.rotateTransform].filter(Boolean).join(' ') || undefined;
  return [
    {
      kind: 'group',
      transform,
      children,
    },
  ];
}

/**
 * Builds symmetric front-facing LEFT and RIGHT temple ear-arms terminating cleanly
 * at `sockets.eyes.templeX` (left cheek) and `sockets.eyes.rightTempleX` (right cheek).
 */
function symmetricTempleArms(
  fit: EyewearFitMetrics,
  strokeColor: string,
  width = 2.1,
  outlineInk?: string
): readonly RigShapeSpec[] {
  const y0 = fit.templeY;

  // Compact rounded temple tips clamped strictly INSIDE head contour (ZERO overhang into gills/ears even at dance yaw!)
  const lx0 = fit.templeStartX;
  const lx1 = r2(Math.max(fit.templeEndX + 5.2, lx0 - 2.4));
  const lBendX = r2(Math.max(lx1, lx0 - 1.2));
  const dLeft = `M ${lx0} ${y0} L ${lBendX} ${r2(y0 - 0.2)} Q ${lx1} ${r2(y0 - 0.2)} ${lx1} ${r2(y0 + 1.6)}`;

  // Symmetric right arm clamped strictly INSIDE right cheek contour!
  const rx0 = fit.rightTempleStartX;
  const rx1 = r2(Math.min(fit.rightTempleEndX - 5.2, rx0 + 2.4));
  const rBendX = r2(Math.min(rx1, rx0 + 1.2));
  const dRight = `M ${rx0} ${y0} L ${rBendX} ${r2(y0 - 0.2)} Q ${rx1} ${r2(y0 - 0.2)} ${rx1} ${r2(y0 + 1.6)}`;

  const out: RigShapeSpec[] = [];
  if (outlineInk && outlineInk !== strokeColor) {
    out.push(
      { kind: 'path', d: dLeft, fill: 'none', stroke: outlineInk, strokeWidth: r2(width + 1.4) },
      { kind: 'path', d: dLeft, fill: 'none', stroke: strokeColor, strokeWidth: width },
      { kind: 'path', d: dRight, fill: 'none', stroke: outlineInk, strokeWidth: r2(width + 1.4) },
      { kind: 'path', d: dRight, fill: 'none', stroke: strokeColor, strokeWidth: width }
    );
  } else {
    out.push(
      { kind: 'path', d: dLeft, fill: 'none', stroke: strokeColor, strokeWidth: width },
      { kind: 'path', d: dRight, fill: 'none', stroke: strokeColor, strokeWidth: width }
    );
  }
  return out;
}

function wayfarerLensPath(cx: number, cy: number, w: number, h: number): string {
  const hw = w / 2;
  const hh = h / 2;
  const topL = r2(cx - hw);
  const topR = r2(cx + hw);
  const botL = r2(cx - hw * 0.78);
  const botR = r2(cx + hw * 0.78);
  const topY = r2(cy - hh);
  const midY = r2(cy + hh * 0.16);
  const botY = r2(cy + hh);
  return (
    `M ${topL} ${r2(topY + 1.2)} ` +
    `Q ${topL} ${topY} ${r2(topL + 1.5)} ${topY} ` +
    `L ${r2(topR - 1.5)} ${topY} ` +
    `Q ${topR} ${topY} ${topR} ${r2(topY + 1.2)} ` +
    `L ${r2(topR - 0.4)} ${midY} ` +
    `Q ${botR} ${botY} ${r2(cx)} ${botY} ` +
    `Q ${botL} ${botY} ${r2(topL + 0.4)} ${midY} Z`
  );
}

function heartLensPath(cx: number, cy: number, w: number, h: number): string {
  const hw = w * 0.56;
  const hh = h * 0.58;
  return (
    `M ${r2(cx)} ${r2(cy + hh)} ` +
    `C ${r2(cx - hw * 1.18)} ${r2(cy + hh * 0.3)}, ${r2(cx - hw * 1.25)} ${r2(cy - hh * 0.85)}, ${r2(cx - hw * 0.48)} ${r2(cy - hh * 0.92)} ` +
    `C ${r2(cx - hw * 0.14)} ${r2(cy - hh * 0.96)}, ${r2(cx)} ${r2(cy - hh * 0.52)}, ${r2(cx)} ${r2(cy - hh * 0.38)} ` +
    `C ${r2(cx)} ${r2(cy - hh * 0.52)}, ${r2(cx + hw * 0.14)} ${r2(cy - hh * 0.96)}, ${r2(cx + hw * 0.48)} ${r2(cy - hh * 0.92)} ` +
    `C ${r2(cx + hw * 1.25)} ${r2(cy - hh * 0.85)}, ${r2(cx + hw * 1.18)} ${r2(cy + hh * 0.3)}, ${r2(cx)} ${r2(cy + hh)} Z`
  );
}

/* -------------------------------------------------------------------------- */
/* 7 Free Front-Facing Symmetric Vintage Eyewear Items                        */
/* -------------------------------------------------------------------------- */

export const EYEWEAR: readonly CosmeticItemDef[] = [
  /* 1. COOL SHADES --------------------------------------------------------- */
  {
    id: 'cool_shades',
    name: 'Cool Shades',
    slot: 'eyewear',
    tagline: 'Unbothered by bosses, bombs, or afternoon sun.',
    category: 'Classics',
    icon: 'lorc/spectacles',
    free: true,
    physics: 'rigid',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#3B302C', // Warm espresso acetate frame
      secondary: '#2B2422', // Smoked vintage coffee lenses
      accent: MOCHI_HIGHLIGHT, // Cream specular sheen
      stroke: INK,
    },
    swatches: [
      {
        id: 'espresso_wayfarer',
        name: 'Espresso Classic',
        colors: { primary: '#3B302C', secondary: '#2B2422', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'vintage_tortoise',
        name: 'Warm Tortoise',
        colors: { primary: '#9C5E34', secondary: '#453124', accent: '#F2DE98', stroke: INK },
      },
      {
        id: 'terracotta_pop',
        name: 'Terracotta Retro',
        colors: { primary: '#B84E41', secondary: '#322929', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'sage_boardwalk',
        name: 'Boardwalk Sage',
        colors: { primary: '#5F8F85', secondary: '#2A403C', accent: '#F4E5B8', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.65 };
      const fit = computeEyewearFit(raisedEyes, {
        lensWidth: 12.6,
        lensHeight: 7.8,
        bridgeOffsetRatio: -0.22,
        templeOffsetRatio: -0.2,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      const hw = lw / 2;
      const hh = lh / 2;

      return eyeGroup(fit, [
        lensShadow(lc.x, lc.y + hh + 0.8, hw * 0.78),
        lensShadow(rc.x, rc.y + hh + 0.8, hw * 0.78),
        ...symmetricTempleArms(fit, colors.primary, 2.0, ink),
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.3)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.1,
        },
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.3)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.7,
        },
        { kind: 'path', d: wayfarerLensPath(lc.x, lc.y, lw, lh), fill: colors.secondary, stroke: colors.primary, strokeWidth: 2.3 },
        { kind: 'path', d: wayfarerLensPath(rc.x, rc.y, lw, lh), fill: colors.secondary, stroke: colors.primary, strokeWidth: 2.3 },
        { kind: 'path', d: wayfarerLensPath(lc.x, lc.y, lw + 0.6, lh + 0.5), fill: 'none', stroke: ink, strokeWidth: SW_FINE },
        { kind: 'path', d: wayfarerLensPath(rc.x, rc.y, lw + 0.6, lh + 0.5), fill: 'none', stroke: ink, strokeWidth: SW_FINE },
        { kind: 'circle', cx: r2(lc.x - hw + 1.2), cy: r2(lc.y - hh + 1.2), r: 0.7, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: r2(rc.x + hw - 1.2), cy: r2(rc.y - hh + 1.2), r: 0.7, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y - 1.65 + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.65 };
      const fit = computeEyewearFit(raisedEyes, {
        lensWidth: 12.6,
        lensHeight: 7.8,
        bridgeOffsetRatio: -0.22,
        templeOffsetRatio: -0.2,
      });
      return buildLensGlintLayer(fit, colors.accent);
    },
  },

  /* 2. STARBURST SHADES ---------------------------------------------------- */
  {
    id: 'starburst_shades',
    name: 'Starburst Shades',
    slot: 'eyewear',
    tagline: 'Born for the spotlight and cozy encore rounds.',
    category: 'Glam',
    icon: 'lorc/rainbow-star',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#EBC454', // Warm butter-gold star rims
      secondary: '#C96D7C', // Dusty berry tinted star lenses
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'rockstar_gold',
        name: 'Butter Gold',
        colors: { primary: '#EBC454', secondary: '#C96D7C', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'disco_sky',
        name: 'Vintage Sky',
        colors: { primary: '#83B4CE', secondary: '#745E8C', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'solar_apricot',
        name: 'Apricot Glam',
        colors: { primary: '#E28E4C', secondary: '#B04A3E', accent: '#F6E6A4', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 13.4,
        lensHeight: 12.6,
        bridgeOffsetRatio: -0.06,
        templeOffsetRatio: -0.08,
      });
      const ink = colors.stroke ?? INK;
      const outerR = r2(fit.lensWidth * 0.58);
      const innerR = r2(outerR * 0.48);

      return eyeGroup(fit, [
        lensShadow(fit.leftCenter.x, fit.leftCenter.y + outerR * 0.72, outerR * 0.65, 1.1),
        lensShadow(fit.rightCenter.x, fit.rightCenter.y + outerR * 0.72, outerR * 0.65, 1.1),
        ...symmetricTempleArms(fit, colors.primary, 1.9, ink),
        { kind: 'line', x1: fit.bridgeStartX, y1: fit.bridgeY, x2: fit.bridgeEndX, y2: fit.bridgeY, stroke: ink, strokeWidth: 3.0 },
        { kind: 'line', x1: fit.bridgeStartX, y1: fit.bridgeY, x2: fit.bridgeEndX, y2: fit.bridgeY, stroke: colors.primary, strokeWidth: 1.5 },
        {
          kind: 'star',
          cx: fit.leftCenter.x,
          cy: fit.leftCenter.y,
          outer: r2(outerR + 1.1),
          inner: r2(innerR + 0.6),
          tips: 5,
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        {
          kind: 'star',
          cx: fit.rightCenter.x,
          cy: fit.rightCenter.y,
          outer: r2(outerR + 1.1),
          inner: r2(innerR + 0.6),
          tips: 5,
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 1.9,
        },
        {
          kind: 'star',
          cx: fit.leftCenter.x,
          cy: fit.leftCenter.y,
          outer: r2(outerR - 0.7),
          inner: r2(innerR - 0.3),
          tips: 5,
          fill: colors.secondary,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        {
          kind: 'star',
          cx: fit.rightCenter.x,
          cy: fit.rightCenter.y,
          outer: r2(outerR - 0.7),
          inner: r2(innerR - 0.3),
          tips: 5,
          fill: colors.secondary,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        { kind: 'sparkle', cx: r2(fit.leftCenter.x - outerR * 0.24), cy: r2(fit.leftCenter.y - outerR * 0.2), r: 1.8, fill: colors.accent, skipInSilhouette: true },
        { kind: 'sparkle', cx: r2(fit.rightCenter.x - outerR * 0.24), cy: r2(fit.rightCenter.y - outerR * 0.2), r: 1.8, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 13.4,
        lensHeight: 12.6,
        bridgeOffsetRatio: -0.06,
        templeOffsetRatio: -0.08,
      });
      return buildLensGlintLayer(fit, colors.accent);
    },
  },

  /* 3. HEART GLASSES ------------------------------------------------------- */
  {
    id: 'heart_glasses',
    name: 'Heart Glasses',
    slot: 'eyewear',
    tagline: 'Seeing every puzzle board through rosy lenses.',
    category: 'Sweet & Cute',
    icon: 'lorc/shining-heart',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'pet_blush',
    defaultColors: {
      primary: '#C45963', // Vintage dusty rosewood frame
      secondary: '#EEB7BC', // Soft translucent rose tint
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'berry_love',
        name: 'Sweetheart Rose',
        colors: { primary: '#C45963', secondary: '#EEB7BC', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'lavender_crush',
        name: 'Lavender Mist',
        colors: { primary: '#836A9C', secondary: '#DDD4E8', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'honey_peach',
        name: 'Warm Peach',
        colors: { primary: '#D9814C', secondary: '#F5D3BD', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.8,
        lensHeight: 10.2,
        bridgeOffsetRatio: -0.14,
        templeOffsetRatio: -0.18,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;

      return eyeGroup(fit, [
        lensShadow(lc.x, lc.y + lh * 0.56, lw * 0.34, 1.0),
        lensShadow(rc.x, rc.y + lh * 0.56, lw * 0.34, 1.0),
        ...symmetricTempleArms(fit, colors.primary, 1.9, ink),
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.5)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.8,
        },
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.5)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.5,
        },
        { kind: 'path', d: heartLensPath(lc.x, lc.y, lw, lh), fill: colors.secondary, opacity: 0.42, skipInSilhouette: true },
        { kind: 'path', d: heartLensPath(rc.x, rc.y, lw, lh), fill: colors.secondary, opacity: 0.42, skipInSilhouette: true },
        { kind: 'path', d: heartLensPath(lc.x, lc.y, lw, lh), fill: 'none', stroke: ink, strokeWidth: 3.1 },
        { kind: 'path', d: heartLensPath(lc.x, lc.y, lw, lh), fill: 'none', stroke: colors.primary, strokeWidth: 1.7 },
        { kind: 'path', d: heartLensPath(rc.x, rc.y, lw, lh), fill: 'none', stroke: ink, strokeWidth: 3.1 },
        { kind: 'path', d: heartLensPath(rc.x, rc.y, lw, lh), fill: 'none', stroke: colors.primary, strokeWidth: 1.7 },
        { kind: 'circle', cx: r2(lc.x - lw * 0.25), cy: r2(lc.y - lh * 0.18), r: 1.0, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: r2(rc.x - lw * 0.25), cy: r2(rc.y - lh * 0.18), r: 1.0, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.8,
        lensHeight: 10.2,
        bridgeOffsetRatio: -0.14,
        templeOffsetRatio: -0.18,
      });
      return buildLensGlintLayer(fit, colors.accent);
    },
  },

  /* 4. PIXEL DEAL-WITH-IT SHADES ------------------------------------------- */
  {
    id: 'pixel_shades',
    name: 'Pixel Shades',
    slot: 'eyewear',
    tagline: '8-bit attitude. Deal with it.',
    category: 'Meme & Retro',
    icon: 'lorc/spectacle-lenses',
    free: true,
    physics: 'rigid',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#231A16', // Warm espresso 8-bit pixels
      secondary: '#453935',
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'classic_8bit',
        name: 'Deal With It',
        colors: { primary: '#231A16', secondary: '#453935', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'arcade_gold',
        name: 'Vintage Gold',
        colors: { primary: '#B88433', secondary: '#3B302C', accent: '#F7E7A9', stroke: INK },
      },
      {
        id: 'arcade_sage',
        name: 'Retro Sage',
        colors: { primary: '#3B665F', secondary: '#223C38', accent: '#CBE5DF', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.8,
        lensHeight: 7.8,
        bridgeOffsetRatio: -0.35,
        templeOffsetRatio: -0.35,
      });
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      const p = r2(Math.max(1.5, Math.min(2.2, lw / 5.4)));
      const topY = r2(fit.centerY - lh * 0.45);
      const leftTempleLen = r2(Math.max(1.8, fit.templeStartX - fit.templeEndX));
      const rightTempleLen = r2(Math.max(1.8, fit.rightTempleEndX - fit.rightTempleStartX));

      const makePixelLens = (cx: number): readonly RigShapeSpec[] => {
        const lx = r2(cx - p * 2.5);
        return [
          { kind: 'rect', x: lx, y: r2(topY + p), width: r2(p * 5), height: p, fill: colors.primary },
          { kind: 'rect', x: r2(lx + p * 0.5), y: r2(topY + p * 2), width: r2(p * 4), height: p, fill: colors.primary },
          { kind: 'rect', x: r2(lx + p), y: r2(topY + p * 3), width: r2(p * 3), height: p, fill: colors.primary },
          { kind: 'rect', x: r2(lx + p * 0.8), y: r2(topY + p * 1.15), width: r2(p * 0.9), height: r2(p * 0.85), fill: colors.accent, skipInSilhouette: true },
          { kind: 'rect', x: r2(lx + p * 1.7), y: r2(topY + p * 2.05), width: r2(p * 0.9), height: r2(p * 0.85), fill: colors.accent, skipInSilhouette: true },
        ];
      };

      return eyeGroup(fit, [
        // Symmetric left & right stepped 8-bit temple bars!
        { kind: 'rect', x: fit.templeEndX, y: topY, width: r2(leftTempleLen + 0.6), height: p, fill: colors.primary },
        { kind: 'rect', x: fit.templeEndX, y: r2(topY + p), width: p, height: r2(p * 1.0), fill: colors.primary },
        { kind: 'rect', x: r2(fit.rightTempleStartX - 0.6), y: topY, width: r2(rightTempleLen + 0.6), height: p, fill: colors.primary },
        { kind: 'rect', x: r2(fit.rightTempleEndX - p), y: r2(topY + p), width: p, height: r2(p * 1.0), fill: colors.primary },
        // Continuous horizontal 8-bit brow bar
        { kind: 'rect', x: r2(fit.frameLeftX - 0.6), y: topY, width: r2(fit.frameWidth + 1.2), height: r2(p * 1.1), fill: colors.primary },
        ...makePixelLens(lc.x),
        ...makePixelLens(rc.x),
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.8,
        lensHeight: 7.8,
        bridgeOffsetRatio: -0.35,
        templeOffsetRatio: -0.35,
      });
      return buildLensGlintLayer(fit, colors.accent);
    },
  },

  /* 5. ROUND SCHOLAR GLASSES ----------------------------------------------- */
  {
    id: 'scholar_glasses',
    name: 'Scholar Glasses',
    slot: 'eyewear',
    tagline: 'Spots 5-attribute matches over a warm cup of tea.',
    category: 'Classics',
    icon: 'lorc/open-book',
    free: true,
    physics: 'rigid',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#B58038', // Antique warm brass wire
      secondary: '#DFEEF2', // Soft pale glass tint
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'antique_brass',
        name: 'Antique Brass',
        colors: { primary: '#B58038', secondary: '#DFEEF2', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'professor_ink',
        name: 'Espresso Wire',
        colors: { primary: '#493D38', secondary: '#ECF2EB', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'rose_wire',
        name: 'Rose Copper',
        colors: { primary: '#C97B76', secondary: '#F7ECEA', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.6,
        lensHeight: 11.8,
        bridgeOffsetRatio: -0.05,
        templeOffsetRatio: -0.05,
      });
      const ink = colors.stroke ?? INK;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.5);
      const { leftCenter: lc, rightCenter: rc } = fit;

      return eyeGroup(fit, [
        lensShadow(lc.x, lc.y + rad + 0.7, rad * 0.68, 0.95, 0.14),
        lensShadow(rc.x, rc.y + rad + 0.7, rad * 0.68, 0.95, 0.14),
        ...symmetricTempleArms(fit, colors.primary, 1.5, ink),
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 2.2)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.5,
        },
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 2.2)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.3,
        },
        { kind: 'circle', cx: lc.x, cy: lc.y, r: rad, fill: colors.secondary, opacity: 0.24, skipInSilhouette: true },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: colors.secondary, opacity: 0.24, skipInSilhouette: true },
        { kind: 'circle', cx: lc.x, cy: lc.y, r: rad, fill: 'none', stroke: ink, strokeWidth: 2.8 },
        { kind: 'circle', cx: lc.x, cy: lc.y, r: rad, fill: 'none', stroke: colors.primary, strokeWidth: 1.5 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: ink, strokeWidth: 2.8 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: colors.primary, strokeWidth: 1.5 },
        {
          kind: 'path',
          d: `M ${r2(lc.x - rad * 0.54)} ${r2(lc.y - rad * 0.2)} A ${r2(rad * 0.62)} ${r2(rad * 0.62)} 0 0 1 ${r2(lc.x - rad * 0.1)} ${r2(lc.y - rad * 0.58)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.3,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: `M ${r2(rc.x - rad * 0.54)} ${r2(rc.y - rad * 0.2)} A ${r2(rad * 0.62)} ${r2(rad * 0.62)} 0 0 1 ${r2(rc.x - rad * 0.1)} ${r2(rc.y - rad * 0.58)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.3,
          opacity: 0.85,
          skipInSilhouette: true,
        },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.6,
        lensHeight: 11.8,
        bridgeOffsetRatio: -0.05,
        templeOffsetRatio: -0.05,
      });
      return buildLensGlintLayer(fit, colors.accent);
    },
  },

  /* 6. CYBER VISOR --------------------------------------------------------- */
  {
    id: 'cyber_visor',
    name: 'Cyber Visor',
    slot: 'eyewear',
    tagline: 'Retro-futuristic tactical scanner locked on.',
    category: 'Sci-Fi',
    icon: 'lorc/third-eye',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#5FA6B5', // Retro cassette-futurism muted teal shield
      secondary: '#3D3B42', // Warm titanium housing
      accent: '#D2EEF2', // Soft glowing scanline
      stroke: INK,
    },
    swatches: [
      {
        id: 'retro_cyan',
        name: 'Cassette Teal',
        colors: { primary: '#5FA6B5', secondary: '#3D3B42', accent: '#D2EEF2', stroke: INK },
      },
      {
        id: 'synth_rose',
        name: 'Sunset Rose',
        colors: { primary: '#CE778C', secondary: '#40344A', accent: '#F7D7DF', stroke: INK },
      },
      {
        id: 'visor_amber',
        name: 'Apollo Amber',
        colors: { primary: '#DC9A42', secondary: '#3D3633', accent: '#F7E7B5', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.8,
        lensHeight: 9.2,
        bridgeOffsetRatio: 0,
        templeOffsetRatio: -0.05,
      });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 1.2);
      const xR = r2(fit.frameRightX + 1.2);
      const yTop = r2(fit.centerY - fit.lensHeight * 0.56);
      const yBot = r2(fit.centerY + fit.lensHeight * 0.52);
      const noseX = fit.centerX;
      const noseNotchY = r2(yBot - 2.3);

      const shieldPath =
        `M ${xL} ${r2(yTop + 1.2)} ` +
        `Q ${noseX} ${r2(yTop - 1.4)} ${xR} ${r2(yTop + 1.2)} ` +
        `L ${r2(xR + 0.5)} ${r2(yBot - 1.5)} ` +
        `L ${r2(xR - 1.6)} ${yBot} ` +
        `L ${r2(noseX + 2.6)} ${yBot} ` +
        `L ${noseX} ${noseNotchY} ` +
        `L ${r2(noseX - 2.6)} ${yBot} ` +
        `L ${r2(xL + 1.6)} ${yBot} ` +
        `L ${r2(xL - 0.5)} ${r2(yBot - 1.5)} Z`;

      return eyeGroup(fit, [
        lensShadow(noseX, yBot + 0.9, (xR - xL) * 0.36, 1.15, 0.16),
        // Symmetric left & right sci-fi temple straps + receiver pods
        { kind: 'path', d: `M ${xL} ${fit.centerY} L ${fit.templeEndX} ${fit.centerY}`, fill: 'none', stroke: ink, strokeWidth: 4.2 },
        { kind: 'path', d: `M ${xL} ${fit.centerY} L ${fit.templeEndX} ${fit.centerY}`, fill: 'none', stroke: colors.secondary, strokeWidth: 2.2 },
        { kind: 'path', d: `M ${xR} ${fit.centerY} L ${fit.rightTempleEndX} ${fit.centerY}`, fill: 'none', stroke: ink, strokeWidth: 4.2 },
        { kind: 'path', d: `M ${xR} ${fit.centerY} L ${fit.rightTempleEndX} ${fit.centerY}`, fill: 'none', stroke: colors.secondary, strokeWidth: 2.2 },
        { kind: 'circle', cx: fit.templeEndX, cy: fit.centerY, r: 2.1, fill: colors.secondary, stroke: ink, strokeWidth: 1.6 },
        { kind: 'circle', cx: fit.rightTempleEndX, cy: fit.centerY, r: 2.1, fill: colors.secondary, stroke: ink, strokeWidth: 1.6 },
        // Translucent retro-futuristic visor shield
        { kind: 'path', d: shieldPath, fill: colors.primary, opacity: 0.74, stroke: ink, strokeWidth: 2.2 },
        {
          kind: 'line',
          x1: r2(xL + 2.2),
          y1: r2(fit.centerY - 0.3),
          x2: r2(xR - 2.2),
          y2: r2(fit.centerY - 0.3),
          stroke: colors.accent,
          strokeWidth: 1.45,
          opacity: 0.9,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: `M ${r2(xL + 3.0)} ${r2(yTop + 1.7)} Q ${r2(noseX - 2)} ${r2(yTop + 0.6)} ${r2(noseX + 4)} ${r2(yTop + 1.3)}`,
          fill: 'none',
          stroke: MOCHI_HIGHLIGHT,
          strokeWidth: 1.3,
          opacity: 0.75,
          skipInSilhouette: true,
        },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.8,
        lensHeight: 9.2,
        bridgeOffsetRatio: 0,
        templeOffsetRatio: -0.05,
      });
      return buildLensGlintLayer(fit, colors.accent);
    },
  },

  /* 7. MONOCLE ------------------------------------------------------------- */
  {
    id: 'monocle',
    name: 'Monocle',
    slot: 'eyewear',
    tagline: 'Indubitably a valid match, my good critter.',
    category: 'Dapper',
    icon: 'lorc/magnifying-glass',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#E0B54C', // Antique Victorian gold
      secondary: '#DFEEF2', // Soft glass lens
      accent: MOCHI_HIGHLIGHT,
      stroke: INK,
    },
    swatches: [
      {
        id: 'victorian_gold',
        name: 'Victorian Gold',
        colors: { primary: '#E0B54C', secondary: '#DFEEF2', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'sterling_pewter',
        name: 'Sterling Pewter',
        colors: { primary: '#BCC4CC', secondary: '#F2F5F7', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'sage_aristocrat',
        name: 'Emerald Lens',
        colors: { primary: '#D8A242', secondary: '#A9D6C3', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.6,
        lensHeight: 12.6,
      });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.54);
      const claspX = r2(rc.x + rad * 0.92);
      const claspY = r2(rc.y + rad * 0.25);

      return eyeGroup(fit, [
        lensShadow(rc.x, rc.y + rad + 0.7, rad * 0.66, 0.95, 0.14),
        {
          kind: 'path',
          d: `M ${claspX} ${claspY} C ${r2(claspX + 3.0)} ${r2(claspY + 5.2)}, ${r2(claspX + 1.0)} ${r2(claspY + 10.2)}, ${r2(claspX - 3.2)} ${r2(claspY + 13.4)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.2,
          dashArray: '1.5 2.0',
        },
        {
          kind: 'path',
          d: `M ${claspX} ${claspY} C ${r2(claspX + 3.0)} ${r2(claspY + 5.2)}, ${r2(claspX + 1.0)} ${r2(claspY + 10.2)}, ${r2(claspX - 3.2)} ${r2(claspY + 13.4)}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.2,
          dashArray: '1.5 2.0',
        },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: colors.secondary, opacity: 0.24, skipInSilhouette: true },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: ink, strokeWidth: 3.1 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: colors.primary, strokeWidth: 1.7 },
        { kind: 'circle', cx: claspX, cy: claspY, r: 1.5, fill: colors.primary, stroke: ink, strokeWidth: 1.3 },
        {
          kind: 'path',
          d: `M ${r2(rc.x - rad * 0.54)} ${r2(rc.y - rad * 0.22)} A ${r2(rad * 0.6)} ${r2(rad * 0.6)} 0 0 1 ${r2(rc.x - rad * 0.08)} ${r2(rc.y - rad * 0.6)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.4,
          opacity: 0.85,
          skipInSilhouette: true,
        },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.6,
        lensHeight: 12.6,
      });
      return buildLensGlintLayer(fit, colors.accent, false);
    },
  },

  /* 8. SUNBEAM SHADES (1-4 Sunny Gecko Inspired Eyewear) ------------------- */
  {
    id: 'sunbeam_shades',
    name: 'Sunbeam Shades',
    slot: 'eyewear',
    tagline: 'Flared golden sun-ray frames borrowed from Sunny Gecko.',
    category: 'Critter Inspired',
    icon: 'lorc/sun',
    free: true,
    physics: 'rigid',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#E4A63A', // Warm sunlit marigold-gold flared frame
      secondary: '#B85C3A', // Toasted amber-sunset tinted lenses
      accent: MOCHI_HIGHLIGHT, // Crisp cream glint sheen
      stroke: INK,
    },
    swatches: [
      {
        id: 'sunny_amber',
        name: 'Sunny Amber',
        colors: { primary: '#E4A63A', secondary: '#B85C3A', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
      {
        id: 'gecko_lime',
        name: 'Gecko Sage',
        colors: { primary: '#78A358', secondary: '#36543A', accent: '#F7E7A6', stroke: INK },
      },
      {
        id: 'sunset_coral',
        name: 'Sunset Coral',
        colors: { primary: '#CA6452', secondary: '#4C2B32', accent: '#F8E3B4', stroke: INK },
      },
      {
        id: 'sky_mirage',
        name: 'Desert Sky',
        colors: { primary: '#6398B6', secondary: '#2E465C', accent: MOCHI_HIGHLIGHT, stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.3 };
      const fit = computeEyewearFit(raisedEyes, {
        lensWidth: 12.8,
        lensHeight: 8.6,
        bridgeOffsetRatio: -0.18,
        templeOffsetRatio: -0.22,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      const hw = lw / 2;
      const hh = lh / 2;
      const wingLens = (cx: number, cy: number, side: -1 | 1): string => {
        const innerX = r2(cx - side * hw * 0.88);
        const outerX = r2(cx + side * (hw * 1.18));
        const topY = r2(cy - hh * 0.96);
        const outerTopY = r2(cy - hh * 1.24);
        const botY = r2(cy + hh * 0.96);
        return `M ${innerX} ${r2(topY + 1.0)} Q ${r2(cx)} ${r2(topY - 0.6)} ${outerX} ${outerTopY} Q ${r2(cx + side * hw * 1.02)} ${r2(cy + hh * 0.68)} ${r2(cx)} ${botY} Q ${r2(cx - side * hw * 0.86)} ${r2(cy + hh * 0.82)} ${innerX} ${r2(topY + 1.0)} Z`;
      };

      return eyeGroup(fit, [
        lensShadow(lc.x, lc.y + hh + 0.8, hw * 0.78),
        lensShadow(rc.x, rc.y + hh + 0.8, hw * 0.78),
        ...symmetricTempleArms(fit, colors.primary, 2.0, ink),
        // Little sunburst brow-ray crests flaring off outer corners!
        {
          kind: 'path',
          d: `M ${r2(lc.x - hw * 1.05)} ${r2(lc.y - hh * 1.05)} L ${r2(lc.x - hw * 1.42)} ${r2(lc.y - hh * 1.42)} M ${r2(rc.x + hw * 1.05)} ${r2(rc.y - hh * 1.05)} L ${r2(rc.x + hw * 1.42)} ${r2(rc.y - hh * 1.42)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.1,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: `M ${r2(lc.x - hw * 1.05)} ${r2(lc.y - hh * 1.05)} L ${r2(lc.x - hw * 1.42)} ${r2(lc.y - hh * 1.42)} M ${r2(rc.x + hw * 1.05)} ${r2(rc.y - hh * 1.05)} L ${r2(rc.x + hw * 1.42)} ${r2(rc.y - hh * 1.42)}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.5,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.6)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.1,
        },
        {
          kind: 'path',
          d: `M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.6)} ${fit.bridgeEndX} ${fit.bridgeY}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.7,
        },
        { kind: 'path', d: wingLens(lc.x, lc.y, -1), fill: colors.secondary, opacity: 0.9, stroke: colors.primary, strokeWidth: 2.4 },
        { kind: 'path', d: wingLens(rc.x, rc.y, 1), fill: colors.secondary, opacity: 0.9, stroke: colors.primary, strokeWidth: 2.4 },
        { kind: 'path', d: wingLens(lc.x, lc.y, -1), fill: 'none', stroke: ink, strokeWidth: SW_FINE },
        { kind: 'path', d: wingLens(rc.x, rc.y, 1), fill: 'none', stroke: ink, strokeWidth: SW_FINE },
        { kind: 'circle', cx: r2(lc.x - hw * 0.72), cy: r2(lc.y - hh * 0.65), r: 0.85, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: r2(rc.x + hw * 0.72), cy: r2(rc.y - hh * 0.65), r: 0.85, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y - 1.3 + 0.8) }),
    renderAnimated: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.3 };
      const fit = computeEyewearFit(raisedEyes, {
        lensWidth: 12.8,
        lensHeight: 8.6,
        bridgeOffsetRatio: -0.18,
        templeOffsetRatio: -0.22,
      });
      return buildLensGlintLayer(fit, colors.accent);
    },
  },

  /* 9. GECKO GOGGLES (1-4 Sunny Gecko Inspired Explorer Goggles) ----------- */
  {
    id: 'gecko_goggles',
    name: 'Gecko Goggles',
    slot: 'eyewear',
    tagline: 'Big round sunlit brass goggles built for spotting sneaky flips.',
    category: 'Critter Inspired',
    icon: 'lorc/spectacle-lenses',
    free: true,
    physics: 'rigid',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#C78E45', // Warm sunlit brass goggle rims
      secondary: '#9AD2A2', // Clear translucent gecko-meadow tint (eyes shine right through!)
      accent: '#7D5134', // Stitched leather strap & rivets
      stroke: INK,
    },
    swatches: [
      {
        id: 'brass_meadow',
        name: 'Brass Meadow',
        colors: { primary: '#C78E45', secondary: '#9AD2A2', accent: '#7D5134', stroke: INK },
      },
      {
        id: 'copper_canyon',
        name: 'Copper Sun',
        colors: { primary: '#BA6748', secondary: '#F2CC82', accent: '#5A3B2E', stroke: INK },
      },
      {
        id: 'sage_scout',
        name: 'Sage Scout',
        colors: { primary: '#5E8E7C', secondary: '#B6DFEA', accent: '#3F5D52', stroke: INK },
      },
      {
        id: 'berry_pilot',
        name: 'Berry Pilot',
        colors: { primary: '#A85D70', secondary: '#F4C6CE', accent: '#6B3B48', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.2,
        lensHeight: 12.2,
        bridgeOffsetRatio: 0,
        templeOffsetRatio: 0,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc } = fit;
      const rad = r2(fit.lensWidth * 0.5);

      return eyeGroup(fit, [
        lensShadow(lc.x, lc.y + rad + 0.6, rad * 0.76),
        lensShadow(rc.x, rc.y + rad + 0.6, rad * 0.76),
        // Chunky leather side straps clamped neatly inside cheeks
        ...symmetricTempleArms(fit, colors.accent, 2.7, ink),
        // Thick riveted bridge strap
        {
          kind: 'rect',
          x: r2(fit.bridgeStartX - 0.5),
          y: r2(fit.bridgeY - 1.6),
          width: r2(Math.max(2.6, fit.bridgeEndX - fit.bridgeStartX + 1.0)),
          height: 3.2,
          rx: 1.2,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.3,
        },
        // Outer dark ink brass housings + translucent sunlit lenses (eyes stay 100% visible!)
        { kind: 'circle', cx: lc.x, cy: lc.y, r: r2(rad + 1.15), fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: r2(rad + 1.15), fill: colors.primary, stroke: ink, strokeWidth: 1.8 },
        { kind: 'circle', cx: lc.x, cy: lc.y, r: r2(rad - 0.75), fill: colors.secondary, opacity: 0.36, stroke: ink, strokeWidth: 1.25 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: r2(rad - 0.75), fill: colors.secondary, opacity: 0.36, stroke: ink, strokeWidth: 1.25 },
        // Crisp brass corner rivets & curved glass shine arcs
        { kind: 'circle', cx: r2(lc.x - rad - 0.1), cy: r2(lc.y), r: 0.9, fill: MOCHI_HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
        { kind: 'circle', cx: r2(rc.x + rad + 0.1), cy: r2(rc.y), r: 0.9, fill: MOCHI_HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
        {
          kind: 'path',
          d: `M ${r2(lc.x - rad * 0.52)} ${r2(lc.y - rad * 0.24)} A ${r2(rad * 0.58)} ${r2(rad * 0.58)} 0 0 1 ${r2(lc.x - rad * 0.06)} ${r2(lc.y - rad * 0.56)}`,
          fill: 'none',
          stroke: MOCHI_HIGHLIGHT,
          strokeWidth: 1.45,
          opacity: 0.82,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: `M ${r2(rc.x - rad * 0.52)} ${r2(rc.y - rad * 0.24)} A ${r2(rad * 0.58)} ${r2(rad * 0.58)} 0 0 1 ${r2(rc.x - rad * 0.06)} ${r2(rc.y - rad * 0.56)}`,
          fill: 'none',
          stroke: MOCHI_HIGHLIGHT,
          strokeWidth: 1.45,
          opacity: 0.82,
          skipInSilhouette: true,
        },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.2,
        lensHeight: 12.2,
      });
      return buildLensGlintLayer(fit, MOCHI_HIGHLIGHT);
    },
  },
  ...ALIEN_EYEWEAR,
];

export const EYEWEAR_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  EYEWEAR.map((item) => [item.id, item])
);
