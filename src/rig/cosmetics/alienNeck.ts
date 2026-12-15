import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, INK, TRIOEVO_BLUE, TRIOEVO_ORANGE, TRIOEVO_PINK, SW, SW_FINE, SW_INNER, castShadow,
  circle, darken, defineCosmetic, ellipse, lighten, line, makePlushOrb, makeTone, neckGroup,
  neckLayer, path, poly, rect, rim, sparkle, star, strokePath, swatch, triShapeBolt,
  triShapeTriangle,
} from '../shapeDsl';

export const ALIEN_NECKWEAR: readonly CosmeticItemDef[] = [
  /* 1. ECHO-RIPPLE COLLAR (1-5F Pounce-Bloop) ------------------------------ */
  defineCosmetic({
    id: 'echo_ripple_collar', name: 'Echo-Ripple Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/echo-ripples',
    tagline: 'Concentric glowing teal sonic-ring collar pulsing with echoes.', physics: 'bouncy', previewEmotion: 'focused',
    swatches: [
      swatch('echo_teal', 'Echo Turquoise', '#359E94', '#A5E6DC', '#E2AC44'),
      swatch('sonic_indigo', 'Sonic Indigo', '#56649E', '#C5CFF2', '#EBC254'),
      swatch('pulse_coral', 'Pulse Coral', '#C96356', '#F7D2C8', '#EBC254'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -15.8 1.6 C -9.2 8.2, 9.2 8.2, 15.8 1.6 C 9.2 6.6, -9.2 6.6, -15.8 1.6 Z', 0.2),
      path('M -16.8 -2.2 C -10.0 2.6, 10.0 2.6, 16.8 -2.2 L 16.0 1.8 C 9.2 6.8, -9.2 6.8, -16.0 1.8 Z', { gradient: makeTone(colors.primary, 0.18, 0.2), stroke: ink, strokeWidth: 2.1 }),
      strokePath('M -11.4 3.4 Q 0 9.6 11.4 3.4', colors.secondary, 2.1, { lineCap: 'round' }),
      strokePath('M -7.6 6.8 Q 0 11.6 7.6 6.8', colors.secondary, 1.5, { opacity: 0.85, lineCap: 'round', skipInSilhouette: true }),
      circle(0, 4.8, 4.0, { gradient: makeTone(colors.accent, 0.24, 0.2), stroke: ink, strokeWidth: 1.8 }),
      circle(0, 4.8, 2.4, { fill: colors.secondary, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      circle(0, 4.8, 1.1, { fill: colors.primary, skipInSilhouette: true }),
    ]),
  }),
  /* 2. MARKER TARGET COLLAR (2-3 Snare-Spinner) ---------------------------- */
  defineCosmetic({
    id: 'magnet_mark_collar', name: 'Marker Target Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/archery-target',
    tagline: 'Crimson horseshoe marker pendant pulling metallic shapes.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('crimson_magnet', 'Crimson Marker', '#C4453B', '#D6DDE4', '#3F4652'),
      swatch('cobalt_pole', 'Cobalt Pole', '#3D7CB8', '#E2E7EC', '#423934'),
      swatch('honey_lodestone', 'Gold Lodestone', '#D99B38', '#EAECEF', '#4F3E34'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -16.0 0.2 C -9.6 6.2, 9.6 6.2, 16.0 0.2 C 9.4 4.8, -9.4 4.8, -16.0 0.2 Z', 0.18),
      path('M -16.6 -2.6 C -9.8 2.4, 9.8 2.4, 16.6 -2.6 L 16.8 -0.2 C 9.8 4.8, -9.8 4.8, -16.8 -0.2 Z', { gradient: makeTone(colors.accent, 0.14, 0.22), stroke: ink, strokeWidth: 2.1 }),
      path('M -4.2 3.0 L -4.2 7.2 C -4.2 10.6, 4.2 10.6, 4.2 7.2 L 4.2 3.0 L 1.8 3.0 L 1.8 7.0 C 1.8 8.4, -1.8 8.4, -1.8 7.0 L -1.8 3.0 Z', { gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: 1.85 }),
      rect(-4.4, 2.2, 2.8, 2.2, { rx: 0.5, fill: colors.secondary, stroke: ink, strokeWidth: 1.1 }),
      rect(1.6, 2.2, 2.8, 2.2, { rx: 0.5, fill: colors.secondary, stroke: ink, strokeWidth: 1.1 }),
      strokePath('M -7.4 5.2 Q -6.2 4.2 -5.4 5.2 M 5.4 5.2 Q 6.2 4.2 7.4 5.2', colors.secondary, 1.2, { skipInSilhouette: true }),
      circle(-8.8, 6.4, 1.25, { fill: TRIOEVO_ORANGE, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
      triShapeTriangle(8.8, 6.4, 1.4, TRIOEVO_BLUE, ink, 0.85),
    ]),
  }),
  /* 3. LINKED-RINGS SASH (2-5C Napper-Tug) --------------------------------- */
  defineCosmetic({
    id: 'link_ring_sash', name: 'Linked-Rings Sash', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/linked-rings',
    tagline: 'Interlocking pewter & coral chain-link scarf pulsing with energy.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('pewter_coral', 'Pewter & Coral', '#7D8B99', '#DF7484', '#E9EEF2'),
      swatch('brass_sky', 'Brass & Sky', '#C99B44', '#5FA6C8', '#FAF0D2'),
      swatch('slate_mint', 'Slate & Mint', '#566474', '#67B8A8', '#E0F5F0'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -15.6 1.8 C -8.6 7.8, 8.6 7.8, 15.6 1.8 C 8.4 6.2, -8.4 6.2, -15.6 1.8 Z', 0.18),
      ellipse(-12.6, 0.4, 4.0, 2.3, { transform: 'rotate(24 -12.6 0.4)', fill: 'none', stroke: ink, strokeWidth: 4.4 }),
      ellipse(-12.6, 0.4, 4.0, 2.3, { transform: 'rotate(24 -12.6 0.4)', fill: 'none', stroke: colors.primary, strokeWidth: 2.2 }),
      ellipse(12.6, 0.4, 4.0, 2.3, { transform: 'rotate(-24 12.6 0.4)', fill: 'none', stroke: ink, strokeWidth: 4.4 }),
      ellipse(12.6, 0.4, 4.0, 2.3, { transform: 'rotate(-24 12.6 0.4)', fill: 'none', stroke: colors.primary, strokeWidth: 2.2 }),
      ellipse(-6.4, 3.2, 4.2, 2.4, { transform: 'rotate(12 -6.4 3.2)', fill: 'none', stroke: ink, strokeWidth: 4.4 }),
      ellipse(-6.4, 3.2, 4.2, 2.4, { transform: 'rotate(12 -6.4 3.2)', fill: 'none', stroke: colors.secondary, strokeWidth: 2.3 }),
      ellipse(6.4, 3.2, 4.2, 2.4, { transform: 'rotate(-12 6.4 3.2)', fill: 'none', stroke: ink, strokeWidth: 4.4 }),
      ellipse(6.4, 3.2, 4.2, 2.4, { transform: 'rotate(-12 6.4 3.2)', fill: 'none', stroke: colors.secondary, strokeWidth: 2.3 }),
      ellipse(0, 5.4, 3.2, 4.4, { fill: 'none', stroke: ink, strokeWidth: 4.6 }),
      ellipse(0, 5.4, 3.2, 4.4, { fill: 'none', stroke: colors.primary, strokeWidth: 2.4 }),
      circle(0, 5.4, 1.7, { radialGradient: makePlushOrb(colors.secondary, 0.36, 0.16), stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      rim('M -2.2 2.8 Q 0 1.8 2.2 2.8', { strokeWidth: 1.15, opacity: 0.72 }),
    ]),
  }),
  /* 4. LUCKY CLOVER TIE (2-8 Feint-Pip) ---------------------------------- */
  defineCosmetic({
    id: 'clover_feather_badge', name: 'Lucky Clover Tie', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/clover',
    tagline: 'Glowing emerald four-leaf clover emblem clasped on a cream ribbon.', physics: 'flowing', previewEmotion: 'phew_relief',
    swatches: [
      swatch('clover_emerald', 'Clover Emerald', '#3E9B76', '#F8EFE0', '#276B50'),
      swatch('lucky_gold', 'Lucky Gold', '#E2B246', '#FBF4E4', '#A87822'),
      swatch('blossom_charm', 'Blossom Charm', '#D47B8E', '#FAF2EE', '#9E4C60'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -14.8 1.6 Q 0 7.0 14.8 1.6 Q 0 5.0 -14.8 1.6 Z', 0.17),
      path('M -15.6 -1.8 C -8.4 2.2, 8.4 2.2, 15.6 -1.8 L 14.8 1.4 C 7.8 5.2, -7.8 5.2, -14.8 1.4 Z', { gradient: makeTone(colors.secondary, 0.1, 0.16), stroke: ink, strokeWidth: 1.9 }),
      poly('-1.8,4.0 -6.4,11.6 -2.4,12.4 0.0,6.2', { gradient: makeTone(colors.secondary, 0.08, 0.18), stroke: ink, strokeWidth: 1.65 }),
      poly('1.8,4.0 6.4,11.6 2.4,12.4 0.0,6.2', { gradient: makeTone(colors.secondary, 0.08, 0.18), stroke: ink, strokeWidth: 1.65 }),
      ellipse(-2.6, 2.2, 2.8, 2.2, { transform: 'rotate(-36 -2.6 2.2)', gradient: makeTone(colors.primary, 0.26, 0.2), stroke: ink, strokeWidth: 1.5 }),
      ellipse(2.6, 2.2, 2.8, 2.2, { transform: 'rotate(36 2.6 2.2)', gradient: makeTone(colors.primary, 0.26, 0.2), stroke: ink, strokeWidth: 1.5 }),
      ellipse(-2.6, 6.2, 2.8, 2.2, { transform: 'rotate(36 -2.6 6.2)', gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: 1.5 }),
      ellipse(2.6, 6.2, 2.8, 2.2, { transform: 'rotate(-36 2.6 6.2)', gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: 1.5 }),
      circle(0, 4.2, 1.85, { radialGradient: makePlushOrb(colors.primary, 0.44, 0.18), stroke: ink, strokeWidth: 1.1 }),
      sparkle(4.8, 1.0, 1.6, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
    ]),
  }),
  /* 5. MIXTAPE MEDALLION CHAIN (3-2 Jammer-Zix) ---------------------------- */
  defineCosmetic({
    id: 'cassette_tape_chain', name: 'Mixtape Medallion Chain', slot: 'neck', category: 'Earth Salvage', icon: 'delapouite/sound-on',
    tagline: 'Chunky gold chain sporting a retro Earth mixtape cassette.', physics: 'bouncy', previewEmotion: 'cool_shades',
    swatches: [
      swatch('retro_gold_tape', 'Gold Mixtape', '#E5B242', '#FAF0D6', '#3282BF'),
      swatch('coral_boom', 'Sunset Tape', '#DF9B48', '#FBF1E4', '#D6634B'),
      swatch('silver_jam', 'Chrome Chain', '#C5CDD6', '#FAF2E2', '#9E4B7C'),
    ],
    renderFront: neckLayer((colors, ink) => [
      strokePath('M -14.8 -1.8 C -11.8 4.4, -5.8 6.8, 0 6.8 C 5.8 6.8, 11.8 4.4, 14.8 -1.8', ink, 4.4, { dashArray: '3.2 1.8' }),
      strokePath('M -14.8 -1.8 C -11.8 4.4, -5.8 6.8, 0 6.8 C 5.8 6.8, 11.8 4.4, 14.8 -1.8', colors.primary, 2.3, { dashArray: '3.2 1.8' }),
      castShadow('M -7.6 12.0 L 7.6 12.0 L 7.0 13.4 L -7.0 13.4 Z', 0.2),
      rect(-7.6, 3.4, 15.2, 9.2, { rx: 1.8, gradient: makeTone('#DF7B42', 0.16, 0.2), stroke: ink, strokeWidth: 1.9 }),
      rect(-6.1, 4.6, 12.2, 4.6, { rx: 0.8, fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
      rect(-6.1, 4.6, 12.2, 1.5, { fill: colors.accent, skipInSilhouette: true }),
      rect(-4.2, 6.5, 8.4, 2.2, { rx: 0.7, fill: '#3B3432', skipInSilhouette: true }),
      circle(-2.4, 7.6, 0.9, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(2.4, 7.6, 0.9, { fill: HIGHLIGHT, skipInSilhouette: true }),
      poly('-4.2,12.4 -3.2,10.2 3.2,10.2 4.2,12.4', { fill: darken('#DF7B42', 0.26), stroke: ink, strokeWidth: 0.95, skipInSilhouette: true }),
    ]),
  }),
  /* 6. SHADING SURGE SCARF (3-3 Matriarch Vox-Ant) ------------------------- */
  defineCosmetic({
    id: 'shading_stripe_scarf', name: 'Shading Surge Scarf', slot: 'neck', category: 'TrioEvo Game', icon: 'delapouite/palette',
    tagline: 'Three-panel knit scarf displaying Solid, Striped & Open patterns.', physics: 'flowing', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('tri_shading', 'Tri-Pattern', TRIOEVO_ORANGE, TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('pastel_surge', 'Pastel Surge', '#E2874C', '#5FA2CC', '#C66A94'),
      swatch('vintage_knit', 'Storybook Knit', '#C45946', '#557A9E', '#7D5486'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -17.6 1.8 C -10.4 7.8, 10.4 7.8, 17.6 1.8 C 10.4 6.2, -10.4 6.2, -17.6 1.8 Z', 0.2),
      path('M -18.0 -2.4 C -10.8 2.6, 10.8 2.6, 18.0 -2.4 L 18.4 1.8 C 11.2 6.8, -11.2 6.8, -18.4 1.8 Z', { fill: '#F8F1E3', stroke: ink, strokeWidth: SW }),
      path('M -17.4 -1.6 C -13.6 0.6, -9.8 1.6, -6.0 2.0 L -6.0 5.4 C -10.2 5.0, -14.2 3.8, -17.8 1.4 Z', { gradient: makeTone(colors.primary, 0.14, 0.18), stroke: ink, strokeWidth: SW_FINE }),
      path('M -6.0 2.0 Q 0 2.6 6.0 2.0 L 6.0 5.4 Q 0 6.0 -6.0 5.4 Z', { fill: lighten(colors.secondary, 0.62), stroke: ink, strokeWidth: SW_FINE }),
      strokePath('M -3.8 2.2 L -3.8 5.5 M -1.2 2.4 L -1.2 5.7 M 1.4 2.4 L 1.4 5.7 M 3.8 2.2 L 3.8 5.5', colors.secondary, 1.55, { skipInSilhouette: true }),
      path('M 6.0 2.0 C 9.8 1.6, 13.6 0.6, 17.4 -1.6 L 17.8 1.4 C 14.2 3.8, 10.2 5.0, 6.0 5.4 Z', { fill: '#FFFBF2', stroke: ink, strokeWidth: SW_FINE }),
      strokePath('M 8.6 3.6 L 11.4 2.0 L 14.2 3.0 L 11.4 4.6 Z', colors.accent, 1.5, { skipInSilhouette: true }),
      path('M 6.2 2.4 L 12.8 0.8 L 14.2 10.4 L 7.4 11.8 Z', { gradient: makeTone(colors.accent, 0.18, 0.2), stroke: ink, strokeWidth: 2.0 }),
      line(7.0, 6.4, 13.4, 5.0, colors.primary, 1.8, { skipInSilhouette: true }),
      line(7.4, 9.0, 13.8, 7.6, colors.secondary, 1.8, { skipInSilhouette: true }),
      strokePath('M 8.2 11.6 L 8.6 13.8 M 10.8 11.1 L 11.2 13.4 M 13.4 10.5 L 13.8 12.8', ink, 1.5),
    ]),
  }),
  /* 7. TICKING BOMB-BEAD COLLAR (3-3E Detonator Swarm-Pods) ---------------- */
  defineCosmetic({
    id: 'plasma_bomb_collar', name: 'Ticking Bomb-Bead Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/time-bomb',
    tagline: 'Playful necklace of cartoon time-bomb charms sizzling with sparks.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('iron_fuse', 'Iron Sparkler', '#3E4754', '#DF6E32', '#F5D658'),
      swatch('berry_pop', 'Berry Poppers', '#5A3F5C', '#DF6C88', '#F8DF8A'),
      swatch('teal_plasma', 'Plasma Bead', '#36545C', '#5AC4BA', '#F5E49E'),
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const makeBombBead = (cx: number, cy: number, r: number) => [
        { kind: 'circle' as const, cx, cy, r, radialGradient: makePlushOrb(colors.primary, 0.34, 0.26), stroke: ink, strokeWidth: 1.75 },
        { kind: 'rect' as const, x: cx - 1.1, y: cy - r - 1.3, width: 2.2, height: 1.6, rx: 0.4, fill: lighten(colors.primary, 0.22), stroke: ink, strokeWidth: 1.0 },
        { kind: 'sparkle' as const, cx: cx + 1.4, cy: cy - r - 2.2, r: 1.85, fill: colors.accent, stroke: colors.secondary, strokeWidth: 0.9, skipInSilhouette: true },
      ];
      return neckGroup(sockets, [
        strokePath('M -16.4 -2.2 C -9.6 3.0, 9.6 3.0, 16.4 -2.2', ink, 3.6),
        strokePath('M -16.4 -2.2 C -9.6 3.0, 9.6 3.0, 16.4 -2.2', colors.primary, 1.7),
        ...makeBombBead(-8.4, 3.6, 3.1),
        ...makeBombBead(8.4, 3.6, 3.1),
        ...makeBombBead(0, 5.6, 3.8),
      ]);
    },
  }),
  /* 8. TWIN-SEED BANDANA (3-4 Hustle-Giggle) ------------------------------- */
  defineCosmetic({
    id: 'twin_badge_bandana', name: 'Twin-Seed Bandana', slot: 'neck', category: 'TrioEvo Game', icon: 'delapouite/gemini',
    tagline: 'Split orange-and-blue kerchief celebrating double Twin Seed pops.', physics: 'flowing', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('twin_orange_blue', 'Twin Seed Classic', TRIOEVO_ORANGE, TRIOEVO_BLUE, '#FFF6E6'),
      swatch('twin_berry_gold', 'Berry & Gold', TRIOEVO_PINK, '#DF9B38', '#FFF6E6'),
      swatch('twin_sage_coral', 'Sage & Coral', '#569478', '#D46652', '#FFF6E6'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -15.4 -0.4 C -10.8 4.8, -5.2 8.2, 0 10.8 C 5.2 8.2, 10.8 4.8, 15.4 -0.4 C 10.6 3.6, 5.0 6.8, 0 9.4 C -5.0 6.8, -10.6 3.6, -15.4 -0.4 Z', 0.19),
      path('M -16.4 -2.2 C -9.8 0.8, -4.4 1.2, 0 1.2 L 0 9.6 C -6.8 6.8, -13.4 3.0, -16.4 -2.2 Z', { gradient: makeTone(colors.primary, 0.16, 0.2), stroke: ink, strokeWidth: SW }),
      path('M 0 1.2 C 4.4 1.2, 9.8 0.8, 16.4 -2.2 C 13.4 3.0, 6.8 6.8, 0 9.6 Z', { gradient: makeTone(colors.secondary, 0.16, 0.2), stroke: ink, strokeWidth: SW }),
      line(0, 1.2, 0, 9.4, ink, SW_INNER),
      circle(-4.6, 4.0, 1.7, { fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      circle(4.6, 4.0, 1.7, { fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      line(-2.4, 4.0, 2.4, 4.0, colors.accent, 1.15, { dashArray: '1.2 1.2', skipInSilhouette: true }),
    ]),
  }),
  /* 9. CRYO-COOLER FIN COLLAR (4-8 Cryo-Cortex) ---------------------------- */
  defineCosmetic({
    id: 'cryo_dome_collar', name: 'Cryo-Cooler Fin Collar', slot: 'neck', category: 'Alien Tech', icon: 'lorc/snowflake-1',
    tagline: 'Frosted ice-blue radiator ruff keeping overclocked brains chill.', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('cryo_frost', 'Cryo Frost', '#72BFE0', '#E2F5FC', '#3978A8'),
      swatch('glacier_mint', 'Glacier Mint', '#6EC8BA', '#E0FAF5', '#387D75'),
      swatch('polar_lavender', 'Polar Mist', '#9C96D8', '#ECEAF9', '#5D5696'),
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const finAngles = [-54, -27, 0, 27, 54];
      const fins = finAngles.map((deg) => ({ kind: 'group' as const, transform: `translate(0 1.4) rotate(${deg})`, children: [
        { kind: 'polygon' as const, points: '-3.0,0 3.0,0 2.0,8.2 0,10.2 -2.0,8.2', gradient: makeTone(colors.primary, 0.24, 0.18), stroke: ink, strokeWidth: 1.75 },
        { kind: 'line' as const, x1: 0, y1: 2.0, x2: 0, y2: 7.4, stroke: colors.secondary, strokeWidth: 1.2, skipInSilhouette: true },
      ] }));
      return neckGroup(sockets, [
        ...fins,
        path('M -15.6 -1.8 C -9.0 2.4, 9.0 2.4, 15.6 -1.8 L 15.0 1.2 C 8.4 5.2, -8.4 5.2, -15.0 1.2 Z', { gradient: makeTone(colors.accent, 0.18, 0.22), stroke: ink, strokeWidth: 2.0 }),
        circle(0, 2.4, 1.8, { radialGradient: makePlushOrb(colors.secondary, 0.4, 0.14), stroke: ink, strokeWidth: 1.0 }),
      ]);
    },
  }),
  /* 10. SPARK-FUSE BANDOLIER SCARF (4-9 Oracle Cyclo-Vox) ------------------ */
  defineCosmetic({
    id: 'long_fuse_sash', name: 'Spark-Fuse Bandolier Scarf', slot: 'neck', category: 'TrioEvo Game', icon: 'delapouite/time-dynamite',
    tagline: 'Striped red-tipped countdown fuse wrap crackling with timing power.', physics: 'flowing', previewEmotion: 'fired_up',
    swatches: [
      swatch('classic_fuse', 'Countdown Red', '#C4473E', '#F5E9D0', '#F5CE52'),
      swatch('tangerine_fuse', 'Tangerine Fuse', '#DF7432', '#FBF2E2', '#FFE06B'),
      swatch('midnight_spark', 'Starlight Fuse', '#566494', '#EFEAE0', '#EBC654'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -16.6 1.4 C -9.6 7.4, 9.6 7.4, 16.6 1.4 C 9.4 5.8, -9.4 5.8, -16.6 1.4 Z', 0.19),
      path('M -17.2 -2.0 C -10.2 3.2, 10.2 3.2, 17.2 -2.0 L 17.4 1.6 C 10.4 6.8, -10.4 6.8, -17.4 1.6 Z', { gradient: makeTone(colors.secondary, 0.1, 0.18), stroke: ink, strokeWidth: 2.1 }),
      strokePath('M -13.0 -0.2 L -10.2 3.6 M -6.4 1.4 L -3.6 5.2 M 0.4 1.8 L 3.2 5.4 M 7.2 1.2 L 10.0 4.6 M 13.4 -0.4 L 15.6 2.6', colors.primary, 2.3, { skipInSilhouette: true }),
      strokePath('M -9.2 3.6 C -11.4 7.6, -7.8 11.4, -4.4 10.4', ink, 4.8, { lineCap: 'round' }),
      strokePath('M -9.2 3.6 C -11.4 7.6, -7.8 11.4, -4.4 10.4', colors.secondary, 2.5, { lineCap: 'round' }),
      strokePath('M -9.8 5.8 L -8.0 8.2', colors.primary, 2.1, { skipInSilhouette: true }),
      star(-3.2, 10.2, 3.6, 1.5, { tips: 6, fill: colors.accent, stroke: ink, strokeWidth: 1.15 }),
      circle(-3.2, 10.2, 1.35, { fill: colors.primary, skipInSilhouette: true }),
    ]),
  }),
  /* 11. COSMIC TENTACLE SCARF (5-1 Admiral Tentacortex) -------------------- */
  defineCosmetic({
    id: 'tentacle_scarf', name: 'Cosmic Tentacle Scarf', slot: 'neck', category: 'Alien Tech', icon: 'delapouite/kraken-tentacle',
    tagline: 'Playful spotted violet space-cephalopod wrap with curly tips.', physics: 'flowing', previewEmotion: 'silly_blep',
    swatches: [
      swatch('nebula_octo', 'Nebula Violet', '#7D58A8', '#E698B8', '#D8C8F2'),
      swatch('deep_teal_squid', 'Abyssal Teal', '#49868C', '#F0B69C', '#BEECE8'),
      swatch('coral_kraken', 'Coral Kraken', '#C4646A', '#F6DF9C', '#F6D4D6'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -16.8 1.6 C -9.8 7.8, 9.8 7.8, 16.8 1.6 C 9.4 6.2, -9.4 6.2, -16.8 1.6 Z', 0.2),
      path('M -17.6 -1.8 C -10.8 2.4, 10.8 2.4, 17.6 -1.8 C 19.0 1.4, 15.6 5.4, 9.6 5.8 C 3.4 6.8, -3.4 6.8, -9.6 5.8 C -15.6 5.4, -19.0 1.4, -17.6 -1.8 Z', { gradient: makeTone(colors.primary, 0.2, 0.22), stroke: ink, strokeWidth: SW }),
      strokePath('M -12.8 4.4 C -15.6 8.2, -14.2 12.2, -10.4 12.4 C -7.4 12.4, -6.2 9.8, -8.2 8.4 C -9.6 7.4, -11.0 9.0, -9.8 10.2', ink, 4.8, { lineCap: 'round' }),
      strokePath('M -12.8 4.4 C -15.6 8.2, -14.2 12.2, -10.4 12.4 C -7.4 12.4, -6.2 9.8, -8.2 8.4 C -9.6 7.4, -11.0 9.0, -9.8 10.2', colors.primary, 2.5, { lineCap: 'round' }),
      strokePath('M 12.8 4.4 C 15.6 8.2, 14.2 12.2, 10.4 12.4 C 7.4 12.4, 6.2 9.8, 8.2 8.4 C 9.6 7.4, 11.0 9.0, 9.8 10.2', ink, 4.8, { lineCap: 'round' }),
      strokePath('M 12.8 4.4 C 15.6 8.2, 14.2 12.2, 10.4 12.4 C 7.4 12.4, 6.2 9.8, 8.2 8.4 C 9.6 7.4, 11.0 9.0, 9.8 10.2', colors.primary, 2.5, { lineCap: 'round' }),
      circle(-8.6, 4.6, 1.5, { fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      circle(-3.0, 5.4, 1.5, { fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      circle(3.0, 5.4, 1.5, { fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      circle(8.6, 4.6, 1.5, { fill: colors.secondary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      circle(-5.4, 2.0, 1.0, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      circle(0.4, 2.4, 1.15, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      circle(5.8, 2.0, 1.0, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
    ]),
  }),
  /* 12. TRI-CORTEX PRISM COLLAR (5-5 Nebula Tri-Hydra) --------------------- */
  defineCosmetic({
    id: 'prism_collar_crest', name: 'Tri-Cortex Prism Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/gem-pendant',
    tagline: 'Triple-gem cosmic collar channeling Orange, Blue & Pink prisms.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('tri_cortex_gold', 'Tri-Cortex Gold', '#E6B242', TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('nebula_silver', 'Nebula Silver', '#C5CFD8', '#45A2DB', '#C6528C'),
      swatch('astral_indigo', 'Astral Indigo', '#635A9E', '#EBC654', '#DF6E38'),
    ],
    renderFront: neckLayer((colors, ink) => [
      castShadow('M -16.4 1.6 C -9.6 8.6, 9.6 8.6, 16.4 1.6 C 9.4 6.8, -9.4 6.8, -16.4 1.6 Z', 0.2),
      path('M -17.0 -2.0 C -10.2 2.4, 10.2 2.4, 17.0 -2.0 L 15.6 3.0 C 9.6 8.0, 4.2 10.0, 0 11.2 C -4.2 10.0, -9.6 8.0, -15.6 3.0 Z', { gradient: makeTone('#433D6E', 0.18, 0.22), stroke: ink, strokeWidth: SW }),
      strokePath('M -16.4 -1.4 C -9.8 2.8, 9.8 2.8, 16.4 -1.4', colors.primary, 2.2, { lineCap: 'round' }),
      strokePath('M -14.2 2.6 C -8.6 6.8, -3.6 8.8, 0 9.8 C 3.6 8.8, 8.6 6.8, 14.2 2.6', colors.primary, 1.55, { skipInSilhouette: true }),
      circle(-8.0, 4.0, 2.6, { radialGradient: makePlushOrb(TRIOEVO_ORANGE, 0.36, 0.18), stroke: colors.primary, strokeWidth: 1.2 }),
      triShapeTriangle(0, 5.8, 3.3, colors.secondary, ink, 1.15),
      triShapeBolt(8.0, 4.0, 2.8, colors.accent, ink, 1.05),
      sparkle(0, 5.4, 1.5, { fill: HIGHLIGHT, skipInSilhouette: true }),
    ]),
  }),
];
