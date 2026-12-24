import type { CosmeticItemDef } from '../types';
import { TRIOEVO_BLUE, TRIOEVO_ORANGE, TRIOEVO_PINK, defineCosmetic, swatch } from '../shapeDsl';

export const ALIEN_PROPS: readonly CosmeticItemDef[] = [
  /* 1. WOODEN SPOON SCEPTER (1-1 Scout Bloop) ------------------------------ */
  defineCosmetic({
    id: 'wooden_spoon_scepter', name: 'Wooden Spoon Scepter', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/crystal-wand',
    tagline: 'Class-A Earth kitchen relic wielded like an ancient cosmic staff.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('beechwood_spoon', 'Warm Beechwood', '#C48B54', '#E2B482', '#8A5628'),
      swatch('cherry_ladle', 'Cherry Wood', '#9E543B', '#C97B60', '#6B3322'),
      swatch('bamboo_scepter', 'Bamboo Scepter', '#D8BA74', '#EFE0AE', '#9B7D3E'),
    ],
  }),
  /* 2. CHROME KARAOKE MIC (1-7 Toot-Quill) --------------------------------- */
  defineCosmetic({
    id: 'karaoke_mic_prop', name: 'Chrome Karaoke Mic', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/shouting',
    tagline: 'Stolen Earth bowling-alley microphone for cosmic Rally boasts.', physics: 'bouncy', previewEmotion: 'powerup_hype',
    swatches: [
      swatch('bowling_chrome', 'Bowling Chrome', '#9AA6B4', '#E2E8EE', '#3E4652'),
      swatch('popstar_gold', 'Popstar Gold', '#E2B448', '#FAF0C4', '#5A3F5C'),
      swatch('rose_karaoke', 'Rose Encore', '#D88AA2', '#FBE6EE', '#493D4C'),
    ],
  }),
  /* 3. RETRO ZAP-BUBBLE RAYGUN (1-10 Commander Clank-Dome) ----------------- */
  defineCosmetic({
    id: 'plasma_ray_wand', name: 'Retro Zap-Bubble Raygun', slot: 'prop', category: 'Alien Tech', icon: 'lorc/laser-blast',
    tagline: '1950s sci-fi teal-and-coral blaster firing pastel star-bubbles.', physics: 'bouncy', previewEmotion: 'attack_fierce',
    swatches: [
      swatch('atomic_teal', 'Atomic Teal', '#45A89E', '#DF7282', '#F5DA68'),
      swatch('raygun_crimson', 'Mars Crimson', '#C44D46', '#CFD6DE', '#78D4DF'),
      swatch('cosmic_gold', 'Galactic Brass', '#DCA442', '#635A9E', '#8BD8DC'),
    ],
  }),
  /* 4. QUILTED OVEN-MITT SHIELD (2-2 Ember-Gloop) -------------------------- */
  defineCosmetic({
    id: 'oven_mitt_gauntlets', name: 'Quilted Oven-Mitt Shield', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/fire-shield',
    tagline: 'Puffy checkered kitchen mitt treasured as an anti-plasma shield.', physics: 'bouncy', previewEmotion: 'shield_block',
    swatches: [
      swatch('gingham_red', 'Kitchen Gingham', '#CF4E44', '#FAF0E2', '#E8B242'),
      swatch('country_blue', 'Country Blue', '#5680AD', '#FAF3E6', '#DF9B48'),
      swatch('herb_check', 'Sage Baker', '#63946E', '#FAF3E6', '#D46652'),
    ],
  }),
  /* 5. STAR-POD ABDUCTION LANTERN (2-7 Hoot-Beam) -------------------------- */
  defineCosmetic({
    id: 'void_lantern_prop', name: 'Star-Pod Abduction Lantern', slot: 'prop', category: 'Alien Tech', icon: 'lorc/lantern-flame',
    tagline: 'Miniature glowing tractor-jar lantern carrying a twinkling star.', physics: 'floating', previewEmotion: 'aha_hint',
    swatches: [
      swatch('tractor_lantern', 'Tractor Star', '#E6AE3C', '#8CE2EC', '#7D4E28'),
      swatch('nebula_lantern', 'Nebula Pod', '#CFA052', '#D4B0F2', '#5A446E'),
      swatch('firefly_jar', 'Meadow Firefly', '#DF9B42', '#C6F2B8', '#6B4E34'),
    ],
  }),
  /* 6. TOILET-PLUNGER WAND (2-10 Dr. Web-Plunger) -------------------------- */
  defineCosmetic({
    id: 'plunger_magic_wand', name: 'Toilet-Plunger Wand', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/crystal-wand',
    tagline: 'Red rubber plunger waved enthusiastically as an arcane scepter.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('classic_plunger', 'Classic Rubber', '#CF4254', '#C48B54', '#F5DA68'),
      swatch('royal_plunger', 'Royal Plum', '#8F4C8E', '#D9AE5A', '#8BE2E6'),
      swatch('mint_plunger', 'Mint Suction', '#4FA69A', '#C48B54', '#F5DA68'),
    ],
  }),
  /* 7. SCAVENGED RETRO BOOMBOX (3-2 Jammer-Zix) ---------------------------- */
  defineCosmetic({
    id: 'retro_boombox_prop', name: 'Scavenged Retro Boombox', slot: 'prop', category: 'Earth Salvage', icon: 'delapouite/sound-on',
    tagline: 'Chunky 1980s teal-and-orange cassette boombox blasting zaps.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('boombox_1984', '1984 Teal & Orange', '#3B968A', '#DF7432', '#3B4452'),
      swatch('silver_blaster', 'Chrome Blaster', '#BCC5CF', '#C94D46', '#3B4048'),
      swatch('synth_violet', 'Synthwave Plum', '#785A9E', '#EBC254', '#342E42'),
    ],
  }),
  /* 8. CRYSTAL GLASS-SWORD PROP (3-9 Chrono-Crow) -------------------------- */
  defineCosmetic({
    id: 'glass_blade_scepter', name: 'Crystal Glass-Sword Prop', slot: 'prop', category: 'TrioEvo Game', icon: 'lorc/shard-sword',
    tagline: 'Faceted sky-blue cartoon crystal blade sparkling with clean polish.', physics: 'rigid', previewEmotion: 'attack_fierce',
    swatches: [
      swatch('glass_ice', 'Glass Ice', '#86D0F0', '#E6F7FD', '#3B7EB5'),
      swatch('rose_quartz_blade', 'Rose Quartz', '#E8A4BE', '#FDF0F5', '#964C6C'),
      swatch('emerald_shard', 'Emerald Shard', '#78C8A4', '#E8FAF2', '#387A5E'),
    ],
  }),
  /* 9. SIZZLING HOT-POTATO SPATULA (3-10 DJ Ram-Toaster) ------------------- */
  defineCosmetic({
    id: 'hot_potato_wand', name: 'Sizzling Hot-Potato Spatula', slot: 'prop', category: 'TrioEvo Game', icon: 'delapouite/potato',
    tagline: 'Flaming cartoon Hot Potato balanced perilously on a spatula.', physics: 'bouncy', previewEmotion: 'fired_up',
    swatches: [
      swatch('sizzling_spud', 'Sizzling Spud', TRIOEVO_ORANGE, '#CFD6DE', '#F5DA68'),
      swatch('blue_flame_spud', 'Blue-Flame Fry', '#3B96D4', '#CFD6DE', '#B8EEFA'),
      swatch('gold_grill', 'Golden Grill', '#DF6E38', '#E2B652', '#FAF0B8'),
    ],
  }),
  /* 10. RETRO FOAM BARBELL (4-2E Slam-Cortex) ------------------------------ */
  defineCosmetic({
    id: 'gravity_dumbbell_prop', name: 'Retro Foam Barbell', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/fist',
    tagline: 'Absurdly colorful 1980s gym barbell hoisted by a brain-dome jock.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('gym_1985', '1985 Aerobics', '#E67A34', '#52A8DF', '#4E5866'),
      swatch('berry_pump', 'Berry Pump', '#CF628C', '#EBC654', '#464C58'),
      swatch('iron_classic', 'Iron Strongman', '#49505C', '#8E99A6', '#C8A048'),
    ],
  }),
  /* 11. COSMIC JUDGE GAVEL (4-5 Magistrate Frost-Mind) --------------------- */
  defineCosmetic({
    id: 'gavel_laser_prop', name: 'Cosmic Judge Gavel', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/gear-hammer',
    tagline: 'Wooden Earth courtroom gavel enforcing strict mistake penalties.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('frost_magistrate', 'Cryo Walnut', '#A8642C', '#86CCF0', '#FAF0D6'),
      swatch('brass_court', 'Brass Courtroom', '#8F4D2A', '#E6B84C', '#FAF2DA'),
      swatch('ebony_verdict', 'Ebony Verdict', '#494246', '#C96356', '#FAF0D6'),
    ],
  }),
  /* 12. ARCADE CONTROL STICK (4-5E Monolith-Brain) ------------------------- */
  defineCosmetic({
    id: 'arcade_joystick_prop', name: 'Arcade Control Stick', slot: 'prop', category: 'Earth Salvage', icon: 'delapouite/puzzle',
    tagline: 'Classic red ball-top arcade stick piloting a floating monolith.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('cherry_arcade', 'Arcade Classic', '#CF453E', '#424B58', '#EBC654'),
      swatch('retro_cream', 'Famicom Cream', '#C44542', '#EFE6D2', '#428DC4'),
      swatch('cabinet_blue', 'Cabinet Blue', '#498DC4', '#3B4252', '#DF7432'),
    ],
  }),
  /* 13. BRASS BICYCLE HONK-HORN (4-7 Honk-Vortex) -------------------------- */
  defineCosmetic({
    id: 'vortex_honk_horn', name: 'Brass Bicycle Honk-Horn', slot: 'prop', category: 'Earth Salvage', icon: 'lorc/hunting-horn',
    tagline: 'Squeaky antique bulb-horn blamed for chaotic board shuffles.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('antique_honk', 'Brass & Red Bulb', '#E6B23C', '#D44B46', '#FAF0B8'),
      swatch('chrome_clown', 'Chrome & Berry', '#CFD6DE', '#B8548A', '#FFFFFF'),
      swatch('copper_toot', 'Copper & Teal', '#C97A4B', '#4FA29A', '#FAF0D2'),
    ],
  }),
  /* 14. SUPREME PRISM BATON (5-5 All the Brains) --------------------------- */
  defineCosmetic({
    id: 'scepter_of_trioevo', name: 'Supreme Prism Baton', slot: 'prop', category: 'TrioEvo Game', icon: 'delapouite/prism',
    tagline: 'Mothership royal baton topped with spinning Circle, Triangle & Bolt.', physics: 'floating', previewEmotion: 'victory_proud',
    swatches: [
      swatch('supreme_tri_prism', 'Tri-Pattern Royal', '#EBC24C', TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('astral_platinum', 'Astral Platinum', '#CFD6DE', '#45A2DB', '#C6528C'),
      swatch('cosmic_rose', 'Nebula Rose', '#DF9B68', '#67C4B8', '#9B6EC4'),
    ],
  }),
  /* 15. TWIN-BELL ALARM SCEPTER (5-5 Chrono-Architect Zero) ---------------- */
  defineCosmetic({
    id: 'retro_alarm_staff', name: 'Twin-Bell Alarm Scepter', slot: 'prop', category: 'Earth Salvage', icon: 'delapouite/alarm-clock',
    tagline: 'Giant ringing retro red twin-bell alarm clock mounted on a brass staff.', physics: 'bouncy', previewEmotion: 'urgent_sweat',
    swatches: [
      swatch('cherry_alarm', 'Cherry Alarm', '#C9443C', '#E6B84C', '#FAF4E2'),
      swatch('mint_retro_clock', '1950s Mint Clock', '#63A89E', '#E2B448', '#FAF4E2'),
      swatch('cobalt_chrono', 'Cobalt Bell', '#4978A8', '#CFD6DE', '#FAF4E2'),
    ],
  }),
];
