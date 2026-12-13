/**
 * Handcrafted Visual Identity & Combat Choreography Profiles for all 60 Armory
 * weapons (plus Free-Play bonus weapons) in Dopamine Max mode.
 * Every particle TTL is strictly bounded (<= 800 ms) for calm-at-rest discipline.
 */
import { armoryBaseWeapon } from '../../data/armory';
import { vfx, type IconName, type WeaponVfxProfile } from './types';

const iconOf = (weaponId: string, fallback: IconName): IconName => armoryBaseWeapon(weaponId)?.icon ?? fallback;

export const DEFAULT_WEAPON_DOPAMINE_PROFILE: WeaponVfxProfile = vfx(
  ['#F0483E', '#F5B800', '#FFFDF5', '#161412'], ['shatter-blast', 'garlic-nova', 'arc'],
  ['spark', 'star4', 16, 'radial', 130, 280, 110, 0.92, 5, 11, 520, 5, ['#F0483E', '#F5B800', '#FFFDF5']], 'lorc/crossed-swords', 1);

export const WEAPON_DOPAMINE_PROFILES: Readonly<Record<string, WeaponVfxProfile>> = {
  // ═══ DAMAGE (9 weapons) ═══════════════════════════════════════════════════
  'blast-powder': vfx(['#FF5A1F', '#D91C24', '#FFF5B8', '#1E1410'], ['shatter-blast', 'blast-crater', 'arc'],
    ['shard', 'smoke', 24, 'radial', 155, 350, 235, 0.92, 5, 13, 560, 7.5, ['#FF5A1F', '#FF9900', '#D91C24', '#3D3530']], iconOf('blast-powder', 'lorc/bright-explosion'), 1.2),
  'prismatic-ray': vfx(['#00C8FF', '#F028A8', '#FFFFFF', '#121826'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['prism-tri', 'spark', 22, 'slash', 185, 390, 0, 0.9, 5, 12, 490, 5.5, ['#00C8FF', '#F028A8', '#FFE600', '#FFFFFF']], iconOf('prismatic-ray', 'lorc/laser-warning'), 1.2, { slashAngleDeg: 0, rainbow: true }),
  'chaos-shard': vfx(['#FACC15', '#06B6D4', '#FFFDF0', '#161412'], ['pinball-ricochet', 'ricochet-bolt', 'lightning'],
    ['lightning-seg', 'spark', 20, 'radial', 215, 425, 55, 0.89, 5, 13, 450, 9, ['#FACC15', '#06B6D4', '#FF4D8D', '#FFFDF0']], iconOf('chaos-shard', 'lorc/chained-arrow-heads'), 1.15),
  'flint-spark': vfx(['#F97316', '#DC2626', '#FEF08A', '#23120D'], ['inferno-char', 'inferno-wave', 'ribbon'],
    ['ember', 'smoke', 24, 'fountain', 95, 250, -170, 0.94, 4, 11, 640, 3, ['#F97316', '#DC2626', '#FDE047', '#44403C']], iconOf('flint-spark', 'lorc/campfire'), 1.15),
  'rainbow-charm': vfx(['#A855F7', '#EC4899', '#FFFFFF', '#1B1426'], ['prism-vaporise', 'prism-beam', 'ribbon'],
    ['star4', 'prism-tri', 24, 'ring', 135, 290, -35, 0.93, 5, 12, 600, 4.5, ['#EF4444', '#F59E0B', '#10B981', '#06B6D4', '#A855F7', '#EC4899']], iconOf('rainbow-charm', 'lorc/rainbow-star'), 1.2, { rainbow: true }),
  'war-drum': vfx(['#D97706', '#B91C1C', '#FEF3C7', '#1F1410'], ['sonic-bass', 'garlic-nova', 'pulse'],
    ['note', 'spark', 20, 'ring', 145, 295, -30, 0.91, 6, 13, 560, 2.5, ['#D97706', '#B91C1C', '#FBBF24', '#FFFBEB']], iconOf('war-drum', 'delapouite/drum'), 1.2),
  'rally-horn': vfx(['#E11D48', '#F59E0B', '#FFFBEB', '#211116'], ['sonic-bass', 'garlic-nova', 'beam'],
    ['spark', 'note', 20, 'slash', 185, 355, -15, 0.91, 5, 12, 520, 3.5, ['#E11D48', '#F59E0B', '#FDE047', '#FFFDF5']], iconOf('rally-horn', 'lorc/hunting-horn'), 1.15, { slashAngleDeg: -18 }),
  pinata: vfx(['#EC4899', '#FACC15', '#FFFDF5', '#261220'], ['pinata-confetti', 'pinata-burst', 'arc'],
    ['confetti', 'star4', 28, 'fountain', 240, 470, 150, 0.96, 5, 11, 620, 8.5, ['#EC4899', '#FACC15', '#06B6D4', '#22C55E', '#A855F7', '#FF6B35']], iconOf('pinata', 'delapouite/pinata'), 1.25),
  'amplifier-coil': vfx(['#6366F1', '#22D3EE', '#F0F9FF', '#131428'], ['echo-ripple', 'sky-lightning', 'lightning'],
    ['lightning-seg', 'star4', 22, 'ring', 175, 365, 0, 0.9, 5, 12, 500, 6.5, ['#6366F1', '#22D3EE', '#C084FC', '#FFFFFF']], iconOf('amplifier-coil', 'lorc/tesla-coil'), 1.2),
  // ═══ TRICKS (10 weapons) ══════════════════════════════════════════════════
  'glass-sword': vfx(['#38BDF8', '#E2E8F0', '#FFFFFF', '#0F172A'], ['slice-diagonal', 'katana-slash', 'beam'],
    ['shard', 'eye-glint', 22, 'slash', 220, 425, 135, 0.92, 5, 13, 490, 8, ['#38BDF8', '#E2E8F0', '#0284C7', '#FFFFFF']], iconOf('glass-sword', 'lorc/shard-sword'), 1.25, { slashAngleDeg: -36 }),
  magnet: vfx(['#EF4444', '#2563EB', '#FFFDF5', '#18141E'], ['magnet-collapse', 'magnet-field', 'arc'],
    ['spark', 'lightning-seg', 20, 'swirl', 125, 265, 0, 0.91, 4, 10, 510, 7, ['#EF4444', '#2563EB', '#94A3B8', '#FFFFFF']], iconOf('magnet', 'lorc/magnet'), 1.1),
  'bounty-poster': vfx(['#B91C1C', '#D97706', '#FEF3C7', '#241410'], ['slice-diagonal', 'spotlight-lock', 'beam'],
    ['eye-glint', 'card-suit', 18, 'slash', 155, 305, 75, 0.92, 6, 13, 540, 4.5, ['#B91C1C', '#D97706', '#FDE68A', '#241410']], iconOf('bounty-poster', 'delapouite/wanted-reward'), 1.15, { slashAngleDeg: -24 }),
  'mirror-shard': vfx(['#94A3B8', '#38BDF8', '#FFFFFF', '#1E293B'], ['mirror-fracture', 'orbit-cross', 'beam'],
    ['prism-tri', 'shard', 18, 'radial', 145, 305, 90, 0.93, 5, 12, 540, 6, ['#E2E8F0', '#94A3B8', '#38BDF8', '#FFFFFF']], iconOf('mirror-shard', 'lorc/mirror-mirror'), 1.1),
  'odd-one-out': vfx(['#C026D3', '#84CC16', '#FFFDF5', '#1E1424'], ['magnet-collapse', 'magnet-field', 'pulse'],
    ['card-suit', 'star4', 18, 'ring', 130, 275, 40, 0.92, 6, 12, 520, 5.5, ['#C026D3', '#84CC16', '#F43F5E', '#FFFDF5']], iconOf('odd-one-out', 'delapouite/puzzle'), 1.05),
  'collectors-album': vfx(['#0F766E', '#F59E0B', '#FEF9C3', '#142422'], ['coin-mint', 'gold-fountain', 'ribbon'],
    ['card-suit', 'confetti', 22, 'fountain', 120, 280, 170, 0.94, 5, 11, 660, 6.5, ['#0F766E', '#F59E0B', '#EC4899', '#38BDF8']], iconOf('collectors-album', 'delapouite/post-stamp'), 1.15),
  snowball: vfx(['#38BDF8', '#BAE6FD', '#FFFFFF', '#0F2537'], ['frost-shatter', 'frost-nova', 'arc'],
    ['bubble', 'snowflake', 20, 'swirl', 110, 255, 75, 0.93, 5, 13, 600, 5, ['#38BDF8', '#BAE6FD', '#E0F2FE', '#FFFFFF']], iconOf('snowball', 'lorc/snowman'), 1.1),
  'devils-bargain': vfx(['#991B1B', '#F43F5E', '#FFE4E6', '#14080A'], ['vortex-abyss', 'abyss-vortex', 'ribbon'],
    ['rune', 'ember', 22, 'swirl', 120, 275, -95, 0.93, 6, 13, 620, 4, ['#991B1B', '#F43F5E', '#FB923C', '#1C1917']], iconOf('devils-bargain', 'delapouite/devil-mask'), 1.2),
  tightrope: vfx(['#FB7185', '#F59E0B', '#FFFBEB', '#26141A'], ['pinball-ricochet', 'ricochet-bolt', 'ribbon'],
    ['feather', 'spark', 18, 'slash', 155, 315, 55, 0.94, 5, 12, 580, 4.5, ['#FB7185', '#F59E0B', '#38BDF8', '#FFFDF5']], iconOf('tightrope', 'delapouite/tightrope'), 1.05, { slashAngleDeg: 14 }),
  understudy: vfx(['#4338CA', '#CBD5E1', '#F8FAFC', '#141229'], ['mirror-fracture', 'orbit-cross', 'pulse'],
    ['star4', 'eye-glint', 16, 'ring', 120, 255, 0, 0.93, 5, 11, 520, 4, ['#4338CA', '#818CF8', '#CBD5E1', '#F8FAFC']], iconOf('understudy', 'lorc/two-shadows'), 1),
  // ═══ BOARD GAMBLES (12 weapons) ═══════════════════════════════════════════
  'cursed-idol': vfx(['#6B21A8', '#DC2626', '#F3E8FF', '#150B21'], ['vortex-abyss', 'abyss-vortex', 'chain'],
    ['rune', 'smoke', 20, 'swirl', 105, 245, -65, 0.94, 6, 14, 660, 3.5, ['#6B21A8', '#9333EA', '#DC2626', '#2E1065']], iconOf('cursed-idol', 'lorc/totem-head'), 1.2),
  'chain-gang': vfx(['#475569', '#F97316', '#F8FAFC', '#0F172A'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['chain-link', 'spark', 20, 'radial', 150, 325, 260, 0.92, 6, 13, 560, 6.5, ['#475569', '#94A3B8', '#F97316', '#FEF08A']], iconOf('chain-gang', 'lorc/crossed-chains'), 1.15),
  'thorn-bush': vfx(['#15803D', '#E11D48', '#ECFDF5', '#0E2416'], ['botanical-bloom', 'vine-lash', 'ribbon'],
    ['thorn', 'petal', 20, 'slash', 150, 315, 110, 0.93, 5, 13, 580, 5.5, ['#15803D', '#22C55E', '#E11D48', '#14532D']], iconOf('thorn-bush', 'lorc/thorny-vine'), 1.15, { slashAngleDeg: -28 }),
  rust: vfx(['#B45309', '#FACC15', '#FEF9C3', '#261708'], ['coin-mint', 'gold-fountain', 'arc'],
    ['shard', 'coin', 20, 'fountain', 120, 275, 230, 0.93, 5, 11, 640, 7, ['#B45309', '#D97706', '#FACC15', '#78350F']], iconOf('rust', 'delapouite/rusty-sword'), 1.1),
  'tar-pit': vfx(['#334155', '#D97706', '#FDE68A', '#090D14'], ['botanical-bloom', 'vine-lash', 'pulse'],
    ['tar-blob', 'bubble', 18, 'fountain', 90, 225, 290, 0.9, 6, 14, 640, 2.5, ['#1E293B', '#334155', '#D97706', '#64748B']], iconOf('tar-pit', 'delapouite/sticky-boot'), 1.1),
  decoy: vfx(['#EAB308', '#14B8A6', '#FEFCE8', '#1F1B0A'], ['pinata-confetti', 'pinata-burst', 'arc'],
    ['card-suit', 'bubble', 20, 'radial', 140, 300, 130, 0.93, 5, 12, 580, 7.5, ['#EAB308', '#14B8A6', '#F97316', '#FFFFFF']], iconOf('decoy', 'delapouite/plastic-duck'), 1.1),
  'long-fuse': vfx(['#DC2626', '#FACC15', '#FFFBEB', '#1F0F0C'], ['shatter-blast', 'blast-crater', 'lightning'],
    ['smoke', 'ember', 24, 'radial', 165, 365, -85, 0.91, 6, 15, 620, 4.5, ['#DC2626', '#FACC15', '#FB923C', '#292524']], iconOf('long-fuse', 'delapouite/time-dynamite'), 1.25),
  'ice-block': vfx(['#0284C7', '#67E8F9', '#F0FDFF', '#0C2233'], ['frost-shatter', 'frost-nova', 'beam'],
    ['snowflake', 'shard', 22, 'radial', 195, 400, 95, 0.955, 5, 13, 560, 5.5, ['#0284C7', '#67E8F9', '#E0F2FE', '#FFFFFF']], iconOf('ice-block', 'lorc/frozen-block'), 1.2),
  'greedy-chest': vfx(['#CA8A04', '#DC2626', '#FEF9C3', '#261808'], ['coin-mint', 'gold-fountain', 'arc'],
    ['coin', 'rune', 26, 'fountain', 145, 335, 260, 0.95, 6, 12, 700, 9, ['#CA8A04', '#FACC15', '#DC2626', '#FEF08A']], iconOf('greedy-chest', 'delapouite/mimic-chest'), 1.25),
  'hot-potato': vfx(['#EA580C', '#FACC15', '#FFF7ED', '#261208'], ['inferno-char', 'inferno-wave', 'arc'],
    ['ember', 'spark', 22, 'radial', 160, 340, -115, 0.92, 5, 12, 560, 6, ['#EA580C', '#FACC15', '#EF4444', '#FFF7ED']], iconOf('hot-potato', 'delapouite/potato'), 1.15),
  'twin-seed': vfx(['#7C3AED', '#F472B6', '#FAF5FF', '#1B102E'], ['slice-diagonal', 'orbit-cross', 'ribbon'],
    ['prism-tri', 'star4', 18, 'slash', 160, 325, 45, 0.93, 5, 11, 540, 6.5, ['#7C3AED', '#F472B6', '#C4B5FD', '#FFFFFF']], iconOf('twin-seed', 'delapouite/gemini'), 1.1, { slashAngleDeg: 34 }),
  'fog-lantern': vfx(['#D97706', '#94A3B8', '#FFFBEB', '#1C1917'], ['echo-ripple', 'spotlight-lock', 'beam'],
    ['smoke', 'eye-glint', 18, 'fountain', 80, 215, -95, 0.94, 6, 14, 640, 2, ['#D97706', '#FCD34D', '#94A3B8', '#E2E8F0']], iconOf('fog-lantern', 'lorc/lantern-flame'), 1.1),
  // ═══ BOARD (4 weapons) ════════════════════════════════════════════════════
  'field-stone': vfx(['#4D7C0F', '#A3E635', '#F7FEE7', '#1A260D'], ['botanical-bloom', 'vine-lash', 'pulse'],
    ['shard', 'petal', 16, 'ring', 115, 245, 180, 0.93, 5, 12, 560, 3.5, ['#4D7C0F', '#A3E635', '#78716C', '#ECFCCB']], iconOf('field-stone', 'lorc/field'), 1),
  'growth-seed': vfx(['#16A34A', '#4ADE80', '#F0FDF4', '#0E2617'], ['botanical-bloom', 'vine-lash', 'ribbon'],
    ['petal', 'clover', 20, 'fountain', 105, 250, -40, 0.94, 5, 12, 640, 4, ['#16A34A', '#4ADE80', '#FDE047', '#F472B6']], iconOf('growth-seed', 'delapouite/card-exchange'), 1.05),
  'clarity-lens': vfx(['#0D9488', '#5EEAD4', '#F0FDFA', '#0D2624'], ['prism-vaporise', 'spotlight-lock', 'beam'],
    ['eye-glint', 'star4', 18, 'ring', 130, 270, 0, 0.92, 5, 12, 520, 3.5, ['#0D9488', '#5EEAD4', '#CCFBF1', '#FFFFFF']], iconOf('clarity-lens', 'lorc/magnifying-glass'), 1.05),
  'wild-card': vfx(['#9333EA', '#F59E0B', '#FFFFFF', '#1E102E'], ['pinata-confetti', 'pinata-burst', 'ribbon'],
    ['card-suit', 'confetti', 24, 'radial', 145, 325, 150, 0.94, 6, 12, 660, 7.5, ['#9333EA', '#F59E0B', '#EF4444', '#06B6D4', '#22C55E']], iconOf('wild-card', 'delapouite/card-joker'), 1.2, { rainbow: true }),
  // ═══ SURVIVAL: HEARTS & OVERSHIELDS (5 weapons) ═══════════════════════════
  'mending-charm': vfx(['#10B981', '#FB7185', '#ECFDF5', '#0E261E'], ['botanical-bloom', 'sacred-halo', 'ribbon'],
    ['heart', 'petal', 18, 'fountain', 95, 230, -90, 0.94, 6, 12, 640, 2.5, ['#10B981', '#FB7185', '#FDE68A', '#FFFFFF']], iconOf('mending-charm', 'lorc/shining-heart'), 1.05),
  'life-vessel': vfx(['#E11D48', '#14B8A6', '#FFF1F2', '#260D15'], ['botanical-bloom', 'sacred-halo', 'pulse'],
    ['heart', 'bubble', 18, 'ring', 105, 235, -70, 0.94, 6, 13, 620, 2, ['#E11D48', '#FDA4AF', '#14B8A6', '#FFFDF5']], iconOf('life-vessel', 'lorc/heart-inside'), 1.1),
  'life-link': vfx(['#F43F5E', '#F59E0B', '#FFF1F2', '#240C13'], ['shatter-blast', 'blast-crater', 'pulse'],
    ['heart', 'shard', 20, 'radial', 155, 330, 130, 0.92, 6, 13, 560, 5, ['#F43F5E', '#F59E0B', '#BE123C', '#FFFDF5']], iconOf('life-link', 'lorc/broken-heart'), 1.15),
  'soul-harvest': vfx(['#0D9488', '#A855F7', '#F0FDFA', '#101F24'], ['vortex-abyss', 'abyss-vortex', 'ribbon'],
    ['heart', 'rune', 18, 'swirl', 110, 250, -80, 0.93, 5, 12, 620, 4.5, ['#0D9488', '#A855F7', '#5EEAD4', '#E9D5FF']], iconOf('soul-harvest', 'lorc/death-note'), 1.15),
  'revenge-linker': vfx(['#DC2626', '#64748B', '#FEF2F2', '#210C0C'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['chain-link', 'thorn', 20, 'slash', 170, 350, 170, 0.91, 5, 12, 540, 7, ['#DC2626', '#64748B', '#F87171', '#1E293B']], iconOf('revenge-linker', 'lorc/linked-rings'), 1.15, { slashAngleDeg: -22 }),
  // ═══ INSIGHT: HINTS & COINS (4 weapons) ═══════════════════════════════════
  'seeker-lens': vfx(['#F59E0B', '#0EA5E9', '#FFFBEB', '#24190A'], ['slice-diagonal', 'spotlight-lock', 'beam'],
    ['eye-glint', 'star4', 18, 'radial', 145, 295, -20, 0.92, 5, 12, 520, 4.5, ['#F59E0B', '#0EA5E9', '#FEF08A', '#FFFFFF']], iconOf('seeker-lens', 'lorc/light-bulb'), 1.05, { slashAngleDeg: -30 }),
  'crystal-orb': vfx(['#0EA5E9', '#818CF8', '#F0F9FF', '#0E1C2E'], ['frost-shatter', 'spotlight-lock', 'pulse'],
    ['eye-glint', 'prism-tri', 18, 'ring', 125, 265, -25, 0.93, 5, 12, 580, 4, ['#0EA5E9', '#818CF8', '#BAE6FD', '#FFFFFF']], iconOf('crystal-orb', 'lorc/floating-crystal'), 1.05),
  'fortunes-favor': vfx(['#F5B800', '#FDE047', '#FFFDF0', '#261A06'], ['coin-mint', 'gold-fountain', 'arc'],
    ['coin', 'star4', 26, 'fountain', 140, 325, 275, 0.95, 6, 12, 720, 9.5, ['#F5B800', '#FDE047', '#D97706', '#FFFDF0']], iconOf('fortunes-favor', 'lorc/crown-coin'), 1.2),
  'fortunes-blessing': vfx(['#EAB308', '#38BDF8', '#FEFCE8', '#241B08'], ['coin-mint', 'gold-fountain', 'ribbon'],
    ['clover', 'coin', 22, 'rain', 115, 260, 210, 0.94, 5, 11, 680, 8, ['#EAB308', '#38BDF8', '#FEF08A', '#FFFFFF']], iconOf('fortunes-blessing', 'lorc/crown-coin'), 1.15),
  // ═══ TEMPO: TIME & EVOLUTIONS (5 weapons) ═════════════════════════════════
  'chrono-shard': vfx(['#2563EB', '#D97706', '#EFF6FF', '#0F182E'], ['chrono-rewind', 'clock-warp', 'pulse'],
    ['gear', 'sand', 20, 'swirl', 110, 250, 85, 0.94, 5, 12, 640, -6, ['#2563EB', '#D97706', '#93C5FD', '#FDE68A']], iconOf('chrono-shard', 'lorc/hourglass'), 1.1),
  'time-drop': vfx(['#06B6D4', '#3B82F6', '#ECFEFF', '#0C2229'], ['chrono-rewind', 'clock-warp', 'arc'],
    ['sand', 'bubble', 22, 'rain', 100, 235, 195, 0.94, 4, 10, 620, -4.5, ['#06B6D4', '#3B82F6', '#A5F3FC', '#FFFFFF']], iconOf('time-drop', 'lorc/stopwatch'), 1.1),
  'temporal-rift': vfx(['#7C3AED', '#06B6D4', '#F5F3FF', '#170E2E'], ['chrono-rewind', 'clock-warp', 'lightning'],
    ['gear', 'lightning-seg', 22, 'swirl', 135, 300, 0, 0.92, 5, 12, 600, -8.5, ['#7C3AED', '#06B6D4', '#C4B5FD', '#FFFFFF']], iconOf('temporal-rift', 'lorc/time-trap'), 1.2),
  'catalyst-prism': vfx(['#EC4899', '#06B6D4', '#FFFFFF', '#240E1C'], ['prism-vaporise', 'prism-beam', 'beam'],
    ['prism-tri', 'star4', 24, 'ring', 155, 335, -30, 0.92, 5, 12, 600, 6.5, ['#EC4899', '#F59E0B', '#22C55E', '#06B6D4', '#8B5CF6']], iconOf('catalyst-prism', 'delapouite/prism'), 1.25, { rainbow: true }),
  'encore-mask': vfx(['#BE123C', '#FBBF24', '#FFFBEB', '#220E14'], ['mirror-fracture', 'orbit-cross', 'ribbon'],
    ['confetti', 'star4', 24, 'fountain', 145, 325, 150, 0.94, 5, 12, 660, 7.5, ['#BE123C', '#FBBF24', '#FB7185', '#FFFDF5']], iconOf('encore-mask', 'delapouite/theater-curtains'), 1.25),
  // ═══ CHAINS: ECHOES & LINKS (7 weapons) ═══════════════════════════════════
  'echo-stone': vfx(['#8B5CF6', '#E879F9', '#FAF5FF', '#1B112E'], ['echo-ripple', 'garlic-nova', 'pulse'],
    ['star4', 'bubble', 20, 'ring', 135, 285, 0, 0.92, 5, 12, 560, 4.5, ['#8B5CF6', '#E879F9', '#C4B5FD', '#FFFFFF']], iconOf('echo-stone', 'lorc/echo-ripples'), 1.15),
  'chain-reaction': vfx(['#D946EF', '#38BDF8', '#FDF4FF', '#240E29'], ['echo-ripple', 'sky-lightning', 'lightning'],
    ['star4', 'lightning-seg', 24, 'radial', 185, 385, 0, 0.9, 5, 13, 540, 8, ['#D946EF', '#38BDF8', '#FACC15', '#FFFFFF']], iconOf('chain-reaction', 'lorc/lightning-branches'), 1.25),
  'cascade-core': vfx(['#F97316', '#A855F7', '#FEF3C7', '#24121C'], ['echo-ripple', 'inferno-wave', 'ribbon'],
    ['ember', 'star4', 22, 'ring', 145, 315, -120, 0.92, 5, 12, 600, 5.5, ['#F97316', '#A855F7', '#FDE047', '#EF4444']], iconOf('cascade-core', 'lorc/fire-ring'), 1.2),
  connector: vfx(['#6366F1', '#A5B4FC', '#EEF2FF', '#13142B'], ['chain-yank', 'chain-harpoon', 'chain'],
    ['chain-link', 'lightning-seg', 18, 'radial', 140, 295, 120, 0.92, 5, 12, 540, 6, ['#6366F1', '#A5B4FC', '#38BDF8', '#FFFFFF']], iconOf('connector', 'lorc/chained-heart'), 1.1),
  'web-weaver': vfx(['#A855F7', '#E2E8F0', '#FAF5FF', '#1C112B'], ['chain-yank', 'chain-harpoon', 'ribbon'],
    ['spark', 'chain-link', 18, 'swirl', 115, 260, 25, 0.93, 4, 11, 560, 5, ['#A855F7', '#E2E8F0', '#C4B5FD', '#FFFFFF']], iconOf('web-weaver', 'lorc/cobweb'), 1.05),
  'neural-network': vfx(['#06B6D4', '#A3E635', '#ECFEFF', '#0B1E26'], ['chain-yank', 'ricochet-bolt', 'lightning'],
    ['lightning-seg', 'chain-link', 22, 'radial', 175, 365, 0, 0.9, 5, 12, 520, 7.5, ['#06B6D4', '#A3E635', '#38BDF8', '#FFFFFF']], iconOf('neural-network', 'lorc/brainstorm'), 1.2),
  'echo-chamber': vfx(['#3B82F6', '#67E8F9', '#EFF6FF', '#0F1B33'], ['chrono-rewind', 'chain-harpoon', 'pulse'],
    ['note', 'chain-link', 18, 'ring', 120, 265, -35, 0.93, 5, 12, 600, 3, ['#3B82F6', '#67E8F9', '#93C5FD', '#FFFFFF']], iconOf('echo-chamber', 'lorc/linked-rings'), 1.1),
  // ═══ FREE-PLAY BONUS WEAPONS ══════════════════════════════════════════════
  'sympathetic-flames': vfx(['#E11D48', '#7C3AED', '#FEF08A', '#240C18'], ['chain-yank', 'inferno-wave', 'chain'],
    ['ember', 'chain-link', 22, 'fountain', 110, 270, -145, 0.93, 5, 12, 620, 4.5, ['#E11D48', '#F97316', '#7C3AED', '#FEF08A']], 'lorc/fire-ring', 1.15),
};

/** Resolve the Dopamine Max visual profile for any weapon ID (falls back cleanly to default). */
export const resolveWeaponDopamineProfile = (weaponId: string | null | undefined): WeaponVfxProfile =>
  (weaponId ? WEAPON_DOPAMINE_PROFILES[weaponId] : undefined) ?? DEFAULT_WEAPON_DOPAMINE_PROFILE;
