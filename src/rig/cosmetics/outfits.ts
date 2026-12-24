import { ALIEN_OUTFITS } from './alienOutfits';
import type { CosmeticItemDef } from '../types';
import { defineCosmetic, indexById, swatch } from '../shapeDsl';

export const OUTFITS: readonly CosmeticItemDef[] = [
  /* 1. EXPLORER VEST (NEW — Matches Ref #07 Panda's Open Saddle Vest!) ----- */
  defineCosmetic({
    id: 'explorer_vest', name: 'Explorer Vest', slot: 'outfit', category: 'Storybook Classics', icon: 'lorc/compass',
    tagline: 'Open trailblazer vest — layers cleanly beneath neckerchiefs!', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('panda_saddle', 'Panda Saddle', '#C48442', '#965D28', '#E6B77E'),
      swatch('forest_scout', 'Forest Scout', '#63855F', '#456142', '#C6BF94'),
      swatch('denim_trail', 'Denim Explorer', '#6987A8', '#496380', '#E8C87A'),
    ],
  }),
  /* 2. COZY HOODIE --------------------------------------------------------- */
  defineCosmetic({
    id: 'cozy_hoodie', name: 'Cozy Hoodie', slot: 'outfit', category: 'Streetwear', icon: 'lorc/angel-outfit',
    tagline: 'Oversized fleece pullover with kangaroo pocket & drawstrings.', physics: 'bouncy', previewEmotion: 'neutral',
    swatches: [
      swatch('sage_fleece', 'Sage Fleece', '#5E9187', '#F5EDE0', '#E9C358'),
      swatch('berry_jam', 'Dusty Berry', '#BA6674', '#F8EFE2', '#F0D075'),
      swatch('terracotta_cozy', 'Campfire Clay', '#C96B56', '#F8EFE2', '#699488'),
      swatch('slate_street', 'Charcoal Street', '#494F5A', '#EFE7DA', '#DF8B4E'),
    ],
  }),
  /* 3. DAPPER TUXEDO ------------------------------------------------------- */
  defineCosmetic({
    id: 'dapper_tuxedo', name: 'Dapper Tuxedo', slot: 'outfit', category: 'Dapper', icon: 'lorc/fedora',
    tagline: 'Formal dinner jacket for distinguished mochi pals.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('midnight_gala', 'Warm Charcoal', '#353236', '#F8F3E8', '#B54B3E'),
      swatch('velvet_plum', 'Velvet Plum', '#564366', '#F8F3E8', '#E9C358'),
      swatch('ivory_banquet', 'Ivory Banquet', '#F3EBDC', '#E0D6C5', '#527B72'),
    ],
  }),
  /* 4. KNIGHT TUNIC -------------------------------------------------------- */
  defineCosmetic({
    id: 'knight_tunic', name: 'Knight Tunic', slot: 'outfit', category: 'Fantasy', icon: 'lorc/checked-shield',
    tagline: 'Cozy pewter breastplate with heraldic surcoat.', physics: 'rigid', previewEmotion: 'counter_parry',
    swatches: [
      swatch('cobalt_paladin', 'Cobalt Paladin', '#97A2AD', '#4E6B94', '#E6BC52'),
      swatch('crimson_champion', 'Crimson Vanguard', '#BCC4CC', '#AD483D', '#EBC863'),
      swatch('sage_warden', 'Meadow Warden', '#CFD5DC', '#4F7A6D', '#DFB04C'),
    ],
  }),
  /* 5. PIRATE VEST --------------------------------------------------------- */
  defineCosmetic({
    id: 'pirate_vest', name: 'Pirate Vest', slot: 'outfit', category: 'Adventure', icon: 'lorc/treasure-map',
    tagline: 'Swashbuckling waistcoat over a billowy cream shirt.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('captain_mahogany', 'Captain Mahogany', '#7A3E2A', '#F8F1E2', '#B34C3E'),
      swatch('sea_corsair', 'Sea Corsair', '#496E68', '#F8F1E2', '#E6BC52'),
      swatch('plum_buccaneer', 'Plum Buccaneer', '#5E4268', '#F8F1E2', '#DF9D4A'),
    ],
  }),
  /* 6. ASTRONAUT SUIT ------------------------------------------------------ */
  defineCosmetic({
    id: 'astronaut_suit', name: 'Astronaut Suit', slot: 'outfit', category: 'Sci-Fi', icon: 'delapouite/galaxy',
    tagline: 'Cozy quilted EVA suit cleared for Overlord’s Citadel.', physics: 'rigid', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('apollo_orange', 'Apollo Orange', '#F3EFE6', '#D97B40', '#63A3B0'),
      swatch('lunar_slate', 'Lunar Slate', '#EFECE6', '#55789E', '#E9C358'),
      swatch('nebula_charcoal', 'Deep Space', '#494E5A', '#C96D7C', '#83BDCA'),
    ],
  }),
  /* 7. WIZARD ROBE --------------------------------------------------------- */
  defineCosmetic({
    id: 'wizard_robe', name: 'Wizard Robe', slot: 'outfit', category: 'Fantasy', icon: 'lorc/crystal-ball',
    tagline: 'Star-embroidered arcane felt robe with cozy bell sleeves.', physics: 'flowing', previewEmotion: 'aha_hint',
    swatches: [
      swatch('astral_mage', 'Starlight Felt', '#4E4B78', '#E6BC52', '#639B8F'),
      swatch('emerald_druid', 'Woodland Sage', '#4C6B5B', '#EBC863', '#D8834E'),
      swatch('crimson_sorcerer', 'Bramble Mage', '#873E3D', '#EED078', '#80A9BF'),
    ],
  }),
  /* 8. NINJA GI ------------------------------------------------------------ */
  defineCosmetic({
    id: 'ninja_gi', name: 'Ninja Gi', slot: 'outfit', category: 'Stealth', icon: 'darkzaitzev/smoke-bomb',
    tagline: 'Soft stealth wrap for silent, lightning-fast matches.', physics: 'flowing', previewEmotion: 'focused',
    swatches: [
      swatch('shadow_crimson', 'Shadow Crimson', '#353944', '#B2493D', '#A8B1BC'),
      swatch('jade_shinobi', 'Pine Shinobi', '#314F4B', '#E6BC52', '#E5E0D5'),
      swatch('snow_kunoichi', 'Snow Stealth', '#EFECE6', '#6F588A', '#7FAFC4'),
    ],
  }),
  /* 9. RAINBOW SWEATER (Muted Cozy Vintage Knitted Rainbow!) --------------- */
  defineCosmetic({
    id: 'rainbow_sweater', name: 'Rainbow Sweater', slot: 'outfit', category: 'Cozy & Bright', icon: 'lorc/rainbow-star',
    tagline: 'Cozy hand-knit pastel-vintage stripes full of warmth.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('storybook_rainbow', 'Vintage Rainbow', '#CE5D4F', '#EBC65A', '#699B8C'),
      swatch('pastel_sherbet', 'Milk Tea Sherbet', '#DC8E98', '#F0D882', '#83B4CE'),
      swatch('autumn_campfire', 'Autumn Harvest', '#B35838', '#E09752', '#5D8066'),
    ],
  }),
  /* 10. ACORN FORAGER TUNIC (1-5 Nutkin Squirrel Inspired Outfit) ---------- */
  defineCosmetic({
    id: 'acorn_forager_vest', name: 'Acorn Forager Tunic', slot: 'outfit', category: 'Critter Inspired', icon: 'lorc/oak',
    tagline: 'Cozy woodland tunic with a stitched pocket pouch for Sunny Meadow runs.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('toasted_acorn', 'Toasted Acorn', '#A86E42', '#F5EBDC', '#638C5C'),
      swatch('woodland_moss', 'Woodland Moss', '#5A825C', '#F6EEDD', '#D8964A'),
      swatch('cranberry_harvest', 'Cranberry Harvest', '#A84E4A', '#F8EFE0', '#E4B852'),
      swatch('misty_pine', 'Misty Pine', '#55768E', '#F4EDE0', '#D9944C'),
    ],
  }),
  ...ALIEN_OUTFITS,
];

export const OUTFITS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(OUTFITS);
