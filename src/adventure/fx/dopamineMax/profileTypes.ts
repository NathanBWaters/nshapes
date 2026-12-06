/**
 * Re-export facade keeping weapon & event profiles aligned with `types.ts`.
 */
import {
  CARD_DESTRUCTION_STYLES,
  TETHER_STYLES,
  type BoardSignatureKind,
  type CardDestructionStyle,
  type IconName,
  type ParticleBurstPattern,
  type ParticleShape,
  type TetherStyle,
  type WeaponParticleSpec,
  type WeaponVfxProfile,
} from './types';
import { BOARD_SIGNATURES, PARTICLE_SHAPES } from './particleEngine';

export const ALL_DESTRUCTION_STYLES = CARD_DESTRUCTION_STYLES;
export const ALL_PARTICLE_SHAPES = PARTICLE_SHAPES;
export const ALL_BOARD_SIGNATURES = BOARD_SIGNATURES;
export const ALL_TETHER_STYLES = TETHER_STYLES;
export const ALL_BURST_PATTERNS = ['radial', 'fountain', 'slash', 'swirl', 'rain', 'ring'] as const;

export type {
  BoardSignatureKind,
  CardDestructionStyle,
  IconName,
  ParticleBurstPattern,
  ParticleShape,
  TetherStyle,
  WeaponParticleSpec,
  WeaponVfxProfile,
};
