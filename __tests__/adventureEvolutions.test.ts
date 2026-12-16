/** Per-weapon evolution roster, runtime execution, parallel ignition, deterministic replay, and cross-weapon invariants. */
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { EVOLUTION_COUNT, WEAPON_EVOLUTIONS, evolutionShortVerb, evolutionsForWeapon, getWeaponEvolution } from '@/adventure/data/evolutions';
import { WEAPON_GROWTH } from '@/adventure/data/weaponGrowth';
import { EVOLUTION_CHASSIS } from '@/adventure/engine/sources';
import { createMaxedSave } from '@/adventure/progress';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder, replayFight } from '@/adventure/engine/replay';
import type { AdventureSave, AdventureWeapon, LevelDef } from '@/adventure/types';
import { SUMMIT_DAILY_MUTATORS, dailyMutatorModifiers } from '@/spire/data/dailyModifiers';
import { eventsOf, findSet, miss, playSet, startFight, testLevel, tick } from './testUtils/adventureFight';

const dummyLevel = testLevel({
  rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 300 },
  foes: [{ name: 'Dummy', hp: 1e6 }],
});
const startEvo = (
  charms: string[],
  equippedEvolutions: Record<string, string>,
  extra: Partial<AdventureSave> = {},
  level: LevelDef = dummyLevel,
  features: NonNullable<Parameters<typeof startFight>[0]>['features'] = ['hearts', 'gear', 'evolutions'],
) =>
  startFight({
    level,
    save: {
      selectedFighter: 'Axolotl', armory: charms, charms,
      unlockedWeaponEvolutions: Object.values(equippedEvolutions), equippedEvolutions, ...extra,
    },
    features,
  });

describe('per-weapon evolution roster', () => {
  it('has 3 bespoke evolutions for each of the 69 Armory weapons (207 total), all with unique IDs/names and live effects', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);
    expect(EVOLUTION_COUNT).toBe(207);
    expect(WEAPON_EVOLUTIONS).toHaveLength(207);
    expect(new Set(WEAPON_EVOLUTIONS.map(e => e.id)).size).toBe(207);
    expect(new Set(WEAPON_EVOLUTIONS.map(e => e.name)).size).toBe(207);

    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const evos = evolutionsForWeapon(wId);
      expect(evos).toHaveLength(3);
      for (const e of evos) {
        const hasPayload = (e.source?.rules?.length ?? 0) + Object.keys(e.source?.modifiers ?? {}).length + (e.openingEffects?.length ?? 0) > 0;
        expect({ id: e.id, hasPayload }).toEqual({ id: e.id, hasPayload: true });
        const v = evolutionShortVerb(e).length;
        expect(v).toBeGreaterThanOrEqual(8);
        expect(v).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe('every one of the 192 per-weapon evolutions executes cleanly from ignition to finale & cooldown', () => {
  it.each(WEAPON_EVOLUTIONS.map(e => [e.id, e] as const))(
    '%s ignites, runs its rules, expires into cooldown, and keeps HP finite',
    (_id, evo) => {
      const held = evo.weaponId === 'understudy' ? ['flint-spark', 'understudy'] : [evo.weaponId];
      const eq = evo.weaponId === 'understudy'
        ? { 'flint-spark': 'flint-spark:cinder-trail', understudy: evo.id }
        : { [evo.weaponId]: evo.id };
      let s = startEvo(held, eq, {}, dummyLevel, ['hearts', 'gear', 'hints', 'coins', 'rainbow', 'purity', 'evolutions']);
      expect(s.weaponEvolutions.some(t => t.evoId === evo.id)).toBe(true);

      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: evo.weaponId });
      const active = s.weaponEvolutions.find(t => t.weaponId === evo.weaponId)!;
      const endsImmediatelyOnOpen = (evo.openingEffects ?? []).some(e => e.do === 'endEvolution');
      expect(active.phase).toBe(endsImmediatelyOnOpen ? 'cooldown' : 'active');
      expect(s.forgedEvolutions).toContain(evo.id);

      for (let i = 0; i < 3 && s.status === 'playing'; i++) s = playSet(tick(s, 1500, 500));
      if (s.status === 'playing') s = miss(s);
      if (s.status === 'playing') s = runReducer(s, { type: 'USE_HINT' });
      s = tick(s, active.durationMs + 25000, 1000);
      if (s.status === 'playing') {
        const after = s.weaponEvolutions.find(t => t.weaponId === evo.weaponId)!;
        if (Boolean(evo.oneShot || evo.lifecycle === 'one_shot') || endsImmediatelyOnOpen || after.phase !== 'active') {
          expect(['cooldown', 'charging']).toContain(after.phase);
        } else {
          expect(after.phase).toBe('active');
          expect(after.permanent).toBe(true);
          expect(after.ascensionTier ?? 0).toBeGreaterThanOrEqual(1);
        }
      }
      expect(Number.isFinite(s.foeHp)).toBe(true);
    }
  );
});

describe('parallel weapon evolutions, DEV actions, lethal timing & deterministic replay', () => {
  it('supports parallel simultaneous evolutions across a 5-weapon belt with zero Catalyst & zero pick_evolution pause', () => {
    const charms = ['blast-powder', 'flint-spark', 'war-drum', 'rally-horn', 'magnet'];
    let s = startEvo(charms, Object.fromEntries(charms.map(id => [id, evolutionsForWeapon(id)[0].id])), { stars: { '1-10': 3, '2-10': 3 } });
    expect(s.weaponEvolutions).toHaveLength(5);
    for (const id of charms) {
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: id });
      expect(s.status).toBe('playing');
    }
    expect(s.weaponEvolutions.filter(t => t.phase === 'active')).toHaveLength(5);
    expect(s.fightMetrics).toMatchObject({ maxSimultaneousEvos: 5, distinctWeaponsEvolved: 5 });
    expect(s.evolutionsTriggered).toBe(5);
  });

  it('enforces zero universal ignition burst and KOs cleanly when bespoke openingEffects deal lethal damage', () => {
    for (const k of ['ignitionBurstDamage', 'setFlatDamage', 'setAdditiveMult']) expect(k in EVOLUTION_CHASSIS).toBe(false);
    const lowHpLevel = testLevel({
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, hearts: 4 },
      foes: [{ name: 'Wounded Imp', icon: 'lorc/imp', hp: 15 }],
    });
    const sNoBurst = runReducer(
      startEvo(['blast-powder'], { 'blast-powder': 'blast-powder:cluster-charge' }, {}, lowHpLevel),
      { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' }
    );
    expect(sNoBurst).toMatchObject({ status: 'playing', foeHp: 15, evolutionsTriggered: 1 });

    const sKo = runReducer(
      startEvo(['life-vessel'], { 'life-vessel': 'life-vessel:titans-pulse' }, {}, lowHpLevel),
      { type: 'DEV_TRIGGER_EVO', weaponId: 'life-vessel' }
    );
    expect(sKo).toMatchObject({ status: 'won', endReason: 'defeated', foeHp: 0, evolutionsTriggered: 1 });
  });

  it('records and replays per-weapon evolutions deterministically via FightRecorder and replayFight', () => {
    const held = ['blast-powder', 'flint-spark', 'war-drum'];
    const save = { ...createMaxedSave(), selectedFighter: 'Axolotl' as const, armory: held, charms: held, upgrades: {} };
    const level = testLevel({ rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 180 }, foes: [{ name: 'Replay Dummy', hp: 1000 }] });
    const rec = new FightRecorder(777);
    let s = createRun(level, save, { seed: 777 });
    const step = (action: Parameters<typeof runReducer>[1]) => {
      rec.record(action, s);
      s = runReducer(s, action);
    };
    const matchAndReplace = () => {
      const set = findSet(s)!;
      step({ type: 'MATCH', cards: set, rewards: set.map(baseCardReward) });
      step({ type: 'REPLACE', ids: set.map(c => c.id) });
    };
    for (let i = 0; i < 3; i++) matchAndReplace();
    step({ type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    step({ type: 'TICK', ms: 1000 });
    matchAndReplace();

    const replayed = replayFight(level, save, rec.toJSON());
    expect(replayed).toMatchObject({
      foeHp: s.foeHp, totalDamage: s.totalDamage, weaponEvolutions: s.weaponEvolutions,
      forgedEvolutions: s.forgedEvolutions, synergy: s.synergy, status: s.status,
    });
  });
});

describe('evolution system invariants & cross-weapon synergy', () => {
  it('has zero idle wait-to-win triggers across all 192 per-weapon evolutions', () => {
    for (const evo of WEAPON_EVOLUTIONS) expect((evo.source?.rules ?? []).some(ru => ru.trigger.on === 'idle')).toBe(false);
  });

  it('Catalyst Prism Rainbows convert Holo and advance active evolutions by whole steps without externally charging any un-ignited evolution', () => {
    let s = startEvo(
      ['catalyst-prism', 'blast-powder'],
      { 'catalyst-prism': 'catalyst-prism:harmonic-convergence', 'blast-powder': 'blast-powder:napalm-payload' },
      {}, dummyLevel, ['hearts', 'gear', 'rainbow', 'evolutions'],
    );
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const ocBefore = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.overchargeProgress ?? 0;
    const prismProgBefore = s.weaponEvolutions.find(t => t.weaponId === 'catalyst-prism')!.progress;

    const board = [...s.board];
    board[0] = { ...board[0], id: 'rb-0', shape: 'oval', color: 'red', number: 1, shading: 'solid' };
    board[1] = { ...board[1], id: 'rb-1', shape: 'diamond', color: 'green', number: 2, shading: 'solid' };
    board[2] = { ...board[2], id: 'rb-2', shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' };
    s = playSet({ ...s, board }, [board[0], board[1], board[2]]);

    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.overchargeProgress).toBeGreaterThan(ocBefore);
    expect(s.weaponEvolutions.find(t => t.weaponId === 'catalyst-prism')!).toMatchObject({ progress: prismProgBefore, phase: 'charging' });
    expect(eventsOf(s, 'holo_spawn').length).toBeGreaterThanOrEqual(1);
    expect(getArmoryWeapon('catalyst-prism')).toBeDefined();
  });

  it('zero weapons, evolutions, weapon growth tracks, or Spire mutators externally charge evolutions', () => {
    const hasCharge = (effects: readonly { do: string }[] | undefined) => (effects ?? []).some(e => e.do === 'chargeEvolution');
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      for (const r of (getArmoryWeapon(id, { [id]: { level: 5, tuning: {} } }) as AdventureWeapon).rules ?? []) expect(hasCharge(r.effects)).toBe(false);
    }
    for (const evo of WEAPON_EVOLUTIONS) {
      expect(hasCharge(evo.openingEffects)).toBe(false);
      for (const r of evo.source.rules ?? []) expect(hasCharge(r.effects)).toBe(false);
    }
    for (const tracks of Object.values(WEAPON_GROWTH)) {
      for (const t of tracks) {
        expect(t.now?.do).not.toBe('chargeEvolution');
        expect(t.proc?.effect.do).not.toBe('chargeEvolution');
      }
    }
    for (const mut of SUMMIT_DAILY_MUTATORS) expect(dailyMutatorModifiers(mut.id).extraEvolutionChargeBonus).toBe(0);
  });

  it('never auto-progresses or auto-ignites evolutions at Turn 0 from opening links or board growth', () => {
    const webRun = startEvo(['web-weaver'], { 'web-weaver': 'web-weaver:silk-snare' }, { legacyWeaponTiers: { 'web-weaver': 4 } });
    expect(webRun.connections.length).toBeGreaterThanOrEqual(3);
    expect(webRun.evolutionsTriggered).toBe(0);
    expect(webRun.weaponEvolutions[0]).toMatchObject({ phase: 'charging', progress: 0 });

    const boardRun = startEvo(['field-stone', 'crystal-orb'], { 'crystal-orb': 'crystal-orb:crystal-garden' }, { selectedFighter: 'Corgi' });
    expect(boardRun.board.length).toBeGreaterThanOrEqual(15);
    expect(boardRun.evolutionsTriggered).toBe(0);
    expect(boardRun.weaponEvolutions.find(e => e.weaponId === 'crystal-orb')!).toMatchObject({ phase: 'charging', progress: 0 });
  });

  it('Kintsugi Blade (glass-sword:tempered-edge) scales permanent Glass damage and spawns Holo when Glass Sword reforges', () => {
    const evo = getWeaponEvolution('glass-sword:tempered-edge')!;
    let s = startEvo(['glass-sword'], { 'glass-sword': evo.id });
    s = runReducer({ ...s, gear: { ...s.gear, glassBroken: true } }, { type: 'DEV_TRIGGER_EVO', weaponId: 'glass-sword' });
    expect(s.weaponEvolutions.find(t => t.weaponId === 'glass-sword')!.phase).toBe('active');
    for (let i = 0; i < 4 && s.gear.glassBroken; i++) s = playSet(s);
    expect(s.gear.glassBroken).toBe(false);
    expect(s.fightScaling?.fightMults?.['evo:glass-sword:tempered-edge']?.value ?? 1).toBeCloseTo(1.25, 3);
    expect(eventsOf(s, 'holo_spawn').length).toBeGreaterThanOrEqual(1);
  });
});
