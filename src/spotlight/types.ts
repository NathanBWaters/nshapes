/** Spotlight Coach System — Type Contracts (built on `guideway`). */
import type { RefObject } from 'react';
import type { FlatList, ScrollView, View } from 'react-native';
import type { Cutout, CutoutShape, StepDefinition, TargetRect } from 'guideway';
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';

export type { Cutout, CutoutShape, TargetRect };

export type SpotlightMode = 'adventure' | 'spire' | 'lab';
export type SpotlightCategory = 'combat' | 'adventure_menu' | 'spire_menu' | 'lab_menu';
export type SpeakerPlacement = 'combat-top-left' | 'menu-bottom-right';
export type StepInteraction = 'pause' | 'tap-target';
export type SpeakerMood = 'idle' | 'curious' | 'victory' | 'anticipation' | 'streak';
export type HandDirection = 'up' | 'down' | 'left' | 'right';

export interface SpotlightStepSpec {
  stepId: string; targetId: string; title: string; body: string;
  badge?: string; icon?: IconName; mood?: SpeakerMood; interaction: StepInteraction;
  ctaLabel?: string; cutout?: Cutout; handDirection?: HandDirection;
  optional?: boolean; advanceOnUnmount?: boolean; allowFloatingFallback?: boolean;
}

export type SpotlightTourId =
  | 'combat_first_battle' | 'combat_hearts_and_goals' | 'combat_weapon_belt'
  | 'combat_counter_bar' | 'combat_counter_specific' | 'combat_pinata_card'
  | 'combat_marked_cards' | 'combat_gold_card' | 'combat_power_holo_card'
  | 'combat_wild_card' | 'combat_hazard_face_down' | 'combat_hazard_bomb'
  | 'combat_hazard_armor' | 'combat_hazard_dud' | 'combat_snare_card'
  | 'combat_shading_surge' | 'combat_evolution_charging' | 'combat_evolution_ignited'
  | 'combat_swap_triggered'
  | 'combat_hints' | 'combat_sacrifice_redraw' | 'combat_score_equation'
  | 'combat_score_modal' | 'combat_inactivity_bar' | 'combat_passives_hud'
  | 'adv_map_intro' | 'adv_camp_nudge' | 'adv_camp_forced_map' | 'adv_camp_forced_reforce'
  | 'adv_camp_forced_hub' | 'adv_camp_forced_workshop' | 'adv_level_preview'
  | 'adv_preview_rainbow_swap'
  | 'adv_camp_hub' | 'adv_camp_fighters'
  | 'adv_bounty_board' | 'adv_armory_and_evolutions' | 'adv_armory_evolutions'
  | 'adv_swap_lenses_intro'
  | 'adv_weapon_filters' | 'adv_workshop_upgrades' | 'spire_setup_intro' | 'spire_map_intro'
  | 'spire_reward_draft' | 'spire_shop_intro' | 'spire_campfire_intro'
  | 'spire_build_evolutions' | 'spire_encounter_preview' | 'spire_mystery_event'
  | 'spire_treasure_vault'
  | 'lab_shop_intro' | 'lab_evo_intro' | 'lab_pinata_auto'
  | 'lab_marked_card' | 'lab_floor_retry' | 'lab_hidden_chest';

export interface SpotlightTourSpec {
  id: SpotlightTourId; category: SpotlightCategory; modes: readonly SpotlightMode[];
  label: string; summary: string; speakerPosition: SpeakerPlacement;
  priority?: number; enabled?: boolean; steps: readonly SpotlightStepSpec[];
}

export interface ResolvedSpotlightStep extends StepDefinition { spec: SpotlightStepSpec; tourId: string; }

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
  /** Optional dynamic title/body override for step 0 (e.g. live coin count on Camp re-force tour). */
  titleOverride?: string;
  bodyOverride?: string;
}
