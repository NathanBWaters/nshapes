/**
 * Comprehensive verification suite for the canonical match taxonomy,
 * global "set" -> "match" sweep, WeaponExplainer cleanups, fightLog Cairn/Piñata fix,
 * coin-card noGear gating, 3-goal StarRule & Pinatas challenge, COOP_SYNC_TIME,
 * and glass.lockOneHp guards.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import type { Card, CardReward } from '@/types';
import {
  isAllUniqueMatch,
  isAscendingMatch,
  isGeoMatch,
  isRainbow,
  isRainbowMatch,
  matchTypesOf,
  primaryMatchLabel,
} from '@/adventure/engine/sets';
import { computeStars, createRun, runReducer } from '@/adventure/engine/run';
import {
  challengeCount,
  describeChallengeDef,
  evaluateChallenge,
  explainStarBreakdown,
  starGoals,
} from '@/adventure/engine/challenges';
import { logCard } from '@/adventure/engine/fightLog';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { WEAPON_GUIDE } from '@/adventure/data/weaponGuide';
import { WEAPON_GROWTH } from '@/adventure/data/weaponGrowth';
import { MECHANICS } from '@/adventure/data/mechanics';
import { BOUNTIES } from '@/adventure/data/bounties';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import { evaluateTripleTraits, shouldShowDamageNumbers } from '@/adventure/coach';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import TraitChecks from '@/adventure/components/TraitChecks';
import { ALL_FEATURES, relic, startFight, testLevel, withWeapons } from './testUtils/adventureFight';

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

const baseCardReward = (c: Card): CardReward => ({
  cardId: c.id,
  points: 2 + (c.bonusPoints ?? 0),
});

const card = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'] = 1,
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

describe('Canonical Match Definitions (Rainbow, All Unique, Geo, Ascending)', () => {
  const A2 = ['shape', 'color'] as const;
  const A3 = ['shape', 'color', 'number'] as const;

  it('classifies Rainbow Match as all different colors even when shapes and numbers match', () => {
    const sameShapeDiffColors = [
      card('c1', 'oval', 'red', 1),
      card('c2', 'oval', 'green', 1),
      card('c3', 'oval', 'purple', 1),
    ];
    expect(isRainbowMatch(sameShapeDiffColors, A3)).toBe(true);
    expect(isRainbow(sameShapeDiffColors, A3)).toBe(true);
    expect(isAllUniqueMatch(sameShapeDiffColors, A3)).toBe(false);
    expect(isGeoMatch(sameShapeDiffColors, A3)).toBe(false);
    expect(isAscendingMatch(sameShapeDiffColors, A3)).toBe(false);
    expect(matchTypesOf(sameShapeDiffColors, A3)).toEqual(['rainbow']);
    expect(primaryMatchLabel(sameShapeDiffColors, A3)).toBe('Rainbow Match');
  });

  it('classifies Geo Match (all different shapes) and Ascending Match (all different numbers, only when number is active)', () => {
    const geo2 = [
      card('g1', 'oval', 'red', 1),
      card('g2', 'diamond', 'red', 2),
      card('g3', 'squiggle', 'red', 3),
    ];
    expect(isGeoMatch(geo2, A2)).toBe(true);
    expect(isRainbowMatch(geo2, A2)).toBe(false);
    // Ascending Match NEVER triggers on 2-trait boards like 1-1!
    expect(isAscendingMatch(geo2, A2)).toBe(false);
    expect(matchTypesOf(geo2, A2)).toEqual(['geo']);
    expect(primaryMatchLabel(geo2, A2)).toBe('Geo Match');

    // On 3-trait boards, same color + same shape + 1-2-3 is Ascending Match!
    const asc3 = [
      card('n1', 'oval', 'red', 1),
      card('n2', 'oval', 'red', 2),
      card('n3', 'oval', 'red', 3),
    ];
    expect(isAscendingMatch(asc3, A3)).toBe(true);
    expect(isRainbowMatch(asc3, A3)).toBe(false);
    expect(isGeoMatch(asc3, A3)).toBe(false);
    expect(isAllUniqueMatch(asc3, A3)).toBe(false);
    expect(primaryMatchLabel(asc3, A3)).toBe('Ascending Match');
  });

  it('classifies All Unique Match as all active traits different on 2-trait and 3-trait boards', () => {
    const unique2 = [
      card('u1', 'oval', 'red', 1),
      card('u2', 'diamond', 'green', 1),
      card('u3', 'squiggle', 'purple', 1),
    ];
    expect(isAllUniqueMatch(unique2, A2)).toBe(true);
    expect(isAllUniqueMatch(unique2, A3)).toBe(false);
    expect(isAllUniqueMatch(unique2, A3, ['number'])).toBe(true);
    expect(primaryMatchLabel(unique2, A2)).toBe('All Unique Match');
    expect(primaryMatchLabel(unique2, A3)).toBe('Rainbow Match');

    const unique3 = [
      card('x1', 'oval', 'red', 1),
      card('x2', 'diamond', 'green', 2),
      card('x3', 'squiggle', 'purple', 3),
    ];
    expect(isAllUniqueMatch(unique3, A3)).toBe(true);
    expect(isRainbowMatch(unique3, A3)).toBe(true);
    expect(isGeoMatch(unique3, A3)).toBe(true);
    expect(isAscendingMatch(unique3, A3)).toBe(true);
    expect(primaryMatchLabel(unique3, A3)).toBe('All Unique Match');
  });

  it('triggers Rainbow Charm on all-different colors without incrementing allDifferentMatches when shape/number repeat', () => {
    const charm = getArmoryWeapon('rainbow-charm')!;
    let s = withWeapons(startFight({ save: { selectedFighter: 'Axolotl' }, features: ALL_FEATURES }), charm);
    const rainbowOnly = [
      card('r1', 'oval', 'red', 1),
      card('r2', 'oval', 'green', 1),
      card('r3', 'oval', 'purple', 1),
    ];
    s = { ...s, board: [...rainbowOnly, ...s.board.slice(3)] };
    const after = runReducer(s, { type: 'MATCH', cards: rainbowOnly, rewards: rainbowOnly.map(baseCardReward) });

    // Rainbow Charm fired (+5 flat & ×1.3) -> (6 + 5) * 1.3 = 14.3 -> 14
    expect(after.totalDamage).toBeGreaterThan(6);
    expect(after.fightMetrics.rainbows).toBe(1);
    expect(after.roundStats.allDifferentMatches).toBe(0);
    expect(after.lastSetIgnition?.math.matchType).toBe('Rainbow Match');
  });
});

describe('fightLog Mark: Piñata bug fix', () => {
  it('never tags Cairn Turtle stacks as Mark: Piñata and omits Mark: Piñata on unpaid 1st Sticky hit', () => {
    const cairn = card('ct1', 'oval', 'red', 1, { cairnTier: 2, bounty: 30, health: 2 });
    const cairnLogged = logCard(cairn, null, { paidPinataIds: new Set(['ct1']) });
    expect(cairnLogged.tags).toContain('Cairn T2');
    expect(cairnLogged.tags.some(t => t.includes('Piñata'))).toBe(false);

    const stickyPinata = card('p1', 'oval', 'red', 1, { bounty: 14, health: 2 });
    // 1st hit: Sticky resists -> NOT in paidPinataIds -> zero Piñata damage -> no Mark: Piñata tag
    const firstHit = logCard(stickyPinata, null, { paidPinataIds: new Set() });
    expect(firstHit.tags).toContain('Sticky 2');
    expect(firstHit.tags.some(t => t.includes('Piñata'))).toBe(false);

    // Breaking hit: in paidPinataIds -> Mark: Piñata +14 logged
    const breakHit = logCard(card('p1', 'oval', 'red', 1, { bounty: 14, health: 1 }), null, {
      paidPinataIds: new Set(['p1']),
    });
    expect(breakHit.tags).toContain('Mark: Piñata +14');
  });

  it('logs zero Mark: Piñata on actual reducer 1st Sticky hit and logs it on the 2nd breaking hit', () => {
    let s = startFight({ save: { selectedFighter: 'Axolotl' }, features: ALL_FEATURES });
    const triple = [
      card('sp1', 'oval', 'red', 1, { bounty: 14, health: 2 }),
      card('sp2', 'oval', 'green', 1),
      card('sp3', 'oval', 'purple', 1),
    ];
    s = { ...s, board: [...triple, ...s.board.slice(3)] };

    // 1st match: Sticky Piñata resists, pays 0 Piñata damage
    const after1 = runReducer(s, { type: 'MATCH', cards: triple, rewards: triple.map(baseCardReward) });
    const entry1 = after1.log[after1.log.length - 1];
    expect(entry1.cards?.[0].tags.some(t => t.includes('Piñata'))).toBe(false);
    expect(after1.pinatasMatched).toBe(1);

    // Replace non-sticky cards & match the now health-1 Piñata to crack it open
    const afterRep = runReducer(after1, { type: 'REPLACE', ids: triple.map(c => c.id) });
    const crackedPinata = afterRep.board.find(c => c.id === 'sp1')!;
    expect(crackedPinata.health ?? 1).toBe(1);
    const triple2 = [
      crackedPinata,
      card('sp4', 'oval', 'green', 1),
      card('sp5', 'oval', 'purple', 1),
    ];
    const s2 = { ...afterRep, board: [crackedPinata, triple2[1], triple2[2], ...afterRep.board.slice(3)] };
    const after2 = runReducer(s2, { type: 'MATCH', cards: triple2, rewards: triple2.map(baseCardReward) });
    const entry2 = after2.log[after2.log.length - 1];
    expect(entry2.cards?.[0].tags).toContain('Mark: Piñata +14');
    expect(after2.pinatasMatched).toBe(2);
  });
});

describe('Coin card gating, 3-goal StarRule, Pinatas challenge, COOP_SYNC_TIME, and glass.lockOneHp', () => {
  it('never spawns +3¢ coin cards without gear (bare 1-1) but allows them on replay once coins+gear are enabled', () => {
    const lvl11 = getLevel('1-1');
    for (let seed = 1; seed <= 25; seed++) {
      const bareRun = createRun(lvl11, createNewSave(), { seed, features: new Set(['coins']) });
      expect(bareRun.board.every(c => (c.bonusMoney ?? 0) === 0)).toBe(true);
    }
    // Replaying 1-1 after unlocking gear + coins allows natural coin card spawns
    let sawReplayCoin = false;
    for (let seed = 1; seed <= 30; seed++) {
      const replayRun = createRun(lvl11, createNewSave(), { seed, features: new Set(['coins', 'gear']) });
      if (replayRun.board.some(c => (c.bonusMoney ?? 0) > 0)) {
        sawReplayCoin = true;
        break;
      }
    }
    expect(sawReplayCoin).toBe(true);
  });

  it('supports pinatas challenge and 3-goal StarRule across computeStars, starGoals, and explainStarBreakdown', () => {
    const level = testLevel({
      foes: [{ name: 'Bramble Boar', hp: 100 }],
      starRule: {
        kind: 'goals',
        star2: { kind: 'colorSets', color: 'red', n: 2 },
        star3: { kind: 'pinatas', n: 2 },
      },
      challenge: { kind: 'pinatas', n: 2 },
    });
    expect(describeChallengeDef({ kind: 'pinatas', n: 2 })).toBe('Match 2 Piñatas');
    expect(starGoals(level, 'Bramble Boar')).toEqual([
      'Beat Bramble Boar',
      'Make 2 all-orange matches',
      'Match 2 Piñatas',
    ]);

    const base = startFight({ level });
    // Expiry without defeating the foe on starRule.kind === 'goals' is a loss with 0 stars (matches breakdown!)
    const timeExpired = runReducer(
      { ...base, timeLeft: 1, foeHp: 50 },
      { type: 'TICK', ms: 2000 }
    );
    expect(timeExpired.status).toBe('lost');
    expect(computeStars(timeExpired)).toBe(0);
    expect(explainStarBreakdown(level, timeExpired, computeStars(timeExpired)).filter(r => r.earned).length).toBe(0);

    const movesCardTriple = [
      card('m1', 'oval', 'red', 1),
      card('m2', 'oval', 'green', 1),
      card('m3', 'oval', 'purple', 1),
    ];
    const movesExpired = runReducer(
      { ...base, movesLeft: 1, timeLeft: null, foeHp: 50_000, foeMaxHp: 50_000, board: [...movesCardTriple, ...base.board.slice(3)] },
      { type: 'MATCH', cards: movesCardTriple, rewards: movesCardTriple.map(baseCardReward) }
    );
    expect(movesExpired.status).toBe('lost');
    expect(computeStars(movesExpired)).toBe(0);
    expect(explainStarBreakdown(level, movesExpired, computeStars(movesExpired)).filter(r => r.earned).length).toBe(0);

    const survivedOverride = { ...base, status: 'won' as const, endReason: 'survived' as const, foeHp: 50, pinatasMatched: 2 };
    expect(computeStars(survivedOverride)).toBe(0);
    expect(explainStarBreakdown(level, survivedOverride, computeStars(survivedOverride)).filter(r => r.earned).length).toBe(0);

    const oneStar = { ...base, status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, pinatasMatched: 0 };
    expect(computeStars(oneStar)).toBe(1);
    expect(explainStarBreakdown(level, oneStar, computeStars(oneStar)).filter(r => r.earned).length).toBe(1);

    const twoStars = { ...oneStar, pinatasMatched: 2 };
    expect(challengeCount(twoStars, { kind: 'pinatas', n: 2 })).toBe(2);
    expect(evaluateChallenge(twoStars, { kind: 'pinatas', n: 2 }).met).toBe(true);
    expect(computeStars(twoStars)).toBe(2);
    expect(explainStarBreakdown(level, twoStars, computeStars(twoStars)).filter(r => r.earned).length).toBe(2);

    const threeStars = { ...twoStars, colorSets: { ...twoStars.colorSets, red: 2 } };
    expect(computeStars(threeStars)).toBe(3);
    expect(explainStarBreakdown(level, threeStars, computeStars(threeStars)).filter(r => r.earned).length).toBe(3);

    const rows = explainStarBreakdown(level, twoStars, 2);
    expect(rows[0].earned).toBe(true);
    expect(rows[1].earned).toBe(false);
    expect(rows[2].earned).toBe(true);
  });

  it('handles COOP_SYNC_TIME cleanly on co-op runs and ignores it in solo mode', () => {
    const solo = startFight({ level: testLevel({ rules: { timer: 60 } }) });
    const soloNext = runReducer(solo, { type: 'COOP_SYNC_TIME', timeLeft: 12 });
    expect(soloNext.timeLeft).toBe(60);

    const coop = createRun(testLevel({ rules: { timer: 60 } }), createNewSave(), {
      seed: 7,
      overrides: { isCoop: true },
    });
    const synced = runReducer(coop, { type: 'COOP_SYNC_TIME', timeLeft: 25, timeCap: 90 });
    expect(synced.timeLeft).toBe(25);
    expect(synced.timeCap).toBe(90);

    const expired = runReducer(synced, { type: 'COOP_SYNC_TIME', timeLeft: 0 });
    expect(expired.timeLeft).toBe(0);
    expect(expired.status).toBe('won');
    expect(expired.endReason).toBe('survived');
  });

  it('prevents emptyHeart and bankSoul from raising maxHearts when glass.lockOneHp is active', () => {
    const lockRelic = relic(
      [
        { trigger: { on: 'set' }, effects: [{ do: 'emptyHeart', amount: 1, fill: true }] },
        { trigger: { on: 'set' }, effects: [{ do: 'bankSoul', triggerAt: 1 }] },
      ],
      { passiveTuning: { 'glass.lockOneHp': 1 } },
      'glass-lock-test'
    );
    let s = withWeapons(startFight({ features: ALL_FEATURES }), lockRelic);
    s = { ...s, hearts: 1, maxHearts: 1 };
    const set = [s.board[0], s.board[1], s.board[2]];
    const triple = [
      card('gl1', 'oval', 'red', 1),
      card('gl2', 'oval', 'green', 1),
      card('gl3', 'oval', 'purple', 1),
    ];
    s = { ...s, board: [...triple, ...s.board.slice(set.length)] };
    const after = runReducer(s, { type: 'MATCH', cards: triple, rewards: triple.map(baseCardReward) });
    expect(after.maxHearts).toBe(1);
    expect(after.hearts).toBe(1);
  });
});

describe('WeaponExplainer, Amplifier Coil, TraitChecks, and global terminology sweep', () => {
  it('removes Hunt/Luck/Gamble pills and completely hides evolutions when evolutionMode="none"', () => {
    const coil = getArmoryWeapon('amplifier-coil')!;
    expect(coil.description).toMatch(/double ANY next weapon trigger/i);
    expect(coil.description).toMatch(/Echo Stone/i);
    expect(WEAPON_GUIDE['amplifier-coil'].tip).toMatch(/Echo Stone/i);

    const view = render(<WeaponExplainer weapon={coil} defaultOpen evolutionMode="none" />);
    expect(view.queryByText('LUCK')).toBeNull();
    expect(view.queryByText('HUNT')).toBeNull();
    expect(view.queryByText('GAMBLE')).toBeNull();
    expect(view.queryByText(/Evolution/i)).toBeNull();
    view.unmount();
  });

  it('renders canonical match labels in TraitChecks without breaking trait testIDs or showing Ascending on 1-1', () => {
    const unique2 = [
      card('t1', 'oval', 'red', 1),
      card('t2', 'diamond', 'green', 1),
      card('t3', 'squiggle', 'purple', 1),
    ];
    const pills2 = evaluateTripleTraits(unique2, ['shape', 'color']);
    const vUnique = render(<TraitChecks attributes={['shape', 'color']} checks={pills2} />);
    expect(vUnique.getByText(/ALL UNIQUE MATCH/)).toBeTruthy();
    expect(vUnique.queryByText(/ASCENDING/)).toBeNull();
    vUnique.unmount();

    const asc3 = [
      card('t4', 'oval', 'red', 1),
      card('t5', 'oval', 'red', 2),
      card('t6', 'oval', 'red', 3),
    ];
    const pills3 = evaluateTripleTraits(asc3, ['shape', 'color', 'number']);
    const vAsc = render(<TraitChecks attributes={['shape', 'color', 'number']} checks={pills3} />);
    expect(vAsc.getByTestId('coach-trait-number')).toBeTruthy();
    expect(vAsc.getByText(/ASCENDING/)).toBeTruthy();
    vAsc.unmount();
  });

  it('gates damage equation chrome off on first-time bare 1-1 and adds golden_mole mechanic', () => {
    const fresh = createNewSave();
    expect(shouldShowDamageNumbers(getLevel('1-1'), fresh)).toBe(false);
    expect(shouldShowDamageNumbers(getLevel('1-1'), { ...fresh, stars: { '1-1': 1 } })).toBe(true);
    expect(shouldShowDamageNumbers(getLevel('1-2'), fresh)).toBe(true);

    expect(MECHANICS.golden_mole).toBeDefined();
    expect(MECHANICS.golden_mole.icon).toBe('caro-asercion/mole');
    expect(MECHANICS.coins.body.join(' ')).not.toContain('1-8');
  });

  it('contains zero player-facing "Set"/"Sets" match jargon across weapons, guides, growth, mechanics, and bounties', () => {
    const checkNoSet = (label: string, text: string) => {
      // Allow English verb phrases like "set off" or "set on fire"
      const scrubbed = text.replace(/\bsets?\s+(on fire|off|to|the|your|up)\b/gi, '');
      expect({ label, hasSet: /\bSets?\b/.test(scrubbed), text }).toEqual({ label, hasSet: false, text });
    };

    for (const w of ADVENTURE_WEAPONS) {
      checkNoSet(`weapon:${w.id}:desc`, w.description);
      checkNoSet(`weapon:${w.id}:short`, w.shortDescription);
    }
    for (const [id, g] of Object.entries(WEAPON_GUIDE)) {
      checkNoSet(`guide:${id}:tip`, g.tip);
      if (g.look) checkNoSet(`guide:${id}:look`, g.look.text);
    }
    for (const [id, defs] of Object.entries(WEAPON_GROWTH)) {
      defs.forEach((d, idx) => {
        checkNoSet(`growth:${id}#${idx}:look`, d.look);
        checkNoSet(`growth:${id}#${idx}:gives`, d.gives);
      });
    }
    for (const [id, m] of Object.entries(MECHANICS)) {
      checkNoSet(`mechanic:${id}:title`, m.title);
      checkNoSet(`mechanic:${id}:tagline`, m.tagline);
      if (m.coach) checkNoSet(`mechanic:${id}:coach`, m.coach);
      m.body.forEach((p, idx) => checkNoSet(`mechanic:${id}:body#${idx}`, p));
    }
    for (const b of BOUNTIES) {
      checkNoSet(`bounty:${b.id}`, b.description);
    }
  });
});
