import { getLevel, LEVELS, MAIN_LEVELS, trialFighterOwner } from '@/adventure/data/levels';
import { createNewSave, applyLevelResult, getLockReason, isLevelUnlocked, totalStars } from '@/adventure/progress';
import { getFeaturesForLevel, startingLoadout } from '@/adventure/loadout';
import { createRun, runReducer, computeStars } from '@/adventure/engine/run';
import { hasAnySet, isRainbow } from '@/adventure/engine/sets';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { ADVENTURE_TUNING } from '@/adventure/data/weaponTuning';
import { TUNING_MULTIPLIERS } from '@/adventure/data/weaponStats';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { SKILL_NODES } from '@/adventure/data/skillTrees';
import type { AdventureWeapon, RunState } from '@/adventure/types';
import { eventsOf, findSet, miss, playSet, startFight, testLevel, tick } from './testUtils/adventureFight';

describe('features accumulate along the map', () => {
  it('1-1 has no hearts, 1-2 introduces them, later levels keep them', () => {
    expect(getFeaturesForLevel(getLevel('1-1'), createNewSave()).has('hearts')).toBe(false);
    expect(getFeaturesForLevel(getLevel('1-2'), createNewSave()).has('hearts')).toBe(true);
    expect(getFeaturesForLevel(MAIN_LEVELS[MAIN_LEVELS.length - 1], createNewSave()).has('hearts')).toBe(true);
  });

  it('first level: infinite hearts, no gear, no passives, no hints', () => {
    const run = createRun(getLevel('1-1'), createNewSave(), { seed: 1 });
    expect(run.hearts).toBeNull();
    expect(run.weapons).toHaveLength(0);
    expect(run.passives).toHaveLength(0);
    expect(run.stats.hints).toBe(0);
    expect(hasAnySet(run.board, run.attributes)).toBe(true);
  });
});

describe('run reducer', () => {
  it('a Set deals its elevated base points (6 × 100 on 3D) and counts as a match', () => {
    let s = startFight({ level: testLevel({ foes: [{ name: 'Dummy', hp: 1800 }] }), features: ['hearts'] });
    s = playSet(s);
    expect(s.foeHp).toBe(1200);
    expect(s.matches).toBe(1);
    while (s.status === 'playing') s = playSet(s);
    expect(s.status).toBe('won');
    expect(s.endReason).toBe('defeated');
  });

  it.each([[0, 3], [1, 2], [2, 1], [5, 1]])('accuracy levels: %i mistakes → %i stars', (mistakes, stars) => {
    const level = testLevel({ foes: [{ name: 'Dummy', hp: 1800 }], starRule: { kind: 'accuracy', threeStarMax: 0, twoStarMax: 1 } });
    let s = startFight({ level, features: [] });
    for (let i = 0; i < mistakes; i++) s = miss(s);
    expect(s.status).toBe('playing');
    while (s.status === 'playing') s = playSet(s);
    expect(computeStars(s)).toBe(stars);
  });

  it('move-limited levels count down moves and end survived', () => {
    let s = startFight({ level: testLevel({ rules: { moves: 2 } }), features: ['hearts'] });
    s = playSet(s);
    expect(s.movesLeft).toBe(1);
    s = playSet(s);
    expect(s.status).toBe('won');
    expect(computeStars(s)).toBe(1);
  });

  it('mistakes cost hearts and can lose the level', () => {
    let s = startFight({ level: testLevel({ rules: { hearts: 3 } }), features: ['hearts'] });
    for (let i = 0; i < 3; i++) s = miss(s);
    expect(s.hearts).toBe(0);
    expect(s.status).toBe('lost');
    expect(computeStars(s)).toBe(0);
  });

  it('timed levels give 1 star for surviving the clock', () => {
    let s = startFight({ level: testLevel({ rules: { timer: 20 } }), features: ['hearts'] });
    s = tick(s, 21000, 1000);
    expect(s.status).toBe('won');
    expect(s.endReason).toBe('survived');
  });

  it('waves advance through an intermission', () => {
    const level = testLevel({ foes: [{ name: 'A', hp: 1200 }, { name: 'B', hp: 1800 }] });
    let s = startFight({ level, features: ['hearts'] });
    while (s.status === 'playing') s = playSet(s);
    expect(s.status).toBe('intermission');
    s = runReducer(s, { type: 'NEXT_WAVE' });
    expect(s.wave).toBe(1);
    expect(s.foeHp).toBe(1800);
    expect(s.setsThisWave).toBe(0);
  });

  it('the board keeps the same reference across quiet ticks', () => {
    const s = startFight({ level: testLevel({ rules: { timer: 60 } }), features: ['hearts'] });
    const t = runReducer(s, { type: 'TICK', ms: 250 });
    expect(t.board).toBe(s.board);
  });

  it('is deterministic for a given seed', () => {
    const play = () => {
      let s = startFight({ seed: 123, save: { selectedFighter: 'Corgi' } });
      for (let i = 0; i < 8; i++) s = playSet(tick(s, 1500));
      return s;
    };
    const a = play();
    const b = play();
    expect(a.board.map(c => `${c.shape}${c.color}${c.number}`)).toEqual(b.board.map(c => `${c.shape}${c.color}${c.number}`));
    expect(a.totalDamage).toBe(b.totalDamage);
    expect(a.rng).toBe(b.rng);
  });

  it('cards waiting to be replaced are left alone until REPLACE', () => {
    let s = startFight();
    const set = findSet(s)!;
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(c => ({ cardId: c.id, points: 2 })) });
    expect(s.replacing).toEqual(set.map(c => c.id));
    s = runReducer(s, { type: 'REPLACE', ids: set.map(c => c.id) });
    expect(s.replacing).toEqual([]);
    expect(s.board.some(c => set.some(x => x.id === c.id))).toBe(false);
  });

  it('tracks the biggest hit and total damage', () => {
    let s = startFight({ features: ['hearts'] });
    s = playSet(s);
    expect(s.biggestHit).toBe(600);
    expect(s.totalDamage).toBe(600);
  });
});

describe('loadout', () => {
  const armory = ['blast-powder', 'mending-charm', 'flint-spark', 'war-drum', 'pinata'];

  it('fighters bring no gear: charms are the whole weapon loadout, capped at 3 base -> 4 (W1) -> 5 (W2) -> 6 (+Belt)', () => {
    const level = testLevel();
    const bare = startingLoadout(level, { ...createNewSave(), armory });
    expect(bare.weapons).toHaveLength(0);
    const save = { ...createNewSave(), armory, charms: [...armory, 'not-owned'] };
    expect(startingLoadout(level, save).weapons.map(w => w.id)).toEqual(armory.slice(0, 3));
    const afterW1 = { ...save, stars: { '1-10': 1 } };
    expect(startingLoadout(level, afterW1).weapons.map(w => w.id)).toEqual(armory.slice(0, 4));
    const afterW2 = { ...save, stars: { '1-10': 1, '2-10': 1 } };
    expect(startingLoadout(level, afterW2).weapons.map(w => w.id)).toEqual(armory);
    expect(startingLoadout(level, { ...afterW2, upgrades: { charm_belt: 1 } }).charmSlots).toBe(6);
    expect(startingLoadout(level, { ...afterW2, upgrades: { charm_belt: 9 } }).charmSlots).toBe(6);
  });

  it('duplicate and unowned charms are dropped', () => {
    const save = { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder', 'blast-powder', 'pinata'] };
    expect(startingLoadout(testLevel(), save).weapons.map(w => w.id)).toEqual(['blast-powder']);
  });

  it('bare levels stay bare even with charms and nodes equipped', () => {
    const save = {
      ...createNewSave(),
      armory: ['blast-powder'],
      charms: ['blast-powder'],
    };
    const l = startingLoadout(testLevel({ rules: { noGear: true } }), save);
    expect(l.weapons).toHaveLength(0);
    expect(l.passives).toHaveLength(0);
  });

  it('passives come from the fighter', () => {
    expect(startFight({ save: { selectedFighter: 'Sly Fox' } }).passives).toEqual(['combo', 'hot_streak']);
    expect(startFight({ save: { selectedFighter: 'Axolotl' } }).passives).toEqual(['big_scoop', 'tidal_counter']);
  });

  it('owned skill nodes of the fighter are live; other fighters’ nodes are ignored', () => {
    const tabby = SKILL_NODES.filter(n => n.fighter === 'Orange Tabby').slice(0, 2).map(n => n.id);
    const fox = SKILL_NODES.find(n => n.fighter === 'Sly Fox')!.id;
    const s = startFight({ save: { skillNodes: { 'Orange Tabby': [...tabby, fox] } } });
    expect(s.skillNodes).toEqual(tabby);
  });

  it('levels add flat gains to a rule weapon and tuning multiplies them (War Drum)', () => {
    const drum = (level: number, tuning: Record<string, number> = {}) => {
      const w = getArmoryWeapon('war-drum', { 'war-drum': { level, tuning } }) as AdventureWeapon;
      const r = w.rules![0];
      const empower = r.effects[0];
      const hit = r.effects[1];
      return [
        r.trigger.on === 'setsWithin' ? r.trigger.withinMs : NaN,
        empower.do === 'empowerBoard' ? empower.amount : NaN,
        hit?.do === 'damage' ? hit.amount : NaN,
      ];
    };
    // Elevated base damage tuning: window 14-16s, board power 2-4, drumbeat slam 10-22
    expect([1, 2, 3, 4, 5].map(l => drum(l))).toEqual([
      [14000, 2, 10],
      [14500, 2.5, 13],
      [15000, 3, 16],
      [15500, 3.5, 19],
      [16000, 4, 22],
    ]);
    // ×1.5 on tunable slam at level 5 (22 * 1.5 = 33)
    expect(drum(5, { slam: 4 })).toEqual([16000, 4, 33]);
    expect(getArmoryWeapon('war-drum', { 'war-drum': { level: 3, tuning: {} } })!.shortDescription)
      .toBe('3 matches in 15s: +16 damage & +3 Card Power');
  });

  it('every adventure weapon has numbers that grow with level and wording built from them', () => {
    for (const w of ADVENTURE_WEAPONS) {
      expect(Object.keys(w.stats ?? {}).length).toBeGreaterThan(0);
      for (const d of Object.values(w.stats!)) expect(d.perLevel).toBeGreaterThan(0);
      expect(w.description.length).toBeGreaterThan(10);
      expect(w.rules ?? w.modifiers).toBeDefined();
    }
  });

  it('a stat weapon levels every number flatly (with clean 5% odds); tuning multiplies one (Blast Powder)', () => {
    const blast = (level: number, tuning: Record<string, number> = {}) =>
      getArmoryWeapon('blast-powder', { 'blast-powder': { level, tuning } })!.effects;
    const bpTuning = ADVENTURE_TUNING['blast-powder'];
    const expectedChances = [...bpTuning.byLevel!.explosionChance!];
    const baseDmg = bpTuning.effects!.explosionDamage!;
    const dmgPerLevel = bpTuning.perLevel!.explosionDamage!;
    const expectedDamages = [0, 1, 2, 3, 4].map(i => Math.round((baseDmg + dmgPerLevel * i) * 100) / 100);
    for (const pct of expectedChances) expect(pct % 5).toBe(0);
    expect([1, 2, 3, 4, 5].map(l => blast(l).explosionChance)).toEqual(expectedChances);
    expect([1, 2, 3, 4, 5].map(l => blast(l).explosionDamage)).toEqual(expectedDamages);
    expect(blast(5, { explosionChance: 4 }).explosionChance).toBe(
      Math.round(expectedChances[4] * TUNING_MULTIPLIERS[4] * 10) / 10
    );
    expect(blast(5, { explosionChance: 4 }).explosionDamage).toBe(expectedDamages[4]);
    const tunedLv3 = Math.round(expectedChances[2] * TUNING_MULTIPLIERS[2] * 10) / 10;
    expect(getArmoryWeapon('blast-powder', { 'blast-powder': { level: 3, tuning: { explosionChance: 2 } } })!.shortDescription)
      .toContain(`${tunedLv3}%`);
  });
});

describe('fighter passives', () => {
  const fight = (fighter: RunState['fighter'], over: Parameters<typeof startFight>[0] = {}) =>
    startFight({ ...over, save: { selectedFighter: fighter, ...over.save } });

  it('Orange Tabby — Nine Lives grants a Wave-1 Pounce Shield and survives one knockout', () => {
    let s = fight('Orange Tabby', { level: testLevel({ rules: { hearts: 3 } }) });
    expect(s.waveShields).toBe(1);
    s = miss(s);
    expect(s.hearts).toBe(3);
    expect(s.waveShields).toBe(0);
    for (let i = 0; i < 3; i++) s = miss(s);
    expect(s.status).toBe('playing');
    expect(s.hearts).toBe(1);
    expect(s.passive.nineLivesLeft).toBe(0);
    s = miss(s);
    expect(s.status).toBe('lost');
  });

  it('Orange Tabby — Scrappy adds +4 base claw damage plus +3 per missing heart', () => {
    let s = fight('Orange Tabby', { features: ['hearts', 'gear'] });
    const fullBefore = s.foeHp;
    s = playSet(s);
    // At full hearts: (6 card base + 4 Scrappy base) × 100 (3D) = 1000
    expect(fullBefore - s.foeHp).toBe(1000);
    // Consume Wave-1 Pounce Shield, then lose 2 real hearts
    s = miss(miss(miss(s)));
    expect(s.hearts).toBe(s.maxHearts! - 2);
    const before = s.foeHp;
    s = playSet(s);
    // Scrappy: (6 base + 4 base claw + 2 * 3 missing hearts) × 100 (3D) = 1600
    expect(before - s.foeHp).toBe((6 + 4 + 6) * 100);
  });

  it('Sly Fox — quick Sets chain a combo (+3/step), a mistake breaks it, max combo (3 steps) arms Hot Streak (+10 & ×1.35)', () => {
    let s = fight('Sly Fox', { features: ['hearts', 'gear'] });
    const hit = (st: RunState) => {
      const before = st.foeHp;
      const next = playSet(tick(st, 1000));
      return { next, dmg: before - next.foeHp };
    };
    let r = hit(s);
    expect(r.next.combo).toBe(1);
    expect(r.dmg).toBe(600);
    r = hit(r.next);
    expect(r.next.combo).toBe(2);
    expect(r.dmg).toBe(900);
    r = hit(hit(r.next).next); // combo 4 = 3 steps = max
    expect(r.next.combo).toBe(4);
    expect(r.next.passive.hotStreak).toBe(true);
    r = hit(r.next);
    // (6 base + 9 combo + 10 hotStreak flat) × 1.35 × 100 (3D) = 3375
    expect(r.dmg).toBe(Math.round((6 + 9 + 10) * 1.35 * 100));
    s = miss(r.next);
    expect(s.combo).toBe(0);
    expect(s.passive.hotStreak).toBe(false);
    expect(s.maxCombo).toBe(5);
  });

  it('every fighter has a combo counter (it just deals no damage)', () => {
    let s = fight('Orange Tabby', { features: ['gear'] });
    s = playSet(tick(s, 500));
    s = playSet(tick(s, 500));
    expect(s.combo).toBe(2);
    s = tick(s, 7000);
    expect(s.combo).toBe(0);
  });

  it('Panda — Grudge stores heart losses & Shield-blocked hits (+6 each) for the next Set; Thick Hide grants a Wave Shield', () => {
    let s = fight('Panda', { features: ['hearts', 'gear'] });
    const hearts = s.hearts!;
    expect(s.waveShields).toBe(1);
    s = miss(s);
    expect(s.hearts).toBe(hearts);
    expect(s.waveShields).toBe(0);
    expect(eventsOf(s, 'shield_blocked')).toHaveLength(1);
    s = miss(s);
    expect(s.hearts).toBe(hearts - 1);
    expect(s.passive.grudge).toBe(2);
    const before = s.foeHp;
    s = playSet(s);
    expect(before - s.foeHp).toBe((6 + 12) * 100);
    expect(s.passive.grudge).toBe(0);
  });

  it('Emperor Penguin — Patience rewards slow Sets (+5); Deep Freeze stops the clock on Rainbows', () => {
    let s = fight('Emperor Penguin', { level: testLevel({ rules: { timer: 120 } }), features: ['hearts', 'gear'] });
    s = tick(s, 2000 * s.attributes.length, 500);
    let before = s.foeHp;
    s = playSet(s);
    expect(before - s.foeHp).toBe((6 + 5) * 100);
    before = s.foeHp;
    s = playSet(tick(s, 1000));
    expect(before - s.foeHp).toBe(600);

    let r = fight('Emperor Penguin', { level: testLevel({ rules: { timer: 120 } }), features: ['hearts', 'gear', 'rainbow'], seed: 3 });
    for (let i = 0; i < 40 && !findSet(r, set => isRainbow(set, r.attributes)); i++) r = playSet(r);
    const rainbow = findSet(r, set => isRainbow(set, r.attributes))!;
    r = playSet(r, rainbow);
    expect(r.frozenMs).toBe(1500);
    const t = r.timeLeft;
    r = tick(r, 1500, 500);
    expect(r.timeLeft).toBe(t);
    r = tick(r, 1000, 500);
    expect(r.timeLeft).toBeLessThan(t!);
  });

  it.each([6, 11, 21, 34])('Corgi — every 5th Set re-deals a clean board (seed %i)', seed => {
    let s = fight('Corgi', { seed });
    for (let i = 0; i < 4; i++) s = playSet(s);
    expect(s.passive.zoomiesIn).toBe(1);
    const set = findSet(s)!;
    const others = s.board.filter(c => !set.some(x => x.id === c.id) && (c.health ?? 1) <= 1).map(c => c.id);
    s = playSet(s, set);
    expect(eventsOf(s, 'redeal')).toHaveLength(1);
    expect(s.board.some(c => others.includes(c.id))).toBe(false);
    expect(s.board.some(c => c.isDud || c.isFaceDown)).toBe(false);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
    expect(s.passive.zoomiesIn).toBe(5);
  });

  it('Corgi — Fetch brings a new power card when one is matched', () => {
    let s = fight('Corgi', { features: ['gear', 'power'] });
    for (let i = 0; i < 30 && !findSet(s, set => set.some(c => (c.bonusPoints ?? 0) > 0)); i++) s = playSet(s);
    const set = findSet(s, x => x.some(c => (c.bonusPoints ?? 0) > 0))!;
    const ids = new Set(set.map(c => c.id));
    const powerOthers = (st: RunState) => st.board.filter(c => (c.bonusPoints ?? 0) > 0 && !ids.has(c.id)).length;
    const before = powerOthers(s);
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(c => ({ cardId: c.id, points: 2 + (c.bonusPoints ?? 0) })) });
    expect(eventsOf(s, 'fetch').length).toBeGreaterThan(0);
    expect(powerOthers(s)).toBe(before + 1);
  });

  it('Axolotl — every 6th Set scoops a free Set (no move spent, not counted toward the next scoop)', () => {
    let s = fight('Axolotl', { level: testLevel({ rules: { moves: 30 } }) });
    for (let i = 0; i < 5; i++) s = playSet(s);
    expect(s.matches).toBe(5);
    s = playSet(s);
    expect(s.matches).toBe(7);
    expect(s.movesLeft).toBe(24);
    expect(eventsOf(s, 'scoop')).toHaveLength(1);
    expect(s.passive.scoopIn).toBe(6);
    expect(hasAnySet(s.board, s.attributes)).toBe(true);
  });

  it('Axolotl — Tidal Counter widens Perfect Parry, adds splash damage, and surges Big Scoop into Stagger', () => {
    const parryLevel = testLevel({
      foes: [{
        name: 'Tidal Dummy',
        hp: 200_000,
        parry: {
          attackName: 'Wave Test',
          icon: 'lorc/sword-clash',
          counter: { kind: 'any' },
          cooldownMs: 5000,
          windupMs: 12000,
          perfectWindowMs: 3000,
          penalty: 'heart',
        },
      }],
    });
    let s = fight('Axolotl', { level: parryLevel });
    // Advance past calm into windup -> effectivePerfectWindowMs is widened +35% (3000 -> 4050ms)
    s = tick(s, 5000, 500);
    expect(s.parry?.phase).toBe('windup');
    expect(s.parry?.effectivePerfectWindowMs).toBe(4050);

    // Play 3 manual Sets while windup is NOT yet triggered? Wait: we're in windup now!
    // Force scoopIn = 3 so a single Parry advances 1 (Set) + 2 (Tidal Counter) = 3 -> instant Big Scoop into Stagger!
    s = { ...s, passive: { ...s.passive, scoopIn: 3 } };
    const matchesBefore = s.matches;
    s = playSet(s);
    expect(s.parry?.phase).toBe('staggered');
    expect(s.passive.tidalCounters).toBe(1);
    expect(eventsOf(s, 'tidal_counter').length).toBeGreaterThanOrEqual(1);
    expect(eventsOf(s, 'scoop')).toHaveLength(1);
    // 1 manual Parry Set + 1 immediate Big Scoop Set = +2 matches!
    expect(s.matches).toBe(matchesBefore + 2);
    expect(s.log.some(e => e.set?.flatItems?.some(i => i.label === 'Tidal Counter' && i.amount === 8))).toBe(true);

    // Wide Crest (+25% Perfect Parry window, +4 Tidal Counter damage) widens 3000ms -> 4800ms (+60%)
    const crest = SKILL_NODES.find(n => n.id === 'axolotl-1-1')!;
    const hold = SKILL_NODES.find(n => n.id === 'axolotl-1-7')!;
    let t = fight('Axolotl', { level: parryLevel, save: { skillNodes: { Axolotl: [crest.id, hold.id] } } });
    t = tick(t, 5000, 500);
    expect(t.parry?.effectivePerfectWindowMs).toBe(4800);
    // Riptide Hold extends Stagger by +1500ms when Big Scoop triggers during Stagger
    t = { ...t, passive: { ...t.passive, scoopIn: 3 } };
    t = playSet(t);
    expect(t.parry?.phase).toBe('staggered');
    expect(t.parry!.msLeft).toBeGreaterThan(2500);
  });
});

describe('progression', () => {
  it('every star on every level pays coins, rising with the stars', () => {
    for (const l of LEVELS) {
      const { star1, star2, star3 } = l.rewards;
      expect(star1.coins).toBeGreaterThan(0);
      expect(star2.coins).toBeGreaterThanOrEqual(star1.coins);
      expect(star3.coins).toBeGreaterThanOrEqual(star2.coins);
    }
  });

  it('elite branches open at ★★ on their parent and never block the main path', () => {
    const elite = LEVELS.find(l => l.branchOf && !trialFighterOwner(l))!;
    const parent = getLevel(elite.branchOf!);
    let save = createNewSave();
    for (const l of MAIN_LEVELS.slice(0, MAIN_LEVELS.indexOf(parent) + 1)) save = applyLevelResult(save, l, 1, 0).save;
    expect(getLockReason(save, elite)).toEqual({ kind: 'branch', parentId: parent.id, need: 2 });
    save = applyLevelResult(save, parent, 2, 0).save;
    expect(isLevelUnlocked(save, elite)).toBe(true);

    // Fighter Trials (like 1-5F Fox Den) also require owning their fighter
    const trial = getLevel('1-5F');
    const trialParent = getLevel(trial.branchOf!);
    let trialSave = createNewSave();
    for (const l of MAIN_LEVELS.slice(0, MAIN_LEVELS.indexOf(trialParent) + 1)) {
      trialSave = applyLevelResult(trialSave, l, 2, 0).save;
    }
    expect(isLevelUnlocked(trialSave, trial)).toBe(false);
    trialSave = { ...trialSave, unlockedFighters: [...trialSave.unlockedFighters, trialFighterOwner(trial)!] };
    expect(isLevelUnlocked(trialSave, trial)).toBe(true);
  });

  it('levels unlock in order', () => {
    let save = createNewSave();
    expect(isLevelUnlocked(save, MAIN_LEVELS[1])).toBe(false);
    save = applyLevelResult(save, MAIN_LEVELS[0], 1, 0).save;
    expect(isLevelUnlocked(save, MAIN_LEVELS[1])).toBe(true);
    expect(totalStars(save)).toBe(1);
  });
});
