/**
 * Focused regression suite for the Grandma-Friendly UX & Clarity Overhaul:
 * - All Armory & shared weapon base percentages sit on clean 5% steps.
 * - Battle labels (`battleLabels.ts`) format cleanly without raw "1-2" range confusion.
 * - World 1–2 starting hearts (3), W1 reward swaps (1-3 Piñata, 1-4 Mending Charm, 1-7 Rally Horn),
 *   and skill-based 3-star goals (`shapeSets` on 1-4, `diffNumberSets` on 1-5).
 * - Sunny Gecko flips face-down card back on any valid match (never on a timer).
 * - 1-1 highlights Set 1 only (15s rescue on Sets 2–3), 1-4 caps assists at 2, 1-5+ returns [].
 * - UnlockReveal uses MotionModal (orientation-safe) and gates Bounties notice on bountiesUnlocked.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  formatBattleShort,
  formatBattleTitle,
  formatNodeBadge,
  formatVsFoe,
} from '@/adventure/battleLabels';
import {
  ASSIST_RULES,
} from '@/adventure/data/rules';
import {
  MAX_LEVEL_1_4_ASSISTS,
  assistCapFor,
  assistStepsFor,
  computeLiveGuidance,
} from '@/adventure/coach';
import { ADVENTURE_WEAPONS } from '@/adventure/data/adventureWeapons';
import { ADVENTURE_TUNING } from '@/adventure/data/weaponTuning';
import { getLevel } from '@/adventure/data/levels';
import { starRewards } from '@/adventure/data/rewards';
import { challengeProgress } from '@/adventure/engine/challenges';
import { createRun, runReducer } from '@/adventure/engine/run';
import { createNewSave } from '@/adventure/progress';
import { WEAPONS } from '@/utils/gameDefinitions';
import { createSunnyGecko } from '@/utils/enemies/tier1/sunnyGecko';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import type { Card } from '@/types';

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` }),
    Icon: ({ name }: { name: string }) => ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { id: string } }) =>
      ReactActual.createElement(View, { testID: `weapon-avatar-${weapon.id}` }),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string }) =>
      ReactActual.createElement(View, { testID: `fighter-avatar-${character}` }),
  };
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

const isChanceKey = (key: string): boolean => /chance|pct|percent|rate/i.test(key);

describe('Grandma-Friendly UX & Clarity Overhaul invariants', () => {
  it('keeps every Armory and shared weapon base percentage on a clean multiple of 5', () => {
    const violations: string[] = [];

    for (const [id, tuning] of Object.entries(ADVENTURE_TUNING)) {
      for (const [key, val] of Object.entries(tuning.effects ?? {})) {
        if (isChanceKey(key) && val % 5 !== 0) {
          violations.push(`ADVENTURE_TUNING.${id}.effects.${key}=${val}`);
        }
      }
      for (const [key, stat] of Object.entries(tuning.extra ?? {})) {
        if (stat.unit === '%' && stat.base % 5 !== 0) {
          violations.push(`ADVENTURE_TUNING.${id}.extra.${key}.base=${stat.base}`);
        }
      }
    }

    for (const w of ADVENTURE_WEAPONS) {
      for (const [key, stat] of Object.entries(w.stats ?? {})) {
        if (stat.unit === '%' && stat.base % 5 !== 0) {
          violations.push(`ADVENTURE_WEAPONS.${w.id}.stats.${key}.base=${stat.base}`);
        }
      }
    }

    for (const w of WEAPONS) {
      for (const [key, val] of Object.entries(w.effects ?? {})) {
        if (typeof val === 'number' && isChanceKey(key) && val % 5 !== 0) {
          violations.push(`WEAPONS.${w.id}.effects.${key}=${val}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('formats battle titles, short names, foe headers, and map badges cleanly in battleLabels', () => {
    expect(formatBattleTitle('1-2')).toBe('World 1 · Battle 2');
    expect(formatBattleTitle('1-4D')).toBe('Practice Arena');
    expect(formatBattleTitle('1-5F')).toBe('World 1 · Bonus Battle');

    expect(formatBattleShort('1-2')).toBe('Battle 2');
    expect(formatBattleShort('1-4D')).toBe('Practice');
    expect(formatBattleShort('1-5F')).toBe('Bonus Battle');

    expect(formatVsFoe('Prickle')).toBe('vs Prickle');
    expect(formatVsFoe('Training Dummy', true)).toBe('Practice · Training Dummy');

    expect(formatNodeBadge('1-2')).toBe('2');
    expect(formatNodeBadge('1-4D')).toBe('Practice');
    expect(formatNodeBadge('1-5F')).toBe('Bonus');
  });

  it('sets 3 starting hearts across early battles, swaps 1-3/1-4 rewards, and tracks shapeSets & diffNumberSets challenges', () => {
    for (const id of ['1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-5F', '1-4D', '2-1', '2-2', '2-3']) {
      expect(getLevel(id).rules.hearts).toBe(3);
    }
    expect(starRewards(getLevel('1-1'))[0]).toMatchObject({ weapons: ['blast-powder', 'snowball'] });
    expect(starRewards(getLevel('1-2'))[0]).toMatchObject({ weapons: ['magnet'] });
    expect(starRewards(getLevel('1-3'))[0]).toMatchObject({ weapons: ['life-vessel'] });
    expect(starRewards(getLevel('1-4'))[0]).toMatchObject({ weapons: ['prismatic-ray'] });
    expect(starRewards(getLevel('1-7'))[0]).toMatchObject({ weapons: ['bounty-poster'] });
    expect(getLevel('1-4').challenge).toMatchObject({ kind: 'shapeSets', shape: 'squiggle', n: 1 });
    expect(getLevel('1-5').challenge).toMatchObject({ kind: 'diffNumberSets', n: 2 });

    // shapeSets progress increments on matching shape Sets
    const lvl14 = getLevel('1-4');
    let run14 = createRun(lvl14, createNewSave(), { seed: 7 });
    const bolts: Card[] = [
      { ...run14.board[0], shape: 'squiggle', color: 'red', number: 1, shading: 'solid' },
      { ...run14.board[1], shape: 'squiggle', color: 'green', number: 1, shading: 'solid' },
      { ...run14.board[2], shape: 'squiggle', color: 'purple', number: 1, shading: 'solid' },
    ];
    run14 = { ...run14, board: [...bolts, ...run14.board.slice(3)] };
    run14 = runReducer(run14, { type: 'MATCH', cards: bolts, rewards: bolts.map(c => ({ cardId: c.id, points: 2, money: 0 })) });
    expect(run14.shapeSets?.squiggle).toBe(1);
    expect(challengeProgress(run14).met).toBe(true);
    expect(challengeProgress(run14).text).toContain('1/1');

    // diffNumberSets progress increments on 1-2-3 number Sets
    const lvl15 = getLevel('1-5');
    let run15 = createRun(lvl15, createNewSave(), { seed: 11 });
    const triad: Card[] = [
      { ...run15.board[0], shape: 'oval', color: 'red', number: 1, shading: 'solid' },
      { ...run15.board[1], shape: 'oval', color: 'red', number: 2, shading: 'solid' },
      { ...run15.board[2], shape: 'oval', color: 'red', number: 3, shading: 'solid' },
    ];
    run15 = { ...run15, board: [...triad, ...run15.board.slice(3)] };
    run15 = runReducer(run15, { type: 'MATCH', cards: triad, rewards: triad.map(c => ({ cardId: c.id, points: 2, money: 0 })) });
    expect(run15.fightMetrics.numberTriadSets).toBe(1);
    expect(challengeProgress(run15).text).toContain('1/2');
  });

  it('enforces Gecko match-flip, 1-1 single-Set highlight + 15s rescue, and 1-4 2-assist cap', () => {
    // Sunny Gecko flips back on valid match, never on elapsed time
    const gecko = createSunnyGecko();
    const board: Card[] = Array.from({ length: 9 }, (_, i) => ({
      id: `c-${i}`,
      shape: (['oval', 'diamond', 'squiggle'] as const)[i % 3],
      color: (['red', 'green', 'purple'] as const)[Math.floor(i / 3) % 3],
      number: 1,
      shading: 'solid',
      selected: false,
    }));
    gecko.onRoundStart(board);
    for (let i = 0; i < 3; i++) gecko.onValidMatch(board.slice(0, 3), board);
    const hop = gecko.onTick(100, board);
    const hiddenId = hop.cardModifications[0].cardId;
    const withHidden = board.map(c => (c.id === hiddenId ? { ...c, isFaceDown: true } : c));
    expect(gecko.onTick(10_000, withHidden).cardsToFlip ?? []).toEqual([]);
    expect(gecko.onValidMatch(withHidden.slice(0, 3), withHidden).cardsToFlip).toContain(hiddenId);

    // 1-1: opens unhighlighted on 1-trait Color Circles so players explore freely, then rescues after 15s quiet
    expect(ASSIST_RULES.firstLevel[0]).toBe(15);
    const run11 = createRun(getLevel('1-1'), createNewSave(), { seed: 42 });
    expect(run11.attributes).toEqual(['color']);
    expect(computeLiveGuidance(run11)!.glowIds).toHaveLength(0);
    const set2Quiet0 = { ...run11, matches: 1, elapsedMs: 1000, lastMatchAtMs: 1000 };
    expect(computeLiveGuidance(set2Quiet0)!.glowIds).toHaveLength(0);
    const set2Quiet15 = { ...run11, matches: 1, elapsedMs: 16_000, lastMatchAtMs: 1000 };
    expect(computeLiveGuidance(set2Quiet15)!.glowIds).toHaveLength(3);

    // 1-4 assist cap = 2, 1-5+ returns []
    expect(MAX_LEVEL_1_4_ASSISTS).toBe(2);
    expect(assistCapFor(getLevel('1-4'))).toBe(2);
    expect(assistStepsFor(getLevel('1-5'))).toEqual([]);
  });

  it('uses MotionModal in UnlockReveal and gates the Bounties notice strictly on save.bountiesUnlocked', () => {
    jest.useFakeTimers();
    try {
      const unlockSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/adventure/components/UnlockReveal.tsx'),
        'utf8'
      );
      expect(unlockSrc).toContain('MotionModal');
      expect(unlockSrc).not.toMatch(/<Modal\b/);

      const modalSrc = fs.readFileSync(
        path.resolve(__dirname, '../src/components/MotionModal.tsx'),
        'utf8'
      );
      expect(modalSrc).toContain('supportedOrientations');

      const noop = () => {};
      const locked = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'weapon', id: 'flint-spark', star: 2, firstWeapon: false }]}
            save={{ ...createNewSave(), bountiesUnlocked: false }}
            onUseFighter={noop}
            onEquipCharm={noop}
            onDone={noop}
          />
        )
      );
      fireEvent.press(locked.getByTestId('unlock-reveal'));
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(locked.queryByTestId('unlock-opens-bounties')).toBeNull();
      locked.unmount();

      const unlocked = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'weapon', id: 'flint-spark', star: 2, firstWeapon: false }]}
            save={{ ...createNewSave(), bountiesUnlocked: true }}
            onUseFighter={noop}
            onEquipCharm={noop}
            onDone={noop}
          />
        )
      );
      fireEvent.press(unlocked.getByTestId('unlock-reveal'));
      act(() => {
        jest.advanceTimersByTime(600);
      });
      expect(unlocked.getByTestId('unlock-opens-bounties')).toBeTruthy();
      unlocked.unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});
