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
  evalInfernoBurnFraction,
  ICON_STAMP_BREAK_SHIFT_T,
  mapBreakProgress,
  type DopamineCardDestructionProps,
} from './DopamineCardDestruction';
export {
  ACT1_ICON_STAMP_MS,
  TOP_ICON_STAMP_MS,
  TOP_ICON_STAMP_PHASES,
  WEAPON_ICON_STAMP_PHASES,
  WeaponIconStamp,
  type WeaponIconStampProps,
  type WeaponIconStampVariant,
} from './WeaponIconStamp';
export {
  ACT1_EXPLOSION_DELAY_MS,
  buildDopamineBursts,
  compareBeatDominance,
  dominantBeatForSlot,
  DopamineMaxLayer,
  extractBeatSourceIds,
  FOE_OR_SOUR_EVENT_TYPES,
  foeContactEdgeOf,
  hashBeatSeed,
  isFoeOrSourBeat,
  profileForBeat,
  resolveBeatWeaponArtwork,
  resolveSlotDominantBeats,
  slotRectKey,
  weaponStampBeatsOf,
  type DopamineMaxLayerProps,
  type ResolvedWeaponArtwork,
  type SlotDominanceResult,
  type WeaponStampBeat,
} from './DopamineMaxLayer';
export {
  bounceDelta1D,
  bounceSpinSign,
  cardLaunchScaleForDamage,
  clampDestructionMs,
  DESTRUCTION_STYLE_SPECS,
  FINISHING_BLOW_CARD_DAMAGE_MULT,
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
  ALL_ATLAS_PARTICLE_SHAPES,
  ALL_PARTICLE_GEOMETRIES,
  ALL_WEAPON_PARTICLE_SHAPES,
  BOARD_SIGNATURES,
  createSeededRng,
  damageCountScale,
  damageDistanceScale,
  damageTtlScale,
  DopamineParticleEngine,
  effectiveVfxDamage,
  ENEMY_IMPACT_MAX_RADIUS_PX,
  ENEMY_IMPACT_MAX_TTL_MS,
  FINISHING_BLOW_VFX_DAMAGE_MULT,
  HOMING_FLIGHT_MAX_MS,
  HOMING_FLIGHT_MIN_MS,
  HOMING_SCATTER_RATIO,
  MAX_EFFECT_TTL_MS,
  MAX_HIGH_DAMAGE_TTL_MS,
  MAX_LIVE_PARTICLES,
  MAX_MEGA_LIVE_PARTICLES,
  MEGA_DAMAGE_THRESHOLD,
  PARTICLE_SHAPES,
  type EnginePerfMetrics,
  type HomingFlightState,
  type LiveEnemyImpactRing,
  type LiveParticle,
  type LiveParticleKind,
} from './particleEngine';
export {
  CARD_DESTRUCTION_STYLES,
  FLIGHT_PATH_KINDS,
  PAPER_FLIP_MODES,
  PARTICLE_BURST_PATTERNS,
  TETHER_STYLES,
  type BoardSignatureKind,
  type CardDestructionStyle,
  type DopamineBurstPayload,
  type DopamineCanvasProps,
  type FlightPathKind,
  type PaperFlipMode,
  type ParticleBurstPattern,
  type ParticleShape,
  type Point,
  type Rect,
  type StageAllyVolleyPayload,
  type TetherStyle,
  type WeaponParticleSpec,
  type WeaponVfxProfile,
} from './types';
export {
  DEFAULT_WEAPON_DOPAMINE_PROFILE,
  resolveWeaponDopamineProfile,
  WEAPON_DOPAMINE_PROFILES,
} from './weaponProfiles';
