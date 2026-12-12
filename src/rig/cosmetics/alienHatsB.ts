import { CosmeticItemDef } from '../types';
import {
  castShadow,
  darken,
  hatGroup,
  hatLocalToWorld,
  HIGHLIGHT,
  INK,
  lighten,
  makePlushOrb,
  makeTone,
  NSHAPES_BLUE,
  NSHAPES_ORANGE,
  NSHAPES_PINK,
  SW,
  triShapeBolt,
  triShapeTriangle,
} from './shading';

/* -------------------------------------------------------------------------- */
/* Final 15 New Alien Invasion Hats (Worlds 3–5 & 3 Finale Overlord Crowns!)  */
/* Local crown space: x in [-20, 20], y=0 at crown (stay within y in [-20, 8])*/
/* -------------------------------------------------------------------------- */

export const ALIEN_HATS_B: readonly CosmeticItemDef[] = [
  /* 16. MINER FOG-LAMP HELMET (3-7 Tunnel-Bore) ---------------------------- */
  {
    id: 'headlamp_mining_cap',
    name: 'Miner Fog-Lamp Helmet',
    slot: 'hat',
    tagline: 'Brass mining helmet fitted with a warm glowing Fog Lantern beam.',
    category: 'Earth Salvage',
    icon: 'delapouite/fog-light',
    free: true,
    physics: 'rigid',
    previewEmotion: 'aha_hint',
    defaultColors: {
      primary: '#B56B34', // Rounded copper-brass miner helmet
      secondary: '#F8DF68', // Warm glowing amber Fog-Lantern headlamp
      accent: '#7D4622', // Riveted leather brim & lamp housing
      stroke: INK,
    },
    swatches: [
      {
        id: 'copper_miner',
        name: 'Copper Brass',
        colors: { primary: '#B56B34', secondary: '#F8DF68', accent: '#7D4622', stroke: INK },
      },
      {
        id: 'iron_tunnel',
        name: 'Tunnel Pewter',
        colors: { primary: '#6F7A88', secondary: '#8CE2F0', accent: '#424954', stroke: INK },
      },
      {
        id: 'gold_prospector',
        name: 'Prospector Gold',
        colors: { primary: '#D8A240', secondary: '#FAF2BA', accent: '#8A5B22', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -15.6 3.6 Q 0 6.6 15.6 3.6 Q 0 5.0 -15.6 3.6 Z', 0.24),
        // Rounded copper-brass miner dome
        {
          kind: 'path',
          d: 'M -14.6 2.0 C -14.4 -8.0, -8.2 -13.4, 0 -13.4 C 8.2 -13.4, 14.4 -8.0, 14.6 2.0 Z',
          gradient: makeTone(colors.primary, 0.24, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Curved miner visor brim
        {
          kind: 'path',
          d: 'M -16.4 1.4 Q 0 -1.0 16.4 1.4 C 16.4 3.8, 13.6 5.0, 10.6 4.4 Q 0 2.8 -10.6 4.4 C -13.6 5.0, -16.4 3.8, -16.4 1.4 Z',
          gradient: makeTone(colors.accent, 0.2, 0.22),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Soft radial Fog-Lantern glow halo around the headlamp!
        {
          kind: 'circle',
          cx: 0,
          cy: -7.0,
          r: 8.6,
          radialGradient: {
            cx: 0.5,
            cy: 0.5,
            r: 0.5,
            stops: [
              { offset: 0, color: colors.secondary, opacity: 0.52 },
              { offset: 0.65, color: colors.secondary, opacity: 0.16 },
              { offset: 1, color: colors.secondary, opacity: 0 },
            ],
          },
          skipInSilhouette: true,
        },
        // Riveted brass Fog-Lantern headlamp bezel & glowing lens
        { kind: 'circle', cx: 0, cy: -7.0, r: 5.0, gradient: makeTone(colors.accent, 0.24, 0.22), stroke: ink, strokeWidth: 1.9 },
        { kind: 'circle', cx: 0, cy: -7.0, r: 3.4, radialGradient: makePlushOrb(colors.secondary, 0.5, 0.12), stroke: ink, strokeWidth: 1.1 },
        { kind: 'sparkle', cx: -1.2, cy: -8.2, r: 1.3, fill: HIGHLIGHT, skipInSilhouette: true },
        { kind: 'rim', d: 'M -10.4 -5.4 C -9.0 -8.8, -6.6 -10.8, -4.4 -11.4', strokeWidth: 1.6, opacity: 0.6 },
      ]);
    },
  },

  /* 17. MIRROR DISCO-BALL DOME (3-8 Chroma-Disco) -------------------------- */
  {
    id: 'disco_ball_helmet',
    name: 'Mirror Disco-Ball Dome',
    slot: 'hat',
    tagline: 'Sparkling tiled 1970s disco ball refracting NShapes light dots.',
    category: 'Earth Salvage',
    icon: 'delapouite/sparkles',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'ecstatic_joy',
    defaultColors: {
      primary: '#D8E0E8', // Tiled silver 1970s mirror disco ball
      secondary: '#62BBE6', // Blue tile glints
      accent: '#DF7AA8', // Pink tile glints
      stroke: INK,
    },
    swatches: [
      {
        id: 'disco_silver',
        name: '1970s Silver',
        colors: { primary: '#D8E0E8', secondary: '#62BBE6', accent: '#DF7AA8', stroke: INK },
      },
      {
        id: 'gold_boogie',
        name: 'Golden Boogie',
        colors: { primary: '#EBC65C', secondary: '#DF7432', accent: '#FAF2D2', stroke: INK },
      },
      {
        id: 'prism_club',
        name: 'Prism Club',
        colors: { primary: '#C5B8E6', secondary: '#6ECFC2', accent: '#F2C654', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -13.0 3.0 Q 0 5.6 13.0 3.0 Q 0 4.2 -13.0 3.0 Z', 0.22),
        // Little metal disco-ball hanging eyelet ring at top!
        { kind: 'circle', cx: 0, cy: -18.8, r: 1.9, fill: 'none', stroke: ink, strokeWidth: 2.0 },
        // Plump spherical mirror disco ball resting snugly as a dome!
        {
          kind: 'path',
          d: 'M -13.2 2.0 C -14.8 -4.4, -12.0 -17.4, 0 -17.4 C 12.0 -17.4, 14.8 -4.4, 13.2 2.0 Q 0 4.6 -13.2 2.0 Z',
          radialGradient: makePlushOrb(colors.primary, 0.34, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Disco mirror tile grid latitude & longitude lines
        {
          kind: 'path',
          d: 'M -13.2 -3.6 Q 0 -1.2 13.2 -3.6 M -11.4 -9.6 Q 0 -7.6 11.4 -9.6 M -6.8 -14.6 Q 0 -13.4 6.8 -14.6 M 0 -17.2 L 0 3.2 M -6.4 -15.6 C -8.6 -9.6, -8.6 -3.2, -6.6 2.8 M 6.4 -15.6 C 8.6 -9.6, 8.6 -3.2, 6.6 2.8',
          fill: 'none',
          stroke: ink,
          strokeWidth: 1.05,
          opacity: 0.65,
          skipInSilhouette: true,
        },
        // Sparkling refracted Orange, Blue & Pink disco tile patches!
        { kind: 'rect', x: -6.4, y: -9.0, width: 4.8, height: 4.4, rx: 0.5, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true },
        { kind: 'rect', x: 1.6, y: -13.6, width: 4.2, height: 4.0, rx: 0.5, fill: colors.accent, opacity: 0.85, skipInSilhouette: true },
        { kind: 'rect', x: 1.4, y: -3.2, width: 4.8, height: 4.2, rx: 0.5, fill: NSHAPES_ORANGE, opacity: 0.78, skipInSilhouette: true },
        { kind: 'rect', x: -11.2, y: -2.8, width: 3.8, height: 3.6, rx: 0.5, fill: HIGHLIGHT, opacity: 0.9, skipInSilhouette: true },
        // Popping disco-ball specular star glints!
        { kind: 'sparkle', cx: -14.6, cy: -13.2, r: 2.3, fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
        { kind: 'sparkle', cx: 14.4, cy: -11.6, r: 2.0, fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
      ]);
    },
  },

  /* 18. HOLO WILD-CARD CAP (3-8E Ink-Nebula) ------------------------------- */
  {
    id: 'wildcard_jester_cap',
    name: 'Holo Wild-Card Cap',
    slot: 'hat',
    tagline: 'Three-pronged jester cap tipped with Circle, Triangle & Bolt bells.',
    category: 'NShapes Game',
    icon: 'delapouite/jester-hat',
    free: true,
    physics: 'flowing',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: '#B682DF', // Iridescent pastel violet jester prong
      secondary: '#62BBE6', // Iridescent pastel sky jester prong
      accent: '#E68042', // Warm tangerine center jester prong
      stroke: INK,
    },
    swatches: [
      {
        id: 'holo_jester',
        name: 'Holo Wild-Card',
        colors: { primary: '#B682DF', secondary: '#62BBE6', accent: '#E68042', stroke: INK },
      },
      {
        id: 'classic_harlequin',
        name: 'Harlequin Velvet',
        colors: { primary: '#C44D54', secondary: '#4C7A9E', accent: '#EBC24C', stroke: INK },
      },
      {
        id: 'mint_trickster',
        name: 'Mint Trickster',
        colors: { primary: '#63B8A2', secondary: '#DF84A8', accent: '#EBC654', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -14.6 3.0 Q 0 5.6 14.6 3.0 Q 0 4.2 -14.6 3.0 Z', 0.2),
        // Left curving jester prong tipped with Orange Circle!
        {
          kind: 'path',
          d: 'M -12.6 1.6 C -15.6 -6.2, -16.8 -13.6, -18.8 -14.8 C -13.4 -16.8, -7.8 -12.8, -5.2 -6.0 L -4.4 1.6 Z',
          gradient: makeTone(colors.primary, 0.22, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Right curving jester prong tipped with Pink Bolt!
        {
          kind: 'path',
          d: 'M 12.6 1.6 C 15.6 -6.2, 16.8 -13.6, 18.8 -14.8 C 13.4 -16.8, 7.8 -12.8, 5.2 -6.0 L 4.4 1.6 Z',
          gradient: makeTone(colors.secondary, 0.22, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Center tall jester prong tipped with Blue Triangle!
        {
          kind: 'path',
          d: 'M -7.4 1.6 C -6.8 -8.0, -3.4 -16.6, 0 -18.2 C 3.4 -16.6, 6.8 -8.0, 7.4 1.6 Q 0 3.6 -7.4 1.6 Z',
          gradient: makeTone(colors.accent, 0.22, 0.18),
          stroke: ink,
          strokeWidth: SW,
        },
        // Cream scalloped jester headband cuff
        {
          kind: 'path',
          d: 'M -14.6 1.0 Q 0 3.4 14.6 1.0 L 13.8 3.6 Q 0 5.8 -13.8 3.6 Z',
          gradient: makeTone('#FAF2DE', 0.08, 0.16),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Iconic NShapes ornaments dangling from all 3 jester prongs!
        { kind: 'circle', cx: -18.8, cy: -13.8, r: 2.9, radialGradient: makePlushOrb(NSHAPES_ORANGE, 0.34, 0.18), stroke: ink, strokeWidth: 1.4 },
        triShapeTriangle(0, -18.8, 3.2, NSHAPES_BLUE, ink, 1.35),
        triShapeBolt(18.8, -13.8, 3.2, NSHAPES_PINK, ink, 1.25),
      ]);
    },
  },

  /* 19. TURBO-CORTEX AERO FIN (4-2 Hyper-Buzz) ----------------------------- */
  {
    id: 'speed_goggles_helm',
    name: 'Turbo-Cortex Aero Fin',
    slot: 'hat',
    tagline: 'Streamlined cryo-rocket fin built for supersonic match streaks.',
    category: 'Alien Tech',
    icon: 'delapouite/speedometer',
    free: true,
    physics: 'rigid',
    previewEmotion: 'fired_up',
    defaultColors: {
      primary: '#5CB8E6', // Sleek aero ice-blue helmet shell
      secondary: '#DF7484', // Swept rocket coral dorsal fin
      accent: '#F5DA58', // Supersonic racing bolt stripe
      stroke: INK,
    },
    swatches: [
      {
        id: 'cryo_aero',
        name: 'Cryo Rocket',
        colors: { primary: '#5CB8E6', secondary: '#DF7484', accent: '#F5DA58', stroke: INK },
      },
      {
        id: 'mint_turbo',
        name: 'Mint Turbo',
        colors: { primary: '#63B8A6', secondary: '#DF7C42', accent: '#FAF0B8', stroke: INK },
      },
      {
        id: 'crimson_jet',
        name: 'Mach Crimson',
        colors: { primary: '#C44D46', secondary: '#CFD6DE', accent: '#F5DA58', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -14.8 3.2 Q 0 5.8 14.8 3.2 Q 0 4.4 -14.8 3.2 Z', 0.22),
        // Swept tall retro-futuristic coral rocket dorsal fin!
        {
          kind: 'path',
          d: 'M -3.2 -8.6 L -1.8 -19.8 C 3.4 -18.2, 7.6 -13.6, 8.0 -7.6 Z',
          gradient: makeTone(colors.secondary, 0.22, 0.2),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Sleek aerodynamic racing helmet shell
        {
          kind: 'path',
          d: 'M -15.2 2.4 C -15.0 -6.6, -8.8 -11.6, 0 -11.6 C 8.8 -11.6, 15.0 -6.6, 15.2 2.4 Q 0 4.6 -15.2 2.4 Z',
          gradient: makeTone(colors.primary, 0.24, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Miniature side aero stabilizer winglets
        { kind: 'polygon', points: '-14.4,-1.0 -20.2,-5.6 -14.2,-6.0', fill: colors.secondary, stroke: ink, strokeWidth: 1.7 },
        { kind: 'polygon', points: '14.4,-1.0 20.2,-5.6 14.2,-6.0', fill: colors.secondary, stroke: ink, strokeWidth: 1.7 },
        // Supersonic golden chevron speed stripe across front brow
        { kind: 'path', d: 'M -10.8 -0.8 L 0 -5.2 L 10.8 -0.8', fill: 'none', stroke: colors.accent, strokeWidth: 2.4, lineCap: 'round', lineJoin: 'round', skipInSilhouette: true },
        { kind: 'rim', d: 'M -9.6 -6.2 C -7.4 -8.6, -4.4 -9.6, -2.0 -9.8', strokeWidth: 1.6, opacity: 0.72 },
      ]);
    },
  },

  /* 20. DECOY-MASK CROWN (4-2E2 Razor-Pulse) ------------------------------- */
  {
    id: 'decoy_duck_mask',
    name: 'Decoy-Mask Crown',
    slot: 'hat',
    tagline: 'Cheeky split-personality paper mask tipping off sneaky Decoys.',
    category: 'NShapes Game',
    icon: 'lorc/double-face-mask',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'silly_blep',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Left mischievous orange half
      secondary: NSHAPES_BLUE, // Right cool blue half
      accent: '#FAF2DA', // Cream theatrical trim & strap
      stroke: INK,
    },
    swatches: [
      {
        id: 'split_decoy',
        name: 'Split Orange/Blue',
        colors: { primary: NSHAPES_ORANGE, secondary: NSHAPES_BLUE, accent: '#FAF2DA', stroke: INK },
      },
      {
        id: 'berry_mint_mask',
        name: 'Berry & Mint',
        colors: { primary: NSHAPES_PINK, secondary: '#5BB4A8', accent: '#FAF2DA', stroke: INK },
      },
      {
        id: 'sun_moon_mask',
        name: 'Sun & Moon',
        colors: { primary: '#E6B242', secondary: '#555A96', accent: '#FAF2DA', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -13.6 2.8 Q 0 5.2 13.6 2.8 Q 0 4.0 -13.6 2.8 Z', 0.2),
        // Cream strap hugging crown behind the perched mask
        {
          kind: 'path',
          d: 'M -14.6 1.8 Q 0 -1.6 14.6 1.8 L 13.8 3.6 Q 0 0.6 -13.8 3.6 Z',
          fill: colors.accent,
          stroke: ink,
          strokeWidth: 1.8,
        },
        // Left orange theatrical half-mask perched cheerfully on forehead!
        {
          kind: 'path',
          d: 'M 0 -13.2 C -6.8 -13.4, -14.6 -10.8, -14.8 -4.4 C -14.8 0.8, -7.2 3.2, 0 2.0 Z',
          gradient: makeTone(colors.primary, 0.2, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Right blue theatrical half-mask!
        {
          kind: 'path',
          d: 'M 0 -13.2 C 6.8 -13.4, 14.6 -10.8, 14.8 -4.4 C 14.8 0.8, 7.2 3.2, 0 2.0 Z',
          gradient: makeTone(colors.secondary, 0.2, 0.2),
          stroke: ink,
          strokeWidth: SW,
        },
        // Cheeky winking left eye cutout + wide open right eye cutout + split smile!
        { kind: 'path', d: 'M -9.2 -6.2 Q -6.4 -8.6 -3.8 -6.2', fill: 'none', stroke: colors.accent, strokeWidth: 2.0, lineCap: 'round', skipInSilhouette: true },
        { kind: 'circle', cx: 6.4, cy: -6.4, r: 2.4, fill: colors.accent, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true },
        { kind: 'circle', cx: 6.4, cy: -6.4, r: 1.0, fill: ink, skipInSilhouette: true },
        { kind: 'path', d: 'M -4.2 -1.6 Q 0 0.8 4.2 -1.6', fill: 'none', stroke: colors.accent, strokeWidth: 1.6, lineCap: 'round', skipInSilhouette: true },
      ]);
    },
  },

  /* 21. CORAL-CORTEX CROWN (4-4 Sting-Lotus) ------------------------------- */
  {
    id: 'coral_psychic_crest',
    name: 'Coral-Cortex Crown',
    slot: 'hat',
    tagline: 'Branching pastel-coral psychic antlers pulsing with telepathy.',
    category: 'Alien Tech',
    icon: 'lorc/psychic-waves',
    free: true,
    physics: 'bouncy',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#E67A7A', // Branching pastel coral psychic antlers
      secondary: '#F8B6B6', // Soft rose coral tips
      accent: '#F5DA68', // Floating telepathic sparkles
      stroke: INK,
    },
    swatches: [
      {
        id: 'reef_psychic',
        name: 'Pastel Coral',
        colors: { primary: '#E67A7A', secondary: '#F8B6B6', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'lavender_antler',
        name: 'Astral Lavender',
        colors: { primary: '#A882D4', secondary: '#DEC8F8', accent: '#86E2E8', stroke: INK },
      },
      {
        id: 'seafoam_coral',
        name: 'Seafoam Reef',
        colors: { primary: '#63B8A6', secondary: '#B8EFE2', accent: '#F5DA68', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -12.6 2.4 Q 0 4.8 12.6 2.4 Q 0 3.6 -12.6 2.4 Z', 0.18),
        // Left branching coral psychic antler!
        {
          kind: 'path',
          d: 'M -6.4 0.4 C -10.8 -4.4, -14.2 -10.4, -15.6 -16.8 C -13.6 -17.6, -11.6 -15.4, -11.4 -12.4 C -9.8 -14.8, -7.2 -17.6, -5.2 -16.6 C -4.4 -14.8, -6.2 -11.4, -7.4 -9.0 C -5.4 -9.6, -3.6 -11.6, -2.4 -10.4 C -1.8 -8.4, -3.4 -4.2, -3.2 0.8 Z',
          gradient: makeTone(colors.primary, 0.24, 0.18),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Right branching coral psychic antler (symmetric mirror!)
        {
          kind: 'path',
          d: 'M 6.4 0.4 C 10.8 -4.4, 14.2 -10.4, 15.6 -16.8 C 13.6 -17.6, 11.6 -15.4, 11.4 -12.4 C 9.8 -14.8, 7.2 -17.6, 5.2 -16.6 C 4.4 -14.8, 6.2 -11.4, 7.4 -9.0 C 5.4 -9.6, 3.6 -11.6, 2.4 -10.4 C 1.8 -8.4, 3.4 -4.2, 3.2 0.8 Z',
          gradient: makeTone(colors.primary, 0.24, 0.18),
          stroke: ink,
          strokeWidth: 2.1,
        },
        // Organic curved coral crown band with glowing center psychic pearl
        {
          kind: 'path',
          d: 'M -13.0 1.4 Q 0 -1.2 13.0 1.4 L 12.2 3.8 Q 0 1.6 -12.2 3.8 Z',
          gradient: makeTone(colors.secondary, 0.16, 0.18),
          stroke: ink,
          strokeWidth: 1.9,
        },
        { kind: 'circle', cx: 0, cy: 0.4, r: 2.5, radialGradient: makePlushOrb(colors.accent, 0.42, 0.16), stroke: ink, strokeWidth: 1.3 },
        // Telepathic sparkles floating between coral tips!
        { kind: 'sparkle', cx: 0, cy: -14.2, r: 2.4, fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
        { kind: 'sparkle', cx: -18.0, cy: -12.0, r: 1.8, fill: colors.accent, skipInSilhouette: true },
        { kind: 'sparkle', cx: 18.0, cy: -12.0, r: 1.8, fill: colors.accent, skipInSilhouette: true },
      ]);
    },
  },

  /* 22. ANTI-GRAVITY ORBIT RING (4-6 Viper-Clock) -------------------------- */
  {
    id: 'gravity_halo',
    name: 'Anti-Gravity Orbit Ring',
    slot: 'hat',
    tagline: 'Glowing Saturn orbit ring with tiny spinning pastel paper moons.',
    category: 'Alien Tech',
    icon: 'delapouite/moon-orbit',
    free: true,
    physics: 'floating',
    previewEmotion: 'grace_relief',
    defaultColors: {
      primary: '#6ECFC2', // Hovering mint anti-gravity ring
      secondary: '#EBC654', // Golden orbital highlight band
      accent: '#DF84B0', // Pastel pink orbiting paper moon
      stroke: INK,
    },
    swatches: [
      {
        id: 'saturn_mint',
        name: 'Saturn Mint',
        colors: { primary: '#6ECFC2', secondary: '#EBC654', accent: '#DF84B0', stroke: INK },
      },
      {
        id: 'celestial_gold',
        name: 'Solar Orbit',
        colors: { primary: '#EBC24C', secondary: '#FAF0B8', accent: '#62BBE6', stroke: INK },
      },
      {
        id: 'nebula_ring',
        name: 'Nebula Ring',
        colors: { primary: '#A882DF', secondary: '#E8C4F8', accent: '#6ECFC2', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 -9.6) rotate(-10)',
          children: [
            { kind: 'path', d: 'M -18.8 0 A 18.8 5.0 0 0 1 18.8 0', fill: 'none', stroke: ink, strokeWidth: 5.0 },
            { kind: 'path', d: 'M -18.8 0 A 18.8 5.0 0 0 1 18.8 0', fill: 'none', stroke: darken(colors.primary, 0.14), strokeWidth: 2.8 },
          ],
        },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 -9.6) rotate(-10)',
          children: [
            // Soft outer anti-gravity glow halo
            { kind: 'ellipse', cx: 0, cy: 0, rx: 19.6, ry: 5.8, fill: 'none', stroke: colors.primary, strokeWidth: 6.4, opacity: 0.25, skipInSilhouette: true },
            // Crisp tilted front Saturn anti-gravity halo ring!
            { kind: 'path', d: 'M -18.8 0 A 18.8 5.0 0 0 0 18.8 0', fill: 'none', stroke: ink, strokeWidth: 5.0 },
            { kind: 'path', d: 'M -18.8 0 A 18.8 5.0 0 0 0 18.8 0', fill: 'none', stroke: colors.primary, strokeWidth: 2.8 },
            { kind: 'ellipse', cx: 0, cy: 0, rx: 18.8, ry: 5.0, fill: 'none', stroke: colors.secondary, strokeWidth: 1.0, dashArray: '3.0 3.0', skipInSilhouette: true },
          ],
        },
      ]);
    },
    animatedMode: 'bob_float',
    animatedAnchor: (sockets) => hatLocalToWorld(sockets, 0, -10.0),
    renderAnimated: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 -9.6) rotate(-10)',
          children: [
            // Left orbiting pastel pink mini moon!
            { kind: 'circle', cx: -17.6, cy: 1.6, r: 3.1, radialGradient: makePlushOrb(colors.accent, 0.36, 0.2), stroke: ink, strokeWidth: 1.5 },
            // Right orbiting golden ringed planetoid!
            { kind: 'circle', cx: 17.6, cy: -1.4, r: 2.7, radialGradient: makePlushOrb(colors.secondary, 0.38, 0.18), stroke: ink, strokeWidth: 1.4 },
            { kind: 'ellipse', cx: 17.6, cy: -1.4, rx: 4.8, ry: 1.3, transform: 'rotate(18 17.6 -1.4)', fill: 'none', stroke: ink, strokeWidth: 1.2 },
            { kind: 'sparkle', cx: 0, cy: -6.2, r: 2.0, fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
          ],
        },
      ]);
    },
  },

  /* 23. ABYSSAL BUBBLE-BRAIN TIARA (4-7E2 Octo-Oracle) --------------------- */
  {
    id: 'psychic_bubble_crown',
    name: 'Abyssal Bubble-Brain Tiara',
    slot: 'hat',
    tagline: 'Translucent jellyfish-dome crown pulsing with deep-space glow.',
    category: 'Alien Tech',
    icon: 'lorc/jellyfish',
    free: true,
    physics: 'floating',
    previewEmotion: 'heal_bliss',
    defaultColors: {
      primary: '#9C6FD4', // Translucent violet jellyfish bell dome
      secondary: '#86DFEA', // Glowing deep-space cyan scalloped rim
      accent: '#F5DA68', // Dainty floating star bubbles
      stroke: INK,
    },
    swatches: [
      {
        id: 'abyssal_jelly',
        name: 'Abyssal Jelly',
        colors: { primary: '#9C6FD4', secondary: '#86DFEA', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'moon_medusa',
        name: 'Moon Medusa',
        colors: { primary: '#DF8CB4', secondary: '#BEEEF5', accent: '#FAF0B8', stroke: INK },
      },
      {
        id: 'biolum_teal',
        name: 'Deep Biolum',
        colors: { primary: '#4998A8', secondary: '#A8F5E0', accent: '#F5DA68', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -14.8 3.0 Q 0 5.4 14.8 3.0 Q 0 4.2 -14.8 3.0 Z', 0.2),
        // Scalloped translucent glowing jellyfish bell tiara!
        {
          kind: 'path',
          d: 'M -14.8 1.6 C -15.6 -8.4, -9.0 -15.8, 0 -15.8 C 9.0 -15.8, 15.6 -8.4, 14.8 1.6 C 12.6 4.0, 9.6 4.0, 7.4 1.6 C 5.0 4.2, 2.4 4.2, 0 1.6 C -2.4 4.2, -5.0 4.2, -7.4 1.6 C -9.6 4.0, -12.6 4.0, -14.8 1.6 Z',
          gradient: makeTone(colors.primary, 0.3, 0.16),
          opacity: 0.86,
          stroke: ink,
          strokeWidth: SW,
        },
        // Glowing cyan jellyfish umbrella inner ribs & pulsing dots
        {
          kind: 'path',
          d: 'M -7.6 1.0 C -7.0 -6.4, -4.4 -12.6, 0 -14.8 C 4.4 -12.6, 7.0 -6.4, 7.6 1.0',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 1.7,
          opacity: 0.82,
          skipInSilhouette: true,
        },
        { kind: 'circle', cx: -8.0, cy: -5.4, r: 1.8, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true },
        { kind: 'circle', cx: 0, cy: -7.6, r: 2.2, radialGradient: makePlushOrb(colors.secondary, 0.42, 0.14), stroke: ink, strokeWidth: 1.0, skipInSilhouette: true },
        { kind: 'circle', cx: 8.0, cy: -5.4, r: 1.8, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true },
        // Dainty floating star bubbles rising above the jellyfish dome!
        { kind: 'circle', cx: -13.6, cy: -14.0, r: 2.1, fill: colors.secondary, opacity: 0.78, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true },
        { kind: 'circle', cx: 13.8, cy: -13.0, r: 1.8, fill: colors.secondary, opacity: 0.78, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true },
        { kind: 'sparkle', cx: 0, cy: -18.8, r: 2.2, fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
        { kind: 'rim', d: 'M -10.0 -7.2 C -8.2 -11.4, -4.6 -13.4, -1.6 -13.8', strokeWidth: 1.7, opacity: 0.78 },
      ]);
    },
  },

  /* 24. THAWED HOLO-ICE CROWN (4-10 Fang-Dominion) ------------------------- */
  {
    id: 'ice_prism_crest',
    name: 'Thawed Holo-Ice Crown',
    slot: 'hat',
    tagline: 'Crystalline Ice-Block cube thawing into shimmering Holo sparkles.',
    category: 'NShapes Game',
    icon: 'lorc/ice-cube',
    free: true,
    physics: 'rigid',
    previewEmotion: 'cool_shades',
    defaultColors: {
      primary: '#86CCF0', // Translucent pastel ice-cube crystal
      secondary: '#E6F7FD', // Crisp frosted crystal peaks
      accent: '#E28AB8', // Iridescent Holo pink sparkle
      stroke: INK,
    },
    swatches: [
      {
        id: 'holo_ice_cube',
        name: 'Holo Ice-Block',
        colors: { primary: '#86CCF0', secondary: '#E6F7FD', accent: '#E28AB8', stroke: INK },
      },
      {
        id: 'glacier_mint_cube',
        name: 'Glacier Mint',
        colors: { primary: '#7CD4C8', secondary: '#E8FAF6', accent: '#F5DA68', stroke: INK },
      },
      {
        id: 'amethyst_frost',
        name: 'Amethyst Frost',
        colors: { primary: '#B49CE6', secondary: '#F2ECFC', accent: '#78D4EE', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        {
          kind: 'group',
          transform: 'translate(0 0.8) rotate(-8)',
          children: [
            castShadow('M -12.6 2.8 Q 0 5.2 12.6 2.8 Q 0 4.0 -12.6 2.8 Z', 0.2),
            // Jagged frost-crystal crown peaks flanking the central thawing Ice-Block cube!
            { kind: 'polygon', points: '-14.0,1.6 -16.8,-8.8 -9.2,-4.6 -8.4,2.2', gradient: makeTone(colors.primary, 0.28, 0.16), stroke: ink, strokeWidth: 1.9 },
            { kind: 'polygon', points: '14.0,1.6 16.8,-8.8 9.2,-4.6 8.4,2.2', gradient: makeTone(colors.primary, 0.28, 0.16), stroke: ink, strokeWidth: 1.9 },
            // Translucent tilted isometric Ice-Block cube cracking open!
            {
              kind: 'rect',
              x: -9.6,
              y: -15.8,
              width: 19.2,
              height: 17.8,
              rx: 2.6,
              gradient: makeTone(colors.primary, 0.34, 0.16),
              opacity: 0.88,
              stroke: ink,
              strokeWidth: SW,
            },
            // Bright frosted ice-cube corner bevel & thawing hairline crack
            { kind: 'polygon', points: '-8.6,-14.8 4.4,-14.8 -8.6,-2.4', fill: colors.secondary, opacity: 0.52, skipInSilhouette: true },
            { kind: 'path', d: 'M 2.0 -15.4 L -0.8 -10.2 L 2.8 -7.4 L -0.4 -3.2', fill: 'none', stroke: colors.secondary, strokeWidth: 1.6, lineJoin: 'round', skipInSilhouette: true },
            // Iridescent Holo sparkles popping out of the thawing crack!
            { kind: 'sparkle', cx: 3.4, cy: -11.4, r: 2.4, fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
            { kind: 'sparkle', cx: -11.6, cy: -14.6, r: 2.0, fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
            { kind: 'rim', d: 'M -6.8 -12.6 L -6.8 -4.4', strokeWidth: 1.8, opacity: 0.82 },
          ],
        },
      ]);
    },
  },

  /* 25. ASTRAL DRACONIS HORNS (4-11 Arch-Psychic Draconis) ----------------- */
  {
    id: 'crystal_dragon_horns',
    name: 'Astral Draconis Horns',
    slot: 'hat',
    tagline: 'Stardust crystal horns framing a grand psychic dragon-cortex.',
    category: 'Alien Tech',
    icon: 'lorc/dragon-head',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#8B54C4', // Iridescent amethyst crystal dragon horns
      secondary: '#EBC24C', // Antique gold horn-base cuffs & star crest
      accent: '#6CC4EA', // Starlight crystal glints
      stroke: INK,
    },
    swatches: [
      {
        id: 'amethyst_draconis',
        name: 'Astral Amethyst',
        colors: { primary: '#8B54C4', secondary: '#EBC24C', accent: '#6CC4EA', stroke: INK },
      },
      {
        id: 'frost_wyrm',
        name: 'Frost Wyrm',
        colors: { primary: '#56A4D4', secondary: '#D4DCE4', accent: '#FAF0B8', stroke: INK },
      },
      {
        id: 'ember_draconis',
        name: 'Ember Dragon',
        colors: { primary: '#C44A46', secondary: '#EBC24C', accent: '#F8DF7A', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -13.6 2.6 Q 0 5.0 13.6 2.6 Q 0 3.8 -13.6 2.6 Z', 0.2),
        // Left sweeping faceted crystal dragon horn!
        {
          kind: 'path',
          d: 'M -7.6 1.0 C -13.6 -3.2, -18.8 -9.6, -18.0 -18.8 C -14.4 -14.6, -12.6 -10.0, -7.8 -7.8 C -6.8 -4.8, -5.2 -2.0, -4.4 0.8 Z',
          gradient: makeTone(colors.primary, 0.26, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Right sweeping faceted crystal dragon horn!
        {
          kind: 'path',
          d: 'M 7.6 1.0 C 13.6 -3.2, 18.8 -9.6, 18.0 -18.8 C 14.4 -14.6, 12.6 -10.0, 7.8 -7.8 C 6.8 -4.8, 5.2 -2.0, 4.4 0.8 Z',
          gradient: makeTone(colors.primary, 0.26, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Faceted horn crystal ridges
        { kind: 'path', d: 'M -10.4 -2.2 C -13.8 -6.4, -16.0 -11.2, -16.8 -16.2 M 10.4 -2.2 C 13.8 -6.4, 16.0 -11.2, 16.8 -16.2', fill: 'none', stroke: colors.accent, strokeWidth: 1.4, opacity: 0.8, skipInSilhouette: true },
        // Gilded royal dragon-circlet brow band + center diamond crest
        {
          kind: 'path',
          d: 'M -13.8 1.6 Q 0 -1.4 13.8 1.6 L 13.0 3.8 Q 0 1.2 -13.0 3.8 Z',
          gradient: makeTone(colors.secondary, 0.26, 0.2),
          stroke: ink,
          strokeWidth: 1.9,
        },
        { kind: 'polygon', points: '0,-4.4 3.4,0.6 0,4.6 -3.4,0.6', gradient: makeTone(colors.accent, 0.34, 0.16), stroke: ink, strokeWidth: 1.4 },
        { kind: 'sparkle', cx: -18.8, cy: -18.8, r: 2.0, fill: colors.secondary, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
        { kind: 'sparkle', cx: 18.8, cy: -18.8, r: 2.0, fill: colors.secondary, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true },
      ]);
    },
  },

  /* 26. TRI-SHAPE DIADEM (5-2 Void-Maw Omega) ------------------------------ */
  {
    id: 'tri_shape_crown',
    name: 'Tri-Shape Diadem',
    slot: 'hat',
    tagline: 'Gilded crown inlaid with Orange Circle, Blue Triangle & Pink Bolt.',
    category: 'NShapes Game',
    icon: 'lorc/crown',
    free: true,
    physics: 'rigid',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#E6AE3C', // Gleaming gilded golden cosmic diadem
      secondary: NSHAPES_BLUE, // Center Electric Blue Triangle jewel
      accent: NSHAPES_PINK, // Right Berry Pink Bolt jewel
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_diadem_gold',
        name: 'Tri-Shape Gold',
        colors: { primary: '#E6AE3C', secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'platinum_diadem',
        name: 'Star Platinum',
        colors: { primary: '#CFD6DE', secondary: '#45A2DB', accent: '#C6528C', stroke: INK },
      },
      {
        id: 'rose_gold_diadem',
        name: 'Rose Sovereign',
        colors: { primary: '#DC9682', secondary: '#559ECE', accent: '#A84E7E', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -14.2 3.0 Q 0 5.6 14.2 3.0 Q 0 4.2 -14.2 3.0 Z', 0.22),
        // Regal 5-pointed gilded cosmic diadem silhouette!
        {
          kind: 'path',
          d: 'M -13.6 2.0 L -15.6 -10.8 L -8.4 -5.8 L -6.0 -13.2 L 0 -16.8 L 6.0 -13.2 L 8.4 -5.8 L 15.6 -10.8 L 13.6 2.0 Q 0 4.8 -13.6 2.0 Z',
          gradient: makeTone(colors.primary, 0.28, 0.22),
          stroke: ink,
          strokeWidth: SW,
        },
        // Three iconic inlaid NShapes jewels glowing across the diadem!
        // Left: Orange Circle gem
        { kind: 'circle', cx: -8.2, cy: -2.0, r: 2.7, radialGradient: makePlushOrb(NSHAPES_ORANGE, 0.36, 0.18), stroke: ink, strokeWidth: 1.3 },
        // Center: Blue Triangle gem
        triShapeTriangle(0, -6.4, 3.6, colors.secondary, ink, 1.35),
        // Right: Pink Bolt gem
        triShapeBolt(8.2, -2.0, 3.0, colors.accent, ink, 1.15),
        // Tiny golden crown-tip pearls
        { kind: 'circle', cx: -15.6, cy: -11.4, r: 1.6, fill: lighten(colors.primary, 0.26), stroke: ink, strokeWidth: 1.1 },
        { kind: 'circle', cx: 0, cy: -17.6, r: 2.0, fill: lighten(colors.primary, 0.32), stroke: ink, strokeWidth: 1.2 },
        { kind: 'circle', cx: 15.6, cy: -11.4, r: 1.6, fill: lighten(colors.primary, 0.26), stroke: ink, strokeWidth: 1.1 },
        { kind: 'rim', d: 'M -11.4 0.8 Q 0 3.0 11.4 0.8', strokeWidth: 1.5, opacity: 0.65 },
      ]);
    },
  },

  /* 27. VOID-CLOCK STAR HOOD (5-3 Chrono-Reaper Nyx) ----------------------- */
  {
    id: 'starlight_hood_veil',
    name: 'Void-Clock Star Hood',
    slot: 'hat',
    tagline: 'Deep stardust cowl housing a glowing pastel nebula-brain.',
    category: 'Alien Tech',
    icon: 'lorc/moon',
    free: true,
    physics: 'flowing',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#3B3778', // Deep starry midnight-indigo cosmic hood
      secondary: '#EBC24C', // Antique gold celestial trim & stars
      accent: '#B894E6', // Softly glowing stardust aura
      stroke: INK,
    },
    swatches: [
      {
        id: 'midnight_stardust',
        name: 'Midnight Stardust',
        colors: { primary: '#3B3778', secondary: '#EBC24C', accent: '#B894E6', stroke: INK },
      },
      {
        id: 'eclipse_plum',
        name: 'Eclipse Plum',
        colors: { primary: '#5E3868', secondary: '#F2CE68', accent: '#E69EC6', stroke: INK },
      },
      {
        id: 'abyssal_veil',
        name: 'Abyssal Indigo',
        colors: { primary: '#2D4866', secondary: '#CFD6DE', accent: '#86DFEA', stroke: INK },
      },
    ],
    renderBack: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        { kind: 'path', d: 'M -18.2 5.4 C -19.2 -5.0, 19.2 -5.0, 18.2 5.4 Z', fill: darken(colors.primary, 0.28), stroke: ink, strokeWidth: SW },
      ]);
    },
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -16.4 3.8 Q 0 6.8 16.4 3.8 Q 0 5.0 -16.4 3.8 Z', 0.24),
        // Peaked mystical starry cosmic cowl drooping softly at tip!
        {
          kind: 'path',
          d: 'M -16.6 2.8 C -16.4 -7.0, -9.8 -14.6, 0 -19.0 C 9.8 -14.6, 16.4 -7.0, 16.6 2.8 C 11.4 0.6, 5.4 -0.4, 0 -0.4 C -5.4 -0.4, -11.4 0.6, -16.6 2.8 Z',
          gradient: makeTone(colors.primary, 0.16, 0.24),
          stroke: ink,
          strokeWidth: SW,
        },
        // Antique gold celestial hem border framing the brow
        {
          kind: 'path',
          d: 'M -16.0 2.4 C -10.8 0.0, -5.2 -1.0, 0 -1.0 C 5.2 -1.0, 10.8 0.0, 16.0 2.4',
          fill: 'none',
          stroke: colors.secondary,
          strokeWidth: 2.3,
          lineCap: 'round',
        },
        // Crescent moon & tiny painted stars embroidered on the starry hood!
        {
          kind: 'path',
          d: 'M 2.0 -11.4 A 3.8 3.8 0 1 0 2.0 -4.8 A 2.8 2.8 0 1 1 2.0 -11.4 Z',
          fill: colors.secondary,
          stroke: ink,
          strokeWidth: 1.0,
          skipInSilhouette: true,
        },
        { kind: 'sparkle', cx: -7.8, cy: -6.8, r: 2.0, fill: colors.accent, skipInSilhouette: true },
        { kind: 'sparkle', cx: 8.2, cy: -6.2, r: 1.8, fill: colors.secondary, skipInSilhouette: true },
        { kind: 'circle', cx: -4.2, cy: -12.6, r: 1.0, fill: HIGHLIGHT, skipInSilhouette: true },
      ]);
    },
  },

  /* 28. GALAXY-BRAIN ORRERY DOME (5-5 FINALE OVERLORD 1: All the Brains!) -- */
  {
    id: 'all_brains_dome',
    name: 'Galaxy-Brain Orrery Dome',
    slot: 'hat',
    tagline: 'Celestial planetarium dome with tiny orbiting pastel mini-brains.',
    category: 'Alien Tech',
    icon: 'lorc/brainstorm',
    free: true,
    physics: 'floating',
    previewEmotion: 'victory_proud',
    defaultColors: {
      primary: '#EB94BE', // Glowing pastel-pink Alpha Brain
      secondary: '#B88EE6', // Satellite orbiting lavender mini-brains
      accent: '#EBC24C', // Ornate gilded orrery rings & mini crown!
      stroke: INK,
    },
    swatches: [
      {
        id: 'all_brains_royal',
        name: 'Supreme Orrery',
        colors: { primary: '#EB94BE', secondary: '#B88EE6', accent: '#EBC24C', stroke: INK },
      },
      {
        id: 'mint_constellation',
        name: 'Mint Synapse',
        colors: { primary: '#7ED4BA', secondary: '#76BAE6', accent: '#F2CA58', stroke: INK },
      },
      {
        id: 'solar_cortex',
        name: 'Solar Cortex',
        colors: { primary: '#E89B64', secondary: '#DF80A4', accent: '#FAF0B8', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -15.4 3.4 Q 0 6.0 15.4 3.4 Q 0 4.6 -15.4 3.4 Z', 0.22),
        // Translucent crystal planetarium dome enclosing the brain constellation!
        {
          kind: 'path',
          d: 'M -15.2 1.6 C -16.4 -10.8, -9.8 -18.4, 0 -18.4 C 9.8 -18.4, 16.4 -10.8, 15.2 1.6 Z',
          gradient: makeTone('#D6EEFA', 0.44, 0.14),
          opacity: 0.56,
          stroke: ink,
          strokeWidth: SW,
        },
        // Golden celestial orrery meridian arc inside the dome
        { kind: 'ellipse', cx: 0, cy: -7.8, rx: 12.6, ry: 4.4, transform: 'rotate(-14 0 -7.8)', fill: 'none', stroke: colors.accent, strokeWidth: 1.5, opacity: 0.88, skipInSilhouette: true },
        // Center Alpha Brain glowing happily in the heart of the planetarium!
        {
          kind: 'path',
          d: 'M -5.8 -4.8 C -6.8 -7.4, -5.0 -10.4, -2.4 -10.6 C -1.2 -12.4, 1.2 -12.4, 2.4 -10.6 C 5.0 -10.4, 6.8 -7.4, 5.8 -4.8 C 5.6 -2.6, -5.6 -2.6, -5.8 -4.8 Z',
          gradient: makeTone(colors.primary, 0.26, 0.16),
          stroke: ink,
          strokeWidth: 1.65,
        },
        // Tiny orbiting satellite mini-brains on left & right!
        { kind: 'ellipse', cx: -10.4, cy: -6.2, rx: 3.1, ry: 2.3, gradient: makeTone(colors.secondary, 0.24, 0.16), stroke: ink, strokeWidth: 1.3 },
        { kind: 'ellipse', cx: 10.4, cy: -8.6, rx: 3.1, ry: 2.3, gradient: makeTone(colors.secondary, 0.24, 0.16), stroke: ink, strokeWidth: 1.3 },
        // Adorable miniature golden crown perched atop the Alpha Brain's planetarium dome!
        {
          kind: 'polygon',
          points: '-4.8,-17.8 -5.8,-22.0 -2.4,-19.8 0,-22.6 2.4,-19.8 5.8,-22.0 4.8,-17.8',
          gradient: makeTone(colors.accent, 0.3, 0.18),
          stroke: ink,
          strokeWidth: 1.6,
        },
        // Ornate gilded brass orrery base collar hugging the crown
        {
          kind: 'path',
          d: 'M -16.2 0.4 Q 0 3.0 16.2 0.4 L 15.4 3.8 Q 0 6.2 -15.4 3.8 Z',
          gradient: makeTone(colors.accent, 0.28, 0.2),
          stroke: ink,
          strokeWidth: 2.0,
        },
        { kind: 'circle', cx: 0, cy: 3.0, r: 1.4, fill: colors.primary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true },
        { kind: 'rim', d: 'M -11.6 -9.8 C -10.4 -14.0, -6.8 -16.4, -3.0 -16.8', strokeWidth: 1.9, opacity: 0.85 },
      ]);
    },
  },

  /* 29. TRI-CORTEX LIGHTNING HALO (5-5 FINALE OVERLORD 2: Nebula Tri-Hydra!) */
  {
    id: 'tri_lightning_halo',
    name: 'Tri-Cortex Lightning Halo',
    slot: 'hat',
    tagline: 'Crackling Orange, Blue & Pink cartoon lightning crown.',
    category: 'Alien Tech',
    icon: 'lorc/lightning-branches',
    free: true,
    physics: 'floating',
    previewEmotion: 'powerup_hype',
    defaultColors: {
      primary: NSHAPES_ORANGE, // Left crackling Orange bolt arc
      secondary: NSHAPES_BLUE, // Center crackling Blue bolt arc
      accent: NSHAPES_PINK, // Right crackling Pink bolt arc
      stroke: INK,
    },
    swatches: [
      {
        id: 'tri_hydra_storm',
        name: 'Tri-Cortex Storm',
        colors: { primary: NSHAPES_ORANGE, secondary: NSHAPES_BLUE, accent: NSHAPES_PINK, stroke: INK },
      },
      {
        id: 'solar_tempest',
        name: 'Solar Tempest',
        colors: { primary: '#EBC24C', secondary: '#62BBE6', accent: '#DF7432', stroke: INK },
      },
      {
        id: 'nebula_volt',
        name: 'Nebula Volt',
        colors: { primary: '#6ECFC2', secondary: '#A882DF', accent: '#DF7AA8', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Subtle electric hover-ring linking all 3 crackling Tri-Cortex lightning bolts!
        { kind: 'ellipse', cx: 0, cy: -8.6, rx: 16.4, ry: 4.2, fill: 'none', stroke: colors.secondary, strokeWidth: 2.0, dashArray: '2.6 2.2', opacity: 0.82, skipInSilhouette: true },
        // Left jagged Tangerine Orange cartoon lightning bolt!
        {
          kind: 'path',
          d: 'M -12.4 -1.6 L -17.6 -10.8 L -12.6 -11.4 L -16.2 -19.2 L -8.6 -10.2 L -13.0 -9.6 Z',
          gradient: makeTone(colors.primary, 0.28, 0.16),
          stroke: ink,
          strokeWidth: 1.9,
        },
        // Center towering Electric Blue cartoon lightning bolt!
        {
          kind: 'path',
          d: 'M -2.2 -3.6 L -4.4 -13.2 L 0.2 -12.8 L -1.8 -21.2 L 5.4 -11.6 L 0.6 -11.8 L 3.4 -3.6 Z',
          gradient: makeTone(colors.secondary, 0.28, 0.16),
          stroke: ink,
          strokeWidth: 2.0,
        },
        // Right jagged Berry Pink cartoon lightning bolt!
        {
          kind: 'path',
          d: 'M 12.4 -1.6 L 17.6 -10.8 L 12.6 -11.4 L 16.2 -19.2 L 8.6 -10.2 L 13.0 -9.6 Z',
          gradient: makeTone(colors.accent, 0.28, 0.16),
          stroke: ink,
          strokeWidth: 1.9,
        },
      ]);
    },
    animatedMode: 'bob_float',
    animatedAnchor: (sockets) => hatLocalToWorld(sockets, 0, -11.5),
    renderAnimated: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        // Bobbing crackling white-gold electric sparks around the Tri-Cortex lightning crown!
        { kind: 'sparkle', cx: -8.8, cy: -16.8, r: 2.3, fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
        { kind: 'sparkle', cx: 8.8, cy: -16.8, r: 2.3, fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true },
        { kind: 'sparkle', cx: 0, cy: -22.2, r: 1.8, fill: colors.primary, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true },
      ]);
    },
  },

  /* 30. HOURGLASS CHRONO-BRAIN DOME (5-5 FINALE OVERLORD 3: Chrono-Architect Zero!) */
  {
    id: 'hourglass_brain_helm',
    name: 'Hourglass Chrono-Brain Dome',
    slot: 'hat',
    tagline: 'Crystal hourglass dome swirling with stardust brain-waves & gold sand.',
    category: 'Alien Tech',
    icon: 'lorc/sands-of-time',
    free: true,
    physics: 'floating',
    previewEmotion: 'focused',
    defaultColors: {
      primary: '#E6AE3C', // Ornate brass hourglass caps & swirling time-sand
      secondary: '#F0A4C4', // Glowing pastel-pink floating chrono-brain
      accent: '#92D4F2', // Clear crystal hourglass chamber glass
      stroke: INK,
    },
    swatches: [
      {
        id: 'chrono_zero_brass',
        name: 'Chrono Brass',
        colors: { primary: '#E6AE3C', secondary: '#F0A4C4', accent: '#92D4F2', stroke: INK },
      },
      {
        id: 'stasis_platinum',
        name: 'Stasis Silver',
        colors: { primary: '#C5CFD8', secondary: '#86DFEA', accent: '#E0D6F5', stroke: INK },
      },
      {
        id: 'hyper_copper',
        name: 'Hyper Copper',
        colors: { primary: '#CC7446', secondary: '#F5DA68', accent: '#C6F2E8', stroke: INK },
      },
    ],
    renderFront: (sockets, colors) => {
      const ink = colors.stroke ?? INK;
      return hatGroup(sockets, [
        castShadow('M -14.8 3.2 Q 0 5.8 14.8 3.2 Q 0 4.4 -14.8 3.2 Z', 0.22),
        // Slender brass side pillar rods framing the hourglass dome
        { kind: 'line', x1: -11.4, y1: -18.0, x2: -11.4, y2: 1.4, stroke: ink, strokeWidth: 3.4 },
        { kind: 'line', x1: -11.4, y1: -18.0, x2: -11.4, y2: 1.4, stroke: colors.primary, strokeWidth: 1.6 },
        { kind: 'line', x1: 11.4, y1: -18.0, x2: 11.4, y2: 1.4, stroke: ink, strokeWidth: 3.4 },
        { kind: 'line', x1: 11.4, y1: -18.0, x2: 11.4, y2: 1.4, stroke: colors.primary, strokeWidth: 1.6 },
        // Pinched crystal hourglass dome chamber!
        {
          kind: 'path',
          d: 'M -9.8 -17.6 L 9.8 -17.6 C 9.8 -11.8, 3.8 -9.6, 3.0 -8.2 C 3.8 -6.8, 9.8 -4.4, 9.8 1.2 L -9.8 1.2 C -9.8 -4.4, -3.8 -6.8, -3.0 -8.2 C -3.8 -9.6, -9.8 -11.8, -9.8 -17.6 Z',
          gradient: makeTone(colors.accent, 0.44, 0.14),
          opacity: 0.72,
          stroke: ink,
          strokeWidth: SW,
        },
        // Glowing pastel-pink mini chrono-brain floating in the upper hourglass bulb!
        {
          kind: 'path',
          d: 'M -5.4 -12.6 C -6.0 -14.6, -4.4 -16.4, -2.0 -16.4 C -0.8 -17.4, 0.8 -17.4, 2.0 -16.4 C 4.4 -16.4, 6.0 -14.6, 5.4 -12.6 C 4.6 -10.8, -4.6 -10.8, -5.4 -12.6 Z',
          gradient: makeTone(colors.secondary, 0.24, 0.16),
          stroke: ink,
          strokeWidth: 1.4,
        },
        // Swirling golden time-sand trickling down into a glowing mound in lower bulb!
        { kind: 'line', x1: 0, y1: -10.8, x2: 0, y2: -2.2, stroke: colors.primary, strokeWidth: 1.5, dashArray: '1.4 1.2', skipInSilhouette: true },
        { kind: 'path', d: 'M -7.6 0.8 Q 0 -5.6 7.6 0.8 Z', gradient: makeTone(colors.primary, 0.3, 0.16), skipInSilhouette: true },
        // Ornate brass hourglass crown lid & tiny cuckoo-clock spire finial!
        { kind: 'rect', x: -12.8, y: -19.8, width: 25.6, height: 3.0, rx: 1.3, gradient: makeTone(colors.primary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 },
        { kind: 'circle', cx: 0, cy: -20.8, r: 1.8, radialGradient: makePlushOrb(colors.primary, 0.36, 0.18), stroke: ink, strokeWidth: 1.2 },
        // Ornate brass hourglass base collar seated cleanly on head!
        {
          kind: 'path',
          d: 'M -14.2 0.2 Q 0 2.6 14.2 0.2 L 13.6 3.6 Q 0 6.0 -13.6 3.6 Z',
          gradient: makeTone(colors.primary, 0.28, 0.2),
          stroke: ink,
          strokeWidth: 2.0,
        },
        { kind: 'rim', d: 'M -7.4 -15.6 C -6.8 -13.0, -5.2 -11.4, -3.6 -10.2', strokeWidth: 1.4, opacity: 0.78 },
      ]);
    },
  },
];
