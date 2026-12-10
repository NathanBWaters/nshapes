/**
 * "Copy Build" Engine for NShapes Adventure Leaderboards & Shared Replays.
 *
 * Equips every Fighter, Armory Weapon, Per-Weapon Evolution, and Skill Tree
 * Node from a target build that the player already owns, and returns an exact
 * itemized list of unavailable items/skills enriched with `unlockHint()` so
 * players immediately see "X items/skills not available" + how to unlock them.
 */
import type { CharacterName } from '@/types';
import { normalizeFighterName } from '@/utils/fighterMigration';
import type { AdventureSave } from '@/adventure/types';
import { FIGHTERS } from '@/adventure/data/fighters';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { unlockHint, weaponSlotMilestoneHint } from '@/adventure/data/rewards';
import { charmSlotsOf } from '@/adventure/loadout';
import { equipWeaponEvolution } from '@/adventure/progress';
import type { SocialBuildSnapshot } from './protocol';

export type CopyBuildItemKind = 'fighter' | 'weapon' | 'weapon_slot' | 'evolution';

export interface CopyBuildMissingItem {
  kind: CopyBuildItemKind;
  id: string;
  label: string;
  reason: string;
}

export interface CopyBuildResult {
  save: AdventureSave;
  appliedCount: number;
  totalRequested: number;
  appliedFighter: CharacterName;
  appliedWeapons: string[];
  appliedEvolutions: string[];
  missing: CopyBuildMissingItem[];
  /** Crisp headline banner for toast/modal feedback. */
  summary: string;
}

const VALID_FIGHTERS = new Set<string>(FIGHTERS.map(f => f.name));

export function applyCopiedBuild(save: AdventureSave, build: SocialBuildSnapshot): CopyBuildResult {
  let next: AdventureSave = { ...save };
  const missing: CopyBuildMissingItem[] = [];
  const appliedWeapons: string[] = [];
  const appliedEvolutions: string[] = [];
  let appliedCount = 0;
  let totalRequested = 0;

  // 1. Fighter (migrate legacy Badger -> Panda and Pelican -> Axolotl from older shared builds)
  const canonicalBuildFighter = normalizeFighterName(build.fighter);
  const requestedFighter = VALID_FIGHTERS.has(canonicalBuildFighter)
    ? (canonicalBuildFighter as CharacterName)
    : null;
  if (requestedFighter) {
    totalRequested += 1;
    if (next.unlockedFighters.includes(requestedFighter)) {
      next = { ...next, selectedFighter: requestedFighter };
      appliedCount += 1;
    } else {
      missing.push({
        kind: 'fighter',
        id: requestedFighter,
        label: requestedFighter,
        reason: unlockHint({ kind: 'fighter', id: requestedFighter }, save) ?? 'Rescue this fighter in Adventure.',
      });
    }
  }

  // 2. Armory Weapons (respect unlocked weapon belt slot capacity)
  const slotCap = charmSlotsOf(next);
  const ownedToEquip: string[] = [];
  const seenWeaponIds = new Set<string>();
  for (const entry of build.weapons ?? []) {
    if (!entry?.id || seenWeaponIds.has(entry.id)) continue;
    seenWeaponIds.add(entry.id);
    const def = getArmoryWeapon(entry.id);
    if (!def) continue;
    totalRequested += 1;

    if (!next.armory.includes(entry.id)) {
      missing.push({
        kind: 'weapon',
        id: entry.id,
        label: def.name,
        reason: unlockHint({ kind: 'weapon', id: entry.id }, save) ?? 'Unlock in Adventure Mode.',
      });
      continue;
    }

    if (ownedToEquip.length >= slotCap) {
      const neededSlot = (ownedToEquip.length + 1) as 4 | 5 | 6;
      const hintSlot = neededSlot <= 4 ? 4 : neededSlot === 5 ? 5 : 6;
      missing.push({
        kind: 'weapon_slot',
        id: entry.id,
        label: `${def.name} (Slot #${ownedToEquip.length + 1})`,
        reason: weaponSlotMilestoneHint(hintSlot),
      });
      continue;
    }

    ownedToEquip.push(entry.id);
    appliedWeapons.push(entry.id);
    appliedCount += 1;
  }

  // Only overwrite equipped charms when at least one requested weapon is owned (never wipe belt to empty)
  if (ownedToEquip.length > 0) {
    next = { ...next, charms: ownedToEquip };
  }

  // 3. Per-Weapon Evolutions (deduplicated by weapon + evolutionId)
  const seenEvoWeaponIds = new Set<string>();
  for (const entry of build.weapons ?? []) {
    if (!entry?.id || !entry.evolutionId || seenEvoWeaponIds.has(entry.id)) continue;
    seenEvoWeaponIds.add(entry.id);
    const evo = getWeaponEvolution(entry.evolutionId);
    if (!evo) continue;
    totalRequested += 1;

    const ownsEvo = (next.unlockedWeaponEvolutions ?? []).includes(entry.evolutionId);
    const weaponEquipped = ownedToEquip.includes(entry.id);
    if (ownsEvo && weaponEquipped) {
      next = equipWeaponEvolution(next, entry.id, entry.evolutionId);
      appliedEvolutions.push(entry.evolutionId);
      appliedCount += 1;
    } else if (!ownsEvo) {
      missing.push({
        kind: 'evolution',
        id: entry.evolutionId,
        label: evo.name,
        reason: unlockHint({ kind: 'evolution', id: entry.evolutionId }, save) ?? 'Complete weapon bounties to unlock.',
      });
    } else {
      missing.push({
        kind: 'evolution',
        id: entry.evolutionId,
        label: evo.name,
        reason: 'Requires its parent weapon in your belt.',
      });
    }
  }

  const missingCount = missing.length;
  const summary =
    missingCount === 0
      ? `Copied full build (${appliedCount}/${totalRequested} equipped)!`
      : `Copied ${appliedCount}/${totalRequested} · ${missingCount} ${missingCount === 1 ? 'item' : 'items'} not available yet`;

  return {
    save: next,
    appliedCount,
    totalRequested,
    appliedFighter: next.selectedFighter,
    appliedWeapons,
    appliedEvolutions,
    missing,
    summary,
  };
}
