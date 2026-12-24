import type { CosmeticItemDef } from '../types';
import { TRIOEVO_BLUE, TRIOEVO_ORANGE, TRIOEVO_PINK, defineCosmetic, swatch } from '../shapeDsl';

export const ALIEN_NECKWEAR: readonly CosmeticItemDef[] = [
  /* 1. ECHO-RIPPLE COLLAR (1-5F Pounce-Bloop) ------------------------------ */
  defineCosmetic({
    id: 'echo_ripple_collar', name: 'Echo-Ripple Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/echo-ripples',
    tagline: 'Concentric glowing teal sonic-ring collar pulsing with echoes.', physics: 'bouncy', previewEmotion: 'focused',
    swatches: [
      swatch('echo_teal', 'Echo Turquoise', '#359E94', '#A5E6DC', '#E2AC44'),
      swatch('sonic_indigo', 'Sonic Indigo', '#56649E', '#C5CFF2', '#EBC254'),
      swatch('pulse_coral', 'Pulse Coral', '#C96356', '#F7D2C8', '#EBC254'),
    ],
  }),
  /* 2. MARKER TARGET COLLAR (2-3 Snare-Spinner) ---------------------------- */
  defineCosmetic({
    id: 'magnet_mark_collar', name: 'Marker Target Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/archery-target',
    tagline: 'Crimson horseshoe marker pendant pulling metallic shapes.', physics: 'bouncy', previewEmotion: 'aha_hint',
    swatches: [
      swatch('crimson_magnet', 'Crimson Marker', '#C4453B', '#D6DDE4', '#3F4652'),
      swatch('cobalt_pole', 'Cobalt Pole', '#3D7CB8', '#E2E7EC', '#423934'),
      swatch('honey_lodestone', 'Gold Lodestone', '#D99B38', '#EAECEF', '#4F3E34'),
    ],
  }),
  /* 3. LINKED-RINGS SASH (2-5C Napper-Tug) --------------------------------- */
  defineCosmetic({
    id: 'link_ring_sash', name: 'Linked-Rings Sash', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/linked-rings',
    tagline: 'Interlocking pewter & coral chain-link scarf pulsing with energy.', physics: 'flowing', previewEmotion: 'confident',
    swatches: [
      swatch('pewter_coral', 'Pewter & Coral', '#7D8B99', '#DF7484', '#E9EEF2'),
      swatch('brass_sky', 'Brass & Sky', '#C99B44', '#5FA6C8', '#FAF0D2'),
      swatch('slate_mint', 'Slate & Mint', '#566474', '#67B8A8', '#E0F5F0'),
    ],
  }),
  /* 4. LUCKY CLOVER TIE (2-8 Feint-Pip) ---------------------------------- */
  defineCosmetic({
    id: 'clover_feather_badge', name: 'Lucky Clover Tie', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/clover',
    tagline: 'Glowing emerald four-leaf clover emblem clasped on a cream ribbon.', physics: 'flowing', previewEmotion: 'phew_relief',
    swatches: [
      swatch('clover_emerald', 'Clover Emerald', '#3E9B76', '#F8EFE0', '#276B50'),
      swatch('lucky_gold', 'Lucky Gold', '#E2B246', '#FBF4E4', '#A87822'),
      swatch('blossom_charm', 'Blossom Charm', '#D47B8E', '#FAF2EE', '#9E4C60'),
    ],
  }),
  /* 5. MIXTAPE MEDALLION CHAIN (3-2 Jammer-Zix) ---------------------------- */
  defineCosmetic({
    id: 'cassette_tape_chain', name: 'Mixtape Medallion Chain', slot: 'neck', category: 'Earth Salvage', icon: 'delapouite/sound-on',
    tagline: 'Chunky gold chain sporting a retro Earth mixtape cassette.', physics: 'bouncy', previewEmotion: 'cool_shades',
    swatches: [
      swatch('retro_gold_tape', 'Gold Mixtape', '#E5B242', '#FAF0D6', '#3282BF'),
      swatch('coral_boom', 'Sunset Tape', '#DF9B48', '#FBF1E4', '#D6634B'),
      swatch('silver_jam', 'Chrome Chain', '#C5CDD6', '#FAF2E2', '#9E4B7C'),
    ],
  }),
  /* 6. SHADING SURGE SCARF (3-3 Matriarch Vox-Ant) ------------------------- */
  defineCosmetic({
    id: 'shading_stripe_scarf', name: 'Shading Surge Scarf', slot: 'neck', category: 'TrioEvo Game', icon: 'delapouite/palette',
    tagline: 'Three-panel knit scarf displaying Solid, Striped & Open patterns.', physics: 'flowing', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('tri_shading', 'Tri-Pattern', TRIOEVO_ORANGE, TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('pastel_surge', 'Pastel Surge', '#E2874C', '#5FA2CC', '#C66A94'),
      swatch('vintage_knit', 'Storybook Knit', '#C45946', '#557A9E', '#7D5486'),
    ],
  }),
  /* 7. TICKING BOMB-BEAD COLLAR (3-3E Detonator Swarm-Pods) ---------------- */
  defineCosmetic({
    id: 'plasma_bomb_collar', name: 'Ticking Bomb-Bead Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/time-bomb',
    tagline: 'Playful necklace of cartoon time-bomb charms sizzling with sparks.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('iron_fuse', 'Iron Sparkler', '#3E4754', '#DF6E32', '#F5D658'),
      swatch('berry_pop', 'Berry Poppers', '#5A3F5C', '#DF6C88', '#F8DF8A'),
      swatch('teal_plasma', 'Plasma Bead', '#36545C', '#5AC4BA', '#F5E49E'),
    ],
  }),
  /* 8. TWIN-SEED BANDANA (3-4 Hustle-Giggle) ------------------------------- */
  defineCosmetic({
    id: 'twin_badge_bandana', name: 'Twin-Seed Bandana', slot: 'neck', category: 'TrioEvo Game', icon: 'delapouite/gemini',
    tagline: 'Split orange-and-blue kerchief celebrating double Twin Seed pops.', physics: 'flowing', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('twin_orange_blue', 'Twin Seed Classic', TRIOEVO_ORANGE, TRIOEVO_BLUE, '#FFF6E6'),
      swatch('twin_berry_gold', 'Berry & Gold', TRIOEVO_PINK, '#DF9B38', '#FFF6E6'),
      swatch('twin_sage_coral', 'Sage & Coral', '#569478', '#D46652', '#FFF6E6'),
    ],
  }),
  /* 9. CRYO-COOLER FIN COLLAR (4-8 Cryo-Cortex) ---------------------------- */
  defineCosmetic({
    id: 'cryo_dome_collar', name: 'Cryo-Cooler Fin Collar', slot: 'neck', category: 'Alien Tech', icon: 'lorc/snowflake-1',
    tagline: 'Frosted ice-blue radiator ruff keeping overclocked brains chill.', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('cryo_frost', 'Cryo Frost', '#72BFE0', '#E2F5FC', '#3978A8'),
      swatch('glacier_mint', 'Glacier Mint', '#6EC8BA', '#E0FAF5', '#387D75'),
      swatch('polar_lavender', 'Polar Mist', '#9C96D8', '#ECEAF9', '#5D5696'),
    ],
  }),
  /* 10. SPARK-FUSE BANDOLIER SCARF (4-9 Oracle Cyclo-Vox) ------------------ */
  defineCosmetic({
    id: 'long_fuse_sash', name: 'Spark-Fuse Bandolier Scarf', slot: 'neck', category: 'TrioEvo Game', icon: 'delapouite/time-dynamite',
    tagline: 'Striped red-tipped countdown fuse wrap crackling with timing power.', physics: 'flowing', previewEmotion: 'fired_up',
    swatches: [
      swatch('classic_fuse', 'Countdown Red', '#C4473E', '#F5E9D0', '#F5CE52'),
      swatch('tangerine_fuse', 'Tangerine Fuse', '#DF7432', '#FBF2E2', '#FFE06B'),
      swatch('midnight_spark', 'Starlight Fuse', '#566494', '#EFEAE0', '#EBC654'),
    ],
  }),
  /* 11. COSMIC TENTACLE SCARF (5-1 Admiral Tentacortex) -------------------- */
  defineCosmetic({
    id: 'tentacle_scarf', name: 'Cosmic Tentacle Scarf', slot: 'neck', category: 'Alien Tech', icon: 'delapouite/kraken-tentacle',
    tagline: 'Playful spotted violet space-cephalopod wrap with curly tips.', physics: 'flowing', previewEmotion: 'silly_blep',
    swatches: [
      swatch('nebula_octo', 'Nebula Violet', '#7D58A8', '#E698B8', '#D8C8F2'),
      swatch('deep_teal_squid', 'Abyssal Teal', '#49868C', '#F0B69C', '#BEECE8'),
      swatch('coral_kraken', 'Coral Kraken', '#C4646A', '#F6DF9C', '#F6D4D6'),
    ],
  }),
  /* 12. TRI-CORTEX PRISM COLLAR (5-5 Nebula Tri-Hydra) --------------------- */
  defineCosmetic({
    id: 'prism_collar_crest', name: 'Tri-Cortex Prism Collar', slot: 'neck', category: 'TrioEvo Game', icon: 'lorc/gem-pendant',
    tagline: 'Triple-gem cosmic collar channeling Orange, Blue & Pink prisms.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('tri_cortex_gold', 'Tri-Cortex Gold', '#E6B242', TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('nebula_silver', 'Nebula Silver', '#C5CFD8', '#45A2DB', '#C6528C'),
      swatch('astral_indigo', 'Astral Indigo', '#635A9E', '#EBC654', '#DF6E38'),
    ],
  }),
];
