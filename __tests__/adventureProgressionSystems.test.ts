/**
 * Adventure progression: save migration, per-fighter star pools, skill trees,
 * boss-unlocked weapon slots (3 -> 4 -> 5 + optional 6th Workshop Charm Belt),
 * per-weapon evolutions, Workshop tuning, rewards, and 200 bounties.
 */
import { LEVELS, MAIN_LEVELS, getLevel } from '@/adventure/data/levels';
import { FIGHTERS } from '@/adventure/data/fighters';
import { BOUNTIES, BOUNTY_EXCLUSIVE_WEAPON_IDS, isBountyExclusiveWeapon } from '@/adventure/data/bounties';
import { BIOMES } from '@/adventure/data/biomes';
import { CAMPAIGN_FEATURES } from '@/adventure/data/features';
import { WEAPON_EVOLUTIONS, defaultEvolutionForWeapon, evolutionsForWeapon } from '@/adventure/data/evolutions';
import { CAMPAIGN_STARS, SEALED_AT, SKILL_NODES, TREE_BUDGET, TREE_SLACK, getSkillNode, scaleCosts, skillTreeOf, skillTreeRoots } from '@/adventure/data/skillTrees';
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
  availableStars,
  bossUnlockedCharmSlots,
  buyNode,
  buyUpgrade,
  buyTuning,
  canBuyNode,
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
  nodeStatus,
  reconcileUnlocks,
  refundAllCamp,
  refundBlockers,
  refundNode,
  canRefundNode,
  fighterStarsSpent,
  refundFighter,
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
import type { AdventureSave, SkillNode } from '@/adventure/types';
import type { CharacterName } from '@/types';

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

/** Nodes that hang straight off one of the fighter's passives. */
const rootAdjacent = (fighter: CharacterName): SkillNode[] => skillTreeOf(fighter).filter(n => n.roots.length > 0);

/** Tabby node by its key (`0-1`, `x-1`, `cap-1`...). */
const tabby = (key: string): SkillNode => getSkillNode(`tabby-${key}`)!;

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
    delete stored.skillNodes;
    mockKvStore.set('adventure_v2_save', JSON.stringify(stored));
    const loaded = loadAdventureSave();
    expect(loaded.coins).toBe(100 + REFUND + 80 + 180 + 800);
    expect(loaded.charms).toEqual([CAMPAIGN_WEAPONS[1]]);
    expect(loaded.upgrades.tarot_deck).toBeUndefined();
    expect(loaded.skillNodes).toEqual({});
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

describe('Star pools', () => {
  it('every fighter spends from all stars earned: one fighter buying costs the others nothing', () => {
    const fighter: CharacterName = 'Orange Tabby';
    const other: CharacterName = 'Sly Fox';
    const [n1, n2] = rootAdjacent(fighter);
    let save: AdventureSave = { ...withStars(createNewSave(), 30), unlockedFighters: [fighter, other] };
    expect(totalStarsEarned(save)).toBe(30);
    expect(availableStars(save, fighter)).toBe(30);

    save = buyNode(buyNode(save, n1.id), n2.id);
    expect(fighterStarsSpent(save, fighter)).toBe(n1.cost + n2.cost);
    expect(availableStars(save, fighter)).toBe(30 - n1.cost - n2.cost);
    expect(availableStars(save, other)).toBe(30);
    const fox = rootAdjacent(other)[0];
    save = buyNode(save, fox.id);
    expect(availableStars(save, other)).toBe(30 - fox.cost);
    expect(availableStars(save, fighter)).toBe(30 - n1.cost - n2.cost);
    expect(totalStarsEarned(save)).toBe(30);

    for (const b of BIOMES.filter(x => x.starGate <= 30)) expect(isBiomeOpen(save, b.id)).toBe(true);
  });
});

describe('Skill trees', () => {
  const SLUGS: Record<CharacterName, string> = {
    'Orange Tabby': 'tabby',
    'Sly Fox': 'fox',
    Panda: 'panda',
    'Emperor Penguin': 'penguin',
    Corgi: 'corgi',
    Axolotl: 'axolotl',
    'Cairn Turtle': 'turtle',
    'Ember Tiger': 'drake',
    'Plump Pig': 'frog',
    'Bandit Raccoon': 'raccoon',
    'Crafty Platypus': 'octopus',
    'Chill Capybara': 'jellyfish',
    'Sleepy Sloth': 'viper',
    'March Hare': 'hare',
    Monkey: 'monkey',
  };

  it('every fighter has a connected web: symmetric links, unique cells, reachable from the passives, with loops', () => {
    expect(new Set(SKILL_NODES.map(n => n.id)).size).toBe(SKILL_NODES.length);
    for (const f of FIGHTERS) {
      const nodes = skillTreeOf(f.name);
      const ids = new Set(nodes.map(n => n.id));
      expect(nodes.length).toBeGreaterThanOrEqual(25);
      expect(nodes.length).toBeLessThanOrEqual(29);

      if (f.passives.length === 2) {
        // Legacy 6 dual-root fighters keep their original `0-1..1-10` keys for save stability
        for (const b of [0, 1]) for (let d = 1; d <= 10; d++) expect(ids.has(`${SLUGS[f.name]}-${b}-${d}`)).toBe(true);
      } else {
        // 8 single-root 6-branch radial fighters: 6×3 spoke nodes + 5 crossroads + 1 sealed capstone + 3 exclusive late-tree passives + 1 additive 1-HP Glass Cannon keystone = 28 nodes
        expect(nodes).toHaveLength(28);
        for (let b = 1; b <= 6; b++) {
          for (let tier = 1; tier <= 3; tier++) expect(ids.has(`${SLUGS[f.name]}-b${b}-${tier}`)).toBe(true);
          expect(getSkillNode(`${SLUGS[f.name]}-b${b}-1`)?.roots).toEqual(f.passives);
        }
        for (let x = 1; x <= 5; x++) expect(ids.has(`${SLUGS[f.name]}-x-${x}`)).toBe(true);
        expect(ids.has(`${SLUGS[f.name]}-cap-1`)).toBe(true);
      }
      for (const idx of [1, 2, 3]) expect(ids.has(`${SLUGS[f.name]}-scale-${idx}`)).toBe(true);
      expect(ids.has(`${SLUGS[f.name]}-glass-1`)).toBe(true);

      const roots = skillTreeRoots(f.name);
      expect(roots.map(r => r.passive)).toEqual(f.passives);
      const cells = [...nodes.map(n => n.pos), ...roots.map(r => r.pos)].map(p => `${p.col},${p.row}`);
      expect(new Set(cells).size).toBe(cells.length);
      for (const n of nodes) {
        expect(n.pos.col).toBeGreaterThanOrEqual(0);
        expect(n.pos.col).toBeLessThanOrEqual(6);
      }

      let edges = 0;
      for (const n of nodes) {
        for (const other of n.links) {
          expect(other).not.toBe(n.id);
          expect(ids.has(other)).toBe(true);
          expect(getSkillNode(other)!.links).toContain(n.id);
          edges++;
        }
        for (const p of n.roots) expect(f.passives).toContain(p);
      }
      edges /= 2;

      for (const p of f.passives) expect(nodes.some(n => n.roots.includes(p))).toBe(true);
      const seen = new Set(nodes.filter(n => n.roots.length > 0).map(n => n.id));
      const queue = [...seen];
      while (queue.length) for (const next of getSkillNode(queue.shift()!)!.links) if (!seen.has(next)) { seen.add(next); queue.push(next); }
      expect(seen.size).toBe(nodes.length);

      const rootLinks = nodes.reduce((sum, n) => sum + n.roots.length, 0);
      expect(edges + rootLinks).toBeGreaterThan(nodes.length + 2);
    }
  });

  it('costs follow the role: cheap next to the passives, tips cost the most, one sealed capstone', () => {
    for (const f of FIGHTERS) {
      const nodes = skillTreeOf(f.name);
      const cheapest = Math.min(...nodes.map(n => n.cost));
      for (const p of f.passives) expect(nodes.some(n => n.roots.includes(p) && n.cost === cheapest)).toBe(true);
      expect(Math.max(...nodes.map(n => n.cost))).toBeGreaterThanOrEqual(cheapest * 5);
      const sealed = nodes.filter(n => n.requires);
      expect(sealed).toHaveLength(1);
      expect(sealed[0].requires).toEqual({ starsEarned: SEALED_AT });
      expect(BIOMES.some(b => b.starGate === SEALED_AT)).toBe(true);
    }
  });

  it('node text is short and true in any buying order (no "was X" claims)', () => {
    for (const n of SKILL_NODES) {
      expect(n.text.length).toBeLessThanOrEqual(n.scalingPassiveId ? 155 : 90);
      expect(n.text).not.toMatch(/\(was /);
      expect(n.rules?.length || n.modifiers || n.scalingPassiveId).toBeTruthy();
    }
  });

  it('buys by adjacency: a node opens once anything it links to (or its passive) is owned', () => {
    let save = withStars(createNewSave(), 30);
    expect(tabby('0-1').roots).toEqual(['nine_lives']);
    expect(nodeStatus(save, tabby('0-1').id)).toBe('buyable');
    expect(nodeStatus(save, tabby('1-2').id)).toBe('needsLink');
    expect(canBuyNode(save, tabby('1-2').id)).toBe(false);
    expect(buyNode(save, tabby('1-2').id)).toBe(save);

    save = buyNode(save, tabby('0-1').id);
    expect(nodeStatus(save, tabby('0-1').id)).toBe('owned');
    expect(buyNode(save, tabby('0-1').id)).toBe(save);
    expect(nodeStatus(save, tabby('1-2').id)).toBe('buyable');
    expect(nodeStatus(save, tabby('0-5').id)).toBe('buyable');
    expect(nodeStatus(save, tabby('1-1').id)).toBe('buyable');
  });

  it('branches rejoin: the crossroads opens from either passive', () => {
    const base = withStars(createNewSave(), 40);
    const x = tabby('x-1');
    expect(nodeStatus(base, x.id)).toBe('needsLink');

    let left = buyNode(buyNode(base, tabby('0-2').id), tabby('1-3').id);
    expect(nodeStatus(left, x.id)).toBe('buyable');
    left = buyNode(left, x.id);
    expect(left.skillNodes['Orange Tabby']).toContain(x.id);

    const right = buyNode(buyNode(base, tabby('1-4').id), tabby('0-6').id);
    expect(right.skillNodes['Orange Tabby']).toEqual([tabby('1-4').id, tabby('0-6').id]);
    expect(nodeStatus(right, x.id)).toBe('buyable');
  });

  it('not enough stars, sealed capstones and locked fighters', () => {
    let save = withStars(createNewSave(), tabby('0-1').cost + tabby('1-2').cost);
    save = buyNode(save, tabby('0-1').id);
    save = buyNode(save, tabby('1-2').id);
    expect(availableStars(save, 'Orange Tabby')).toBe(0);
    expect(nodeStatus(save, tabby('0-3').id)).toBe('needsStars');

    const cap = tabby('cap-1');
    expect(cap.requires?.starsEarned).toBe(SEALED_AT);
    const path = { 'Orange Tabby': [tabby('0-2').id, tabby('1-5').id, tabby('1-6').id] };
    const early = { ...withStars(createNewSave(), SEALED_AT - 1), skillNodes: path };
    expect(nodeStatus(early, cap.id)).toBe('sealed');
    expect(buyNode(early, cap.id)).toBe(early);
    const late = { ...withStars(createNewSave(), SEALED_AT + 40), skillNodes: path };
    expect(nodeStatus(late, cap.id)).toBe('buyable');
    expect(buyNode(late, cap.id).skillNodes['Orange Tabby']).toContain(cap.id);

    const locked = FIGHTERS.find(f => !createNewSave().unlockedFighters.includes(f.name))!;
    expect(nodeStatus(withStars(createNewSave(), 20), rootAdjacent(locked.name)[0].id)).toBe('fighterLocked');
  });

  it('refunds one node when nothing hangs off it, or the whole fighter, for free', () => {
    const fighter: CharacterName = 'Orange Tabby';
    let save = withStars(createNewSave(), 90);
    for (const key of ['0-1', '0-5', '1-2', '0-3']) save = buyNode(save, tabby(key).id);
    const spent = ['0-1', '0-5', '1-2', '0-3'].reduce((sum, k) => sum + tabby(k).cost, 0);
    expect(fighterStarsSpent(save, fighter)).toBe(spent);

    expect(refundBlockers(save, tabby('0-1').id).map(n => n.id)).toEqual([tabby('0-5').id]);
    expect(canRefundNode(save, tabby('0-1').id)).toBe(false);
    expect(refundNode(save, tabby('0-1').id)).toBe(save);

    expect(canRefundNode(save, tabby('1-2').id)).toBe(true);
    save = refundNode(save, tabby('0-5').id);
    expect(availableStars(save, fighter)).toBe(90 - spent + tabby('0-5').cost);
    save = refundNode(save, tabby('0-1').id);
    expect(save.skillNodes[fighter]).toEqual([tabby('1-2').id, tabby('0-3').id]);
    expect(refundNode(save, tabby('0-1').id)).toBe(save);

    const afterFighter = refundFighter(save, fighter);
    expect(afterFighter.skillNodes[fighter]).toBeUndefined();
    expect(availableStars(afterFighter, fighter)).toBe(90);
  });

  it('reconcileUnlocks keeps only nodes still connected to a passive, and hands everything back if the trees cost more than earned', () => {
    const fighter: CharacterName = 'Orange Tabby';
    const broken: AdventureSave = {
      ...withStars(createNewSave(), 30),
      skillNodes: { [fighter]: [tabby('0-1').id, tabby('0-9').id, 'fox-0-1', 'no-such-node'] },
    };
    expect(reconcileUnlocks(broken).skillNodes).toEqual({ [fighter]: [tabby('0-1').id] });

    const fox = rootAdjacent('Sly Fox')[0];
    const overspent: AdventureSave = {
      ...withStars(createNewSave(), fox.cost),
      unlockedFighters: [fighter, 'Sly Fox'],
      skillNodes: { [fighter]: [tabby('0-1').id, tabby('1-2').id, tabby('0-3').id], 'Sly Fox': [fox.id] },
    };
    expect(reconcileUnlocks(overspent).skillNodes).toEqual({ 'Sly Fox': [fox.id] });
    // Locked fighters cannot retain active skill nodes on reconciliation
    expect(reconcileUnlocks({ ...overspent, unlockedFighters: [fighter] }).skillNodes).toEqual({});
  });

  it('a full tree costs the campaign\'s stars minus a little slack, and stays tied to the level list', () => {
    expect(CAMPAIGN_STARS).toBe(LEVELS.length * 3);
    expect(maxStars()).toBe(CAMPAIGN_STARS);
    expect(TREE_BUDGET).toBe(CAMPAIGN_STARS - TREE_SLACK);
    expect(TREE_SLACK).toBeGreaterThanOrEqual(0);
    for (const f of FIGHTERS) {
      const nodes = skillTreeOf(f.name);
      expect(nodes.reduce((sum, n) => sum + n.cost, 0)).toBe(TREE_BUDGET);
      for (const n of nodes) expect(n.cost).toBeGreaterThanOrEqual(1);
      expect(SEALED_AT).toBeLessThan(TREE_BUDGET);
    }
    const weights = [1, 1, 2, 3, 5, 6];
    expect(scaleCosts(weights, 160).reduce((a, b) => a + b, 0)).toBe(160);
    expect(scaleCosts(weights, 200).reduce((a, b) => a + b, 0)).toBe(200);
    expect(scaleCosts(weights, 200)[5]).toBeGreaterThan(scaleCosts(weights, 160)[5]);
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

  const earn = (save: AdventureSave, levelId: string, star: number) =>
    applyLevelResult({ ...save, stars: { ...save.stars, [levelId]: star - 1 } }, getLevel(levelId), star, 0);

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
    expect(b.unlocks.find(u => u.kind === 'weapon')).toMatchObject({ id: 'blast-powder', level: 2 });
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

  it('branches open at ★★ on their parent (and Fighter Trials also require owning their fighter)', () => {
    const branches = LEVELS.filter(l => l.branchOf);
    expect(branches.length).toBeGreaterThan(0);
    const allFighters = FIGHTERS.map(f => f.name);
    for (const b of branches) {
      const parentId = b.branchOf!;
      const save: AdventureSave = { ...createNewSave(), stars: { ...ALL_MAIN_STARS }, unlockedFighters: allFighters };
      expect(getLockReason({ ...save, stars: { ...save.stars, [parentId]: 1 } }, b)).toEqual(expect.objectContaining({ kind: 'branch', parentId }));
      expect(getLockReason({ ...save, stars: { ...save.stars, [parentId]: 2 } }, b)).toBeNull();
    }
    // Fighter Trials stay locked at ★★ if their fighter has not been rescued yet
    const foxTrial = getLevel('1-5F');
    const withoutFox: AdventureSave = { ...createNewSave(), stars: { ...ALL_MAIN_STARS, [foxTrial.branchOf!]: 2 } };
    expect(getLockReason(withoutFox, foxTrial)).toEqual(expect.objectContaining({ kind: 'branch', parentId: foxTrial.branchOf! }));
  });

  it('createMaxedSave unlocks everything (60 weapons, 180 evos, 188 bounties), maxes the Workshop and leaves every star unspent', () => {
    const maxed = createMaxedSave();
    expect(maxed.unlockedFighters).toHaveLength(FIGHTERS.length);
    expect(maxed.armory).toHaveLength(60);
    expect(maxed.unlockedWeaponEvolutions).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(maxed.completedBounties).toHaveLength(BOUNTIES.length);
    expect(maxed.skillNodes).toEqual({});
    for (const f of FIGHTERS) expect(availableStars(maxed, f.name)).toBe(LEVELS.length * 3);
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
