import type { CosmeticItemDef } from '../types';
import {
  HIGHLIGHT, TRIOEVO_BLUE, TRIOEVO_ORANGE, TRIOEVO_PINK, SW, castShadow, circle, darken,
  defineCosmetic, ellipse, group, hatLayer, hatLocalToWorld, lighten, line, makePlushOrb, makeTone,
  path, poly, radGrad, rect, rim, sparkle, strokePath, swatch, triShapeBolt, triShapeTriangle,
} from '../shapeDsl';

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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -15.6 3.6 Q 0 6.6 15.6 3.6 Q 0 5.0 -15.6 3.6 Z', 0.24),
      path('M -14.6 2.0 C -14.4 -8.0, -8.2 -13.4, 0 -13.4 C 8.2 -13.4, 14.4 -8.0, 14.6 2.0 Z', { gradient: makeTone(colors.primary, 0.24, 0.22), stroke: ink, strokeWidth: SW }),
      path('M -16.4 1.4 Q 0 -1.0 16.4 1.4 C 16.4 3.8, 13.6 5.0, 10.6 4.4 Q 0 2.8 -10.6 4.4 C -13.6 5.0, -16.4 3.8, -16.4 1.4 Z', { gradient: makeTone(colors.accent, 0.2, 0.22), stroke: ink, strokeWidth: 2.1 }),
      circle(0, -7.0, 8.6, { radialGradient: radGrad(0.5, 0.5, 0.5, [
        { offset: 0, color: colors.secondary, opacity: 0.52 },
        { offset: 0.65, color: colors.secondary, opacity: 0.16 },
        { offset: 1, color: colors.secondary, opacity: 0 },
      ]), skipInSilhouette: true }),
      circle(0, -7.0, 5.0, { gradient: makeTone(colors.accent, 0.24, 0.22), stroke: ink, strokeWidth: 1.9 }),
      circle(0, -7.0, 3.4, { radialGradient: makePlushOrb(colors.secondary, 0.5, 0.12), stroke: ink, strokeWidth: 1.1 }),
      sparkle(-1.2, -8.2, 1.3, { fill: HIGHLIGHT, skipInSilhouette: true }),
      rim('M -10.4 -5.4 C -9.0 -8.8, -6.6 -10.8, -4.4 -11.4', { strokeWidth: 1.6, opacity: 0.6 }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -13.0 3.0 Q 0 5.6 13.0 3.0 Q 0 4.2 -13.0 3.0 Z', 0.22),
      circle(0, -18.8, 1.9, { fill: 'none', stroke: ink, strokeWidth: 2.0 }),
      path('M -13.2 2.0 C -14.8 -4.4, -12.0 -17.4, 0 -17.4 C 12.0 -17.4, 14.8 -4.4, 13.2 2.0 Q 0 4.6 -13.2 2.0 Z', { radialGradient: makePlushOrb(colors.primary, 0.34, 0.24), stroke: ink, strokeWidth: SW }),
      strokePath('M -13.2 -3.6 Q 0 -1.2 13.2 -3.6 M -11.4 -9.6 Q 0 -7.6 11.4 -9.6 M -6.8 -14.6 Q 0 -13.4 6.8 -14.6 M 0 -17.2 L 0 3.2 M -6.4 -15.6 C -8.6 -9.6, -8.6 -3.2, -6.6 2.8 M 6.4 -15.6 C 8.6 -9.6, 8.6 -3.2, 6.6 2.8', ink, 1.05, { opacity: 0.65, skipInSilhouette: true }),
      rect(-6.4, -9.0, 4.8, 4.4, { rx: 0.5, fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
      rect(1.6, -13.6, 4.2, 4.0, { rx: 0.5, fill: colors.accent, opacity: 0.85, skipInSilhouette: true }),
      rect(1.4, -3.2, 4.8, 4.2, { rx: 0.5, fill: TRIOEVO_ORANGE, opacity: 0.78, skipInSilhouette: true }),
      rect(-11.2, -2.8, 3.8, 3.6, { rx: 0.5, fill: HIGHLIGHT, opacity: 0.9, skipInSilhouette: true }),
      sparkle(-14.6, -13.2, 2.3, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
      sparkle(14.4, -11.6, 2.0, { fill: colors.accent, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -14.6 3.0 Q 0 5.6 14.6 3.0 Q 0 4.2 -14.6 3.0 Z', 0.2),
      path('M -12.6 1.6 C -15.6 -6.2, -16.8 -13.6, -18.8 -14.8 C -13.4 -16.8, -7.8 -12.8, -5.2 -6.0 L -4.4 1.6 Z', { gradient: makeTone(colors.primary, 0.22, 0.18), stroke: ink, strokeWidth: SW }),
      path('M 12.6 1.6 C 15.6 -6.2, 16.8 -13.6, 18.8 -14.8 C 13.4 -16.8, 7.8 -12.8, 5.2 -6.0 L 4.4 1.6 Z', { gradient: makeTone(colors.secondary, 0.22, 0.18), stroke: ink, strokeWidth: SW }),
      path('M -7.4 1.6 C -6.8 -8.0, -3.4 -16.6, 0 -18.2 C 3.4 -16.6, 6.8 -8.0, 7.4 1.6 Q 0 3.6 -7.4 1.6 Z', { gradient: makeTone(colors.accent, 0.22, 0.18), stroke: ink, strokeWidth: SW }),
      path('M -14.6 1.0 Q 0 3.4 14.6 1.0 L 13.8 3.6 Q 0 5.8 -13.8 3.6 Z', { gradient: makeTone('#FAF2DE', 0.08, 0.16), stroke: ink, strokeWidth: 1.9 }),
      circle(-18.8, -13.8, 2.9, { radialGradient: makePlushOrb(TRIOEVO_ORANGE, 0.34, 0.18), stroke: ink, strokeWidth: 1.4 }),
      triShapeTriangle(0, -18.8, 3.2, TRIOEVO_BLUE, ink, 1.35),
      triShapeBolt(18.8, -13.8, 3.2, TRIOEVO_PINK, ink, 1.25),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -14.8 3.2 Q 0 5.8 14.8 3.2 Q 0 4.4 -14.8 3.2 Z', 0.22),
      path('M -3.2 -8.6 L -1.8 -19.8 C 3.4 -18.2, 7.6 -13.6, 8.0 -7.6 Z', { gradient: makeTone(colors.secondary, 0.22, 0.2), stroke: ink, strokeWidth: 2.1 }),
      path('M -15.2 2.4 C -15.0 -6.6, -8.8 -11.6, 0 -11.6 C 8.8 -11.6, 15.0 -6.6, 15.2 2.4 Q 0 4.6 -15.2 2.4 Z', { gradient: makeTone(colors.primary, 0.24, 0.2), stroke: ink, strokeWidth: SW }),
      poly('-14.4,-1.0 -20.2,-5.6 -14.2,-6.0', { fill: colors.secondary, stroke: ink, strokeWidth: 1.7 }),
      poly('14.4,-1.0 20.2,-5.6 14.2,-6.0', { fill: colors.secondary, stroke: ink, strokeWidth: 1.7 }),
      strokePath('M -10.8 -0.8 L 0 -5.2 L 10.8 -0.8', colors.accent, 2.4, { lineCap: 'round', lineJoin: 'round', skipInSilhouette: true }),
      rim('M -9.6 -6.2 C -7.4 -8.6, -4.4 -9.6, -2.0 -9.8', { strokeWidth: 1.6, opacity: 0.72 }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -13.6 2.8 Q 0 5.2 13.6 2.8 Q 0 4.0 -13.6 2.8 Z', 0.2),
      path('M -14.6 1.8 Q 0 -1.6 14.6 1.8 L 13.8 3.6 Q 0 0.6 -13.8 3.6 Z', { fill: colors.accent, stroke: ink, strokeWidth: 1.8 }),
      path('M 0 -13.2 C -6.8 -13.4, -14.6 -10.8, -14.8 -4.4 C -14.8 0.8, -7.2 3.2, 0 2.0 Z', { gradient: makeTone(colors.primary, 0.2, 0.2), stroke: ink, strokeWidth: SW }),
      path('M 0 -13.2 C 6.8 -13.4, 14.6 -10.8, 14.8 -4.4 C 14.8 0.8, 7.2 3.2, 0 2.0 Z', { gradient: makeTone(colors.secondary, 0.2, 0.2), stroke: ink, strokeWidth: SW }),
      strokePath('M -9.2 -6.2 Q -6.4 -8.6 -3.8 -6.2', colors.accent, 2.0, { lineCap: 'round', skipInSilhouette: true }),
      circle(6.4, -6.4, 2.4, { fill: colors.accent, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
      circle(6.4, -6.4, 1.0, { fill: ink, skipInSilhouette: true }),
      strokePath('M -4.2 -1.6 Q 0 0.8 4.2 -1.6', colors.accent, 1.6, { lineCap: 'round', skipInSilhouette: true }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -12.6 2.4 Q 0 4.8 12.6 2.4 Q 0 3.6 -12.6 2.4 Z', 0.18),
      path('M -6.4 0.4 C -10.8 -4.4, -14.2 -10.4, -15.6 -16.8 C -13.6 -17.6, -11.6 -15.4, -11.4 -12.4 C -9.8 -14.8, -7.2 -17.6, -5.2 -16.6 C -4.4 -14.8, -6.2 -11.4, -7.4 -9.0 C -5.4 -9.6, -3.6 -11.6, -2.4 -10.4 C -1.8 -8.4, -3.4 -4.2, -3.2 0.8 Z', { gradient: makeTone(colors.primary, 0.24, 0.18), stroke: ink, strokeWidth: 2.1 }),
      path('M 6.4 0.4 C 10.8 -4.4, 14.2 -10.4, 15.6 -16.8 C 13.6 -17.6, 11.6 -15.4, 11.4 -12.4 C 9.8 -14.8, 7.2 -17.6, 5.2 -16.6 C 4.4 -14.8, 6.2 -11.4, 7.4 -9.0 C 5.4 -9.6, 3.6 -11.6, 2.4 -10.4 C 1.8 -8.4, 3.4 -4.2, 3.2 0.8 Z', { gradient: makeTone(colors.primary, 0.24, 0.18), stroke: ink, strokeWidth: 2.1 }),
      path('M -13.0 1.4 Q 0 -1.2 13.0 1.4 L 12.2 3.8 Q 0 1.6 -12.2 3.8 Z', { gradient: makeTone(colors.secondary, 0.16, 0.18), stroke: ink, strokeWidth: 1.9 }),
      circle(0, 0.4, 2.5, { radialGradient: makePlushOrb(colors.accent, 0.42, 0.16), stroke: ink, strokeWidth: 1.3 }),
      sparkle(0, -14.2, 2.4, { fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
      sparkle(-18.0, -12.0, 1.8, { fill: colors.accent, skipInSilhouette: true }),
      sparkle(18.0, -12.0, 1.8, { fill: colors.accent, skipInSilhouette: true }),
    ]),
  }),
  /* 22. ANTI-GRAVITY ORBIT RING (4-6 Viper-Clock) -------------------------- */
  defineCosmetic({
    id: 'gravity_halo', name: 'Anti-Gravity Orbit Ring', slot: 'hat', category: 'Alien Tech', icon: 'delapouite/moon-orbit',
    tagline: 'Glowing Saturn orbit ring with tiny spinning pastel paper moons.', physics: 'floating', previewEmotion: 'phew_relief', animatedMode: 'bob_float',
    swatches: [
      swatch('saturn_mint', 'Saturn Mint', '#6ECFC2', '#EBC654', '#DF84B0'),
      swatch('celestial_gold', 'Solar Orbit', '#EBC24C', '#FAF0B8', '#62BBE6'),
      swatch('nebula_ring', 'Nebula Ring', '#A882DF', '#E8C4F8', '#6ECFC2'),
    ],
    renderBack: hatLayer((colors, ink) => [
      group([
        strokePath('M -18.8 0 A 18.8 5.0 0 0 1 18.8 0', ink, 5.0),
        strokePath('M -18.8 0 A 18.8 5.0 0 0 1 18.8 0', darken(colors.primary, 0.14), 2.8),
      ], 'translate(0 -9.6) rotate(-10)'),
    ]),
    renderFront: hatLayer((colors, ink) => [
      group([
        ellipse(0, 0, 19.6, 5.8, { fill: 'none', stroke: colors.primary, strokeWidth: 6.4, opacity: 0.25, skipInSilhouette: true }),
        strokePath('M -18.8 0 A 18.8 5.0 0 0 0 18.8 0', ink, 5.0),
        strokePath('M -18.8 0 A 18.8 5.0 0 0 0 18.8 0', colors.primary, 2.8),
        ellipse(0, 0, 18.8, 5.0, { fill: 'none', stroke: colors.secondary, strokeWidth: 1.0, dashArray: '3.0 3.0', skipInSilhouette: true }),
      ], 'translate(0 -9.6) rotate(-10)'),
    ]),
    animatedAnchor: (sockets) => hatLocalToWorld(sockets, 0, -10.0),
    renderAnimated: hatLayer((colors, ink) => [
      group([
        circle(-17.6, 1.6, 3.1, { radialGradient: makePlushOrb(colors.accent, 0.36, 0.2), stroke: ink, strokeWidth: 1.5 }),
        circle(17.6, -1.4, 2.7, { radialGradient: makePlushOrb(colors.secondary, 0.38, 0.18), stroke: ink, strokeWidth: 1.4 }),
        ellipse(17.6, -1.4, 4.8, 1.3, { transform: 'rotate(18 17.6 -1.4)', fill: 'none', stroke: ink, strokeWidth: 1.2 }),
        sparkle(0, -6.2, 2.0, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
      ], 'translate(0 -9.6) rotate(-10)'),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -14.8 3.0 Q 0 5.4 14.8 3.0 Q 0 4.2 -14.8 3.0 Z', 0.2),
      path('M -14.8 1.6 C -15.6 -8.4, -9.0 -15.8, 0 -15.8 C 9.0 -15.8, 15.6 -8.4, 14.8 1.6 C 12.6 4.0, 9.6 4.0, 7.4 1.6 C 5.0 4.2, 2.4 4.2, 0 1.6 C -2.4 4.2, -5.0 4.2, -7.4 1.6 C -9.6 4.0, -12.6 4.0, -14.8 1.6 Z', { gradient: makeTone(colors.primary, 0.3, 0.16), opacity: 0.86, stroke: ink, strokeWidth: SW }),
      strokePath('M -7.6 1.0 C -7.0 -6.4, -4.4 -12.6, 0 -14.8 C 4.4 -12.6, 7.0 -6.4, 7.6 1.0', colors.secondary, 1.7, { opacity: 0.82, skipInSilhouette: true }),
      circle(-8.0, -5.4, 1.8, { fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
      circle(0, -7.6, 2.2, { radialGradient: makePlushOrb(colors.secondary, 0.42, 0.14), stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      circle(8.0, -5.4, 1.8, { fill: colors.secondary, opacity: 0.85, skipInSilhouette: true }),
      circle(-13.6, -14.0, 2.1, { fill: colors.secondary, opacity: 0.78, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
      circle(13.8, -13.0, 1.8, { fill: colors.secondary, opacity: 0.78, stroke: ink, strokeWidth: 1.1, skipInSilhouette: true }),
      sparkle(0, -18.8, 2.2, { fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
      rim('M -10.0 -7.2 C -8.2 -11.4, -4.6 -13.4, -1.6 -13.8', { strokeWidth: 1.7, opacity: 0.78 }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      group([
        castShadow('M -12.6 2.8 Q 0 5.2 12.6 2.8 Q 0 4.0 -12.6 2.8 Z', 0.2),
        poly('-14.0,1.6 -16.8,-8.8 -9.2,-4.6 -8.4,2.2', { gradient: makeTone(colors.primary, 0.28, 0.16), stroke: ink, strokeWidth: 1.9 }),
        poly('14.0,1.6 16.8,-8.8 9.2,-4.6 8.4,2.2', { gradient: makeTone(colors.primary, 0.28, 0.16), stroke: ink, strokeWidth: 1.9 }),
        rect(-9.6, -15.8, 19.2, 17.8, { rx: 2.6, gradient: makeTone(colors.primary, 0.34, 0.16), opacity: 0.88, stroke: ink, strokeWidth: SW }),
        poly('-8.6,-14.8 4.4,-14.8 -8.6,-2.4', { fill: colors.secondary, opacity: 0.52, skipInSilhouette: true }),
        strokePath('M 2.0 -15.4 L -0.8 -10.2 L 2.8 -7.4 L -0.4 -3.2', colors.secondary, 1.6, { lineJoin: 'round', skipInSilhouette: true }),
        sparkle(3.4, -11.4, 2.4, { fill: colors.accent, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
        sparkle(-11.6, -14.6, 2.0, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
        rim('M -6.8 -12.6 L -6.8 -4.4', { strokeWidth: 1.8, opacity: 0.82 }),
      ], 'translate(0 0.8) rotate(-8)'),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -13.6 2.6 Q 0 5.0 13.6 2.6 Q 0 3.8 -13.6 2.6 Z', 0.2),
      path('M -7.6 1.0 C -13.6 -3.2, -18.8 -9.6, -18.0 -18.8 C -14.4 -14.6, -12.6 -10.0, -7.8 -7.8 C -6.8 -4.8, -5.2 -2.0, -4.4 0.8 Z', { gradient: makeTone(colors.primary, 0.26, 0.22), stroke: ink, strokeWidth: SW }),
      path('M 7.6 1.0 C 13.6 -3.2, 18.8 -9.6, 18.0 -18.8 C 14.4 -14.6, 12.6 -10.0, 7.8 -7.8 C 6.8 -4.8, 5.2 -2.0, 4.4 0.8 Z', { gradient: makeTone(colors.primary, 0.26, 0.22), stroke: ink, strokeWidth: SW }),
      strokePath('M -10.4 -2.2 C -13.8 -6.4, -16.0 -11.2, -16.8 -16.2 M 10.4 -2.2 C 13.8 -6.4, 16.0 -11.2, 16.8 -16.2', colors.accent, 1.4, { opacity: 0.8, skipInSilhouette: true }),
      path('M -13.8 1.6 Q 0 -1.4 13.8 1.6 L 13.0 3.8 Q 0 1.2 -13.0 3.8 Z', { gradient: makeTone(colors.secondary, 0.26, 0.2), stroke: ink, strokeWidth: 1.9 }),
      poly('0,-4.4 3.4,0.6 0,4.6 -3.4,0.6', { gradient: makeTone(colors.accent, 0.34, 0.16), stroke: ink, strokeWidth: 1.4 }),
      sparkle(-18.8, -18.8, 2.0, { fill: colors.secondary, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
      sparkle(18.8, -18.8, 2.0, { fill: colors.secondary, stroke: ink, strokeWidth: 0.75, skipInSilhouette: true }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -14.2 3.0 Q 0 5.6 14.2 3.0 Q 0 4.2 -14.2 3.0 Z', 0.22),
      path('M -13.6 2.0 L -15.6 -10.8 L -8.4 -5.8 L -6.0 -13.2 L 0 -16.8 L 6.0 -13.2 L 8.4 -5.8 L 15.6 -10.8 L 13.6 2.0 Q 0 4.8 -13.6 2.0 Z', { gradient: makeTone(colors.primary, 0.28, 0.22), stroke: ink, strokeWidth: SW }),
      circle(-8.2, -2.0, 2.7, { radialGradient: makePlushOrb(TRIOEVO_ORANGE, 0.36, 0.18), stroke: ink, strokeWidth: 1.3 }),
      triShapeTriangle(0, -6.4, 3.6, colors.secondary, ink, 1.35),
      triShapeBolt(8.2, -2.0, 3.0, colors.accent, ink, 1.15),
      circle(-15.6, -11.4, 1.6, { fill: lighten(colors.primary, 0.26), stroke: ink, strokeWidth: 1.1 }),
      circle(0, -17.6, 2.0, { fill: lighten(colors.primary, 0.32), stroke: ink, strokeWidth: 1.2 }),
      circle(15.6, -11.4, 1.6, { fill: lighten(colors.primary, 0.26), stroke: ink, strokeWidth: 1.1 }),
      rim('M -11.4 0.8 Q 0 3.0 11.4 0.8', { strokeWidth: 1.5, opacity: 0.65 }),
    ]),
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
    renderBack: hatLayer((colors, ink) => [
      path('M -18.2 5.4 C -19.2 -5.0, 19.2 -5.0, 18.2 5.4 Z', { fill: darken(colors.primary, 0.28), stroke: ink, strokeWidth: SW }),
    ]),
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -16.4 3.8 Q 0 6.8 16.4 3.8 Q 0 5.0 -16.4 3.8 Z', 0.24),
      path('M -16.6 2.8 C -16.4 -7.0, -9.8 -14.6, 0 -19.0 C 9.8 -14.6, 16.4 -7.0, 16.6 2.8 C 11.4 0.6, 5.4 -0.4, 0 -0.4 C -5.4 -0.4, -11.4 0.6, -16.6 2.8 Z', { gradient: makeTone(colors.primary, 0.16, 0.24), stroke: ink, strokeWidth: SW }),
      strokePath('M -16.0 2.4 C -10.8 0.0, -5.2 -1.0, 0 -1.0 C 5.2 -1.0, 10.8 0.0, 16.0 2.4', colors.secondary, 2.3, { lineCap: 'round' }),
      path('M 2.0 -11.4 A 3.8 3.8 0 1 0 2.0 -4.8 A 2.8 2.8 0 1 1 2.0 -11.4 Z', { fill: colors.secondary, stroke: ink, strokeWidth: 1.0, skipInSilhouette: true }),
      sparkle(-7.8, -6.8, 2.0, { fill: colors.accent, skipInSilhouette: true }),
      sparkle(8.2, -6.2, 1.8, { fill: colors.secondary, skipInSilhouette: true }),
      circle(-4.2, -12.6, 1.0, { fill: HIGHLIGHT, skipInSilhouette: true }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -15.4 3.4 Q 0 6.0 15.4 3.4 Q 0 4.6 -15.4 3.4 Z', 0.22),
      path('M -15.2 1.6 C -16.4 -10.8, -9.8 -18.4, 0 -18.4 C 9.8 -18.4, 16.4 -10.8, 15.2 1.6 Z', { gradient: makeTone('#D6EEFA', 0.44, 0.14), opacity: 0.56, stroke: ink, strokeWidth: SW }),
      ellipse(0, -7.8, 12.6, 4.4, { transform: 'rotate(-14 0 -7.8)', fill: 'none', stroke: colors.accent, strokeWidth: 1.5, opacity: 0.88, skipInSilhouette: true }),
      path('M -5.8 -4.8 C -6.8 -7.4, -5.0 -10.4, -2.4 -10.6 C -1.2 -12.4, 1.2 -12.4, 2.4 -10.6 C 5.0 -10.4, 6.8 -7.4, 5.8 -4.8 C 5.6 -2.6, -5.6 -2.6, -5.8 -4.8 Z', { gradient: makeTone(colors.primary, 0.26, 0.16), stroke: ink, strokeWidth: 1.65 }),
      ellipse(-10.4, -6.2, 3.1, 2.3, { gradient: makeTone(colors.secondary, 0.24, 0.16), stroke: ink, strokeWidth: 1.3 }),
      ellipse(10.4, -8.6, 3.1, 2.3, { gradient: makeTone(colors.secondary, 0.24, 0.16), stroke: ink, strokeWidth: 1.3 }),
      poly('-4.8,-17.8 -5.8,-22.0 -2.4,-19.8 0,-22.6 2.4,-19.8 5.8,-22.0 4.8,-17.8', { gradient: makeTone(colors.accent, 0.3, 0.18), stroke: ink, strokeWidth: 1.6 }),
      path('M -16.2 0.4 Q 0 3.0 16.2 0.4 L 15.4 3.8 Q 0 6.2 -15.4 3.8 Z', { gradient: makeTone(colors.accent, 0.28, 0.2), stroke: ink, strokeWidth: 2.0 }),
      circle(0, 3.0, 1.4, { fill: colors.primary, stroke: ink, strokeWidth: 0.9, skipInSilhouette: true }),
      rim('M -11.6 -9.8 C -10.4 -14.0, -6.8 -16.4, -3.0 -16.8', { strokeWidth: 1.9, opacity: 0.85 }),
    ]),
  }),
  /* 29. TRI-CORTEX LIGHTNING HALO (5-5 FINALE OVERLORD 2: Nebula Tri-Hydra!) */
  defineCosmetic({
    id: 'tri_lightning_halo', name: 'Tri-Cortex Lightning Halo', slot: 'hat', category: 'Alien Tech', icon: 'lorc/lightning-branches',
    tagline: 'Crackling Orange, Blue & Pink cartoon lightning crown.', physics: 'floating', previewEmotion: 'powerup_hype', animatedMode: 'bob_float',
    swatches: [
      swatch('tri_hydra_storm', 'Tri-Cortex Storm', TRIOEVO_ORANGE, TRIOEVO_BLUE, TRIOEVO_PINK),
      swatch('solar_tempest', 'Solar Tempest', '#EBC24C', '#62BBE6', '#DF7432'),
      swatch('nebula_volt', 'Nebula Volt', '#6ECFC2', '#A882DF', '#DF7AA8'),
    ],
    renderFront: hatLayer((colors, ink) => [
      ellipse(0, -8.6, 16.4, 4.2, { fill: 'none', stroke: colors.secondary, strokeWidth: 2.0, dashArray: '2.6 2.2', opacity: 0.82, skipInSilhouette: true }),
      path('M -12.4 -1.6 L -17.6 -10.8 L -12.6 -11.4 L -16.2 -19.2 L -8.6 -10.2 L -13.0 -9.6 Z', { gradient: makeTone(colors.primary, 0.28, 0.16), stroke: ink, strokeWidth: 1.9 }),
      path('M -2.2 -3.6 L -4.4 -13.2 L 0.2 -12.8 L -1.8 -21.2 L 5.4 -11.6 L 0.6 -11.8 L 3.4 -3.6 Z', { gradient: makeTone(colors.secondary, 0.28, 0.16), stroke: ink, strokeWidth: 2.0 }),
      path('M 12.4 -1.6 L 17.6 -10.8 L 12.6 -11.4 L 16.2 -19.2 L 8.6 -10.2 L 13.0 -9.6 Z', { gradient: makeTone(colors.accent, 0.28, 0.16), stroke: ink, strokeWidth: 1.9 }),
    ]),
    animatedAnchor: (sockets) => hatLocalToWorld(sockets, 0, -11.5),
    renderAnimated: hatLayer((colors, ink) => [
      sparkle(-8.8, -16.8, 2.3, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
      sparkle(8.8, -16.8, 2.3, { fill: HIGHLIGHT, stroke: ink, strokeWidth: 0.8, skipInSilhouette: true }),
      sparkle(0, -22.2, 1.8, { fill: colors.primary, stroke: ink, strokeWidth: 0.7, skipInSilhouette: true }),
    ]),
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
    renderFront: hatLayer((colors, ink) => [
      castShadow('M -14.8 3.2 Q 0 5.8 14.8 3.2 Q 0 4.4 -14.8 3.2 Z', 0.22),
      line(-11.4, -18.0, -11.4, 1.4, ink, 3.4),
      line(-11.4, -18.0, -11.4, 1.4, colors.primary, 1.6),
      line(11.4, -18.0, 11.4, 1.4, ink, 3.4),
      line(11.4, -18.0, 11.4, 1.4, colors.primary, 1.6),
      path('M -9.8 -17.6 L 9.8 -17.6 C 9.8 -11.8, 3.8 -9.6, 3.0 -8.2 C 3.8 -6.8, 9.8 -4.4, 9.8 1.2 L -9.8 1.2 C -9.8 -4.4, -3.8 -6.8, -3.0 -8.2 C -3.8 -9.6, -9.8 -11.8, -9.8 -17.6 Z', { gradient: makeTone(colors.accent, 0.44, 0.14), opacity: 0.72, stroke: ink, strokeWidth: SW }),
      path('M -5.4 -12.6 C -6.0 -14.6, -4.4 -16.4, -2.0 -16.4 C -0.8 -17.4, 0.8 -17.4, 2.0 -16.4 C 4.4 -16.4, 6.0 -14.6, 5.4 -12.6 C 4.6 -10.8, -4.6 -10.8, -5.4 -12.6 Z', { gradient: makeTone(colors.secondary, 0.24, 0.16), stroke: ink, strokeWidth: 1.4 }),
      line(0, -10.8, 0, -2.2, colors.primary, 1.5, { dashArray: '1.4 1.2', skipInSilhouette: true }),
      path('M -7.6 0.8 Q 0 -5.6 7.6 0.8 Z', { gradient: makeTone(colors.primary, 0.3, 0.16), skipInSilhouette: true }),
      rect(-12.8, -19.8, 25.6, 3.0, { rx: 1.3, gradient: makeTone(colors.primary, 0.28, 0.2), stroke: ink, strokeWidth: 1.9 }),
      circle(0, -20.8, 1.8, { radialGradient: makePlushOrb(colors.primary, 0.36, 0.18), stroke: ink, strokeWidth: 1.2 }),
      path('M -14.2 0.2 Q 0 2.6 14.2 0.2 L 13.6 3.6 Q 0 6.0 -13.6 3.6 Z', { gradient: makeTone(colors.primary, 0.28, 0.2), stroke: ink, strokeWidth: 2.0 }),
      rim('M -7.4 -15.6 C -6.8 -13.0, -5.2 -11.4, -3.6 -10.2', { strokeWidth: 1.4, opacity: 0.78 }),
    ]),
  }),
];
