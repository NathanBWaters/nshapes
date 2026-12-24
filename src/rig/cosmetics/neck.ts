import { ALIEN_NECKWEAR } from './alienNeck';
import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, defineCosmetic, indexById, swatch } from '../shapeDsl';

export const NECKWEAR: readonly CosmeticItemDef[] = [
  /* 1. STAR BANDANA (Matches Ref #01 Fox, #06 Pig, #09 Corgi, #10 Frog!) --- */
  defineCosmetic({
    id: 'star_bandana', name: 'Star Bandana', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/flat-star',
    tagline: 'Cozy folded triangle bandana tied with fluttering side tails.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('fox_cocoa', 'Fox Cocoa', '#563D30', '#3F2B21', '#F6EEE0'),
      swatch('corgi_slate', 'Corgi Slate Blue', '#839EC0', '#5E7899', '#839EC0'),
      swatch('terracotta_red', 'Storybook Red', '#B34C3E', '#873328', '#FBF5EA'),
      swatch('woodland_sage', 'Woodland Sage', '#6B8B6C', '#4C664D', '#FBF5EA'),
    ],
  }),
  /* 2. STRIPED FRINGE SCARF (Matches Ref #02 Tiger's Cozy Knit Scarf!) ----- */
  defineCosmetic({
    id: 'striped_fringe_scarf', name: 'Striped Fringe Scarf', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/feather',
    tagline: 'Cozy stitched wool scarf with tiny dangling fringe.', physics: 'flowing', previewEmotion: 'pet_blush',
    swatches: [
      swatch('tiger_cocoa', 'Tiger Cocoa', '#8E6A52', '#F3E7D3', '#6E4E3B'),
      swatch('cranberry_wool', 'Cranberry Wool', '#A84842', '#F6ECD8', '#7D302B'),
      swatch('misty_slate', 'Winter Slate', '#5E7A96', '#F4ECDE', '#425970'),
      swatch('honey_ochre', 'Autumn Mustard', '#CE9B48', '#FBF3E2', '#9B702D'),
    ],
  }),
  /* 3. EXPLORER NECKERCHIEF (Matches Ref #07 Panda's Sage Scout Tie!) ------ */
  defineCosmetic({
    id: 'explorer_neckerchief', name: 'Explorer Neckerchief', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/compass',
    tagline: 'Scout-knotted sage kerchief — pairs like magic with Explorer Vest!', physics: 'flowing', previewEmotion: 'focused',
    swatches: [
      swatch('panda_sage', 'Panda Scout Sage', '#B5B27F', '#8E8B5D', '#D5D2A5'),
      swatch('trail_terracotta', 'Trail Terracotta', '#C0674C', '#964B35', '#D88B72'),
      swatch('compass_blue', 'Sky Compass', '#7A99B8', '#597694', '#9DB8D2'),
    ],
  }),
  /* 4. RED BELL COLLAR (Matches Ref #05 Tabby Cat's Bell Collar!) ---------- */
  defineCosmetic({
    id: 'red_bell_collar', name: 'Red Bell Collar', slot: 'neck', category: 'Storybook Classics', icon: 'lorc/crown-coin',
    tagline: 'Cozy leather collar with a lucky brass jingle bell.', physics: 'bouncy', previewEmotion: 'pet_blush',
    swatches: [
      swatch('tabby_crimson', 'Tabby Crimson', '#AC463A', '#EFC759', HIGHLIGHT),
      swatch('meadow_teal', 'Meadow Teal', '#4F8B82', '#EFC759', HIGHLIGHT),
      swatch('espresso_gold', 'Espresso Leather', '#5A3E30', '#E8BC52', HIGHLIGHT),
    ],
  }),
  /* 5. DAPPER BOWTIE ------------------------------------------------------- */
  defineCosmetic({
    id: 'dapper_bowtie', name: 'Dapper Bowtie', slot: 'neck', category: 'Dapper', icon: 'lorc/fedora',
    tagline: 'Crisp vintage silk bowtie for fancy puzzle nights.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('crimson_silk', 'Vintage Crimson', '#B1473E', '#40393A', '#E9C358'),
      swatch('navy_gala', 'Midnight Slate', '#495F7D', '#2E3A4A', '#F4ECDC'),
      swatch('mustard_dandy', 'Honey Mustard', '#E1B54A', '#5A4131', '#FBF5EA'),
      swatch('sage_velvet', 'Sage Velvet', '#63886A', '#3E5443', '#F4ECDC'),
    ],
  }),
  /* 6. CHUNKY KNIT MUFFLER ------------------------------------------------- */
  defineCosmetic({
    id: 'chunky_knit_muffler', name: 'Chunky Knit Muffler', slot: 'neck', category: 'Cozy & Bright', icon: 'lorc/fluffy-cloud',
    tagline: 'Cloud-soft ribbed infinity warmer for peak mochi coziness.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('oatmeal_cloud', 'Oatmeal Cloud', '#EFE5D4', '#D4C3A8', '#C25B4E'),
      swatch('dusty_rose_wool', 'Dusty Rose', '#DCA2A6', '#BA7E83', '#F8EFE2'),
      swatch('sage_wool', 'Warm Sage', '#8AA386', '#698065', '#F8EFE2'),
      swatch('berry_wine', 'Berry Wine', '#7E4148', '#5C2C32', '#EED078'),
    ],
  }),
  /* 7. RED CLOVER BOW (1-2 Red Clover / Prickle Meadow Neckwear) ----------- */
  defineCosmetic({
    id: 'clover_leaf_collar', name: 'Red Clover Bow', slot: 'neck', category: 'Critter Inspired', icon: 'lorc/clover',
    tagline: 'Lucky meadow clover blossom pinned to a stitched leafy collar.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('red_clover', 'Red Clover', '#C2564A', '#5F8F5C', '#EFC959'),
      swatch('lucky_emerald', 'Four-Leaf Mint', '#5E9664', '#3E6B47', '#F4DF8E'),
      swatch('buttercup_bloom', 'Honey Buttercup', '#E4B54A', '#6A925F', '#FFFBF2'),
      swatch('plum_meadow', 'Heather Plum', '#8F6396', '#5C8266', '#F2DC92'),
    ],
  }),
  /* 8. PRICKLE KNIT SCARF (1-2 Prickle Hedgehog Inspired Neckwear) --------- */
  defineCosmetic({
    id: 'prickle_quill_scarf', name: 'Quill Knit Scarf', slot: 'neck', category: 'Meadow Style', icon: 'lorc/spark-spirit',
    tagline: 'Cozy chestnut-quill quilted scarf knit for sunny meadow runs.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('chestnut_quill', 'Chestnut Quill', '#8B5E42', '#F5EBDC', '#C96A52'),
      swatch('silver_hedge', 'Silver Hedge', '#6F7784', '#F5EFE6', '#E9C358'),
      swatch('pine_bristle', 'Pine Bristle', '#4E7A61', '#F6EEDB', '#DF8B4E'),
      swatch('autumn_rust', 'Autumn Rust', '#B35D43', '#FBF3E4', '#75A27B'),
    ],
  }),
  ...ALIEN_NECKWEAR,
];

export const NECKWEAR_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(NECKWEAR);
