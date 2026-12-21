/** Central code-split component & deferred helper registry (keeps literal `() => import(...)` for Metro & Jest). */
import { lazyModuleLoader, lazySplit, lazySplitNamed } from './lazySplit';

export const deferredBundleLoader = lazyModuleLoader(() => import('./deferredBundle'));

export const LazyAdventureMode = lazySplitNamed(() => import('./deferredBundle'), 'AdventureMode');
export const LazyAdventureRun = lazySplitNamed(() => import('./deferredBundle'), 'AdventureRun');
export const LazyBattleDamageStory = lazySplitNamed(() => import('./deferredBundle'), 'BattleDamageStory');
export const LazyCamp = lazySplitNamed(() => import('./deferredBundle'), 'Camp');
export const LazyCritterGallery = lazySplitNamed(() => import('./deferredBundle'), 'CritterGallery');
export const LazyFieldGuide = lazySplitNamed(() => import('./deferredBundle'), 'FieldGuide');
export const LazyStoryEndingModal = lazySplitNamed(() => import('./deferredBundle'), 'StoryEndingModal');
export const LazyUnlockReveal = lazySplitNamed(() => import('./deferredBundle'), 'UnlockReveal');
export const LazyGearBelt = lazySplitNamed(() => import('./deferredBundle'), 'GearBelt');
export const LazySpireMode = lazySplitNamed(() => import('./deferredBundle'), 'SpireMode');
export const LazyLeaderboardModal = lazySplitNamed(() => import('./deferredBundle'), 'LeaderboardModal');
export const LazyReplayTheaterModal = lazySplitNamed(() => import('./deferredBundle'), 'ReplayTheaterModal');
export const LazySharedReplayLandingModal = lazySplitNamed(() => import('./deferredBundle'), 'SharedReplayLandingModal');
export const LazyRewardsSummitStudioView = lazySplitNamed(() => import('@/dev/RewardsSummitStudioView'), 'RewardsSummitStudioView');
export const LazyFeedbackDeckScreen = lazySplitNamed(() => import('@/feedback/components/FeedbackDeckScreen'), 'FeedbackDeckScreen');
export const LazyFxFeedbackDeckScreen = lazySplitNamed(() => import('@/feedback/components/FxFeedbackDeckScreen'), 'FxFeedbackDeckScreen');
export const LazyItemFeedbackModal = lazySplitNamed(() => import('@/feedback/components/ItemFeedbackModal'), 'ItemFeedbackModal');

export const LazySettingsSheet = lazySplitNamed(() => import('@/components/SettingsSheet'), 'SettingsSheet');
export const LazyStyleStoreModal = lazySplit(() => import('@/components/wardrobe/StyleStoreModal'));
export const LazyAudioStudio = lazySplitNamed(() => import('@/components/audio-studio/AudioStudio'), 'AudioStudio');
export const LazyLabMode = lazySplitNamed(() => import('@/lab/LabMode'), 'LabMode');

export const preloadDeferredBundle = () => { deferredBundleLoader.preload(); };
