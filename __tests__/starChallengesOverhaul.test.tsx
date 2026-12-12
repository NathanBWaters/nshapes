/**
 * End-to-end verification of the Main Objective + 1–5★ Optional Challenges
 * overhaul (including toggleable difficulty challenges debuting at 1-8 and
 * the 3-tab Briefing | Enemy | Weapon Belt pre-fight sheet).
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LevelPreview from '@/adventure/components/LevelPreview';
import LevelResults from '@/adventure/components/LevelResults';
import { LEVELS, MAIN_LEVELS, getLevel } from '@/adventure/data/levels';
import {
  LEVEL_CHALLENGES,
  TOGGLE_CHALLENGES_DEBUT_LEVEL,
  composeChallengeModifiers,
  describeMainObjective,
  levelChallengesOf,
  levelMaxStars,
} from '@/adventure/data/levelChallenges';
import { BIOMES, worldNumber } from '@/adventure/data/biomes';
import { clearRewardOf } from '@/adventure/data/rewards';
import {
  CAMPAIGN_STARS,
  SLOT_4_UNLOCK_LEVEL,
  SLOT_5_UNLOCK_LEVEL,
  activeChallengeTogglesFor,
  applyLevelResult,
  charmSlots,
  completedChallengesFor,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  isLevelCleared,
  isLevelMastered,
  isLevelUnlocked,
  levelStarsEarned,
  toggleLevelChallenge,
  totalStarsEarned,
} from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import { createRun, computeStars } from '@/adventure/engine/run';
import {
  computeRunCompletedChallengeIds,
  evaluateLevelChallenges,
  explainRunOutcome,
} from '@/adventure/engine/challenges';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import type { AdventureSave, LevelDef } from '@/adventure/types';

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>
);

describe('Main Objective + 1–5★ Optional Challenges Overhaul', () => {
  describe('1. Campaign data integrity & progression curve', () => {
    it('defines valid Main Objective and 1–5★ Optional Challenges on all 61 campaign levels', () => {
      expect(LEVELS).toHaveLength(61);
      const bannedKinds = new Set(['useHints', 'graceSaves', 'noGrace']);

      let totalStars = 0;
      let toggleLevelCount = 0;
      let fiveStarCount = 0;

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
          if (ch.condition) {
            expect(bannedKinds.has(ch.condition.kind)).toBe(false);
          } else {
            expect(ch.mode).toBe('toggle');
          }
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
        for (const ch of chs) {
          expect(ch.mode).toBe('always_on');
          expect(ch.stars).toBe(1);
        }
      }

      const debut = levelChallengesOf(getLevel('1-8'));
      const toggleChs = debut.filter(c => c.mode === 'toggle');
      expect(toggleChs.length).toBeGreaterThanOrEqual(1);
      expect(toggleChs[0].modifier).toBeDefined();
    });

    it('escalates average challenge star rewards monotonically from World 1 to World 5 and aligns biome star gates', () => {
      const avgByWorld: number[] = [];
      for (let w = 1; w <= 5; w++) {
        const worldLevels = MAIN_LEVELS.filter(l => worldNumber(l.biome) === w);
        const allChs = worldLevels.flatMap(l => levelChallengesOf(l));
        const avg = allChs.reduce((s, c) => s + c.stars, 0) / allChs.length;
        avgByWorld.push(avg);
      }
      for (let i = 1; i < avgByWorld.length; i++) {
        expect(avgByWorld[i]).toBeGreaterThan(avgByWorld[i - 1]);
      }

      // Biome star gates stay strictly reachable using prior worlds' available stars
      let cumulativeAvailable = 0;
      for (let i = 0; i < BIOMES.length; i++) {
        const biome = BIOMES[i];
        expect(biome.starGate).toBeLessThanOrEqual(cumulativeAvailable);
        const worldLevels = LEVELS.filter(l => l.biome === biome.id);
        cumulativeAvailable += worldLevels.reduce((s, l) => s + levelMaxStars(l), 0);
      }
    });
  });

  describe('2. Toggleable difficulty modifiers in combat & independent star banking', () => {
    it('applies toggleable difficulty modifiers in createRun and only awards toggle stars when switched ON', () => {
      const lvl18 = getLevel('1-8');
      const chs = levelChallengesOf(lvl18);
      const toggleCh = chs.find(c => c.mode === 'toggle')!;
      expect(toggleCh).toBeDefined();

      const baseSave: AdventureSave = { ...createSaveBefore('1-8'), tailwindActive: true };
      const offRun = createRun(lvl18, baseSave, { seed: 42 });

      // Turning toggle ON clears Friendly Tailwind and records activeChallengeToggles['1-8']
      const toggledSave = toggleLevelChallenge(baseSave, '1-8', toggleCh.id);
      expect(toggledSave.tailwindActive).toBe(false);
      expect(activeChallengeTogglesFor(toggledSave, '1-8')).toEqual([toggleCh.id]);

      const reliefOn = resolveRunReliefOptions(lvl18, toggledSave);
      const onRun = createRun(lvl18, toggledSave, { seed: 42, relief: reliefOn });

      // Confirm modifier visibly took effect on the live run
      const mod = composeChallengeModifiers(chs, [toggleCh.id]);
      if (mod.foeHpBonusPct) {
        expect(onRun.foeMaxHp).toBeGreaterThan(offRun.foeMaxHp);
      }
      if (mod.clockPenaltyPct) {
        if (onRun.movesLeft !== null && offRun.movesLeft !== null) {
          expect(onRun.movesLeft).toBeLessThan(offRun.movesLeft);
        }
        if (onRun.timeLeft !== null && offRun.timeLeft !== null) {
          expect(onRun.timeLeft).toBeLessThan(offRun.timeLeft);
        }
      }
      if (mod.heartsCap !== undefined) {
        expect(onRun.maxHearts!).toBeLessThanOrEqual(mod.heartsCap);
      }

      // Winning with toggle OFF does NOT award the toggle challenge's stars
      const offWon = { ...offRun, status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
      expect(computeRunCompletedChallengeIds(offWon)).not.toContain(toggleCh.id);

      // Winning with toggle ON awards the toggle challenge's stars!
      const onWon = { ...onRun, status: 'won' as const, endReason: 'defeated' as const, foeHp: 0 };
      expect(computeRunCompletedChallengeIds(onWon)).toContain(toggleCh.id);
      expect(computeStars(onWon)).toBeGreaterThanOrEqual(toggleCh.stars);

      // Toggling OFF again removes it cleanly
      const offAgain = toggleLevelChallenge(toggledSave, '1-8', toggleCh.id);
      expect(activeChallengeTogglesFor(offAgain, '1-8')).toEqual([]);
    });

    it('enforces Compact Belt (maxWeapons) toggle cap in createRun', () => {
      const compactLevel: LevelDef = LEVELS.find(l =>
        levelChallengesOf(l).some(c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number')
      )!;
      expect(compactLevel).toBeDefined();
      const compactCh = levelChallengesOf(compactLevel).find(
        c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number'
      )!;
      const cap = compactCh.modifier!.maxWeapons!;

      const maxed = createMaxedSave();
      const fullBeltSave: AdventureSave = {
        ...maxed,
        charms: maxed.armory.slice(0, 5),
      };
      const toggledSave = toggleLevelChallenge(fullBeltSave, compactLevel.id, compactCh.id);
      const relief = resolveRunReliefOptions(compactLevel, toggledSave);
      expect(relief.challengeModifier?.maxWeapons).toBe(cap);

      const run = createRun(compactLevel, toggledSave, { seed: 7, relief });
      expect(run.weapons.length).toBeLessThanOrEqual(cap);
    });

    it('clears Main Objective with 0 Optional Challenge stars, unlocks next stage & Boss slots, and banks challenges independently across runs', () => {
      // 1. Clearing 1-2 with 0 Optional Challenge stars still clears, pays unified Clear Reward, and unlocks 1-3
      const before12 = createSaveBefore('1-2');
      const lvl12 = getLevel('1-2');
      const [chA, chB] = levelChallengesOf(lvl12);
      const base12 = createRun(lvl12, before12, { seed: 11 });

      const zeroStarWin = {
        ...base12,
        status: 'won' as const,
        endReason: 'defeated' as const,
        foeHp: 0,
        colorSets: { red: 0, green: 0, purple: 0 },
        roundStats: { ...base12.roundStats, maxStreak: 1 },
      };
      expect(computeStars(zeroStarWin)).toBe(0);

      const r0 = applyLevelResult(before12, lvl12, 0, 15, zeroStarWin);
      expect(r0.cleared).toBe(true);
      expect(r0.firstClear).toBe(true);
      expect(isLevelCleared(r0.save, '1-2')).toBe(true);
      expect(isLevelUnlocked(r0.save, getLevel('1-3'))).toBe(true);
      expect(levelStarsEarned(r0.save, lvl12)).toBe(0);
      expect(r0.starCoins).toBe(clearRewardOf(lvl12).coins);
      expect(r0.save.armory).toContain('magnet');

      // LevelResults celebrates 0★ Main Objective victory (never Defeat!)
      const resView = render(
        wrap(
          <LevelResults
            level={lvl12}
            run={zeroStarWin}
            stars={0}
            result={r0}
            unlocksRevealed
            nextLevel={getLevel('1-3')}
            nextUnlocked
            onRetry={() => {}}
            onNext={() => {}}
            onMap={() => {}}
            onCamp={() => {}}
          />
        )
      );
      expect(resView.getByTestId('results-title').props.children).toBe('STAGE CLEARED!');
      expect(resView.getByTestId('results-star-breakdown')).toBeTruthy();
      resView.unmount();

      // 2. Run 2 completes ONLY Challenge A -> banks chA.stars, pays chA coins, zero duplicate clear coins
      const runA = { ...zeroStarWin, colorSets: { red: 2, green: 0, purple: 0 } };
      const rA = applyLevelResult(r0.save, lvl12, computeStars(runA), 10, runA);
      expect(completedChallengesFor(rA.save, '1-2')).toEqual([chA.id]);
      expect(levelStarsEarned(rA.save, lvl12)).toBe(chA.stars);
      expect(rA.starCoins).toBe(chA.coins);
      expect(isLevelMastered(rA.save, lvl12)).toBe(false);

      // 3. Run 3 completes ONLY Challenge B -> banks BOTH chA and chB independently!
      const runB = { ...zeroStarWin, roundStats: { ...zeroStarWin.roundStats, maxStreak: 4 } };
      const rB = applyLevelResult(rA.save, lvl12, computeStars(runB), 10, runB);
      expect(completedChallengesFor(rB.save, '1-2')).toEqual([chA.id, chB.id]);
      expect(levelStarsEarned(rB.save, lvl12)).toBe(chA.stars + chB.stars);
      expect(rB.starCoins).toBe(chB.coins);
      expect(isLevelMastered(rB.save, lvl12)).toBe(true);

      // 4. Boss 4th & 5th weapon slots unlock cleanly even on 0★ Main Objective clears
      const beforeW1Boss = createSaveBefore(SLOT_4_UNLOCK_LEVEL);
      expect(charmSlots(beforeW1Boss)).toBe(3);
      const afterW1Boss = applyLevelResult(beforeW1Boss, getLevel(SLOT_4_UNLOCK_LEVEL), 0, 0, undefined, { cleared: true });
      expect(charmSlots(afterW1Boss.save)).toBe(4);

      const beforeW2Boss = createSaveBefore(SLOT_5_UNLOCK_LEVEL);
      expect(charmSlots(beforeW2Boss)).toBe(4);
      const afterW2Boss = applyLevelResult(beforeW2Boss, getLevel(SLOT_5_UNLOCK_LEVEL), 0, 0, undefined, { cleared: true });
      expect(charmSlots(afterW2Boss.save)).toBe(5);
    });

    it('losslessly migrates legacy 1–3★ saves into clearedLevels and completedChallenges', () => {
      const legacy = {
        ...createNewSave(),
        version: 1,
        stars: { '1-1': 3, '1-2': 2, '1-3': 1, '2-1': 3 },
      };
      const hydrated = hydrateAdventureSave(legacy)!;
      expect(hydrated).not.toBeNull();
      expect(isLevelCleared(hydrated, '1-1')).toBe(true);
      expect(isLevelCleared(hydrated, '1-2')).toBe(true);
      expect(isLevelCleared(hydrated, '1-3')).toBe(true);
      expect(isLevelCleared(hydrated, '2-1')).toBe(true);
      expect(hydrated.coinsUnlocked).toBe(true);
      expect(hydrated.workshopUnlocked).toBe(true);
      expect(hydrated.armory).toContain('blast-powder');
      expect(hydrated.armory).toContain('magnet');
      expect(hydrated.armory).toContain('life-vessel');
      expect(completedChallengesFor(hydrated, '2-1').length).toBeGreaterThanOrEqual(1);
      expect(totalStarsEarned(hydrated)).toBeGreaterThanOrEqual(4);
    });
  });

  describe('3. 3-Tab Pre-Fight Briefing UI (Briefing | Enemy | Weapon Belt)', () => {
    it('renders Briefing, Enemy, and Weapon Belt tabs cleanly and live-updates modifiers on 1-8 toggle', () => {
      const lvl18 = getLevel('1-8');
      const toggleCh = levelChallengesOf(lvl18).find(c => c.mode === 'toggle')!;
      let save = createSaveBefore('1-8');
      const onToggleChallenge = jest.fn((levelId: string, chId: string) => {
        save = toggleLevelChallenge(save, levelId, chId);
      });
      const noop = () => {};

      const renderPreview = () =>
        wrap(
          <LevelPreview
            level={lvl18}
            save={save}
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={noop}
            onToggleChallenge={onToggleChallenge}
          />
        );

      const view = render(renderPreview());

      // All 3 tabs exist: Briefing | Enemy | Weapon Belt
      expect(view.getByTestId('preview-tab-briefing')).toBeTruthy();
      expect(view.getByTestId('preview-tab-enemy')).toBeTruthy();
      expect(view.getByTestId('preview-tab-loadout')).toBeTruthy();

      // Tab 1 (Briefing): Main Objective, Optional Challenges, 1-8 toggle intro banner, toggle switch
      expect(view.getByTestId('preview-main-objective')).toBeTruthy();
      expect(view.getByTestId('preview-challenges')).toBeTruthy();
      expect(view.getByTestId('preview-toggle-intro')).toBeTruthy();
      expect(view.queryByTestId('preview-active-challenges-banner')).toBeNull();

      // Flip the 1-8 difficulty challenge ON
      fireEvent.press(view.getByTestId(`preview-challenge-toggle-${toggleCh.id}`));
      expect(onToggleChallenge).toHaveBeenCalledWith('1-8', toggleCh.id);
      view.rerender(renderPreview());

      // Active challenge banner appears in footer immediately
      expect(view.getByTestId('preview-active-challenges-banner')).toBeTruthy();

      // Switch to Tab 2 (Enemy): shows Enemy dossier + active modifiers
      fireEvent.press(view.getByTestId('preview-tab-enemy'));
      expect(view.getByTestId('preview-enemy-pane')).toBeTruthy();
      expect(view.getByTestId('preview-enemy-modifiers')).toBeTruthy();

      // Switch to Tab 3 (Weapon Belt): shows belt slots & armory picker
      fireEvent.press(view.getByTestId('preview-tab-loadout'));
      expect(view.getByTestId('preview-loadout-pane')).toBeTruthy();
      expect(view.getByTestId('preview-charm-slots')).toBeTruthy();

      view.unmount();
    });

    it('marks inactive excess belt slots with Compact Belt notice on Weapon Belt tab when maxWeapons toggle is ON', () => {
      const compactLevel = LEVELS.find(l =>
        levelChallengesOf(l).some(c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number')
      )!;
      const compactCh = levelChallengesOf(compactLevel).find(
        c => c.mode === 'toggle' && typeof c.modifier?.maxWeapons === 'number'
      )!;
      const maxed = createMaxedSave();
      const save = toggleLevelChallenge(
        { ...maxed, charms: maxed.armory.slice(0, 5) },
        compactLevel.id,
        compactCh.id
      );
      const noop = () => {};
      const view = render(
        wrap(
          <LevelPreview
            level={compactLevel}
            save={save}
            initialTab="loadout"
            onClose={noop}
            onPlay={noop}
            onSelectFighter={noop}
            onSelectCharm={noop}
            onShowMechanic={noop}
          />
        )
      );
      expect(view.getByTestId('preview-compact-belt-notice')).toBeTruthy();
      view.unmount();
    });

    it('produces honest Main Objective + Optional Challenge outcome rows via explainRunOutcome', () => {
      const lvl18 = getLevel('1-8');
      const save = createSaveBefore('1-8');
      const run = {
        ...createRun(lvl18, save, { seed: 3 }),
        status: 'won' as const,
        endReason: 'defeated' as const,
        foeHp: 0,
      };
      const evals = evaluateLevelChallenges(run);
      const rows = explainRunOutcome(lvl18, run, []);
      expect(rows[0]).toMatchObject({ kind: 'main', earned: true });
      expect(rows.length).toBe(1 + evals.length);
      // Toggle challenge left OFF is explicitly marked turnedOff
      const offRow = rows.find(r => r.mode === 'toggle');
      expect(offRow?.turnedOff).toBe(true);
      expect(offRow?.earned).toBe(false);
    });

    it('keeps LevelResults star row, mastery caption, and companion quote consistent on incremental 3->5★ stage mastery with equal-height stars', () => {
      const lvl23 = getLevel('2-3');
      expect(levelMaxStars(lvl23)).toBe(5);
      const base = createSaveBefore('2-3');
      const saveWith3Saved: AdventureSave = {
        ...base,
        selectedFighter: 'Sly Fox',
        unlockedFighters: [...new Set([...base.unlockedFighters, 'Sly Fox' as const])],
        clearedLevels: [...new Set([...(base.clearedLevels ?? []), '2-3'])],
        stars: { ...base.stars, '2-3': 3 },
        completedChallenges: {
          ...(base.completedChallenges ?? {}),
          '2-3': ['2-3:snare-cutter', '2-3:parry-dance'],
        },
        activeChallengeToggles: {
          ...(base.activeChallengeToggles ?? {}),
          '2-3': ['2-3:thick-canopy'],
        },
      };
      const baseRun = createRun(lvl23, saveWith3Saved, { seed: 7 });
      // Earned Snare Cutter (+1, already saved) + Thick Canopy (+2, NEW) = 3★ in THIS run, bringing stage total 3->5★ mastered!
      const clutchRun = {
        ...baseRun,
        fighter: 'Sly Fox' as const,
        status: 'won' as const,
        endReason: 'defeated' as const,
        foeHp: 0,
        hearts: 1,
        maxHearts: 3,
        trapsDefused: 4,
        parriesLanded: 0,
        activeChallengeIds: ['2-3:thick-canopy'],
        completedChallengeIds: ['2-3:snare-cutter', '2-3:thick-canopy'],
        roundStats: { ...baseRun.roundStats, damageReceived: 2 },
        fightMetrics: baseRun.fightMetrics ? { ...baseRun.fightMetrics, parries: 0 } : baseRun.fightMetrics,
      };
      const runStars = computeStars(clutchRun);
      expect(runStars).toBe(3);
      const result = applyLevelResult(saveWith3Saved, lvl23, runStars, 50, clutchRun);
      expect(levelStarsEarned(result.save, lvl23)).toBe(5);
      expect(result.newStarsEarned).toBe(2);
      expect(isLevelMastered(result.save, lvl23)).toBe(true);

      const view = render(
        wrap(
          <LevelResults
            level={lvl23}
            run={clutchRun}
            stars={runStars}
            result={result}
            unlocksRevealed
            nextLevel={getLevel('2-4')}
            nextUnlocked
            onRetry={() => {}}
            onNext={() => {}}
            onMap={() => {}}
            onCamp={() => {}}
          />
        )
      );

      // All 5 star sockets are filled and share identical height with zero marginBottom arch lift
      const heights = new Set<number>();
      for (let i = 0; i < 5; i++) {
        const starEl = view.getByTestId(`results-star-${i}`);
        expect(starEl.props.accessibilityState?.selected).toBe(true);
        const flat = Array.isArray(starEl.props.style)
          ? Object.assign({}, ...starEl.props.style.filter(Boolean))
          : starEl.props.style;
        heights.add(flat.height);
        expect(flat.marginBottom ?? 0).toBe(0);
      }
      expect(heights.size).toBe(1);

      expect(view.getByTestId('results-shards').props.children).toBe(
        '+2 new ★ banked · All 5 ★ mastered!'
      );
      // Companion bubble celebrates full mastery instead of claiming more stars remain
      expect(view.getByText(/Every challenge star bagged!/)).toBeTruthy();
      expect(view.queryByText(/More challenge stars waiting/)).toBeNull();
      view.unmount();
    });

    it('renders all true star sockets on >5★ stages (e.g. 4-4 10★) at equal height without falsely capping at 5/5', () => {
      const lvl44 = getLevel('4-4');
      const maxS = levelMaxStars(lvl44);
      expect(maxS).toBeGreaterThan(5);
      const save = createSaveBefore('4-4');
      const baseRun = createRun(lvl44, save, { seed: 9 });
      const ch0 = levelChallengesOf(lvl44)[0];
      const partialRun = {
        ...baseRun,
        status: 'won' as const,
        endReason: 'defeated' as const,
        foeHp: 0,
        completedChallengeIds: [ch0.id],
      };
      const result = applyLevelResult(save, lvl44, ch0.stars, 20, partialRun, {
        completedChallengeIds: [ch0.id],
      });
      const view = render(
        wrap(
          <LevelResults
            level={lvl44}
            run={partialRun}
            stars={ch0.stars}
            result={result}
            unlocksRevealed
            nextLevel={getLevel('4-5')}
            nextUnlocked
            onRetry={() => {}}
            onNext={() => {}}
            onMap={() => {}}
            onCamp={() => {}}
          />
        )
      );

      const heights = new Set<number>();
      let selectedCount = 0;
      for (let i = 0; i < maxS; i++) {
        const starEl = view.getByTestId(`results-star-${i}`);
        if (starEl.props.accessibilityState?.selected) selectedCount += 1;
        const flat = Array.isArray(starEl.props.style)
          ? Object.assign({}, ...starEl.props.style.filter(Boolean))
          : starEl.props.style;
        heights.add(flat.height);
        expect(flat.marginBottom ?? 0).toBe(0);
      }
      expect(selectedCount).toBe(ch0.stars);
      expect(heights.size).toBe(1);
      view.unmount();
    });
  });
});
