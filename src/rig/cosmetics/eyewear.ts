import { ALIEN_EYEWEAR } from './alienEyewear';
import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, defineCosmetic, indexById, swatch } from '../shapeDsl';

export const EYEWEAR: readonly CosmeticItemDef[] = [
  /* 1. COOL SHADES --------------------------------------------------------- */
  defineCosmetic({
    id: 'cool_shades', name: 'Cool Shades', slot: 'eyewear', category: 'Classics', icon: 'lorc/spectacles',
    tagline: 'Unbothered by bosses, bombs, or afternoon sun.', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('espresso_wayfarer', 'Espresso Classic', '#3B302C', '#2B2422', HIGHLIGHT),
      swatch('vintage_tortoise', 'Warm Tortoise', '#9C5E34', '#453124', '#F2DE98'),
      swatch('terracotta_pop', 'Terracotta Retro', '#B84E41', '#322929', HIGHLIGHT),
      swatch('sage_boardwalk', 'Boardwalk Sage', '#5F8F85', '#2A403C', '#F4E5B8'),
    ],
  }),
  /* 2. STARBURST SHADES ---------------------------------------------------- */
  defineCosmetic({
    id: 'starburst_shades', name: 'Starburst Shades', slot: 'eyewear', category: 'Glam', icon: 'lorc/rainbow-star',
    tagline: 'Born for the spotlight and cozy encore rounds.', physics: 'bouncy', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('rockstar_gold', 'Butter Gold', '#EBC454', '#C96D7C', HIGHLIGHT),
      swatch('disco_sky', 'Vintage Sky', '#83B4CE', '#745E8C', HIGHLIGHT),
      swatch('solar_apricot', 'Apricot Glam', '#E28E4C', '#B04A3E', '#F6E6A4'),
    ],
  }),
  /* 3. HEART GLASSES ------------------------------------------------------- */
  defineCosmetic({
    id: 'heart_glasses', name: 'Heart Glasses', slot: 'eyewear', category: 'Sweet & Cute', icon: 'lorc/shining-heart',
    tagline: 'Seeing every puzzle board through rosy lenses.', physics: 'bouncy', previewEmotion: 'pet_blush',
    swatches: [
      swatch('berry_love', 'Sweetheart Rose', '#C45963', '#EEB7BC', HIGHLIGHT),
      swatch('lavender_crush', 'Lavender Mist', '#836A9C', '#DDD4E8', HIGHLIGHT),
      swatch('honey_peach', 'Warm Peach', '#D9814C', '#F5D3BD', HIGHLIGHT),
    ],
  }),
  /* 4. PIXEL DEAL-WITH-IT SHADES ------------------------------------------- */
  defineCosmetic({
    id: 'pixel_shades', name: 'Pixel Shades', slot: 'eyewear', category: 'Meme & Retro', icon: 'lorc/spectacle-lenses',
    tagline: '8-bit attitude. Deal with it.', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('classic_8bit', 'Deal With It', '#231A16', '#453935', HIGHLIGHT),
      swatch('arcade_gold', 'Vintage Gold', '#B88433', '#3B302C', '#F7E7A9'),
      swatch('arcade_sage', 'Retro Sage', '#3B665F', '#223C38', '#CBE5DF'),
    ],
  }),
  /* 5. ROUND SCHOLAR GLASSES ----------------------------------------------- */
  defineCosmetic({
    id: 'scholar_glasses', name: 'Scholar Glasses', slot: 'eyewear', category: 'Classics', icon: 'lorc/open-book',
    tagline: 'Spots 5-trait matches over a warm cup of tea.', physics: 'rigid', previewEmotion: 'aha_hint',
    swatches: [
      swatch('antique_brass', 'Antique Brass', '#B58038', '#DFEEF2', HIGHLIGHT),
      swatch('professor_ink', 'Espresso Wire', '#493D38', '#ECF2EB', HIGHLIGHT),
      swatch('rose_wire', 'Rose Copper', '#C97B76', '#F7ECEA', HIGHLIGHT),
    ],
  }),
  /* 6. CYBER VISOR --------------------------------------------------------- */
  defineCosmetic({
    id: 'cyber_visor', name: 'Cyber Visor', slot: 'eyewear', category: 'Sci-Fi', icon: 'lorc/third-eye',
    tagline: 'Retro-futuristic tactical scanner locked on.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('retro_cyan', 'Cassette Teal', '#5FA6B5', '#3D3B42', '#D2EEF2'),
      swatch('synth_rose', 'Sunset Rose', '#CE778C', '#40344A', '#F7D7DF'),
      swatch('visor_amber', 'Apollo Amber', '#DC9A42', '#3D3633', '#F7E7B5'),
    ],
  }),
  /* 7. MONOCLE ------------------------------------------------------------- */
  defineCosmetic({
    id: 'monocle', name: 'Monocle', slot: 'eyewear', category: 'Dapper', icon: 'lorc/magnifying-glass',
    tagline: 'Indubitably a valid match, my good critter.', physics: 'bouncy', previewEmotion: 'confident',
    swatches: [
      swatch('victorian_gold', 'Victorian Gold', '#E0B54C', '#DFEEF2', HIGHLIGHT),
      swatch('sterling_pewter', 'Sterling Pewter', '#BCC4CC', '#F2F5F7', HIGHLIGHT),
      swatch('sage_aristocrat', 'Emerald Lens', '#D8A242', '#A9D6C3', HIGHLIGHT),
    ],
  }),
  /* 8. SUNBEAM SHADES (1-4 Sunny Gecko Inspired Eyewear) ------------------- */
  defineCosmetic({
    id: 'sunbeam_shades', name: 'Sunbeam Shades', slot: 'eyewear', category: 'Meadow Style', icon: 'lorc/sun',
    tagline: 'Flared golden sun-ray frames built for dazzling Prism matches.', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('sunny_amber', 'Sunny Amber', '#E4A63A', '#B85C3A', HIGHLIGHT),
      swatch('gecko_lime', 'Sunbeam Sage', '#78A358', '#36543A', '#F7E7A6'),
      swatch('sunset_coral', 'Sunset Coral', '#CA6452', '#4C2B32', '#F8E3B4'),
      swatch('sky_mirage', 'Desert Sky', '#6398B6', '#2E465C', HIGHLIGHT),
    ],
  }),
  /* 9. GECKO GOGGLES (1-4 Sunny Gecko Inspired Explorer Goggles) ----------- */
  defineCosmetic({
    id: 'gecko_goggles', name: 'Sunburst Goggles', slot: 'eyewear', category: 'Meadow Style', icon: 'lorc/spectacle-lenses',
    tagline: 'Big round sunlit brass goggles built for spotting sneaky flips.', physics: 'rigid', previewEmotion: 'aha_hint',
    swatches: [
      swatch('brass_meadow', 'Brass Meadow', '#C78E45', '#9AD2A2', '#7D5134'),
      swatch('copper_canyon', 'Copper Sun', '#BA6748', '#F2CC82', '#5A3B2E'),
      swatch('sage_scout', 'Sage Scout', '#5E8E7C', '#B6DFEA', '#3F5D52'),
      swatch('berry_pilot', 'Berry Pilot', '#A85D70', '#F4C6CE', '#6B3B48'),
    ],
  }),
  ...ALIEN_EYEWEAR,
];

export const EYEWEAR_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(EYEWEAR);
