import type { CosmeticItemDef } from '../types';
import { TRIOEVO_BLUE, TRIOEVO_ORANGE, TRIOEVO_PINK, defineCosmetic, swatch } from '../shapeDsl';

export const ALIEN_CAPES: readonly CosmeticItemDef[] = [
  /* 1. POLKA-DOT BED-SHEET CAPE (1-1 Scout Bloop) -------------------------- */
  defineCosmetic({
    id: 'pajama_cape_blanket', name: 'Polka-Dot Bed-Sheet Cape', slot: 'cape', category: 'Earth Salvage', icon: 'lorc/fluffy-cloud',
    tagline: 'Clothespin-fastened Earth blanket revered as regal sleepwear.', physics: 'flowing', previewEmotion: 'sleepy_doze',
    swatches: [
      swatch('coral_dots', 'Coral Polka-Dot', '#FBF0DC', '#DF6F54', '#C49660'),
      swatch('sky_stars_sheet', 'Sky Naptime', '#F3F6FA', '#6997C4', '#C49660'),
      swatch('mint_quilt', 'Mint Blanket', '#F4F8EE', '#6BA684', '#B88454'),
    ],
  }),
  /* 2. STICKY PIÑATA PACK (1-2 Poko-Spike) --------------------------------- */
  defineCosmetic({
    id: 'pinata_confetti_pack', name: 'Sticky Piñata Pack', slot: 'cape', category: 'TrioEvo Game', icon: 'delapouite/pinata',
    tagline: 'Striped mini-piñata backpack bursting with colorful paper stars.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('tri_pinata', 'Fiesta Tri-Color', TRIOEVO_ORANGE, TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('pastel_fiesta', 'Pastel Party', '#E89B4C', '#67B8C4', '#DF7A9A'),
      swatch('sunny_confetti', 'Sunny Confetti', '#EBC654', '#66A678', '#D96452'),
    ],
  }),
  /* 3. TRACTOR-BEAM SHIMMER CAPE (1-6 Prism-Wing Zyl) ---------------------- */
  defineCosmetic({
    id: 'tractor_beam_cape', name: 'Tractor-Beam Shimmer Cape', slot: 'cape', category: 'Alien Tech', icon: 'lorc/beam-wake',
    tagline: 'Translucent mint UFO beam mantle speckled with tiny floating stars.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('ufo_mint_beam', 'Abduction Mint', '#6ECFC2', '#D4FAF2', '#F5D658'),
      swatch('nebula_rose_beam', 'Rose Tractor', '#DF8CB0', '#FCE2EE', '#F8DF8A'),
      swatch('sky_tractor', 'Sky Beam', '#6DB8DF', '#DCF3FC', '#F5D658'),
    ],
  }),
  /* 4. BUZZ-DRONE HOLO WINGS (1-9 Buzz-Fuzz) ------------------------------- */
  defineCosmetic({
    id: 'hive_wing_pack', name: 'Buzz-Drone Holo Wings', slot: 'cape', category: 'Alien Tech', icon: 'lorc/bee',
    tagline: 'Iridescent geometric honeycomb alien wings vibrating with hum.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('honey_holo', 'Honey Holo', '#EBC254', '#A5E6CE', '#C47C2C'),
      swatch('cyber_wasp', 'Sky Drone', '#78C2DF', '#F2E2A4', '#3D7A9C'),
      swatch('rose_buzz', 'Orchid Drone', '#DF8CB0', '#BCEAE4', '#964B6C'),
    ],
  }),
  /* 5. CHRONO-SHARD HOURGLASS PACK (2-1 Snooze-Jar) ------------------------ */
  defineCosmetic({
    id: 'time_hourglass_pack', name: 'Chrono-Shard Hourglass Pack', slot: 'cape', category: 'TrioEvo Game', icon: 'lorc/hourglass',
    tagline: 'Twin brass-and-cyan sandglasses brimming with stolen seconds.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('chrono_brass', 'Chrono Brass', '#CFA042', '#76C8E8', '#FAF2DA'),
      swatch('starlight_sand', 'Starlight Sand', '#9EA8B4', '#C494E0', '#F4F2FA'),
      swatch('amber_sands', 'Desert Amber', '#B87642', '#F2CA66', '#FAF4E4'),
    ],
  }),
  /* 6. GROOVY LAVA-LAMP PACK (3-1 Cinder-Dish) ----------------------------- */
  defineCosmetic({
    id: 'lava_lamp_pack', name: 'Groovy Lava-Lamp Pack', slot: 'cape', category: 'Earth Salvage', icon: 'lorc/fizzing-flask',
    tagline: 'Vintage glass lava lamp bubbling with floating orange & pink blobs.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('groovy_sunset', 'Groovy Sunset', TRIOEVO_ORANGE, '#C95488', '#C9D2DC'),
      swatch('retro_aqua', 'Aqua Disco', '#EBC654', '#4EA2B5', '#D4DCE4'),
      swatch('violet_boogie', 'Violet Haze', '#76C8A6', '#7B549E', '#D4DCE4'),
    ],
  }),
  /* 7. FOG-LANTERN MIST CAPE (3-7 Tunnel-Bore) ----------------------------- */
  defineCosmetic({
    id: 'fog_cloak_shawl', name: 'Fog-Lantern Mist Cape', slot: 'cape', category: 'TrioEvo Game', icon: 'lorc/lantern-flame',
    tagline: 'Starry twilight cloak hemmed with tiny glowing golden lanterns.', physics: 'flowing', previewEmotion: 'focused',
    swatches: [
      swatch('twilight_lantern', 'Twilight Lantern', '#4B488A', '#E8A83C', '#B5BEF0'),
      swatch('pine_mist', 'Forest Fog', '#3F6466', '#F0C058', '#BCE0DF'),
      swatch('velvet_dusk', 'Velvet Dusk', '#63436E', '#EEB55A', '#E4C8ED'),
    ],
  }),
  /* 8. NEBULA INK-CLOUD MANTLE (3-8E Ink-Nebula) --------------------------- */
  defineCosmetic({
    id: 'ink_cloud_cape', name: 'Nebula Ink-Cloud Mantle', slot: 'cape', category: 'Alien Tech', icon: 'lorc/star-swirl',
    tagline: 'Sparkly violet space-ink cloak speckled with hidden face-down cards.', physics: 'floating', previewEmotion: 'aha_hint',
    swatches: [
      swatch('nebula_ink', 'Nebula Ink', '#59337A', '#BF92E8', '#F5DA68'),
      swatch('abyssal_teal', 'Deep Space Teal', '#2F5566', '#82D4DC', '#F5DA68'),
      swatch('cosmic_berry', 'Cosmic Berry', '#75345C', '#EC9EC6', '#FAF0B8'),
    ],
  }),
  /* 9. HOLO-FOIL SHIMMER CAPE (4-1 Wave-Surfer Vex) ------------------------ */
  defineCosmetic({
    id: 'holo_card_cape', name: 'Holo-Foil Shimmer Cape', slot: 'cape', category: 'TrioEvo Game', icon: 'quoting/card-pickup',
    tagline: 'Iridescent holographic playing-card cloak shimmering on every hop.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('pearlescent_holo', 'Holo Pearlescent', '#A8E4EE', '#EBC2E8', '#F5DF9A'),
      swatch('prism_mint', 'Mint Foil', '#A8E6CE', '#B6D4F5', '#F8D49E'),
      swatch('sunset_foil', 'Sunset Foil', '#F5C49E', '#E8A8C6', '#F5E69A'),
    ],
  }),
  /* 10. ROCKET-LOTUS THRUSTER POD (4-4 Sting-Lotus) ------------------------ */
  defineCosmetic({
    id: 'lotus_thruster_pack', name: 'Rocket-Lotus Thruster Pod', slot: 'cape', category: 'Alien Tech', icon: 'lorc/vine-flower',
    tagline: 'Blooming bio-petal rocket pack with cozy amber flame jets.', physics: 'floating', previewEmotion: 'fired_up',
    swatches: [
      swatch('lotus_teal_rose', 'Bio-Lotus', '#6BC9BC', '#E28496', '#E8A23C'),
      swatch('orchid_thruster', 'Star Orchid', '#A88AD4', '#E8A4B6', '#F2C654'),
      swatch('sun_lotus', 'Solar Bloom', '#E8B654', '#D97254', '#78C8DF'),
    ],
  }),
  /* 11. ROTARY COMM-LINK PACK (4-7E Vault-Beav) ---------------------------- */
  defineCosmetic({
    id: 'rotary_phone_pack', name: 'Rotary Comm-Link Pack', slot: 'cape', category: 'Earth Salvage', icon: 'lorc/satellite',
    tagline: 'Mustard-yellow rotary dial phone treasured as a hyper-comm.', physics: 'rigid', previewEmotion: 'aha_hint',
    swatches: [
      swatch('mustard_rotary', 'Mustard 1974', '#E2B23E', '#FAF3DC', '#4E5866'),
      swatch('avocado_rotary', 'Avocado Dial', '#7B9B64', '#FAF3DC', '#465242'),
      swatch('cherry_hotline', 'Red Hotline', '#C44A42', '#FAF3DC', '#3B3432'),
    ],
  }),
  /* 12. ORBITING MIND-READER CARDS (5-5 All the Brains) -------------------- */
  defineCosmetic({
    id: 'orbiting_mind_cards', name: 'Orbiting Mind-Reader Cards', slot: 'cape', category: 'TrioEvo Game', icon: 'lorc/poker-hand',
    tagline: 'Three glowing TrioEvo playing cards hovering smoothly behind you.', physics: 'floating', previewEmotion: 'victory_proud',
    swatches: [
      swatch('tri_mind_cards', 'Tri-Pattern Deck', TRIOEVO_ORANGE, TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('gold_foil_deck', 'Golden Master', '#E29A3A', '#5594CC', '#B8548A'),
      swatch('pastel_psychic', 'Psychic Pastel', '#E88B54', '#67AED9', '#CE6F9E'),
    ],
  }),
  /* 13. NEBULA VORTEX CLOAK (5-5 Nebula Tri-Hydra) ------------------------- */
  defineCosmetic({
    id: 'galaxy_portal_cape', name: 'Nebula Vortex Cloak', slot: 'cape', category: 'Alien Tech', icon: 'lorc/vortex',
    tagline: 'Swirling starry spiral-galaxy mantle shimmering with stardust.', physics: 'floating', previewEmotion: 'victory_proud',
    swatches: [
      swatch('tri_hydra_vortex', 'Nebula Vortex', '#4B2F7D', '#9D6CD4', '#F5DE78'),
      swatch('supernova_rose', 'Supernova Rose', '#6E2D5A', '#DF7AA8', '#FAF0B8'),
      swatch('celestial_teal', 'Andromeda Teal', '#2D4E6E', '#67C4C8', '#F5DE78'),
    ],
  }),
  /* 14. CHRONO ASTROLABE RINGS (5-5 Chrono-Architect Zero) ----------------- */
  defineCosmetic({
    id: 'astrolabe_time_rings', name: 'Chrono Astrolabe Rings', slot: 'cape', category: 'Alien Tech', icon: 'lorc/clockwork',
    tagline: 'Concentric brass celestial clockwork rings orbiting behind you.', physics: 'floating', previewEmotion: 'focused',
    swatches: [
      swatch('chrono_gold', 'Astrolabe Brass', '#D49A34', '#FAF0B8', '#63B4DF'),
      swatch('silver_orrery', 'Silver Orrery', '#BEC6D0', '#FFFFFF', '#C684DE'),
      swatch('copper_epoch', 'Epoch Copper', '#C46C46', '#F8DF9C', '#6BC4BA'),
    ],
  }),
];
