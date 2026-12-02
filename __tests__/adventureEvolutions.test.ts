/**
 * Per-weapon evolution roster & runtime execution:
 *  - Every one of the 192 evolutions runs cleanly in a real fight from ignition to finale & cooldown
 *  - Parallel multi-weapon ignition with additive +0.20× chassis and zero pick_evolution/Catalyst
 *  - Deterministic FightRecorder & replayFight round-trip
 *  - Wave 2 evolution invariants (Encore Mask, Catalyst Prism, Evolution Resonance, Glass Sword repair, zero dead triggers)
 */
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import {
  EVOLUTION_COUNT,
  WEAPON_EVOLUTIONS,
  evolutionShortVerb,
  evolutionsForWeapon,
  getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { FIGHTERS } from '@/adventure/data/fighters';
import { skillTreeOf } from '@/adventure/data/skillTrees';
import { WEAPON_SYNERGY_PROFILES } from '@/adventure/data/synergy';
import { WEAPON_GROWTH } from '@/adventure/data/weaponGrowth';
import { EVOLUTION_CHASSIS } from '@/adventure/engine/sources';
import { createMaxedSave } from '@/adventure/progress';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder, replayFight } from '@/adventure/engine/replay';
import type { AdventureWeapon } from '@/adventure/types';
import { SUMMIT_DAILY_MUTATORS, dailyMutatorModifiers } from '@/spire/data/dailyModifiers';
import { eventsOf, findSet, miss, playSet, startFight, testLevel, tick } from './testUtils/adventureFight';

const dummyLevel = testLevel({
  rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 300 },
  foes: [{ name: 'Dummy', hp: 1e6 }],
});

describe('per-weapon evolution roster', () => {
  it('has 3 bespoke evolutions for each of the 64 Armory weapons (192 total), all with unique IDs/names and live effects', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(64);
    expect(EVOLUTION_COUNT).toBe(192);
    expect(WEAPON_EVOLUTIONS).toHaveLength(192);
    expect(new Set(WEAPON_EVOLUTIONS.map(e => e.id)).size).toBe(192);
    expect(new Set(WEAPON_EVOLUTIONS.map(e => e.name)).size).toBe(192);

    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const evos = evolutionsForWeapon(wId);
      expect(evos).toHaveLength(3);
      for (const e of evos) {
        const hasPayload =
          (e.source?.rules?.length ?? 0) +
            Object.keys(e.source?.modifiers ?? {}).length +
            (e.openingEffects?.length ?? 0) +
            (e.finaleEffects?.length ?? 0) >
          0;
        expect({ id: e.id, hasPayload }).toEqual({ id: e.id, hasPayload: true });
        expect(evolutionShortVerb(e).length).toBeGreaterThanOrEqual(8);
        expect(evolutionShortVerb(e).length).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe('every one of the 192 per-weapon evolutions executes cleanly from ignition to finale & cooldown', () => {
  it.each(WEAPON_EVOLUTIONS.map(e => [e.id, e] as const))(
    '%s ignites, runs its rules, expires into cooldown, and keeps HP finite',
    (_id, evo) => {
      const held = evo.weaponId === 'understudy' ? ['flint-spark', 'understudy'] : [evo.weaponId];
      const equippedEvolutions =
        evo.weaponId === 'understudy'
          ? { 'flint-spark': 'flint-spark:cinder-trail', understudy: evo.id }
          : { [evo.weaponId]: evo.id };
      let s = startFight({
        level: dummyLevel,
        save: {
          selectedFighter: 'Axolotl',
          armory: held,
          charms: held,
          unlockedWeaponEvolutions: Object.values(equippedEvolutions),
          equippedEvolutions,
        },
        features: ['hearts', 'gear', 'hints', 'graces', 'xp', 'coins', 'rainbow', 'purity', 'evolutions'],
      });
      expect(s.weaponEvolutions.some(t => t.evoId === evo.id)).toBe(true);

      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: evo.weaponId });
      const active = s.weaponEvolutions.find(t => t.weaponId === evo.weaponId)!;
      const endsImmediatelyOnOpen = (evo.openingEffects ?? []).some(e => e.do === 'endEvolution');
      expect(active.phase).toBe(endsImmediatelyOnOpen ? 'cooldown' : 'active');
      expect(s.forgedEvolutions).toContain(evo.id);

      for (let i = 0; i < 3 && s.status === 'playing'; i++) s = playSet(tick(s, 1500, 500));
      if (s.status === 'playing') s = miss(s);
      if (s.status === 'playing') s = runReducer(s, { type: 'USE_HINT' });
      // Tick past duration + any possible freezes/extensions
      s = tick(s, active.durationMs + 25000, 1000);
      if (s.status === 'playing') {
        const after = s.weaponEvolutions.find(t => t.weaponId === evo.weaponId)!;
        expect(['cooldown', 'charging']).toContain(after.phase);
      }
      expect(Number.isFinite(s.foeHp)).toBe(true);
    }
  );
});

describe('parallel weapon evolutions, DEV actions, lethal timing & deterministic replay', () => {
  it('supports parallel simultaneous evolutions across a 5-weapon belt with zero Catalyst & zero pick_evolution pause', () => {
    const charms = ['blast-powder', 'flint-spark', 'war-drum', 'rally-horn', 'magnet'];
    const equippedEvolutions = Object.fromEntries(
      charms.map(id => [id, evolutionsForWeapon(id)[0].id])
    );
    let s = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: charms,
        charms,
        stars: { '1-10': 3, '2-10': 3 },
        unlockedWeaponEvolutions: Object.values(equippedEvolutions),
        equippedEvolutions,
      },
      features: ['hearts', 'gear', 'evolutions'],
    });
    expect(s.weaponEvolutions).toHaveLength(5);

    // Ignite all 5 weapons simultaneously without ever entering pick_evolution or spawning Catalysts
    for (const id of charms) {
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: id });
      expect(s.status).toBe('playing');
    }
    expect(s.weaponEvolutions.filter(t => t.phase === 'active')).toHaveLength(5);
    expect(s.fightMetrics.maxSimultaneousEvos).toBe(5);
    expect(s.fightMetrics.distinctWeaponsEvolved).toBe(5);
    expect(s.evolutionsTriggered).toBe(5);
    expect(s.board.some(c => c.hasEvolutionItem)).toBe(false);
  });

  it('enforces zero universal ignition burst (EVOLUTION_CHASSIS.ignitionBurstDamage === 0) and KOs cleanly when bespoke openingEffects deal lethal damage', () => {
    expect(EVOLUTION_CHASSIS.ignitionBurstDamage).toBe(0);
    expect(EVOLUTION_CHASSIS.setFlatDamage).toBe(0);
    expect(EVOLUTION_CHASSIS.setAdditiveMult).toBe(0);

    const lowHpLevel = testLevel({
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 4 },
      foes: [{ name: 'Wounded Imp', icon: 'lorc/imp', hp: 15 }],
    });
    // 1. Evolution with no opening damage does NOT deal universal stat-stick burst
    let sNoBurst = startFight({
      level: lowHpLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: ['blast-powder'],
        charms: ['blast-powder'],
        unlockedWeaponEvolutions: ['blast-powder:cluster-charge'],
        equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
      },
      features: ['hearts', 'gear', 'evolutions'],
    });
    sNoBurst = runReducer(sNoBurst, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(sNoBurst.status).toBe('playing');
    expect(sNoBurst.foeHp).toBe(15);
    expect(sNoBurst.evolutionsTriggered).toBe(1);

    // 2. Evolution whose bespoke openingEffects deal damage (Crack the Vessel: -1 Max Heart → +25/remaining Max Heart) cleanly KOs the final foe
    let s = startFight({
      level: lowHpLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: ['life-vessel'],
        charms: ['life-vessel'],
        unlockedWeaponEvolutions: ['life-vessel:titans-pulse'],
        equippedEvolutions: { 'life-vessel': 'life-vessel:titans-pulse' },
      },
      features: ['hearts', 'gear', 'evolutions'],
    });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'life-vessel' });
    expect(s.status).toBe('won');
    expect(s.endReason).toBe('defeated');
    expect(s.foeHp).toBe(0);
    expect(s.evolutionsTriggered).toBe(1);
  });

  it('records and replays per-weapon evolutions deterministically via FightRecorder and replayFight', () => {
    const held = ['blast-powder', 'flint-spark', 'war-drum'];
    const save = {
      ...createMaxedSave(),
      selectedFighter: 'Axolotl' as const,
      armory: held,
      charms: held,
      skillNodes: {},
      upgrades: {},
    };
    const level = testLevel({
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 180 },
      foes: [{ name: 'Replay Dummy', hp: 1000 }],
    });
    const seed = 777;
    const rec = new FightRecorder(seed);
    let s = createRun(level, save, { seed });
    const step = (action: Parameters<typeof runReducer>[1]) => {
      rec.record(action, s);
      s = runReducer(s, action);
    };

    // Play 3 Sets, ignite Blast Powder via DEV_ADVANCE_EVO / DEV_TRIGGER_EVO, tick, play another Set
    for (let i = 0; i < 3; i++) {
      const set = findSet(s)!;
      step({ type: 'MATCH', cards: set, rewards: set.map(baseCardReward) });
      step({ type: 'REPLACE', ids: set.map(c => c.id) });
    }
    step({ type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    step({ type: 'TICK', ms: 1000 });
    const postSet = findSet(s)!;
    step({ type: 'MATCH', cards: postSet, rewards: postSet.map(baseCardReward) });
    step({ type: 'REPLACE', ids: postSet.map(c => c.id) });

    const replayed = replayFight(level, save, rec.toJSON());
    expect(replayed.foeHp).toBe(s.foeHp);
    expect(replayed.totalDamage).toBe(s.totalDamage);
    expect(replayed.weaponEvolutions).toEqual(s.weaponEvolutions);
    expect(replayed.forgedEvolutions).toEqual(s.forgedEvolutions);
    expect(replayed.synergy).toEqual(s.synergy);
    expect(replayed.status).toBe(s.status);
  });
});

describe('evolution system invariants & cross-weapon synergy', () => {
  it('has zero idle wait-to-win triggers across all 192 per-weapon evolutions', () => {
    for (const evo of WEAPON_EVOLUTIONS) {
      const rules = evo.source?.rules ?? [];
      expect(rules.some(ru => ru.trigger.on === 'idle')).toBe(false);
    }
  });

  it('Catalyst Prism Rainbows convert Holo and extend active evolutions without externally charging any evolution', () => {
    let s = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: ['catalyst-prism', 'blast-powder'],
        charms: ['catalyst-prism', 'blast-powder'],
        unlockedWeaponEvolutions: ['catalyst-prism:harmonic-convergence', 'blast-powder:napalm-payload'],
        equippedEvolutions: {
          'catalyst-prism': 'catalyst-prism:harmonic-convergence',
          'blast-powder': 'blast-powder:napalm-payload',
        },
      },
      features: ['hearts', 'gear', 'rainbow', 'evolutions'],
    });
    // Activate Blast Powder, leave Catalyst Prism charging (`2 ally evolutions`), then land a Rainbow Set!
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const remBefore = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.activeRemainingMs;
    const prismProgBefore = s.weaponEvolutions.find(t => t.weaponId === 'catalyst-prism')!.progress;

    // Force a Rainbow Set on slots [0, 1, 2]
    const board = [...s.board];
    board[0] = { ...board[0], id: 'rb-0', shape: 'oval', color: 'red', number: 1, shading: 'solid' };
    board[1] = { ...board[1], id: 'rb-1', shape: 'diamond', color: 'green', number: 2, shading: 'solid' };
    board[2] = { ...board[2], id: 'rb-2', shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' };
    s = playSet({ ...s, board }, [board[0], board[1], board[2]]);

    // Blast Powder active timer extended by Catalyst Prism (+1500ms at Lv 1)!
    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.activeRemainingMs).toBeGreaterThan(remBefore);
    // Catalyst Prism did NOT externally charge itself from the Rainbow — only its authored condition can charge it
    const prismAfter = s.weaponEvolutions.find(t => t.weaponId === 'catalyst-prism')!;
    expect(prismAfter.progress).toBe(prismProgBefore);
    expect(prismAfter.phase).toBe('charging');
    expect(eventsOf(s, 'holo_spawn').length).toBeGreaterThanOrEqual(1);
    expect(getArmoryWeapon('catalyst-prism')).toBeDefined();
  });

  it('zero weapons, evolutions, skill nodes, synergy hooks, weapon growth tracks, or Spire mutators externally charge evolutions', () => {
    const hasChargeEffect = (effects: readonly { do: string }[] | undefined) =>
      (effects ?? []).some(e => e.do === 'chargeEvolution');

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const w = getArmoryWeapon(id, { [id]: { level: 5, tuning: {} } }) as AdventureWeapon;
      expect(w.modifiers?.evolutionChargeBonus ?? 0).toBe(0);
      expect(w.modifiers?.encoreHeadStart ?? 0).toBe(0);
      for (const r of w.rules ?? []) expect(hasChargeEffect(r.effects)).toBe(false);
    }

    for (const evo of WEAPON_EVOLUTIONS) {
      expect(evo.source.modifiers?.evolutionChargeBonus ?? 0).toBe(0);
      expect(evo.source.modifiers?.encoreHeadStart ?? 0).toBe(0);
      expect(hasChargeEffect(evo.openingEffects)).toBe(false);
      expect(hasChargeEffect(evo.finaleEffects)).toBe(false);
      for (const r of evo.source.rules ?? []) expect(hasChargeEffect(r.effects)).toBe(false);
    }

    for (const fighter of FIGHTERS) {
      for (const node of skillTreeOf(fighter.name)) {
        expect(node.modifiers?.evolutionChargeBonus ?? 0).toBe(0);
        expect(node.modifiers?.encoreHeadStart ?? 0).toBe(0);
        for (const r of node.rules ?? []) expect(hasChargeEffect(r.effects)).toBe(false);
      }
    }

    for (const profile of Object.values(WEAPON_SYNERGY_PROFILES)) {
      for (const hook of profile.hooks) {
        expect(hasChargeEffect(hook.crossEdgeRule?.effects)).toBe(false);
        expect(hook.modPerStep?.key).not.toBe('evolutionChargeBonus');
        expect(hook.modPerStep?.key).not.toBe('encoreHeadStart');
      }
    }

    for (const tracks of Object.values(WEAPON_GROWTH)) {
      for (const track of tracks) {
        expect(track.now?.do).not.toBe('chargeEvolution');
        expect(track.proc?.effect.do).not.toBe('chargeEvolution');
        expect(track.mods?.evolutionChargeBonus ?? 0).toBe(0);
        expect(track.mods?.encoreHeadStart ?? 0).toBe(0);
      }
    }

    for (const mut of SUMMIT_DAILY_MUTATORS) {
      expect(dailyMutatorModifiers(mut.id).extraEvolutionChargeBonus).toBe(0);
    }
  });

  it('never auto-progresses or auto-ignites evolutions at Turn 0 from opening links, board growth, or graces', () => {
    // 1. Web Weaver Lv 5 (`startingConnections`) + link synergy_delta evolution
    const webRun = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: ['web-weaver'],
        charms: ['web-weaver'],
        legacyWeaponTiers: { 'web-weaver': 4 },
        unlockedWeaponEvolutions: ['web-weaver:silk-snare'],
        equippedEvolutions: { 'web-weaver': 'web-weaver:silk-snare' },
      },
      features: ['hearts', 'gear', 'evolutions'],
    });
    expect(webRun.connections.length).toBeGreaterThanOrEqual(3);
    expect(webRun.evolutionsTriggered).toBe(0);
    expect(webRun.weaponEvolutions[0].phase).toBe('charging');
    expect(webRun.weaponEvolutions[0].progress).toBe(0);

    // 2. Corgi `0-2` (`Big Yard` fightStart growBoard(3)) + field_size synergy_delta evolution
    const corgiRun = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Corgi',
        armory: ['crystal-orb'],
        charms: ['crystal-orb'],
        skillNodes: { Corgi: ['corgi-0-2'] },
        unlockedWeaponEvolutions: ['crystal-orb:crystal-garden'],
        equippedEvolutions: { 'crystal-orb': 'crystal-orb:crystal-garden' },
      },
      features: ['hearts', 'gear', 'evolutions'],
    });
    expect(corgiRun.board.length).toBeGreaterThanOrEqual(15);
    expect(corgiRun.evolutionsTriggered).toBe(0);
    expect(corgiRun.weaponEvolutions[0].phase).toBe('charging');
    expect(corgiRun.weaponEvolutions[0].progress).toBe(0);

    // 3. Panda `1-1` (`Bamboo Stance` fightStart grace(2)) + graces synergy_delta evolution
    const pandaRun = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Panda',
        armory: ['fortune-token'],
        charms: ['fortune-token'],
        skillNodes: { Panda: ['panda-1-1'] },
        unlockedWeaponEvolutions: ['fortune-token:lucky-coin'],
        equippedEvolutions: { 'fortune-token': 'fortune-token:lucky-coin' },
      },
      features: ['hearts', 'gear', 'graces', 'evolutions'],
    });
    expect(pandaRun.evolutionsTriggered).toBe(0);
    expect(pandaRun.weaponEvolutions[0].phase).toBe('charging');
    expect(pandaRun.weaponEvolutions[0].progress).toBe(0);
  });

  it('Kintsugi Blade (glass-sword:tempered-edge) scales permanent Glass damage and spawns Holo when Glass Sword reforges', () => {
    const evo = getWeaponEvolution('glass-sword:tempered-edge')!;
    let s = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: ['glass-sword'],
        charms: ['glass-sword'],
        unlockedWeaponEvolutions: [evo.id],
        equippedEvolutions: { 'glass-sword': evo.id },
      },
      features: ['hearts', 'gear', 'evolutions'],
    });
    s = { ...s, gear: { ...s.gear, glassBroken: true } };
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'glass-sword' });
    expect(s.weaponEvolutions.find(t => t.weaponId === 'glass-sword')!.phase).toBe('active');
    // Match clean Sets until Glass Sword reforges -> Kintsugi Blade adds +5 permanent Glass damage & turns 2 cards Holo
    for (let i = 0; i < 4 && s.gear.glassBroken; i++) {
      s = playSet(s);
    }
    expect(s.gear.glassBroken).toBe(false);
    expect(s.fightScaling?.glassDamageBonus).toBe(5);
    expect(eventsOf(s, 'holo_spawn').length).toBeGreaterThanOrEqual(1);
  });
});
