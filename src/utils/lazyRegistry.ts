/**
 * Central registry of code-split React components & deferred helpers.
 *
 * Every consumer imports from this module so Metro sees ONE async chunk edge
 * for `deferredBundle`, ONE isolated leaf chunk for `StyleStoreModal`, and ONE
 * isolated leaf chunk for `AudioStudio` — preventing duplicate-edge hoisting
 * into `/__common.js`.
 */
import { lazyModuleLoader, lazySplit, lazySplitNamed } from './lazySplit';

export const deferredBundleLoader = lazyModuleLoader(() => import('./deferredBundle'));

export const LazyAdventureMode = lazySplitNamed(
  () => import('./deferredBundle'),
  'AdventureMode',
);
export const LazyAdventureRun = lazySplitNamed(
  () => import('./deferredBundle'),
  'AdventureRun',
);
export const LazyBattleDamageStory = lazySplitNamed(
  () => import('./deferredBundle'),
  'BattleDamageStory',
);
export const LazyCamp = lazySplitNamed(
  () => import('./deferredBundle'),
  'Camp',
);
export const LazyCritterGallery = lazySplitNamed(
  () => import('./deferredBundle'),
  'CritterGallery',
);
export const LazyFieldGuide = lazySplitNamed(
  () => import('./deferredBundle'),
  'FieldGuide',
);
export const LazyStoryEndingModal = lazySplitNamed(
  () => import('./deferredBundle'),
  'StoryEndingModal',
);
export const LazyUnlockReveal = lazySplitNamed(
  () => import('./deferredBundle'),
  'UnlockReveal',
);
export const LazyGearBelt = lazySplitNamed(
  () => import('./deferredBundle'),
  'GearBelt',
);
export const LazySpireMode = lazySplitNamed(
  () => import('./deferredBundle'),
  'SpireMode',
);
export const LazyPrismMode = lazySplitNamed(
  () => import('./deferredBundle'),
  'PrismMode',
);
export const LazyFreePlayMode = lazySplitNamed(
  () => import('./deferredBundle'),
  'FreePlayMode',
);
export const LazyLeaderboardModal = lazySplitNamed(
  () => import('./deferredBundle'),
  'LeaderboardModal',
);
export const LazyReplayTheaterModal = lazySplitNamed(
  () => import('./deferredBundle'),
  'ReplayTheaterModal',
);
export const LazySharedReplayLandingModal = lazySplitNamed(
  () => import('./deferredBundle'),
  'SharedReplayLandingModal',
);
export const LazyRewardsSummitStudioView = lazySplitNamed(
  () => import('./deferredBundle'),
  'RewardsSummitStudioView',
);
export const LazyFeedbackDeckScreen = lazySplitNamed(
  () => import('./deferredBundle'),
  'FeedbackDeckScreen',
);
export const LazyFxFeedbackDeckScreen = lazySplitNamed(
  () => import('./deferredBundle'),
  'FxFeedbackDeckScreen',
);
export const LazyItemFeedbackModal = lazySplitNamed(
  () => import('./deferredBundle'),
  'ItemFeedbackModal',
);

/** Isolated leaf chunks (stay out of deferredBundle so modals open immediately on Home). */
export const LazySettingsSheet = lazySplitNamed(
  () => import('@/components/SettingsSheet'),
  'SettingsSheet',
);
export const LazyStyleStoreModal = lazySplit(
  () => import('@/components/wardrobe/StyleStoreModal'),
);
export const LazyAudioStudio = lazySplitNamed(
  () => import('@/components/audio-studio/AudioStudio'),
  'AudioStudio',
);

export const preloadDeferredBundle = () => {
  deferredBundleLoader.preload();
};
