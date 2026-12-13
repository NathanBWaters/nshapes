/**
 * Unit & UI integration tests for:
 *  - [TP-19] Deterministic daily seeds, Daily Starfall Summit mutators, GSP-style
 *            percentile framing, spoiler-free Share Cards, and standardized URL routing
 */
import React from 'react';
import { act, render, cleanup } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Game from '@/components/Game';
import {
  buildAdventureShareUrl,
  buildSummitShareUrl,
  computeSummitRating,
  dailySeedFor,
  diffUtcDays,
  formatAdventureShareCard,
  getDailySummitConfig,
  isValidDateKey,
  parseNumericSeed,
  parseShareUrlParams,
  SUMMIT_DAILY_MUTATORS,
} from '@/adventure/dailySeed';
import { createNewSave } from '@/adventure/progress';
import { writeAdventureSave } from '@/adventure/save';
import { createRng } from '@/adventure/engine/rng';
import { weaponRole } from '@/adventure/data/weaponRoles';
import { createDailySpireRun, createSpireRun, rollSynergyWeapons } from '@/spire/engine/runState';
import { dailyMutatorModifiers } from '@/spire/data/dailyModifiers';
import { computeSpireRating, formatSpireShareCard } from '@/spire/engine/share';
import { loadSpireMeta, recordSpireRunEnd, resetSpireStorage } from '@/spire/save';
import { storage } from '@/utils/storage';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return {
    sfx: () => undefined,
    music: band,
    band,
    setMusicEnabled: () => undefined,
    setSfxOverride: () => undefined,
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}` }),
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 812 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const renderWrapped = async (ui: React.ReactElement) => {
  const screen = render(
    <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>
  );
  await act(async () => {
    await Promise.resolve();
  });
  return screen;
};

describe('[TP-19] Daily Seeds, Starfall Summit Daily Mutators, Share Cards & URL Routing', () => {
  beforeEach(() => {
    storage.clearAll();
    resetSpireStorage();
    writeAdventureSave(createNewSave());
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  describe('Deterministic Daily Seeds & Standardized Shareable URLs', () => {
    it('validates real UTC calendar dates and produces identical positive seeds per scope/date', () => {
      expect(isValidDateKey('2026-11-26')).toBe(true);
      expect(isValidDateKey('2024-02-29')).toBe(true);
      expect(isValidDateKey('2026-02-29')).toBe(false);
      expect(isValidDateKey('2026-13-01')).toBe(false);
      expect(isValidDateKey('not-a-date')).toBe(false);
      expect(diffUtcDays('2026-11-25', '2026-11-26')).toBe(1);
      expect(diffUtcDays('2026-11-26', '2026-11-28')).toBe(2);

      const adv1 = dailySeedFor('adventure', '2026-11-26');
      const adv2 = dailySeedFor('adventure', '2026-11-26');
      const summit = dailySeedFor('summit', '2026-11-26');
      const nextDay = dailySeedFor('summit', '2026-11-27');

      expect(adv1).toBe(adv2);
      expect(adv1).toBeGreaterThan(0);
      expect(summit).not.toBe(adv1);
      expect(nextDay).not.toBe(summit);
      expect(parseNumericSeed('4242')).toBe(4242);
      expect(parseNumericSeed('STAR77')).toBe(parseNumericSeed('star77'));
    });

    it('builds and parses standardized ?mode=summit and ?mode=adventure seed URLs', () => {
      const summitDailyUrl = buildSummitShareUrl({ seed: 98765, dailyDate: '2026-11-26' });
      expect(summitDailyUrl).toContain('?mode=summit&seed=98765&daily=2026-11-26');
      expect(parseShareUrlParams(summitDailyUrl)).toEqual({
        mode: 'summit',
        seedRaw: '98765',
        seedNumeric: 98765,
        daily: true,
        dailyDate: '2026-11-26',
      });

      const summitCustomUrl = buildSummitShareUrl({
        seed: 4242,
        fighter: 'Panda',
        ascension: 7,
      });
      expect(summitCustomUrl).toContain('?mode=summit&seed=4242&fighter=Panda&asc=7');
      expect(parseShareUrlParams(summitCustomUrl)).toEqual({
        mode: 'summit',
        seedRaw: '4242',
        seedNumeric: 4242,
        fighter: 'Panda',
        ascension: 7,
      });

      const advUrl = buildAdventureShareUrl({ levelId: '2-4', seed: 1337 });
      expect(advUrl).toContain('?mode=adventure&level=2-4&seed=1337');
      expect(parseShareUrlParams(advUrl)).toEqual({
        mode: 'adventure',
        levelId: '2-4',
        seedRaw: '1337',
        seedNumeric: 1337,
      });
    });
  });

  describe('[TP-19] Daily Starfall Summit, Summit Rating, Share Cards & Game URL Deep-Links', () => {
    it('deterministically rolls Daily Summit configs, applies all 6 Daily Mutators, and tracks Daily streaks', () => {
      const cfg1 = getDailySummitConfig('2026-11-26');
      const cfg2 = getDailySummitConfig('2026-11-26');
      expect(cfg1).toEqual(cfg2);
      expect(SUMMIT_DAILY_MUTATORS).toHaveLength(6);

      // Every single mutator creates a valid, distinct modified climb
      for (const mut of SUMMIT_DAILY_MUTATORS) {
        const run = createSpireRun('Orange Tabby', 0, 7777, {
          daily: { dateKey: '2026-11-26', mutatorId: mut.id },
        });
        expect(run.isDaily).toBe(true);
        expect(run.dailyDate).toBe('2026-11-26');
        expect(run.dailyMutatorId).toBe(mut.id);
        if (mut.id === 'catalyst_surge') {
          expect(run.extraEvolutionDurationMs).toBe(6000);
          expect(run.extraEvolutionChargeBonus).toBe(0);
        }
        if (mut.id === 'gamble_mastery') {
          const mutMod = dailyMutatorModifiers(mut.id);
          const plainRun = createSpireRun('Orange Tabby', 0, 7777);
          expect(mutMod.favoredRole).toBe('gambles');
          expect(run.coins).toBe(plainRun.coins + mutMod.startingCoinsDelta);
          expect(run.startingHints).toBe(plainRun.startingHints + mutMod.startingHintsDelta);
          // Gamble Mastery subtly boosts Board Gamble offer rates over a standard run
          const rngGamble = createRng(9191);
          const rngPlain = createRng(9191);
          let gambleHits = 0;
          let plainHits = 0;
          for (let i = 0; i < 300; i++) {
            for (const o of rollSynergyWeapons(run, rngGamble, 3, 1, { allowUpgrade: false })) {
              if (weaponRole(o.weaponId) === 'gambles') gambleHits += 1;
            }
            for (const o of rollSynergyWeapons(plainRun, rngPlain, 3, 1, { allowUpgrade: false })) {
              if (weaponRole(o.weaponId) === 'gambles') plainHits += 1;
            }
          }
          expect(gambleHits).toBeGreaterThan(plainHits * 1.4);
        }
        if (mut.id === 'glass_sprint') {
          const plainRun = createSpireRun('Orange Tabby', 0, 7777);
          expect(run.upgrades.heavy_hitter).toBe(2);
          expect(run.maxHearts).toBe(Math.max(3, plainRun.maxHearts + dailyMutatorModifiers(mut.id).maxHeartsDelta));
        }
        if (mut.id === 'double_elites') {
          const elites = run.map.nodes.filter(n => n.kind === 'elite');
          expect(elites.length).toBeGreaterThanOrEqual(3);
        }
      }

      // Daily victory streak & best rating persistence
      const d1 = {
        ...createDailySpireRun('2026-11-25'),
        act: 3,
        floor: 21,
        stats: {
          ...createDailySpireRun('2026-11-25').stats,
          floorsCleared: 21,
          peakDpm: 1600,
          biggestHit: 420,
          parries: 6,
          perfectParries: 2,
          evolutionsForged: 4,
        },
      };
      const meta1 = recordSpireRunEnd(d1, true);
      expect(meta1.dailyStreak).toBe(1);
      expect(meta1.completedDailyDates).toContain('2026-11-25');
      expect(meta1.bestSummitRating).toBeGreaterThan(1500);

      const d2 = { ...createDailySpireRun('2026-11-26'), act: 3, floor: 21, stats: d1.stats };
      const meta2 = recordSpireRunEnd(d2, true);
      expect(meta2.dailyStreak).toBe(2);
      expect(meta2.bestDailyStreak).toBe(2);
      expect(loadSpireMeta().completedDailyDates).toEqual(['2026-11-25', '2026-11-26']);
    });

    it('computes Summit Rating with GSP-style percentile framing and spoiler-free Share Cards (zero "Spire" text)', () => {
      const earlyLoss = computeSummitRating({
        floorsCleared: 3,
        victory: false,
        peakDpm: 250,
        parries: 1,
        perfectParries: 0,
        evolutionsForged: 0,
        ascension: 0,
        act: 1,
      });
      const winA0 = computeSummitRating({
        floorsCleared: 21,
        victory: true,
        peakDpm: 2100,
        parries: 9,
        perfectParries: 3,
        evolutionsForged: 5,
        ascension: 0,
        act: 3,
      });
      const winA10 = computeSummitRating({
        floorsCleared: 21,
        victory: true,
        peakDpm: 2100,
        parries: 9,
        perfectParries: 3,
        evolutionsForged: 5,
        ascension: 10,
        act: 3,
      });

      expect(winA10.rating).toBeGreaterThan(winA0.rating);
      expect(winA0.rating).toBeGreaterThan(earlyLoss.rating);
      expect(winA0.percentile).toBeGreaterThan(earlyLoss.percentile);
      expect(winA0.framingLine).toContain('Summit Rating:');
      expect(winA0.framingLine).toContain('outscored ~');
      expect(winA0.framingLine).not.toMatch(/Rank #/i);

      const run = {
        ...createDailySpireRun('2026-11-26'),
        act: 3,
        floor: 21,
        stats: {
          ...createDailySpireRun('2026-11-26').stats,
          floorsCleared: 21,
          peakDpm: 1900,
          biggestHit: 640,
          parries: 8,
          perfectParries: 3,
          evolutionsForged: 4,
        },
      };
      const share = formatSpireShareCard(run, true);
      expect(share).toContain('Starfall Summit ✦ Daily 2026-11-26');
      expect(share).toContain('Summit Conquered 👑');
      expect(share).toContain('?mode=summit&seed=');
      expect(share).toContain('&daily=2026-11-26');
      expect(share).not.toMatch(/spire/i);
      expect(computeSpireRating(run, true).rating).toBeGreaterThan(2000);

      const advShare = formatAdventureShareCard({
        levelId: '2-4',
        levelName: 'A Little Help',
        stars: 3,
        biggestHit: 185,
        dpm: 540,
        seed: 4242,
      });
      expect(advShare).toContain('★★★');
      expect(advShare).toContain('?mode=adventure&level=2-4&seed=4242');

      // Bug #11: 9-row Act 1 share-card emoji track, Endless Act 2 rating bonus, & zero stale Set(s) copy
      const floor8LossRun = { ...run, act: 1, floor: 8, endless: false, stats: { ...run.stats, floorsCleared: 7 } };
      const floor8LossCard = formatSpireShareCard(floor8LossRun, false);
      expect(floor8LossCard).not.toContain('👑');

      const floor9LossRun = { ...run, act: 1, floor: 9, endless: false, stats: { ...run.stats, floorsCleared: 8 } };
      const floor9LossCard = formatSpireShareCard(floor9LossRun, false);
      expect(floor9LossCard).not.toContain('👑');

      const act1WinRun = { ...run, act: 1, floor: 9, endless: false, stats: { ...run.stats, floorsCleared: 9 } };
      const act1WinCard = formatSpireShareCard(act1WinRun, true);
      expect(act1WinCard).toContain('👑');

      const act1Score = computeSpireRating(act1WinRun, true).rating;
      const endlessAct2Score = computeSpireRating(
        { ...act1WinRun, act: 2, floor: 12, endless: true, stats: { ...run.stats, floorsCleared: 12 } },
        false
      ).rating;
      expect(endlessAct2Score).toBeGreaterThan(act1Score);

      // Zero stale "Set-Parry", "Set Savant", or "flat Set damage" copy in SUMMIT_DAILY_MUTATORS
      for (const m of SUMMIT_DAILY_MUTATORS) {
        expect(m.name).not.toMatch(/\bSet\b/);
        expect(m.description).not.toMatch(/\bSet-Parry\b|\bflat Set\b/);
      }
    });

    it('routes <Game /> deep-links directly into Summit Daily, Summit Seed, and Adventure Level+Seed', async () => {
      jest.useFakeTimers();

      // 1. ?mode=summit&daily=2026-11-26 → opens SpireSetup directly on Daily Climb tab
      const summitDaily = await renderWrapped(
        <Game initialMode="summit" initialDaily initialDailyDate="2026-11-26" />
      );
      expect(summitDaily.getByTestId('spire-setup')).toBeTruthy();
      expect(summitDaily.getByTestId('spire-daily-panel')).toBeTruthy();
      expect(summitDaily.getByTestId('spire-daily-mutator')).toBeTruthy();
      expect(summitDaily.getByTestId('spire-start-daily')).toBeTruthy();
      summitDaily.unmount();

      // 2. ?mode=summit&seed=4242&fighter=Panda&asc=3 → pre-fills Standard Climb with shared banner
      const summitSeed = await renderWrapped(
        <Game
          initialMode="summit"
          initialNumericSeed={4242}
          initialFighter="Panda"
          initialAscension={3}
        />
      );
      expect(summitSeed.getByTestId('spire-shared-banner')).toHaveTextContent(
        'Shared Seed #4242 · Panda · Ascension 3'
      );
      expect(summitSeed.getByTestId('spire-asc-value')).toHaveTextContent('ASCENSION 3');
      summitSeed.unmount();

      // 3. ?mode=adventure&level=1-5&seed=4242 → jumps directly into live seeded Adventure fight
      const advSeed = await renderWrapped(
        <Game initialMode="adventure" initialLevelId="1-5" initialNumericSeed={4242} />
      );
      expect(advSeed.getByTestId('run-stage')).toBeTruthy();
      advSeed.unmount();
    });
  });
});
