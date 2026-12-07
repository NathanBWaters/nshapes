/**
 * Self-invariant tests for the shared NShapes Property-Based Testing harness (`__tests__/pbt/harness.ts`).
 */
import * as fc from 'fast-check';
import {
  ALL_ARMORY_WEAPON_IDS,
  ALL_ARMORY_WEAPONS,
  ALL_EVOLUTION_IDS,
  ALL_FIGHTER_NAMES,
  ALL_PASSIVE_IDS,
  ALL_SCALING_PASSIVES,
  ALL_SCALING_PASSIVE_IDS,
  EVOLUTIONS_BY_WEAPON,
  FIGHTERS,
  LEVELS,
  PASSIVES,
  PRACTICE_LEVELS,
  REPRESENTATIVE_LEVEL_IDS,
  REPRESENTATIVE_TIMED_LEVEL_IDS,
  REPRESENTATIVE_UNTIMED_LEVEL_IDS,
  SANDBOX_LEVEL_ID,
  SKILL_NODES,
  SKILL_TREES,
  WEAPON_EVOLUTIONS,
  WEAPON_EVOLUTION_MAP,
  arbEvoId,
  arbEvoMapForWeapons,
  arbFighterName,
  arbLabTier,
  arbLevelId,
  arbPbtStepSequence,
  arbScalingPassiveForFighter,
  arbSeed,
  arbSkillNodesForFighter,
  arbWeaponId,
  arbWeaponLoadout,
  assertCoreRunInvariants,
  exclusiveConflictFor,
  getLevel,
  pbtParams,
  playFightSequence,
  playValidMatch,
  startPbtFight,
} from './harness';

describe('PBT harness registries', () => {
  it('exposes complete canonical registries for weapons, evolutions, fighters, passives, skill trees, and levels', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(60);
    expect(ALL_ARMORY_WEAPONS).toHaveLength(60);
    expect(new Set(ALL_ARMORY_WEAPON_IDS).size).toBe(60);

    expect(WEAPON_EVOLUTIONS).toHaveLength(180);
    expect(ALL_EVOLUTION_IDS).toHaveLength(180);
    expect(WEAPON_EVOLUTION_MAP.size).toBe(180);
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      expect(EVOLUTIONS_BY_WEAPON[wId]).toHaveLength(3);
    }

    expect(FIGHTERS.length).toBeGreaterThanOrEqual(14);
    expect(ALL_FIGHTER_NAMES).toHaveLength(FIGHTERS.length);
    expect(ALL_PASSIVE_IDS.length).toBeGreaterThan(0);
    expect(ALL_SCALING_PASSIVES).toHaveLength(FIGHTERS.length * 3);
    expect(ALL_SCALING_PASSIVE_IDS).toHaveLength(FIGHTERS.length * 3);

    let totalNodes = 0;
    for (const f of FIGHTERS) {
      for (const pid of f.passives) {
        expect(PASSIVES[pid]).toBeDefined();
      }
      const tree = SKILL_TREES[f.name];
      expect(tree.length).toBeGreaterThan(0);
      totalNodes += tree.length;
    }
    expect(totalNodes).toBe(SKILL_NODES.length);

    expect(LEVELS.length).toBeGreaterThan(0);
    expect(PRACTICE_LEVELS.some(l => l.id === SANDBOX_LEVEL_ID)).toBe(true);
    expect(REPRESENTATIVE_UNTIMED_LEVEL_IDS).toContain(SANDBOX_LEVEL_ID);
    expect(REPRESENTATIVE_TIMED_LEVEL_IDS.length).toBeGreaterThan(0);
    for (const id of REPRESENTATIVE_LEVEL_IDS) {
      expect(getLevel(id).id).toBe(id);
    }
    for (const id of REPRESENTATIVE_TIMED_LEVEL_IDS) {
      expect(getLevel(id).rules.timer).toBeGreaterThan(0);
    }
    for (const id of REPRESENTATIVE_UNTIMED_LEVEL_IDS) {
      expect(getLevel(id).rules.timer).toBeUndefined();
    }
  });
});

describe('PBT harness arbitraries', () => {
  it('generates valid unique loadouts, matching evo maps, legal skill builds, and tiers', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName.chain(fighter =>
          fc.record({
            fighter: fc.constant(fighter),
            scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
            skillNodes: arbSkillNodesForFighter(fighter),
          })
        ),
        arbWeaponLoadout(0, 6).chain(loadout =>
          fc.record({
            loadout: fc.constant(loadout),
            evos: arbEvoMapForWeapons(loadout.map(w => w.id)),
          })
        ),
        arbWeaponId,
        arbEvoId,
        arbLabTier,
        arbLevelId,
        (seed, fighterBuild, weaponBuild, singleWeapon, singleEvo, labTier, levelId) => {
          expect(seed).toBeGreaterThanOrEqual(1);
          expect(ALL_ARMORY_WEAPON_IDS).toContain(singleWeapon);
          expect(WEAPON_EVOLUTION_MAP.has(singleEvo)).toBe(true);
          expect([0, 1, 2, 3]).toContain(labTier);
          expect(REPRESENTATIVE_LEVEL_IDS).toContain(levelId);

          const ids = weaponBuild.loadout.map(w => w.id);
          expect(new Set(ids).size).toBe(ids.length);
          for (const item of weaponBuild.loadout) {
            expect(item.level).toBeGreaterThanOrEqual(1);
            expect(item.level).toBeLessThanOrEqual(5);
            const evoId = weaponBuild.evos[item.id];
            expect(evoId).toBeDefined();
            expect(WEAPON_EVOLUTION_MAP.get(evoId)?.weaponId).toBe(item.id);
          }

          const allowedNodes = new Set(SKILL_TREES[fighterBuild.fighter].map(n => n.id));
          const seen: string[] = [];
          for (const nodeId of fighterBuild.skillNodes) {
            expect(allowedNodes.has(nodeId)).toBe(true);
            expect(exclusiveConflictFor(seen, nodeId)).toBeUndefined();
            seen.push(nodeId);
          }
          if (fighterBuild.scalingPassive !== null) {
            const def = ALL_SCALING_PASSIVES.find(p => p.id === fighterBuild.scalingPassive);
            expect(def?.fighter).toBe(fighterBuild.fighter);
          }
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });
});

describe('PBT harness fight driver & core invariants', () => {
  it('supports timed and untimed overrides cleanly and is deterministic for a fixed seed', () => {
    const timedRun = startPbtFight({
      levelId: SANDBOX_LEVEL_ID,
      timed: 'timed',
      timerSeconds: 90,
      weapons: [{ id: 'blast-powder', level: 3 }],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
      evolutionLabTier: 2,
      heavyHitterTier: 1,
      seed: 42,
    });
    expect(timedRun.timeLeft).toBe(90);
    expect(timedRun.evolutionLabTier).toBe(2);
    expect(timedRun.bonusDamagePerMatch).toBe(2);
    expect(timedRun.weaponEvolutions).toHaveLength(1);
    assertCoreRunInvariants(timedRun);

    const untimedRun = startPbtFight({
      levelId: '2-1',
      timed: 'untimed',
      weapons: [{ id: 'pinata', level: 4 }],
      seed: 42,
    });
    expect(untimedRun.timeLeft).toBeNull();
    assertCoreRunInvariants(untimedRun);

    const a = playValidMatch(startPbtFight({ fighter: 'Sly Fox', weapons: ['blast-powder', 'pinata'], seed: 99 }), 0);
    const b = playValidMatch(startPbtFight({ fighter: 'Sly Fox', weapons: ['blast-powder', 'pinata'], seed: 99 }), 0);
    expect(a.totalDamage).toBe(b.totalDamage);
    expect(a.matches).toBe(b.matches);
    const sig = (s: typeof a) => s.board.map(c => `${c.shape}-${c.color}-${c.number}-${c.shading}-${c.background}`);
    expect(sig(a)).toEqual(sig(b));
    assertCoreRunInvariants(a);
  });

  it('assertCoreRunInvariants rejects broken states (NaN, onFire, duplicate IDs, heart/damage violations)', () => {
    const clean = playValidMatch(startPbtFight({ seed: 7 }), 0);
    assertCoreRunInvariants(clean);

    expect(() => assertCoreRunInvariants({ ...clean, totalDamage: Number.NaN })).toThrow(/finite number/i);
    expect(() =>
      assertCoreRunInvariants({
        ...clean,
        board: clean.board.map((c, i) => (i === 0 ? { ...c, onFire: true } : c)),
      })
    ).toThrow(/onFire/i);
    expect(() =>
      assertCoreRunInvariants({
        ...clean,
        board: [clean.board[0], clean.board[0], ...clean.board.slice(2)],
      })
    ).toThrow(/Duplicate card ID/i);
    expect(() =>
      assertCoreRunInvariants({
        ...clean,
        hearts: (clean.maxHearts ?? 3) + 1,
        maxHearts: clean.maxHearts ?? 3,
      })
    ).toThrow(/exceeded maxHearts/i);
    expect(() =>
      assertCoreRunInvariants({
        ...clean,
        biggestHit: clean.totalDamage + 1,
      })
    ).toThrow(/exceeded totalDamage/i);
    expect(() =>
      assertCoreRunInvariants(
        { ...clean, totalDamage: Math.max(0, clean.totalDamage - 1), biggestHit: 0 },
        clean
      )
    ).toThrow(/totalDamage decreased/i);
  });

  it('maintains core run invariants across randomized fighters, loadouts, evolutions, levels, and mixed step sequences', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName.chain(fighter =>
          fc.record({
            fighter: fc.constant(fighter),
            scalingPassive: arbScalingPassiveForFighter(fighter, { nullable: true }),
            skillNodes: arbSkillNodesForFighter(fighter, { max: 6 }),
          })
        ),
        arbWeaponLoadout(1, 5).chain(loadout =>
          fc.record({
            loadout: fc.constant(loadout),
            evos: arbEvoMapForWeapons(loadout.map(w => w.id)),
          })
        ),
        arbLabTier,
        arbLevelId,
        arbPbtStepSequence(5, 12),
        (seed, fighterBuild, weaponBuild, labTier, levelId, steps) => {
          const initial = startPbtFight({
            seed,
            fighter: fighterBuild.fighter,
            scalingPassive: fighterBuild.scalingPassive,
            skillNodes: fighterBuild.skillNodes,
            weapons: weaponBuild.loadout,
            equippedEvolutions: weaponBuild.evos,
            evolutionLabTier: labTier,
            levelId,
            foeHp: 5000,
          });
          const res = playFightSequence(initial, steps, { checkInvariants: true });
          expect(res.states).toHaveLength(res.steps.length + 1);
          assertCoreRunInvariants(res.finalState);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });
});
