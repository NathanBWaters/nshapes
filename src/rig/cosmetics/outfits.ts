import { COLORS } from '@/utils/colors';
import { computeOutfitFit } from '../mannequin';
import {
  CharacterSockets,
  CosmeticItemDef,
  RigShapeSpec,
  RigToneGradient,
} from '../types';

/* -------------------------------------------------------------------------- */
/* Storybook 2-Tone Shading & Parametric Sleeve Helpers                       */
/* -------------------------------------------------------------------------- */

function parseHex(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(hex: string, target: [number, number, number], ratio: number): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const r = Math.round(rgb[0] + (target[0] - rgb[0]) * ratio);
  const g = Math.round(rgb[1] + (target[1] - rgb[1]) * ratio);
  const b = Math.round(rgb[2] + (target[2] - rgb[2]) * ratio);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function makeTone(base: string, lift = 0.26, shade = 0.28): RigToneGradient {
  return {
    lit: mixHex(base, [255, 253, 245], lift),
    base,
    shadow: mixHex(base, [30, 41, 59], shade),
  };
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

const INK = COLORS.slateCharcoal;
const SW = 2.2;

function torsoGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  return [{ kind: 'group', transform: fit.torsoTransform, children }];
}

function neckGroup(sockets: CharacterSockets, children: readonly RigShapeSpec[]): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  return [{ kind: 'group', transform: fit.neckTransform, children }];
}

interface SleeveOptions {
  baseColor: string;
  cuffColor: string;
  accentColor?: string;
  stroke?: string;
  /** Shoulder half-width (default 4.0) */
  shoulderR?: number;
  /** Wrist cuff half-width (default 3.3, larger for wizard bell sleeves) */
  cuffR?: number;
  /** Optional pauldron dome cap over the shoulder (for armor) */
  pauldron?: boolean;
  /** Optional extra cuff stripe */
  stripe?: boolean;
}

/**
 * Builds a parametric sleeve aligned dynamically along a 2D shoulder -> wrist vector
 * so sleeves move seamlessly with `armBack` & `armFront` bones across all 6 species!
 */
function buildDirectionalSleeve(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  opts: SleeveOptions
): readonly RigShapeSpec[] {
  const ink = opts.stroke ?? INK;
  const vx = ex - sx;
  const vy = ey - sy;
  const len = Math.max(4, Math.hypot(vx, vy));
  const ux = vx / len;
  const uy = vy / len;
  // Perpendicular unit vector
  const nx = -uy;
  const ny = ux;

  const sR = opts.shoulderR ?? 4.0;
  const cR = opts.cuffR ?? 3.3;

  // Main sleeve corners (shoulder cap tucked slightly inward -> wrist cuff)
  const p0x = r2(sx + nx * sR);
  const p0y = r2(sy + ny * sR);
  const p1x = r2(sx - nx * sR);
  const p1y = r2(sy - ny * sR);
  const p2x = r2(ex - nx * cR);
  const p2y = r2(ey - ny * cR);
  const p3x = r2(ex + nx * cR);
  const p3y = r2(ey + ny * cR);

  // Rounded shoulder cap midpoint
  const capX = r2(sx - ux * 2.4);
  const capY = r2(sy - uy * 2.4);

  // Cuff band sitting on the final 24% of the sleeve
  const cuffT = 0.76;
  const cx0 = r2(sx + vx * cuffT + nx * (cR + 0.35));
  const cy0 = r2(sy + vy * cuffT + ny * (cR + 0.35));
  const cx1 = r2(sx + vx * cuffT - nx * (cR + 0.35));
  const cy1 = r2(sy + vy * cuffT - ny * (cR + 0.35));
  const cx2 = r2(ex + ux * 0.8 - nx * (cR + 0.35));
  const cy2 = r2(ey + uy * 0.8 - ny * (cR + 0.35));
  const cx3 = r2(ex + ux * 0.8 + nx * (cR + 0.35));
  const cy3 = r2(ey + uy * 0.8 + ny * (cR + 0.35));

  const shapes: RigShapeSpec[] = [
    {
      kind: 'path',
      d: `M ${p0x} ${p0y} Q ${capX} ${capY} ${p1x} ${p1y} L ${p2x} ${p2y} L ${p3x} ${p3y} Z`,
      gradient: makeTone(opts.baseColor),
      stroke: ink,
      strokeWidth: 2.0,
    },
  ];

  if (opts.stripe && opts.accentColor) {
    const midT = 0.45;
    const mR = r2((sR + cR) * 0.5);
    shapes.push({
      kind: 'line',
      x1: r2(sx + vx * midT + nx * (mR - 0.4)),
      y1: r2(sy + vy * midT + ny * (mR - 0.4)),
      x2: r2(sx + vx * midT - nx * (mR - 0.4)),
      y2: r2(sy + vy * midT - ny * (mR - 0.4)),
      stroke: opts.accentColor,
      strokeWidth: 2.2,
    });
  }

  // Wrist cuff band
  shapes.push({
    kind: 'path',
    d: `M ${cx0} ${cy0} L ${cx1} ${cy1} L ${cx2} ${cy2} L ${cx3} ${cy3} Z`,
    gradient: makeTone(opts.cuffColor, 0.22, 0.22),
    stroke: ink,
    strokeWidth: 1.8,
  });

  if (opts.pauldron) {
    shapes.push({
      kind: 'circle',
      cx: r2(sx),
      cy: r2(sy - 0.6),
      r: r2(sR + 1.0),
      gradient: makeTone(opts.cuffColor, 0.34, 0.3),
      stroke: ink,
      strokeWidth: 2.0,
    });
  }

  return shapes;
}

function makeBackSleeve(sockets: CharacterSockets, opts: SleeveOptions): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  const sx = r2(fit.leftX + 2.0);
  const sy = r2(fit.topY + 5.2);
  const ex = r2(sx - 4.4);
  const ey = r2(sy + 6.4);
  return buildDirectionalSleeve(sx, sy, ex, ey, opts);
}

function makeFrontSleeve(sockets: CharacterSockets, opts: SleeveOptions): readonly RigShapeSpec[] {
  const fit = computeOutfitFit(sockets.torso, sockets.neck);
  const sx = r2(fit.rightX - 2.2);
  const sy = r2(fit.topY + 5.2);
  const vx = sockets.handR.x - sx;
  const vy = sockets.handR.y - sy;
  const rawLen = Math.hypot(vx, vy) || 10;
  // Cover 64% of the shoulder-to-hand bone so the paw/hand + held props stay clean & visible
  const sleeveLen = Math.max(5.5, Math.min(10.5, rawLen * 0.64));
  const ex = r2(sx + (vx / rawLen) * sleeveLen);
  const ey = r2(sy + (vy / rawLen) * sleeveLen);
  return buildDirectionalSleeve(sx, sy, ex, ey, opts);
}

/* -------------------------------------------------------------------------- */
/* 8 Free Multi-Bone Outfits (Canonical Torso Envelope: x 36..64, y 58.5..80.5) */
/* -------------------------------------------------------------------------- */

export const OUTFITS: readonly CosmeticItemDef[] = [
  /* 1. COZY HOODIE --------------------------------------------------------- */
  {
    id: 'cozy_hoodie',
    name: 'Cozy Hoodie',
    slot: 'outfit',
    tagline: 'Plush kangaroo pocket + floppy drawstrings.',
    category: 'Streetwear',
    icon: 'lorc/angel-outfit',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'neutral',
    defaultColors: {
      primary: '#16AA98', // NShapes signature logic teal
      secondary: '#FFFDF7', // Cream drawstrings & pocket trim
      accent: COLORS.actionYellow, // Chest patch emblem
      stroke: INK,
    },
    swatches: [
      {
        id: 'teal_cloud',
        name: 'Tabletop Teal',
        colors: { primary: '#16AA98', secondary: '#FFFDF7', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'berry_pop',
        name: 'Berry Jam',
        colors: { primary: '#EC4899', secondary: '#FFFDF7', accent: '#FDE047', stroke: INK },
      },
      {
        id: 'campfire_coral',
        name: 'Campfire Coral',
        colors: { primary: '#FF7169', secondary: '#FFFDF7', accent: '#16AA98', stroke: INK },
      },
      {
        id: 'slate_street',
        name: 'Midnight Street',
        colors: { primary: '#334155', secondary: '#E2E8F0', accent: '#FF9538', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Plush rounded hoodie pullover torso
          {
            kind: 'path',
            d: 'M 36.2 59.5 Q 50 61.5 63.8 59.5 C 66.2 66, 66.0 75.5 63.5 80.5 Q 50 83.2 36.5 80.5 C 34.0 75.5, 33.8 66, 36.2 59.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: SW,
          },
          // Ribbed elastic waist hem
          {
            kind: 'path',
            d: 'M 36.8 77.6 Q 50 80.2 63.2 77.6 L 62.6 81.0 Q 50 83.4 37.4 81.0 Z',
            fill: mixHex(colors.primary, [30, 41, 59], 0.18),
            stroke: ink,
            strokeWidth: 1.8,
          },
          // Classic front kangaroo hand-warmer pocket (shifted slightly 3/4 right)
          {
            kind: 'path',
            d: 'M 43.2 70.5 L 59.6 70.5 L 61.2 77.4 Q 51.5 79.4 41.6 77.4 Z',
            fill: mixHex(colors.primary, [255, 253, 245], 0.14),
            stroke: ink,
            strokeWidth: 1.8,
          },
          // Cute golden patch emblem on chest
          {
            kind: 'star',
            cx: 56.8,
            cy: 65.8,
            outer: 2.9,
            inner: 1.4,
            tips: 5,
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.2,
          },
          { kind: 'rim', d: 'M 37.5 63.5 C 36.5 67.5, 36.6 72, 37.8 75.5', strokeWidth: 2.0, opacity: 0.5 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Cozy draped hood collar roll around neck
          {
            kind: 'path',
            d: 'M -11.5 -0.8 C -8 3.6, 8 3.6, 11.5 -0.8 C 12.2 2.4, 9.2 5.4, 0 5.4 C -9.2 5.4, -12.2 2.4, -11.5 -0.8 Z',
            gradient: makeTone(colors.primary, 0.24, 0.2),
            stroke: ink,
            strokeWidth: 2.0,
          },
          // Dangling twin hoodie drawstrings + aglet beads!
          { kind: 'path', d: 'M -2.2 4.4 C -3.0 7.6, -2.5 9.8, -1.6 11.4', fill: 'none', stroke: ink, strokeWidth: 3.1 },
          { kind: 'path', d: 'M -2.2 4.4 C -3.0 7.6, -2.5 9.8, -1.6 11.4', fill: 'none', stroke: colors.secondary, strokeWidth: 1.6 },
          { kind: 'path', d: 'M 3.2 4.4 C 3.8 7.8, 4.4 9.6, 3.6 11.4', fill: 'none', stroke: ink, strokeWidth: 3.1 },
          { kind: 'path', d: 'M 3.2 4.4 C 3.8 7.8, 4.4 9.6, 3.6 11.4', fill: 'none', stroke: colors.secondary, strokeWidth: 1.6 },
          { kind: 'circle', cx: -1.6, cy: 11.6, r: 1.1, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
          { kind: 'circle', cx: 3.6, cy: 11.6, r: 1.1, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: mixHex(colors.primary, [30, 41, 59], 0.16),
          stroke: colors.stroke ?? INK,
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: mixHex(colors.primary, [30, 41, 59], 0.16),
          stroke: colors.stroke ?? INK,
        }),
    },
  },

  /* 2. DAPPER TUXEDO ------------------------------------------------------- */
  {
    id: 'dapper_tuxedo',
    name: 'Dapper Tuxedo',
    slot: 'outfit',
    tagline: 'Black-tie formalwear for serious Set connoisseurs.',
    category: 'Dapper',
    icon: 'lorc/fedora',
    free: true,
    physics: 'rigid',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#1E293B', // Midnight wool jacket
      secondary: '#FFFFFF', // Crisp dress shirt
      accent: '#DC2626', // Crimson silk bow tie & pocket square
      stroke: INK,
    },
    swatches: [
      {
        id: 'midnight_gala',
        name: 'Midnight Gala',
        colors: { primary: '#1E293B', secondary: '#FFFFFF', accent: '#DC2626', stroke: INK },
      },
      {
        id: 'velvet_royal',
        name: 'Royal Velvet',
        colors: { primary: '#4C1D95', secondary: '#FFFDF7', accent: COLORS.actionYellow, stroke: INK },
      },
      {
        id: 'ivory_banquet',
        name: 'Ivory Banquet',
        colors: { primary: '#FFFDF7', secondary: '#E2E8F0', accent: '#0F766E', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        const lapelTone = mixHex(colors.primary, [255, 253, 245], 0.14);
        return torsoGroup(sockets, [
          // Tailored tuxedo jacket shell
          {
            kind: 'path',
            d: 'M 36.2 59.5 L 63.8 59.5 C 65.8 66, 65.5 76, 63.2 81.2 L 54.0 81.5 L 52.0 78.2 L 50.0 81.5 L 36.8 81.2 C 34.5 76, 34.2 66, 36.2 59.5 Z',
            gradient: makeTone(colors.primary, 0.22, 0.34),
            stroke: ink,
            strokeWidth: SW,
          },
          // Crisp white V-shirtfront shifted 3/4 right
          {
            kind: 'polygon',
            points: '44.5,59.8 59.5,59.8 52.5,73.5',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.7,
          },
          // Satin shawl lapels flanking the V-front
          {
            kind: 'polygon',
            points: '44.5,59.8 40.5,65.5 46.8,71.5 52.5,73.5',
            fill: lapelTone,
            stroke: ink,
            strokeWidth: 1.6,
          },
          {
            kind: 'polygon',
            points: '59.5,59.8 62.6,65.2 57.5,71.2 52.5,73.5',
            fill: lapelTone,
            stroke: ink,
            strokeWidth: 1.6,
          },
          // Pocket square peek on chest
          {
            kind: 'polygon',
            points: '57.6,68.6 60.5,66.2 61.6,68.8',
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.2,
          },
          // Brass jacket buttons
          { kind: 'circle', cx: 52.4, cy: 75.8, r: 1.3, fill: COLORS.actionYellow, stroke: ink, strokeWidth: 1.0 },
          { kind: 'circle', cx: 52.4, cy: 79.0, r: 1.3, fill: COLORS.actionYellow, stroke: ink, strokeWidth: 1.0 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Wingtip white shirt collar points
          {
            kind: 'polygon',
            points: '-7.5,-0.5 -2.2,3.4 -0.5,1.2 -5.5,-1.5',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.6,
          },
          {
            kind: 'polygon',
            points: '8.5,-0.5 3.6,3.4 1.8,1.2 6.5,-1.5',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.6,
          },
          // Jaunty silk bow tie right at center-right!
          {
            kind: 'polygon',
            points: '0.8,2.6 -5.2,-0.8 -5.2,6.0',
            gradient: makeTone(colors.accent),
            stroke: ink,
            strokeWidth: 1.8,
          },
          {
            kind: 'polygon',
            points: '0.8,2.6 6.8,-0.8 6.8,6.0',
            gradient: makeTone(colors.accent),
            stroke: ink,
            strokeWidth: 1.8,
          },
          {
            kind: 'circle',
            cx: 0.8,
            cy: 2.6,
            r: 2.1,
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.6,
          },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: colors.secondary,
          stroke: colors.stroke ?? INK,
          shoulderR: 3.8,
          cuffR: 3.1,
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: colors.secondary,
          stroke: colors.stroke ?? INK,
          shoulderR: 3.8,
          cuffR: 3.1,
        }),
    },
  },

  /* 3. KNIGHT TUNIC -------------------------------------------------------- */
  {
    id: 'knight_tunic',
    name: 'Knight Tunic',
    slot: 'outfit',
    tagline: 'Shining storybook plate with heroic pauldrons.',
    category: 'Fantasy',
    icon: 'lorc/checked-shield',
    free: true,
    physics: 'rigid',
    previewEmotion: 'counter_parry',
    defaultColors: {
      primary: '#94A3B8', // Gleaming silver steel cuirass
      secondary: '#1D4ED8', // Royal cobalt surcoat
      accent: '#FBBF24', // Golden crest & trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'cobalt_paladin',
        name: 'Cobalt Paladin',
        colors: { primary: '#94A3B8', secondary: '#1D4ED8', accent: '#FBBF24', stroke: INK },
      },
      {
        id: 'crimson_champion',
        name: 'Crimson Vanguard',
        colors: { primary: '#CBD5E1', secondary: '#DC2626', accent: '#FFDE00', stroke: INK },
      },
      {
        id: 'emerald_warden',
        name: 'Emerald Warden',
        colors: { primary: '#E2E8F0', secondary: '#0F766E', accent: '#F59E0B', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Royal cloth surcoat base extending into a crisp heraldic tabard hem
          {
            kind: 'path',
            d: 'M 36.2 59.5 L 63.8 59.5 C 65.8 66, 65.4 76, 63.2 81.8 L 52.0 84.2 L 36.8 81.8 C 34.6 76, 34.2 66, 36.2 59.5 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: SW,
          },
          // Sculpted steel breastplate cuirass across upper chest
          {
            kind: 'path',
            d: 'M 36.4 59.8 Q 50 62 63.6 59.8 L 64.2 72.0 Q 52 75.2 35.8 72.0 Z',
            gradient: makeTone(colors.primary, 0.36, 0.32),
            stroke: ink,
            strokeWidth: SW,
          },
          // Heraldic golden shield crest at chest center
          {
            kind: 'path',
            d: 'M 48.2 63.4 L 56.2 63.4 L 55.6 68.4 L 52.2 71.2 L 48.8 68.4 Z',
            gradient: makeTone(colors.accent),
            stroke: ink,
            strokeWidth: 1.5,
          },
          // Heavy leather waist belt + brass buckle
          {
            kind: 'path',
            d: 'M 35.6 72.5 Q 50 75.5 64.4 72.5 L 64.0 76.4 Q 50 79.4 36.0 76.4 Z',
            fill: '#78350F',
            stroke: ink,
            strokeWidth: 1.8,
          },
          {
            kind: 'rect',
            x: 49.4,
            y: 73.2,
            width: 5.4,
            height: 4.5,
            rx: 0.8,
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.5,
          },
          { kind: 'rim', d: 'M 38.5 62.5 L 44.5 63.2', strokeWidth: 2.0, opacity: 0.7 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Riveted steel gorget collar
          {
            kind: 'path',
            d: 'M -10.8 -0.6 Q 0 4.6 10.8 -0.6 L 10.2 3.2 Q 0 7.6 -10.2 3.2 Z',
            gradient: makeTone(colors.primary, 0.32, 0.28),
            stroke: ink,
            strokeWidth: 1.9,
          },
          { kind: 'circle', cx: -6.2, cy: 2.5, r: 0.9, fill: colors.accent },
          { kind: 'circle', cx: 0.4, cy: 4.0, r: 1.1, fill: colors.accent },
          { kind: 'circle', cx: 6.5, cy: 2.4, r: 0.9, fill: colors.accent },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.secondary,
          cuffColor: colors.primary,
          stroke: colors.stroke ?? INK,
          pauldron: true,
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.secondary,
          cuffColor: colors.primary,
          stroke: colors.stroke ?? INK,
          pauldron: true,
        }),
    },
  },

  /* 4. PIRATE VEST --------------------------------------------------------- */
  {
    id: 'pirate_vest',
    name: 'Pirate Vest',
    slot: 'outfit',
    tagline: 'Brocade waistcoat ready to plunder combo gold.',
    category: 'Adventure',
    icon: 'lorc/treasure-map',
    free: true,
    physics: 'flowing',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#7C2D12', // Mahogany captain vest
      secondary: '#FFFDF7', // Billowy cream pirate blouse
      accent: '#DC2626', // Crimson pirate waist sash & bandana
      stroke: INK,
    },
    swatches: [
      {
        id: 'captain_crimson',
        name: 'Captain Red',
        colors: { primary: '#7C2D12', secondary: '#FFFDF7', accent: '#DC2626', stroke: INK },
      },
      {
        id: 'sea_corsair',
        name: 'Deep Sea Corsair',
        colors: { primary: '#0F766E', secondary: '#FFFDF7', accent: '#FFDE00', stroke: INK },
      },
      {
        id: 'velvet_buccaneer',
        name: 'Royal Buccaneer',
        colors: { primary: '#581C87', secondary: '#FFFDF7', accent: '#F59E0B', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Cream puffy linen shirt base
          {
            kind: 'path',
            d: 'M 36.2 59.5 L 63.8 59.5 C 65.8 66, 65.5 76, 63.2 80.8 Q 50 83.2 36.8 80.8 C 34.5 76, 34.2 66, 36.2 59.5 Z',
            gradient: makeTone(colors.secondary, 0.1, 0.16),
            stroke: ink,
            strokeWidth: SW,
          },
          // Left open brocade vest panel
          {
            kind: 'path',
            d: 'M 36.2 59.5 L 47.6 60.2 L 48.2 76.2 L 36.4 76.5 C 34.4 71.5, 34.2 65.5, 36.2 59.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: 2.0,
          },
          // Right open brocade vest panel
          {
            kind: 'path',
            d: 'M 63.8 59.5 L 55.2 60.2 L 55.6 76.2 L 63.6 76.5 C 65.6 71.5, 65.8 65.5, 63.8 59.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: 2.0,
          },
          // Gold vest trim buttons
          { kind: 'circle', cx: 45.2, cy: 65.5, r: 1.2, fill: COLORS.actionYellow, stroke: ink, strokeWidth: 1.0 },
          { kind: 'circle', cx: 45.4, cy: 70.5, r: 1.2, fill: COLORS.actionYellow, stroke: ink, strokeWidth: 1.0 },
          { kind: 'circle', cx: 58.2, cy: 65.5, r: 1.2, fill: COLORS.actionYellow, stroke: ink, strokeWidth: 1.0 },
          { kind: 'circle', cx: 58.4, cy: 70.5, r: 1.2, fill: COLORS.actionYellow, stroke: ink, strokeWidth: 1.0 },
          // Swashbuckler waist sash + giant gold buckle!
          {
            kind: 'path',
            d: 'M 35.8 74.8 Q 50 78.2 64.2 74.8 L 63.6 79.8 Q 50 82.8 36.4 79.8 Z',
            gradient: makeTone(colors.accent),
            stroke: ink,
            strokeWidth: 1.9,
          },
          {
            kind: 'rect',
            x: 49.0,
            y: 75.5,
            width: 5.8,
            height: 4.8,
            rx: 1.0,
            fill: COLORS.actionYellow,
            stroke: ink,
            strokeWidth: 1.6,
          },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Jaunty knotted pirate neckerchief bandana
          {
            kind: 'path',
            d: 'M -10.4 -0.4 Q 0 4.8 10.4 -0.4 L 6.2 6.8 L 1.2 9.2 L -4.2 6.5 Z',
            gradient: makeTone(colors.accent),
            stroke: ink,
            strokeWidth: 1.9,
          },
          { kind: 'circle', cx: 1.2, cy: 4.2, r: 2.0, fill: COLORS.actionYellow, stroke: ink, strokeWidth: 1.4 },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.secondary,
          cuffColor: colors.primary,
          stroke: colors.stroke ?? INK,
          shoulderR: 4.4,
          cuffR: 3.2,
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.secondary,
          cuffColor: colors.primary,
          stroke: colors.stroke ?? INK,
          shoulderR: 4.4,
          cuffR: 3.2,
        }),
    },
  },

  /* 5. ASTRONAUT SUIT ------------------------------------------------------ */
  {
    id: 'astronaut_suit',
    name: 'Astronaut Suit',
    slot: 'outfit',
    tagline: 'Mission control approved for Starfall Summit.',
    category: 'Sci-Fi',
    icon: 'delapouite/galaxy',
    free: true,
    physics: 'rigid',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: '#F8FAFC', // Quilted EVA white
      secondary: '#FF7A1A', // Mission flight orange stripes
      accent: '#06B6D4', // Telemetry glow display
      stroke: INK,
    },
    swatches: [
      {
        id: 'apollo_orange',
        name: 'Apollo Orange',
        colors: { primary: '#F8FAFC', secondary: '#FF7A1A', accent: '#06B6D4', stroke: INK },
      },
      {
        id: 'lunar_cobalt',
        name: 'Lunar Cobalt',
        colors: { primary: '#F1F5F9', secondary: '#2563EB', accent: '#FFDE00', stroke: INK },
      },
      {
        id: 'nebula_dark',
        name: 'Deep Space',
        colors: { primary: '#334155', secondary: '#EC4899', accent: '#22D3EE', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Puffy pressurized EVA spacesuit body
          {
            kind: 'path',
            d: 'M 35.6 59.5 Q 50 61.5 64.4 59.5 C 66.8 66, 66.4 76, 63.8 81.0 Q 50 83.6 36.2 81.0 C 33.6 76, 33.2 66, 35.6 59.5 Z',
            gradient: makeTone(colors.primary, 0.14, 0.18),
            stroke: ink,
            strokeWidth: SW,
          },
          // Diagonal mission harness straps
          { kind: 'line', x1: 41.2, y1: 60.4, x2: 43.2, y2: 79.8, stroke: colors.secondary, strokeWidth: 2.8 },
          { kind: 'line', x1: 60.2, y1: 60.4, x2: 59.2, y2: 79.8, stroke: colors.secondary, strokeWidth: 2.8 },
          // Chest life-support telemetry control box
          {
            kind: 'rect',
            x: 44.6,
            y: 64.5,
            width: 14.0,
            height: 9.6,
            rx: 2.2,
            fill: '#CBD5E1',
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Telemetry display bar + status LED buttons!
          { kind: 'rect', x: 46.6, y: 66.4, width: 6.2, height: 3.0, rx: 0.8, fill: colors.accent, stroke: ink, strokeWidth: 1.0 },
          { kind: 'circle', cx: 55.6, cy: 67.8, r: 1.3, fill: '#EF4444' },
          { kind: 'circle', cx: 47.8, cy: 71.6, r: 1.2, fill: COLORS.actionYellow },
          { kind: 'circle', cx: 51.6, cy: 71.6, r: 1.2, fill: '#22C55E' },
          { kind: 'circle', cx: 55.4, cy: 71.6, r: 1.2, fill: colors.secondary },
          // Utility waist belt
          {
            kind: 'path',
            d: 'M 35.8 76.2 Q 50 78.8 64.2 76.2 L 63.6 79.6 Q 50 82.2 36.4 79.6 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 1.8,
          },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Chunky anodized aluminum helmet docking ring
          {
            kind: 'path',
            d: 'M -11.4 -0.8 Q 0 4.4 11.4 -0.8 L 11.2 2.8 Q 0 7.6 -11.2 2.8 Z',
            gradient: makeTone('#94A3B8', 0.32, 0.28),
            stroke: ink,
            strokeWidth: 2.0,
          },
          { kind: 'circle', cx: -7.5, cy: 2.0, r: 1.1, fill: colors.secondary },
          { kind: 'circle', cx: 7.5, cy: 2.0, r: 1.1, fill: colors.secondary },
          { kind: 'rect', x: -2.2, y: 2.6, width: 4.4, height: 2.4, rx: 0.7, fill: colors.accent, stroke: ink, strokeWidth: 1.1 },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: '#64748B',
          accentColor: colors.secondary,
          stripe: true,
          stroke: colors.stroke ?? INK,
          shoulderR: 4.3,
          cuffR: 3.6,
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: '#64748B',
          accentColor: colors.secondary,
          stripe: true,
          stroke: colors.stroke ?? INK,
          shoulderR: 4.3,
          cuffR: 3.6,
        }),
    },
  },

  /* 6. WIZARD ROBE --------------------------------------------------------- */
  {
    id: 'wizard_robe',
    name: 'Wizard Robe',
    slot: 'outfit',
    tagline: 'Star-embroidered arcane vestments with bell sleeves.',
    category: 'Fantasy',
    icon: 'lorc/crystal-ball',
    free: true,
    physics: 'flowing',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#4338CA', // Astral indigo velvet
      secondary: '#FBBF24', // Gold astral trim & stars
      accent: '#16AA98', // Glowing arcane gem
      stroke: INK,
    },
    swatches: [
      {
        id: 'astral_mage',
        name: 'Astral Indigo',
        colors: { primary: '#4338CA', secondary: '#FBBF24', accent: '#16AA98', stroke: INK },
      },
      {
        id: 'emerald_druid',
        name: 'Emerald Sage',
        colors: { primary: '#0F766E', secondary: '#FFDE00', accent: '#FF9538', stroke: INK },
      },
      {
        id: 'crimson_sorcerer',
        name: 'Crimson Mage',
        colors: { primary: '#991B1B', secondary: '#FDE047', accent: '#38BDF8', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Flowing A-line arcane robe skirt
          {
            kind: 'path',
            d: 'M 36.2 59.5 L 63.8 59.5 C 66.2 67, 67.2 76.5, 65.5 82.6 Q 50 85.4 34.5 82.6 C 32.8 76.5, 33.8 67, 36.2 59.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: SW,
          },
          // Golden vertical arcane stole running down center-right
          {
            kind: 'path',
            d: 'M 49.0 60.0 L 55.2 60.0 L 56.4 83.2 L 47.8 83.2 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 1.7,
          },
          // Golden bottom hem border
          {
            kind: 'path',
            d: 'M 35.0 79.4 Q 50 82.0 65.0 79.4 L 65.5 82.6 Q 50 85.2 34.5 82.6 Z',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.7,
          },
          // Tied rope sash belt
          {
            kind: 'path',
            d: 'M 35.4 71.8 Q 50 74.6 64.6 71.8',
            fill: 'none',
            stroke: colors.secondary,
            strokeWidth: 2.8,
          },
          // Sparkling arcane stars along robe
          { kind: 'star', cx: 42.0, cy: 67.0, outer: 2.3, inner: 1.1, tips: 5, fill: colors.secondary, skipInSilhouette: true },
          { kind: 'sparkle', cx: 60.4, cy: 67.6, r: 2.1, fill: '#FFFDF5', skipInSilhouette: true },
          { kind: 'star', cx: 52.1, cy: 76.8, outer: 2.4, inner: 1.1, tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.0 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // High mystic flared cloak collar
          {
            kind: 'path',
            d: 'M -12.0 -3.2 L -8.2 4.6 Q 0 6.8 8.2 4.6 L 12.0 -3.2 Q 6.5 1.8 0 2.0 Q -6.5 1.8 -12.0 -3.2 Z',
            gradient: makeTone(colors.primary, 0.24, 0.22),
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Glowing arcane diamond amulet clasp
          {
            kind: 'polygon',
            points: '0.6,0.8 4.0,4.2 0.6,7.6 -2.8,4.2',
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.6,
          },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: colors.secondary,
          stroke: colors.stroke ?? INK,
          shoulderR: 3.9,
          cuffR: 4.8, // Flared mystic bell sleeve!
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: colors.secondary,
          stroke: colors.stroke ?? INK,
          shoulderR: 3.9,
          cuffR: 4.8, // Flared mystic bell sleeve!
        }),
    },
  },

  /* 7. NINJA GI ------------------------------------------------------------ */
  {
    id: 'ninja_gi',
    name: 'Ninja Gi',
    slot: 'outfit',
    tagline: 'Silent footsteps, lightning-fast Set combos.',
    category: 'Stealth',
    icon: 'darkzaitzev/smoke-bomb',
    free: true,
    physics: 'flowing',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#1E293B', // Shadow shinobi indigo-slate
      secondary: '#DC2626', // Crimson obi sash & bracer wraps
      accent: '#94A3B8', // Shuriken steel star & trim
      stroke: INK,
    },
    swatches: [
      {
        id: 'shadow_crimson',
        name: 'Shadow Crimson',
        colors: { primary: '#1E293B', secondary: '#DC2626', accent: '#94A3B8', stroke: INK },
      },
      {
        id: 'jade_shinobi',
        name: 'Jade Shinobi',
        colors: { primary: '#134E4A', secondary: '#FFDE00', accent: '#E2E8F0', stroke: INK },
      },
      {
        id: 'snow_kunoichi',
        name: 'Snow Stealth',
        colors: { primary: '#F1F5F9', secondary: '#7C3AED', accent: '#38BDF8', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Sleek shinobi crossover gi tunic
          {
            kind: 'path',
            d: 'M 36.4 59.5 L 63.6 59.5 C 65.5 66, 65.2 75.5, 63.2 81.2 Q 50 83.6 36.8 81.2 C 34.8 75.5, 34.5 66, 36.4 59.5 Z',
            gradient: makeTone(colors.primary, 0.2, 0.34),
            stroke: ink,
            strokeWidth: SW,
          },
          // Diagonal crossed martial-arts lapel wrap
          {
            kind: 'path',
            d: 'M 42.5 59.8 L 58.2 73.5 M 59.5 59.8 L 49.0 69.2',
            fill: 'none',
            stroke: colors.secondary,
            strokeWidth: 2.3,
          },
          // Wide crimson obi sash belt + trailing side knot!
          {
            kind: 'path',
            d: 'M 35.6 73.0 Q 50 76.2 64.4 73.0 L 63.8 77.6 Q 50 80.6 36.2 77.6 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 1.9,
          },
          // Steel 4-point shuriken badge tucked on obi
          {
            kind: 'star',
            cx: 56.2,
            cy: 75.8,
            outer: 3.1,
            inner: 1.2,
            tips: 4,
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.3,
          },
          // Mesh chest insert peeking at V-neck
          {
            kind: 'polygon',
            points: '45.5,59.8 57.5,59.8 51.8,65.5',
            fill: mixHex(colors.primary, [255, 253, 245], 0.16),
            stroke: ink,
            strokeWidth: 1.3,
          },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // High stealth shinobi neck wrap / scarf cowl
          {
            kind: 'path',
            d: 'M -10.8 -1.2 Q 0 3.6 10.8 -1.2 L 10.4 3.4 Q 0 7.6 -10.4 3.4 Z',
            gradient: makeTone(colors.secondary),
            stroke: ink,
            strokeWidth: 1.9,
          },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: colors.secondary,
          accentColor: colors.accent,
          stripe: true,
          stroke: colors.stroke ?? INK,
          shoulderR: 3.7,
          cuffR: 3.0,
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: colors.secondary,
          accentColor: colors.accent,
          stripe: true,
          stroke: colors.stroke ?? INK,
          shoulderR: 3.7,
          cuffR: 3.0,
        }),
    },
  },

  /* 8. RAINBOW SWEATER ----------------------------------------------------- */
  {
    id: 'rainbow_sweater',
    name: 'Rainbow Sweater',
    slot: 'outfit',
    tagline: 'Cozy hand-knit stripes radiating pure good vibes.',
    category: 'Cozy & Bright',
    icon: 'lorc/rainbow-star',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#EF4444', // Top rainbow stripe red
      secondary: COLORS.actionYellow, // Mid rainbow gold
      accent: '#16AA98', // Lower rainbow teal
      stroke: INK,
    },
    swatches: [
      {
        id: 'storybook_rainbow',
        name: 'Storybook Rainbow',
        colors: { primary: '#EF4444', secondary: COLORS.actionYellow, accent: '#16AA98', stroke: INK },
      },
      {
        id: 'pastel_sherbet',
        name: 'Pastel Sherbet',
        colors: { primary: '#FB7185', secondary: '#FDE047', accent: '#38BDF8', stroke: INK },
      },
      {
        id: 'autumn_campfire',
        name: 'Campfire Knit',
        colors: { primary: '#C2410C', secondary: '#FF9538', accent: '#0F766E', stroke: INK },
      },
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return torsoGroup(sockets, [
          // Chunky knit sweater base silhouette (primary top stripe)
          {
            kind: 'path',
            d: 'M 36.0 59.5 Q 50 61.5 64.0 59.5 C 66.2 66, 66.0 75.5, 63.4 80.8 Q 50 83.4 36.6 80.8 C 34.0 75.5, 33.8 66, 36.0 59.5 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: SW,
          },
          // Stripe 2: Warm tangerine band
          {
            kind: 'path',
            d: 'M 35.1 63.6 Q 50 66.0 64.9 63.6 L 65.4 67.6 Q 50 70.0 34.6 67.6 Z',
            fill: COLORS.impactOrange,
            stroke: ink,
            strokeWidth: 1.2,
          },
          // Stripe 3: Action yellow band
          {
            kind: 'path',
            d: 'M 34.6 67.6 Q 50 70.0 65.4 67.6 L 65.2 71.8 Q 50 74.2 34.8 71.8 Z',
            fill: colors.secondary,
            stroke: ink,
            strokeWidth: 1.2,
          },
          // Stripe 4: Logic teal band
          {
            kind: 'path',
            d: 'M 34.8 71.8 Q 50 74.2 65.2 71.8 L 64.4 76.2 Q 50 78.6 35.6 76.2 Z',
            fill: colors.accent,
            stroke: ink,
            strokeWidth: 1.2,
          },
          // Stripe 5: Sky-violet ribbed knit bottom hem
          {
            kind: 'path',
            d: 'M 35.6 76.2 Q 50 78.6 64.4 76.2 L 63.4 80.8 Q 50 83.4 36.6 80.8 Z',
            fill: '#6366F1',
            stroke: ink,
            strokeWidth: 1.6,
          },
          // Re-stroke crisp outer sweater contour so stripe seams stay tucked neatly inside!
          {
            kind: 'path',
            d: 'M 36.0 59.5 Q 50 61.5 64.0 59.5 C 66.2 66, 66.0 75.5, 63.4 80.8 Q 50 83.4 36.6 80.8 C 34.0 75.5, 33.8 66, 36.0 59.5 Z',
            fill: 'none',
            stroke: ink,
            strokeWidth: SW,
          },
          { kind: 'rim', d: 'M 37.6 62.5 C 36.8 67, 36.8 72, 37.8 76.5', strokeWidth: 2.0, opacity: 0.45 },
        ]);
      },
      neck: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        return neckGroup(sockets, [
          // Plush ribbed turtleneck collar
          {
            kind: 'path',
            d: 'M -10.6 -1.6 Q 0 2.6 10.6 -1.6 L 10.2 3.2 Q 0 7.2 -10.2 3.2 Z',
            gradient: makeTone(colors.primary),
            stroke: ink,
            strokeWidth: 2.0,
          },
          // Knit rib vertical stitch ticks
          { kind: 'line', x1: -5.5, y1: 0.2, x2: -5.5, y2: 4.0, stroke: ink, strokeWidth: 1.1, opacity: 0.5, skipInSilhouette: true },
          { kind: 'line', x1: 0, y1: 1.0, x2: 0, y2: 4.8, stroke: ink, strokeWidth: 1.1, opacity: 0.5, skipInSilhouette: true },
          { kind: 'line', x1: 5.5, y1: 0.2, x2: 5.5, y2: 4.0, stroke: ink, strokeWidth: 1.1, opacity: 0.5, skipInSilhouette: true },
        ]);
      },
      armBack: (sockets, colors) =>
        makeBackSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: '#6366F1',
          accentColor: colors.secondary,
          stripe: true,
          stroke: colors.stroke ?? INK,
          shoulderR: 4.2,
          cuffR: 3.4,
        }),
      armFront: (sockets, colors) =>
        makeFrontSleeve(sockets, {
          baseColor: colors.primary,
          cuffColor: '#6366F1',
          accentColor: colors.accent,
          stripe: true,
          stroke: colors.stroke ?? INK,
          shoulderR: 4.2,
          cuffR: 3.4,
        }),
    },
  },
];

export const OUTFITS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = Object.fromEntries(
  OUTFITS.map((item) => [item.id, item])
);
