import { ALIEN_NECKWEAR } from './alienNeck';
import type { CosmeticItemDef, RigShapeSpec } from '../types';
import {
  HIGHLIGHT, INK, SW, SW_FINE, SW_INNER, castShadow, circle, darken, defineCosmetic, ellipse,
  indexById, line, makePlushOrb, makeTone, neckGroup, neckLayer, path, rect, rim, star, strokePath,
  swatch,
} from '../shapeDsl';

export const NECKWEAR: readonly CosmeticItemDef[] = [
  /* 1. STAR BANDANA (Matches Ref #01 Fox, #06 Pig, #09 Corgi, #10 Frog!) --- */
  defineCosmetic({
    id: 'star_bandana', name: 'Star Bandana', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/flat-star',
    tagline: 'Cozy folded triangle bandana tied with fluttering side tails.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('fox_cocoa', 'Fox Cocoa', '#563D30', '#3F2B21', '#F6EEE0'),
      swatch('corgi_slate', 'Corgi Slate Blue', '#839EC0', '#5E7899', '#839EC0'),
      swatch('terracotta_red', 'Storybook Red', '#B34C3E', '#873328', '#FBF5EA'),
      swatch('woodland_sage', 'Woodland Sage', '#6B8B6C', '#4C664D', '#FBF5EA'),
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const showStar = colors.accent.toLowerCase() !== colors.primary.toLowerCase();
      const shapes: RigShapeSpec[] = [
        castShadow('M -15.4 -0.8 C -12.0 4.0, -6.2 7.8, 0 11.0 C 6.2 7.8, 12.0 4.0, 15.4 -0.8 C 11.8 3.2, 5.8 6.6, 0 9.4 C -5.8 6.6, -11.8 3.2, -15.4 -0.8 Z', 0.2),
        path('M 15.6 -1.0 C 19.4 -3.6, 23.0 -3.8, 24.4 -2.2 C 23.0 0.2, 19.6 1.5, 16.0 1.2 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.0 }),
        strokePath('M 17.4 -0.8 Q 20.2 -1.8 22.6 -2.0', colors.secondary, SW_FINE, { opacity: 0.72, skipInSilhouette: true }),
        path('M 15.4 0.9 C 19.2 1.3, 22.4 3.0, 23.4 5.0 C 20.6 5.2, 17.4 4.0, 15.0 2.2 Z', { gradient: makeTone(colors.secondary, 0.1, 0.22), stroke: ink, strokeWidth: 2.0 }),
        ellipse(15.6, 0.4, 2.2, 1.9, { gradient: makeTone(colors.primary, 0.18, 0.2), stroke: ink, strokeWidth: 1.9 }),
        path('M -16.6 -2.2 C -9.2 1.2, 9.2 1.2, 16.6 -2.2 C 13.6 2.8, 7.0 6.6, 0 9.4 C -7.0 6.6, -13.6 2.8, -16.6 -2.2 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: SW }),
        strokePath('M -12.6 -0.2 C -5.6 3.0, 5.6 3.0, 12.6 -0.2', ink, SW_FINE, { opacity: 0.65, skipInSilhouette: true }),
        strokePath('M -8.4 2.2 C -3.6 4.4, 3.6 4.4, 8.4 2.2', colors.secondary, SW_FINE, { opacity: 0.82, skipInSilhouette: true }),
      ];
      if (showStar) {
        shapes.push(star(0, 4.7, 2.35, 1.02, { tips: 5, fill: 'none', stroke: colors.accent, strokeWidth: 1.1, skipInSilhouette: true }));
      }
      return neckGroup(sockets, shapes);
    },
  }),
  /* 2. STRIPED FRINGE SCARF (Matches Ref #02 Tiger's Cozy Knit Scarf!) ----- */
  defineCosmetic({
    id: 'striped_fringe_scarf', name: 'Striped Fringe Scarf', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/feather',
    tagline: 'Cozy stitched wool scarf with tiny dangling fringe.', physics: 'flowing', previewEmotion: 'pet_blush',
    swatches: [
      swatch('tiger_cocoa', 'Tiger Cocoa', '#8E6A52', '#F3E7D3', '#6E4E3B'),
      swatch('cranberry_wool', 'Cranberry Wool', '#A84842', '#F6ECD8', '#7D302B'),
      swatch('misty_slate', 'Winter Slate', '#5E7A96', '#F4ECDE', '#425970'),
      swatch('honey_ochre', 'Autumn Mustard', '#CE9B48', '#FBF3E2', '#9B702D'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -18.0 2.0 C -10.8 8.2, 10.8 8.2, 18.0 2.0 C 10.6 6.4, -10.6 6.4, -18.0 2.0 Z', 0.2),
      castShadow('M -13.4 10.6 L -6.4 12.2 L -5.4 4.2 L -4.4 4.4 L -5.8 13.4 L -13.2 11.8 Z', 0.18),
      path('M -18.2 -2.6 C -11.0 2.6, 11.0 2.6, 18.2 -2.6 L 18.8 1.6 C 11.5 6.8, -11.5 6.8, -18.8 1.6 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
      strokePath('M -15.0 -0.2 L -15.4 3.4 M -4.2 1.8 L -4.2 5.4 M 1.6 2.0 L 1.6 5.6 M 7.6 1.6 L 7.8 5.2 M 13.6 0.2 L 14.0 3.8', colors.secondary, SW_INNER, { dashArray: '1.2 1.2', skipInSilhouette: true }),
      strokePath('M -16.8 -0.6 L -14.2 1.6 M 16.8 -0.6 L 14.2 1.6', ink, SW_FINE, { skipInSilhouette: true }),
      path('M -12.6 0.8 L -5.6 2.2 L -7.0 11.8 L -14.0 10.4 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: 2.2 }),
      line(-13.1, 8.0, -7.1, 9.2, colors.secondary, 1.6, { skipInSilhouette: true }),
      line(-11.4, 5.2, -8.6, 5.8, colors.secondary, SW_FINE, { dashArray: '1.1 1.1', skipInSilhouette: true }),
      strokePath('M -13.4 10.6 L -13.8 13.4 M -11.9 10.9 L -12.2 13.8 M -10.4 11.2 L -10.7 14.1 M -8.9 11.5 L -9.2 14.3 M -7.4 11.8 L -7.7 14.5', ink, 1.6),
    ]),
  }),
  /* 3. EXPLORER NECKERCHIEF (Matches Ref #07 Panda's Sage Scout Tie!) ------ */
  defineCosmetic({
    id: 'explorer_neckerchief', name: 'Explorer Neckerchief', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/compass',
    tagline: 'Scout-knotted sage kerchief — pairs like magic with Explorer Vest!', physics: 'flowing', previewEmotion: 'focused',
    swatches: [
      swatch('panda_sage', 'Panda Scout Sage', '#B5B27F', '#8E8B5D', '#D5D2A5'),
      swatch('trail_terracotta', 'Trail Terracotta', '#C0674C', '#964B35', '#D88B72'),
      swatch('compass_blue', 'Sky Compass', '#7A99B8', '#597694', '#9DB8D2'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -13.2 2.4 C -7.0 6.2, 7.0 6.2, 13.2 2.4 C 6.8 5.2, -6.8 5.2, -13.2 2.4 Z', 0.16),
      path('M -14.0 0.4 C -7.8 2.6, -2.8 3.2, 0 3.2 C 2.8 3.2, 7.8 2.6, 14.0 0.4 C 13.2 3.0, 7.6 5.6, 0 5.6 C -7.6 5.6, -13.2 3.0, -14.0 0.4 Z', { gradient: makeTone(colors.accent, 0.22, 0.08), stroke: ink, strokeWidth: 1.85 }),
      path('M -0.8 4.8 C -4.0 6.4, -5.6 9.8, -4.6 12.6 C -1.8 11.4, 0.1 8.4, 0.2 5.2 Z', { gradient: makeTone(colors.accent, 0.18, 0.12), stroke: ink, strokeWidth: 1.8 }),
      path('M 0.8 4.8 C 4.0 6.4, 5.6 9.8, 4.6 12.6 C 1.8 11.4, -0.1 8.4, -0.2 5.2 Z', { gradient: makeTone(colors.primary, 0.2, 0.12), stroke: ink, strokeWidth: 1.8 }),
      ellipse(0, 4.5, 2.65, 2.0, { gradient: makeTone(colors.accent, 0.28, 0.1), stroke: ink, strokeWidth: 1.75 }),
      rim('M -1.1 3.7 Q 0 3.2 1.1 3.7', { strokeWidth: 1.05, opacity: 0.6 }),
    ]),
  }),
  /* 4. RED BELL COLLAR (Matches Ref #05 Tabby Cat's Bell Collar!) ---------- */
  defineCosmetic({
    id: 'red_bell_collar', name: 'Red Bell Collar', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/crown-coin',
    tagline: 'Cozy leather collar with a lucky brass jingle bell.', physics: 'bouncy', previewEmotion: 'pet_blush',
    swatches: [
      swatch('tabby_crimson', 'Tabby Crimson', '#AC463A', '#EFC759', HIGHLIGHT),
      swatch('meadow_teal', 'Meadow Teal', '#4F8B82', '#EFC759', HIGHLIGHT),
      swatch('espresso_gold', 'Espresso Leather', '#5A3E30', '#E8BC52', HIGHLIGHT),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -16.6 -0.2 C -10.2 6.8, 10.2 6.8, 16.6 -0.2 C 10.2 5.2, -10.2 5.2, -16.6 -0.2 Z', 0.2),
      ellipse(0.5, 9.4, 3.4, 1.35, { fill: INK, opacity: 0.22, skipInSilhouette: true }),
      path('M -17.0 -2.8 C -10.4 2.8, 10.4 2.8, 17.0 -2.8 L 17.3 -0.5 C 10.6 5.4, -10.6 5.4, -17.3 -0.5 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.3 }),
      strokePath('M -14.0 0.0 Q 0 4.6 14.0 0.0', darken(colors.primary, 0.35), SW_FINE, { opacity: 0.55, skipInSilhouette: true }),
      ellipse(0, 1.9, 1.4, 1.0, { fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER }),
      circle(0, 5.7, 4.1, { radialGradient: makePlushOrb(colors.secondary, 0.36, 0.26, { midOffset: 0.55 }), stroke: ink, strokeWidth: 2.2 }),
      strokePath('M -3.8 5.3 Q 0 6.5 3.8 5.3', ink, SW_FINE, { skipInSilhouette: true }),
      circle(0, 6.9, 1.05, { fill: ink, skipInSilhouette: true }),
      line(0, 7.7, 0, 9.4, ink, 1.4, { skipInSilhouette: true }),
      strokePath('M -2.4 3.6 C -1.3 2.4, 1.0 2.4, 2.2 3.4', colors.accent, 1.5, { opacity: 0.85, skipInSilhouette: true }),
    ]),
  }),
  /* 5. DAPPER BOWTIE ------------------------------------------------------- */
  defineCosmetic({
    id: 'dapper_bowtie', name: 'Dapper Bowtie', slot: 'neck', category: 'Dapper', icon: 'lorc/fedora',
    tagline: 'Crisp vintage silk bowtie for fancy puzzle nights.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('crimson_silk', 'Vintage Crimson', '#B1473E', '#40393A', '#E9C358'),
      swatch('navy_gala', 'Midnight Slate', '#495F7D', '#2E3A4A', '#F4ECDC'),
      swatch('mustard_dandy', 'Honey Mustard', '#E1B54A', '#5A4131', '#FBF5EA'),
      swatch('sage_velvet', 'Sage Velvet', '#63886A', '#3E5443', '#F4ECDC'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -9.2 6.2 C -5.8 9.2, -2.0 7.4, 0 7.4 C 2.0 7.4, 5.8 9.2, 9.2 6.2 C 5.8 7.6, -5.8 7.6, -9.2 6.2 Z', 0.2),
      path('M -15.5 -2.2 Q 0 3.6 15.5 -2.2 L 15.8 -0.2 Q 0 5.4 -15.8 -0.2 Z', { fill: colors.secondary, stroke: ink, strokeWidth: 1.9 }),
      path('M -1.5 2.4 C -4.6 -0.8, -8.8 -2.0, -9.4 0.8 C -9.8 3.6, -9.2 6.8, -6.2 7.2 C -3.8 7.4, -2.0 5.4, -1.5 4.2 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.2 }),
      path('M 1.5 2.4 C 4.6 -0.8, 8.8 -2.0, 9.4 0.8 C 9.8 3.6, 9.2 6.8, 6.2 7.2 C 3.8 7.4, 2.0 5.4, 1.5 4.2 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.2 }),
      strokePath('M -3.2 2.8 L -6.6 1.8 M -3.2 4.2 L -6.4 5.2 M 3.2 2.8 L 6.6 1.8 M 3.2 4.2 L 6.4 5.2', darken(colors.primary, 0.38), SW_FINE, { skipInSilhouette: true }),
      rect(-2.4, 0.8, 4.8, 5.2, { rx: 2.0, gradient: makeTone(colors.primary, 0.2, 0.18), stroke: ink, strokeWidth: 2.1 }),
    ]),
  }),
  /* 6. CHUNKY KNIT MUFFLER ------------------------------------------------- */
  defineCosmetic({
    id: 'chunky_knit_muffler', name: 'Chunky Knit Muffler', slot: 'neck', category: 'Cozy & Bright', icon: 'lorc/fluffy-cloud',
    tagline: 'Cloud-soft ribbed infinity warmer for peak mochi coziness.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('oatmeal_cloud', 'Oatmeal Cloud', '#EFE5D4', '#D4C3A8', '#C25B4E'),
      swatch('dusty_rose_wool', 'Dusty Rose', '#DCA2A6', '#BA7E83', '#F8EFE2'),
      swatch('sage_wool', 'Warm Sage', '#8AA386', '#698065', '#F8EFE2'),
      swatch('berry_wine', 'Berry Wine', '#7E4148', '#5C2C32', '#EED078'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -17.2 4.6 C -11.5 10.6, 11.5 10.6, 17.2 4.6 C 11.2 8.8, -11.2 8.8, -17.2 4.6 Z', 0.21),
      path('M -18.5 -2.2 C -19.8 2.4, -16.8 6.8, -10.5 7.8 C -3.8 9.2, 3.8 9.2, 10.5 7.8 C 16.8 6.8, 19.8 2.4, 18.5 -2.2 C 11.2 1.8, -11.2 1.8, -18.5 -2.2 Z', { gradient: makeTone(colors.primary, 0.12, 0.18), stroke: ink, strokeWidth: SW }),
      strokePath('M -15.5 0.8 C -8.0 4.8, 2.5 5.4, 12.2 2.4', ink, SW_INNER, { skipInSilhouette: true }),
      strokePath('M -12.8 1.2 C -13.6 3.8, -13.2 5.8, -11.8 7.2 M -6.2 2.8 C -6.8 5.0, -6.2 6.8, -5.2 8.2 M 0.4 3.4 C 0.0 5.6, 0.4 7.4, 1.0 8.5 M 7.0 2.8 C 7.6 5.0, 7.2 6.8, 6.2 8.0 M 13.0 1.0 C 13.8 3.4, 13.4 5.4, 12.2 6.8', colors.secondary, SW_INNER, { skipInSilhouette: true }),
      circle(10.2, 4.8, 2.0, { radialGradient: makePlushOrb(colors.accent, 0.28, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_INNER }),
    ]),
  }),
  /* 7. RED CLOVER BOW (1-2 Red Clover / Prickle Meadow Neckwear) ----------- */
  defineCosmetic({
    id: 'clover_leaf_collar', name: 'Red Clover Bow', slot: 'neck', category: 'Critter Inspired', icon: 'lorc/clover',
    tagline: 'Lucky meadow clover blossom pinned to a stitched leafy collar.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('red_clover', 'Red Clover', '#C2564A', '#5F8F5C', '#EFC959'),
      swatch('lucky_emerald', 'Four-Leaf Mint', '#5E9664', '#3E6B47', '#F4DF8E'),
      swatch('buttercup_bloom', 'Honey Buttercup', '#E4B54A', '#6A925F', '#FFFBF2'),
      swatch('plum_meadow', 'Heather Plum', '#8F6396', '#5C8266', '#F2DC92'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -15.0 1.4 Q 0 6.8 15.0 1.4 Q 0 4.8 -15.0 1.4 Z', 0.18),
      path('M -15.8 -1.8 C -8.6 1.8, 8.6 1.8, 15.8 -1.8 L 15.0 1.6 C 8.0 5.0, -8.0 5.0, -15.0 1.6 Z', { gradient: makeTone(colors.secondary, 0.18, 0.2), stroke: ink, strokeWidth: 2.0 }),
      path('M -4.2 3.2 C -9.6 2.8, -12.4 5.8, -9.8 8.4 C -7.0 8.6, -4.6 6.2, -4.2 3.2 Z', { gradient: makeTone(colors.secondary, 0.2, 0.18), stroke: ink, strokeWidth: 1.7 }),
      path('M 4.2 3.2 C 9.6 2.8, 12.4 5.8, 9.8 8.4 C 7.0 8.6, 4.6 6.2, 4.2 3.2 Z', { gradient: makeTone(colors.secondary, 0.2, 0.18), stroke: ink, strokeWidth: 1.7 }),
      ellipse(-3.2, 2.0, 3.5, 2.6, { transform: 'rotate(-24 -3.2 2.0)', gradient: makeTone(colors.primary, 0.22, 0.18), stroke: ink, strokeWidth: 1.7 }),
      ellipse(3.2, 2.0, 3.5, 2.6, { transform: 'rotate(24 3.2 2.0)', gradient: makeTone(colors.primary, 0.22, 0.18), stroke: ink, strokeWidth: 1.7 }),
      ellipse(-2.6, 6.2, 3.2, 2.4, { transform: 'rotate(28 -2.6 6.2)', gradient: makeTone(colors.primary, 0.14, 0.22), stroke: ink, strokeWidth: 1.7 }),
      ellipse(2.6, 6.2, 3.2, 2.4, { transform: 'rotate(-28 2.6 6.2)', gradient: makeTone(colors.primary, 0.14, 0.22), stroke: ink, strokeWidth: 1.7 }),
      circle(0, 4.1, 2.1, { radialGradient: makePlushOrb(colors.accent, 0.36, 0.18, { midOffset: 0.55 }), stroke: ink, strokeWidth: 1.3 }),
    ]),
  }),
  /* 8. PRICKLE KNIT SCARF (1-2 Prickle Hedgehog Inspired Neckwear) --------- */
  defineCosmetic({
    id: 'prickle_quill_scarf', name: 'Prickle Knit Scarf', slot: 'neck', category: 'Critter Inspired', icon: 'caro-asercion/hedgehog',
    tagline: 'Cozy chestnut-quill quilted scarf inspired by Prickle.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('chestnut_quill', 'Chestnut Quill', '#8B5E42', '#F5EBDC', '#C96A52'),
      swatch('silver_hedge', 'Silver Hedge', '#6F7784', '#F5EFE6', '#E9C358'),
      swatch('pine_bristle', 'Pine Bristle', '#4E7A61', '#F6EEDB', '#DF8B4E'),
      swatch('autumn_rust', 'Autumn Rust', '#B35D43', '#FBF3E4', '#75A27B'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -16.8 2.4 C -9.6 8.4, 9.6 8.4, 16.8 2.4 C 9.4 6.6, -9.4 6.6, -16.8 2.4 Z', 0.2),
      path('M -17.6 -2.2 C -10.2 2.0, 10.2 2.0, 17.6 -2.2 L 18.2 2.2 L 13.8 5.8 L 10.2 3.8 L 6.4 7.4 L 2.8 4.8 L 0 8.2 L -2.8 4.8 L -6.4 7.4 L -10.2 3.8 L -13.8 5.8 L -18.2 2.2 Z', { gradient: makeTone(colors.primary, 0.16, 0.22), stroke: ink, strokeWidth: SW }),
      strokePath('M -14.8 1.6 L -13.6 4.2 M -7.6 3.0 L -6.4 5.8 M 0 3.6 L 0 6.6 M 7.6 3.0 L 6.4 5.8 M 14.8 1.6 L 13.6 4.2', colors.secondary, 1.7, { lineCap: 'round', skipInSilhouette: true }),
      path('M 10.6 2.8 L 15.8 3.6 L 14.4 10.6 L 9.2 9.6 Z', { gradient: makeTone(darken(colors.primary, 0.12), 0.12, 0.22), stroke: ink, strokeWidth: 1.9 }),
      line(10.0, 7.4, 14.4, 8.2, colors.secondary, 1.6, { skipInSilhouette: true }),
      circle(12.2, 3.4, 1.8, { radialGradient: makePlushOrb(colors.accent, 0.3, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: 1.1 }),
    ]),
  }),
  ...ALIEN_NECKWEAR,
];

export const NECKWEAR_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(NECKWEAR);
