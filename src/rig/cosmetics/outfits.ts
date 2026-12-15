import { ALIEN_OUTFITS } from './alienOutfits';
import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, INK, PEAR_TORSO_PATH, SW, SW_FINE, SW_INNER, castShadow, circle, darken,
  defineCosmetic, indexById, lighten, line, makeMochiSleeve, makePlushOrb, makeTone, outfitGroup,
  outfitLayer, outfitNeckLayer, path, poly, rect, rim, sparkle, star, strokePath, swatch,
} from '../shapeDsl';

export const OUTFITS: readonly CosmeticItemDef[] = [
  /* 1. EXPLORER VEST (NEW — Matches Ref #07 Panda's Open Saddle Vest!) ----- */
  defineCosmetic({
    id: 'explorer_vest', name: 'Explorer Vest', slot: 'outfit', category: 'Storybook Classics', icon: 'lorc/compass',
    tagline: 'Open trailblazer vest — layers cleanly beneath neckerchiefs!', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('panda_saddle', 'Panda Saddle', '#C48442', '#965D28', '#E6B77E'),
      swatch('forest_scout', 'Forest Scout', '#63855F', '#456142', '#C6BF94'),
      swatch('denim_trail', 'Denim Explorer', '#6987A8', '#496380', '#E8C87A'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path('M 39.2 57.6 Q 50 60.2 60.8 57.6 L 60.2 60.2 Q 50 62.4 39.8 60.2 Z', { fill: darken(colors.primary, 0.24), stroke: ink, strokeWidth: SW_INNER }),
        castShadow('M 36.2 81.4 C 39.4 82.8, 43.0 83.0, 46.2 82.0 L 46.2 80.8 C 43.0 81.8, 39.4 81.6, 36.2 80.2 Z', 0.16),
        castShadow('M 63.8 81.4 C 60.6 82.8, 57.0 83.0, 53.8 82.0 L 53.8 80.8 C 57.0 81.8, 60.6 81.6, 63.8 80.2 Z', 0.16),
        path('M 39.4 58.0 L 45.2 58.8 L 46.4 64.2 C 46.8 70.6, 46.6 76.4, 46.2 81.4 C 43.0 82.2, 39.2 82.2, 36.4 81.2 C 35.6 80.4, 35.6 78.8, 36.2 76.6 C 37.2 73.2, 38.8 70.2, 40.4 67.6 C 41.0 64.8, 40.6 61.2, 39.4 58.0 Z', { gradient: makeTone(colors.primary, 0.22, 0.18), stroke: ink, strokeWidth: SW }),
        path('M 60.6 58.0 L 54.8 58.8 L 53.6 64.2 C 53.2 70.6, 53.4 76.4, 53.8 81.4 C 57.0 82.2, 60.8 82.2, 63.6 81.2 C 64.4 80.4, 64.4 78.8, 63.8 76.6 C 62.8 73.2, 61.2 70.2, 59.6 67.6 C 59.0 64.8, 59.4 61.2, 60.6 58.0 Z', { gradient: makeTone(colors.primary, 0.22, 0.18), stroke: ink, strokeWidth: SW }),
        path('M 38.0 74.6 L 43.4 75.2 L 43.0 79.4 L 37.6 78.6 Z', { fill: darken(colors.primary, 0.14), stroke: darken(colors.primary, 0.44), strokeWidth: 1.05, skipInSilhouette: true }),
        path('M 62.0 74.6 L 56.6 75.2 L 57.0 79.4 L 62.4 78.6 Z', { fill: darken(colors.primary, 0.14), stroke: darken(colors.primary, 0.44), strokeWidth: 1.05, skipInSilhouette: true }),
        circle(40.6, 76.5, 0.7, { fill: colors.accent, skipInSilhouette: true }),
        circle(59.4, 76.5, 0.7, { fill: colors.accent, skipInSilhouette: true }),
        strokePath('M 44.8 62.0 L 45.2 80.0 M 55.2 62.0 L 54.8 80.0', colors.accent, SW_FINE, { dashArray: '2.0 2.0', opacity: 0.86, skipInSilhouette: true }),
      ]),
      neck: () => [],
    },
  }),
  /* 2. COZY HOODIE --------------------------------------------------------- */
  defineCosmetic({
    id: 'cozy_hoodie', name: 'Cozy Hoodie', slot: 'outfit', category: 'Streetwear', icon: 'lorc/angel-outfit',
    tagline: 'Oversized fleece pullover with kangaroo pocket & drawstrings.', physics: 'bouncy', previewEmotion: 'neutral',
    swatches: [
      swatch('sage_fleece', 'Sage Fleece', '#5E9187', '#F5EDE0', '#E9C358'),
      swatch('berry_jam', 'Dusty Berry', '#BA6674', '#F8EFE2', '#F0D075'),
      swatch('terracotta_cozy', 'Campfire Clay', '#C96B56', '#F8EFE2', '#699488'),
      swatch('slate_street', 'Charcoal Street', '#494F5A', '#EFE7DA', '#DF8B4E'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        castShadow('M 33.4 83.2 Q 50 87.2 66.6 83.2 Q 50 85.4 33.4 83.2 Z', 0.18),
        path('M 37.2 57.6 Q 50 60.4 62.8 57.6 C 64.4 60.2, 63.6 64.6, 65.4 67.6 C 69.2 72.2, 70.4 77.8, 67.4 82.6 Q 50 86.2 32.6 82.6 C 29.6 77.8, 30.8 72.2, 34.6 67.6 C 36.4 64.6, 35.6 60.2, 37.2 57.6 Z', { gradient: makeTone(colors.primary, 0.18, 0.2), stroke: ink, strokeWidth: SW }),
        strokePath('M 38.4 59.6 C 37.4 62.6, 37.0 65.4, 36.2 67.6 M 61.6 59.6 C 62.6 62.6, 63.0 65.4, 63.8 67.6', darken(colors.primary, 0.28), SW_FINE, { opacity: 0.72, skipInSilhouette: true }),
        path('M 32.4 79.4 Q 50 82.6 67.6 79.4 L 66.8 82.8 Q 50 86.0 33.2 82.8 Z', { fill: darken(colors.primary, 0.2), stroke: ink, strokeWidth: SW_INNER }),
        strokePath('M 38.5 81.2 L 38.2 83.6 M 44.2 81.9 L 44.1 84.4 M 50.0 82.1 L 50.0 84.6 M 55.8 81.9 L 55.9 84.4 M 61.5 81.2 L 61.8 83.6', darken(colors.primary, 0.42), 0.9, { opacity: 0.55, skipInSilhouette: true }),
        path('M 41.8 71.4 Q 50 72.4 58.2 71.4 C 59.6 74.0, 60.4 76.8, 60.8 79.2 Q 50 81.2 39.2 79.2 C 39.6 76.8, 40.4 74.0, 41.8 71.4 Z', { gradient: makeTone(lighten(colors.primary, 0.14), 0.14, 0.16), stroke: ink, strokeWidth: SW_INNER }),
        strokePath('M 40.6 73.2 C 40.0 75.0, 39.8 76.8, 39.8 78.2 M 59.4 73.2 C 60.0 75.0, 60.2 76.8, 60.2 78.2', darken(colors.primary, 0.36), 1.4, { lineCap: 'round', skipInSilhouette: true }),
        strokePath('M 43.2 73.2 Q 50 74.0 56.8 73.2', colors.secondary, SW_FINE, { dashArray: '1.8 1.6', opacity: 0.72, skipInSilhouette: true }),
        star(56.2, 65.8, 2.5, 1.15, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rim('M 36.2 69.2 C 33.8 72.4, 33.4 76.0, 34.4 78.6', { strokeWidth: 1.8, opacity: 0.48 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        castShadow('M -13.6 2.8 Q 0 6.6 13.6 2.8 Q 0 5.0 -13.6 2.8 Z', 0.18),
        path('M -15.4 -2.0 C -11.4 0.8, 11.4 0.8, 15.4 -2.0 C 16.6 1.6, 12.6 4.8, 0 4.8 C -12.6 4.8, -16.6 1.6, -15.4 -2.0 Z', { fill: darken(colors.primary, 0.22), stroke: ink, strokeWidth: 1.9 }),
        path('M -13.2 -0.6 C -8.0 2.6, 8.0 2.6, 13.2 -0.6 C 12.6 2.4, 7.6 4.4, 0 4.4 C -7.6 4.4, -12.6 2.4, -13.2 -0.6 Z', { gradient: makeTone(colors.primary, 0.22, 0.14), stroke: ink, strokeWidth: 1.8 }),
        strokePath('M -3.0 3.6 C -3.6 6.0, -3.2 7.8, -2.5 9.2', ink, 2.3, { lineCap: 'round' }),
        strokePath('M -3.0 3.6 C -3.6 6.0, -3.2 7.8, -2.5 9.2', colors.secondary, 1.15, { lineCap: 'round' }),
        strokePath('M 3.0 3.6 C 3.6 6.0, 3.2 7.8, 2.5 9.2', ink, 2.3, { lineCap: 'round' }),
        strokePath('M 3.0 3.6 C 3.6 6.0, 3.2 7.8, 2.5 9.2', colors.secondary, 1.15, { lineCap: 'round' }),
        circle(-2.5, 9.4, 0.95, { fill: colors.accent, stroke: ink, strokeWidth: 0.9 }),
        circle(2.5, 9.4, 0.95, { fill: colors.accent, stroke: ink, strokeWidth: 0.9 }),
      ]),
    },
  }),
  /* 3. DAPPER TUXEDO ------------------------------------------------------- */
  defineCosmetic({
    id: 'dapper_tuxedo', name: 'Dapper Tuxedo', slot: 'outfit', category: 'Dapper', icon: 'lorc/fedora',
    tagline: 'Formal dinner jacket for distinguished mochi pals.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('midnight_gala', 'Warm Charcoal', '#353236', '#F8F3E8', '#B54B3E'),
      swatch('velvet_plum', 'Velvet Plum', '#564366', '#F8F3E8', '#E9C358'),
      swatch('ivory_banquet', 'Ivory Banquet', '#F3EBDC', '#E0D6C5', '#527B72'),
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        const lapelTone = lighten(colors.primary, 0.12);
        return outfitGroup(sockets, [
          path('M 33.5 57.5 Q 50 60.0 66.5 57.5 C 72.5 64.5, 73.4 76.5, 68.5 84.5 L 53.0 85.8 L 50.0 81.8 L 47.0 85.8 L 31.5 84.5 C 26.6 76.5, 27.5 64.5, 33.5 57.5 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
          poly('41.5,58.4 58.5,58.4 50.0,75.0', { fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER }),
          poly('41.5,58.4 36.8,65.6 43.8,72.4 50.0,75.0', { fill: lapelTone, stroke: ink, strokeWidth: SW_INNER }),
          poly('58.5,58.4 63.2,65.6 56.2,72.4 50.0,75.0', { fill: lapelTone, stroke: ink, strokeWidth: SW_INNER }),
          poly('59.2,69.6 62.6,66.8 63.8,69.8', { fill: colors.accent, stroke: ink, strokeWidth: SW_FINE }),
          circle(50.0, 77.6, 1.4, { radialGradient: makePlushOrb('#E9C358', 0.32, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_FINE }),
          circle(50.0, 81.0, 1.4, { radialGradient: makePlushOrb('#E9C358', 0.32, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_FINE }),
        ]);
      },
      neck: outfitNeckLayer((colors, ink) => [
        poly('-8.2,-0.8 -2.2,3.4 -0.4,1.2 -5.8,-2.0', { fill: colors.secondary, stroke: ink, strokeWidth: 1.6 }),
        poly('8.2,-0.8 2.2,3.4 0.4,1.2 5.8,-2.0', { fill: colors.secondary, stroke: ink, strokeWidth: 1.6 }),
        poly('0,2.8 -5.8,-0.4 -5.8,6.0', { gradient: makeTone(colors.accent, 0.14), stroke: ink, strokeWidth: 1.8 }),
        poly('0,2.8 5.8,-0.4 5.8,6.0', { gradient: makeTone(colors.accent, 0.14), stroke: ink, strokeWidth: 1.8 }),
        circle(0, 2.8, 2.1, { fill: colors.accent, stroke: ink, strokeWidth: 1.6 }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
    },
  }),
  /* 4. KNIGHT TUNIC -------------------------------------------------------- */
  defineCosmetic({
    id: 'knight_tunic', name: 'Knight Tunic', slot: 'outfit', category: 'Fantasy', icon: 'lorc/checked-shield',
    tagline: 'Cozy pewter breastplate with heraldic surcoat.', physics: 'rigid', previewEmotion: 'counter_parry',
    swatches: [
      swatch('cobalt_paladin', 'Cobalt Paladin', '#97A2AD', '#4E6B94', '#E6BC52'),
      swatch('crimson_champion', 'Crimson Vanguard', '#BCC4CC', '#AD483D', '#EBC863'),
      swatch('sage_warden', 'Meadow Warden', '#CFD5DC', '#4F7A6D', '#DFB04C'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path('M 33.5 57.5 Q 50 60.0 66.5 57.5 C 72.5 64.5, 73.2 76.5, 68.5 84.5 L 50.0 88.0 L 31.5 84.5 C 26.8 76.5, 27.5 64.5, 33.5 57.5 Z', { gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: SW }),
        path('M 33.2 58.0 Q 50 60.8 66.8 58.0 L 68.8 73.0 Q 50 77.2 31.2 73.0 Z', { gradient: makeTone(colors.primary, 0.22, 0.24), stroke: ink, strokeWidth: SW }),
        path('M 45.4 63.0 L 54.6 63.0 L 54.0 69.0 L 50.0 72.2 L 46.0 69.0 Z', { gradient: makeTone(colors.accent, 0.24, 0.2), stroke: ink, strokeWidth: SW_INNER }),
        castShadow('M 31.8 78.6 Q 50 82.8 68.2 78.6 Q 50 81.2 31.8 78.6 Z', 0.2),
        path('M 30.8 74.0 Q 50 77.8 69.2 74.0 L 68.6 78.2 Q 50 82.0 31.4 78.2 Z', { fill: '#6E4629', stroke: ink, strokeWidth: SW_INNER }),
        rect(46.8, 74.8, 6.4, 5.0, { rx: 1.0, gradient: makeTone(colors.accent, 0.28, 0.18), stroke: ink, strokeWidth: SW_INNER }),
        rim('M 36.2 61.8 L 43.2 62.6', { strokeWidth: 2.0, opacity: 0.65 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.2 -1.2 Q 0 4.6 15.2 -1.2 L 14.4 2.8 Q 0 7.6 -14.4 2.8 Z', { gradient: makeTone(colors.primary, 0.2, 0.24), stroke: ink, strokeWidth: 2.0 }),
        circle(-8.5, 2.0, 1.0, { fill: colors.accent }),
        circle(0, 3.6, 1.2, { fill: colors.accent }),
        circle(8.5, 2.0, 1.0, { fill: colors.accent }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.secondary, cuffColor: colors.primary, pauldron: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.secondary, cuffColor: colors.primary, pauldron: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
    },
  }),
  /* 5. PIRATE VEST --------------------------------------------------------- */
  defineCosmetic({
    id: 'pirate_vest', name: 'Pirate Vest', slot: 'outfit', category: 'Adventure', icon: 'lorc/treasure-map',
    tagline: 'Swashbuckling waistcoat over a billowy cream shirt.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('captain_mahogany', 'Captain Mahogany', '#7A3E2A', '#F8F1E2', '#B34C3E'),
      swatch('sea_corsair', 'Sea Corsair', '#496E68', '#F8F1E2', '#E6BC52'),
      swatch('plum_buccaneer', 'Plum Buccaneer', '#5E4268', '#F8F1E2', '#DF9D4A'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.secondary, 0.08, 0.16), stroke: ink, strokeWidth: SW }),
        path('M 33.2 57.5 L 45.2 58.6 L 46.2 78.2 L 30.8 78.5 C 27.5 71.5, 28.5 63.5, 33.2 57.5 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.1 }),
        path('M 66.8 57.5 L 54.8 58.6 L 53.8 78.2 L 69.2 78.5 C 72.5 71.5, 71.5 63.5, 66.8 57.5 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.1 }),
        circle(42.6, 65.4, 1.35, { radialGradient: makePlushOrb('#E9C358', 0.34, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_FINE }),
        circle(43.0, 71.2, 1.35, { radialGradient: makePlushOrb('#E9C358', 0.34, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_FINE }),
        circle(57.4, 65.4, 1.35, { radialGradient: makePlushOrb('#E9C358', 0.34, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_FINE }),
        circle(57.0, 71.2, 1.35, { radialGradient: makePlushOrb('#E9C358', 0.34, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_FINE }),
        castShadow('M 31.8 82.8 Q 50 87.2 68.2 82.8 Q 50 85.4 31.8 82.8 Z', 0.2),
        path('M 30.4 76.6 Q 50 80.6 69.6 76.6 L 68.4 82.6 Q 50 86.2 31.6 82.6 Z', { gradient: makeTone(colors.accent, 0.14), stroke: ink, strokeWidth: SW_INNER }),
        rect(46.6, 77.6, 6.8, 5.2, { rx: 1.1, gradient: makeTone('#E9C358', 0.28, 0.18), stroke: ink, strokeWidth: SW_INNER }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.secondary, cuffColor: colors.primary, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.secondary, cuffColor: colors.primary, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
    },
  }),
  /* 6. ASTRONAUT SUIT ------------------------------------------------------ */
  defineCosmetic({
    id: 'astronaut_suit', name: 'Astronaut Suit', slot: 'outfit', category: 'Sci-Fi', icon: 'delapouite/galaxy',
    tagline: 'Cozy quilted EVA suit cleared for Overlord’s Citadel.', physics: 'rigid', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('apollo_orange', 'Apollo Orange', '#F3EFE6', '#D97B40', '#63A3B0'),
      swatch('lunar_slate', 'Lunar Slate', '#EFECE6', '#55789E', '#E9C358'),
      swatch('nebula_charcoal', 'Deep Space', '#494E5A', '#C96D7C', '#83BDCA'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.1, 0.18), stroke: ink, strokeWidth: SW }),
        line(38.6, 58.6, 39.8, 83.2, colors.secondary, 3.0),
        line(61.4, 58.6, 60.2, 83.2, colors.secondary, 3.0),
        rect(41.8, 65.0, 16.4, 10.6, { rx: 2.4, fill: '#CFD4DA', stroke: ink, strokeWidth: 2.0 }),
        rect(43.8, 67.0, 7.4, 3.4, { rx: 0.8, fill: colors.accent, stroke: ink, strokeWidth: 1.1 }),
        circle(54.8, 68.7, 1.4, { fill: '#C8564B' }),
        circle(45.2, 73.0, 1.3, { fill: '#E9C358' }),
        circle(49.8, 73.0, 1.3, { fill: '#6D9B6E' }),
        circle(54.4, 73.0, 1.3, { fill: colors.secondary }),
        path('M 30.8 78.6 Q 50 82.2 69.2 78.6 L 68.2 82.8 Q 50 86.2 31.8 82.8 Z', { gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 1.9 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.8 -1.4 Q 0 4.2 15.8 -1.4 L 15.2 2.4 Q 0 7.6 -15.2 2.4 Z', { gradient: makeTone('#9BA4AE', 0.2, 0.24), stroke: ink, strokeWidth: 2.0 }),
        circle(-10.2, 1.6, 1.1, { fill: colors.secondary }),
        circle(10.2, 1.6, 1.1, { fill: colors.secondary }),
        rect(-2.4, 2.4, 4.8, 2.6, { rx: 0.7, fill: colors.accent, stroke: ink, strokeWidth: 1.1 }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: '#76808A', accentColor: colors.secondary, stripe: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: '#76808A', accentColor: colors.secondary, stripe: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
    },
  }),
  /* 7. WIZARD ROBE --------------------------------------------------------- */
  defineCosmetic({
    id: 'wizard_robe', name: 'Wizard Robe', slot: 'outfit', category: 'Fantasy', icon: 'lorc/crystal-ball',
    tagline: 'Star-embroidered arcane felt robe with cozy bell sleeves.', physics: 'flowing', previewEmotion: 'aha_hint',
    swatches: [
      swatch('astral_mage', 'Starlight Felt', '#4E4B78', '#E6BC52', '#639B8F'),
      swatch('emerald_druid', 'Woodland Sage', '#4C6B5B', '#EBC863', '#D8834E'),
      swatch('crimson_sorcerer', 'Bramble Mage', '#873E3D', '#EED078', '#80A9BF'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path('M 33.0 57.5 Q 50 60.0 67.0 57.5 C 73.2 65.5, 74.8 77.5, 70.6 85.8 Q 50 89.2 29.4 85.8 C 25.2 77.5, 26.8 65.5, 33.0 57.5 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
        path('M 46.2 58.6 L 53.8 58.6 L 55.2 86.8 L 44.8 86.8 Z', { gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 1.8 }),
        path('M 30.2 82.4 Q 50 85.8 69.8 82.4 L 70.6 85.8 Q 50 89.2 29.4 85.8 Z', { fill: colors.secondary, stroke: ink, strokeWidth: 1.8 }),
        strokePath('M 30.4 73.8 Q 50 77.4 69.6 73.8', colors.secondary, 2.8),
        star(38.0, 68.5, 2.5, 1.1, { tips: 5, fill: colors.secondary, skipInSilhouette: true }),
        sparkle(62.0, 68.8, 2.2, { fill: HIGHLIGHT, skipInSilhouette: true }),
        star(50.0, 79.4, 2.6, 1.2, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.1 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        castShadow('M -14.2 3.2 Q 0 8.6 14.2 3.2 Q 0 6.8 -14.2 3.2 Z', 0.2),
        path('M -15.6 -3.0 L -10.5 4.2 Q 0 6.8 10.5 4.2 L 15.6 -3.0 Q 8.2 1.8 0 2.0 Q -8.2 1.8 -15.6 -3.0 Z', { gradient: makeTone(colors.primary, 0.16, 0.22), stroke: ink, strokeWidth: 2.0 }),
        poly('0,0.6 3.6,4.2 0,7.8 -3.6,4.2', { radialGradient: makePlushOrb(colors.accent, 0.36, 0.22, { midOffset: 0.55 }), stroke: ink, strokeWidth: SW_INNER }),
        circle(-0.9, 3.1, 0.6, { fill: HIGHLIGHT, opacity: 0.85, skipInSilhouette: true }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, flared: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, flared: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
    },
  }),
  /* 8. NINJA GI ------------------------------------------------------------ */
  defineCosmetic({
    id: 'ninja_gi', name: 'Ninja Gi', slot: 'outfit', category: 'Stealth', icon: 'darkzaitzev/smoke-bomb',
    tagline: 'Soft stealth wrap for silent, lightning-fast matches.', physics: 'flowing', previewEmotion: 'focused',
    swatches: [
      swatch('shadow_crimson', 'Shadow Crimson', '#353944', '#B2493D', '#A8B1BC'),
      swatch('jade_shinobi', 'Pine Shinobi', '#314F4B', '#E6BC52', '#E5E0D5'),
      swatch('snow_kunoichi', 'Snow Stealth', '#EFECE6', '#6F588A', '#7FAFC4'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
        strokePath('M 40.2 58.2 L 58.6 74.8 M 59.8 58.2 L 47.6 69.8', colors.secondary, 2.5),
        path('M 30.2 74.8 Q 50 78.6 69.8 74.8 L 68.8 80.0 Q 50 83.6 31.2 80.0 Z', { gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 2.0 }),
        star(58.4, 78.0, 3.3, 1.3, { tips: 4, fill: colors.accent, stroke: ink, strokeWidth: 1.4 }),
        poly('43.0,58.2 57.0,58.2 50.0,64.8', { fill: lighten(colors.primary, 0.14), stroke: ink, strokeWidth: 1.4 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.2 -1.4 Q 0 3.8 15.2 -1.4 L 14.6 3.0 Q 0 7.6 -14.6 3.0 Z', { gradient: makeTone(colors.secondary, 0.14), stroke: ink, strokeWidth: 2.0 }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, accentColor: colors.accent, stripe: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, accentColor: colors.accent, stripe: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
    },
  }),
  /* 9. RAINBOW SWEATER (Muted Cozy Vintage Knitted Rainbow!) --------------- */
  defineCosmetic({
    id: 'rainbow_sweater', name: 'Rainbow Sweater', slot: 'outfit', category: 'Cozy & Bright', icon: 'lorc/rainbow-star',
    tagline: 'Cozy hand-knit pastel-vintage stripes full of warmth.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('storybook_rainbow', 'Vintage Rainbow', '#CE5D4F', '#EBC65A', '#699B8C'),
      swatch('pastel_sherbet', 'Milk Tea Sherbet', '#DC8E98', '#F0D882', '#83B4CE'),
      swatch('autumn_campfire', 'Autumn Harvest', '#B35838', '#E09752', '#5D8066'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        castShadow('M 33.0 84.8 Q 50 89.6 67.0 84.8 Q 50 87.6 33.0 84.8 Z', 0.2),
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
        path('M 31.2 63.0 Q 50 66.2 68.8 63.0 L 70.6 68.6 Q 50 71.8 29.4 68.6 Z', { fill: '#E29252', stroke: ink, strokeWidth: SW_FINE }),
        path('M 29.4 68.6 Q 50 71.8 70.6 68.6 L 71.0 74.4 Q 50 77.6 29.0 74.4 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW_FINE }),
        path('M 29.0 74.4 Q 50 77.6 71.0 74.4 L 69.8 80.2 Q 50 83.4 30.2 80.2 Z', { fill: colors.accent, stroke: ink, strokeWidth: SW_FINE }),
        path('M 30.2 80.2 Q 50 83.4 69.8 80.2 L 68.5 84.5 Q 50 88.2 31.5 84.5 Z', { fill: '#757FA6', stroke: ink, strokeWidth: SW_INNER }),
        strokePath(PEAR_TORSO_PATH, ink, SW),
        rim('M 33.4 62.5 C 31.4 68.0, 31.4 74.5, 33.2 79.8', { strokeWidth: 2.0, opacity: 0.42 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.0 -1.8 Q 0 2.8 15.0 -1.8 L 14.4 3.2 Q 0 7.4 -14.4 3.2 Z', { gradient: makeTone(colors.primary, 0.14), stroke: ink, strokeWidth: 2.1 }),
        line(-8.0, 0.2, -8.0, 4.0, ink, 1.2, { opacity: 0.5, skipInSilhouette: true }),
        line(0, 1.2, 0, 5.0, ink, 1.2, { opacity: 0.5, skipInSilhouette: true }),
        line(8.0, 0.2, 8.0, 4.0, ink, 1.2, { opacity: 0.5, skipInSilhouette: true }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: '#757FA6', accentColor: colors.secondary, stripe: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: '#757FA6', accentColor: colors.accent, stripe: true, stroke: colors.stroke ?? INK, baseLift: 0.14, cuffLift: 0.14 }),
    },
  }),
  /* 10. ACORN FORAGER TUNIC (1-5 Nutkin Squirrel Inspired Outfit) ---------- */
  defineCosmetic({
    id: 'acorn_forager_vest', name: 'Acorn Forager Tunic', slot: 'outfit', category: 'Critter Inspired', icon: 'lorc/oak',
    tagline: 'Cozy woodland tunic with a stitched pocket pouch for Sunny Meadow runs.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('toasted_acorn', 'Toasted Acorn', '#A86E42', '#F5EBDC', '#638C5C'),
      swatch('woodland_moss', 'Woodland Moss', '#5A825C', '#F6EEDD', '#D8964A'),
      swatch('cranberry_harvest', 'Cranberry Harvest', '#A84E4A', '#F8EFE0', '#E4B852'),
      swatch('misty_pine', 'Misty Pine', '#55768E', '#F4EDE0', '#D9944C'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        castShadow('M 33.6 83.2 Q 50 87.2 66.4 83.2 Q 50 85.4 33.6 83.2 Z', 0.18),
        path('M 37.6 57.6 Q 50 60.2 62.4 57.6 C 64.0 60.2, 63.4 64.8, 65.2 67.8 C 68.8 72.4, 70.0 77.8, 67.2 82.6 Q 50 86.2 32.8 82.6 C 30.0 77.8, 31.2 72.4, 34.8 67.8 C 36.6 64.8, 36.0 60.2, 37.6 57.6 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: SW }),
        path('M 32.6 79.8 Q 50 83.0 67.4 79.8 L 66.6 83.0 Q 50 86.2 33.4 83.0 Z', { gradient: makeTone(colors.secondary, 0.1, 0.14), stroke: ink, strokeWidth: SW_INNER }),
        path('M 40.4 59.0 L 63.4 77.4 L 61.0 79.8 L 38.4 61.4 Z', { fill: darken(colors.primary, 0.28), stroke: ink, strokeWidth: SW_INNER }),
        path('M 44.2 72.2 Q 50 71.2 55.8 72.2 C 56.2 76.2, 53.6 79.4, 50.0 80.4 C 46.4 79.4, 43.8 76.2, 44.2 72.2 Z', { gradient: makeTone(lighten(colors.primary, 0.22), 0.16, 0.18), stroke: ink, strokeWidth: SW_INNER }),
        path('M 43.2 71.8 C 44.4 68.4, 55.6 68.4, 56.8 71.8 Q 50 73.4 43.2 71.8 Z', { fill: darken(colors.primary, 0.34), stroke: ink, strokeWidth: 1.5 }),
        path('M 55.4 64.2 C 57.2 61.8, 60.4 62.2, 60.6 64.8 C 58.6 66.2, 56.4 65.8, 55.4 64.2 Z', { fill: colors.accent, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
        circle(50.0, 68.2, 1.0, { fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
        rim('M 36.2 69.0 C 33.8 72.4, 33.4 75.8, 34.4 78.6', { strokeWidth: 1.8, opacity: 0.45 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        castShadow('M -13.8 2.4 Q 0 6.2 13.8 2.4 Q 0 4.6 -13.8 2.4 Z', 0.16),
        path('M -14.6 -1.4 C -9.2 2.4, 9.2 2.4, 14.6 -1.4 C 15.0 1.8, 10.6 4.6, 5.2 3.8 C 2.4 5.2, -2.4 5.2, -5.2 3.8 C -10.6 4.6, -15.0 1.8, -14.6 -1.4 Z', { gradient: makeTone(colors.secondary, 0.12, 0.14), stroke: ink, strokeWidth: 1.9 }),
        circle(0, 2.8, 1.65, { radialGradient: makePlushOrb(colors.accent, 0.3, 0.2, { midOffset: 0.55 }), stroke: ink, strokeWidth: 1.1 }),
      ]),
    },
  }),
  ...ALIEN_OUTFITS,
];

export const OUTFITS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(OUTFITS);
