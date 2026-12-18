import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { AdventureSave, RunState } from '@/adventure/types';
import {
  canAffordAnyWorkshopPurchase,
  diagnoseResultTip,
  isOutOfMatchesWithHeartsLeft,
  isOutOfTimeWithHeartsLeft,
  shouldSuggestWorkshopRespec,
  totalWorkshopSpend,
} from '@/adventure/coach';
import { getLevel, LEVELS } from '@/adventure/data/levels';
import { UPGRADES } from '@/adventure/data/upgrades';
import { MAX_TUNING_TIER, weaponStatLines } from '@/adventure/data/weaponStats';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { createRun } from '@/adventure/engine/run';
import {
  DEFEAT_PROGRESS_COIN_FLOOR,
  applyLevelResult,
  buyUpgrade,
  computeDefeatProgressCoins,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  weaponBuild,
} from '@/adventure/progress';
import CoinBankAnimation, { coinBurstCount } from '@/adventure/components/CoinBankAnimation';
import DefeatOverlay from '@/adventure/components/DefeatOverlay';
import LevelResults from '@/adventure/components/LevelResults';

const mockSfx = jest.fn();
const mockBandCue = jest.fn();

jest.mock('@/audio', () => ({
  sfx: (...args: unknown[]) => mockSfx(...args),
  band: {
    cue: (...args: unknown[]) => mockBandCue(...args),
    fire: jest.fn(),
    finale: jest.fn(),
    unmuffleMusic: jest.fn(),
    playScreenMusic: jest.fn(),
    cushion: jest.fn(),
    releaseScreenMusic: jest.fn(),
    fighterCall: jest.fn(),
    isPlaying: true,
  },
  music: { play: jest.fn(), stop: jest.fn(), setMood: jest.fn() },
}));

jest.mock('@/components/fighters', () => {
  const { Text: T } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => <T>{character}</T> };
});
jest.mock('@/components/enemies', () => {
  const { Text: T } = require('react-native');
  return {
    EnemyAvatar: ({ enemy }: { enemy: string | { name: string } }) => (
      <T>{typeof enemy === 'string' ? enemy : enemy.name}</T>
    ),
  };
});
jest.mock('@/components/weapons', () => {
  const { Text: T } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <T>{weapon.name}</T> };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 44, bottom: 34, left: 0, right: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

const collectText = (node: unknown): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (typeof node === 'object') {
    const rec = node as { children?: unknown; props?: { children?: unknown } };
    if (rec.children !== undefined) return collectText(rec.children);
    if (rec.props?.children !== undefined) return collectText(rec.props.children);
  }
  return '';
};

const findTestIdOrder = (node: unknown, out: string[] = []): string[] => {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) findTestIdOrder(child, out);
    return out;
  }
  const rec = node as { props?: { testID?: string }; children?: unknown };
  if (rec.props?.testID) out.push(rec.props.testID);
  if (rec.children) findTestIdOrder(rec.children, out);
  return out;
};

describe('Defeat coins on EVERY real non-sandbox loss (progress.ts)', () => {
  it('awards guaranteed >=25 progress coins on post-1-3 losses with >=2 sets or damage dealt, plus all fight coins, and scales with foe HP dealt and coinMultiplier', () => {
    const lvl14 = getLevel('1-4');
    const lvl210 = getLevel('2-10');
    const save14: AdventureSave = { ...createSaveBefore('1-4'), coinsUnlocked: true, coins: 300, lifetimeCoins: 300 };

    const lowEffortRun: RunState = {
      ...createRun(lvl14, save14, { seed: 14 }),
      status: 'lost',
      endReason: 'survived',
      movesLeft: 0,
      matches: 2,
      foeHp: 300,
      foeMaxHp: 340,
      totalDamage: 40,
      coins: 12,
    };
    const lowRes = applyLevelResult(save14, lvl14, 0, lowEffortRun.coins, lowEffortRun);
    expect(lowRes.defeatBonusCoins).toBeGreaterThanOrEqual(DEFEAT_PROGRESS_COIN_FLOOR);
    expect(lowRes.coinsBanked).toBe(lowEffortRun.coins + (lowRes.defeatBonusCoins ?? 0));
    expect(lowRes.coinsBefore).toBe(300);
    expect(lowRes.coinsEarned).toBe(lowRes.coinsBanked);
    expect(lowRes.coinsAfter).toBe(300 + (lowRes.coinsEarned ?? 0));
    expect(lowRes.save.coins).toBe(lowRes.coinsAfter);

    const nearMissRun: RunState = {
      ...lowEffortRun,
      matches: 9,
      foeHp: 34,
      foeMaxHp: 340,
      totalDamage: 306,
      coins: 28,
    };
    const nearMissRes = applyLevelResult(save14, lvl14, 0, nearMissRun.coins, nearMissRun);
    expect(nearMissRes.defeatBonusCoins).toBeGreaterThan(lowRes.defeatBonusCoins ?? 0);
    expect(nearMissRes.defeatBonusCoins).toBeGreaterThanOrEqual(50);
    expect(nearMissRes.coinsAfter).toBe((nearMissRes.coinsBefore ?? 0) + (nearMissRes.coinsEarned ?? 0));

    // Higher coinMultiplier stage (2-10) scales defeat progress payout higher
    const save210: AdventureSave = { ...createSaveBefore('2-10'), coinsUnlocked: true, coins: 500, lifetimeCoins: 500 };
    const bossLossRun: RunState = {
      ...createRun(lvl210, save210, { seed: 210 }),
      status: 'lost',
      endReason: 'hearts',
      hearts: 0,
      matches: 10,
      foeHp: 1000,
      foeMaxHp: 4000,
      totalDamage: 3000,
      coins: 40,
    };
    const bossRes = applyLevelResult(save210, lvl210, 0, bossLossRun.coins, bossLossRun);
    expect(bossRes.defeatBonusCoins).toBeGreaterThan(nearMissRes.defeatBonusCoins ?? 0);
    expect(bossRes.defeatBonusCoins).toBeGreaterThanOrEqual(70);
    expect(bossRes.coinsBefore).toBe(500);
    expect(bossRes.coinsAfter).toBe(bossRes.save.coins);
    expect(bossRes.coinsEarned).toBe(bossRes.save.coins - 500);
  });

  it('still awards >0 coins on fast 0-damage post-1-3 losses, uses Hidden Purse pre-1-3, and awards 0 on sandbox', () => {
    const lvl14 = getLevel('1-4');
    const save14: AdventureSave = { ...createSaveBefore('1-4'), coinsUnlocked: true, coins: 100, lifetimeCoins: 100 };
    const fastLoss: RunState = {
      ...createRun(lvl14, save14, { seed: 1 }),
      status: 'lost',
      endReason: 'hearts',
      hearts: 0,
      matches: 0,
      totalDamage: 0,
      foeHp: 340,
      foeMaxHp: 340,
      coins: 0,
    };
    const fastRes = applyLevelResult(save14, lvl14, 0, 0, fastLoss);
    expect(fastRes.defeatBonusCoins).toBeGreaterThan(0);
    expect(fastRes.coinsEarned).toBeGreaterThan(0);
    expect(fastRes.coinsAfter).toBe(100 + (fastRes.coinsEarned ?? 0));

    // Pre-1-3 loss routes through Hidden Purse cleanly
    const lvl12 = getLevel('1-2');
    const pre13: AdventureSave = { ...createSaveBefore('1-2'), coinsUnlocked: false, hiddenPurse: 6 };
    const loss12: RunState = {
      ...createRun(lvl12, pre13, { seed: 2 }),
      status: 'lost',
      endReason: 'survived',
      movesLeft: 0,
      matches: 5,
      foeHp: 60,
      foeMaxHp: 255,
      coins: 0,
    };
    const preRes = applyLevelResult(pre13, lvl12, 0, 0, loss12);
    expect(preRes.defeatBonusCoins).toBe(0);
    expect(preRes.hiddenPurseDeposited).toBeGreaterThanOrEqual(5);
    expect(preRes.coinsBefore).toBe(6);
    expect(preRes.coinsEarned).toBe(preRes.hiddenPurseDeposited);
    expect(preRes.coinsAfter).toBe(6 + (preRes.hiddenPurseDeposited ?? 0));

    // Sandbox practice dummy gives strictly 0 coins
    const dummy = getLevel('1-4D');
    expect(computeDefeatProgressCoins(dummy, save14, fastLoss)).toBe(0);
    const dummyRes = applyLevelResult(save14, dummy, 0, 50, fastLoss);
    expect(dummyRes.coinsEarned).toBe(0);
    expect(dummyRes.coinsBefore).toBe(100);
    expect(dummyRes.coinsAfter).toBe(100);
  });
});

describe('CoinBankAnimation: flying gold coins, purse roll, ascending SFX & battery/a11y guardrails', () => {
  beforeEach(() => {
    mockSfx.mockClear();
    mockBandCue.mockClear();
  });

  it('launches 5-8 flying gold coins, ticks purse from coinsBefore to coinsAfter, and plays ascending coin clinks', () => {
    jest.useFakeTimers();
    try {
      expect(coinBurstCount(10)).toBe(5);
      expect(coinBurstCount(45)).toBe(6);
      expect(coinBurstCount(90)).toBe(7);
      expect(coinBurstCount(250)).toBe(8);

      const view = render(
        <CoinBankAnimation
          testID="test-coin-bank"
          coinsEarned={55}
          coinsBefore={400}
          coinsAfter={455}
          startDelayMs={100}
          reduced={false}
        />,
      );

      expect(collectText(view.getByTestId('test-coin-bank-earned'))).toContain('+55');
      expect(collectText(view.getByTestId('test-coin-bank-purse-value')).trim()).toBe('400');
      expect(view.getByTestId('test-coin-bank-flight-layer')).toBeTruthy();
      for (let i = 0; i < 6; i++) {
        expect(view.getByTestId(`test-coin-bank-coin-${i}`)).toBeTruthy();
      }

      act(() => { jest.advanceTimersByTime(1500); });
      expect(collectText(view.getByTestId('test-coin-bank-purse-value')).trim()).toBe('455');
      expect(mockBandCue).toHaveBeenCalledWith('coins', expect.objectContaining({ amount: 1, slot: 0 }));
      expect(mockSfx).toHaveBeenCalledWith('coin');
      view.unmount();
    } finally {
      act(() => { jest.clearAllTimers(); });
      jest.useRealTimers();
    }
  });

  it('renders instant static fallback under reduced motion with zero flying coins or timers', () => {
    jest.useFakeTimers();
    try {
      const view = render(
        <CoinBankAnimation
          testID="reduced-coin-bank"
          coinsEarned={80}
          coinsBefore={200}
          coinsAfter={280}
          reduced
        />,
      );
      expect(collectText(view.getByTestId('reduced-coin-bank-earned'))).toContain('+80');
      expect(collectText(view.getByTestId('reduced-coin-bank-purse-value')).trim()).toBe('280');
      expect(view.queryByTestId('reduced-coin-bank-flight-layer')).toBeNull();

      act(() => { jest.advanceTimersByTime(2000); });
      expect(mockBandCue).not.toHaveBeenCalled();
      expect(mockSfx).not.toHaveBeenCalled();
      view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('enforces battery guardrails in CoinBankAnimation.tsx (zero infinite loops, zero useFrameCallback, zero setInterval)', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../src/adventure/components/CoinBankAnimation.tsx'),
      'utf8',
    );
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).toContain('useReducedMotion');
    expect(code).toContain('useAppActive');
    expect(code).toContain('cancelAnimation');
    expect(code).toContain('RollingNumber');
    expect(code).not.toMatch(/withRepeat\s*\([^)]*,\s*-1/);
    expect(code).not.toContain('useFrameCallback');
    expect(code).not.toContain('setInterval');
  });

  it('mounts CoinBankAnimation on BOTH DefeatOverlay (even on loss) and LevelResults (on victory)', () => {
    const lvl14 = getLevel('1-4');
    const save14: AdventureSave = { ...createSaveBefore('1-4'), coinsUnlocked: true, workshopUnlocked: true, coins: 350 };
    const lostRun: RunState = {
      ...createRun(lvl14, save14, { seed: 14 }),
      status: 'lost',
      endReason: 'survived',
      movesLeft: 0,
      hearts: 3,
      matches: 6,
      foeHp: 90,
      foeMaxHp: 340,
      coins: 20,
    };
    const lostRes = applyLevelResult(save14, lvl14, 0, 20, lostRun);
    const defeatView = render(
      wrap(
        <DefeatOverlay
          level={lvl14}
          run={lostRun}
          result={lostRes}
          onRetry={noop}
          onFullBreakdown={noop}
          onCamp={noop}
          onMap={noop}
        />,
      ),
    );
    expect(defeatView.getByTestId('defeat-coin-bank')).toBeTruthy();
    expect(collectText(defeatView.getByTestId('defeat-coin-bank-earned'))).toContain(`+${lostRes.coinsEarned}`);
    defeatView.unmount();

    const wonRun: RunState = {
      ...createRun(lvl14, save14, { seed: 15 }),
      status: 'won',
      endReason: 'defeated',
      foeHp: 0,
      matches: 8,
      mistakes: 0,
      coins: 35,
    };
    const wonRes = applyLevelResult(save14, lvl14, 2, 35, wonRun, { cleared: true });
    const resultsView = render(
      wrap(
        <LevelResults
          level={lvl14}
          run={wonRun}
          stars={2}
          result={wonRes}
          unlocksRevealed
          nextLevel={getLevel('1-5')}
          nextUnlocked
          onRetry={noop}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />,
      ),
    );
    expect(resultsView.getByTestId('results-coin-bank')).toBeTruthy();
    resultsView.unmount();
  });
});

describe('Equal-footing big Gold "Level Up at Workshop" CTA & canAffordAnyWorkshopPurchase', () => {
  it('accurately detects affordable unlocked Workshop upgrades OR owned weapon tuning points', () => {
    const locked: AdventureSave = { ...createNewSave(), workshopUnlocked: false, coins: 9999 };
    expect(canAffordAnyWorkshopPurchase(locked)).toBe(false);

    const broke: AdventureSave = { ...createSaveBefore('1-4'), workshopUnlocked: true, coins: 150, upgrades: {} };
    expect(canAffordAnyWorkshopPurchase(broke)).toBe(false);

    // Can afford Lucky Purse (200)
    expect(canAffordAnyWorkshopPurchase({ ...broke, coins: 200 })).toBe(true);

    // Already spent on Heavy Hitter Lv 1 -> still true when able to afford Tough Hide (300) or weapon tuning (240)
    const spentOnce = buyUpgrade({ ...broke, coins: 700 }, 'heavy_hitter');
    expect(totalWorkshopSpend(spentOnce)).toBeGreaterThan(0);
    expect(spentOnce.coins).toBe(300);
    expect(canAffordAnyWorkshopPurchase(spentOnce)).toBe(true);

    // All Workshop upgrades maxed, but owned Blast Powder has untuned stat (240 coins) -> true at 240, false at 239
    const allUpgradesMaxed: AdventureSave = {
      ...createSaveBefore('1-4'),
      workshopUnlocked: true,
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      upgrades: Object.fromEntries(UPGRADES.map(u => [u.id, u.costs.length])),
      weaponTuning: {},
      coins: 240,
    };
    expect(canAffordAnyWorkshopPurchase(allUpgradesMaxed)).toBe(true);
    expect(canAffordAnyWorkshopPurchase({ ...allUpgradesMaxed, coins: 239 })).toBe(false);

    // Max out Blast Powder tuning too -> false even with 5000 coins
    const bp = getArmoryWeapon('blast-powder')!;
    const bpMaxTuning = Object.fromEntries(
      weaponStatLines(bp, weaponBuild(allUpgradesMaxed, 'blast-powder'))
        .filter(l => l.tunable)
        .map(l => [l.key, MAX_TUNING_TIER]),
    );
    const fullyMaxed: AdventureSave = {
      ...allUpgradesMaxed,
      coins: 5000,
      weaponTuning: { 'blast-powder': bpMaxTuning },
    };
    expect(canAffordAnyWorkshopPurchase(fullyMaxed)).toBe(false);
  });

  it('renders big gold "Level Up at Workshop" directly ABOVE "RETRY" whenever player can afford Workshop (even after prior spend), and hides it when unaffordable', () => {
    const lvl15 = getLevel('1-5');
    // Player ALREADY bought Heavy Hitter Lv 1, still has 640 coins!
    const saveWithSpend: AdventureSave = {
      ...createSaveBefore('1-5'),
      coinsUnlocked: true,
      workshopUnlocked: true,
      upgrades: { heavy_hitter: 1 },
      coins: 600,
    };
    const run15: RunState = {
      ...createRun(lvl15, saveWithSpend, { seed: 15 }),
      status: 'lost',
      endReason: 'survived',
      movesLeft: 0,
      hearts: 3,
      matches: 6,
      foeHp: 140,
      foeMaxHp: 565,
      coins: 0,
    };
    const res = applyLevelResult(saveWithSpend, lvl15, 0, 0, run15);
    expect(totalWorkshopSpend(res.save)).toBeGreaterThan(0);
    expect(canAffordAnyWorkshopPurchase(res.save)).toBe(true);

    const onCamp = jest.fn();
    const view = render(
      wrap(
        <DefeatOverlay
          level={lvl15}
          run={run15}
          result={res}
          onRetry={noop}
          onFullBreakdown={noop}
          onCamp={onCamp}
          onMap={noop}
        />,
      ),
    );

    const workshopBtn = view.getByTestId('defeat-power-up-camp');
    const retryBtn = view.getByTestId('defeat-retry');
    expect(workshopBtn).toBeTruthy();
    expect(retryBtn).toBeTruthy();
    expect(collectText(workshopBtn)).toMatch(/Level Up at Workshop/i);
    expect(collectText(workshopBtn)).toContain(`${res.save.coins.toLocaleString('en-US')} coins`);

    // Verify Workshop CTA is rendered directly ABOVE RETRY in DOM order
    const order = findTestIdOrder(view.toJSON());
    const wsIdx = order.indexOf('defeat-power-up-camp');
    const retryIdx = order.indexOf('defeat-retry');
    expect(wsIdx).toBeGreaterThan(-1);
    expect(retryIdx).toBeGreaterThan(wsIdx);

    fireEvent.press(workshopBtn);
    expect(onCamp).toHaveBeenCalledWith('workshop');
    view.unmount();

    // When player cannot afford anything in Workshop (coins too low), button stays cleanly hidden
    const brokeSave: AdventureSave = {
      ...saveWithSpend,
      coins: 20,
      upgrades: { heavy_hitter: 1, tough_hide: 1, lucky_purse: 1 },
    };
    const brokeRes = applyLevelResult(brokeSave, lvl15, 0, 0, run15);
    expect(canAffordAnyWorkshopPurchase(brokeRes.save)).toBe(false);
    const brokeView = render(
      wrap(
        <DefeatOverlay
          level={lvl15}
          run={run15}
          result={brokeRes}
          onRetry={noop}
          onFullBreakdown={noop}
          onCamp={noop}
          onMap={noop}
        />,
      ),
    );
    expect(brokeView.queryByTestId('defeat-power-up-camp')).toBeNull();
    brokeView.unmount();
  });
});

describe('CRITICAL BUG FIX: ZERO Time/Hourglass advice on moves-only levels & ZERO unowned weapon advice', () => {
  const BANNED_TIME_RE = /hourglass|\btimer\b|time ran out|\+time|more punch & time|0:00/i;

  it('never recommends Time or Hourglass across ANY moves-only World 1 level, and shows OUT OF MATCHES (0 left) strip', () => {
    const movesOnlyLevels = LEVELS.filter(l => !l.rules.timer && Boolean(l.rules.moves));
    expect(movesOnlyLevels.length).toBeGreaterThanOrEqual(9);

    for (const lvl of movesOnlyLevels) {
      const baseSave: AdventureSave = {
        ...createSaveBefore(lvl.id),
        coinsUnlocked: true,
        workshopUnlocked: true,
        armory: ['blast-powder', 'snowball'],
        charms: ['blast-powder', 'snowball'],
        coins: 600,
      };
      const baseRun = createRun(lvl, baseSave, { seed: 42 });
      const outOfMatchesRun: RunState = {
        ...baseRun,
        status: 'lost',
        endReason: 'survived',
        movesLeft: 0,
        hearts: 3,
        maxHearts: 3,
        matches: 7,
        mistakes: 0,
        foeHp: Math.round(baseRun.foeMaxHp * 0.35),
      };

      expect(isOutOfTimeWithHeartsLeft(outOfMatchesRun)).toBe(false);
      expect(isOutOfMatchesWithHeartsLeft(outOfMatchesRun)).toBe(true);

      // 1) Unspent Workshop coins
      const tipUnspent = diagnoseResultTip(lvl, outOfMatchesRun, 0, { ...baseSave, upgrades: {} });
      expect(tipUnspent?.text ?? '').not.toMatch(BANNED_TIME_RE);

      // 2) Already spent Workshop coins + affordable next upgrade
      const tipSpent = diagnoseResultTip(lvl, outOfMatchesRun, 0, { ...baseSave, upgrades: { lucky_purse: 1 } });
      expect(tipSpent?.text ?? '').not.toMatch(BANNED_TIME_RE);
      expect(tipSpent?.text ?? '').toMatch(/Heavy Hitter|Blast Powder|Snowball/i);

      // 3) Tough Hide >= 2 respec suggestion -> must suggest Heavy Hitter only, NEVER Hourglass!
      const saveToughHide: AdventureSave = { ...baseSave, upgrades: { tough_hide: 2 } };
      expect(shouldSuggestWorkshopRespec(outOfMatchesRun, saveToughHide)).toBe(true);
      const tipRespec = diagnoseResultTip(lvl, outOfMatchesRun, 0, saveToughHide);
      expect(tipRespec?.text ?? '').toMatch(/Swap Tough Hide for Heavy Hitter/i);
      expect(tipRespec?.text ?? '').not.toMatch(BANNED_TIME_RE);

      // If player ALREADY has Heavy Hitter >= 1 on moves-only, don't suggest respec for Hourglass!
      expect(
        shouldSuggestWorkshopRespec(outOfMatchesRun, { ...baseSave, upgrades: { tough_hide: 2, heavy_hitter: 1 } }),
      ).toBe(false);
    }

    // Render DefeatOverlay on moves-only 1-6 with Tough Hide >= 2
    const lvl16 = getLevel('1-6');
    const save16: AdventureSave = {
      ...createSaveBefore('1-6'),
      coinsUnlocked: true,
      workshopUnlocked: true,
      armory: ['blast-powder', 'snowball'],
      charms: ['blast-powder', 'snowball'],
      upgrades: { tough_hide: 2 },
      coins: 500,
    };
    const run16: RunState = {
      ...createRun(lvl16, save16, { seed: 16 }),
      status: 'lost',
      endReason: 'survived',
      movesLeft: 0,
      hearts: 3,
      maxHearts: 5,
      matches: 8,
      mistakes: 0,
      foeHp: 220,
      foeMaxHp: 760,
    };
    const view16 = render(
      wrap(
        <DefeatOverlay
          level={lvl16}
          run={run16}
          result={applyLevelResult(save16, lvl16, 0, 18, run16)}
          onRetry={noop}
          onFullBreakdown={noop}
          onCamp={noop}
          onMap={noop}
        />,
      ),
    );
    expect(view16.getByTestId('defeat-moves-out-strip')).toBeTruthy();
    expect(view16.getByTestId('defeat-unused-hearts')).toBeTruthy();
    expect(view16.queryByTestId('defeat-timeout-strip')).toBeNull();
    const fullText = collectText(view16.toJSON());
    expect(fullText).toContain('OUT OF MATCHES (0 left)');
    expect(fullText).toContain('Swap Tough Hide for Heavy Hitter');
    expect(fullText).not.toMatch(BANNED_TIME_RE);
    view16.unmount();
  });

  it('never recommends weapons the player does not own (including unowned evolutions or time weapons)', () => {
    const lvl22 = getLevel('2-2');
    const saveUnownedEvo: AdventureSave = {
      ...createSaveBefore('2-2'),
      coinsUnlocked: true,
      workshopUnlocked: true,
      coins: 50, // cannot afford workshop so we fall through to evolution check
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: ['prismatic-ray:prism-overdrive'], // unowned weapon!
      equippedEvolutions: {},
    };
    const run22: RunState = {
      ...createRun(lvl22, saveUnownedEvo, { seed: 22 }),
      status: 'lost',
      endReason: 'hearts',
      hearts: 0,
      mistakes: 0,
      weaponEvolutions: [],
    };
    const tip = diagnoseResultTip(lvl22, run22, 0, saveUnownedEvo);
    expect(tip?.text ?? '').not.toMatch(/Prismatic Ray/i);

    // Moves-only stage even when player owns Chrono Shard -> never recommends Chrono Shard over non-time weapons
    const lvl15 = getLevel('1-5');
    const saveMixed: AdventureSave = {
      ...createSaveBefore('1-5'),
      coinsUnlocked: true,
      workshopUnlocked: true,
      coins: 50,
      armory: ['chrono-shard', 'blast-powder'],
      charms: ['chrono-shard', 'blast-powder'],
    };
    const run15: RunState = {
      ...createRun(lvl15, saveMixed, { seed: 15 }),
      status: 'lost',
      endReason: 'survived',
      movesLeft: 0,
      hearts: 3,
      mistakes: 0,
    };
    const tip15 = diagnoseResultTip(lvl15, run15, 0, saveMixed);
    expect(tip15?.text ?? '').toContain('Blast Powder');
    expect(tip15?.text ?? '').not.toMatch(/Chrono Shard|Hourglass|time/i);

    // Timed stage (2-1) out of time STILL validly recommends Hourglass
    const lvl21 = getLevel('2-1');
    const maxed21: AdventureSave = { ...createMaxedSave(), upgrades: { tough_hide: 2 }, coins: 400 };
    const run21: RunState = {
      ...createRun(lvl21, maxed21, { seed: 21 }),
      status: 'lost',
      endReason: 'survived',
      timeLeft: 0,
      hearts: 4,
      maxHearts: 5,
    };
    expect(isOutOfTimeWithHeartsLeft(run21)).toBe(true);
    expect(diagnoseResultTip(lvl21, run21, 0, maxed21)?.text ?? '').toMatch(/Hourglass/i);
  });
});
