/**
 * Self-contained "Dopamine Max" Weapon Board VFX subsystem.
 *
 * Clean removal boundary: deleting `src/adventure/fx/dopamineMax/` plus the
 * `<DopamineMaxLayer>` / `<DopamineCardDestruction>` hooks in `FxStage.tsx` &
 * `visuals.tsx` and the `DopamineMaxStorage` toggle cleanly removes the mode.
 */
export { DopamineCanvas } from './DopamineCanvas';
export {
  CARD_ICON_STAMP_MS,
  DopamineCardDestruction,
  ICON_STAMP_BREAK_SHIFT_T,
  mapBreakProgress,
  type DopamineCardDestructionProps,
} from './DopamineCardDestruction';
export {
  ACT1_ICON_STAMP_MS,
  WEAPON_ICON_STAMP_PHASES,
  WeaponIconStamp,
  type WeaponIconStampProps,
} from './WeaponIconStamp';
export {
  ACT1_EXPLOSION_DELAY_MS,
  buildDopamineBursts,
  DopamineMaxLayer,
  extractBeatSourceIds,
  FOE_OR_SOUR_EVENT_TYPES,
  foeContactEdgeOf,
  hashBeatSeed,
  isFoeOrSourBeat,
  profileForBeat,
  weaponStampBeatsOf,
  type DopamineMaxLayerProps,
  type WeaponStampBeat,
} from './DopamineMaxLayer';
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
  ENEMY_IMPACT_MAX_RADIUS_PX,
  ENEMY_IMPACT_MAX_TTL_MS,
  HOMING_FLIGHT_MAX_MS,
  HOMING_FLIGHT_MIN_MS,
  HOMING_SCATTER_RATIO,
  MAX_EFFECT_TTL_MS,
  MAX_LIVE_PARTICLES,
  PARTICLE_SHAPES,
  type HomingFlightState,
  type LiveEnemyImpactRing,
  type LiveParticle,
  type LiveParticleKind,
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
  type Point,
  type Rect,
  type TetherStyle,
  type WeaponParticleSpec,
  type WeaponVfxProfile,
} from './types';
export {
  DEFAULT_WEAPON_DOPAMINE_PROFILE,
  resolveWeaponDopamineProfile,
  WEAPON_DOPAMINE_PROFILES,
} from './weaponProfiles';
