/**
 * Visual Identity Profiles for Fight Events, Fighter Passives, and Evolutions
 * in Dopamine Max mode. Every particle TTL is capped (<= 800 ms).
 */
import type { PassiveId, RunEvent, RunEventType } from '../../types';
import { getWeaponEvolution } from '../../data/evolutions';
import { vfx, type WeaponVfxProfile } from './types';
import { DEFAULT_WEAPON_DOPAMINE_PROFILE, WEAPON_DOPAMINE_PROFILES } from './weaponProfiles';

export interface DopamineBeatProfileInput {
  event: RunEvent;
  sourceWeaponId?: string | null;
  sourcePassiveId?: string | null;
  sourceEvoId?: string | null;
}

const FOE_INK = '#14080E';
const FOE_PALETTE = ['#9F1239', '#4C0519', '#1E1018', '#E11D48'] as const;

const FOE_BASE: WeaponVfxProfile = vfx(
  ['#9F1239', '#3F1D2E', '#FFE4E6', FOE_INK], ['vortex-abyss', 'abyss-vortex', 'pulse'],
  ['smoke', 'rune', 18, 'radial', 95, 235, -40, 0.92, 5.5, 13.5, 540, 3.8, FOE_PALETTE], 'lorc/daemon-skull', 0.95,
  { path: 'vortex-orbit', flipMode: 'tumble-y', flutterAmp: 24, flutterFreq: 9, restitution: 0.56 });

const makeFoeProfile = (
  overrides: Partial<Omit<WeaponVfxProfile, 'particles'>> & { particles?: Partial<WeaponVfxProfile['particles']> } = {},
): WeaponVfxProfile => ({
  ...FOE_BASE,
  ...overrides,
  particles: { ...FOE_BASE.particles, ...overrides.particles },
});

// ═══ FIGHTER PASSIVE PROFILES (all 20 core PassiveIds + legacy aliases) ═══
export const PASSIVE_DOPAMINE_PROFILES: Record<PassiveId, WeaponVfxProfile> & Record<string, WeaponVfxProfile> = {
  nine_lives: vfx(['#16AA98', '#FACC15', '#FFFDF5', '#0E2421'], ['botanical-bloom', 'sacred-halo', 'ribbon'],
    ['heart', 'star8', 26, 'bloom-petals', 125, 290, -85, 0.94, 6.5, 14, 700, 3.8, ['#16AA98', '#FACC15', '#FB7185', '#FFFFFF']], 'lorc/cat', 1.3,
    { tertiary: 'petal', path: 'buoyant-drift', flipMode: 'flutter-rock', flutterAmp: 60, flutterFreq: 9, restitution: 0.62, waveStaggerMs: 42 }),
  scrappy: vfx(['#EA580C', '#DC2626', '#FFF7ED', '#240E08'], ['slice-diagonal', 'katana-slash', 'arc'],
    ['crescent', 'shard', 22, 'cross-slash', 185, 375, 110, 0.92, 6, 14, 540, 7, ['#EA580C', '#DC2626', '#FACC15', '#FFF7ED']], 'lorc/claw-slashes', 1.2,
    { slashAngleDeg: -32, tertiary: 'spark', path: 'whip-snap', flipMode: 'bank-align', flutterAmp: 24, flutterFreq: 14, restitution: 0.74, waveStaggerMs: 20 }),
  combo: vfx(['#F97316', '#FACC15', '#FFFBEB', '#241409'], ['pinball-ricochet', 'ricochet-bolt', 'lightning'],
    ['bolt-chevron', 'star4', 22, 'ricochet-stream', 195, 390, 20, 0.91, 5.5, 13, 520, 7.5, ['#F97316', '#FACC15', '#EF4444', '#FFFFFF']], 'lorc/lightning-branches', 1.2,
    { slashAngleDeg: -16, tertiary: 'spark', path: 'zigzag-jolt', flipMode: 'spin-flat', flutterAmp: 22, flutterFreq: 19, restitution: 0.92, waveStaggerMs: 28 }),
  hot_streak: vfx(['#EF4444', '#F97316', '#FEF08A', '#260E09'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['flame-tongue', 'ember', 28, 'fan-cone', 150, 345, -165, 0.93, 6, 14.5, 660, 5.2, ['#EF4444', '#F97316', '#FEF08A', '#FFFFFF']], 'lorc/fireball', 1.3,
    { slashAngleDeg: -85, tertiary: 'star4', path: 'buoyant-drift', flipMode: 'tumble-y', flutterAmp: 58, flutterFreq: 12, restitution: 0.56, waveStaggerMs: 24 }),
  last_stand: vfx(['#EA580C', '#F59E0B', '#FEF3C7', '#1F0F08'], ['sonic-bass', 'blast-crater', 'pulse'],
    ['pebble-chip', 'ember', 28, 'seismic-ripple', 175, 375, 220, 0.92, 6.5, 15, 640, 6.8, ['#EA580C', '#F59E0B', '#DC2626', '#FEF08A']], 'lorc/fist', 1.35,
    { tertiary: 'shard', path: 'ballistic-tumble', flipMode: 'tumble-y', flutterAmp: 18, flutterFreq: 8, restitution: 0.72, waveStaggerMs: 22 }),
  grudge: vfx(['#9A3412', '#F59E0B', '#FEF3C7', '#1F0F08'], ['sonic-bass', 'blast-crater', 'pulse'],
    ['shard', 'flame-tongue', 26, 'cluster-buckshot', 170, 365, 225, 0.92, 6.5, 15, 620, 6.4, ['#9A3412', '#F59E0B', '#DC2626', '#292524']], 'lorc/fist', 1.25,
    { tertiary: 'ember', path: 'rubber-hop', flipMode: 'tumble-y', flutterAmp: 22, flutterFreq: 10, restitution: 0.84 }),
  thick_hide: vfx(['#0F766E', '#5EEAD4', '#F0FDFA', '#0C2422'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['shield-chip', 'rune', 22, 'clock-spokes', 125, 265, -25, 0.93, 6, 14, 600, 3.8, ['#0F766E', '#16AA98', '#5EEAD4', '#FFFFFF']], 'lorc/turtle-shell', 1.15,
    { tertiary: 'spark', path: 'pulse-accordion', flipMode: 'coin-x', flutterAmp: 24, flutterFreq: 12, restitution: 0.70, waveStaggerMs: 36 }),
  patience: vfx(['#1D4ED8', '#38BDF8', '#EFF6FF', '#0E1930'], ['chrono-rewind', 'clock-warp', 'beam'],
    ['hourglass-chip', 'snowflake', 22, 'clock-spokes', 120, 270, 40, 0.94, 6, 13.5, 640, -5.2, ['#1D4ED8', '#38BDF8', '#93C5FD', '#FFFFFF']], 'lorc/hourglass', 1.15,
    { tertiary: 'sand', path: 'vortex-orbit', flipMode: 'spin-flat', flutterAmp: 28, flutterFreq: 10, restitution: 0.64, waveStaggerMs: 44, pathParam: -1 }),
  deep_freeze: vfx(['#0284C7', '#A5F3FC', '#FFFFFF', '#0B1E30'], ['frost-shatter', 'frost-nova', 'beam'],
    ['ice-crystal', 'snowflake', 28, 'snowdrift-puff', 145, 315, 75, 0.94, 6.5, 15.5, 680, 4.8, ['#0284C7', '#38BDF8', '#A5F3FC', '#FFFFFF']], 'lorc/snowflake-1', 1.25,
    { tertiary: 'prism-tri', path: 'prism-refract', flipMode: 'spin-flat', flutterAmp: 30, flutterFreq: 10, restitution: 0.88, pathParam: 0.65 }),
  zoomies: vfx(['#F59E0B', '#FB7185', '#FFFBEB', '#261708'], ['pinata-confetti', 'pinata-burst', 'ribbon'],
    ['star4', 'confetti', 28, 'card-flick', 175, 370, 95, 0.94, 6, 13.5, 680, 9, ['#F59E0B', '#FB7185', '#38BDF8', '#22C55E', '#FFFDF5']], 'delapouite/jumping-dog', 1.25,
    { tertiary: 'ribbon-curl', path: 'rubber-hop', flipMode: 'tumble-y', flutterAmp: 62, flutterFreq: 15, restitution: 0.94, waveStaggerMs: 44 }),
  fetch: vfx(['#EAB308', '#F97316', '#FEFCE8', '#241808'], ['coin-mint', 'gold-fountain', 'arc'],
    ['coin', 'crown-chip', 24, 'geyser-mortar', 145, 320, 235, 0.94, 6, 13.5, 680, 8.5, ['#EAB308', '#FACC15', '#F97316', '#FFFDF5']], 'delapouite/sitting-dog', 1.15,
    { tertiary: 'star4', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 26, flutterFreq: 14, restitution: 0.90, waveStaggerMs: 30 }),
  big_scoop: vfx(['#14B8A6', '#F472B6', '#F0FDFA', '#0D2624'], ['echo-ripple', 'garlic-nova', 'ribbon'],
    ['bubble', 'petal', 26, 'bloom-petals', 145, 315, -55, 0.94, 6, 14.5, 660, 4.8, ['#14B8A6', '#F472B6', '#5EEAD4', '#FFFFFF']], 'caro-asercion/axolotl', 1.25,
    { tertiary: 'wave-arc', path: 'leaf-flutter', flipMode: 'breathe-pop', flutterAmp: 64, flutterFreq: 10, restitution: 0.72, waveStaggerMs: 48 }),
  tidal_counter: vfx(['#0891B2', '#FACC15', '#ECFEFF', '#0A222B'], ['slice-diagonal', 'orbit-cross', 'arc'],
    ['wave-arc', 'bubble', 24, 'whip-line', 190, 385, 40, 0.93, 6, 14.5, 600, 6.8, ['#0891B2', '#22D3EE', '#FACC15', '#FFFFFF']], 'lorc/big-wave', 1.25,
    { slashAngleDeg: -26, tertiary: 'spark', path: 'paper-glide', flipMode: 'bank-align', flutterAmp: 36, flutterFreq: 12, restitution: 0.78, waveStaggerMs: 40 }),
  living_monument: vfx(['#64748B', '#4ADE80', '#F8FAFC', '#171C21'], ['shatter-blast', 'blast-crater', 'pulse'],
    ['pebble-chip', 'rune', 28, 'seismic-ripple', 160, 355, 285, 0.92, 6.5, 15.5, 660, 5.5, ['#64748B', '#94A3B8', '#4ADE80', '#D97706']], 'delapouite/stone-pile', 1.3,
    { tertiary: 'shard', path: 'ballistic-tumble', flipMode: 'tumble-y', flutterAmp: 14, flutterFreq: 7, restitution: 0.54, waveStaggerMs: 34 }),
  crucible_blaze: vfx(['#EA580C', '#FDE047', '#FFFFFF', '#261006'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['flame-tongue', 'ember', 28, 'firework-crown', 145, 340, -185, 0.93, 6, 14.5, 680, 4.8, ['#EA580C', '#FDE047', '#EF4444', '#FFFFFF']], 'lorc/fire-ring', 1.35,
    { tertiary: 'spark-fuse', path: 'buoyant-drift', flipMode: 'tumble-y', flutterAmp: 56, flutterFreq: 13, restitution: 0.58, secondaryPop: true }),
  chromatic_ladder: vfx(['#9333EA', '#06B6D4', '#FFFFFF', '#190E29'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['star8', 'prism-tri', 28, 'prism-split', 165, 345, -35, 0.93, 6, 14, 660, 6.5, ['#EF4444', '#F59E0B', '#22C55E', '#06B6D4', '#9333EA', '#EC4899']], 'lorc/rainbow-star', 1.25,
    { rainbow: true, tertiary: 'origami-dart', path: 'prism-refract', flipMode: 'coin-x', flutterAmp: 36, flutterFreq: 13, restitution: 0.84, waveStaggerMs: 26 }),
  counterfeit_stamp: vfx(['#16A34A', '#F5B800', '#F0FDF4', '#0E2416'], ['coin-mint', 'gold-fountain', 'arc'],
    ['stamp-ticket', 'coin', 24, 'card-flick', 145, 315, 190, 0.94, 6.5, 14, 680, 7.8, ['#16A34A', '#F5B800', '#4ADE80', '#FEF9C3']], 'delapouite/post-stamp', 1.2,
    { tertiary: 'card-suit', path: 'stall-drop', flipMode: 'flutter-rock', flutterAmp: 62, flutterFreq: 10, restitution: 0.72, waveStaggerMs: 65 }),
  three_shell_finale: vfx(['#7C3AED', '#EC4899', '#FAF5FF', '#1B0E2E'], ['mirror-fracture', 'orbit-cross', 'ribbon'],
    ['mask-half', 'card-suit', 24, 'orbital-release', 150, 320, 35, 0.94, 6.5, 14.5, 660, 7.2, ['#7C3AED', '#EC4899', '#FACC15', '#FFFFFF']], 'lorc/drama-masks', 1.25,
    { tertiary: 'eye-glint', path: 'boomerang-arc', flipMode: 'coin-x', flutterAmp: 40, flutterFreq: 12, restitution: 0.82, waveStaggerMs: 38 }),
  voltaic_storm: vfx(['#2563EB', '#22D3EE', '#FFFFFF', '#0D1530'], ['pinball-ricochet', 'sky-lightning', 'lightning'],
    ['bolt-chevron', 'lightning-seg', 28, 'lightning-fork', 210, 435, 0, 0.9, 6, 15.5, 580, 9, ['#2563EB', '#22D3EE', '#FACC15', '#FFFFFF']], 'lorc/power-lightning', 1.35,
    { slashAngleDeg: -45, tertiary: 'spark', path: 'zigzag-jolt', flipMode: 'spin-flat', flutterAmp: 24, flutterFreq: 20, restitution: 0.95, waveStaggerMs: 24 }),
  coiled_ambush: vfx(['#15803D', '#F59E0B', '#ECFDF5', '#0D2114'], ['slice-diagonal', 'katana-slash', 'ribbon'],
    ['thorn', 'crescent', 24, 'whip-line', 210, 420, 75, 0.92, 6, 14.5, 580, 7.8, ['#15803D', '#4ADE80', '#F59E0B', '#FEF08A']], 'lorc/snake', 1.3,
    { slashAngleDeg: -40, tertiary: 'spark', path: 'whip-snap', flipMode: 'bank-align', flutterAmp: 34, flutterFreq: 15, restitution: 0.76, waveStaggerMs: 52 }),
  four_four_pocket: vfx(['#059669', '#38BDF8', '#ECFDF5', '#0C241E'], ['sonic-bass', 'clock-warp', 'pulse'],
    ['note', 'wave-arc', 24, 'clock-spokes', 140, 300, -35, 0.93, 6.5, 14.5, 620, 4.2, ['#059669', '#38BDF8', '#FACC15', '#FFFFFF']], 'delapouite/metronome', 1.2,
    { tertiary: 'gear', path: 'pulse-accordion', flipMode: 'flutter-rock', flutterAmp: 46, flutterFreq: 14, restitution: 0.78, waveStaggerMs: 56 }),
  third_card_crown: vfx(['#D97706', '#FACC15', '#FFFDF0', '#261706'], ['pinata-confetti', 'gold-fountain', 'ribbon'],
    ['crown-chip', 'confetti', 28, 'firework-crown', 165, 360, 175, 0.94, 6.5, 14.5, 680, 8.8, ['#D97706', '#FACC15', '#F97316', '#FEF08A', '#FFFDF5']], 'lorc/crown', 1.3,
    { tertiary: 'star8', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 44, flutterFreq: 14, restitution: 0.88, secondaryPop: true }),
};

// ═══ FIGHT EVENT PROFILES (all RunEventTypes) ══════════════════════════════
export const EVENT_DOPAMINE_PROFILES: Record<RunEventType, WeaponVfxProfile> = {
  hit: vfx(['#148A52', '#F5B800', '#FFFDF5', '#161412'], ['shatter-blast', 'garlic-nova', 'arc'],
    ['spark', 'star4', 20, 'radial', 165, 345, 95, 0.92, 5.5, 13.5, 540, 6.2, ['#148A52', '#F5B800', '#34D399', '#FFFDF5']], 'lorc/crossed-swords', 1.05,
    { tertiary: 'origami-dart', path: 'ballistic-tumble', flipMode: 'tumble-y', flutterAmp: 26, flutterFreq: 11, restitution: 0.78 }),
  rainbow: vfx(['#9333EA', '#06B6D4', '#FFFFFF', '#190E29'], ['prism-vaporise', 'prism-beam', 'ribbon'],
    ['prism-tri', 'confetti', 32, 'prism-split', 175, 375, 55, 0.93, 6, 15, 700, 7.5, ['#EF4444', '#F59E0B', '#22C55E', '#06B6D4', '#9333EA', '#EC4899']], 'lorc/rainbow-star', 1.35,
    { rainbow: true, tertiary: 'star8', path: 'prism-refract', flipMode: 'coin-x', flutterAmp: 46, flutterFreq: 13, restitution: 0.86, waveStaggerMs: 24 }),
  blast: vfx(['#FF5A1F', '#D91C24', '#FFF5B8', '#1E1410'], ['shatter-blast', 'blast-crater', 'arc'],
    ['shard', 'smoke', 28, 'radial', 180, 410, 240, 0.92, 6, 15, 620, 8, ['#FF5A1F', '#FF9900', '#D91C24', '#3D3530']], 'lorc/bright-explosion', 1.25,
    { tertiary: 'spark-fuse', path: 'ballistic-tumble', flipMode: 'tumble-y', flutterAmp: 18, flutterFreq: 8, restitution: 0.62 }),
  laser: vfx(['#00C8FF', '#F028A8', '#FFFFFF', '#121826'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['prism-tri', 'spark', 28, 'prism-split', 225, 455, 0, 0.91, 6, 14, 580, 6.5, ['#00C8FF', '#F028A8', '#FFE600', '#22C55E', '#FFFFFF']], 'lorc/laser-warning', 1.25,
    { slashAngleDeg: 0, rainbow: true, tertiary: 'origami-dart', path: 'corkscrew-helix', flipMode: 'bank-align', flutterAmp: 46, flutterFreq: 16, restitution: 0.85, waveStaggerMs: 24 }),
  ricochet: vfx(['#FACC15', '#06B6D4', '#FFFDF0', '#161412'], ['pinball-ricochet', 'ricochet-bolt', 'lightning'],
    ['lightning-seg', 'spark', 26, 'ricochet-stream', 260, 495, 45, 0.94, 6, 15, 560, 9.5, ['#FACC15', '#06B6D4', '#FF4D8D', '#FFFDF0']], 'lorc/chained-arrow-heads', 1.2,
    { slashAngleDeg: -32, tertiary: 'bolt-chevron', path: 'zigzag-jolt', flipMode: 'spin-flat', flutterAmp: 24, flutterFreq: 20, restitution: 0.96, waveStaggerMs: 36 }),
  link_burst: vfx(['#6366F1', '#A5B4FC', '#EEF2FF', '#13142B'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['web-knot', 'chain-link', 22, 'implode-burst', 160, 330, 105, 0.93, 6, 14, 600, 6.2, ['#6366F1', '#A5B4FC', '#38BDF8', '#FFFFFF']], 'lorc/chained-heart', 1.15,
    { tertiary: 'lightning-seg', path: 'pulse-accordion', flipMode: 'coin-x', flutterAmp: 28, flutterFreq: 13, restitution: 0.78 }),
  echo: vfx(['#8B5CF6', '#E879F9', '#FAF5FF', '#1B112E'], ['echo-ripple', 'garlic-nova', 'pulse'],
    ['star4', 'wave-arc', 24, 'orbital-release', 155, 320, 0, 0.93, 6, 14.5, 620, 5, ['#8B5CF6', '#E879F9', '#C4B5FD', '#FFFFFF']], 'lorc/echo-ripples', 1.2,
    { tertiary: 'bubble', path: 'corkscrew-helix', flipMode: 'breathe-pop', flutterAmp: 48, flutterFreq: 15, restitution: 0.82, waveStaggerMs: 52 }),
  fire: vfx(['#FF6B1A', '#D92B1C', '#FFF6B0', '#23120D'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['ember', 'flame-tongue', 30, 'fountain', 145, 340, -255, 0.94, 6, 15, 560, 4.4, ['#FF5500', '#D92B1C', '#FF9E1B', '#FFE066', '#FFF8D6']], 'lorc/campfire', 1.32,
    { tertiary: 'spark-fuse', path: 'buoyant-drift', flipMode: 'flutter-rock', flutterAmp: 62, flutterFreq: 12, restitution: 0.52, waveStaggerMs: 24 }),
  pinata_break: vfx(['#EC4899', '#FACC15', '#FFFDF5', '#261220'], ['pinata-confetti', 'pinata-burst', 'arc'],
    ['confetti', 'star4', 32, 'fountain', 245, 480, 165, 0.96, 6, 13.5, 700, 9, ['#EC4899', '#FACC15', '#06B6D4', '#22C55E', '#A855F7', '#FF6B35']], 'delapouite/pinata', 1.3,
    { tertiary: 'ribbon-curl', path: 'leaf-flutter', flipMode: 'tumble-y', flutterAmp: 74, flutterFreq: 13, restitution: 0.84, waveStaggerMs: 20 }),
  overkill: vfx(['#F5B800', '#EF4444', '#FFFDF0', '#261406'], ['coin-mint', 'gold-fountain', 'arc'],
    ['crown-chip', 'coin', 32, 'firework-crown', 175, 385, 265, 0.95, 6.5, 15, 740, 10, ['#F5B800', '#FDE047', '#EF4444', '#FFFDF0']], 'lorc/crown-coin', 1.35,
    { tertiary: 'star8', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 36, flutterFreq: 15, restitution: 0.91, secondaryPop: true }),
  heal: vfx(['#16AA98', '#FB7185', '#ECFDF5', '#0E2421'], ['botanical-bloom', 'sacred-halo', 'ribbon'],
    ['heart', 'petal', 22, 'bloom-petals', 105, 250, -95, 0.95, 6.5, 14, 680, 3, ['#16AA98', '#FB7185', '#A7F3D0', '#FFFFFF']], 'lorc/shining-heart', 1.15,
    { tertiary: 'shield-chip', path: 'buoyant-drift', flipMode: 'flutter-rock', flutterAmp: 60, flutterFreq: 8, restitution: 0.56 }),
  coins: vfx(['#F5B800', '#FDE047', '#FFFDF0', '#261A06'], ['coin-mint', 'gold-fountain', 'arc'],
    ['coin', 'star4', 28, 'fountain', 165, 360, 280, 0.95, 6.5, 14.5, 740, 9.8, ['#F5B800', '#FDE047', '#D97706', '#FFFDF0']], 'lorc/crown-coin', 1.2,
    { tertiary: 'crown-chip', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 22, flutterFreq: 15, restitution: 0.89 }),
  time_gain: vfx(['#3B82F6', '#06B6D4', '#EFF6FF', '#0F1B33'], ['chrono-rewind', 'clock-warp', 'arc'],
    ['hourglass-chip', 'gear', 22, 'clock-spokes', 120, 270, 60, 0.94, 5.5, 13, 640, -5.8, ['#3B82F6', '#06B6D4', '#93C5FD', '#FFFFFF']], 'lorc/stopwatch', 1.15,
    { tertiary: 'sand', path: 'vortex-orbit', flipMode: 'spin-flat', flutterAmp: 28, flutterFreq: 11, restitution: 0.66, pathParam: -1 }),
  hint: vfx(['#D9A400', '#38BDF8', '#FFFBEB', '#241908'], ['slice-diagonal', 'spotlight-lock', 'beam'],
    ['lens-ring', 'star4', 20, 'orbital-release', 135, 285, -20, 0.93, 6, 13.5, 580, 4.5, ['#D9A400', '#FDE047', '#38BDF8', '#FFFFFF']], 'lorc/light-bulb', 1.1,
    { tertiary: 'eye-glint', path: 'paper-glide', flipMode: 'coin-x', flutterAmp: 30, flutterFreq: 11, restitution: 0.78 }),
  grow: vfx(['#16A34A', '#4ADE80', '#F0FDF4', '#0E2617'], ['botanical-bloom', 'vine-lash', 'ribbon'],
    ['petal', 'clover', 24, 'bloom-petals', 130, 290, -35, 0.95, 6, 14.5, 700, 4.5, ['#16A34A', '#4ADE80', '#FDE047', '#F472B6']], 'delapouite/card-exchange', 1.15,
    { tertiary: 'seed-pod', path: 'leaf-flutter', flipMode: 'flutter-rock', flutterAmp: 76, flutterFreq: 9, restitution: 0.58, waveStaggerMs: 60 }),
  hurt: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#450A0A', destruction: 'shatter-blast', signature: 'blast-crater', icon: 'lorc/broken-heart', intensity: 1.15, particles: { primary: 'shard', secondary: 'smoke', count: 18, speedMin: 135, speedMax: 280, gravity: 190, palette: ['#B91C1C', '#7F1D1D', '#291015', '#FDA4AF'] } }),
  mistake: makeFoeProfile({ icon: 'lorc/cross-mark', intensity: 0.85, particles: { secondary: 'shard', count: 12, ttlMs: 420 } }),
  nine_lives: vfx(['#16AA98', '#FACC15', '#FFFDF5', '#0E2421'], ['botanical-bloom', 'sacred-halo', 'ribbon'],
    ['heart', 'star4', 24, 'fountain', 120, 280, -85, 0.94, 6, 13, 680, 3.5, ['#16AA98', '#FACC15', '#FB7185', '#FFFFFF']], 'lorc/cat', 1.3),
  power_up: vfx(['#D97706', '#FACC15', '#FFFBEB', '#241608'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['star4', 'spark', 20, 'fountain', 120, 265, -115, 0.94, 5, 12, 580, 5.5, ['#D97706', '#FACC15', '#FB923C', '#FFFFFF']], 'delapouite/upgrade', 1.15),
  breather: vfx(['#16AA98', '#4ADE80', '#ECFDF5', '#0E2421'], ['botanical-bloom', 'sacred-halo', 'ribbon'],
    ['heart', 'feather', 22, 'fountain', 100, 240, -90, 0.95, 6, 13, 660, 3, ['#16AA98', '#4ADE80', '#FB7185', '#FFFFFF']], 'lorc/shining-heart', 1.15),
  thick_hide: vfx(['#0F766E', '#5EEAD4', '#F0FDFA', '#0C2422'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['rune', 'spark', 18, 'ring', 115, 245, -25, 0.93, 5, 12, 560, 3.5, ['#0F766E', '#16AA98', '#5EEAD4', '#FFFFFF']], 'lorc/turtle-shell', 1.15),
  free_mistake: vfx(['#16AA98', '#38BDF8', '#F0FDFA', '#0C2422'], ['mirror-fracture', 'sacred-halo', 'pulse'],
    ['clover', 'star4', 16, 'ring', 115, 245, -25, 0.93, 5, 11, 520, 4.5, ['#16AA98', '#38BDF8', '#A7F3D0', '#FFFFFF']], 'lorc/checked-shield', 1.05),
  dud: makeFoeProfile({ icon: 'lorc/padlock', particles: { primary: 'tar-blob', secondary: 'smoke', gravity: 160, ttlMs: 500 } }),
  face_down: makeFoeProfile({ primaryColor: '#6B1330', secondaryColor: '#1E1020', destruction: 'mirror-fracture', icon: 'lorc/cursed-star', particles: { primary: 'rune', secondary: 'smoke', pattern: 'swirl' } }),
  card_revealed: vfx(['#F5B800', '#FFE46B', '#FFFDF5', '#4A2C08'], ['coin-mint', 'sacred-halo', 'ribbon'],
    ['star4', 'spark', 20, 'ring', 120, 270, -40, 0.93, 5, 12, 460, 5.5, ['#F5B800', '#FFE46B', '#F97316', '#FFFDF5']], 'lorc/sun', 0.95),
  countdown: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#291215', destruction: 'chrono-rewind', signature: 'clock-warp', icon: 'lorc/time-bomb', intensity: 0.8, particles: { primary: 'ember', secondary: 'smoke', count: 10, pattern: 'ring', ttlMs: 380 } }),
  bomb: makeFoeProfile({ primaryColor: '#991B1B', secondaryColor: '#F97316', destruction: 'shatter-blast', signature: 'blast-crater', icon: 'lorc/time-bomb', intensity: 1.15, particles: { secondary: 'ember', count: 20, speedMin: 130, speedMax: 280, gravity: -55, ttlMs: 560, palette: ['#991B1B', '#1C1917', '#F97316', '#52525B'] } }),
  triple: makeFoeProfile({ primaryColor: '#7F1D1D', secondaryColor: '#475569', destruction: 'chain-yank', signature: 'chain-harpoon', icon: 'lorc/layered-armor', particles: { primary: 'chain-link', gravity: 150, ttlMs: 500 } }),
  attr_shift: makeFoeProfile({ primaryColor: '#881337', secondaryColor: '#581C87', icon: 'lorc/vortex', particles: { primary: 'rune', secondary: 'smoke', pattern: 'swirl' } }),
  card_removed: makeFoeProfile({ primaryColor: '#881337', secondaryColor: '#1E1018', particles: { secondary: 'shard', count: 18, pattern: 'swirl', ttlMs: 540 } }),
  shuffle: makeFoeProfile({ primaryColor: '#881337', secondaryColor: '#4C1D95', tether: 'ribbon', icon: 'lorc/cycle', intensity: 1.1, particles: { primary: 'card-suit', secondary: 'smoke', count: 22, pattern: 'swirl', speedMin: 120, speedMax: 270, ttlMs: 560 } }),
  time_stolen: makeFoeProfile({ secondaryColor: '#1E293B', destruction: 'chrono-rewind', signature: 'clock-warp', icon: 'lorc/hourglass', particles: { primary: 'sand', count: 18, pattern: 'swirl', spinSpeed: -6 } }),
  inactivity: makeFoeProfile({ secondaryColor: '#27272A', icon: 'lorc/skull-crack', particles: { primary: 'rune', secondary: 'smoke', ttlMs: 480 } }),
  regen: vfx(['#16AA98', '#9F1239', '#ECFDF5', '#1A1018'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['bubble', 'petal', 14, 'fountain', 80, 180, -85, 0.94, 4, 10, 480, 2, ['#16AA98', '#9F1239', '#5EEAD4']], 'lorc/shining-heart', 0.85),
  trap_placed: makeFoeProfile({ secondaryColor: '#27272A', destruction: 'chain-yank', signature: 'vine-lash', tether: 'chain', icon: 'lorc/wolf-trap', particles: { primary: 'thorn', secondary: 'smoke', speedMin: 110, speedMax: 245, gravity: 110 } }),
  trap_defused: vfx(['#10B981', '#F5B800', '#ECFDF5', '#0D2421'], ['shatter-blast', 'blast-crater', 'beam'],
    ['star4', 'spark', 28, 'radial', 175, 365, 70, 0.92, 6, 14, 560, 7.5, ['#10B981', '#F5B800', '#34D399', '#FEF08A', '#FFFFFF']], 'lorc/checked-shield', 1.4),
  trap_sprung: makeFoeProfile({ primaryColor: '#DC2626', secondaryColor: '#7F1D1D', destruction: 'shatter-blast', signature: 'blast-crater', icon: 'lorc/time-bomb', intensity: 1.4, particles: { primary: 'shard', secondary: 'ember', count: 28, speedMin: 165, speedMax: 355, gravity: 185, ttlMs: 580, palette: ['#DC2626', '#991B1B', '#FCA5A5', '#1C1917'] } }),
  foe_defeated: vfx(['#F5B800', '#EF4444', '#FFFFFF', '#1F1208'], ['pinata-confetti', 'pinata-burst', 'ribbon'],
    ['confetti', 'ribbon-curl', 38, 'firework-crown', 190, 445, 185, 0.95, 6.5, 15.5, 780, 9.5, ['#F5B800', '#EF4444', '#EC4899', '#06B6D4', '#22C55E', '#FFFDF5']], 'delapouite/party-popper', 1.5,
    { rainbow: true, tertiary: 'crown-chip', path: 'leaf-flutter', flipMode: 'tumble-y', flutterAmp: 74, flutterFreq: 13, restitution: 0.88, secondaryPop: true }),
  wave: vfx(['#F59E0B', '#38BDF8', '#FFFBEB', '#1C1917'], ['sonic-bass', 'garlic-nova', 'pulse'],
    ['star4', 'spark', 22, 'ring', 140, 300, 0, 0.93, 5, 12, 600, 5, ['#F59E0B', '#FDE047', '#38BDF8', '#FFFFFF']], 'lorc/trophy', 1.15),
  time_up: makeFoeProfile({ primaryColor: '#1D4ED8', secondaryColor: '#1E1B4B', destruction: 'chrono-rewind', signature: 'clock-warp', icon: 'lorc/stopwatch', particles: { primary: 'gear', secondary: 'sand', count: 18, pattern: 'swirl', ttlMs: 560, spinSpeed: -7, palette: ['#1D4ED8', '#64748B', '#1E1B4B'] } }),
  moves_out: makeFoeProfile({ primaryColor: '#475569', secondaryColor: '#1E293B', icon: 'lorc/cross-mark', particles: { secondary: 'card-suit' } }),
  combo: vfx(['#F97316', '#FACC15', '#FFFBEB', '#241409'], ['pinball-ricochet', 'ricochet-bolt', 'lightning'],
    ['spark', 'star4', 18, 'slash', 180, 365, 20, 0.9, 5, 11, 460, 7, ['#F97316', '#FACC15', '#EF4444', '#FFFFFF']], 'lorc/lightning-branches', 1.15, { slashAngleDeg: -16 }),
  hot_streak: vfx(['#EF4444', '#F97316', '#FEF08A', '#260E09'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['ember', 'star4', 26, 'fountain', 140, 330, -160, 0.93, 5, 13, 620, 5, ['#EF4444', '#F97316', '#FEF08A', '#FFFFFF']], 'lorc/fireball', 1.3),
  hot_streak_hit: vfx(['#EF4444', '#F97316', '#FEF08A', '#260E09'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['ember', 'star4', 30, 'fountain', 140, 330, -160, 0.93, 5, 13, 660, 5, ['#EF4444', '#F97316', '#FEF08A', '#FFFFFF']], 'lorc/fireball', 1.4),
  grudge: vfx(['#9A3412', '#F59E0B', '#FEF3C7', '#1F0F08'], ['sonic-bass', 'blast-crater', 'pulse'],
    ['shard', 'ember', 24, 'radial', 165, 350, 220, 0.91, 6, 14, 580, 6, ['#9A3412', '#F59E0B', '#DC2626', '#292524']], 'lorc/fist', 1.25),
  grudge_release: vfx(['#9A3412', '#F59E0B', '#FEF3C7', '#1F0F08'], ['sonic-bass', 'blast-crater', 'pulse'],
    ['shard', 'ember', 28, 'radial', 165, 350, 220, 0.91, 6, 14, 620, 6, ['#9A3412', '#F59E0B', '#DC2626', '#292524']], 'lorc/fist', 1.35),
  last_stand: vfx(['#EA580C', '#F59E0B', '#FEF3C7', '#1F0F08'], ['sonic-bass', 'blast-crater', 'pulse'],
    ['shard', 'ember', 28, 'radial', 170, 360, 210, 0.91, 6, 14, 620, 6.5, ['#EA580C', '#F59E0B', '#DC2626', '#FEF08A']], 'lorc/fist', 1.35),
  patience: vfx(['#1D4ED8', '#38BDF8', '#EFF6FF', '#0E1930'], ['chrono-rewind', 'clock-warp', 'beam'],
    ['sand', 'snowflake', 20, 'swirl', 110, 255, 40, 0.94, 5, 12, 600, -5, ['#1D4ED8', '#38BDF8', '#93C5FD', '#FFFFFF']], 'lorc/hourglass', 1.15),
  freeze: vfx(['#0284C7', '#A5F3FC', '#FFFFFF', '#0B1E30'], ['frost-shatter', 'frost-nova', 'beam'],
    ['snowflake', 'prism-tri', 26, 'ring', 135, 300, 80, 0.94, 6, 14, 660, 4.5, ['#0284C7', '#38BDF8', '#A5F3FC', '#FFFFFF']], 'lorc/snowflake-1', 1.25),
  redeal: vfx(['#F59E0B', '#FB7185', '#FFFBEB', '#261708'], ['pinata-confetti', 'pinata-burst', 'ribbon'],
    ['star4', 'confetti', 26, 'swirl', 155, 345, 90, 0.93, 5, 12, 640, 8.5, ['#F59E0B', '#FB7185', '#38BDF8', '#22C55E', '#FFFDF5']], 'delapouite/jumping-dog', 1.25),
  scoop: vfx(['#14B8A6', '#F472B6', '#F0FDFA', '#0D2624'], ['echo-ripple', 'garlic-nova', 'ribbon'],
    ['bubble', 'petal', 24, 'ring', 135, 300, -55, 0.93, 5, 13, 620, 4.5, ['#14B8A6', '#F472B6', '#5EEAD4', '#FFFFFF']], 'caro-asercion/axolotl', 1.25),
  tidal_counter: vfx(['#0891B2', '#FACC15', '#ECFEFF', '#0A222B'], ['slice-diagonal', 'orbit-cross', 'arc'],
    ['bubble', 'spark', 22, 'slash', 180, 365, 40, 0.92, 5, 13, 560, 6.5, ['#0891B2', '#22D3EE', '#FACC15', '#FFFFFF']], 'lorc/big-wave', 1.25, { slashAngleDeg: -26 }),
  fetch: vfx(['#EAB308', '#F97316', '#FEFCE8', '#241808'], ['coin-mint', 'gold-fountain', 'arc'],
    ['coin', 'star4', 20, 'fountain', 130, 295, 225, 0.94, 5, 12, 640, 8, ['#EAB308', '#FACC15', '#F97316', '#FFFDF5']], 'delapouite/sitting-dog', 1.1),
  surge_warn: vfx(['#DB2777', '#7C3AED', '#FDF2F8', '#240D1B'], ['echo-ripple', 'garlic-nova', 'pulse'],
    ['spark', 'prism-tri', 14, 'ring', 115, 245, 0, 0.92, 4, 10, 440, 5.5, ['#DB2777', '#7C3AED', '#F472B6']], 'lorc/lightning-helix', 0.95),
  surge_start: vfx(['#DB2777', '#7C3AED', '#FFFFFF', '#240C1C'], ['prism-vaporise', 'sky-lightning', 'lightning'],
    ['lightning-seg', 'prism-tri', 26, 'ring', 165, 365, 0, 0.9, 5, 13, 620, 7.5, ['#DB2777', '#7C3AED', '#F472B6', '#22D3EE', '#FFFFFF']], 'lorc/power-lightning', 1.35),
  surge_end: vfx(['#A21CAF', '#64748B', '#FDF4FF', '#1E1024'], ['echo-ripple', 'garlic-nova', 'pulse'],
    ['smoke', 'star4', 14, 'ring', 95, 210, -30, 0.94, 5, 11, 460, 3, ['#A21CAF', '#C084FC', '#94A3B8']], 'lorc/echo-ripples', 0.85),
  dimension_up: vfx(['#4F46E5', '#DB2777', '#FFFFFF', '#161130'], ['prism-vaporise', 'sky-lightning', 'lightning'],
    ['prism-tri', 'star4', 24, 'ring', 155, 340, 0, 0.91, 5, 13, 600, 7, ['#4F46E5', '#7C3AED', '#DB2777', '#22D3EE', '#FFFFFF']], 'lorc/lightning-helix', 1.3),
  surge_hit: vfx(['#EC4899', '#8B5CF6', '#FFFFFF', '#240B1C'], ['prism-vaporise', 'prism-beam', 'lightning'],
    ['lightning-seg', 'star4', 28, 'radial', 185, 390, 0, 0.9, 5, 14, 580, 8.5, ['#EC4899', '#8B5CF6', '#22D3EE', '#FDE047', '#FFFFFF']], 'lorc/power-lightning', 1.4),
  rule: vfx(['#8B5CF6', '#F5B800', '#FAF5FF', '#1B112E'], ['echo-ripple', 'garlic-nova', 'arc'],
    ['star4', 'spark', 18, 'radial', 135, 285, 40, 0.92, 5, 11, 500, 5.5, ['#8B5CF6', '#F5B800', '#38BDF8', '#FFFFFF']], 'delapouite/sparkles', 1.05),
  doubled: vfx(['#6366F1', '#22D3EE', '#F0F9FF', '#131428'], ['echo-ripple', 'sky-lightning', 'lightning'],
    ['lightning-seg', 'star4', 22, 'ring', 175, 365, 0, 0.9, 5, 12, 500, 6.5, ['#6366F1', '#22D3EE', '#C084FC', '#FFFFFF']], 'lorc/tesla-coil', 1.2),
  double_ready: vfx(['#6366F1', '#22D3EE', '#F0F9FF', '#131428'], ['echo-ripple', 'sky-lightning', 'lightning'],
    ['lightning-seg', 'star4', 16, 'ring', 175, 365, 0, 0.9, 5, 12, 460, 6.5, ['#6366F1', '#22D3EE', '#C084FC', '#FFFFFF']], 'lorc/tesla-coil', 1),
  charged: vfx(['#F97316', '#FACC15', '#FFFBEB', '#241308'], ['sonic-bass', 'sacred-halo', 'pulse'],
    ['spark', 'star4', 18, 'ring', 130, 270, -65, 0.93, 5, 12, 520, 5.5, ['#F97316', '#FACC15', '#EF4444', '#FFFFFF']], 'lorc/fireball', 1.15),
  empowered: vfx(['#D97706', '#B91C1C', '#FEF3C7', '#1F1410'], ['sonic-bass', 'garlic-nova', 'pulse'],
    ['note', 'spark', 20, 'ring', 145, 295, -30, 0.91, 6, 13, 560, 2.5, ['#D97706', '#B91C1C', '#FBBF24', '#FFFBEB']], 'delapouite/drum', 1.2),
  simplified: vfx(['#0D9488', '#5EEAD4', '#F0FDFA', '#0D2624'], ['prism-vaporise', 'spotlight-lock', 'beam'],
    ['eye-glint', 'star4', 18, 'ring', 130, 270, 0, 0.92, 5, 12, 520, 3.5, ['#0D9488', '#5EEAD4', '#CCFBF1', '#FFFFFF']], 'lorc/magnifying-glass', 1.05),
  simplify_end: vfx(['#0D9488', '#5EEAD4', '#F0FDFA', '#0D2624'], ['prism-vaporise', 'spotlight-lock', 'beam'],
    ['eye-glint', 'star4', 12, 'ring', 130, 270, 0, 0.92, 5, 12, 420, 3.5, ['#0D9488', '#5EEAD4', '#CCFBF1', '#FFFFFF']], 'lorc/magnifying-glass', 0.85),
  pinata: vfx(['#EC4899', '#FACC15', '#FFFDF5', '#261220'], ['pinata-confetti', 'pinata-burst', 'arc'],
    ['confetti', 'star4', 18, 'fountain', 240, 470, 150, 0.96, 5, 11, 560, 8.5, ['#EC4899', '#FACC15', '#06B6D4', '#22C55E', '#A855F7', '#FF6B35']], 'delapouite/pinata', 1),
  link: vfx(['#6366F1', '#A5B4FC', '#EEF2FF', '#13142B'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['chain-link', 'lightning-seg', 18, 'radial', 140, 295, 120, 0.92, 5, 12, 540, 6, ['#6366F1', '#A5B4FC', '#38BDF8', '#FFFFFF']], 'lorc/chained-heart', 1.1),
  purity: vfx(['#0D9488', '#38BDF8', '#F0FDFA', '#0C2422'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['prism-tri', 'star4', 20, 'ring', 140, 295, -25, 0.93, 5, 12, 560, 5.5, ['#0D9488', '#38BDF8', '#5EEAD4', '#FFFFFF']], 'lorc/crystal-shine', 1.15),
  purity_max: vfx(['#9333EA', '#F5B800', '#FFFFFF', '#1B0E2E'], ['prism-vaporise', 'prism-beam', 'ribbon'],
    ['prism-tri', 'star4', 30, 'ring', 165, 365, -35, 0.92, 6, 14, 680, 7.5, ['#EF4444', '#F59E0B', '#22C55E', '#06B6D4', '#9333EA', '#EC4899']], 'lorc/rainbow-star', 1.4, { rainbow: true }),
  holo_spawn: vfx(['#8B5CF6', '#22D3EE', '#FFFFFF', '#1A102E'], ['mirror-fracture', 'prism-beam', 'ribbon'],
    ['prism-tri', 'star4', 18, 'fountain', 105, 240, -55, 0.94, 5, 11, 560, 5, ['#8B5CF6', '#22D3EE', '#F472B6', '#FDE047', '#FFFFFF']], 'delapouite/sparkles', 1.1, { rainbow: true }),
  marked: vfx(['#DC2626', '#F59E0B', '#FFFBEB', '#240E0C'], ['slice-diagonal', 'spotlight-lock', 'beam'],
    ['eye-glint', 'spark', 16, 'ring', 120, 255, 0, 0.92, 5, 12, 480, 5, ['#DC2626', '#F59E0B', '#FEF08A', '#FFFFFF']], 'lorc/archery-target', 1.05),
  evo_progress: vfx(['#7C3AED', '#C084FC', '#FAF5FF', '#1A0E2E'], ['echo-ripple', 'sacred-halo', 'pulse'],
    ['star4', 'spark', 12, 'ring', 95, 205, -40, 0.93, 4, 9, 420, 4.5, ['#7C3AED', '#C084FC', '#FDE047']], 'delapouite/star-formation', 0.85),
  evo_almost: vfx(['#D97706', '#A855F7', '#FFFBEB', '#24140A'], ['echo-ripple', 'sacred-halo', 'pulse'],
    ['star4', 'feather', 16, 'ring', 115, 245, -55, 0.93, 5, 11, 480, 5.5, ['#D97706', '#FACC15', '#A855F7', '#FFFFFF']], 'delapouite/star-formation', 1),
  evo_charge: vfx(['#8B5CF6', '#FACC15', '#FAF5FF', '#1B102E'], ['prism-vaporise', 'sacred-halo', 'beam'],
    ['star4', 'prism-tri', 18, 'swirl', 120, 265, -50, 0.93, 5, 12, 540, 6, ['#8B5CF6', '#FACC15', '#22D3EE', '#FFFFFF']], 'delapouite/star-formation', 1.15),
  evolution_start: vfx(['#7C3AED', '#F5B800', '#FFFFFF', '#180D2E'], ['prism-vaporise', 'sacred-halo', 'beam'],
    ['feather', 'star8', 34, 'bloom-petals', 170, 385, -65, 0.94, 6.5, 15.5, 740, 6.5, ['#7C3AED', '#F5B800', '#EC4899', '#22D3EE', '#FFFFFF']], 'delapouite/star-formation', 1.4,
    { rainbow: true, tertiary: 'origami-dart', path: 'corkscrew-helix', flipMode: 'flutter-rock', flutterAmp: 58, flutterFreq: 13, restitution: 0.84 }),
  evolution_ascend: vfx(['#F5B800', '#9333EA', '#FFFFFF', '#21120A'], ['prism-vaporise', 'prism-beam', 'ribbon'],
    ['star8', 'feather', 36, 'firework-crown', 180, 410, -85, 0.94, 6.5, 16, 760, 7.8, ['#F5B800', '#FDE047', '#9333EA', '#EC4899', '#FFFFFF']], 'lorc/sun', 1.45,
    { rainbow: true, tertiary: 'crown-chip', path: 'prism-refract', flipMode: 'coin-x', flutterAmp: 46, flutterFreq: 14, restitution: 0.88, secondaryPop: true }),
  evo_counter: vfx(['#DF5A00', '#F5BE38', '#FAF6EA', '#21120A'], ['prism-vaporise', 'prism-beam', 'ribbon'],
    ['star4', 'spark', 18, 'radial', 120, 260, -40, 0.92, 5.5, 11, 460, 6, ['#DF5A00', '#F5BE38', '#FAF6EA']], 'lorc/crystal-shine', 0.95,
    { path: 'pulse-accordion', flipMode: 'spin-flat', restitution: 0.78 }),
  evolution_end: vfx(['#6D28D9', '#64748B', '#F5F3FF', '#171026'], ['echo-ripple', 'abyss-vortex', 'pulse'],
    ['feather', 'smoke', 16, 'rain', 85, 200, 85, 0.95, 5.5, 12, 540, 3, ['#6D28D9', '#A78BFA', '#64748B']], 'lorc/feather', 0.85,
    { path: 'leaf-flutter', flipMode: 'flutter-rock', flutterAmp: 62, flutterFreq: 9, restitution: 0.52 }),
  parry_warn: vfx(['#F5B800', '#EA580C', '#FFFBEB', '#241706'], ['mirror-fracture', 'spotlight-lock', 'pulse'],
    ['lens-ring', 'star4', 16, 'clock-spokes', 120, 250, 0, 0.92, 5.5, 12, 460, 5, ['#F5B800', '#FDE047', '#EA580C']], 'lorc/shield-reflect', 1,
    { path: 'pulse-accordion', flipMode: 'spin-flat', restitution: 0.76 }),
  parry: vfx(['#16AA98', '#F5B800', '#FFFFFF', '#0C2420'], ['shatter-blast', 'orbit-cross', 'beam'],
    ['shield-chip', 'star4', 36, 'orbital-release', 210, 460, 45, 0.91, 6.5, 15, 640, 8, ['#16AA98', '#F5B800', '#5EEAD4', '#FFFFFF']], 'lorc/shield-reflect', 1.4,
    { tertiary: 'crescent', path: 'boomerang-arc', flipMode: 'coin-x', flutterAmp: 34, flutterFreq: 13, restitution: 0.90 }),
  perfect_parry: vfx(['#F5B800', '#FFFDF0', '#FFFFFF', '#241604'], ['shatter-blast', 'orbit-cross', 'beam'],
    ['star8', 'crescent', 40, 'prism-split', 240, 540, 20, 0.90, 7, 16, 740, 9.5, ['#F5B800', '#FDE047', '#FFFDF0', '#38BDF8', '#FFFFFF']], 'lorc/shield-reflect', 1.55,
    { tertiary: 'crown-chip', path: 'prism-refract', flipMode: 'coin-x', flutterAmp: 40, flutterFreq: 15, restitution: 0.94, secondaryPop: true }),
  foe_strike: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#181014', destruction: 'slice-diagonal', signature: 'katana-slash', tether: 'lightning', icon: 'lorc/claw-slashes', intensity: 1.25, slashAngleDeg: 38, particles: { primary: 'crescent', secondary: 'shard', count: 24, pattern: 'cross-slash', path: 'whip-snap', flipMode: 'bank-align', speedMin: 185, speedMax: 370, gravity: 120, ttlMs: 560, palette: ['#B91C1C', '#7F1D1D', '#181014', '#FCA5A5'] } }),
  parry_skipped: makeFoeProfile({ secondaryColor: '#291520', icon: 'lorc/cross-mark', intensity: 0.9, particles: { count: 14, ttlMs: 440 } }),
  board_wipe: vfx(['#EF4444', '#F5B800', '#FFFFFF', '#1F0C08'], ['shatter-blast', 'blast-crater', 'lightning'],
    ['shard', 'spark-fuse', 36, 'firework-crown', 205, 445, 160, 0.92, 6.5, 16, 720, 8.8, ['#EF4444', '#F5B800', '#FF7A1A', '#1F1410', '#FFFFFF']], 'skoll/nuclear-bomb', 1.45,
    { tertiary: 'flame-tongue', path: 'firework-split', flipMode: 'tumble-y', flutterAmp: 28, flutterFreq: 12, restitution: 0.78, secondaryPop: true }),
  wipe_cancelled: vfx(['#16AA98', '#38BDF8', '#F0FDFA', '#0C2422'], ['mirror-fracture', 'sacred-halo', 'pulse'],
    ['rune', 'star4', 20, 'ring', 130, 275, 0, 0.93, 5, 12, 560, 4.5, ['#16AA98', '#38BDF8', '#A7F3D0', '#FFFFFF']], 'lorc/checked-shield', 1.2),
  shrink: vfx(['#0D9488', '#6366F1', '#F0FDFA', '#0E1F24'], ['magnet-collapse', 'magnet-field', 'pulse'],
    ['spark', 'prism-tri', 18, 'swirl', 115, 245, 0, 0.92, 5, 11, 520, 6.5, ['#0D9488', '#6366F1', '#5EEAD4', '#FFFFFF']], 'lorc/field', 1.1),
  slot_empower: vfx(['#D97706', '#FDE047', '#FFFBEB', '#241706'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['rune', 'star4', 18, 'fountain', 105, 245, -95, 0.94, 5, 12, 580, 4.5, ['#D97706', '#FDE047', '#FB923C', '#FFFFFF']], 'delapouite/upgrade', 1.15),
  slot_drain: vfx(['#F5B800', '#7C3AED', '#FEFCE8', '#211408'], ['coin-mint', 'gold-fountain', 'ribbon'],
    ['coin', 'rune', 22, 'swirl', 130, 295, 95, 0.93, 5, 12, 600, 7.5, ['#F5B800', '#7C3AED', '#FDE047', '#FFFFFF']], 'lorc/crown-coin', 1.2),
  sticky_applied: vfx(['#D97706', '#334155', '#FEF3C7', '#1E140A'], ['botanical-bloom', 'vine-lash', 'pulse'],
    ['tar-blob', 'bubble', 16, 'radial', 95, 220, 240, 0.9, 5, 12, 520, 2.5, ['#D97706', '#334155', '#FDE68A']], 'delapouite/sticky-boot', 1),
  sticky_stripped: vfx(['#FF7A1A', '#FACC15', '#FFFBEB', '#241208'], ['shatter-blast', 'blast-crater', 'arc'],
    ['shard', 'tar-blob', 20, 'radial', 155, 325, 200, 0.92, 5, 13, 540, 7, ['#FF7A1A', '#FACC15', '#334155', '#FFFDF5']], 'lorc/bright-explosion', 1.2),
  links_snapped: vfx(['#7B68EE', '#F59E0B', '#EEF2FF', '#16122E'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['chain-link', 'lightning-seg', 24, 'radial', 170, 360, 145, 0.91, 5, 13, 560, 8, ['#7B68EE', '#F59E0B', '#38BDF8', '#FFFFFF']], 'lorc/linked-rings', 1.25),
  holo_drained: vfx(['#7C3AED', '#06B6D4', '#F5F3FF', '#170E2E'], ['prism-vaporise', 'abyss-vortex', 'ribbon'],
    ['prism-tri', 'spark', 20, 'swirl', 130, 280, -35, 0.93, 5, 12, 560, 6.5, ['#7C3AED', '#06B6D4', '#EC4899', '#FFFFFF']], 'delapouite/prism', 1.15),
  coins_spent: vfx(['#CA8A04', '#92400E', '#FEF9C3', '#241806'], ['coin-mint', 'gold-fountain', 'arc'],
    ['coin', 'spark', 14, 'rain', 95, 215, 240, 0.94, 5, 10, 480, 7.5, ['#CA8A04', '#FACC15', '#92400E']], 'lorc/crown-coin', 0.95),
  shading_on: vfx(['#DB2777', '#8B5CF6', '#FDF2F8', '#240C1B'], ['prism-vaporise', 'sky-lightning', 'lightning'],
    ['prism-tri', 'lightning-seg', 24, 'ring', 155, 340, 0, 0.91, 5, 13, 580, 7, ['#DB2777', '#8B5CF6', '#22D3EE', '#FFFFFF']], 'lorc/power-lightning', 1.25),
  shading_quenched: vfx(['#0D9488', '#5EEAD4', '#F0FDFA', '#0C2422'], ['frost-shatter', 'frost-nova', 'beam'],
    ['bubble', 'star4', 20, 'ring', 130, 280, -35, 0.93, 5, 12, 540, 4.5, ['#0D9488', '#5EEAD4', '#38BDF8', '#FFFFFF']], 'lorc/big-wave', 1.15),
  evo_ended_early: vfx(['#9333EA', '#F5B800', '#FFFFFF', '#1B0E2E'], ['shatter-blast', 'orbit-cross', 'beam'],
    ['star4', 'feather', 26, 'radial', 165, 355, 25, 0.92, 6, 13, 620, 7.5, ['#9333EA', '#F5B800', '#EC4899', '#FFFFFF']], 'lorc/flat-star', 1.3),
  shield_gained: vfx(['#16AA98', '#38BDF8', '#F0FDFA', '#0C2422'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['rune', 'star4', 20, 'ring', 125, 265, -40, 0.93, 5, 12, 560, 4, ['#16AA98', '#38BDF8', '#A7F3D0', '#FFFFFF']], 'lorc/checked-shield', 1.15),
  shield_blocked: vfx(['#16AA98', '#FACC15', '#FFFFFF', '#0C2422'], ['mirror-fracture', 'orbit-cross', 'beam'],
    ['shard', 'spark', 22, 'ring', 155, 330, 75, 0.92, 5, 13, 540, 6.5, ['#16AA98', '#FACC15', '#5EEAD4', '#FFFFFF']], 'lorc/shield-reflect', 1.25),
  cairn_petrify: vfx(['#64748B', '#4ADE80', '#F8FAFC', '#171C21'], ['shatter-blast', 'blast-crater', 'pulse'],
    ['shard', 'rune', 16, 'radial', 150, 340, 270, 0.92, 6, 14, 500, 5.5, ['#64748B', '#94A3B8', '#4ADE80', '#D97706']], 'delapouite/stone-pile', 1),
  cairn_chisel: vfx(['#7DAE8A', '#4ADE80', '#F8FAFC', '#171C21'], ['shatter-blast', 'blast-crater', 'pulse'],
    ['shard', 'rune', 20, 'radial', 150, 340, 270, 0.92, 6, 14, 560, 5.5, ['#64748B', '#94A3B8', '#4ADE80', '#D97706']], 'delapouite/stone-pile', 1.15),
  cairn_shatter: vfx(['#DB2777', '#F59E0B', '#F8FAFC', '#171C21'], ['shatter-blast', 'blast-crater', 'pulse'],
    ['shard', 'rune', 32, 'radial', 150, 340, 270, 0.92, 6, 14, 660, 5.5, ['#64748B', '#94A3B8', '#4ADE80', '#D97706']], 'lorc/cracked-ball-dunk', 1.4),
  cairn_crumble: makeFoeProfile({ primaryColor: '#64748B', icon: 'delapouite/stone-pile', particles: { primary: 'shard', secondary: 'smoke', gravity: 240, ttlMs: 500 } }),
  ember_kindle: vfx(['#EA580C', '#FDE047', '#FFFFFF', '#261006'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['ember', 'spark', 18, 'fountain', 130, 320, -185, 0.93, 5, 13, 540, 4.5, ['#EA580C', '#FDE047', '#EF4444', '#FFFFFF']], 'lorc/fire-ring', 1.05),
  ember_devour: vfx(['#EA580C', '#FDE047', '#FFFFFF', '#261006'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['ember', 'spark', 28, 'fountain', 130, 320, -185, 0.93, 5, 13, 660, 4.5, ['#EA580C', '#FDE047', '#EF4444', '#FFFFFF']], 'lorc/fire-ring', 1.35),
  ember_ash: makeFoeProfile({ primaryColor: '#57534E', secondaryColor: '#9F1239', icon: 'lorc/campfire', particles: { secondary: 'ember', count: 14, ttlMs: 480 } }),
  ladder_climb: vfx(['#9333EA', '#06B6D4', '#FFFFFF', '#190E29'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['prism-tri', 'star4', 24, 'ring', 145, 315, -35, 0.93, 5, 12, 600, 6, ['#EF4444', '#F59E0B', '#22C55E', '#06B6D4', '#9333EA', '#EC4899']], 'lorc/rainbow-star', 1.25, { rainbow: true }),
  ladder_repeat: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#581C87', icon: 'lorc/cross-mark', particles: { primary: 'prism-tri', secondary: 'smoke', count: 14, ttlMs: 460 } }),
  contraband: vfx(['#16A34A', '#F5B800', '#F0FDF4', '#0E2416'], ['coin-mint', 'gold-fountain', 'arc'],
    ['card-suit', 'coin', 22, 'fountain', 130, 295, 190, 0.94, 6, 12, 640, 7.5, ['#16A34A', '#F5B800', '#4ADE80', '#FEF9C3']], 'delapouite/post-stamp', 1.2),
  stamp_ready: vfx(['#16A34A', '#F5B800', '#F0FDF4', '#0E2416'], ['coin-mint', 'gold-fountain', 'arc'],
    ['card-suit', 'coin', 16, 'fountain', 130, 295, 190, 0.94, 6, 12, 520, 7.5, ['#16A34A', '#F5B800', '#4ADE80', '#FEF9C3']], 'delapouite/post-stamp', 1.05),
  felony_bust: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#1E1B4B', destruction: 'chain-yank', signature: 'chain-harpoon', intensity: 1.25, particles: { primary: 'chain-link', count: 20, ttlMs: 560 } }),
  shell_veil: vfx(['#6A3256', '#EC4899', '#FAF5FF', '#1B0E2E'], ['mirror-fracture', 'orbit-cross', 'ribbon'],
    ['smoke', 'card-suit', 14, 'swirl', 135, 295, 35, 0.93, 6, 13, 480, 7, ['#7C3AED', '#EC4899', '#FACC15', '#FFFFFF']], 'lorc/drama-masks', 0.95),
  shell_match: vfx(['#7C3AED', '#EC4899', '#FAF5FF', '#1B0E2E'], ['mirror-fracture', 'orbit-cross', 'ribbon'],
    ['card-suit', 'eye-glint', 22, 'swirl', 135, 295, 35, 0.93, 6, 13, 600, 7, ['#7C3AED', '#EC4899', '#FACC15', '#FFFFFF']], 'lorc/drama-masks', 1.25),
  shell_peek: vfx(['#0D9488', '#EC4899', '#FAF5FF', '#1B0E2E'], ['mirror-fracture', 'spotlight-lock', 'ribbon'],
    ['eye-glint', 'star4', 16, 'swirl', 135, 295, 35, 0.93, 6, 13, 480, 7, ['#7C3AED', '#EC4899', '#FACC15', '#FFFFFF']], 'lorc/drama-masks', 1),
  shell_snap: makeFoeProfile({ secondaryColor: '#4C1D95', icon: 'lorc/drama-masks', particles: { primary: 'card-suit', secondary: 'smoke', ttlMs: 500 } }),
  storm_start: vfx(['#2563EB', '#22D3EE', '#FFFFFF', '#0D1530'], ['pinball-ricochet', 'sky-lightning', 'lightning'],
    ['lightning-seg', 'spark', 26, 'radial', 195, 410, 0, 0.89, 5, 14, 540, 9, ['#2563EB', '#22D3EE', '#FACC15', '#FFFFFF']], 'lorc/power-lightning', 1.35),
  storm_escalate: vfx(['#EC4899', '#22D3EE', '#FFFFFF', '#0D1530'], ['pinball-ricochet', 'sky-lightning', 'lightning'],
    ['lightning-seg', 'spark', 32, 'radial', 195, 410, 0, 0.89, 5, 14, 640, 9, ['#2563EB', '#22D3EE', '#FACC15', '#FFFFFF']], 'lorc/power-lightning', 1.45, { rainbow: true }),
  storm_satisfied: vfx(['#16AA98', '#22D3EE', '#FFFFFF', '#0D1530'], ['pinball-ricochet', 'sacred-halo', 'lightning'],
    ['star4', 'lightning-seg', 18, 'radial', 195, 410, 0, 0.89, 5, 14, 520, 9, ['#2563EB', '#22D3EE', '#FACC15', '#FFFFFF']], 'lorc/power-lightning', 1.1),
  storm_end: vfx(['#0D9488', '#22D3EE', '#FFFFFF', '#0D1530'], ['pinball-ricochet', 'sky-lightning', 'lightning'],
    ['lightning-seg', 'spark', 14, 'radial', 195, 410, 0, 0.89, 5, 14, 460, 9, ['#2563EB', '#22D3EE', '#FACC15', '#FFFFFF']], 'lorc/power-lightning', 0.9),
  storm_backlash: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#1D4ED8', signature: 'sky-lightning', tether: 'lightning', icon: 'lorc/power-lightning', intensity: 1.25, particles: { primary: 'lightning-seg', secondary: 'smoke', count: 20, ttlMs: 540 } }),
  viper_strike: vfx(['#15803D', '#F59E0B', '#ECFDF5', '#0D2114'], ['slice-diagonal', 'katana-slash', 'ribbon'],
    ['thorn', 'spark', 22, 'slash', 205, 405, 75, 0.91, 5, 13, 520, 7.5, ['#15803D', '#4ADE80', '#F59E0B', '#FEF08A']], 'lorc/snake', 1.3, { slashAngleDeg: -40 }),
  viper_overextend: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#14532D', icon: 'lorc/snake', intensity: 1.15, particles: { primary: 'thorn', secondary: 'smoke', count: 18 } }),
  beat_hit: vfx(['#059669', '#38BDF8', '#ECFDF5', '#0C241E'], ['sonic-bass', 'clock-warp', 'pulse'],
    ['note', 'gear', 20, 'ring', 130, 280, -35, 0.93, 6, 13, 580, 4, ['#059669', '#38BDF8', '#FACC15', '#FFFFFF']], 'delapouite/metronome', 1.2),
  beat_miss: makeFoeProfile({ primaryColor: '#B91C1C', secondaryColor: '#27272A', icon: 'delapouite/metronome', particles: { primary: 'note', secondary: 'smoke', count: 14, ttlMs: 460 } }),
  monkey_crown: vfx(['#D97706', '#FACC15', '#FFFDF0', '#261706'], ['pinata-confetti', 'gold-fountain', 'ribbon'],
    ['star4', 'confetti', 26, 'fountain', 145, 335, 170, 0.94, 6, 13, 640, 8.5, ['#D97706', '#FACC15', '#F97316', '#FEF08A', '#FFFDF5']], 'lorc/crown', 1.3),
};

const OVERRIDE_EVENT_TYPES: ReadonlySet<RunEventType> = new Set<RunEventType>([
  // Global climaxes
  'foe_defeated',
  'parry',
  'perfect_parry',
  'board_wipe',
  'surge_start',
  'surge_hit',
  'wave',
  // Foe attacks & negative penalties
  'dud',
  'face_down',
  'bomb',
  'triple',
  'attr_shift',
  'card_removed',
  'shuffle',
  'time_stolen',
  'inactivity',
  'trap_placed',
  'trap_sprung',
  'foe_strike',
  'hurt',
  'parry_skipped',
  'felony_bust',
  'storm_backlash',
  'viper_overextend',
  'cairn_crumble',
  'ember_ash',
  'shell_snap',
  'beat_miss',
  'ladder_repeat',
]);

const evoProfileCache = new Map<string, WeaponVfxProfile>();

const parseEventSource = (
  source: string | undefined
): { weaponId: string | null; passiveId: string | null; evoId: string | null } => {
  if (!source) return { weaponId: null, passiveId: null, evoId: null };
  const base = source.split('#')[0];
  if (base.startsWith('evo:')) {
    return { weaponId: null, passiveId: null, evoId: base.slice(4) };
  }
  if (base.startsWith('weapon:')) {
    return { weaponId: base.slice(7), passiveId: null, evoId: null };
  }
  if (base.startsWith('passive:')) {
    return { weaponId: null, passiveId: base.slice(8), evoId: null };
  }
  if (base.startsWith('scaling_passive:')) {
    return { weaponId: null, passiveId: base.slice(16), evoId: null };
  }
  const held = /^w\d+:([a-z0-9-]+)$/.exec(base);
  if (held) {
    return { weaponId: held[1], passiveId: null, evoId: null };
  }
  return { weaponId: null, passiveId: null, evoId: null };
};

const resolveEvolutionProfile = (
  evoId: string,
  kind: 'start' | 'ascend' | 'proc'
): WeaponVfxProfile => {
  const cacheKey = `${kind}:${evoId}`;
  const cached = evoProfileCache.get(cacheKey);
  if (cached) return cached;

  const evo = getWeaponEvolution(evoId);
  const parentWeaponId = evo?.weaponId ?? (evoId.includes(':') ? evoId.split(':')[0] : null);
  const parentProfile = parentWeaponId ? WEAPON_DOPAMINE_PROFILES[parentWeaponId] : undefined;

  let resolved: WeaponVfxProfile;
  if (kind === 'start' || kind === 'ascend') {
    const base = kind === 'ascend' ? EVENT_DOPAMINE_PROFILES.evolution_ascend : EVENT_DOPAMINE_PROFILES.evolution_start;
    resolved = evo
      ? {
          ...base,
          primaryColor: evo.accent || base.primaryColor,
          secondaryColor: parentProfile?.primaryColor ?? base.secondaryColor,
          icon: evo.icon,
          particles: {
            ...base.particles,
            palette: [evo.accent, parentProfile?.primaryColor ?? base.secondaryColor, '#FDE047', '#FFFFFF'],
          },
        }
      : base;
  } else if (parentProfile) {
    const accent = evo?.accent ?? parentProfile.secondaryColor;
    resolved = {
      ...parentProfile,
      secondaryColor: accent,
      icon: evo?.icon ?? parentProfile.icon,
      intensity: Math.min(1.45, (parentProfile.intensity ?? 1.1) + 0.15),
      particles: {
        ...parentProfile.particles,
        count: Math.min(36, parentProfile.particles.count + 4),
        ttlMs: Math.min(780, parentProfile.particles.ttlMs + 40),
        secondaryPop: parentProfile.particles.secondaryPop ?? true,
        palette: parentProfile.particles.palette
          ? [accent, ...parentProfile.particles.palette]
          : [accent, parentProfile.primaryColor, parentProfile.coreColor],
      },
    };
  } else {
    resolved = EVENT_DOPAMINE_PROFILES.evolution_start;
  }

  evoProfileCache.set(cacheKey, resolved);
  return resolved;
};

/**
 * Resolve the exact Dopamine Max visual profile for any combat beat.
 * Priority:
 * 1. Evolution ignition/ascension showcase (accented by the specific evolution).
 * 2. Iconic global climaxes & dark villainous foe attacks (friend-vs-foe clarity).
 * 3. Active evolution combat proc (parent weapon identity elevated by evo accent/icon).
 * 4. Specific Armory weapon profile (all 60 weapons individually choreographed).
 * 5. Fighter passive profile.
 * 6. Canonical RunEventType profile fallback.
 */
export const resolveBeatDopamineProfile = (beat: DopamineBeatProfileInput): WeaponVfxProfile => {
  const { event } = beat;
  const parsed = parseEventSource(event.source);
  const evoId = beat.sourceEvoId ?? parsed.evoId;
  const weaponId = beat.sourceWeaponId ?? parsed.weaponId;
  const passiveId = beat.sourcePassiveId ?? parsed.passiveId;

  if (event.type === 'evolution_start' || event.type === 'evolution_ascend') {
    if (evoId) {
      return resolveEvolutionProfile(evoId, event.type === 'evolution_ascend' ? 'ascend' : 'start');
    }
    return EVENT_DOPAMINE_PROFILES[event.type];
  }

  if (OVERRIDE_EVENT_TYPES.has(event.type)) {
    return EVENT_DOPAMINE_PROFILES[event.type];
  }

  if (evoId) {
    return resolveEvolutionProfile(evoId, 'proc');
  }

  if (weaponId && weaponId in WEAPON_DOPAMINE_PROFILES) {
    return WEAPON_DOPAMINE_PROFILES[weaponId];
  }

  if (passiveId && passiveId in PASSIVE_DOPAMINE_PROFILES) {
    return PASSIVE_DOPAMINE_PROFILES[passiveId];
  }

  if (event.type === 'hit' && event.text === 'Burn') {
    return EVENT_DOPAMINE_PROFILES.fire;
  }

  return EVENT_DOPAMINE_PROFILES[event.type] ?? DEFAULT_WEAPON_DOPAMINE_PROFILE;
};
