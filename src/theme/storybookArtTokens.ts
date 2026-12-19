/**
 * Unified Storybook Papercraft Art Bible & Biome Lighting Tokens (Ways 4 & 10).
 *
 * Single source of truth harmonizing TrioEvo's 16-bone Mashimaro skeletal heroes,
 * cosmetics, battle-wear, and diorama battle stages with the Nano Banana 3 cut-paper
 * backdrops and alien standees (`ref-01..02`, `stage-*.webp`).
 */
import type { BiomeId } from '@/adventure/types';
import type { CharacterPalette, CosmeticColorSet } from '@/rig/types';

/* -------------------------------------------------------------------------- */
/* Canonical Storybook Ink, Die-Cut Cardstock & Cast Shadow Tokens            */
/* -------------------------------------------------------------------------- */

/** Warm roasted-espresso hand-inked contour matching NB3 alien standees. */
export const STORYBOOK_INK = '#342119';
/** Deeper roasted-espresso fold / anchor ink for heavy shadows and recesses. */
export const STORYBOOK_INK_DEEP = '#261710';
/** Matte warm-white die-cut cardstock standee border (matches `PAPER.stickerWhite`). */
export const DIE_CUT_CARDSTOCK = '#FDFBF7';
/** Cut-cardboard kraft bevel visible along the lower-right die-cut thickness edge. */
export const DIE_CUT_KRAFT_EDGE = '#D4BE9B';
/** Warm tabletop ambient-occlusion drop shadow beneath die-cut standee edges. */
export const DIE_CUT_CAST_SHADOW = 'rgba(44, 30, 18, 0.24)';

/* -------------------------------------------------------------------------- */
/* Per-Biome Atmospheric Lighting, Ground Shadows & Cold-Press Paper Grain    */
/* -------------------------------------------------------------------------- */

export interface BiomeLightingTokens {
  ambientHex: string;
  ambientMix: number;        // 0.08..0.14
  sunHex: string;
  sunOpacity: number;        // 0.05..0.09
  bounceHex: string;
  bounceOpacity: number;     // 0.04..0.08
  shadowCore: string;        // warm biome-tinted contact shadow
  shadowHalo: string;        // soft directional penumbra
  paperGrainOpacity: number; // 0.055..0.08
}

/**
 * Calibrated directly against `src/adventure/data/biomes.ts`, `PAPER`, and the
 * 5 NB3 cut-paper stage dioramas (`assets/papercraft/stage-*.webp`).
 */
export const BIOME_LIGHTING: Readonly<Record<BiomeId, BiomeLightingTokens>> = {
  // World 1: Sunny Meadow — golden craft sun top-left, spring paper hills, warm honey-oak planks
  meadow: {
    ambientHex: '#F7DC94',
    ambientMix: 0.10,
    sunHex: '#FFF5CC',
    sunOpacity: 0.08,
    bounceHex: '#DFB479',
    bounceOpacity: 0.07,
    shadowCore: 'rgba(66, 44, 24, 0.27)',
    shadowHalo: 'rgba(116, 86, 46, 0.13)',
    paperGrainOpacity: 0.065,
  },
  // World 2: Crash-Site Woods — dappled sage canopy mist, warm upper-left sunbeams, mossy oak deck
  woods: {
    ambientHex: '#DCE6C4',
    ambientMix: 0.11,
    sunHex: '#FFF3C8',
    sunOpacity: 0.085,
    bounceHex: '#BFAF7A',
    bounceOpacity: 0.065,
    shadowCore: 'rgba(42, 48, 30, 0.28)',
    shadowHalo: 'rgba(74, 88, 56, 0.14)',
    paperGrainOpacity: 0.07,
  },
  // World 3: S.S. Galaxy Noggin (biome id `canyon`) — retro mint-seafoam bridge & warm kraft-brass portholes
  canyon: {
    ambientHex: '#E0D6C0',
    ambientMix: 0.10,
    sunHex: '#FFF0D2',
    sunOpacity: 0.07,
    bounceHex: '#9EC2BA',
    bounceOpacity: 0.06,
    shadowCore: 'rgba(34, 48, 52, 0.28)',
    shadowHalo: 'rgba(66, 94, 98, 0.14)',
    paperGrainOpacity: 0.065,
  },
  // World 4: Planet Noggin-9 (biome id `peaks`) — dusty periwinkle sky, mint crystal glow, moonstone floor
  peaks: {
    ambientHex: '#D8CEF2',
    ambientMix: 0.12,
    sunHex: '#F3EEFF',
    sunOpacity: 0.075,
    bounceHex: '#A8D8CE',
    bounceOpacity: 0.06,
    shadowCore: 'rgba(54, 38, 86, 0.28)',
    shadowHalo: 'rgba(98, 76, 138, 0.15)',
    paperGrainOpacity: 0.07,
  },
  // World 5: Overlord's Citadel (`summit`) — starlit amethyst stained glass, burnished gold mullions, parchment stone
  summit: {
    ambientHex: '#D7C3EC',
    ambientMix: 0.13,
    sunHex: '#FBE8B8',
    sunOpacity: 0.08,
    bounceHex: '#CBB38E',
    bounceOpacity: 0.065,
    shadowCore: 'rgba(42, 26, 68, 0.30)',
    shadowHalo: 'rgba(84, 58, 118, 0.16)',
    paperGrainOpacity: 0.075,
  },
};

/* -------------------------------------------------------------------------- */
/* Warm Parchment & Gouache Battle-Wear Palette (Way 1)                       */
/* -------------------------------------------------------------------------- */

export const STORYBOOK_BATTLE_WEAR: {
  ink: string;
  gauzeFill: string;
  gauzeFold: string;
  gauzeCross: string;
  plasterFill: string;
  plasterPad: string;
  plasterAlt: string;
  sweatFill: string;
  sweatGlint: string;
} = {
  ink: STORYBOOK_INK,
  gauzeFill: '#FAF3E3',
  gauzeFold: '#D8C7AB',
  gauzeCross: '#D65A50',
  plasterFill: '#E8C98F',
  plasterPad: '#C68B45',
  plasterAlt: '#F2DEC0',
  sweatFill: '#7CC9E8',
  sweatGlint: '#FFF8EC',
};

/* -------------------------------------------------------------------------- */
/* Stage Coherence Art-Direction Veto Checklist (Way 10)                      */
/* -------------------------------------------------------------------------- */

export const STORYBOOK_VETO_RULES: readonly string[] = [
  'Warm espresso ink (#342119 / #261710) on every hero, cosmetic, and battle-wear contour — zero cold #000000 or #383838 slate strokes.',
  'Matte pastel gouache shading everywhere — zero glossy plastic vinyl highlights on fur, fabric, or hats (reserve crisp specular glints strictly for eyes and glass lenses).',
  'Smooth continuous die-cut cardstock rim (#FDFBF7 + #D4BE9B kraft bevel) behind the full outer silhouette with zero internal white seams slicing across neck, ears, or arms.',
  'Warm biome-tinted contact shadows stay live-coupled to skeletal hops and lunges — never frozen or cold neutral slate.',
  'Battle-stage heroes inherit 8–14% biome ambient light and sit beneath one shared stage sunlight veil + 6fps boiling cold-press paper grain alongside alien standees.',
  'Battle-stage heroes stand in a natural 3/4 RIGHT combat stance facing the enemy with synchronized face-plane, eyewear, outfit, cape, and arm yaw parallax.',
  'Combat rigs step pose commits on 16/20/8fps storybook cadence while keeping root hops/lunges silky at 60fps and snapping cleanly on Sakurai impact holds.',
  'Battle-wear bandages, gauze, plasters, and sweat drops use warm parchment/kraft gouache fills and stay bone-parented to the skeletal head and torso.',
  '#121212 Silhouette Audit remains 100% pure — die-cut rims, pigment pooling, biome grading, and warm shadows disable completely when silhouette=true.',
];

/* -------------------------------------------------------------------------- */
/* Pure Hex Blending & Memoization-Safe Biome Palette Grading                 */
/* -------------------------------------------------------------------------- */

function parseRgbHex(raw: string): [number, number, number] | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('#')) return null;
  const hex = trimmed.slice(1);
  if (hex.length === 3) {
    const r = parseInt(hex[0] + hex[0], 16);
    const g = parseInt(hex[1] + hex[1], 16);
    const b = parseInt(hex[2] + hex[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  if (hex.length === 6) {
    const n = parseInt(hex, 16);
    return Number.isNaN(n) ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return null;
}

function formatRgbHex(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `#${((1 << 24) | (cr << 16) | (cg << 8) | cb).toString(16).slice(1).toUpperCase()}`;
}

/**
 * Linearly blends two `#RGB`/`#RRGGBB` hex colors by `t` in `[0, 1]`.
 * Non-hex inputs (`rgba(...)`, `'none'`, `'transparent'`, `url(...)`, etc.) pass through untouched.
 */
export function lerpHexColor(fromHex: string, toHex: string, t: number): string {
  if (!Number.isFinite(t) || t <= 0) return fromHex;
  const a = parseRgbHex(fromHex);
  const b = parseRgbHex(toHex);
  if (!a || !b) return fromHex;
  const k = Math.min(1, t);
  return formatRgbHex(
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  );
}

/** Gently pulls a hex swatch toward the active biome's ambient light (`8–14%` default). */
export function gradeHexTowardBiome(hex: string, biomeId: BiomeId | undefined, strength?: number): string {
  if (!biomeId) return hex;
  const lighting = BIOME_LIGHTING[biomeId];
  if (!lighting) return hex;
  const mix = strength !== undefined ? Math.max(0, Math.min(1, strength)) : lighting.ambientMix;
  return lerpHexColor(hex, lighting.ambientHex, mix);
}

/**
 * Grades a playable fighter's `CharacterPalette` into the active biome's ambient air.
 * Preserves referential identity when `biomeId` is undefined or unknown.
 */
export function gradeCharacterPaletteForBiome(
  palette: CharacterPalette,
  biomeId: BiomeId | undefined,
): CharacterPalette {
  if (!biomeId) return palette;
  const lighting = BIOME_LIGHTING[biomeId];
  if (!lighting) return palette;
  const mix = lighting.ambientMix;
  const litMix = Math.min(0.18, mix * 1.15);
  const shadowMix = mix * 0.85;
  const inkMix = mix * 0.22;
  const grade = (hex: string, m = mix) => lerpHexColor(hex, lighting.ambientHex, m);

  return {
    ...palette,
    lit: grade(palette.lit, litMix),
    base: grade(palette.base, mix),
    shadow: grade(palette.shadow, shadowMix),
    secondaryLit: grade(palette.secondaryLit, litMix),
    secondary: grade(palette.secondary, mix),
    secondaryShadow: grade(palette.secondaryShadow, shadowMix),
    accent: grade(palette.accent, mix * 0.9),
    marking: grade(palette.marking, mix * 0.85),
    cheek: grade(palette.cheek, mix * 0.7),
    ...(palette.iris !== undefined ? { iris: grade(palette.iris, mix * 0.35) } : {}),
    ...(palette.lidFill !== undefined ? { lidFill: grade(palette.lidFill, mix) } : {}),
    stroke: grade(palette.stroke, inkMix),
  };
}

/**
 * Grades an equipped cosmetic's `CosmeticColorSet` into the active biome's ambient air.
 * Preserves referential identity when `biomeId` is undefined or unknown.
 */
export function gradeCosmeticColorsForBiome(
  colors: CosmeticColorSet,
  biomeId: BiomeId | undefined,
): CosmeticColorSet {
  if (!biomeId) return colors;
  const lighting = BIOME_LIGHTING[biomeId];
  if (!lighting) return colors;
  const mix = lighting.ambientMix;
  const grade = (hex: string, m = mix) => lerpHexColor(hex, lighting.ambientHex, m);

  return {
    primary: grade(colors.primary, mix),
    secondary: grade(colors.secondary, mix),
    accent: grade(colors.accent, mix * 0.9),
    ...(colors.stroke !== undefined ? { stroke: grade(colors.stroke, mix * 0.22) } : {}),
  };
}
