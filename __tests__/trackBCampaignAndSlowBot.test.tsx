/**
 * Track B + A6 Campaign Rework, Early Fighter Complexity Gating, and
 * C5a/C5b ("Inexperienced Slow Non-RPG Player") Balance Cohort Guardrails.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  LEVELS,
  MAX_EXTERNAL_PRESSURES,
  externalPressuresOf,
  getLevel,
  isFinaleLevel,
} from '@/adventure/data/levels';
import { LEVEL_CHALLENGES } from '@/adventure/data/levelChallenges';
import { resolveParrySpec } from '@/adventure/data/parry';
import { MAP_KEYS, isWorld1RescueKey, lockedFightersForKey } from '@/adventure/data/mapKeys';
import {
  ADVANCED_FIGHTERS,
  BEGINNER_FRIENDLY_FIGHTERS,
  FIGHTER_COMPLEXITY_ORDER,
  isAdvancedFighter,
} from '@/adventure/data/fighters';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { BOUNTIES } from '@/adventure/data/bounties';
import { starRewards } from '@/adventure/data/rewards';
import { createNewSave, createSaveBefore } from '@/adventure/progress';
import {
  GUIDED_SLOW_LEARNER,
  INEXPERIENCED_SLOW_NON_RPG,
  baseThinkSecondsForTraits,
} from '@/adventure/engine/botProfiles';
import {
  gearUp,
  guidedSlowLearner,
  inexperiencedSlowNonRpg,
} from '@/adventure/engine/botBuilds';
import { evaluateCohort, evaluateSlowLearnerAudit, validateCampaignHpCurve } from '@/adventure/balance/tuner';
import FriendRescueModal from '@/adventure/components/FriendRescueModal';

jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioSpies());
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => <RNText>{character}</RNText> };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 44, bottom: 34, left: 0, right: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

describe('Track B — World 1 Power Fantasy & World 2 Eased On-Ramp', () => {
  it('reworks World 1 (1-4..1-10): no Face-Down on 1-4, Timing Counter debut at 1-8, early Evo before 1-10, ZERO Time Bombs in W1', () => {
    // 1-4 Boom Practice: joyful Power Upgrade Showcase without early Face-Down disruption
    const lvl14 = getLevel('1-4');
    expect(lvl14.foes[0].enemy).toBeUndefined();
    expect(resolveParrySpec(lvl14, lvl14.foes[0])).toBeNull();

    // 1-6 Rainbow Hunt, 1-7 Star Power, 1-5F Fox Den: no Timing Parry yet
    for (const id of ['1-6', '1-7', '1-5F']) {
      const l = getLevel(id);
      expect(resolveParrySpec(l, l.foes[0])).toBeNull();
    }

    // 1-8 Shiny Loot: gentle non-lethal Timing Counter debut + awards Blast Powder starter Evolution
    const lvl18 = getLevel('1-8');
    expect(resolveParrySpec(lvl18, lvl18.foes[0])).toMatchObject({
      counter: { kind: 'any' },
      penalty: 'glancing',
    });
    expect(lvl18.rewards.star1.evolution).toBe('blast-powder:cluster-charge');

    // 1-9 First Awakening & 1-10 Colander Clash: ZERO Time Bombs in World 1!
    const lvl19 = getLevel('1-9');
    const lvl110 = getLevel('1-10');
    expect(lvl19.name).toBe('First Awakening');
    expect(lvl19.rules.hazards?.timeBombs).toBeUndefined();
    expect(lvl110.rules.hazards?.timeBombs).toBeUndefined();
    expect(resolveParrySpec(lvl110, lvl110.foes[0])).toMatchObject({
      counter: { kind: 'any' },
      penalty: 'heart',
      penaltyAmount: 1,
    });
  });

  it('reorders World 2 with eased timers on 2-1..2-3, Manual Hints (2-3) BEFORE Time Bombs (2-4) & Snares (2-5), and preserves all branches & weapons', () => {
    // 2-1..2-3 eased timer on-ramp (>= 100s runtime clock after LONG_ROUNDS 1.25×)
    for (const id of ['2-1', '2-2', '2-3']) {
      const l = getLevel(id);
      expect(l.rules.timer).toBeGreaterThanOrEqual(100);
      expect(resolveParrySpec(l, l.foes[0])?.counter).toEqual({ kind: 'any' });
    }

    // Hints (2-3) strictly precede Time Bombs (2-4) and Snares (2-5)
    const lvl23 = getLevel('2-3');
    const lvl24 = getLevel('2-4');
    const lvl25 = getLevel('2-5');
    const lvl26 = getLevel('2-6');
    const lvl27 = getLevel('2-7');
    const lvl28 = getLevel('2-8');
    const lvl29 = getLevel('2-9');

    expect([lvl23.introduces, lvl23.rules.startingHints]).toEqual(['hints', 3]);
    expect([lvl24.name, lvl24.introduces, Boolean(lvl24.rules.hazards?.timeBombs)]).toEqual(['Fuse Woods', 'time_bombs', true]);
    expect([lvl25.name, lvl25.introduces, Boolean(lvl25.rules.hazards?.snares)]).toEqual(['Tangled Thicket', 'snares', true]);
    expect([lvl26.name, lvl26.introduces]).toEqual(['Power Up', 'power_cards']);
    expect(resolveParrySpec(lvl26, lvl26.foes[0])?.counter).toEqual({ kind: 'shape', shape: 'oval' });
    expect([lvl27.name, lvl27.introduces]).toEqual(['Junk Drawer', 'duds']);
    expect([lvl28.name, lvl28.introduces]).toEqual(['Lights Out', 'face_down']);
    expect([lvl29.name, lvl29.introduces]).toEqual(['Prism Rush', 'purity_chain']);

    // Side branches cleanly attached to valid parent challenges
    expect(getLevel('1-5F')).toMatchObject({ branchOf: '1-6', unlockChallengeId: '1-6:rainbow' });
    expect(getLevel('2-5C')).toMatchObject({ branchOf: '2-6', unlockChallengeId: '2-6:powered-up' });
    expect(getLevel('2-8B')).toMatchObject({ branchOf: '2-8', unlockChallengeId: '2-8:steady-hands' });
    expect(getLevel('2-9P')).toMatchObject({ branchOf: '2-9', unlockChallengeId: '2-9:almost-twins' });

    // Every non-finale stage respects <= 2 simultaneous external pressures & HP curve is clean
    for (const l of LEVELS) {
      if (!isFinaleLevel(l)) {
        expect(externalPressuresOf(l).length).toBeLessThanOrEqual(MAX_EXTERNAL_PRESSURES);
      }
      // Zero player-facing "Pink" in taunts, names, or challenge copy
      expect(l.name.toLowerCase()).not.toContain('pink');
      for (const f of l.foes) {
        if (f.taunt) expect(f.taunt.toLowerCase()).not.toContain('pink');
      }
      for (const ch of LEVEL_CHALLENGES[l.id] ?? []) {
        expect(ch.title.toLowerCase()).not.toContain('pink');
        expect(ch.description.toLowerCase()).not.toContain('pink');
      }
    }
    expect(validateCampaignHpCurve(LEVELS).violations).toEqual([]);

    // All 69 Armory weapons remain 100% reachable across campaign levels + bounties
    const reachableWeapons = new Set<string>();
    for (const l of LEVELS) {
      for (const r of starRewards(l)) for (const w of r.weapons ?? []) reachableWeapons.add(w);
    }
    for (const b of BOUNTIES) {
      for (const w of b.reward.weapons ?? []) reachableWeapons.add(w);
    }
    for (const wid of ALL_ARMORY_WEAPON_IDS) {
      expect(reachableWeapons.has(wid)).toBe(true);
    }
  });
});

describe('Early Fighter Complexity Gating (Beginner Protection)', () => {
  it('places all 5 intuitive starters before all 9 +/- advanced fighters and gates World 1 Rescue Keys', () => {
    expect(FIGHTER_COMPLEXITY_ORDER.slice(0, 5)).toEqual([...BEGINNER_FRIENDLY_FIGHTERS]);
    for (const name of FIGHTER_COMPLEXITY_ORDER.slice(5)) {
      expect(isAdvancedFighter(name)).toBe(true);
    }
    expect(ADVANCED_FIGHTERS.has('Plump Pig')).toBe(true);
    expect(ADVANCED_FIGHTERS.has('Bandit Raccoon')).toBe(true);
    expect(ADVANCED_FIGHTERS.has('Cairn Turtle')).toBe(true);

    const fresh = createNewSave();
    for (const key of MAP_KEYS.filter(isWorld1RescueKey)) {
      const offered = lockedFightersForKey(fresh, key).map(f => f.name);
      expect(offered).toEqual([...BEGINNER_FRIENDLY_FIGHTERS]);
      expect(offered).not.toContain('Plump Pig');
    }

    // World 2 Rescue Key surfaces advanced fighters with crisp ADVANCED badge in FriendRescueModal
    const w2View = render(
      wrap(
        <FriendRescueModal
          keyDef={MAP_KEYS[3]}
          save={createSaveBefore('2-4', { leaveKeysReady: true })}
          onRescue={() => {}}
          onUseFighter={() => {}}
          onClose={() => {}}
        />
      )
    );
    expect(w2View.getByTestId('rescue-advanced-badge-Plump Pig')).toBeTruthy();
    expect(w2View.getByTestId('rescue-advanced-badge-Bandit Raccoon')).toBeTruthy();
    expect(w2View.queryByTestId('rescue-advanced-badge-Sly Fox')).toBeNull();
    w2View.unmount();
  });
});

describe('C5a & C5b Inexperienced Slow Non-RPG Balance Cohorts', () => {
  it('calibrates C5a (9.5s 3T, σ=0.80, 0 Workshop) and C5b (8.5s 3T, σ=0.78, basic Workshop) accurately', () => {
    expect(baseThinkSecondsForTraits(INEXPERIENCED_SLOW_NON_RPG, 3)).toBeCloseTo(9.5, 2);
    expect(INEXPERIENCED_SLOW_NON_RPG).toMatchObject({
      baseReactionSec: 1.4,
      secondsPerAttribute: 2.7,
      findTimeSigma: 0.8,
      mistakeRate: 0.15,
      hintEagerness: 0.0,
      parryFocus: 0.35,
      searchCare: 0.1,
    });

    expect(baseThinkSecondsForTraits(GUIDED_SLOW_LEARNER, 3)).toBeCloseTo(8.5, 2);
    expect(GUIDED_SLOW_LEARNER).toMatchObject({
      findTimeSigma: 0.78,
      mistakeRate: 0.12,
      hintEagerness: 0.2,
    });

    // C5a never spends Workshop coins and stays on Orange Tabby + starter belt
    const c5aSpec = inexperiencedSlowNonRpg(getLevel('2-1'));
    const c5aGeared = gearUp(c5aSpec.save, c5aSpec.plan, 7);
    expect(c5aGeared.selectedFighter).toBe('Orange Tabby');
    expect(Object.values(c5aGeared.upgrades).every(v => !v)).toBe(true);

    // C5b invests legally into heavy_hitter / hourglass after the 1-3 Workshop tour
    const c5bSpec = guidedSlowLearner(getLevel('2-1'));
    const c5bGeared = gearUp(c5bSpec.save, c5bSpec.plan, 7);
    expect((c5bGeared.upgrades.heavy_hitter ?? 0) + (c5bGeared.upgrades.hourglass ?? 0)).toBeGreaterThan(0);
    expect(c5bGeared.upgrades.tough_hide ?? 0).toBe(0);
  });

  it('proves C5a clears World 1 (>=80%) & 2-1..2-3 with Tailwind (>=80%), and C5b clears World 1 (>=90%) & 2-1..2-3 standard (>=75%)', () => {
    const RUNS = 40;
    for (const id of ['1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10']) {
      const lvl = getLevel(id);
      const c5a = evaluateCohort(lvl, inexperiencedSlowNonRpg(lvl), RUNS, 51);
      const c5b = evaluateCohort(lvl, guidedSlowLearner(lvl), RUNS, 53);
      expect({ id, c5aKo: c5a.koRate }).toEqual({ id, c5aKo: expect.any(Number) });
      expect(c5a.koRate).toBeGreaterThanOrEqual(0.8);
      expect(c5b.koRate).toBeGreaterThanOrEqual(0.9);
    }

    for (const id of ['2-1', '2-2', '2-3']) {
      const lvl = getLevel(id);
      const audit = evaluateSlowLearnerAudit(lvl, RUNS);
      expect(audit.c5aTailwind.koRate).toBeGreaterThanOrEqual(0.8);
      expect(audit.c5b.koRate).toBeGreaterThanOrEqual(0.75);
    }
  }, 60_000);
});
