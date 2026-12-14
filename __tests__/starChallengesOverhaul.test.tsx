import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import LevelPreview from '@/adventure/components/LevelPreview';
import LevelResults from '@/adventure/components/LevelResults';
import { LEVELS, MAIN_LEVELS, getLevel } from '@/adventure/data/levels';
import { LEVEL_CHALLENGES, TOGGLE_CHALLENGES_DEBUT_LEVEL, composeChallengeModifiers, describeMainObjective, levelChallengesOf, levelMaxStars } from '@/adventure/data/levelChallenges';
import { BIOMES, worldNumber } from '@/adventure/data/biomes';
import { clearRewardOf } from '@/adventure/data/rewards';
import {
  CAMPAIGN_STARS, SLOT_4_UNLOCK_LEVEL, SLOT_5_UNLOCK_LEVEL, activeChallengeTogglesFor, applyLevelResult, charmSlots,
  completedChallengesFor, createMaxedSave, createNewSave, createSaveBefore, isLevelCleared, isLevelMastered, isLevelUnlocked,
  levelStarsEarned, toggleLevelChallenge, totalStarsEarned,
} from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import { createRun, computeStars } from '@/adventure/engine/run';
import { computeRunCompletedChallengeIds, evaluateLevelChallenges, explainRunOutcome } from '@/adventure/engine/challenges';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import type { AdventureSave, LevelDef } from '@/adventure/types';

const noop = () => {};
const wrap = (ui: React.ReactElement) => require('./testUtils/mockPresets').wrapSafeArea(ui);
const resCbs = { onRetry: noop, onNext: noop, onMap: noop, onCamp: noop };
const prevCbs = { onClose: noop, onPlay: noop, onSelectFighter: noop, onSelectCharm: noop, onShowMechanic: noop };

const assertEqualHeightStars = (view: ReturnType<typeof render>, count: number) => {
  const heights = new Set<number>();
  let selected = 0;
  for (let i = 0; i < count; i++) {
    const el = view.getByTestId(`results-star-${i}`);
    if (el.props.accessibilityState?.selected) selected += 1;
    const flat = Array.isArray(el.props.style) ? Object.assign({}, ...el.props.style.filter(Boolean)) : el.props.style;
    heights.add(flat.height);
    expect(flat.marginBottom ?? 0).toBe(0);
  }
  expect(heights.size).toBe(1);
  return selected;
};

describe('Main Objective + 1–5★ Optional Challenges Overhaul', () => {
  describe('1. Campaign data integrity & progression curve', () => {
    it('defines valid Main Objective and 1–5★ Optional Challenges on all 61 campaign levels', () => {
      expect(LEVELS).toHaveLength(61);
      const bannedKinds = new Set(['useHints']);
      let totalStars = 0, toggleLevelCount = 0, fiveStarCount = 0;

      for (const level of LEVELS) {
        expect(level.mainObjective).toBeTruthy();
        expect(describeMainObjective(level, level.foes[0].name ?? level.foes[0].enemy ?? 'Foe').length).toBeGreaterThan(3);
        const chs = levelChallengesOf(level);
        expect(chs.length).toBeGreaterThanOrEqual(1);
        expect(LEVEL_CHALLENGES[level.id]).toBeDefined();
        const seenIds = new Set<string>();
        for (const ch of chs) {
          expect(seenIds.has(ch.id)).toBe(false);
          seenIds.add(ch.id);
          expect(ch.stars).toBeGreaterThanOrEqual(1);
          expect(ch.stars).toBeLessThanOrEqual(5);
          expect(ch.title.length).toBeGreaterThan(0);
          expect(ch.description.length).toBeGreaterThan(0);
          if (ch.condition) expect(bannedKinds.has(ch.condition.kind)).toBe(false);
          else expect(ch.mode).toBe('toggle');
          if (ch.mode === 'toggle') {
            expect(ch.modifier).toBeDefined();
            expect(Object.keys(ch.modifier ?? {}).length).toBeGreaterThan(0);
          }
          if (ch.stars === 5) fiveStarCount += 1;
        }
        if (chs.some(c => c.mode === 'toggle')) toggleLevelCount += 1;
        totalStars += levelMaxStars(level);
      }

      expect(totalStars).toBe(CAMPAIGN_STARS);
      expect(CAMPAIGN_STARS).toBeGreaterThan(350);
      expect(toggleLevelCount).toBeGreaterThan(30);
      expect(fiveStarCount).toBeGreaterThanOrEqual(4);
    });

    it('keeps World 1 levels 1-1 through 1-7 strictly 1★ always-on teaching challenges and debuts toggles at 1-8', () => {
      expect(TOGGLE_CHALLENGES_DEBUT_LEVEL).toBe('1-8');
      for (const id of ['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7']) {
        const chs = levelChallengesOf(getLevel(id));
        expect(chs.length).toBeGreaterThanOrEqual(1);
        for (const ch of chs) expect([ch.mode, ch.stars]).toEqual(['always_on', 1]);
      }
      const toggleChs = levelChallengesOf(getLevel('1-8')).filter(c => c.mode === 'toggle');
      expect(toggleChs.length).toBeGreaterThanOrEqual(1);
      expect(toggleChs[0].modifier).toBeDefined();
    });

    it('escalates average challenge star rewards monotonically from World 1 to World 5 and aligns biome star gates', () => {
      const avgByWorld = [1, 2, 3, 4, 5].map(w => {
        const allChs = MAIN_LEVELS.filter(l => worldNumber(l.biome) === w).flatMap(levelChallengesOf);
        return allChs.reduce((s, c) => s + c.stars, 0) / allChs.length;
      });
      for (let i = 1; i < avgByWorld.length; i++) expect(avgByWorld[i]).toBeGreaterThan(avgByWorld[i - 1]);

      let cumulativeAvailable = 0;
      for (const biome of BIOMES) {
        expect(biome.starGate).toBeLessThanOrEqual(cumulativeAvailable);
        cumulativeAvailable += LEVELS.filter(l => l.biome === biome.id).reduce((s, l) => s + levelMaxStars(l), 0);
      }
    });
  });

  describe('2. Toggleable difficulty modifiers in combat & independent star banking', () => {
    it('applies toggleable difficulty modifiers in createRun and only awards toggle stars when switched ON', () => {
      const lvl18 = getLevel('1-8'), chs = levelChallengesOf(lvl18);
      const toggleCh = chs.find(c => c.mode === 'toggle')!;
      expect(toggleCh).toBeDefined();

      const baseSave: AdventureSave = { ...createSaveBefore('1-8'), tailwindActive: true };
      const offRun = createRun(lvl18, baseSave, { seed: 42 });
      const toggledSave = toggleLevelChallenge(baseSave, '1-8', toggleCh.id);
      expect([toggledSave.tailwindActive, activeChallengeTogglesFor(toggledSave, '1-8')]).toEqual([false, [toggleCh.id]]);

      const onRun = createRun(lvl18, toggledSave, { seed: 42, relief: resolveRunReliefOptions(lvl18, toggledSave) });
      const mod = composeChallengeModifiers(chs, [toggleCh.id]);
      if (mod.foeHpBonusPct) expect(onRun.foeMaxHp).toBeGreaterThan(offRun.foeMaxHp);
      if (mod.clockPenaltyPct) {
        if (onRun.movesLeft !== null && offRun.movesLeft !== null) expect(onRun.movesLeft).toBeLessThan(offRun.movesLeft);
        if (onRun.timeLeft !== null && offRun.timeLeft !== null) expect(onRun.timeLeft).toBeLessThan(offRun.timeLeft);
      }
      if (mod.heartsCap !== undefined) expect(onRun.maxHearts!).toBeLessThanOrEqual(mod.heartsCap);

      expect(computeRunCompletedChallengeIds({ ...offRun, status: 'won', endReason: 'defeated', foeHp: 0 })).not.toContain(toggleCh.id);
      const onWon = { ...onRun, status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
      expect(computeRunCompletedChallengeIds(onWon)).toContain(toggleCh.id);
      expect(computeStars(onWon)).toBeGreaterThanOrEqual(toggleCh.stars);
      expect(activeChallengeTogglesFor(toggleLevelChallenge(toggledSave, '1-8', toggleCh.id), '1-8')).toEqual([]);
    });

    it('enforces Compact Belt (maxWeapons) toggle cap in createRun', () => {
      const compactLevel: LevelDef = LEVELS.find(l => levelChallengesOf(l).some(c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number'))!;
      expect(compactLevel).toBeDefined();
      const compactCh = levelChallengesOf(compactLevel).find(c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number')!;
      const cap = compactCh.modifier!.maxWeapons!;
      const maxed = createMaxedSave();
      const toggledSave = toggleLevelChallenge({ ...maxed, charms: maxed.armory.slice(0, 5) }, compactLevel.id, compactCh.id);
      const relief = resolveRunReliefOptions(compactLevel, toggledSave);
      expect(relief.challengeModifier?.maxWeapons).toBe(cap);
      expect(createRun(compactLevel, toggledSave, { seed: 7, relief }).weapons.length).toBeLessThanOrEqual(cap);
    });

    it('clears Main Objective with 0 Optional Challenge stars, unlocks next stage & Boss slots, and banks challenges independently across runs', () => {
      const before12 = createSaveBefore('1-2'), lvl12 = getLevel('1-2');
      const [chA, chB] = levelChallengesOf(lvl12);
      const base12 = createRun(lvl12, before12, { seed: 11 });
      const zeroStarWin = { ...base12, status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, colorSets: { red: 0, green: 0, purple: 0 }, roundStats: { ...base12.roundStats, maxStreak: 1 } };
      expect(computeStars(zeroStarWin)).toBe(0);

      const r0 = applyLevelResult(before12, lvl12, 0, 15, zeroStarWin);
      expect([r0.cleared, r0.firstClear, isLevelCleared(r0.save, '1-2'), isLevelUnlocked(r0.save, getLevel('1-3')), levelStarsEarned(r0.save, lvl12), r0.starCoins]).toEqual([true, true, true, true, 0, clearRewardOf(lvl12).coins]);
      expect(r0.save.armory).toContain('magnet');

      const resView = render(wrap(<LevelResults level={lvl12} run={zeroStarWin} stars={0} result={r0} unlocksRevealed nextLevel={getLevel('1-3')} nextUnlocked {...resCbs} />));
      expect(resView.getByTestId('results-title').props.children).toBe('STAGE CLEARED!');
      expect(resView.getByTestId('results-star-breakdown')).toBeTruthy();
      resView.unmount();

      const runA = { ...zeroStarWin, colorSets: { red: 2, green: 0, purple: 0 } };
      const rA = applyLevelResult(r0.save, lvl12, computeStars(runA), 10, runA);
      expect([completedChallengesFor(rA.save, '1-2'), levelStarsEarned(rA.save, lvl12), rA.starCoins, isLevelMastered(rA.save, lvl12)]).toEqual([[chA.id], chA.stars, chA.coins, false]);

      const runB = { ...zeroStarWin, roundStats: { ...zeroStarWin.roundStats, maxStreak: 4 } };
      const rB = applyLevelResult(rA.save, lvl12, computeStars(runB), 10, runB);
      expect([completedChallengesFor(rB.save, '1-2'), levelStarsEarned(rB.save, lvl12), rB.starCoins, isLevelMastered(rB.save, lvl12)]).toEqual([[chA.id, chB.id], chA.stars + chB.stars, chB.coins, true]);

      const beforeW1 = createSaveBefore(SLOT_4_UNLOCK_LEVEL);
      expect(charmSlots(beforeW1)).toBe(3);
      expect(charmSlots(applyLevelResult(beforeW1, getLevel(SLOT_4_UNLOCK_LEVEL), 0, 0, undefined, { cleared: true }).save)).toBe(4);
      const beforeW2 = createSaveBefore(SLOT_5_UNLOCK_LEVEL);
      expect(charmSlots(beforeW2)).toBe(4);
      expect(charmSlots(applyLevelResult(beforeW2, getLevel(SLOT_5_UNLOCK_LEVEL), 0, 0, undefined, { cleared: true }).save)).toBe(5);
    });

    it('losslessly migrates legacy 1–3★ saves into clearedLevels and completedChallenges', () => {
      const hydrated = hydrateAdventureSave({ ...createNewSave(), version: 1, stars: { '1-1': 3, '1-2': 2, '1-3': 1, '2-1': 3 } })!;
      expect(hydrated).not.toBeNull();
      for (const id of ['1-1', '1-2', '1-3', '2-1']) expect(isLevelCleared(hydrated, id)).toBe(true);
      expect([hydrated.coinsUnlocked, hydrated.workshopUnlocked]).toEqual([true, true]);
      for (const w of ['blast-powder', 'magnet', 'life-vessel']) expect(hydrated.armory).toContain(w);
      expect(completedChallengesFor(hydrated, '2-1').length).toBeGreaterThanOrEqual(1);
      expect(totalStarsEarned(hydrated)).toBeGreaterThanOrEqual(4);
    });
  });

  describe('3. 4-Tab Pre-Fight Briefing UI (Brief | Enemy | Objectives | Weapon Belt)', () => {
    it('renders Brief, Enemy, Objectives, and Weapon Belt tabs cleanly and live-updates modifiers on 1-8 toggle', () => {
      const lvl18 = getLevel('1-8');
      const toggleCh = levelChallengesOf(lvl18).find(c => c.mode === 'toggle')!;
      let save = createSaveBefore('1-8');
      const onToggleChallenge = jest.fn((levelId: string, chId: string) => { save = toggleLevelChallenge(save, levelId, chId); });
      const renderPreview = () => wrap(<LevelPreview level={lvl18} save={save} {...prevCbs} onToggleChallenge={onToggleChallenge} />);
      const view = render(renderPreview());

      for (const id of ['preview-tab-briefing', 'preview-tab-enemy', 'preview-tab-objectives', 'preview-tab-loadout', 'preview-brief-pane', 'preview-brief-visual-card']) {
        expect(view.getByTestId(id)).toBeTruthy();
      }
      expect(view.queryByTestId('preview-main-objective')).toBeNull();
      expect(view.queryByTestId('preview-active-challenges-banner')).toBeNull();

      fireEvent.press(view.getByTestId('preview-tab-objectives'));
      for (const id of ['preview-objectives-pane', 'preview-main-objective', 'preview-challenges', 'preview-toggle-intro']) {
        expect(view.getByTestId(id)).toBeTruthy();
      }

      fireEvent.press(view.getByTestId(`preview-challenge-toggle-${toggleCh.id}`));
      expect(onToggleChallenge).toHaveBeenCalledWith('1-8', toggleCh.id);
      view.rerender(renderPreview());
      expect(view.getByTestId('preview-active-challenges-banner')).toBeTruthy();

      fireEvent.press(view.getByTestId('preview-tab-enemy'));
      expect(view.getByTestId('preview-enemy-pane')).toBeTruthy();
      expect(view.getByTestId('preview-enemy-modifiers')).toBeTruthy();

      fireEvent.press(view.getByTestId('preview-tab-loadout'));
      expect(view.getByTestId('preview-loadout-pane')).toBeTruthy();
      expect(view.getByTestId('preview-charm-slots')).toBeTruthy();
      view.unmount();
    });

    it('marks inactive excess belt slots with Compact Belt notice on Weapon Belt tab when maxWeapons toggle is ON', () => {
      const compactLevel = LEVELS.find(l => levelChallengesOf(l).some(c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number'))!;
      const compactCh = levelChallengesOf(compactLevel).find(c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number')!;
      const maxed = createMaxedSave();
      const save = toggleLevelChallenge({ ...maxed, charms: maxed.armory.slice(0, 5) }, compactLevel.id, compactCh.id);
      const view = render(wrap(<LevelPreview level={compactLevel} save={save} initialTab="loadout" {...prevCbs} />));
      expect(view.getByTestId('preview-compact-belt-notice')).toBeTruthy();
      view.unmount();
    });

    it('produces honest Main Objective + Optional Challenge outcome rows via explainRunOutcome', () => {
      const lvl18 = getLevel('1-8');
      const run = { ...createRun(lvl18, createSaveBefore('1-8'), { seed: 3 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
      const rows = explainRunOutcome(lvl18, run, []);
      expect(rows[0]).toMatchObject({ kind: 'main', earned: true });
      expect(rows.length).toBe(1 + evaluateLevelChallenges(run).length);
      const offRow = rows.find(r => r.mode === 'toggle');
      expect([offRow?.turnedOff, offRow?.earned]).toEqual([true, false]);
    });

    it('keeps LevelResults star row, mastery caption, and companion quote consistent on incremental 3->5★ stage mastery with equal-height stars', () => {
      const lvl23 = getLevel('2-3');
      expect(levelMaxStars(lvl23)).toBe(5);
      const base = createSaveBefore('2-3');
      const saveWith3: AdventureSave = {
        ...base, selectedFighter: 'Sly Fox', unlockedFighters: [...new Set([...base.unlockedFighters, 'Sly Fox' as const])],
        clearedLevels: [...new Set([...(base.clearedLevels ?? []), '2-3'])], stars: { ...base.stars, '2-3': 3 },
        completedChallenges: { ...(base.completedChallenges ?? {}), '2-3': ['2-3:snare-cutter', '2-3:parry-dance'] },
        activeChallengeToggles: { ...(base.activeChallengeToggles ?? {}), '2-3': ['2-3:thick-canopy'] },
      };
      const baseRun = createRun(lvl23, saveWith3, { seed: 7 });
      const clutchRun = {
        ...baseRun, fighter: 'Sly Fox' as const, status: 'won' as const, endReason: 'defeated' as const, foeHp: 0,
        hearts: 1, maxHearts: 3, trapsDefused: 4, parriesLanded: 0,
        activeChallengeIds: ['2-3:thick-canopy'], completedChallengeIds: ['2-3:snare-cutter', '2-3:thick-canopy'],
        roundStats: { ...baseRun.roundStats, damageReceived: 2 },
        fightMetrics: baseRun.fightMetrics ? { ...baseRun.fightMetrics, parries: 0 } : baseRun.fightMetrics,
      };
      const runStars = computeStars(clutchRun);
      expect(runStars).toBe(3);
      const result = applyLevelResult(saveWith3, lvl23, runStars, 50, clutchRun);
      expect([levelStarsEarned(result.save, lvl23), result.newStarsEarned, isLevelMastered(result.save, lvl23)]).toEqual([5, 2, true]);

      const view = render(wrap(<LevelResults level={lvl23} run={clutchRun} stars={runStars} result={result} unlocksRevealed nextLevel={getLevel('2-4')} nextUnlocked {...resCbs} />));
      expect(assertEqualHeightStars(view, 5)).toBe(5);
      expect(view.getByTestId('results-shards').props.children).toBe('+2 new ★ banked · All 5 ★ mastered!');
      expect(view.getByText(/Every challenge star bagged!/)).toBeTruthy();
      expect(view.queryByText(/More challenge stars waiting/)).toBeNull();
      view.unmount();
    });

    it('renders all true star sockets on >5★ stages (e.g. 4-4 10★) at equal height without falsely capping at 5/5', () => {
      const lvl44 = getLevel('4-4'), maxS = levelMaxStars(lvl44);
      expect(maxS).toBeGreaterThan(5);
      const save = createSaveBefore('4-4'), ch0 = levelChallengesOf(lvl44)[0];
      const partialRun = { ...createRun(lvl44, save, { seed: 9 }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, completedChallengeIds: [ch0.id] };
      const result = applyLevelResult(save, lvl44, ch0.stars, 20, partialRun, { completedChallengeIds: [ch0.id] });
      const view = render(wrap(<LevelResults level={lvl44} run={partialRun} stars={ch0.stars} result={result} unlocksRevealed nextLevel={getLevel('4-5')} nextUnlocked {...resCbs} />));
      expect(assertEqualHeightStars(view, maxS)).toBe(ch0.stars);
      view.unmount();
    });
  });
});
