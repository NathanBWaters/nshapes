import { ALIEN_PROPS } from './alienProps';
import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, SW_FINE, SW_INNER, circle, defineCosmetic, ellipse, group, indexById, lighten, line,
  makePlushOrb, makeTone, path, poly, propLayer, radGrad, rect, rim, sparkle, star, strokePath,
  swatch,
} from '../shapeDsl';

const SWP = 2.3;

export const PROPS: readonly CosmeticItemDef[] = [
  /* 1. FOAM FINGER --------------------------------------------------------- */
  defineCosmetic({
    id: 'foam_finger', name: 'Foam Finger', slot: 'prop', category: 'Fan Gear', icon: 'delapouite/hand-ok',
    tagline: 'Certified #1 cozy match-finding champion!', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('stadium_red', 'Vintage Red', '#C45345', '#F8F2E6', '#E9C358'),
      swatch('team_denim', 'Home Team Blue', '#567B9E', '#F8F2E6', '#E9C358'),
      swatch('tabletop_sage', 'NShapes Sage', '#5D9186', '#F8F2E6', '#DF904F'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        path('M -6.4 -5.0 C -10.2 -6.2, -10.4 -1.4, -6.2 -0.6 Z', { gradient: makeTone(colors.primary, 0.14, 0.24), stroke: ink, strokeWidth: 2.1 }),
        path('M -6.6 1.6 L -7.0 -8.2 C -7.0 -11.0, -4.4 -12.0, -3.4 -10.6 L -3.4 -21.8 C -3.4 -25.2, 2.2 -25.2, 2.2 -21.8 L 2.2 -11.4 C 4.2 -12.0, 5.8 -10.8, 5.8 -8.8 C 7.6 -8.8, 8.8 -7.4, 8.4 -5.4 C 9.8 -4.8, 9.8 -2.2, 8.0 -0.8 L 7.0 1.6 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: SWP }),
        strokePath('M 2.2 -10.0 L 2.2 -6.4 M 5.2 -8.4 L 5.0 -5.4', ink, SW_INNER, { lineCap: 'round', skipInSilhouette: true }),
        strokePath('M -4.4 -6.6 L -1.8 -6.6 M -4.7 -4.2 L -2.1 -4.2 M -3.6 -7.8 L -4.1 -3.0 M -2.4 -7.8 L -2.9 -3.0', colors.secondary, 1.35, { lineCap: 'round', skipInSilhouette: true }),
        strokePath('M 0.8 -6.6 L 2.7 -7.8 L 2.7 -2.2 M 0.8 -2.2 L 4.5 -2.2', colors.secondary, 1.9, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
        rect(-7.2, -0.2, 14.8, 3.4, { rx: 1.6, gradient: makeTone(colors.accent, 0.24, 0.18), stroke: ink, strokeWidth: 1.9 }),
        strokePath('M -1.4 -21.2 L -1.4 -13.0', lighten(colors.primary, 0.36), 1.5, { lineCap: 'round', opacity: 0.78, skipInSilhouette: true }),
      ], 'translate(0 1.4)'),
    ]),
  }),
  /* 2. MAGIC WAND ---------------------------------------------------------- */
  defineCosmetic({
    id: 'magic_wand', name: 'Magic Wand', slot: 'prop', category: 'Fantasy', icon: 'lorc/crystal-wand',
    tagline: 'Waves away bad draws with warm golden starlight.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('starlight_gold', 'Starlight Gold', '#EFC959', '#6B527F', '#97CBD2'),
      swatch('blossom_fairy', 'Fairy Blossom', '#E29AA8', '#F6EEE0', '#F2DE95'),
      swatch('forest_sage', 'Woodland Staff', '#81B086', '#8A5C3B', '#F5E4A4'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -2.6, 5.4, ink, 4.8),
      line(0, 0, -2.6, 5.4, colors.secondary, 2.4),
    ]),
    renderFront: propLayer((colors, ink) => [
      circle(8.8, -18.0, 10.6, { radialGradient: radGrad(0.5, 0.5, 0.5, [
        { offset: 0, color: colors.primary, opacity: 0.45 },
        { offset: 0.55, color: colors.accent, opacity: 0.2 },
        { offset: 1, color: colors.accent, opacity: 0 },
      ]), skipInSilhouette: true }),
      strokePath('M 2.2 -3.6 C -2.6 -7.2, 10.6 -10.0, 5.4 -14.6', colors.accent, 1.9, { opacity: 0.85, skipInSilhouette: true }),
      line(0, 0, 8.2, -16.8, ink, 5.0),
      line(0, 0, 8.2, -16.8, colors.secondary, 2.5),
      star(8.8, -18.0, 7.2, 3.3, { tips: 5, gradient: makeTone(colors.primary, 0.26, 0.18), stroke: ink, strokeWidth: SWP }),
      circle(8.8, -18.0, 2.0, { radialGradient: makePlushOrb(colors.accent, 0.36, 0.2), stroke: ink, strokeWidth: SW_FINE }),
      sparkle(15.8, -22.8, 2.6, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      sparkle(1.4, -21.4, 2.1, { fill: colors.accent, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
    ]),
  }),
  /* 3. RUBBER CHICKEN ------------------------------------------------------ */
  defineCosmetic({
    id: 'rubber_chicken', name: 'Rubber Chicken', slot: 'prop', category: 'Silly Classics', icon: 'delapouite/pinata',
    tagline: 'BWAAAK! Peak storybook comedic intimidation.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('classic_squawk', 'Classic Squawk', '#EFC959', '#C65143', HIGHLIGHT),
      swatch('blush_chicken', 'Blush Cluck', '#E29AA8', '#EFC959', HIGHLIGHT),
      swatch('golden_rooster', 'Golden Rooster', '#DF9B48', '#4F7A6E', HIGHLIGHT),
    ],
    renderBack: propLayer((colors, ink) => [
      strokePath('M -1 2 L -3.2 6.8 M -1 2 L 0.2 7.0 M 1.4 2 L 3.4 6.4', ink, 2.5),
      strokePath('M -1 2 L -3.2 6.8 M -1 2 L 0.2 7.0 M 1.4 2 L 3.4 6.4', colors.primary, 1.2),
    ]),
    renderFront: propLayer((colors, ink) => [
      path('M -2.0 1.2 C -6.0 -3.2, -5.2 -9.6, 0.2 -11.5 C 3.0 -12.6, 4.8 -16.2, 4.2 -20.2 C 3.8 -23.8, 8.8 -24.4, 10.4 -20.8 C 11.2 -18.2, 8.8 -13.0, 7.6 -9.6 C 9.6 -6.0, 7.6 -0.4, 2.2 1.4 Z', { gradient: makeTone(colors.primary), stroke: ink, strokeWidth: SWP }),
      path('M 4.0 -22.6 C 2.8 -25.8, 5.8 -26.6, 6.6 -24.2 C 7.8 -26.6, 10.4 -25.6, 9.6 -22.4 Z', { fill: colors.secondary, stroke: ink, strokeWidth: 1.7 }),
      path('M 9.6 -21.0 L 16.0 -23.0 L 11.8 -18.8 L 15.8 -16.2 L 9.2 -17.5 Z', { fill: colors.secondary, stroke: ink, strokeWidth: 1.9 }),
      poly('10.5,-19.8 14.4,-20.2 10.5,-18.0', { fill: '#6D231D', skipInSilhouette: true }),
      ellipse(9.4, -16.0, 1.3, 1.8, { fill: colors.secondary, stroke: ink, strokeWidth: 1.3 }),
      circle(7.6, -20.6, 2.1, { fill: colors.accent, stroke: ink, strokeWidth: 1.5, skipInSilhouette: true }),
      circle(8.2, -20.6, 0.9, { fill: ink, skipInSilhouette: true }),
      path('M -1.4 -6.8 C 1.8 -8.4, 4.8 -6.0, 3.5 -3.2 C 2.2 -1.2, -1.4 -2.6, -1.4 -6.8 Z', { fill: lighten(colors.primary, 0.2), stroke: ink, strokeWidth: 1.6 }),
    ]),
  }),
  /* 4. CHAMPION TROPHY ----------------------------------------------------- */
  defineCosmetic({
    id: 'champion_trophy', name: 'Champion Trophy', slot: 'prop', category: 'Royalty', icon: 'lorc/trophy',
    tagline: 'Antique gold proof of unbeaten tabletop mastery.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('grand_gold', 'Antique Gold', '#E6BC52', '#6B462B', HIGHLIGHT),
      swatch('pewter_cup', 'Pewter Cup', '#CFD5DC', '#3E393A', '#83B4CE'),
      swatch('ruby_chalice', 'Crimson Chalice', '#DFAA46', '#8A3832', '#F5E4A4'),
    ],
    renderFront: propLayer((colors, ink) => [
      group([
        strokePath('M -6.2 -18.0 C -11.6 -17.8, -11.4 -10.6, -4.8 -10.4', ink, 4.0),
        strokePath('M -6.2 -18.0 C -11.6 -17.8, -11.4 -10.6, -4.8 -10.4', colors.primary, 1.9),
        strokePath('M 6.2 -18.0 C 11.6 -17.8, 11.4 -10.6, 4.8 -10.4', ink, 4.0),
        strokePath('M 6.2 -18.0 C 11.6 -17.8, 11.4 -10.6, 4.8 -10.4', colors.primary, 1.9),
        rect(-1.8, -7.8, 3.6, 6.0, { fill: colors.primary, stroke: ink, strokeWidth: 1.8 }),
        path('M -5.4 -2.0 L 5.4 -2.0 L 6.4 2.6 L -6.4 2.6 Z', { gradient: makeTone(colors.secondary), stroke: ink, strokeWidth: 2.0 }),
        path('M -7.8 -20.5 L 7.8 -20.5 C 7.8 -11.5, 4.8 -7.6, 0 -7.6 C -4.8 -7.6, -7.8 -11.5, -7.8 -20.5 Z', { gradient: makeTone(colors.primary, 0.22, 0.22), stroke: ink, strokeWidth: SWP }),
        rect(-8.5, -22.2, 17.0, 2.4, { rx: 1.1, fill: lighten(colors.primary, 0.22), stroke: ink, strokeWidth: 1.8 }),
        rim('M -4.8 -18.2 C -4.6 -14.0, -3.4 -11.2, -2.0 -9.8', { strokeWidth: 1.6, opacity: 0.6 }),
        star(0, -14.2, 3.4, 1.5, { tips: 5, fill: colors.accent, stroke: ink, strokeWidth: SW_FINE }),
        sparkle(8.6, -23.8, 2.5, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      ], 'translate(0 -1.5) rotate(6)'),
    ]),
  }),
  /* 5. LOLLIPOP ------------------------------------------------------------ */
  defineCosmetic({
    id: 'lollipop', name: 'Lollipop', slot: 'prop', category: 'Sweet & Cute', icon: 'lorc/flowers',
    tagline: 'Sweet storybook victory on a giant carnival swirl.', physics: 'bouncy', previewEmotion: 'pet_blush',
    swatches: [
      swatch('cherry_swirl', 'Strawberry Cream', '#C95A4E', '#F8F1E3', '#639B8F'),
      swatch('cotton_candy', 'Pastel Candy', '#D88E9B', '#D4E9F0', '#EFC959'),
      swatch('citrus_twist', 'Tangerine Twist', '#E28642', '#F6E8B8', '#C96D7C'),
    ],
    renderBack: propLayer((colors, ink) => [
      line(0, 0, -1.8, 5.0, ink, 4.2),
      line(0, 0, -1.8, 5.0, colors.secondary, 2.1),
    ]),
    renderFront: propLayer((colors, ink) => [
      line(0, 0, 6.2, -13.6, ink, 4.2),
      line(0, 0, 6.2, -13.6, colors.secondary, 2.1),
      poly('3.6,-8.0 -0.6,-10.2 0.7,-5.6', { fill: colors.accent, stroke: ink, strokeWidth: 1.5 }),
      poly('3.6,-8.0 8.4,-8.4 6.6,-4.4', { fill: colors.accent, stroke: ink, strokeWidth: 1.5 }),
      circle(3.8, -7.8, 1.6, { fill: colors.accent, stroke: ink, strokeWidth: 1.3 }),
      circle(7.8, -17.4, 8.1, { radialGradient: makePlushOrb(colors.secondary, 0.14, 0.16), stroke: ink, strokeWidth: SWP }),
      strokePath('M 7.8 -17.4 C 9.6 -17.4, 10.4 -15.6, 9.2 -14.2 C 7.6 -12.6, 4.6 -13.6, 4.0 -16.0 C 3.0 -19.2, 5.6 -22.5, 9.2 -22.6 C 12.8 -22.8, 14.8 -19.4, 13.8 -15.6 C 12.6 -11.8, 8.8 -10.2, 5.0 -11.4', colors.primary, 2.6, { skipInSilhouette: true }),
      strokePath('M 2.8 -19.6 C 3.8 -22.4, 6.6 -23.4, 9.2 -23.0', HIGHLIGHT, 1.9, { opacity: 0.85, skipInSilhouette: true }),
    ]),
  }),
  ...ALIEN_PROPS,
];

export const PROPS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(PROPS);
