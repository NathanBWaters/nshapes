/**
 * Shared vocabulary for NShapes' "Dopamine Max" 2D VFX engine.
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

/** 24 crisp vector particle shapes drawn with Sakurai dark-ink outlines. */
export type ParticleShape =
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
  | 'rune';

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

/** Directional launch choreography for a weapon's particle emitter. */
export type ParticleBurstPattern = 'radial' | 'fountain' | 'slash' | 'swirl' | 'rain' | 'ring';

export interface WeaponParticleSpec {
  primary: ParticleShape;
  secondary?: ParticleShape;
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
  seed: number;
}

export interface DopamineCanvasProps {
  bursts: readonly DopamineBurstPayload[];
  width: number;
  height: number;
  active: boolean;
  reduced: boolean;
}
