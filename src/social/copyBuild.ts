/**
 * "Copy Build" Engine for TrioEvo Adventure Leaderboards & Shared Replays.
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

  const canonicalFighter = normalizeFighterName(build.fighter);
  if (VALID_FIGHTERS.has(canonicalFighter)) {
    const f = canonicalFighter as CharacterName;
    totalRequested += 1;
    if (next.unlockedFighters.includes(f)) {
      next = { ...next, selectedFighter: f };
      appliedCount += 1;
    } else {
      missing.push({ kind: 'fighter', id: f, label: f, reason: unlockHint({ kind: 'fighter', id: f }, save) ?? 'Rescue this fighter in Adventure.' });
    }
  }

  const slotCap = charmSlotsOf(next);
  const ownedToEquip: string[] = [];
  const seenWeapons = new Set<string>();
  for (const entry of build.weapons ?? []) {
    if (!entry?.id || seenWeapons.has(entry.id)) continue;
    seenWeapons.add(entry.id);
    const def = getArmoryWeapon(entry.id);
    if (!def) continue;
    totalRequested += 1;
    if (!next.armory.includes(entry.id)) {
      missing.push({ kind: 'weapon', id: entry.id, label: def.name, reason: unlockHint({ kind: 'weapon', id: entry.id }, save) ?? 'Unlock in Adventure Mode.' });
    } else if (ownedToEquip.length >= slotCap) {
      const slotNum = ownedToEquip.length + 1;
      missing.push({ kind: 'weapon_slot', id: entry.id, label: `${def.name} (Slot #${slotNum})`, reason: weaponSlotMilestoneHint(slotNum <= 4 ? 4 : slotNum === 5 ? 5 : 6) });
    } else {
      ownedToEquip.push(entry.id);
      appliedWeapons.push(entry.id);
      appliedCount += 1;
    }
  }
  if (ownedToEquip.length > 0) next = { ...next, charms: ownedToEquip };

  const seenEvos = new Set<string>();
  for (const entry of build.weapons ?? []) {
    if (!entry?.id || !entry.evolutionId || seenEvos.has(entry.id)) continue;
    seenEvos.add(entry.id);
    const evo = getWeaponEvolution(entry.evolutionId);
    if (!evo || evo.weaponId !== entry.id) continue;
    totalRequested += 1;
    const ownsEvo = (next.unlockedWeaponEvolutions ?? []).includes(entry.evolutionId);
    if (ownsEvo && ownedToEquip.includes(entry.id)) {
      next = equipWeaponEvolution(next, entry.id, entry.evolutionId);
      appliedEvolutions.push(entry.evolutionId);
      appliedCount += 1;
    } else {
      missing.push({
        kind: 'evolution',
        id: entry.evolutionId,
        label: evo.name,
        reason: ownsEvo
          ? 'Requires its parent weapon in your belt.'
          : (unlockHint({ kind: 'evolution', id: entry.evolutionId }, save) ?? 'Complete weapon bounties to unlock.'),
      });
    }
  }

  const summary =
    missing.length === 0
      ? `Copied full build (${appliedCount}/${totalRequested} equipped)!`
      : `Copied ${appliedCount}/${totalRequested} · ${missing.length} ${missing.length === 1 ? 'item' : 'items'} not available yet`;

  return { save: next, appliedCount, totalRequested, appliedFighter: next.selectedFighter, appliedWeapons, appliedEvolutions, missing, summary };
}
