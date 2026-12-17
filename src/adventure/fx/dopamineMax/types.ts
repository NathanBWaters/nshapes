/**
 * Shared vocabulary for TrioEvo' "Dopamine Max" 2D VFX engine.
 *
 * Pure data contracts linking the 60 weapon/event profiles, the physical
 * card-destruction choreographer, and the Canvas2D/Native particle & board
 * signature renderer.
 */
import type { IconName } from '@/components/Icon';
import type { Point, Rect } from '../types';

export type { IconName, Point, Rect };

/** 16 bespoke physical card-destruction choreographies. */
export type CardDestructionStyle =
  | 'slice-diagonal'
  | 'shatter-blast'
  | 'prism-vaporise'
  | 'inferno-char'
  | 'pinball-ricochet'
  | 'frost-shatter'
  | 'pinata-confetti'
  | 'chain-yank'
  | 'magnet-collapse'
  | 'mirror-fracture'
  | 'vortex-abyss'
  | 'coin-mint'
  | 'chrono-rewind'
  | 'echo-ripple'
  | 'sonic-bass'
  | 'botanical-bloom';

export const CARD_DESTRUCTION_STYLES: readonly CardDestructionStyle[] = [
  'slice-diagonal',
  'shatter-blast',
  'prism-vaporise',
  'inferno-char',
  'pinball-ricochet',
  'frost-shatter',
  'pinata-confetti',
  'chain-yank',
  'magnet-collapse',
  'mirror-fracture',
  'vortex-abyss',
  'coin-mint',
  'chrono-rewind',
  'echo-ripple',
  'sonic-bass',
  'botanical-bloom',
] as const;

/** 49 crisp cut-paper vector particle shapes drawn with Sakurai dark-ink outlines (48 weapon shapes + flying torn card shards). */
export type ParticleShape =
  // 24 original shapes
  | 'shard'
  | 'spark'
  | 'ember'
  | 'smoke'
  | 'coin'
  | 'confetti'
  | 'snowflake'
  | 'lightning-seg'
  | 'heart'
  | 'clover'
  | 'star4'
  | 'prism-tri'
  | 'gear'
  | 'sand'
  | 'thorn'
  | 'tar-blob'
  | 'chain-link'
  | 'eye-glint'
  | 'note'
  | 'card-suit'
  | 'feather'
  | 'petal'
  | 'bubble'
  | 'rune'
  // 24 bespoke weapon paper-cutout shapes
  | 'origami-dart'
  | 'star8'
  | 'crescent'
  | 'ribbon-curl'
  | 'stamp-ticket'
  | 'crown-chip'
  | 'key-bit'
  | 'flame-tongue'
  | 'bolt-chevron'
  | 'puzzle-tab'
  | 'mask-half'
  | 'tag-pennant'
  | 'ice-crystal'
  | 'rust-flake'
  | 'seed-pod'
  | 'pebble-chip'
  | 'shield-chip'
  | 'broken-heart'
  | 'soul-wisp'
  | 'lens-ring'
  | 'hourglass-chip'
  | 'wave-arc'
  | 'web-knot'
  | 'spark-fuse'
  // Flying torn card shards
  | 'card-shard';

/** 18 Vampire-Survivors-inspired multi-stage board signature effects. */
export type BoardSignatureKind =
  | 'blast-crater'
  | 'prism-beam'
  | 'sky-lightning'
  | 'ricochet-bolt'
  | 'inferno-wave'
  | 'katana-slash'
  | 'garlic-nova'
  | 'orbit-cross'
  | 'chain-harpoon'
  | 'magnet-field'
  | 'frost-nova'
  | 'gold-fountain'
  | 'clock-warp'
  | 'pinata-burst'
  | 'spotlight-lock'
  | 'abyss-vortex'
  | 'sacred-halo'
  | 'vine-lash';

/** 6 Belt-to-Board causal weapon tether styles connecting HUD source to cards. */
export type TetherStyle = 'beam' | 'arc' | 'lightning' | 'chain' | 'ribbon' | 'pulse';

export const TETHER_STYLES: readonly TetherStyle[] = [
  'beam',
  'arc',
  'lightning',
  'chain',
  'ribbon',
  'pulse',
] as const;

/** 24 directional launch choreographies for a weapon's particle emitter. */
export type ParticleBurstPattern =
  | 'radial'
  | 'fountain'
  | 'slash'
  | 'swirl'
  | 'rain'
  | 'ring'
  | 'fan-cone'
  | 'cross-slash'
  | 'twin-spiral'
  | 'prism-split'
  | 'card-flick'
  | 'ricochet-stream'
  | 'implode-burst'
  | 'geyser-mortar'
  | 'orbital-release'
  | 'whip-line'
  | 'domino-wave'
  | 'firework-crown'
  | 'seismic-ripple'
  | 'lightning-fork'
  | 'bloom-petals'
  | 'snowdrift-puff'
  | 'clock-spokes'
  | 'cluster-buckshot';

export const PARTICLE_BURST_PATTERNS: readonly ParticleBurstPattern[] = [
  'radial',
  'fountain',
  'slash',
  'swirl',
  'rain',
  'ring',
  'fan-cone',
  'cross-slash',
  'twin-spiral',
  'prism-split',
  'card-flick',
  'ricochet-stream',
  'implode-burst',
  'geyser-mortar',
  'orbital-release',
  'whip-line',
  'domino-wave',
  'firework-crown',
  'seismic-ripple',
  'lightning-fork',
  'bloom-petals',
  'snowdrift-puff',
  'clock-spokes',
  'cluster-buckshot',
] as const;

/** 16 aerodynamic in-flight paper trajectories executed as zero-alloc SoA opcodes. */
export type FlightPathKind =
  | 'ballistic-tumble'
  | 'paper-glide'
  | 'leaf-flutter'
  | 'corkscrew-helix'
  | 'boomerang-arc'
  | 'whip-snap'
  | 'vortex-orbit'
  | 'implode-snap'
  | 'zigzag-jolt'
  | 'buoyant-drift'
  | 'rubber-hop'
  | 'stall-drop'
  | 'pendulum-sway'
  | 'pulse-accordion'
  | 'prism-refract'
  | 'firework-split';

export const FLIGHT_PATH_KINDS: readonly FlightPathKind[] = [
  'ballistic-tumble',
  'paper-glide',
  'leaf-flutter',
  'corkscrew-helix',
  'boomerang-arc',
  'whip-snap',
  'vortex-orbit',
  'implode-snap',
  'zigzag-jolt',
  'buoyant-drift',
  'rubber-hop',
  'stall-drop',
  'pendulum-sway',
  'pulse-accordion',
  'prism-refract',
  'firework-split',
] as const;

/** 6 3D paper-in-air tumble & foreshortening axes applied to pre-rendered atlas quads. */
export type PaperFlipMode =
  | 'tumble-y'
  | 'coin-x'
  | 'flutter-rock'
  | 'bank-align'
  | 'spin-flat'
  | 'breathe-pop';

export const PAPER_FLIP_MODES: readonly PaperFlipMode[] = [
  'tumble-y',
  'coin-x',
  'flutter-rock',
  'bank-align',
  'spin-flat',
  'breathe-pop',
] as const;

export interface WeaponParticleSpec {
  primary: ParticleShape;
  secondary?: ParticleShape;
  tertiary?: ParticleShape;
  count: number;
  pattern: ParticleBurstPattern;
  speedMin: number;
  speedMax: number;
  gravity: number;
  drag?: number;
  sizeMin: number;
  sizeMax: number;
  ttlMs: number;
  spinSpeed?: number;
  palette?: readonly string[];
  /** Optional in-flight aerodynamic paper trajectory (defaults to `'ballistic-tumble'` or `'vortex-orbit'` for swirl). */
  path?: FlightPathKind;
  /** Optional 3D paper-flip tumble axis (defaults per shape for tactile paper feel). */
  flipMode?: PaperFlipMode;
  /** Lateral aerodynamic paper flutter amplitude (px/s, 0..80). */
  flutterAmp?: number;
  /** Lateral flutter oscillation frequency (rad/s, 4..20). */
  flutterFreq?: number;
  /** Bounce restitution on viewport edges & mid-air paper collisions (`0.42..0.96`, default `0.78`). */
  restitution?: number;
  /** Per-particle wave emission stagger span (`0..110` ms). */
  waveStaggerMs?: number;
  /** If true, bursts mid-air at ~42% TTL into 2–3 micro paper scraps. */
  secondaryPop?: boolean;
  /** Optional signed scalar steering parameter (helix/refract/boomerang bias). */
  pathParam?: number;
}

export interface WeaponVfxProfile {
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  destruction: CardDestructionStyle;
  signature: BoardSignatureKind;
  tether: TetherStyle;
  particles: WeaponParticleSpec;
  icon?: IconName;
  intensity?: number;
  slashAngleDeg?: number;
  rainbow?: boolean;
}

export type VfxColors = readonly [primary: string, secondary: string, core: string, ink: string];
export type VfxChoreo = readonly [CardDestructionStyle, BoardSignatureKind, TetherStyle];
export type VfxParticleTuple = readonly [
  primary: ParticleShape,
  secondary: ParticleShape,
  count: number,
  pattern: ParticleBurstPattern,
  speedMin: number,
  speedMax: number,
  gravity: number,
  drag: number,
  sizeMin: number,
  sizeMax: number,
  ttlMs: number,
  spinSpeed: number,
  palette: readonly string[],
];
export interface VfxExtras {
  slashAngleDeg?: number;
  rainbow?: boolean;
  tertiary?: ParticleShape;
  path?: FlightPathKind;
  flipMode?: PaperFlipMode;
  flutterAmp?: number;
  flutterFreq?: number;
  restitution?: number;
  waveStaggerMs?: number;
  secondaryPop?: boolean;
  pathParam?: number;
}

/** Compact typed constructor for a WeaponVfxProfile producing identical runtime objects. */
export const vfx = (
  [primaryColor, secondaryColor, coreColor, inkColor]: VfxColors,
  [destruction, signature, tether]: VfxChoreo,
  [
    primary, secondary, count, pattern,
    speedMin, speedMax, gravity, drag,
    sizeMin, sizeMax, ttlMs, spinSpeed, palette,
  ]: VfxParticleTuple,
  icon: IconName,
  intensity: number,
  opts?: VfxExtras,
): WeaponVfxProfile => ({
  primaryColor,
  secondaryColor,
  coreColor,
  inkColor,
  destruction,
  signature,
  tether,
  particles: {
    primary, secondary, count, pattern,
    speedMin, speedMax, gravity, drag,
    sizeMin, sizeMax, ttlMs, spinSpeed, palette,
    ...(opts?.tertiary !== undefined ? { tertiary: opts.tertiary } : {}),
    ...(opts?.path !== undefined ? { path: opts.path } : {}),
    ...(opts?.flipMode !== undefined ? { flipMode: opts.flipMode } : {}),
    ...(opts?.flutterAmp !== undefined ? { flutterAmp: opts.flutterAmp } : {}),
    ...(opts?.flutterFreq !== undefined ? { flutterFreq: opts.flutterFreq } : {}),
    ...(opts?.restitution !== undefined ? { restitution: opts.restitution } : {}),
    ...(opts?.waveStaggerMs !== undefined ? { waveStaggerMs: opts.waveStaggerMs } : {}),
    ...(opts?.secondaryPop !== undefined ? { secondaryPop: opts.secondaryPop } : {}),
    ...(opts?.pathParam !== undefined ? { pathParam: opts.pathParam } : {}),
  },
  icon,
  intensity,
  ...(opts?.slashAngleDeg !== undefined ? { slashAngleDeg: opts.slashAngleDeg } : {}),
  ...(opts?.rainbow !== undefined ? { rainbow: opts.rainbow } : {}),
});

export interface DopamineBurstPayload {
  id: string;
  profile: WeaponVfxProfile;
  sourcePoint: Point | null;
  slotRects: Rect[];
  targetPoint: Point | null;
  boardRect: Rect | null;
  step: number;
  bigTier: number;
  isLeadSet: boolean;
  isRainbow: boolean;
  delayMs: number;
  /**
   * Optional Act-1 → Act-2 handoff delay (ms) before board signature + explosion
   * particles erupt so the Act-1 Weapon Icon Stamp reads clearly on the card first.
   * Set to `85` ms on non-lead player weapon procs with `profile.icon`; `0` on
   * foe/sour moves and lead Set throws.
   */
  explosionDelayMs?: number;
  /**
   * Act-3 enemy contact target (`{ x: foe.x + foe.w * 0.16, y: foe.y + foe.h * 0.46 }`)
   * for every player weapon/item/passive proc. Null ONLY for foe/sour moves or when
   * the `foe` anchor is absent.
   */
  homingTargetPoint?: Point | null;
  /**
   * Number of weapon-specific particles that break away from Act 2's card explosion
   * and streak along curved Bézier arcs into `homingTargetPoint` (typically 6–10).
   */
  homingCount?: number;
  /** Actual damage dealt by this beat (`0` for utility/non-damage procs). Drives logarithmic ballistics & TTL scaling. */
  damage?: number;
  /** True when this beat is the highest-damage effect taking charge of its slot(s); false if superseded on every slot. */
  isDominantOnSlot?: boolean;
  /** Optional card destruction override for torn flying card shards (defaults to `profile.destruction`). */
  cardDestruction?: CardDestructionStyle;
  /** True for foe attacks or sour drawbacks (suppresses player torn card shards). */
  isFoeOrSour?: boolean;
  /** True when part of a battle-winning finishing blow (simulates 2× VFX damage weight). */
  isFinishingBlow?: boolean;
  /** When true, explosion particles & torn card shards bounce off all four viewport edges. */
  edgeBounce?: boolean;
  /** Optional upper cap (ms) on the board signature TTL (used by rapid staggered domino blasts & wildfire waves). */
  signatureTtlMs?: number;
  /** Optional origin point of the preceding burning card so wildfire flame tendrils visibly leap card-to-card. */
  bridgeFrom?: Point | null;
  /** Marks the crowning finale card of a rising wildfire wave for an extra-tall blaze plume. */
  isWildfireFinale?: boolean;
  seed: number;
}

export interface StageAllyVolleyPayload {
  id: string;
  profile: WeaponVfxProfile;
  /** Launch center on the attacking ally's character at the top stage. */
  origin: Point;
  /** Impact contact edge on the enemy at the top stage. */
  target: Point;
  /** Upper vertical bound of the top stage corridor (below Boss HP bar). */
  stageTopY: number;
  /** Lower vertical bound of the top stage corridor (strictly above weapon belt & card board). */
  stageBottomY: number;
  /** Number of corresponding particles in this volley (typically 5–8). */
  count: number;
  isRainbow: boolean;
  isBig: boolean;
  /** Lead arrival time (ms) — Boss HP bar drops & foe flinches on this exact frame. */
  leadFlightMs: number;
  /** Max arrival time (ms) for trailing particles in the stream. */
  maxFlightMs: number;
  seed: number;
}

export interface DopamineCanvasProps {
  bursts: readonly DopamineBurstPayload[];
  /** Optional Co-Op stage-only ally particle volleys arcing from ally avatars to the enemy (never touching the board). */
  allyVolleys?: readonly StageAllyVolleyPayload[];
  width: number;
  height: number;
  active: boolean;
  reduced: boolean;
  /** Optional screen-edge bounce physics toggle for particles & torn card shards. */
  edgeBounce?: boolean;
}
