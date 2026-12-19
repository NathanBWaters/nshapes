import fs from 'fs';
import path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HudInspector from '@/adventure/components/HudInspector';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import { EvoBuddyExplainerModal } from '@/adventure/components/EvoCounterExplainer';
import { HeroSpotlightHop, ResultsCard, TurnOver } from '@/adventure/components/ResultsMotion';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import { getLevel } from '@/adventure/data/levels';
import { evaluateChallenge } from '@/adventure/engine/challenges';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { createMaxedSave, createNewSave, createSaveBefore } from '@/adventure/progress';
import type { RunState } from '@/adventure/types';
import { playSet, startFight } from './testUtils/adventureFight';

let mockOsReducedMotion = false;

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockOsReducedMotion,
}));

jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => true,
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, gridMs: 62.5 } as Record<string, unknown>,
    { get: (t, k: string) => (k in t ? t[k] : () => undefined) }
  );
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;
const readSrc = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

function sampleRun(): RunState {
  const save = createNewSave();
  const level = getLevel('1-2');
  return playSet(startFight({ level, save, seed: 11 }));
}

describe('Adventure UI Animation Principles Audit (Wave 2 Lane 3)', () => {
  beforeEach(() => {
    mockOsReducedMotion = false;
    jest.useFakeTimers();
  });

  afterEach(() => {
    act(() => { jest.clearAllTimers(); });
    jest.useRealTimers();
  });

  it('#1 HudInspector uses useModalMotion with cached target (renders cleanly and dismisses without crashing)', () => {
    const run = sampleRun();
    const challenge = evaluateChallenge(run, run.level.challenge);
    const onClose = jest.fn();
    const ui = render(wrap(
      <HudInspector target={{ kind: 'foe' }} run={run} shownHp={run.foeHp} challenge={challenge} onClose={onClose} />
    ));
    expect(ui.getByTestId('hud-inspector-modal')).toBeTruthy();

    ui.rerender(wrap(
      <HudInspector target={null} run={run} shownHp={run.foeHp} challenge={challenge} onClose={onClose} />
    ));
    act(() => { jest.advanceTimersByTime(400); });
    expect(ui.queryByTestId('hud-inspector-modal')).toBeNull();

    const src = readSrc('src/adventure/components/HudInspector.tsx');
    expect(src).toContain('useModalMotion(Boolean(props.target)');
    expect(src).toContain('lastTargetRef');
    expect(src).toContain('modal.backdropStyle');
    expect(src).toContain('modal.panelStyle');
    expect(src).toContain('modal.contentStyle');
  });

  it('#5 & #20 BattleDamageStory respects OS useReducedMotion when reduced prop is omitted and uses GPU scaleX bars', () => {
    mockOsReducedMotion = true;
    const run = sampleRun();
    const story = buildDamageStory(run);
    const onComplete = jest.fn();
    const ui = render(
      <BattleDamageStory story={story} defaultExpanded startDelayMs={0} active onCrescendoComplete={onComplete} />
    );
    expect(ui.getByTestId('battle-damage-story')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(3500); });
    // Under OS reduced motion, crescendo settles immediately without running the 2.7s animated sweep
    expect(onComplete).not.toHaveBeenCalled();

    const src = readSrc('src/adventure/components/BattleDamageStory.tsx');
    expect(src).toContain('reducedProp ?? osReduced');
    expect(src).toContain('FILL_LEFT');
    expect(src).not.toContain('width: `${');
  });

  it('#4 & #25 StoryEndingModal wires useModalMotion panelStyle/contentStyle and settles cleanly under reduced motion', () => {
    mockOsReducedMotion = true;
    const onDone = jest.fn();
    const save = createMaxedSave();
    const ui = render(wrap(
      <StoryEndingModal visible save={save} onDone={onDone} />
    ));
    expect(ui.getByTestId('story-ending-modal')).toBeTruthy();
    expect(ui.getByTestId('ending-title')).toBeTruthy();
    fireEvent.press(ui.getByTestId('ending-next'));
    expect(ui.getByTestId('ending-title')).toBeTruthy();

    const src = readSrc('src/adventure/components/StoryEndingModal.tsx');
    expect(src).toContain('modal.panelStyle');
    expect(src).toContain('modal.contentStyle');
    expect(src).toContain('volumeScale');
  });

  it('#35 EvoBuddyExplainerModal uses useModalMotion with backdropStyle/panelStyle/contentStyle', () => {
    const onClose = jest.fn();
    const ui = render(
      <EvoBuddyExplainerModal visible fighter="Orange Tabby" evoCounter={2} onClose={onClose} />
    );
    expect(ui.getByTestId('evo-explainer-modal')).toBeTruthy();
    expect(ui.getByTestId('evo-explainer-live-count')).toBeTruthy();

    ui.rerender(<EvoBuddyExplainerModal visible={false} fighter="Orange Tabby" evoCounter={2} onClose={onClose} />);
    act(() => { jest.advanceTimersByTime(400); });
    expect(ui.queryByTestId('evo-explainer-modal')).toBeNull();

    const src = readSrc('src/adventure/components/EvoCounterExplainer.tsx');
    expect(src).toContain('useModalMotion(visible');
    expect(src).toContain('modal.backdropStyle');
    expect(src).toContain('modal.panelStyle');
    expect(src).toContain('modal.contentStyle');
  });

  it('#6, #8, #9 ResultsMotion fixes multi-star thump channels, 3D rotateY TurnOver, reduced delay=0, and HeroSpotlightHop', () => {
    const ui = render(
      <ResultsCard stampStars={3} reduced={false}>
        <HeroSpotlightHop active tapTrigger={1} stars={3} reduced={false}>
          <Text testID="rc-hero">Hero</Text>
        </HeroSpotlightHop>
      </ResultsCard>
    );
    expect(ui.getByTestId('rc-hero')).toBeTruthy();
    ui.rerender(
      <ResultsCard stampStars={3} reduced={false}>
        <HeroSpotlightHop active tapTrigger={2} stars={3} reduced={false}>
          <Text testID="rc-hero">Hero</Text>
        </HeroSpotlightHop>
      </ResultsCard>
    );

    const turnUi = render(
      <TurnOver shown delay={800} reduced testID="to-reduced" face={s => <Text>{s ? 'BACK' : 'FRONT'}</Text>} />
    );
    // Reduced mode collapses delay to 0 and shows the revealed face immediately
    expect(turnUi.getByText('BACK')).toBeTruthy();

    const src = readSrc('src/adventure/components/ResultsMotion.tsx');
    expect(src).toContain('rotateY');
    expect(src).toContain('perspective');
    expect(src).toContain('volumeScale');
    expect(src).not.toContain('EASE.anticipate');
  });

  it('#3, #8, #11 UnlockReveal binds topActions to leaveStyle, uses 3D rotateY flip, and removes duplicate KEEP/raw Easing.linear', () => {
    const onDone = jest.fn();
    const ui = render(wrap(
      <UnlockReveal
        unlocks={[
          { kind: 'weapon', id: 'rainbow-charm', star: 2, firstWeapon: false },
          { kind: 'weapon', id: 'war-drum', star: 2, firstWeapon: false },
        ]}
        save={createSaveBefore('1-2')}
        onUseFighter={jest.fn()}
        onEquipCharm={jest.fn()}
        onDone={onDone}
      />
    ));
    expect(ui.getByTestId('unlock-claim-all')).toBeTruthy();
    fireEvent.press(ui.getByTestId('unlock-claim-all'));
    expect(onDone).toHaveBeenCalledTimes(1);

    const src = readSrc('src/adventure/components/UnlockReveal.tsx');
    expect(src).toContain('st.topActions, topActionsStyle');
    expect(src).toContain('rotateY');
    expect(src).toContain('exitThen');
    expect(src).not.toContain('const KEEP =');
    expect(src).not.toContain('Easing.linear');
  });

  it('#2, #7, #10, #12, #14, #15, #35 structural animation principle invariants across Adventure UI files', () => {
    // #2 LevelResults keeps modals mounted via visible prop instead of conditional unmount pop-out
    const lrSrc = readSrc('src/adventure/components/LevelResults.tsx');
    expect(lrSrc).toContain('lastHighlightPlanRef');
    expect(lrSrc).toContain('visible={replayOpen}');
    expect(lrSrc).toContain('visible={Boolean(highlightReelPlan)}');

    // #7 Camp animates bottom-sheet dock with enter/exit choreography
    const campSrc = readSrc('src/adventure/components/Camp.tsx');
    expect(campSrc).toContain('dockModal');
    expect(campSrc).toContain('effectiveDockFocus');
    expect(campSrc).toContain('dockSwapStyle');

    // #10 DeclarativeBeltReorder has smooth pickup, sibling shift, and animated drop ring
    const dbrSrc = readSrc('src/adventure/components/armory/DeclarativeBeltReorder.tsx');
    expect(dbrSrc).toContain('BTN_PRESS.pressInMs');
    expect(dbrSrc).toContain('SCALE.pop');
    expect(dbrSrc).toContain('shiftX');
    expect(dbrSrc).toContain('dropRing');

    // #12 LevelPreview implements content-leads-exit & removes duplicate KEEP
    const lpSrc = readSrc('src/adventure/components/LevelPreview.tsx');
    expect(lpSrc).toContain('OVERLAP.exitContentLeadMs');
    expect(lpSrc).toContain('exitSafetyTimer');
    expect(lpSrc).not.toContain('const KEEP =');

    // #14 StoryIntro uses integer harmonic clock loop, sampleArcPoint, sampleJumpArcY, volumeScale
    const siSrc = readSrc('src/adventure/components/StoryIntro.tsx');
    expect(siSrc).toContain('IDLE_LOOP.primePeriodsMs');
    expect(siSrc).toContain('sampleArcPoint');
    expect(siSrc).toContain('sampleJumpArcY');
    expect(siSrc).toContain('volumeScale');

    // #15 AdventureMap fixes Arrival exit, KeyWalker arc+volumeScale, and removes 60ms release lag
    const amSrc = readSrc('src/adventure/components/AdventureMap.tsx');
    expect(amSrc).toContain('exitMs(MS.quick)');
    expect(amSrc).toContain('sampleArcPoint');
    expect(amSrc).toContain('sampleJumpArcY');
    expect(amSrc).toContain('BTN_PRESS.reducedOpacity');

    // #35 New v0.1.432 files follow modal/battery/token guardrails
    const coopSrc = readSrc('src/adventure/components/AdventureCoopModal.tsx');
    expect(coopSrc).toContain('useModalMotion(visible');
    const cbaSrc = readSrc('src/adventure/components/CoinBankAnimation.tsx');
    expect(cbaSrc).toContain('sampleJumpArcY');
    expect(cbaSrc).toContain('volumeScale');
    const wtdSrc = readSrc('src/adventure/components/WorldTransitDevice.tsx');
    expect(wtdSrc).toContain('volumeScale');
    expect(wtdSrc).toContain('geometricShakeKeyframes');
    const setExSrc = readSrc('src/adventure/components/SetExamplesModal.tsx');
    expect(setExSrc).toContain('useModalMotion(isTooltipStage');
  });
});
