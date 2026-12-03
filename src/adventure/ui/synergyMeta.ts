/**
 * Canonical UI metadata, Armory Synergy filter helpers & belt-summary selectors
 * for the 28-Node Synergy Graph.
 *
 * Syncs 1:1 with `SYNERGY_ATTR_META`, `SYNERGY_FILTER_GROUPS`, and
 * `WEAPON_SYNERGY_PROFILES` in `src/adventure/data/synergy.ts` so Armory filters,
 * `WeaponExplainer.tsx`, `LevelPreview.tsx`, `SharedCards.tsx`, and Starfall
 * Summit share one color-coded, accessible palette (Sakurai Ep. #132 & #238).
 */
import type {
  SynergyAttrDef,
  SynergyAttrId,
  SynergyEdgeRole,
  SynergyFilterGroupDef,
  SynergyFilterGroupId,
  SynergyRole,
} from '../types';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  SYNERGY_FILTER_GROUP_MAP,
  beltSynergyOverlap,
  evolutionSynergyAttrs,
  expandFilterGroups,
  filterGroupForAttr,
  getWeaponSynergyProfile,
  matchWeaponToSynergyFilter,
  weaponSynergyAttrs,
  type SynergyBeltLink,
} from '../data/synergy';

export type {
  SynergyAttrDef,
  SynergyAttrId,
  SynergyBeltLink,
  SynergyEdgeRole,
  SynergyFilterGroupDef,
  SynergyFilterGroupId,
  SynergyRole,
};
export {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  SYNERGY_FILTER_GROUP_MAP,
  beltSynergyOverlap,
  evolutionSynergyAttrs,
  expandFilterGroups,
  filterGroupForAttr,
  getWeaponSynergyProfile,
  matchWeaponToSynergyFilter,
  weaponSynergyAttrs,
};

export interface SynergyRoleMeta {
  glyph: '▲' | '◆' | '★';
  label: string;
  shortLabel: string;
  verb: string;
}

export interface SynergyEdgeRoleMeta {
  glyph: '▲' | '◆' | '⇄';
  label: string;
  shortLabel: string;
  verb: string;
}

/** Legacy role indicators retained for backwards compatibility. */
export const SYNERGY_ROLE_META: Readonly<Record<SynergyRole, SynergyRoleMeta>> = {
  producer: { glyph: '▲', label: 'ENABLES', shortLabel: 'Enables', verb: 'Enables' },
  consumer: { glyph: '◆', label: 'PAYOFF', shortLabel: 'Payoff', verb: 'Pays off' },
  amplifier: { glyph: '★', label: 'AMPLIFIES', shortLabel: 'Boosts', verb: 'Amplifies' },
};

/** Canonical 28-node edge role badges (`Enables` / `Payoff` / `Tradeoff`) for `WeaponExplainer.tsx`. */
export const SYNERGY_EDGE_ROLE_META: Readonly<Record<SynergyEdgeRole, SynergyEdgeRoleMeta>> = {
  enabler: { glyph: '▲', label: 'ENABLES', shortLabel: 'Enables', verb: 'Enables' },
  payoff: { glyph: '◆', label: 'PAYOFF', shortLabel: 'Payoff', verb: 'Pays off' },
  anti: { glyph: '⇄', label: 'TRADEOFF', shortLabel: 'Tradeoff', verb: 'Trades off' },
};

/** Safe canonical lookup for any SynergyAttrId visual metadata. */
export const getSynergyAttrMeta = (attr: SynergyAttrId): SynergyAttrDef => SYNERGY_ATTR_META[attr];

/** Safe lookup for any Armory filter group chip metadata. */
export const getSynergyFilterGroupMeta = (groupId: SynergyFilterGroupId): SynergyFilterGroupDef =>
  SYNERGY_FILTER_GROUP_MAP[groupId];

/**
 * Summarize shared Synergy Graph links across an equipped weapon belt
 * (returns attributes touched by `minCount` or more weapons, default 2,
 * sorted by count desc then canonical order).
 */
export const summarizeBeltSynergies = (
  weaponIds: readonly string[],
  minCount = 2
): SynergyBeltLink[] => {
  const byAttr = new Map<SynergyAttrId, string[]>();
  const uniqueIds = [...new Set(weaponIds)];
  for (const wId of uniqueIds) {
    for (const attr of weaponSynergyAttrs(wId)) {
      const list = byAttr.get(attr);
      if (list) list.push(wId);
      else byAttr.set(attr, [wId]);
    }
  }
  const orderIndex = new Map<SynergyAttrId, number>(SYNERGY_ATTR_IDS.map((id, i) => [id, i]));
  const links: SynergyBeltLink[] = [];
  for (const [attr, ids] of byAttr.entries()) {
    if (ids.length < minCount) continue;
    links.push({
      attr,
      meta: SYNERGY_ATTR_META[attr],
      count: ids.length,
      weaponIds: ids,
    });
  }
  return links.sort(
    (a, b) =>
      b.count - a.count ||
      (orderIndex.get(a.attr) ?? 99) - (orderIndex.get(b.attr) ?? 99)
  );
};

/**
 * Set of Synergy attributes touched by OTHER equipped belt weapons (excluding
 * `excludeWeaponId`), used to light up matching Synergy tags inside `WeaponExplainer`.
 */
export const beltSynergyAttrSet = (
  weaponIds: readonly string[],
  excludeWeaponId?: string
): ReadonlySet<SynergyAttrId> => {
  const out = new Set<SynergyAttrId>();
  for (const wId of weaponIds) {
    if (excludeWeaponId && wId === excludeWeaponId) continue;
    for (const a of weaponSynergyAttrs(wId)) out.add(a);
  }
  return out;
};
