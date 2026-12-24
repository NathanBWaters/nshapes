import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, TRIOEVO_BLUE, TRIOEVO_ORANGE, TRIOEVO_PINK, defineCosmetic, swatch } from '../shapeDsl';

export const ALIEN_HATS_A: readonly CosmeticItemDef[] = [
  /* 1. MINT BLOOP-ANTENNAE (1-1 Scout Bloop) ------------------------------- */
  defineCosmetic({
    id: 'antennae_bobble_band', name: 'Mint Bloop-Antennae', slot: 'hat', category: 'Alien Tech', icon: 'lorc/sprout',
    tagline: 'Bouncy mint feeler-stalks that wiggle on every clean match.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('bloop_mint', 'Scout Mint', '#8CD4B8', '#DFF8EE', '#4C362C'),
      swatch('bubble_lilac', 'Bloop Lilac', '#BDA0DF', '#F2E8FC', '#4A3A54'),
      swatch('butter_sprout', 'Butter Bloop', '#EBC65C', '#FCF4D6', '#5A4434'),
    ],
  }),
  /* 2. SNOWBALL STREAK HOOD (1-3 Gloop-Hop) -------------------------------- */
  defineCosmetic({
    id: 'snowball_fluff_hood', name: 'Snowball Streak Hood', slot: 'hat', category: 'TrioEvo Game', icon: 'lorc/snowman',
    tagline: 'Frost-tufted snow-orb hood topped with a glowing streak crystal.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('frost_snowball', 'Glacier Fluff', '#CFEAF8', '#76BAE6', HIGHLIGHT),
      swatch('mint_flurry', 'Mint Flurry', '#D4F2EB', '#67B8A8', HIGHLIGHT),
      swatch('berry_frost', 'Berry Slush', '#F2DCE8', '#C4749E', HIGHLIGHT),
    ],
  }),
  /* 3. TRAFFIC-CONE COMMAND HAT (1-4 Flip-Blink) --------------------------- */
  defineCosmetic({
    id: 'traffic_cone_spire', name: 'Traffic-Cone Command Hat', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/mountaintop',
    tagline: 'Bright striped Earth street cone revered as a sacred obelisk.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('highway_orange', 'Highway Cone', '#E66E24', '#FAF6EE', '#B54816'),
      swatch('caution_yellow', 'Caution Cone', '#E6B83E', '#FAF6EE', '#A87C1E'),
      swatch('detour_teal', 'Cosmic Detour', '#4BA2A8', '#FAF6EE', '#2D6C70'),
    ],
  }),
  /* 4. 1-2-3 COUNTER CROWN (1-5 Tally-Pip) --------------------------------- */
  defineCosmetic({
    id: 'dice_123_antenna', name: '1-2-3 Counter Crown', slot: 'hat', category: 'TrioEvo Game', icon: 'delapouite/dice-six-faces-three',
    tagline: 'Three bouncy spring-antennae holding glowing 1, 2, and 3 badges.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('tri_counter', '1-2-3 Tri-Color', TRIOEVO_ORANGE, TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('gold_counter', 'Gold Tally', '#E2A83A', '#5296C8', '#C65682'),
      swatch('mint_counter', 'Mint Pips', '#56A68C', '#DF7842', '#8363A8'),
    ],
  }),
  /* 5. POINTY LAWN-GNOME CAP (1-5F Pounce-Bloop) --------------------------- */
  defineCosmetic({
    id: 'garden_gnome_hat', name: 'Pointy Lawn-Gnome Cap', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/pine-tree',
    tagline: 'Stolen red felt gnome cap believed to crown Earth forest kings.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('meadow_gnome', 'Garden Crimson', '#C2423C', '#DF7468', '#F6EBD4'),
      swatch('moss_gnome', 'Moss Felt', '#567F58', '#7EA880', '#F6EBD4'),
      swatch('cobalt_gnome', 'Slate Gnome', '#4D6D94', '#7698BF', '#F6EBD4'),
    ],
  }),
  /* 6. PRISM CRYSTAL HEADBAND (1-6 Prism-Wing Zyl) ------------------------- */
  defineCosmetic({
    id: 'prism_headband', name: 'Prism Crystal Headband', slot: 'hat', category: 'TrioEvo Game', icon: 'delapouite/prism',
    tagline: 'Faceted Rainbow Prism crystal refracting Orange, Blue & Pink light.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('rainbow_prism', 'Tri-Rainbow Prism', '#62BBE6', '#E284B4', '#EBA43B'),
      swatch('aurora_prism', 'Aurora Shard', '#6EC8B4', '#9E82D4', '#F2CA58'),
      swatch('sunset_prism', 'Sunset Crystal', '#DF7C4C', '#D46484', '#F5DA68'),
    ],
  }),
  /* 7. TIN-FOIL TELEPATHY CROWN (1-7 Toot-Quill) --------------------------- */
  defineCosmetic({
    id: 'tinfoil_emperor_crown', name: 'Tin-Foil Telepathy Crown', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/radar-sweep',
    tagline: 'Hand-folded aluminum-foil spire hat with a bent paperclip dish.', physics: 'rigid', previewEmotion: 'aha_hint',
    swatches: [
      swatch('kitchen_foil', 'Aluminum Foil', '#CBD3DC', '#F2F5F8', '#8D98A6'),
      swatch('gold_foil_wrap', 'Candy-Wrapper Gold', '#E5C05C', '#FAF0C8', '#B58932'),
      swatch('rose_foil', 'Copper Foil', '#D89B84', '#FBE6DC', '#A66852'),
    ],
  }),
  /* 8. TICKING FUSE HEADBAND (1-9 Buzz-Fuzz) ------------------------------- */
  defineCosmetic({
    id: 'fuse_spark_headband', name: 'Ticking Fuse Headband', slot: 'hat', category: 'TrioEvo Game', icon: 'lorc/sparky-bomb',
    tagline: 'Goofy coiled cartoon fuse headband tipped with a paper sparkler.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('bomb_fuse', 'Iron Sparkler', '#424C5C', '#E67432', '#F5DA58'),
      swatch('berry_fuse', 'Berry Cracker', '#63466E', '#DF6488', '#F8DF7A'),
      swatch('teal_fuse', 'Plasma Fuse', '#3A5862', '#55C4BA', '#F5E48A'),
    ],
  }),
  /* 9. KITCHEN COLANDER HELMET (1-10 Commander Clank-Dome) ----------------- */
  defineCosmetic({
    id: 'colander_space_helm', name: 'Kitchen Colander Helmet', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/checked-shield',
    tagline: 'Upside-down metal pasta strainer revered as invincible armor.', physics: 'rigid', previewEmotion: 'shield_block',
    swatches: [
      swatch('stainless_pasta', 'Stainless Steel', '#C5CFD8', '#EFF4F8', '#637080'),
      swatch('enamel_red', 'Vintage Enamel Red', '#C44D44', '#F8EFE2', '#7D2922'),
      swatch('retro_mint_strainer', 'Kitchen Mint', '#7EC4B6', '#F4FAF8', '#45786E'),
    ],
  }),
  /* 10. GLASS BRAIN-JAR HELMET (2-4 Inspector Shush-Lens) ------------------ */
  defineCosmetic({
    id: 'glass_brain_jar', name: 'Glass Brain-Jar Helmet', slot: 'hat', category: 'Alien Tech', icon: 'lorc/brain',
    tagline: 'Bubbly clear bell-jar dome showcasing a cozy blushing pink brain.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('classic_brain_jar', 'Blushing Brain', '#B6E2F5', '#F0A4C4', '#7A8896'),
      swatch('mint_cortex', 'Mint Cortex', '#D0F5EE', '#8AD6B4', '#B88946'),
      swatch('lavender_noggin', 'Psychic Lavender', '#E0D6F5', '#C494E0', '#6C7484'),
    ],
  }),
  /* 11. YELLOW RAIN-BOOT HAT (2-8B Ram-Grudge) ----------------------------- */
  defineCosmetic({
    id: 'rubber_boot_hat', name: 'Yellow Rain-Boot Hat', slot: 'hat', category: 'Earth Salvage', icon: 'delapouite/sticky-boot',
    tagline: 'Bright yellow puddle-boot worn upside-down like royal couture.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('puddle_yellow', 'Puddle Yellow', '#EBC23C', '#FAF0B8', '#A85C24'),
      swatch('galosh_red', 'Rainy Red', '#C94A42', '#F8D4D0', '#423934'),
      swatch('pond_teal_boot', 'Pond Teal', '#56A29E', '#D4F2EE', '#3B4248'),
    ],
  }),
  /* 12. IMPERIAL PLUNGER HAT (2-9P Chrono-Swoop) --------------------------- */
  defineCosmetic({
    id: 'plunger_crown_hat', name: 'Imperial Plunger Hat', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/crown',
    tagline: 'Shiny red rubber toilet plunger suction-cupped proudly on the dome.', physics: 'bouncy', previewEmotion: 'victory_proud',
    swatches: [
      swatch('imperial_rubber', 'Imperial Red', '#CF4254', '#C48B54', '#F6B8C2'),
      swatch('golden_suction', 'Golden Spire', '#E2AC3E', '#8A5628', '#FAF0B8'),
      swatch('aqua_plunger', 'Aqua Suction', '#4FA2A8', '#C48B54', '#D0F4F6'),
    ],
  }),
  /* 13. TWIN SATELLITE-DISH ANTENNAE (3-1 Cinder-Dish) --------------------- */
  defineCosmetic({
    id: 'dish_antennae_band', name: 'Twin Satellite-Dish Antennae', slot: 'hat', category: 'Alien Tech', icon: 'delapouite/beam-satellite',
    tagline: 'Springy retro silver radar dishes wobbling atop your noggin.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('radar_silver', 'Retro Radar', '#9AA8B6', '#E6EEF4', '#52B2DF'),
      swatch('canyon_brass_dish', 'Spaceship Brass', '#C99B48', '#FAF0D2', '#DF6E38'),
      swatch('mint_signal', 'Mint Telemetry', '#70B8AC', '#E2F8F4', '#F2C654'),
    ],
  }),
  /* 14. CIRCUIT-COIL ANTENNA HOOD (3-3E2 Fang-Circuit) --------------------- */
  defineCosmetic({
    id: 'cyber_coil_hood', name: 'Circuit-Coil Antenna Hood', slot: 'hat', category: 'Alien Tech', icon: 'lorc/lightning-branches',
    tagline: 'Flared pastel-violet circuit-hood crackling with bolt antennae.', physics: 'rigid', previewEmotion: 'attack_fierce',
    swatches: [
      swatch('violet_cobra', 'Circuit Violet', '#9362BF', '#EBC24C', '#4C2E6B'),
      swatch('emerald_viper', 'Emerald Coil', '#4C8E78', '#F2CA58', '#2A5448'),
      swatch('crimson_fang', 'Crimson Circuit', '#B34852', '#76CBE0', '#5E242C'),
    ],
  }),
  /* 15. YELLOW CONSTRUCTION HARD-HAT (3-5 Dam-Bot Chomp) ------------------- */
  defineCosmetic({
    id: 'hard_hat_dome', name: 'Yellow Construction Hard-Hat', slot: 'hat', category: 'Earth Salvage', icon: 'lorc/gear-hammer',
    tagline: 'Dented Earth safety helmet strapped proudly over a buzzing brain.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('safety_canary', 'Safety Canary', '#EBC23C', TRIOEVO_BLUE, '#8A5220'),
      swatch('foreman_white', 'Foreman White', '#F5EFE2', TRIOEVO_ORANGE, '#8E8476'),
      swatch('crew_orange', 'Crew Orange', '#DF7432', '#FAF2DA', '#8C3F18'),
    ],
  }),
];
