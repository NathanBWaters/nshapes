/** Central code-split component registry (keeps literal `() => import(...)` for Metro & Jest). */
import { lazySplit, lazySplitNamed } from './lazySplit';

export const LazyFeedbackDeckScreen = lazySplitNamed(() => import('@/feedback/components/FeedbackDeckScreen'), 'FeedbackDeckScreen');

export const LazySettingsSheet = lazySplitNamed(() => import('@/components/SettingsSheet'), 'SettingsSheet');
export const LazyStyleStoreModal = lazySplit(() => import('@/components/wardrobe/StyleStoreModal'));
export const LazyAudioStudio = lazySplitNamed(() => import('@/components/audio-studio/AudioStudio'), 'AudioStudio');
export const LazyLabMode = lazySplitNamed(() => import('@/lab/LabMode'), 'LabMode');

