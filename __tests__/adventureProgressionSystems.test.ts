/**
 * Adventure progression: save migration, star pools & biome gates,
 * boss-unlocked weapon slots (3 -> 4 -> 5 + optional 6th Workshop Charm Belt),
 * per-weapon evolutions, Workshop tuning, rewards, and bounties.
 */
import { LEVELS, MAIN_LEVELS, branchStars, getLevel } from '@/adventure/data/levels';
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
  LEGACY_FIGHTER_LEVEL_COSTS,
  LEGACY_TAROT_DECK_COSTS,
  MAX_CHARM_SLOTS,
  SLOT_4_UNLOCK_LEVEL,
  SLOT_5_UNLOCK_LEVEL,
  STARTER_EVOLUTION_ID,
  applyLevelResult,
  bossUnlockedCharmSlots,
  buyUpgrade,
  buyTuning,
  canBuyUpgrade,
  canTune,
  charmSlots,
  createMaxedSave,
  createNewSave,
  equipCharm,
  equipWeaponEvolution,
  equippedCharms,
  equippedEvolutionOf,
  getLockReason,
  getUnlockedUpgrades,
  isBiomeOpen,
  maxStars,
  migrateSave,
  reconcileUnlocks,
  refundAllCamp,
  refundUpgrade,
  refundableCoins,
  toggleCharm,
  totalStarsEarned,
  unequipCharm,
  unlockedEvolutionsForWeapon,
  upgradeSpentCoins,
  upgradeTier,
  tuningSpent,
  weaponLevel,
  weaponBuilds,
} from '@/adventure/progress';
import { loadAdventureSave } from '@/adventure/save';
import type { AdventureSave } from '@/adventure/types';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((key: string) => mockKvStore.get(key)),
    set: jest.fn((key: string, val: string) => {
      mockKvStore.set(key, val);
    }),
  },
}));

/** Every weapon the campaign hands out, in the order levels list them. */
const CAMPAIGN_WEAPONS = [...new Set(LEVELS.flatMap(l => starRewards(l).flatMap(r => r.weapons ?? [])))];

/** Every star on the first `n` main levels. */
const starsOnFirst = (n: number, stars = 3): Record<string, number> =>
  Object.fromEntries(MAIN_LEVELS.slice(0, n).map(l => [l.id, stars]));

const ALL_MAIN_STARS = starsOnFirst(MAIN_LEVELS.length);

/** A save that has earned exactly `total` stars. */
const withStars = (save: AdventureSave, total: number): AdventureSave => {
  const stars: Record<string, number> = {};
  let left = total;
  for (const l of LEVELS) {
    if (left <= 0) break;
    stars[l.id] = Math.min(3, left);
    left -= stars[l.id];
  }
  return { ...save, stars };
};

describe('Save migration from the v1 shape', () => {
  const v1 = (): AdventureSave =>
    ({
      ...createNewSave(),
      coins: 100,
      lifetimeCoins: 5000,
      stars: starsOnFirst(6),
      unlockedFighters: ['Orange Tabby', 'Sly Fox'],
      armory: CAMPAIGN_WEAPONS.slice(0, 2),
      fighterLevels: { 'Orange Tabby': 4, 'Sly Fox': 2 },
      charm: CAMPAIGN_WEAPONS[1],
      unlockedArcana: ['glass_prism'],
      activeArcana: 'glass_prism',
      equippedArcana: ['glass_prism'],
    }) as AdventureSave;
  const REFUND = 60 + 120 + 200 + 60;

  it('refunds every coin spent on fighter levels with the old cost table, then clears them', () => {
    expect(LEGACY_FIGHTER_LEVEL_COSTS).toEqual([60, 120, 200, 320, 480, 700, 1000, 1400, 1900]);
    const migrated = migrateSave(v1());
    expect(migrated.coins).toBe(100 + REFUND);
    expect(migrated.lifetimeCoins).toBe(5000);
    expect(migrated.fighterLevels).toEqual({});
    // Running it again pays nothing twice
    expect(migrateSave(migrated).coins).toBe(migrated.coins);
  });

  it('moves the single charm into charms and strips removed legacy Arcana keys', () => {
    const migrated = migrateSave(v1()) as AdventureSave & Record<string, unknown>;
    expect(migrated.charm).toBeNull();
    expect(migrated.charms).toEqual([CAMPAIGN_WEAPONS[1]]);
    expect(migrated.unlockedArcana).toBeUndefined();
    expect(migrated.activeArcana).toBeUndefined();
    expect(migrated.equippedArcana).toBeUndefined();
  });

  it('refunds removed Workshop tarot_deck tiers once and strips legacy keys', () => {
    expect(LEGACY_TAROT_DECK_COSTS).toEqual([800, 2400]);
    const tier1 = migrateSave({
      ...createNewSave(),
      coins: 50,
      upgrades: { tarot_deck: 1 },
    });
    expect(tier1.coins).toBe(850);
    expect(tier1.upgrades.tarot_deck).toBeUndefined();
    expect(migrateSave(tier1).coins).toBe(850);

    const tier2 = migrateSave({
      ...createNewSave(),
      coins: 50,
      upgrades: { tarot_deck: 2 },
    });
    expect(tier2.coins).toBe(50 + 800 + 2400);
    expect(tier2.upgrades.tarot_deck).toBeUndefined();
    expect(migrateSave(tier2).coins).toBe(3250);
  });

  it('a level-10 fighter refunds the whole old table', () => {
    const migrated = migrateSave({ ...v1(), fighterLevels: { 'Orange Tabby': 10 } });
    expect(migrated.coins).toBe(100 + LEGACY_FIGHTER_LEVEL_COSTS.reduce((a, b) => a + b, 0));
  });

  it('loadAdventureSave migrates a stored v1 save, refunds old Workshop weapon levels and tarot_deck, and writes it back once', () => {
    mockKvStore.clear();
    const stored: Record<string, unknown> = {
      ...v1(),
      upgrades: { tarot_deck: 1 },
      weaponUpgrades: { [CAMPAIGN_WEAPONS[0]]: 2 },
    };
    delete stored.charms;
    mockKvStore.set('adventure_v2_save', JSON.stringify(stored));
    const loaded = loadAdventureSave();
    expect(loaded.coins).toBe(100 + REFUND + 80 + 180 + 800);
    expect(loaded.charms).toEqual([CAMPAIGN_WEAPONS[1]]);
    expect(loaded.upgrades.tarot_deck).toBeUndefined();
    expect(loaded.weaponUpgrades).toEqual({});
    const written = JSON.parse(mockKvStore.get('adventure_v2_save')!);
    expect(written.fighterLevels).toEqual({});
    expect(written.charm).toBeNull();
    expect(written.unlockedArcana).toBeUndefined();
    expect(written.equippedArcana).toBeUndefined();
    // Loading again does not refund again
    expect(loadAdventureSave().coins).toBe(loaded.coins);
  });
});

describe('Stars & biome gates', () => {
  it('counts earned stars accurately and opens biomes at their star gates', () => {
    const save = withStars(createNewSave(), 30);
    expect(totalStarsEarned(save)).toBe(30);
    expect(maxStars()).toBe(LEVELS.reduce((sum, l) => sum + (l.challenges ?? []).reduce((s, c) => s + c.stars, 0), 0));
    for (const b of BIOMES.filter(x => x.starGate <= 30)) expect(isBiomeOpen(save, b.id)).toBe(true);
    for (const b of BIOMES.filter(x => x.starGate > 30)) expect(isBiomeOpen(save, b.id)).toBe(false);
  });
});

describe('Charm slots (3 base -> 4th on W1 Boss 1-10 -> 5th on W2 Boss 2-10 -> optional 6th Workshop Charm Belt)', () => {
  const armory = CAMPAIGN_WEAPONS.slice(0, 7);
  const base = (): AdventureSave => ({ ...createNewSave(), armory, workshopUnlocked: true, coins: 10000, seenMechanics: ['charm_slots'] });

  it('starts at 3; W1 (1-10) grants 4th, W2 (2-10) grants 5th, and 1-tier Workshop Charm Belt adds the 6th', () => {
    let save = base();
    expect(charmSlots(save)).toBe(3);
    expect(bossUnlockedCharmSlots(save)).toBe(0);

    // Clearing World 1 Boss (1-10) unlocks the 4th slot + STARTER_EVOLUTION_ID
    const rW1 = applyLevelResult(save, getLevel(SLOT_4_UNLOCK_LEVEL), 1, 0);
    save = rW1.save;
    expect(charmSlots(save)).toBe(4);
    expect(bossUnlockedCharmSlots(save)).toBe(1);
    expect(rW1.unlocks).toContainEqual(expect.objectContaining({ kind: 'weapon_slot', slotNumber: 4, levelId: SLOT_4_UNLOCK_LEVEL }));
    expect(save.unlockedWeaponEvolutions).toContain(STARTER_EVOLUTION_ID);

    // Clearing World 2 Boss (2-10) unlocks the 5th slot
    const rW2 = applyLevelResult(save, getLevel(SLOT_5_UNLOCK_LEVEL), 1, 0);
    save = rW2.save;
    expect(charmSlots(save)).toBe(5);
    expect(bossUnlockedCharmSlots(save)).toBe(2);
    expect(rW2.unlocks).toContainEqual(expect.objectContaining({ kind: 'weapon_slot', slotNumber: 5, levelId: SLOT_5_UNLOCK_LEVEL }));

    // Workshop Charm Belt is a 1-tier purchase ([4800]) for the optional 6th slot (4x scaled with star coins)
    const belt = UPGRADES.find(u => u.id === 'charm_belt')!;
    expect(belt.costs).toEqual([4800]);
    save = buyUpgrade(save, 'charm_belt');
    expect(charmSlots(save)).toBe(MAX_CHARM_SLOTS);
    expect(charmSlots({ ...save, upgrades: { charm_belt: 9 } })).toBe(MAX_CHARM_SLOTS);
  });

  it('equips only Armory weapons, never twice, and does nothing when full', () => {
    let save = base();
    save = equipCharm(save, armory[0]);
    save = equipCharm(save, armory[0]);
    expect(save.charms).toEqual([armory[0]]);
    expect(equipCharm(save, 'not-a-weapon')).toBe(save);
    save = equipCharm(equipCharm(save, armory[1]), armory[2]);
    expect(equippedCharms(save)).toEqual(armory.slice(0, 3));
    expect(equipCharm(save, armory[3])).toBe(save);
    save = unequipCharm(save, armory[1]);
    expect(equippedCharms(save)).toEqual([armory[0], armory[2]]);
    save = toggleCharm(save, armory[3]);
    save = toggleCharm(save, armory[0]);
    expect(equippedCharms(save)).toEqual([armory[2], armory[3]]);
  });

  it('refunding the Charm Belt takes off what no longer fits', () => {
    let save = buyUpgrade(base(), 'charm_belt');
    for (const id of armory.slice(0, 4)) save = equipCharm(save, id);
    expect(equippedCharms(save)).toHaveLength(4);
    save = refundUpgrade(save, 'charm_belt');
    expect(save.charms).toEqual(armory.slice(0, 3));
  });

  it('a won weapon goes straight into a free slot', () => {
    const level = LEVELS.find(l => starRewards(l).some(r => r.weapons?.length))!;
    const star = starRewards(level).findIndex(r => r.weapons?.length) + 1;
    const result = applyLevelResult(createNewSave(), level, star, 0);
    expect(result.save.charms).toContain(starRewards(level)[star - 1].weapons![0]);
  });
});

describe('Workshop', () => {
  it('sells Charm Belt and Evolution Lab next to the mechanic upgrades, all refundable at 100%', () => {
    for (const id of ['charm_belt', 'evolution_lab']) expect(UPGRADES.some(u => u.id === id)).toBe(true);
    expect(UPGRADES.some(u => u.id === 'tarot_deck')).toBe(false);
    expect(UPGRADES.find(u => u.id === 'evolution_lab')!.costs).toHaveLength(3);

    const armory = CAMPAIGN_WEAPONS.slice(0, 1);
    let save: AdventureSave = {
      ...createNewSave(),
      coins: 80000,
      lifetimeCoins: 80000,
      workshopUnlocked: true,
      armory,
      unlockedWeaponEvolutions: [STARTER_EVOLUTION_ID],
      stars: ALL_MAIN_STARS,
    };
    expect(refundableCoins(save)).toBe(0);
    expect(refundAllCamp(save)).toBe(save);

    for (const u of getUnlockedUpgrades(save)) save = buyUpgrade(save, u.id);
    save = buyTuning(save, armory[0], Object.keys(getArmoryWeapon(armory[0])!.effects)[0]);
    const spent = 80000 - save.coins;
    expect(spent).toBeGreaterThan(0);
    expect(refundableCoins(save)).toBe(spent);
    expect(upgradeTier(save, 'charm_belt')).toBe(1);
    expect(upgradeSpentCoins(save, 'charm_belt')).toBe(4800);
    expect(tuningSpent(save, armory[0])).toBe(240);

    const respec = refundAllCamp(save);
    expect(respec.coins).toBe(80000);
    expect(respec.lifetimeCoins).toBe(80000);
    expect(respec.upgrades).toEqual({});
    expect(respec.weaponTuning).toEqual({});
  });

  it('stays locked until the Workshop feature is unlocked, and tuning needs the weapon', () => {
    const armory = ['blast-powder'];
    const save: AdventureSave = { ...createNewSave(), coins: 5000, armory, stars: ALL_MAIN_STARS };
    expect(canBuyUpgrade(save, 'charm_belt')).toBe(false);
    expect(canTune(save, 'blast-powder', 'explosionChance')).toBe(false);
    const open = { ...save, workshopUnlocked: true };
    expect(canTune(open, 'blast-powder', 'explosionChance')).toBe(true);
    expect(canTune(open, 'blast-powder', 'noSuchStat')).toBe(false);
    expect(canTune(open, 'echo-stone', 'echoChance')).toBe(false);
    expect(buyTuning(open, 'echo-stone', 'echoChance')).toBe(open);
  });
});

describe('Weapon levels (found in the world) and tuning (Workshop)', () => {
  const sourcesOf = (id: string) =>
    MAIN_LEVELS.flatMap(l => starRewards(l).flatMap((r, i) => ((r.weapons ?? []).includes(id) ? [{ level: l, star: i + 1 }] : [])));

  const earn = (save: AdventureSave, levelId: string, bucket: number) =>
    bucket <= 1
      ? applyLevelResult(save, getLevel(levelId), 0, 0, undefined, { cleared: true })
      : applyLevelResult(save, getLevel(levelId), 1, 0, undefined, { cleared: true });

  it('no reward names a merged copy, a Mastery weapon or a bundle; Campaign weapons have 2–5 copies and Bounty-Exclusives unlock cleanly', () => {
    const named = [...LEVELS.flatMap(l => starRewards(l)), ...BOUNTIES.map(b => b.reward)].flatMap(r => r.weapons ?? []);
    for (const id of named) expect(getArmoryWeapon(id)?.id).toBe(id);
    expect(named.filter(id => /-(common|rare|legendary)$/.test(id))).toEqual([]);
    expect(named.filter(id => id.includes('mastery'))).toEqual([]);
    const counts = new Map<string, number>();
    for (const id of named) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [id, n] of counts) {
      if (isBountyExclusiveWeapon(id)) {
        // Bounty-Exclusive weapons unlock via bounty and level Lv 1->5 via their own 3 bounties + 5-5 clear
        expect(n).toBeGreaterThanOrEqual(1);
      } else {
        expect(n).toBeGreaterThanOrEqual(2);
        expect(n).toBeLessThanOrEqual(5);
      }
    }
    expect(BOUNTY_EXCLUSIVE_WEAPON_IDS).toHaveLength(15);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      expect(counts.get(id)).toBeGreaterThanOrEqual(1);
    }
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
    const bpTuning = ADVENTURE_TUNING['blast-powder'];
    const lv2Chance = bpTuning.byLevel!.explosionChance![1];
    expect(lv2Chance % 5).toBe(0);
    expect(getArmoryWeapon('blast-powder', weaponBuilds(b.save))!.effects.explosionChance).toBe(lv2Chance);
    expect(refundableCoins(b.save)).toBe(0);

    const reloaded = reconcileUnlocks(reconcileUnlocks(b.save));
    expect(weaponLevel(reloaded, 'blast-powder')).toBe(2);
    expect(reloaded.coins).toBe(b.save.coins);
  });

  it('tuning multiplies one number of the levelled weapon, tier by tier, and refunds in full', () => {
    const [first, second] = sourcesOf('blast-powder');
    let save = earn(createNewSave(), first.level.id, first.star).save;
    save = { ...earn(save, second.level.id, second.star).save, workshopUnlocked: true, coins: 10000 };
    for (let i = 0; i < 4; i++) save = buyTuning(save, 'blast-powder', 'explosionChance');
    expect(10000 - save.coins).toBe(240 + 600 + 1280 + 2400);
    expect(canTune(save, 'blast-powder', 'explosionChance')).toBe(false);
    const w = getArmoryWeapon('blast-powder', weaponBuilds(save))!;
    const bpTuning = ADVENTURE_TUNING['blast-powder'];
    const lv2Chance = bpTuning.byLevel!.explosionChance![1];
    const lv3Chance = bpTuning.byLevel!.explosionChance![2];
    const lv2Dmg = bpTuning.effects!.explosionDamage! + bpTuning.perLevel!.explosionDamage!;
    // Level 2: clean 5%-interval blast chance ×1.5 at Tier 4; damage per card untouched
    expect(w.effects.explosionChance).toBe(Math.round(lv2Chance * TUNING_MULTIPLIERS[4] * 10) / 10);
    expect(w.effects.explosionDamage).toBe(lv2Dmg);
    const third = sourcesOf('blast-powder')[2];
    const leveled = earn(save, third.level.id, third.star).save;
    expect(getArmoryWeapon('blast-powder', weaponBuilds(leveled))!.effects.explosionChance).toBe(
      Math.round(lv3Chance * TUNING_MULTIPLIERS[4] * 10) / 10
    );
    expect(tuningSpent(save, 'blast-powder')).toBe(4520);
    expect(refundAllCamp(save).coins).toBe(10000);
  });

  it('migrates old weapon ids: copies merge, stronger copies set a level floor, bundles become their main weapon, Workshop levels are refunded', () => {
    const old: AdventureSave = {
      ...createNewSave(),
      coins: 1000,
      armory: ['blast-powder-common', 'blast-powder-rare', 'inferno-charge', 'explosion-mastery', 'war-drum-rare', 'oracle-eye-rare', 'entropy-engine'],
      charms: ['blast-powder-rare', 'blast-powder-common', 'explosion-mastery', 'oracle-eye-rare'],
      weaponUpgrades: { 'blast-powder-common': 1, 'inferno-charge': 2, 'explosion-mastery': 1 },
      weaponTuning: { 'oracle-eye': { autoHintChance: 1 } },
    };
    const m = migrateSave(old);
    expect(m.armory).toEqual(['blast-powder', 'war-drum', 'chaos-shard']);
    expect(m.charms).toEqual(['blast-powder']);
    expect(m.legacyWeaponTiers).toEqual({ 'blast-powder': 2, 'war-drum': 1, 'chaos-shard': 2 });
    expect(m.weaponUpgrades).toEqual({});
    expect(m.weaponTuning['oracle-eye']).toBeUndefined();
    expect(m.coins).toBe(1000 + 80 + 180 + 380 + 120 + 240);
    expect(migrateSave(m)).toEqual(m);

    const loaded = reconcileUnlocks(old);
    expect(weaponLevel(loaded, 'blast-powder')).toBe(3);
    expect(weaponLevel(loaded, 'war-drum')).toBe(2);
  });

  it('loadAdventureSave writes a migrated weapon save back once', () => {
    mockKvStore.clear();
    const stored = { ...createNewSave(), coins: 10, armory: ['flint-spark-rare'], charms: ['flint-spark-rare'], weaponUpgrades: { 'flint-spark-rare': 1 } };
    mockKvStore.set('adventure_v2_save', JSON.stringify(stored));
    const loaded = loadAdventureSave();
    expect(loaded.armory).toEqual(['flint-spark']);
    expect(loaded.coins).toBe(10 + 120);
    expect(JSON.parse(mockKvStore.get('adventure_v2_save')!).armory).toEqual(['flint-spark']);
    expect(loadAdventureSave().coins).toBe(loaded.coins);
  });
});

describe('Per-weapon evolutions equipping', () => {
  it('equips 1 of 3 unlocked evolutions per weapon and ignores locked or mismatched IDs', () => {
    const bpEvos = evolutionsForWeapon('blast-powder');
    expect(bpEvos).toHaveLength(3);
    const fsEvo = defaultEvolutionForWeapon('flint-spark')!;

    let save: AdventureSave = {
      ...createNewSave(),
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: [bpEvos[0].id, bpEvos[1].id],
      equippedEvolutions: {},
    };
    expect(unlockedEvolutionsForWeapon(save, 'blast-powder')).toEqual([bpEvos[0].id, bpEvos[1].id]);
    // Falls back to first unlocked when not explicitly equipped
    expect(equippedEvolutionOf(save, 'blast-powder')).toBe(bpEvos[0].id);

    // Switch to slot 1 evolution
    save = equipWeaponEvolution(save, 'blast-powder', bpEvos[1].id);
    expect(equippedEvolutionOf(save, 'blast-powder')).toBe(bpEvos[1].id);

    // Locked slot 2 evolution is rejected
    expect(equipWeaponEvolution(save, 'blast-powder', bpEvos[2].id)).toBe(save);
    // Evolution belonging to another weapon is rejected
    expect(equipWeaponEvolution(save, 'blast-powder', fsEvo.id)).toBe(save);
  });
});

describe('Rewards & unlocks', () => {
  it('every reward points at a real weapon, fighter, and per-weapon evolution; all 64 weapons & 192 evolutions can be won', () => {
    const evolutions = new Set<string>();
    const weapons = new Set<string>();
    const check = (r: { weapons?: string[]; character?: string; evolution?: string }) => {
      for (const id of r.weapons ?? []) {
        expect(getArmoryWeapon(id)).toBeDefined();
        weapons.add(id);
      }
      if (r.character) expect(FIGHTERS.find(f => f.name === r.character)).toBeDefined();
      if (r.evolution) {
        expect(WEAPON_EVOLUTIONS.find(x => x.id === r.evolution)).toBeDefined();
        evolutions.add(r.evolution);
      }
    };
    LEVELS.forEach(l => starRewards(l).forEach(check));
    BOUNTIES.forEach(b => check(b.reward));
    expect(weapons.size).toBe(ALL_ARMORY_WEAPON_IDS.length);
    expect(evolutions.size).toBe(WEAPON_EVOLUTIONS.length);
  });

  it('branches open on clear (trials) or at 1 challenge star (elites), and Fighter Trials also require owning their fighter', () => {
    const branches = LEVELS.filter(l => l.branchOf);
    expect(branches.length).toBeGreaterThan(0);
    const allFighters = FIGHTERS.map(f => f.name);
    for (const b of branches) {
      const parentId = b.branchOf!;
      const baseSave: AdventureSave = { ...createNewSave(), stars: { ...ALL_MAIN_STARS }, unlockedFighters: allFighters };
      const withoutParentStars = { ...baseSave.stars };
      delete withoutParentStars[parentId];
      const clearOnlySave: AdventureSave = {
        ...baseSave,
        stars: withoutParentStars,
        clearedLevels: [...LEVELS.map(l => l.id)],
      };
      const unlockedNeed = branchStars(b);
      if (unlockedNeed > 0) {
        expect(getLockReason(clearOnlySave, b)).toEqual(expect.objectContaining({ kind: 'branch', parentId }));
      } else {
        expect(getLockReason(clearOnlySave, b)).toBeNull();
      }
      expect(getLockReason({ ...baseSave, stars: { ...baseSave.stars, [parentId]: 1 } }, b)).toBeNull();
    }
    // Fighter Trials stay locked even when parent is cleared if their fighter has not been rescued yet
    const foxTrial = getLevel('1-5F');
    const withoutFox: AdventureSave = { ...createNewSave(), stars: { ...ALL_MAIN_STARS, [foxTrial.branchOf!]: 1 } };
    expect(getLockReason(withoutFox, foxTrial)).toEqual(expect.objectContaining({ kind: 'branch', parentId: foxTrial.branchOf! }));
  });

  it('createMaxedSave unlocks everything (60 weapons, 180 evos, all bounties), maxes the Workshop and earns all campaign stars', () => {
    const maxed = createMaxedSave();
    expect(maxed.unlockedFighters).toHaveLength(FIGHTERS.length);
    expect(maxed.armory).toHaveLength(60);
    expect(maxed.unlockedWeaponEvolutions).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(maxed.completedBounties).toHaveLength(BOUNTIES.length);
    expect(totalStarsEarned(maxed)).toBe(maxStars());
    expect(charmSlots(maxed)).toBe(MAX_CHARM_SLOTS);
    expect(equippedCharms(maxed)).toHaveLength(Math.min(MAX_CHARM_SLOTS, maxed.armory.length));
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
      ...createNewSave(),
      coins: 100,
      armory: ['blast-powder', 'scholars-tome', 'wisdom-chain'],
      charms: ['blast-powder', 'scholars-tome', 'wisdom-chain'],
      weaponTuning: {
        'scholars-tome': { xpGainChance: 2 }, // 240 + 600 = 840
        'wisdom-chain': { bridgeChance: 1 },  // 240
      },
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge', 'scholars-tome:speed-reading', 'wisdom-chain:deans-list'],
      equippedEvolutions: {
        'blast-powder': 'blast-powder:cluster-charge',
        'scholars-tome': 'scholars-tome:speed-reading',
        'wisdom-chain': 'wisdom-chain:deans-list',
      },
      completedBounties: ['bounty_scholars_tome_1', 'bounty_wisdom_chain_2', 'bounty_gen_coins'],
    };
    const migrated = reconcileUnlocks(legacy);
    expect(migrated.armory).toContain('blast-powder');
    expect(migrated.armory).not.toContain('scholars-tome');
    expect(migrated.armory).not.toContain('wisdom-chain');
    expect(migrated.charms).toEqual(['blast-powder']);
    expect(migrated.weaponTuning['scholars-tome']).toBeUndefined();
    expect(migrated.weaponTuning['wisdom-chain']).toBeUndefined();
    expect(migrated.coins).toBe(100 + 240 + 600 + 240);
    expect(migrated.unlockedWeaponEvolutions).toEqual(['blast-powder:cluster-charge']);
    expect(migrated.equippedEvolutions).toEqual({ 'blast-powder': 'blast-powder:cluster-charge' });
    expect(migrated.completedBounties).toEqual(['bounty_gen_coins']);
    // Idempotent: re-reconciling never double-refunds
    expect(reconcileUnlocks(migrated)).toEqual(migrated);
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
