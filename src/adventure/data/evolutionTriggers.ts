/**
 * Evolution Trigger Taxonomy & Filter Helpers for Armory / Weapon Belt Loadouts.
 *
 * Categorizes every `EvolutionCondition` across all Armory weapons into plain-English,
 * build-friendly trigger groups so players can stack weapons whose Evolutions wake up
 * from the same match pattern or play habit (e.g., all Blue matches, all Parries, all Links).
 */
import type { IconName } from '@/components/Icon';
import type { EvolutionCondition, SynergyAttrId, WeaponEvolutionDef } from '../types';
import type { WeaponTriggerKind } from '../rules/types';
import { evolutionsForWeapon } from './evolutions';

export type EvolutionTriggerId =
  | 'trigger_color_orange'
  | 'trigger_color_blue'
  | 'trigger_color_purple'
  | 'trigger_color_same'
  | 'trigger_color_cycle'
  | 'trigger_color_exclude'
  | 'trigger_shape_circle'
  | 'trigger_shape_triangle'
  | 'trigger_shape_bolt'
  | 'trigger_shape_all_diff'
  | 'trigger_shape_same'
  | 'trigger_shape_cycle'
  | 'trigger_shape_exclude'
  | 'trigger_number_same'
  | 'trigger_number_diff'
  | 'trigger_number_cycle'
  | 'trigger_links'
  | 'trigger_parries'
  | 'trigger_pace_fast'
  | 'trigger_pace_clean'
  | 'trigger_pace_slow'
  | 'trigger_cards_holo'
  | 'trigger_cards_boosted'
  | 'trigger_cards_marked'
  | 'trigger_cards_wild'
  | 'trigger_cards_exclude'
  | 'trigger_echoes'
  | 'trigger_board_big'
  | 'trigger_board_small'
  | 'trigger_board_row'
  | 'trigger_hearts_full'
  | 'trigger_hearts_low'
  | 'trigger_hearts_heal'
  | 'trigger_hearts_shield'
  | 'trigger_blasts'
  | 'trigger_rainbow'
  | 'trigger_exact_diff'
  | 'trigger_hints_none'
  | 'trigger_hints_use'
  | 'trigger_coins'
  | 'trigger_time'
  | 'trigger_other_evos'
  | 'trigger_own_weapon';

export type EvolutionTriggerGroupId =
  | 'trigger_color'
  | 'trigger_shape'
  | 'trigger_number'
  | 'trigger_links'
  | 'trigger_parries'
  | 'trigger_pace'
  | 'trigger_cards'
  | 'trigger_echoes'
  | 'trigger_board'
  | 'trigger_hearts'
  | 'trigger_blasts'
  | 'trigger_rainbow'
  | 'trigger_exact_diff'
  | 'trigger_hints'
  | 'trigger_coins'
  | 'trigger_time'
  | 'trigger_other_evos'
  | 'trigger_own_weapon';

export type EvolutionTriggerFilterToken = EvolutionTriggerGroupId | EvolutionTriggerId;
export type EvolutionTriggerMatchMode = 'all' | 'any';

export interface EvolutionTriggerDef {
  id: EvolutionTriggerId;
  label: string;
  groupId: EvolutionTriggerGroupId;
  icon: IconName;
  color: string;
  paleBg: string;
}

export interface EvolutionTriggerGroupDef {
  id: EvolutionTriggerGroupId;
  label: string;
  icon: IconName;
  color: string;
  paleBg: string;
  triggers: readonly EvolutionTriggerId[];
  expandable?: boolean;
}

const TRIGGER_ROWS: readonly (readonly [
  id: EvolutionTriggerId,
  label: string,
  groupId: EvolutionTriggerGroupId,
  icon: IconName,
  color: string,
  paleBg: string,
])[] = [
  ['trigger_color_orange', 'Orange', 'trigger_color', 'lorc/sun', '#DF5A00', '#FFEDD5'],
  ['trigger_color_blue', 'Blue', 'trigger_color', 'sbed/water-drop', '#007ED9', '#E0F2FE'],
  ['trigger_color_purple', 'Purple', 'trigger_color', 'lorc/crystal-shine', '#940E65', '#FCE7F3'],
  ['trigger_color_same', 'Single Color', 'trigger_color', 'delapouite/palette', '#B45309', '#FEF3C7'],
  ['trigger_color_cycle', 'All 3 Colors', 'trigger_color', 'lorc/cycle', '#9333EA', '#F3E8FF'],
  ['trigger_color_exclude', 'Skip Color', 'trigger_color', 'lorc/cross-mark', '#991B1B', '#FEE2E2'],

  ['trigger_shape_circle', 'Circles', 'trigger_shape', 'delapouite/plain-circle', '#0D9488', '#CCFBF1'],
  ['trigger_shape_triangle', 'Triangles', 'trigger_shape', 'delapouite/triangle-target', '#4F46E5', '#E0E7FF'],
  ['trigger_shape_bolt', 'Bolts', 'trigger_shape', 'sbed/electric', '#B45309', '#FEF3C7'],
  ['trigger_shape_all_diff', '3 Diff Shapes', 'trigger_shape', 'delapouite/puzzle', '#0F766E', '#CCFBF1'],
  ['trigger_shape_same', 'Same Shape', 'trigger_shape', 'delapouite/puzzle', '#0D9488', '#CCFBF1'],
  ['trigger_shape_cycle', 'All 3 Shapes', 'trigger_shape', 'lorc/cycle', '#0D9488', '#CCFBF1'],
  ['trigger_shape_exclude', 'Skip Shape', 'trigger_shape', 'lorc/cross-mark', '#991B1B', '#FEE2E2'],

  ['trigger_number_same', 'Same #', 'trigger_number', 'lorc/cubes', '#4338CA', '#E0E7FF'],
  ['trigger_number_diff', '1-2-3', 'trigger_number', 'delapouite/dice-six-faces-three', '#0891B2', '#CFFAFE'],
  ['trigger_number_cycle', '1s, 2s & 3s', 'trigger_number', 'lorc/cycle', '#0891B2', '#CFFAFE'],

  ['trigger_links', 'Links', 'trigger_links', 'lorc/linked-rings', '#0F766E', '#CCFBF1'],
  ['trigger_parries', 'Parries', 'trigger_parries', 'lorc/shield-reflect', '#0369A1', '#E0F2FE'],

  ['trigger_pace_fast', 'Quick Matches', 'trigger_pace', 'lorc/power-lightning', '#1D4ED8', '#DBEAFE'],
  ['trigger_pace_clean', 'Clean Streak', 'trigger_pace', 'delapouite/sparkles', '#0F766E', '#CCFBF1'],
  ['trigger_pace_slow', 'Slow Wait', 'trigger_pace', 'lorc/hourglass', '#0284C7', '#E0F2FE'],

  ['trigger_cards_holo', 'Holo', 'trigger_cards', 'delapouite/sparkles', '#7C3AED', '#F3E8FF'],
  ['trigger_cards_boosted', 'Boosted', 'trigger_cards', 'lorc/anvil-impact', '#A16207', '#FEF9C3'],
  ['trigger_cards_marked', 'Marks & Sticky', 'trigger_cards', 'lorc/archery-target', '#E11D48', '#FFE4E6'],
  ['trigger_cards_wild', 'Wild', 'trigger_cards', 'delapouite/card-joker', '#6D28D9', '#EDE9FE'],
  ['trigger_cards_exclude', 'Without Marks', 'trigger_cards', 'lorc/cross-mark', '#991B1B', '#FEE2E2'],

  ['trigger_echoes', 'Echoes', 'trigger_echoes', 'lorc/echo-ripples', '#2563EB', '#DBEAFE'],

  ['trigger_board_big', 'Big Board', 'trigger_board', 'lorc/field', '#15803D', '#DCFCE7'],
  ['trigger_board_small', 'Small Board', 'trigger_board', 'lorc/field', '#B45309', '#FEF3C7'],
  ['trigger_board_row', 'Same Row', 'trigger_board', 'lorc/cubes', '#15803D', '#DCFCE7'],

  ['trigger_hearts_full', 'Full Hearts', 'trigger_hearts', 'lorc/shining-heart', '#BE123C', '#FFE4E6'],
  ['trigger_hearts_low', 'Low / Hurt', 'trigger_hearts', 'lorc/broken-heart', '#991B1B', '#FEE2E2'],
  ['trigger_hearts_heal', 'Healing', 'trigger_hearts', 'zeromancer/heart-plus', '#BE123C', '#FFE4E6'],
  ['trigger_hearts_shield', 'Shielded', 'trigger_hearts', 'lorc/checked-shield', '#2563EB', '#DBEAFE'],

  ['trigger_blasts', 'Blasts & Fire', 'trigger_blasts', 'lorc/bright-explosion', '#EA580C', '#FFEDD5'],
  ['trigger_rainbow', 'Rainbow', 'trigger_rainbow', 'lorc/rainbow-star', '#9333EA', '#F3E8FF'],
  ['trigger_exact_diff', '1 Difference', 'trigger_exact_diff', 'delapouite/puzzle', '#6D28D9', '#EDE9FE'],

  ['trigger_hints_none', 'No Hints', 'trigger_hints', 'lorc/cross-mark', '#854D0E', '#FEF9C3'],
  ['trigger_hints_use', 'Use / Gain Hints', 'trigger_hints', 'lorc/light-bulb', '#854D0E', '#FEF9C3'],

  ['trigger_coins', 'Coins', 'trigger_coins', 'lorc/crown-coin', '#B45309', '#FEF3C7'],
  ['trigger_time', 'Time', 'trigger_time', 'lorc/hourglass', '#0284C7', '#E0F2FE'],
  ['trigger_other_evos', 'Other Evolutions', 'trigger_other_evos', 'lorc/crystal-shine', '#DF5A00', '#FFEDD5'],
  ['trigger_own_weapon', 'Own Weapon', 'trigger_own_weapon', 'lorc/gear-hammer', '#5B21B6', '#EDE9FE'],
];

export const EVOLUTION_TRIGGER_META: Readonly<Record<EvolutionTriggerId, EvolutionTriggerDef>> = Object.fromEntries(
  TRIGGER_ROWS.map(([id, label, groupId, icon, color, paleBg]) => [id, { id, label, groupId, icon, color, paleBg }])
) as Record<EvolutionTriggerId, EvolutionTriggerDef>;

const singleGroup = (id: EvolutionTriggerId & EvolutionTriggerGroupId): EvolutionTriggerGroupDef => {
  const m = EVOLUTION_TRIGGER_META[id];
  return { id, label: m.label, icon: m.icon, color: m.color, paleBg: m.paleBg, triggers: [id] };
};

export const EVOLUTION_TRIGGER_GROUPS: readonly EvolutionTriggerGroupDef[] = [
  {
    id: 'trigger_color',
    label: 'Color',
    icon: 'delapouite/palette',
    color: '#DF5A00',
    paleBg: '#FFEDD5',
    triggers: [
      'trigger_color_orange',
      'trigger_color_blue',
      'trigger_color_purple',
      'trigger_color_same',
      'trigger_color_cycle',
      'trigger_color_exclude',
    ],
    expandable: true,
  },
  {
    id: 'trigger_shape',
    label: 'Shape',
    icon: 'delapouite/puzzle',
    color: '#0D9488',
    paleBg: '#CCFBF1',
    triggers: [
      'trigger_shape_circle',
      'trigger_shape_triangle',
      'trigger_shape_bolt',
      'trigger_shape_all_diff',
      'trigger_shape_same',
      'trigger_shape_cycle',
      'trigger_shape_exclude',
    ],
    expandable: true,
  },
  {
    id: 'trigger_number',
    label: 'Number',
    icon: 'delapouite/rolling-dices',
    color: '#0891B2',
    paleBg: '#CFFAFE',
    triggers: ['trigger_number_same', 'trigger_number_diff', 'trigger_number_cycle'],
    expandable: true,
  },
  singleGroup('trigger_links'),
  singleGroup('trigger_parries'),
  {
    id: 'trigger_pace',
    label: 'Pace & Streak',
    icon: 'lorc/power-lightning',
    color: '#1D4ED8',
    paleBg: '#DBEAFE',
    triggers: ['trigger_pace_fast', 'trigger_pace_clean', 'trigger_pace_slow'],
    expandable: true,
  },
  {
    id: 'trigger_cards',
    label: 'Special Cards',
    icon: 'delapouite/sparkles',
    color: '#7C3AED',
    paleBg: '#F3E8FF',
    triggers: [
      'trigger_cards_holo',
      'trigger_cards_boosted',
      'trigger_cards_marked',
      'trigger_cards_wild',
      'trigger_cards_exclude',
    ],
    expandable: true,
  },
  singleGroup('trigger_echoes'),
  {
    id: 'trigger_board',
    label: 'Board',
    icon: 'lorc/field',
    color: '#15803D',
    paleBg: '#DCFCE7',
    triggers: ['trigger_board_big', 'trigger_board_small', 'trigger_board_row'],
    expandable: true,
  },
  {
    id: 'trigger_hearts',
    label: 'Hearts & Shield',
    icon: 'lorc/shining-heart',
    color: '#BE123C',
    paleBg: '#FFE4E6',
    triggers: ['trigger_hearts_full', 'trigger_hearts_low', 'trigger_hearts_heal', 'trigger_hearts_shield'],
    expandable: true,
  },
  singleGroup('trigger_blasts'),
  singleGroup('trigger_rainbow'),
  singleGroup('trigger_exact_diff'),
  {
    id: 'trigger_hints',
    label: 'Hints',
    icon: 'lorc/light-bulb',
    color: '#854D0E',
    paleBg: '#FEF9C3',
    triggers: ['trigger_hints_none', 'trigger_hints_use'],
    expandable: true,
  },
  singleGroup('trigger_coins'),
  singleGroup('trigger_time'),
  singleGroup('trigger_other_evos'),
  singleGroup('trigger_own_weapon'),
] as const;

export const EVOLUTION_TRIGGER_GROUP_MAP: Readonly<Record<EvolutionTriggerGroupId, EvolutionTriggerGroupDef>> =
  Object.fromEntries(EVOLUTION_TRIGGER_GROUPS.map(g => [g.id, g])) as Record<
    EvolutionTriggerGroupId,
    EvolutionTriggerGroupDef
  >;

const mapProcKindToTriggers = (procKind: WeaponTriggerKind | 'own'): EvolutionTriggerId[] => {
  switch (procKind) {
    case 'explosion':
    case 'fire':
    case 'laser':
    case 'ricochet':
      return ['trigger_blasts'];
    case 'echo':
      return ['trigger_echoes'];
    case 'growth':
      return ['trigger_board_big'];
    case 'heal':
      return ['trigger_hearts_heal'];
    case 'coin':
      return ['trigger_coins'];
    case 'time':
      return ['trigger_time'];
    case 'hint':
      return ['trigger_hints_use'];
    case 'own':
      return ['trigger_own_weapon'];
  }
};

const mapSynergyDeltaAttrToTriggers = (attr: SynergyAttrId): EvolutionTriggerId[] => {
  switch (attr) {
    case 'destruction':
    case 'board_wipe':
    case 'burn':
      return ['trigger_blasts'];
    case 'coins':
      return ['trigger_coins'];
    case 'echoes':
      return ['trigger_echoes'];
    case 'links':
      return ['trigger_links'];
    case 'holo':
      return ['trigger_cards_holo'];
    case 'board_power':
      return ['trigger_cards_boosted'];
    case 'marks':
    case 'sticky':
      return ['trigger_cards_marked'];
    case 'field_size':
      return ['trigger_board_big'];
    case 'vitality':
    case 'max_hearts':
      return ['trigger_hearts_heal'];
    case 'shields':
      return ['trigger_hearts_shield'];
    case 'hints':
      return ['trigger_hints_use'];
    case 'time':
      return ['trigger_time'];
    case 'parries':
      return ['trigger_parries'];
    case 'streaks':
      return ['trigger_pace_fast'];
    case 'prism':
      return ['trigger_rainbow'];
    case 'color_orange':
      return ['trigger_color_orange'];
    case 'color_blue':
      return ['trigger_color_blue'];
    case 'color_purple':
      return ['trigger_color_purple'];
    case 'shape_circle':
      return ['trigger_shape_circle'];
    case 'shape_triangle':
      return ['trigger_shape_triangle'];
    case 'shape_bolt':
      return ['trigger_shape_bolt'];
    case 'number_diff':
      return ['trigger_number_diff'];
    case 'number_same':
      return ['trigger_number_same'];
    case 'evolutions':
      return ['trigger_other_evos'];
    case 'hazards':
    case 'shading':
      return ['trigger_own_weapon'];
  }
};

/** Exhaustively map any `EvolutionCondition` to one or more canonical `EvolutionTriggerId`s. */
export const conditionTriggerIds = (cond: EvolutionCondition): EvolutionTriggerId[] => {
  switch (cond.kind) {
    case 'color_set':
      if (cond.exclude) return ['trigger_color_exclude'];
      if (cond.color === 'red') return ['trigger_color_orange'];
      if (cond.color === 'green') return ['trigger_color_blue'];
      if (cond.color === 'purple') return ['trigger_color_purple'];
      // `any_same` ("single-color matches") wakes up on Orange, Blue, OR Purple matches!
      return ['trigger_color_same', 'trigger_color_orange', 'trigger_color_blue', 'trigger_color_purple'];

    case 'shape_set':
      if (cond.exclude) return ['trigger_shape_exclude'];
      if (cond.shape === 'oval') return ['trigger_shape_circle'];
      if (cond.shape === 'diamond') return ['trigger_shape_triangle'];
      if (cond.shape === 'squiggle') return ['trigger_shape_bolt'];
      if (cond.shape === 'all_diff') return ['trigger_shape_all_diff'];
      return ['trigger_shape_same', 'trigger_shape_circle', 'trigger_shape_triangle', 'trigger_shape_bolt'];

    case 'number_set':
      return cond.mode === 'diff' ? ['trigger_number_diff'] : ['trigger_number_same'];

    case 'rainbow_set':
      return ['trigger_rainbow'];

    case 'exact_diff_traits':
      return ['trigger_exact_diff'];

    case 'trait_cycle':
      if (cond.attr === 'color') return ['trigger_color_cycle'];
      if (cond.attr === 'shape') return ['trigger_shape_cycle'];
      return ['trigger_number_cycle'];

    case 'board_geometry':
      return ['trigger_board_row'];

    case 'quick_sets':
    case 'combo_reach':
      return ['trigger_pace_fast'];

    case 'clean_streak':
      return ['trigger_pace_clean'];

    case 'patient_sets':
      return ['trigger_pace_slow'];

    case 'special_cards_matched':
      if (cond.exclude) return ['trigger_cards_exclude'];
      if (cond.cardTag === 'holo') return ['trigger_cards_holo'];
      if (cond.cardTag === 'boosted') return ['trigger_cards_boosted'];
      if (cond.cardTag === 'wild') return ['trigger_cards_wild'];
      return ['trigger_cards_marked'];

    case 'weapon_proc':
      return mapProcKindToTriggers(cond.procKind);

    case 'sets_or_proc':
      return mapProcKindToTriggers(cond.procKind);

    case 'synergy_delta':
      return mapSynergyDeltaAttrToTriggers(cond.attr);

    case 'board_state':
      switch (cond.check) {
        case 'board_at_least':
          return ['trigger_board_big'];
        case 'board_at_most':
          return ['trigger_board_small'];
        case 'hearts_full':
          return ['trigger_hearts_full'];
        case 'hearts_low':
          return ['trigger_hearts_low'];
        case 'has_shield':
          return ['trigger_hearts_shield'];
      }
      return ['trigger_own_weapon'];

    case 'parry_feat':
      if (cond.mode === 'full_hearts') return ['trigger_parries', 'trigger_hearts_full'];
      if (cond.mode === 'parry_or_rainbow') return ['trigger_parries', 'trigger_rainbow'];
      return ['trigger_parries'];

    case 'resource_action':
      switch (cond.action) {
        case 'link_created':
        case 'link_destroyed':
        case 'link_created_or_destroyed':
          return ['trigger_links'];
        case 'pinata_broken':
        case 'sticky_broken':
          return ['trigger_cards_marked'];
        case 'non_marked_set':
          return ['trigger_cards_exclude'];
        case 'hint_used_or_gained':
        case 'hinted_set':
          return ['trigger_hints_use'];
        case 'unhinted_set':
          return ['trigger_hints_none'];
        case 'healed':
          return ['trigger_hearts_heal'];
        case 'hurt':
        case 'heart_lost_or_spent':
          return ['trigger_hearts_low'];
        case 'shield_gained':
        case 'shield_blocked':
          return ['trigger_hearts_shield'];
        case 'double_triggered':
          return ['trigger_echoes', 'trigger_own_weapon'];
        case 'any_evolution_started':
          return ['trigger_other_evos'];
      }
      return ['trigger_own_weapon'];

    case 'trick_payout':
    case 'understudy_mirror':
    case 'snowball_reach':
    case 'hazard_feat':
      return ['trigger_own_weapon'];

    default: {
      const _exhaustive: never = cond;
      return _exhaustive;
    }
  }
};

export const evolutionTriggerIds = (evo: Pick<WeaponEvolutionDef, 'condition'>): EvolutionTriggerId[] =>
  conditionTriggerIds(evo.condition);

export const triggerGroupForId = (triggerId: EvolutionTriggerId): EvolutionTriggerGroupId =>
  EVOLUTION_TRIGGER_META[triggerId].groupId;

/** Expand a mix of parent trigger groups and granular sub-triggers into deduplicated `EvolutionTriggerId`s. */
export const expandEvolutionTriggerGroups = (
  selection: readonly EvolutionTriggerFilterToken[]
): EvolutionTriggerId[] => {
  const out = new Set<EvolutionTriggerId>();
  for (const token of selection) {
    if (Object.prototype.hasOwnProperty.call(EVOLUTION_TRIGGER_GROUP_MAP, token)) {
      for (const t of EVOLUTION_TRIGGER_GROUP_MAP[token as EvolutionTriggerGroupId].triggers) out.add(t);
    } else if (Object.prototype.hasOwnProperty.call(EVOLUTION_TRIGGER_META, token)) {
      out.add(token as EvolutionTriggerId);
    }
  }
  return [...out];
};

export const isEvolutionTriggerGroupActive = (
  selected: readonly EvolutionTriggerFilterToken[],
  groupId: EvolutionTriggerGroupId
): boolean => {
  if (selected.includes(groupId)) return true;
  const group = EVOLUTION_TRIGGER_GROUP_MAP[groupId];
  return group ? group.triggers.some(t => selected.includes(t)) : false;
};

export const toggleEvolutionTriggerGroup = (
  selected: readonly EvolutionTriggerFilterToken[],
  groupId: EvolutionTriggerGroupId
): EvolutionTriggerFilterToken[] => {
  const group = EVOLUTION_TRIGGER_GROUP_MAP[groupId];
  if (!group) return [...selected];
  if (!group.expandable) {
    return selected.includes(groupId)
      ? selected.filter(t => t !== groupId)
      : [...selected, groupId];
  }
  const childSet = new Set<EvolutionTriggerFilterToken>(group.triggers);
  if (isEvolutionTriggerGroupActive(selected, groupId)) {
    return selected.filter(t => t !== groupId && !childSet.has(t));
  }
  return [...selected, groupId];
};

export const toggleEvolutionTriggerSub = (
  selected: readonly EvolutionTriggerFilterToken[],
  triggerId: EvolutionTriggerId
): EvolutionTriggerFilterToken[] => {
  const parentGroup = triggerGroupForId(triggerId);
  if (selected.includes(triggerId)) {
    return selected.filter(t => t !== triggerId);
  }
  const withoutParent = selected.filter(t => t !== parentGroup);
  return [...withoutParent, triggerId];
};

export const selectEvolutionTriggerGroupAll = (
  selected: readonly EvolutionTriggerFilterToken[],
  groupId: EvolutionTriggerGroupId
): EvolutionTriggerFilterToken[] => {
  const group = EVOLUTION_TRIGGER_GROUP_MAP[groupId];
  if (!group) return [...selected];
  const childSet = new Set<EvolutionTriggerFilterToken>(group.triggers);
  const cleaned = selected.filter(t => t !== groupId && !childSet.has(t));
  return [...cleaned, groupId];
};

const tokenToTriggerBucket = (token: EvolutionTriggerFilterToken): readonly EvolutionTriggerId[] =>
  Object.prototype.hasOwnProperty.call(EVOLUTION_TRIGGER_GROUP_MAP, token)
    ? EVOLUTION_TRIGGER_GROUP_MAP[token as EvolutionTriggerGroupId].triggers
    : [token as EvolutionTriggerId];

/** Count distinct unlocked evolutions matching each trigger group and sub-trigger (spoiler-free). */
export const countEvolutionTriggersInPool = (
  evolutions: readonly Pick<WeaponEvolutionDef, 'id' | 'condition'>[]
): {
  byGroup: Readonly<Record<EvolutionTriggerGroupId, number>>;
  byTrigger: Readonly<Record<EvolutionTriggerId, number>>;
} => {
  const byGroup = Object.fromEntries(EVOLUTION_TRIGGER_GROUPS.map(g => [g.id, 0])) as Record<
    EvolutionTriggerGroupId,
    number
  >;
  const byTrigger = Object.fromEntries(TRIGGER_ROWS.map(([id]) => [id, 0])) as Record<EvolutionTriggerId, number>;

  for (const evo of evolutions) {
    const ids = new Set(conditionTriggerIds(evo.condition));
    const seenGroups = new Set<EvolutionTriggerGroupId>();
    for (const id of ids) {
      byTrigger[id] = (byTrigger[id] ?? 0) + 1;
      const gId = triggerGroupForId(id);
      if (!seenGroups.has(gId)) {
        seenGroups.add(gId);
        byGroup[gId] = (byGroup[gId] ?? 0) + 1;
      }
    }
  }
  return { byGroup, byTrigger };
};

/**
 * Match a single weapon's unlocked evolutions against selected Evolution Trigger filter tokens.
 * Default `matchMode` is `'any'` so players can combine complementary triggers (e.g., Blue OR Bolts)
 * when building a belt around shared evolution triggers.
 */
export const matchArmoryWeaponEvolutionTriggers = (
  weaponId: string,
  selectedFilters: readonly EvolutionTriggerFilterToken[],
  matchMode: EvolutionTriggerMatchMode = 'any',
  unlockedEvoIds?: ReadonlySet<string> | readonly string[]
): { matches: boolean; matchingEvoIds: string[] } => {
  if (selectedFilters.length === 0) {
    return { matches: true, matchingEvoIds: [] };
  }
  const unlockedSet: ReadonlySet<string> | null =
    unlockedEvoIds === undefined
      ? null
      : Array.isArray(unlockedEvoIds)
        ? new Set(unlockedEvoIds)
        : (unlockedEvoIds as ReadonlySet<string>);
  const allEvos = evolutionsForWeapon(weaponId);
  const weaponEvos = unlockedSet ? allEvos.filter(e => unlockedSet.has(e.id)) : allEvos;
  if (weaponEvos.length === 0) return { matches: false, matchingEvoIds: [] };

  const buckets = selectedFilters.map(tokenToTriggerBucket);
  const evoTriggerSets = weaponEvos.map(e => ({
    id: e.id,
    triggers: new Set<EvolutionTriggerId>(conditionTriggerIds(e.condition)),
  }));

  if (matchMode === 'all' && buckets.length > 1) {
    // Every selected trigger token must be satisfied by at least one unlocked evolution on this weapon.
    const combined = new Set<EvolutionTriggerId>();
    for (const e of evoTriggerSets) {
      for (const t of e.triggers) combined.add(t);
    }
    const allSatisfied = buckets.every(bucket => bucket.some(t => combined.has(t)));
    if (!allSatisfied) return { matches: false, matchingEvoIds: [] };
    const matchingEvoIds = evoTriggerSets
      .filter(e => buckets.some(bucket => bucket.some(t => e.triggers.has(t))))
      .map(e => e.id);
    return { matches: true, matchingEvoIds };
  }

  const matchingEvoIds = evoTriggerSets
    .filter(e => buckets.some(bucket => bucket.some(t => e.triggers.has(t))))
    .map(e => e.id);
  return { matches: matchingEvoIds.length > 0, matchingEvoIds };
};
