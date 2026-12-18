/**
 * Comprehensive verification suite for all 13 Top 100 UI/UX & Accessibility items
 * owned by the camp/modals/map lane:
 * #31, #59, #68, #71, #72, #74, #75, #76, #77, #78, #93, #94, #100.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import AdventureMap from '@/adventure/components/AdventureMap';
import BountyBoard from '@/adventure/components/BountyBoard';
import Camp from '@/adventure/components/Camp';
import DamageSourceExplainer from '@/adventure/components/DamageSourceExplainer';
import DefeatOverlay from '@/adventure/components/DefeatOverlay';
import FieldGuide from '@/adventure/components/FieldGuide';
import FriendRescueModal from '@/adventure/components/FriendRescueModal';
import LevelPreview from '@/adventure/components/LevelPreview';
import LevelResults from '@/adventure/components/LevelResults';
import { SummitLockedEvolutionsCard } from '@/adventure/components/LockedEvolutionCard';
import { MapTiltShiftLens } from '@/adventure/components/MapTiltShiftLens';
import MatchBreakdownReceipt from '@/adventure/components/MatchBreakdownReceipt';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import SetExamplesModal from '@/adventure/components/SetExamplesModal';
import { WeaponEvolutionChip, WeaponOfferRow } from '@/adventure/components/SharedCards';
import StoryIntro from '@/adventure/components/StoryIntro';
import { StoryTopBar } from '@/adventure/components/storybookChrome';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { WORLD_TRANSIT_SPECS, WorldTransitStation } from '@/adventure/components/WorldTransitDevice';
import * as coachMod from '@/adventure/coach';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { FIGHTER_COMPLEXITY_ORDER } from '@/adventure/data/fighters';
import { getLevel, MAIN_LEVELS } from '@/adventure/data/levels';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { getMechanic } from '@/adventure/data/mechanics';
import { EXAMPLE_ROTATE_MS } from '@/adventure/data/setExamples';
import { createRun } from '@/adventure/engine/run';
import { applyLevelResult, createMaxedSave, createNewSave, createSaveBefore, refundAllCamp } from '@/adventure/progress';
import type { AdventureSave, FightLogEntry, SetIgnition } from '@/adventure/types';
import { __resetKeyboardNavForTests } from '@/hooks/useKeyboardNav';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import { storage } from '@/utils/storage';
import { withWebKeyEnv } from './testUtils/audioFxTestHarness';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioSpies());

const mockOpenItemFeedback = jest.fn();
jest.mock('@/feedback/FeedbackContext', () => ({
  useItemFeedback: () => ({ openItemFeedback: mockOpenItemFeedback }),
}));

let mockReducedMotion = false;
jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

const noop = () => {};

const collectText = (node: unknown): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (!node || typeof node !== 'object') return '';
  const rec = node as { children?: unknown[]; props?: { children?: unknown } };
  if (Array.isArray(rec.children)) return rec.children.map(collectText).join(' ');
  if (rec.props && 'children' in rec.props) return collectText(rec.props.children);
  return '';
};

const collectFontSizes = (node: unknown, out: number[] = []): number[] => {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectFontSizes(child, out);
    return out;
  }
  const rec = node as { type?: string; props?: { style?: unknown }; children?: unknown[] };
  if (rec.type === 'Text' && rec.props?.style) {
    const flat = StyleSheet.flatten(rec.props.style as never) as { fontSize?: number } | undefined;
    if (typeof flat?.fontSize === 'number') out.push(flat.fontSize);
  }
  if (Array.isArray(rec.children)) {
    for (const child of rec.children) collectFontSizes(child, out);
  }
  return out;
};

const OWNED_COMPONENT_FILES = [
  'AdventureMap.tsx',
  'Camp.tsx',
  'LevelPreview.tsx',
  'LevelResults.tsx',
  'DefeatOverlay.tsx',
  'SetExamplesModal.tsx',
  'StoryIntro.tsx',
  'MechanicIntro.tsx',
  'UnlockReveal.tsx',
  'DamageSourceExplainer.tsx',
  'MatchBreakdownReceipt.tsx',
  'WeaponExplainer.tsx',
  'SharedCards.tsx',
  'BountyBoard.tsx',
  'FieldGuide.tsx',
  'LockedEvolutionCard.tsx',
  'MapTiltShiftLens.tsx',
  'WorldTransitDevice.tsx',
  'storybookChrome.tsx',
  'FriendRescueModal.tsx',
  'ParryPreviewCard.tsx',
] as const;

describe('Top 100 Camp / Map / Modals Verification Suite', () => {
  beforeEach(() => {
    storage.clearAll();
    TextSizeStorage.set('normal');
    mockReducedMotion = false;
    mockOpenItemFeedback.mockClear();
    __resetKeyboardNavForTests();
    jest.clearAllMocks();
  });

  afterEach(() => {
    TextSizeStorage.set('normal');
    mockReducedMotion = false;
    __resetKeyboardNavForTests();
    jest.useRealTimers();
  });

  describe('#31 Large Text (useTextScale) across core modal & camp screens', () => {
    it('visibly increases rendered font sizes when TextSizeStorage switches to large across Camp, LevelPreview, DefeatOverlay, FriendRescueModal, and StoryTopBar', () => {
      const save = createMaxedSave();
      const lvl14 = getLevel('1-4');
      const run12 = { ...createRun(getLevel('1-2'), createSaveBefore('1-2'), { seed: 12 }), status: 'lost' as const, endReason: 'hearts' as const, hearts: 0, foeHp: 10, foeMaxHp: 42 };
      const res12 = applyLevelResult({ ...createSaveBefore('1-2'), coinsUnlocked: false }, getLevel('1-2'), 0, 0, run12);

      const measureMaxFont = (renderEl: () => React.ReactElement) => {
        TextSizeStorage.set('normal');
        const normalView = render(wrap(renderEl()));
        const normalMax = Math.max(...collectFontSizes(normalView.toJSON()));
        normalView.unmount();

        TextSizeStorage.set('large');
        const largeView = render(wrap(renderEl()));
        const largeMax = Math.max(...collectFontSizes(largeView.toJSON()));
        largeView.unmount();
        return { normalMax, largeMax };
      };

      for (const factory of [
        () => <Camp save={save} onChange={noop} onClose={noop} />,
        () => <LevelPreview level={lvl14} save={save} onClose={noop} onPlay={noop} onSelectFighter={noop} onSelectCharm={noop} onShowMechanic={noop} />,
        () => <DefeatOverlay level={getLevel('1-2')} run={run12} result={res12} onRetry={noop} onFullBreakdown={noop} onCamp={noop} onMap={noop} />,
        () => <FriendRescueModal keyDef={MAP_KEYS[0]} save={createSaveBefore('1-5', { leaveKeysReady: true })} onRescue={noop} onUseFighter={noop} onClose={noop} />,
        () => <StoryTopBar prefix="story" count={3} index={0} paused={false} pauseLabel="Pause" skipLabel="Skip" onTogglePause={noop} onSkip={noop} />,
      ]) {
        const { normalMax, largeMax } = measureMaxFont(factory);
        expect(largeMax).toBeGreaterThan(normalMax);
      }
    });
  });

  describe('#59 FriendRescueModal gates World 1 keys to beginner starters and shows all locked friends on World 2+ keys', () => {
    it('renders beginner-friendly starters on World 1 keys and every locked fighter in complexity order on World 2+ keys', () => {
      const save = createSaveBefore('1-5', { leaveKeysReady: true });
      const w1View = render(
        wrap(<FriendRescueModal keyDef={MAP_KEYS[0]} save={save} onRescue={noop} onUseFighter={noop} onClose={noop} />)
      );
      for (const fighterName of ['Sly Fox', 'Emperor Penguin', 'Corgi', 'Panda', 'Axolotl']) {
        expect(w1View.getByTestId(`rescue-option-${fighterName}`)).toBeTruthy();
      }
      expect(w1View.queryByTestId('rescue-option-Plump Pig')).toBeNull();
      w1View.unmount();

      const w2View = render(
        wrap(<FriendRescueModal keyDef={MAP_KEYS[3]} save={save} onRescue={noop} onUseFighter={noop} onClose={noop} />)
      );
      for (const fighterName of FIGHTER_COMPLEXITY_ORDER) {
        expect(w2View.getByTestId(`rescue-option-${fighterName}`)).toBeTruthy();
      }
      expect(w2View.getByText(/Pick any of your 14 caged friends/i)).toBeTruthy();
    });
  });

  describe('#68 SummitLockedEvolutionsCard removes stale Shop Tomes copy', () => {
    it('never mentions Shop Tomes in visible text or accessibilityLabel', () => {
      const view = render(wrap(<SummitLockedEvolutionsCard weaponId="blast-powder" lockedCount={2} />));
      const allText = collectText(view.toJSON());
      expect(allText).not.toMatch(/Shop\s*Tomes/i);
      const rootLabel = view.getByTestId('evo-summit-locked-blast-powder').props.accessibilityLabel as string;
      expect(rootLabel).not.toMatch(/Shop\s*Tomes/i);
      expect(allText).toMatch(/Defeat Elites or Act Bosses/i);
    });
  });

  describe('#71 11px typography floor & 44x44 touch targets', () => {
    it('keeps zero fontSize literals or scaleText base sizes below 11px across all 21 owned components', () => {
      const root = path.resolve(__dirname, '../src/adventure/components');
      const violations: string[] = [];
      for (const file of OWNED_COMPONENT_FILES) {
        const src = fs.readFileSync(path.join(root, file), 'utf8');
        for (const m of src.matchAll(/fontSize\s*:\s*([0-9]+(?:\.[0-9]+)?)/g)) {
          if (parseFloat(m[1]) < 11) violations.push(`${file}: fontSize ${m[1]}`);
        }
        for (const m of src.matchAll(/scaleText\(\s*([0-9]+(?:\.[0-9]+)?)/g)) {
          if (parseFloat(m[1]) < 11) violations.push(`${file}: scaleText(${m[1]})`);
        }
      }
      expect(violations).toEqual([]);
    });

    it('ensures AdventureMap top bar controls meet >= 44x44 effective touch targets', () => {
      const save = createMaxedSave();
      const view = render(
        wrap(
          <AdventureMap
            save={save}
            onSelectLevel={noop}
            onOpenCamp={noop}
            onOpenGuide={noop}
            onExit={noop}
            onOpenCoop={noop}
          />
        )
      );
      const backStyle = StyleSheet.flatten(view.getByTestId('map-back-menu').props.style);
      expect(Math.max(backStyle.width ?? 0, backStyle.minWidth ?? 0)).toBeGreaterThanOrEqual(44);
      expect(Math.max(backStyle.height ?? 0, backStyle.minHeight ?? 0)).toBeGreaterThanOrEqual(44);

      const coopEl = view.getByTestId('map-coop-btn');
      const coopStyle = StyleSheet.flatten(coopEl.props.style);
      const coopHitSlop = coopEl.props.hitSlop ?? { top: 0, bottom: 0, left: 0, right: 0 };
      const coopEffH = (coopStyle.minHeight ?? coopStyle.height ?? 0) + (coopHitSlop.top ?? 0) + (coopHitSlop.bottom ?? 0);
      expect(Math.max(coopStyle.minWidth ?? 0, coopStyle.width ?? 0)).toBeGreaterThanOrEqual(44);
      expect(coopEffH).toBeGreaterThanOrEqual(44);
    });
  });

  describe('#72 Unified keyboard navigation (StoryIntro, MechanicIntro & Camp Escape layering)', () => {
    it('StoryIntro and MechanicIntro have zero raw window.addEventListener(keydown) calls', () => {
      const root = path.resolve(__dirname, '../src/adventure/components');
      for (const file of ['StoryIntro.tsx', 'MechanicIntro.tsx']) {
        const src = fs.readFileSync(path.join(root, file), 'utf8');
        expect(src).not.toMatch(/addEventListener\(\s*['"]keydown['"]/);
        expect(src).toMatch(/useKeyboardNav\(/);
      }
    });

    it('StoryIntro responds to Escape and Enter via useKeyboardNav without raw window listeners', async () => {
      await withWebKeyEnv(async win => {
        const onDone = jest.fn();
        const view = render(wrap(<StoryIntro fighter="Orange Tabby" onDone={onDone} />));
        expect(view.queryByTestId('story-paused-pill')).toBeNull();
        act(() => { win.dispatchKey('Escape'); });
        expect(view.getByTestId('story-paused-pill')).toBeTruthy();
        act(() => { win.dispatchKey('Enter'); });
        expect(view.queryByTestId('story-paused-pill')).toBeNull();
      });
    });

    it('Camp Escape closes Armory drawer first, then returns from sub-tab to Hub, before closing Camp', async () => {
      await withWebKeyEnv(async win => {
        const save = createMaxedSave();
        const onClose = jest.fn();
        const view = render(wrap(<Camp save={save} onChange={noop} onClose={onClose} initialTab="armory" />));

        // Open Armory weapon detail drawer
        fireEvent.press(view.getByTestId(`camp-armory-${save.armory[0]}`));
        expect(view.getByTestId('camp-armory-guide')).toBeTruthy();

        // 1st Escape closes Armory drawer only (stays on Armory tab, does not close Camp)
        act(() => { win.dispatchKey('Escape'); });
        expect(view.queryByTestId('camp-armory-guide')).toBeNull();
        expect(view.getByTestId('camp-belt-zone')).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();

        // 2nd Escape returns from Armory tab to Camp Hub (does not close Camp)
        act(() => { win.dispatchKey('Escape'); });
        expect(view.getByLabelText('Back to map')).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();
      });
    });
  });

  describe('#74 Workshop Refund All 2-step confirmation guard', () => {
    it('requires confirmation tap, supports Cancel, and executes refundAllCamp on second tap', () => {
      const save: AdventureSave = {
        ...createMaxedSave(),
        coins: 500,
        upgrades: { tough_hide: 2 },
      };
      const onChange = jest.fn();
      const view = render(wrap(<Camp save={save} onChange={onChange} onClose={noop} initialTab="workshop" />));

      // First press arms confirmation without refunding
      fireEvent.press(view.getByTestId('camp-refund-all'));
      expect(onChange).not.toHaveBeenCalled();
      expect(view.getByText(/Confirm Refund All\?/i)).toBeTruthy();
      expect(view.getByTestId('camp-refund-all-cancel')).toBeTruthy();

      // Cancel aborts confirmation cleanly
      fireEvent.press(view.getByTestId('camp-refund-all-cancel'));
      expect(onChange).not.toHaveBeenCalled();
      expect(view.queryByTestId('camp-refund-all-cancel')).toBeNull();

      // Re-arm and confirm executes refundAllCamp
      fireEvent.press(view.getByTestId('camp-refund-all'));
      fireEvent.press(view.getByTestId('camp-refund-all'));
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(refundAllCamp(save));
    });
  });

  describe('#75 LevelResults keeps Damage Story, Replay, Share & Fun Rating reachable before claiming rewards', () => {
    it('shows pending review quick-bar and lifts Replay/Fun controls even while rewards are unclaimed', () => {
      const lvl = getLevel('1-5');
      const save = createSaveBefore('1-5');
      const baseRun = createRun(lvl, save, { seed: 5 });
      const sampleLog: FightLogEntry = {
        t: 3200,
        wave: 0,
        kind: 'set',
        label: 'All Different (+18)',
        damage: 18,
        setDamage: 18,
        coins: 0,
        hearts: 3,
        heartsDelta: 0,
        foeHp: 0,
        foeMaxHp: 100,
        lines: [],
      };
      const run = { ...baseRun, status: 'won' as const, foeHp: 0, matches: 8, score: 420, log: [sampleLog, { ...sampleLog, t: 6400 }] };
      const result = applyLevelResult(save, lvl, 3, 20, run);
      const onReplayOpened = jest.fn();
      const onOpenUnlocks = jest.fn();
      const onUserInspecting = jest.fn();

      const view = render(
        wrap(
          <LevelResults
            level={lvl}
            run={run}
            stars={3}
            result={result}
            unlocksRevealed={false}
            pendingUnlocksCount={1}
            onOpenUnlocks={onOpenUnlocks}
            onUserInspecting={onUserInspecting}
            onReplayOpened={onReplayOpened}
            nextLevel={getLevel('1-6')}
            nextUnlocked
            onNext={noop}
            onRetry={noop}
            onCamp={noop}
            onMap={noop}
            onRateFun={noop}
          />
        )
      );

      // Claim CTA stays primary and post-claim nav stays gated
      expect(view.getByTestId('results-claim-rewards')).toBeTruthy();
      expect(view.queryByTestId('results-map')).toBeNull();
      expect(view.queryByTestId('results-next')).toBeNull();

      // Pending quick-review bar + lifted Replay & Fun rating remain immediately reachable
      expect(view.getByTestId('results-pending-review-bar')).toBeTruthy();
      expect(view.getByTestId('results-pending-damage')).toBeTruthy();
      expect(view.getByTestId('results-replay')).toBeTruthy();
      expect(view.getByTestId('results-fun-up')).toBeTruthy();

      fireEvent.press(view.getByTestId('results-pending-replay'));
      expect(onReplayOpened).toHaveBeenCalledTimes(1);
      expect(onUserInspecting).toHaveBeenCalled();

      fireEvent.press(view.getByTestId('results-claim-rewards'));
      expect(onOpenUnlocks).toHaveBeenCalledTimes(1);
    });
  });

  describe('#76 SetExamplesModal Escape, Skip button & Reduced Motion rotation stop', () => {
    it('shows visible Skip button on tooltip stage and dismisses cleanly', () => {
      const onDismiss = jest.fn();
      const view = render(wrap(<SetExamplesModal guideId="color" fighter="Orange Tabby" onDismiss={onDismiss} />));
      expect(view.getByTestId('set-examples-skip')).toBeTruthy();
      fireEvent.press(view.getByTestId('set-examples-skip'));
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('dismisses on Escape via useKeyboardNav on tooltip stage', async () => {
      await withWebKeyEnv(async win => {
        const onDismissEsc = jest.fn();
        render(wrap(<SetExamplesModal guideId="color" fighter="Orange Tabby" onDismiss={onDismissEsc} />));
        act(() => { win.dispatchKey('Escape'); });
        expect(onDismissEsc).toHaveBeenCalledTimes(1);
      });
    });

    it('pauses automatic card example rotation when useReducedMotion is true', () => {
      jest.useFakeTimers();
      mockReducedMotion = true;
      const view = render(wrap(<SetExamplesModal guideId="color" fighter="Orange Tabby" onDismiss={noop} />));
      fireEvent.press(view.getByTestId('tutorial-tooltip-next'));
      const before = collectText(view.toJSON());
      act(() => { jest.advanceTimersByTime(EXAMPLE_ROTATE_MS * 3); });
      const after = collectText(view.toJSON());
      expect(after).toBe(before);
    });
  });

  describe('#77 Navigation, Armory equip/backdrop, single-tap map & locked transit toast', () => {
    it('keeps Camp ManilaTabs mounted on Bounties tab and exposes explicit Armory Equip/Unequip button & return bar when drawer is open', () => {
      const baseSave = createMaxedSave();
      const save: AdventureSave = { ...baseSave, bountiesUnlocked: true };
      const onChange = jest.fn();
      const onReturnToLevel = jest.fn();
      const view = render(
        wrap(
          <Camp
            save={save}
            onChange={onChange}
            onClose={noop}
            initialTab="bounties"
            returnLevel={getLevel('1-5')}
            onReturnToLevel={onReturnToLevel}
          />
        )
      );

      // ManilaTabs remain mounted when viewing Bounties!
      expect(view.getByTestId('camp-section-tabs')).toBeTruthy();
      expect(view.getAllByLabelText('Back to camp')).toHaveLength(1);

      // Switch to Armory: explicit Equip/Unequip CTA works on single tap
      fireEvent.press(view.getByTestId('camp-section-tabs-armory'));
      const equippedId = save.charms[0];
      expect(view.getByTestId(`camp-armory-equip-${equippedId}`)).toBeTruthy();
      fireEvent.press(view.getByTestId(`camp-armory-equip-${equippedId}`));
      expect(onChange).toHaveBeenCalledTimes(1);

      // Open Armory weapon guide drawer: Ready return bar stays mounted AND backdrop dismisses drawer
      fireEvent.press(view.getByTestId(`camp-armory-${equippedId}`));
      expect(view.getByTestId('camp-armory-guide')).toBeTruthy();
      expect(view.getByTestId('camp-return-bar')).toBeTruthy();
      fireEvent.press(view.getByTestId('camp-return-fight'));
      expect(onReturnToLevel).toHaveBeenCalledTimes(1);
      fireEvent.press(view.getByTestId('camp-armory-backdrop'));
      expect(view.queryByTestId('camp-armory-guide')).toBeNull();
    });

    it('AdventureMap opens unlocked nodes on a single tap', () => {
      let save = createNewSave();
      for (const l of MAIN_LEVELS.slice(0, 3)) save = applyLevelResult(save, l, 3, 20).save;
      const onSelectLevel = jest.fn();
      const view = render(wrap(<AdventureMap save={save} onSelectLevel={onSelectLevel} onOpenCamp={noop} onOpenGuide={noop} onExit={noop} />));
      fireEvent.press(view.getByTestId('map-node-1-2'));
      expect(onSelectLevel).toHaveBeenCalledTimes(1);
      expect(onSelectLevel).toHaveBeenCalledWith(MAIN_LEVELS[1]);
    });

    it('WorldTransitStation shows accessible unlock toast on locked tap and auto-clears it', () => {
      jest.useFakeTimers();
      const spec = WORLD_TRANSIT_SPECS[0];
      const transit = { spec, x: 180, y: 200, from: { x: 180, y: 260 }, to: { x: 180, y: 140 } };
      const onPress = jest.fn();
      const view = render(
        wrap(<WorldTransitStation transit={transit} unlocked={false} riding={false} rideKey={0} inWindow onPress={onPress} />)
      );
      const btn = view.getByTestId(`map-transit-${spec.id}`);
      expect(btn.props.accessibilityState?.disabled).toBe(false);
      expect(view.queryByTestId(`map-transit-locked-toast-${spec.id}`)).toBeNull();

      fireEvent.press(btn);
      const toast = view.getByTestId(`map-transit-locked-toast-${spec.id}`);
      expect(toast).toBeTruthy();
      expect(collectText(view.toJSON())).toMatch(/Beat .* to unlock/i);

      act(() => { jest.advanceTimersByTime(2700); });
      expect(view.queryByTestId(`map-transit-locked-toast-${spec.id}`)).toBeNull();
    });
  });

  describe('#78 Plain-English clarity copy across explainers, receipts, BountyBoard, LevelPreview & ParryPreviewCard', () => {
    it('replaces banned dev/math jargon with Grandma-readable phrasing', () => {
      // ParryPreviewCard: never says "KO"
      const parryView = render(
        wrap(
          <ParryPreviewCard
            spec={{
              attackName: 'Slime Splash',
              icon: 'lorc/fireball',
              windupMs: 6000,
              cooldownMs: 12000,
              perfectWindowMs: 1200,
              counter: { kind: 'any' },
              penalty: 'glancing',
              penaltyAmount: 1,
            }}
          />
        )
      );
      expect(collectText(parryView.toJSON())).not.toMatch(/\bKO\b/);
      const parrySrc = fs.readFileSync(path.resolve(__dirname, '../src/adventure/components/ParryPreviewCard.tsx'), 'utf8');
      expect(parrySrc).toContain("won't knock you out");
      expect(parrySrc).not.toContain("won't KO");
      parryView.unmount();

      // BountyBoard tab label uses "Evolutions" (not "Evos")
      const bountyView = render(wrap(<BountyBoard save={createMaxedSave()} onClose={noop} />));
      const evoTabText = collectText(bountyView.getByTestId('bounty-filter-evos'));
      expect(evoTabText).toMatch(/evolutions/i);
      expect(evoTabText).not.toMatch(/\bevos\b/i);
      bountyView.unmount();

      // DamageSourceExplainer uses plain English (no "base damage", "Synergy Graph", "Producer/Consumer")
      const dmgView = render(wrap(<DamageSourceExplainer sourceId="bonus:holo" defaultOpen />));
      const dmgText = collectText(dmgView.toJSON());
      expect(dmgText).not.toMatch(/\bbase damage\b|\bSynergy Graph\b|Producer\/Consumer/i);
      dmgView.unmount();

      // MatchBreakdownReceipt spells out "damage" instead of "dmg"
      const ignition: SetIgnition = {
        id: 1,
        lethal: false,
        isBossOrElite: false,
        foeName: 'Gloop-Hop',
        turnDamage: 18,
        math: {
          cards: 18,
          collateral: {},
          flatBonus: 0,
          flatItems: [],
          multiplier: 1,
          multItems: [],
          rainbow: false,
          extra: 0,
          extraItems: [],
          hit: 18,
          diffTraits: 1,
          sinceLastMs: 1200,
          combo: 1,
        },
      };
      const receiptView = render(
        wrap(
          <MatchBreakdownReceipt
            title="Match #1"
            ignition={ignition}
            context={{ scopeKey: 'test-1', heldWeapons: [], mode: 'preview' }}
          />
        )
      );
      const receiptText = collectText(receiptView.toJSON());
      expect(receiptText).toMatch(/18\s+damage/i);
      expect(receiptText).not.toMatch(/\bdmg\b/i);
      receiptView.unmount();

      // FieldGuide & UnlockReveal avoid "base damage" / "Synergy Graph"
      const guideView = render(wrap(<FieldGuide save={createMaxedSave()} onClose={noop} />));
      expect(collectText(guideView.toJSON())).not.toMatch(/\bbase damage\b/i);
      guideView.unmount();

      const unlockView = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: true }]}
            save={createMaxedSave()}
            onUseFighter={noop}
            onEquipCharm={noop}
            onDone={noop}
          />
        )
      );
      expect(collectText(unlockView.toJSON())).not.toMatch(/Synergy Graph|full-belt engine/i);
      unlockView.unmount();

      // LevelPreview removes the bogus Attributes->Traits regex replacement
      const levelPreviewSrc = fs.readFileSync(path.resolve(__dirname, '../src/adventure/components/LevelPreview.tsx'), 'utf8');
      expect(levelPreviewSrc).not.toMatch(/\.replace\(\/\\bAttributes\\b\/g/);
    });
  });

  describe('#93 Dev-only long-press feedback gate (__DEV__ === false)', () => {
    it('does not call openItemFeedback when __DEV__ is false on WeaponExplainer, SharedCards, and Camp', () => {
      const g = globalThis as unknown as { __DEV__: boolean };
      const origDev = g.__DEV__;
      g.__DEV__ = false;
      try {
        const weapon = getArmoryWeapon('blast-powder')!;
        const evo = WEAPON_EVOLUTIONS.find(e => e.weaponId === 'blast-powder')!;

        const weView = render(wrap(<WeaponExplainer weapon={weapon} defaultOpen testID="we-prod" />));
        fireEvent(weView.getByTestId('we-prod'), 'longPress');
        expect(mockOpenItemFeedback).not.toHaveBeenCalled();
        weView.unmount();

        const scView = render(
          wrap(
            <View>
              <WeaponOfferRow weapon={weapon} testID="offer-prod" onPress={noop} />
              <WeaponEvolutionChip evolution={evo} weapon={weapon} testID="chip-prod" onPress={noop} />
            </View>
          )
        );
        fireEvent(scView.getByTestId('offer-prod'), 'longPress');
        fireEvent(scView.getByTestId('chip-prod'), 'longPress');
        expect(mockOpenItemFeedback).not.toHaveBeenCalled();
        scView.unmount();

        const campView = render(wrap(<Camp save={createMaxedSave()} onChange={noop} onClose={noop} initialTab="fighters" />));
        fireEvent(campView.getByTestId('camp-fighter-feedback-Orange Tabby'), 'longPress');
        expect(mockOpenItemFeedback).not.toHaveBeenCalled();
        campView.unmount();
      } finally {
        g.__DEV__ = origDev;
      }
    });
  });

  describe('#94 Visual polish: subtle MapTiltShiftLens & clean AdventureMap help badge', () => {
    it('MapTiltShiftLens uses gentle <=0.12 opacity edge veils and zero blur, and AdventureMap omits helpBadgeCraftOverlay', () => {
      const lensView = render(wrap(<MapTiltShiftLens />));
      const lensSrc = fs.readFileSync(path.resolve(__dirname, '../src/adventure/components/MapTiltShiftLens.tsx'), 'utf8');
      expect(lensView.getByTestId('map-tilt-shift-overlay')).toBeTruthy();
      const lensCode = lensSrc.replace(/\/\*[\s\S]*?\*\//g, '');
      expect(lensCode).not.toMatch(/backdropFilter|blur\(/i);
      const opacities = [...lensSrc.matchAll(/stopOpacity=\{([0-9.]+)\}/g)].map(m => parseFloat(m[1]));
      expect(opacities.length).toBeGreaterThan(0);
      expect(Math.max(...opacities)).toBeLessThanOrEqual(0.12);

      const mapSrc = fs.readFileSync(path.resolve(__dirname, '../src/adventure/components/AdventureMap.tsx'), 'utf8');
      expect(mapSrc).not.toContain('helpBadgeCraftOverlay');
    });
  });

  describe('#100 Dead/buggy branches fixed across DefeatOverlay, LevelPreview, Camp Workshop & StoryTopBar', () => {
    it('DefeatOverlay displays hidden purse deposit when coinsUnlocked is false and hiddenPurseDeposited > 0', () => {
      const lvl12 = getLevel('1-2');
      const save12: AdventureSave = { ...createSaveBefore('1-2'), coinsUnlocked: false, consecutiveLosses: { '1-2': 1 } };
      const run12 = { ...createRun(lvl12, save12, { seed: 12 }), status: 'lost' as const, endReason: 'hearts' as const, hearts: 0, foeHp: 8, foeMaxHp: 42 };
      const res = applyLevelResult(save12, lvl12, 0, 0, run12);
      expect(res.hiddenPurseDeposited).toBeGreaterThan(0);
      expect(res.save.coinsUnlocked).toBe(false);

      const view = render(
        wrap(<DefeatOverlay level={lvl12} run={run12} result={res} onRetry={noop} onFullBreakdown={noop} onCamp={noop} onMap={noop} />)
      );
      expect(view.getByTestId('defeat-hidden-purse')).toBeTruthy();
    });

    it('LevelPreview passes lossStreak to assistStepsFor(level, lossStreak)', () => {
      const spy = jest.spyOn(coachMod, 'assistStepsFor');
      try {
        const lvl31 = getLevel('3-1');
        const save: AdventureSave = { ...createSaveBefore('3-1'), consecutiveLosses: { '3-1': 4 } };
        render(
          wrap(
            <LevelPreview
              level={lvl31}
              save={save}
              onClose={noop}
              onPlay={noop}
              onSelectFighter={noop}
              onSelectCharm={noop}
              onShowMechanic={noop}
            />
          )
        );
        expect(spy).toHaveBeenCalledWith(lvl31, 4);
      } finally {
        spy.mockRestore();
      }
    });

    it('Camp Workshop displays additive whole-unit tuning (zero fake ×1.1/×1.2/×1.35 multipliers on fieldSize)', () => {
      const save: AdventureSave = {
        ...createMaxedSave(),
        armory: ['field-stone'],
        charms: ['field-stone'],
        weaponTuning: { 'field-stone': { fieldSize: 2 } },
        coins: 5000,
      };
      const view = render(wrap(<Camp save={save} onChange={noop} onClose={noop} initialTab="workshop" />));
      const row = view.getByTestId('camp-tune-row-field-stone-fieldSize');
      const rowText = collectText(row);
      expect(rowText).not.toMatch(/×1\.(1|2|35|5)/);
      expect(rowText).toMatch(/\+2 tuned/i);
      expect(rowText).toMatch(/\+1 \(→ 10\)/);
    });

    it('StoryTopBar renders CraftIcon pause glyph (story-pause-icon) instead of ASCII II', () => {
      const view = render(
        wrap(
          <StoryTopBar
            prefix="story"
            count={3}
            index={0}
            paused={false}
            pauseLabel="Pause story"
            skipLabel="Skip story"
            onTogglePause={noop}
            onSkip={noop}
          />
        )
      );
      expect(view.getByTestId('story-pause-icon')).toBeTruthy();
      expect(view.queryByText('II')).toBeNull();
    });

    it('MechanicIntro mounts cleanly with Large Text enabled', () => {
      TextSizeStorage.set('large');
      const mech = getMechanic(MAIN_LEVELS[0].introduces);
      const view = render(wrap(<MechanicIntro mechanic={mech} onClose={noop} />));
      expect(Math.max(...collectFontSizes(view.toJSON()))).toBeGreaterThanOrEqual(16);
    });
  });
});
