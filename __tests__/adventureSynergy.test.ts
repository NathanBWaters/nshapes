/**
 * Synergy Graph (15 nodes, 64 weapon base scaling hooks), Holographic Cards
 * (+4 base & +0.20× additive mult), Elevated Base Damage vs Compressed Multipliers,
 * and complete Power-scaling removal verification.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { Card } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  WEAPON_SYNERGY_PROFILES,
  beltSynergyOverlap,
  createInitialSynergyCounters,
  expandFilterGroups,
  filterGroupForAttr,
  getWeaponSynergyProfile,
} from '@/adventure/data/synergy';
import { auditSynergyGraph } from '@/adventure/data/synergyAudit';
import { COOP_SYNERGY_ATTR_IDS, createEmptySynergyCounters as createCoopEmptySynergy } from '@/coop/protocol';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { ADVENTURE_TUNING } from '@/adventure/data/weaponTuning';
import { weaponStatDefs } from '@/adventure/data/weaponStats';
import { BASE_RULES, SURGE_RULES, TRICK_RULES } from '@/adventure/data/rules';
import { PARRY_RULES } from '@/adventure/data/parry';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import { baseCardReward, runReducer } from '@/adventure/engine/run';
import { COLLATERAL_DAMAGE } from '@/adventure/engine/fight';
import type { SynergyAttrId } from '@/adventure/types';
import { findSet, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

const ICON_SRC = fs.readFileSync(path.resolve(__dirname, '../src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set([...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]));

const REPO_ROOT = path.resolve(__dirname, '..');

const mkCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: 1 | 2 | 3,
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  background: 'white',
  selected: false,
  ...extra,
});

describe('31-Node Synergy Graph & 60-Weapon Profiles', () => {
  it('defines all 31 granular Synergy nodes with verified icons, distinct labels, 25 Armory filter groups, and dense enabler/payoff/anti edges', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(31);
    expect(Object.keys(SYNERGY_ATTR_META)).toHaveLength(31);
    expect(SYNERGY_FILTER_GROUPS).toHaveLength(25);

    const labels = new Set<string>();
    for (const id of SYNERGY_ATTR_IDS) {
      const meta = SYNERGY_ATTR_META[id];
      expect(meta.id).toBe(id);
      expect(VALID_ICONS.has(meta.icon)).toBe(true);
      expect(meta.description.length).toBeGreaterThan(10);
      expect(labels.has(meta.label)).toBe(false);
      labels.add(meta.label);
      const group = filterGroupForAttr(id);
      if (id === 'evolutions') {
        // Node #31 (`evolutions`) intentionally stays out of the Armory filter strip
        expect(group).toBeUndefined();
      } else {
        expect(group).toBeDefined();
        expect(expandFilterGroups([group!])).toContain(id);
      }
    }

    const enablers = new Map<SynergyAttrId, number>();
    const payoffs = new Map<SynergyAttrId, number>();
    const antis = new Map<SynergyAttrId, number>();
    for (const id of SYNERGY_ATTR_IDS) {
      enablers.set(id, 0);
      payoffs.set(id, 0);
      antis.set(id, 0);
    }

    expect(Object.keys(WEAPON_SYNERGY_PROFILES)).toHaveLength(60);
    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      const profile = getWeaponSynergyProfile(weaponId);
      expect(profile.weaponId).toBe(weaponId);
      expect(profile.enables.length + profile.payoffs.length + profile.anti.length).toBeGreaterThanOrEqual(1);

      for (const a of profile.enables) enablers.set(a, (enablers.get(a) ?? 0) + 1);
      for (const a of profile.payoffs) payoffs.set(a, (payoffs.get(a) ?? 0) + 1);
      for (const a of profile.anti) antis.set(a, (antis.get(a) ?? 0) + 1);
    }
    for (const evo of WEAPON_EVOLUTIONS) {
      for (const a of evo.enables ?? []) enablers.set(a, (enablers.get(a) ?? 0) + 1);
      for (const a of evo.payoffs ?? []) payoffs.set(a, (payoffs.get(a) ?? 0) + 1);
      for (const a of evo.anti ?? []) antis.set(a, (antis.get(a) ?? 0) + 1);
    }

    // Every single one of the 30 Synergy nodes meets >=4 enablers, >=4 payoffs, >=2 anti edges across weapons + evolutions
    for (const id of SYNERGY_ATTR_IDS) {
      expect(enablers.get(id)!).toBeGreaterThanOrEqual(4);
      expect(payoffs.get(id)!).toBeGreaterThanOrEqual(4);
      expect(antis.get(id)!).toBeGreaterThanOrEqual(2);
    }

    // Belt synergy overlap detects shared nodes between paired weapons
    const overlap = beltSynergyOverlap('blast-powder', ['prismatic-ray']);
    expect(overlap).toContain('destruction');
  });

  it('shares the exact 31-node registry identically between Solo combat and Co-Op wire protocol', () => {
    expect(COOP_SYNERGY_ATTR_IDS).toBe(SYNERGY_ATTR_IDS);
    expect(COOP_SYNERGY_ATTR_IDS).toHaveLength(31);
    const soloInit = createInitialSynergyCounters(12);
    const coopInit = createCoopEmptySynergy();
    expect(Object.keys(coopInit).sort()).toEqual(Object.keys(soloInit).sort());
    expect(coopInit).toEqual(soloInit);
  });

  it('passes mechanical-honesty audit with 0 unbacked synergy tags across all 60 weapons and 180 evolutions', () => {
    const audit = auditSynergyGraph();
    expect(audit.passingNodes).toBe(31);
    expect(audit.totalNodes).toBe(31);
    expect(audit.totalWeapons).toBe(60);
    expect(audit.totalEvolutions).toBe(180);
    expect(audit.honestyIssues).toEqual([]);
  });

  it('tracks live 28-node Synergy counters in combat and feeds setDamagePerScale rules (including Understudy left-copy) into Set math', () => {
    const fieldStoneLv1 = ADVENTURE_TUNING['field-stone'].effects!.fieldSize!;
    let s = startFight({
      save: {
        selectedFighter: 'Axolotl',
        armory: ['blast-powder', 'understudy', 'field-stone'],
        charms: ['blast-powder', 'understudy', 'field-stone'],
      },
      level: testLevel({ foes: [{ name: 'Synergy Dummy', hp: 2000 }], rules: { boardSize: 12, timer: 120 } }),
      features: ['hearts', 'gear', 'coins', 'hints', 'graces', 'rainbow', 'purity'],
    });
    expect(s.board.length).toBe(12 + fieldStoneLv1);
    expect(s.synergy.field_size).toBe(fieldStoneLv1);

    // Attach a rule consuming live `cardsAbove12` scale -> scales Set math directly when Field Stone grows the board
    s = withWeapons(
      s,
      relic([], { setDamagePerScale: [{ scale: 'cardsAbove12', amount: 1 }] }, 'syn-scale-test')
    );

    const set = findSet(s)!;
    const hpBefore = s.foeHp;
    const after = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(baseCardReward) });
    const entry = after.log[after.log.length - 1];
    expect(entry.set?.synergyBonus ?? 0).toBe(0);
    // Live cardsAbove12 scale adds > 0 on top of base 6
    expect(hpBefore - after.foeHp).toBeGreaterThan(6);
    // Clean Set incremented streaks counter
    expect(after.synergy.streaks).toBeGreaterThanOrEqual(1);
  });
});

describe('Holographic Cards (+4 Base & +0.20× Additive Multiplier)', () => {
  it('adds +4 base and +0.20× additive multiplier per Holo card in a Set (1=×1.2, 2=×1.4, 3=×1.6) and fires holoMatched', () => {
    expect(BASE_RULES.holoCardBonus).toBe(4);
    expect(BASE_RULES.holoCardMult).toBe(0.2);
    expect(BASE_RULES.holoCardChance).toBe(0.04);

    const runWithHolos = (holoCount: 0 | 1 | 2 | 3) => {
      let s = startFight({
        save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
        level: testLevel({ foes: [{ name: 'Holo Dummy', hp: 100_000 }], rules: { boardSize: 12 } }),
        features: ['hearts', 'gear', 'rainbow'],
      });
      const cards: [Card, Card, Card] = [
        mkCard('h0', 'oval', 'red', 1, { holo: holoCount >= 1 }),
        mkCard('h1', 'oval', 'red', 2, { holo: holoCount >= 2 }),
        mkCard('h2', 'oval', 'red', 3, { holo: holoCount >= 3 }),
      ];
      const board = [...s.board];
      board[0] = cards[0];
      board[1] = cards[1];
      board[2] = cards[2];
      s = { ...s, board };
      const hpBefore = s.foeHp;
      const after = runReducer(s, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
      return { after, dmg: hpBefore - after.foeHp };
    };

    // 3D board = ×100 unified dimension multiplier
    // 0 Holo: 6 × 1.0 × 100 = 600
    expect(runWithHolos(0).dmg).toBe(600);
    // 1 Holo: (6 + 4) × 1.2 × 100 = 1200
    const r1 = runWithHolos(1);
    expect(r1.dmg).toBe(1200);
    expect(r1.after.fightMetrics.holoCards).toBe(1);
    expect(r1.after.synergy.holo).toBeGreaterThanOrEqual(1);
    // 2 Holo: (6 + 8) × 1.4 × 100 = 1960
    expect(runWithHolos(2).dmg).toBe(Math.round(14 * 1.4 * 100));
    // 3 Holo: (6 + 12) × 1.6 × 100 = 2880
    expect(runWithHolos(3).dmg).toBe(Math.round(18 * 1.6 * 100));

    // bonusCardMatched trigger & convert: 'holo' effect work in rules engine
    let sTrig = withWeapons(
      startFight({ save: { selectedFighter: 'Axolotl' }, features: ['hearts', 'gear'] }),
      relic([
        { trigger: { on: 'bonusCardMatched' }, effects: [{ do: 'damage', amount: 9 }] },
        { trigger: { on: 'mistake' }, effects: [{ do: 'convert', to: 'holo', count: 1 }] },
      ])
    );
    const cards: [Card, Card, Card] = [
      mkCard('ht0', 'oval', 'red', 1, { holo: true }),
      mkCard('ht1', 'oval', 'red', 2),
      mkCard('ht2', 'oval', 'red', 3),
    ];
    sTrig = { ...sTrig, board: [cards[0], cards[1], cards[2], ...sTrig.board.slice(3)] };
    const hpBefore = sTrig.foeHp;
    sTrig = runReducer(sTrig, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
    // ((6 + 4) × 1.2 + 9 × 1.2) × 100 (3D) = 2280
    expect(hpBefore - sTrig.foeHp).toBe(Math.round((10 + 9) * 1.2 * 100));

    // Mistake converts 1 board card into Holo
    const beforeHolos = sTrig.board.filter(c => c.holo).length;
    const wrong = sTrig.board.slice(0, 3);
    sTrig = runReducer(sTrig, { type: 'INVALID', cards: wrong });
    expect(sTrig.board.filter(c => c.holo).length).toBeGreaterThan(beforeHolos);
  });

  it('tracks holo synergy accurately as fightMetrics.holoCards + liveHoloOnBoard without double-counting spawns and matches', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
      level: testLevel({ foes: [{ name: 'Holo Counter Dummy', hp: 100_000 }], rules: { boardSize: 12 } }),
      features: ['hearts', 'gear', 'rainbow'],
    });
    // Start from a clean board with zero Holo cards
    s = {
      ...s,
      board: s.board.map(c => ({ ...c, holo: false })),
      synergy: { ...s.synergy, holo: 0 },
      fightMetrics: { ...s.fightMetrics, holoCards: 0 },
    };
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'convert', to: 'holo', count: 1 }] }])
    );

    // 1. Spawning 1 Holo card via convert('holo') increments synergy.holo from 0 -> 1
    const nonSet = s.board.slice(0, 3);
    s = runReducer(s, { type: 'INVALID', cards: nonSet });
    s = runReducer(s, { type: 'REPLACE', ids: nonSet.map(c => c.id) });
    const liveAfterSpawn = s.board.filter(c => c.holo).length;
    expect(liveAfterSpawn).toBeGreaterThanOrEqual(1);
    expect(s.fightMetrics.holoCards).toBe(0);
    expect(s.synergy.holo).toBe(liveAfterSpawn);

    // 2. Matching that Holo card moves it from liveHoloOnBoard -> fightMetrics.holoCards WITHOUT double-counting!
    const liveHoloCard = s.board.find(c => c.holo)!;
    const hSet: [Card, Card, Card] = [
      { ...liveHoloCard, shape: 'oval', color: 'red', number: 1, shading: 'solid', holo: true },
      mkCard('hnd-2', 'oval', 'red', 2, { holo: false }),
      mkCard('hnd-3', 'oval', 'red', 3, { holo: false }),
    ];
    const nextBoard: Card[] = s.board.map(c => ({ ...c, holo: false }));
    nextBoard[0] = hSet[0];
    nextBoard[1] = hSet[1];
    nextBoard[2] = hSet[2];
    s = { ...s, board: nextBoard, synergy: { ...s.synergy, holo: 1 } };

    // During MATCH (before REPLACE): 1 matched + 0 remaining live = 1 (NOT 2!)
    s = runReducer(s, { type: 'MATCH', cards: hSet, rewards: hSet.map(baseCardReward) });
    expect(s.fightMetrics.holoCards).toBe(1);
    expect(s.synergy.holo).toBe(1);

    // After REPLACE: matched count persists + any newly drawn live Holo cards
    s = runReducer(s, { type: 'REPLACE', ids: hSet.map(c => c.id) });
    const livePostReplace = s.board.filter(c => c.holo).length;
    expect(s.fightMetrics.holoCards).toBe(1);
    expect(s.synergy.holo).toBe(1 + livePostReplace);
  });

  it('Catalyst Prism fires Prism! on Rainbow Sets (zero legacy passive hook) to spawn Holo and extend active evolutions', () => {
    const prismStats = weaponStatDefs(armoryBaseWeapon('catalyst-prism')!);
    const expectedExtendMs = Math.round(prismStats.extend.base * 1000);
    let s = startFight({
      save: {
        selectedFighter: 'Axolotl',
        armory: ['catalyst-prism', 'blast-powder'],
        charms: ['catalyst-prism', 'blast-powder'],
        unlockedWeaponEvolutions: ['blast-powder:cluster-charge'],
        equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
      },
      level: testLevel({ foes: [{ name: 'Prism Dummy', hp: 100_000 }], rules: { boardSize: 12, timer: 120 } }),
      features: ['hearts', 'gear', 'rainbow', 'evolutions'],
    });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const remBefore = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.activeRemainingMs;

    // Match an all-different Rainbow Set -> triggers Prism! (+strike dmg, Holo 1 & +extend ms)
    const cards: [Card, Card, Card] = [
      mkCard('ps-1', 'oval', 'red', 1, { holo: false }),
      mkCard('ps-2', 'diamond', 'green', 2, { holo: false }),
      mkCard('ps-3', 'squiggle', 'purple', 3, { holo: false }),
    ];
    s = { ...s, board: [cards[0], cards[1], cards[2], ...s.board.slice(3)] };
    s = runReducer(s, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.activeRemainingMs).toBe(remBefore + expectedExtendMs);
    expect(s.log[s.log.length - 1].lines.some(l => l.text === 'Prism!')).toBe(true);
    expect(s.log[s.log.length - 1].lines.some(l => l.text === 'Prism Shine!')).toBe(false);
  });

  it('tracks burn synergy 1:1 with cards burned out without 2x double-counting ignite + burn-out', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
      level: testLevel({ foes: [{ name: 'Burn Counter Dummy', hp: 100_000 }], rules: { boardSize: 12 } }),
      features: ['hearts', 'gear'],
    });
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] }])
    );
    s = playSet(s);
    expect(s.board.some(c => c.onFire)).toBe(false);
    expect(s.fightMetrics.cardsBurned).toBeGreaterThanOrEqual(2);
    expect(s.synergy.burn).toBe(s.fightMetrics.cardsBurned);
  });
});

describe('Elevated Base Damage, Compressed Multipliers & Zero Power Scaling', () => {
  it('enforces elevated base constants and compressed multipliers across Rules, Surge, Parry, Tricks & Passives', () => {
    // Elevated Base Damage
    expect(BASE_RULES.cardBasePoints).toBe(2);
    expect(BASE_RULES.powerCardBonus).toBe(5);
    expect(COLLATERAL_DAMAGE).toEqual({ explosion: 2, laser: 4, ricochet: 2, connected: 2 });

    // Multipliers (nextSetMultiplier ceiling lifted to 10× for compounding late-game builds; Trait Surge is pure +1D ×10)
    expect(BASE_RULES.maxNextSetMultiplier).toBe(10);
    expect(SURGE_RULES.multiplier).toBe(1);
    expect(SURGE_RULES.flatBonus).toBe(0);
    expect(PARRY_RULES.anyParryMult).toBe(1.15);
    expect(PARRY_RULES.counterParryMult).toBe(1.25);
    expect(PARRY_RULES.perfectParryMult).toBe(1.35);
    expect(PARRY_RULES.staggerDamageMult).toBe(1.35);
    expect(PARRY_RULES.anyParryFlat).toBe(5);
    expect(PARRY_RULES.counterParryFlat).toBe(10);
    expect(PARRY_RULES.perfectParryFlat).toBe(16);
    expect(PARRY_RULES.staggerFlatBonus).toBe(8);
    expect(TRICK_RULES.curseMultiplier).toBe(1.35);
    expect(TRICK_RULES.offRopeMultiplier).toBe(0.7);
    expect(TRICK_RULES.rustCoins).toBe(8);
    expect(PASSIVE_TUNING.hot_streak['hotStreak.multiplier']).toBe(1.35);
    expect(PASSIVE_TUNING.hot_streak['hotStreak.damage']).toBe(10);

    // Live 4D Trait Surge verification: 6 base × 1,000 (4D) = 6,000
    let surged = startFight({
      save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
      level: testLevel({ foes: [{ name: 'Surge Dummy', hp: 100_000 }], rules: { shadingSurge: true, timer: 300, boardSize: 15 } }),
      features: ['hearts'],
    });
    surged = tick(surged, SURGE_RULES.calmMs);
    expect(surged.surge?.active).toBe(true);
    const hpBefore = surged.foeHp;
    surged = playSet(surged);
    expect(hpBefore - surged.foeHp).toBe(Math.round((6 + SURGE_RULES.flatBonus) * 1000 * SURGE_RULES.multiplier));
  });

  it('completely removes global Power scaling & legacy evolutionPairs files from runtime state and repository', () => {
    expect(fs.existsSync(path.join(REPO_ROOT, 'src/adventure/data/weaponPower.ts'))).toBe(false);
    expect(fs.existsSync(path.join(REPO_ROOT, 'src/adventure/data/evolutionPairs.ts'))).toBe(false);

    const run = playSet(startFight({ save: { selectedFighter: 'Axolotl' } }));
    expect('power' in (run as unknown as Record<string, unknown>)).toBe(false);
    const setEntry = run.log.find(e => e.kind === 'set')!;
    expect(setEntry.set).toBeDefined();
    expect('powerMultiplier' in (setEntry.set as unknown as Record<string, unknown>)).toBe(false);
  });
});
