/**
 * Re-export facade keeping weapon & event profiles aligned with `types.ts`.
 */
import {
  CARD_DESTRUCTION_STYLES,
  FLIGHT_PATH_KINDS,
  PAPER_FLIP_MODES,
  PARTICLE_BURST_PATTERNS,
  TETHER_STYLES,
  type BoardSignatureKind,
  type CardDestructionStyle,
  type FlightPathKind,
  type IconName,
  type PaperFlipMode,
  type ParticleBurstPattern,
  type ParticleShape,
  type TetherStyle,
  type WeaponParticleSpec,
  type WeaponVfxProfile,
} from './types';
import { BOARD_SIGNATURES } from './particleEngine';
import { ALL_WEAPON_PARTICLE_SHAPES } from './weaponShapes';

export const ALL_DESTRUCTION_STYLES = CARD_DESTRUCTION_STYLES;
export const ALL_PARTICLE_SHAPES = ALL_WEAPON_PARTICLE_SHAPES;
export const ALL_BOARD_SIGNATURES = BOARD_SIGNATURES;
export const ALL_TETHER_STYLES = TETHER_STYLES;
export const ALL_BURST_PATTERNS = PARTICLE_BURST_PATTERNS;
export const ALL_EXTENDED_BURST_PATTERNS = PARTICLE_BURST_PATTERNS;
export const ALL_FLIGHT_PATHS = FLIGHT_PATH_KINDS;
export const ALL_PAPER_FLIP_MODES = PAPER_FLIP_MODES;

export type {
  BoardSignatureKind,
  CardDestructionStyle,
  FlightPathKind,
  IconName,
  PaperFlipMode,
  ParticleBurstPattern,
  ParticleShape,
  TetherStyle,
  WeaponParticleSpec,
  WeaponVfxProfile,
};
