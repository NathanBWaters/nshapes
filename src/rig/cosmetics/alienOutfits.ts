import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, TRIOEVO_BLUE, defineCosmetic, swatch } from '../shapeDsl';

export const ALIEN_OUTFITS: readonly CosmeticItemDef[] = [
  /* 1. BLAST-POWDER BANDOLIER (1-2 Poko-Spike) ----------------------------- */
  defineCosmetic({
    id: 'blast_powder_belt', name: 'Blast-Powder Bandolier', slot: 'outfit', category: 'TrioEvo Game', icon: 'lorc/powder',
    tagline: 'Cozy quilted vest strapped with sparkling Blast Powder pouches.', physics: 'rigid', previewEmotion: 'fired_up',
    swatches: [
      swatch('blast_tangerine', 'Blast Tangerine', '#D96B2B', '#6B4830', '#F5CE58'),
      swatch('cinder_olive', 'Sapper Olive', '#5F7F5E', '#5C3F2C', '#F0B648'),
      swatch('berry_boom', 'Berry Spark', '#A84B66', '#453844', '#F5CE58'),
    ],
  }),
  /* 2. RIVETED BRAIN-BOT SHELL (2-5 Hoard-Bot) ----------------------------- */
  defineCosmetic({
    id: 'riveted_bot_chassis', name: 'Riveted Brain-Bot Shell', slot: 'outfit', category: 'Alien Tech', icon: 'lorc/processor',
    tagline: 'Chunky retro teal tin-robot torso complete with brass dial gauge.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('retro_tin_teal', 'Retro Tin Teal', '#86BFC2', '#CED6DE', '#DF6E2D'),
      swatch('atomic_coral', 'Atomic Coral', '#D47B6A', '#E8DEC8', '#4FA2A8'),
      swatch('brass_bot', 'Clockwork Brass', '#CFA052', '#8E99A4', '#C84F42'),
    ],
  }),
  /* 3. SUPERMARKET BASKET VEST (2-6 Junk-Worm) ----------------------------- */
  defineCosmetic({
    id: 'shopping_basket_armor', name: 'Supermarket Basket Vest', slot: 'outfit', category: 'Earth Salvage', icon: 'lorc/layered-armor',
    tagline: 'Red plastic grocery basket with arm-holes labeled Exo-Chassis.', physics: 'rigid', previewEmotion: 'silly_blep',
    swatches: [
      swatch('aisle_red', 'Aisle-5 Red', '#C9473E', '#D6DDE4', '#8C2A24'),
      swatch('mart_cobalt', 'Super-Mart Blue', '#4979A8', '#E2E7EC', '#2C4E70'),
      swatch('organic_green', 'Co-op Green', '#568D64', '#E2E7EC', '#335B3E'),
    ],
  }),
  /* 4. HOVER-SAUCER BELT RING (2-7 Hoot-Beam) ------------------------------ */
  defineCosmetic({
    id: 'hover_saucer_ring', name: 'Hover-Saucer Belt Ring', slot: 'outfit', category: 'Alien Tech', icon: 'delapouite/moon-orbit',
    tagline: 'Riveted baby-blue UFO saucer ring with glowing golden portholes.', physics: 'floating', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('retro_saucer', 'Retro Steel UFO', '#7BA8C4', '#F5CD52', '#C9D6E0'),
      swatch('mint_cruiser', 'Mint Cruiser', '#76BCA8', '#F5CE5A', '#D4EAE4'),
      swatch('lilac_mothership', 'Lilac Saucer', '#9580B8', '#80D4CC', '#E0D6F0'),
    ],
  }),
  /* 5. WANTED-MARK PONCHO (3-1 Cinder-Dish) -------------------------------- */
  defineCosmetic({
    id: 'bounty_wanted_poncho', name: 'Wanted-Mark Poncho', slot: 'outfit', category: 'TrioEvo Game', icon: 'delapouite/wanted-reward',
    tagline: 'Cosmic outrider poncho stamped with a bold crimson Wanted Target.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('canyon_bounty', 'Copper Clay', '#D46A34', '#F8EED6', '#C43B34'),
      swatch('mesa_teal', 'Mesa Turquoise', '#498A8C', '#F8EED6', '#D65B42'),
      swatch('bandit_plum', 'Outlaw Plum', '#6E4C78', '#F6E7B8', '#DF7842'),
    ],
  }),
  /* 6. TRANSLUCENT JELLY-SPACE SUIT (3-3 Trooper-Ant Bop) ------------------ */
  defineCosmetic({
    id: 'bio_slime_poncho', name: 'Translucent Jelly-Space Suit', slot: 'outfit', category: 'Alien Tech', icon: 'delapouite/sparkles',
    tagline: 'Glossy pastel bubble-space smock speckled with cosmic glitter.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('jelly_mint', 'Bio-Mint Jelly', '#72C288', '#8BD9E0', HIGHLIGHT),
      swatch('bubblegum_gel', 'Starlight Berry', '#DF92B2', '#B6D9F2', HIGHLIGHT),
      swatch('nectar_gel', 'Nectar Gel', '#E8B85C', '#97D4CE', HIGHLIGHT),
    ],
  }),
  /* 7. WRISTWATCH HOARDER COAT (3-9 Chrono-Crow) --------------------------- */
  defineCosmetic({
    id: 'stolen_watch_bandolier', name: 'Wristwatch Hoarder Coat', slot: 'outfit', category: 'Earth Salvage', icon: 'lorc/stopwatch',
    tagline: 'Slick coat lined with a dozen ticking scavenged Earth wristwatches.', physics: 'flowing', previewEmotion: 'cool_shades',
    swatches: [
      swatch('trench_charcoal', 'Trench Charcoal', '#4A5362', '#E6B84C', '#428DC4'),
      swatch('camel_fence', 'Camel Trench', '#A8825A', '#EBC654', '#C45348'),
      swatch('midnight_chrono', 'Midnight Hoarder', '#3B3F5C', '#D4DCE4', '#DF8244'),
    ],
  }),
  /* 8. CHROME POP-UP TOASTER SUIT (3-10 DJ Ram-Toaster) -------------------- */
  defineCosmetic({
    id: 'toaster_chest_plate', name: 'Chrome Pop-Up Toaster Suit', slot: 'outfit', category: 'Earth Salvage', icon: 'lorc/anvil',
    tagline: 'Retro 2-slice chrome toaster worn around the belly with popping toast.', physics: 'rigid', previewEmotion: 'silly_blep',
    swatches: [
      swatch('diner_chrome', '1950s Chrome', '#CFD6DE', '#D48A3B', '#C94B42'),
      swatch('mint_kitchen', 'Retro Mint', '#95CFC4', '#D99142', '#C95448'),
      swatch('cherry_appliance', 'Diner Cherry', '#C9544E', '#E29E48', '#F4ECDC'),
    ],
  }),
  /* 9. TWIN-SHIELD MONOLITH PLATE (4-5E Monolith-Brain) -------------------- */
  defineCosmetic({
    id: 'tar_shield_poncho', name: 'Twin-Shield Monolith Plate', slot: 'outfit', category: 'TrioEvo Game', icon: 'lorc/checked-shield',
    tagline: 'Double-layered geometric stone armor celebrating triple-hit walls.', physics: 'rigid', previewEmotion: 'shield_block',
    swatches: [
      swatch('monolith_slate', 'Monolith Slate', '#677485', TRIOEVO_BLUE, '#E6BC52'),
      swatch('obsidian_prism', 'Obsidian Wall', '#454858', '#55B4C2', '#DF9B48'),
      swatch('sandstone_fort', 'Alloy Sentinel', '#A88E72', '#D4633B', '#F2DC8A'),
    ],
  }),
  /* 10. MOTHERSHIP ADMIRAL TUNIC (5-4 Viceroy Quill-Star) ------------------ */
  defineCosmetic({
    id: 'mothership_admiral_coat', name: 'Mothership Admiral Tunic', slot: 'outfit', category: 'Alien Tech', icon: 'delapouite/galaxy',
    tagline: 'Crisp cosmic-indigo captain coat with gold star epaulets.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('admiral_indigo', 'Galaxy Indigo', '#423E7A', '#EBC254', '#D87AA0'),
      swatch('armada_ivory', 'Fleet Ivory', '#F3ECE0', '#E6B84C', '#496E9E'),
      swatch('crimson_captain', 'Starship Crimson', '#8A3B46', '#EBC254', '#6CB8C2'),
    ],
  }),
];
