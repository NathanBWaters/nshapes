import type { CosmeticItemDef, RigShapeSpec } from '../types';
import {
  HIGHLIGHT, INK, NSHAPES_BLUE, NSHAPES_ORANGE, NSHAPES_PINK, SW, capeGroup, capeLayer, circle,
  defineCosmetic, ellipse, group, lighten, line, makePlushOrb, makeTone, neckLayer, path, poly,
  rect, rim, sparkle, star, strokePath, swatch, triShapeBolt, triShapeTriangle,
} from '../shapeDsl';

export const ALIEN_CAPES: readonly CosmeticItemDef[] = [
  /* 1. POLKA-DOT BED-SHEET CAPE (1-1 Scout Bloop) -------------------------- */
  defineCosmetic({
    id: 'pajama_cape_blanket', name: 'Polka-Dot Bed-Sheet Cape', slot: 'cape', category: 'Earth Salvage', icon: 'lorc/fluffy-cloud',
    tagline: 'Clothespin-fastened Earth blanket revered as regal sleepwear.', physics: 'flowing', previewEmotion: 'sleepy_doze',
    swatches: [
      swatch('coral_dots', 'Coral Polka-Dot', '#FBF0DC', '#DF6F54', '#C49660'),
      swatch('sky_stars_sheet', 'Sky Naptime', '#F3F6FA', '#6997C4', '#C49660'),
      swatch('mint_quilt', 'Mint Blanket', '#F4F8EE', '#6BA684', '#B88454'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -18.0 -2.0 C -28.0 2.0, -39.5 11.4, -42.5 23.8 C -38.0 28.4, -27.0 29.4, -17.0 27.8 C -6.0 26.2, 6.0 26.2, 17.0 27.8 C 27.0 29.4, 38.0 28.4, 42.5 23.8 C 39.5 11.4, 28.0 2.0, 18.0 -2.0 Q 0 1.4 -18.0 -2.0 Z', { gradient: makeTone(colors.primary, 0.08, 0.16), stroke: ink, strokeWidth: SW }),
      circle(-32.2, 13.8, 3.1, { fill: colors.secondary, opacity: 0.9, skipInSilhouette: true }),
      circle(-25.4, 22.0, 2.8, { fill: colors.secondary, opacity: 0.9, skipInSilhouette: true }),
      circle(-37.2, 22.6, 2.3, { fill: colors.secondary, opacity: 0.9, skipInSilhouette: true }),
      circle(32.2, 13.8, 3.1, { fill: colors.secondary, opacity: 0.9, skipInSilhouette: true }),
      circle(25.4, 22.0, 2.8, { fill: colors.secondary, opacity: 0.9, skipInSilhouette: true }),
      circle(37.2, 22.6, 2.3, { fill: colors.secondary, opacity: 0.9, skipInSilhouette: true }),
      strokePath('M -40.2 21.8 C -34.0 25.8, -25.0 26.0, -16.8 25.0 M 16.8 25.0 C 25.0 26.0, 34.0 25.8, 40.2 21.8', colors.secondary, 1.5, { dashArray: '2.4 2.0', skipInSilhouette: true }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      path('M -15.2 -1.4 C -8.2 2.4, 8.2 2.4, 15.2 -1.4 L 14.4 1.4 C 7.6 4.8, -7.6 4.8, -14.4 1.4 Z', { gradient: makeTone(colors.primary, 0.08, 0.16), stroke: ink, strokeWidth: 1.7 }),
      group([
        rect(-5.4, -1.6, 10.8, 3.2, { rx: 1.1, gradient: makeTone(colors.accent, 0.2, 0.22), stroke: ink, strokeWidth: 1.4 }),
        line(-4.4, 0, 4.4, 0, ink, 0.9, { skipInSilhouette: true }),
        circle(0, 0, 1.1, { fill: '#B6C0CA', stroke: ink, strokeWidth: 0.8 }),
      ], 'translate(0 2.4) rotate(-18)'),
    ]),
  }),
  /* 2. STICKY PIÑATA PACK (1-2 Poko-Spike) --------------------------------- */
  defineCosmetic({
    id: 'pinata_confetti_pack', name: 'Sticky Piñata Pack', slot: 'cape', category: 'NShapes Game', icon: 'delapouite/pinata',
    tagline: 'Striped mini-piñata backpack bursting with colorful paper stars.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('tri_pinata', 'Fiesta Tri-Color', NSHAPES_ORANGE, NSHAPES_BLUE, NSHAPES_PINK),
      swatch('pastel_fiesta', 'Pastel Party', '#E89B4C', '#67B8C4', '#DF7A9A'),
      swatch('sunny_confetti', 'Sunny Confetti', '#EBC654', '#66A678', '#D96452'),
    ],
    renderBack: capeLayer((colors, ink) => [
      poly('-32,-6 -22,-2 -30,8 -42,10 -34,18 -38,26 -22,22 22,22 38,26 34,18 42,10 30,8 22,-2 32,-6 18,-2 -18,-2', { gradient: makeTone(colors.primary, 0.16, 0.2), stroke: ink, strokeWidth: SW }),
      line(-37.0, 11.2, -22.0, 11.2, colors.secondary, 3.4, { skipInSilhouette: true }),
      line(22.0, 11.2, 37.0, 11.2, colors.secondary, 3.4, { skipInSilhouette: true }),
      line(-34.0, 17.6, -20.0, 17.6, colors.accent, 3.4, { skipInSilhouette: true }),
      line(20.0, 17.6, 34.0, 17.6, colors.accent, 3.4, { skipInSilhouette: true }),
      star(-39.5, -1.5, 3.5, 1.5, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.0 }),
      star(39.5, -1.5, 3.5, 1.5, { tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
      star(-43.0, 17.5, 2.8, 1.25, { tips: 5, fill: '#F5D658', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      star(43.0, 17.5, 2.8, 1.25, { tips: 5, fill: '#F5D658', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      strokePath('M -13.2 -0.6 C -14.8 4.2, -13.8 8.0, -10.2 9.8', ink, 4.0),
      strokePath('M -13.2 -0.6 C -14.8 4.2, -13.8 8.0, -10.2 9.8', colors.secondary, 2.0),
      strokePath('M 13.2 -0.6 C 14.8 4.2, 13.8 8.0, 10.2 9.8', ink, 4.0),
      strokePath('M 13.2 -0.6 C 14.8 4.2, 13.8 8.0, 10.2 9.8', colors.secondary, 2.0),
    ]),
  }),
  /* 3. TRACTOR-BEAM SHIMMER CAPE (1-6 Prism-Wing Zyl) ---------------------- */
  defineCosmetic({
    id: 'tractor_beam_cape', name: 'Tractor-Beam Shimmer Cape', slot: 'cape', category: 'Alien Tech', icon: 'lorc/beam-wake',
    tagline: 'Translucent mint UFO beam mantle speckled with tiny floating stars.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('ufo_mint_beam', 'Abduction Mint', '#6ECFC2', '#D4FAF2', '#F5D658'),
      swatch('nebula_rose_beam', 'Rose Tractor', '#DF8CB0', '#FCE2EE', '#F8DF8A'),
      swatch('sky_tractor', 'Sky Beam', '#6DB8DF', '#DCF3FC', '#F5D658'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -17.0 -2.0 L -43.5 25.0 Q 0 32.0 43.5 25.0 L 17.0 -2.0 Q 0 1.4 -17.0 -2.0 Z', { gradient: makeTone(colors.primary, 0.28, 0.14), opacity: 0.82, stroke: ink, strokeWidth: SW }),
      strokePath('M -31.0 11.4 Q 0 17.2 31.0 11.4', colors.secondary, 2.2, { opacity: 0.85, skipInSilhouette: true }),
      strokePath('M -37.8 19.2 Q 0 25.4 37.8 19.2', colors.secondary, 2.0, { opacity: 0.8, skipInSilhouette: true }),
      star(-32.4, 17.0, 3.0, 1.35, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      star(34.0, 14.2, 2.8, 1.25, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      triShapeTriangle(-27.0, 23.6, 2.3, colors.secondary, ink, 0.85),
      triShapeTriangle(29.0, 22.8, 2.3, colors.secondary, ink, 0.85),
    ]),
    renderFront: neckLayer((colors, ink) => [
      path('M -15.0 -1.2 Q 0 3.0 15.0 -1.2 L 14.2 1.4 Q 0 5.0 -14.2 1.4 Z', { gradient: makeTone(colors.primary, 0.24, 0.16), stroke: ink, strokeWidth: 1.6 }),
      ellipse(0, 2.4, 3.4, 1.6, { fill: '#CFD6DE', stroke: ink, strokeWidth: 1.2 }),
      circle(0, 2.4, 0.9, { fill: colors.accent, skipInSilhouette: true }),
    ]),
  }),
  /* 4. BUZZ-DRONE HOLO WINGS (1-9 Buzz-Fuzz) ------------------------------- */
  defineCosmetic({
    id: 'hive_wing_pack', name: 'Buzz-Drone Holo Wings', slot: 'cape', category: 'Alien Tech', icon: 'lorc/bee',
    tagline: 'Iridescent geometric honeycomb alien wings vibrating with hum.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('honey_holo', 'Honey Holo', '#EBC254', '#A5E6CE', '#C47C2C'),
      swatch('cyber_wasp', 'Sky Drone', '#78C2DF', '#F2E2A4', '#3D7A9C'),
      swatch('rose_buzz', 'Orchid Drone', '#DF8CB0', '#BCEAE4', '#964B6C'),
    ],
    renderBack: capeLayer((colors, ink) => [
      poly('-16,2 -28,-12 -43,-8 -45,2 -35,10 -18,9', { gradient: makeTone(colors.primary, 0.28, 0.14), opacity: 0.88, stroke: ink, strokeWidth: SW }),
      poly('16,2 28,-12 43,-8 45,2 35,10 18,9', { gradient: makeTone(colors.primary, 0.28, 0.14), opacity: 0.88, stroke: ink, strokeWidth: SW }),
      poly('-18,10 -36,12 -39,20 -29,24 -18,16', { gradient: makeTone(colors.secondary, 0.24, 0.14), opacity: 0.86, stroke: ink, strokeWidth: 2.1 }),
      poly('18,10 36,12 39,20 29,24 18,16', { gradient: makeTone(colors.secondary, 0.24, 0.14), opacity: 0.86, stroke: ink, strokeWidth: 2.1 }),
      path('M -24 -2 L -32 -5 L -37 0 L -32 5 L -24 3 Z M 24 -2 L 32 -5 L 37 0 L 32 5 L 24 3 Z', { fill: colors.secondary, opacity: 0.52, stroke: colors.accent, strokeWidth: 1.3, skipInSilhouette: true }),
      rim('M -28 -9 L -40 -6 M 28 -9 L 40 -6', { strokeWidth: 1.5, opacity: 0.72 }),
    ]),
  }),
  /* 5. CHRONO-SHARD HOURGLASS PACK (2-1 Snooze-Jar) ------------------------ */
  defineCosmetic({
    id: 'time_hourglass_pack', name: 'Chrono-Shard Hourglass Pack', slot: 'cape', category: 'NShapes Game', icon: 'lorc/hourglass',
    tagline: 'Twin brass-and-cyan sandglasses brimming with stolen seconds.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('chrono_brass', 'Chrono Brass', '#CFA042', '#76C8E8', '#FAF2DA'),
      swatch('starlight_sand', 'Starlight Sand', '#9EA8B4', '#C494E0', '#F4F2FA'),
      swatch('amber_sands', 'Desert Amber', '#B87642', '#F2CA66', '#FAF4E4'),
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeGlass = (cx: number): readonly RigShapeSpec[] => [
        rect(cx - 7.4, -5.2, 14.8, 3.4, { rx: 1.3, gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: 1.9 }),
        rect(cx - 7.4, 18.6, 14.8, 3.4, { rx: 1.3, gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: 1.9 }),
        path(`M ${cx - 5.6} -1.8 L ${cx + 5.6} -1.8 C ${cx + 5.4} 3.6, ${cx + 1.8} 6.6, ${cx + 1.4} 8.4 C ${cx + 1.8} 10.2, ${cx + 5.4} 13.2, ${cx + 5.6} 18.6 L ${cx - 5.6} 18.6 C ${cx - 5.4} 13.2, ${cx - 1.8} 10.2, ${cx - 1.4} 8.4 C ${cx - 1.8} 6.6, ${cx - 5.4} 3.6, ${cx - 5.6} -1.8 Z`, { fill: colors.accent, opacity: 0.72, stroke: ink, strokeWidth: 2.0 }),
        poly(`${cx - 4.0},1.4 ${cx + 4.0},1.4 ${cx},7.4`, { fill: colors.secondary, skipInSilhouette: true }),
        path(`M ${cx - 4.6} 18.2 Q ${cx} 11.4 ${cx + 4.6} 18.2 Z`, { fill: colors.secondary, skipInSilhouette: true }),
        line(cx, 7.4, cx, 14.2, colors.secondary, 1.3, { dashArray: '1.2 1.2', skipInSilhouette: true }),
      ];
      return capeGroup(sockets, [
        ...makeGlass(-32.0),
        ...makeGlass(32.0),
      ]);
    },
    renderFront: neckLayer((colors, ink) => [
      line(-11.4, -0.6, -9.6, 8.2, ink, 3.6),
      line(-11.4, -0.6, -9.6, 8.2, colors.primary, 1.8),
      line(11.4, -0.6, 9.6, 8.2, ink, 3.6),
      line(11.4, -0.6, 9.6, 8.2, colors.primary, 1.8),
    ]),
  }),
  /* 6. GROOVY LAVA-LAMP PACK (3-1 Cinder-Dish) ----------------------------- */
  defineCosmetic({
    id: 'lava_lamp_pack', name: 'Groovy Lava-Lamp Pack', slot: 'cape', category: 'Earth Salvage', icon: 'lorc/fizzing-flask',
    tagline: 'Vintage glass lava lamp bubbling with floating orange & pink blobs.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('groovy_sunset', 'Groovy Sunset', NSHAPES_ORANGE, '#C95488', '#C9D2DC'),
      swatch('retro_aqua', 'Aqua Disco', '#EBC654', '#4EA2B5', '#D4DCE4'),
      swatch('violet_boogie', 'Violet Haze', '#76C8A6', '#7B549E', '#D4DCE4'),
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeLamp = (cx: number): readonly RigShapeSpec[] => [
        poly(`${cx - 3.6},-6.4 ${cx + 3.6},-6.4 ${cx + 7.2},12.2 ${cx - 7.2},12.2`, { gradient: makeTone(lighten(colors.secondary, 0.25), 0.24, 0.14), stroke: ink, strokeWidth: 2.1 }),
        poly(`${cx - 2.4},-10.8 ${cx + 2.4},-10.8 ${cx + 3.8},-6.0 ${cx - 3.8},-6.0`, { gradient: makeTone(colors.accent, 0.26, 0.2), stroke: ink, strokeWidth: 1.8 }),
        poly(`${cx - 7.2},12.0 ${cx + 7.2},12.0 ${cx + 4.4},18.0 ${cx + 6.8},22.6 ${cx - 6.8},22.6 ${cx - 4.4},18.0`, { gradient: makeTone(colors.accent, 0.22, 0.24), stroke: ink, strokeWidth: 2.0 }),
        ellipse(cx - 0.8, 0.4, 2.6, 3.1, { radialGradient: makePlushOrb(colors.primary, 0.34, 0.18), skipInSilhouette: true }),
        ellipse(cx + 1.8, 7.4, 3.2, 2.6, { radialGradient: makePlushOrb(colors.primary, 0.34, 0.18), skipInSilhouette: true }),
        circle(cx - 1.6, -3.2, 1.4, { fill: colors.primary, skipInSilhouette: true }),
        rim(`M ${cx - 4.6} 8.4 L ${cx - 2.8} -3.2`, { strokeWidth: 1.5, opacity: 0.72 }),
      ];
      return capeGroup(sockets, [
        ...makeLamp(-32.5),
        ...makeLamp(32.5),
      ]);
    },
    renderFront: neckLayer((colors, ink) => [
      strokePath('M -13.0 -0.6 C -14.6 4.0, -13.4 8.0, -10.0 9.6', ink, 4.0),
      strokePath('M -13.0 -0.6 C -14.6 4.0, -13.4 8.0, -10.0 9.6', colors.accent, 2.0),
      strokePath('M 13.0 -0.6 C 14.6 4.0, 13.4 8.0, 10.0 9.6', ink, 4.0),
      strokePath('M 13.0 -0.6 C 14.6 4.0, 13.4 8.0, 10.0 9.6', colors.accent, 2.0),
    ]),
  }),
  /* 7. FOG-LANTERN MIST CAPE (3-7 Tunnel-Bore) ----------------------------- */
  defineCosmetic({
    id: 'fog_cloak_shawl', name: 'Fog-Lantern Mist Cape', slot: 'cape', category: 'NShapes Game', icon: 'lorc/lantern-flame',
    tagline: 'Starry twilight cloak hemmed with tiny glowing golden lanterns.', physics: 'flowing', previewEmotion: 'focused',
    swatches: [
      swatch('twilight_lantern', 'Twilight Lantern', '#4B488A', '#E8A83C', '#B5BEF0'),
      swatch('pine_mist', 'Forest Fog', '#3F6466', '#F0C058', '#BCE0DF'),
      swatch('velvet_dusk', 'Velvet Dusk', '#63436E', '#EEB55A', '#E4C8ED'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -18.0 -2.0 C -30.0 1.6, -42.0 10.8, -43.5 23.2 C -38.0 27.6, -28.0 29.4, -18.0 27.6 C -6.5 25.8, 6.5 25.8, 18.0 27.6 C 28.0 29.4, 38.0 27.6, 43.5 23.2 C 42.0 10.8, 30.0 1.6, 18.0 -2.0 Q 0 1.2 -18.0 -2.0 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: SW }),
      strokePath('M -37.2 14.2 Q -31.0 10.6 -26.4 14.4 M 37.2 14.2 Q 31.0 10.6 26.4 14.4', colors.accent, 1.5, { opacity: 0.72, skipInSilhouette: true }),
      circle(-35.8, 23.0, 4.8, { fill: colors.secondary, opacity: 0.25, skipInSilhouette: true }),
      rect(-38.2, 19.6, 4.8, 6.4, { rx: 1.6, radialGradient: makePlushOrb(colors.secondary, 0.44, 0.18), stroke: ink, strokeWidth: 1.5 }),
      circle(35.8, 23.0, 4.8, { fill: colors.secondary, opacity: 0.25, skipInSilhouette: true }),
      rect(33.4, 19.6, 4.8, 6.4, { rx: 1.6, radialGradient: makePlushOrb(colors.secondary, 0.44, 0.18), stroke: ink, strokeWidth: 1.5 }),
      sparkle(-29.0, 8.6, 2.0, { fill: colors.secondary, skipInSilhouette: true }),
      sparkle(29.0, 8.6, 2.0, { fill: colors.secondary, skipInSilhouette: true }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      path('M -15.0 -1.2 Q 0 3.0 15.0 -1.2 L 14.2 1.4 Q 0 5.0 -14.2 1.4 Z', { gradient: makeTone(colors.primary, 0.18, 0.2), stroke: ink, strokeWidth: 1.65 }),
      rect(-2.2, 0.4, 4.4, 5.2, { rx: 1.4, radialGradient: makePlushOrb(colors.secondary, 0.4, 0.18), stroke: ink, strokeWidth: 1.2 }),
    ]),
  }),
  /* 8. NEBULA INK-CLOUD MANTLE (3-8E Ink-Nebula) --------------------------- */
  defineCosmetic({
    id: 'ink_cloud_cape', name: 'Nebula Ink-Cloud Mantle', slot: 'cape', category: 'Alien Tech', icon: 'lorc/star-swirl',
    tagline: 'Sparkly violet space-ink cloak speckled with hidden face-down cards.', physics: 'floating', previewEmotion: 'aha_hint',
    swatches: [
      swatch('nebula_ink', 'Nebula Ink', '#59337A', '#BF92E8', '#F5DA68'),
      swatch('abyssal_teal', 'Deep Space Teal', '#2F5566', '#82D4DC', '#F5DA68'),
      swatch('cosmic_berry', 'Cosmic Berry', '#75345C', '#EC9EC6', '#FAF0B8'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -18.0 -2.0 C -26.0 -6.0, -37.0 -2.0, -39.0 6.0 C -45.0 10.0, -45.0 21.0, -36.5 25.0 C -31.0 29.5, -22.0 29.0, -16.0 26.0 L 16.0 26.0 C 22.0 29.0, 31.0 29.5, 36.5 25.0 C 45.0 21.0, 45.0 10.0, 39.0 6.0 C 37.0 -2.0, 26.0 -6.0, 18.0 -2.0 Z', { gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: SW }),
      rect(-37.2, 11.4, 6.4, 8.6, { rx: 1.2, transform: 'rotate(-14 -34.0 15.7)', fill: colors.secondary, stroke: ink, strokeWidth: 1.3 }),
      circle(-34.0, 15.7, 1.5, { fill: colors.accent, skipInSilhouette: true }),
      rect(30.8, 11.4, 6.4, 8.6, { rx: 1.2, transform: 'rotate(14 34.0 15.7)', fill: colors.secondary, stroke: ink, strokeWidth: 1.3 }),
      circle(34.0, 15.7, 1.5, { fill: colors.accent, skipInSilhouette: true }),
      sparkle(-32.0, 3.6, 2.3, { fill: colors.accent, skipInSilhouette: true }),
      sparkle(32.0, 3.6, 2.3, { fill: colors.accent, skipInSilhouette: true }),
      circle(-25.4, 23.0, 1.2, { fill: colors.accent, skipInSilhouette: true }),
      circle(25.4, 23.0, 1.2, { fill: colors.accent, skipInSilhouette: true }),
    ]),
  }),
  /* 9. HOLO-FOIL SHIMMER CAPE (4-1 Wave-Surfer Vex) ------------------------ */
  defineCosmetic({
    id: 'holo_card_cape', name: 'Holo-Foil Shimmer Cape', slot: 'cape', category: 'NShapes Game', icon: 'quoting/card-pickup',
    tagline: 'Iridescent holographic playing-card cloak shimmering on every hop.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('pearlescent_holo', 'Holo Pearlescent', '#A8E4EE', '#EBC2E8', '#F5DF9A'),
      swatch('prism_mint', 'Mint Foil', '#A8E6CE', '#B6D4F5', '#F8D49E'),
      swatch('sunset_foil', 'Sunset Foil', '#F5C49E', '#E8A8C6', '#F5E69A'),
    ],
    renderBack: capeLayer((colors, ink) => [
      group([
        rect(-11.0, -15.0, 22.0, 30.0, { rx: 3.4, gradient: makeTone(colors.primary, 0.24, 0.14), stroke: ink, strokeWidth: SW }),
        rect(-8.6, -12.6, 17.2, 25.2, { rx: 2.0, fill: 'none', stroke: colors.accent, strokeWidth: 1.4, skipInSilhouette: true }),
        line(-8.0, 6.0, 7.0, -9.0, HIGHLIGHT, 2.4, { opacity: 0.72, skipInSilhouette: true }),
        circle(-2.0, -1.0, 3.4, { fill: NSHAPES_ORANGE, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
      ], 'translate(-28 11) rotate(-26)'),
      group([
        rect(-11.0, -15.0, 22.0, 30.0, { rx: 3.4, gradient: makeTone(colors.secondary, 0.24, 0.14), stroke: ink, strokeWidth: SW }),
        rect(-8.6, -12.6, 17.2, 25.2, { rx: 2.0, fill: 'none', stroke: colors.accent, strokeWidth: 1.4, skipInSilhouette: true }),
        line(-7.0, 6.0, 8.0, -9.0, HIGHLIGHT, 2.4, { opacity: 0.72, skipInSilhouette: true }),
        triShapeBolt(2.0, -1.0, 3.6, NSHAPES_PINK, ink, 1.0),
      ], 'translate(28 11) rotate(26)'),
      sparkle(-41.0, -3.0, 2.5, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
      sparkle(41.0, -3.0, 2.5, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
    ]),
  }),
  /* 10. ROCKET-LOTUS THRUSTER POD (4-4 Sting-Lotus) ------------------------ */
  defineCosmetic({
    id: 'lotus_thruster_pack', name: 'Rocket-Lotus Thruster Pod', slot: 'cape', category: 'Alien Tech', icon: 'lorc/vine-flower',
    tagline: 'Blooming bio-petal rocket pack with cozy amber flame jets.', physics: 'floating', previewEmotion: 'fired_up',
    swatches: [
      swatch('lotus_teal_rose', 'Bio-Lotus', '#6BC9BC', '#E28496', '#E8A23C'),
      swatch('orchid_thruster', 'Star Orchid', '#A88AD4', '#E8A4B6', '#F2C654'),
      swatch('sun_lotus', 'Solar Bloom', '#E8B654', '#D97254', '#78C8DF'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -16 4 C -24 -10, -38 -12, -43 -2 C -45 6, -34 15, -18 13 Z', { gradient: makeTone(colors.primary, 0.24, 0.16), stroke: ink, strokeWidth: SW }),
      path('M 16 4 C 24 -10, 38 -12, 43 -2 C 45 6, 34 15, 18 13 Z', { gradient: makeTone(colors.primary, 0.24, 0.16), stroke: ink, strokeWidth: SW }),
      path('M -18 11 C -28 11, -39 14, -37 21 C -34 25, -24 22, -17 16 Z', { gradient: makeTone(colors.secondary, 0.22, 0.16), stroke: ink, strokeWidth: 2.1 }),
      path('M 18 11 C 28 11, 39 14, 37 21 C 34 25, 24 22, 17 16 Z', { gradient: makeTone(colors.secondary, 0.22, 0.16), stroke: ink, strokeWidth: 2.1 }),
      path('M -34.0 21.8 C -36.0 25.8, -32.4 29.0, -30.5 30.6 C -28.6 29.0, -26.0 25.8, -28.0 21.8 Z', { fill: colors.accent, stroke: ink, strokeWidth: 1.5 }),
      path('M 28.0 21.8 C 26.0 25.8, 28.6 29.0, 30.5 30.6 C 32.4 29.0, 36.0 25.8, 34.0 21.8 Z', { fill: colors.accent, stroke: ink, strokeWidth: 1.5 }),
      rim('M -23 0 C -29 -6, -35 -7, -39 -2 M 23 0 C 29 -6, 35 -7, 39 -2', { strokeWidth: 1.5, opacity: 0.65 }),
    ]),
  }),
  /* 11. ROTARY COMM-LINK PACK (4-7E Vault-Beav) ---------------------------- */
  defineCosmetic({
    id: 'rotary_phone_pack', name: 'Rotary Comm-Link Pack', slot: 'cape', category: 'Earth Salvage', icon: 'lorc/satellite',
    tagline: 'Mustard-yellow rotary dial phone treasured as a hyper-comm.', physics: 'rigid', previewEmotion: 'aha_hint',
    swatches: [
      swatch('mustard_rotary', 'Mustard 1974', '#E2B23E', '#FAF3DC', '#4E5866'),
      swatch('avocado_rotary', 'Avocado Dial', '#7B9B64', '#FAF3DC', '#465242'),
      swatch('cherry_hotline', 'Red Hotline', '#C44A42', '#FAF3DC', '#3B3432'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -39.0 -4.8 C -39.0 -11.4, -29.0 -12.0, -25.0 -7.2 L 25.0 -7.2 C 29.0 -12.0, 39.0 -11.4, 39.0 -4.8 C 39.0 0.4, 31.0 1.4, 27.6 -2.6 L -27.6 -2.6 C -31.0 1.4, -39.0 0.4, -39.0 -4.8 Z', { gradient: makeTone(colors.primary, 0.22, 0.2), stroke: ink, strokeWidth: SW }),
      rect(-35.0, 0.4, 70.0, 22.0, { rx: 6.4, gradient: makeTone(colors.primary, 0.16, 0.22), stroke: ink, strokeWidth: SW }),
      circle(31.8, 12.2, 5.4, { fill: colors.secondary, stroke: ink, strokeWidth: 1.5 }),
      circle(31.8, 12.2, 2.0, { fill: colors.primary, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      strokePath('M -35.0 -1.0 C -41.5 1.8, -42.5 5.4, -36.5 7.4 C -42.0 9.6, -42.5 13.8, -36.5 15.8 C -41.5 17.8, -40.5 21.6, -34.0 21.0', ink, 3.4, { lineCap: 'round' }),
      strokePath('M -35.0 -1.0 C -41.5 1.8, -42.5 5.4, -36.5 7.4 C -42.0 9.6, -42.5 13.8, -36.5 15.8 C -41.5 17.8, -40.5 21.6, -34.0 21.0', colors.primary, 1.5, { lineCap: 'round', skipInSilhouette: true }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      line(-11.4, -0.6, -9.6, 8.2, ink, 3.6),
      line(-11.4, -0.6, -9.6, 8.2, colors.accent, 1.7),
      line(11.4, -0.6, 9.6, 8.2, ink, 3.6),
      line(11.4, -0.6, 9.6, 8.2, colors.accent, 1.7),
    ]),
  }),
  /* 12. ORBITING MIND-READER CARDS (5-5 All the Brains) -------------------- */
  defineCosmetic({
    id: 'orbiting_mind_cards', name: 'Orbiting Mind-Reader Cards', slot: 'cape', category: 'NShapes Game', icon: 'lorc/poker-hand',
    tagline: 'Three glowing NShapes playing cards hovering smoothly behind you.', physics: 'floating', previewEmotion: 'victory_proud',
    swatches: [
      swatch('tri_mind_cards', 'Tri-Pattern Deck', NSHAPES_ORANGE, NSHAPES_BLUE, NSHAPES_PINK),
      swatch('gold_foil_deck', 'Golden Master', '#E29A3A', '#5594CC', '#B8548A'),
      swatch('pastel_psychic', 'Psychic Pastel', '#E88B54', '#67AED9', '#CE6F9E'),
    ],
    renderBack: capeLayer((colors, ink) => [
      ellipse(0, 9.0, 41.0, 15.0, { fill: 'none', stroke: '#EBC654', strokeWidth: 1.8, dashArray: '3.2 2.4', opacity: 0.85, skipInSilhouette: true }),
      group([
        rect(-7.6, -10.4, 15.2, 20.8, { rx: 2.6, gradient: makeTone('#FFFBF2', 0.04, 0.12), stroke: ink, strokeWidth: 2.1 }),
        circle(0, 0, 4.0, { fill: colors.primary, stroke: ink, strokeWidth: 1.2 }),
      ], 'translate(-34.5 6.0) rotate(-14)'),
      group([
        rect(-7.6, -10.4, 15.2, 20.8, { rx: 2.6, gradient: makeTone('#FFFBF2', 0.04, 0.12), stroke: ink, strokeWidth: 2.1 }),
        triShapeBolt(0, 0, 4.4, colors.accent, ink, 1.1),
      ], 'translate(34.5 6.0) rotate(14)'),
      group([
        rect(-6.8, -8.8, 13.6, 17.6, { rx: 2.4, gradient: makeTone('#FFFBF2', 0.04, 0.12), stroke: ink, strokeWidth: 2.0 }),
        triShapeTriangle(0, 0.4, 3.6, colors.secondary, ink, 1.1),
      ], 'translate(-25.0 21.0) rotate(-8)'),
      sparkle(-41.5, -5.2, 2.4, { fill: '#F5DA68', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
      sparkle(41.5, -5.2, 2.4, { fill: '#F5DA68', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
    ]),
  }),
  /* 13. NEBULA VORTEX CLOAK (5-5 Nebula Tri-Hydra) ------------------------- */
  defineCosmetic({
    id: 'galaxy_portal_cape', name: 'Nebula Vortex Cloak', slot: 'cape', category: 'Alien Tech', icon: 'lorc/vortex',
    tagline: 'Swirling starry spiral-galaxy mantle shimmering with stardust.', physics: 'floating', previewEmotion: 'victory_proud',
    swatches: [
      swatch('tri_hydra_vortex', 'Nebula Vortex', '#4B2F7D', '#9D6CD4', '#F5DE78'),
      swatch('supernova_rose', 'Supernova Rose', '#6E2D5A', '#DF7AA8', '#FAF0B8'),
      swatch('celestial_teal', 'Andromeda Teal', '#2D4E6E', '#67C4C8', '#F5DE78'),
    ],
    renderBack: capeLayer((colors, ink) => [
      path('M -18.0 -2.4 C -30.0 0.6, -42.5 9.8, -44.0 23.0 C -40.0 29.0, -29.0 30.6, -18.0 28.4 C -6.5 26.4, 6.5 26.4, 18.0 28.4 C 29.0 30.6, 40.0 29.0, 44.0 23.0 C 42.5 9.8, 30.0 0.6, 18.0 -2.4 Q 0 1.4 -18.0 -2.4 Z', { gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: SW }),
      strokePath('M -22.0 4.0 C -31.0 6.8, -38.4 13.6, -39.6 22.4 M -26.0 13.6 C -31.4 16.4, -34.2 21.0, -32.2 25.4', colors.secondary, 2.8, { lineCap: 'round', opacity: 0.88, skipInSilhouette: true }),
      strokePath('M 22.0 4.0 C 31.0 6.8, 38.4 13.6, 39.6 22.4 M 26.0 13.6 C 31.4 16.4, 34.2 21.0, 32.2 25.4', colors.secondary, 2.8, { lineCap: 'round', opacity: 0.88, skipInSilhouette: true }),
      star(-34.2, 14.8, 3.1, 1.35, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
      star(34.2, 14.8, 3.1, 1.35, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
      sparkle(-27.2, 23.2, 2.1, { fill: HIGHLIGHT, skipInSilhouette: true }),
      sparkle(27.2, 23.2, 2.1, { fill: HIGHLIGHT, skipInSilhouette: true }),
    ]),
    renderFront: neckLayer((colors, ink) => [
      path('M -15.2 -1.4 Q 0 3.0 15.2 -1.4 L 14.4 1.4 Q 0 5.0 -14.4 1.4 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: 1.7 }),
      star(0, 2.4, 3.0, 1.35, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: 1.0 }),
    ]),
  }),
  /* 14. CHRONO ASTROLABE RINGS (5-5 Chrono-Architect Zero) ----------------- */
  defineCosmetic({
    id: 'astrolabe_time_rings', name: 'Chrono Astrolabe Rings', slot: 'cape', category: 'Alien Tech', icon: 'lorc/clockwork',
    tagline: 'Concentric brass celestial clockwork rings orbiting behind you.', physics: 'floating', previewEmotion: 'focused',
    swatches: [
      swatch('chrono_gold', 'Astrolabe Brass', '#D49A34', '#FAF0B8', '#63B4DF'),
      swatch('silver_orrery', 'Silver Orrery', '#BEC6D0', '#FFFFFF', '#C684DE'),
      swatch('copper_epoch', 'Epoch Copper', '#C46C46', '#F8DF9C', '#6BC4BA'),
    ],
    renderBack: capeLayer((colors, ink) => [
      group([
        ellipse(0, 0, 43.0, 17.5, { fill: 'none', stroke: ink, strokeWidth: 5.4 }),
        ellipse(0, 0, 43.0, 17.5, { fill: 'none', stroke: colors.primary, strokeWidth: 3.0 }),
        ellipse(0, 0, 43.0, 17.5, { fill: 'none', stroke: colors.secondary, strokeWidth: 1.0, dashArray: '1.6 4.4', skipInSilhouette: true }),
      ], 'translate(0 9) rotate(-18)'),
      group([
        ellipse(0, 0, 43.0, 17.5, { fill: 'none', stroke: ink, strokeWidth: 5.4 }),
        ellipse(0, 0, 43.0, 17.5, { fill: 'none', stroke: colors.primary, strokeWidth: 3.0 }),
        ellipse(0, 0, 43.0, 17.5, { fill: 'none', stroke: colors.secondary, strokeWidth: 1.0, dashArray: '1.6 4.4', skipInSilhouette: true }),
      ], 'translate(0 9) rotate(18)'),
      circle(-41.2, 1.2, 3.2, { radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.4 }),
      circle(41.2, 1.2, 3.2, { radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.4 }),
      star(-38.6, 20.4, 3.2, 1.4, { tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
      star(38.6, 20.4, 3.2, 1.4, { tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
    ]),
  }),
];
