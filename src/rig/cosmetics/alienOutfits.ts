import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, INK, NSHAPES_BLUE, PEAR_TORSO_PATH, SW, SW_FINE, SW_INNER, castShadow, circle, darken,
  defineCosmetic, ellipse, lighten, line, makeMochiSleeve, makePlushOrb, makeTone, outfitGroup,
  outfitLayer, outfitNeckLayer, path, poly, rect, rim, sparkle, star, strokePath, swatch,
} from '../shapeDsl';

export const ALIEN_OUTFITS: readonly CosmeticItemDef[] = [
  /* 1. BLAST-POWDER BANDOLIER (1-2 Poko-Spike) ----------------------------- */
  defineCosmetic({
    id: 'blast_powder_belt', name: 'Blast-Powder Bandolier', slot: 'outfit', category: 'NShapes Game', icon: 'lorc/powder',
    tagline: 'Cozy quilted vest strapped with sparkling Blast Powder pouches.', physics: 'rigid', previewEmotion: 'fired_up',
    swatches: [
      swatch('blast_tangerine', 'Blast Tangerine', '#D96B2B', '#6B4830', '#F5CE58'),
      swatch('cinder_olive', 'Sapper Olive', '#5F7F5E', '#5C3F2C', '#F0B648'),
      swatch('berry_boom', 'Berry Spark', '#A84B66', '#453844', '#F5CE58'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        castShadow('M 33.4 83.6 Q 50 87.6 66.6 83.6 Q 50 85.8 33.4 83.6 Z', 0.18),
        path('M 36.8 57.6 Q 50 60.4 63.2 57.6 C 64.6 60.6, 64.2 65.0, 66.0 68.4 C 69.6 73.2, 70.6 78.6, 67.6 83.4 Q 50 86.8 32.4 83.4 C 29.4 78.6, 30.4 73.2, 34.0 68.4 C 35.8 65.0, 35.4 60.6, 36.8 57.6 Z', { gradient: makeTone(colors.primary, 0.18, 0.2), stroke: ink, strokeWidth: SW }),
        strokePath('M 35.4 66.2 Q 50 68.4 64.6 66.2 M 32.8 73.6 Q 50 76.0 67.2 73.6 M 32.4 80.0 Q 50 82.4 67.6 80.0', darken(colors.primary, 0.3), SW_FINE, { opacity: 0.72, skipInSilhouette: true }),
        path('M 37.0 58.6 L 42.4 59.4 L 66.2 80.4 L 61.2 83.2 Z', { gradient: makeTone(colors.secondary, 0.16, 0.22), stroke: ink, strokeWidth: 1.9 }),
        rect(40.4, 62.6, 5.4, 6.4, { rx: 1.5, gradient: makeTone(colors.secondary, 0.24, 0.18), stroke: ink, strokeWidth: 1.5 }),
        rect(47.4, 68.4, 5.4, 6.4, { rx: 1.5, gradient: makeTone(colors.secondary, 0.24, 0.18), stroke: ink, strokeWidth: 1.5 }),
        rect(54.4, 74.2, 5.4, 6.4, { rx: 1.5, gradient: makeTone(colors.secondary, 0.24, 0.18), stroke: ink, strokeWidth: 1.5 }),
        circle(43.1, 62.6, 1.35, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        circle(50.1, 68.4, 1.35, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        circle(57.1, 74.2, 1.35, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        star(58.2, 64.0, 2.8, 1.25, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.95, skipInSilhouette: true }),
      ]),
      neck: () => [],
    },
  }),
  /* 2. RIVETED BRAIN-BOT SHELL (2-5 Hoard-Bot) ----------------------------- */
  defineCosmetic({
    id: 'riveted_bot_chassis', name: 'Riveted Brain-Bot Shell', slot: 'outfit', category: 'Alien Tech', icon: 'lorc/processor',
    tagline: 'Chunky retro teal tin-robot torso complete with brass dial gauge.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('retro_tin_teal', 'Retro Tin Teal', '#86BFC2', '#CED6DE', '#DF6E2D'),
      swatch('atomic_coral', 'Atomic Coral', '#D47B6A', '#E8DEC8', '#4FA2A8'),
      swatch('brass_bot', 'Clockwork Brass', '#CFA052', '#8E99A4', '#C84F42'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.22, 0.2), stroke: ink, strokeWidth: SW }),
        path('M 31.2 76.2 Q 50 79.4 68.8 76.2 L 67.6 83.6 Q 50 87.2 32.4 83.6 Z', { gradient: makeTone(colors.secondary, 0.2, 0.22), stroke: ink, strokeWidth: SW_INNER }),
        circle(50.0, 68.8, 6.4, { gradient: makeTone('#DFB04C', 0.26, 0.22), stroke: ink, strokeWidth: 2.0 }),
        circle(50.0, 68.8, 4.5, { fill: '#FAF4E4', stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
        strokePath('M 46.8 68.4 A 3.2 3.2 0 0 1 53.2 68.4', darken(colors.primary, 0.35), 1.0, { dashArray: '1.0 1.0', skipInSilhouette: true }),
        line(50.0, 69.2, 52.8, 66.2, colors.accent, 1.6, { skipInSilhouette: true }),
        circle(50.0, 69.2, 1.0, { fill: ink, skipInSilhouette: true }),
        circle(36.8, 63.2, 1.1, { fill: colors.secondary, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        circle(63.2, 63.2, 1.1, { fill: colors.secondary, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        circle(35.8, 79.8, 1.1, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        circle(64.2, 79.8, 1.1, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        rim('M 33.4 64.8 C 31.4 68.4, 31.0 72.0, 32.0 75.0', { strokeWidth: 1.7, opacity: 0.52 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.6 -1.4 Q 0 4.0 15.6 -1.4 L 15.0 2.0 Q 0 6.8 -15.0 2.0 Z', { gradient: makeTone(colors.secondary, 0.2, 0.22), stroke: ink, strokeWidth: 1.9 }),
        circle(-8.8, 1.8, 0.95, { fill: ink, skipInSilhouette: true }),
        circle(0, 3.0, 0.95, { fill: ink, skipInSilhouette: true }),
        circle(8.8, 1.8, 0.95, { fill: ink, skipInSilhouette: true }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
    },
  }),
  /* 3. SUPERMARKET BASKET VEST (2-6 Junk-Worm) ----------------------------- */
  defineCosmetic({
    id: 'shopping_basket_armor', name: 'Supermarket Basket Vest', slot: 'outfit', category: 'Earth Salvage', icon: 'lorc/layered-armor',
    tagline: 'Red plastic grocery basket with arm-holes labeled Exo-Chassis.', physics: 'rigid', previewEmotion: 'silly_blep',
    swatches: [
      swatch('aisle_red', 'Aisle-5 Red', '#C9473E', '#D6DDE4', '#8C2A24'),
      swatch('mart_cobalt', 'Super-Mart Blue', '#4979A8', '#E2E7EC', '#2C4E70'),
      swatch('organic_green', 'Co-op Green', '#568D64', '#E2E7EC', '#335B3E'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path('M 33.4 58.6 L 66.6 58.6 L 70.6 82.8 Q 50 85.6 29.4 82.8 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: SW }),
        rect(27.6, 80.2, 44.8, 4.8, { rx: 2.0, gradient: makeTone(colors.primary, 0.24, 0.16), stroke: ink, strokeWidth: 2.1 }),
        rect(36.2, 64.0, 4.6, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(43.2, 64.0, 4.6, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(52.2, 64.0, 4.6, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(59.2, 64.0, 4.6, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(35.0, 71.8, 5.0, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(42.6, 71.8, 5.0, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(52.4, 71.8, 5.0, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(60.0, 71.8, 5.0, 5.2, { rx: 1.0, fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        strokePath('M 33.4 81.4 C 35.0 74.4, 65.0 74.4, 66.6 81.4', ink, 4.2, { lineCap: 'round' }),
        strokePath('M 33.4 81.4 C 35.0 74.4, 65.0 74.4, 66.6 81.4', colors.secondary, 2.1, { lineCap: 'round' }),
        rect(44.4, 59.8, 11.2, 3.4, { rx: 0.7, fill: '#FAF2DC', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      ]),
      neck: () => [],
    },
  }),
  /* 4. HOVER-SAUCER BELT RING (2-7 Hoot-Beam) ------------------------------ */
  defineCosmetic({
    id: 'hover_saucer_ring', name: 'Hover-Saucer Belt Ring', slot: 'outfit', category: 'Alien Tech', icon: 'delapouite/moon-orbit',
    tagline: 'Riveted baby-blue UFO saucer ring with glowing golden portholes.', physics: 'floating', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('retro_saucer', 'Retro Steel UFO', '#7BA8C4', '#F5CD52', '#C9D6E0'),
      swatch('mint_cruiser', 'Mint Cruiser', '#76BCA8', '#F5CE5A', '#D4EAE4'),
      swatch('lilac_mothership', 'Lilac Saucer', '#9580B8', '#80D4CC', '#E0D6F0'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        line(35.6, 81.6, 33.4, 86.8, ink, 3.6, { lineCap: 'round' }),
        line(35.6, 81.6, 33.4, 86.8, colors.accent, 1.6, { lineCap: 'round' }),
        line(64.4, 81.6, 66.6, 86.8, ink, 3.6, { lineCap: 'round' }),
        line(64.4, 81.6, 66.6, 86.8, colors.accent, 1.6, { lineCap: 'round' }),
        line(40.6, 58.6, 39.2, 71.0, ink, 3.4),
        line(40.6, 58.6, 39.2, 71.0, colors.accent, 1.5),
        line(59.4, 58.6, 60.8, 71.0, ink, 3.4),
        line(59.4, 58.6, 60.8, 71.0, colors.accent, 1.5),
        ellipse(50.0, 75.6, 25.4, 8.0, { gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: SW }),
        path('M 32.0 71.4 Q 50 75.6 68.0 71.4 C 65.4 68.2, 34.6 68.2, 32.0 71.4 Z', { fill: darken(colors.primary, 0.24), stroke: ink, strokeWidth: SW_INNER }),
        strokePath('M 25.4 76.2 Q 50 82.8 74.6 76.2', colors.accent, 1.8, { skipInSilhouette: true }),
        circle(31.8, 76.4, 2.0, { radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 }),
        circle(40.4, 78.6, 2.2, { radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 }),
        circle(50.0, 79.4, 2.4, { radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 }),
        circle(59.6, 78.6, 2.2, { radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 }),
        circle(68.2, 76.4, 2.0, { radialGradient: makePlushOrb(colors.secondary, 0.42, 0.16), stroke: ink, strokeWidth: 1.1 }),
        rim('M 29.2 72.4 Q 36.0 70.4 42.4 71.6', { strokeWidth: 1.5, opacity: 0.65 }),
      ]),
      neck: () => [],
    },
  }),
  /* 5. WANTED-MARK PONCHO (3-1 Cinder-Dish) -------------------------------- */
  defineCosmetic({
    id: 'bounty_wanted_poncho', name: 'Wanted-Mark Poncho', slot: 'outfit', category: 'NShapes Game', icon: 'delapouite/wanted-reward',
    tagline: 'Cosmic outrider poncho stamped with a bold crimson Wanted Target.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('canyon_bounty', 'Copper Clay', '#D46A34', '#F8EED6', '#C43B34'),
      swatch('mesa_teal', 'Mesa Turquoise', '#498A8C', '#F8EED6', '#D65B42'),
      swatch('bandit_plum', 'Outlaw Plum', '#6E4C78', '#F6E7B8', '#DF7842'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        castShadow('M 30.2 81.2 L 50.0 88.8 L 69.8 81.2 L 50.0 86.6 Z', 0.2),
        path('M 33.4 58.0 Q 50 61.0 66.6 58.0 L 73.6 76.2 L 50.0 86.4 L 26.4 76.2 Z', { gradient: makeTone(colors.primary, 0.18, 0.2), stroke: ink, strokeWidth: SW }),
        strokePath('M 30.2 75.0 L 34.4 73.6 L 37.8 77.6 L 42.2 76.2 L 45.8 80.2 L 50.0 78.8 L 54.2 80.2 L 57.8 76.2 L 62.2 77.6 L 65.6 73.6 L 69.8 75.0', colors.secondary, 1.9, { lineJoin: 'round', skipInSilhouette: true }),
        strokePath('M 31.8 78.8 L 30.6 82.0 M 39.2 82.0 L 38.4 85.4 M 50.0 86.4 L 50.0 89.6 M 60.8 82.0 L 61.6 85.4 M 68.2 78.8 L 69.4 82.0', colors.secondary, 1.7, { lineCap: 'round' }),
        circle(50.0, 69.2, 6.2, { fill: colors.secondary, stroke: ink, strokeWidth: 1.5, skipInSilhouette: true }),
        circle(50.0, 69.2, 4.5, { fill: 'none', stroke: colors.accent, strokeWidth: 1.8, skipInSilhouette: true }),
        circle(50.0, 69.2, 2.0, { fill: colors.accent, skipInSilhouette: true }),
        strokePath('M 50.0 62.0 L 50.0 65.2 M 50.0 73.2 L 50.0 76.4 M 42.8 69.2 L 46.0 69.2 M 54.0 69.2 L 57.2 69.2', ink, 1.25, { skipInSilhouette: true }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.6 -1.4 Q 0 3.8 15.6 -1.4 L 14.4 2.4 Q 0 6.8 -14.4 2.4 Z', { gradient: makeTone(colors.secondary, 0.08, 0.16), stroke: ink, strokeWidth: 1.8 }),
      ]),
    },
  }),
  /* 6. TRANSLUCENT JELLY-SPACE SUIT (3-3 Trooper-Ant Bop) ------------------ */
  defineCosmetic({
    id: 'bio_slime_poncho', name: 'Translucent Jelly-Space Suit', slot: 'outfit', category: 'Alien Tech', icon: 'delapouite/sparkles',
    tagline: 'Glossy pastel bubble-space smock speckled with cosmic glitter.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('jelly_mint', 'Bio-Mint Jelly', '#72C288', '#8BD9E0', HIGHLIGHT),
      swatch('bubblegum_gel', 'Starlight Berry', '#DF92B2', '#B6D9F2', HIGHLIGHT),
      swatch('nectar_gel', 'Nectar Gel', '#E8B85C', '#97D4CE', HIGHLIGHT),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.3, 0.14), opacity: 0.84, stroke: ink, strokeWidth: SW }),
        path('M 31.4 79.4 Q 36.2 77.6 40.8 80.2 Q 45.4 78.0 50.0 80.6 Q 54.6 78.0 59.2 80.2 Q 63.8 77.6 68.6 79.4 L 67.8 84.2 Q 50 87.6 32.2 84.2 Z', { gradient: makeTone(colors.secondary, 0.24, 0.14), opacity: 0.88, stroke: ink, strokeWidth: SW_INNER }),
        circle(38.4, 67.8, 2.6, { fill: colors.secondary, opacity: 0.65, stroke: colors.accent, strokeWidth: 1.0, skipInSilhouette: true }),
        circle(59.2, 72.4, 3.0, { fill: colors.secondary, opacity: 0.65, stroke: colors.accent, strokeWidth: 1.0, skipInSilhouette: true }),
        circle(46.2, 75.4, 1.8, { fill: colors.accent, opacity: 0.72, skipInSilhouette: true }),
        sparkle(52.8, 64.6, 2.5, { fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
        sparkle(40.2, 74.0, 1.9, { fill: colors.accent, skipInSilhouette: true }),
        sparkle(61.6, 64.4, 1.8, { fill: colors.accent, skipInSilhouette: true }),
        rim('M 32.4 64.6 C 29.8 68.8, 29.8 73.6, 31.8 77.4', { strokeWidth: 2.2, opacity: 0.78 }),
        rim('M 63.6 62.6 C 66.0 65.4, 67.4 68.8, 67.6 72.0', { strokeWidth: 1.5, opacity: 0.56 }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.8 -1.4 C -10.2 3.4, 10.2 3.4, 15.8 -1.4 C 16.4 1.6, 10.0 5.4, 0 5.4 C -10.0 5.4, -16.4 1.6, -15.8 -1.4 Z', { gradient: makeTone(colors.secondary, 0.28, 0.14), stroke: ink, strokeWidth: 1.85 }),
      ]),
    },
  }),
  /* 7. WRISTWATCH HOARDER COAT (3-9 Chrono-Crow) --------------------------- */
  defineCosmetic({
    id: 'stolen_watch_bandolier', name: 'Wristwatch Hoarder Coat', slot: 'outfit', category: 'Earth Salvage', icon: 'lorc/stopwatch',
    tagline: 'Slick coat lined with a dozen ticking scavenged Earth wristwatches.', physics: 'flowing', previewEmotion: 'cool_shades',
    swatches: [
      swatch('trench_charcoal', 'Trench Charcoal', '#4A5362', '#E6B84C', '#428DC4'),
      swatch('camel_fence', 'Camel Trench', '#A8825A', '#EBC654', '#C45348'),
      swatch('midnight_chrono', 'Midnight Hoarder', '#3B3F5C', '#D4DCE4', '#DF8244'),
    ],
    outfitLayers: {
      torso: (sockets, colors) => {
        const ink = colors.stroke ?? INK;
        const makeWatch = (cx: number, cy: number, strapColor: string) => [
          { kind: 'rect' as const, x: cx - 1.1, y: cy - 3.6, width: 2.2, height: 7.2, rx: 0.6, fill: strapColor, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'circle' as const, cx, cy, r: 2.2, fill: '#FAF4E4', stroke: colors.secondary, strokeWidth: 1.25, skipInSilhouette: true },
          { kind: 'circle' as const, cx, cy, r: 2.6, fill: 'none', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true },
          { kind: 'path' as const, d: `M ${cx} ${cy - 1.3} L ${cx} ${cy} L ${cx + 1.1} ${cy + 0.5}`, fill: 'none', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        ];
        return outfitGroup(sockets, [
          path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: SW }),
          path('M 41.2 58.6 L 58.8 58.6 L 61.8 84.8 Q 50 86.6 38.2 84.8 Z', { fill: darken(colors.primary, 0.28), stroke: ink, strokeWidth: SW_INNER }),
          poly('35.6,58.0 42.6,58.6 39.8,68.6 33.0,64.8', { gradient: makeTone(lighten(colors.primary, 0.12)), stroke: ink, strokeWidth: 1.6 }),
          poly('64.4,58.0 57.4,58.6 60.2,68.6 67.0,64.8', { gradient: makeTone(lighten(colors.primary, 0.12)), stroke: ink, strokeWidth: 1.6 }),
          ...makeWatch(44.2, 65.0, colors.accent),
          ...makeWatch(55.8, 65.0, '#C85348'),
          ...makeWatch(43.2, 73.2, '#5C9674'),
          ...makeWatch(50.0, 71.2, colors.secondary),
          ...makeWatch(56.8, 73.2, colors.accent),
          ...makeWatch(50.0, 80.2, '#C85348'),
        ]);
      },
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stroke: colors.stroke ?? INK }),
    },
  }),
  /* 8. CHROME POP-UP TOASTER SUIT (3-10 DJ Ram-Toaster) -------------------- */
  defineCosmetic({
    id: 'toaster_chest_plate', name: 'Chrome Pop-Up Toaster Suit', slot: 'outfit', category: 'Earth Salvage', icon: 'lorc/anvil',
    tagline: 'Retro 2-slice chrome toaster worn around the belly with popping toast.', physics: 'rigid', previewEmotion: 'silly_blep',
    swatches: [
      swatch('diner_chrome', '1950s Chrome', '#CFD6DE', '#D48A3B', '#C94B42'),
      swatch('mint_kitchen', 'Retro Mint', '#95CFC4', '#D99142', '#C95448'),
      swatch('cherry_appliance', 'Diner Cherry', '#C9544E', '#E29E48', '#F4ECDC'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path('M 36.2 62.6 L 36.8 57.6 C 35.4 55.8, 37.8 53.6, 41.2 53.8 C 44.6 53.6, 47.0 55.8, 45.6 57.6 L 46.2 62.6 Z', { gradient: makeTone(colors.secondary, 0.24, 0.2), stroke: ink, strokeWidth: 1.9 }),
        path('M 53.8 62.6 L 54.4 57.6 C 53.0 55.8, 55.4 53.6, 58.8 53.8 C 62.2 53.6, 64.6 55.8, 63.2 57.6 L 63.8 62.6 Z', { gradient: makeTone(colors.secondary, 0.24, 0.2), stroke: ink, strokeWidth: 1.9 }),
        rect(30.2, 60.4, 39.6, 24.4, { rx: 8.6, gradient: makeTone(colors.primary, 0.34, 0.24), stroke: ink, strokeWidth: SW }),
        path('M 32.0 82.0 L 68.0 82.0 L 66.8 85.4 L 33.2 85.4 Z', { fill: '#3B3432', stroke: ink, strokeWidth: 1.8 }),
        line(34.4, 68.8, 65.6, 68.8, colors.accent, 2.1, { skipInSilhouette: true }),
        line(36.6, 72.2, 63.4, 72.2, darken(colors.primary, 0.32), 1.3, { skipInSilhouette: true }),
        circle(40.4, 77.2, 2.6, { fill: '#3B3432', stroke: ink, strokeWidth: 1.2 }),
        line(40.4, 77.2, 41.8, 75.8, HIGHLIGHT, 1.1, { skipInSilhouette: true }),
        rect(69.2, 69.8, 4.8, 3.4, { rx: 1.5, gradient: makeTone(colors.accent, 0.2, 0.2), stroke: ink, strokeWidth: 1.6 }),
        rim('M 34.8 63.6 L 34.8 78.0', { strokeWidth: 2.4, opacity: 0.78 }),
        rim('M 38.6 63.6 L 38.6 76.0', { strokeWidth: 1.2, opacity: 0.52 }),
      ]),
      neck: () => [],
    },
  }),
  /* 9. TWIN-SHIELD MONOLITH PLATE (4-5E Monolith-Brain) -------------------- */
  defineCosmetic({
    id: 'tar_shield_poncho', name: 'Twin-Shield Monolith Plate', slot: 'outfit', category: 'NShapes Game', icon: 'lorc/checked-shield',
    tagline: 'Double-layered geometric stone armor celebrating triple-hit walls.', physics: 'rigid', previewEmotion: 'shield_block',
    swatches: [
      swatch('monolith_slate', 'Monolith Slate', '#677485', NSHAPES_BLUE, '#E6BC52'),
      swatch('obsidian_prism', 'Obsidian Wall', '#454858', '#55B4C2', '#DF9B48'),
      swatch('sandstone_fort', 'Alloy Sentinel', '#A88E72', '#D4633B', '#F2DC8A'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: SW }),
        poly('34.6,61.6 49.0,63.2 49.0,81.4 39.0,83.2 31.8,74.8', { gradient: makeTone(lighten(colors.primary, 0.14), 0.18, 0.22), stroke: ink, strokeWidth: 1.9 }),
        poly('65.4,61.6 51.0,63.2 51.0,81.4 61.0,83.2 68.2,74.8', { gradient: makeTone(lighten(colors.primary, 0.14), 0.18, 0.22), stroke: ink, strokeWidth: 1.9 }),
        poly('41.4,66.6 45.4,71.6 41.4,76.6 37.4,71.6', { gradient: makeTone(colors.secondary, 0.28, 0.18), stroke: colors.accent, strokeWidth: 1.35 }),
        poly('58.6,66.6 62.6,71.6 58.6,76.6 54.6,71.6', { gradient: makeTone(colors.secondary, 0.28, 0.18), stroke: colors.accent, strokeWidth: 1.35 }),
        rect(48.2, 61.6, 3.6, 22.0, { rx: 1.0, gradient: makeTone(colors.accent, 0.24, 0.2), stroke: ink, strokeWidth: 1.3 }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.accent, pauldron: true, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.accent, pauldron: true, stroke: colors.stroke ?? INK }),
    },
  }),
  /* 10. MOTHERSHIP ADMIRAL TUNIC (5-4 Viceroy Quill-Star) ------------------ */
  defineCosmetic({
    id: 'mothership_admiral_coat', name: 'Mothership Admiral Tunic', slot: 'outfit', category: 'Alien Tech', icon: 'delapouite/galaxy',
    tagline: 'Crisp cosmic-indigo captain coat with gold star epaulets.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('admiral_indigo', 'Galaxy Indigo', '#423E7A', '#EBC254', '#D87AA0'),
      swatch('armada_ivory', 'Fleet Ivory', '#F3ECE0', '#E6B84C', '#496E9E'),
      swatch('crimson_captain', 'Starship Crimson', '#8A3B46', '#EBC254', '#6CB8C2'),
    ],
    outfitLayers: {
      torso: outfitLayer((colors, ink) => [
        path(PEAR_TORSO_PATH, { gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: SW }),
        path('M 36.2 58.6 L 42.0 59.2 L 66.8 79.4 L 62.6 83.8 Z', { gradient: makeTone(colors.accent, 0.22, 0.18), stroke: ink, strokeWidth: 1.5 }),
        line(44.2, 65.2, 55.8, 65.2, colors.secondary, 1.4, { skipInSilhouette: true }),
        line(44.2, 71.2, 55.8, 71.2, colors.secondary, 1.4, { skipInSilhouette: true }),
        ellipse(44.2, 65.2, 2.2, 1.3, { fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
        ellipse(55.8, 65.2, 2.2, 1.3, { fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
        ellipse(44.2, 71.2, 2.2, 1.3, { fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
        ellipse(55.8, 71.2, 2.2, 1.3, { fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
        path('M 30.8 76.6 Q 50 80.2 69.2 76.6 L 68.4 81.0 Q 50 84.4 31.6 81.0 Z', { gradient: makeTone(colors.secondary, 0.24, 0.2), stroke: ink, strokeWidth: SW_INNER }),
        star(50.0, 79.4, 3.4, 1.5, { tips: 5, fill: HIGHLIGHT, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
        rect(30.6, 56.6, 9.2, 4.4, { rx: 2.0, gradient: makeTone(colors.secondary, 0.26, 0.18), stroke: ink, strokeWidth: 1.7 }),
        rect(60.2, 56.6, 9.2, 4.4, { rx: 2.0, gradient: makeTone(colors.secondary, 0.26, 0.18), stroke: ink, strokeWidth: 1.7 }),
        star(35.2, 58.8, 1.7, 0.75, { tips: 5, fill: colors.accent, skipInSilhouette: true }),
        star(64.8, 58.8, 1.7, 0.75, { tips: 5, fill: colors.accent, skipInSilhouette: true }),
      ]),
      neck: outfitNeckLayer((colors, ink) => [
        path('M -15.0 -1.6 Q 0 3.6 15.0 -1.6 L 14.4 2.4 Q 0 7.0 -14.4 2.4 Z', { gradient: makeTone(colors.primary, 0.16, 0.2), stroke: ink, strokeWidth: 1.9 }),
        strokePath('M -12.6 0.6 Q 0 4.8 12.6 0.6', colors.secondary, 1.6, { skipInSilhouette: true }),
      ]),
      armBack: (sockets, colors) => makeMochiSleeve(sockets, -1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
      armFront: (sockets, colors) => makeMochiSleeve(sockets, 1, { baseColor: colors.primary, cuffColor: colors.secondary, stripe: true, accentColor: colors.accent, stroke: colors.stroke ?? INK }),
    },
  }),
];
