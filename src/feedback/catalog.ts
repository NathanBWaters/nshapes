/**
 * Live Item Feedback Catalog (60 Weapons, 180 Evolutions, 42 Passives, 14 Fighters).
 *
 * Pure TypeScript with zero React Native imports so BOTH the in-app Feedback
 * Deck/Modal and the Node CLI (`npm run feedback:pull`) share the exact same
 * source of truth and copy-snapshot diffing.
 */
import type { IconName } from '@/components/Icon';
import type { CharacterName, Weapon } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { FIGHTERS, getFighter } from '@/adventure/data/fighters';
import {
  ALL_SCALING_PASSIVES,
  getPassive,
  getScalingPassive,
  scalingPassivesForFighter,
} from '@/adventure/data/passives';
import { WEAPON_GROWTH, growthText } from '@/adventure/data/weaponGrowth';
import {
  WEAPON_EVOLUTIONS,
  evolutionConditionText,
  evolutionsForWeapon,
  getWeaponEvolution,
} from '@/adventure/data/weaponEvolutions';
import { weaponRole, WEAPON_ROLES } from '@/adventure/data/weaponRoles';
import type { FighterDef, ScalingPassiveDef, SynergyAttrId, WeaponEvolutionDef } from '@/adventure/types';
import {
  feedbackItemKey,
  isFxFeedbackTargetType,
  isSfxFeedbackTargetType,
  type FeedbackTargetType,
} from './protocol';
import {
  describeWeaponForSong,
  getFxFeedbackCatalog,
  getFxFeedbackCatalogByType,
  getSfxFeedbackCatalog,
  getSfxFeedbackCatalogByType,
  lookupFxFeedbackItem,
  lookupSfxFeedbackItem,
  type FxAudioSpec,
  type FxFeedbackCatalogItem,
  type FxShowcaseSpec,
  type SfxFeedbackCatalogItem,
} from './fxCatalog';

export {
  describeWeaponForSong,
  getFxFeedbackCatalog,
  getFxFeedbackCatalogByType,
  getSfxFeedbackCatalog,
  getSfxFeedbackCatalogByType,
  lookupFxFeedbackItem,
  lookupSfxFeedbackItem,
  type FxAudioSpec,
  type FxFeedbackCatalogItem,
  type FxShowcaseSpec,
  type SfxFeedbackCatalogItem,
};

export interface FeedbackCatalogItem {
  key: string;
  targetType: FeedbackTargetType;
  targetId: string;
  name: string;
  subtitle: string;
  copyText: string;
  copySnapshot: string;
  icon: IconName;
  parentId?: string;
  parentName?: string;
  lifecycleLabel?: string;
  conditionText?: string;
  synergyIds?: readonly SynergyAttrId[];
  searchHaystack: string;
  weapon?: Weapon;
  evolution?: WeaponEvolutionDef;
  scalingPassive?: ScalingPassiveDef;
  fighter?: FighterDef;
  fxSpec?: FxShowcaseSpec;
}

const roleLabel = (weaponId: string): string =>
  WEAPON_ROLES.find(r => r.id === weaponRole(weaponId))?.label ?? '';

function buildWeaponCopySnapshot(w: Weapon): string {
  const grows = WEAPON_GROWTH[w.id] ?? [];
  const growthLines = grows.map(g => growthText(g)).filter(Boolean);
  if (growthLines.length === 0) return w.description;
  return `${w.description} | Growth: ${growthLines.join(' ')}`;
}

function buildEvolutionCopySnapshot(evo: WeaponEvolutionDef): string {
  const cond = evolutionConditionText(evo);
  const lifecycle = evo.oneShot ? 'One-Shot' : 'Permanent';
  return `[${lifecycle}] ${cond} -> ${evo.tagline}`;
}

function buildPassiveCopySnapshot(p: ScalingPassiveDef): string {
  return `${p.fighter} Passive: ${p.tagline}`;
}

function buildFighterCopySnapshot(f: FighterDef): string {
  const coreLines = f.passives.map(pid => {
    const p = getPassive(pid);
    return `${p.name}: ${p.text}`;
  });
  return `${f.blurb} | ${coreLines.join(' | ')}`;
}

let cachedCatalog: readonly FeedbackCatalogItem[] | null = null;
let cachedByKey: ReadonlyMap<string, FeedbackCatalogItem> | null = null;

function buildCatalog(): readonly FeedbackCatalogItem[] {
  const items: FeedbackCatalogItem[] = [];

  // 1. All 60 Armory base weapons (live Level-1 Adventure builds so copy & stats match in-game)
  for (const id of ALL_ARMORY_WEAPON_IDS) {
    const w = getArmoryWeapon(id);
    if (!w) continue;
    const role = roleLabel(w.id);
    const snapshot = buildWeaponCopySnapshot(w);
    const evos = evolutionsForWeapon(w.id);
    items.push({
      key: feedbackItemKey('weapon', w.id),
      targetType: 'weapon',
      targetId: w.id,
      name: w.name,
      subtitle: role || 'Weapon',
      copyText: w.description,
      copySnapshot: snapshot,
      icon: (w.icon as IconName) || 'lorc/crossed-swords',
      searchHaystack: `${w.name} ${w.id} ${role} ${snapshot} ${evos.map(e => `${e.name} ${e.tagline}`).join(' ')}`.toLowerCase(),
      weapon: w,
    });
  }

  // 2. All 180 Weapon Evolutions
  for (const evo of WEAPON_EVOLUTIONS) {
    const parent = getArmoryWeapon(evo.weaponId);
    const parentName = parent?.name ?? evo.weaponId;
    const cond = evolutionConditionText(evo);
    const lifecycleLabel = evo.oneShot ? 'One-Shot' : 'Permanent';
    const snapshot = buildEvolutionCopySnapshot(evo);
    const synergyIds = [...(evo.synergyTags ?? [])];
    items.push({
      key: feedbackItemKey('evolution', evo.id),
      targetType: 'evolution',
      targetId: evo.id,
      name: evo.name,
      subtitle: `${parentName} · ${lifecycleLabel}`,
      copyText: evo.tagline,
      copySnapshot: snapshot,
      icon: evo.icon,
      parentId: evo.weaponId,
      parentName,
      lifecycleLabel,
      conditionText: cond,
      synergyIds,
      searchHaystack: `${evo.name} ${evo.id} ${parentName} ${cond} ${evo.tagline} ${synergyIds.join(' ')}`.toLowerCase(),
      weapon: parent,
      evolution: evo,
    });
  }

  // 3. All 42 Late-Game Scaling Passives
  for (const sp of ALL_SCALING_PASSIVES) {
    const f = getFighter(sp.fighter);
    const snapshot = buildPassiveCopySnapshot(sp);
    items.push({
      key: feedbackItemKey('passive', sp.id),
      targetType: 'passive',
      targetId: sp.id,
      name: sp.name,
      subtitle: `${sp.fighter} · Late-Game Passive`,
      copyText: sp.tagline,
      copySnapshot: snapshot,
      icon: sp.icon,
      parentId: sp.fighter,
      parentName: sp.fighter,
      synergyIds: sp.synergyTags,
      searchHaystack: `${sp.name} ${sp.id} ${sp.fighter} ${sp.tagline} ${sp.synergyTags.join(' ')}`.toLowerCase(),
      scalingPassive: sp,
      fighter: f,
    });
  }

  // 4. All 14 Playable Fighters
  for (const f of FIGHTERS) {
    const snapshot = buildFighterCopySnapshot(f);
    const coreNames = f.passives.map(pid => getPassive(pid).name);
    const scalingPassives = scalingPassivesForFighter(f.name);
    items.push({
      key: feedbackItemKey('fighter', f.name),
      targetType: 'fighter',
      targetId: f.name,
      name: f.name,
      subtitle: coreNames.join(' · '),
      copyText: f.blurb,
      copySnapshot: snapshot,
      icon: f.icon,
      searchHaystack: `${f.name} ${f.shortName} ${snapshot} ${scalingPassives.map(p => `${p.name} ${p.tagline}`).join(' ')}`.toLowerCase(),
      fighter: f,
    });
  }

  return items;
}

export function getFeedbackCatalog(): readonly FeedbackCatalogItem[] {
  if (!cachedCatalog) {
    cachedCatalog = buildCatalog();
    cachedByKey = new Map(cachedCatalog.map(item => [item.key, item]));
  }
  return cachedCatalog;
}

export function getFeedbackCatalogByType(targetType: FeedbackTargetType): FeedbackCatalogItem[] {
  if (isFxFeedbackTargetType(targetType)) {
    return getFxFeedbackCatalogByType(targetType);
  }
  if (isSfxFeedbackTargetType(targetType)) {
    return getSfxFeedbackCatalogByType(targetType);
  }
  return getFeedbackCatalog().filter(item => item.targetType === targetType);
}

export function lookupFeedbackItem(
  targetType: FeedbackTargetType,
  targetId: string,
): FeedbackCatalogItem | undefined {
  if (isFxFeedbackTargetType(targetType)) {
    return lookupFxFeedbackItem(targetType, targetId);
  }
  if (isSfxFeedbackTargetType(targetType)) {
    return lookupSfxFeedbackItem(targetType, targetId);
  }
  getFeedbackCatalog();
  return cachedByKey?.get(feedbackItemKey(targetType, targetId));
}

export function getCurrentCopySnapshot(targetType: FeedbackTargetType, targetId: string): string {
  const direct = lookupFeedbackItem(targetType, targetId);
  if (direct) return direct.copySnapshot;
  if (targetType === 'weapon') {
    const w = getArmoryWeapon(targetId);
    return w ? buildWeaponCopySnapshot(w) : '';
  }
  if (targetType === 'evolution') {
    const evo = getWeaponEvolution(targetId);
    return evo ? buildEvolutionCopySnapshot(evo) : '';
  }
  if (targetType === 'passive') {
    const sp = getScalingPassive(targetId);
    return sp ? buildPassiveCopySnapshot(sp) : '';
  }
  if (targetType === 'fighter') {
    const f = FIGHTERS.find(item => item.name === targetId);
    return f ? buildFighterCopySnapshot(f) : '';
  }
  return '';
}

export function relatedItemsForFeedbackTarget(
  targetType: FeedbackTargetType,
  targetId: string,
): FeedbackCatalogItem[] {
  if (targetType === 'weapon') {
    const base = lookupFeedbackItem('weapon', targetId);
    const evos = evolutionsForWeapon(targetId)
      .map(e => lookupFeedbackItem('evolution', e.id))
      .filter((x): x is FeedbackCatalogItem => Boolean(x));
    return [...(base ? [base] : []), ...evos];
  }
  if (targetType === 'evolution') {
    const evo = getWeaponEvolution(targetId);
    if (!evo) return [];
    return relatedItemsForFeedbackTarget('weapon', evo.weaponId);
  }
  if (targetType === 'fighter') {
    const fighterItem = lookupFeedbackItem('fighter', targetId);
    const passives = scalingPassivesForFighter(targetId as CharacterName)
      .map(p => lookupFeedbackItem('passive', p.id))
      .filter((x): x is FeedbackCatalogItem => Boolean(x));
    return [...(fighterItem ? [fighterItem] : []), ...passives];
  }
  if (targetType === 'passive') {
    const sp = getScalingPassive(targetId);
    if (!sp) return [];
    return relatedItemsForFeedbackTarget('fighter', sp.fighter);
  }
  return [];
}
