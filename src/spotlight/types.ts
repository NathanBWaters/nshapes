/**
 * Spotlight Coach System — Type Contracts
 *
 * Built on top of `guideway`'s tour state machine (`tourReducer`, `TourDefinition`,
 * `StepDefinition`, `TargetRect`, `Cutout`) so adding, editing, or removing any
 * guided spotlight walkthrough in NShapes is a single declarative entry in
 * `src/spotlight/catalog.ts`.
 */
import type { RefObject } from 'react';
import type { FlatList, ScrollView, View } from 'react-native';
import type { Cutout, CutoutShape, StepDefinition, TargetRect } from 'guideway';
import type { CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';

export type { Cutout, CutoutShape, TargetRect };

export type SpotlightMode = 'adventure' | 'spire';

export type SpotlightCategory = 'combat' | 'adventure_menu' | 'spire_menu';

/**
 * Where the speaker portrait & speech card anchor:
 * - `combat-top-left`: board is out (`AdventureRun`) — character stays in the top-left.
 * - `menu-bottom-right`: menu/hub screen — character appears in the bottom-right.
 */
export type SpeakerPlacement = 'combat-top-left' | 'menu-bottom-right';

/**
 * How the player advances a step:
 * - `pause`: freezes/blocks input; tap Next / Got it / scrim to advance.
 * - `tap-target`: leaves a clickable cutout hole over the real UI target with an
 *   animated pointing hand; clicking the real target performs the action AND advances
 *   the guide (with a subtle Skip / Exit Guides escape hatch always available).
 */
export type StepInteraction = 'pause' | 'tap-target';

export type SpeakerMood = 'idle' | 'curious' | 'victory' | 'anticipation' | 'streak';

export type HandDirection = 'up' | 'down' | 'left' | 'right';

export interface SpotlightStepSpec {
  /** Unique id within this tour (auto-prefixed into guideway step id). */
  stepId: string;
  /** Registered `<SpotlightTarget id="...">` key to highlight. */
  targetId: string;
  /** Short headline in the character's dialogue card. */
  title: string;
  /** Warm, plain-language explanation spoken by your fighter. */
  body: string;
  /** Optional eyebrow pill (e.g. "NEW MECHANIC", "TIP", "TRY IT"). */
  badge?: string;
  /** Optional registered icon shown alongside the title. */
  icon?: IconName;
  /** Fighter portrait expression for this step. */
  mood?: SpeakerMood;
  /** Whether this step pauses to explain or waits for the player to click the target. */
  interaction: StepInteraction;
  /** Primary button label on `pause` steps (defaults to "Next" / "Got it!"). */
  ctaLabel?: string;
  /** Cutout shape, padding, and border radius around the target. */
  cutout?: Cutout;
  /** Optional override for pointing hand direction on `tap-target` steps. */
  handDirection?: HandDirection;
  /**
   * When true and this step's target is not currently mounted, cleanly skip this
   * step instead of stalling the tour. Defaults to `false` for the first step and
   * `true` for optional follow-up steps.
   */
  optional?: boolean;
  /**
   * For `tap-target` steps: if the target unmounts (e.g. tapping it navigated to a new
   * screen or closed a sheet), automatically advance or complete the tour.
   */
  advanceOnUnmount?: boolean;
  /**
   * Allow highlighting a floating centered callout even if the target isn't mounted.
   */
  allowFloatingFallback?: boolean;
}

export type SpotlightTourId =
  | 'combat_first_battle'
  | 'combat_hearts_and_goals'
  | 'combat_weapon_belt'
  | 'combat_counter_bar'
  | 'combat_counter_specific'
  | 'combat_pinata_card'
  | 'combat_marked_cards'
  | 'combat_gold_card'
  | 'combat_power_holo_card'
  | 'combat_wild_card'
  | 'combat_hazard_face_down'
  | 'combat_hazard_bomb'
  | 'combat_hazard_armor'
  | 'combat_hazard_dud'
  | 'combat_snare_card'
  | 'combat_shading_surge'
  | 'combat_evolution_charging'
  | 'combat_evolution_ignited'
  | 'combat_hints'
  | 'combat_graces'
  | 'combat_sacrifice_redraw'
  | 'combat_score_equation'
  | 'combat_inactivity_bar'
  | 'combat_passives_hud'
  | 'adv_map_intro'
  | 'adv_camp_nudge'
  | 'adv_level_preview'
  | 'adv_camp_hub'
  | 'adv_camp_fighters'
  | 'adv_cauldron_wager'
  | 'adv_bounty_board'
  | 'adv_skill_tree_walkthrough'
  | 'adv_armory_and_evolutions'
  | 'adv_armory_evolutions'
  | 'adv_workshop_upgrades'
  | 'spire_setup_intro'
  | 'spire_map_intro'
  | 'spire_reward_draft'
  | 'spire_shop_intro'
  | 'spire_campfire_intro'
  | 'spire_build_evolutions'
  | 'spire_encounter_preview'
  | 'spire_mystery_event'
  | 'spire_treasure_vault';

export interface SpotlightTourSpec {
  /** Stable unique ID persisted in seen-guides storage once completed or skipped. */
  id: SpotlightTourId;
  /** Logical grouping for Settings / Dev Previewer. */
  category: SpotlightCategory;
  /** Modes where this tour applies (`adventure`, `spire`, or both). */
  modes: readonly SpotlightMode[];
  /** Human-readable name for Settings & Dev Tour Picker. */
  label: string;
  /** Short summary shown in the Dev / Help index. */
  summary: string;
  /** Top-left during combat (board visible) or bottom-right in menus. */
  speakerPosition: SpeakerPlacement;
  /** Higher priority wins if two tours try to trigger on the same frame. */
  priority?: number;
  /** Quick toggle: set `false` to disable a guide without deleting its entry. */
  enabled?: boolean;
  /** Ordered sequence of 1..N spotlight steps. */
  steps: readonly SpotlightStepSpec[];
}

export interface ResolvedSpotlightStep extends StepDefinition {
  spec: SpotlightStepSpec;
  tourId: string;
}

export interface SpotlightTargetEntry {
  id: string;
  ref: RefObject<View | null>;
  scrollRef?: RefObject<ScrollView | FlatList<unknown> | null>;
  index?: number;
  /** Optional dynamic measurement function (e.g. for custom canvas/anchor targets). */
  measure?: () => Promise<TargetRect | null>;
}

export interface SpotlightPersistedState {
  version: 1;
  seenIds: string[];
  disabledAll: boolean;
}

export interface TriggerTourOptions {
  /** Start even if this tour was already marked seen (e.g. `?` Help button or Dev preview). */
  force?: boolean;
  /** Override the speaking fighter (defaults to the currently active fighter). */
  speaker?: CharacterName;
  /** Override speaker corner placement if needed by caller. */
  speakerPosition?: SpeakerPlacement;
  /** Optional smart-gate predicate evaluated right before launching. */
  when?: () => boolean;
}
