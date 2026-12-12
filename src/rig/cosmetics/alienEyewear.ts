import { CosmeticItemDef, RigShapeSpec } from '../types';
import {
  buildLensGlintLayer,
  computeEyewearFit,
  eyeGroup,
  HIGHLIGHT,
  INK,
  lensShadow,
  lighten,
  makePlushOrb,
  makeTone,
  NSHAPES_ORANGE,
  NSHAPES_PINK,
  r2,
  symmetricTempleArms,
  triShapeBolt,
  triShapeTriangle,
} from './shading';

/* -------------------------------------------------------------------------- */
/* 10 New Alien Invasion Eyewear Items (Game / Alien Tech / Earth Salvage)    */
/* -------------------------------------------------------------------------- */

export const ALIEN_EYEWEAR: readonly CosmeticItemDef[] = [
  /* 1. GOLD-CARD COIN LOUPE (1-8 Bling-Digger) ----------------------------- */
  {
    id: 'golden_coin_monocle',
    name: 'Gold-Card Coin Loupe',
    slot: 'eyewear',
    tagline: 'Brass jeweler magnifier gleaming with a floating Gold-Card glint.',
    category: 'NShapes Game',
    icon: 'lorc/crown-coin',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#DDA33A', // Warm antique jeweler brass
      secondary: '#F8E69A', // Honey-gold magnifier glass
      accent: '#8E5322', // Burnished bronze bezel rivets
      stroke: INK,
    },
    swatches: [
      {
        id: 'gold_card_brass',
        name: 'Gold-Card Brass',
        colors: { primary: '#DDA33A', secondary: '#F8E69A', accent: '#8E5322', stroke: INK },
      },
      {
        id: 'mint_treasure',
        name: 'Vault Mint',
        colors: { primary: '#C59A4B', secondary: '#BEECE2', accent: '#3F6E65', stroke: INK },
      },
      {
        id: 'rose_jeweler',
        name: 'Rose Copper',
        colors: { primary: '#C97B6D', secondary: '#FBE5DC', accent: '#7D3E36', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.0, lensHeight: 13.0 });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.54);
      const claspX = r2(rc.x + rad + 1.1);
      const claspY = r2(rc.y + 0.8);

      return eyeGroup(fit, [
        lensShadow(rc.x, rc.y + rad + 1.0, rad * 0.72, 1.0, 0.16),
        // Delicate beaded coin-chain looping off the right temple
        {
          kind: 'path',
          d: `M ${claspX} ${claspY} C ${r2(claspX + 3.2)} ${r2(claspY + 4.0)}, ${r2(claspX + 0.6)} ${r2(claspY + 8.6)}, ${r2(claspX - 3.6)} ${r2(claspY + 11.0)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.2,
          dashArray: '1.6 1.8',
        },
        {
          kind: 'path',
          d: `M ${claspX} ${claspY} C ${r2(claspX + 3.2)} ${r2(claspY + 4.0)}, ${r2(claspX + 0.6)} ${r2(claspY + 8.6)}, ${r2(claspX - 3.6)} ${r2(claspY + 11.0)}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.1,
          dashArray: '1.6 1.8',
          skipInSilhouette: true,
        },
        // Chunky jeweler loupe outer barrel ring
        {
          kind: 'circle',
          cx: rc.x,
          cy: rc.y,
          r: r2(rad + 1.3),
          gradient: makeTone(colors.primary, 0.24, 0.22),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Inner warm translucent gold magnifying glass lens
        {
          kind: 'circle',
          cx: rc.x,
          cy: rc.y,
          r: r2(rad - 1.1),
          fill: colors.secondary,
          opacity: 0.44,
          stroke: ink,
          strokeWidth: 1.3,
        },
        // Jeweler side adjustment knob + rivets
        {
          kind: 'rect',
          x: r2(rc.x + rad + 0.2),
          y: r2(rc.y - 1.5),
          width: 2.4,
          height: 3.0,
          rx: 0.9,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.2,
        },
        { kind: 'circle', cx: rc.x, cy: r2(rc.y - rad - 0.1), r: 0.75, fill: colors.accent, skipInSilhouette: true },
        { kind: 'circle', cx: rc.x, cy: r2(rc.y + rad + 0.1), r: 0.75, fill: colors.accent, skipInSilhouette: true },
        // Floating tiny golden coin glint tucked on upper outer edge
        {
          kind: 'circle',
          cx: r2(rc.x + rad * 0.72),
          cy: r2(rc.y - rad * 0.72),
          r: 2.2,
          radialGradient: makePlushOrb(colors.primary, 0.42, 0.18),
          stroke: ink,
          strokeWidth: 1.15,
        },
        { kind: 'sparkle', cx: r2(rc.x + rad * 0.72), cy: r2(rc.y - rad * 0.72), r: 1.35, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x + sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.2) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.0, lensHeight: 13.0 });
      return buildLensGlintLayer(fit, colors.secondary, false);
    },
  },

  /* 2. TRI-LENS XENOLOGY GOGGLES (3-3 Drone-Ant Bip) ----------------------- */
  {
    id: 'alien_scanner_goggles',
    name: 'Tri-Lens Xenology Goggles',
    slot: 'eyewear',
    tagline: 'Quirky three-lens brass-and-mint goggles built for extra eyeballs.',
    category: 'Alien Tech',
    icon: 'lorc/spectacle-lenses',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#B56E34', // Warm weathered alien-brass rims
      secondary: '#8BD8DC', // Glowing mint-cyan scanner glass
      accent: '#4E5866', // Riveted strap leather
      stroke: INK,
    },
    swatches: [
      {
        id: 'brass_mint',
        name: 'Brass & Mint',
        colors: { primary: '#B56E34', secondary: '#8BD8DC', accent: '#4E5866', stroke: INK },
      },
      {
        id: 'copper_amber',
        name: 'Canyon Copper',
        colors: { primary: '#BA6144', secondary: '#F3D27A', accent: '#5A4336', stroke: INK },
      },
      {
        id: 'pewter_lavender',
        name: 'Observatory Pewter',
        colors: { primary: '#8F9AA6', secondary: '#CFAEE8', accent: '#3F4652', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 11.4,
        lensHeight: 10.6,
        bridgeOffsetRatio: -0.04,
        templeOffsetRatio: -0.05,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, centerX: cx, centerY: cy } = fit;
      const rad = 5.2;
      const topR = 3.7;
      const topY = r2(cy - 5.4);

      const makeLens = (lx: number, ly: number, r: number): readonly RigShapeSpec[] => [
        {
          kind: 'circle',
          cx: r2(lx),
          cy: r2(ly),
          r: r2(r + 1.25),
          gradient: makeTone(colors.primary, 0.24, 0.22),
          stroke: ink,
          strokeWidth: 1.9,
        },
        {
          kind: 'circle',
          cx: r2(lx),
          cy: r2(ly),
          r: r2(r - 0.5),
          fill: colors.secondary,
          opacity: 0.58,
          stroke: ink,
          strokeWidth: 1.15,
        },
        {
          kind: 'circle',
          cx: r2(lx - r * 0.34),
          cy: r2(ly - r * 0.34),
          r: r2(Math.max(0.85, r * 0.22)),
          fill: HIGHLIGHT,
          opacity: 0.85,
          skipInSilhouette: true,
        },
      ];

      return eyeGroup(fit, [
        lensShadow(lc.x, lc.y + rad + 0.9, rad * 0.72),
        lensShadow(rc.x, rc.y + rad + 0.9, rad * 0.72),
        ...symmetricTempleArms(fit, colors.accent, 2.3, ink),
        // Sturdy brass connector bridge + third-lens upper strut
        { kind: 'line', x1: lc.x, y1: cy, x2: rc.x, y2: cy, stroke: ink, strokeWidth: 3.2 },
        { kind: 'line', x1: lc.x, y1: cy, x2: rc.x, y2: cy, stroke: colors.primary, strokeWidth: 1.6 },
        { kind: 'line', x1: cx, y1: cy, x2: cx, y2: topY, stroke: ink, strokeWidth: 2.8 },
        { kind: 'line', x1: cx, y1: cy, x2: cx, y2: topY, stroke: colors.primary, strokeWidth: 1.4 },
        ...makeLens(lc.x, lc.y, rad),
        ...makeLens(rc.x, rc.y, rad),
        ...makeLens(cx, topY, topR),
        // Tiny crosshair dot in the upper third scouting lens
        { kind: 'circle', cx: r2(cx), cy: topY, r: 0.9, fill: ink, opacity: 0.55, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.0) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 11.4, lensHeight: 10.6 });
      return buildLensGlintLayer(fit, HIGHLIGHT);
    },
  },

  /* 3. BARGAIN-TAG SHADES (3-4 Haggler-Zing) ------------------------------- */
  {
    id: 'neon_price_shades',
    name: 'Bargain-Tag Shades',
    slot: 'eyewear',
    tagline: 'Retro neon shades with a giant Earth price tag still dangling off.',
    category: 'Earth Salvage',
    icon: 'lorc/cash',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#46A6B5', // Vintage retro boardwalk teal wraparound
      secondary: '#F5E5A8', // Cream paper flea-market price tag
      accent: '#C95A82', // Dusty berry discount stripe
      stroke: INK,
    },
    swatches: [
      {
        id: 'flea_market_teal',
        name: 'Boardwalk Teal',
        colors: { primary: '#46A6B5', secondary: '#F5E5A8', accent: '#C95A82', stroke: INK },
      },
      {
        id: 'thrift_coral',
        name: 'Thrift Coral',
        colors: { primary: '#D97254', secondary: '#FBF3DC', accent: '#4D8B99', stroke: INK },
      },
      {
        id: 'bargain_plum',
        name: 'Clearance Plum',
        colors: { primary: '#83639E', secondary: '#F7E7B0', accent: '#D87D52', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 13.0,
        lensHeight: 8.2,
        bridgeOffsetRatio: -0.18,
        templeOffsetRatio: -0.18,
      });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 0.8);
      const xR = r2(fit.frameRightX + 0.8);
      const yTop = r2(fit.centerY - 4.4);
      const yBot = r2(fit.centerY + 3.6);
      const cx = fit.centerX;
      const tagX = r2(xR - 0.8);
      const tagY = r2(yBot + 0.6);

      return eyeGroup(fit, [
        lensShadow(cx, yBot + 1.0, (xR - xL) * 0.38, 1.1),
        ...symmetricTempleArms(fit, colors.primary, 2.0, ink),
        // Sleek wraparound retro shades body
        {
          kind: 'path',
          d: `M ${xL} ${r2(yTop + 0.8)} Q ${cx} ${r2(yTop - 1.2)} ${xR} ${r2(yTop + 0.8)} L ${r2(xR - 0.6)} ${r2(yBot - 0.6)} Q ${r2(cx + 4.5)} ${r2(yBot + 0.8)} ${r2(cx + 2.2)} ${r2(yBot - 1.6)} L ${cx} ${r2(yBot - 2.6)} L ${r2(cx - 2.2)} ${r2(yBot - 1.6)} Q ${r2(cx - 4.5)} ${r2(yBot + 0.8)} ${r2(xL + 0.6)} ${r2(yBot - 0.6)} Z`,
          gradient: makeTone(colors.primary, 0.2, 0.24),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Retro berry accent racing stripe along top brow bar
        {
          kind: 'path',
          d: `M ${r2(xL + 1.4)} ${r2(yTop + 1.3)} Q ${cx} ${r2(yTop - 0.2)} ${r2(xR - 1.4)} ${r2(yTop + 1.3)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.7,
          skipInSilhouette: true,
        },
        // Hilarious dangling paper flea-market price tag on string!
        {
          kind: 'path',
          d: `M ${r2(xR - 1.2)} ${r2(yBot - 1.0)} Q ${r2(tagX + 2.2)} ${r2(tagY + 0.8)} ${r2(tagX + 0.6)} ${r2(tagY + 2.4)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.15,
        },
        {
          kind: 'polygon',
          points: `${r2(tagX - 1.2)},${r2(tagY + 2.2)} ${r2(tagX + 2.4)},${r2(tagY + 1.6)} ${r2(tagX + 4.8)},${r2(tagY + 5.8)} ${r2(tagX + 0.6)},${r2(tagY + 7.6)} ${r2(tagX - 1.8)},${r2(tagY + 4.6)}`,
          gradient: makeTone(colors.secondary, 0.12, 0.16),
          stroke: ink,
          strokeWidth: 1.5,
        },
        // Red bargain dot & scribbly "$2" mark on tag
        { kind: 'circle', cx: r2(tagX + 0.8), cy: r2(tagY + 3.2), r: 0.75, fill: colors.accent, skipInSilhouette: true },
        {
          kind: 'line',
          x1: r2(tagX - 0.2),
          y1: r2(tagY + 5.1),
          x2: r2(tagX + 2.8),
          y2: r2(tagY + 4.6),
          stroke: colors.accent,
          strokeWidth: 1.15,
          skipInSilhouette: true,
        },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.0) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.0, lensHeight: 8.2 });
      return buildLensGlintLayer(fit, HIGHLIGHT);
    },
  },

  /* 4. NEON SCUBA SNORKEL MASK (3-5P Hydro-Pinch) -------------------------- */
  {
    id: 'snorkel_brain_mask',
    name: 'Neon Scuba Snorkel Mask',
    slot: 'eyewear',
    tagline: 'Oversized cyan swim goggles and snorkel piped to a bubbly dome.',
    category: 'Earth Salvage',
    icon: 'sbed/water-drop',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#4DAAB8', // Vintage pool-cyan rubber swim mask
      secondary: '#DF7A3B', // Safety tangerine snorkel tube
      accent: '#D8F1F6', // Clear bubbly dive glass
      stroke: INK,
    },
    swatches: [
      {
        id: 'lagoon_diver',
        name: 'Lagoon Diver',
        colors: { primary: '#4DAAB8', secondary: '#DF7A3B', accent: '#D8F1F6', stroke: INK },
      },
      {
        id: 'coral_reef',
        name: 'Coral Reef',
        colors: { primary: '#D46E78', secondary: '#EBC654', accent: '#EAF5F8', stroke: INK },
      },
      {
        id: 'kelp_cove',
        name: 'Kelp Cove',
        colors: { primary: '#5D9473', secondary: '#E38A48', accent: '#E2F4EE', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 13.4,
        lensHeight: 9.8,
        bridgeOffsetRatio: 0,
        templeOffsetRatio: 0,
      });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 1.2);
      const xR = r2(fit.frameRightX + 1.2);
      const yTop = r2(fit.centerY - 5.2);
      const yBot = r2(fit.centerY + 4.4);
      const cx = fit.centerX;
      const snX = r2(xR + 2.2);

      return eyeGroup(fit, [
        lensShadow(cx, yBot + 1.1, (xR - xL) * 0.4, 1.2),
        // Curved orange snorkel tube rising playfully beside right ear!
        {
          kind: 'path',
          d: `M ${r2(xR - 1.0)} ${r2(yBot + 1.6)} C ${r2(snX + 1.6)} ${r2(yBot + 1.4)}, ${r2(snX + 1.8)} ${r2(fit.centerY - 1.5)}, ${r2(snX + 1.4)} ${r2(yTop - 5.6)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 4.8,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: `M ${r2(xR - 1.0)} ${r2(yBot + 1.6)} C ${r2(snX + 1.6)} ${r2(yBot + 1.4)}, ${r2(snX + 1.8)} ${r2(fit.centerY - 1.5)}, ${r2(snX + 1.4)} ${r2(yTop - 5.6)}`,
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.5,
          lineCap: 'round',
        },
        // Snorkel top splash-cap & tiny rising water bubbles
        {
          kind: 'rect',
          x: r2(snX - 0.6),
          y: r2(yTop - 7.4),
          width: 4.0,
          height: 2.4,
          rx: 1.0,
          fill: colors.primary,
          stroke: ink,
          strokeWidth: 1.3,
        },
        { kind: 'circle', cx: r2(snX + 0.6), cy: r2(yTop - 9.4), r: 1.2, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        // Oversized chunky scuba rubber mask skirt
        {
          kind: 'path',
          d: `M ${r2(xL + 2.2)} ${yTop} L ${r2(xR - 2.2)} ${yTop} Q ${r2(xR + 1.2)} ${yTop} ${r2(xR + 0.8)} ${r2(fit.centerY + 0.6)} Q ${r2(xR + 0.4)} ${r2(yBot + 0.8)} ${r2(xR - 2.6)} ${yBot} L ${r2(cx + 3.2)} ${yBot} Q ${cx} ${r2(yBot - 2.6)} ${r2(cx - 3.2)} ${yBot} L ${r2(xL + 2.6)} ${yBot} Q ${r2(xL - 0.4)} ${r2(yBot + 0.8)} ${r2(xL - 0.8)} ${r2(fit.centerY + 0.6)} Q ${r2(xL - 1.2)} ${yTop} ${r2(xL + 2.2)} ${yTop} Z`,
          gradient: makeTone(colors.primary, 0.2, 0.22),
          stroke: ink,
          strokeWidth: 2.2,
        },
        // Wide translucent clear dive lens window (shows Mashimaro eyes right through!)
        {
          kind: 'path',
          d: `M ${r2(xL + 3.2)} ${r2(yTop + 1.6)} L ${r2(xR - 3.2)} ${r2(yTop + 1.6)} Q ${r2(xR - 1.0)} ${r2(yTop + 1.8)} ${r2(xR - 1.2)} ${r2(yBot - 1.6)} L ${r2(cx + 2.6)} ${r2(yBot - 1.6)} Q ${cx} ${r2(yBot - 3.8)} ${r2(cx - 2.6)} ${r2(yBot - 1.6)} L ${r2(xL + 1.2)} ${r2(yBot - 1.6)} Q ${r2(xL + 1.0)} ${r2(yTop + 1.8)} ${r2(xL + 3.2)} ${r2(yTop + 1.6)} Z`,
          fill: colors.accent,
          opacity: 0.42,
          stroke: ink,
          strokeWidth: 1.4,
        },
        // Snorkel side buckle clip
        {
          kind: 'rect',
          x: r2(xR - 0.4),
          y: r2(fit.centerY - 1.8),
          width: 3.2,
          height: 3.4,
          rx: 0.9,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.3,
        },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.8 });
      return buildLensGlintLayer(fit, HIGHLIGHT);
    },
  },

  /* 5. MULTIPLIER SCOUTER VISOR (4-1 Wave-Surfer Vex) ---------------------- */
  {
    id: 'combo_meter_visor',
    name: 'Multiplier Scouter Visor',
    slot: 'eyewear',
    tagline: 'Translucent tangerine holographic lens locked onto ×3 combos.',
    category: 'NShapes Game',
    icon: 'delapouite/eye-target',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#E07434', // Warm tangerine scouter hologram glass
      secondary: '#F8DFC0', // Cream holographic targeting reticle
      accent: '#46505E', // Matte slate ear-piece comm housing
      stroke: INK,
    },
    swatches: [
      {
        id: 'combo_tangerine',
        name: 'Combo Tangerine',
        colors: { primary: '#E07434', secondary: '#F8DFC0', accent: '#46505E', stroke: INK },
      },
      {
        id: 'overdrive_sky',
        name: 'Overdrive Blue',
        colors: { primary: '#4498CC', secondary: '#DEF4FA', accent: '#46505E', stroke: INK },
      },
      {
        id: 'berry_scouter',
        name: 'Berry Pulse',
        colors: { primary: '#C45B82', secondary: '#FBE0EB', accent: '#4A3E54', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.2 });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rx = r2(rc.x);
      const ry = r2(rc.y);
      const earX = r2(fit.rightTempleEndX - 2.6);

      return eyeGroup(fit, [
        lensShadow(rx, ry + 5.2, 5.4, 1.0, 0.15),
        // Chunky sci-fi ear-mount comm pod on right temple
        {
          kind: 'rect',
          x: r2(earX - 1.6),
          y: r2(ry - 3.6),
          width: 4.4,
          height: 7.2,
          rx: 1.8,
          gradient: makeTone(colors.accent, 0.22, 0.2),
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Tiny status indicator dot + stub antenna on ear pod
        { kind: 'circle', cx: r2(earX + 0.6), cy: r2(ry - 1.2), r: 1.0, fill: colors.primary, skipInSilhouette: true },
        { kind: 'line', x1: r2(earX + 0.8), y1: r2(ry - 3.6), x2: r2(earX + 2.0), y2: r2(ry - 6.8), stroke: ink, strokeWidth: 1.6 },
        { kind: 'circle', cx: r2(earX + 2.0), cy: r2(ry - 7.0), r: 1.1, fill: colors.primary, stroke: ink, strokeWidth: 1.0 },
        // Sleek chamfered single-eye translucent holographic scouter screen
        {
          kind: 'polygon',
          points: `${r2(rx - 6.8)},${r2(ry - 3.4)} ${r2(earX - 1.2)},${r2(ry - 4.2)} ${r2(earX - 1.2)},${r2(ry + 3.4)} ${r2(rx - 4.8)},${r2(ry + 4.4)} ${r2(rx - 7.4)},${r2(ry + 1.8)}`,
          fill: colors.primary,
          opacity: 0.68,
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Crisp geometric targeting reticle + mini "x3" ticks inside lens
        { kind: 'circle', cx: rx, cy: ry, r: 2.8, fill: 'none', stroke: colors.secondary, strokeWidth: 1.1, opacity: 0.9, skipInSilhouette: true },
        {
          kind: 'path',
          d: `M ${r2(rx - 4.4)} ${ry} L ${r2(rx - 2.6)} ${ry} M ${r2(rx + 2.6)} ${ry} L ${r2(rx + 4.4)} ${ry} M ${rx} ${r2(ry - 3.6)} L ${rx} ${r2(ry - 2.4)}`,
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.05,
          opacity: 0.88,
          skipInSilhouette: true,
        },
        // Power-level bar segments along bottom edge of scouter
        { kind: 'rect', x: r2(rx - 4.8), y: r2(ry + 2.2), width: 2.0, height: 1.1, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true },
        { kind: 'rect', x: r2(rx - 2.2), y: r2(ry + 2.2), width: 2.0, height: 1.1, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true },
        { kind: 'rect', x: r2(rx + 0.4), y: r2(ry + 2.2), width: 2.0, height: 1.1, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x + sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.0) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.2 });
      return buildLensGlintLayer(fit, colors.secondary, false);
    },
  },

  /* 6. MIRROR-SHARD PRISM LENS (4-2 Hyper-Buzz) ---------------------------- */
  {
    id: 'mirror_shard_monocle',
    name: 'Mirror-Shard Prism Lens',
    slot: 'eyewear',
    tagline: 'Faceted crystal monocle refracting twin glowing card echoes.',
    category: 'NShapes Game',
    icon: 'lorc/mirror-mirror',
    free: true,
    physics: 'floating',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#CFEAF5', // Ice-crystal faceted lens
      secondary: '#E292B2', // Soft rose prismatic glint
      accent: '#919EAA', // Brushed silver hex bezel
      stroke: INK,
    },
    swatches: [
      {
        id: 'prism_frost',
        name: 'Prism Frost',
        colors: { primary: '#CFEAF5', secondary: '#E292B2', accent: '#919EAA', stroke: INK },
      },
      {
        id: 'amber_echo',
        name: 'Amber Echo',
        colors: { primary: '#F7E7B8', secondary: '#76BFD4', accent: '#B88946', stroke: INK },
      },
      {
        id: 'amethyst_mirror',
        name: 'Amethyst Mirror',
        colors: { primary: '#E2D4F4', secondary: '#80CBC4', accent: '#7E6A96', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 12.6 });
      const ink = colors.stroke ?? INK;
      const lc = fit.leftCenter;
      const r = 6.2;
      const hexPts = (cx: number, cy: number, rad: number) => {
        const pts: string[] = [];
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          pts.push(`${r2(cx + Math.cos(a) * rad)},${r2(cy + Math.sin(a) * rad)}`);
        }
        return pts.join(' ');
      };

      return eyeGroup(fit, [
        lensShadow(lc.x, lc.y + r + 0.9, r * 0.7, 0.95, 0.14),
        // Delicate silver ear-hook curling off left cheek
        {
          kind: 'path',
          d: `M ${r2(lc.x - r)} ${lc.y} Q ${r2(fit.templeEndX + 1.8)} ${r2(lc.y - 0.8)} ${r2(fit.templeEndX + 2.4)} ${r2(lc.y + 3.2)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.3,
        },
        {
          kind: 'path',
          d: `M ${r2(lc.x - r)} ${lc.y} Q ${r2(fit.templeEndX + 1.8)} ${r2(lc.y - 0.8)} ${r2(fit.templeEndX + 2.4)} ${r2(lc.y + 3.2)}`,
          fill: 'none',
          stroke: colors.accent,
          strokeWidth: 1.2,
          skipInSilhouette: true,
        },
        // Outer silver hex bezel
        {
          kind: 'polygon',
          points: hexPts(lc.x, lc.y, r + 1.1),
          gradient: makeTone(colors.accent, 0.28, 0.2),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Translucent faceted crystal hex pane
        {
          kind: 'polygon',
          points: hexPts(lc.x, lc.y, r - 0.8),
          fill: colors.primary,
          opacity: 0.56,
          stroke: ink,
          strokeWidth: 1.2,
        },
        // Prismatic rose facet wedge + crisp mirror reflection diagonal
        {
          kind: 'polygon',
          points: `${r2(lc.x)},${r2(lc.y - r + 0.8)} ${r2(lc.x + r * 0.72)},${r2(lc.y - r * 0.36)} ${r2(lc.x)},${r2(lc.y + 0.4)}`,
          fill: colors.secondary,
          opacity: 0.52,
          skipInSilhouette: true,
        },
        {
          kind: 'line',
          x1: r2(lc.x - 2.6),
          y1: r2(lc.y + 2.8),
          x2: r2(lc.x + 2.6),
          y2: r2(lc.y - 2.8),
          stroke: HIGHLIGHT,
          strokeWidth: 1.35,
          opacity: 0.85,
          skipInSilhouette: true,
        },
        // Floating twin crystal sparkle outside upper-left edge
        { kind: 'sparkle', cx: r2(lc.x - r - 1.2), cy: r2(lc.y - r * 0.6), r: 2.0, fill: colors.secondary, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x - sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 12.6 });
      return buildLensGlintLayer(fit, HIGHLIGHT, true);
    },
  },

  /* 7. CRYO-HAWK TARGETING VISOR (4-3 Orbit-Vulture) ----------------------- */
  {
    id: 'hover_drone_visor',
    name: 'Cryo-Hawk Targeting Visor',
    slot: 'eyewear',
    tagline: 'Glowing electric-blue triangle scanner locked onto stray points.',
    category: 'Alien Tech',
    icon: 'delapouite/triangle-target',
    free: true,
    physics: 'rigid',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#2A89C9', // Crisp Cryo-Hawk cerulean blue shield
      secondary: '#BBE4FA', // Ice-blue HUD wireframe glow
      accent: '#374252', // Slate stealth chassis
      stroke: INK,
    },
    swatches: [
      {
        id: 'cryo_cerulean',
        name: 'Cryo Cerulean',
        colors: { primary: '#2A89C9', secondary: '#BBE4FA', accent: '#374252', stroke: INK },
      },
      {
        id: 'solar_hawk',
        name: 'Solar Hawk',
        colors: { primary: '#D97C3A', secondary: '#FCE6B8', accent: '#423934', stroke: INK },
      },
      {
        id: 'aurora_mint',
        name: 'Aurora Mint',
        colors: { primary: '#4AA69B', secondary: '#D0F5EE', accent: '#35454A', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 13.4,
        lensHeight: 9.6,
        bridgeOffsetRatio: 0,
        templeOffsetRatio: -0.04,
      });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 1.8);
      const xR = r2(fit.frameRightX + 1.8);
      const cx = fit.centerX;
      const cy = fit.centerY;
      const yTop = r2(cy - 4.8);
      const yBot = r2(cy + 4.8);

      return eyeGroup(fit, [
        lensShadow(cx, yBot + 0.9, (xR - xL) * 0.34, 1.05, 0.16),
        // Swept stealth-wing temple brackets
        { kind: 'path', d: `M ${xL} ${cy} L ${fit.templeEndX} ${r2(cy - 1.2)}`, fill: 'none', stroke: ink, strokeWidth: 3.8 },
        { kind: 'path', d: `M ${xL} ${cy} L ${fit.templeEndX} ${r2(cy - 1.2)}`, fill: 'none', stroke: colors.accent, strokeWidth: 2.0 },
        { kind: 'path', d: `M ${xR} ${cy} L ${fit.rightTempleEndX} ${r2(cy - 1.2)}`, fill: 'none', stroke: ink, strokeWidth: 3.8 },
        { kind: 'path', d: `M ${xR} ${cy} L ${fit.rightTempleEndX} ${r2(cy - 1.2)}`, fill: 'none', stroke: colors.accent, strokeWidth: 2.0 },
        // Sharp swept inverted-triangle hawk visor shield!
        {
          kind: 'polygon',
          points: `${xL},${r2(yTop + 0.4)} ${cx},${r2(yTop - 1.4)} ${xR},${r2(yTop + 0.4)} ${r2(xR - 2.6)},${r2(yBot - 0.6)} ${cx},${r2(yBot + 1.2)} ${r2(xL + 2.6)},${r2(yBot - 0.6)}`,
          gradient: makeTone(colors.primary, 0.22, 0.24),
          opacity: 0.8,
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Glowing center triangle lock-on glyph + chevron scanlines
        triShapeTriangle(cx, cy + 0.4, 2.7, colors.secondary, ink, 0.95),
        {
          kind: 'path',
          d: `M ${r2(xL + 4.0)} ${r2(cy - 0.6)} L ${r2(cx - 4.6)} ${r2(cy - 0.6)} M ${r2(cx + 4.6)} ${r2(cy - 0.6)} L ${r2(xR - 4.0)} ${r2(cy - 0.6)}`,
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.35,
          opacity: 0.9,
          skipInSilhouette: true,
        },
        { kind: 'rim', d: `M ${r2(xL + 3.2)} ${r2(yTop + 1.4)} L ${r2(cx - 2.0)} ${r2(yTop + 0.3)}`, strokeWidth: 1.35, opacity: 0.72 },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.6 });
      return buildLensGlintLayer(fit, colors.secondary);
    },
  },

  /* 8. ENCORE MASQUERADE VISOR (4-7E2 Octo-Oracle) ------------------------- */
  {
    id: 'encore_theater_mask',
    name: 'Encore Masquerade Visor',
    slot: 'eyewear',
    tagline: 'Sparkling theatrical half-mask built for Encore Curtain Calls.',
    category: 'NShapes Game',
    icon: 'lorc/domino-mask',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#9C3B72', // Velvet berry theater mask
      secondary: '#EBC254', // Gilded antique gold scrollwork & trim
      accent: '#FBF0C4', // Warm stage-light stars
      stroke: INK,
    },
    swatches: [
      {
        id: 'encore_velvet',
        name: 'Encore Velvet',
        colors: { primary: '#9C3B72', secondary: '#EBC254', accent: '#FBF0C4', stroke: INK },
      },
      {
        id: 'midnight_opera',
        name: 'Midnight Opera',
        colors: { primary: '#495287', secondary: '#EBC254', accent: '#C6E7F5', stroke: INK },
      },
      {
        id: 'emerald_gala',
        name: 'Emerald Gala',
        colors: { primary: '#487E6B', secondary: '#EBC254', accent: '#F9E6C8', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, {
        lensWidth: 12.6,
        lensHeight: 9.8,
        bridgeOffsetRatio: -0.05,
        templeOffsetRatio: -0.1,
      });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, centerX: cx, centerY: cy } = fit;
      const xL = r2(fit.frameLeftX - 3.2);
      const xR = r2(fit.frameRightX + 3.2);
      const yTop = r2(cy - 5.2);
      const yBot = r2(cy + 4.8);

      return eyeGroup(fit, [
        lensShadow(cx, yBot + 0.8, (xR - xL) * 0.36, 1.0, 0.16),
        // Sweeping winged domino masquerade mask frame with graceful upswept outer points!
        {
          kind: 'path',
          d: `M ${xL} ${r2(yTop - 1.6)} C ${r2(lc.x - 2.0)} ${r2(yTop - 2.2)}, ${r2(cx - 2.6)} ${r2(yTop + 1.2)}, ${cx} ${r2(yTop + 1.8)} C ${r2(cx + 2.6)} ${r2(yTop + 1.2)}, ${r2(rc.x + 2.0)} ${r2(yTop - 2.2)}, ${xR} ${r2(yTop - 1.6)} C ${r2(xR - 0.8)} ${r2(cy + 2.6)}, ${r2(rc.x + 1.4)} ${r2(yBot + 0.8)}, ${r2(cx + 3.2)} ${r2(yBot - 1.0)} L ${cx} ${r2(yBot - 2.4)} L ${r2(cx - 3.2)} ${r2(yBot - 1.0)} C ${r2(lc.x - 1.4)} ${r2(yBot + 0.8)}, ${r2(xL + 0.8)} ${r2(cy + 2.6)}, ${xL} ${r2(yTop - 1.6)} Z`,
          gradient: makeTone(colors.primary, 0.2, 0.24),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Gold ornate inner eye cutouts (translucent warm cream inner rims so cute character eyes peek brightly!)
        { kind: 'ellipse', cx: lc.x, cy: lc.y, rx: 4.5, ry: 3.1, fill: HIGHLIGHT, opacity: 0.22, stroke: colors.secondary, strokeWidth: 1.55 },
        { kind: 'ellipse', cx: rc.x, cy: rc.y, rx: 4.5, ry: 3.1, fill: HIGHLIGHT, opacity: 0.22, stroke: colors.secondary, strokeWidth: 1.55 },
        // Center gilded diamond crest & wing-tip stars
        {
          kind: 'polygon',
          points: `${cx},${r2(yTop - 1.0)} ${r2(cx + 2.1)},${r2(yTop + 1.8)} ${cx},${r2(yTop + 4.4)} ${r2(cx - 2.1)},${r2(yTop + 1.8)}`,
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.15,
        },
        { kind: 'sparkle', cx: r2(xL + 2.6), cy: r2(yTop + 0.2), r: 2.0, fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
        { kind: 'sparkle', cx: r2(xR - 2.6), cy: r2(yTop + 0.2), r: 2.0, fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
      ]);
    },
  },

  /* 9. PSYCHIC THIRD-EYE GEM (4-9 Oracle Cyclo-Vox) ------------------------ */
  {
    id: 'psychic_third_eye',
    name: 'Psychic Third-Eye Gem',
    slot: 'eyewear',
    tagline: 'Floating golden-rimmed third eye peering straight through card backs.',
    category: 'Alien Tech',
    icon: 'lorc/third-eye',
    free: true,
    physics: 'floating',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#EBC254', // Mystical golden eye bezel
      secondary: '#B28AD8', // Pastel psychic lavender iris & lashes
      accent: HIGHLIGHT, // Luminous sclera & star glint
      stroke: INK,
    },
    swatches: [
      {
        id: 'oracle_gold',
        name: 'Oracle Lavender',
        colors: { primary: '#EBC254', secondary: '#B28AD8', accent: HIGHLIGHT, stroke: INK },
      },
      {
        id: 'astral_teal',
        name: 'Astral Mint',
        colors: { primary: '#EBC254', secondary: '#66B8B0', accent: HIGHLIGHT, stroke: INK },
      },
      {
        id: 'rose_seer',
        name: 'Rose Seer',
        colors: { primary: '#DF9B68', secondary: '#CF7496', accent: HIGHLIGHT, stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.0, lensHeight: 9.0 });
      const ink = colors.stroke ?? INK;
      const cx = fit.centerX;
      // Sits gracefully centered on the forehead above the eye line (`y ≈ 35..36`)
      const ey = r2(fit.centerY - 6.8);

      return eyeGroup(fit, [
        // Subtle psychic aura glow behind forehead eye
        {
          kind: 'circle',
          cx,
          cy: ey,
          r: 8.6,
          radialGradient: {
            cx: 0.5,
            cy: 0.5,
            r: 0.5,
            stops: [
              { offset: 0, color: colors.secondary, opacity: 0.42 },
              { offset: 0.6, color: colors.primary, opacity: 0.16 },
              { offset: 1, color: colors.primary, opacity: 0 },
            ],
          },
          skipInSilhouette: true,
        },
        // Delicate golden forehead circlet chain curving to temples
        {
          kind: 'path',
          d: `M ${r2(fit.templeEndX + 3.0)} ${r2(ey + 2.6)} Q ${r2(cx - 10)} ${r2(ey + 0.4)} ${r2(cx - 6.8)} ${ey} M ${r2(cx + 6.8)} ${ey} Q ${r2(cx + 10)} ${r2(ey + 0.4)} ${r2(fit.rightTempleEndX - 3.0)} ${r2(ey + 2.6)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.3,
        },
        {
          kind: 'path',
          d: `M ${r2(fit.templeEndX + 3.0)} ${r2(ey + 2.6)} Q ${r2(cx - 10)} ${r2(ey + 0.4)} ${r2(cx - 6.8)} ${ey} M ${r2(cx + 6.8)} ${ey} Q ${r2(cx + 10)} ${r2(ey + 0.4)} ${r2(fit.rightTempleEndX - 3.0)} ${r2(ey + 2.6)}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.15,
          skipInSilhouette: true,
        },
        // Mystical pastel lavender upper eyelashes fanning above the golden eye!
        {
          kind: 'path',
          d: `M ${r2(cx - 4.4)} ${r2(ey - 2.4)} L ${r2(cx - 6.0)} ${r2(ey - 4.6)} M ${cx} ${r2(ey - 3.8)} L ${cx} ${r2(ey - 6.2)} M ${r2(cx + 4.4)} ${r2(ey - 2.4)} L ${r2(cx + 6.0)} ${r2(ey - 4.6)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.2,
          lineCap: 'round',
        },
        {
          kind: 'path',
          d: `M ${r2(cx - 4.4)} ${r2(ey - 2.4)} L ${r2(cx - 6.0)} ${r2(ey - 4.6)} M ${cx} ${r2(ey - 3.8)} L ${cx} ${r2(ey - 6.2)} M ${r2(cx + 4.4)} ${r2(ey - 2.4)} L ${r2(cx + 6.0)} ${r2(ey - 4.6)}`,
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.1,
          lineCap: 'round',
          skipInSilhouette: true,
        },
        // Almond golden bezel + glowing sclera
        {
          kind: 'path',
          d: `M ${r2(cx - 7.8)} ${ey} Q ${cx} ${r2(ey - 6.4)} ${r2(cx + 7.8)} ${ey} Q ${cx} ${r2(ey + 6.4)} ${r2(cx - 7.8)} ${ey} Z`,
          gradient: makeTone(colors.primary, 0.28, 0.2),
          stroke: ink,
          strokeWidth: 1.9,
        },
        {
          kind: 'path',
          d: `M ${r2(cx - 5.9)} ${ey} Q ${cx} ${r2(ey - 4.4)} ${r2(cx + 5.9)} ${ey} Q ${cx} ${r2(ey + 4.4)} ${r2(cx - 5.9)} ${ey} Z`,
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.15,
        },
        // Luminous psychic lavender iris + warm espresso pupil + star glint
        { kind: 'circle', cx, cy: ey, r: 2.65, radialGradient: makePlushOrb(colors.secondary, 0.28, 0.22), stroke: ink, strokeWidth: 1.1 },
        { kind: 'circle', cx, cy: ey, r: 1.25, fill: ink, skipInSilhouette: true },
        { kind: 'circle', cx: r2(cx - 0.9), cy: r2(ey - 0.9), r: 0.7, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
  },

  /* 10. COLLECTOR PRISM MONOCLE (5-4 Viceroy Quill-Star) ------------------- */
  {
    id: 'album_stamp_visor',
    name: 'Collector Prism Monocle',
    slot: 'eyewear',
    tagline: 'Glowing geometric stamp-lens verifying every single trait page.',
    category: 'NShapes Game',
    icon: 'delapouite/post-stamp',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'confident',
    defaultColors: {
      primary: '#E6B242', // Royal gilded collector rim
      secondary: '#4AA0D6', // Electric sky stamp prism
      accent: NSHAPES_PINK, // Berry pink collector stamp
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_collector',
        name: 'Tri-Stamp Gold',
        colors: { primary: '#E6B242', secondary: '#4AA0D6', accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'archivists_pewter',
        name: 'Archivist Pewter',
        colors: { primary: '#B3BCC6', secondary: NSHAPES_ORANGE, accent: '#3F8DC9', stroke: INK },
      },
      {
        id: 'royal_plum',
        name: 'Viceroy Plum',
        colors: { primary: '#CFA052', secondary: '#9B6EC4', accent: '#DF7438', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 12.8 });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rad = 6.2;

      return eyeGroup(fit, [
        lensShadow(rc.x, rc.y + rad + 0.9, rad * 0.72, 0.95, 0.15),
        // Gilded temple filigree arm on right cheek
        {
          kind: 'path',
          d: `M ${r2(rc.x + rad)} ${rc.y} L ${r2(fit.rightTempleEndX - 2.6)} ${r2(rc.y - 0.6)} Q ${r2(fit.rightTempleEndX - 1.8)} ${r2(rc.y + 1.8)} ${r2(fit.rightTempleEndX - 3.4)} ${r2(rc.y + 3.4)}`,
          fill: 'none',
          stroke: ink,
          strokeWidth: 2.5,
        },
        {
          kind: 'path',
          d: `M ${r2(rc.x + rad)} ${rc.y} L ${r2(fit.rightTempleEndX - 2.6)} ${r2(rc.y - 0.6)} Q ${r2(fit.rightTempleEndX - 1.8)} ${r2(rc.y + 1.8)} ${r2(fit.rightTempleEndX - 3.4)} ${r2(rc.y + 3.4)}`,
          fill: 'none',
          stroke: colors.primary,
          strokeWidth: 1.3,
          skipInSilhouette: true,
        },
        // Outer postage-stamp scalloped gold bezel ring
        {
          kind: 'circle',
          cx: rc.x,
          cy: rc.y,
          r: r2(rad + 1.15),
          gradient: makeTone(colors.primary, 0.28, 0.2),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Translucent prism glass lens
        {
          kind: 'circle',
          cx: rc.x,
          cy: rc.y,
          r: r2(rad - 0.9),
          fill: lighten(colors.secondary, 0.55),
          opacity: 0.42,
          stroke: ink,
          strokeWidth: 1.15,
        },
        // Three iconic NShapes stamp emblems mounted around the bezel rim!
        // Top-left: Orange Circle stamp
        { kind: 'circle', cx: r2(rc.x - 4.4), cy: r2(rc.y - 4.6), r: 1.75, fill: NSHAPES_ORANGE, stroke: ink, strokeWidth: 1.0 },
        // Top-right: Blue Triangle stamp
        triShapeTriangle(rc.x + 4.8, rc.y - 4.4, 1.85, colors.secondary, ink, 0.95),
        // Bottom-right: Pink Bolt stamp
        triShapeBolt(rc.x + 4.8, rc.y + 4.6, 2.0, colors.accent, ink, 0.95),
        // Subtle prism sheen
        {
          kind: 'path',
          d: `M ${r2(rc.x - 3.2)} ${r2(rc.y - 1.0)} A 3.6 3.6 0 0 1 ${r2(rc.x - 0.6)} ${r2(rc.y - 3.4)}`,
          fill: 'none',
          stroke: HIGHLIGHT,
          strokeWidth: 1.3,
          opacity: 0.85,
          skipInSilhouette: true,
        },
      ]);
    },
    animatedMode: 'lens_glint',
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x + sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 12.8 });
      return buildLensGlintLayer(fit, HIGHLIGHT, false);
    },
  },
];
