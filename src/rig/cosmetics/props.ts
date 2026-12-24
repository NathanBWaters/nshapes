import { ALIEN_PROPS } from './alienProps';
import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, defineCosmetic, indexById, swatch } from '../shapeDsl';

export const PROPS: readonly CosmeticItemDef[] = [
  /* 1. FOAM FINGER --------------------------------------------------------- */
  defineCosmetic({
    id: 'foam_finger', name: 'Foam Finger', slot: 'prop', category: 'Fan Gear', icon: 'delapouite/hand-ok',
    tagline: 'Certified #1 cozy match-finding champion!', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('stadium_red', 'Vintage Red', '#C45345', '#F8F2E6', '#E9C358'),
      swatch('team_denim', 'Home Team Blue', '#567B9E', '#F8F2E6', '#E9C358'),
      swatch('tabletop_sage', 'TrioEvo Sage', '#5D9186', '#F8F2E6', '#DF904F'),
    ],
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
  }),
  ...ALIEN_PROPS,
];

export const PROPS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(PROPS);
