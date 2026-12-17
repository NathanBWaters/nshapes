/** Pure UI view-model selectors for Per-Weapon Evolutions, Synergy tags, live trackers, and belt slots. */
import type { IconName } from '@/components/Icon';
import type { EvoScalingSpec } from '../data/evoScaling';
import type {
  AdventureSave, AppliedWeaponSwap, BountyDef, SynergyAttrId, SynergyEdgeRole, SynergyRole,
  WeaponEvolutionDef, WeaponEvolutionLifecycle, WeaponEvolutionPhase, WeaponEvolutionRuntime,
} from '../types';
import { getWeaponSynergyProfile } from '../data/synergy';
import {
  evolutionConditionShort, evolutionConditionText, evolutionShortVerb,
  evolutionsForWeapon, resolveWeaponEvolution, resolvedEquippedEvolution,
} from '../data/evolutions';
import { formatSwapConditionShort, formatSwapConditionText } from '../swaps/resolve';
import { bountyForEvolution } from '../data/bounties';
import { SLOT_4_UNLOCK_LEVEL_ID, SLOT_5_UNLOCK_LEVEL_ID, getWeaponSlotMilestone } from '../data/features';
import { unlockHint, unlockSource, weaponSlotMilestoneHint, type UnlockSource } from '../data/rewards';
import { charmSlotsOf } from '../loadout';
import { EVOLUTION_CHASSIS } from '../engine/sources';
import { SYNERGY_ATTR_META, SYNERGY_EDGE_ROLE_META } from './synergyMeta';

export interface EvolutionSynergyEdgeVM {
  id: SynergyAttrId; label: string; icon: IconName; color: string; paleBg: string;
  edgeRole: SynergyEdgeRole; glyph: '▲' | '◆' | '⇄'; roleLabel: string; shortRoleLabel: string;
}

export interface SynergyTagVM extends Omit<EvolutionSynergyEdgeVM, 'glyph'> {
  role: SynergyRole; glyph: '▲' | '◆' | '⇄' | '★'; hookText: string; beltMatch: boolean;
}

export type EvolutionSlotLabel = 'CORE' | 'BRIDGE' | 'APEX';
const SLOT_LABELS: readonly [EvolutionSlotLabel, EvolutionSlotLabel, EvolutionSlotLabel] = ['CORE', 'BRIDGE', 'APEX'];

export const resolveEvolutionLifecycle = (
  def: Pick<WeaponEvolutionDef, 'lifecycle' | 'oneShot'>
): WeaponEvolutionLifecycle => def.lifecycle ?? (def.oneShot ? 'one_shot' : 'permanent');

export interface WeaponEvolutionVM {
  id: string; weaponId: string; slotIndex: 0 | 1 | 2; slotLabel: EvolutionSlotLabel;
  name: string; icon: IconName; accent: string;
  conditionShort: string; conditionFull: string;
  lifecycle: WeaponEvolutionLifecycle; permanent: boolean; durationSec: number | null; oneShot: boolean;
  isWorkhorse: boolean; summary: string; effectText: string; shortVerb: string; evoScaling?: EvoScalingSpec;
  synergyTags: readonly SynergyAttrId[]; synergyEdges: readonly EvolutionSynergyEdgeVM[];
  unlockBounty?: BountyDef; unlockBountyId?: string; unlockBountyTitle?: string;
  unlockSource?: UnlockSource | null; unlockHintText: string | null;
}

export interface WeaponEvolutionSummaryVM {
  weaponId: string; options: WeaponEvolutionVM[]; equippedId: string | null; equipped: WeaponEvolutionVM | null;
  unlockedIds: readonly string[]; unlockedSet: ReadonlySet<string>; unlockedCount: number;
  discoveredSet: ReadonlySet<string>;
}

export interface EvolutionLiveStateVM {
  weaponId: string; evolutionId: string; evolutionName: string; icon: IconName; accent: string;
  phase: WeaponEvolutionPhase; conditionShort: string; conditionFull: string; summary?: string; effectText: string;
  evoScaling?: EvoScalingSpec; lifecycle?: WeaponEvolutionLifecycle; permanent?: boolean; oneShot?: boolean;
  ascensionTier?: number; overchargeProgress?: number; overchargeTarget?: number;
  progress: number; target: number; almostReady: boolean;
  activeRemainingMs: number; activeDurationMs: number; cooldownRemainingMs: number; triggersThisFight: number;
}

export const isLiveEvoPermanent = (
  evo?: Pick<EvolutionLiveStateVM, 'lifecycle' | 'permanent' | 'oneShot'> | null
): boolean => {
  if (!evo) return false;
  if (evo.lifecycle !== undefined) return evo.lifecycle === 'permanent';
  if (evo.permanent !== undefined) return evo.permanent;
  return !evo.oneShot;
};

export type HintSaveContext = Pick<AdventureSave, 'stars'> & Partial<Omit<AdventureSave, 'stars'>>;

const collectSynergyEdges = (
  enables: readonly SynergyAttrId[],
  payoffs: readonly SynergyAttrId[],
  anti: readonly SynergyAttrId[],
  fallbackPayoffs: readonly SynergyAttrId[]
): EvolutionSynergyEdgeVM[] => {
  const antiSet = new Set<SynergyAttrId>(anti);
  const seen = new Set<SynergyAttrId>();
  const ordered: { attr: SynergyAttrId; edgeRole: SynergyEdgeRole }[] = [];
  const push = (attr: SynergyAttrId, edgeRole: SynergyEdgeRole) => {
    if (seen.has(attr) || !(attr in SYNERGY_ATTR_META)) return;
    seen.add(attr);
    ordered.push({ attr, edgeRole });
  };
  for (const a of enables) if (!antiSet.has(a)) push(a, 'enabler');
  for (const a of payoffs) if (!antiSet.has(a)) push(a, 'payoff');
  for (const a of anti) push(a, 'anti');
  for (const a of fallbackPayoffs) push(a, 'payoff');
  return ordered.map(({ attr, edgeRole }) => {
    const meta = SYNERGY_ATTR_META[attr];
    const edgeMeta = SYNERGY_EDGE_ROLE_META[edgeRole];
    return {
      id: attr, label: meta.label, icon: meta.icon, color: meta.color, paleBg: meta.paleBg,
      edgeRole, glyph: edgeMeta.glyph, roleLabel: edgeMeta.label, shortRoleLabel: edgeMeta.shortLabel,
    };
  });
};

export const buildWeaponSynergyTags = (
  weaponId: string,
  _level = 1,
  beltSynergyIds?: ReadonlySet<SynergyAttrId>
): SynergyTagVM[] => {
  const profile = getWeaponSynergyProfile(weaponId);
  return collectSynergyEdges(
    profile.enables ?? profile.produces,
    profile.payoffs ?? profile.consumes,
    profile.anti ?? [],
    profile.amplifies ?? []
  ).map(edge => ({
    ...edge,
    role: edge.edgeRole === 'enabler' ? 'producer' : 'consumer',
    hookText: edge.edgeRole === 'anti' ? SYNERGY_ATTR_META[edge.id].antiDescription : SYNERGY_ATTR_META[edge.id].description,
    beltMatch: Boolean(beltSynergyIds?.has(edge.id)),
  }));
};

export const buildEvolutionSynergyEdges = (def: WeaponEvolutionDef): EvolutionSynergyEdgeVM[] =>
  collectSynergyEdges(def.enables ?? [], def.payoffs ?? [], def.anti ?? [], def.synergyTags ?? []);

export const buildWeaponEvolutionVM = (
  rawDef: WeaponEvolutionDef,
  opts?: {
    colorblind?: boolean; save?: HintSaveContext; labTier?: number;
    weaponSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
  }
): WeaponEvolutionVM => {
  const def = opts?.weaponSwaps ? (resolveWeaponEvolution(rawDef.id, opts.weaponSwaps) ?? rawDef) : rawDef;
  const colorblind = Boolean(opts?.colorblind);
  const lifecycle = resolveEvolutionLifecycle(def);
  const labBonusMs = Math.max(0, opts?.labTier ?? 0) * (EVOLUTION_CHASSIS?.labDurationMsPerTier ?? 2000);
  const bounty = bountyForEvolution(def.id);
  const synergyEdges = buildEvolutionSynergyEdges(def);
  const conditionShort = def.swappedCondition
    ? formatSwapConditionShort(def.condition, colorblind)
    : evolutionConditionShort(def, colorblind);
  const conditionFull = def.swappedCondition
    ? formatSwapConditionText(def.condition, colorblind)
    : evolutionConditionText(def, colorblind);
  return {
    id: def.id, weaponId: def.weaponId, slotIndex: def.slotIndex, slotLabel: SLOT_LABELS[def.slotIndex] ?? 'CORE',
    name: def.name, icon: def.icon, accent: def.accent,
    conditionShort,
    conditionFull,
    lifecycle, permanent: lifecycle === 'permanent',
    durationSec: lifecycle === 'timed' ? Math.round((def.durationMs + labBonusMs) / 1000) : null,
    oneShot: lifecycle === 'one_shot', isWorkhorse: Boolean(def.isWorkhorse),
    summary: def.summary, effectText: def.tagline, shortVerb: evolutionShortVerb(def),
    ...(def.evoScaling ? { evoScaling: def.evoScaling } : {}),
    synergyTags: synergyEdges.map(e => e.id), synergyEdges,
    unlockBounty: bounty, unlockBountyId: bounty?.id, unlockBountyTitle: bounty?.name,
    unlockSource: unlockSource({ kind: 'evolution', id: def.id }),
    unlockHintText: unlockHint({ kind: 'evolution', id: def.id }, opts?.save),
  };
};

export const buildWeaponEvolutionsForWeapon = (
  weaponId: string,
  opts?: {
    equippedEvolutionId?: string | null; unlockedEvolutionIds?: readonly string[];
    discoveredEvolutionIds?: readonly string[]; allUnlocked?: boolean;
    colorblind?: boolean; save?: HintSaveContext; labTier?: number;
    weaponSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
  }
): WeaponEvolutionSummaryVM => {
  const defs = evolutionsForWeapon(weaponId);
  const options = defs.map(d =>
    buildWeaponEvolutionVM(d, {
      colorblind: opts?.colorblind, save: opts?.save, labTier: opts?.labTier, weaponSwaps: opts?.weaponSwaps,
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
  const resolved = resolvedEquippedEvolution(
    weaponId,
    opts?.equippedEvolutionId ? { [weaponId]: opts.equippedEvolutionId } : undefined,
    opts?.allUnlocked ? undefined : unlockedIds
  );
  const equipped = resolved ? options.find(o => o.id === resolved.id) ?? null : null;
  return {
    weaponId, options, equippedId: equipped?.id ?? null, equipped,
    unlockedIds, unlockedSet, unlockedCount: unlockedSet.size,
    discoveredSet: new Set(opts?.discoveredEvolutionIds ?? []),
  };
};

export const buildEvolutionLiveState = (
  runtime: WeaponEvolutionRuntime,
  opts?: {
    colorblind?: boolean;
    weaponSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
  }
): EvolutionLiveStateVM | null => {
  const def = resolveWeaponEvolution(runtime.evoId, opts?.weaponSwaps);
  if (!def) return null;
  const colorblind = Boolean(opts?.colorblind);
  const baseLifecycle = resolveEvolutionLifecycle(def);
  const permanent = runtime.permanent ?? baseLifecycle === 'permanent';
  const lifecycle: WeaponEvolutionLifecycle = permanent ? 'permanent' : baseLifecycle === 'one_shot' ? 'one_shot' : 'timed';
  const target = Math.max(1, runtime.target);
  const ascensionTier = !permanent
    ? 0
    : runtime.phase === 'active'
      ? Math.max(1, runtime.ascensionTier ?? (runtime.triggersCount > 0 ? runtime.triggersCount : 1))
      : Math.max(0, runtime.ascensionTier ?? 0);
  const conditionShort = def.swappedCondition
    ? formatSwapConditionShort(def.condition, colorblind)
    : evolutionConditionShort(def, colorblind);
  const conditionFull = def.swappedCondition
    ? formatSwapConditionText(def.condition, colorblind)
    : evolutionConditionText(def, colorblind);
  return {
    weaponId: runtime.weaponId, evolutionId: runtime.evoId, evolutionName: def.name,
    icon: def.icon, accent: def.accent, phase: runtime.phase,
    conditionShort,
    conditionFull,
    summary: def.summary, effectText: def.tagline, ...(def.evoScaling ? { evoScaling: def.evoScaling } : {}),
    lifecycle, permanent, oneShot: lifecycle === 'one_shot', ascensionTier,
    overchargeProgress: permanent ? Math.max(0, runtime.overchargeProgress ?? 0) : 0,
    overchargeTarget: permanent ? Math.max(1, runtime.overchargeTarget ?? target) : target,
    progress: runtime.progress, target, almostReady: runtime.almostReady,
    activeRemainingMs: Math.max(0, runtime.activeRemainingMs),
    activeDurationMs: Math.max(1, runtime.durationMs),
    cooldownRemainingMs: Math.max(0, runtime.cooldownRemainingMs),
    triggersThisFight: runtime.triggersCount,
  };
};

/** Alias aligned with core swap architecture spec. */
export const buildLiveEvolutionVM = buildEvolutionLiveState;

/** Map every live `WeaponEvolutionRuntime` on a fight into HUD view models. */
export const buildAllLiveEvolutions = (
  runtimes: readonly WeaponEvolutionRuntime[],
  opts?: {
    colorblind?: boolean;
    weaponSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
  }
): EvolutionLiveStateVM[] =>
  runtimes.map(r => buildEvolutionLiveState(r, opts)).filter((v): v is EvolutionLiveStateVM => Boolean(v));

export interface BeltSlotDescriptor {
  index: number; slotNumber: 1 | 2 | 3 | 4 | 5 | 6; unlocked: boolean;
  lockKind?: 'w1' | 'w2' | 'shop'; badgeLabel?: 'Boss 1' | 'Boss 2' | 'Workshop'; tooltip?: string;
}

export const buildBeltSlotDescriptors = (
  save: Pick<AdventureSave, 'stars' | 'upgrades' | 'workshopUnlocked'> &
    Partial<Pick<AdventureSave, 'clearedLevels'>> & { armory?: readonly string[] }
): BeltSlotDescriptor[] => {
  const unlockedCount = charmSlotsOf(save);
  const cleared = (id: string) => Boolean(save.clearedLevels?.includes(id)) || (save.stars[id] ?? 0) >= 1;
  const w1Cleared = cleared(SLOT_4_UNLOCK_LEVEL_ID);
  const w2Cleared = cleared(SLOT_5_UNLOCK_LEVEL_ID);
  const shopOwned = (save.upgrades?.charm_belt ?? 0) >= 1;
  const list: BeltSlotDescriptor[] = Array.from({ length: unlockedCount }, (_, i) => ({
    index: i, slotNumber: (i + 1) as BeltSlotDescriptor['slotNumber'], unlocked: true,
  }));
  if ((save.armory !== undefined && save.armory.length <= unlockedCount) || list.length >= 6) return list;

  const ghost: Omit<BeltSlotDescriptor, 'index' | 'unlocked'> | null = !w1Cleared
    ? { slotNumber: 4, lockKind: 'w1', badgeLabel: 'Boss 1', tooltip: getWeaponSlotMilestone(4).tooltip }
    : !w2Cleared
      ? { slotNumber: 5, lockKind: 'w2', badgeLabel: 'Boss 2', tooltip: getWeaponSlotMilestone(5).tooltip }
      : !shopOwned && (w2Cleared || (save.workshopUnlocked && unlockedCount >= 5))
        ? { slotNumber: 6, lockKind: 'shop', badgeLabel: 'Workshop', tooltip: weaponSlotMilestoneHint(6) }
        : null;
  if (ghost) list.push({ index: list.length, unlocked: false, ...ghost });
  return list;
};
