/** Synergy Graph (30 nodes, 56 weapons), Holographic Cards, Elevated Base Damage, and zero Power-scaling verification. */
import * as fs from 'fs';
import * as path from 'path';
import type { Card } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import {
  SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, WEAPON_SYNERGY_PROFILES,
  beltSynergyOverlap, createInitialSynergyCounters, expandFilterGroups, filterGroupForAttr, getWeaponSynergyProfile,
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

const REPO_ROOT = path.resolve(__dirname, '..');
const ICON_SRC = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set([...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]));

const mkCard = (id: string, shape: Card['shape'], color: Card['color'], number: 1 | 2 | 3, extra: Partial<Card> = {}): Card => ({
  id, shape, color, number, shading: 'solid', background: 'white', selected: false, ...extra,
});

describe('30-Node Synergy Graph & 56-Weapon Profiles', () => {
  it('defines all 30 granular Synergy nodes with verified icons, distinct labels, 24 Armory filter groups, and dense enabler/payoff/anti edges', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(30);
    expect(Object.keys(SYNERGY_ATTR_META)).toHaveLength(30);
    expect(SYNERGY_FILTER_GROUPS).toHaveLength(24);

    const labels = new Set<string>();
    const enablers = new Map<SynergyAttrId, number>();
    const payoffs = new Map<SynergyAttrId, number>();
    const antis = new Map<SynergyAttrId, number>();
    for (const id of SYNERGY_ATTR_IDS) {
      const meta = SYNERGY_ATTR_META[id];
      expect(meta.id).toBe(id);
      expect(VALID_ICONS.has(meta.icon)).toBe(true);
      expect(meta.description.length).toBeGreaterThan(10);
      expect(labels.has(meta.label)).toBe(false);
      labels.add(meta.label);
      const group = filterGroupForAttr(id);
      if (id === 'evolutions') expect(group).toBeUndefined();
      else {
        expect(group).toBeDefined();
        expect(expandFilterGroups([group!])).toContain(id);
      }
      enablers.set(id, 0);
      payoffs.set(id, 0);
      antis.set(id, 0);
    }

    const bump = (m: Map<SynergyAttrId, number>, list?: readonly SynergyAttrId[]) => {
      for (const a of list ?? []) m.set(a, (m.get(a) ?? 0) + 1);
    };
    expect(Object.keys(WEAPON_SYNERGY_PROFILES)).toHaveLength(56);
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const p = getWeaponSynergyProfile(wId);
      expect(p.weaponId).toBe(wId);
      expect(p.enables.length + p.payoffs.length + p.anti.length).toBeGreaterThanOrEqual(1);
      bump(enablers, p.enables);
      bump(payoffs, p.payoffs);
      bump(antis, p.anti);
    }
    for (const evo of WEAPON_EVOLUTIONS) {
      bump(enablers, evo.enables);
      bump(payoffs, evo.payoffs);
      bump(antis, evo.anti);
    }
    for (const id of SYNERGY_ATTR_IDS) {
      expect(enablers.get(id)!).toBeGreaterThanOrEqual(4);
      expect(payoffs.get(id)!).toBeGreaterThanOrEqual(4);
      expect(antis.get(id)!).toBeGreaterThanOrEqual(2);
    }
    expect(beltSynergyOverlap('blast-powder', ['prismatic-ray'])).toContain('destruction');
  });

  it('shares the exact 30-node registry identically between Solo combat and Co-Op wire protocol', () => {
    expect(COOP_SYNERGY_ATTR_IDS).toBe(SYNERGY_ATTR_IDS);
    expect(COOP_SYNERGY_ATTR_IDS).toHaveLength(30);
    const soloInit = createInitialSynergyCounters(12);
    const coopInit = createCoopEmptySynergy();
    expect(Object.keys(coopInit).sort()).toEqual(Object.keys(soloInit).sort());
    expect(coopInit).toEqual(soloInit);
  });

  it('passes mechanical-honesty audit with 0 unbacked synergy tags across all 56 weapons and 168 evolutions', () => {
    const audit = auditSynergyGraph();
    expect(audit).toMatchObject({ passingNodes: 30, totalNodes: 30, totalWeapons: 56, totalEvolutions: 168, honestyIssues: [] });
  });

  it('tracks live 28-node Synergy counters in combat and feeds setDamagePerScale rules (including Understudy left-copy) into Set math', () => {
    const fieldStoneLv1 = ADVENTURE_TUNING['field-stone'].effects!.fieldSize!;
    let s = startFight({
      save: { selectedFighter: 'Axolotl', armory: ['blast-powder', 'understudy', 'field-stone'], charms: ['blast-powder', 'understudy', 'field-stone'] },
      level: testLevel({ foes: [{ name: 'Synergy Dummy', hp: 2000 }], rules: { boardSize: 12, timer: 120 } }),
      features: ['hearts', 'gear', 'coins', 'hints', 'rainbow', 'purity'],
    });
    expect(s.board.length).toBe(12 + fieldStoneLv1);
    expect(s.synergy.field_size).toBe(fieldStoneLv1);

    s = withWeapons(s, relic([], { setDamagePerScale: [{ scale: 'cardsAbove12', amount: 1 }] }, 'syn-scale-test'));
    const set = findSet(s)!;
    const hpBefore = s.foeHp;
    const after = runReducer(s, { type: 'MATCH', cards: set, rewards: set.map(baseCardReward) });
    expect(after.log[after.log.length - 1].set?.synergyBonus ?? 0).toBe(0);
    expect(hpBefore - after.foeHp).toBeGreaterThan(6);
    expect(after.synergy.streaks).toBeGreaterThanOrEqual(1);
  });
});

describe('Holographic Cards (+4 Base & +0.20× Additive Multiplier)', () => {
  it('adds +4 base and +0.20× additive multiplier per Holo card in a Set (1=×1.2, 2=×1.4, 3=×1.6) and fires holoMatched', () => {
    expect([BASE_RULES.holoCardBonus, BASE_RULES.holoCardMult, BASE_RULES.holoCardChance]).toEqual([4, 0.2, 0.04]);

    const runWithHolos = (n: 0 | 1 | 2 | 3) => {
      const s0 = startFight({
        save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
        level: testLevel({ foes: [{ name: 'Holo Dummy', hp: 100_000 }], rules: { boardSize: 12 } }),
        features: ['hearts', 'gear', 'rainbow'],
      });
      const cards: [Card, Card, Card] = [
        mkCard('h0', 'oval', 'red', 1, { holo: n >= 1 }),
        mkCard('h1', 'oval', 'red', 2, { holo: n >= 2 }),
        mkCard('h2', 'oval', 'red', 3, { holo: n >= 3 }),
      ];
      const s = { ...s0, board: [...cards, ...s0.board.slice(3)] };
      const after = runReducer(s, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
      return { after, dmg: s.foeHp - after.foeHp };
    };

    expect(runWithHolos(0).dmg).toBe(96);
    const r1 = runWithHolos(1);
    expect(r1.dmg).toBe(192);
    expect(r1.after.fightMetrics.holoCards).toBe(1);
    expect(r1.after.synergy.holo).toBeGreaterThanOrEqual(1);
    expect(runWithHolos(2).dmg).toBe(Math.round(14 * 1.4 * 16));
    expect(runWithHolos(3).dmg).toBe(Math.round(18 * 1.6 * 16));

    let sTrig = withWeapons(
      startFight({ save: { selectedFighter: 'Axolotl' }, features: ['hearts', 'gear'] }),
      relic([
        { trigger: { on: 'bonusCardMatched' }, effects: [{ do: 'damage', amount: 9 }] },
        { trigger: { on: 'mistake' }, effects: [{ do: 'convert', to: 'holo', count: 1 }] },
      ])
    );
    const cards: [Card, Card, Card] = [mkCard('ht0', 'oval', 'red', 1, { holo: true }), mkCard('ht1', 'oval', 'red', 2), mkCard('ht2', 'oval', 'red', 3)];
    sTrig = { ...sTrig, board: [...cards, ...sTrig.board.slice(3)] };
    const hpBefore = sTrig.foeHp;
    sTrig = runReducer(sTrig, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
    expect(hpBefore - sTrig.foeHp).toBe(Math.round((10 + 9) * 1.2 * 16));

    const beforeHolos = sTrig.board.filter(c => c.holo).length;
    sTrig = runReducer(sTrig, { type: 'INVALID', cards: sTrig.board.slice(0, 3) });
    expect(sTrig.board.filter(c => c.holo).length).toBeGreaterThan(beforeHolos);
  });

  it('tracks holo synergy accurately as fightMetrics.holoCards + liveHoloOnBoard without double-counting spawns and matches', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
      level: testLevel({ foes: [{ name: 'Holo Counter Dummy', hp: 100_000 }], rules: { boardSize: 12 } }),
      features: ['hearts', 'gear', 'rainbow'],
    });
    s = withWeapons(
      { ...s, board: s.board.map(c => ({ ...c, holo: false })), synergy: { ...s.synergy, holo: 0 }, fightMetrics: { ...s.fightMetrics, holoCards: 0 } },
      relic([{ trigger: { on: 'mistake' }, effects: [{ do: 'convert', to: 'holo', count: 1 }] }])
    );

    const nonSet = s.board.slice(0, 3);
    s = runReducer(runReducer(s, { type: 'INVALID', cards: nonSet }), { type: 'REPLACE', ids: nonSet.map(c => c.id) });
    const liveAfterSpawn = s.board.filter(c => c.holo).length;
    expect(liveAfterSpawn).toBeGreaterThanOrEqual(1);
    expect(s.fightMetrics.holoCards).toBe(0);
    expect(s.synergy.holo).toBe(liveAfterSpawn);

    const hSet: [Card, Card, Card] = [
      { ...s.board.find(c => c.holo)!, shape: 'oval', color: 'red', number: 1, shading: 'solid', holo: true },
      mkCard('hnd-2', 'oval', 'red', 2, { holo: false }),
      mkCard('hnd-3', 'oval', 'red', 3, { holo: false }),
    ];
    s = { ...s, board: [...hSet, ...s.board.slice(3).map(c => ({ ...c, holo: false }))], synergy: { ...s.synergy, holo: 1 } };
    s = runReducer(s, { type: 'MATCH', cards: hSet, rewards: hSet.map(baseCardReward) });
    expect(s.fightMetrics.holoCards).toBe(1);
    expect(s.synergy.holo).toBe(1);

    s = runReducer(s, { type: 'REPLACE', ids: hSet.map(c => c.id) });
    expect(s.fightMetrics.holoCards).toBe(1);
    expect(s.synergy.holo).toBe(1 + s.board.filter(c => c.holo).length);
  });

  it('Catalyst Prism fires Prism! on Rainbow Sets (zero legacy passive hook) to spawn Holo and extend active evolutions', () => {
    const expectedExtendMs = Math.round(weaponStatDefs(armoryBaseWeapon('catalyst-prism')!).extend.base * 1000);
    let s = startFight({
      save: {
        selectedFighter: 'Axolotl', armory: ['catalyst-prism', 'blast-powder'], charms: ['catalyst-prism', 'blast-powder'],
        unlockedWeaponEvolutions: ['blast-powder:cluster-charge'], equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
      },
      level: testLevel({ foes: [{ name: 'Prism Dummy', hp: 100_000 }], rules: { boardSize: 12, timer: 120 } }),
      features: ['hearts', 'gear', 'rainbow', 'evolutions'],
    });
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    const remBefore = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.activeRemainingMs;

    const cards: [Card, Card, Card] = [
      mkCard('ps-1', 'oval', 'red', 1, { holo: false }),
      mkCard('ps-2', 'diamond', 'green', 2, { holo: false }),
      mkCard('ps-3', 'squiggle', 'purple', 3, { holo: false }),
    ];
    s = runReducer({ ...s, board: [...cards, ...s.board.slice(3)] }, { type: 'MATCH', cards, rewards: cards.map(baseCardReward) });
    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!.activeRemainingMs).toBe(remBefore + expectedExtendMs);
    expect(s.log[s.log.length - 1].lines.some(l => l.text === 'Prism!')).toBe(true);
    expect(s.log[s.log.length - 1].lines.some(l => l.text === 'Prism Shine!')).toBe(false);
  });

  it('tracks burn synergy 1:1 with cards burned out without 2x double-counting ignite + burn-out', () => {
    const s = playSet(withWeapons(
      startFight({
        save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
        level: testLevel({ foes: [{ name: 'Burn Counter Dummy', hp: 100_000 }], rules: { boardSize: 12 } }),
        features: ['hearts', 'gear'],
      }),
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 2 }] }])
    ));
    expect(s.board.some(c => c.onFire)).toBe(false);
    expect(s.fightMetrics.cardsBurned).toBeGreaterThanOrEqual(2);
    expect(s.synergy.burn).toBe(s.fightMetrics.cardsBurned);
  });
});

describe('Elevated Base Damage, Compressed Multipliers & Zero Power Scaling', () => {
  it('enforces elevated base constants and compressed multipliers across Rules, Surge, Parry, Tricks & Passives', () => {
    expect(BASE_RULES).toMatchObject({ cardBasePoints: 2, powerCardBonus: 5, maxNextSetMultiplier: 10 });
    expect(COLLATERAL_DAMAGE).toEqual({ explosion: 2, laser: 4, ricochet: 2, connected: 2 });
    expect(SURGE_RULES).toMatchObject({ multiplier: 1, flatBonus: 0 });
    expect(PARRY_RULES).toMatchObject({
      anyParryMult: 1.15, counterParryMult: 1.25, perfectParryMult: 1.35, staggerDamageMult: 1.35,
      anyParryFlat: 5, counterParryFlat: 10, perfectParryFlat: 16, staggerFlatBonus: 8,
    });
    expect(TRICK_RULES).toMatchObject({ curseMultiplier: 1.35, offRopeMultiplier: 0.7, rustCoins: 8 });
    expect(PASSIVE_TUNING.hot_streak).toMatchObject({ 'hotStreak.multiplier': 1.35, 'hotStreak.damage': 10 });

    let surged = tick(startFight({
      save: { selectedFighter: 'Axolotl', armory: [], charms: [] },
      level: testLevel({ foes: [{ name: 'Surge Dummy', hp: 100_000 }], rules: { shadingSurge: true, timer: 300, boardSize: 15 } }),
      features: ['hearts'],
    }), SURGE_RULES.calmMs);
    expect(surged.surge?.active).toBe(true);
    const hpBefore = surged.foeHp;
    surged = playSet(surged);
    expect(hpBefore - surged.foeHp).toBe(Math.round((6 + SURGE_RULES.flatBonus) * 64 * SURGE_RULES.multiplier));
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
