import type { CosmeticItemDef, RigShapeSpec } from '../types';
import {
  HIGHLIGHT, INK, TRIOEVO_ORANGE, TRIOEVO_PINK, buildLensGlintLayer, circle, computeEyewearFit,
  defineCosmetic, ellipse, eyewearGroup, lensShadow, lighten, line, makePlushOrb, makeTone, path,
  poly, r2, radGrad, rect, rim, sparkle, strokePath, swatch, symmetricTempleArms, triShapeBolt,
  triShapeTriangle,
} from '../shapeDsl';

export const ALIEN_EYEWEAR: readonly CosmeticItemDef[] = [
  /* 1. GOLD-CARD COIN LOUPE (1-8 Bling-Digger) ----------------------------- */
  defineCosmetic({
    id: 'golden_coin_monocle', name: 'Gold-Card Coin Loupe', slot: 'eyewear', category: 'TrioEvo Game', icon: 'lorc/crown-coin',
    tagline: 'Brass jeweler magnifier gleaming with a floating Gold-Card glint.', physics: 'bouncy', previewEmotion: 'aha_hint', animatedMode: 'lens_glint',
    swatches: [
      swatch('gold_card_brass', 'Gold-Card Brass', '#DDA33A', '#F8E69A', '#8E5322'),
      swatch('mint_treasure', 'Vault Mint', '#C59A4B', '#BEECE2', '#3F6E65'),
      swatch('rose_jeweler', 'Rose Copper', '#C97B6D', '#FBE5DC', '#7D3E36'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.0, lensHeight: 13.0 });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.54);
      const claspX = r2(rc.x + rad + 1.1);
      const claspY = r2(rc.y + 0.8);
      return eyewearGroup(fit, [
        lensShadow(rc.x, rc.y + rad + 1.0, rad * 0.72, 1.0, 0.16),
        strokePath(`M ${claspX} ${claspY} C ${r2(claspX + 3.2)} ${r2(claspY + 4.0)}, ${r2(claspX + 0.6)} ${r2(claspY + 8.6)}, ${r2(claspX - 3.6)} ${r2(claspY + 11.0)}`, ink, 2.2, { dashArray: '1.6 1.8' }),
        strokePath(`M ${claspX} ${claspY} C ${r2(claspX + 3.2)} ${r2(claspY + 4.0)}, ${r2(claspX + 0.6)} ${r2(claspY + 8.6)}, ${r2(claspX - 3.6)} ${r2(claspY + 11.0)}`, colors.primary, 1.1, { dashArray: '1.6 1.8', skipInSilhouette: true }),
        circle(rc.x, rc.y, r2(rad + 1.3), { gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: 2.1 }),
        circle(rc.x, rc.y, r2(rad - 1.1), { fill: colors.secondary, opacity: 0.44, stroke: ink, strokeWidth: 1.3 }),
        rect(r2(rc.x + rad + 0.2), r2(rc.y - 1.5), 2.4, 3.0, { rx: 0.9, fill: colors.accent, stroke: ink, strokeWidth: 1.2 }),
        circle(rc.x, r2(rc.y - rad - 0.1), 0.75, { fill: colors.accent, skipInSilhouette: true }),
        circle(rc.x, r2(rc.y + rad + 0.1), 0.75, { fill: colors.accent, skipInSilhouette: true }),
        circle(r2(rc.x + rad * 0.72), r2(rc.y - rad * 0.72), 2.2, { radialGradient: makePlushOrb(colors.primary, 0.42, 0.18), stroke: ink, strokeWidth: 1.15 }),
        sparkle(r2(rc.x + rad * 0.72), r2(rc.y - rad * 0.72), 1.35, { fill: HIGHLIGHT, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x + sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.2) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.0, lensHeight: 13.0 });
      return buildLensGlintLayer(fit, colors.secondary, false);
    },
  }),
  /* 2. TRI-LENS XENOLOGY GOGGLES (3-3 Drone-Ant Bip) ----------------------- */
  defineCosmetic({
    id: 'alien_scanner_goggles', name: 'Tri-Lens Xenology Goggles', slot: 'eyewear', category: 'Alien Tech', icon: 'lorc/spectacle-lenses',
    tagline: 'Quirky three-lens brass-and-mint goggles built for extra eyeballs.', physics: 'bouncy', previewEmotion: 'focused', animatedMode: 'lens_glint',
    swatches: [
      swatch('brass_mint', 'Brass & Mint', '#B56E34', '#8BD8DC', '#4E5866'),
      swatch('copper_amber', 'Spaceship Copper', '#BA6144', '#F3D27A', '#5A4336'),
      swatch('pewter_lavender', 'Observatory Pewter', '#8F9AA6', '#CFAEE8', '#3F4652'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 11.4, lensHeight: 10.6, bridgeOffsetRatio: -0.04, templeOffsetRatio: -0.05 });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, centerX: cx, centerY: cy } = fit;
      const rad = 5.2;
      const topR = 3.7;
      const topY = r2(cy - 5.4);
      const makeLens = (lx: number, ly: number, r: number): readonly RigShapeSpec[] => [
        circle(r2(lx), r2(ly), r2(r + 1.25), { gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: 1.9 }),
        circle(r2(lx), r2(ly), r2(r - 0.5), { fill: colors.secondary, opacity: 0.58, stroke: ink, strokeWidth: 1.15 }),
        circle(r2(lx - r * 0.34), r2(ly - r * 0.34), r2(Math.max(0.85, r * 0.22)), { fill: HIGHLIGHT, opacity: 0.85, skipInSilhouette: true }),
      ];
      return eyewearGroup(fit, [
        lensShadow(lc.x, lc.y + rad + 0.9, rad * 0.72),
        lensShadow(rc.x, rc.y + rad + 0.9, rad * 0.72),
        ...symmetricTempleArms(fit, colors.accent, 2.3, ink),
        line(lc.x, cy, rc.x, cy, ink, 3.2),
        line(lc.x, cy, rc.x, cy, colors.primary, 1.6),
        line(cx, cy, cx, topY, ink, 2.8),
        line(cx, cy, cx, topY, colors.primary, 1.4),
        ...makeLens(lc.x, lc.y, rad),
        ...makeLens(rc.x, rc.y, rad),
        ...makeLens(cx, topY, topR),
        circle(r2(cx), topY, 0.9, { fill: ink, opacity: 0.55, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.0) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 11.4, lensHeight: 10.6 });
      return buildLensGlintLayer(fit, HIGHLIGHT);
    },
  }),
  /* 3. BARGAIN-TAG SHADES (3-4 Haggler-Zing) ------------------------------- */
  defineCosmetic({
    id: 'neon_price_shades', name: 'Bargain-Tag Shades', slot: 'eyewear', category: 'Earth Salvage', icon: 'lorc/cash',
    tagline: 'Retro neon shades with a giant Earth price tag still dangling off.', physics: 'bouncy', previewEmotion: 'cool_shades', animatedMode: 'lens_glint',
    swatches: [
      swatch('flea_market_teal', 'Boardwalk Teal', '#46A6B5', '#F5E5A8', '#C95A82'),
      swatch('thrift_coral', 'Thrift Coral', '#D97254', '#FBF3DC', '#4D8B99'),
      swatch('bargain_plum', 'Clearance Plum', '#83639E', '#F7E7B0', '#D87D52'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.0, lensHeight: 8.2, bridgeOffsetRatio: -0.18, templeOffsetRatio: -0.18 });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 0.8);
      const xR = r2(fit.frameRightX + 0.8);
      const yTop = r2(fit.centerY - 4.4);
      const yBot = r2(fit.centerY + 3.6);
      const cx = fit.centerX;
      const tagX = r2(xR - 0.8);
      const tagY = r2(yBot + 0.6);
      return eyewearGroup(fit, [
        lensShadow(cx, yBot + 1.0, (xR - xL) * 0.38, 1.1),
        ...symmetricTempleArms(fit, colors.primary, 2.0, ink),
        path(`M ${xL} ${r2(yTop + 0.8)} Q ${cx} ${r2(yTop - 1.2)} ${xR} ${r2(yTop + 0.8)} L ${r2(xR - 0.6)} ${r2(yBot - 0.6)} Q ${r2(cx + 4.5)} ${r2(yBot + 0.8)} ${r2(cx + 2.2)} ${r2(yBot - 1.6)} L ${cx} ${r2(yBot - 2.6)} L ${r2(cx - 2.2)} ${r2(yBot - 1.6)} Q ${r2(cx - 4.5)} ${r2(yBot + 0.8)} ${r2(xL + 0.6)} ${r2(yBot - 0.6)} Z`, { gradient: makeTone(colors.primary, 0.2, 0.24), stroke: ink, strokeWidth: 2.1 }),
        strokePath(`M ${r2(xL + 1.4)} ${r2(yTop + 1.3)} Q ${cx} ${r2(yTop - 0.2)} ${r2(xR - 1.4)} ${r2(yTop + 1.3)}`, colors.accent, 1.7, { skipInSilhouette: true }),
        strokePath(`M ${r2(xR - 1.2)} ${r2(yBot - 1.0)} Q ${r2(tagX + 2.2)} ${r2(tagY + 0.8)} ${r2(tagX + 0.6)} ${r2(tagY + 2.4)}`, ink, 1.15),
        poly(`${r2(tagX - 1.2)},${r2(tagY + 2.2)} ${r2(tagX + 2.4)},${r2(tagY + 1.6)} ${r2(tagX + 4.8)},${r2(tagY + 5.8)} ${r2(tagX + 0.6)},${r2(tagY + 7.6)} ${r2(tagX - 1.8)},${r2(tagY + 4.6)}`, { gradient: makeTone(colors.secondary, 0.12, 0.16), stroke: ink, strokeWidth: 1.5 }),
        circle(r2(tagX + 0.8), r2(tagY + 3.2), 0.75, { fill: colors.accent, skipInSilhouette: true }),
        line(r2(tagX - 0.2), r2(tagY + 5.1), r2(tagX + 2.8), r2(tagY + 4.6), colors.accent, 1.15, { skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.0) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.0, lensHeight: 8.2 });
      return buildLensGlintLayer(fit, HIGHLIGHT);
    },
  }),
  /* 4. NEON SCUBA SNORKEL MASK (3-5P Hydro-Pinch) -------------------------- */
  defineCosmetic({
    id: 'snorkel_brain_mask', name: 'Neon Scuba Snorkel Mask', slot: 'eyewear', category: 'Earth Salvage', icon: 'sbed/water-drop',
    tagline: 'Oversized cyan swim goggles and snorkel piped to a bubbly dome.', physics: 'bouncy', previewEmotion: 'silly_blep', animatedMode: 'lens_glint',
    swatches: [
      swatch('lagoon_diver', 'Lagoon Diver', '#4DAAB8', '#DF7A3B', '#D8F1F6'),
      swatch('coral_reef', 'Coral Reef', '#D46E78', '#EBC654', '#EAF5F8'),
      swatch('kelp_cove', 'Kelp Cove', '#5D9473', '#E38A48', '#E2F4EE'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.8, bridgeOffsetRatio: 0, templeOffsetRatio: 0 });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 1.2);
      const xR = r2(fit.frameRightX + 1.2);
      const yTop = r2(fit.centerY - 5.2);
      const yBot = r2(fit.centerY + 4.4);
      const cx = fit.centerX;
      const snX = r2(xR + 2.2);
      return eyewearGroup(fit, [
        lensShadow(cx, yBot + 1.1, (xR - xL) * 0.4, 1.2),
        strokePath(`M ${r2(xR - 1.0)} ${r2(yBot + 1.6)} C ${r2(snX + 1.6)} ${r2(yBot + 1.4)}, ${r2(snX + 1.8)} ${r2(fit.centerY - 1.5)}, ${r2(snX + 1.4)} ${r2(yTop - 5.6)}`, ink, 4.8, { lineCap: 'round' }),
        strokePath(`M ${r2(xR - 1.0)} ${r2(yBot + 1.6)} C ${r2(snX + 1.6)} ${r2(yBot + 1.4)}, ${r2(snX + 1.8)} ${r2(fit.centerY - 1.5)}, ${r2(snX + 1.4)} ${r2(yTop - 5.6)}`, colors.secondary, 2.5, { lineCap: 'round' }),
        rect(r2(snX - 0.6), r2(yTop - 7.4), 4.0, 2.4, { rx: 1.0, fill: colors.primary, stroke: ink, strokeWidth: 1.3 }),
        circle(r2(snX + 0.6), r2(yTop - 9.4), 1.2, { fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
        path(`M ${r2(xL + 2.2)} ${yTop} L ${r2(xR - 2.2)} ${yTop} Q ${r2(xR + 1.2)} ${yTop} ${r2(xR + 0.8)} ${r2(fit.centerY + 0.6)} Q ${r2(xR + 0.4)} ${r2(yBot + 0.8)} ${r2(xR - 2.6)} ${yBot} L ${r2(cx + 3.2)} ${yBot} Q ${cx} ${r2(yBot - 2.6)} ${r2(cx - 3.2)} ${yBot} L ${r2(xL + 2.6)} ${yBot} Q ${r2(xL - 0.4)} ${r2(yBot + 0.8)} ${r2(xL - 0.8)} ${r2(fit.centerY + 0.6)} Q ${r2(xL - 1.2)} ${yTop} ${r2(xL + 2.2)} ${yTop} Z`, { gradient: makeTone(colors.primary, 0.2, 0.22), stroke: ink, strokeWidth: 2.2 }),
        path(`M ${r2(xL + 3.2)} ${r2(yTop + 1.6)} L ${r2(xR - 3.2)} ${r2(yTop + 1.6)} Q ${r2(xR - 1.0)} ${r2(yTop + 1.8)} ${r2(xR - 1.2)} ${r2(yBot - 1.6)} L ${r2(cx + 2.6)} ${r2(yBot - 1.6)} Q ${cx} ${r2(yBot - 3.8)} ${r2(cx - 2.6)} ${r2(yBot - 1.6)} L ${r2(xL + 1.2)} ${r2(yBot - 1.6)} Q ${r2(xL + 1.0)} ${r2(yTop + 1.8)} ${r2(xL + 3.2)} ${r2(yTop + 1.6)} Z`, { fill: colors.accent, opacity: 0.42, stroke: ink, strokeWidth: 1.4 }),
        rect(r2(xR - 0.4), r2(fit.centerY - 1.8), 3.2, 3.4, { rx: 0.9, fill: colors.secondary, stroke: ink, strokeWidth: 1.3 }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.8 });
      return buildLensGlintLayer(fit, HIGHLIGHT);
    },
  }),
  /* 5. MULTIPLIER SCOUTER VISOR (4-1 Wave-Surfer Vex) ---------------------- */
  defineCosmetic({
    id: 'combo_meter_visor', name: 'Multiplier Scouter Visor', slot: 'eyewear', category: 'TrioEvo Game', icon: 'delapouite/eye-target',
    tagline: 'Translucent tangerine holographic lens locked onto ×3 combos.', physics: 'rigid', previewEmotion: 'focused', animatedMode: 'lens_glint',
    swatches: [
      swatch('combo_tangerine', 'Combo Tangerine', '#E07434', '#F8DFC0', '#46505E'),
      swatch('overdrive_sky', 'Overdrive Blue', '#4498CC', '#DEF4FA', '#46505E'),
      swatch('berry_scouter', 'Berry Pulse', '#C45B82', '#FBE0EB', '#4A3E54'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.2 });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rx = r2(rc.x);
      const ry = r2(rc.y);
      const earX = r2(fit.rightTempleEndX - 2.6);
      return eyewearGroup(fit, [
        lensShadow(rx, ry + 5.2, 5.4, 1.0, 0.15),
        rect(r2(earX - 1.6), r2(ry - 3.6), 4.4, 7.2, { rx: 1.8, gradient: makeTone(colors.accent, 0.22, 0.2), stroke: ink, strokeWidth: 1.8 }),
        circle(r2(earX + 0.6), r2(ry - 1.2), 1.0, { fill: colors.primary, skipInSilhouette: true }),
        line(r2(earX + 0.8), r2(ry - 3.6), r2(earX + 2.0), r2(ry - 6.8), ink, 1.6),
        circle(r2(earX + 2.0), r2(ry - 7.0), 1.1, { fill: colors.primary, stroke: ink, strokeWidth: 1.0 }),
        poly(`${r2(rx - 6.8)},${r2(ry - 3.4)} ${r2(earX - 1.2)},${r2(ry - 4.2)} ${r2(earX - 1.2)},${r2(ry + 3.4)} ${r2(rx - 4.8)},${r2(ry + 4.4)} ${r2(rx - 7.4)},${r2(ry + 1.8)}`, { fill: colors.primary, opacity: 0.68, stroke: ink, strokeWidth: 1.9 }),
        circle(rx, ry, 2.8, { fill: 'none', stroke: colors.secondary, strokeWidth: 1.1, opacity: 0.9, skipInSilhouette: true }),
        strokePath(`M ${r2(rx - 4.4)} ${ry} L ${r2(rx - 2.6)} ${ry} M ${r2(rx + 2.6)} ${ry} L ${r2(rx + 4.4)} ${ry} M ${rx} ${r2(ry - 3.6)} L ${rx} ${r2(ry - 2.4)}`, colors.secondary, 1.05, { opacity: 0.88, skipInSilhouette: true }),
        rect(r2(rx - 4.8), r2(ry + 2.2), 2.0, 1.1, { fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
        rect(r2(rx - 2.2), r2(ry + 2.2), 2.0, 1.1, { fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
        rect(r2(rx + 0.4), r2(ry + 2.2), 2.0, 1.1, { fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x + sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.0) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.2 });
      return buildLensGlintLayer(fit, colors.secondary, false);
    },
  }),
  /* 6. MIRROR-SHARD PRISM LENS (4-2 Hyper-Buzz) ---------------------------- */
  defineCosmetic({
    id: 'mirror_shard_monocle', name: 'Mirror-Shard Prism Lens', slot: 'eyewear', category: 'TrioEvo Game', icon: 'lorc/mirror-mirror',
    tagline: 'Faceted crystal monocle refracting twin glowing card echoes.', physics: 'floating', previewEmotion: 'aha_hint', animatedMode: 'lens_glint',
    swatches: [
      swatch('prism_frost', 'Prism Frost', '#CFEAF5', '#E292B2', '#919EAA'),
      swatch('amber_echo', 'Amber Echo', '#F7E7B8', '#76BFD4', '#B88946'),
      swatch('amethyst_mirror', 'Amethyst Mirror', '#E2D4F4', '#80CBC4', '#7E6A96'),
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
      return eyewearGroup(fit, [
        lensShadow(lc.x, lc.y + r + 0.9, r * 0.7, 0.95, 0.14),
        strokePath(`M ${r2(lc.x - r)} ${lc.y} Q ${r2(fit.templeEndX + 1.8)} ${r2(lc.y - 0.8)} ${r2(fit.templeEndX + 2.4)} ${r2(lc.y + 3.2)}`, ink, 2.3),
        strokePath(`M ${r2(lc.x - r)} ${lc.y} Q ${r2(fit.templeEndX + 1.8)} ${r2(lc.y - 0.8)} ${r2(fit.templeEndX + 2.4)} ${r2(lc.y + 3.2)}`, colors.accent, 1.2, { skipInSilhouette: true }),
        poly(hexPts(lc.x, lc.y, r + 1.1), { gradient: makeTone(colors.accent, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 }),
        poly(hexPts(lc.x, lc.y, r - 0.8), { fill: colors.primary, opacity: 0.56, stroke: ink, strokeWidth: 1.2 }),
        poly(`${r2(lc.x)},${r2(lc.y - r + 0.8)} ${r2(lc.x + r * 0.72)},${r2(lc.y - r * 0.36)} ${r2(lc.x)},${r2(lc.y + 0.4)}`, { fill: colors.secondary, opacity: 0.52, skipInSilhouette: true }),
        line(r2(lc.x - 2.6), r2(lc.y + 2.8), r2(lc.x + 2.6), r2(lc.y - 2.8), HIGHLIGHT, 1.35, { opacity: 0.85, skipInSilhouette: true }),
        sparkle(r2(lc.x - r - 1.2), r2(lc.y - r * 0.6), 2.0, { fill: colors.secondary, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x - sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 12.6 });
      return buildLensGlintLayer(fit, HIGHLIGHT, true);
    },
  }),
  /* 7. ORBITAL TARGETING VISOR (4-3 Orbit-Vulture) ------------------------- */
  defineCosmetic({
    id: 'hover_drone_visor', name: 'Orbital Targeting Visor', slot: 'eyewear', category: 'Alien Tech', icon: 'delapouite/triangle-target',
    tagline: 'Glowing electric-blue triangle scanner locked onto stray matches.', physics: 'rigid', previewEmotion: 'focused', animatedMode: 'lens_glint',
    swatches: [
      swatch('cryo_cerulean', 'Cryo Cerulean', '#2A89C9', '#BBE4FA', '#374252'),
      swatch('solar_hawk', 'Solar Orbit', '#D97C3A', '#FCE6B8', '#423934'),
      swatch('aurora_mint', 'Aurora Mint', '#4AA69B', '#D0F5EE', '#35454A'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.6, bridgeOffsetRatio: 0, templeOffsetRatio: -0.04 });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 1.8);
      const xR = r2(fit.frameRightX + 1.8);
      const cx = fit.centerX;
      const cy = fit.centerY;
      const yTop = r2(cy - 4.8);
      const yBot = r2(cy + 4.8);
      return eyewearGroup(fit, [
        lensShadow(cx, yBot + 0.9, (xR - xL) * 0.34, 1.05, 0.16),
        strokePath(`M ${xL} ${cy} L ${fit.templeEndX} ${r2(cy - 1.2)}`, ink, 3.8),
        strokePath(`M ${xL} ${cy} L ${fit.templeEndX} ${r2(cy - 1.2)}`, colors.accent, 2.0),
        strokePath(`M ${xR} ${cy} L ${fit.rightTempleEndX} ${r2(cy - 1.2)}`, ink, 3.8),
        strokePath(`M ${xR} ${cy} L ${fit.rightTempleEndX} ${r2(cy - 1.2)}`, colors.accent, 2.0),
        poly(`${xL},${r2(yTop + 0.4)} ${cx},${r2(yTop - 1.4)} ${xR},${r2(yTop + 0.4)} ${r2(xR - 2.6)},${r2(yBot - 0.6)} ${cx},${r2(yBot + 1.2)} ${r2(xL + 2.6)},${r2(yBot - 0.6)}`, { gradient: makeTone(colors.primary, 0.22, 0.24), opacity: 0.8, stroke: ink, strokeWidth: 2.1 }),
        triShapeTriangle(cx, cy + 0.4, 2.7, colors.secondary, ink, 0.95),
        strokePath(`M ${r2(xL + 4.0)} ${r2(cy - 0.6)} L ${r2(cx - 4.6)} ${r2(cy - 0.6)} M ${r2(cx + 4.6)} ${r2(cy - 0.6)} L ${r2(xR - 4.0)} ${r2(cy - 0.6)}`, colors.secondary, 1.35, { opacity: 0.9, skipInSilhouette: true }),
        rim(`M ${r2(xL + 3.2)} ${r2(yTop + 1.4)} L ${r2(cx - 2.0)} ${r2(yTop + 0.3)}`, { strokeWidth: 1.35, opacity: 0.72 }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 9.6 });
      return buildLensGlintLayer(fit, colors.secondary);
    },
  }),
  /* 8. ENCORE MASQUERADE VISOR (4-7E2 Octo-Oracle) ------------------------- */
  defineCosmetic({
    id: 'encore_theater_mask', name: 'Encore Masquerade Visor', slot: 'eyewear', category: 'TrioEvo Game', icon: 'lorc/domino-mask',
    tagline: 'Sparkling theatrical half-mask built for Encore Curtain Calls.', physics: 'bouncy', previewEmotion: 'victory_proud',
    swatches: [
      swatch('encore_velvet', 'Encore Velvet', '#9C3B72', '#EBC254', '#FBF0C4'),
      swatch('midnight_opera', 'Midnight Opera', '#495287', '#EBC254', '#C6E7F5'),
      swatch('emerald_gala', 'Emerald Gala', '#487E6B', '#EBC254', '#F9E6C8'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 9.8, bridgeOffsetRatio: -0.05, templeOffsetRatio: -0.1 });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, centerX: cx, centerY: cy } = fit;
      const xL = r2(fit.frameLeftX - 3.2);
      const xR = r2(fit.frameRightX + 3.2);
      const yTop = r2(cy - 5.2);
      const yBot = r2(cy + 4.8);
      return eyewearGroup(fit, [
        lensShadow(cx, yBot + 0.8, (xR - xL) * 0.36, 1.0, 0.16),
        path(`M ${xL} ${r2(yTop - 1.6)} C ${r2(lc.x - 2.0)} ${r2(yTop - 2.2)}, ${r2(cx - 2.6)} ${r2(yTop + 1.2)}, ${cx} ${r2(yTop + 1.8)} C ${r2(cx + 2.6)} ${r2(yTop + 1.2)}, ${r2(rc.x + 2.0)} ${r2(yTop - 2.2)}, ${xR} ${r2(yTop - 1.6)} C ${r2(xR - 0.8)} ${r2(cy + 2.6)}, ${r2(rc.x + 1.4)} ${r2(yBot + 0.8)}, ${r2(cx + 3.2)} ${r2(yBot - 1.0)} L ${cx} ${r2(yBot - 2.4)} L ${r2(cx - 3.2)} ${r2(yBot - 1.0)} C ${r2(lc.x - 1.4)} ${r2(yBot + 0.8)}, ${r2(xL + 0.8)} ${r2(cy + 2.6)}, ${xL} ${r2(yTop - 1.6)} Z`, { gradient: makeTone(colors.primary, 0.2, 0.24), stroke: ink, strokeWidth: 2.1 }),
        ellipse(lc.x, lc.y, 4.5, 3.1, { fill: HIGHLIGHT, opacity: 0.22, stroke: colors.secondary, strokeWidth: 1.55 }),
        ellipse(rc.x, rc.y, 4.5, 3.1, { fill: HIGHLIGHT, opacity: 0.22, stroke: colors.secondary, strokeWidth: 1.55 }),
        poly(`${cx},${r2(yTop - 1.0)} ${r2(cx + 2.1)},${r2(yTop + 1.8)} ${cx},${r2(yTop + 4.4)} ${r2(cx - 2.1)},${r2(yTop + 1.8)}`, { fill: colors.secondary, stroke: ink, strokeWidth: 1.15 }),
        sparkle(r2(xL + 2.6), r2(yTop + 0.2), 2.0, { fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
        sparkle(r2(xR - 2.6), r2(yTop + 0.2), 2.0, { fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
      ]);
    },
  }),
  /* 9. PSYCHIC THIRD-EYE GEM (4-9 Oracle Cyclo-Vox) ------------------------ */
  defineCosmetic({
    id: 'psychic_third_eye', name: 'Psychic Third-Eye Gem', slot: 'eyewear', category: 'Alien Tech', icon: 'lorc/third-eye',
    tagline: 'Floating golden-rimmed third eye peering straight through card backs.', physics: 'floating', previewEmotion: 'aha_hint',
    swatches: [
      swatch('oracle_gold', 'Oracle Lavender', '#EBC254', '#B28AD8', HIGHLIGHT),
      swatch('astral_teal', 'Astral Mint', '#EBC254', '#66B8B0', HIGHLIGHT),
      swatch('rose_seer', 'Rose Seer', '#DF9B68', '#CF7496', HIGHLIGHT),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.0, lensHeight: 9.0 });
      const ink = colors.stroke ?? INK;
      const cx = fit.centerX;
      const ey = r2(fit.centerY - 6.8);
      return eyewearGroup(fit, [
        { kind: 'circle', cx, cy: ey, r: 8.6, radialGradient: radGrad(0.5, 0.5, 0.5, [
          { offset: 0, color: colors.secondary, opacity: 0.42 },
          { offset: 0.6, color: colors.primary, opacity: 0.16 },
          { offset: 1, color: colors.primary, opacity: 0 },
        ]), skipInSilhouette: true },
        strokePath(`M ${r2(fit.templeEndX + 3.0)} ${r2(ey + 2.6)} Q ${r2(cx - 10)} ${r2(ey + 0.4)} ${r2(cx - 6.8)} ${ey} M ${r2(cx + 6.8)} ${ey} Q ${r2(cx + 10)} ${r2(ey + 0.4)} ${r2(fit.rightTempleEndX - 3.0)} ${r2(ey + 2.6)}`, ink, 2.3),
        strokePath(`M ${r2(fit.templeEndX + 3.0)} ${r2(ey + 2.6)} Q ${r2(cx - 10)} ${r2(ey + 0.4)} ${r2(cx - 6.8)} ${ey} M ${r2(cx + 6.8)} ${ey} Q ${r2(cx + 10)} ${r2(ey + 0.4)} ${r2(fit.rightTempleEndX - 3.0)} ${r2(ey + 2.6)}`, colors.primary, 1.15, { skipInSilhouette: true }),
        strokePath(`M ${r2(cx - 4.4)} ${r2(ey - 2.4)} L ${r2(cx - 6.0)} ${r2(ey - 4.6)} M ${cx} ${r2(ey - 3.8)} L ${cx} ${r2(ey - 6.2)} M ${r2(cx + 4.4)} ${r2(ey - 2.4)} L ${r2(cx + 6.0)} ${r2(ey - 4.6)}`, ink, 2.2, { lineCap: 'round' }),
        strokePath(`M ${r2(cx - 4.4)} ${r2(ey - 2.4)} L ${r2(cx - 6.0)} ${r2(ey - 4.6)} M ${cx} ${r2(ey - 3.8)} L ${cx} ${r2(ey - 6.2)} M ${r2(cx + 4.4)} ${r2(ey - 2.4)} L ${r2(cx + 6.0)} ${r2(ey - 4.6)}`, colors.secondary, 1.1, { lineCap: 'round', skipInSilhouette: true }),
        path(`M ${r2(cx - 7.8)} ${ey} Q ${cx} ${r2(ey - 6.4)} ${r2(cx + 7.8)} ${ey} Q ${cx} ${r2(ey + 6.4)} ${r2(cx - 7.8)} ${ey} Z`, { gradient: makeTone(colors.primary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 }),
        path(`M ${r2(cx - 5.9)} ${ey} Q ${cx} ${r2(ey - 4.4)} ${r2(cx + 5.9)} ${ey} Q ${cx} ${r2(ey + 4.4)} ${r2(cx - 5.9)} ${ey} Z`, { fill: colors.accent, stroke: ink, strokeWidth: 1.15 }),
        { kind: 'circle', cx, cy: ey, r: 2.65, radialGradient: makePlushOrb(colors.secondary, 0.28, 0.22), stroke: ink, strokeWidth: 1.1 },
        { kind: 'circle', cx, cy: ey, r: 1.25, fill: ink, skipInSilhouette: true },
        circle(r2(cx - 0.9), r2(ey - 0.9), 0.7, { fill: HIGHLIGHT, skipInSilhouette: true }),
      ]);
    },
  }),
  /* 10. COLLECTOR PRISM MONOCLE (5-4 Viceroy Quill-Star) ------------------- */
  defineCosmetic({
    id: 'album_stamp_visor', name: 'Collector Prism Monocle', slot: 'eyewear', category: 'TrioEvo Game', icon: 'delapouite/post-stamp',
    tagline: 'Glowing geometric stamp-lens verifying every single trait page.', physics: 'bouncy', previewEmotion: 'confident', animatedMode: 'lens_glint',
    swatches: [
      swatch('tri_collector', 'Tri-Stamp Gold', '#E6B242', '#4AA0D6', TRIOEVO_PINK),
      swatch('archivists_pewter', 'Archivist Pewter', '#B3BCC6', TRIOEVO_ORANGE, '#3F8DC9'),
      swatch('royal_plum', 'Viceroy Plum', '#CFA052', '#9B6EC4', '#DF7438'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 12.8 });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rad = 6.2;
      return eyewearGroup(fit, [
        lensShadow(rc.x, rc.y + rad + 0.9, rad * 0.72, 0.95, 0.15),
        strokePath(`M ${r2(rc.x + rad)} ${rc.y} L ${r2(fit.rightTempleEndX - 2.6)} ${r2(rc.y - 0.6)} Q ${r2(fit.rightTempleEndX - 1.8)} ${r2(rc.y + 1.8)} ${r2(fit.rightTempleEndX - 3.4)} ${r2(rc.y + 3.4)}`, ink, 2.5),
        strokePath(`M ${r2(rc.x + rad)} ${rc.y} L ${r2(fit.rightTempleEndX - 2.6)} ${r2(rc.y - 0.6)} Q ${r2(fit.rightTempleEndX - 1.8)} ${r2(rc.y + 1.8)} ${r2(fit.rightTempleEndX - 3.4)} ${r2(rc.y + 3.4)}`, colors.primary, 1.3, { skipInSilhouette: true }),
        circle(rc.x, rc.y, r2(rad + 1.15), { gradient: makeTone(colors.primary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 }),
        circle(rc.x, rc.y, r2(rad - 0.9), { fill: lighten(colors.secondary, 0.55), opacity: 0.42, stroke: ink, strokeWidth: 1.15 }),
        circle(r2(rc.x - 4.4), r2(rc.y - 4.6), 1.75, { fill: TRIOEVO_ORANGE, stroke: ink, strokeWidth: 1.0 }),
        triShapeTriangle(rc.x + 4.8, rc.y - 4.4, 1.85, colors.secondary, ink, 0.95),
        triShapeBolt(rc.x + 4.8, rc.y + 4.6, 2.0, colors.accent, ink, 0.95),
        strokePath(`M ${r2(rc.x - 3.2)} ${r2(rc.y - 1.0)} A 3.6 3.6 0 0 1 ${r2(rc.x - 0.6)} ${r2(rc.y - 3.4)}`, HIGHLIGHT, 1.3, { opacity: 0.85, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x + sockets.eyes.eyeSpan * 0.5, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 12.8 });
      return buildLensGlintLayer(fit, HIGHLIGHT, false);
    },
  }),
];
