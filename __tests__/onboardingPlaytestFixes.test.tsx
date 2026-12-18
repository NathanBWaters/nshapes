/**
 * Playtest overhaul regression tests for Lane 1 (`onboarding-quiz`):
 * 1. "Anywhere on the board" clarity across 1-1 tutorial tooltip, story, coach, & spotlight
 * 2. PatternNudgeModal visual preview validity & dismiss flow (>3 repetitive same/diff)
 * 3. MechanicIntro quiz GREEN-when-correct feedback (including when NO is correct)
 * 4. Blast Powder ("bomb") cause & permanence ("never used up / kept forever") copy
 * 5. LevelResults unmissable "See Rewards" CTA with TAP TO OPEN pill & arrow
 * 6. Marked Card clarity: spotlight action copy, Marker weapon copy, and Card mark chip priority (never hidden behind +1 overflow)
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, render, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import CardView from '@/components/Card';
import LevelResults from '@/adventure/components/LevelResults';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import PatternNudgeModal, {
  getPatternNudgeSpec,
  type PatternNudgeContext,
} from '@/adventure/components/PatternNudgeModal';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import { YOUR_TURN_LINE, computeLiveGuidance } from '@/adventure/coach';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { SET_EXAMPLE_GUIDES, demoCardToCard } from '@/adventure/data/setExamples';
import { STORY } from '@/adventure/data/story';
import { WEAPON_GUIDE } from '@/adventure/data/weaponGuide';
import { createRun } from '@/adventure/engine/run';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import { getSpotlightTour } from '@/spotlight/catalog';
import type { Card } from '@/types';
import type { PatternNudgeDirection } from '@/adventure/types';
import { isValidCombination } from '@/utils/gameUtils';
import { collectAllText } from './testUtils/audioFxTestHarness';

jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn() }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: () => undefined, isActive: false, callbackId: -1 }),
}));

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 20, left: 0, right: 0, bottom: 20 },
};
const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>
);
const noop = () => {};

describe('Playtest Overhaul — Onboarding, Quiz, Clarity & Rewards CTA', () => {
  it('1. teaches beginners that 3 matching cards can be anywhere on the board (not in a row)', () => {
    expect(SET_EXAMPLE_GUIDES.color.introTooltip?.body).toMatch(/anywhere on the board/i);
    expect(STORY.welcome[1].body).toMatch(/anywhere on the board/i);
    expect(YOUR_TURN_LINE).toMatch(/anywhere on the board/i);

    const run11 = createRun(getLevel('1-1'), createNewSave(), { seed: 42 });
    const phase1Line = computeLiveGuidance(run11)?.message ?? '';
    expect(phase1Line).toMatch(/anywhere/i);

    const firstBattleBody = getSpotlightTour('combat_first_battle')!.steps[0].body;
    expect(firstBattleBody).toMatch(/anywhere on the board/i);
    expect(firstBattleBody).toMatch(/not in a row/i);
  });

  it('2. renders PatternNudgeModal with valid 3-card previews for every context & direction and dismisses on Got it!', () => {
    const contexts: PatternNudgeContext[] = ['color', 'shape', 'combine'];
    const directions: PatternNudgeDirection[] = ['try_diff', 'try_same'];

    for (const context of contexts) {
      for (const direction of directions) {
        const spec = getPatternNudgeSpec({ context, direction });
        const cards = spec.cards.map((c, idx) => demoCardToCard(c, `${context}-${direction}-${idx}`));
        expect(isValidCombination(cards, [...spec.attributes]).isValid).toBe(true);
      }
    }

    const onDismiss = jest.fn();
    const screen = render(
      wrap(
        <PatternNudgeModal
          nudge={{ context: 'color', direction: 'try_diff' }}
          fighter="Orange Tabby"
          onDismiss={onDismiss}
        />
      )
    );
    expect(screen.getByTestId('pattern-nudge-modal')).toBeTruthy();
    expect(screen.getByTestId('pattern-nudge-title').props.children).toBe('Try All Different Too!');
    expect(screen.getByTestId('pattern-nudge-cards')).toBeTruthy();
    expect(screen.getByTestId('pattern-nudge-body').props.children).toMatch(/3 totally different colors/i);
    fireEvent.press(screen.getByTestId('pattern-nudge-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    screen.unmount();
  });

  it('3. renders MechanicIntro quiz feedback in GREEN when answering NO correctly on an invalid triple', () => {
    const screen = render(
      wrap(<MechanicIntro mechanic={MECHANICS.attr_number} fighter="Orange Tabby" onClose={noop} />)
    );
    // Page 1 -> Quiz 1 (attr_number quiz[0] has numbers 2, 2, 3 -> invalid!)
    fireEvent.press(screen.getByTestId('mechanic-intro-ok'));
    fireEvent.press(screen.getByTestId('quiz-no'));

    const feedbackBox = screen.getByTestId('mechanic-quiz-feedback');
    const feedbackTitle = screen.getByTestId('mechanic-quiz-feedback-title');
    expect(StyleSheet.flatten(feedbackBox.props.style).borderColor).toBe('#1D9A5C');
    expect(StyleSheet.flatten(feedbackTitle.props.style).color).toBe('#6EE7B7');
    expect(feedbackTitle.props.children).toMatch(/✓ Correct!.*NOT a match/i);
    screen.unmount();
  });

  it('5. keeps Blast Powder copy crisp without belt-permanence trailers while UnlockReveal teaches permanence once', () => {
    const bp = getArmoryWeapon('blast-powder')!;
    expect(bp.description).toMatch(/All-Circle matches/i);
    expect(bp.description).not.toMatch(/stays on your belt|never used up/i);
    expect(bp.shortDescription).not.toMatch(/never used up/i);
    expect(WEAPON_GUIDE['blast-powder'].tip).not.toMatch(/never used up/i);
    expect(getSpotlightTour('combat_weapon_belt')!.steps[0].body).toMatch(/forever.*never used up/i);

    jest.useFakeTimers();
    try {
      const view = render(
        wrap(
          <UnlockReveal
            unlocks={[{ kind: 'weapon', id: 'blast-powder', star: 1, firstWeapon: true }]}
            save={createNewSave()}
            onUseFighter={noop}
            onEquipCharm={noop}
            onDone={noop}
          />
        )
      );
      fireEvent.press(view.getByTestId('unlock-reveal'));
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      const keepNote = view.getByTestId('unlock-weapon-keep-note');
      expect(collectAllText(keepNote as unknown as ReturnType<typeof view.toJSON>).join(' ')).toMatch(/never used up/i);
      expect(collectAllText(view.toJSON()).join(' ')).toMatch(/stays on your belt forever/i);
      view.unmount();
    } finally {
      act(() => {
        jest.clearAllTimers();
      });
      jest.useRealTimers();
    }
  });

  it('6. upgrades the LevelResults "See Rewards" button to an unmissable TAP TO OPEN CTA when rewards are pending', () => {
    const lvl = getLevel('1-2');
    const save = createNewSave();
    const run = { ...createRun(lvl, save, { seed: 7 }), status: 'won' as const, endReason: 'defeated' as const };
    const result = applyLevelResult(save, lvl, 2, 10, run);
    const onOpenUnlocks = jest.fn();

    const screen = render(
      wrap(
        <LevelResults
          level={lvl}
          run={run}
          stars={2}
          result={result}
          unlocksRevealed={false}
          pendingUnlocksCount={2}
          onOpenUnlocks={onOpenUnlocks}
          nextLevel={getLevel('1-3')}
          nextUnlocked
          onRetry={noop}
          onNext={noop}
          onMap={noop}
          onCamp={noop}
        />
      )
    );

    expect(screen.getByTestId('results-claim-rewards')).toBeTruthy();
    expect(screen.getByTestId('results-claim-rewards-pill')).toBeTruthy();
    expect(screen.getByTestId('results-claim-rewards-arrow')).toBeTruthy();
    expect(screen.getByText('TAP TO OPEN REWARDS (2)')).toBeTruthy();
    const subtitle = screen.getByText('2 new rewards waiting');
    expect(subtitle.props.numberOfLines).toBeUndefined();

    fireEvent.press(screen.getByTestId('results-claim-rewards'));
    expect(onOpenUnlocks).toHaveBeenCalledTimes(1);
    screen.unmount();
  });

  it('8. makes Marked Cards crystal clear in spotlight, Marker weapon copy, and never hides the Mark chip behind +1 overflow', () => {
    const markedStep = getSpotlightTour('combat_marked_cards')!.steps[0];
    expect(markedStep.title).toBe('Match This Marked Card!');
    expect(markedStep.body).not.toMatch(/red target badge/i);
    expect(markedStep.body).not.toMatch(/Magnet/i);
    expect(markedStep.body).toMatch(/red mark badge.*next match.*bonus damage/i);

    const magnet = getArmoryWeapon('magnet')!;
    expect(magnet.description).toMatch(/match any Marked card for/i);
    expect(WEAPON_GUIDE.magnet.tip).toMatch(/red Mark badge.*next match.*bonus damage/i);

    // Card with Marked + Sticky (health: 2) + Twin + Fire: Mark chip MUST render visibly (not hidden behind +N overflow!)
    const crowdedMarkedCard: Card = {
      id: 'marked-crowded',
      shape: 'diamond',
      color: 'red',
      number: 1,
      shading: 'solid',
      selected: false,
      magnet: true,
      health: 2,
      onFire: true,
      twinOf: 'other-card',
    };
    const screen = render(wrap(<CardView card={crowdedMarkedCard} onClick={noop} />));
    expect(screen.getByTestId('card-marked-badge')).toBeTruthy();
    screen.unmount();
  });
});
