/** Spotlight Coach System — Type Contracts (built on `guideway`). */
import type { RefObject } from 'react';
import type { FlatList, ScrollView, View } from 'react-native';
import type { Cutout, CutoutShape, TargetRect } from 'guideway';
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';

export type { Cutout, CutoutShape, TargetRect };

export type SpotlightMode = 'lab';
export type SpotlightCategory = 'combat' | 'lab_menu';
export type SpeakerPlacement = 'combat-top-left' | 'menu-bottom-right';
export type StepInteraction = 'pause' | 'tap-target';
export type SpeakerMood = 'idle' | 'curious' | 'victory' | 'anticipation' | 'streak';
export type HandDirection = 'up' | 'down' | 'left' | 'right';

export interface SpotlightStepSpec {
  stepId: string; targetId: string; title: string; body: string;
  badge?: string; icon?: IconName; mood?: SpeakerMood; interaction: StepInteraction;
  /** After the tap: how long the player looks at what it did before the guide moves on. */
  restMs?: number;
  ctaLabel?: string; cutout?: Cutout; handDirection?: HandDirection;
  optional?: boolean; advanceOnUnmount?: boolean; allowFloatingFallback?: boolean;
}

export type SpotlightTourId =
  | 'lab_shop_intro' | 'lab_shop_auto_buy' | 'lab_shop_lock' | 'lab_evo_intro' | 'lab_pinata_auto'
  | 'lab_marked_card' | 'lab_floor_retry' | 'lab_hidden_chest';

export interface SpotlightTourSpec {
  id: SpotlightTourId; category: SpotlightCategory; modes: readonly SpotlightMode[];
  label: string; summary: string; speakerPosition: SpeakerPlacement;
  priority?: number; enabled?: boolean; steps: readonly SpotlightStepSpec[];
}

export interface SpotlightTargetEntry {
  id: string; ref: RefObject<View | null>;
  scrollRef?: RefObject<ScrollView | FlatList<unknown> | null>;
  index?: number; measure?: () => Promise<TargetRect | null>;
}

export interface SpotlightPersistedState { version: 1; seenIds: string[]; disabledAll: boolean; }

export interface TriggerTourOptions {
  force?: boolean;
  /** Re-trigger even if already seen in this session/save, while still respecting `autoEnabled` (dev/E2E gates) and user `disabledAll`. */
  allowReplay?: boolean;
  speaker?: CharacterName;
  speakerPosition?: SpeakerPlacement; when?: () => boolean;
  /** Non-blocking floating tip mode (used in Co-Op so tips never freeze timers or block board taps). */
  nonBlocking?: boolean;
  /** Optional dynamic title/body override for step 0 (e.g. live coin count). */
  titleOverride?: string;
  bodyOverride?: string;
}
