/**
 * Unified deferred gameplay & secondary-modal chunk (`deferredBundle`).
 *
 * Expo Metro's web chunk serializer hoists any module shared by >= 2 async
 * chunks into `/__common.js` and adds `/__common.js` to `entry.js`'s synchronous
 * `<script>` tags on `/`. Consolidating the overlapping gameplay modes,
 * battle/FX screens, and heavy modals behind this single async boundary keeps
 * their entire shared graph (combat engine UI, cards, FX layers, armory/skill
 * cards, replay theater, feedback decks, summit studio) completely out of
 * cold-boot `/` JS while letting idle prefetch warm everything in one request.
 *
 * Truly isolated leaf chunks (`StyleStoreModal`, `AudioStudio`,
 * `threeRenderersBundle`) stay in their own separate async chunks.
 */
export { default as AdventureMode } from '@/adventure/AdventureMode';
export { default as AdventureRun } from '@/adventure/components/AdventureRun';
export { default as BattleDamageStory } from '@/adventure/components/BattleDamageStory';
export { default as Camp } from '@/adventure/components/Camp';
export { default as CritterGallery } from '@/adventure/components/CritterGallery';
export { default as FieldGuide } from '@/adventure/components/FieldGuide';
export { default as StoryEndingModal } from '@/adventure/components/StoryEndingModal';
export { default as UnlockReveal } from '@/adventure/components/UnlockReveal';
export { GearBelt } from '@/adventure/fx/GearBelt';
export { default as SpireMode } from '@/spire/components/SpireMode';
export { default as PrismMode } from '@/prism/components/PrismMode';
export { default as FreePlayMode } from '@/components/FreePlayMode';
export { default as LeaderboardModal } from '@/social/components/LeaderboardModal';
export { default as ReplayTheaterModal } from '@/social/components/ReplayTheaterModal';
export { default as SharedReplayLandingModal } from '@/social/components/SharedReplayLandingModal';
export { applyCopiedBuild } from '@/social/copyBuild';
export { RewardsSummitStudioView } from '@/dev/RewardsSummitStudioView';
export { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
export { FxFeedbackDeckScreen } from '@/feedback/components/FxFeedbackDeckScreen';
export { ItemFeedbackModal } from '@/feedback/components/ItemFeedbackModal';
export { lookupFeedbackItem } from '@/feedback/catalog';
