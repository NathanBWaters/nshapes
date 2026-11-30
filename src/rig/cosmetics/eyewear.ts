import { COLORS } from '@/utils/colors';
import { computeEyewearFit, EyewearFitMetrics } from '../mannequin';
import { CosmeticItemDef, RigShapeSpec } from '../types';

const INK = COLORS.slateCharcoal;

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Wraps eyewear shapes in the optional eye-line roll transform. */
function eyeGroup(fit: EyewearFitMetrics, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  return [
    {
      kind: 'group',
      transform: fit.rotateTransform || undefined,
      children,
    },
  ];
}

/** Builds a clean 3/4 left temple arm terminating accurately at `sockets.eyes.templeX`. */
function templeArmSpec(
  fit: EyewearFitMetrics,
  strokeColor: string,
  width = 2.2,
  outlineInk?: string
): readonly RigShapeSpec[] {
  const x0 = fit.templeStartX;
  const x1 = fit.templeEndX;
  const y0 = fit.templeY;
  const bendX = r2(Math.min(x0 - 1, x1 + 1.3));
  const dropY = fit.templeEarDropY;
  const d = `M ${x0} ${y0} L ${bendX} ${r2(y0 - 0.3)} Q ${x1} ${r2(y0 - 0.3)} ${r2(x1 - 0.3)} ${dropY}`;
  if (outlineInk && outlineInk !== strokeColor) {
    return [
      { kind: 'path', d, fill: 'none', stroke: outlineInk, strokeWidth: r2(width + 1.4) },
      { kind: 'path', d, fill: 'none', stroke: strokeColor, strokeWidth: width },
    ];
  }
  return [{ kind: 'path', d, fill: 'none', stroke: strokeColor, strokeWidth: width }];
}

/** Builds a crisp Wayfarer/trapezoid sunglass lens centered at (cx, cy). */
function wayfarerLensPath(cx: number, cy: number, w: number, h: number): string {
  const hw = w / 2;
  const hh = h / 2;
  const topL = r2(cx - hw);
  const topR = r2(cx + hw);
  const botL = r2(cx - hw * 0.78);
  const botR = r2(cx + hw * 0.78);
  const topY = r2(cy - hh);
  const midY = r2(cy + hh * 0.15);
  const botY = r2(cy + hh);
  return (
    `M ${topL} ${r2(topY + 1.1)} ` +
    `Q ${topL} ${topY} ${r2(topL + 1.4)} ${topY} ` +
    `L ${r2(topR - 1.4)} ${topY} ` +
    `Q ${topR} ${topY} ${topR} ${r2(topY + 1.1)} ` +
    `L ${r2(topR - 0.4)} ${midY} ` +
    `Q ${botR} ${botY} ${r2(cx)} ${botY} ` +
    `Q ${botL} ${botY} ${r2(topL + 0.4)} ${midY} Z`
  );
}

/** Builds a plump symmetric heart lens centered at (cx, cy). */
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
/* 7 Free 9-Slice Parametric Eyewear Items                                    */
/* -------------------------------------------------------------------------- */

export const EYEWEAR: readonly CosmeticItemDef[] = [
  /* 1. COOL SHADES --------------------------------------------------------- */
  {
    id: 'cool_shades',
    name: 'Cool Shades',
    slot: 'eyewear',
    tagline: 'Unbothered by bosses, bombs, or glare.',
    category: 'Classics',
    icon: 'lorc/spectacles',
    free: true,
    physics: 'rigid',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#1E293B', // Deep onyx frame
      secondary: '#0F172A', // Smoked dark lenses
      accent: '#FFFDF5', // Specular sheen & hinge studs
      stroke: INK,
    },
    swatches: [
      {
        id: 'midnight_onyx',
        name: 'Midnight Onyx',
        colors: { primary: '#1E293B', secondary: '#0F172A', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'sunset_amber',
        name: 'Sunset Tortoise',
        colors: { primary: '#B45309', secondary: '#451A03', accent: '#FFDE00', stroke: INK },
      },
      {
        id: 'crimson_pop',
        name: 'Hollywood Red',
        colors: { primary: '#DC2626', secondary: '#1E293B', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'beach_teal',
        name: 'Boardwalk Teal',
        colors: { primary: '#16AA98', secondary: '#134E4A', accent: '#FFDE00', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 10.6,
        lensHeight: 7.4,
        bridgeOffsetRatio: -0.24,
        templeOffsetRatio: -0.22,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      const hw = lw / 2;
      const hh = lh / 2;

      return eyeGroup(fit, [
        // Left 3/4 temple arm ending cleanly at sockets.eyes.templeX
        ...templeArmSpec(fit, colors.primary, 2.1, ink),
        // Dynamic nose bridge arch spanning eyeSpan cleanly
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
        // Left & Right Wayfarer frames + dark smoked lenses
        {
          kind: 'path',
          d: wayfarerLensPath(lc.x, lc.y, lw, lh),
          fill: colors.secondary,
          stroke: colors.primary,
          strokeWidth: 2.3,
        },
        {
          kind: 'path',
          d: wayfarerLensPath(rc.x, rc.y, lw, lh),
          fill: colors.secondary,
          stroke: colors.primary,
          strokeWidth: 2.3,
        },
        // Crisp outer ink contour around rims for storybook pop
        {
          kind: 'path',
          d: wayfarerLensPath(lc.x, lc.y, lw + 0.6, lh + 0.5),
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.1,
        },
        {
          kind: 'path',
          d: wayfarerLensPath(rc.x, rc.y, lw + 0.6, lh + 0.5),
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.1,
        },
        // Classic diagonal comic specular reflections on both lenses
        {
          kind: 'line',
          x1: r2(lc.x - hw * 0.45),
          y1: r2(lc.y + hh * 0.35),
          x2: r2(lc.x + hw * 0.05),
          y2: r2(lc.y - hh * 0.48),
          stroke: colors.accent,
          strokeWidth: 1.6,
          opacity: 0.78,
          skipInSilhouette: true,
        },
        {
          kind: 'line',
          x1: r2(lc.x + hw * 0.1),
          y1: r2(lc.y + hh * 0.35),
          x2: r2(lc.x + hw * 0.42),
          y2: r2(lc.y - hh * 0.2),
          stroke: colors.accent,
          strokeWidth: 1.0,
          opacity: 0.55,
          skipInSilhouette: true,
        },
        {
          kind: 'line',
          x1: r2(rc.x - hw * 0.45),
          y1: r2(rc.y + hh * 0.35),
          x2: r2(rc.x + hw * 0.05),
          y2: r2(rc.y - hh * 0.48),
          stroke: colors.accent,
          strokeWidth: 1.6,
          opacity: 0.78,
          skipInSilhouette: true,
        },
        {
          kind: 'line',
          x1: r2(rc.x + hw * 0.1),
          y1: r2(rc.y + hh * 0.35),
          x2: r2(rc.x + hw * 0.42),
          y2: r2(rc.y - hh * 0.2),
          stroke: colors.accent,
          strokeWidth: 1.0,
          opacity: 0.55,
          skipInSilhouette: true,
        },
        // Tiny chrome Wayfarer corner studs
        { kind: 'circle', cx: r2(lc.x - hw + 1.1), cy: r2(lc.y - hh + 1.2), r: 0.7, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: r2(rc.x + hw - 1.1), cy: r2(rc.y - hh + 1.2), r: 0.7, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
  },

  /* 2. STARBURST SHADES ---------------------------------------------------- */
  {
    id: 'starburst_shades',
    name: 'Starburst Shades',
    slot: 'eyewear',
    tagline: 'Born for the spotlight and encore rounds.',
    category: 'Glam',
    icon: 'lorc/rainbow-star',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: COLORS.actionYellow, // Bold golden star frames
      secondary: '#EC4899', // Glam magenta tinted lenses
      accent: '#FFFDF5', // Sparkle shine
      stroke: INK,
    },
    swatches: [
      {
        id: 'rockstar_gold',
        name: 'Rockstar Gold',
        colors: { primary: COLORS.actionYellow, secondary: '#EC4899', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'disco_cyan',
        name: 'Disco Prism',
        colors: { primary: '#38BDF8', secondary: '#7C3AED', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'solar_tangerine',
        name: 'Solar Flare',
        colors: { primary: '#FF9538', secondary: '#DC2626', accent: '#FEF08A', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 11.2,
        lensHeight: 10.6,
        bridgeOffsetRatio: -0.06,
        templeOffsetRatio: -0.08,
      });
      const ink = colors.stroke ?? INK;
      const outerR = r2(fit.lensWidth * 0.58);
      const innerR = r2(outerR * 0.48);

      return eyeGroup(fit, [
        ...templeArmSpec(fit, colors.primary, 1.9, ink),
        // Metallic star bridge
        {
          kind: 'line',
          x1: fit.bridgeStartX,
          y1: fit.bridgeY,
          x2: fit.bridgeEndX,
          y2: fit.bridgeY,
          stroke: ink,
          strokeWidth: 3.0,
        },
        {
          kind: 'line',
          x1: fit.bridgeStartX,
          y1: fit.bridgeY,
          x2: fit.bridgeEndX,
          y2: fit.bridgeY,
          stroke: colors.primary,
          strokeWidth: 1.5,
        },
        // Outer inked star frames
        {
          kind: 'star',
          cx: fit.leftCenter.x,
          cy: fit.leftCenter.y,
          outer: r2(outerR + 1.1),
          inner: r2(innerR + 0.6),
          tips: 5,
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 1.8,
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
          strokeWidth: 1.8,
        },
        // Glam tinted inner star lenses
        {
          kind: 'star',
          cx: fit.leftCenter.x,
          cy: fit.leftCenter.y,
          outer: r2(outerR - 0.7),
          inner: r2(innerR - 0.3),
          tips: 5,
          fill: colors.secondary,
          opacity: 0.88,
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
          opacity: 0.88,
          skipInSilhouette: true,
        },
        // Twinkling glints
        {
          kind: 'sparkle',
          cx: r2(fit.leftCenter.x - outerR * 0.25),
          cy: r2(fit.leftCenter.y - outerR * 0.2),
          r: 1.8,
          fill: colors.accent,
          skipInSilhouette: true,
        },
        {
          kind: 'sparkle',
          cx: r2(fit.rightCenter.x - outerR * 0.25),
          cy: r2(fit.rightCenter.y - outerR * 0.2),
          r: 1.8,
          fill: colors.accent,
          skipInSilhouette: true,
        },
      ]);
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
      primary: '#F43F5E', // Rosy crimson frame
      secondary: '#FDA4AF', // Translucent rose tint (eyes stay visible!)
      accent: '#FFFDF5', // Gloss highlight
      stroke: INK,
    },
    swatches: [
      {
        id: 'berry_love',
        name: 'Sweetheart Rose',
        colors: { primary: '#F43F5E', secondary: '#FDA4AF', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'lavender_crush',
        name: 'Lavender Dream',
        colors: { primary: '#9333EA', secondary: '#DDD6FE', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'honey_peach',
        name: 'Peachy Keen',
        colors: { primary: '#FF9538', secondary: '#FED7AA', accent: '#FFFDF5', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 10.6,
        lensHeight: 8.6,
        bridgeOffsetRatio: -0.14,
        templeOffsetRatio: -0.18,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;

      return eyeGroup(fit, [
        ...templeArmSpec(fit, colors.primary, 1.9, ink),
        // Curved wire bridge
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
        // Semi-translucent heart tint fills (so facial expressions shine right through!)
        {
          kind: 'path',
          d: heartLensPath(lc.x, lc.y, lw, lh),
          fill: colors.secondary,
          opacity: 0.44,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: heartLensPath(rc.x, rc.y, lw, lh),
          fill: colors.secondary,
          opacity: 0.44,
          skipInSilhouette: true,
        },
        // Crisp bold inked heart frames
        {
          kind: 'path',
          d: heartLensPath(lc.x, lc.y, lw, lh),
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.1,
        },
        {
          kind: 'path',
          d: heartLensPath(lc.x, lc.y, lw, lh),
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.7,
        },
        {
          kind: 'path',
          d: heartLensPath(rc.x, rc.y, lw, lh),
          fill: 'none',
          stroke: ink,
          strokeWidth: 3.1,
        },
        {
          kind: 'path',
          d: heartLensPath(rc.x, rc.y, lw, lh),
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.7,
        },
        // Cute top-left glossy highlights on each heart lobe
        { kind: 'circle', cx: r2(lc.x - lw * 0.25), cy: r2(lc.y - lh * 0.18), r: 1.0, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: r2(rc.x - lw * 0.25), cy: r2(rc.y - lh * 0.18), r: 1.0, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
      ]);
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
      primary: '#121212', // Crisp 8-bit onyx pixels
      secondary: '#383838', // Inner dark shade
      accent: '#FFFFFF', // Pure white 2-step meme glints
      stroke: '#121212',
    },
    swatches: [
      {
        id: 'classic_8bit',
        name: 'Deal With It',
        colors: { primary: '#121212', secondary: '#383838', accent: '#FFFFFF', stroke: '#121212' },
      },
      {
        id: 'arcade_gold',
        name: 'Golden High-Score',
        colors: { primary: '#D97706', secondary: '#1E293B', accent: '#FEF08A', stroke: INK },
      },
      {
        id: 'matrix_teal',
        name: 'Arcade Teal',
        colors: { primary: '#0F766E', secondary: '#042F2E', accent: '#5EEAD4', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 10.6,
        lensHeight: 6.4,
        bridgeOffsetRatio: -0.35,
        templeOffsetRatio: -0.35,
      });
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      const p = r2(Math.max(1.4, Math.min(2.1, lw / 5.4))); // Single crisp pixel unit
      const topY = r2(fit.centerY - lh * 0.45);
      const templeLen = r2(Math.max(2, fit.templeStartX - fit.templeEndX));

      const makePixelLens = (cx: number): readonly RigShapeSpec[] => {
        const lx = r2(cx - p * 2.5);
        return [
          // Row 1 (full 5 pixels wide)
          { kind: 'rect', x: lx, y: r2(topY + p), width: r2(p * 5), height: p, fill: colors.primary },
          // Row 2 (stepped 4 pixels wide)
          { kind: 'rect', x: r2(lx + p * 0.5), y: r2(topY + p * 2), width: r2(p * 4), height: p, fill: colors.primary },
          // Row 3 (stepped bottom 3 pixels wide)
          { kind: 'rect', x: r2(lx + p), y: r2(topY + p * 3), width: r2(p * 3), height: p, fill: colors.primary },
          // Iconic 8-bit diagonal white glint blocks!
          { kind: 'rect', x: r2(lx + p * 0.8), y: r2(topY + p * 1.15), width: r2(p * 0.9), height: r2(p * 0.85), fill: colors.accent, skipInSilhouette: true },
          { kind: 'rect', x: r2(lx + p * 1.7), y: r2(topY + p * 2.05), width: r2(p * 0.9), height: r2(p * 0.85), fill: colors.accent, skipInSilhouette: true },
        ];
      };

      return eyeGroup(fit, [
        // Stepped 8-bit temple bar ending cleanly at sockets.eyes.templeX
        {
          kind: 'rect',
          x: fit.templeEndX,
          y: topY,
          width: r2(templeLen + 0.6),
          height: p,
          fill: colors.primary,
        },
        // Stepped pixel ear hook at templeX
        {
          kind: 'rect',
          x: fit.templeEndX,
          y: r2(topY + p),
          width: p,
          height: r2(p * 1.1),
          fill: colors.primary,
        },
        // Continuous horizontal 8-bit brow bar spanning both lenses + bridge cleanly!
        {
          kind: 'rect',
          x: r2(fit.frameLeftX - 0.6),
          y: topY,
          width: r2(fit.frameWidth + 1.2),
          height: r2(p * 1.1),
          fill: colors.primary,
        },
        ...makePixelLens(lc.x),
        ...makePixelLens(rc.x),
      ]);
    },
  },

  /* 5. ROUND SCHOLAR GLASSES ----------------------------------------------- */
  {
    id: 'scholar_glasses',
    name: 'Scholar Glasses',
    slot: 'eyewear',
    tagline: 'Spots 5-attribute Sets before they deal.',
    category: 'Classics',
    icon: 'lorc/open-book',
    free: true,
    physics: 'rigid',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#B45309', // Warm brass-gold wireframe
      secondary: '#E0F2FE', // Crystal-clear pale sky lens tint
      accent: '#FFFFFF', // Crisp glass reflection arc
      stroke: INK,
    },
    swatches: [
      {
        id: 'antique_brass',
        name: 'Antique Brass',
        colors: { primary: '#D97706', secondary: '#E0F2FE', accent: '#FFFFFF', stroke: INK },
      },
      {
        id: 'professor_ink',
        name: 'Professor Ink',
        colors: { primary: '#383838', secondary: '#F0FDF4', accent: '#FFFFFF', stroke: INK },
      },
      {
        id: 'rose_wire',
        name: 'Rose Gold',
        colors: { primary: '#FB7185', secondary: '#FFF1F2', accent: '#FFFFFF', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 10.2,
        lensHeight: 9.8,
        bridgeOffsetRatio: -0.05,
        templeOffsetRatio: -0.05,
      });
      const ink = colors.stroke ?? INK;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.5);
      const { leftCenter: lc, rightCenter: rc } = fit;

      return eyeGroup(fit, [
        ...templeArmSpec(fit, colors.primary, 1.5, ink),
        // Delicate arched scholar nose bridge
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
        // Translucent crystal lenses (eyes & expressions stay 100% crisp behind!)
        { kind: 'circle', cx: lc.x, cy: lc.y, r: rad, fill: colors.secondary, opacity: 0.26, skipInSilhouette: true },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: colors.secondary, opacity: 0.26, skipInSilhouette: true },
        // Crisp round wire rims (ink outline + metallic inner stroke)
        { kind: 'circle', cx: lc.x, cy: lc.y, r: rad, fill: 'none', stroke: ink, strokeWidth: 2.8 },
        { kind: 'circle', cx: lc.x, cy: lc.y, r: rad, fill: 'none', stroke: colors.primary, strokeWidth: 1.5 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: ink, strokeWidth: 2.8 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: colors.primary, strokeWidth: 1.5 },
        // Subtle curved glass glint arcs
        {
          kind: 'path',
          d: `M ${r2(lc.x - rad * 0.55)} ${r2(lc.y - rad * 0.2)} A ${r2(rad * 0.65)} ${r2(rad * 0.65)} 0 0 1 ${r2(lc.x - rad * 0.1)} ${r2(lc.y - rad * 0.6)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.3,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        {
          kind: 'path',
          d: `M ${r2(rc.x - rad * 0.55)} ${r2(rc.y - rad * 0.2)} A ${r2(rad * 0.65)} ${r2(rad * 0.65)} 0 0 1 ${r2(rc.x - rad * 0.1)} ${r2(rc.y - rad * 0.6)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.3,
          opacity: 0.85,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 6. CYBER VISOR --------------------------------------------------------- */
  {
    id: 'cyber_visor',
    name: 'Cyber Visor',
    slot: 'eyewear',
    tagline: 'Heads-up tactical scanner locked on.',
    category: 'Sci-Fi',
    icon: 'lorc/third-eye',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#06B6D4', // Electric cyber cyan shield
      secondary: '#1E293B', // Matte titanium visor housing
      accent: '#A5F3FC', // Glowing holographic HUD scanline
      stroke: INK,
    },
    swatches: [
      {
        id: 'neon_cyan',
        name: 'Neon Cyan',
        colors: { primary: '#06B6D4', secondary: '#1E293B', accent: '#A5F3FC', stroke: INK },
      },
      {
        id: 'synth_magenta',
        name: 'Synthwave Pink',
        colors: { primary: '#EC4899', secondary: '#1E1B4B', accent: '#FBCFE8', stroke: INK },
      },
      {
        id: 'visor_gold',
        name: 'Starship Gold',
        colors: { primary: '#F59E0B', secondary: '#1E293B', accent: '#FEF08A', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 10.6,
        lensHeight: 7.8,
        bridgeOffsetRatio: 0,
        templeOffsetRatio: -0.05,
      });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 1.2);
      const xR = r2(fit.frameRightX + 1.5);
      const yTop = r2(fit.centerY - fit.lensHeight * 0.56);
      const yBot = r2(fit.centerY + fit.lensHeight * 0.52);
      const noseX = fit.centerX;
      const noseNotchY = r2(yBot - 2.3);

      const shieldPath =
        `M ${xL} ${r2(yTop + 1.2)} ` +
        `Q ${noseX} ${r2(yTop - 1.4)} ${xR} ${r2(yTop + 1.0)} ` +
        `L ${r2(xR + 0.5)} ${r2(yBot - 1.5)} ` +
        `L ${r2(xR - 1.6)} ${yBot} ` +
        `L ${r2(noseX + 2.6)} ${yBot} ` +
        `L ${noseX} ${noseNotchY} ` +
        `L ${r2(noseX - 2.6)} ${yBot} ` +
        `L ${r2(xL + 1.6)} ${yBot} ` +
        `L ${r2(xL - 0.5)} ${r2(yBot - 1.5)} Z`;

      return eyeGroup(fit, [
        // Chunky futuristic temple strap + ear receiver pod at templeX
        {
          kind: 'path',
          d: `M ${xL} ${fit.centerY} L ${fit.templeEndX} ${r2(fit.centerY - 0.4)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.4,
        },
        {
          kind: 'path',
          d: `M ${xL} ${fit.centerY} L ${fit.templeEndX} ${r2(fit.centerY - 0.4)}`,
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.4,
        },
        {
          kind: 'circle',
          cx: fit.templeEndX,
          cy: r2(fit.centerY - 0.3),
          r: 2.3,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.6,
        },
        {
          kind: 'circle',
          cx: fit.templeEndX,
          cy: r2(fit.centerY - 0.3),
          r: 0.9,
          fill: colors.primary,
          skipInSilhouette: true,
        },
        // Continuous translucent neon visor shield
        {
          kind: 'path',
          d: shieldPath,
          fill: colors.primary,
          opacity: 0.72,
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Glowing interior HUD horizontal scanner bar
        {
          kind: 'line',
          x1: r2(xL + 2.2),
          y1: r2(fit.centerY - 0.4),
          x2: r2(xR - 2.2),
          y2: r2(fit.centerY - 0.4),
          stroke: colors.accent,
          strokeWidth: 1.5,
          opacity: 0.92,
          skipInSilhouette: true,
        },
        // Sleek upper bevel specular highlight
        {
          kind: 'path',
          d: `M ${r2(xL + 2.8)} ${r2(yTop + 1.7)} Q ${r2(noseX - 2)} ${r2(yTop + 0.5)} ${r2(noseX + 4)} ${r2(yTop + 1.2)}`,
          fill: 'none',
          stroke: '#FFFFFF',
          strokeWidth: 1.3,
          opacity: 0.75,
          skipInSilhouette: true,
        },
      ]);
    },
  },

  /* 7. MONOCLE ------------------------------------------------------------- */
  {
    id: 'monocle',
    name: 'Monocle',
    slot: 'eyewear',
    tagline: 'Indubitably a valid Set, my good critter.',
    category: 'Dapper',
    icon: 'lorc/magnifying-glass',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#FBBF24', // Polished Victorian gold
      secondary: '#E0F2FE', // Clear crystal glass
      accent: '#FFFDF5', // Specular glint
      stroke: INK,
    },
    swatches: [
      {
        id: 'victorian_gold',
        name: 'Victorian Gold',
        colors: { primary: '#FBBF24', secondary: '#E0F2FE', accent: '#FFFDF5', stroke: INK },
      },
      {
        id: 'sterling_silver',
        name: 'Sterling Silver',
        colors: { primary: '#CBD5E1', secondary: '#F8FAFC', accent: '#FFFFFF', stroke: INK },
      },
      {
        id: 'emerald_aristocrat',
        name: 'Emerald Lens',
        colors: { primary: '#F59E0B', secondary: '#6EE7B7', accent: '#FFFDF5', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 10.2,
        lensHeight: 10.2,
      });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.54);
      const claspX = r2(rc.x + rad * 0.92);
      const claspY = r2(rc.y + rad * 0.25);

      return eyeGroup(fit, [
        // Graceful draping golden chain curving neatly down right side of cheek
        {
          kind: 'path',
          d: `M ${claspX} ${claspY} C ${r2(claspX + 3.2)} ${r2(claspY + 5.2)}, ${r2(claspX + 0.8)} ${r2(claspY + 10.2)}, ${r2(claspX - 3.6)} ${r2(claspY + 13.8)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.2,
          dashArray: '1.5 2.0',
        },
        {
          kind: 'path',
          d: `M ${claspX} ${claspY} C ${r2(claspX + 3.2)} ${r2(claspY + 5.2)}, ${r2(claspX + 0.8)} ${r2(claspY + 10.2)}, ${r2(claspX - 3.6)} ${r2(claspY + 13.8)}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.2,
          dashArray: '1.5 2.0',
        },
        // Translucent polished lens over lead/right eye
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: colors.secondary, opacity: 0.24, skipInSilhouette: true },
        // Double-ringed gold bezel rim
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: ink, strokeWidth: 3.1 },
        { kind: 'circle', cx: rc.x, cy: rc.y, r: rad, fill: 'none', stroke: colors.primary, strokeWidth: 1.7 },
        // Tiny golden lanyard clasp ring
        { kind: 'circle', cx: claspX, cy: claspY, r: 1.5, fill: colors.primary, stroke: ink, strokeWidth: 1.3 },
        // Crisp curved glass highlight
        {
          kind: 'path',
          d: `M ${r2(rc.x - rad * 0.56)} ${r2(rc.y - rad * 0.22)} A ${r2(rad * 0.62)} ${r2(rad * 0.62)} 0 0 1 ${r2(rc.x - rad * 0.08)} ${r2(rc.y - rad * 0.62)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.4,
          opacity: 0.88,
          skipInSilhouette: true,
        },
      ]);
    },
  },
];

export const EYEWEAR_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  EYEWEAR.map((item) => [item.id, item])
);
