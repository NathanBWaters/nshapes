import { LEVELS, MAIN_LEVELS, branchStars, branchUnlockChallengeId, getLevel } from '@/adventure/data/levels';
import { FIGHTERS } from '@/adventure/data/fighters';
import { BOUNTIES, BOUNTY_EXCLUSIVE_WEAPON_IDS, isBountyExclusiveWeapon } from '@/adventure/data/bounties';
import { BIOMES } from '@/adventure/data/biomes';
import { CAMPAIGN_FEATURES } from '@/adventure/data/features';
import { WEAPON_EVOLUTIONS, defaultEvolutionForWeapon, evolutionsForWeapon } from '@/adventure/data/evolutions';
import { UPGRADES } from '@/adventure/data/upgrades';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { ADVENTURE_TUNING } from '@/adventure/data/weaponTuning';
import { TUNING_MULTIPLIERS } from '@/adventure/data/weaponStats';
import { starRewards } from '@/adventure/data/rewards';
import {
  LEGACY_FIGHTER_LEVEL_COSTS, LEGACY_TAROT_DECK_COSTS, MAX_CHARM_SLOTS, SLOT_4_UNLOCK_LEVEL, SLOT_5_UNLOCK_LEVEL, STARTER_EVOLUTION_ID,
  applyLevelResult, bossUnlockedCharmSlots, buyUpgrade, buyTuning, canBuyUpgrade, canTune, charmSlots, createMaxedSave, createNewSave,
  equipCharm, equipWeaponEvolution, equippedCharms, equippedEvolutionOf, getLockReason, getUnlockedUpgrades, isBiomeOpen, maxStars,
  migrateSave, reconcileUnlocks, refundAllCamp, refundUpgrade, refundableCoins, toggleCharm, totalStarsEarned, unequipCharm,
  unlockedEvolutionsForWeapon, upgradeSpentCoins, upgradeTier, tuningSpent, weaponLevel, weaponBuilds,
} from '@/adventure/progress';
import { loadAdventureSave } from '@/adventure/save';
import type { AdventureSave } from '@/adventure/types';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((key: string) => mockKvStore.get(key)),
    set: jest.fn((key: string, val: string) => { mockKvStore.set(key, val); }),
  },
}));

const CAMPAIGN_WEAPONS = [...new Set(LEVELS.flatMap(l => starRewards(l).flatMap(r => r.weapons ?? [])))];
const starsOnFirst = (n: number, stars = 3): Record<string, number> => Object.fromEntries(MAIN_LEVELS.slice(0, n).map(l => [l.id, stars]));
const ALL_MAIN_STARS = starsOnFirst(MAIN_LEVELS.length);
const withStars = (save: AdventureSave, total: number): AdventureSave => {
  const stars: Record<string, number> = {};
  let left = total;
  for (const l of LEVELS) { if (left <= 0) break; stars[l.id] = Math.min(3, left); left -= stars[l.id]; }
  return { ...save, stars };
};

describe('Save migration from the v1 shape', () => {
  const v1 = (): AdventureSave => ({
    ...createNewSave(), coins: 100, lifetimeCoins: 5000, stars: starsOnFirst(6),
    unlockedFighters: ['Orange Tabby', 'Sly Fox'], armory: CAMPAIGN_WEAPONS.slice(0, 2),
    fighterLevels: { 'Orange Tabby': 4, 'Sly Fox': 2 }, charm: CAMPAIGN_WEAPONS[1],
    unlockedArcana: ['glass_prism'], activeArcana: 'glass_prism', equippedArcana: ['glass_prism'],
  }) as AdventureSave;
  const REFUND = 60 + 120 + 200 + 60;

  it('refunds every coin spent on fighter levels with the old cost table, then clears them', () => {
    expect(LEGACY_FIGHTER_LEVEL_COSTS).toEqual([60, 120, 200, 320, 480, 700, 1000, 1400, 1900]);
    const migrated = migrateSave(v1());
    expect([migrated.coins, migrated.lifetimeCoins]).toEqual([100 + REFUND, 5000]);
    expect(migrated.fighterLevels).toBeUndefined();
    expect(migrateSave(migrated).coins).toBe(migrated.coins);
  });

  it('moves the single charm into charms and strips removed legacy Arcana keys', () => {
    const migrated = migrateSave(v1()) as AdventureSave & Record<string, unknown>;
    expect(migrated.charm).toBeUndefined();
    expect(migrated.charms).toEqual([CAMPAIGN_WEAPONS[1]]);
    expect([migrated.unlockedArcana, migrated.activeArcana, migrated.equippedArcana]).toEqual([undefined, undefined, undefined]);
  });

  it('refunds removed Workshop tarot_deck tiers once and strips legacy keys', () => {
    expect(LEGACY_TAROT_DECK_COSTS).toEqual([800, 2400]);
    for (const [tier, expected] of [[1, 850], [2, 3250]] as const) {
      const m = migrateSave({ ...createNewSave(), coins: 50, upgrades: { tarot_deck: tier } });
      expect([m.coins, m.upgrades.tarot_deck, migrateSave(m).coins]).toEqual([expected, undefined, expected]);
    }
  });

  it('a level-10 fighter refunds the whole old table', () => {
    expect(migrateSave({ ...v1(), fighterLevels: { 'Orange Tabby': 10 } }).coins).toBe(100 + LEGACY_FIGHTER_LEVEL_COSTS.reduce((a, b) => a + b, 0));
  });

  it('loadAdventureSave migrates a stored v1 save, refunds old Workshop weapon levels and tarot_deck, and writes it back once', () => {
    mockKvStore.clear();
    const stored: Record<string, unknown> = { ...v1(), upgrades: { tarot_deck: 1 }, weaponUpgrades: { [CAMPAIGN_WEAPONS[0]]: 2 } };
    delete stored.charms;
    mockKvStore.set('adventure_v2_save', JSON.stringify(stored));
    const loaded = loadAdventureSave();
    expect([loaded.coins, loaded.upgrades.tarot_deck]).toEqual([100 + REFUND + 80 + 180 + 800, undefined]);
    expect(loaded.charms).toEqual([CAMPAIGN_WEAPONS[1]]);
    expect(loaded.weaponUpgrades).toBeUndefined();
    const written = JSON.parse(mockKvStore.get('adventure_v2_save')!);
    expect(written.fighterLevels).toBeUndefined();
    expect([written.charm, written.unlockedArcana, written.equippedArcana]).toEqual([undefined, undefined, undefined]);
    expect(loadAdventureSave().coins).toBe(loaded.coins);
  });
});

describe('Stars & biome gates', () => {
  it('counts earned stars accurately and opens biomes at their star gates', () => {
    const save = withStars(createNewSave(), 30);
    expect(totalStarsEarned(save)).toBe(30);
    expect(maxStars()).toBe(LEVELS.reduce((sum, l) => sum + (l.challenges ?? []).reduce((s, c) => s + c.stars, 0), 0));
    for (const b of BIOMES) expect(isBiomeOpen(save, b.id)).toBe(b.starGate <= 30);
  });
});

describe('Charm slots (3 base -> 4th on W1 Boss 1-10 -> 5th on W2 Boss 2-10 -> optional 6th Workshop Charm Belt)', () => {
  const armory = CAMPAIGN_WEAPONS.slice(0, 7);
  const base = (): AdventureSave => ({ ...createNewSave(), armory, workshopUnlocked: true, coins: 10000, seenMechanics: ['charm_slots'] });

  it('starts at 3; W1 (1-10) grants 4th, W2 (2-10) grants 5th, and 1-tier Workshop Charm Belt adds the 6th', () => {
    let save = base();
    expect([charmSlots(save), bossUnlockedCharmSlots(save)]).toEqual([3, 0]);

    const rW1 = applyLevelResult(save, getLevel(SLOT_4_UNLOCK_LEVEL), 1, 0);
    save = rW1.save;
    expect([charmSlots(save), bossUnlockedCharmSlots(save)]).toEqual([4, 1]);
    expect(rW1.unlocks).toContainEqual(expect.objectContaining({ kind: 'weapon_slot', slotNumber: 4, levelId: SLOT_4_UNLOCK_LEVEL }));
    expect(save.unlockedWeaponEvolutions).toContain(STARTER_EVOLUTION_ID);

    const rW2 = applyLevelResult(save, getLevel(SLOT_5_UNLOCK_LEVEL), 1, 0);
    save = rW2.save;
    expect([charmSlots(save), bossUnlockedCharmSlots(save)]).toEqual([5, 2]);
    expect(rW2.unlocks).toContainEqual(expect.objectContaining({ kind: 'weapon_slot', slotNumber: 5, levelId: SLOT_5_UNLOCK_LEVEL }));

    expect(UPGRADES.find(u => u.id === 'charm_belt')!.costs).toEqual([4800]);
    save = buyUpgrade(save, 'charm_belt');
    expect([charmSlots(save), charmSlots({ ...save, upgrades: { charm_belt: 9 } })]).toEqual([MAX_CHARM_SLOTS, MAX_CHARM_SLOTS]);
  });

  it('equips only Armory weapons, never twice, and does nothing when full', () => {
    let save = equipCharm(equipCharm(base(), armory[0]), armory[0]);
    expect(save.charms).toEqual([armory[0]]);
    expect(equipCharm(save, 'not-a-weapon')).toBe(save);
    save = equipCharm(equipCharm(save, armory[1]), armory[2]);
    expect(equippedCharms(save)).toEqual(armory.slice(0, 3));
    expect(equipCharm(save, armory[3])).toBe(save);
    save = unequipCharm(save, armory[1]);
    expect(equippedCharms(save)).toEqual([armory[0], armory[2]]);
    save = toggleCharm(toggleCharm(save, armory[3]), armory[0]);
    expect(equippedCharms(save)).toEqual([armory[2], armory[3]]);
  });

  it('refunding the Charm Belt takes off what no longer fits', () => {
    let save = buyUpgrade(base(), 'charm_belt');
    for (const id of armory.slice(0, 4)) save = equipCharm(save, id);
    expect(equippedCharms(save)).toHaveLength(4);
    expect(refundUpgrade(save, 'charm_belt').charms).toEqual(armory.slice(0, 3));
  });

  it('a won weapon goes straight into a free slot', () => {
    const level = LEVELS.find(l => starRewards(l).some(r => r.weapons?.length))!;
    const star = starRewards(level).findIndex(r => r.weapons?.length) + 1;
    expect(applyLevelResult(createNewSave(), level, star, 0).save.charms).toContain(starRewards(level)[star - 1].weapons![0]);
  });
});

describe('Workshop', () => {
  it('sells Charm Belt and Evolution Lab next to the mechanic upgrades, all refundable at 100%', () => {
    for (const id of ['charm_belt', 'evolution_lab']) expect(UPGRADES.some(u => u.id === id)).toBe(true);
    expect(UPGRADES.some(u => u.id === 'tarot_deck')).toBe(false);
    expect(UPGRADES.find(u => u.id === 'evolution_lab')!.costs).toHaveLength(3);

    const armory = CAMPAIGN_WEAPONS.slice(0, 1);
    let save: AdventureSave = { ...createNewSave(), coins: 80000, lifetimeCoins: 80000, workshopUnlocked: true, armory, unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID], stars: ALL_MAIN_STARS };
    expect(refundableCoins(save)).toBe(0);
    expect(refundAllCamp(save)).toBe(save);

    for (const u of getUnlockedUpgrades(save)) save = buyUpgrade(save, u.id);
    const tunableStat = Object.keys(getArmoryWeapon(armory[0])!.effects).find(k => canTune(save, armory[0], k))!;
    save = buyTuning(save, armory[0], tunableStat);
    const spent = 80000 - save.coins;
    expect(spent).toBeGreaterThan(0);
    expect([refundableCoins(save), upgradeTier(save, 'charm_belt'), upgradeSpentCoins(save, 'charm_belt'), tuningSpent(save, armory[0])]).toEqual([spent, 1, 4800, 240]);

    const respec = refundAllCamp(save);
    expect([respec.coins, respec.lifetimeCoins]).toEqual([80000, 80000]);
    expect([respec.upgrades, respec.weaponTuning]).toEqual([{}, {}]);
  });

  it('stays locked until the Workshop feature is unlocked, and tuning needs the weapon', () => {
    const save: AdventureSave = { ...createNewSave(), coins: 5000, armory: ['blast-powder'], stars: ALL_MAIN_STARS };
    expect([canBuyUpgrade(save, 'charm_belt'), canTune(save, 'blast-powder', 'explosionDamage')]).toEqual([false, false]);
    const open = { ...save, workshopUnlocked: true };
    expect([
      canTune(open, 'blast-powder', 'explosionDamage'),
      canTune(open, 'blast-powder', 'explosionChance'),
      canTune(open, 'blast-powder', 'noSuchStat'),
      canTune(open, 'echo-stone', 'echoChance'),
    ]).toEqual([true, false, false, false]);
    expect(buyTuning(open, 'echo-stone', 'echoChance')).toBe(open);
  });
});

describe('Weapon levels (found in the world) and tuning (Workshop)', () => {
  const sourcesOf = (id: string) => MAIN_LEVELS.flatMap(l => starRewards(l).flatMap((r, i) => ((r.weapons ?? []).includes(id) ? [{ level: l, star: i + 1 }] : [])));
  const earn = (save: AdventureSave, levelId: string, bucket: number) => applyLevelResult(save, getLevel(levelId), bucket <= 1 ? 0 : 1, 0, undefined, { cleared: true });

  it('no reward names a merged copy, a Mastery weapon or a bundle; Campaign weapons have 2–5 copies and Bounty-Exclusives unlock cleanly', () => {
    const named = [...LEVELS.flatMap(l => starRewards(l)), ...BOUNTIES.map(b => b.reward)].flatMap(r => r.weapons ?? []);
    for (const id of named) expect(getArmoryWeapon(id)?.id).toBe(id);
    expect(named.filter(id => /-(common|rare|legendary)$/.test(id))).toEqual([]);
    expect(named.filter(id => id.includes('mastery'))).toEqual([]);
    const counts = new Map<string, number>();
    for (const id of named) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [id, n] of counts) {
      if (isBountyExclusiveWeapon(id)) expect(n).toBeGreaterThanOrEqual(1);
      else { expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(5); }
    }
    expect(BOUNTY_EXCLUSIVE_WEAPON_IDS).toHaveLength(18);
    for (const id of ALL_ARMORY_WEAPON_IDS) expect(counts.get(id)).toBeGreaterThanOrEqual(1);
  });

  it('the first copy found unlocks the weapon; each later one is +1 level, with a reveal', () => {
    const [first, second] = sourcesOf('blast-powder');
    const a = earn(createNewSave(), first.level.id, first.star);
    expect(a.save.armory).toContain('blast-powder');
    expect(a.unlocks.find(u => u.kind === 'weapon')).toMatchObject({ id: 'blast-powder', firstWeapon: true });
    expect(weaponLevel(a.save, 'blast-powder')).toBe(1);

    const b = earn(a.save, second.level.id, second.star);
    expect(b.save.armory.filter(id => id === 'blast-powder')).toHaveLength(1);
    expect(weaponLevel(b.save, 'blast-powder')).toBe(2);
    expect(b.unlocks.find(u => u.kind === 'weapon' && u.id === 'blast-powder')).toMatchObject({ id: 'blast-powder', level: 2 });
    const lv2Chance = ADVENTURE_TUNING['blast-powder'].byLevel!.explosionChance![1];
    expect(lv2Chance % 5).toBe(0);
    expect(getArmoryWeapon('blast-powder', weaponBuilds(b.save))!.effects.explosionChance).toBe(lv2Chance);
    expect(refundableCoins(b.save)).toBe(0);

    const reloaded = reconcileUnlocks(reconcileUnlocks(b.save));
    expect([weaponLevel(reloaded, 'blast-powder'), reloaded.coins]).toEqual([2, b.save.coins]);
  });

  it('tuning multiplies one number of the levelled weapon, tier by tier, and refunds in full', () => {
    const [first, second, third] = sourcesOf('blast-powder');
    let save = { ...earn(earn(createNewSave(), first.level.id, first.star).save, second.level.id, second.star).save, workshopUnlocked: true, coins: 10000 };
    for (let i = 0; i < 4; i++) save = buyTuning(save, 'blast-powder', 'explosionDamage');
    expect([10000 - save.coins, canTune(save, 'blast-powder', 'explosionDamage')]).toEqual([240 + 600 + 1280 + 2400, false]);
    const bp = ADVENTURE_TUNING['blast-powder'];
    const w = getArmoryWeapon('blast-powder', weaponBuilds(save))!;
    expect(w.effects.explosionChance).toBe(bp.byLevel!.explosionChance![1]);
    expect(w.effects.explosionDamage).toBe(Math.round((bp.effects!.explosionDamage! + bp.perLevel!.explosionDamage!) * TUNING_MULTIPLIERS[4] * 10) / 10);
    const leveled = earn(save, third.level.id, third.star).save;
    expect(getArmoryWeapon('blast-powder', weaponBuilds(leveled))!.effects.explosionDamage).toBe(Math.round((bp.effects!.explosionDamage! + bp.perLevel!.explosionDamage! * 2) * TUNING_MULTIPLIERS[4] * 10) / 10);
    expect([tuningSpent(save, 'blast-powder'), refundAllCamp(save).coins]).toEqual([4520, 10000]);
  });

  it('migrates old weapon ids: copies merge, stronger copies set a level floor, bundles become their main weapon, Workshop levels are refunded', () => {
    const old: AdventureSave = {
      ...createNewSave(), coins: 1000,
      armory: ['blast-powder-common', 'blast-powder-rare', 'inferno-charge', 'explosion-mastery', 'war-drum-rare', 'oracle-eye-rare', 'entropy-engine'],
      charms: ['blast-powder-rare', 'blast-powder-common', 'explosion-mastery', 'oracle-eye-rare'],
      weaponUpgrades: { 'blast-powder-common': 1, 'inferno-charge': 2, 'explosion-mastery': 1 },
      weaponTuning: { 'oracle-eye': { autoHintChance: 1 } },
    };
    const m = migrateSave(old);
    expect([m.armory, m.charms, m.legacyWeaponTiers, m.weaponUpgrades, m.weaponTuning['oracle-eye'], m.coins]).toEqual([
      ['blast-powder', 'war-drum', 'chaos-shard'], ['blast-powder'], { 'blast-powder': 2, 'war-drum': 1, 'chaos-shard': 2 }, undefined, undefined, 1000 + 80 + 180 + 380 + 120 + 240,
    ]);
    expect(migrateSave(m)).toEqual(m);
    const loaded = reconcileUnlocks(old);
    expect([weaponLevel(loaded, 'blast-powder'), weaponLevel(loaded, 'war-drum')]).toEqual([3, 2]);
  });

  it('loadAdventureSave writes a migrated weapon save back once', () => {
    mockKvStore.clear();
    mockKvStore.set('adventure_v2_save', JSON.stringify({ ...createNewSave(), coins: 10, armory: ['flint-spark-rare'], charms: ['flint-spark-rare'], weaponUpgrades: { 'flint-spark-rare': 1 } }));
    const loaded = loadAdventureSave();
    expect([loaded.armory, loaded.coins]).toEqual([['flint-spark'], 130]);
    expect(JSON.parse(mockKvStore.get('adventure_v2_save')!).armory).toEqual(['flint-spark']);
    expect(loadAdventureSave().coins).toBe(loaded.coins);
  });
});

describe('Per-weapon evolutions equipping', () => {
  it('equips 1 of 3 unlocked evolutions per weapon and ignores locked or mismatched IDs', () => {
    const bpEvos = evolutionsForWeapon('blast-powder');
    expect(bpEvos).toHaveLength(3);
    const fsEvo = defaultEvolutionForWeapon('flint-spark')!;
    let save: AdventureSave = { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'], unlockedWeaponEvolutions: [bpEvos[0].id, bpEvos[1].id], equippedEvolutions: {} };
    expect(unlockedEvolutionsForWeapon(save, 'blast-powder')).toEqual([bpEvos[0].id, bpEvos[1].id]);
    expect(equippedEvolutionOf(save, 'blast-powder')).toBe(bpEvos[0].id);
    save = equipWeaponEvolution(save, 'blast-powder', bpEvos[1].id);
    expect(equippedEvolutionOf(save, 'blast-powder')).toBe(bpEvos[1].id);
    expect(equipWeaponEvolution(save, 'blast-powder', bpEvos[2].id)).toBe(save);
    expect(equipWeaponEvolution(save, 'blast-powder', fsEvo.id)).toBe(save);
  });
});

describe('Rewards & unlocks', () => {
  it('every reward points at a real weapon, fighter, and per-weapon evolution; all 64 weapons & 192 evolutions can be won', () => {
    const evolutions = new Set<string>(), weapons = new Set<string>();
    const check = (r: { weapons?: string[]; character?: string; evolution?: string }) => {
      for (const id of r.weapons ?? []) { expect(getArmoryWeapon(id)).toBeDefined(); weapons.add(id); }
      if (r.character) expect(FIGHTERS.find(f => f.name === r.character)).toBeDefined();
      if (r.evolution) { expect(WEAPON_EVOLUTIONS.find(x => x.id === r.evolution)).toBeDefined(); evolutions.add(r.evolution); }
    };
    LEVELS.forEach(l => starRewards(l).forEach(check));
    BOUNTIES.forEach(b => check(b.reward));
    expect([weapons.size, evolutions.size]).toEqual([ALL_ARMORY_WEAPON_IDS.length, WEAPON_EVOLUTIONS.length]);
  });

  it('every campaign secret branch opens on clearing its parent and completing its designated objective (never gated on fighter ownership)', () => {
    const branches = LEVELS.filter(l => l.branchOf);
    expect(branches.length).toBeGreaterThan(0);
    const allCleared = LEVELS.map(l => l.id);
    const allDone = Object.fromEntries(LEVELS.map(l => [l.id, (l.challenges ?? []).map(c => c.id)]));
    for (const b of branches) {
      const parentId = b.branchOf!;
      const parent = getLevel(parentId);
      const reqId = branchUnlockChallengeId(b)!;
      expect(reqId).toBeTruthy();
      expect(branchStars(b)).toBe(1);
      const otherIds = (parent.challenges ?? []).filter(c => c.id !== reqId).map(c => c.id);
      const baseSave: AdventureSave = { ...createNewSave(), stars: { ...ALL_MAIN_STARS }, clearedLevels: allCleared, completedChallenges: { ...allDone } };
      // Clearing parent alone keeps the secret branch locked
      const clearOnlySave: AdventureSave = { ...baseSave, completedChallenges: { ...allDone, [parentId]: [] } };
      expect(getLockReason(clearOnlySave, b)).toEqual(expect.objectContaining({ kind: 'branch', parentId, challengeId: reqId }));
      // Completing only non-designated challenges keeps it locked
      if (otherIds.length > 0) {
        const wrongOnlySave: AdventureSave = { ...baseSave, completedChallenges: { ...allDone, [parentId]: otherIds } };
        expect(getLockReason(wrongOnlySave, b)).toEqual(expect.objectContaining({ kind: 'branch', parentId, challengeId: reqId }));
      }
      // Completing the designated objective opens it even with only starter fighter unlocked
      const openedSave: AdventureSave = { ...baseSave, completedChallenges: { ...allDone, [parentId]: [reqId] } };
      expect(getLockReason(openedSave, b)).toBeNull();
    }
  });

  it('createMaxedSave unlocks everything (69 weapons, 207 evos, all bounties), maxes the Workshop and earns all campaign stars', () => {
    const maxed = createMaxedSave();
    expect([maxed.unlockedFighters.length, maxed.armory.length, maxed.unlockedWeaponEvolutions.length, maxed.completedBounties.length]).toEqual([FIGHTERS.length, 69, WEAPON_EVOLUTIONS.length, BOUNTIES.length]);
    expect([totalStarsEarned(maxed), charmSlots(maxed), equippedCharms(maxed).length]).toEqual([maxStars(), MAX_CHARM_SLOTS, Math.min(MAX_CHARM_SLOTS, maxed.armory.length)]);
    for (const u of UPGRADES) expect(upgradeTier(maxed, u.id)).toBe(u.costs.length);
    expect(maxed.workshopUnlocked && maxed.bountiesUnlocked && maxed.coinsUnlocked).toBe(true);
  });

  it('reconcileUnlocks grants what earned stars now unlock without paying coins twice', () => {
    const level = LEVELS.find(l => starRewards(l).some(r => r.weapons?.length || r.character))!;
    const save: AdventureSave = { ...createNewSave(), stars: { [level.id]: 3 } };
    const reconciled = reconcileUnlocks(save);
    for (const r of starRewards(level)) {
      for (const id of r.weapons ?? []) expect(reconciled.armory).toContain(id);
      if (r.character) expect(reconciled.unlockedFighters).toContain(r.character);
    }
    expect(reconciled.coins).toBe(save.coins);
    expect(reconcileUnlocks(reconciled)).toEqual(reconciled);
  });

  it('migrates saves holding removed XP weapons (scholars-tome, wisdom-chain) by pruning gear/evos/bounties and refunding tuning coins', () => {
    const legacy: AdventureSave = {
      ...createNewSave(), coins: 100, armory: ['blast-powder', 'scholars-tome', 'wisdom-chain'], charms: ['blast-powder', 'scholars-tome', 'wisdom-chain'],
      weaponTuning: { 'scholars-tome': { xpGainChance: 2 }, 'wisdom-chain': { bridgeChance: 1 } },
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge', 'scholars-tome:speed-reading', 'wisdom-chain:deans-list'],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge', 'scholars-tome': 'scholars-tome:speed-reading', 'wisdom-chain': 'wisdom-chain:deans-list' },
      completedBounties: ['bounty_scholars_tome_1', 'bounty_wisdom_chain_2', 'bounty_gen_coins'],
    };
    const m = reconcileUnlocks(legacy);
    expect(m.armory).toContain('blast-powder');
    expect(m.armory).not.toContain('scholars-tome');
    expect(m.armory).not.toContain('wisdom-chain');
    expect([m.charms, m.weaponTuning['scholars-tome'], m.weaponTuning['wisdom-chain'], m.coins, m.unlockedWeaponEvolutions, m.equippedEvolutions, m.completedBounties]).toEqual([
      ['blast-powder'], undefined, undefined, 1180, ['blast-powder:cluster-charge'], { 'blast-powder': 'blast-powder:cluster-charge' }, ['bounty_gen_coins'],
    ]);
    expect(reconcileUnlocks(m)).toEqual(m);
  });
});

describe('Cross-run bounties', () => {
  const unlockLevel = getLevel(CAMPAIGN_FEATURES.bounties.clearLevel!);

  it('stay locked until their level is cleared, then pay out once', () => {
    let save = createNewSave();
    expect(save.bountiesUnlocked).toBe(false);
    const r = applyLevelResult(save, unlockLevel, 1, 0);
    save = r.save;
    expect(save.bountiesUnlocked).toBe(true);
    expect(r.unlocks.some(u => u.kind === 'feature' && u.feature === 'bounties')).toBe(true);

    const boosted = { ...save, bountyStats: { ...save.bountyStats, purityChains: 100 } };
    const bounty = BOUNTIES.find(b => !b.requiresWeapon && !save.completedBounties.includes(b.id) && b.progress(save) < b.target && b.progress(boosted) >= b.target);
    expect(bounty).toBeDefined();
    const done = applyLevelResult(boosted, unlockLevel, 1, 0);
    expect(done.completedBounties.map(b => b.id)).toContain(bounty!.id);
    expect(done.bountyCoins).toBeGreaterThanOrEqual(bounty!.reward.coins);
    const again = applyLevelResult(done.save, unlockLevel, 1, 0);
    expect(again.completedBounties.map(b => b.id)).not.toContain(bounty!.id);
    expect(again.bountyCoins).toBe(0);
  });
});
