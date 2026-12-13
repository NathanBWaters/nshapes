/**
 * Live Item Feedback Catalog (Weapons, Evolutions, Passives, Fighters).
 * Pure TypeScript with zero RN imports so in-app Decks and Node CLI share one source of truth.
 */
import type { IconName } from '@/components/Icon';
import type { CharacterName, Weapon } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { FIGHTERS } from '@/adventure/data/fighters';
import { getPassive, PASSIVES } from '@/adventure/data/passives';
import { WEAPON_GROWTH, growthText } from '@/adventure/data/weaponGrowth';
import { WEAPON_EVOLUTIONS, evolutionConditionText, evolutionsForWeapon, getWeaponEvolution } from '@/adventure/data/weaponEvolutions';
import { weaponRole, WEAPON_ROLES } from '@/adventure/data/weaponRoles';
import type { FighterDef, PassiveDef, PassiveId, SynergyAttrId, WeaponEvolutionDef } from '@/adventure/types';
import { feedbackItemKey, isFxFeedbackTargetType, isSfxFeedbackTargetType, type FeedbackTargetType } from './protocol';
import {
  getFxFeedbackCatalogByType, getSfxFeedbackCatalogByType, lookupFxFeedbackItem, lookupSfxFeedbackItem, type FxShowcaseSpec,
} from './fxCatalog';

export {
  describeWeaponForSong, getFxFeedbackCatalog, getFxFeedbackCatalogByType,
  getSfxFeedbackCatalog, getSfxFeedbackCatalogByType, lookupFxFeedbackItem, lookupSfxFeedbackItem,
  type FxAudioSpec, type FxFeedbackCatalogItem, type FxShowcaseSpec, type SfxFeedbackCatalogItem,
} from './fxCatalog';

export interface FeedbackCatalogItem {
  key: string; targetType: FeedbackTargetType; targetId: string;
  name: string; subtitle: string; copyText: string; copySnapshot: string;
  icon: IconName; parentId?: string; parentName?: string;
  lifecycleLabel?: string; conditionText?: string; synergyIds?: readonly SynergyAttrId[];
  searchHaystack: string; weapon?: Weapon; evolution?: WeaponEvolutionDef;
  corePassive?: PassiveDef; fighter?: FighterDef; fxSpec?: FxShowcaseSpec;
}

const roleLabel = (id: string): string => WEAPON_ROLES.find(r => r.id === weaponRole(id))?.label ?? '';

function buildWeaponSnapshot(w: Weapon): string {
  const lines = (WEAPON_GROWTH[w.id] ?? []).map(growthText).filter(Boolean);
  return lines.length === 0 ? w.description : `${w.description} | Growth: ${lines.join(' ')}`;
}

const buildEvoSnapshot = (evo: WeaponEvolutionDef): string =>
  `[${evo.oneShot ? 'One-Shot' : 'Permanent'}] ${evolutionConditionText(evo)} -> ${evo.tagline}`;
const buildPassiveSnapshot = (fighter: CharacterName, p: PassiveDef): string =>
  `${fighter} Passive (${p.name}): ${p.text}`;
const buildFighterSnapshot = (f: FighterDef): string =>
  `${f.blurb} | ${f.passives.map(pid => `${getPassive(pid).name}: ${getPassive(pid).text}`).join(' | ')}`;

let cachedCatalog: readonly FeedbackCatalogItem[] | null = null;
let cachedByKey: ReadonlyMap<string, FeedbackCatalogItem> | null = null;

function buildCatalog(): readonly FeedbackCatalogItem[] {
  const items: FeedbackCatalogItem[] = [];

  for (const id of ALL_ARMORY_WEAPON_IDS) {
    const w = getArmoryWeapon(id);
    if (!w) continue;
    const role = roleLabel(w.id);
    const snapshot = buildWeaponSnapshot(w);
    const evoText = evolutionsForWeapon(w.id).map(e => `${e.name} ${e.tagline}`).join(' ');
    items.push({
      key: feedbackItemKey('weapon', w.id), targetType: 'weapon', targetId: w.id,
      name: w.name, subtitle: role || 'Weapon', copyText: w.description, copySnapshot: snapshot,
      icon: (w.icon as IconName) || 'lorc/crossed-swords',
      searchHaystack: `${w.name} ${w.id} ${role} ${snapshot} ${evoText}`.toLowerCase(),
      weapon: w,
    });
  }

  for (const evo of WEAPON_EVOLUTIONS) {
    const parent = getArmoryWeapon(evo.weaponId);
    const parentName = parent?.name ?? evo.weaponId;
    const cond = evolutionConditionText(evo);
    const lifecycleLabel = evo.oneShot ? 'One-Shot' : 'Permanent';
    const synergyIds = [...(evo.synergyTags ?? [])];
    items.push({
      key: feedbackItemKey('evolution', evo.id), targetType: 'evolution', targetId: evo.id,
      name: evo.name, subtitle: `${parentName} · ${lifecycleLabel}`, copyText: evo.tagline,
      copySnapshot: buildEvoSnapshot(evo), icon: evo.icon, parentId: evo.weaponId, parentName,
      lifecycleLabel, conditionText: cond, synergyIds,
      searchHaystack: `${evo.name} ${evo.id} ${parentName} ${cond} ${evo.tagline} ${synergyIds.join(' ')}`.toLowerCase(),
      weapon: parent, evolution: evo,
    });
  }

  for (const f of FIGHTERS) {
    for (const pid of f.passives) {
      const p = getPassive(pid);
      items.push({
        key: feedbackItemKey('passive', pid), targetType: 'passive', targetId: pid,
        name: p.name, subtitle: `${f.name} · Fighter Passive`, copyText: p.text,
        copySnapshot: buildPassiveSnapshot(f.name, p), icon: p.icon, parentId: f.name, parentName: f.name,
        searchHaystack: `${p.name} ${pid} ${f.name} ${p.text}`.toLowerCase(),
        corePassive: p, fighter: f,
      });
    }
  }

  for (const f of FIGHTERS) {
    const snapshot = buildFighterSnapshot(f);
    items.push({
      key: feedbackItemKey('fighter', f.name), targetType: 'fighter', targetId: f.name,
      name: f.name, subtitle: f.passives.map(pid => getPassive(pid).name).join(' · '),
      copyText: f.blurb, copySnapshot: snapshot, icon: f.icon,
      searchHaystack: `${f.name} ${f.shortName} ${snapshot}`.toLowerCase(),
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
  if (isFxFeedbackTargetType(targetType)) return getFxFeedbackCatalogByType(targetType);
  if (isSfxFeedbackTargetType(targetType)) return getSfxFeedbackCatalogByType(targetType);
  return getFeedbackCatalog().filter(item => item.targetType === targetType);
}

export function lookupFeedbackItem(targetType: FeedbackTargetType, targetId: string): FeedbackCatalogItem | undefined {
  if (isFxFeedbackTargetType(targetType)) return lookupFxFeedbackItem(targetType, targetId);
  if (isSfxFeedbackTargetType(targetType)) return lookupSfxFeedbackItem(targetType, targetId);
  getFeedbackCatalog();
  return cachedByKey?.get(feedbackItemKey(targetType, targetId));
}

export function getCurrentCopySnapshot(targetType: FeedbackTargetType, targetId: string): string {
  const direct = lookupFeedbackItem(targetType, targetId);
  if (direct) return direct.copySnapshot;
  if (targetType === 'weapon') { const w = getArmoryWeapon(targetId); return w ? buildWeaponSnapshot(w) : ''; }
  if (targetType === 'evolution') { const evo = getWeaponEvolution(targetId); return evo ? buildEvoSnapshot(evo) : ''; }
  if (targetType === 'passive') {
    const p = PASSIVES[targetId as PassiveId];
    const owner = FIGHTERS.find(f => f.passives.includes(targetId as PassiveId));
    return p && owner ? buildPassiveSnapshot(owner.name, p) : '';
  }
  if (targetType === 'fighter') { const f = FIGHTERS.find(item => item.name === targetId); return f ? buildFighterSnapshot(f) : ''; }
  return '';
}

const collectItems = (type: FeedbackTargetType, ids: readonly string[]): FeedbackCatalogItem[] =>
  ids.map(id => lookupFeedbackItem(type, id)).filter((x): x is FeedbackCatalogItem => Boolean(x));

export function relatedItemsForFeedbackTarget(targetType: FeedbackTargetType, targetId: string): FeedbackCatalogItem[] {
  if (targetType === 'weapon') {
    return [...collectItems('weapon', [targetId]), ...collectItems('evolution', evolutionsForWeapon(targetId).map(e => e.id))];
  }
  if (targetType === 'evolution') {
    const evo = getWeaponEvolution(targetId);
    return evo ? relatedItemsForFeedbackTarget('weapon', evo.weaponId) : [];
  }
  if (targetType === 'fighter') {
    const owner = FIGHTERS.find(f => f.name === (targetId as CharacterName));
    return [...collectItems('fighter', [targetId]), ...collectItems('passive', owner?.passives ?? [])];
  }
  if (targetType === 'passive') {
    const owner = FIGHTERS.find(f => f.passives.includes(targetId as PassiveId));
    return owner ? relatedItemsForFeedbackTarget('fighter', owner.name) : [];
  }
  return [];
}
