/** Fight log (engine/fightLog.ts) and replay text (fightReplayText.ts): damage accounting, Set math, and snapshots. */
import { baseCardReward, runReducer } from '@/adventure/engine/run';
import { BOTS, simulateRun } from '@/adventure/engine/bot';
import { investedMaxBeltPlan, typicalMaxBeltPlan } from '@/adventure/engine/botBuilds';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { LEVELS } from '@/adventure/data/levels';
import { BASE_RULES, SURGE_RULES } from '@/adventure/data/rules';
import { createNewSave } from '@/adventure/progress';
import { describeLines, entrySummary, entryTitle, loggedCardPoints, setMathRows } from '@/adventure/components/fightReplayText';
import type { FightLogCard, FightLogLine, FightLogSetMath, RunState } from '@/adventure/types';
import { ALL_FEATURES, findSet, miss, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

const sum = (s: RunState) => s.log.reduce((a, e) => a + e.damage, 0);
const freeSets = (s: RunState) => s.log.flatMap(e => e.lines).filter(l => l.text === 'Echo Match').length;

describe('fight log', () => {
  it('opens with the fight start and records each Set with its cards and math', () => {
    let s = startFight();
    expect(s.log).toHaveLength(1);
    expect(s.log[0]).toMatchObject({ kind: 'wave', wave: 0, t: 0 });
    s = playSet(tick(s, 2000));
    const e = s.log[s.log.length - 1];
    expect(e).toMatchObject({ kind: 'set', t: 2000, damage: s.totalDamage, foeHp: s.foeHp });
    expect(e.cards).toHaveLength(3);
    expect(e.set).toMatchObject({ hit: e.setDamage, sinceLastMs: 2000 });
    expect(setMathRows(e.set!).at(-1)).toEqual({ label: 'Match hit', value: `${e.set!.hit}`, total: true });
  });

  it('records mistakes with the hearts they cost', () => {
    const s = miss(startFight({ save: { selectedFighter: 'Corgi' } }));
    const e = s.log[s.log.length - 1];
    expect(e).toMatchObject({ kind: 'mistake', heartsDelta: -1 });
    expect(entrySummary(e)).toBe('lost 1 heart');
  });

  it('folds direct Set-triggered damage into Set math and names the weapon behind chained triggered damage', () => {
    const s = playSet(withWeapons(startFight(), relic([{ trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 5 }], callout: 'Zap!' }])));
    const e = s.log[s.log.length - 1];
    expect(e.damage).toBe(e.setDamage);
    expect(e.set?.flatItems).toContainEqual(expect.objectContaining({ label: 'Test Relic', amount: 5, sourceRef: 'weapon:test-relic' }));
    expect(describeLines(e.lines, ['test-relic'], { excludeSetMathRules: true }).filter(l => l.label === 'Zap!')).toEqual([]);
    expect(entryTitle(e, 1)).toBe('Match #1');

    const m = miss(withWeapons(startFight(), relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'damage', amount: 5 }], callout: 'Zap!' }])));
    const me = m.log[m.log.length - 1];
    expect(me.damage - me.setDamage).toBe(25);
    expect(describeLines(me.lines).filter(l => l.label === 'Zap!')).toEqual([
      { label: 'Zap!', source: 'Test Relic', sourceRef: 'weapon:test-relic', count: 1, damage: 25 },
    ]);
  });

  it('folds the clock into one entry per second, and only when something happened', () => {
    expect(tick(startFight(), 20_000, 100).log).toHaveLength(1);
  });

  it('accounts for every point of damage in real bot fights', () => {
    for (const id of ['1-4', '2-3', '3-5', '4-2', '5-3']) {
      const level = LEVELS.find(l => l.id === id)!;
      for (const plan of [typicalMaxBeltPlan(level), investedMaxBeltPlan(level)]) {
        const { state } = simulateRun(level, createNewSave(), BOTS.average, 11, plan);
        expect(sum(state)).toBe(state.totalDamage);
        expect(state.log.filter(e => e.kind === 'set').length + freeSets(state)).toBe(state.matches);
        expect(state.log.filter(e => e.kind === 'mistake').length).toBe(state.mistakes);
        expect(state.log.every((e, i) => i === 0 || e.t >= state.log[i - 1].t)).toBe(true);
        for (const e of state.log) {
          if (e.kind === 'set') expect(e.setDamage).toBeLessThanOrEqual(e.damage);
          for (const l of describeLines(e.lines)) expect(l.label).toBeTruthy();
        }
      }
    }
  });

  it('a hint or a pick is its own entry', () => {
    const s = runReducer(startFight({ level: testLevel({ rules: { startingHints: 2 } }), features: ['hearts', 'gear', 'hints'] }), { type: 'USE_HINT' });
    expect(s.log[s.log.length - 1].kind).toBe('hint');
    expect(findSet(s)).toBeDefined();
  });

  it('tracks 4D Trait Surge (×25) and Holo (+4 & ×1.2) multipliers in Set math and replay text (zero Power)', () => {
    const surgeLevel = testLevel({ foes: [{ name: 'Dummy', hp: 999_000 }], rules: { shadingSurge: true, timer: 300, boardSize: 15 } });
    let surged = tick(startFight({ save: { selectedFighter: 'Axolotl' }, level: surgeLevel, features: ['hearts'] }), SURGE_RULES.calmMs);
    expect(surged.surge?.active).toBe(true);
    surged = playSet(surged);
    const surgeEntry = surged.log[surged.log.length - 1];
    expect(surgeEntry.set).toMatchObject({
      effectiveDimensions: 4, dimensionMultiplier: 25, hit: surgeEntry.setDamage,
    });
    expect(surgeEntry.set?.hit).toBe(Math.round((6 + SURGE_RULES.flatBonus) * 25 * SURGE_RULES.multiplier));
    const surgeMultMatches = setMathRows(surgeEntry.set!).filter(r => r.label === '4 Traits Surge' && r.value.startsWith('×'));
    expect(surgeMultMatches).toHaveLength(1);
    expect(surgeMultMatches[0].value).toBe('×25');
    expect(entrySummary(surgeEntry)).toContain('4 Traits ×25');
    for (const l of describeLines(surgeEntry.lines)) expect(l.label).toBeTruthy();

    const surgedFlat = playSet(tick(
      startFight({ save: { selectedFighter: 'Axolotl', upgrades: { heavy_hitter: 2 } }, level: surgeLevel, features: ['hearts'] }),
      SURGE_RULES.calmMs
    ));
    const flatEntry = surgedFlat.log[surgedFlat.log.length - 1];
    const flatRows = setMathRows(flatEntry.set!);
    expect(flatRows.find(r => r.subtotal)?.value).toBe(String(10 + SURGE_RULES.flatBonus));
    expect(flatRows.findIndex(r => r.label === '4 Traits Surge' && r.value.startsWith('×'))).toBeGreaterThan(flatRows.findIndex(r => r.subtotal));
    expect(flatEntry.set?.hit).toBe(Math.round((10 + SURGE_RULES.flatBonus) * 25 * SURGE_RULES.multiplier));

    let holoRun = startFight({ save: { selectedFighter: 'Axolotl' }, features: ALL_FEATURES });
    const set = findSet(holoRun)!;
    holoRun = { ...holoRun, board: holoRun.board.map(c => (c.id === set[0].id ? { ...c, holo: true } : c)) };
    const matchCards = holoRun.board.filter(c => set.some(t => t.id === c.id));
    holoRun = runReducer(holoRun, { type: 'MATCH', cards: matchCards, rewards: matchCards.map(baseCardReward) });
    const holoEntry = holoRun.log[holoRun.log.length - 1];
    expect(holoEntry.set?.holoMultiplier).toBe(1 + BASE_RULES.holoCardMult);
    expect(entrySummary(holoEntry)).toContain('Holo ×1.2');
    expect(holoEntry.set?.hit).toBe(Math.round((6 + BASE_RULES.holoCardBonus) * 1.2 * 5));
  });

  it('splits 3 matched cards from card bonuses and itemizes Greedy Chest, Magnet & Workshop bonuses', () => {
    let s = withWeapons(
      startFight({ save: { selectedFighter: 'Axolotl', upgrades: { heavy_hitter: 2 } }, features: ALL_FEATURES }),
      getArmoryWeapon('greedy-chest')!, getArmoryWeapon('magnet')!
    );
    const triple = findSet(s)!;
    const boosted = new Set([triple[0].id, triple[1].id]);
    s = { ...s, board: s.board.map(c => (boosted.has(c.id) ? { ...c, bonusPoints: 2 } : c.id === triple[2].id ? { ...c, magnet: true } : c)) };
    const matchCards = s.board.filter(c => triple.some(t => t.id === c.id));
    s = runReducer(s, { type: 'MATCH', cards: matchCards, rewards: matchCards.map(baseCardReward) });
    const entry = s.log[s.log.length - 1];

    expect(entry.kind).toBe('set');
    expect(entry.cards?.map(loggedCardPoints)).toEqual([4, 4, 2]);
    expect(entry.cards?.[0].tags).toContain('Power +2');
    expect(entry.cards?.[2].tags).toContain('Mark: Magnet');
    expect(entry.set).toMatchObject({ cardCount: 3, baseCards: 6, cardBonus: 4 });
    expect(entry.set?.cardBonusNote).toContain('2 Power cards (+4)');
    expect(setMathRows(entry.set!, { lines: entry.lines, cards: entry.cards, held: ['greedy-chest', 'magnet'] })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '3 matched cards (2 damage each)', value: '6' }),
        expect.objectContaining({ label: 'Bonus on those cards', value: '+4' }),
        expect.objectContaining({ label: 'Heavy Hitter', value: '+4' }),
        expect.objectContaining({ label: 'Marker', sourceRef: 'weapon:magnet' }),
      ])
    );
    expect(describeLines(entry.lines, ['greedy-chest', 'magnet'], { excludeSetMathRules: true }).some(l => l.label === 'Marker!')).toBe(false);
  });

  it('reconstructs itemized card bonus, Greedy Chest, and Magnet for compact saved logs', () => {
    const legacyCards: FightLogCard[] = [
      { shape: 'oval', color: 'red', number: 1, shading: 'solid', tags: ['+2 dmg'] },
      { shape: 'oval', color: 'green', number: 2, shading: 'solid', tags: ['+2 dmg'] },
      { shape: 'oval', color: 'purple', number: 3, shading: 'solid', tags: [] },
    ];
    const legacyMath: FightLogSetMath = {
      cards: 10, collateral: {}, flatBonus: 16, multiplier: 1.5, rainbow: false, extra: 0, hit: 39, diffTraits: 2, sinceLastMs: 5800, combo: 2,
    };
    const legacyLines: FightLogLine[] = [
      { type: 'rule', amount: 10, text: 'Greedy Chest!', source: 'Greedy Chest', sourceRef: 'weapon:greedy-chest' },
      { type: 'rule', amount: 6, text: 'Magnet!', source: 'Magnet', sourceRef: 'weapon:magnet' },
      { type: 'power_up', text: 'its floor rises by 2', source: 'Greedy Chest', sourceRef: 'weapon:greedy-chest' },
    ];
    expect(setMathRows(legacyMath, { lines: legacyLines, cards: legacyCards, held: ['greedy-chest', 'magnet'] })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '3 matched cards (2 damage each)', value: '6' }),
        expect.objectContaining({ label: 'Bonus on those cards', value: '+4' }),
        expect.objectContaining({ label: 'Greedy Chest', value: '+10', sourceRef: 'weapon:greedy-chest' }),
        expect.objectContaining({ label: 'Magnet', value: '+6', sourceRef: 'weapon:magnet' }),
        expect.objectContaining({ label: 'Base damage subtotal', value: '26', subtotal: true }),
        expect.objectContaining({ label: 'Multiplier', value: '×1.5' }),
        { label: 'Match hit', value: '39', total: true },
      ])
    );
    expect(describeLines(legacyLines, ['greedy-chest', 'magnet'], { excludeSetMathRules: true }).map(l => l.label)).toEqual([
      'Weapon scaled up: its floor rises by 2',
    ]);
  });

  it('records per-move boardSize, wasFrozen/frozenMs, timeLeft (0.1s), and activeEvos without breaking untimed fights', () => {
    let untimed = startFight({ level: testLevel({ rules: { boardSize: 12 } }) });
    expect(untimed.log[0].boardSize).toBe(12);
    expect(untimed.log[0].timeLeft).toBeUndefined();
    untimed = playSet(untimed);
    const untimedSet = untimed.log[untimed.log.length - 1];
    expect(untimedSet.boardSize).toBe(untimed.board.length);
    for (const v of [untimedSet.timeLeft, untimedSet.wasFrozen, untimedSet.frozenMs, untimedSet.activeEvos]) expect(v).toBeUndefined();

    const evoId = 'blast-powder:cluster-charge';
    let s = startFight({
      save: {
        selectedFighter: 'Axolotl', armory: ['blast-powder'], charms: ['blast-powder'],
        equippedEvolutions: { 'blast-powder': evoId }, unlockedWeaponEvolutions: [evoId],
      },
      level: testLevel({
        foes: [{ name: 'Wave 1', hp: 500_000 }, { name: 'Wave 2', hp: 500_000 }],
        rules: { timer: 90, boardSize: 12, shadingSurge: true },
      }),
      features: ALL_FEATURES,
    });
    expect(s.log[0]).toMatchObject({ kind: 'wave', boardSize: 12, timeLeft: 90 });
    expect(s.log[0].frozenMs).toBeUndefined();

    s = playSet(withWeapons(
      tick(s, 1250, 250),
      ...s.weapons,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'freeze', ms: 4000 }], callout: 'Chill!' }])
    ));
    const firstSet = s.log[s.log.length - 1];
    expect(firstSet).toMatchObject({ kind: 'set', boardSize: s.board.length, timeLeft: 88.8, frozenMs: 4000 });
    expect(firstSet.wasFrozen).toBeUndefined();
    expect(firstSet.activeEvos).toBeUndefined();

    s = tick({ ...s, weapons: s.weapons.filter(w => w.id !== 'test-relic') }, 1500, 500);
    expect(s.frozenMs).toBe(2500);
    for (let step = 0; step < 10 && !s.weaponEvolutions.some(e => e.phase === 'active'); step++) {
      s = runReducer(s, { type: 'DEV_ADVANCE_EVO', weaponId: 'blast-powder' });
    }
    expect(s.weaponEvolutions.some(e => e.phase === 'active')).toBe(true);
    s = playSet(s);
    expect(s.log[s.log.length - 1]).toMatchObject({ kind: 'set', wasFrozen: true, frozenMs: 2500, timeLeft: 88.8, activeEvos: [evoId] });

    s = tick(s, 3000, 500);
    expect(s.frozenMs).toBe(0);
    s = playSet(s);
    const unfrozenSet = s.log[s.log.length - 1];
    expect(unfrozenSet.wasFrozen).toBeUndefined();
    expect(unfrozenSet.frozenMs).toBeUndefined();

    s = tick(s, SURGE_RULES.calmMs, 500);
    const timeEntry = s.log.find(e => e.kind === 'time')!;
    expect(timeEntry).toBeDefined();
    expect(typeof timeEntry.timeLeft).toBe('number');
    expect(Math.round(timeEntry.timeLeft! * 10) / 10).toBe(timeEntry.timeLeft);

    const nextWave = runReducer({ ...s, status: 'intermission' }, { type: 'NEXT_WAVE' });
    expect(nextWave.log[nextWave.log.length - 1]).toMatchObject({
      kind: 'wave', wave: 1, boardSize: nextWave.board.length, timeLeft: Math.round(nextWave.timeLeft! * 10) / 10,
    });
  });
});
