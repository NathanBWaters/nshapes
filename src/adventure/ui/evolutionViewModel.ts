/**
 * Pure UI view-model selectors for Per-Weapon Evolutions (permanent + one-shot),
 * Synergy Graph tags/hooks, live in-fight evolution trackers, and 3->4->5 (+6th) belt slots.
 *
 * Decouples UI screens (`WeaponExplainer`, `Camp`, `LevelPreview`, `FieldGuide`,
 * `GearBelt`, `AdventureRun`, Spire modals) from internal rule/data shapes.
 */
import type { IconName } from '@/components/Icon';
import type { EvoScalingSpec } from '../data/evoScaling';
import type {
  AdventureSave,
  BountyDef,
  SynergyAttrId,
  SynergyEdgeRole,
  SynergyRole,
  WeaponEvolutionDef,
  WeaponEvolutionLifecycle,
  WeaponEvolutionPhase,
  WeaponEvolutionRuntime,
} from '../types';
import { getWeaponSynergyProfile } from '../data/synergy';
import {
  evolutionConditionShort,
  evolutionConditionText,
  evolutionShortVerb,
  evolutionsForWeapon,
  getWeaponEvolution,
  resolvedEquippedEvolution,
} from '../data/evolutions';
import { bountyForEvolution } from '../data/bounties';
import { SLOT_4_UNLOCK_LEVEL_ID, SLOT_5_UNLOCK_LEVEL_ID, getWeaponSlotMilestone } from '../data/features';
import { unlockHint, unlockSource, weaponSlotMilestoneHint, type UnlockSource } from '../data/rewards';
import { charmSlotsOf } from '../loadout';
import { EVOLUTION_CHASSIS } from '../engine/sources';
import { SYNERGY_ATTR_META, SYNERGY_EDGE_ROLE_META } from './synergyMeta';

export interface SynergyTagVM {
  id: SynergyAttrId;
  label: string;
  icon: IconName;
  color: string;
  paleBg: string;
  role: SynergyRole;
  edgeRole: SynergyEdgeRole;
  glyph: '▲' | '◆' | '⇄' | '★';
  roleLabel: string;
  shortRoleLabel: string;
  hookText: string;
  beltMatch: boolean;
}

export interface EvolutionSynergyEdgeVM {
  id: SynergyAttrId;
  label: string;
  icon: IconName;
  color: string;
  paleBg: string;
  edgeRole: SynergyEdgeRole;
  glyph: '▲' | '◆' | '⇄';
  roleLabel: string;
  shortRoleLabel: string;
}

export type EvolutionSlotLabel = 'CORE' | 'BRIDGE' | 'APEX';

const SLOT_LABELS: readonly [EvolutionSlotLabel, EvolutionSlotLabel, EvolutionSlotLabel] = [
  'CORE',
  'BRIDGE',
  'APEX',
];

/** Resolve an evolution's runtime lifecycle (`'one_shot'` when `oneShot`, else `'permanent'` by default). */
export const resolveEvolutionLifecycle = (
  def: Pick<WeaponEvolutionDef, 'lifecycle' | 'oneShot'>
): WeaponEvolutionLifecycle => def.lifecycle ?? (def.oneShot ? 'one_shot' : 'permanent');

export interface WeaponEvolutionVM {
  id: string;
  weaponId: string;
  slotIndex: 0 | 1 | 2;
  slotLabel: EvolutionSlotLabel;
  name: string;
  icon: IconName;
  accent: string;
  conditionShort: string;
  conditionFull: string;
  /** Runtime lifecycle: `'permanent'` (stays all fight + powers up), `'one_shot'` (single finisher), or legacy `'timed'` */
  lifecycle: WeaponEvolutionLifecycle;
  /** True when this evolution stays active permanently for the rest of the fight */
  permanent: boolean;
  /** Duration in seconds — strictly `null` for permanent and one-shot evolutions (only non-null for `'timed'`) */
  durationSec: number | null;
  oneShot: boolean;
  isWorkhorse: boolean;
  effectText: string;
  shortVerb: string;
  evoScaling?: EvoScalingSpec;
  synergyTags: readonly SynergyAttrId[];
  synergyEdges: readonly EvolutionSynergyEdgeVM[];
  unlockBounty?: BountyDef;
  unlockBountyId?: string;
  unlockBountyTitle?: string;
  unlockSource?: UnlockSource | null;
  unlockHintText: string | null;
}

export interface WeaponEvolutionSummaryVM {
  weaponId: string;
  options: WeaponEvolutionVM[];
  equippedId: string | null;
  equipped: WeaponEvolutionVM | null;
  unlockedIds: readonly string[];
  unlockedSet: ReadonlySet<string>;
  unlockedCount: number;
  discoveredSet: ReadonlySet<string>;
}

export interface EvolutionLiveStateVM {
  weaponId: string;
  evolutionId: string;
  evolutionName: string;
  icon: IconName;
  accent: string;
  phase: WeaponEvolutionPhase;
  conditionShort: string;
  conditionFull: string;
  effectText: string;
  evoScaling?: EvoScalingSpec;
  lifecycle?: WeaponEvolutionLifecycle;
  permanent?: boolean;
  oneShot?: boolean;
  /** Current permanent evolution Tier (`0` while charging, `1` on first awakening, `2+` on each boost) */
  ascensionTier?: number;
  /** Current Overcharge steps toward the next Tier while permanent evolution is active */
  overchargeProgress?: number;
  /** Steps required for the next Tier while permanent evolution is active */
  overchargeTarget?: number;
  progress: number;
  target: number;
  almostReady: boolean;
  activeRemainingMs: number;
  activeDurationMs: number;
  cooldownRemainingMs: number;
  triggersThisFight: number;
}

/** True when a live evolution view model represents a permanent (non-expiring) evolution. */
export const isLiveEvoPermanent = (
  evo?: Pick<EvolutionLiveStateVM, 'lifecycle' | 'permanent' | 'oneShot'> | null
): boolean => {
  if (!evo) return false;
  if (evo.lifecycle !== undefined) return evo.lifecycle === 'permanent';
  if (evo.permanent !== undefined) return evo.permanent;
  return !evo.oneShot;
};

export type HintSaveContext = Pick<AdventureSave, 'stars'> &
  Partial<Omit<AdventureSave, 'stars'>>;

/**
 * Build deduplicated 30-node Synergy Graph tag pills (`Enables` / `Payoff` / `Tradeoff`)
 * shown on `WeaponExplainer`.
 */
export const buildWeaponSynergyTags = (
  weaponId: string,
  _level = 1,
  beltSynergyIds?: ReadonlySet<SynergyAttrId>
): SynergyTagVM[] => {
  const profile = getWeaponSynergyProfile(weaponId);

  const antiSet = new Set<SynergyAttrId>(profile.anti ?? []);
  const ordered: { attr: SynergyAttrId; edgeRole: SynergyEdgeRole }[] = [];
  const seen = new Set<SynergyAttrId>();
  const push = (attr: SynergyAttrId, edgeRole: SynergyEdgeRole) => {
    if (seen.has(attr)) return;
    seen.add(attr);
    ordered.push({ attr, edgeRole });
  };

  for (const a of profile.enables ?? profile.produces) {
    if (!antiSet.has(a)) push(a, 'enabler');
  }
  for (const a of profile.payoffs ?? profile.consumes) {
    if (!antiSet.has(a)) push(a, 'payoff');
  }
  for (const a of profile.anti ?? []) {
    push(a, 'anti');
  }
  for (const a of profile.amplifies ?? []) {
    push(a, 'payoff');
  }

  return ordered.map(({ attr, edgeRole }) => {
    const meta = SYNERGY_ATTR_META[attr];
    const edgeMeta = SYNERGY_EDGE_ROLE_META[edgeRole];
    const legacyRole: SynergyRole = edgeRole === 'enabler' ? 'producer' : 'consumer';
    return {
      id: attr,
      label: meta.label,
      icon: meta.icon,
      color: meta.color,
      paleBg: meta.paleBg,
      role: legacyRole,
      edgeRole,
      glyph: edgeMeta.glyph,
      roleLabel: edgeMeta.label,
      shortRoleLabel: edgeMeta.shortLabel,
      hookText: edgeRole === 'anti' ? meta.antiDescription : meta.description,
      beltMatch: Boolean(beltSynergyIds?.has(attr)),
    };
  });
};

/** Build color-coded `Enables / Payoff / Tradeoff` synergy edge pills for a single evolution. */
export const buildEvolutionSynergyEdges = (def: WeaponEvolutionDef): EvolutionSynergyEdgeVM[] => {
  const antiSet = new Set<SynergyAttrId>(def.anti ?? []);
  const ordered: { attr: SynergyAttrId; edgeRole: SynergyEdgeRole }[] = [];
  const seen = new Set<SynergyAttrId>();
  const push = (attr: SynergyAttrId, edgeRole: SynergyEdgeRole) => {
    if (seen.has(attr) || !(attr in SYNERGY_ATTR_META)) return;
    seen.add(attr);
    ordered.push({ attr, edgeRole });
  };

  for (const a of def.enables ?? []) {
    if (!antiSet.has(a)) push(a, 'enabler');
  }
  for (const a of def.payoffs ?? []) {
    if (!antiSet.has(a)) push(a, 'payoff');
  }
  for (const a of def.anti ?? []) {
    push(a, 'anti');
  }
  for (const a of def.synergyTags ?? []) {
    push(a, 'payoff');
  }

  return ordered.map(({ attr, edgeRole }) => {
    const meta = SYNERGY_ATTR_META[attr];
    const edgeMeta = SYNERGY_EDGE_ROLE_META[edgeRole];
    return {
      id: attr,
      label: meta.label,
      icon: meta.icon,
      color: meta.color,
      paleBg: meta.paleBg,
      edgeRole,
      glyph: edgeMeta.glyph,
      roleLabel: edgeMeta.label,
      shortRoleLabel: edgeMeta.shortLabel,
    };
  });
};

/** Map a single `WeaponEvolutionDef` into its UI view model (CVD-safe condition copy + bounty pointer). */
export const buildWeaponEvolutionVM = (
  def: WeaponEvolutionDef,
  opts?: {
    colorblind?: boolean;
    save?: HintSaveContext;
    labTier?: number;
  }
): WeaponEvolutionVM => {
  const colorblind = Boolean(opts?.colorblind);
  const lifecycle = resolveEvolutionLifecycle(def);
  const permanent = lifecycle === 'permanent';
  const oneShot = lifecycle === 'one_shot';
  const labPerTierMs = EVOLUTION_CHASSIS?.labDurationMsPerTier ?? 2000;
  const labBonusMs = Math.max(0, opts?.labTier ?? 0) * labPerTierMs;
  const bounty = bountyForEvolution(def.id);
  const source = unlockSource({ kind: 'evolution', id: def.id });
  const hint = unlockHint({ kind: 'evolution', id: def.id }, opts?.save);
  const synergyEdges = buildEvolutionSynergyEdges(def);
  return {
    id: def.id,
    weaponId: def.weaponId,
    slotIndex: def.slotIndex,
    slotLabel: SLOT_LABELS[def.slotIndex] ?? 'CORE',
    name: def.name,
    icon: def.icon,
    accent: def.accent,
    conditionShort: evolutionConditionShort(def, colorblind),
    conditionFull: evolutionConditionText(def, colorblind),
    lifecycle,
    permanent,
    durationSec: lifecycle === 'timed' ? Math.round((def.durationMs + labBonusMs) / 1000) : null,
    oneShot,
    isWorkhorse: Boolean(def.isWorkhorse),
    effectText: def.tagline,
    shortVerb: evolutionShortVerb(def),
    ...(def.evoScaling ? { evoScaling: def.evoScaling } : {}),
    synergyTags: synergyEdges.map(e => e.id),
    synergyEdges,
    unlockBounty: bounty,
    unlockBountyId: bounty?.id,
    unlockBountyTitle: bounty?.name,
    unlockSource: source,
    unlockHintText: hint,
  };
};

/** Build the complete 1-of-3 evolution summary for one Armory weapon. */
export const buildWeaponEvolutionsForWeapon = (
  weaponId: string,
  opts?: {
    equippedEvolutionId?: string | null;
    unlockedEvolutionIds?: readonly string[];
    discoveredEvolutionIds?: readonly string[];
    allUnlocked?: boolean;
    colorblind?: boolean;
    save?: HintSaveContext;
    labTier?: number;
  }
): WeaponEvolutionSummaryVM => {
  const defs = evolutionsForWeapon(weaponId);
  const options = defs.map(d =>
    buildWeaponEvolutionVM(d, {
      colorblind: opts?.colorblind,
      save: opts?.save,
      labTier: opts?.labTier,
    })
  );

  const unlockedIds = opts?.allUnlocked
    ? defs.map(d => d.id)
    : opts?.unlockedEvolutionIds !== undefined
      ? opts.unlockedEvolutionIds.filter(id => defs.some(d => d.id === id))
      : opts?.equippedEvolutionId && defs.some(d => d.id === opts.equippedEvolutionId)
        ? [opts.equippedEvolutionId]
        : [];
  const unlockedSet = new Set(unlockedIds);
  const discoveredSet = new Set(opts?.discoveredEvolutionIds ?? []);

  const equippedMap = opts?.equippedEvolutionId
    ? { [weaponId]: opts.equippedEvolutionId }
    : undefined;
  const resolved = resolvedEquippedEvolution(
    weaponId,
    equippedMap,
    opts?.allUnlocked ? undefined : unlockedIds
  );
  const equipped = resolved ? options.find(o => o.id === resolved.id) ?? null : null;

  return {
    weaponId,
    options,
    equippedId: equipped?.id ?? null,
    equipped,
    unlockedIds,
    unlockedSet,
    unlockedCount: unlockedSet.size,
    discoveredSet,
  };
};

/** Map one live `WeaponEvolutionRuntime` from `RunState.weaponEvolutions` to HUD view-model state. */
export const buildEvolutionLiveState = (
  runtime: WeaponEvolutionRuntime,
  opts?: { colorblind?: boolean }
): EvolutionLiveStateVM | null => {
  const def = getWeaponEvolution(runtime.evoId);
  if (!def) return null;
  const colorblind = Boolean(opts?.colorblind);
  const baseLifecycle = resolveEvolutionLifecycle(def);
  const permanent = runtime.permanent ?? baseLifecycle === 'permanent';
  const lifecycle: WeaponEvolutionLifecycle = permanent
    ? 'permanent'
    : baseLifecycle === 'one_shot'
      ? 'one_shot'
      : 'timed';
  const target = Math.max(1, runtime.target);
  const ascensionTier = permanent
    ? runtime.phase === 'active'
      ? Math.max(1, runtime.ascensionTier ?? (runtime.triggersCount > 0 ? runtime.triggersCount : 1))
      : Math.max(0, runtime.ascensionTier ?? 0)
    : 0;
  const overchargeProgress = permanent ? Math.max(0, runtime.overchargeProgress ?? 0) : 0;
  const overchargeTarget = permanent ? Math.max(1, runtime.overchargeTarget ?? target) : target;

  return {
    weaponId: runtime.weaponId,
    evolutionId: runtime.evoId,
    evolutionName: def.name,
    icon: def.icon,
    accent: def.accent,
    phase: runtime.phase,
    conditionShort: evolutionConditionShort(def, colorblind),
    conditionFull: evolutionConditionText(def, colorblind),
    effectText: def.tagline,
    ...(def.evoScaling ? { evoScaling: def.evoScaling } : {}),
    lifecycle,
    permanent,
    oneShot: lifecycle === 'one_shot',
    ascensionTier,
    overchargeProgress,
    overchargeTarget,
    progress: runtime.progress,
    target,
    almostReady: runtime.almostReady,
    activeRemainingMs: Math.max(0, runtime.activeRemainingMs),
    activeDurationMs: Math.max(1, runtime.durationMs),
    cooldownRemainingMs: Math.max(0, runtime.cooldownRemainingMs),
    triggersThisFight: runtime.triggersCount,
  };
};

/** Map every live `WeaponEvolutionRuntime` on a fight into HUD view models. */
export const buildAllLiveEvolutions = (
  runtimes: readonly WeaponEvolutionRuntime[],
  opts?: { colorblind?: boolean }
): EvolutionLiveStateVM[] =>
  runtimes
    .map(r => buildEvolutionLiveState(r, opts))
    .filter((v): v is EvolutionLiveStateVM => Boolean(v));

export interface BeltSlotDescriptor {
  /** 0-based slot position in the visible belt strip */
  index: number;
  /** 1-based slot number (1..6) */
  slotNumber: 1 | 2 | 3 | 4 | 5 | 6;
  unlocked: boolean;
  /** Present only for locked ghost slots dangling next milestones */
  lockKind?: 'w1' | 'w2' | 'shop';
  badgeLabel?: 'Boss 1' | 'Boss 2' | 'Workshop';
  tooltip?: string;
}

/**
 * Describe visible Weapon Belt slots (3 base -> 4th on World 1 Boss `1-10` ->
 * 5th on World 2 Boss `2-10` -> optional 6th via Workshop `charm_belt`).
 *
 * Progressive disclosure: hide locked future slots while the player hasn't even
 * filled their current belt yet, and only show the next reachable locked slot
 * (using plain "Boss 1" / "Boss 2" / "Workshop" labels instead of cryptic "W1"/"W2").
 */
export const buildBeltSlotDescriptors = (
  save: Pick<AdventureSave, 'stars' | 'upgrades' | 'workshopUnlocked'> &
    Partial<Pick<AdventureSave, 'clearedLevels'>> & {
      armory?: readonly string[];
    }
): BeltSlotDescriptor[] => {
  const unlockedCount = charmSlotsOf(save);
  const w1Cleared = Boolean(save.clearedLevels?.includes(SLOT_4_UNLOCK_LEVEL_ID)) || (save.stars[SLOT_4_UNLOCK_LEVEL_ID] ?? 0) >= 1;
  const w2Cleared = Boolean(save.clearedLevels?.includes(SLOT_5_UNLOCK_LEVEL_ID)) || (save.stars[SLOT_5_UNLOCK_LEVEL_ID] ?? 0) >= 1;
  const shopOwned = (save.upgrades?.charm_belt ?? 0) >= 1;
  const armoryCount = save.armory?.length;
  // Show next locked milestone only once the player has enough weapons to fill (or exceed) their current belt
  const showNextMilestone = armoryCount === undefined ? true : armoryCount > unlockedCount;

  const list: BeltSlotDescriptor[] = [];
  for (let i = 0; i < unlockedCount; i++) {
    list.push({
      index: i,
      slotNumber: (i + 1) as BeltSlotDescriptor['slotNumber'],
      unlocked: true,
    });
  }

  if (!showNextMilestone) return list;

  const lockedGhosts: {
    slotNumber: 4 | 5 | 6;
    lockKind: 'w1' | 'w2' | 'shop';
    badgeLabel: 'Boss 1' | 'Boss 2' | 'Workshop';
    tooltip: string;
  }[] = [];

  if (!w1Cleared) {
    const m = getWeaponSlotMilestone(4);
    lockedGhosts.push({
      slotNumber: 4,
      lockKind: 'w1',
      badgeLabel: 'Boss 1',
      tooltip: m.tooltip,
    });
  } else if (!w2Cleared) {
    const m = getWeaponSlotMilestone(5);
    lockedGhosts.push({
      slotNumber: 5,
      lockKind: 'w2',
      badgeLabel: 'Boss 2',
      tooltip: m.tooltip,
    });
  } else if (!shopOwned && (w2Cleared || (save.workshopUnlocked && unlockedCount >= 5))) {
    lockedGhosts.push({
      slotNumber: 6,
      lockKind: 'shop',
      badgeLabel: 'Workshop',
      tooltip: weaponSlotMilestoneHint(6),
    });
  }

  for (const ghost of lockedGhosts) {
    if (list.length >= 6) break;
    list.push({
      index: list.length,
      slotNumber: ghost.slotNumber,
      unlocked: false,
      lockKind: ghost.lockKind,
      badgeLabel: ghost.badgeLabel,
      tooltip: ghost.tooltip,
    });
  }

  return list;
};
