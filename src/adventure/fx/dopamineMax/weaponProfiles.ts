/**
 * Handcrafted Zero-Repetition Visual Identity & Combat Choreography Profiles
 * for all 56 Armory weapons (+ Free-Play `sympathetic-flames` = 57 total).
 *
 * Guarantees across all 57 weapons:
 * - Zero duplicate `(pattern, path)` pairs (57/57 unique launch + flight motion)
 * - Zero duplicate `(primary, secondary)` paper-cutout shape pairs
 * - Zero duplicate `(pattern, primary)` pairs
 * - Full Armory coverage of all 48 weapon shapes as `primary`, all 24 burst
 *   patterns, all 16 aerodynamic paper flight paths, all 6 3D paper-flip modes,
 *   all 16 destruction styles, all 18 board signatures, and all 6 tethers.
 * - Every particle TTL is strictly bounded (`<= 800 ms`) for calm-at-rest discipline.
 */
import { armoryBaseWeapon } from '../../data/armory';
import { vfx, type IconName, type WeaponVfxProfile } from './types';

const iconOf = (weaponId: string, fallback: IconName): IconName => armoryBaseWeapon(weaponId)?.icon ?? fallback;

export const DEFAULT_WEAPON_DOPAMINE_PROFILE: WeaponVfxProfile = vfx(
  ['#F0483E', '#F5B800', '#FFFDF5', '#161412'],
  ['shatter-blast', 'garlic-nova', 'arc'],
  ['spark', 'star4', 20, 'radial', 150, 320, 110, 0.92, 6, 13, 560, 5.5, ['#F0483E', '#F5B800', '#FFFDF5']],
  'lorc/crossed-swords',
  1,
  { path: 'ballistic-tumble', flipMode: 'tumble-y', flutterAmp: 20, flutterFreq: 10, restitution: 0.76 },
);

export const WEAPON_DOPAMINE_PROFILES: Readonly<Record<string, WeaponVfxProfile>> = {
  // ═══ DAMAGE (9 weapons) ═══════════════════════════════════════════════════
  'blast-powder': vfx(
    ['#FF5A1F', '#D91C24', '#FFF5B8', '#1E1410'], ['shatter-blast', 'blast-crater', 'arc'],
    ['shard', 'smoke', 28, 'radial', 180, 410, 240, 0.92, 6, 15, 620, 8, ['#FF5A1F', '#FF9900', '#D91C24', '#3D3530']],
    iconOf('blast-powder', 'lorc/bright-explosion'), 1.25,
    { tertiary: 'spark-fuse', path: 'ballistic-tumble', flipMode: 'tumble-y', flutterAmp: 18, flutterFreq: 8, restitution: 0.62 },
  ),
  'prismatic-ray': vfx(
    ['#00C8FF', '#F028A8', '#FFFFFF', '#121826'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['prism-tri', 'spark', 28, 'prism-split', 225, 455, 0, 0.91, 6, 14, 580, 6.5, ['#00C8FF', '#F028A8', '#FFE600', '#22C55E', '#FFFFFF']],
    iconOf('prismatic-ray', 'lorc/laser-warning'), 1.25,
    { slashAngleDeg: 0, rainbow: true, tertiary: 'origami-dart', path: 'corkscrew-helix', flipMode: 'bank-align', flutterAmp: 46, flutterFreq: 16, restitution: 0.85, waveStaggerMs: 24 },
  ),
  'chaos-shard': vfx(
    ['#FACC15', '#06B6D4', '#FFFDF0', '#161412'], ['pinball-ricochet', 'ricochet-bolt', 'lightning'],
    ['lightning-seg', 'spark', 26, 'ricochet-stream', 260, 495, 45, 0.94, 6, 15, 560, 9.5, ['#FACC15', '#06B6D4', '#FF4D8D', '#FFFDF0']],
    iconOf('chaos-shard', 'lorc/chained-arrow-heads'), 1.2,
    { slashAngleDeg: -32, tertiary: 'bolt-chevron', path: 'zigzag-jolt', flipMode: 'spin-flat', flutterAmp: 24, flutterFreq: 20, restitution: 0.96, waveStaggerMs: 36 },
  ),
  'flint-spark': vfx(
    ['#FF6B1A', '#D92B1C', '#FFF6B0', '#23120D'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['ember', 'flame-tongue', 30, 'fountain', 145, 340, -255, 0.94, 6, 15, 560, 4.4, ['#FF5500', '#D92B1C', '#FF9E1B', '#FFE066', '#FFF8D6']],
    iconOf('flint-spark', 'lorc/campfire'), 1.32,
    { tertiary: 'spark-fuse', path: 'buoyant-drift', flipMode: 'flutter-rock', flutterAmp: 62, flutterFreq: 12, restitution: 0.52, waveStaggerMs: 24 },
  ),
  'rainbow-charm': vfx(
    ['#A855F7', '#EC4899', '#FFFFFF', '#1B1426'], ['prism-vaporise', 'prism-beam', 'ribbon'],
    ['star4', 'star8', 28, 'ring', 165, 330, -30, 0.93, 6, 14.5, 660, 5.2, ['#EF4444', '#F59E0B', '#10B981', '#06B6D4', '#A855F7', '#EC4899']],
    iconOf('rainbow-charm', 'lorc/rainbow-star'), 1.25,
    { rainbow: true, tertiary: 'prism-tri', path: 'prism-refract', flipMode: 'coin-x', flutterAmp: 34, flutterFreq: 12, restitution: 0.82, waveStaggerMs: 18, pathParam: 0.58 },
  ),
  'war-drum': vfx(
    ['#D97706', '#B91C1C', '#FEF3C7', '#1F1410'], ['sonic-bass', 'garlic-nova', 'pulse'],
    ['wave-arc', 'note', 24, 'ring', 160, 325, -25, 0.91, 7, 15.5, 620, 2.8, ['#D97706', '#B91C1C', '#FBBF24', '#FFFBEB']],
    iconOf('war-drum', 'delapouite/drum'), 1.25,
    { tertiary: 'spark', path: 'pulse-accordion', flipMode: 'breathe-pop', flutterAmp: 22, flutterFreq: 17, restitution: 0.78, waveStaggerMs: 50 },
  ),
  'rally-horn': vfx(
    ['#E11D48', '#F59E0B', '#FFFBEB', '#211116'], ['sonic-bass', 'garlic-nova', 'beam'],
    ['tag-pennant', 'note', 24, 'fan-cone', 190, 395, -15, 0.92, 6.5, 14.5, 600, 4.2, ['#E11D48', '#F59E0B', '#FDE047', '#FFFDF5']],
    iconOf('rally-horn', 'lorc/hunting-horn'), 1.2,
    { slashAngleDeg: -22, tertiary: 'spark', path: 'whip-snap', flipMode: 'bank-align', flutterAmp: 38, flutterFreq: 14, restitution: 0.74, waveStaggerMs: 42 },
  ),
  pinata: vfx(
    ['#EC4899', '#FACC15', '#FFFDF5', '#261220'], ['pinata-confetti', 'pinata-burst', 'arc'],
    ['confetti', 'star4', 32, 'fountain', 245, 480, 165, 0.96, 6, 13.5, 700, 9, ['#EC4899', '#FACC15', '#06B6D4', '#22C55E', '#A855F7', '#FF6B35']],
    iconOf('pinata', 'delapouite/pinata'), 1.3,
    { tertiary: 'ribbon-curl', path: 'leaf-flutter', flipMode: 'tumble-y', flutterAmp: 74, flutterFreq: 13, restitution: 0.84, waveStaggerMs: 20 },
  ),
  'amplifier-coil': vfx(
    ['#6366F1', '#22D3EE', '#F0F9FF', '#131428'], ['echo-ripple', 'sky-lightning', 'lightning'],
    ['bolt-chevron', 'lightning-seg', 26, 'lightning-fork', 210, 425, 0, 0.91, 6, 14.5, 560, 7, ['#6366F1', '#22D3EE', '#C084FC', '#FFFFFF']],
    iconOf('amplifier-coil', 'lorc/tesla-coil'), 1.25,
    { slashAngleDeg: -50, tertiary: 'star4', path: 'zigzag-jolt', flipMode: 'spin-flat', flutterAmp: 20, flutterFreq: 20, restitution: 0.90, waveStaggerMs: 28 },
  ),

  // ═══ TRICKS (10 weapons) ══════════════════════════════════════════════════
  'glass-sword': vfx(
    ['#38BDF8', '#E2E8F0', '#FFFFFF', '#0F172A'], ['slice-diagonal', 'katana-slash', 'beam'],
    ['shard', 'eye-glint', 26, 'slash', 250, 475, 110, 0.94, 6.5, 15.5, 580, 8.5, ['#38BDF8', '#E2E8F0', '#0284C7', '#FFFFFF']],
    iconOf('glass-sword', 'lorc/shard-sword'), 1.3,
    { slashAngleDeg: -36, tertiary: 'crescent', path: 'paper-glide', flipMode: 'bank-align', flutterAmp: 26, flutterFreq: 11, restitution: 0.72, waveStaggerMs: 16 },
  ),
  magnet: vfx(
    ['#EF4444', '#2563EB', '#FFFDF5', '#18141E'], ['magnet-collapse', 'magnet-field', 'arc'],
    ['spark', 'bolt-chevron', 24, 'implode-burst', 155, 315, 0, 0.92, 5.5, 13, 600, 7.5, ['#EF4444', '#2563EB', '#94A3B8', '#FFFFFF']],
    iconOf('magnet', 'lorc/magnet'), 1.15,
    { tertiary: 'eye-glint', path: 'implode-snap', flipMode: 'coin-x', flutterAmp: 16, flutterFreq: 15, restitution: 0.80 },
  ),
  'bounty-poster': vfx(
    ['#B91C1C', '#D97706', '#FEF3C7', '#241410'], ['slice-diagonal', 'spotlight-lock', 'beam'],
    ['eye-glint', 'stamp-ticket', 24, 'cross-slash', 175, 355, 75, 0.93, 6.5, 15, 620, 5.2, ['#B91C1C', '#D97706', '#FDE68A', '#241410']],
    iconOf('bounty-poster', 'delapouite/wanted-reward'), 1.2,
    { slashAngleDeg: -24, tertiary: 'tag-pennant', path: 'firework-split', flipMode: 'tumble-y', flutterAmp: 42, flutterFreq: 10, restitution: 0.68, waveStaggerMs: 22, secondaryPop: true },
  ),
  'mirror-shard': vfx(
    ['#94A3B8', '#38BDF8', '#FFFFFF', '#1E293B'], ['mirror-fracture', 'orbit-cross', 'beam'],
    ['crescent', 'prism-tri', 24, 'orbital-release', 190, 365, 40, 0.94, 6.5, 14.5, 660, 6.8, ['#E2E8F0', '#94A3B8', '#38BDF8', '#FFFFFF']],
    iconOf('mirror-shard', 'lorc/mirror-mirror'), 1.15,
    { tertiary: 'shard', path: 'boomerang-arc', flipMode: 'coin-x', flutterAmp: 32, flutterFreq: 12, restitution: 0.88, waveStaggerMs: 32, pathParam: 1.1 },
  ),
  'odd-one-out': vfx(
    ['#C026D3', '#84CC16', '#FFFDF5', '#1E1424'], ['magnet-collapse', 'magnet-field', 'pulse'],
    ['puzzle-tab', 'card-suit', 22, 'card-flick', 160, 325, 55, 0.93, 7, 14.5, 620, 6, ['#C026D3', '#84CC16', '#F43F5E', '#FFFDF5']],
    iconOf('odd-one-out', 'delapouite/puzzle'), 1.15,
    { tertiary: 'star4', path: 'implode-snap', flipMode: 'tumble-y', flutterAmp: 44, flutterFreq: 11, restitution: 0.76, waveStaggerMs: 68 },
  ),
  'collectors-album': vfx(
    ['#0F766E', '#F59E0B', '#FEF9C3', '#142422'], ['coin-mint', 'gold-fountain', 'ribbon'],
    ['stamp-ticket', 'confetti', 26, 'card-flick', 170, 350, 140, 0.92, 6.5, 14, 720, 6.5, ['#0F766E', '#F59E0B', '#EC4899', '#38BDF8']],
    iconOf('collectors-album', 'delapouite/post-stamp'), 1.2,
    { tertiary: 'card-suit', path: 'stall-drop', flipMode: 'flutter-rock', flutterAmp: 66, flutterFreq: 9, restitution: 0.58, waveStaggerMs: 82 },
  ),
  snowball: vfx(
    ['#38BDF8', '#BAE6FD', '#FFFFFF', '#0F2537'], ['frost-shatter', 'frost-nova', 'arc'],
    ['snowflake', 'bubble', 24, 'snowdrift-puff', 120, 275, 65, 0.95, 6.5, 15.5, 680, 5.2, ['#38BDF8', '#BAE6FD', '#E0F2FE', '#FFFFFF']],
    iconOf('snowball', 'lorc/snowman'), 1.15,
    { tertiary: 'ice-crystal', path: 'leaf-flutter', flipMode: 'breathe-pop', flutterAmp: 68, flutterFreq: 8, restitution: 0.54, waveStaggerMs: 36 },
  ),
  'devils-bargain': vfx(
    ['#991B1B', '#F43F5E', '#FFE4E6', '#14080A'], ['vortex-abyss', 'abyss-vortex', 'ribbon'],
    ['rune', 'flame-tongue', 26, 'twin-spiral', 145, 315, -95, 0.93, 6.5, 15.5, 700, 4.8, ['#991B1B', '#F43F5E', '#FB923C', '#1C1917']],
    iconOf('devils-bargain', 'delapouite/devil-mask'), 1.25,
    { tertiary: 'ember', path: 'vortex-orbit', flipMode: 'coin-x', flutterAmp: 36, flutterFreq: 13, restitution: 0.64, waveStaggerMs: 40 },
  ),
  tightrope: vfx(
    ['#FB7185', '#F59E0B', '#FFFBEB', '#26141A'], ['pinball-ricochet', 'ricochet-bolt', 'ribbon'],
    ['feather', 'origami-dart', 22, 'whip-line', 180, 360, 48, 0.95, 6.5, 14.5, 660, 4.5, ['#FB7185', '#F59E0B', '#38BDF8', '#FFFDF5']],
    iconOf('tightrope', 'delapouite/tightrope'), 1.1,
    { slashAngleDeg: 14, tertiary: 'spark', path: 'paper-glide', flipMode: 'flutter-rock', flutterAmp: 64, flutterFreq: 10, restitution: 0.62, waveStaggerMs: 76 },
  ),
  understudy: vfx(
    ['#4338CA', '#CBD5E1', '#F8FAFC', '#141229'], ['mirror-fracture', 'orbit-cross', 'pulse'],
    ['mask-half', 'star8', 22, 'orbital-release', 150, 300, 0, 0.94, 6.5, 14, 620, 4.5, ['#4338CA', '#818CF8', '#CBD5E1', '#F8FAFC']],
    iconOf('understudy', 'lorc/two-shadows'), 1.1,
    { tertiary: 'eye-glint', path: 'prism-refract', flipMode: 'coin-x', flutterAmp: 34, flutterFreq: 11, restitution: 0.78, waveStaggerMs: 52, pathParam: -0.62 },
  ),

  // ═══ BOARD GAMBLES (12 weapons) ═══════════════════════════════════════════
  'cursed-idol': vfx(
    ['#6B21A8', '#DC2626', '#F3E8FF', '#150B21'], ['vortex-abyss', 'abyss-vortex', 'chain'],
    ['key-bit', 'rune', 24, 'swirl', 120, 270, -60, 0.94, 6.5, 15.5, 700, 4.2, ['#6B21A8', '#9333EA', '#DC2626', '#2E1065']],
    iconOf('cursed-idol', 'lorc/totem-head'), 1.25,
    { tertiary: 'smoke', path: 'vortex-orbit', flipMode: 'spin-flat', flutterAmp: 30, flutterFreq: 9, restitution: 0.52, waveStaggerMs: 28, pathParam: -1 },
  ),
  'chain-gang': vfx(
    ['#475569', '#F97316', '#F8FAFC', '#0F172A'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['chain-link', 'spark', 24, 'domino-wave', 165, 345, 265, 0.92, 6.5, 14.5, 620, 7, ['#475569', '#94A3B8', '#F97316', '#FEF08A']],
    iconOf('chain-gang', 'lorc/crossed-chains'), 1.2,
    { tertiary: 'shard', path: 'pendulum-sway', flipMode: 'tumble-y', flutterAmp: 46, flutterFreq: 7, restitution: 0.56, waveStaggerMs: 72 },
  ),
  'thorn-bush': vfx(
    ['#15803D', '#E11D48', '#ECFDF5', '#0E2416'], ['botanical-bloom', 'vine-lash', 'ribbon'],
    ['thorn', 'petal', 24, 'whip-line', 170, 365, 115, 0.93, 6, 15, 640, 6, ['#15803D', '#22C55E', '#E11D48', '#14532D']],
    iconOf('thorn-bush', 'lorc/thorny-vine'), 1.2,
    { slashAngleDeg: -28, tertiary: 'seed-pod', path: 'whip-snap', flipMode: 'bank-align', flutterAmp: 42, flutterFreq: 14, restitution: 0.66, waveStaggerMs: 64 },
  ),
  rust: vfx(
    ['#B45309', '#FACC15', '#FEF9C3', '#261708'], ['coin-mint', 'gold-fountain', 'arc'],
    ['rust-flake', 'coin', 24, 'seismic-ripple', 145, 315, 240, 0.93, 6, 14, 680, 7.5, ['#B45309', '#D97706', '#FACC15', '#78350F']],
    iconOf('rust', 'delapouite/rusty-sword'), 1.15,
    { tertiary: 'shard', path: 'firework-split', flipMode: 'tumble-y', flutterAmp: 24, flutterFreq: 9, restitution: 0.60, waveStaggerMs: 38, secondaryPop: true },
  ),
  'tar-pit': vfx(
    ['#334155', '#D97706', '#FDE68A', '#090D14'], ['botanical-bloom', 'vine-lash', 'pulse'],
    ['tar-blob', 'bubble', 22, 'geyser-mortar', 115, 265, 340, 0.89, 7, 16, 680, 2.8, ['#1E293B', '#334155', '#D97706', '#64748B']],
    iconOf('tar-pit', 'delapouite/sticky-boot'), 1.15,
    { tertiary: 'smoke', path: 'ballistic-tumble', flipMode: 'breathe-pop', flutterAmp: 14, flutterFreq: 6, restitution: 0.42, waveStaggerMs: 48 },
  ),
  decoy: vfx(
    ['#EAB308', '#14B8A6', '#FEFCE8', '#1F1B0A'], ['pinata-confetti', 'pinata-burst', 'arc'],
    ['tag-pennant', 'mask-half', 24, 'cluster-buckshot', 170, 340, 95, 0.94, 6, 14, 660, 7.8, ['#EAB308', '#14B8A6', '#F97316', '#FFFFFF']],
    iconOf('decoy', 'delapouite/plastic-duck'), 1.15,
    { tertiary: 'bubble', path: 'boomerang-arc', flipMode: 'flutter-rock', flutterAmp: 62, flutterFreq: 12, restitution: 0.86, waveStaggerMs: 30, pathParam: -1.15 },
  ),
  'long-fuse': vfx(
    ['#DC2626', '#FACC15', '#FFFBEB', '#1F0F0C'], ['shatter-blast', 'blast-crater', 'lightning'],
    ['spark-fuse', 'smoke', 28, 'firework-crown', 190, 400, -75, 0.91, 6.5, 16, 680, 5, ['#DC2626', '#FACC15', '#FB923C', '#292524']],
    iconOf('long-fuse', 'delapouite/time-dynamite'), 1.3,
    { tertiary: 'ember', path: 'firework-split', flipMode: 'spin-flat', flutterAmp: 28, flutterFreq: 15, restitution: 0.70, waveStaggerMs: 16, secondaryPop: true },
  ),
  'ice-block': vfx(
    ['#0284C7', '#67E8F9', '#F0FDFF', '#0C2233'], ['frost-shatter', 'frost-nova', 'beam'],
    ['ice-crystal', 'shard', 26, 'cluster-buckshot', 215, 430, 90, 0.96, 6.5, 15.5, 640, 6, ['#0284C7', '#67E8F9', '#E0F2FE', '#FFFFFF']],
    iconOf('ice-block', 'lorc/frozen-block'), 1.25,
    { slashAngleDeg: 25, tertiary: 'snowflake', path: 'prism-refract', flipMode: 'spin-flat', flutterAmp: 22, flutterFreq: 11, restitution: 0.92, waveStaggerMs: 20, pathParam: 0.68 },
  ),
  'greedy-chest': vfx(
    ['#CA8A04', '#DC2626', '#FEF9C3', '#261808'], ['coin-mint', 'gold-fountain', 'arc'],
    ['crown-chip', 'coin', 30, 'geyser-mortar', 180, 390, 290, 0.95, 6.5, 14.5, 740, 9.5, ['#CA8A04', '#FACC15', '#DC2626', '#FEF08A']],
    iconOf('greedy-chest', 'delapouite/mimic-chest'), 1.3,
    { tertiary: 'key-bit', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 30, flutterFreq: 14, restitution: 0.91, waveStaggerMs: 44 },
  ),
  'hot-potato': vfx(
    ['#EA580C', '#FACC15', '#FFF7ED', '#261208'], ['inferno-char', 'inferno-wave', 'arc'],
    ['flame-tongue', 'ember', 26, 'fan-cone', 175, 365, -125, 0.92, 6, 14.5, 620, 6.5, ['#EA580C', '#FACC15', '#EF4444', '#FFF7ED']],
    iconOf('hot-potato', 'delapouite/potato'), 1.2,
    { slashAngleDeg: -90, tertiary: 'spark', path: 'buoyant-drift', flipMode: 'tumble-y', flutterAmp: 60, flutterFreq: 14, restitution: 0.88, waveStaggerMs: 26 },
  ),
  'twin-seed': vfx(
    ['#7C3AED', '#F472B6', '#FAF5FF', '#1B102E'], ['slice-diagonal', 'orbit-cross', 'ribbon'],
    ['seed-pod', 'prism-tri', 24, 'twin-spiral', 170, 355, 42, 0.94, 6.5, 14, 640, 6.8, ['#7C3AED', '#F472B6', '#C4B5FD', '#FFFFFF']],
    iconOf('twin-seed', 'delapouite/gemini'), 1.15,
    { slashAngleDeg: 34, tertiary: 'star4', path: 'corkscrew-helix', flipMode: 'flutter-rock', flutterAmp: 64, flutterFreq: 15, restitution: 0.70, waveStaggerMs: 34 },
  ),
  'fog-lantern': vfx(
    ['#D97706', '#94A3B8', '#FFFBEB', '#1C1917'], ['echo-ripple', 'spotlight-lock', 'beam'],
    ['smoke', 'eye-glint', 22, 'snowdrift-puff', 95, 235, -105, 0.95, 7, 16.5, 700, 2.4, ['#D97706', '#FCD34D', '#94A3B8', '#E2E8F0']],
    iconOf('fog-lantern', 'lorc/lantern-flame'), 1.15,
    { tertiary: 'soul-wisp', path: 'buoyant-drift', flipMode: 'breathe-pop', flutterAmp: 66, flutterFreq: 7, restitution: 0.48, waveStaggerMs: 56 },
  ),

  // ═══ BOARD (4 weapons) ════════════════════════════════════════════════════
  'field-stone': vfx(
    ['#4D7C0F', '#A3E635', '#F7FEE7', '#1A260D'], ['botanical-bloom', 'vine-lash', 'pulse'],
    ['pebble-chip', 'petal', 22, 'seismic-ripple', 150, 305, 310, 0.92, 6.5, 14.5, 620, 4, ['#4D7C0F', '#A3E635', '#78716C', '#ECFCCB']],
    iconOf('field-stone', 'lorc/field'), 1.1,
    { tertiary: 'shard', path: 'ballistic-tumble', flipMode: 'tumble-y', flutterAmp: 12, flutterFreq: 6, restitution: 0.50, waveStaggerMs: 42 },
  ),
  'growth-seed': vfx(
    ['#16A34A', '#4ADE80', '#F0FDF4', '#0E2617'], ['botanical-bloom', 'vine-lash', 'ribbon'],
    ['petal', 'clover', 24, 'bloom-petals', 130, 290, -35, 0.95, 6, 14.5, 700, 4.5, ['#16A34A', '#4ADE80', '#FDE047', '#F472B6']],
    iconOf('growth-seed', 'delapouite/card-exchange'), 1.15,
    { tertiary: 'seed-pod', path: 'leaf-flutter', flipMode: 'flutter-rock', flutterAmp: 76, flutterFreq: 9, restitution: 0.58, waveStaggerMs: 60 },
  ),
  'clarity-lens': vfx(
    ['#0D9488', '#5EEAD4', '#F0FDFA', '#0D2624'], ['prism-vaporise', 'spotlight-lock', 'beam'],
    ['lens-ring', 'eye-glint', 22, 'clock-spokes', 155, 310, 0, 0.93, 6.5, 14.5, 600, 3.8, ['#0D9488', '#5EEAD4', '#CCFBF1', '#FFFFFF']],
    iconOf('clarity-lens', 'lorc/magnifying-glass'), 1.1,
    { tertiary: 'star4', path: 'pulse-accordion', flipMode: 'spin-flat', flutterAmp: 24, flutterFreq: 15, restitution: 0.76, waveStaggerMs: 36 },
  ),
  'wild-card': vfx(
    ['#9333EA', '#F59E0B', '#FFFFFF', '#1E102E'], ['pinata-confetti', 'pinata-burst', 'ribbon'],
    ['card-suit', 'confetti', 28, 'card-flick', 190, 395, 170, 0.95, 6.5, 14.5, 720, 8, ['#9333EA', '#F59E0B', '#EF4444', '#06B6D4', '#22C55E']],
    iconOf('wild-card', 'delapouite/card-joker'), 1.25,
    { rainbow: true, tertiary: 'star8', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 54, flutterFreq: 14, restitution: 0.94, waveStaggerMs: 55 },
  ),

  // ═══ SURVIVAL: HEARTS & OVERSHIELDS (5 weapons) ═══════════════════════════
  'mending-charm': vfx(
    ['#10B981', '#FB7185', '#ECFDF5', '#0E261E'], ['botanical-bloom', 'sacred-halo', 'ribbon'],
    ['heart', 'petal', 22, 'bloom-petals', 110, 255, -100, 0.95, 6.5, 14, 700, 3, ['#10B981', '#FB7185', '#FDE68A', '#FFFFFF']],
    iconOf('mending-charm', 'lorc/shining-heart'), 1.15,
    { tertiary: 'shield-chip', path: 'buoyant-drift', flipMode: 'flutter-rock', flutterAmp: 62, flutterFreq: 8, restitution: 0.56, waveStaggerMs: 48 },
  ),
  'life-vessel': vfx(
    ['#E11D48', '#14B8A6', '#FFF1F2', '#260D15'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['shield-chip', 'heart', 22, 'bloom-petals', 130, 275, -60, 0.94, 6.5, 15, 680, 2.6, ['#E11D48', '#FDA4AF', '#14B8A6', '#FFFDF5']],
    iconOf('life-vessel', 'lorc/heart-inside'), 1.15,
    { tertiary: 'bubble', path: 'stall-drop', flipMode: 'breathe-pop', flutterAmp: 52, flutterFreq: 9, restitution: 0.68, waveStaggerMs: 40 },
  ),
  'life-link': vfx(
    ['#F43F5E', '#F59E0B', '#FFF1F2', '#240C13'], ['shatter-blast', 'blast-crater', 'pulse'],
    ['broken-heart', 'shard', 24, 'cluster-buckshot', 185, 375, 160, 0.93, 6.5, 15, 620, 5.5, ['#F43F5E', '#F59E0B', '#BE123C', '#FFFDF5']],
    iconOf('life-link', 'lorc/broken-heart'), 1.2,
    { tertiary: 'heart', path: 'rubber-hop', flipMode: 'tumble-y', flutterAmp: 36, flutterFreq: 12, restitution: 0.85, waveStaggerMs: 18 },
  ),
  'soul-harvest': vfx(
    ['#0D9488', '#A855F7', '#F0FDFA', '#101F24'], ['vortex-abyss', 'abyss-vortex', 'ribbon'],
    ['soul-wisp', 'heart', 24, 'implode-burst', 135, 290, -95, 0.94, 6, 14.5, 680, 4.8, ['#0D9488', '#A855F7', '#5EEAD4', '#E9D5FF']],
    iconOf('soul-harvest', 'lorc/death-note'), 1.2,
    { tertiary: 'rune', path: 'buoyant-drift', flipMode: 'flutter-rock', flutterAmp: 66, flutterFreq: 11, restitution: 0.60, waveStaggerMs: 36 },
  ),
  'revenge-linker': vfx(
    ['#DC2626', '#64748B', '#FEF2F2', '#210C0C'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['chain-link', 'thorn', 24, 'cross-slash', 200, 410, 155, 0.92, 6, 14.5, 600, 7.5, ['#DC2626', '#64748B', '#F87171', '#1E293B']],
    iconOf('revenge-linker', 'lorc/linked-rings'), 1.2,
    { slashAngleDeg: -22, tertiary: 'crescent', path: 'whip-snap', flipMode: 'bank-align', flutterAmp: 28, flutterFreq: 16, restitution: 0.78, waveStaggerMs: 28 },
  ),

  // ═══ INSIGHT: HINTS & COINS (4 weapons) ═══════════════════════════════════
  'seeker-lens': vfx(
    ['#F59E0B', '#0EA5E9', '#FFFBEB', '#24190A'], ['slice-diagonal', 'spotlight-lock', 'beam'],
    ['origami-dart', 'eye-glint', 22, 'cluster-buckshot', 205, 405, -15, 0.95, 6.5, 14.5, 600, 4.8, ['#F59E0B', '#0EA5E9', '#FEF08A', '#FFFFFF']],
    iconOf('seeker-lens', 'lorc/light-bulb'), 1.15,
    { slashAngleDeg: -30, tertiary: 'star4', path: 'paper-glide', flipMode: 'bank-align', flutterAmp: 34, flutterFreq: 12, restitution: 0.80, waveStaggerMs: 32 },
  ),
  'crystal-orb': vfx(
    ['#0EA5E9', '#818CF8', '#F0F9FF', '#0E1C2E'], ['frost-shatter', 'spotlight-lock', 'pulse'],
    ['bubble', 'lens-ring', 22, 'orbital-release', 135, 285, -30, 0.94, 6.5, 14.5, 640, 4.2, ['#0EA5E9', '#818CF8', '#BAE6FD', '#FFFFFF']],
    iconOf('crystal-orb', 'lorc/floating-crystal'), 1.1,
    { tertiary: 'prism-tri', path: 'leaf-flutter', flipMode: 'breathe-pop', flutterAmp: 58, flutterFreq: 9, restitution: 0.74, waveStaggerMs: 58 },
  ),
  'fortunes-favor': vfx(
    ['#F5B800', '#FDE047', '#FFFDF0', '#261A06'], ['coin-mint', 'gold-fountain', 'arc'],
    ['coin', 'star4', 30, 'fountain', 170, 370, 285, 0.95, 6.5, 14.5, 760, 10, ['#F5B800', '#FDE047', '#D97706', '#FFFDF0']],
    iconOf('fortunes-favor', 'lorc/crown-coin'), 1.25,
    { tertiary: 'crown-chip', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 22, flutterFreq: 15, restitution: 0.89, waveStaggerMs: 34 },
  ),
  'fortunes-blessing': vfx(
    ['#EAB308', '#38BDF8', '#FEFCE8', '#241B08'], ['coin-mint', 'gold-fountain', 'ribbon'],
    ['clover', 'coin', 26, 'rain', 135, 295, 195, 0.94, 6, 13.5, 720, 8.2, ['#EAB308', '#38BDF8', '#FEF08A', '#FFFFFF']],
    iconOf('fortunes-blessing', 'lorc/crown-coin'), 1.2,
    { tertiary: 'crown-chip', path: 'stall-drop', flipMode: 'tumble-y', flutterAmp: 72, flutterFreq: 10, restitution: 0.76, waveStaggerMs: 66 },
  ),

  // ═══ TEMPO: TIME & EVOLUTIONS (5 weapons) ═════════════════════════════════
  'chrono-shard': vfx(
    ['#2563EB', '#D97706', '#EFF6FF', '#0F182E'], ['chrono-rewind', 'clock-warp', 'pulse'],
    ['gear', 'hourglass-chip', 24, 'clock-spokes', 130, 280, 65, 0.94, 6, 14.5, 680, -6.5, ['#2563EB', '#D97706', '#93C5FD', '#FDE68A']],
    iconOf('chrono-shard', 'lorc/hourglass'), 1.15,
    { tertiary: 'sand', path: 'vortex-orbit', flipMode: 'spin-flat', flutterAmp: 24, flutterFreq: 11, restitution: 0.66, waveStaggerMs: 46, pathParam: -1 },
  ),
  'time-drop': vfx(
    ['#06B6D4', '#3B82F6', '#ECFEFF', '#0C2229'], ['chrono-rewind', 'clock-warp', 'arc'],
    ['sand', 'hourglass-chip', 26, 'rain', 115, 260, 185, 0.95, 5.5, 12.5, 680, -4.8, ['#06B6D4', '#3B82F6', '#A5F3FC', '#FFFFFF']],
    iconOf('time-drop', 'lorc/stopwatch'), 1.15,
    { tertiary: 'bubble', path: 'leaf-flutter', flipMode: 'flutter-rock', flutterAmp: 64, flutterFreq: 12, restitution: 0.54, waveStaggerMs: 78 },
  ),
  'temporal-rift': vfx(
    ['#7C3AED', '#06B6D4', '#F5F3FF', '#170E2E'], ['chrono-rewind', 'clock-warp', 'lightning'],
    ['hourglass-chip', 'lightning-seg', 26, 'twin-spiral', 170, 355, 0, 0.92, 6, 14.5, 660, -8.5, ['#7C3AED', '#06B6D4', '#C4B5FD', '#FFFFFF']],
    iconOf('temporal-rift', 'lorc/time-trap'), 1.25,
    { tertiary: 'gear', path: 'zigzag-jolt', flipMode: 'spin-flat', flutterAmp: 38, flutterFreq: 18, restitution: 0.84, waveStaggerMs: 38 },
  ),
  'catalyst-prism': vfx(
    ['#EC4899', '#06B6D4', '#FFFFFF', '#240E1C'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['star8', 'prism-tri', 28, 'prism-split', 190, 390, -25, 0.93, 6.5, 15, 660, 7, ['#EC4899', '#F59E0B', '#22C55E', '#06B6D4', '#8B5CF6']],
    iconOf('catalyst-prism', 'delapouite/prism'), 1.3,
    { slashAngleDeg: -15, rainbow: true, tertiary: 'star4', path: 'prism-refract', flipMode: 'coin-x', flutterAmp: 36, flutterFreq: 13, restitution: 0.86, waveStaggerMs: 26, pathParam: 0.52 },
  ),
  'encore-mask': vfx(
    ['#BE123C', '#FBBF24', '#FFFBEB', '#220E14'], ['mirror-fracture', 'orbit-cross', 'ribbon'],
    ['ribbon-curl', 'mask-half', 28, 'firework-crown', 185, 390, 140, 0.94, 6.5, 15, 720, 7.8, ['#BE123C', '#FBBF24', '#FB7185', '#FFFDF5']],
    iconOf('encore-mask', 'delapouite/theater-curtains'), 1.3,
    { tertiary: 'star8', path: 'stall-drop', flipMode: 'tumble-y', flutterAmp: 74, flutterFreq: 11, restitution: 0.74, waveStaggerMs: 44, secondaryPop: true },
  ),

  // ═══ CHAINS: ECHOES & LINKS (7 weapons) ═══════════════════════════════════
  'echo-stone': vfx(
    ['#8B5CF6', '#E879F9', '#FAF5FF', '#1B112E'], ['echo-ripple', 'garlic-nova', 'pulse'],
    ['star4', 'wave-arc', 24, 'orbital-release', 155, 320, 0, 0.93, 6, 14.5, 620, 5, ['#8B5CF6', '#E879F9', '#C4B5FD', '#FFFFFF']],
    iconOf('echo-stone', 'lorc/echo-ripples'), 1.2,
    { tertiary: 'bubble', path: 'corkscrew-helix', flipMode: 'breathe-pop', flutterAmp: 48, flutterFreq: 15, restitution: 0.82, waveStaggerMs: 52 },
  ),
  'chain-reaction': vfx(
    ['#D946EF', '#38BDF8', '#FDF4FF', '#240E29'], ['echo-ripple', 'sky-lightning', 'lightning'],
    ['star4', 'bolt-chevron', 28, 'lightning-fork', 220, 445, 0, 0.91, 6, 15, 600, 8.5, ['#D946EF', '#38BDF8', '#FACC15', '#FFFFFF']],
    iconOf('chain-reaction', 'lorc/lightning-branches'), 1.3,
    { slashAngleDeg: -20, tertiary: 'lightning-seg', path: 'whip-snap', flipMode: 'spin-flat', flutterAmp: 30, flutterFreq: 19, restitution: 0.91, waveStaggerMs: 34 },
  ),
  'cascade-core': vfx(
    ['#F97316', '#A855F7', '#FEF3C7', '#24121C'], ['echo-ripple', 'inferno-wave', 'ribbon'],
    ['ember', 'spark-fuse', 26, 'firework-crown', 170, 355, -125, 0.92, 6, 14.5, 660, 5.8, ['#F97316', '#A855F7', '#FDE047', '#EF4444']],
    iconOf('cascade-core', 'lorc/fire-ring'), 1.25,
    { tertiary: 'star4', path: 'corkscrew-helix', flipMode: 'tumble-y', flutterAmp: 52, flutterFreq: 14, restitution: 0.72, waveStaggerMs: 28, secondaryPop: true },
  ),
  connector: vfx(
    ['#6366F1', '#A5B4FC', '#EEF2FF', '#13142B'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['web-knot', 'chain-link', 22, 'implode-burst', 160, 330, 105, 0.93, 6, 14, 600, 6.2, ['#6366F1', '#A5B4FC', '#38BDF8', '#FFFFFF']],
    iconOf('connector', 'lorc/chained-heart'), 1.15,
    { tertiary: 'lightning-seg', path: 'pulse-accordion', flipMode: 'coin-x', flutterAmp: 28, flutterFreq: 13, restitution: 0.78, waveStaggerMs: 40 },
  ),
  'web-weaver': vfx(
    ['#A855F7', '#E2E8F0', '#FAF5FF', '#1C112B'], ['chain-yank', 'chain-harpoon', 'ribbon'],
    ['web-knot', 'ribbon-curl', 22, 'whip-line', 140, 300, 25, 0.94, 5.5, 13.5, 620, 5.2, ['#A855F7', '#E2E8F0', '#C4B5FD', '#FFFFFF']],
    iconOf('web-weaver', 'lorc/cobweb'), 1.1,
    { slashAngleDeg: 22, tertiary: 'spark', path: 'pendulum-sway', flipMode: 'flutter-rock', flutterAmp: 68, flutterFreq: 10, restitution: 0.66, waveStaggerMs: 70 },
  ),
  'neural-network': vfx(
    ['#06B6D4', '#A3E635', '#ECFEFF', '#0B1E26'], ['chain-yank', 'ricochet-bolt', 'lightning'],
    ['bolt-chevron', 'chain-link', 26, 'ricochet-stream', 215, 440, 0, 0.91, 6, 14.5, 580, 8, ['#06B6D4', '#A3E635', '#38BDF8', '#FFFFFF']],
    iconOf('neural-network', 'lorc/brainstorm'), 1.25,
    { slashAngleDeg: 18, tertiary: 'lightning-seg', path: 'pulse-accordion', flipMode: 'bank-align', flutterAmp: 34, flutterFreq: 18, restitution: 0.95, waveStaggerMs: 42 },
  ),
  'echo-chamber': vfx(
    ['#3B82F6', '#67E8F9', '#EFF6FF', '#0F1B33'], ['chrono-rewind', 'chain-harpoon', 'pulse'],
    ['note', 'wave-arc', 22, 'domino-wave', 140, 295, -35, 0.94, 6, 14.5, 660, 3.2, ['#3B82F6', '#67E8F9', '#93C5FD', '#FFFFFF']],
    iconOf('echo-chamber', 'lorc/linked-rings'), 1.15,
    { tertiary: 'chain-link', path: 'pulse-accordion', flipMode: 'flutter-rock', flutterAmp: 58, flutterFreq: 12, restitution: 0.80, waveStaggerMs: 84 },
  ),

  // ═══ NEW SPATIAL, BOARD CRAFT & GAMBLE WEAPONS (13 weapons) ══════════════
  'card-lasso': vfx(
    ['#D97706', '#FBBF24', '#FFFBEB', '#261708'], ['chain-yank', 'orbit-cross', 'ribbon'],
    ['ribbon-curl', 'star4', 28, 'swirl', 175, 370, 55, 0.93, 6.5, 15, 660, 8.2, ['#D97706', '#FBBF24', '#F97316', '#FEF3C7']],
    iconOf('card-lasso', 'delapouite/lasso'), 1.3,
    { tertiary: 'card-suit', path: 'whip-snap', flipMode: 'tumble-y', flutterAmp: 46, flutterFreq: 14, restitution: 0.84, waveStaggerMs: 32 },
  ),
  'bowling-ball': vfx(
    ['#312E81', '#E11D48', '#FEF3C7', '#111026'], ['shatter-blast', 'blast-crater', 'beam'],
    ['shard', 'star8', 32, 'seismic-ripple', 220, 460, 220, 0.94, 7, 16, 700, 11, ['#312E81', '#E11D48', '#FACC15', '#FFF7ED']],
    iconOf('bowling-ball', 'delapouite/bowling-strike'), 1.35,
    { slashAngleDeg: 0, tertiary: 'spark', path: 'rubber-hop', flipMode: 'spin-flat', flutterAmp: 18, flutterFreq: 16, restitution: 0.93, waveStaggerMs: 22, secondaryPop: true },
  ),
  'board-pendulum': vfx(
    ['#B45309', '#38BDF8', '#FFFBEB', '#241408'], ['chrono-rewind', 'clock-warp', 'arc'],
    ['crescent', 'gear', 26, 'clock-spokes', 155, 330, 80, 0.94, 6.5, 14.5, 680, -7.2, ['#B45309', '#F59E0B', '#38BDF8', '#E11D48']],
    iconOf('board-pendulum', 'delapouite/pendulum-swing'), 1.25,
    { tertiary: 'star4', path: 'pendulum-sway', flipMode: 'flutter-rock', flutterAmp: 62, flutterFreq: 10, restitution: 0.78, waveStaggerMs: 42 },
  ),
  'long-shot': vfx(
    ['#0284C7', '#F59E0B', '#F0F9FF', '#0D1E2E'], ['slice-diagonal', 'spotlight-lock', 'beam'],
    ['lens-ring', 'origami-dart', 26, 'slash', 235, 470, -10, 0.94, 6.5, 14.5, 620, 6.8, ['#0284C7', '#38BDF8', '#F59E0B', '#FFFFFF']],
    iconOf('long-shot', 'delapouite/spyglass'), 1.3,
    { slashAngleDeg: -26, tertiary: 'eye-glint', path: 'prism-refract', flipMode: 'bank-align', flutterAmp: 24, flutterFreq: 15, restitution: 0.88, waveStaggerMs: 26, pathParam: 0.45 },
  ),
  'bingo-card': vfx(
    ['#DC2626', '#FACC15', '#FFF7ED', '#2B0E0E'], ['pinata-confetti', 'pinata-burst', 'pulse'],
    ['stamp-ticket', 'star8', 30, 'radial', 180, 390, 190, 0.94, 6.5, 15, 720, 8.8, ['#DC2626', '#FACC15', '#FB923C', '#FFF7ED']],
    iconOf('bingo-card', 'delapouite/bingo'), 1.35,
    { tertiary: 'confetti', path: 'firework-split', flipMode: 'coin-x', flutterAmp: 38, flutterFreq: 13, restitution: 0.82, waveStaggerMs: 30, secondaryPop: true },
  ),
  'falling-tiles': vfx(
    ['#F97316', '#38BDF8', '#FFF7ED', '#24140B'], ['sonic-bass', 'garlic-nova', 'arc'],
    ['puzzle-tab', 'star4', 26, 'rain', 145, 315, 340, 0.96, 6.5, 14.5, 700, 6.5, ['#F97316', '#38BDF8', '#EC4899', '#FACC15']],
    iconOf('falling-tiles', 'delapouite/falling-blocks'), 1.2,
    { tertiary: 'confetti', path: 'rubber-hop', flipMode: 'tumble-y', flutterAmp: 22, flutterFreq: 12, restitution: 0.88, waveStaggerMs: 36 },
  ),
  'trash-compactor': vfx(
    ['#475569', '#FACC15', '#FEF3C7', '#111827'], ['magnet-collapse', 'abyss-vortex', 'chain'],
    ['pebble-chip', 'rust-flake', 32, 'implode-burst', 210, 440, 210, 0.93, 7, 16, 680, 9.5, ['#475569', '#FACC15', '#F97316', '#E2E8F0']],
    iconOf('trash-compactor', 'delapouite/crusher'), 1.35,
    { tertiary: 'spark', path: 'ballistic-tumble', flipMode: 'spin-flat', flutterAmp: 16, flutterFreq: 16, restitution: 0.90, waveStaggerMs: 24, secondaryPop: true },
  ),
  'giant-card': vfx(
    ['#CA8A04', '#38BDF8', '#FFFBEB', '#241A06'], ['shatter-blast', 'sacred-halo', 'pulse'],
    ['card-suit', 'crown-chip', 32, 'firework-crown', 200, 430, 175, 0.94, 7.5, 16.5, 740, 8.4, ['#CA8A04', '#FDE047', '#F97316', '#38BDF8', '#EC4899']],
    iconOf('giant-card', 'delapouite/giant-card'), 1.4,
    { tertiary: 'star8', path: 'rubber-hop', flipMode: 'coin-x', flutterAmp: 28, flutterFreq: 12, restitution: 0.86, waveStaggerMs: 28, secondaryPop: true },
  ),
  'paint-roller': vfx(
    ['#EC4899', '#38BDF8', '#FFFDF5', '#24101C'], ['botanical-bloom', 'inferno-wave', 'ribbon'],
    ['petal', 'confetti', 28, 'fan-cone', 165, 355, 120, 0.94, 6.5, 15, 680, 6.4, ['#F97316', '#38BDF8', '#EC4899', '#FACC15']],
    iconOf('paint-roller', 'delapouite/paint-roller'), 1.25,
    { rainbow: true, tertiary: 'bubble', path: 'leaf-flutter', flipMode: 'flutter-rock', flutterAmp: 54, flutterFreq: 11, restitution: 0.74, waveStaggerMs: 34 },
  ),
  'neat-freak': vfx(
    ['#10B981', '#FDE047', '#ECFDF5', '#0B241A'], ['mirror-fracture', 'orbit-cross', 'ribbon'],
    ['feather', 'star4', 24, 'domino-wave', 150, 315, -25, 0.94, 6, 14, 640, 4.6, ['#10B981', '#A7F3D0', '#FDE047', '#FFFFFF']],
    iconOf('neat-freak', 'delapouite/feather-duster'), 1.2,
    { tertiary: 'confetti', path: 'paper-glide', flipMode: 'bank-align', flutterAmp: 48, flutterFreq: 10, restitution: 0.72, waveStaggerMs: 40 },
  ),
  'polar-opposites': vfx(
    ['#EA580C', '#2563EB', '#FFF7ED', '#1B1126'], ['prism-vaporise', 'sky-lightning', 'lightning'],
    ['bolt-chevron', 'crescent', 30, 'twin-spiral', 205, 420, 0, 0.92, 6.5, 15.5, 660, 9.2, ['#EA580C', '#FACC15', '#2563EB', '#38BDF8']],
    iconOf('polar-opposites', 'delapouite/polar-star'), 1.35,
    { slashAngleDeg: 35, tertiary: 'lightning-seg', path: 'boomerang-arc', flipMode: 'spin-flat', flutterAmp: 36, flutterFreq: 16, restitution: 0.88, waveStaggerMs: 28, pathParam: 0.5 },
  ),
  'keystone-crown': vfx(
    ['#2563EB', '#F59E0B', '#EFF6FF', '#0F182E'], ['coin-mint', 'sacred-halo', 'pulse'],
    ['crown-chip', 'prism-tri', 22, 'ring', 135, 285, -35, 0.94, 6.5, 14.5, 640, 5.2, ['#2563EB', '#38BDF8', '#F59E0B', '#FEF08A']],
    iconOf('keystone-crown', 'delapouite/keystone-crown'), 1.15,
    { tertiary: 'star4', path: 'buoyant-drift', flipMode: 'breathe-pop', flutterAmp: 42, flutterFreq: 9, restitution: 0.76, waveStaggerMs: 48 },
  ),
  'golden-goose': vfx(
    ['#EAB308', '#FFFBEB', '#FFFFFF', '#261C06'], ['coin-mint', 'gold-fountain', 'arc'],
    ['feather', 'coin', 28, 'fountain', 165, 360, 210, 0.95, 6.5, 15, 720, 7.6, ['#EAB308', '#FDE047', '#F97316', '#FFFDF5']],
    iconOf('golden-goose', 'delapouite/golden-egg'), 1.3,
    { tertiary: 'star4', path: 'firework-split', flipMode: 'flutter-rock', flutterAmp: 52, flutterFreq: 11, restitution: 0.80, waveStaggerMs: 36, secondaryPop: true },
  ),

  // ═══ FREE-PLAY BONUS WEAPONS ══════════════════════════════════════════════
  'sympathetic-flames': vfx(
    ['#E11D48', '#7C3AED', '#FEF08A', '#240C18'], ['chain-yank', 'inferno-wave', 'chain'],
    ['flame-tongue', 'chain-link', 26, 'whip-line', 150, 325, -150, 0.93, 6, 14.5, 680, 5, ['#E11D48', '#F97316', '#7C3AED', '#FEF08A']],
    'lorc/fire-ring', 1.2,
    { slashAngleDeg: -55, tertiary: 'ember', path: 'corkscrew-helix', flipMode: 'tumble-y', flutterAmp: 56, flutterFreq: 14, restitution: 0.68, waveStaggerMs: 36 },
  ),
};

/** Resolve the Dopamine Max visual profile for any weapon ID (falls back cleanly to default). */
export const resolveWeaponDopamineProfile = (weaponId: string | null | undefined): WeaponVfxProfile =>
  (weaponId ? WEAPON_DOPAMINE_PROFILES[weaponId] : undefined) ?? DEFAULT_WEAPON_DOPAMINE_PROFILE;
