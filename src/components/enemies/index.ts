export { EnemyAvatar } from './EnemyAvatar';
export type { EnemyAvatarProps, EnemyAvatarReactionEvent } from './EnemyAvatar';
export {
  AlienStandeeRig,
  ALIEN_HIT_IMPULSE,
  isAlienDefeatedState,
  resolveAlienBaselinePose,
  resolveAlienPoseSource,
} from './AlienStandeeRig';
export type { AlienStandeeRigProps } from './AlienStandeeRig';
export { AlienCodeMotionLayer, resolvePlaneEffects } from './AlienCodeMotionLayer';
export type { AlienCodeMotionLayerProps } from './AlienCodeMotionLayer';
export {
  ALIEN_CODE_MOTION_EFFECTS,
  ALIEN_DAMAGE_THRESHOLDS,
  ALIEN_DAMAGE_TIER_RANK,
  ALIEN_HIT_HOLD_MS,
  ALIEN_POSE_KEYS,
  alienHitPoseForTier,
  alienHitTierFromLegacyHitTier,
  getAlienHitPose,
  getAlienHitTier,
  normalizeAlienCodeMotionEffect,
  normalizeAlienCodeMotionLayers,
} from './alienEnemyTypes';
export type {
  AlienBrainTier,
  AlienCodeMotionEffect,
  AlienDamageTier,
  AlienHitPoseKey,
  AlienManifestEntryLike,
  AlienPoseAssets,
  AlienPoseKey,
  AlienStandeeVariant,
  AlienVisualProfile,
  PartialAlienPoseAssets,
} from './alienEnemyTypes';
export {
  ALIEN_MANIFEST_LEGACY_ALIASES,
  ALIEN_MANIFEST_PROFILES,
} from './alienEnemyProfiles';
export {
  ALL_ALIEN_MANIFEST_SLUGS,
  clearRuntimeAlienRegistryForTest,
  getAlienPoseAssets,
  getAlienVisualProfile,
  hasAlienEnemyAssets,
  prefetchAlienEnemyAssets,
  registerAlienAssets,
  registerAlienLegacyAliases,
  registerAlienManifest,
  registerAlienProfiles,
  toAlienSlug,
} from './alienEnemyRegistry';
