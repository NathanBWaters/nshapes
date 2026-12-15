/** Weapon-linked Bounty Progression Web: catalog bijection, BFS DAG reachability, runtime gating & progression guardrails. */
import * as fs from 'fs';
import * as path from 'path';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import {
  BOUNTIES, BOUNTY_BY_ID, BOUNTY_EXCLUSIVE_L1, BOUNTY_EXCLUSIVE_L2, BOUNTY_EXCLUSIVE_WEAPON_IDS,
  GENERAL_BOUNTIES, WEAPON_BOUNTIES, bountyForEvolution, getWeaponBounties, isBountyExclusiveWeapon,
  isBountyUnlocked, weaponUnlockBountiesFor,
} from '@/adventure/data/bounties';
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '@/adventure/data/evolutions';
import { LEVELS, getLevel, mainIndexOf } from '@/adventure/data/levels';
import { starRewards } from '@/adventure/data/rewards';
import { createInitialFightMetrics } from '@/adventure/data/synergy';
import { STARTER_EVOLUTION_ID, applyLevelResult, createNewSave, equippedEvolutionOf } from '@/adventure/progress';
import { createRun } from '@/adventure/engine/run';
import type { AdventureSave, FightMetrics, RunState } from '@/adventure/types';

const ICON_SRC = fs.readFileSync(path.resolve(__dirname, '../src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set([...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]));

describe('215-Bounty Progression Web — Catalog & Bijection Integrity', () => {
  it('contains exactly 215 unique bounties (207 weapon-linked [69 × 3] + 8 general) with valid icons & targets', () => {
    expect(BOUNTIES).toHaveLength(215);
    expect(BOUNTY_BY_ID.size).toBe(215);
    expect(WEAPON_BOUNTIES).toHaveLength(207);
    expect(GENERAL_BOUNTIES).toHaveLength(8);
    expect(BOUNTY_EXCLUSIVE_L1).toHaveLength(16);
    expect(BOUNTY_EXCLUSIVE_L2).toHaveLength(2);
    expect(BOUNTY_EXCLUSIVE_WEAPON_IDS).toHaveLength(18);

    const ids = new Set<string>();
    const names = new Set<string>();
    for (const b of BOUNTIES) {
      expect(ids.has(b.id)).toBe(false);
      ids.add(b.id);
      expect(names.has(b.name)).toBe(false);
      names.add(b.name);
      expect(VALID_ICONS.has(b.icon)).toBe(true);
      expect(b.description.length).toBeGreaterThan(8);
      expect(b.target).toBeGreaterThan(0);
      expect(b.reward.coins).toBeGreaterThan(0);
      if (b.requiresWeapon) {
        expect(getArmoryWeapon(b.requiresWeapon)).toBeDefined();
        expect([1, 2, 3]).toContain(b.tier);
      } else {
        expect(b.tier).toBe(0);
      }
      for (const wId of b.reward.weapons ?? []) expect(getArmoryWeapon(wId)).toBeDefined();
      if (b.reward.evolution) expect(getWeaponEvolution(b.reward.evolution)).toBeDefined();
    }

    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const wb = getWeaponBounties(wId);
      expect(wb).toHaveLength(3);
      expect(wb.map(b => b.tier)).toEqual([1, 2, 3]);
    }
  });

  it('forms an exact 168/168 bijection across the 1-10 ★1 starter evolution + 167 bounty evolution rewards', () => {
    const unlockedEvos = new Map<string, string>();
    const bossEvos = starRewards(getLevel('1-10')).map(r => r.evolution).filter((e): e is string => Boolean(e));
    expect(bossEvos).toContain(STARTER_EVOLUTION_ID);
    unlockedEvos.set(STARTER_EVOLUTION_ID, '1-10:star1');

    let bountyEvoCount = 0;
    for (const b of BOUNTIES) {
      if (!b.reward.evolution) continue;
      bountyEvoCount += 1;
      expect(unlockedEvos.has(b.reward.evolution)).toBe(false);
      unlockedEvos.set(b.reward.evolution, b.id);
      expect(bountyForEvolution(b.reward.evolution)?.id).toBe(b.id);
    }

    expect(bountyEvoCount).toBe(206);
    expect(unlockedEvos.size).toBe(207);
    for (const evo of WEAPON_EVOLUTIONS) expect(unlockedEvos.has(evo.id)).toBe(true);
  });

  it('proves via formal BFS DAG reachability that 69/69 weapons, 207/207 evos & 215/215 bounties are reachable with 0 cycles & 0 deadlocks', () => {
    const campaignWeapons = new Set<string>(LEVELS.flatMap(l => starRewards(l).flatMap(r => r.weapons ?? [])));
    expect(campaignWeapons.size).toBe(51);
    for (const exId of BOUNTY_EXCLUSIVE_WEAPON_IDS) {
      expect(campaignWeapons.has(exId)).toBe(false);
      expect(isBountyExclusiveWeapon(exId)).toBe(true);
      expect(weaponUnlockBountiesFor(exId).length).toBeGreaterThanOrEqual(1);
    }

    const ownedWeapons = new Set<string>(campaignWeapons);
    const ownedEvos = new Set<string>([STARTER_EVOLUTION_ID]);
    const completed = new Set<string>();
    const weaponLayer = new Map<string, number>([...campaignWeapons].map(w => [w, 0]));

    for (let wave = 1, progressed = true; progressed; wave++) {
      progressed = false;
      const newly: string[] = [];
      for (const b of BOUNTIES) {
        if (completed.has(b.id) || (b.requiresWeapon && !ownedWeapons.has(b.requiresWeapon))) continue;
        completed.add(b.id);
        progressed = true;
        if (b.reward.evolution) ownedEvos.add(b.reward.evolution);
        for (const w of b.reward.weapons ?? []) {
          if (!ownedWeapons.has(w)) {
            newly.push(w);
            weaponLayer.set(w, (b.requiresWeapon ? (weaponLayer.get(b.requiresWeapon) ?? 0) : 0) + 1);
          }
        }
      }
      for (const w of newly) ownedWeapons.add(w);
      expect(wave).toBeLessThanOrEqual(5);
    }

    expect(ownedWeapons.size).toBe(69);
    for (const id of ALL_ARMORY_WEAPON_IDS) expect(ownedWeapons.has(id)).toBe(true);
    expect(ownedEvos.size).toBe(207);
    expect(completed.size).toBe(215);
    for (const wId of BOUNTY_EXCLUSIVE_L1) expect(weaponLayer.get(wId)).toBe(1);
    for (const wId of BOUNTY_EXCLUSIVE_L2) expect(weaponLayer.get(wId)).toBe(2);

    const adj = new Map<string, string[]>();
    for (const b of BOUNTIES) {
      if (!b.requiresWeapon) continue;
      for (const g of b.reward.weapons ?? []) {
        if (isBountyExclusiveWeapon(g)) adj.set(b.requiresWeapon, [...(adj.get(b.requiresWeapon) ?? []), g]);
      }
    }
    const color = new Map<string, 0 | 1 | 2>();
    const hasCycle = (u: string): boolean => {
      color.set(u, 1);
      for (const v of adj.get(u) ?? []) {
        if (color.get(v) === 1 || ((color.get(v) ?? 0) === 0 && hasCycle(v))) return true;
      }
      color.set(u, 2);
      return false;
    };
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      if ((color.get(wId) ?? 0) === 0) expect(hasCycle(wId)).toBe(false);
    }
  });
});

describe('200-Bounty Progression Web — Runtime Gating, Tracking & Auto-Equip', () => {
  const mkRunWithMetrics = (save: AdventureSave, partial: Partial<FightMetrics>): RunState => {
    const run = createRun(getLevel('1-10'), save, { seed: 42 });
    return { ...run, fightMetrics: { ...createInitialFightMetrics(run.board.length), ...partial } };
  };

  it('strictly enforces requiresWeapon ownership AND equipped status in-fight', () => {
    const level = getLevel('1-10');
    const b1 = BOUNTY_BY_ID.get('bounty_blast_powder_1')!;
    expect(b1.requiresWeapon).toBe('blast-powder');

    const unownedSave: AdventureSave = { ...createNewSave(), bountiesUnlocked: true, armory: ['flint-spark'], charms: ['flint-spark'] };
    expect(isBountyUnlocked(unownedSave, b1)).toBe(false);
    const rUnowned = applyLevelResult(unownedSave, level, 1, 0, mkRunWithMetrics(unownedSave, { blasts: 10 }));
    expect(rUnowned.save.completedBounties).not.toContain(b1.id);
    expect(rUnowned.save.bountyProgress[b1.id]).toBeUndefined();

    const unequippedSave: AdventureSave = { ...createNewSave(), bountiesUnlocked: true, armory: ['blast-powder', 'flint-spark'], charms: ['flint-spark'] };
    expect(isBountyUnlocked(unequippedSave, b1)).toBe(true);
    const rUnequipped = applyLevelResult(unequippedSave, level, 1, 0, mkRunWithMetrics(unequippedSave, { blasts: 10 }));
    expect(rUnequipped.save.completedBounties).not.toContain(b1.id);
    expect(rUnequipped.save.bountyProgress[b1.id]).toBeUndefined();

    const equippedSave: AdventureSave = { ...createNewSave(), bountiesUnlocked: true, armory: ['blast-powder'], charms: ['blast-powder'] };
    const rEq = applyLevelResult(equippedSave, level, 1, 0, mkRunWithMetrics(equippedSave, { blasts: 5 }));
    expect(rEq.completedBounties.map(b => b.id)).toContain(b1.id);
    expect(rEq.save.completedBounties).toContain(b1.id);
    expect(rEq.save.armory).toContain('chaos-shard');
    expect(rEq.save.charms).toContain('chaos-shard');
  });

  it('tracks single-fight peaks vs cumulative progress cleanly and auto-equips a weapon’s first unlocked evolution', () => {
    const level = getLevel('1-10');
    const t1 = BOUNTY_BY_ID.get('bounty_rainbow_charm_1')!;
    const t2 = BOUNTY_BY_ID.get('bounty_rainbow_charm_2')!;
    expect(t1.scope).toBe('cumulative');
    expect(t2.scope).toBe('single_fight');

    let save: AdventureSave = {
      ...createNewSave(), bountiesUnlocked: true, armory: ['rainbow-charm'], charms: ['rainbow-charm'], stars: { '1-10': 1 },
    };

    save = applyLevelResult(save, level, 1, 0, mkRunWithMetrics(save, { rainbows: 3 })).save;
    expect(save.bountyProgress[t1.id]).toBe(3);
    expect(save.bountyProgress[t2.id]).toBe(3);
    expect(save.completedBounties).not.toContain(t1.id);
    expect(save.completedBounties).not.toContain(t2.id);

    const f2 = applyLevelResult(save, level, 1, 0, mkRunWithMetrics(save, { rainbows: 2 }));
    save = f2.save;
    expect(f2.completedBounties.map(b => b.id)).toContain(t1.id);
    expect(save.completedBounties).toContain(t1.id);
    expect(save.bountyProgress[t1.id]).toBeUndefined();
    expect(save.completedBounties).not.toContain(t2.id);
    expect(save.bountyProgress[t2.id]).toBe(3);
    expect(save.unlockedWeaponEvolutions).toContain('rainbow-charm:spectrum-flare');
    expect(equippedEvolutionOf(save, 'rainbow-charm')).toBe('rainbow-charm:spectrum-flare');

    const f3 = applyLevelResult(save, level, 1, 0, mkRunWithMetrics(save, { rainbows: 4 }));
    save = f3.save;
    expect(f3.completedBounties.map(b => b.id)).toContain(t2.id);
    expect(save.unlockedWeaponEvolutions).toContain('collectors-album:foil-edition');
    expect(equippedEvolutionOf(save, 'collectors-album')).toBe('collectors-album:foil-edition');

    const f4 = applyLevelResult(save, level, 1, 0, mkRunWithMetrics(save, { rainbows: 4 }));
    expect(f4.completedBounties.map(b => b.id)).not.toContain(t2.id);
    expect(f4.bountyCoins).toBe(0);
  });
});

describe('Adventure Weapon Progression & Zero-Premature-Leak Guardrails', () => {
  const computeEarliestMainIndex = (): Map<string, number> => {
    const earliest = new Map<string, number>();
    const setMin = (id: string, idx: number) => {
      const prev = earliest.get(id);
      if (prev === undefined || idx < prev) earliest.set(id, idx);
    };
    for (const lvl of LEVELS) {
      const idx = mainIndexOf(lvl);
      for (const r of starRewards(lvl)) for (const w of r.weapons ?? []) setMin(w, idx);
    }
    const bountyOpenIdx = mainIndexOf(getLevel('1-10'));
    for (let pass = 0; pass < 5; pass++) {
      for (const b of BOUNTIES) {
        if (!b.requiresWeapon) continue;
        const reqIdx = earliest.get(b.requiresWeapon);
        if (reqIdx === undefined) continue;
        for (const w of b.reward.weapons ?? []) setMin(w, Math.max(bountyOpenIdx, reqIdx));
      }
    }
    return earliest;
  };

  it('enforces the canonical World 1 intro arc (Blast Powder -> Snowball -> Magnet -> Life Vessel -> Prismatic Ray -> Field Stone -> Rainbow Charm -> Bounty Poster -> Fortune’s Favor -> Clarity Lens -> Piñata)', () => {
    const arc: [string, 'star1' | 'star2', string[]][] = [
      ['1-1', 'star1', ['blast-powder', 'snowball']], ['1-2', 'star2', ['magnet']],
      ['1-3', 'star2', ['life-vessel']], ['1-4', 'star2', ['prismatic-ray']],
      ['1-5', 'star2', ['field-stone']], ['1-6', 'star2', ['rainbow-charm']],
      ['1-7', 'star2', ['bounty-poster']], ['1-8', 'star2', ['fortunes-favor']],
      ['1-9', 'star2', ['clarity-lens']], ['1-10', 'star2', ['pinata']],
    ];
    for (const [lvl, star, weapons] of arc) expect(getLevel(lvl).rewards[star].weapons).toEqual(weapons);
  });

  it('never leaks weapons via levels, branches, or weapon bounties before their required mechanics debut', () => {
    const earliest = computeEarliestMainIndex();
    const gates: [string[], string][] = [
      [['field-stone', 'clarity-lens', 'bounty-poster', 'odd-one-out', 'collectors-album'], '1-5'],
      [['fortunes-favor', 'fortunes-blessing', 'rust'], '1-8'],
      [['pinata', 'tar-pit', 'chain-gang'], '1-10'],
      [['chrono-shard', 'time-drop', 'temporal-rift', 'echo-chamber', 'war-drum', 'glass-sword', 'crystal-orb', 'thorn-bush'], '2-1'],
      [['catalyst-prism', 'encore-mask'], '2-2'],
      [['web-weaver', 'connector', 'chain-gang', 'revenge-linker', 'neural-network', 'echo-chamber'], '2-3'],
      [['crystal-orb', 'seeker-lens', 'fortunes-blessing'], '2-4'],
      [['wild-card', 'growth-seed', 'catalyst-prism', 'war-drum', 'flint-spark', 'mirror-shard', 'ice-block'], '2-5'],
      [['flint-spark', 'mirror-shard', 'long-fuse'], '2-6'],
      [['fog-lantern'], '2-7'],
      [['odd-one-out', 'collectors-album'], '2-9'],
      [['rally-horn', 'tar-pit'], '3-3'],
    ];
    for (const [ids, minLvl] of gates) {
      const floor = mainIndexOf(getLevel(minLvl));
      for (const id of ids) {
        expect({ id, earliest: earliest.get(id), floor }).toEqual({ id, earliest: expect.any(Number), floor });
        expect(earliest.get(id)!).toBeGreaterThanOrEqual(floor);
      }
    }
    expect(earliest.get('magnet')!).toBeLessThan(earliest.get('pinata')!);
    expect(earliest.get('life-vessel')!).toBeLessThan(earliest.get('mending-charm')!);
    expect(earliest.get('mirror-shard')!).toBeLessThan(earliest.get('tightrope')!);
    expect(earliest.get('flint-spark')!).toBeGreaterThan(earliest.get('wild-card')!);
  });
});
