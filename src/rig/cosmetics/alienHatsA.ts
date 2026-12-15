import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, NSHAPES_BLUE, NSHAPES_ORANGE, NSHAPES_PINK, SW, SW_FINE, SW_INNER, castShadow, circle,
  darken, defineCosmetic, ellipse, group, hatLayer, lighten, line, makePlushOrb, makeTone, path,
  poly, rect, rim, sparkle, star, strokePath, swatch, triShapeTriangle,
} from '../shapeDsl';

export const ALIEN_HATS_A: readonly CosmeticItemDef[] = [
  /* 1. MINT BLOOP-ANTENNAE (1-1 Scout Bloop) ------------------------------- */
  defineCosmetic({
    id: 'antennae_bobble_band', name: 'Mint Bloop-Antennae', slot: 'hat', category: 'Alien Tech', icon: 'lorc/sprout',
    tagline: 'Bouncy mint feeler-stalks that wiggle on every clean match.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('bloop_mint', 'Scout Mint', '#8CD4B8', '#DFF8EE', '#4C362C'),
      swatch('bubble_lilac', 'Bloop Lilac', '#BDA0DF', '#F2E8FC', '#4A3A54'),
      swatch('butter_sprout', 'Butter Bloop', '#EBC65C', '#FCF4D6', '#5A4434'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -12.6 2.6 Q 0 5.0 12.6 2.6 Q 0 3.8 -12.6 2.6 Z', 0.2),
      path('M -13.6 2.2 C -9.6 -1.6, 9.6 -1.6, 13.6 2.2 C 12.8 4.0, 9.0 2.0, 0 2.0 C -9.0 2.0, -12.8 4.0, -13.6 2.2 Z', { gradient: makeTone(colors.accent, 0.16, 0.2), stroke: ink, strokeWidth: 2.1 }),
      strokePath('M -5.8 -0.6 C -8.0 -6.4, -12.2 -10.8, -11.6 -14.8', ink, 4.8, { lineCap: 'round' }),
      strokePath('M -5.8 -0.6 C -8.0 -6.4, -12.2 -10.8, -11.6 -14.8', colors.primary, 2.5, { lineCap: 'round' }),
      strokePath('M 5.8 -0.6 C 8.0 -6.4, 12.2 -10.8, 11.6 -14.8', ink, 4.8, { lineCap: 'round' }),
      strokePath('M 5.8 -0.6 C 8.0 -6.4, 12.2 -10.8, 11.6 -14.8', colors.primary, 2.5, { lineCap: 'round' }),
      circle(-11.6, -15.6, 4.0, { radialGradient: makePlushOrb(colors.primary, 0.36, 0.2), stroke: ink, strokeWidth: 2.1 }),
      circle(11.6, -15.6, 4.0, { radialGradient: makePlushOrb(colors.primary, 0.36, 0.2), stroke: ink, strokeWidth: 2.1 }),
      circle(-12.9, -16.9, 1.15, { fill: colors.secondary, skipInSilhouette: true }),
      circle(10.3, -16.9, 1.15, { fill: colors.secondary, skipInSilhouette: true }),
    ]),
  }),
  /* 2. SNOWBALL STREAK HOOD (1-3 Gloop-Hop) -------------------------------- */
  defineCosmetic({
    id: 'snowball_fluff_hood', name: 'Snowball Streak Hood', slot: 'hat', category: 'NShapes Game', icon: 'lorc/snowman',
    tagline: 'Frost-tufted snow-orb hood topped with a glowing streak crystal.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('frost_snowball', 'Glacier Fluff', '#CFEAF8', '#76BAE6', HIGHLIGHT),
      swatch('mint_flurry', 'Mint Flurry', '#D4F2EB', '#67B8A8', HIGHLIGHT),
      swatch('berry_frost', 'Berry Slush', '#F2DCE8', '#C4749E', HIGHLIGHT),
    ],
    renderBack: hatLayer((colors, ink) => [
      path('M -16.0 4.0 C -16.2 -4.0, 16.2 -4.0, 16.0 4.0 Z', { fill: darken(colors.secondary, 0.2), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -15.4 3.4 Q 0 6.4 15.4 3.4 Q 0 4.6 -15.4 3.4 Z', 0.2),
      path('M -15.2 2.4 C -16.4 -5.2, -9.8 -12.6, 0 -12.6 C 9.8 -12.6, 16.4 -5.2, 15.2 2.4 Q 0 0.2 -15.2 2.4 Z', { gradient: makeTone(colors.primary, 0.16, 0.18), stroke: ink, strokeWidth: SW }),
      path('M -16.4 2.2 C -17.0 -0.4, -12.6 -1.6, -10.4 0.4 C -8.6 -1.6, -4.4 -1.6, -2.6 0.4 C -1.0 -1.4, 1.0 -1.4, 2.6 0.4 C 4.4 -1.6, 8.6 -1.6, 10.4 0.4 C 12.6 -1.6, 17.0 -0.4, 16.4 2.2 C 14.8 4.8, -14.8 4.8, -16.4 2.2 Z', { gradient: makeTone(colors.accent, 0.04, 0.14), stroke: ink, strokeWidth: 2.1 }),
      poly('0,-19.8 4.4,-14.4 0,-9.6 -4.4,-14.4', { gradient: makeTone(colors.secondary, 0.34, 0.18), stroke: ink, strokeWidth: 1.9 }),
      sparkle(6.0, -17.6, 2.0, { fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
      rim('M -9.8 -6.6 C -7.0 -9.4, -3.2 -10.6, -0.8 -10.6', { strokeWidth: 1.6, opacity: 0.65 }),
    ]),
  }),
  /* 3. TRAFFIC-CONE COMMAND HAT (1-4 Flip-Blink) --------------------------- */
  defineCosmetic({
    id: 'traffic_cone_spire', name: 'Traffic-Cone Command Hat', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/mountaintop',
    tagline: 'Bright striped Earth street cone revered as a sacred obelisk.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('highway_orange', 'Highway Cone', '#E66E24', '#FAF6EE', '#B54816'),
      swatch('caution_yellow', 'Caution Cone', '#E6B83E', '#FAF6EE', '#A87C1E'),
      swatch('detour_teal', 'Cosmic Detour', '#4BA2A8', '#FAF6EE', '#2D6C70'),
    ],
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -14.8 2.8 Q 0 5.6 14.8 2.8 Q 0 4.0 -14.8 2.8 Z', 0.24),
        path('M -15.4 1.6 L -12.8 -1.4 L 12.8 -1.4 L 15.4 1.6 C 15.4 3.4, -15.4 3.4, -15.4 1.6 Z', { gradient: makeTone(colors.primary, 0.14, 0.24), stroke: ink, strokeWidth: SW }),
        path('M -9.8 0.4 L -2.6 -19.2 Q 0 -20.2 2.6 -19.2 L 9.8 0.4 Q 0 1.8 -9.8 0.4 Z', { gradient: makeTone(colors.primary, 0.2, 0.22), stroke: ink, strokeWidth: SW }),
        path('M -7.6 -5.2 Q 0 -4.2 7.6 -5.2 L 6.4 -8.8 Q 0 -7.8 -6.4 -8.8 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW_FINE }),
        path('M -5.1 -12.2 Q 0 -11.4 5.1 -12.2 L 4.0 -15.2 Q 0 -14.6 -4.0 -15.2 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW_FINE }),
        rim('M -6.2 -2.6 L -1.8 -16.8', { strokeWidth: 1.5, opacity: 0.56 }),
      ], 'translate(0 0.8) rotate(-5)'),
    ]),
  }),
  /* 4. 1-2-3 COUNTER CROWN (1-5 Tally-Pip) --------------------------------- */
  defineCosmetic({
    id: 'dice_123_antenna', name: '1-2-3 Counter Crown', slot: 'hat', category: 'NShapes Game', icon: 'delapouite/dice-six-faces-three',
    tagline: 'Three bouncy spring-antennae holding glowing 1, 2, and 3 badges.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('tri_counter', '1-2-3 Tri-Color', NSHAPES_ORANGE, NSHAPES_BLUE, NSHAPES_PINK),
      swatch('gold_counter', 'Gold Tally', '#E2A83A', '#5296C8', '#C65682'),
      swatch('mint_counter', 'Mint Pips', '#56A68C', '#DF7842', '#8363A8'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -13.0 2.4 Q 0 4.8 13.0 2.4 Q 0 3.6 -13.0 2.4 Z', 0.18),
      path('M -13.8 2.0 C -9.6 -1.6, 9.6 -1.6, 13.8 2.0 C 12.8 3.8, 8.8 1.8, 0 1.8 C -8.8 1.8, -12.8 3.8, -13.8 2.0 Z', { fill: '#463A34', stroke: ink, strokeWidth: 2.0 }),
      strokePath('M -8.0 -0.4 C -10.8 -4.8, -12.4 -7.8, -12.6 -11.4', ink, 2.2),
      strokePath('M 0 -0.8 C -1.2 -5.4, 1.2 -9.4, 0 -14.2', ink, 2.2),
      strokePath('M 8.0 -0.4 C 10.8 -4.8, 12.4 -7.8, 12.6 -11.4', ink, 2.2),
      circle(-12.6, -13.2, 4.3, { radialGradient: makePlushOrb(colors.primary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 }),
      circle(-12.6, -13.2, 1.25, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(0, -16.4, 4.6, { radialGradient: makePlushOrb(colors.secondary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 }),
      circle(-1.5, -16.4, 1.05, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(1.5, -16.4, 1.05, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(12.6, -13.2, 4.3, { radialGradient: makePlushOrb(colors.accent, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 }),
      circle(12.6, -14.7, 0.95, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(11.2, -12.1, 0.95, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(14.0, -12.1, 0.95, { fill: HIGHLIGHT, skipInSilhouette: true }),
    ]),
  }),
  /* 5. POINTY LAWN-GNOME CAP (1-5F Pounce-Bloop) --------------------------- */
  defineCosmetic({
    id: 'garden_gnome_hat', name: 'Pointy Lawn-Gnome Cap', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/pine-tree',
    tagline: 'Stolen red felt gnome cap believed to crown Earth forest kings.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('meadow_gnome', 'Garden Crimson', '#C2423C', '#DF7468', '#F6EBD4'),
      swatch('moss_gnome', 'Moss Felt', '#567F58', '#7EA880', '#F6EBD4'),
      swatch('cobalt_gnome', 'Slate Gnome', '#4D6D94', '#7698BF', '#F6EBD4'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -14.8 3.2 Q 0 6.2 14.8 3.2 Q 0 4.6 -14.8 3.2 Z', 0.22),
      path('M -14.6 2.2 C -13.6 -5.4, -7.0 -14.8, 1.4 -19.8 C 5.8 -21.2, 10.6 -16.2, 8.0 -12.4 C 11.4 -7.8, 14.2 -2.6, 14.6 2.2 Q 0 4.6 -14.6 2.2 Z', { gradient: makeTone(colors.primary, 0.18, 0.24), stroke: ink, strokeWidth: SW }),
      strokePath('M 2.0 -13.0 Q 5.6 -11.4 8.0 -12.4', ink, SW_INNER, { skipInSilhouette: true }),
      path('M -15.6 1.2 Q 0 4.2 15.6 1.2 L 15.0 4.0 Q 0 6.6 -15.0 4.0 Z', { gradient: makeTone(colors.primary, 0.1, 0.26), stroke: ink, strokeWidth: 2.1 }),
      strokePath('M -12.4 2.8 Q 0 5.0 12.4 2.8', colors.accent, 1.5, { dashArray: '2.0 2.0', skipInSilhouette: true }),
      rim('M -9.2 -3.4 C -6.4 -9.4, -2.6 -14.0, 0.4 -16.8', { strokeWidth: 1.7, opacity: 0.55 }),
    ]),
  }),
  /* 6. PRISM CRYSTAL HEADBAND (1-6 Prism-Wing Zyl) ------------------------- */
  defineCosmetic({
    id: 'prism_headband', name: 'Prism Crystal Headband', slot: 'hat', category: 'NShapes Game', icon: 'delapouite/prism',
    tagline: 'Faceted Rainbow Prism crystal refracting Orange, Blue & Pink light.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('rainbow_prism', 'Tri-Rainbow Prism', '#62BBE6', '#E284B4', '#EBA43B'),
      swatch('aurora_prism', 'Aurora Shard', '#6EC8B4', '#9E82D4', '#F2CA58'),
      swatch('sunset_prism', 'Sunset Crystal', '#DF7C4C', '#D46484', '#F5DA68'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -13.2 2.4 Q 0 4.8 13.2 2.4 Q 0 3.6 -13.2 2.4 Z', 0.18),
      line(-5.2, -11.4, -15.6, -15.4, colors.accent, 2.3, { lineCap: 'round', opacity: 0.85, skipInSilhouette: true }),
      line(0, -16.8, 0, -21.0, colors.primary, 2.3, { lineCap: 'round', opacity: 0.85, skipInSilhouette: true }),
      line(5.2, -11.4, 15.6, -15.4, colors.secondary, 2.3, { lineCap: 'round', opacity: 0.85, skipInSilhouette: true }),
      path('M -14.2 1.8 C -9.6 -1.8, 9.6 -1.8, 14.2 1.8 C 13.2 3.8, 9.2 1.8, 0 1.8 C -9.2 1.8, -13.2 3.8, -14.2 1.8 Z', { gradient: makeTone('#F6EEE0', 0.08, 0.16), stroke: ink, strokeWidth: 2.0 }),
      poly('0,-18.6 7.8,-8.8 0,-0.6 -7.8,-8.8', { gradient: makeTone(colors.primary, 0.3, 0.16), stroke: ink, strokeWidth: SW }),
      poly('0,-17.4 -6.6,-8.8 0,-6.6', { fill: colors.accent, opacity: 0.78, skipInSilhouette: true }),
      poly('0,-17.4 6.6,-8.8 0,-6.6', { fill: colors.secondary, opacity: 0.78, skipInSilhouette: true }),
      poly('-6.6,-8.8 0,-6.6 0,-1.8', { fill: colors.primary, opacity: 0.84, skipInSilhouette: true }),
      sparkle(-2.4, -12.0, 2.0, { fill: HIGHLIGHT, skipInSilhouette: true }),
    ]),
  }),
  /* 7. TIN-FOIL TELEPATHY CROWN (1-7 Toot-Quill) --------------------------- */
  defineCosmetic({
    id: 'tinfoil_emperor_crown', name: 'Tin-Foil Telepathy Crown', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/radar-sweep',
    tagline: 'Hand-folded aluminum-foil spire hat with a bent paperclip dish.', physics: 'rigid', previewEmotion: 'aha_hint',
    swatches: [
      swatch('kitchen_foil', 'Aluminum Foil', '#CBD3DC', '#F2F5F8', '#8D98A6'),
      swatch('gold_foil_wrap', 'Candy-Wrapper Gold', '#E5C05C', '#FAF0C8', '#B58932'),
      swatch('rose_foil', 'Copper Foil', '#D89B84', '#FBE6DC', '#A66852'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -15.0 2.8 Q 0 5.4 15.0 2.8 Q 0 4.0 -15.0 2.8 Z', 0.22),
      strokePath('M 0 -13.2 C -3.8 -15.0, 3.8 -16.8, -1.6 -18.8 C -4.6 -19.8, 3.6 -21.2, 2.0 -18.2', ink, 2.8, { lineCap: 'round' }),
      strokePath('M 0 -13.2 C -3.8 -15.0, 3.8 -16.8, -1.6 -18.8 C -4.6 -19.8, 3.6 -21.2, 2.0 -18.2', colors.secondary, 1.3, { lineCap: 'round', skipInSilhouette: true }),
      poly('-15.4,1.8 -12.0,-4.6 -7.4,-8.2 0,-14.4 7.8,-8.0 12.2,-4.4 15.4,1.8 9.2,3.2 0,2.2 -9.2,3.2', { gradient: makeTone(colors.primary, 0.3, 0.22), stroke: ink, strokeWidth: SW }),
      poly('0,-13.4 -6.6,-7.6 -2.4,1.8', { fill: colors.secondary, opacity: 0.72, skipInSilhouette: true }),
      poly('0,-13.4 7.0,-7.4 3.4,1.8', { fill: colors.accent, opacity: 0.45, skipInSilhouette: true }),
      strokePath('M -10.8 -3.0 L -5.6 1.6 M -2.4 -6.6 L 2.2 -1.2 M 6.6 -5.8 L 11.2 1.2', ink, SW_FINE, { opacity: 0.75, skipInSilhouette: true }),
      path('M -16.2 1.8 L -9.6 3.6 L 0 2.6 L 9.6 3.6 L 16.2 1.8 L 14.8 -0.4 L 7.4 1.0 L 0 0.2 L -7.4 1.0 L -14.8 -0.4 Z', { gradient: makeTone(colors.primary, 0.22, 0.24), stroke: ink, strokeWidth: 2.0 }),
    ]),
  }),
  /* 8. TICKING FUSE HEADBAND (1-9 Buzz-Fuzz) ------------------------------- */
  defineCosmetic({
    id: 'fuse_spark_headband', name: 'Ticking Fuse Headband', slot: 'hat', category: 'NShapes Game', icon: 'lorc/sparky-bomb',
    tagline: 'Goofy coiled cartoon fuse headband tipped with a paper sparkler.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('bomb_fuse', 'Iron Sparkler', '#424C5C', '#E67432', '#F5DA58'),
      swatch('berry_fuse', 'Berry Cracker', '#63466E', '#DF6488', '#F8DF7A'),
      swatch('teal_fuse', 'Plasma Fuse', '#3A5862', '#55C4BA', '#F5E48A'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -12.6 2.6 Q 0 5.0 12.6 2.6 Q 0 3.8 -12.6 2.6 Z', 0.2),
      path('M -12.2 2.0 C -11.6 -4.6, -6.2 -7.4, 0 -7.4 C 6.2 -7.4, 11.6 -4.6, 12.2 2.0 Q 0 4.0 -12.2 2.0 Z', { gradient: makeTone(colors.primary, 0.22, 0.24), stroke: ink, strokeWidth: SW }),
      rect(-3.6, -10.2, 7.2, 3.4, { rx: 1.0, gradient: makeTone(lighten(colors.primary, 0.16)), stroke: ink, strokeWidth: 1.8 }),
      strokePath('M 0 -10.2 C 0 -15.6, 6.2 -17.8, 10.6 -14.8 C 13.4 -12.8, 11.2 -9.4, 8.6 -11.2', ink, 4.8, { lineCap: 'round' }),
      strokePath('M 0 -10.2 C 0 -15.6, 6.2 -17.8, 10.6 -14.8 C 13.4 -12.8, 11.2 -9.4, 8.6 -11.2', '#EFE5CE', 2.4, { lineCap: 'round' }),
      star(8.6, -11.6, 5.4, 2.3, { tips: 6, fill: colors.secondary, stroke: ink, strokeWidth: 1.4 }),
      star(8.6, -11.6, 3.0, 1.3, { tips: 6, fill: colors.accent, skipInSilhouette: true }),
      rim('M -7.6 -3.2 C -5.8 -5.2, -3.2 -5.8, -1.2 -5.8', { strokeWidth: 1.6, opacity: 0.6 }),
    ]),
  }),
  /* 9. KITCHEN COLANDER HELMET (1-10 Commander Clank-Dome) ----------------- */
  defineCosmetic({
    id: 'colander_space_helm', name: 'Kitchen Colander Helmet', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/checked-shield',
    tagline: 'Upside-down metal pasta strainer revered as invincible armor.', physics: 'rigid', previewEmotion: 'shield_block',
    swatches: [
      swatch('stainless_pasta', 'Stainless Steel', '#C5CFD8', '#EFF4F8', '#637080'),
      swatch('enamel_red', 'Vintage Enamel Red', '#C44D44', '#F8EFE2', '#7D2922'),
      swatch('retro_mint_strainer', 'Kitchen Mint', '#7EC4B6', '#F4FAF8', '#45786E'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -15.8 3.6 Q 0 6.8 15.8 3.6 Q 0 5.0 -15.8 3.6 Z', 0.24),
      strokePath('M -15.0 -2.0 C -20.6 -2.6, -21.0 3.0, -14.8 2.6', ink, 4.4, { lineCap: 'round' }),
      strokePath('M -15.0 -2.0 C -20.6 -2.6, -21.0 3.0, -14.8 2.6', colors.secondary, 2.1, { lineCap: 'round' }),
      strokePath('M 15.0 -2.0 C 20.6 -2.6, 21.0 3.0, 14.8 2.6', ink, 4.4, { lineCap: 'round' }),
      strokePath('M 15.0 -2.0 C 20.6 -2.6, 21.0 3.0, 14.8 2.6', colors.secondary, 2.1, { lineCap: 'round' }),
      rect(-6.4, -15.4, 12.8, 3.4, { rx: 1.4, gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: 1.9 }),
      path('M -15.6 2.2 C -15.6 -8.0, -9.8 -13.4, 0 -13.4 C 9.8 -13.4, 15.6 -8.0, 15.6 2.2 Q 0 4.4 -15.6 2.2 Z', { gradient: makeTone(colors.primary, 0.3, 0.24), stroke: ink, strokeWidth: SW }),
      path('M -16.8 1.4 Q 0 4.4 16.8 1.4 L 16.2 3.8 Q 0 6.6 -16.2 3.8 Z', { gradient: makeTone(colors.secondary, 0.14, 0.2), stroke: ink, strokeWidth: 2.0 }),
      circle(-8.2, -3.2, 1.25, { fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
      circle(-2.8, -2.4, 1.25, { fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
      circle(2.8, -2.4, 1.25, { fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
      circle(8.2, -3.2, 1.25, { fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
      circle(-5.4, -7.8, 1.2, { fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
      circle(0, -7.2, 1.2, { fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
      circle(5.4, -7.8, 1.2, { fill: colors.accent, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
      rim('M -10.8 -6.6 C -8.6 -10.0, -5.2 -11.4, -2.6 -11.6', { strokeWidth: 1.8, opacity: 0.78 }),
    ]),
  }),
  /* 10. GLASS BRAIN-JAR HELMET (2-4 Inspector Shush-Lens) ------------------ */
  defineCosmetic({
    id: 'glass_brain_jar', name: 'Glass Brain-Jar Helmet', slot: 'hat', category: 'Alien Tech', icon: 'lorc/brain',
    tagline: 'Bubbly clear bell-jar dome showcasing a cozy blushing pink brain.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('classic_brain_jar', 'Blushing Brain', '#B6E2F5', '#F0A4C4', '#7A8896'),
      swatch('mint_cortex', 'Mint Cortex', '#D0F5EE', '#8AD6B4', '#B88946'),
      swatch('lavender_noggin', 'Psychic Lavender', '#E0D6F5', '#C494E0', '#6C7484'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -14.8 3.2 Q 0 5.8 14.8 3.2 Q 0 4.4 -14.8 3.2 Z', 0.22),
      path('M -13.6 1.4 L -13.6 -8.8 C -13.6 -16.8, -7.6 -19.8, 0 -19.8 C 7.6 -19.8, 13.6 -16.8, 13.6 -8.8 L 13.6 1.4 Z', { gradient: makeTone(colors.primary, 0.42, 0.12), opacity: 0.62, stroke: ink, strokeWidth: SW }),
      path('M -8.4 -4.6 C -10.0 -7.6, -8.0 -11.4, -4.6 -11.6 C -3.0 -14.2, 3.0 -14.2, 4.6 -11.6 C 8.0 -11.4, 10.0 -7.6, 8.4 -4.6 C 8.8 -2.2, 5.2 -1.0, 2.0 -1.8 L -2.0 -1.8 C -5.2 -1.0, -8.8 -2.2, -8.4 -4.6 Z', { gradient: makeTone(colors.secondary, 0.24, 0.16), stroke: ink, strokeWidth: 1.85 }),
      strokePath('M 0 -12.6 L 0 -3.2 M -5.6 -8.4 C -3.6 -9.4, -2.4 -7.0, -4.4 -6.0 M 5.6 -8.4 C 3.6 -9.4, 2.4 -7.0, 4.4 -6.0', darken(colors.secondary, 0.34), 1.25, { lineCap: 'round', skipInSilhouette: true }),
      circle(-9.4, -13.6, 1.4, { fill: HIGHLIGHT, opacity: 0.85, skipInSilhouette: true }),
      circle(9.2, -11.8, 1.1, { fill: HIGHLIGHT, opacity: 0.8, skipInSilhouette: true }),
      circle(7.4, -15.6, 0.9, { fill: HIGHLIGHT, opacity: 0.8, skipInSilhouette: true }),
      path('M -15.0 0.2 Q 0 2.6 15.0 0.2 L 14.6 3.6 Q 0 6.0 -14.6 3.6 Z', { gradient: makeTone(colors.accent, 0.24, 0.22), stroke: ink, strokeWidth: 2.0 }),
      circle(-9.6, 2.2, 0.9, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(0, 3.0, 0.9, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(9.6, 2.2, 0.9, { fill: HIGHLIGHT, skipInSilhouette: true }),
      rim('M -10.8 -11.2 C -10.4 -15.2, -7.0 -17.4, -3.4 -17.8', { strokeWidth: 2.1, opacity: 0.88 }),
    ]),
  }),
  /* 11. YELLOW RAIN-BOOT HAT (2-8B Ram-Grudge) ----------------------------- */
  defineCosmetic({
    id: 'rubber_boot_hat', name: 'Yellow Rain-Boot Hat', slot: 'hat', category: 'Earth Salvage', icon: 'delapouite/sticky-boot',
    tagline: 'Bright yellow puddle-boot worn upside-down like royal couture.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('puddle_yellow', 'Puddle Yellow', '#EBC23C', '#FAF0B8', '#A85C24'),
      swatch('galosh_red', 'Rainy Red', '#C94A42', '#F8D4D0', '#423934'),
      swatch('pond_teal_boot', 'Pond Teal', '#56A29E', '#D4F2EE', '#3B4248'),
    ],
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -11.4 2.6 Q 0 5.0 11.4 2.6 Q 0 3.8 -11.4 2.6 Z', 0.2),
        path('M -9.2 1.8 L -8.6 -14.8 C -8.6 -17.8, -2.0 -18.2, 2.2 -17.6 L 9.8 -17.0 C 14.4 -16.6, 15.6 -10.8, 10.6 -10.2 L 4.4 -9.8 L 4.8 1.8 Q -2.2 3.6 -9.2 1.8 Z', { gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: SW }),
        path('M -9.0 -16.2 L 12.2 -17.8 L 12.6 -15.4 L -9.0 -13.8 Z', { fill: colors.accent, stroke: ink, strokeWidth: 1.7 }),
        rect(-10.2, -0.2, 15.8, 3.4, { rx: 1.4, gradient: makeTone(colors.accent, 0.16, 0.22), stroke: ink, strokeWidth: 1.8 }),
        rim('M -5.8 -11.6 L -5.8 -2.8 M 6.4 -13.8 L 11.4 -13.2', { strokeWidth: 1.7, opacity: 0.78 }),
      ], 'translate(1 0.8) rotate(12)'),
    ]),
  }),
  /* 12. IMPERIAL PLUNGER HAT (2-9P Chrono-Swoop) --------------------------- */
  defineCosmetic({
    id: 'plunger_crown_hat', name: 'Imperial Plunger Hat', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/crown',
    tagline: 'Shiny red rubber toilet plunger suction-cupped proudly on the dome.', physics: 'bouncy', previewEmotion: 'victory_proud',
    swatches: [
      swatch('imperial_rubber', 'Imperial Red', '#CF4254', '#C48B54', '#F6B8C2'),
      swatch('golden_suction', 'Golden Spire', '#E2AC3E', '#8A5628', '#FAF0B8'),
      swatch('aqua_plunger', 'Aqua Suction', '#4FA2A8', '#C48B54', '#D0F4F6'),
    ],
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -12.6 2.8 Q 0 5.4 12.6 2.8 Q 0 4.0 -12.6 2.8 Z', 0.24),
        rect(-2.0, -20.6, 4.0, 14.0, { rx: 1.8, gradient: makeTone(colors.secondary, 0.22, 0.2), stroke: ink, strokeWidth: 2.0 }),
        path('M -12.4 2.2 C -11.4 -4.6, -6.4 -8.2, 0 -8.2 C 6.4 -8.2, 11.4 -4.6, 12.4 2.2 Q 0 4.4 -12.4 2.2 Z', { gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: SW }),
        path('M -13.8 1.6 Q 0 4.2 13.8 1.6 L 13.0 3.8 Q 0 6.2 -13.0 3.8 Z', { gradient: makeTone(colors.primary, 0.14, 0.24), stroke: ink, strokeWidth: 1.9 }),
        rim('M -7.6 -3.2 C -5.6 -5.8, -2.6 -6.6, -0.4 -6.6', { strokeWidth: 1.7, opacity: 0.78 }),
      ], 'translate(0 0.8) rotate(5)'),
    ]),
  }),
  /* 13. TWIN SATELLITE-DISH ANTENNAE (3-1 Cinder-Dish) --------------------- */
  defineCosmetic({
    id: 'dish_antennae_band', name: 'Twin Satellite-Dish Antennae', slot: 'hat', category: 'Alien Tech', icon: 'delapouite/beam-satellite',
    tagline: 'Springy retro silver radar dishes wobbling atop your noggin.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('radar_silver', 'Retro Radar', '#9AA8B6', '#E6EEF4', '#52B2DF'),
      swatch('canyon_brass_dish', 'Spaceship Brass', '#C99B48', '#FAF0D2', '#DF6E38'),
      swatch('mint_signal', 'Mint Telemetry', '#70B8AC', '#E2F8F4', '#F2C654'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -12.6 2.4 Q 0 4.6 12.6 2.4 Q 0 3.6 -12.6 2.4 Z', 0.18),
      path('M -13.4 1.8 C -9.2 -1.6, 9.2 -1.6, 13.4 1.8 C 12.6 3.6, 8.8 1.6, 0 1.6 C -8.8 1.6, -12.6 3.6, -13.4 1.8 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: 2.0 }),
      strokePath('M -6.2 -0.6 L -8.6 -4.0 L -6.8 -6.6 L -10.2 -10.2', ink, 2.2, { lineJoin: 'round' }),
      strokePath('M 6.2 -0.6 L 8.6 -4.0 L 6.8 -6.6 L 10.2 -10.2', ink, 2.2, { lineJoin: 'round' }),
      group([
        ellipse(0, 0, 6.4, 3.4, { gradient: makeTone(colors.secondary, 0.16, 0.24), stroke: ink, strokeWidth: 1.9 }),
        line(0, 0, 0, -4.8, ink, 1.6),
        circle(0, -5.4, 1.7, { radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.1 }),
      ], 'translate(-11.4 -12.8) rotate(-32)'),
      group([
        ellipse(0, 0, 6.4, 3.4, { gradient: makeTone(colors.secondary, 0.16, 0.24), stroke: ink, strokeWidth: 1.9 }),
        line(0, 0, 0, -4.8, ink, 1.6),
        circle(0, -5.4, 1.7, { radialGradient: makePlushOrb(colors.accent, 0.4, 0.18), stroke: ink, strokeWidth: 1.1 }),
      ], 'translate(11.4 -12.8) rotate(32)'),
    ]),
  }),
  /* 14. CIRCUIT-COIL ANTENNA HOOD (3-3E2 Fang-Circuit) --------------------- */
  defineCosmetic({
    id: 'cyber_coil_hood', name: 'Circuit-Coil Antenna Hood', slot: 'hat', category: 'Alien Tech', icon: 'lorc/lightning-branches',
    tagline: 'Flared pastel-violet circuit-hood crackling with bolt antennae.', physics: 'rigid', previewEmotion: 'attack_fierce',
    swatches: [
      swatch('violet_cobra', 'Circuit Violet', '#9362BF', '#EBC24C', '#4C2E6B'),
      swatch('emerald_viper', 'Emerald Coil', '#4C8E78', '#F2CA58', '#2A5448'),
      swatch('crimson_fang', 'Crimson Circuit', '#B34852', '#76CBE0', '#5E242C'),
    ],
    renderBack: hatLayer((colors, ink) => [
      path('M -19.6 6.4 C -21.2 -4.0, -14.2 -13.6, 0 -14.4 C 14.2 -13.6, 21.2 -4.0, 19.6 6.4 L 14.2 5.4 L -14.2 5.4 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -15.4 3.2 Q 0 5.8 15.4 3.2 Q 0 4.4 -15.4 3.2 Z', 0.2),
      strokePath('M -6.4 -11.4 L -10.4 -15.4 L -7.4 -16.8 L -11.2 -20.6', ink, 3.6, { lineCap: 'round', lineJoin: 'round' }),
      strokePath('M -6.4 -11.4 L -10.4 -15.4 L -7.4 -16.8 L -11.2 -20.6', colors.secondary, 1.8, { lineCap: 'round', lineJoin: 'round' }),
      strokePath('M 6.4 -11.4 L 10.4 -15.4 L 7.4 -16.8 L 11.2 -20.6', ink, 3.6, { lineCap: 'round', lineJoin: 'round' }),
      strokePath('M 6.4 -11.4 L 10.4 -15.4 L 7.4 -16.8 L 11.2 -20.6', colors.secondary, 1.8, { lineCap: 'round', lineJoin: 'round' }),
      path('M -15.6 2.0 C -14.6 -7.0, -8.2 -13.6, 0 -13.6 C 8.2 -13.6, 14.6 -7.0, 15.6 2.0 L 0 4.6 Z', { gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: SW }),
      strokePath('M -10.8 -1.8 L -5.6 -5.2 L 0 -2.6 L 5.6 -5.2 L 10.8 -1.8', colors.secondary, 1.65, { lineJoin: 'round', skipInSilhouette: true }),
      poly('0,-10.2 3.2,-6.6 0,-3.2 -3.2,-6.6', { fill: colors.secondary, stroke: ink, strokeWidth: 1.2 }),
    ]),
  }),
  /* 15. YELLOW CONSTRUCTION HARD-HAT (3-5 Dam-Bot Chomp) ------------------- */
  defineCosmetic({
    id: 'hard_hat_dome', name: 'Yellow Construction Hard-Hat', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/gear-hammer',
    tagline: 'Dented Earth safety helmet strapped proudly over a buzzing brain.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('safety_canary', 'Safety Canary', '#EBC23C', NSHAPES_BLUE, '#8A5220'),
      swatch('foreman_white', 'Foreman White', '#F5EFE2', NSHAPES_ORANGE, '#8E8476'),
      swatch('crew_orange', 'Crew Orange', '#DF7432', '#FAF2DA', '#8C3F18'),
    ],
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -16.0 3.6 Q 0 6.8 16.0 3.6 Q 0 5.0 -16.0 3.6 Z', 0.24),
      path('M -14.8 1.8 C -14.8 -8.2, -8.4 -13.6, 0 -13.6 C 8.4 -13.6, 14.8 -8.2, 14.8 1.8 Z', { gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: SW }),
      path('M -3.4 -13.4 C -2.8 -15.4, 2.8 -15.4, 3.4 -13.4 L 4.0 -2.0 L -4.0 -2.0 Z', { gradient: makeTone(lighten(colors.primary, 0.16), 0.22, 0.18), stroke: ink, strokeWidth: 1.7 }),
      path('M -16.6 1.2 Q 0 -1.2 16.6 1.2 C 17.0 3.6, 14.6 4.8, 12.0 4.2 Q 0 2.6 -12.0 4.2 C -14.6 4.8, -17.0 3.6, -16.6 1.2 Z', { gradient: makeTone(colors.primary, 0.2, 0.22), stroke: ink, strokeWidth: SW }),
      triShapeTriangle(0, -6.2, 3.4, colors.secondary, ink, 1.25),
      rim('M -10.8 -5.4 C -9.2 -9.0, -6.6 -10.8, -4.6 -11.4', { strokeWidth: 1.7, opacity: 0.72 }),
    ]),
  }),
];
