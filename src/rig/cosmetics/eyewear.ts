import { ALIEN_EYEWEAR } from './alienEyewear';
import type { CosmeticItemDef, RigShapeSpec } from '../types';
import {
  HIGHLIGHT, INK, SW_FINE, buildLensGlintLayer, circle, computeEyewearFit, defineCosmetic,
  eyewearGroup, indexById, lensShadow, line, path, r2, rect, sparkle, star, strokePath, swatch,
  symmetricTempleArms,
} from '../shapeDsl';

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

export const EYEWEAR: readonly CosmeticItemDef[] = [
  /* 1. COOL SHADES --------------------------------------------------------- */
  defineCosmetic({
    id: 'cool_shades', name: 'Cool Shades', slot: 'eyewear', category: 'Classics', icon: 'lorc/spectacles',
    tagline: 'Unbothered by bosses, bombs, or afternoon sun.', physics: 'rigid', previewEmotion: 'cool_shades', animatedMode: 'lens_glint',
    swatches: [
      swatch('espresso_wayfarer', 'Espresso Classic', '#3B302C', '#2B2422', HIGHLIGHT),
      swatch('vintage_tortoise', 'Warm Tortoise', '#9C5E34', '#453124', '#F2DE98'),
      swatch('terracotta_pop', 'Terracotta Retro', '#B84E41', '#322929', HIGHLIGHT),
      swatch('sage_boardwalk', 'Boardwalk Sage', '#5F8F85', '#2A403C', '#F4E5B8'),
    ],
    renderFront: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.65 };
      const fit = computeEyewearFit(raisedEyes, { lensWidth: 12.6, lensHeight: 7.8, bridgeOffsetRatio: -0.22, templeOffsetRatio: -0.2 });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      const hw = lw / 2;
      const hh = lh / 2;
      return eyewearGroup(fit, [
        lensShadow(lc.x, lc.y + hh + 0.8, hw * 0.78),
        lensShadow(rc.x, rc.y + hh + 0.8, hw * 0.78),
        ...symmetricTempleArms(fit, colors.primary, 2.0, ink),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.3)} ${fit.bridgeEndX} ${fit.bridgeY}`, ink, 3.1),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.3)} ${fit.bridgeEndX} ${fit.bridgeY}`, colors.primary, 1.7),
        path(wayfarerLensPath(lc.x, lc.y, lw, lh), { fill: colors.secondary, stroke: colors.primary, strokeWidth: 2.3 }),
        path(wayfarerLensPath(rc.x, rc.y, lw, lh), { fill: colors.secondary, stroke: colors.primary, strokeWidth: 2.3 }),
        strokePath(wayfarerLensPath(lc.x, lc.y, lw + 0.6, lh + 0.5), ink, SW_FINE),
        strokePath(wayfarerLensPath(rc.x, rc.y, lw + 0.6, lh + 0.5), ink, SW_FINE),
        circle(r2(lc.x - hw + 1.2), r2(lc.y - hh + 1.2), 0.7, { fill: colors.accent, skipInSilhouette: true }),
        circle(r2(rc.x + hw - 1.2), r2(rc.y - hh + 1.2), 0.7, { fill: colors.accent, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y - 1.65 + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.65 };
      const fit = computeEyewearFit(raisedEyes, { lensWidth: 12.6, lensHeight: 7.8, bridgeOffsetRatio: -0.22, templeOffsetRatio: -0.2 });
      return buildLensGlintLayer(fit, colors.accent, true, 1.85);
    },
  }),
  /* 2. STARBURST SHADES ---------------------------------------------------- */
  defineCosmetic({
    id: 'starburst_shades', name: 'Starburst Shades', slot: 'eyewear', category: 'Glam', icon: 'lorc/rainbow-star',
    tagline: 'Born for the spotlight and cozy encore rounds.', physics: 'bouncy', previewEmotion: 'powerup_hype', animatedMode: 'lens_glint',
    swatches: [
      swatch('rockstar_gold', 'Butter Gold', '#EBC454', '#C96D7C', HIGHLIGHT),
      swatch('disco_sky', 'Vintage Sky', '#83B4CE', '#745E8C', HIGHLIGHT),
      swatch('solar_apricot', 'Apricot Glam', '#E28E4C', '#B04A3E', '#F6E6A4'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 12.6, bridgeOffsetRatio: -0.06, templeOffsetRatio: -0.08 });
      const ink = colors.stroke ?? INK;
      const outerR = r2(fit.lensWidth * 0.58);
      const innerR = r2(outerR * 0.48);
      return eyewearGroup(fit, [
        lensShadow(fit.leftCenter.x, fit.leftCenter.y + outerR * 0.72, outerR * 0.65, 1.1),
        lensShadow(fit.rightCenter.x, fit.rightCenter.y + outerR * 0.72, outerR * 0.65, 1.1),
        ...symmetricTempleArms(fit, colors.primary, 1.9, ink),
        line(fit.bridgeStartX, fit.bridgeY, fit.bridgeEndX, fit.bridgeY, ink, 3.0),
        line(fit.bridgeStartX, fit.bridgeY, fit.bridgeEndX, fit.bridgeY, colors.primary, 1.5),
        star(fit.leftCenter.x, fit.leftCenter.y, r2(outerR + 1.1), r2(innerR + 0.6), { tips: 5, fill: colors.primary, stroke: ink, strokeWidth: 1.9 }),
        star(fit.rightCenter.x, fit.rightCenter.y, r2(outerR + 1.1), r2(innerR + 0.6), { tips: 5, fill: colors.primary, stroke: ink, strokeWidth: 1.9 }),
        star(fit.leftCenter.x, fit.leftCenter.y, r2(outerR - 0.7), r2(innerR - 0.3), { tips: 5, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
        star(fit.rightCenter.x, fit.rightCenter.y, r2(outerR - 0.7), r2(innerR - 0.3), { tips: 5, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
        sparkle(r2(fit.leftCenter.x - outerR * 0.24), r2(fit.leftCenter.y - outerR * 0.2), 1.8, { fill: colors.accent, skipInSilhouette: true }),
        sparkle(r2(fit.rightCenter.x - outerR * 0.24), r2(fit.rightCenter.y - outerR * 0.2), 1.8, { fill: colors.accent, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 13.4, lensHeight: 12.6, bridgeOffsetRatio: -0.06, templeOffsetRatio: -0.08 });
      return buildLensGlintLayer(fit, colors.accent, true, 1.85);
    },
  }),
  /* 3. HEART GLASSES ------------------------------------------------------- */
  defineCosmetic({
    id: 'heart_glasses', name: 'Heart Glasses', slot: 'eyewear', category: 'Sweet & Cute', icon: 'lorc/shining-heart',
    tagline: 'Seeing every puzzle board through rosy lenses.', physics: 'bouncy', previewEmotion: 'pet_blush', animatedMode: 'lens_glint',
    swatches: [
      swatch('berry_love', 'Sweetheart Rose', '#C45963', '#EEB7BC', HIGHLIGHT),
      swatch('lavender_crush', 'Lavender Mist', '#836A9C', '#DDD4E8', HIGHLIGHT),
      swatch('honey_peach', 'Warm Peach', '#D9814C', '#F5D3BD', HIGHLIGHT),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 10.2, bridgeOffsetRatio: -0.14, templeOffsetRatio: -0.18 });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      return eyewearGroup(fit, [
        lensShadow(lc.x, lc.y + lh * 0.56, lw * 0.34, 1.0),
        lensShadow(rc.x, rc.y + lh * 0.56, lw * 0.34, 1.0),
        ...symmetricTempleArms(fit, colors.primary, 1.9, ink),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.5)} ${fit.bridgeEndX} ${fit.bridgeY}`, ink, 2.8),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.5)} ${fit.bridgeEndX} ${fit.bridgeY}`, colors.primary, 1.5),
        path(heartLensPath(lc.x, lc.y, lw, lh), { fill: colors.secondary, opacity: 0.42, skipInSilhouette: true }),
        path(heartLensPath(rc.x, rc.y, lw, lh), { fill: colors.secondary, opacity: 0.42, skipInSilhouette: true }),
        strokePath(heartLensPath(lc.x, lc.y, lw, lh), ink, 3.1),
        strokePath(heartLensPath(lc.x, lc.y, lw, lh), colors.primary, 1.7),
        strokePath(heartLensPath(rc.x, rc.y, lw, lh), ink, 3.1),
        strokePath(heartLensPath(rc.x, rc.y, lw, lh), colors.primary, 1.7),
        circle(r2(lc.x - lw * 0.25), r2(lc.y - lh * 0.18), 1.0, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
        circle(r2(rc.x - lw * 0.25), r2(rc.y - lh * 0.18), 1.0, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 10.2, bridgeOffsetRatio: -0.14, templeOffsetRatio: -0.18 });
      return buildLensGlintLayer(fit, colors.accent, true, 1.85);
    },
  }),
  /* 4. PIXEL DEAL-WITH-IT SHADES ------------------------------------------- */
  defineCosmetic({
    id: 'pixel_shades', name: 'Pixel Shades', slot: 'eyewear', category: 'Meme & Retro', icon: 'lorc/spectacle-lenses',
    tagline: '8-bit attitude. Deal with it.', physics: 'rigid', previewEmotion: 'cool_shades', animatedMode: 'lens_glint',
    swatches: [
      swatch('classic_8bit', 'Deal With It', '#231A16', '#453935', HIGHLIGHT),
      swatch('arcade_gold', 'Vintage Gold', '#B88433', '#3B302C', '#F7E7A9'),
      swatch('arcade_sage', 'Retro Sage', '#3B665F', '#223C38', '#CBE5DF'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 7.8, bridgeOffsetRatio: -0.35, templeOffsetRatio: -0.35 });
      const { leftCenter: lc, rightCenter: rc, lensWidth: lw, lensHeight: lh } = fit;
      const p = r2(Math.max(1.5, Math.min(2.2, lw / 5.4)));
      const topY = r2(fit.centerY - lh * 0.45);
      const leftTempleLen = r2(Math.max(1.8, fit.templeStartX - fit.templeEndX));
      const rightTempleLen = r2(Math.max(1.8, fit.rightTempleEndX - fit.rightTempleStartX));
      const makePixelLens = (cx: number): readonly RigShapeSpec[] => {
        const lx = r2(cx - p * 2.5);
        return [
          rect(lx, r2(topY + p), r2(p * 5), p, { fill: colors.primary }),
          rect(r2(lx + p * 0.5), r2(topY + p * 2), r2(p * 4), p, { fill: colors.primary }),
          rect(r2(lx + p), r2(topY + p * 3), r2(p * 3), p, { fill: colors.primary }),
          rect(r2(lx + p * 0.8), r2(topY + p * 1.15), r2(p * 0.9), r2(p * 0.85), { fill: colors.accent, skipInSilhouette: true }),
          rect(r2(lx + p * 1.7), r2(topY + p * 2.05), r2(p * 0.9), r2(p * 0.85), { fill: colors.accent, skipInSilhouette: true }),
        ];
      };
      return eyewearGroup(fit, [
        rect(fit.templeEndX, topY, r2(leftTempleLen + 0.6), p, { fill: colors.primary }),
        rect(fit.templeEndX, r2(topY + p), p, r2(p * 1.0), { fill: colors.primary }),
        rect(r2(fit.rightTempleStartX - 0.6), topY, r2(rightTempleLen + 0.6), p, { fill: colors.primary }),
        rect(r2(fit.rightTempleEndX - p), r2(topY + p), p, r2(p * 1.0), { fill: colors.primary }),
        rect(r2(fit.frameLeftX - 0.6), topY, r2(fit.frameWidth + 1.2), r2(p * 1.1), { fill: colors.primary }),
        ...makePixelLens(lc.x),
        ...makePixelLens(rc.x),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 7.8, bridgeOffsetRatio: -0.35, templeOffsetRatio: -0.35 });
      return buildLensGlintLayer(fit, colors.accent, true, 1.85);
    },
  }),
  /* 5. ROUND SCHOLAR GLASSES ----------------------------------------------- */
  defineCosmetic({
    id: 'scholar_glasses', name: 'Scholar Glasses', slot: 'eyewear', category: 'Classics', icon: 'lorc/open-book',
    tagline: 'Spots 5-trait matches over a warm cup of tea.', physics: 'rigid', previewEmotion: 'aha_hint', animatedMode: 'lens_glint',
    swatches: [
      swatch('antique_brass', 'Antique Brass', '#B58038', '#DFEEF2', HIGHLIGHT),
      swatch('professor_ink', 'Espresso Wire', '#493D38', '#ECF2EB', HIGHLIGHT),
      swatch('rose_wire', 'Rose Copper', '#C97B76', '#F7ECEA', HIGHLIGHT),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 11.8, bridgeOffsetRatio: -0.05, templeOffsetRatio: -0.05 });
      const ink = colors.stroke ?? INK;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.5);
      const { leftCenter: lc, rightCenter: rc } = fit;
      return eyewearGroup(fit, [
        lensShadow(lc.x, lc.y + rad + 0.7, rad * 0.68, 0.95, 0.14),
        lensShadow(rc.x, rc.y + rad + 0.7, rad * 0.68, 0.95, 0.14),
        ...symmetricTempleArms(fit, colors.primary, 1.5, ink),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 2.2)} ${fit.bridgeEndX} ${fit.bridgeY}`, ink, 2.5),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 2.2)} ${fit.bridgeEndX} ${fit.bridgeY}`, colors.primary, 1.3),
        circle(lc.x, lc.y, rad, { fill: colors.secondary, opacity: 0.24, skipInSilhouette: true }),
        circle(rc.x, rc.y, rad, { fill: colors.secondary, opacity: 0.24, skipInSilhouette: true }),
        circle(lc.x, lc.y, rad, { fill: 'none', stroke: ink, strokeWidth: 2.8 }),
        circle(lc.x, lc.y, rad, { fill: 'none', stroke: colors.primary, strokeWidth: 1.5 }),
        circle(rc.x, rc.y, rad, { fill: 'none', stroke: ink, strokeWidth: 2.8 }),
        circle(rc.x, rc.y, rad, { fill: 'none', stroke: colors.primary, strokeWidth: 1.5 }),
        strokePath(`M ${r2(lc.x - rad * 0.54)} ${r2(lc.y - rad * 0.2)} A ${r2(rad * 0.62)} ${r2(rad * 0.62)} 0 0 1 ${r2(lc.x - rad * 0.1)} ${r2(lc.y - rad * 0.58)}`, colors.accent, 1.3, { opacity: 0.85, skipInSilhouette: true }),
        strokePath(`M ${r2(rc.x - rad * 0.54)} ${r2(rc.y - rad * 0.2)} A ${r2(rad * 0.62)} ${r2(rad * 0.62)} 0 0 1 ${r2(rc.x - rad * 0.1)} ${r2(rc.y - rad * 0.58)}`, colors.accent, 1.3, { opacity: 0.85, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 11.8, bridgeOffsetRatio: -0.05, templeOffsetRatio: -0.05 });
      return buildLensGlintLayer(fit, colors.accent, true, 1.85);
    },
  }),
  /* 6. CYBER VISOR --------------------------------------------------------- */
  defineCosmetic({
    id: 'cyber_visor', name: 'Cyber Visor', slot: 'eyewear', category: 'Sci-Fi', icon: 'lorc/third-eye',
    tagline: 'Retro-futuristic tactical scanner locked on.', physics: 'rigid', previewEmotion: 'focused', animatedMode: 'lens_glint',
    swatches: [
      swatch('retro_cyan', 'Cassette Teal', '#5FA6B5', '#3D3B42', '#D2EEF2'),
      swatch('synth_rose', 'Sunset Rose', '#CE778C', '#40344A', '#F7D7DF'),
      swatch('visor_amber', 'Apollo Amber', '#DC9A42', '#3D3633', '#F7E7B5'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 9.2, bridgeOffsetRatio: 0, templeOffsetRatio: -0.05 });
      const ink = colors.stroke ?? INK;
      const xL = r2(fit.frameLeftX - 1.2);
      const xR = r2(fit.frameRightX + 1.2);
      const yTop = r2(fit.centerY - fit.lensHeight * 0.56);
      const yBot = r2(fit.centerY + fit.lensHeight * 0.52);
      const noseX = fit.centerX;
      const noseNotchY = r2(yBot - 2.3);
      const shieldPath = `M ${xL} ${r2(yTop + 1.2)} ` + `Q ${noseX} ${r2(yTop - 1.4)} ${xR} ${r2(yTop + 1.2)} ` + `L ${r2(xR + 0.5)} ${r2(yBot - 1.5)} ` + `L ${r2(xR - 1.6)} ${yBot} ` + `L ${r2(noseX + 2.6)} ${yBot} ` + `L ${noseX} ${noseNotchY} ` + `L ${r2(noseX - 2.6)} ${yBot} ` + `L ${r2(xL + 1.6)} ${yBot} ` + `L ${r2(xL - 0.5)} ${r2(yBot - 1.5)} Z`;
      return eyewearGroup(fit, [
        lensShadow(noseX, yBot + 0.9, (xR - xL) * 0.36, 1.15, 0.16),
        strokePath(`M ${xL} ${fit.centerY} L ${fit.templeEndX} ${fit.centerY}`, ink, 4.2),
        strokePath(`M ${xL} ${fit.centerY} L ${fit.templeEndX} ${fit.centerY}`, colors.secondary, 2.2),
        strokePath(`M ${xR} ${fit.centerY} L ${fit.rightTempleEndX} ${fit.centerY}`, ink, 4.2),
        strokePath(`M ${xR} ${fit.centerY} L ${fit.rightTempleEndX} ${fit.centerY}`, colors.secondary, 2.2),
        circle(fit.templeEndX, fit.centerY, 2.1, { fill: colors.secondary, stroke: ink, strokeWidth: 1.6 }),
        circle(fit.rightTempleEndX, fit.centerY, 2.1, { fill: colors.secondary, stroke: ink, strokeWidth: 1.6 }),
        path(shieldPath, { fill: colors.primary, opacity: 0.74, stroke: ink, strokeWidth: 2.2 }),
        line(r2(xL + 2.2), r2(fit.centerY - 0.3), r2(xR - 2.2), r2(fit.centerY - 0.3), colors.accent, 1.45, { opacity: 0.9, skipInSilhouette: true }),
        strokePath(`M ${r2(xL + 3.0)} ${r2(yTop + 1.7)} Q ${r2(noseX - 2)} ${r2(yTop + 0.6)} ${r2(noseX + 4)} ${r2(yTop + 1.3)}`, HIGHLIGHT, 1.3, { opacity: 0.75, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.8, lensHeight: 9.2, bridgeOffsetRatio: 0, templeOffsetRatio: -0.05 });
      return buildLensGlintLayer(fit, colors.accent, true, 1.85);
    },
  }),
  /* 7. MONOCLE ------------------------------------------------------------- */
  defineCosmetic({
    id: 'monocle', name: 'Monocle', slot: 'eyewear', category: 'Dapper', icon: 'lorc/magnifying-glass',
    tagline: 'Indubitably a valid match, my good critter.', physics: 'bouncy', previewEmotion: 'confident', animatedMode: 'lens_glint',
    swatches: [
      swatch('victorian_gold', 'Victorian Gold', '#E0B54C', '#DFEEF2', HIGHLIGHT),
      swatch('sterling_pewter', 'Sterling Pewter', '#BCC4CC', '#F2F5F7', HIGHLIGHT),
      swatch('sage_aristocrat', 'Emerald Lens', '#D8A242', '#A9D6C3', HIGHLIGHT),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 12.6 });
      const ink = colors.stroke ?? INK;
      const rc = fit.rightCenter;
      const rad = r2(Math.min(fit.lensWidth, fit.lensHeight) * 0.54);
      const claspX = r2(rc.x + rad * 0.92);
      const claspY = r2(rc.y + rad * 0.25);
      return eyewearGroup(fit, [
        lensShadow(rc.x, rc.y + rad + 0.7, rad * 0.66, 0.95, 0.14),
        strokePath(`M ${claspX} ${claspY} C ${r2(claspX + 3.0)} ${r2(claspY + 5.2)}, ${r2(claspX + 1.0)} ${r2(claspY + 10.2)}, ${r2(claspX - 3.2)} ${r2(claspY + 13.4)}`, ink, 2.2, { dashArray: '1.5 2.0' }),
        strokePath(`M ${claspX} ${claspY} C ${r2(claspX + 3.0)} ${r2(claspY + 5.2)}, ${r2(claspX + 1.0)} ${r2(claspY + 10.2)}, ${r2(claspX - 3.2)} ${r2(claspY + 13.4)}`, colors.primary, 1.2, { dashArray: '1.5 2.0' }),
        circle(rc.x, rc.y, rad, { fill: colors.secondary, opacity: 0.24, skipInSilhouette: true }),
        circle(rc.x, rc.y, rad, { fill: 'none', stroke: ink, strokeWidth: 3.1 }),
        circle(rc.x, rc.y, rad, { fill: 'none', stroke: colors.primary, strokeWidth: 1.7 }),
        circle(claspX, claspY, 1.5, { fill: colors.primary, stroke: ink, strokeWidth: 1.3 }),
        strokePath(`M ${r2(rc.x - rad * 0.54)} ${r2(rc.y - rad * 0.22)} A ${r2(rad * 0.6)} ${r2(rad * 0.6)} 0 0 1 ${r2(rc.x - rad * 0.08)} ${r2(rc.y - rad * 0.6)}`, colors.accent, 1.4, { opacity: 0.85, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.6, lensHeight: 12.6 });
      return buildLensGlintLayer(fit, colors.accent, false, 1.85);
    },
  }),
  /* 8. SUNBEAM SHADES (1-4 Sunny Gecko Inspired Eyewear) ------------------- */
  defineCosmetic({
    id: 'sunbeam_shades', name: 'Sunbeam Shades', slot: 'eyewear', category: 'Meadow Style', icon: 'lorc/sun',
    tagline: 'Flared golden sun-ray frames built for dazzling Prism matches.', physics: 'rigid', previewEmotion: 'cool_shades', animatedMode: 'lens_glint',
    swatches: [
      swatch('sunny_amber', 'Sunny Amber', '#E4A63A', '#B85C3A', HIGHLIGHT),
      swatch('gecko_lime', 'Sunbeam Sage', '#78A358', '#36543A', '#F7E7A6'),
      swatch('sunset_coral', 'Sunset Coral', '#CA6452', '#4C2B32', '#F8E3B4'),
      swatch('sky_mirage', 'Desert Sky', '#6398B6', '#2E465C', HIGHLIGHT),
    ],
    renderFront: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.3 };
      const fit = computeEyewearFit(raisedEyes, { lensWidth: 12.8, lensHeight: 8.6, bridgeOffsetRatio: -0.18, templeOffsetRatio: -0.22 });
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
      return eyewearGroup(fit, [
        lensShadow(lc.x, lc.y + hh + 0.8, hw * 0.78),
        lensShadow(rc.x, rc.y + hh + 0.8, hw * 0.78),
        ...symmetricTempleArms(fit, colors.primary, 2.0, ink),
        strokePath(`M ${r2(lc.x - hw * 1.05)} ${r2(lc.y - hh * 1.05)} L ${r2(lc.x - hw * 1.42)} ${r2(lc.y - hh * 1.42)} M ${r2(rc.x + hw * 1.05)} ${r2(rc.y - hh * 1.05)} L ${r2(rc.x + hw * 1.42)} ${r2(rc.y - hh * 1.42)}`, ink, 3.1, { lineCap: 'round' }),
        strokePath(`M ${r2(lc.x - hw * 1.05)} ${r2(lc.y - hh * 1.05)} L ${r2(lc.x - hw * 1.42)} ${r2(lc.y - hh * 1.42)} M ${r2(rc.x + hw * 1.05)} ${r2(rc.y - hh * 1.05)} L ${r2(rc.x + hw * 1.42)} ${r2(rc.y - hh * 1.42)}`, colors.primary, 1.5, { lineCap: 'round' }),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.6)} ${fit.bridgeEndX} ${fit.bridgeY}`, ink, 3.1),
        strokePath(`M ${fit.bridgeStartX} ${fit.bridgeY} Q ${fit.centerX} ${r2(fit.bridgeY - 1.6)} ${fit.bridgeEndX} ${fit.bridgeY}`, colors.primary, 1.7),
        path(wingLens(lc.x, lc.y, -1), { fill: colors.secondary, opacity: 0.9, stroke: colors.primary, strokeWidth: 2.4 }),
        path(wingLens(rc.x, rc.y, 1), { fill: colors.secondary, opacity: 0.9, stroke: colors.primary, strokeWidth: 2.4 }),
        strokePath(wingLens(lc.x, lc.y, -1), ink, SW_FINE),
        strokePath(wingLens(rc.x, rc.y, 1), ink, SW_FINE),
        circle(r2(lc.x - hw * 0.72), r2(lc.y - hh * 0.65), 0.85, { fill: colors.accent, skipInSilhouette: true }),
        circle(r2(rc.x + hw * 0.72), r2(rc.y - hh * 0.65), 0.85, { fill: colors.accent, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y - 1.3 + 0.8) }),
    renderAnimated: (sockets, colors) => {
      const raisedEyes = { ...sockets.eyes, y: sockets.eyes.y - 1.3 };
      const fit = computeEyewearFit(raisedEyes, { lensWidth: 12.8, lensHeight: 8.6, bridgeOffsetRatio: -0.18, templeOffsetRatio: -0.22 });
      return buildLensGlintLayer(fit, colors.accent, true, 1.85);
    },
  }),
  /* 9. GECKO GOGGLES (1-4 Sunny Gecko Inspired Explorer Goggles) ----------- */
  defineCosmetic({
    id: 'gecko_goggles', name: 'Sunburst Goggles', slot: 'eyewear', category: 'Meadow Style', icon: 'lorc/spectacle-lenses',
    tagline: 'Big round sunlit brass goggles built for spotting sneaky flips.', physics: 'rigid', previewEmotion: 'aha_hint', animatedMode: 'lens_glint',
    swatches: [
      swatch('brass_meadow', 'Brass Meadow', '#C78E45', '#9AD2A2', '#7D5134'),
      swatch('copper_canyon', 'Copper Sun', '#BA6748', '#F2CC82', '#5A3B2E'),
      swatch('sage_scout', 'Sage Scout', '#5E8E7C', '#B6DFEA', '#3F5D52'),
      swatch('berry_pilot', 'Berry Pilot', '#A85D70', '#F4C6CE', '#6B3B48'),
    ],
    renderFront: (sockets, colors) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.2, lensHeight: 12.2, bridgeOffsetRatio: 0, templeOffsetRatio: 0 });
      const ink = colors.stroke ?? INK;
      const { leftCenter: lc, rightCenter: rc } = fit;
      const rad = r2(fit.lensWidth * 0.5);
      return eyewearGroup(fit, [
        lensShadow(lc.x, lc.y + rad + 0.6, rad * 0.76),
        lensShadow(rc.x, rc.y + rad + 0.6, rad * 0.76),
        ...symmetricTempleArms(fit, colors.accent, 2.7, ink),
        rect(r2(fit.bridgeStartX - 0.5), r2(fit.bridgeY - 1.6), r2(Math.max(2.6, fit.bridgeEndX - fit.bridgeStartX + 1.0)), 3.2, { rx: 1.2, fill: colors.accent, stroke: ink, strokeWidth: 1.3 }),
        circle(lc.x, lc.y, r2(rad + 1.15), { fill: colors.primary, stroke: ink, strokeWidth: 1.8 }),
        circle(rc.x, rc.y, r2(rad + 1.15), { fill: colors.primary, stroke: ink, strokeWidth: 1.8 }),
        circle(lc.x, lc.y, r2(rad - 0.75), { fill: colors.secondary, opacity: 0.36, stroke: ink, strokeWidth: 1.25 }),
        circle(rc.x, rc.y, r2(rad - 0.75), { fill: colors.secondary, opacity: 0.36, stroke: ink, strokeWidth: 1.25 }),
        circle(r2(lc.x - rad - 0.1), r2(lc.y), 0.9, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
        circle(r2(rc.x + rad + 0.1), r2(rc.y), 0.9, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
        strokePath(`M ${r2(lc.x - rad * 0.52)} ${r2(lc.y - rad * 0.24)} A ${r2(rad * 0.58)} ${r2(rad * 0.58)} 0 0 1 ${r2(lc.x - rad * 0.06)} ${r2(lc.y - rad * 0.56)}`, HIGHLIGHT, 1.45, { opacity: 0.82, skipInSilhouette: true }),
        strokePath(`M ${r2(rc.x - rad * 0.52)} ${r2(rc.y - rad * 0.24)} A ${r2(rad * 0.58)} ${r2(rad * 0.58)} 0 0 1 ${r2(rc.x - rad * 0.06)} ${r2(rc.y - rad * 0.56)}`, HIGHLIGHT, 1.45, { opacity: 0.82, skipInSilhouette: true }),
      ]);
    },
    animatedAnchor: (sockets) => ({ x: sockets.eyes.x, y: r2(sockets.eyes.y + 1.1) }),
    renderAnimated: (sockets) => {
      const fit = computeEyewearFit(sockets.eyes, { lensWidth: 12.2, lensHeight: 12.2 });
      return buildLensGlintLayer(fit, HIGHLIGHT, true, 1.85);
    },
  }),
  ...ALIEN_EYEWEAR,
];

export const EYEWEAR_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(EYEWEAR);
