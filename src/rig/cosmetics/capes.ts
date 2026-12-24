import { ALIEN_CAPES } from './alienCapes';
import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, defineCosmetic, indexById, swatch } from '../shapeDsl';

export const CAPES: readonly CosmeticItemDef[] = [
  /* 1. HERO CAPE ----------------------------------------------------------- */
  defineCosmetic({
    id: 'hero_cape', name: 'Hero Cape', slot: 'cape', category: 'Heroic', icon: 'lorc/comet-spark',
    tagline: 'Billows dramatically on both flanks even indoors.', physics: 'flowing', previewEmotion: 'victory_proud',
    swatches: [
      swatch('crimson_hero', 'Storybook Crimson', '#B3493D', '#853027', '#E9C358'),
      swatch('royal_plum', 'Royal Plum', '#6E5184', '#4C365E', '#EED078'),
      swatch('sage_vanguard', 'Forest Vanguard', '#4D786B', '#34544A', '#DF9550'),
      swatch('charcoal_knight', 'Charcoal Cloak', '#3C3F4A', '#262830', '#83B4CE'),
    ],
  }),
  /* 2. FAIRY WINGS --------------------------------------------------------- */
  defineCosmetic({
    id: 'fairy_wings', name: 'Fairy Wings', slot: 'cape', category: 'Fantasy', icon: 'delapouite/sparkles',
    tagline: 'Pastel storybook butterfly wings dusted with shimmer.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('pixie_aqua', 'Pastel Aqua', '#97CBD2', '#E2A0AA', '#F5E4A4'),
      swatch('monarch_honey', 'Monarch Honey', '#EBC263', '#DC8668', HIGHLIGHT),
      swatch('lavender_mist', 'Lavender Fairy', '#C5B0D8', '#9AC0D8', '#F5E4A4'),
    ],
  }),
  /* 3. JET PACK ------------------------------------------------------------ */
  defineCosmetic({
    id: 'jet_pack', name: 'Jet Pack', slot: 'cape', category: 'Sci-Fi', icon: 'lorc/fireball',
    tagline: 'Twin retro tin thrusters for supersonic match streaks.', physics: 'rigid', previewEmotion: 'fired_up',
    swatches: [
      swatch('retro_rocket', 'Retro Tin', '#BEC6CE', '#B84D40', '#EFC959'),
      swatch('star_ranger', 'Star Ranger', '#F3EFE6', '#4F7A6E', '#83B4CE'),
      swatch('gold_turbo', 'Brass Turbo', '#E2B652', '#5E436B', '#E38A4B'),
    ],
  }),
  /* 4. ANGEL WINGS --------------------------------------------------------- */
  defineCosmetic({
    id: 'angel_wings', name: 'Angel Wings', slot: 'cape', category: 'Celestial', icon: 'lorc/angel-wings',
    tagline: 'Plush ivory feathers lifting pure-hearted mochis.', physics: 'floating', previewEmotion: 'phew_relief',
    swatches: [
      swatch('ivory_seraph', 'Ivory Seraph', '#FBF5E8', '#DFD4C2', '#E9C358'),
      swatch('honey_seraph', 'Honey Gold', '#F6E4A8', '#DFB654', HIGHLIGHT),
      swatch('raven_midnight', 'Charcoal Raven', '#494E5A', '#2E323B', '#8BBCD2'),
    ],
  }),
  /* 5. STAR BACKPACK ------------------------------------------------------- */
  defineCosmetic({
    id: 'star_backpack', name: 'Star Backpack', slot: 'cape', category: 'Adventure', icon: 'lorc/swap-bag',
    tagline: 'Cozy hiker rucksack packed with snacks & lucky clovers.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('camp_denim', 'Campfire Denim', '#5D80A6', '#D98648', '#EFC959'),
      swatch('berry_scout', 'Berry Scout', '#C46C7B', '#F4ECDE', '#EED078'),
      swatch('meadow_pack', 'Forest Hiker', '#56785E', '#A87343', '#EFC959'),
    ],
  }),
  /* 6. COZY SCARF TAILS ---------------------------------------------------- */
  defineCosmetic({
    id: 'cozy_scarf_tails', name: 'Cozy Scarf Tails', slot: 'cape', category: 'Cozy & Bright', icon: 'lorc/feather',
    tagline: 'Fluttering striped wool tails catching autumn breezes.', physics: 'flowing', previewEmotion: 'pet_blush',
    swatches: [
      swatch('cranberry_gold', 'Cranberry & Gold', '#B34C3E', '#E9C358', '#F6EEE0'),
      swatch('winter_pine', 'Winter Pine', '#4D786B', '#F6EEE0', '#DF904F'),
      swatch('lavender_knit', 'Lavender Wool', '#7B6494', '#F2DCE4', '#F8F2E6'),
    ],
  }),
  /* 7. LILY PAD CLOAK (1-3 Clover Frog Inspired Cape) ---------------------- */
  defineCosmetic({
    id: 'lily_pad_cloak', name: 'Lily Pad Cloak', slot: 'cape', category: 'Critter Inspired', icon: 'lorc/vine-leaf',
    tagline: 'Broad pond-leaf mantle clasped with a blooming pink water lily.', physics: 'flowing', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('pond_lily', 'Pond Lily', '#5E9462', '#3E6B45', '#E397A8'),
      swatch('autumn_lotus', 'Autumn Lotus', '#C47C46', '#8A5026', '#F5E4A4'),
      swatch('twilight_reed', 'Twilight Reed', '#4D7E87', '#31575F', '#EBB6B8'),
      swatch('blossom_pad', 'Lotus Mist', '#8F708E', '#614761', '#F4DF95'),
    ],
  }),
  /* 8. CLOVER FROG PACK (1-3 Clover Frog Inspired Backpack) ---------------- */
  defineCosmetic({
    id: 'pond_frog_pack', name: 'Meadow Frog Pack', slot: 'cape', category: 'Meadow Style', icon: 'lorc/frog',
    tagline: 'Chubby plush frog satchel whose big eyes peek over your shoulders.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('clover_frog', 'Meadow Clover', '#6D9E60', '#F5EBD6', '#E5949A'),
      swatch('sunny_dart', 'Sunny Dart', '#E5B24C', '#FFF6E4', '#C96352'),
      swatch('berry_tadpole', 'Berry Frog', '#C67482', '#FDF3EC', '#E9C358'),
      swatch('pond_denim', 'Pond Slate', '#5A82A0', '#F4EFE4', '#8CC4A8'),
    ],
  }),
  ...ALIEN_CAPES,
];

export const CAPES_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(CAPES);
