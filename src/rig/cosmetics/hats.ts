import { ALIEN_HATS_A } from './alienHatsA';
import { ALIEN_HATS_B } from './alienHatsB';
import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, INK, SW, SW_FINE, SW_INNER, castShadow, circle, darken, defineCosmetic, ellipse,
  group, hatGroup, hatLayer, hatLocalToWorld, indexById, lighten, line, makePlushOrb, makeTone,
  path, poly, radGrad, rect, rim, sparkle, star, strokePath, swatch,
} from '../shapeDsl';

export const HATS: readonly CosmeticItemDef[] = [
  /* 1. PROPELLER BEANIE (Matches Ref #14 Penguin's Retro 3-Panel Look!) ---- */
  defineCosmetic({
    id: 'propeller_beanie', name: 'Propeller Beanie', slot: 'hat', category: 'Storybook Classics', icon: 'delapouite/jester-hat',
    tagline: 'Cozy retro dome ready for liftoff on every brainwave.', physics: 'bouncy', previewEmotion: 'ecstatic_joy', animatedMode: 'spin_propeller',
    swatches: [
      swatch('penguin_retro', 'Retro Penguin', '#D45749', '#5B86B4', '#EFC654'),
      swatch('sage_berry', 'Sage & Berry', '#6F9373', '#C66D7C', '#EED178'),
      swatch('autumn_orchard', 'Orchard Pop', '#D97C42', '#7D6D99', '#F4EAD6'),
    ],
    renderBack: hatLayer((colors, ink) => [
      group([
        path('M -12.6 1.6 C -12.2 -3.2, 12.2 -3.2, 12.6 1.6 Z', { fill: darken(colors.secondary, 0.3), stroke: ink, strokeWidth: SW }),
      ], 'translate(0 3.2) rotate(4)'),
    ], 0),
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -12.0 2.0 Q 0 5.4 12.0 2.0 Q 0 3.5 -12.0 2.0 Z', 0.22),
        path('M -12.4 1.6 C -12.0 -5.6, -6.2 -9.0, 0 -9.0 C 6.2 -9.0, 12.0 -5.6, 12.4 1.6 Q 0 3.8 -12.4 1.6 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
        path('M 0 -9.0 C 6.2 -9.0, 12.0 -5.6, 12.4 1.6 Q 7.2 2.8 4.0 2.8 C 4.5 -3.0, 2.6 -7.2, 0 -9.0 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: SW_INNER }),
        path('M 0 -9.0 C -4.0 -6.8, -5.4 -2.4, -5.2 2.5 Q 0 3.3 4.1 2.7 C 4.5 -3.0, 2.6 -7.2, 0 -9.0 Z', { gradient: makeTone(colors.accent), stroke: ink, strokeWidth: SW_INNER }),
        strokePath('M -12.4 1.6 C -12.0 -5.6, -6.2 -9.0, 0 -9.0 C 6.2 -9.0, 12.0 -5.6, 12.4 1.6 Q 0 3.8 -12.4 1.6 Z', ink, SW),
        path('M -10.8 1.2 Q 0 3.0 10.8 1.2 Q 0 1.8 -10.8 1.2 Z', { fill: ink, opacity: 0.16, skipInSilhouette: true }),
        rect(-1.0, -12.4, 2.0, 3.6, { rx: 0.9, gradient: makeTone(colors.accent, 0.22, 0.2), stroke: ink, strokeWidth: 1.5 }),
        circle(0, -12.9, 1.95, { radialGradient: makePlushOrb(colors.accent, 0.34, 0.22, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.6 }),
        rim('M -8.6 -3.8 C -7.0 -6.2, -4.6 -7.2, -3.2 -7.4', { strokeWidth: 1.6, opacity: 0.58 }),
      ], 'translate(0.6 3.2) rotate(4)'),
    ], 0),
    animatedAnchor: (sockets) => {
      const rad = (4 * Math.PI) / 180;
      const lx = 0.6 - -12.4 * Math.sin(rad);
      const ly = 3.2 + -12.4 * Math.cos(rad);
      return hatLocalToWorld(sockets, lx, ly);
    },
    renderAnimated: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      const bladeSky = '#93C2DC';
      return hatGroup(sockets, [
        group([
          group([
            ellipse(-7.6, 0, 7.0, 2.05, { gradient: makeTone(bladeSky, 0.26, 0.18), stroke: ink, strokeWidth: 2.0 }),
            ellipse(7.6, 0, 7.0, 2.05, { gradient: makeTone(bladeSky, 0.26, 0.18), stroke: ink, strokeWidth: 2.0 }),
            rim('M -11.2 -0.6 L -5.0 -0.6', { strokeWidth: 1.25, opacity: 0.78 }),
            rim('M 4.4 -0.6 L 10.0 -0.6', { strokeWidth: 1.15, opacity: 0.55 }),
          ], 'translate(0 -12.4) rotate(2)'),
        ], 'translate(0.6 3.2) rotate(4)'),
      ], 0);
    },
  }),
  /* 2. RIBBED KNIT BEANIE (NEW — Matches Ref #04 Bunny's Maroon Beanie!) --- */
  defineCosmetic({
    id: 'ribbed_knit_beanie', name: 'Ribbed Knit Beanie', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/fluffy-cloud',
    tagline: 'Cozy folded maroon knit pulled low over the brow.', physics: 'bouncy', previewEmotion: 'neutral',
    swatches: [
      swatch('bunny_maroon', 'Vintage Maroon', '#7D3B3B', '#622C2C', '#995353'),
      swatch('oatmeal_knit', 'Oatmeal Cream', '#DFD2BD', '#BFA98B', '#F2E9DA'),
      swatch('pine_wool', 'Forest Pine', '#4D6E52', '#364F3B', '#6B8F70'),
      swatch('slate_indigo', 'Denim Slate', '#597494', '#3F5570', '#7B96B8'),
    ],
    renderBack: hatLayer((colors, ink) => [
      group([
        path('M -18.5 8.5 C -18.8 -2, 18.8 -2, 18.5 8.5 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW }),
      ], 'translate(0 3.8)'),
    ], 0),
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -17.2 10.2 C -11.0 7.2, -5.0 6.2, 0 6.2 C 5.0 6.2, 11.0 7.2, 17.2 10.2 C 11.4 9.0, 5.2 8.2, 0 8.2 C -5.2 8.2, -11.4 9.0, -17.2 10.2 Z', 0.24),
        path('M -16.8 3.2 C -16.8 -7.2, -8.5 -12.4, 0 -12.4 C 8.5 -12.4, 16.8 -7.2, 16.8 3.2 Q 0 0.4 -16.8 3.2 Z', { gradient: makeTone(colors.primary, 0.14, 0.24), stroke: ink, strokeWidth: SW }),
        path('M 7.8 -9.4 C 12.2 -7.4, 15.0 -4.2, 16.2 -0.4 C 14.0 -2.6, 11.2 -5.8, 7.8 -9.4 Z', { fill: colors.secondary, opacity: 0.45, skipInSilhouette: true }),
        strokePath('M 9.6 -7.8 C 12.4 -6.0, 14.4 -3.8, 15.6 -1.2', ink, SW_INNER, { opacity: 0.85, skipInSilhouette: true }),
        path('M -17.8 2.6 C -19.2 4.8, -19.0 8.8, -17.6 10.6 C -11.5 6.8, -5.5 5.4, 0 5.4 C 5.5 5.4, 11.5 6.8, 17.6 10.6 C 19.0 8.8, 19.2 4.8, 17.8 2.6 C 11.8 -1.4, -11.8 -1.4, -17.8 2.6 Z', { gradient: makeTone(colors.primary, 0.08, 0.28), stroke: ink, strokeWidth: SW }),
        path('M -12.0 1.4 L -9.6 0.6 L -10.2 6.8 L -12.6 8.0 Z M -0.2 -0.1 L 2.2 0.0 L 2.0 5.4 L -0.1 5.3 Z M 10.0 0.8 L 12.2 1.4 L 12.8 8.0 L 10.6 6.8 Z', { fill: colors.secondary, opacity: 0.28, skipInSilhouette: true }),
        strokePath('M -12.6 1.5 C -13.1 3.9, -13.9 6.3, -13.3 8.4 M -6.4 0.1 C -6.8 2.1, -6.4 4.3, -6.9 5.9 M 0 -0.2 C 0.3 1.8, -0.2 3.7, 0.1 5.2 M 6.4 0.1 C 6.9 2.2, 6.5 4.2, 7.1 5.9 M 12.6 1.5 C 13.1 3.8, 13.9 6.2, 13.3 8.4', ink, 1.35, { opacity: 0.88, skipInSilhouette: true }),
        rim('M -10.2 -7.6 C -6.4 -10.2, -1.5 -10.8, 2.5 -10.4', { strokeWidth: 1.7, opacity: 0.42 }),
      ], 'translate(0 3.8)'),
    ], 0),
  }),
  /* 3. EXPLORER CAP (NEW — Matches Ref #07 Panda's Khaki Safari Cap!) ------ */
  defineCosmetic({
    id: 'explorer_cap', name: 'Explorer Cap', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/compass',
    tagline: 'Trail-tested khaki cap for curious critter scouts.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('panda_khaki', 'Safari Khaki', '#D2C19E', '#AA9671', '#E8DEC3'),
      swatch('ranger_olive', 'Ranger Olive', '#7E8D68', '#5E6B4D', '#9CAB86'),
      swatch('canyon_clay', 'Terracotta Clay', '#BC7152', '#925238', '#D48F72'),
    ],
    renderBack: hatLayer((colors, ink) => [
      group([
        path('M -12.0 2.0 C -11.8 -3.0, 11.8 -3.0, 12.0 2.0 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW }),
      ], 'translate(0 3.2)'),
    ], 0),
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -11.2 3.2 C -4.8 6.4, 4.8 6.4, 11.2 3.2 C 5.0 4.2, -5.0 4.2, -11.2 3.2 Z', 0.24),
        ellipse(0, -10.2, 1.9, 1.3, { gradient: makeTone(colors.primary, 0.2, 0.22), stroke: ink, strokeWidth: 1.7 }),
        path('M -12.0 2.2 C -11.8 -5.4, -6.8 -9.8, 0 -9.8 C 6.8 -9.8, 11.8 -5.4, 12.0 2.2 Z', { gradient: makeTone(colors.primary, 0.22, 0.14), stroke: ink, strokeWidth: SW }),
        strokePath('M 0 -9.6 L 0 -2.2 M -2.0 -9.4 C -5.6 -6.8, -7.2 -3.4, -7.8 -0.8 M 2.0 -9.4 C 5.6 -6.8, 7.2 -3.4, 7.8 -0.8', ink, SW_FINE, { opacity: 0.72, skipInSilhouette: true }),
        circle(-3.4, -6.4, 0.6, { fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
        circle(3.4, -6.4, 0.6, { fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
        path('M -12.2 1.2 C -7.2 -2.4, 7.2 -2.4, 12.2 1.2 C 12.6 3.4, 11.0 4.8, 9.2 4.4 C 4.0 3.0, -4.0 3.0, -9.2 4.4 C -11.0 4.8, -12.6 3.4, -12.2 1.2 Z', { gradient: makeTone(colors.primary, 0.22, 0.16), stroke: ink, strokeWidth: SW }),
        strokePath('M -8.8 2.2 Q 0 0.6 8.8 2.2', colors.secondary, SW_FINE, { skipInSilhouette: true }),
        rim('M -8.0 -4.8 C -6.4 -7.2, -3.8 -8.2, -1.8 -8.5', { strokeWidth: 1.5, opacity: 0.5 }),
      ], 'translate(0 3.2)'),
    ], 0),
  }),
  /* 4. SLEEPY NIGHTCAP (NEW — Matches Ref #11 Sloth's Periwinkle Cap!) ----- */
  defineCosmetic({
    id: 'sleepy_nightcap', name: 'Sleepy Nightcap', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/moon',
    tagline: 'Ready for a cozy mid-battle power nap.', physics: 'flowing', previewEmotion: 'sleepy_doze',
    swatches: [
      swatch('sloth_periwinkle', 'Sloth Periwinkle', '#C4C8DF', '#F5F2EB', '#9DA2BF'),
      swatch('midnight_lullaby', 'Starry Navy', '#495D82', '#F4ECDC', '#EBC863'),
      swatch('rose_slumber', 'Dusty Rose', '#D8A2A6', '#FBF5EA', '#B47B80'),
    ],
    renderBack: hatLayer((colors, ink) => [
      group([
        path('M -14.2 1.2 C -12.0 -4.0, 10.0 -3.6, 12.2 1.2 Z', { fill: darken(colors.primary, 0.24), stroke: ink, strokeWidth: SW }),
      ], 'translate(2 0) rotate(9)'),
    ]),
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -13.8 2.8 C -5.5 3.6, 4.5 4.8, 12.2 5.4 C 5.0 6.8, -5.2 5.4, -13.8 2.8 Z', 0.22),
        path('M -13.5 1.0 C -11.5 -9.5, -1.5 -15.5, 8.2 -13.8 C 14.8 -12.2, 18.8 -3.5, 20.8 4.2 C 16.5 2.0, 13.5 -0.8, 12.2 1.2 Q 0 -1.5 -13.5 1.0 Z', { gradient: makeTone(colors.primary, 0.18, 0.22), stroke: ink, strokeWidth: SW }),
        path('M 9.8 -8.2 C 12.6 -6.2, 14.2 -2.6, 15.6 1.2 C 13.8 0.4, 12.6 0.0, 11.8 0.8 C 11.4 -2.2, 11.0 -5.4, 9.8 -8.2 Z', { fill: colors.accent, opacity: 0.45, skipInSilhouette: true }),
        strokePath('M 10.2 -8.2 C 11.4 -4.5, 11.6 -1.5, 11.8 0.8', ink, SW_INNER, { skipInSilhouette: true }),
        path('M -14.8 1.2 C -15.5 -2.0, -13.2 -3.8, -10.5 -3.6 C -3.5 -3.0, 5.5 -1.4, 12.4 0.8 C 14.4 1.6, 14.2 5.0, 11.8 4.8 C 4.5 3.6, -5.5 2.6, -12.6 2.8 C -14.4 2.8, -14.6 2.2, -14.8 1.2 Z', { gradient: makeTone(colors.secondary, 0.08, 0.16), stroke: ink, strokeWidth: SW }),
        strokePath('M -7.5 -2.2 C -7.0 -0.2, -7.2 1.2, -7.8 2.2 M 2.5 -0.8 C 2.8 0.8, 2.6 2.2, 2.0 3.2', darken(colors.secondary, 0.25), SW_FINE, { opacity: 0.65, skipInSilhouette: true }),
        circle(21.4, 5.8, 3.5, { radialGradient: makePlushOrb(colors.secondary, 0.16, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 2.2 }),
        rim('M -8.2 -6.8 C -4.0 -10.4, 1.5 -11.8, 5.8 -11.4', { strokeWidth: 1.8, opacity: 0.6 }),
      ], 'translate(2 0) rotate(9)'),
    ]),
  }),
  /* 5. TINY GREEN FEDORA (NEW — Matches Ref #12 Platypus's Mini Fedora!) --- */
  defineCosmetic({
    id: 'tiny_green_fedora', name: 'Tiny Green Fedora', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/fedora',
    tagline: 'A regular critter? *Puts on fedora* — GASP!', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('agent_moss', 'Secret Moss', '#4E6E46', '#32462D', '#6E8F64'),
      swatch('detective_umber', 'Noir Espresso', '#634E42', '#3E2F26', '#8A7060'),
      swatch('sandstone_sleuth', 'Sandstone Sleuth', '#B9A17E', '#7D3B3B', '#D5C3A5'),
    ],
    renderBack: hatLayer((colors, ink) => [
      ellipse(0, 1.4, 15.4, 3.4, { fill: colors.secondary, stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -13.8 0.8 C -9.6 5.6, 9.6 5.6, 13.8 0.8 C 9.2 3.8, -9.2 3.8, -13.8 0.8 Z', 0.24),
        path('M -8.8 0.4 L -6.8 -10.2 C -6.0 -13.6, -2.5 -14.0, 0 -11.8 C 2.5 -14.0, 6.0 -13.6, 6.8 -10.2 L 8.8 0.4 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: SW }),
        strokePath('M -2.2 -11.2 Q 0 -9.0 2.2 -11.2', colors.secondary, SW_FINE, { opacity: 0.72, skipInSilhouette: true }),
        path('M -8.4 -2.6 Q 0 -0.6 8.4 -2.6 L 8.8 0.4 Q 0 2.4 -8.8 0.4 Z', { gradient: makeTone(colors.secondary, 0.14, 0.18), stroke: ink, strokeWidth: SW_INNER }),
        line(4.5, -2.0, 4.8, 0.8, ink, SW_FINE, { skipInSilhouette: true }),
        path('M -15.6 -0.8 C -12.0 4.4, 12.0 4.4, 15.6 -0.8 C 14.0 -2.4, 10.6 -1.0, 8.8 0.4 Q 0 2.4 -8.8 0.4 C -10.6 -1.0, -14.0 -2.4, -15.6 -0.8 Z', { gradient: makeTone(colors.primary, 0.18, 0.22), stroke: ink, strokeWidth: SW }),
        rim('M -5.4 -9.6 L -4.8 -4.0', { strokeWidth: 1.6, opacity: 0.5 }),
      ], 'translate(0 0.6)'),
    ]),
  }),
  /* 6. PERCHED TANGERINE (NEW — Matches Ref #13 Capybara's Zen Citrus!) ---- */
  defineCosmetic({
    id: 'perched_tangerine', name: 'Perched Tangerine', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/sprout',
    tagline: 'Unshakeable hot-spring capybara serenity.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('capy_tangerine', 'Zen Tangerine', '#E88338', '#6B8B4B', '#C45F1E'),
      swatch('yuzu_gold', 'Onsen Yuzu', '#EBC653', '#6B8B4B', '#C59A29'),
      swatch('soft_peach', 'Sweet Peach', '#E89B8B', '#6F9373', '#C77363'),
    ],
    renderFront: hatLayer((colors, ink) => [
      ellipse(0.4, 0.7, 6.4, 1.9, { fill: INK, opacity: 0.24, skipInSilhouette: true }),
      ellipse(0, -5.8, 7.5, 6.2, { radialGradient: makePlushOrb(colors.primary, 0.28, 0.24, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW }),
      path('M -4.2 -0.6 C 1.2 1.2, 6.4 -1.4, 6.8 -6.2 C 5.8 -2.8, 1.5 -0.8, -4.2 -0.6 Z', { fill: colors.accent, opacity: 0.42, skipInSilhouette: true }),
      circle(3.8, -5.4, 0.55, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      circle(5.1, -3.7, 0.5, { fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      circle(3.0, -3.2, 0.45, { fill: colors.accent, opacity: 0.8, skipInSilhouette: true }),
      circle(4.5, -7.0, 0.42, { fill: colors.accent, opacity: 0.72, skipInSilhouette: true }),
      ellipse(-3.2, -8.3, 2.1, 1.15, { fill: HIGHLIGHT, opacity: 0.76, transform: 'rotate(-26 -3.2 -8.3)', skipInSilhouette: true }),
      strokePath('M -1.8 -10.8 Q 0 -9.8 1.8 -10.8', colors.accent, SW_FINE, { opacity: 0.65, skipInSilhouette: true }),
      strokePath('M 0.2 -11.4 C 0.0 -13.6, -0.8 -14.8, -1.6 -15.4', ink, 2.6),
      strokePath('M 0.2 -11.4 C 0.0 -13.6, -0.8 -14.8, -1.6 -15.4', '#7B5439', 1.2),
      path('M 0.6 -11.8 C 2.4 -16.2, 7.4 -17.2, 9.0 -14.4 C 7.0 -11.0, 3.2 -10.6, 0.6 -11.8 Z', { gradient: makeTone(colors.secondary, 0.2, 0.2), stroke: ink, strokeWidth: 2.1 }),
      strokePath('M 1.6 -12.2 Q 4.8 -13.8 7.4 -14.2', ink, SW_FINE, { opacity: 0.62, skipInSilhouette: true }),
    ]),
  }),
  /* 7. TINY TOP HAT (Restyled Warm Vintage Mochi) -------------------------- */
  defineCosmetic({
    id: 'tiny_top_hat', name: 'Tiny Top Hat', slot: 'hat', category: 'Dapper', icon: 'lorc/fedora',
    tagline: 'Ridiculously small. Impossibly classy.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('velvet_crimson', 'Gala Terracotta', '#3A3434', '#B2493D', '#E9C358'),
      swatch('plum_magician', 'Stage Plum', '#564266', '#628B82', '#EED078'),
      swatch('ivory_dandy', 'Ivory Dandy', '#F5EFE2', '#55786E', '#D98648'),
    ],
    renderBack: hatLayer((colors, ink) => [
      group([
        ellipse(0, 0.6, 12.2, 3.1, { fill: darken(colors.primary, 0.32), stroke: ink, strokeWidth: SW }),
      ], 'translate(1.5 -0.5) rotate(8)'),
    ]),
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -11.4 0.9 Q 0 5.6 11.4 0.9 Q 0 3.4 -11.4 0.9 Z', 0.22),
        path('M -12.2 0.4 Q 0 4.4 12.2 0.4 Q 12.6 -1.0 9.6 -1.0 L -9.6 -1.0 Q -12.6 -1.0 -12.2 0.4 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
        path('M -7.8 0.5 L -9.4 -14.8 Q 0 -17.0 9.4 -14.8 L 7.8 0.5 Q 0 2.8 -7.8 0.5 Z', { gradient: makeTone(colors.primary, 0.16, 0.26), stroke: ink, strokeWidth: SW }),
        ellipse(0, -14.8, 9.3, 2.3, { fill: lighten(colors.primary, 0.18), stroke: ink, strokeWidth: SW_INNER }),
        path('M -8.0 -3.2 Q 0 -0.8 8.0 -3.2 L 7.8 0.5 Q 0 2.7 -7.8 0.5 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: SW_INNER }),
        rect(-1.8, -3.0, 3.8, 3.7, { rx: 0.9, gradient: makeTone(colors.accent, 0.24, 0.18), stroke: ink, strokeWidth: SW_INNER }),
        rect(-0.6, -1.9, 1.4, 1.5, { rx: 0.3, fill: colors.secondary }),
        rim('M -5.4 -12.4 L -4.8 -4.5', { strokeWidth: 1.8, opacity: 0.45 }),
      ], 'translate(1.5 -0.5) rotate(8)'),
    ]),
  }),
  /* 8. ROYAL CROWN (Restyled Antique Storybook Gold) ----------------------- */
  defineCosmetic({
    id: 'royal_crown', name: 'Royal Crown', slot: 'hat', category: 'Royalty', icon: 'lorc/crown',
    tagline: 'Heavy is the plush head that chains 10 matches.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('sovereign_gold', 'Antique Gold', '#E6BC52', '#AD483D', '#599488'),
      swatch('frost_silver', 'Pewter Monarch', '#CFD5DC', '#557399', '#90BDCE'),
      swatch('rose_empress', 'Rose Sovereign', '#DDA09E', '#744F7A', '#EED078'),
    ],
    renderBack: hatLayer((colors, ink) => [
      path('M -11.5 0.4 L -8.0 -12.2 L -2.0 -7.5 L 3.5 -12.8 L 11.2 0.4 Z', { fill: darken(colors.primary, 0.28), stroke: ink, strokeWidth: SW }),
      ellipse(0, -4.8, 9.8, 5.8, { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: 2.0 }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -12.0 2.0 Q 0 6.2 12.0 2.0 Q 0 4.0 -12.0 2.0 Z', 0.22),
      path('M -12.8 1.5 L -14.0 -10.8 L -6.6 -5.4 L 0 -15.0 L 6.6 -5.4 L 14.0 -10.8 L 12.8 1.5 Q 0 4.6 -12.8 1.5 Z', { gradient: makeTone(colors.primary, 0.2, 0.22), stroke: ink, strokeWidth: SW }),
      path('M -12.6 -1.0 Q 0 2.0 12.6 -1.0 L 12.8 1.6 Q 0 4.8 -12.8 1.6 Z', { fill: darken(colors.primary, 0.16), stroke: ink, strokeWidth: SW_INNER }),
      circle(-14.0, -11.6, 2.0, { radialGradient: makePlushOrb(colors.primary, 0.32, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.8 }),
      circle(0, -15.8, 2.3, { radialGradient: makePlushOrb(colors.primary, 0.34, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.8 }),
      circle(14.0, -11.6, 2.0, { radialGradient: makePlushOrb(colors.primary, 0.32, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.8 }),
      poly('0,-7.4 2.8,-3.6 0,-0.2 -2.8,-3.6', { radialGradient: makePlushOrb(colors.accent, 0.38, 0.22, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW_INNER }),
      circle(-0.7, -4.6, 0.65, { fill: HIGHLIGHT, opacity: 0.85, skipInSilhouette: true }),
      circle(-7.4, -1.8, 1.8, { radialGradient: makePlushOrb(colors.secondary, 0.3, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW_INNER }),
      circle(7.4, -1.8, 1.8, { radialGradient: makePlushOrb(colors.secondary, 0.3, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW_INNER }),
      rim('M -3.5 -9.0 L -1.2 -12.5', { strokeWidth: 1.6, opacity: 0.72 }),
    ]),
  }),
  /* 9. PARTY CONE (Restyled Cozy Confetti Vintage) ------------------------- */
  defineCosmetic({
    id: 'party_cone', name: 'Party Cone', slot: 'hat', category: 'Festive', icon: 'delapouite/party-popper',
    tagline: 'Every match is your cozy birthday.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('confetti_rose', 'Dusty Confetti', '#C96D7C', '#EFC963', '#6E9B92'),
      swatch('sky_fiesta', 'Sky Fiesta', '#698EB5', '#E39754', '#F2E5CA'),
      swatch('sage_sorbet', 'Sage Sorbet', '#6F9888', '#F7EFE0', '#D46E64'),
    ],
    renderBack: hatLayer((colors, ink) => [
      path('M -8 -1 C -14 1, -17 4, -19 8 C -15 7, -12 4, -9 2 Z', { fill: colors.accent, stroke: ink, strokeWidth: 1.8 }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -11.0 2.2 Q 0 6.2 11.0 2.2 Q 0 4.0 -11.0 2.2 Z', 0.22),
        path('M -10.8 1.2 L 0 -17.8 L 10.8 1.2 Q 0 4.4 -10.8 1.2 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
        path('M -7.5 -4.6 Q 0 -2.2 7.5 -4.6 L 5.6 -8.0 Q 0 -5.8 -5.6 -8.0 Z', { fill: colors.accent, stroke: ink, strokeWidth: SW_FINE }),
        circle(-3.8, -1.2, 1.7, { fill: colors.secondary, skipInSilhouette: true }),
        circle(3.9, -1.4, 1.7, { fill: colors.secondary, skipInSilhouette: true }),
        circle(0.2, -11.0, 1.5, { fill: colors.secondary, skipInSilhouette: true }),
        path('M -11.8 1.4 Q -8.5 4.8 -5.4 2.4 Q -2.6 5.2 0 2.8 Q 2.6 5.2 5.4 2.4 Q 8.5 4.8 11.8 1.4 Q 10.2 -0.4 8.5 0.6 Q 0 2.8 -8.5 0.6 Q -10.2 -0.4 -11.8 1.4 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: 2.0 }),
        circle(0, -18.2, 3.4, { radialGradient: makePlushOrb(colors.secondary, 0.22, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 2.0 }),
        rim('M -6.2 -6.2 L -2.0 -14.2', { strokeWidth: 1.8, opacity: 0.5 }),
      ], 'translate(0.5 0.5) rotate(5)'),
    ]),
  }),
  /* 10. RUBBER DUCK PERCH (Restyled Cozy Bath Toy) ------------------------- */
  defineCosmetic({
    id: 'rubber_duck_perch', name: 'Rubber Duck Perch', slot: 'hat', category: 'Silly Classics', icon: 'delapouite/plastic-duck',
    tagline: 'Squeaks warmly whenever you spot a match.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('bath_classic', 'Bath Classic', '#EFC959', '#DF813D', '#A9CEE0'),
      swatch('mallard_sage', 'Pond Mallard', '#639482', '#E5B952', '#E5EFEF'),
      swatch('rose_duckling', 'Blush Duckling', '#E59AA8', '#E29252', '#F2DE95'),
    ],
    renderBack: hatLayer((colors, ink) => [
      ellipse(-0.5, 0.6, 10.8, 3.0, { fill: colors.accent, stroke: ink, strokeWidth: 2.0 }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      ellipse(-0.2, 2.2, 9.2, 2.1, { fill: INK, opacity: 0.22, skipInSilhouette: true }),
      path('M -11.8 -6.4 C -9.6 -3.8, -10.2 1.4, -1.8 2.0 C 6.6 2.5, 11.2 -0.8, 10.2 -6.2 C 9.4 -10.2, 3.6 -9.2, -2.2 -8.4 C -7.0 -7.6, -10.2 -10.0, -11.8 -6.4 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
      circle(4.2, -11.6, 5.6, { radialGradient: makePlushOrb(colors.primary, 0.24, 0.22, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW }),
      path('M 2.2 -16.8 Q 3.6 -19.8 5.8 -17.6 Q 6.8 -19.2 7.2 -16.6', { fill: colors.primary, stroke: ink, strokeWidth: 1.9 }),
      path('M 8.6 -12.8 C 12.8 -13.2, 14.5 -11.4, 14.0 -9.6 C 13.4 -8.0, 9.8 -8.2, 8.0 -9.6 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: 2.0 }),
      path('M -6.2 -4.8 C -2.6 -7.0, 3.0 -6.2, 4.0 -3.0 C 4.6 -0.4, -1.8 1.0, -6.2 -1.6 Z', { fill: lighten(colors.primary, 0.16), stroke: ink, strokeWidth: SW_INNER }),
      circle(6.4, -12.4, 1.5, { fill: ink, skipInSilhouette: true }),
      circle(6.8, -12.9, 0.55, { fill: HIGHLIGHT, skipInSilhouette: true }),
      ellipse(4.4, -9.8, 1.5, 0.9, { fill: '#E68F88', opacity: 0.72, skipInSilhouette: true }),
      circle(-9.2, 1.2, 2.1, { radialGradient: makePlushOrb(HIGHLIGHT, 0.2, 0.14, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW_INNER }),
      circle(8.8, 1.0, 1.8, { radialGradient: makePlushOrb(HIGHLIGHT, 0.2, 0.14, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW_INNER }),
      rim('M 1.0 -14.6 C 2.2 -15.8, 4.5 -16.0, 5.8 -15.2', { strokeWidth: 1.7, opacity: 0.7 }),
    ]),
  }),
  /* 11. WIZARD HAT (Restyled Dusty Indigo Arcane Felt) --------------------- */
  defineCosmetic({
    id: 'wizard_hat', name: 'Wizard Hat', slot: 'hat', category: 'Fantasy', icon: 'lorc/crystal-shine',
    tagline: 'Cozy star-stitched felt for +100% arcane pattern vision.', physics: 'flowing', previewEmotion: 'aha_hint',
    swatches: [
      swatch('astral_indigo', 'Starlight Felt', '#4E4B78', '#E6BC52', '#639B8F'),
      swatch('forest_sage', 'Woodland Sage', '#4C6B5B', '#EBC863', '#D8834E'),
      swatch('crimson_archmage', 'Bramble Cloak', '#873E3D', '#EED078', '#80A9BF'),
    ],
    renderBack: hatLayer((colors, ink) => [
      ellipse(0, 1.5, 21.5, 5.5, { fill: darken(colors.primary, 0.3), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -18.5 2.0 C -11.5 7.4, 11.5 7.4, 18.5 2.0 C 11.5 5.2, -11.5 5.2, -18.5 2.0 Z', 0.24),
      path('M -21.5 1.2 C -14.5 6.0, 14.5 6.2, 21.5 1.2 C 19 -1.8, 12.8 -1.8, 11.4 -1.2 L -11.4 -1.2 C -12.8 -1.8, -19 -1.8, -21.5 1.2 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
      path('M -12.0 -0.4 C -11.0 -8.8, -6.5 -16.8, -10.5 -20.2 C -4.5 -19.2, 3.5 -15.0, 12.0 -0.4 Q 0 3.0 -12.0 -0.4 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: SW }),
      path('M -11.6 -3.8 Q 0 -0.6 11.6 -3.8 L 12.0 -0.4 Q 0 2.8 -12.0 -0.4 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: SW_INNER }),
      poly('0,-4.4 3.0,-1.4 0,1.6 -3.0,-1.4', { radialGradient: makePlushOrb(colors.accent, 0.38, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: SW_INNER }),
      circle(-0.7, -2.2, 0.65, { fill: HIGHLIGHT, opacity: 0.85, skipInSilhouette: true }),
      star(-3.8, -9.8, 2.7, 1.2, { tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: SW_FINE, skipInSilhouette: true }),
      sparkle(4.0, -7.5, 2.0, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      line(-10.2, -19.8, -12.0, -15.0, colors.secondary, SW_INNER),
      star(-12.2, -14.0, 2.5, 1.1, { tips: 5, fill: colors.secondary, stroke: ink, strokeWidth: SW_FINE }),
      rim('M -8.8 -6.2 C -8.2 -11.2, -7.8 -15.2, -8.8 -17.6', { strokeWidth: 1.8, opacity: 0.48 }),
    ]),
  }),
  /* 12. CHEF TOQUE (Restyled Warm Linen Bakery Hat) ------------------------ */
  defineCosmetic({
    id: 'chef_toque', name: 'Chef Toque', slot: 'hat', category: 'Craft & Career', icon: 'lorc/fluffy-cloud',
    tagline: 'Baking warm 5-star match combos fresh from the oven.', physics: 'bouncy', previewEmotion: 'confident',
    swatches: [
      swatch('bistro_linen', 'Warm Bistro', '#F8F2E6', '#B54B3E', '#E9C358'),
      swatch('pastry_blush', 'Pastry Blush', '#F9ECEC', '#C96D7C', '#EED078'),
      swatch('espresso_chef', 'Espresso Chef', '#494240', '#D98146', '#F7EFE0'),
    ],
    renderBack: hatLayer((colors, ink) => [
      circle(-7.5, -9.5, 6.4, { fill: darken(colors.primary, 0.14), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -11.8 2.2 Q 0 6.2 11.8 2.2 Q 0 4.0 -11.8 2.2 Z', 0.22),
      path('M -11.5 -4.0 C -16.8 -6.6, -16.4 -14.8, -8.8 -15.4 C -6.0 -20.2, 6.0 -20.2, 8.8 -15.4 C 16.4 -14.8, 16.8 -6.6, 11.5 -4.0 Z', { gradient: makeTone(colors.primary, 0.08, 0.14), stroke: ink, strokeWidth: SW }),
      strokePath('M -5.2 -5.5 C -5.8 -9.2, -5.5 -12.2, -4.0 -14.4 M 5.2 -5.5 C 5.8 -9.2, 5.5 -12.2, 4.0 -14.4 M 0 -5.6 L 0 -15.0', darken(colors.primary, 0.26), SW_INNER, { skipInSilhouette: true }),
      path('M -11.8 -5.4 Q 0 -2.8 11.8 -5.4 L 12.2 1.8 Q 0 4.8 -12.2 1.8 Z', { gradient: makeTone(colors.primary, 0.06, 0.16), stroke: ink, strokeWidth: SW }),
      path('M -12.0 -0.8 Q 0 2.0 12.0 -0.8 L 12.2 1.8 Q 0 4.8 -12.2 1.8 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: SW_INNER }),
      star(0, -1.8, 2.6, 1.2, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: SW_FINE }),
      rim('M -10.2 -12.5 C -8.0 -16.2, -4.0 -17.8, 0.4 -17.8', { strokeWidth: 2.0, opacity: 0.65 }),
    ]),
  }),
  /* 13. FROG BUCKET HAT (Restyled Muted Matcha Frog #10 Palette!) ---------- */
  defineCosmetic({
    id: 'frog_bucket_hat', name: 'Frog Bucket Hat', slot: 'hat', category: 'Critter Cute', icon: 'lorc/frog',
    tagline: 'Floppy matcha street hat with two sleepy frog eyes.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('pond_matcha', 'Pond Matcha', '#8AB07D', '#F9F3E4', '#E68F88'),
      swatch('strawberry_milk', 'Strawberry Frog', '#DF969E', '#F9F3E4', '#EFC963'),
      swatch('misty_teal', 'Raindrop Sage', '#72A59E', '#F9F3E4', '#E09259'),
    ],
    renderBack: hatLayer((colors, ink) => [
      path('M -19.5 3.6 C -17.0 -4.2, 17.0 -4.2, 19.5 3.6 Q 0 7.0 -19.5 3.6 Z', { fill: darken(colors.primary, 0.28), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -18.2 3.8 Q 0 9.0 18.2 3.8 Q 0 6.4 -18.2 3.8 Z', 0.24),
      circle(-7.2, -11.8, 4.8, { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
      circle(7.2, -11.8, 4.8, { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
      path('M -13.5 -1.0 L -12.0 -10.2 C -11.4 -12.8, 11.4 -12.8, 12.0 -10.2 L 13.5 -1.0 Q 0 2.4 -13.5 -1.0 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
      path('M -19.5 3.4 C -16.8 -1.4, -14.2 -1.8, -13.5 -1.0 Q 0 2.4 13.5 -1.0 C 14.2 -1.8, 16.8 -1.4, 19.5 3.4 Q 0 7.6 -19.5 3.4 Z', { gradient: makeTone(colors.primary, 0.12, 0.22), stroke: ink, strokeWidth: SW }),
      strokePath('M -15.8 2.4 Q 0 5.4 15.8 2.4', darken(colors.primary, 0.34), SW_FINE, { dashArray: '3 2.5', skipInSilhouette: true }),
      circle(-7.2, -12.0, 2.9, { fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER, skipInSilhouette: true }),
      circle(7.2, -12.0, 2.9, { fill: colors.secondary, stroke: ink, strokeWidth: SW_INNER, skipInSilhouette: true }),
      circle(-7.2, -12.0, 1.4, { fill: ink, skipInSilhouette: true }),
      circle(7.2, -12.0, 1.4, { fill: ink, skipInSilhouette: true }),
      circle(-6.7, -12.5, 0.45, { fill: HIGHLIGHT, skipInSilhouette: true }),
      circle(7.7, -12.5, 0.45, { fill: HIGHLIGHT, skipInSilhouette: true }),
      strokePath('M -3.8 -5.4 Q 0 -2.6 3.8 -5.4', ink, SW_INNER, { skipInSilhouette: true }),
      ellipse(-7.2, -5.2, 2.1, 1.1, { fill: colors.accent, opacity: 0.78, skipInSilhouette: true }),
      ellipse(7.2, -5.2, 2.1, 1.1, { fill: colors.accent, opacity: 0.78, skipInSilhouette: true }),
    ]),
  }),
  /* 14. COWBOY HAT (Restyled Warm Saddle Leather) -------------------------- */
  defineCosmetic({
    id: 'cowboy_hat', name: 'Cowboy Hat', slot: 'hat', category: 'Adventure', icon: 'delapouite/cowboy-holster',
    tagline: 'Coziest match-slinger in the tabletop west.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('saddle_tan', 'Saddle Leather', '#A66A3E', '#5B3B28', '#E9C358'),
      swatch('dusty_rodeo', 'Dusty Rodeo', '#CC7482', '#F6EEE0', '#EED078'),
      swatch('midnight_ranger', 'Trail Charcoal', '#49474A', '#B04A3D', '#E9C358'),
    ],
    renderBack: hatLayer((colors, ink) => [
      path('M -22.0 -3.2 C -18.5 4.4, 18.5 4.4, 22.0 -3.2 C 16.8 -1.4, -16.8 -1.4, -22.0 -3.2 Z', { fill: darken(colors.primary, 0.3), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -18.5 0.4 C -12.0 6.8, 12.0 6.8, 18.5 0.4 C 12.0 4.4, -12.0 4.4, -18.5 0.4 Z', 0.24),
      path('M -12.4 -1.0 C -12.0 -11.0, -7.8 -15.4, -4.2 -14.8 C -1.4 -14.2, -0.8 -12.4, 0 -12.4 C 0.8 -12.4, 1.4 -14.2, 4.2 -14.8 C 7.8 -15.4, 12.0 -11.0, 12.4 -1.0 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
      path('M -12.4 -4.2 Q 0 -1.6 12.4 -4.2 L 12.6 -0.6 Q 0 2.2 -12.6 -0.6 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: SW_INNER }),
      path('M -22.2 -3.2 C -17.8 3.8, -7.5 5.2, 0 4.8 C 7.5 5.2, 17.8 3.8, 22.2 -3.2 C 19.2 0.4, 12.8 0.6, 12.4 -0.6 Q 0 2.2 -12.4 -0.6 C -12.8 0.6, -19.2 0.4, -22.2 -3.2 Z', { gradient: makeTone(colors.primary, 0.16, 0.2), stroke: ink, strokeWidth: SW }),
      star(0, -2.2, 3.6, 1.6, { tips: 5, gradient: makeTone(colors.accent, 0.28, 0.18), stroke: ink, strokeWidth: SW_INNER }),
      rim('M -8.6 -10.2 C -7.0 -13.0, -4.8 -13.4, -3.2 -13.0', { strokeWidth: 1.8, opacity: 0.48 }),
    ]),
  }),
  /* 15. GOLDEN HALO (Restyled Warm Sunlit Gold) ---------------------------- */
  defineCosmetic({
    id: 'golden_halo', name: 'Golden Halo', slot: 'hat', category: 'Celestial', icon: 'lorc/spiked-halo',
    tagline: '100% innocent plushie. Probably.', physics: 'floating', previewEmotion: 'heal_bliss', animatedMode: 'bob_float',
    swatches: [
      swatch('sunlit_gold', 'Honey Gold', '#EFC95A', '#F8E7A8', HIGHLIGHT),
      swatch('misty_sky', 'Cloud Aura', '#8BC2D4', '#CEE7EF', HIGHLIGHT),
      swatch('sakura_blush', 'Sakura Aura', '#E29AA8', '#F6D6DC', HIGHLIGHT),
    ],
    renderBack: hatLayer((colors, ink) => [
      ellipse(0, -10.2, 21.0, 9.0, { radialGradient: radGrad(0.5, 0.5, 0.5, [
        { offset: 0, color: colors.secondary, opacity: 0.55 },
        { offset: 0.55, color: colors.secondary, opacity: 0.28 },
        { offset: 1, color: colors.secondary, opacity: 0 },
      ]), skipInSilhouette: true }),
      strokePath('M -14.5 -10.2 A 14.5 4.2 0 0 1 14.5 -10.2', ink, 6.0),
      strokePath('M -14.5 -10.2 A 14.5 4.2 0 0 1 14.5 -10.2', darken(colors.primary, 0.12), 3.1),
    ], 0.8),
    renderFront: hatLayer((colors, ink) => [
      strokePath('M -14.5 -10.2 A 14.5 4.2 0 0 0 14.5 -10.2', ink, 6.2),
      strokePath('M -14.5 -10.2 A 14.5 4.2 0 0 0 14.5 -10.2', colors.primary, 3.2),
      strokePath('M -10.0 -8.2 Q -2.5 -7.0 4.5 -7.6', colors.accent, 1.4, { opacity: 0.85, skipInSilhouette: true }),
    ], 0.8),
    animatedAnchor: (sockets) => hatLocalToWorld(sockets, 0, -9.4),
    renderAnimated: hatLayer((colors, ink) => [
      sparkle(-16.5, -13.8, 2.6, { fill: colors.accent, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
      sparkle(16.2, -7.2, 2.1, { fill: colors.accent, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
    ], 0.8),
  }),
  /* 16. VIKING HELM (Restyled Pewter & Warm Ivory Horns) ------------------- */
  defineCosmetic({
    id: 'viking_helm', name: 'Viking Helm', slot: 'hat', category: 'Fantasy', icon: 'lorc/checked-shield',
    tagline: 'Cozy iron dome forged for fearless tabletop raids.', physics: 'rigid', previewEmotion: 'fired_up',
    swatches: [
      swatch('iron_raider', 'Weathered Pewter', '#8D99A6', '#F5EFE2', '#DFB654'),
      swatch('valkyrie_gold', 'Bronze Valkyrie', '#CE964A', '#F5EFE2', '#AD483D'),
      swatch('charcoal_nord', 'Hearthstone Iron', '#4F535C', '#EAE3D5', '#62988E'),
    ],
    renderBack: hatLayer((colors, ink) => [
      path('M -11.5 -3.0 C -19.2 -3.8, -23.0 -11.0, -19.8 -19.2 C -18.2 -14.2, -15.2 -11.2, -10.0 -9.4 Z', { gradient: makeTone(colors.secondary, 0.08, 0.18), stroke: ink, strokeWidth: SW }),
      path('M 11.5 -3.0 C 19.2 -3.8, 23.0 -11.0, 19.8 -19.2 C 18.2 -14.2, 15.2 -11.2, 10.0 -9.4 Z', { gradient: makeTone(colors.secondary, 0.08, 0.18), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -13.6 2.8 Q 0 6.8 13.6 2.8 Q 0 4.8 -13.6 2.8 Z', 0.24),
      ellipse(-11.8, -6.4, 2.5, 3.8, { gradient: makeTone(colors.accent, 0.2, 0.2), stroke: ink, strokeWidth: SW_INNER, transform: 'rotate(18 -11.8 -6.4)' }),
      ellipse(11.8, -6.4, 2.5, 3.8, { gradient: makeTone(colors.accent, 0.2, 0.2), stroke: ink, strokeWidth: SW_INNER, transform: 'rotate(-18 11.8 -6.4)' }),
      path('M -14.2 2.2 C -14.6 -9.4, -8.0 -14.0, 0 -14.0 C 8.0 -14.0, 14.6 -9.4, 14.2 2.2 Q 0 5.0 -14.2 2.2 Z', { gradient: makeTone(colors.primary, 0.22, 0.26), stroke: ink, strokeWidth: SW }),
      path('M -2.3 -13.9 L 2.3 -13.9 L 2.7 3.0 L -2.7 3.0 Z', { gradient: makeTone(colors.accent), stroke: ink, strokeWidth: SW_INNER }),
      path('M -14.4 -0.4 Q 0 2.6 14.4 -0.4 L 14.2 2.6 Q 0 5.4 -14.2 2.6 Z', { gradient: makeTone(colors.accent), stroke: ink, strokeWidth: SW_INNER }),
      circle(-8.8, 1.6, 1.0, { fill: ink, skipInSilhouette: true }),
      circle(0, 2.4, 1.1, { fill: ink, skipInSilhouette: true }),
      circle(8.8, 1.6, 1.0, { fill: ink, skipInSilhouette: true }),
      rim('M -9.8 -7.8 C -8.0 -10.8, -5.2 -11.8, -3.2 -12.0', { strokeWidth: 1.8, opacity: 0.6 }),
    ]),
  }),
  /* 17. SPROUT LEAF (Restyled Warm Botanical Mochi Sprout) ----------------- */
  defineCosmetic({
    id: 'sprout_leaf', name: 'Sprout Leaf', slot: 'hat', category: 'Nature', icon: 'lorc/sprout',
    tagline: 'Freshly watered and peacefully thriving.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('spring_sprout', 'Garden Sage', '#739D5B', '#4E703E', '#F6E8A6'),
      swatch('autumn_maple', 'Autumn Spice', '#DF8745', '#8E4F26', HIGHLIGHT),
      swatch('sakura_bud', 'Blossom Petal', '#E097A4', '#5E8878', HIGHLIGHT),
      swatch('sunlit_clover', 'Sunlit Gold', '#E6BA4E', '#9E7422', HIGHLIGHT),
    ],
    renderBack: hatLayer((colors, ink) => [
      ellipse(0, 0.5, 3.8, 1.6, { fill: colors.secondary, stroke: ink, strokeWidth: 1.8 }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      ellipse(0, 1.1, 4.4, 1.4, { fill: INK, opacity: 0.22, skipInSilhouette: true }),
      strokePath('M 0 0.6 C -0.8 -4.8, 0.4 -9.6, 1.2 -12.6', ink, 4.6),
      strokePath('M 0 0.6 C -0.8 -4.8, 0.4 -9.6, 1.2 -12.6', colors.secondary, 2.2),
      path('M 1.0 -11.8 C 4.8 -18.8, 14.0 -19.8, 15.8 -12.6 C 12.4 -8.2, 5.2 -8.6, 1.0 -11.8 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SW }),
      strokePath('M 2.2 -12.0 Q 8.4 -14.6 13.4 -12.8', colors.secondary, SW_FINE, { skipInSilhouette: true }),
      path('M 0.6 -11.2 C -2.6 -17.0, -11.0 -17.6, -12.6 -11.4 C -9.6 -7.6, -3.2 -8.0, 0.6 -11.2 Z', { gradient: makeTone(colors.primary, 0.14, 0.24), stroke: ink, strokeWidth: SW }),
      strokePath('M -0.4 -11.4 Q -6.0 -13.6 -10.2 -11.8', colors.secondary, SW_FINE, { skipInSilhouette: true }),
      circle(9.8, -15.2, 1.5, { radialGradient: makePlushOrb(colors.accent, 0.3, 0.12, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
    ]),
  }),
  /* 18. FLOPPY BUNNY EARS (1-1 Dozy Bunny Inspired Hat) -------------------- */
  defineCosmetic({
    id: 'bunny_ears_headband', name: 'Floppy Bunny Ears', slot: 'hat', category: 'Critter Inspired', icon: 'delapouite/rabbit',
    tagline: 'Plush meadow rabbit ears — one perked up, one dozing softly.', physics: 'bouncy', previewEmotion: 'pet_blush',
    swatches: [
      swatch('dozy_cream', 'Dozy Cream', '#F3E8D6', '#E6A0A6', '#E9C358'),
      swatch('cocoa_lop', 'Cocoa Lop', '#A47858', '#E5B2AA', '#75A27B'),
      swatch('blossom_bunny', 'Blossom Plush', '#E5B6C0', '#FFF2EE', '#E9C358'),
      swatch('meadow_slate', 'Mist Bunny', '#8EA4B8', '#E9C4C8', '#F2DE98'),
    ],
    renderBack: hatLayer((colors, ink) => [
      strokePath('M -14.2 1.8 C -12.6 -3.8, 12.6 -3.8, 14.2 1.8', ink, 4.0, { lineCap: 'round' }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      ellipse(0, 1.5, 14.2, 2.0, { fill: INK, opacity: 0.16, skipInSilhouette: true }),
      path('M -14.8 1.6 C -11.4 -4.6, 11.4 -4.6, 14.8 1.6 C 11.0 -1.0, -11.0 -1.0, -14.8 1.6 Z', { gradient: makeTone(colors.accent, 0.2, 0.18), stroke: ink, strokeWidth: 2.0 }),
      path('M -9.4 -1.2 C -12.4 -9.6, -12.0 -20.8, -6.8 -22.2 C -2.2 -23.0, -1.6 -11.6, -3.4 -1.8 Z', { gradient: makeTone(colors.primary, 0.18, 0.16), stroke: ink, strokeWidth: SW }),
      path('M -8.0 -3.6 C -9.6 -9.8, -9.2 -17.4, -6.6 -18.2 C -4.2 -18.8, -4.0 -10.8, -5.0 -3.8 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW_FINE, skipInSilhouette: true }),
      path('M 3.6 -1.8 C 4.4 -11.4, 8.6 -19.0, 14.2 -16.8 C 19.6 -14.6, 20.6 -6.2, 16.2 -4.0 C 13.4 -2.6, 10.6 -7.4, 8.6 -1.2 Z', { gradient: makeTone(colors.primary, 0.16, 0.2), stroke: ink, strokeWidth: SW }),
      path('M 9.6 -10.4 C 12.6 -13.6, 16.4 -11.8, 15.8 -7.4 C 14.4 -6.0, 11.4 -7.8, 9.6 -10.4 Z', { fill: colors.secondary, stroke: ink, strokeWidth: SW_FINE, skipInSilhouette: true }),
      circle(0, -1.6, 2.3, { radialGradient: makePlushOrb(colors.accent, 0.34, 0.2, { cx: 0.38, cy: 0.34, fx: 0.3, fy: 0.26 }), stroke: ink, strokeWidth: 1.3 }),
      circle(0, -1.6, 0.9, { fill: HIGHLIGHT, skipInSilhouette: true }),
      rim('M -9.2 -17.6 C -10.2 -13.8, -10.0 -9.4, -8.8 -5.4', { strokeWidth: 1.6, opacity: 0.55 }),
    ]),
  }),
  ...ALIEN_HATS_A,
  ...ALIEN_HATS_B,
];

export const HATS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(HATS);
