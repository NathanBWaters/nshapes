/**
 * Round 1 Deep Engine, Rules, Persistence, Bot & Balance Tooling Audit Regression Tests.
 * Covers every real bug discovered and fixed across core combat, board invariants,
 * passives, evolutions, parry/surge/challenges, dealer/tutorial, persistence/replay,
 * bot piloting, and balance tooling.
 */
import type { AttributeName, Card } from '@/types';
import { createDeck } from '@/utils/gameUtils';
import { storage } from '@/utils/storage';
import { LEVELS, getLevel } from '@/adventure/data/levels';
import { ignitionFromLogEntry } from '@/adventure/fx/MultiplierIgnition';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { levelChallengesOf } from '@/adventure/data/levelChallenges';
import { createMaxedSave, createNewSave, applyLevelResult, levelStarsEarned } from '@/adventure/progress';
import { charmSlotsOf } from '@/adventure/loadout';
import {
  ADVENTURE_SAVE_KEY,
  hydrateAdventureSave,
  loadAdventureSave,
  mergeDiscoveredEvolutions,
} from '@/adventure/save';
import { loadLoadoutPresets } from '@/adventure/loadoutPresets';
import { sanitizeBattleRecord } from '@/adventure/history';
import { buildSummitShareUrl, formatAdventureShareCard } from '@/adventure/dailySeed';
import { createRun, runReducer } from '@/adventure/engine/run';
import { begin, finish, refill } from '@/adventure/engine/fight';
import { allSets, hasAnySet } from '@/adventure/engine/sets';
import { sculptRefillCards } from '@/adventure/engine/dealer';
import { syncGear } from '@/adventure/engine/gear';
import { cleanseHazardCard } from '@/adventure/engine/cardPredicates';
import { applyUnparriedStrike } from '@/adventure/engine/parry';
import { quenchShading } from '@/adventure/engine/surge';
import { challengeCount } from '@/adventure/engine/challenges';
import { endEvolution, suppressEvolution } from '@/adventure/engine/evolutions';
import {
  createOpeningTutorialState,
  ensureTutorialPatternOnBoard,
} from '@/adventure/engine/openingTutorial';
import { inflateAction, parseSocialReplayBundle } from '@/adventure/engine/replay';
import { applyEffect } from '@/adventure/rules/engine';
import { BOTS, chasingGoals, pickBotSet, simulateRun } from '@/adventure/engine/bot';
import { createRng } from '@/adventure/engine/rng';
import { effectiveLevelHp } from '@/adventure/balance/tuner';
import { movers } from '@/adventure/balance/report';
import { allUnorderedWeaponPairs } from '@/adventure/balance/marathon';
import type { LevelDef, ParrySpec } from '@/adventure/types';

const makeHooks = () => ({ autoSet: () => false, burnPending: () => 0 });

describe('Round 1 Engine Audit Regressions', () => {
  it('clears Giant Card shadow IDs from d.replacing on REPLACE and excludes hazards from Giant Card footprints', () => {
    const save = {
      ...createMaxedSave(),
      charms: ['giant-card'],
    };
    let s = createRun(getLevel('2-1'), save, { seed: 11 });
    const giantHost = s.board.find(c => c.isGiant);
    expect(giantHost).toBeDefined();
    const sets = allSets(s.board, s.attributes);
    const setWithGiant = sets.find(t => t.some(c => c.id === giantHost!.id));
    if (setWithGiant) {
      const matched = runReducer(s, { type: 'MATCH', cards: setWithGiant, resolveWeapons: true });
      const replaced = runReducer(matched, { type: 'REPLACE', ids: setWithGiant.map(c => c.id) });
      // Zero shadow IDs left stranded in d.replacing!
      expect(replaced.replacing).toEqual([]);
    }

    // Hazards (time bomb / snare / ember / cairn / thorn) must never be buried inside Giant Card shadows
    const d = begin(s, makeHooks());
    d.board = d.board.map((c, idx) => {
      const { isGiant: _g, giantFootprint: _gf, giantHostId: _gh, ...rest } = c;
      return idx < 4 ? { ...rest, hasBomb: true, bombTimer: 10 } : rest;
    });
    syncGear(d);
    const afterSync = finish(d, s);
    for (const c of afterSync.board) {
      if (c.hasBomb) {
        expect(c.giantHostId).toBeUndefined();
        expect(c.isGiant).toBeFalsy();
      }
    }
  });

  it('refill() prunes overwritten card IDs from d.replacing and returns post-Neat-Freak slots', () => {
    const save = {
      ...createMaxedSave(),
      charms: ['neat-freak', 'falling-tiles'],
    };
    const s = createRun(getLevel('2-1'), save, { seed: 19 });
    const d = begin(s, makeHooks());
    const overwrittenId = d.board[0].id;
    d.replacing = [overwrittenId];
    const refilledSlots = refill(d, [0, 1, 2], { skipFoeDrawEffects: true, quiet: true });
    expect(d.replacing).not.toContain(overwrittenId);
    expect(refilledSlots).toHaveLength(3);
    for (const idx of refilledSlots) {
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(d.board.length);
      expect(d.board[idx].id).not.toBe(overwrittenId);
    }
  });

  it('Twin Count Gang (chainSameNumberLock) never shatters its shackled pair or deadlocks the board', () => {
    const save = {
      ...createMaxedSave(),
      charms: ['chain-gang'],
      unlockedWeaponEvolutions: ['chain-gang:iron-brotherhood'],
      equippedEvolutions: { 'chain-gang': 'chain-gang:iron-brotherhood' },
    };
    const s = createRun(getLevel('2-1'), save, { seed: 33 });
    const activeEvos = s.weaponEvolutions.map(e => ({ ...e, phase: 'active' as const, msLeft: 999999 }));
    const sActive = { ...s, weaponEvolutions: activeEvos };
    const d = begin(sActive, makeHooks());
    // Force all shackles cleared then re-sync with chainSameNumberLock active
    d.board = d.board.map(c => {
      const { shackle: _s, ...rest } = c;
      return rest;
    });
    syncGear(d);
    expect(hasAnySet(d.board, d.attributes)).toBe(true);
    const chained = d.board.filter(c => Boolean(c.shackle));
    expect(chained).toHaveLength(2);
    // The shackled pair must belong to at least one valid Set on the board!
    const sets = allSets(d.board, d.attributes);
    expect(sets.some(set => set.some(c => c.id === chained[0].id) && set.some(c => c.id === chained[1].id))).toBe(true);
  });

  it('Chill Capybara storm_start emits accurate 9s duration text', () => {
    const save = {
      ...createMaxedSave(),
      selectedFighter: 'Chill Capybara' as const,
      charms: [],
    };
    let s = createRun(getLevel('2-1'), save, { seed: 7 });
    // Build a valid all-bolt (squiggle) Set on slots 0, 1, 2
    const boltSet: Card[] = [
      { ...s.board[0], shape: 'squiggle', color: 'red', number: 1, shading: 'solid' },
      { ...s.board[1], shape: 'squiggle', color: 'green', number: 2, shading: 'solid' },
      { ...s.board[2], shape: 'squiggle', color: 'purple', number: 3, shading: 'solid' },
    ];
    s = { ...s, board: [...boltSet, ...s.board.slice(3)] };
    const after = runReducer(s, { type: 'MATCH', cards: boltSet, resolveWeapons: true });
    const stormEv = after.events.find(e => e.type === 'storm_start');
    expect(stormEv).toBeDefined();
    expect(stormEv!.text).toBe('STORM T1! 9s');
  });

  it('applyUnparriedStrike(penalty="time") on untimed fight deals 1 heart instead of seconds as heart damage', () => {
    const untimedLvl = getLevel('1-2'); // move-limited, timeLeft === null
    const run = createRun(untimedLvl, createNewSave(), { seed: 5 });
    expect(run.timeLeft).toBeNull();
    const d = begin(run, makeHooks());
    d.hearts = 5;
    d.maxHearts = 5;
    const timeStrikeSpec: ParrySpec = {
      attackName: 'Chrono Drain',
      icon: 'lorc/hourglass',
      cooldownMs: 10000,
      windupMs: 8000,
      perfectWindowMs: 2000,
      counter: { kind: 'any' },
      penalty: 'time',
      penaltyAmount: 10, // 10 seconds — MUST NOT deal 10 hearts!
    };
    applyUnparriedStrike(d, timeStrikeSpec);
    expect(d.hearts).toBe(4);
  });

  it('quenchShading quenches non-striped cards when board shading is locked to striped', () => {
    const baseLvl = getLevel('1-2');
    const stripedLockLvl: LevelDef = {
      ...baseLvl,
      rules: {
        ...baseLvl.rules,
        attributes: ['shape', 'color', 'shading'],
        dimensions: { start: ['shape', 'color'], locks: { shading: 'striped' }, steps: [] },
      },
    };
    const run = createRun(stripedLockLvl, createNewSave(), { seed: 12 });
    const d = begin(run, makeHooks());
    d.attributes = ['shape', 'color', 'shading'];
    d.board = d.board.map((c, i) => ({ ...c, shading: i === 0 ? 'solid' : 'striped' }));
    expect(quenchShading(d)).toBe(true);
    expect(d.board.every(c => c.shading === 'striped')).toBe(true);
  });

  it('challengeCount("stickyBroken") does not double-count broken Pinatas', () => {
    const run = createRun(getLevel('2-1'), createNewSave(), { seed: 3 });
    const withTwoPinatas = {
      ...run,
      fightMetrics: { ...run.fightMetrics, stickyBroken: 2, pinatasBroken: 2 },
    };
    expect(challengeCount(withTwoPinatas, { kind: 'stickyBroken', n: 4 })).toBe(2);
  });

  it('rules/engine addFightMult oncePerFight blocks duplicate power_up and link emits actual added count', () => {
    const run = createRun(getLevel('2-1'), createNewSave(), { seed: 14 });
    const d = begin(run, makeHooks());
    const first = applyEffect(d, { do: 'addFightMult', key: 'test-once', mode: 'multiply', amount: 1.5, oncePerFight: true });
    const second = applyEffect(d, { do: 'addFightMult', key: 'test-once', mode: 'multiply', amount: 1.5, oncePerFight: true });
    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(d.events.filter(e => e.type === 'power_up')).toHaveLength(1);
  });

  it('suppressEvolution resets seenCycleValues & synergyBaseline, and endEvolution flushes bankedEchoes', () => {
    const save = {
      ...createMaxedSave(),
      charms: ['rainbow-charm', 'ice-block'],
      unlockedWeaponEvolutions: ['rainbow-charm:chroma-cascade', 'ice-block:glacier-clock'],
      equippedEvolutions: {
        'rainbow-charm': 'rainbow-charm:chroma-cascade',
        'ice-block': 'ice-block:glacier-clock',
      },
    };
    const run = createRun(getLevel('2-1'), save, { seed: 22 });
    let echoCalls = 0;
    const d = begin(run, {
      autoSet: () => {
        echoCalls += 1;
        return true;
      },
      burnPending: () => 0,
    });
    d.weaponEvolutions = d.weaponEvolutions.map(e =>
      e.weaponId === 'rainbow-charm'
        ? { ...e, progress: 2, seenCycleValues: ['red', 'green'] }
        : { ...e, phase: 'active' as const, msLeft: 5000, permanent: false }
    );
    expect(suppressEvolution(d, 'self', 'rainbow-charm')).toBe(true);
    const rainbowTracker = d.weaponEvolutions.find(e => e.weaponId === 'rainbow-charm')!;
    expect(rainbowTracker.progress).toBe(0);
    expect(rainbowTracker.seenCycleValues).toEqual([]);

    d.bankedEchoes = 2;
    expect(endEvolution(d, 'ice-block')).toBe(true);
    expect(d.bankedEchoes).toBe(0);
    expect(echoCalls).toBe(2);
  });

  it('sculptRefillCards never mutates locked inactive color/shape traits on 1D/2D boards', () => {
    const cards = createDeck(['number'], { shape: 'squiggle', color: 'green', shading: 'solid' }).slice(0, 3);
    const rng = createRng(9);
    const sculpted = sculptRefillCards(
      cards,
      { forceColor: 'red', forceShape: 'diamond', banishColors: ['green'], banishShapes: ['squiggle'], triColorHolo: true },
      { attributes: ['number'], rng: () => rng.next() }
    );
    expect(sculpted.every(c => c.color === 'green' && c.shape === 'squiggle' && c.holo === true)).toBe(true);
  });

  it('ensureTutorialPatternOnBoard("diff") never erases the sole remaining card of another color', () => {
    const tut = createOpeningTutorialState();
    const base = createDeck(['color']);
    const board: Card[] = [
      { ...base[1], id: 's0', color: 'green', shape: 'oval' }, // sole green in refilled slot 0
      { ...base[0], id: 's1', color: 'red', shape: 'oval' },
      { ...base[0], id: 's2', color: 'red', shape: 'oval' },
      { ...base[0], id: 's3', color: 'red', shape: 'oval' },
      { ...base[0], id: 's4', color: 'red', shape: 'oval' },
      { ...base[0], id: 's5', color: 'red', shape: 'oval' },
    ];
    const next = ensureTutorialPatternOnBoard(board, [0, 1, 2], ['color'], tut, createRng(1));
    const colorsPresent = new Set(next.map(c => c.color));
    expect(colorsPresent.size).toBe(3);
  });

  it('cleanseHazardCard strips ashSetsLeft & ashUntil from cleansed Ash Duds', () => {
    const base = createDeck(['shape', 'color', 'number'])[0];
    const ashDud: Card = { ...base, isDud: true, ashSetsLeft: 1, ashUntil: 9999 };
    const clean = cleanseHazardCard(ashDud);
    expect(clean.isDud).toBe(false);
    expect(clean.ashSetsLeft).toBeUndefined();
    expect(clean.ashUntil).toBeUndefined();
  });

  it('advanceToWave flushes pending d.replacing cards and DEV_RESET_DUMMY resets evoCounter, ruleState, growth, and doubleNext', () => {
    const multiWaveLvl = LEVELS.find(l => l.foes.length >= 2)!;
    const run = createRun(multiWaveLvl, createMaxedSave(), { seed: 42 });
    const pendingIntermission = {
      ...run,
      status: 'intermission' as const,
      foeHp: 0,
      replacing: [run.board[0].id, run.board[1].id, run.board[2].id],
    };
    const wave2 = runReducer(pendingIntermission, { type: 'NEXT_WAVE' });
    expect(wave2.wave).toBe(1);
    expect(wave2.replacing).toEqual([]);

    const dummy = createRun(getLevel('2-1'), { ...createMaxedSave(), charms: ['snowball', 'blast-powder'] }, { seed: 10 });
    const dirty = {
      ...dummy,
      evoCounter: 7,
      doubleNext: 2,
      nextSetMultiplier: 4,
      parriesLanded: 3,
      perfectParriesLanded: 1,
      ruleState: { someRule: { fightFirings: 5 } },
      simplified: { attribute: 'color' as AttributeName, value: 'red', remainingMs: 5000 },
    };
    const reset = runReducer(dirty, { type: 'DEV_RESET_DUMMY' });
    expect(reset.evoCounter).toBe(0);
    expect(reset.doubleNext).toBe(0);
    expect(reset.nextSetMultiplier).toBe(1);
    expect(reset.parriesLanded).toBe(0);
    expect(reset.perfectParriesLanded).toBe(0);
    expect(reset.ruleState).toEqual({});
    expect(reset.simplified).toBeNull();
  });

  it('attributes Blast Powder follow-ups as "Blast Powder" (never numeric count "2") across live ignition & fight log', () => {
    const save = {
      ...createMaxedSave(),
      charms: ['blast-powder'],
    };
    let s = createRun(getLevel('2-1'), save, { seed: 4242 });
    let sawBlast = false;
    for (let step = 0; step < 20 && s.status === 'playing' && !sawBlast; step++) {
      const sets = allSets(s.board, s.attributes);
      const set = sets.find(cand => cand.every(c => c.isWild || c.shape === 'oval')) ?? sets[0];
      if (!set) break;
      s = runReducer(s, { type: 'MATCH', cards: set, resolveWeapons: true });
      const entry = s.log[s.log.length - 1];
      const blastLines = entry.lines.filter(l => l.type === 'blast' && (l.amount ?? 0) > 0);
      if (blastLines.length > 0) {
        sawBlast = true;
        for (const bl of blastLines) {
          expect(bl.source).toBe('Blast Powder');
          expect(bl.sourceRef).toBe('weapon:blast-powder');
        }
        const liveFollowUps = s.lastSetIgnition?.followUps ?? [];
        const logFollowUps = ignitionFromLogEntry(entry, ['blast-powder'], s.foeName)?.followUps ?? [];
        expect(liveFollowUps.length).toBeGreaterThan(0);
        expect(logFollowUps.length).toBeGreaterThan(0);
        for (const fu of [...liveFollowUps, ...logFollowUps]) {
          expect(fu.label).not.toMatch(/^\d+$/);
          expect(fu.label).toBe('Blast Powder');
          expect(fu.sourceRef).toBe('weapon:blast-powder');
        }
      }
      s = runReducer(s, { type: 'REPLACE', ids: set.map(c => c.id) });
    }
    expect(sawBlast).toBe(true);
  });

  it('legacy 2-star/3-star save preserves stars on replay, corrupt charm_belt never wipes charms, and save/history/preset/replay sanitization holds', () => {
    // 1. Legacy 3★ on 2-1 must not drop to 2★ when replayed
    const legacy = hydrateAdventureSave({ version: 1, stars: { '2-1': 3 } })!;
    expect(levelStarsEarned(legacy, getLevel('2-1'))).toBe(3);
    const replayed = applyLevelResult(legacy, getLevel('2-1'), 1, 10, undefined, { cleared: true, completedChallengeIds: [] });
    expect(replayed.save.stars['2-1']).toBe(3);
    expect(levelStarsEarned(replayed.save, getLevel('2-1'))).toBe(3);

    // 2. Corrupt charm_belt must never produce NaN slots or wipe charms
    const badBeltSave = { ...createNewSave(), upgrades: { charm_belt: 'bad' as unknown as number } };
    expect(charmSlotsOf(badBeltSave)).toBe(3);
    const hydratedBadBelt = hydrateAdventureSave({
      version: 1,
      armory: ['blast-powder', 'magnet'],
      charms: ['blast-powder', 'magnet'],
      upgrades: { charm_belt: 'bad' },
    })!;
    expect(hydratedBadBelt.charms).toEqual(['blast-powder', 'magnet']);

    // 3. Unknown fighter keys stripped from bountyStats.fighterWins
    const withFakeFighter = hydrateAdventureSave({
      version: 1,
      bountyStats: { fighterWins: { 'Orange Tabby': 2, FakeGhostFighter: 5 } },
    })!;
    expect(withFakeFighter.bountyStats?.fighterWins).toEqual({ 'Orange Tabby': 2 });

    // 4. mergeDiscoveredEvolutions is non-destructive on corrupt version: 0
    const prevRaw = storage.getString(ADVENTURE_SAVE_KEY);
    try {
      storage.set(ADVENTURE_SAVE_KEY, JSON.stringify({ version: 0, coins: 999 }));
      expect(mergeDiscoveredEvolutions(['blast-powder:cluster-charge'])).toBeNull();
      expect(JSON.parse(storage.getString(ADVENTURE_SAVE_KEY)!).coins).toBe(999);
    } finally {
      if (prevRaw !== undefined) storage.set(ADVENTURE_SAVE_KEY, prevRaw);
      else storage.remove(ADVENTURE_SAVE_KEY);
    }

    // 5. sanitizeBattleRecord preserves >3★ challenge stars and migrates unknown fighter names
    const rec = sanitizeBattleRecord({
      at: Date.now(),
      levelId: '2-1',
      levelName: 'Sunlit Glade',
      fighter: 'UnknownGhostFighter',
      outcome: 'won',
      stars: 7,
      damage: 500,
      dpm: 500,
      durationMs: 60000,
      weapons: ['blast-powder'],
    });
    expect(rec?.stars).toBe(7);
    expect(rec?.fighter).toBe('Orange Tabby');

    // 6. formatAdventureShareCard & buildSummitShareUrl handle >3★ and invalid dailyDate
    expect(
      formatAdventureShareCard({ levelId: '2-1', levelName: 'Glade', stars: 6, biggestHit: 100, dpm: 200, seed: 7 })
    ).toContain('6★');
    expect(buildSummitShareUrl({ seed: 7, dailyDate: 'not-a-date', fighter: 'Corgi' })).toContain('fighter=Corgi');

    // 7. parseSocialReplayBundle sanitizes corrupt save snapshots & inflateAction skips OOB $c slots
    const parsed = parseSocialReplayBundle({
      scope: 'adventure:2-1',
      replayBundle: {
        recordingJson: JSON.stringify({ format: 1, seed: 1, actions: [] }),
        saveSnapshotJson: JSON.stringify({
          selectedFighter: 'InvalidFighterName',
          armory: 'not-an-array',
          charms: ['blast-powder', 'nonexistent-weapon'],
          upgrades: 'corrupt',
        }),
      },
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.save.selectedFighter).toBe('Orange Tabby');
    expect(parsed!.save.charms).toEqual(['blast-powder']);
    const sampleRun = createRun(getLevel('2-1'), createNewSave(), { seed: 1 });
    const inflatedOob = inflateAction({ type: 'MATCH', cards: [{ $c: 'b0' }, { $c: 'b999' }] }, sampleRun) as { cards: Card[] };
    expect(inflatedOob.cards).toHaveLength(1);

    // 8. loadLoadoutPresets drops invalid weapons & mismatched evolutions
    const prevPresets = storage.getString('adventure_v2_loadout_presets');
    try {
      storage.set(
        'adventure_v2_loadout_presets',
        JSON.stringify([
          {
            slot: 0,
            name: 'Dirty',
            fighter: 'Badger',
            charms: ['blast-powder', 'totally-fake-weapon'],
            equippedEvolutions: {
              'blast-powder': 'ice-block:glacier-clock',
              'fake-weapon': 'blast-powder:cluster-charge',
            },
            savedAt: 1,
          },
          null,
          null,
        ])
      );
      const presets = loadLoadoutPresets();
      expect(presets[0]?.charms).toEqual(['blast-powder']);
      expect(presets[0]?.equippedEvolutions).toBeUndefined();
    } finally {
      if (prevPresets !== undefined) storage.set('adventure_v2_loadout_presets', prevPresets);
      else storage.remove('adventure_v2_loadout_presets');
    }

    void loadAdventureSave;
  });

  it('bot respects noMistakes goals, charges Parry Refraction on Rainbow Charm, and balance helpers stay finite', () => {
    // 1. noMistakes challenge is returned by chasingGoals
    const lvlNoMistakes = getLevel('1-2');
    const customNoMistakes: LevelDef = {
      ...lvlNoMistakes,
      challenges: [{ id: 'test-nm', title: 'Clean', description: 'Zero mistakes', mode: 'always_on', stars: 1, condition: { kind: 'noMistakes' } }],
    };
    const rNm = createRun(customNoMistakes, createNewSave(), { seed: 1 });
    expect(chasingGoals(rNm)).toContain('noMistakes');
    expect(chasingGoals({ ...rNm, mistakes: 1 })).not.toContain('noMistakes');

    // 2. Bot chooses same-color set to charge Parry Refraction even when Rainbow Charm is equipped
    const savePr = {
      ...createMaxedSave(),
      charms: ['rainbow-charm'],
      unlockedWeaponEvolutions: ['rainbow-charm:chroma-cascade'],
      equippedEvolutions: { 'rainbow-charm': 'rainbow-charm:chroma-cascade' },
    };
    const runPr = createRun(getLevel('2-1'), savePr, { seed: 5 });
    const sameRedSet: Card[] = [
      { ...runPr.board[0], id: 'sr0', color: 'red', shape: 'oval', number: 1, shading: 'solid' },
      { ...runPr.board[1], id: 'sr1', color: 'red', shape: 'diamond', number: 2, shading: 'solid' },
      { ...runPr.board[2], id: 'sr2', color: 'red', shape: 'squiggle', number: 3, shading: 'solid' },
    ];
    const rainbowSet: Card[] = [
      { ...runPr.board[3], id: 'rb0', color: 'red', shape: 'oval', number: 1, shading: 'solid' },
      { ...runPr.board[4], id: 'rb1', color: 'green', shape: 'diamond', number: 2, shading: 'solid' },
      { ...runPr.board[5], id: 'rb2', color: 'purple', shape: 'squiggle', number: 3, shading: 'solid' },
    ];
    const picked = pickBotSet(
      { ...runPr, board: [...sameRedSet, ...rainbowSet, ...runPr.board.slice(6)] },
      [rainbowSet, sameRedSet],
      BOTS.expert,
      1
    );
    expect(picked?.every(c => c.color === 'red')).toBe(true);

    // 3. Balance helpers: allUnorderedWeaponPairs covers all 69 weapons, movers handles before=0 cleanly, effectiveLevelHp sums per wave
    expect(allUnorderedWeaponPairs()).toHaveLength((ALL_ARMORY_WEAPON_IDS.length * (ALL_ARMORY_WEAPON_IDS.length - 1)) / 2);
    const mv = movers({ a: 2, b: 1 }, { a: 0, b: 0 });
    expect(mv.every(x => Number.isFinite(x.now))).toBe(true);
    expect(effectiveLevelHp(getLevel('1-10'))).toBeGreaterThan(0);

    // 4. Verify levelChallengesOf sanity & Sleepy Sloth smoke simulation finishes cleanly
    expect(levelChallengesOf(getLevel('2-1')).length).toBeGreaterThan(0);
    const slothSim = simulateRun(getLevel('2-5'), { ...createMaxedSave(), selectedFighter: 'Sleepy Sloth', charms: ['war-drum', 'snowball'] }, BOTS.average, 42);
    expect(['won', 'lost']).toContain(slothSim.state.status);
  });
});
