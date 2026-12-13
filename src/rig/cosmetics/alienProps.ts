import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, NSHAPES_BLUE, NSHAPES_ORANGE, NSHAPES_PINK, circle, darken, defineCosmetic, ellipse,
  group, lighten, line, makePlushOrb, makeTone, path, poly, propLayer, radGrad, rect, rim, sparkle,
  star, strokePath, swatch, triShapeBolt, triShapeTriangle,
} from '../shapeDsl';

const SWP = 2.2;

export const ALIEN_PROPS: readonly CosmeticItemDef[] = [
  /* 1. WOODEN SPOON SCEPTER (1-1 Scout Bloop) ------------------------------ */
  defineCosmetic({
    id: 'wooden_spoon_scepter', name: 'Wooden Spoon Scepter', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/crystal-wand',
    tagline: 'Class-A Earth kitchen relic wielded like an ancient cosmic staff.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('beechwood_spoon', 'Warm Beechwood', '#C48B54', '#E2B482', '#8A5628'),
      swatch('cherry_ladle', 'Cherry Wood', '#9E543B', '#C97B60', '#6B3322'),
      swatch('bamboo_scepter', 'Bamboo Scepter', '#D8BA74', '#EFE0AE', '#9B7D3E'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -2.4, 5.8, ink, 5.2, { lineCap: 'round' }),
      line(0, 0, -2.4, 5.8, colors.primary, 2.8, { lineCap: 'round' }),
    ]),
    renderFront: propLayer((colors, ink) => [
      path('M -1.4 0.4 L 3.8 -13.0 L 6.6 -11.8 L 1.6 1.4 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: 2.0 }),
      ellipse(7.4, -17.6, 5.6, 7.4, { transform: 'rotate(22 7.4 -17.6)', gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: SWP }),
      ellipse(7.4, -17.6, 3.4, 4.9, { transform: 'rotate(22 7.4 -17.6)', fill: colors.secondary, stroke: colors.accent, strokeWidth: 1.15, skipInSilhouette: true }),
      rim('M 4.4 -19.8 C 5.2 -22.0, 7.2 -23.0, 9.0 -22.6', { strokeWidth: 1.4, opacity: 0.72 }),
      sparkle(13.8, -22.4, 2.0, { fill: '#F5DA68', stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
    ]),
  }),
  /* 2. CHROME KARAOKE MIC (1-7 Toot-Quill) --------------------------------- */
  defineCosmetic({
    id: 'karaoke_mic_prop', name: 'Chrome Karaoke Mic', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/shouting',
    tagline: 'Stolen Earth bowling-alley microphone for cosmic Rally boasts.', physics: 'bouncy', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('bowling_chrome', 'Bowling Chrome', '#9AA6B4', '#E2E8EE', '#3E4652'),
      swatch('popstar_gold', 'Popstar Gold', '#E2B448', '#FAF0C4', '#5A3F5C'),
      swatch('rose_karaoke', 'Rose Encore', '#D88AA2', '#FBE6EE', '#493D4C'),
    ],
    renderBack: propLayer((colors, ink) => [
      strokePath('M -0.6 1.8 C -3.6 5.0, 0.8 7.0, -3.2 8.2', ink, 2.6, { lineCap: 'round' }),
    ]),
    renderFront: propLayer((colors, ink) => [
      path('M -2.2 1.6 L 2.4 -12.6 L 7.6 -10.8 L 1.8 2.4 Z', { gradient: makeTone(colors.accent, 0.22, 0.24), stroke: ink, strokeWidth: 2.0 }),
      rect(1.6, -6.4, 2.4, 3.4, { rx: 0.8, transform: 'rotate(18 2.8 -4.7)', fill: '#D45448', stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      circle(7.0, -16.4, 6.4, { radialGradient: makePlushOrb(colors.primary, 0.36, 0.24), stroke: ink, strokeWidth: SWP }),
      strokePath('M 2.6 -18.8 L 10.6 -12.4 M 4.8 -21.4 L 12.2 -15.4 M 2.4 -14.8 L 10.2 -20.8', darken(colors.primary, 0.36), 1.0, { opacity: 0.72, skipInSilhouette: true }),
      strokePath('M 1.0 -18.2 Q 7.0 -14.6 13.0 -14.8', ink, 3.2, { lineCap: 'round' }),
      strokePath('M 1.0 -18.2 Q 7.0 -14.6 13.0 -14.8', colors.secondary, 1.6, { lineCap: 'round', skipInSilhouette: true }),
      strokePath('M 14.4 -19.8 Q 16.0 -18.0 14.4 -16.2', '#EBC654', 1.4, { lineCap: 'round', skipInSilhouette: true }),
    ]),
  }),
  /* 3. RETRO ZAP-BUBBLE RAYGUN (1-10 Commander Clank-Dome) ----------------- */
  defineCosmetic({
    id: 'plasma_ray_wand', name: 'Retro Zap-Bubble Raygun', slot: 'prop', category: 'Alien Tech', icon: 'lorc/laser-blast',
    tagline: '1950s sci-fi teal-and-coral blaster firing pastel star-bubbles.', physics: 'bouncy', previewEmotion: 'attack_fierce',
    swatches: [
      swatch('atomic_teal', 'Atomic Teal', '#45A89E', '#DF7282', '#F5DA68'),
      swatch('raygun_crimson', 'Mars Crimson', '#C44D46', '#CFD6DE', '#78D4DF'),
      swatch('cosmic_gold', 'Galactic Brass', '#DCA442', '#635A9E', '#8BD8DC'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        path('M -3.4 0.6 L -5.6 8.2 C -6.0 9.6, -2.0 10.4, -1.2 8.4 L 1.2 1.2 Z', { gradient: makeTone(colors.secondary, 0.2, 0.22), stroke: ink, strokeWidth: 2.0 }),
        path('M -7.6 -4.0 C -7.6 -8.4, 2.0 -9.6, 12.6 -5.2 L 12.6 -2.4 C 2.0 1.4, -7.6 0.6, -7.6 -4.0 Z', { gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: SWP }),
        poly('-5.2,-7.6 -7.8,-11.4 -0.4,-8.4', { gradient: makeTone(colors.secondary, 0.22, 0.2), stroke: ink, strokeWidth: 1.6 }),
        line(5.2, -7.2, 5.2, -0.8, colors.accent, 2.0),
        line(8.8, -6.2, 8.8, -1.6, colors.accent, 1.9),
        circle(13.4, -3.8, 2.3, { radialGradient: makePlushOrb(colors.accent, 0.42, 0.16), stroke: ink, strokeWidth: 1.4 }),
        circle(18.4, -6.2, 2.2, { fill: '#D0F5F2', opacity: 0.78, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
        sparkle(18.4, -6.2, 1.3, { fill: colors.accent, skipInSilhouette: true }),
        rim('M -4.6 -5.8 Q 0 -7.0 4.0 -6.2', { strokeWidth: 1.4, opacity: 0.68 }),
      ], 'translate(2 -6) rotate(-24)'),
    ]),
  }),
  /* 4. QUILTED OVEN-MITT SHIELD (2-2 Ember-Gloop) -------------------------- */
  defineCosmetic({
    id: 'oven_mitt_gauntlets', name: 'Quilted Oven-Mitt Shield', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/fire-shield',
    tagline: 'Puffy checkered kitchen mitt treasured as an anti-plasma shield.', physics: 'bouncy', previewEmotion: 'shield_block',
    swatches: [
      swatch('gingham_red', 'Kitchen Gingham', '#CF4E44', '#FAF0E2', '#E8B242'),
      swatch('country_blue', 'Country Blue', '#5680AD', '#FAF3E6', '#DF9B48'),
      swatch('herb_check', 'Sage Baker', '#63946E', '#FAF3E6', '#D46652'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        ellipse(7.6, 1.2, 2.2, 1.6, { fill: 'none', stroke: ink, strokeWidth: 2.6 }),
        ellipse(7.6, 1.2, 2.2, 1.6, { fill: 'none', stroke: colors.accent, strokeWidth: 1.3 }),
        path('M -6.8 2.2 L -7.4 -5.4 C -11.4 -6.0, -11.6 -11.2, -7.2 -11.4 L -6.6 -17.0 C -6.0 -22.6, 5.6 -22.8, 6.8 -16.8 L 7.6 2.2 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: SWP }),
        strokePath('M -4.4 -18.2 L 5.2 -8.6 M -5.6 -12.6 L 5.8 -1.2 M 4.4 -18.2 L -5.2 -8.6 M 5.8 -12.6 L -5.6 -1.2', colors.secondary, 1.4, { opacity: 0.85, skipInSilhouette: true }),
        rect(-7.4, -0.6, 15.2, 4.0, { rx: 1.8, gradient: makeTone(colors.secondary, 0.08, 0.16), stroke: ink, strokeWidth: 1.9 }),
        line(-5.4, 1.4, 5.8, 1.4, colors.accent, 1.3, { dashArray: '1.6 1.6', skipInSilhouette: true }),
        rim('M -4.2 -17.6 C -3.0 -19.8, 0.4 -20.4, 2.8 -19.6', { strokeWidth: 1.6, opacity: 0.65 }),
      ], 'translate(0 1.2)'),
    ]),
  }),
  /* 5. STAR-POD ABDUCTION LANTERN (2-7 Hoot-Beam) -------------------------- */
  defineCosmetic({
    id: 'void_lantern_prop', name: 'Star-Pod Abduction Lantern', slot: 'prop', category: 'Alien Tech', icon: 'lorc/lantern-flame',
    tagline: 'Miniature glowing tractor-jar lantern carrying a twinkling star.', physics: 'floating', previewEmotion: 'aha_hint',
    swatches: [
      swatch('tractor_lantern', 'Tractor Star', '#E6AE3C', '#8CE2EC', '#7D4E28'),
      swatch('nebula_lantern', 'Nebula Pod', '#CFA052', '#D4B0F2', '#5A446E'),
      swatch('firefly_jar', 'Meadow Firefly', '#DF9B42', '#C6F2B8', '#6B4E34'),
    ],
    renderFront: propLayer((colors, ink) => [
      strokePath('M 0 1.4 L 2.2 -19.4 C 2.6 -24.4, 9.6 -24.4, 9.6 -19.4', ink, 4.0, { lineCap: 'round' }),
      strokePath('M 0 1.4 L 2.2 -19.4 C 2.6 -24.4, 9.6 -24.4, 9.6 -19.4', colors.accent, 1.9, { lineCap: 'round' }),
      circle(9.6, -11.4, 9.6, { radialGradient: radGrad(0.5, 0.5, 0.5, [
        { offset: 0, color: colors.primary, opacity: 0.44 },
        { offset: 0.6, color: colors.secondary, opacity: 0.18 },
        { offset: 1, color: colors.secondary, opacity: 0 },
      ]), skipInSilhouette: true }),
      rect(4.4, -16.8, 10.4, 11.2, { rx: 4.6, gradient: makeTone(colors.secondary, 0.34, 0.14), opacity: 0.88, stroke: ink, strokeWidth: 2.0 }),
      ellipse(9.6, -16.8, 5.8, 2.2, { gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: 1.7 }),
      ellipse(9.6, -5.6, 5.4, 2.0, { gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: 1.7 }),
      star(9.6, -11.4, 3.4, 1.5, { tips: 5, fill: '#F8DF68', stroke: ink, strokeWidth: 1.0 }),
      rim('M 6.2 -14.2 L 6.2 -8.6', { strokeWidth: 1.4, opacity: 0.78 }),
    ]),
  }),
  /* 6. TOILET-PLUNGER WAND (2-10 Dr. Web-Plunger) -------------------------- */
  defineCosmetic({
    id: 'plunger_magic_wand', name: 'Toilet-Plunger Wand', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/crystal-wand',
    tagline: 'Red rubber plunger waved enthusiastically as an arcane scepter.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('classic_plunger', 'Classic Rubber', '#CF4254', '#C48B54', '#F5DA68'),
      swatch('royal_plunger', 'Royal Plum', '#8F4C8E', '#D9AE5A', '#8BE2E6'),
      swatch('mint_plunger', 'Mint Suction', '#4FA69A', '#C48B54', '#F5DA68'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -2.6, 5.8, ink, 5.0, { lineCap: 'round' }),
      line(0, 0, -2.6, 5.8, colors.secondary, 2.6, { lineCap: 'round' }),
    ]),
    renderFront: propLayer((colors, ink) => [
      line(0, 0, 6.4, -14.2, ink, 5.0, { lineCap: 'round' }),
      line(0, 0, 6.4, -14.2, colors.secondary, 2.6, { lineCap: 'round' }),
      group([
        path('M -2.6 2.0 L 2.6 2.0 C 5.8 0.4, 8.2 -2.8, 8.8 -6.4 Q 0 -4.8 -8.8 -6.4 C -8.2 -2.8, -5.8 0.4, -2.6 2.0 Z', { gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: SWP }),
        ellipse(0, -6.4, 8.6, 2.4, { fill: darken(colors.primary, 0.26), stroke: ink, strokeWidth: 1.7 }),
        rim('M -4.8 -1.2 C -3.6 -3.0, -1.6 -3.8, 0.4 -3.8', { strokeWidth: 1.5, opacity: 0.72 }),
      ], 'translate(7.6 -16.8) rotate(24)'),
      sparkle(14.8, -22.2, 2.4, { fill: colors.accent, stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
      sparkle(1.4, -22.6, 2.0, { fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
    ]),
  }),
  /* 7. SCAVENGED RETRO BOOMBOX (3-2 Jammer-Zix) ---------------------------- */
  defineCosmetic({
    id: 'retro_boombox_prop', name: 'Scavenged Retro Boombox', slot: 'prop', category: 'Earth Salvage', icon: 'delapouite/sound-on',
    tagline: 'Chunky 1980s teal-and-orange cassette boombox blasting zaps.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('boombox_1984', '1984 Teal & Orange', '#3B968A', '#DF7432', '#3B4452'),
      swatch('silver_blaster', 'Chrome Blaster', '#BCC5CF', '#C94D46', '#3B4048'),
      swatch('synth_violet', 'Synthwave Plum', '#785A9E', '#EBC254', '#342E42'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        strokePath('M -7.6 -6.2 L -7.6 -10.4 L 7.6 -10.4 L 7.6 -6.2', ink, 3.6, { lineJoin: 'round' }),
        strokePath('M -7.6 -6.2 L -7.6 -10.4 L 7.6 -10.4 L 7.6 -6.2', '#D4DCE4', 1.7, { lineJoin: 'round' }),
        line(8.2, -6.2, 12.6, -14.2, ink, 1.6),
        circle(12.6, -14.4, 1.1, { fill: colors.secondary, stroke: ink, strokeWidth: 0.9 }),
        rect(-11.4, -6.4, 22.8, 13.6, { rx: 2.4, gradient: makeTone(colors.primary, 0.2, 0.22), stroke: ink, strokeWidth: SWP }),
        circle(-6.6, 1.0, 4.1, { fill: colors.accent, stroke: colors.secondary, strokeWidth: 1.45 }),
        circle(-6.6, 1.0, 1.6, { fill: lighten(colors.accent, 0.26), skipInSilhouette: true }),
        circle(6.6, 1.0, 4.1, { fill: colors.accent, stroke: colors.secondary, strokeWidth: 1.45 }),
        circle(6.6, 1.0, 1.6, { fill: lighten(colors.accent, 0.26), skipInSilhouette: true }),
        rect(-3.2, -4.8, 6.4, 2.2, { rx: 0.5, fill: '#FAF2DA', stroke: ink, strokeWidth: 0.85, skipInSilhouette: true }),
        rect(-2.8, -0.8, 5.6, 4.8, { rx: 0.8, fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
        rect(-1.8, 0.6, 3.6, 1.8, { rx: 0.4, fill: colors.secondary, skipInSilhouette: true }),
      ], 'translate(3 -10) rotate(8)'),
    ]),
  }),
  /* 8. CRYSTAL GLASS-SWORD PROP (3-9 Chrono-Crow) -------------------------- */
  defineCosmetic({
    id: 'glass_blade_scepter', name: 'Crystal Glass-Sword Prop', slot: 'prop', category: 'NShapes Game', icon: 'lorc/shard-sword',
    tagline: 'Faceted sky-blue cartoon crystal blade sparkling with clean polish.', physics: 'rigid', previewEmotion: 'attack_fierce',
    swatches: [
      swatch('glass_ice', 'Glass Ice', '#86D0F0', '#E6F7FD', '#3B7EB5'),
      swatch('rose_quartz_blade', 'Rose Quartz', '#E8A4BE', '#FDF0F5', '#964C6C'),
      swatch('emerald_shard', 'Emerald Shard', '#78C8A4', '#E8FAF2', '#387A5E'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -1.8, 5.2, ink, 4.4, { lineCap: 'round' }),
      line(0, 0, -1.8, 5.2, colors.accent, 2.2, { lineCap: 'round' }),
      circle(-2.2, 5.8, 2.0, { fill: colors.primary, stroke: ink, strokeWidth: 1.4 }),
    ]),
    renderFront: propLayer((colors, ink) => [
      group([
        poly('-3.6,-5.6 3.6,-5.6 4.4,-17.8 0,-25.6 -4.4,-17.8', { gradient: makeTone(colors.primary, 0.34, 0.16), opacity: 0.9, stroke: ink, strokeWidth: SWP }),
        poly('0,-24.4 -3.6,-17.6 -2.8,-6.0 0,-6.0', { fill: colors.secondary, opacity: 0.62, skipInSilhouette: true }),
        line(0, -24.4, 0, -6.0, HIGHLIGHT, 1.35, { skipInSilhouette: true }),
        poly('-7.2,-4.6 -5.0,-7.0 5.0,-7.0 7.2,-4.6 5.0,-2.6 -5.0,-2.6', { gradient: makeTone(colors.accent, 0.24, 0.2), stroke: ink, strokeWidth: 1.85 }),
        circle(0, -4.8, 1.6, { fill: colors.secondary, stroke: ink, strokeWidth: 0.95 }),
        sparkle(6.4, -21.8, 2.3, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
      ], 'rotate(20)'),
    ]),
  }),
  /* 9. SIZZLING HOT-POTATO SPATULA (3-10 DJ Ram-Toaster) ------------------- */
  defineCosmetic({
    id: 'hot_potato_wand', name: 'Sizzling Hot-Potato Spatula', slot: 'prop', category: 'NShapes Game', icon: 'delapouite/potato',
    tagline: 'Flaming cartoon Hot Potato balanced perilously on a spatula.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('sizzling_spud', 'Sizzling Spud', NSHAPES_ORANGE, '#CFD6DE', '#F5DA68'),
      swatch('blue_flame_spud', 'Blue-Flame Fry', '#3B96D4', '#CFD6DE', '#B8EEFA'),
      swatch('gold_grill', 'Golden Grill', '#DF6E38', '#E2B652', '#FAF0B8'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -2.0, 5.4, ink, 4.8, { lineCap: 'round' }),
      line(0, 0, -2.0, 5.4, '#5C4334', 2.5, { lineCap: 'round' }),
    ]),
    renderFront: propLayer((colors, ink) => [
      line(0, 0, 3.4, -10.8, ink, 4.0, { lineCap: 'round' }),
      line(0, 0, 3.4, -10.8, colors.secondary, 2.0, { lineCap: 'round' }),
      poly('-3.0,-11.4 10.6,-9.6 13.4,-14.4 -1.6,-15.8', { gradient: makeTone(colors.secondary, 0.26, 0.22), stroke: ink, strokeWidth: 1.9 }),
      path('M -1.2 -15.6 C -4.0 -20.2, 0.6 -24.0, 2.8 -21.8 C 4.2 -26.8, 9.6 -26.2, 10.0 -21.4 C 13.4 -23.0, 15.2 -18.2, 11.4 -14.2 Z', { gradient: makeTone(colors.primary, 0.24, 0.14), stroke: ink, strokeWidth: 1.8 }),
      ellipse(5.6, -16.8, 5.2, 3.8, { transform: 'rotate(-8 5.6 -16.8)', gradient: makeTone('#C88D52', 0.22, 0.24), stroke: ink, strokeWidth: 1.9 }),
      circle(3.8, -17.0, 0.75, { fill: ink, skipInSilhouette: true }),
      circle(6.8, -16.6, 0.75, { fill: ink, skipInSilhouette: true }),
      sparkle(6.4, -24.4, 1.8, { fill: colors.accent, skipInSilhouette: true }),
    ]),
  }),
  /* 10. RETRO FOAM BARBELL (4-2E Slam-Cortex) ------------------------------ */
  defineCosmetic({
    id: 'gravity_dumbbell_prop', name: 'Retro Foam Barbell', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/fist',
    tagline: 'Absurdly colorful 1980s gym barbell hoisted by a brain-dome jock.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('gym_1985', '1985 Aerobics', '#E67A34', '#52A8DF', '#4E5866'),
      swatch('berry_pump', 'Berry Pump', '#CF628C', '#EBC654', '#464C58'),
      swatch('iron_classic', 'Iron Strongman', '#49505C', '#8E99A6', '#C8A048'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        rect(-11.0, -2.0, 22.0, 4.0, { rx: 1.5, gradient: makeTone(colors.accent, 0.24, 0.22), stroke: ink, strokeWidth: 1.9 }),
        rect(-12.6, -7.4, 4.6, 14.8, { rx: 2.0, gradient: makeTone(colors.primary, 0.22, 0.2), stroke: ink, strokeWidth: SWP }),
        rect(-8.6, -5.8, 3.4, 11.6, { rx: 1.5, gradient: makeTone(colors.secondary, 0.22, 0.2), stroke: ink, strokeWidth: 1.8 }),
        rect(8.0, -7.4, 4.6, 14.8, { rx: 2.0, gradient: makeTone(colors.primary, 0.22, 0.2), stroke: ink, strokeWidth: SWP }),
        rect(5.2, -5.8, 3.4, 11.6, { rx: 1.5, gradient: makeTone(colors.secondary, 0.22, 0.2), stroke: ink, strokeWidth: 1.8 }),
        rim('M -10.8 -5.2 L -10.8 4.4 M 9.8 -5.2 L 9.8 4.4', { strokeWidth: 1.4, opacity: 0.65 }),
      ], 'translate(2 -6) rotate(-32)'),
    ]),
  }),
  /* 11. COSMIC JUDGE GAVEL (4-5 Magistrate Frost-Mind) --------------------- */
  defineCosmetic({
    id: 'gavel_laser_prop', name: 'Cosmic Judge Gavel', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/gear-hammer',
    tagline: 'Wooden Earth courtroom gavel enforcing strict mistake penalties.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('frost_magistrate', 'Cryo Walnut', '#A8642C', '#86CCF0', '#FAF0D6'),
      swatch('brass_court', 'Brass Courtroom', '#8F4D2A', '#E6B84C', '#FAF2DA'),
      swatch('ebony_verdict', 'Ebony Verdict', '#494246', '#C96356', '#FAF0D6'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -2.2, 5.2, ink, 4.8, { lineCap: 'round' }),
      line(0, 0, -2.2, 5.2, colors.primary, 2.5, { lineCap: 'round' }),
    ]),
    renderFront: propLayer((colors, ink) => [
      line(0, 0, 5.6, -14.8, ink, 5.0, { lineCap: 'round' }),
      line(0, 0, 5.6, -14.8, colors.primary, 2.6, { lineCap: 'round' }),
      group([
        rect(-8.6, -4.6, 17.2, 9.2, { rx: 3.2, gradient: makeTone(colors.primary, 0.22, 0.24), stroke: ink, strokeWidth: SWP }),
        rect(-6.4, -4.8, 2.6, 9.6, { rx: 0.6, gradient: makeTone(colors.secondary, 0.28, 0.16), stroke: ink, strokeWidth: 1.3 }),
        rect(3.8, -4.8, 2.6, 9.6, { rx: 0.6, gradient: makeTone(colors.secondary, 0.28, 0.16), stroke: ink, strokeWidth: 1.3 }),
        rim('M -3.0 -2.6 L 3.0 -2.6', { strokeWidth: 1.5, opacity: 0.65 }),
      ], 'translate(6.6 -17.2) rotate(22)'),
      sparkle(14.6, -18.2, 2.0, { fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
    ]),
  }),
  /* 12. ARCADE CONTROL STICK (4-5E Monolith-Brain) ------------------------- */
  defineCosmetic({
    id: 'arcade_joystick_prop', name: 'Arcade Control Stick', slot: 'prop', category: 'Earth Salvage', icon: 'delapouite/puzzle',
    tagline: 'Classic red ball-top arcade stick piloting a floating monolith.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('cherry_arcade', 'Arcade Classic', '#CF453E', '#424B58', '#EBC654'),
      swatch('retro_cream', 'Famicom Cream', '#C44542', '#EFE6D2', '#428DC4'),
      swatch('cabinet_blue', 'Cabinet Blue', '#498DC4', '#3B4252', '#DF7432'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        rect(-9.8, -4.2, 19.6, 10.0, { rx: 2.4, gradient: makeTone(colors.secondary, 0.2, 0.24), stroke: ink, strokeWidth: SWP }),
        poly('-8.2,-3.0 8.2,-3.0 9.0,1.2 -9.0,1.2', { fill: '#EFE7D8', stroke: ink, strokeWidth: 1.2, skipInSilhouette: true }),
        ellipse(-3.2, -1.0, 3.0, 1.4, { fill: '#2B2F36', stroke: ink, strokeWidth: 1.0 }),
        line(-3.2, -1.4, -4.6, -10.8, ink, 4.0, { lineCap: 'round' }),
        line(-3.2, -1.4, -4.6, -10.8, '#D4DCE4', 2.0, { lineCap: 'round' }),
        circle(-4.8, -12.6, 4.2, { radialGradient: makePlushOrb(colors.primary, 0.36, 0.22), stroke: ink, strokeWidth: 2.0 }),
        ellipse(3.2, -1.2, 2.2, 1.3, { fill: colors.accent, stroke: ink, strokeWidth: 1.15 }),
        ellipse(6.4, 0.4, 2.2, 1.3, { fill: '#55A6D4', stroke: ink, strokeWidth: 1.15 }),
      ], 'translate(2 -6) rotate(8)'),
    ]),
  }),
  /* 13. BRASS BICYCLE HONK-HORN (4-7 Honk-Vortex) -------------------------- */
  defineCosmetic({
    id: 'vortex_honk_horn', name: 'Brass Bicycle Honk-Horn', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/hunting-horn',
    tagline: 'Squeaky antique bulb-horn blamed for chaotic board shuffles.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('antique_honk', 'Brass & Red Bulb', '#E6B23C', '#D44B46', '#FAF0B8'),
      swatch('chrome_clown', 'Chrome & Berry', '#CFD6DE', '#B8548A', '#FFFFFF'),
      swatch('copper_toot', 'Copper & Teal', '#C97A4B', '#4FA29A', '#FAF0D2'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        ellipse(-5.4, 0.4, 5.2, 4.4, { radialGradient: makePlushOrb(colors.secondary, 0.34, 0.22), stroke: ink, strokeWidth: SWP }),
        path('M -0.8 -1.8 C 4.2 -2.2, 8.6 -5.0, 12.2 -9.4 L 15.2 2.4 C 10.6 0.4, 5.2 1.0, -0.4 2.4 Z', { gradient: makeTone(colors.primary, 0.28, 0.22), stroke: ink, strokeWidth: SWP }),
        ellipse(13.7, -3.5, 2.2, 6.2, { transform: 'rotate(-14 13.7 -3.5)', fill: darken(colors.primary, 0.36), stroke: ink, strokeWidth: 1.8 }),
        line(17.6, -6.8, 20.6, -8.6, colors.accent, 1.8, { lineCap: 'round', skipInSilhouette: true }),
        line(18.2, -3.4, 21.4, -3.4, colors.accent, 1.8, { lineCap: 'round', skipInSilhouette: true }),
        line(17.6, 0.0, 20.4, 1.6, colors.accent, 1.8, { lineCap: 'round', skipInSilhouette: true }),
        rim('M 2.0 -1.2 Q 6.4 -2.8 10.0 -5.6', { strokeWidth: 1.4, opacity: 0.72 }),
      ], 'translate(2 -6) rotate(-26)'),
    ]),
  }),
  /* 14. SUPREME PRISM BATON (5-5 All the Brains) --------------------------- */
  defineCosmetic({
    id: 'scepter_of_nshapes', name: 'Supreme Prism Baton', slot: 'prop', category: 'NShapes Game', icon: 'delapouite/prism',
    tagline: 'Mothership royal baton topped with spinning Circle, Triangle & Bolt.', physics: 'floating', previewEmotion: 'victory_proud',
    swatches: [
      swatch('supreme_tri_prism', 'Tri-Pattern Royal', '#EBC24C', NSHAPES_BLUE, NSHAPES_PINK),
      swatch('astral_platinum', 'Astral Platinum', '#CFD6DE', '#45A2DB', '#C6528C'),
      swatch('cosmic_rose', 'Nebula Rose', '#DF9B68', '#67C4B8', '#9B6EC4'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -2.4, 5.8, ink, 4.8, { lineCap: 'round' }),
      line(0, 0, -2.4, 5.8, colors.primary, 2.5, { lineCap: 'round' }),
    ]),
    renderFront: propLayer((colors, ink) => [
      circle(7.4, -18.2, 10.4, { radialGradient: radGrad(0.5, 0.5, 0.5, [
        { offset: 0, color: colors.primary, opacity: 0.44 },
        { offset: 0.58, color: colors.secondary, opacity: 0.18 },
        { offset: 1, color: colors.secondary, opacity: 0 },
      ]), skipInSilhouette: true }),
      line(0, 0, 5.6, -13.6, ink, 5.0, { lineCap: 'round' }),
      line(0, 0, 5.6, -13.6, colors.primary, 2.6, { lineCap: 'round' }),
      strokePath('M 0.6 -14.8 Q 6.4 -10.8 12.0 -13.6', ink, 4.2, { lineCap: 'round' }),
      strokePath('M 0.6 -14.8 Q 6.4 -10.8 12.0 -13.6', colors.primary, 2.2, { lineCap: 'round' }),
      circle(2.2, -18.8, 3.1, { radialGradient: makePlushOrb(NSHAPES_ORANGE, 0.36, 0.18), stroke: ink, strokeWidth: 1.5 }),
      triShapeTriangle(8.2, -23.4, 3.4, colors.secondary, ink, 1.45),
      triShapeBolt(12.2, -17.0, 3.4, colors.accent, ink, 1.3),
      sparkle(7.4, -17.4, 2.0, { fill: HIGHLIGHT, skipInSilhouette: true }),
    ]),
  }),
  /* 15. TWIN-BELL ALARM SCEPTER (5-5 Chrono-Architect Zero) ---------------- */
  defineCosmetic({
    id: 'retro_alarm_staff', name: 'Twin-Bell Alarm Scepter', slot: 'prop', category: 'Earth Salvage', icon: 'delapouite/alarm-clock',
    tagline: 'Giant ringing retro red twin-bell alarm clock mounted on a brass staff.', physics: 'bouncy', previewEmotion: 'urgent_sweat',
    swatches: [
      swatch('cherry_alarm', 'Cherry Alarm', '#C9443C', '#E6B84C', '#FAF4E2'),
      swatch('mint_retro_clock', '1950s Mint Clock', '#63A89E', '#E2B448', '#FAF4E2'),
      swatch('cobalt_chrono', 'Cobalt Bell', '#4978A8', '#CFD6DE', '#FAF4E2'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -2.2, 5.6, ink, 4.8, { lineCap: 'round' }),
      line(0, 0, -2.2, 5.6, colors.secondary, 2.5, { lineCap: 'round' }),
    ]),
    renderFront: propLayer((colors, ink) => [
      line(0, 0, 5.2, -12.4, ink, 4.8, { lineCap: 'round' }),
      line(0, 0, 5.2, -12.4, colors.secondary, 2.5, { lineCap: 'round' }),
      group([
        circle(-5.4, -6.2, 3.1, { radialGradient: makePlushOrb(colors.secondary, 0.34, 0.2), stroke: ink, strokeWidth: 1.7 }),
        circle(5.4, -6.2, 3.1, { radialGradient: makePlushOrb(colors.secondary, 0.34, 0.2), stroke: ink, strokeWidth: 1.7 }),
        line(0, -5.8, 0, -9.0, ink, 2.0),
        circle(0, -9.2, 1.4, { fill: colors.secondary, stroke: ink, strokeWidth: 1.0 }),
        circle(0, 0, 7.4, { gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: SWP }),
        circle(0, 0, 5.3, { fill: colors.accent, stroke: ink, strokeWidth: 1.3, skipInSilhouette: true }),
        strokePath('M -2.8 -2.0 L 0 0 L 3.0 -2.6', ink, 1.65, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
        circle(0, 0, 1.0, { fill: colors.primary, skipInSilhouette: true }),
        strokePath('M -9.8 -8.2 Q -10.4 -6.0 -9.0 -4.2 M 9.8 -8.2 Q 10.4 -6.0 9.0 -4.2', colors.secondary, 1.4, { lineCap: 'round', skipInSilhouette: true }),
      ], 'translate(7.4 -17.4) rotate(12)'),
    ]),
  }),
];
