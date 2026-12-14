/**
 * Unit & stress tests for Wave 1 Lane C (`[TP-15]`, `[TP-16]`, `[TP-18]`, `[TP-03]`):
 * RNG injection, Fisher-Yates, zero-Set deadlock prevention, Counter-Parry fairness,
 * Checksummed Save Backups, version > 1 hydration, transactional evolution sync, and /dev/summit parity.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { AttributeName, Card } from '@/types';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { getWeaponBounties } from '@/adventure/data/bounties';
import { getLevel } from '@/adventure/data/levels';
import { PARRY_RULES } from '@/adventure/data/parry';
import { BOTS, simulateRun } from '@/adventure/engine/bot';
import { begin, ensureBoardHasSet, finish, refill, type FightHooks } from '@/adventure/engine/fight';
import { boardHasCounterSet } from '@/adventure/engine/parry';
import { createRng } from '@/adventure/engine/rng';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets, hasAnySet } from '@/adventure/engine/sets';
import { BOUNTY_EXCLUSIVE_CAPSTONE_LEVEL, weaponLevel } from '@/adventure/weaponLevels';
import { applyLoadoutPreset, loadLoadoutPresets, saveLoadoutPreset } from '@/adventure/loadoutPresets';
import {
  LEGACY_CHARM_BELT_EXTRA_COSTS, SLOT_4_UNLOCK_LEVEL, SLOT_5_UNLOCK_LEVEL, STARTER_EVOLUTION_ID,
  charmSlots, createMaxedSave, createNewSave, legacyCharmBeltRefund, migrateSave, reconcileUnlocks,
} from '@/adventure/progress';
import {
  ADVENTURE_BACKUP_KEY, ADVENTURE_IMPORT_BACKUP_KEY, ADVENTURE_SAVE_KEY,
  loadAdventureSave, mergeDiscoveredEvolutions, writeAdventureSave,
} from '@/adventure/save';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import {
  decodeFullSaveBackup, encodeFullSaveBackup, exportFullSaveBackup, importFullSaveBackup, SAVE_BACKUP_PREFIX,
} from '@/adventure/saveShare';
import type { LevelDef, ParryRequirement, ParrySpec } from '@/adventure/types';
import { createSpireRun } from '@/spire/engine/runState';
import {
  createInitialSpireMeta, loadSpireMeta, loadSpireRun, resetSpireStorage,
  syncSpireDiscoveriesToAdventure, writeSpireMeta, writeSpireRun,
} from '@/spire/save';
import { createEnemy } from '@/utils/enemyFactory';
import { shuffleWithRng } from '@/utils/enemyEffects';
import { DEFAULT_PLAYER_STATS, WEAPONS, rollBridgeEffects } from '@/utils/gameDefinitions';
import { resolveMatch } from '@/utils/matchResolution';
import { storage } from '@/utils/storage';
import { processWeaponEffects } from '@/utils/weaponEffects';
import { findSet, plainRewards, tick } from './testUtils/adventureFight';

const REPO_ROOT = path.resolve(__dirname, '..');
const SHAPES = ['oval', 'diamond', 'squiggle'] as const;
const COLORS = ['red', 'green', 'purple'] as const;
const mkCard = (
  id: string, shape: Card['shape'], color: Card['color'], number: Card['number'],
  shading: Card['shading'] = 'solid', background: Card['background'] = 'white', extra: Partial<Card> = {},
): Card => ({ id, shape, color, number, shading, background, selected: false, ...extra });
const NOOP_HOOKS: FightHooks = { autoSet: () => undefined, burnPending: () => 0 };

describe('[TP-15] deterministic RNG injection & source guardrails', () => {
  afterEach(() => { jest.restoreAllMocks(); });

  it('removes global Math.random monkey-patching and biased shuffles from owned files', () => {
    const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    const runSrc = read('src/adventure/engine/run.ts');
    expect(runSrc).not.toMatch(/withFoeDice|Math\.random\s*=/);
    expect(read('src/adventure/engine/bot.ts')).not.toMatch(/Math\.random\s*=/);
    for (const rel of ['src/utils/enemyEffects.ts', 'src/utils/enemies/tier2/goblinSaboteur.ts', 'src/components/GameBoard.tsx']) {
      expect(read(rel)).not.toMatch(/\.sort\(\(\)\s*=>\s*Math\.random\(\)\s*-\s*0\.5\)/);
    }
    expect(read('scripts/motion/capture.mjs')).not.toMatch(/new Error\(\)\.stack/);
  });

  it('runs createRun, runReducer (with resolveWeapons), foes, and simulateRun with ZERO Math.random calls', () => {
    const randomSpy = jest.spyOn(Math, 'random').mockImplementation(() => { throw new Error('Unexpected Math.random() leak during seeded simulation!'); });
    const save = createMaxedSave();
    for (const levelId of ['1-1', '2-6', '3-2', '3-8', '4-11']) {
      const [r1, r2] = [simulateRun(getLevel(levelId), save, BOTS.average, 2026), simulateRun(getLevel(levelId), save, BOTS.average, 2026)];
      expect([r1.state.totalDamage, r1.state.matches, r1.state.rng, r1.state.foeRng, r1.stars]).toEqual([r2.state.totalDamage, r2.state.matches, r2.state.rng, r2.state.foeRng, r2.stars]);
    }
    expect(createEnemy('Goblin Saboteur', createRng(999).next).getStatModifiers()).toEqual(createEnemy('Goblin Saboteur', createRng(999).next).getStatModifiers());

    const run = createRun(getLevel('3-2'), save, { seed: 321 });
    const set = findSet(run)!;
    expect(set).toBeTruthy();
    const matchOpts = {
      board: run.board, selected: set, weapons: WEAPONS.slice(0, 12), activeAttributes: run.attributes, connections: [],
      playerStats: { ...DEFAULT_PLAYER_STATS, explosionChance: 50, laserChance: 45, ricochetChance: 40, fireSpreadChance: 40 },
    };
    const [res1, res2] = [resolveMatch({ ...matchOpts, rng: createRng(77).next }), resolveMatch({ ...matchOpts, rng: createRng(77).next })];
    expect([res1.cards.map(c => c.id), res1.weaponEffects.notifications]).toEqual([res2.cards.map(c => c.id), res2.weaponEffects.notifications]);

    processWeaponEffects(run.board, set, { ...DEFAULT_PLAYER_STATS, healingChance: 50, coinGainChance: 150 }, WEAPONS, run.attributes, false, undefined, createRng(55).next);
    rollBridgeEffects('onDestruction', WEAPONS, createRng(55).next);
    expect(randomSpy).not.toHaveBeenCalled();
  });

  it('shuffleWithRng uses unbiased Fisher-Yates without mutating input', () => {
    const input = [0, 1, 2, 3] as const;
    const rng = createRng(1337);
    const counts = new Map<string, number>();
    for (let i = 0; i < 4800; i++) {
      const out = shuffleWithRng(input, rng.next);
      expect(input).toEqual([0, 1, 2, 3]);
      counts.set(out.join(','), (counts.get(out.join(',')) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    for (const c of counts.values()) { expect(c).toBeGreaterThan(120); expect(c).toBeLessThan(290); }
  });
});

describe('[TP-16] zero-Set refill deadlock fix & Counter-Parry fairness', () => {
  const makeCustomLevel = (attrs: AttributeName[], opts: { boardSize?: number; foeEnemy?: string; parry?: ParrySpec | null } = {}): LevelDef => ({
    id: 'tp16-test', biome: 'peaks', name: 'Fairness Forge', introduces: 'timer',
    rules: { attributes: attrs, boardSize: opts.boardSize ?? 12, timer: 120, hearts: 5 },
    foes: [{ enemy: opts.foeEnemy, name: opts.foeEnemy ?? 'Test Golem', icon: 'lorc/sword-clash', hp: 500_000, parry: opts.parry ?? null }],
    challenge: { kind: 'noMistakes' }, coinMultiplier: 1, difficulty: 3, rewards: { star1: { coins: 10 }, star2: { coins: 20 }, star3: { coins: 30 } },
  });

  const A3: AttributeName[] = ['shape', 'color', 'number'];
  const A4: AttributeName[] = [...A3, 'shading'];
  const A5: AttributeName[] = [...A4, 'background'];

  it('never commits a deadlocked zero-Set board across 10,000 refills (3T, 4T, 5T, and dud-heavy foes)', () => {
    const save = { ...createNewSave(), charms: [] };
    const configs: { attrs: AttributeName[]; boardSize: number; foe?: string; refills: number }[] = [
      { attrs: A3, boardSize: 9, refills: 2500 }, { attrs: A4, boardSize: 12, foe: 'Junk Rat', refills: 3000 },
      { attrs: A4, boardSize: 12, foe: 'Lurking Shark', refills: 2000 }, { attrs: A5, boardSize: 15, foe: 'Ancient Dragon', refills: 2500 },
    ];
    let totalRefills = 0; let deadlocks = 0;
    for (const cfg of configs) {
      let s = createRun(makeCustomLevel(cfg.attrs, { boardSize: cfg.boardSize, foeEnemy: cfg.foe }), save, { seed: 404 + cfg.boardSize });
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
      const d = begin(s, NOOP_HOOKS);
      for (let i = 0; i < cfg.refills; i++) {
        const picked = allSets(d.board, d.attributes)[0] ?? d.board.slice(0, 3);
        const indices = picked.map(c => d.board.findIndex(b => b.id === c.id)).filter(idx => idx >= 0).slice(0, 3);
        if (indices.length > 0) { refill(d, indices, { quiet: true }); totalRefills += 1; if (!hasAnySet(d.board, d.attributes)) deadlocks += 1; }
      }
      s = finish(d, s);
    }
    expect([totalRefills, deadlocks]).toEqual([10_000, 0]);
  });

  it('deterministically constructs a valid Set when a board is forced into zero-Set state', () => {
    const s = createRun(makeCustomLevel(A4, { boardSize: 6 }), createNewSave(), { seed: 7 });
    const capBoard: Card[] = [
      mkCard('c0', 'oval', 'red', 1, 'solid'), mkCard('c1', 'oval', 'red', 2, 'solid'),
      mkCard('c2', 'oval', 'green', 1, 'striped'), mkCard('c3', 'diamond', 'green', 2, 'striped'),
      mkCard('c4', 'diamond', 'purple', 1, 'open'), mkCard('c5', 'squiggle', 'red', 1, 'striped'),
    ];
    expect(hasAnySet(capBoard, A4)).toBe(false);
    const d = begin({ ...s, board: capBoard }, NOOP_HOOKS);
    const fixed = [...d.board];
    expect(ensureBoardHasSet(d, fixed, [0])).toBe(true);
    expect(hasAnySet(fixed, A4)).toBe(true);
  });

  const counterCases: [string, AttributeName[], ParryRequirement][] = [
    ['ALL RED (3T)', A3, { kind: 'color', color: 'red' }], ['ALL GREEN (4T)', A4, { kind: 'color', color: 'green' }],
    ['ALL PURPLE (5T)', A5, { kind: 'color', color: 'purple' }], ['ALL OVALS (3T)', A3, { kind: 'shape', shape: 'oval' }],
    ['ALL SQUIGGLES (4T)', A4, { kind: 'shape', shape: 'squiggle' }], ['ALL DIFFERENT (3T)', A3, { kind: 'all_different' }],
    ['ALL DIFFERENT (4T)', A4, { kind: 'all_different' }], ['ALL DIFFERENT (5T)', A5, { kind: 'all_different' }],
    ['EXACT 2 SAME (3T)', A3, { kind: 'exact_same', count: 2 }], ['EXACT 2 SAME (4T)', A4, { kind: 'exact_same', count: 2 }],
    ['EXACT 2 DIFF (3T)', A3, { kind: 'exact_diff', count: 2 }], ['EXACT 2 DIFF (4T)', A4, { kind: 'exact_diff', count: 2 }],
    ['SAME NUMBER (3T)', A3, { kind: 'same_number' }], ['DIFF NUMBER (4T)', A4, { kind: 'diff_number' }],
  ];

  it.each(counterCases)('guarantees a solvable Counter-Parry board after a single non-counter clear: %s', (_label, attrs, counter) => {
    const level = makeCustomLevel(attrs, {
      boardSize: 12,
      parry: { attackName: 'Test Strike', icon: 'lorc/sword-clash', counter, cooldownMs: 8000, windupMs: 14000, perfectWindowMs: 3500, penalty: 'heart' },
    });
    let s = tick(createRun(level, { ...createNewSave(), charms: [] }, { seed: 4242 }), 7000, 500);
    expect(s.parry?.phase).toBe('windup');

    const strippedBoard: Card[] = s.board.map((c, i) => {
      if (counter.kind === 'color') { const o = counter.color === 'red' ? 'green' : 'red'; return i < 3 ? mkCard(c.id, SHAPES[i], o, 1) : { ...c, color: o, isWild: false }; }
      if (counter.kind === 'shape') { const o = counter.shape === 'oval' ? 'diamond' : 'oval'; return i < 3 ? mkCard(c.id, o, COLORS[i], 1) : { ...c, shape: o, isWild: false }; }
      if (counter.kind === 'same_number') return i < 3 ? mkCard(c.id, 'oval', 'red', (i + 1) as 1 | 2 | 3) : { ...c, isDud: true, isWild: false };
      if (counter.kind === 'diff_number') return i < 3 ? mkCard(c.id, SHAPES[i], 'red', 1) : { ...c, number: 1 as const, isWild: false };
      return i < 3 ? mkCard(c.id, counter.kind === 'exact_same' && attrs.length === 3 ? 'oval' : SHAPES[i], 'red', 1) : { ...c, isDud: true, isWild: false };
    });

    s = { ...s, board: strippedBoard };
    expect(boardHasCounterSet(s.board, s.attributes, counter)).toBe(false);
    const nonCounterSet = s.board.slice(0, 3);
    const msBefore = s.parry!.msLeft;
    s = runReducer(s, { type: 'MATCH', cards: nonCounterSet, rewards: plainRewards(nonCounterSet) });
    expect(s.parry!.stallsUsed).toBe(1);
    expect(s.parry!.msLeft).toBeGreaterThanOrEqual(msBefore);

    s = runReducer(s, { type: 'REPLACE', ids: nonCounterSet.map(c => c.id) });
    expect([hasAnySet(s.board, s.attributes), boardHasCounterSet(s.board, s.attributes, counter)]).toEqual([true, true]);
  });

  it('continues granting fairness stalls past maxFairnessStalls when hazards physically prevent any Counter-Set', () => {
    const level = makeCustomLevel(A3, {
      boardSize: 12,
      parry: { attackName: 'Crimson Cleave', icon: 'lorc/sword-clash', counter: { kind: 'color', color: 'red' }, cooldownMs: 8000, windupMs: 12000, perfectWindowMs: 3500, penalty: 'heart' },
    });
    let s = tick(createRun(level, createNewSave(), { seed: 77 }), 7500, 500);
    expect(s.parry?.phase).toBe('windup');
    s = {
      ...s,
      board: s.board.map((c, i) => (i < 3 ? mkCard(c.id, SHAPES[i], 'green', 1) : { ...c, color: 'green' as const })),
      parry: { ...s.parry!, msLeft: 4000, stallsUsed: PARRY_RULES.maxFairnessStalls },
    };
    const nonCounter = s.board.slice(0, 3);
    const next = runReducer(s, { type: 'MATCH', cards: nonCounter, rewards: plainRewards(nonCounter) });
    expect([next.parry!.stallsUsed, next.parry!.msLeft]).toEqual([PARRY_RULES.maxFairnessStalls + 1, 4000 + PARRY_RULES.fairnessStallMs]);
  });
});

describe('[TP-18] save backup codes, version > 1 fallback & transactional evolution sync', () => {
  const mem = new Map<string, string>();
  let warnSpy: jest.SpyInstance;
  beforeEach(() => {
    mem.clear();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(storage, 'getString').mockImplementation((k: string) => mem.get(k));
    jest.spyOn(storage, 'set').mockImplementation((k: string, v: string | number | boolean | ArrayBuffer) => { mem.set(k, String(v)); });
    jest.spyOn(storage, 'remove').mockImplementation((k: string) => mem.delete(k));
  });
  afterEach(() => { warnSpy.mockRestore(); jest.restoreAllMocks(); });

  it('base64url codec handles ASCII and multi-byte UTF-8 (emoji & accents) cleanly', () => {
    const sample = 'Piñata 🔥 Orange Tabby ★ 1-10 — Starfall Summit ✦';
    const encoded = encodeBase64Url(sample);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeBase64Url(encoded)).toBe(sample);
  });

  it('encodes, validates, exports, and restores full Adventure + Starfall Summit saves', () => {
    const adv = { ...createMaxedSave(), coins: 1234, stars: { '1-1': 1, '1-2': 2, '2-4': 2 }, completedChallenges: {}, discoveredEvolutions: ['phoenix-pyre', 'sunbeam-burst'], selectedFighter: 'Sly Fox' as const };
    const meta = { ...createInitialSpireMeta(), totalRuns: 9, victories: 4, highestAscensionUnlocked: 5, highestAscensionCleared: 4, bestFloor: 21, bestBiggestHit: 4820, fighterWins: { 'Sly Fox': 3, Corgi: 1 } };
    writeAdventureSave(adv); writeSpireMeta(meta); writeSpireRun(createSpireRun('Sly Fox', 3, 9876));

    const code = exportFullSaveBackup();
    expect(code.startsWith(`${SAVE_BACKUP_PREFIX}:`)).toBe(true);
    const badRes = importFullSaveBackup(`${code.slice(0, -1)}${code.endsWith('A') ? 'B' : 'A'}`);
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.error).toMatch(/incomplete|altered|copy the full code/i);
      expect(badRes.error).not.toMatch(/checksum|base64|json/i);
    }
    for (const invalid of ['', 'PRISM1:000000:abc', `${SAVE_BACKUP_PREFIX}:BADCHK:`]) expect(decodeFullSaveBackup(invalid).ok).toBe(false);

    mem.clear(); resetSpireStorage();
    expect([loadAdventureSave().coins, loadSpireMeta().totalRuns, loadSpireRun()]).toEqual([0, 0, null]);

    writeAdventureSave({ ...createNewSave(), coins: 77 });
    expect(importFullSaveBackup(`${code.slice(0, 24)}\n  ${code.slice(24)}  `).ok).toBe(true);
    expect(loadAdventureSave()).toMatchObject({ coins: 1234, selectedFighter: 'Sly Fox' });
    expect([loadAdventureSave().stars['2-4'], loadSpireMeta().highestAscensionCleared, loadSpireMeta().fighterWins['Sly Fox'], JSON.parse(mem.get(ADVENTURE_IMPORT_BACKUP_KEY)!).coins]).toEqual([2, 4, 3, 77]);
    expect(loadSpireRun()).toMatchObject({ seed: 9876, ascension: 3 });

    const decodedNoRun = decodeFullSaveBackup(encodeFullSaveBackup(adv, meta, null));
    expect(decodedNoRun.ok).toBe(true);
    if (decodedNoRun.ok) expect(decodedNoRun.spireRun).toBeNull();
  });

  it('gracefully hydrates future version > 1 Adventure saves while preserving raw backup untouched', () => {
    const rawFuture = JSON.stringify({ ...createNewSave(), version: 2, coins: 888, stars: { '1-1': 3, '1-2': 2 }, selectedFighter: 'Badger', futureModeUnlock: true });
    mem.set(ADVENTURE_SAVE_KEY, rawFuture);
    const loaded = loadAdventureSave();
    expect(loaded).toMatchObject({ version: 1, coins: 888, selectedFighter: 'Panda' });
    expect([loaded.stars['1-1'], loaded.stars['1-2'], mem.get(ADVENTURE_BACKUP_KEY), mem.get(ADVENTURE_SAVE_KEY)]).toEqual([1, 2, rawFuture, rawFuture]);
  });

  it('backs up and resets truly corrupt or version < 1 saves', () => {
    const badRaw = '{"version":0,"coins":99}';
    mem.set(ADVENTURE_SAVE_KEY, badRaw);
    expect([loadAdventureSave().coins, mem.get(ADVENTURE_BACKUP_KEY)]).toEqual([0, badRaw]);
  });

  it('syncs Starfall Summit evolution discoveries transactionally via mergeDiscoveredEvolutions', () => {
    const [evoA, evoB, evoC] = WEAPON_EVOLUTIONS.map(r => r.id);
    const base = { ...createNewSave(), coins: 555, stars: { '1-1': 3 }, discoveredEvolutions: [evoA] };
    writeAdventureSave(base);

    syncSpireDiscoveriesToAdventure([evoA, evoB, evoB]);
    const after = loadAdventureSave();
    expect(after).toMatchObject({ coins: 555, discoveredEvolutions: [evoA, evoB] });
    expect(after.stars['1-1']).toBe(1);

    const setCallsBefore = (storage.set as jest.Mock).mock.calls.length;
    mergeDiscoveredEvolutions([evoA, evoB]);
    expect((storage.set as jest.Mock).mock.calls.length).toBe(setCallsBefore);

    mem.set(ADVENTURE_SAVE_KEY, JSON.stringify({ ...base, version: 2, futureBadge: 'starfall-hero', discoveredEvolutions: [evoA] }));
    syncSpireDiscoveriesToAdventure([evoC]);
    expect(JSON.parse(mem.get(ADVENTURE_SAVE_KEY)!)).toMatchObject({ version: 2, futureBadge: 'starfall-hero', discoveredEvolutions: [evoA, evoC] });

    mem.clear();
    mem.set(ADVENTURE_SAVE_KEY, '{corrupt json');
    expect([mergeDiscoveredEvolutions([evoC]), mem.get(ADVENTURE_SAVE_KEY), mem.get(ADVENTURE_BACKUP_KEY)]).toEqual([null, '{corrupt json', '{corrupt json']);
  });

  it('idempotently migrates v1 saves: charm_belt tier 2-3 refund, veteran evo goodwill credit, W1/W2 slots, Bounty-Exclusive Lv 1-5 & LoadoutPreset evos', () => {
    expect(LEGACY_CHARM_BELT_EXTRA_COSTS).toEqual([900, 2000]);
    expect([legacyCharmBeltRefund(1), legacyCharmBeltRefund(2), legacyCharmBeltRefund(3)]).toEqual([0, 900, 2900]);

    const mBelt = migrateSave({ ...createNewSave(), coins: 100, upgrades: { charm_belt: 3 } });
    expect([mBelt.coins, mBelt.upgrades.charm_belt, migrateSave(mBelt).coins]).toEqual([3000, 1, 3000]);

    const rec = reconcileUnlocks({
      ...createNewSave(), armory: ['blast-powder', 'flint-spark', 'war-drum'], charms: ['flint-spark', 'war-drum'],
      stars: { [SLOT_4_UNLOCK_LEVEL]: 3, [SLOT_5_UNLOCK_LEVEL]: 3 },
      unlockedEvolutions: ['phoenix-pyre', 'sunbeam-burst'], discoveredEvolutions: ['phoenix-pyre', 'sunbeam-burst', 'inferno', 'aftershock'],
    });
    expect(rec.legacyEvoMigrated).toBe(true);
    for (const id of [STARTER_EVOLUTION_ID, 'flint-spark:cinder-trail', 'war-drum:battle-cadence']) expect(rec.unlockedWeaponEvolutions).toContain(id);
    expect(rec.equippedEvolutions['flint-spark']).toBe('flint-spark:cinder-trail');
    expect(reconcileUnlocks(rec).unlockedWeaponEvolutions).toEqual(rec.unlockedWeaponEvolutions);

    const s0 = createNewSave();
    expect([
      charmSlots(s0), charmSlots({ ...s0, stars: { [SLOT_4_UNLOCK_LEVEL]: 1 } }),
      charmSlots({ ...s0, stars: { [SLOT_4_UNLOCK_LEVEL]: 1, [SLOT_5_UNLOCK_LEVEL]: 1 } }),
      charmSlots({ ...s0, stars: { [SLOT_4_UNLOCK_LEVEL]: 1, [SLOT_5_UNLOCK_LEVEL]: 1 }, upgrades: { charm_belt: 1 } }),
    ]).toEqual([3, 4, 5, 6]);

    const mGrace = migrateSave({
      ...createNewSave(), coins: 50, armory: ['blast-powder', 'second-chance', 'fortune-token', 'grace-conduit', 'chaos-conduit'],
      charms: ['blast-powder', 'second-chance'], upgrades: { second_wind: 3 },
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge', 'second-chance:iron-will'],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge', 'second-chance': 'second-chance:iron-will' },
    });
    expect(mGrace).toMatchObject({ coins: 10250, armory: ['blast-powder'], charms: ['blast-powder'], unlockedWeaponEvolutions: ['blast-powder:cluster-charge'] });
    expect([mGrace.upgrades.second_wind, mGrace.equippedEvolutions['second-chance'], migrateSave(mGrace).coins]).toEqual([undefined, undefined, 10250]);

    const exId = 'soul-harvest';
    const exBounties = getWeaponBounties(exId).map(b => b.id);
    expect(exBounties).toHaveLength(3);
    let exSave = { ...createNewSave(), armory: [exId], completedBounties: ['bounty_blast_powder_1'] };
    expect(weaponLevel(exSave, exId)).toBe(1);
    exBounties.forEach((b, idx) => { exSave = { ...exSave, completedBounties: [...exSave.completedBounties, b] }; expect(weaponLevel(exSave, exId)).toBe(idx + 2); });
    expect(weaponLevel({ ...exSave, stars: { [BOUNTY_EXCLUSIVE_CAPSTONE_LEVEL]: 1 } }, exId)).toBe(5);

    const maxed = createMaxedSave();
    saveLoadoutPreset(0, { ...maxed, charms: ['blast-powder', 'flint-spark'], equippedEvolutions: { ...maxed.equippedEvolutions, 'blast-powder': 'blast-powder:napalm-payload', 'flint-spark': 'flint-spark:hellfire-corona' } }, 'Napalm');
    const loadedPresets = loadLoadoutPresets();
    expect(loadedPresets[0]?.equippedEvolutions).toEqual({ 'blast-powder': 'blast-powder:napalm-payload', 'flint-spark': 'flint-spark:hellfire-corona' });

    const applied = applyLoadoutPreset({
      ...createNewSave(), armory: ['blast-powder', 'flint-spark'],
      unlockedWeaponEvolutions: ['blast-powder:napalm-payload', 'flint-spark:cinder-trail'],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge', 'flint-spark': 'flint-spark:cinder-trail' },
    }, loadedPresets[0]!);
    expect(applied.charms).toEqual(['blast-powder', 'flint-spark']);
    expect(applied.equippedEvolutions).toMatchObject({ 'blast-powder': 'blast-powder:napalm-payload', 'flint-spark': 'flint-spark:cinder-trail' });
  });

  it('migrates legacy Badger -> Panda and Pelican -> Axolotl Adventure saves seamlessly without data loss', () => {
    mem.set(ADVENTURE_SAVE_KEY, JSON.stringify({
      ...createNewSave(), version: 1, stars: { '1-1': 3, '1-2': 3, '1-3': 3, '1-4': 3 },
      selectedFighter: 'Badger', unlockedFighters: ['Orange Tabby', 'Badger', 'Pelican'],
      skillNodes: { Badger: ['badger-0-1', 'badger-0-2'], Pelican: ['pelican-0-2'] },
      claimedMapKeys: { 'key-1': 'Pelican', 'key-3': 'Badger' },
      seenCoachMarks: ['passives_Badger', 'passives_Pelican'],
      bountyStats: { fighterWins: { Badger: 4, Panda: 2, Pelican: 5 } },
    }));
    const loaded = loadAdventureSave();
    expect(loaded.selectedFighter).toBe('Panda');
    expect(loaded.unlockedFighters).toEqual(expect.arrayContaining(['Orange Tabby', 'Panda', 'Axolotl']));
    expect(loaded.unlockedFighters).not.toContain('Badger');
    expect(loaded.unlockedFighters).not.toContain('Pelican');
    expect(loaded.claimedMapKeys).toMatchObject({ 'key-1': 'Axolotl', 'key-3': 'Panda' });
    expect(loaded.seenCoachMarks).toEqual(expect.arrayContaining(['passives_Panda', 'passives_Axolotl']));
    expect(loaded.bountyStats?.fighterWins).toMatchObject({ Panda: 6, Axolotl: 5 });
  });
});

describe('[TP-03] /dev/summit studio route & /dev/spire alias', () => {
  it('app/dev/summit.tsx defines DevSummit and app/dev/spire.tsx re-exports it cleanly', () => {
    expect(fs.readFileSync(path.join(REPO_ROOT, 'app/dev/summit.tsx'), 'utf8')).toMatch(/export default function DevSummit/);
    expect(fs.readFileSync(path.join(REPO_ROOT, 'app/dev/spire.tsx'), 'utf8')).toMatch(/export \{ default \} from '\.\/summit'/);
  });
});
