/**
 * Self-contained "Dopamine Max" Weapon Board VFX subsystem.
 *
 * Clean removal boundary: deleting `src/adventure/fx/dopamineMax/` plus the
 * `<DopamineMaxLayer>` / `<DopamineCardDestruction>` hooks in `FxStage.tsx` &
 * `visuals.tsx` and the `DopamineMaxStorage` toggle cleanly removes the mode.
 */
export { DopamineCanvas } from './DopamineCanvas';
export { DopamineCardDestruction, type DopamineCardDestructionProps } from './DopamineCardDestruction';
export { DopamineMaxLayer, extractBeatSourceIds, hashBeatSeed, profileForBeat, type DopamineMaxLayerProps } from './DopamineMaxLayer';
export {
  clampDestructionMs,
  DESTRUCTION_STYLE_SPECS,
  type DestructionMode,
  type DestructionOverlayKind,
  type DestructionStyleSpec,
} from './destructionStyles';
export {
  EVENT_DOPAMINE_PROFILES,
  PASSIVE_DOPAMINE_PROFILES,
  resolveBeatDopamineProfile,
  type DopamineBeatProfileInput,
} from './eventProfiles';
export {
  BOARD_SIGNATURES,
  createSeededRng,
  DopamineParticleEngine,
  MAX_EFFECT_TTL_MS,
  MAX_LIVE_PARTICLES,
  PARTICLE_SHAPES,
} from './particleEngine';
export {
  CARD_DESTRUCTION_STYLES,
  TETHER_STYLES,
  type BoardSignatureKind,
  type CardDestructionStyle,
  type DopamineBurstPayload,
  type DopamineCanvasProps,
  type ParticleBurstPattern,
  type ParticleShape,
  type TetherStyle,
  type WeaponParticleSpec,
  type WeaponVfxProfile,
} from './types';
export {
  DEFAULT_WEAPON_DOPAMINE_PROFILE,
  resolveWeaponDopamineProfile,
  WEAPON_DOPAMINE_PROFILES,
} from './weaponProfiles';
