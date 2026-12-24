export { SPOTLIGHT_CATALOG, SPOTLIGHT_BY_ID } from './catalog';
export {
  SpotlightProvider, useSpotlight, useSpotlightOptional, measureSpotlightEntry,
  type ActiveSpotlightSession, type SpotlightContextValue, type SpotlightProviderProps,
} from './SpotlightContext';
export { SpotlightAppProvider, type SpotlightAppProviderProps } from './SpotlightAppProvider';
export {
  SpotlightTarget, useSpotlightTarget,
  type SpotlightTargetProps, type UseSpotlightTargetOptions,
} from './SpotlightTarget';
export { SpotlightOverlay } from './SpotlightOverlay';
export { default as PointingHand } from './PointingHand';
export { SpotlightStorage, SPOTLIGHT_STORAGE_KEY, sanitizeSpotlightState } from './storage';
export {
  DEFAULT_CUTOUT, buildRoundedRectSubpath, buildSpotlightSvgPath, computeScrimBands,
  padTargetRect, resolveCutoutRadius, resolveDialogueDock, resolveHandPlacement,
  type DialogueDockLayout, type HandPlacement, type SafeInsets, type ScreenSize, type ScrimBands,
} from './geometry';
export type {
  Cutout, CutoutShape, HandDirection, SpeakerMood, SpeakerPlacement, SpotlightCategory, SpotlightMode,
  SpotlightPersistedState, SpotlightStepSpec, SpotlightTargetEntry, SpotlightTourId, SpotlightTourSpec,
  StepInteraction, TargetRect, TriggerTourOptions,
} from './types';
