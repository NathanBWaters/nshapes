import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, TRIOEVO_ORANGE, TRIOEVO_PINK, defineCosmetic, swatch } from '../shapeDsl';

export const ALIEN_EYEWEAR: readonly CosmeticItemDef[] = [
  /* 1. GOLD-CARD COIN LOUPE (1-8 Bling-Digger) ----------------------------- */
  defineCosmetic({
    id: 'golden_coin_monocle', name: 'Gold-Card Coin Loupe', slot: 'eyewear', category: 'TrioEvo Game', icon: 'lorc/crown-coin',
    tagline: 'Brass jeweler magnifier gleaming with a floating Gold-Card glint.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('gold_card_brass', 'Gold-Card Brass', '#DDA33A', '#F8E69A', '#8E5322'),
      swatch('mint_treasure', 'Vault Mint', '#C59A4B', '#BEECE2', '#3F6E65'),
      swatch('rose_jeweler', 'Rose Copper', '#C97B6D', '#FBE5DC', '#7D3E36'),
    ],
  }),
  /* 2. TRI-LENS XENOLOGY GOGGLES (3-3 Drone-Ant Bip) ----------------------- */
  defineCosmetic({
    id: 'alien_scanner_goggles', name: 'Tri-Lens Xenology Goggles', slot: 'eyewear', category: 'Alien Tech', icon: 'lorc/spectacle-lenses',
    tagline: 'Quirky three-lens brass-and-mint goggles built for extra eyeballs.', physics: 'bouncy', previewEmotion: 'focused',
    swatches: [
      swatch('brass_mint', 'Brass & Mint', '#B56E34', '#8BD8DC', '#4E5866'),
      swatch('copper_amber', 'Spaceship Copper', '#BA6144', '#F3D27A', '#5A4336'),
      swatch('pewter_lavender', 'Observatory Pewter', '#8F9AA6', '#CFAEE8', '#3F4652'),
    ],
  }),
  /* 3. BARGAIN-TAG SHADES (3-4 Haggler-Zing) ------------------------------- */
  defineCosmetic({
    id: 'neon_price_shades', name: 'Bargain-Tag Shades', slot: 'eyewear', category: 'Earth Salvage', icon: 'lorc/cash',
    tagline: 'Retro neon shades with a giant Earth price tag still dangling off.', physics: 'bouncy', previewEmotion: 'cool_shades',
    swatches: [
      swatch('flea_market_teal', 'Boardwalk Teal', '#46A6B5', '#F5E5A8', '#C95A82'),
      swatch('thrift_coral', 'Thrift Coral', '#D97254', '#FBF3DC', '#4D8B99'),
      swatch('bargain_plum', 'Clearance Plum', '#83639E', '#F7E7B0', '#D87D52'),
    ],
  }),
  /* 4. NEON SCUBA SNORKEL MASK (3-5P Hydro-Pinch) -------------------------- */
  defineCosmetic({
    id: 'snorkel_brain_mask', name: 'Neon Scuba Snorkel Mask', slot: 'eyewear', category: 'Earth Salvage', icon: 'sbed/water-drop',
    tagline: 'Oversized cyan swim goggles and snorkel piped to a bubbly dome.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('lagoon_diver', 'Lagoon Diver', '#4DAAB8', '#DF7A3B', '#D8F1F6'),
      swatch('coral_reef', 'Coral Reef', '#D46E78', '#EBC654', '#EAF5F8'),
      swatch('kelp_cove', 'Kelp Cove', '#5D9473', '#E38A48', '#E2F4EE'),
    ],
  }),
  /* 5. MULTIPLIER SCOUTER VISOR (4-1 Wave-Surfer Vex) ---------------------- */
  defineCosmetic({
    id: 'combo_meter_visor', name: 'Multiplier Scouter Visor', slot: 'eyewear', category: 'TrioEvo Game', icon: 'delapouite/eye-target',
    tagline: 'Translucent tangerine holographic lens locked onto ×3 combos.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('combo_tangerine', 'Combo Tangerine', '#E07434', '#F8DFC0', '#46505E'),
      swatch('overdrive_sky', 'Overdrive Blue', '#4498CC', '#DEF4FA', '#46505E'),
      swatch('berry_scouter', 'Berry Pulse', '#C45B82', '#FBE0EB', '#4A3E54'),
    ],
  }),
  /* 6. MIRROR-SHARD PRISM LENS (4-2 Hyper-Buzz) ---------------------------- */
  defineCosmetic({
    id: 'mirror_shard_monocle', name: 'Mirror-Shard Prism Lens', slot: 'eyewear', category: 'TrioEvo Game', icon: 'lorc/mirror-mirror',
    tagline: 'Faceted crystal monocle refracting twin glowing card echoes.', physics: 'floating', previewEmotion: 'aha_hint',
    swatches: [
      swatch('prism_frost', 'Prism Frost', '#CFEAF5', '#E292B2', '#919EAA'),
      swatch('amber_echo', 'Amber Echo', '#F7E7B8', '#76BFD4', '#B88946'),
      swatch('amethyst_mirror', 'Amethyst Mirror', '#E2D4F4', '#80CBC4', '#7E6A96'),
    ],
  }),
  /* 7. ORBITAL TARGETING VISOR (4-3 Orbit-Vulture) ------------------------- */
  defineCosmetic({
    id: 'hover_drone_visor', name: 'Orbital Targeting Visor', slot: 'eyewear', category: 'Alien Tech', icon: 'delapouite/triangle-target',
    tagline: 'Glowing electric-blue triangle scanner locked onto stray matches.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('cryo_cerulean', 'Cryo Cerulean', '#2A89C9', '#BBE4FA', '#374252'),
      swatch('solar_hawk', 'Solar Orbit', '#D97C3A', '#FCE6B8', '#423934'),
      swatch('aurora_mint', 'Aurora Mint', '#4AA69B', '#D0F5EE', '#35454A'),
    ],
  }),
  /* 8. ENCORE MASQUERADE VISOR (4-7E2 Octo-Oracle) ------------------------- */
  defineCosmetic({
    id: 'encore_theater_mask', name: 'Encore Masquerade Visor', slot: 'eyewear', category: 'TrioEvo Game', icon: 'lorc/domino-mask',
    tagline: 'Sparkling theatrical half-mask built for Encore Curtain Calls.', physics: 'bouncy', previewEmotion: 'victory_proud',
    swatches: [
      swatch('encore_velvet', 'Encore Velvet', '#9C3B72', '#EBC254', '#FBF0C4'),
      swatch('midnight_opera', 'Midnight Opera', '#495287', '#EBC254', '#C6E7F5'),
      swatch('emerald_gala', 'Emerald Gala', '#487E6B', '#EBC254', '#F9E6C8'),
    ],
  }),
  /* 9. PSYCHIC THIRD-EYE GEM (4-9 Oracle Cyclo-Vox) ------------------------ */
  defineCosmetic({
    id: 'psychic_third_eye', name: 'Psychic Third-Eye Gem', slot: 'eyewear', category: 'Alien Tech', icon: 'lorc/third-eye',
    tagline: 'Floating golden-rimmed third eye peering straight through card backs.', physics: 'floating', previewEmotion: 'aha_hint',
    swatches: [
      swatch('oracle_gold', 'Oracle Lavender', '#EBC254', '#B28AD8', HIGHLIGHT),
      swatch('astral_teal', 'Astral Mint', '#EBC254', '#66B8B0', HIGHLIGHT),
      swatch('rose_seer', 'Rose Seer', '#DF9B68', '#CF7496', HIGHLIGHT),
    ],
  }),
  /* 10. COLLECTOR PRISM MONOCLE (5-4 Viceroy Quill-Star) ------------------- */
  defineCosmetic({
    id: 'album_stamp_visor', name: 'Collector Prism Monocle', slot: 'eyewear', category: 'TrioEvo Game', icon: 'delapouite/post-stamp',
    tagline: 'Glowing geometric stamp-lens verifying every single trait page.', physics: 'bouncy', previewEmotion: 'confident',
    swatches: [
      swatch('tri_collector', 'Tri-Stamp Gold', '#E6B242', '#4AA0D6', TRIOEVO_PINK),
      swatch('archivists_pewter', 'Archivist Pewter', '#B3BCC6', TRIOEVO_ORANGE, '#3F8DC9'),
      swatch('royal_plum', 'Viceroy Plum', '#CFA052', '#9B6EC4', '#DF7438'),
    ],
  }),
];
