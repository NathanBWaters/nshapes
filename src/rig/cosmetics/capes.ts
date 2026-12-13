import { ALIEN_CAPES } from './alienCapes';
import type { CosmeticItemDef, RigShapeSpec } from '../types';
import {
  HIGHLIGHT, INK, SW, SW_INNER, capeGroup, capeLayer, castShadow, circle, darken, defineCosmetic,
  ellipse, indexById, line, makePlushOrb, makeTone, neckLayer, path, poly, rect, rim, sparkle,
  star, strokePath, swatch,
} from '../shapeDsl';

export const CAPES: readonly CosmeticItemDef[] = [
  /* 1. HERO CAPE ----------------------------------------------------------- */
  defineCosmetic({
    id: 'hero_cape', name: 'Hero Cape', slot: 'cape', category: 'Heroic', icon: 'lorc/comet-spark',
    tagline: 'Billows dramatically on both flanks even indoors.', physics: 'flowing', previewEmotion: 'victory_proud',
    swatches: [
      swatch('crimson_hero', 'Storybook Crimson', '#B3493D', '#853027', '#E9C358'),
      swatch('royal_plum', 'Royal Plum', '#6E5184', '#4C365E', '#EED078'),
      swatch('sage_vanguard', 'Forest Vanguard', '#4D786B', '#34544A', '#DF9550'),
      swatch('charcoal_knight', 'Charcoal Cloak', '#3C3F4A', '#262830', '#83B4CE'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -18.0 -1.8 C -27.5 2.4, -39.5 11.8, -43.5 24.4 C -40.2 28.6, -30.5 30.2, -18.5 28.4 C -7.0 26.8, 7.0 26.8, 18.5 28.4 C 30.5 30.2, 40.2 28.6, 43.5 24.4 C 39.5 11.8, 27.5 2.4, 18.0 -1.8 Q 0 1.2 -18.0 -1.8 Z', { gradient: makeTone(colors.primary, 0.24, 0.18), stroke: ink, strokeWidth: SW }),
      path('M -42.4 23.2 C -37.2 26.8, -28.0 26.8, -17.6 25.8 C -6.5 24.8, 6.5 24.8, 17.6 25.8 C 28.0 26.8, 37.2 26.8, 42.4 23.2 L 43.2 25.2 C 38.4 29.0, 29.2 30.2, 18.2 28.6 C 6.8 27.0, -6.8 27.0, -18.2 28.6 C -29.2 30.2, -38.4 29.0, -43.2 25.2 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER }),
      strokePath('M -40.6 21.4 C -35.4 24.2, -27.6 24.4, -18.4 23.6 M 18.4 23.6 C 27.6 24.4, 35.4 24.2, 40.6 21.4', colors.accent, 2.3, { lineCap: 'round' }),
      rim('M -22.5 2.0 C -30.5 6.8, -36.5 13.4, -39.6 19.6', { strokeWidth: 1.9, opacity: 0.45 }),
      strokePath('M -25.8 6.0 C -31.2 12.0, -35.8 18.0, -38.8 23.2 M -20.5 9.8 C -24.6 15.2, -28.0 20.0, -29.8 24.2 M 25.8 6.0 C 31.2 12.0, 35.8 18.0, 38.8 23.2 M 20.5 9.8 C 24.6 15.2, 28.0 20.0, 29.8 24.2', colors.secondary, SW_INNER, { opacity: 0.72, skipInSilhouette: true }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      path('M -15.4 -1.4 C -8.6 2.6, 8.6 2.6, 15.4 -1.4 L 14.6 1.2 C 8.0 4.6, -8.0 4.6, -14.6 1.2 Z', { gradient: makeTone(colors.primary, 0.16, 0.2), stroke: ink, strokeWidth: 1.7 }),
      circle(-8.6, 1.4, 1.35, { radialGradient: makePlushOrb(colors.accent, 0.36, 0.22, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.0 }),
      circle(8.6, 1.4, 1.35, { radialGradient: makePlushOrb(colors.accent, 0.36, 0.22, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.0 }),
      circle(0, 2.3, 2.3, { radialGradient: makePlushOrb(colors.accent, 0.38, 0.22, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.25 }),
    ]),
  }),
  /* 2. FAIRY WINGS --------------------------------------------------------- */
  defineCosmetic({
    id: 'fairy_wings', name: 'Fairy Wings', slot: 'cape', category: 'Fantasy', icon: 'delapouite/sparkles',
    tagline: 'Pastel storybook butterfly wings dusted with shimmer.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('pixie_aqua', 'Pastel Aqua', '#97CBD2', '#E2A0AA', '#F5E4A4'),
      swatch('monarch_honey', 'Monarch Honey', '#EBC263', '#DC8668', HIGHLIGHT),
      swatch('lavender_mist', 'Lavender Fairy', '#C5B0D8', '#9AC0D8', '#F5E4A4'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -16 2 C -24 -12, -39 -16, -45 -6 C -47 1, -39 10, -18 9 Z', { gradient: makeTone(colors.primary, 0.24, 0.14), opacity: 0.92, stroke: ink, strokeWidth: SW }),
      path('M 16 2 C 24 -12, 39 -16, 45 -6 C 47 1, 39 10, 18 9 Z', { gradient: makeTone(colors.primary, 0.24, 0.14), opacity: 0.92, stroke: ink, strokeWidth: SW }),
      path('M -18 9 C -29 9, -41 14, -39 22 C -37 27, -26 24, -18 15 Z', { gradient: makeTone(colors.secondary, 0.2, 0.16), opacity: 0.92, stroke: ink, strokeWidth: SW }),
      path('M 18 9 C 29 9, 41 14, 39 22 C 37 27, 26 24, 18 15 Z', { gradient: makeTone(colors.secondary, 0.2, 0.16), opacity: 0.92, stroke: ink, strokeWidth: SW }),
      strokePath('M -22 4 Q -32 -5 -40 -5 M 22 4 Q 32 -5 40 -5 M -22 12 Q -30 16 -35 19 M 22 12 Q 30 16 35 19', HIGHLIGHT, SW_INNER, { opacity: 0.8, skipInSilhouette: true }),
      circle(-38, -5, 2.3, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      circle(38, -5, 2.3, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      sparkle(-43, -13, 2.6, { fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      sparkle(43, -13, 2.6, { fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
    ]),
  }),
  /* 3. JET PACK ------------------------------------------------------------ */
  defineCosmetic({
    id: 'jet_pack', name: 'Jet Pack', slot: 'cape', category: 'Sci-Fi', icon: 'lorc/fireball',
    tagline: 'Twin retro tin thrusters for supersonic match streaks.', physics: 'rigid', previewEmotion: 'fired_up',
    swatches: [
      swatch('retro_rocket', 'Retro Tin', '#BEC6CE', '#B84D40', '#EFC959'),
      swatch('star_ranger', 'Star Ranger', '#F3EFE6', '#4F7A6E', '#83B4CE'),
      swatch('gold_turbo', 'Brass Turbo', '#E2B652', '#5E436B', '#E38A4B'),
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeBooster = (side: -1 | 1): readonly RigShapeSpec[] => {
        const bx = side < 0 ? -36.5 : 26.5;
        const cx = side < 0 ? -31.5 : 31.5;
        return [
          poly(side < 0 ? '-35,9 -43,16 -35,17' : '35,9 43,16 35,17', { gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 2.0 }),
          rect(bx, -1.5, 10.0, 19.0, { rx: 4.5, gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: SW }),
          path(`M ${bx} 2.6 C ${bx} -3.4, ${bx + 10} -3.4, ${bx + 10} 2.6 Z`, { gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 2.0 }),
          rect(bx, 7.4, 10.0, 3.2, { fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER }),
          poly(`${bx + 1.5},17.5 ${bx + 8.5},17.5 ${bx + 9.4},20.6 ${bx + 0.6},20.6`, { fill: '#565D66', stroke: ink, strokeWidth: 1.8 }),
          path(`M ${cx - 3.4} 20.6 C ${cx - 4.6} 24.4, ${cx - 1.8} 28.0, ${cx} 30.0 C ${cx + 1.8} 28.0, ${cx + 4.6} 24.4, ${cx + 3.4} 20.6 Z`, { fill: '#E28644', stroke: ink, strokeWidth: 1.7 }),
          path(`M ${cx - 1.9} 20.8 C ${cx - 2.4} 23.6, ${cx - 0.9} 26.2, ${cx} 27.6 C ${cx + 0.9} 26.2, ${cx + 2.4} 23.6, ${cx + 1.9} 20.8 Z`, { radialGradient: makePlushOrb(colors.accent, 0.4, 0.12, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), skipInSilhouette: true }),
        ];
      };
      return capeGroup(sockets, [
        ...makeBooster(-1),
        ...makeBooster(1),
      ]);
    },
    renderFront: neckLayer((colors, ink) => [
      line(-11.5, -0.6, -9.5, 8.4, ink, 3.6),
      line(-11.5, -0.6, -9.5, 8.4, '#7B838C', 1.8),
      line(11.5, -0.6, 9.5, 8.4, ink, 3.6),
      line(11.5, -0.6, 9.5, 8.4, '#7B838C', 1.8),
      line(-10.2, 5.8, 10.2, 5.8, ink, 2.6),
      rect(-2.2, 4.0, 4.4, 3.6, { rx: 0.9, fill: colors.secondary, stroke: ink, strokeWidth: 1.4 }),
    ]),
  }),
  /* 4. ANGEL WINGS --------------------------------------------------------- */
  defineCosmetic({
    id: 'angel_wings', name: 'Angel Wings', slot: 'cape', category: 'Celestial', icon: 'lorc/angel-wings',
    tagline: 'Plush ivory feathers lifting pure-hearted mochis.', physics: 'floating', previewEmotion: 'phew_relief',
    swatches: [
      swatch('ivory_seraph', 'Ivory Seraph', '#FBF5E8', '#DFD4C2', '#E9C358'),
      swatch('honey_seraph', 'Honey Gold', '#F6E4A8', '#DFB654', HIGHLIGHT),
      swatch('raven_midnight', 'Charcoal Raven', '#494E5A', '#2E323B', '#8BBCD2'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -16 2 C -23 -9, -35 -16, -45 -10 C -46.5 -7, -42 -4, -39 -3.6 C -44 -2, -44.5 2, -40 3.6 C -42.5 6, -41.5 9.8, -36.5 10.0 C -37.5 13.5, -34 16.5, -28.5 15.0 C -23 13.5, -19 10.5, -16 9 Z', { gradient: makeTone(colors.primary, 0.1, 0.16), stroke: ink, strokeWidth: SW }),
      path('M 16 2 C 23 -9, 35 -16, 45 -10 C 46.5 -7, 42 -4, 39 -3.6 C 44 -2, 44.5 2, 40 3.6 C 42.5 6, 41.5 9.8, 36.5 10.0 C 37.5 13.5, 34 16.5, 28.5 15.0 C 23 13.5, 19 10.5, 16 9 Z', { gradient: makeTone(colors.primary, 0.1, 0.16), stroke: ink, strokeWidth: SW }),
      strokePath('M -23 1 C -29 -5, -36 -8, -40 -5 M -23 5 C -29 2, -35 1, -38 3 M 23 1 C 29 -5, 36 -8, 40 -5 M 23 5 C 29 2, 35 1, 38 3', darken(colors.primary, 0.24), SW_INNER, { skipInSilhouette: true }),
      strokePath('M -21 -0.5 C -26 -7.5, -34 -12, -41 -9.5', colors.accent, 2.0, { opacity: 0.85, skipInSilhouette: true }),
      strokePath('M 21 -0.5 C 26 -7.5, 34 -12, 41 -9.5', colors.accent, 2.0, { opacity: 0.85, skipInSilhouette: true }),
      sparkle(-44, -14, 2.5, { fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      sparkle(44, -14, 2.5, { fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
    ]),
  }),
  /* 5. STAR BACKPACK ------------------------------------------------------- */
  defineCosmetic({
    id: 'star_backpack', name: 'Star Backpack', slot: 'cape', category: 'Adventure', icon: 'lorc/swap-bag',
    tagline: 'Cozy hiker rucksack packed with snacks & lucky clovers.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('camp_denim', 'Campfire Denim', '#5D80A6', '#D98648', '#EFC959'),
      swatch('berry_scout', 'Berry Scout', '#C46C7B', '#F4ECDE', '#EED078'),
      swatch('meadow_pack', 'Forest Hiker', '#56785E', '#A87343', '#EFC959'),
    ],
    renderBack: capeLayer((colors, ink) => [
      rect(-35.5, -4.5, 71.0, 8.2, { rx: 4.0, gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 2.2 }),
      rect(-33.5, 1.5, 67.0, 22.5, { rx: 7.5, gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
      rect(-37.5, 11.5, 7.0, 10.2, { rx: 2.8, gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 2.0 }),
      rect(30.5, 11.5, 7.0, 10.2, { rx: 2.8, gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 2.0 }),
      star(-35.8, 16.5, 3.5, 1.55, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.3 }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      strokePath('M -13.5 -0.8 C -15.2 4.2, -14.2 8.2, -10.5 10.2', ink, 4.4),
      strokePath('M -13.5 -0.8 C -15.2 4.2, -14.2 8.2, -10.5 10.2', colors.secondary, 2.3),
      strokePath('M 13.5 -0.8 C 15.2 4.2, 14.2 8.2, 10.5 10.2', ink, 4.4),
      strokePath('M 13.5 -0.8 C 15.2 4.2, 14.2 8.2, 10.5 10.2', colors.secondary, 2.3),
    ]),
  }),
  /* 6. COZY SCARF TAILS ---------------------------------------------------- */
  defineCosmetic({
    id: 'cozy_scarf_tails', name: 'Cozy Scarf Tails', slot: 'cape', category: 'Cozy & Bright', icon: 'lorc/feather',
    tagline: 'Fluttering striped wool tails catching autumn breezes.', physics: 'flowing', previewEmotion: 'pet_blush',
    swatches: [
      swatch('cranberry_gold', 'Cranberry & Gold', '#B34C3E', '#E9C358', '#F6EEE0'),
      swatch('winter_pine', 'Winter Pine', '#4D786B', '#F6EEE0', '#DF904F'),
      swatch('lavender_knit', 'Lavender Wool', '#7B6494', '#F2DCE4', '#F8F2E6'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -16 0 C -27 -1, -37 2, -43 9 L -39 15 C -32 10, -24 8, -15 6 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
      line(-27, 1.0, -25, 7.4, colors.secondary, 2.6),
      line(-35, 3.4, -33, 10.2, colors.secondary, 2.6),
      line(-42.2, 10.2, -45.2, 12.2, colors.accent, 2.1),
      line(-40.6, 13.4, -43.8, 15.8, colors.accent, 2.1),
      path('M 16 2 C 26 2, 34 6, 40 13 L 35 18 C 28 13, 21 10, 15 8 Z', { fill: darken(colors.primary, 0.22), stroke: ink, strokeWidth: SW }),
      line(27, 4.4, 25, 10.4, colors.secondary, 2.4),
      line(39.0, 14.2, 42.2, 16.5, colors.accent, 2.1),
      line(36.6, 16.8, 39.4, 19.4, colors.accent, 2.1),
    ]),
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -15.4 2.4 C -9.2 8.2, 9.2 8.2, 15.4 2.4 C 9.0 6.4, -9.0 6.4, -15.4 2.4 Z', 0.2),
      path('M -16.5 -1.8 C -17.5 3.6, -9.5 6.4, 0 6.4 C 9.5 6.4, 17.5 3.6, 16.5 -1.8 Q 0 2.4 -16.5 -1.8 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.2 }),
      line(-7.5, 0.4, -8.2, 5.4, colors.secondary, 2.3),
      line(7.5, 0.4, 8.2, 5.4, colors.secondary, 2.3),
    ]),
  }),
  /* 7. LILY PAD CLOAK (1-3 Clover Frog Inspired Cape) ---------------------- */
  defineCosmetic({
    id: 'lily_pad_cloak', name: 'Lily Pad Cloak', slot: 'cape', category: 'Critter Inspired', icon: 'lorc/vine-leaf',
    tagline: 'Broad pond-leaf mantle clasped with a blooming pink water lily.', physics: 'flowing', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('pond_lily', 'Pond Lily', '#5E9462', '#3E6B45', '#E397A8'),
      swatch('autumn_lotus', 'Autumn Lotus', '#C47C46', '#8A5026', '#F5E4A4'),
      swatch('twilight_reed', 'Twilight Reed', '#4D7E87', '#31575F', '#EBB6B8'),
      swatch('blossom_pad', 'Lotus Mist', '#8F708E', '#614761', '#F4DF95'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -18.0 -2.4 C -32.0 0.4, -42.5 9.6, -42.0 19.6 C -41.4 26.8, -31.2 29.2, -17.5 27.6 C -6.4 26.4, 6.4 26.4, 17.5 27.6 C 24.4 28.4, 30.8 27.6, 34.4 25.0 L 29.0 17.6 L 39.2 19.8 C 43.2 12.2, 34.2 1.0, 18.0 -2.4 Q 0 1.0 -18.0 -2.4 Z', { gradient: makeTone(colors.primary, 0.22, 0.18), stroke: ink, strokeWidth: SW }),
      strokePath('M -20.0 7.6 Q -30.0 10.6 -38.8 16.4 M -18.4 14.0 Q -26.4 18.8 -32.2 24.4 M 20.0 7.6 Q 29.5 10.4 37.6 15.2 M 18.4 14.2 Q 24.2 18.6 28.6 24.0', colors.secondary, SW_INNER, { lineCap: 'round', opacity: 0.78, skipInSilhouette: true }),
      circle(-33.2, 17.6, 2.3, { radialGradient: makePlushOrb('#C8EDF2', 0.48, 0.14, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
      rim('M -24.5 1.8 C -33.2 5.4, -38.6 11.2, -39.4 17.4', { strokeWidth: 1.8, opacity: 0.48 }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      path('M -14.8 -1.2 C -8.0 2.4, 8.0 2.4, 14.8 -1.2 L 14.0 1.2 C 7.6 4.4, -7.6 4.4, -14.0 1.2 Z', { gradient: makeTone(colors.primary, 0.16, 0.2), stroke: ink, strokeWidth: 1.6 }),
      ellipse(-2.4, 2.2, 2.4, 1.6, { transform: 'rotate(-26 -2.4 2.2)', fill: colors.accent, stroke: ink, strokeWidth: 1.1 }),
      ellipse(2.4, 2.2, 2.4, 1.6, { transform: 'rotate(26 2.4 2.2)', fill: colors.accent, stroke: ink, strokeWidth: 1.1 }),
      ellipse(0, 1.8, 1.8, 2.4, { gradient: makeTone(colors.accent, 0.24, 0.14), stroke: ink, strokeWidth: 1.2 }),
    ]),
  }),
  /* 8. CLOVER FROG PACK (1-3 Clover Frog Inspired Backpack) ---------------- */
  defineCosmetic({
    id: 'pond_frog_pack', name: 'Clover Frog Pack', slot: 'cape', category: 'Critter Inspired', icon: 'lorc/frog',
    tagline: 'Chubby plush frog satchel whose big eyes peek over your shoulders.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('clover_frog', 'Clover Frog', '#6D9E60', '#F5EBD6', '#E5949A'),
      swatch('sunny_dart', 'Sunny Dart', '#E5B24C', '#FFF6E4', '#C96352'),
      swatch('berry_tadpole', 'Berry Frog', '#C67482', '#FDF3EC', '#E9C358'),
      swatch('pond_denim', 'Pond Slate', '#5A82A0', '#F4EFE4', '#8CC4A8'),
    ],
    renderBack: capeLayer((colors, ink) => [
      circle(-25.0, -5.8, 7.4, { gradient: makeTone(colors.primary, 0.24, 0.16), stroke: ink, strokeWidth: SW }),
      circle(25.0, -5.8, 7.4, { gradient: makeTone(colors.primary, 0.24, 0.16), stroke: ink, strokeWidth: SW }),
      path('M -34.0 0.6 C -39.5 6.8, -39.2 18.8, -32.2 23.8 C -23.0 27.6, 23.0 27.6, 32.2 23.8 C 39.2 18.8, 39.5 6.8, 34.0 0.6 C 24.0 -3.2, -24.0 -3.2, -34.0 0.6 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: SW }),
      circle(-25.4, -6.2, 4.3, { fill: colors.secondary, stroke: ink, strokeWidth: 1.6 }),
      circle(25.4, -6.2, 4.3, { fill: colors.secondary, stroke: ink, strokeWidth: 1.6 }),
      circle(-25.0, -6.0, 2.0, { fill: ink, skipInSilhouette: true }),
      circle(25.0, -6.0, 2.0, { fill: ink, skipInSilhouette: true }),
      circle(-25.8, -6.9, 0.85, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(24.2, -6.9, 0.85, { fill: HIGHLIGHT, skipInSilhouette: true }),
      ellipse(-32.6, 13.8, 3.4, 2.4, { fill: colors.accent, stroke: ink, strokeWidth: 1.3, skipInSilhouette: true }),
      ellipse(32.6, 13.8, 3.4, 2.4, { fill: colors.accent, stroke: ink, strokeWidth: 1.3, skipInSilhouette: true }),
      strokePath('M -34.0 18.6 C -26.0 22.8, 26.0 22.8, 34.0 18.6', colors.secondary, 1.6, { dashArray: '2.2 2.0', opacity: 0.82, skipInSilhouette: true }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      strokePath('M -13.6 -1.6 C -11.4 2.4, -10.4 6.2, -10.0 9.6', ink, 4.4, { lineCap: 'round' }),
      strokePath('M -13.6 -1.6 C -11.4 2.4, -10.4 6.2, -10.0 9.6', colors.primary, 2.2, { lineCap: 'round' }),
      strokePath('M 13.6 -1.6 C 11.4 2.4, 10.4 6.2, 10.0 9.6', ink, 4.4, { lineCap: 'round' }),
      strokePath('M 13.6 -1.6 C 11.4 2.4, 10.4 6.2, 10.0 9.6', colors.primary, 2.2, { lineCap: 'round' }),
      rect(-11.6, 3.2, 3.0, 2.4, { rx: 0.7, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
      rect(8.6, 3.2, 3.0, 2.4, { rx: 0.7, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
    ]),
  }),
  ...ALIEN_CAPES,
];

export const CAPES_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(CAPES);
