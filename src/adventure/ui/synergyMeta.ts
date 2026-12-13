/** Canonical UI metadata, Armory Synergy filter helpers & belt-summary selectors. */
import type {
  SynergyAttrDef, SynergyAttrId, SynergyEdgeRole,
  SynergyFilterGroupDef, SynergyFilterGroupId, SynergyRole,
} from '../types';
import {
  SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, SYNERGY_FILTER_GROUP_MAP,
  beltSynergyOverlap, evolutionSynergyAttrs, expandFilterGroups, filterGroupForAttr,
  getWeaponSynergyProfile, matchWeaponToSynergyFilter, weaponSynergyAttrs,
  type SynergyBeltLink,
} from '../data/synergy';

export type {
  SynergyAttrDef, SynergyAttrId, SynergyBeltLink, SynergyEdgeRole,
  SynergyFilterGroupDef, SynergyFilterGroupId, SynergyRole,
};
export {
  SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, SYNERGY_FILTER_GROUP_MAP,
  beltSynergyOverlap, evolutionSynergyAttrs, expandFilterGroups, filterGroupForAttr,
  getWeaponSynergyProfile, matchWeaponToSynergyFilter, weaponSynergyAttrs,
};

export interface SynergyRoleMeta { glyph: '▲' | '◆' | '★'; label: string; shortLabel: string; verb: string; }
export interface SynergyEdgeRoleMeta { glyph: '▲' | '◆' | '⇄'; label: string; shortLabel: string; verb: string; }

export const SYNERGY_ROLE_META: Readonly<Record<SynergyRole, SynergyRoleMeta>> = {
  producer: { glyph: '▲', label: 'ENABLES', shortLabel: 'Enables', verb: 'Enables' },
  consumer: { glyph: '◆', label: 'PAYOFF', shortLabel: 'Payoff', verb: 'Pays off' },
  amplifier: { glyph: '★', label: 'AMPLIFIES', shortLabel: 'Boosts', verb: 'Amplifies' },
};

export const SYNERGY_EDGE_ROLE_META: Readonly<Record<SynergyEdgeRole, SynergyEdgeRoleMeta>> = {
  enabler: { glyph: '▲', label: 'ENABLES', shortLabel: 'Enables', verb: 'Enables' },
  payoff: { glyph: '◆', label: 'PAYOFF', shortLabel: 'Payoff', verb: 'Pays off' },
  anti: { glyph: '⇄', label: 'TRADEOFF', shortLabel: 'Tradeoff', verb: 'Trades off' },
};

export const getSynergyAttrMeta = (attr: SynergyAttrId): SynergyAttrDef => SYNERGY_ATTR_META[attr];
export const getSynergyFilterGroupMeta = (groupId: SynergyFilterGroupId): SynergyFilterGroupDef =>
  SYNERGY_FILTER_GROUP_MAP[groupId];

const ATTR_ORDER = new Map<SynergyAttrId, number>(SYNERGY_ATTR_IDS.map((id, i) => [id, i]));

export const summarizeBeltSynergies = (weaponIds: readonly string[], minCount = 2): SynergyBeltLink[] => {
  const byAttr = new Map<SynergyAttrId, string[]>();
  for (const wId of new Set(weaponIds)) {
    for (const attr of weaponSynergyAttrs(wId)) {
      const list = byAttr.get(attr);
      if (list) list.push(wId);
      else byAttr.set(attr, [wId]);
    }
  }
  const links: SynergyBeltLink[] = [];
  for (const [attr, ids] of byAttr.entries()) {
    if (ids.length >= minCount) links.push({ attr, meta: SYNERGY_ATTR_META[attr], count: ids.length, weaponIds: ids });
  }
  return links.sort((a, b) => b.count - a.count || (ATTR_ORDER.get(a.attr) ?? 99) - (ATTR_ORDER.get(b.attr) ?? 99));
};

export const beltSynergyAttrSet = (weaponIds: readonly string[], excludeWeaponId?: string): ReadonlySet<SynergyAttrId> => {
  const out = new Set<SynergyAttrId>();
  for (const wId of weaponIds) {
    if (excludeWeaponId && wId === excludeWeaponId) continue;
    for (const a of weaponSynergyAttrs(wId)) out.add(a);
  }
  return out;
};
