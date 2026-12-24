import type { CosmeticItemDef } from '../types';
import { TRIOEVO_BLUE, TRIOEVO_ORANGE, TRIOEVO_PINK, defineCosmetic, swatch } from '../shapeDsl';

export const ALIEN_HATS_B: readonly CosmeticItemDef[] = [
  /* 16. MINER FOG-LAMP HELMET (3-7 Tunnel-Bore) ---------------------------- */
  defineCosmetic({
    id: 'headlamp_mining_cap', name: 'Miner Fog-Lamp Helmet', slot: 'hat', category: 'Earth Salvage', icon: 'delapouite/fog-light',
    tagline: 'Brass mining helmet fitted with a warm glowing Fog Lantern beam.', physics: 'rigid', previewEmotion: 'aha_hint',
    swatches: [
      swatch('copper_miner', 'Copper Brass', '#B56B34', '#F8DF68', '#7D4622'),
      swatch('iron_tunnel', 'Tunnel Pewter', '#6F7A88', '#8CE2F0', '#424954'),
      swatch('gold_prospector', 'Prospector Gold', '#D8A240', '#FAF2BA', '#8A5B22'),
    ],
  }),
  /* 17. MIRROR DISCO-BALL DOME (3-8 Chroma-Disco) -------------------------- */
  defineCosmetic({
    id: 'disco_ball_helmet', name: 'Mirror Disco-Ball Dome', slot: 'hat', category: 'Earth Salvage', icon: 'delapouite/sparkles',
    tagline: 'Sparkling tiled 1970s disco ball refracting TrioEvo light dots.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('disco_silver', '1970s Silver', '#D8E0E8', '#62BBE6', '#DF7AA8'),
      swatch('gold_boogie', 'Golden Boogie', '#EBC65C', '#DF7432', '#FAF2D2'),
      swatch('prism_club', 'Prism Club', '#C5B8E6', '#6ECFC2', '#F2C654'),
    ],
  }),
  /* 18. HOLO WILD-CARD CAP (3-8E Ink-Nebula) ------------------------------- */
  defineCosmetic({
    id: 'wildcard_jester_cap', name: 'Holo Wild-Card Cap', slot: 'hat', category: 'TrioEvo Game', icon: 'delapouite/jester-hat',
    tagline: 'Three-pronged jester cap tipped with Circle, Triangle & Bolt bells.', physics: 'flowing', previewEmotion: 'silly_blep',
    swatches: [
      swatch('holo_jester', 'Holo Wild-Card', '#B682DF', '#62BBE6', '#E68042'),
      swatch('classic_harlequin', 'Harlequin Velvet', '#C44D54', '#4C7A9E', '#EBC24C'),
      swatch('mint_trickster', 'Mint Trickster', '#63B8A2', '#DF84A8', '#EBC654'),
    ],
  }),
  /* 19. TURBO-CORTEX AERO FIN (4-2 Hyper-Buzz) ----------------------------- */
  defineCosmetic({
    id: 'speed_goggles_helm', name: 'Turbo-Cortex Aero Fin', slot: 'hat', category: 'Alien Tech', icon: 'delapouite/speedometer',
    tagline: 'Streamlined cryo-rocket fin built for supersonic match streaks.', physics: 'rigid', previewEmotion: 'fired_up',
    swatches: [
      swatch('cryo_aero', 'Cryo Rocket', '#5CB8E6', '#DF7484', '#F5DA58'),
      swatch('mint_turbo', 'Mint Turbo', '#63B8A6', '#DF7C42', '#FAF0B8'),
      swatch('crimson_jet', 'Mach Crimson', '#C44D46', '#CFD6DE', '#F5DA58'),
    ],
  }),
  /* 20. DECOY-MASK CROWN (4-2E2 Razor-Pulse) ------------------------------- */
  defineCosmetic({
    id: 'decoy_duck_mask', name: 'Decoy-Mask Crown', slot: 'hat', category: 'TrioEvo Game', icon: 'lorc/double-face-mask',
    tagline: 'Cheeky split-personality paper mask tipping off sneaky Decoys.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('split_decoy', 'Split Orange/Blue', TRIOEVO_ORANGE, TRIOEVO_BLUE, '#FAF2DA'),
      swatch('berry_mint_mask', 'Berry & Mint', TRIOEVO_PINK, '#5BB4A8', '#FAF2DA'),
      swatch('sun_moon_mask', 'Sun & Moon', '#E6B242', '#555A96', '#FAF2DA'),
    ],
  }),
  /* 21. CORAL-CORTEX CROWN (4-4 Sting-Lotus) ------------------------------- */
  defineCosmetic({
    id: 'coral_psychic_crest', name: 'Coral-Cortex Crown', slot: 'hat', category: 'Alien Tech', icon: 'lorc/psychic-waves',
    tagline: 'Branching pastel-coral psychic antlers pulsing with telepathy.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('reef_psychic', 'Pastel Coral', '#E67A7A', '#F8B6B6', '#F5DA68'),
      swatch('lavender_antler', 'Astral Lavender', '#A882D4', '#DEC8F8', '#86E2E8'),
      swatch('seafoam_coral', 'Seafoam Reef', '#63B8A6', '#B8EFE2', '#F5DA68'),
    ],
  }),
  /* 22. ANTI-GRAVITY ORBIT RING (4-6 Viper-Clock) -------------------------- */
  defineCosmetic({
    id: 'gravity_halo', name: 'Anti-Gravity Orbit Ring', slot: 'hat', category: 'Alien Tech', icon: 'delapouite/moon-orbit',
    tagline: 'Glowing Saturn orbit ring with tiny spinning pastel paper moons.', physics: 'floating', previewEmotion: 'phew_relief',
    swatches: [
      swatch('saturn_mint', 'Saturn Mint', '#6ECFC2', '#EBC654', '#DF84B0'),
      swatch('celestial_gold', 'Solar Orbit', '#EBC24C', '#FAF0B8', '#62BBE6'),
      swatch('nebula_ring', 'Nebula Ring', '#A882DF', '#E8C4F8', '#6ECFC2'),
    ],
  }),
  /* 23. ABYSSAL BUBBLE-BRAIN TIARA (4-7E2 Octo-Oracle) --------------------- */
  defineCosmetic({
    id: 'psychic_bubble_crown', name: 'Abyssal Bubble-Brain Tiara', slot: 'hat', category: 'Alien Tech', icon: 'lorc/jellyfish',
    tagline: 'Translucent jellyfish-dome crown pulsing with deep-space glow.', physics: 'floating', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('abyssal_jelly', 'Abyssal Jelly', '#9C6FD4', '#86DFEA', '#F5DA68'),
      swatch('moon_medusa', 'Moon Medusa', '#DF8CB4', '#BEEEF5', '#FAF0B8'),
      swatch('biolum_teal', 'Deep Biolum', '#4998A8', '#A8F5E0', '#F5DA68'),
    ],
  }),
  /* 24. THAWED HOLO-ICE CROWN (4-10 Fang-Dominion) ------------------------- */
  defineCosmetic({
    id: 'ice_prism_crest', name: 'Thawed Holo-Ice Crown', slot: 'hat', category: 'TrioEvo Game', icon: 'lorc/ice-cube',
    tagline: 'Crystalline Ice-Block cube thawing into shimmering Holo sparkles.', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('holo_ice_cube', 'Holo Ice-Block', '#86CCF0', '#E6F7FD', '#E28AB8'),
      swatch('glacier_mint_cube', 'Glacier Mint', '#7CD4C8', '#E8FAF6', '#F5DA68'),
      swatch('amethyst_frost', 'Amethyst Frost', '#B49CE6', '#F2ECFC', '#78D4EE'),
    ],
  }),
  /* 25. ASTRAL DRACONIS HORNS (4-11 Arch-Psychic Draconis) ----------------- */
  defineCosmetic({
    id: 'crystal_dragon_horns', name: 'Astral Draconis Horns', slot: 'hat', category: 'Alien Tech', icon: 'lorc/dragon-head',
    tagline: 'Stardust crystal horns framing a grand psychic dragon-cortex.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('amethyst_draconis', 'Astral Amethyst', '#8B54C4', '#EBC24C', '#6CC4EA'),
      swatch('frost_wyrm', 'Frost Wyrm', '#56A4D4', '#D4DCE4', '#FAF0B8'),
      swatch('ember_draconis', 'Ember Dragon', '#C44A46', '#EBC24C', '#F8DF7A'),
    ],
  }),
  /* 26. TRI-SHAPE DIADEM (5-2 Void-Maw Omega) ------------------------------ */
  defineCosmetic({
    id: 'tri_shape_crown', name: 'Tri-Shape Diadem', slot: 'hat', category: 'TrioEvo Game', icon: 'lorc/crown',
    tagline: 'Gilded crown inlaid with Orange Circle, Blue Triangle & Pink Bolt.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('tri_diadem_gold', 'Tri-Shape Gold', '#E6AE3C', TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('platinum_diadem', 'Star Platinum', '#CFD6DE', '#45A2DB', '#C6528C'),
      swatch('rose_gold_diadem', 'Rose Sovereign', '#DC9682', '#559ECE', '#A84E7E'),
    ],
  }),
  /* 27. VOID-CLOCK STAR HOOD (5-3 Chrono-Reaper Nyx) ----------------------- */
  defineCosmetic({
    id: 'starlight_hood_veil', name: 'Void-Clock Star Hood', slot: 'hat', category: 'Alien Tech', icon: 'lorc/moon',
    tagline: 'Deep stardust cowl housing a glowing pastel nebula-brain.', physics: 'flowing', previewEmotion: 'focused',
    swatches: [
      swatch('midnight_stardust', 'Midnight Stardust', '#3B3778', '#EBC24C', '#B894E6'),
      swatch('eclipse_plum', 'Eclipse Plum', '#5E3868', '#F2CE68', '#E69EC6'),
      swatch('abyssal_veil', 'Abyssal Indigo', '#2D4866', '#CFD6DE', '#86DFEA'),
    ],
  }),
  /* 28. GALAXY-BRAIN ORRERY DOME (5-5 FINALE OVERLORD 1: All the Brains!) -- */
  defineCosmetic({
    id: 'all_brains_dome', name: 'Galaxy-Brain Orrery Dome', slot: 'hat', category: 'Alien Tech', icon: 'lorc/brainstorm',
    tagline: 'Celestial planetarium dome with tiny orbiting pastel mini-brains.', physics: 'floating', previewEmotion: 'victory_proud',
    swatches: [
      swatch('all_brains_royal', 'Supreme Orrery', '#EB94BE', '#B88EE6', '#EBC24C'),
      swatch('mint_constellation', 'Mint Synapse', '#7ED4BA', '#76BAE6', '#F2CA58'),
      swatch('solar_cortex', 'Solar Cortex', '#E89B64', '#DF80A4', '#FAF0B8'),
    ],
  }),
  /* 29. TRI-CORTEX LIGHTNING HALO (5-5 FINALE OVERLORD 2: Nebula Tri-Hydra!) */
  defineCosmetic({
    id: 'tri_lightning_halo', name: 'Tri-Cortex Lightning Halo', slot: 'hat', category: 'Alien Tech', icon: 'lorc/lightning-branches',
    tagline: 'Crackling Orange, Blue & Pink cartoon lightning crown.', physics: 'floating', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('tri_hydra_storm', 'Tri-Cortex Storm', TRIOEVO_ORANGE, TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('solar_tempest', 'Solar Tempest', '#EBC24C', '#62BBE6', '#DF7432'),
      swatch('nebula_volt', 'Nebula Volt', '#6ECFC2', '#A882DF', '#DF7AA8'),
    ],
  }),
  /* 30. HOURGLASS CHRONO-BRAIN DOME (5-5 FINALE OVERLORD 3: Chrono-Architect Zero!) */
  defineCosmetic({
    id: 'hourglass_brain_helm', name: 'Hourglass Chrono-Brain Dome', slot: 'hat', category: 'Alien Tech', icon: 'lorc/sands-of-time',
    tagline: 'Crystal hourglass dome swirling with stardust brain-waves & gold sand.', physics: 'floating', previewEmotion: 'focused',
    swatches: [
      swatch('chrono_zero_brass', 'Chrono Brass', '#E6AE3C', '#F0A4C4', '#92D4F2'),
      swatch('stasis_platinum', 'Stasis Silver', '#C5CFD8', '#86DFEA', '#E0D6F5'),
      swatch('hyper_copper', 'Hyper Copper', '#CC7446', '#F5DA68', '#C6F2E8'),
    ],
  }),
];
