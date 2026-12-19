/**
 * Unit tests for UI/Combat/HUD/Card/Spotlight Top 100 fixes:
 * #31, #32, #33, #34, #46, #47, #71, #72, #73, #74, #76, #78, #89, #93, #100.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { Dimensions, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import CardView, { CardBoardProvider } from '@/components/Card';
import GameBoard, { resolveBoardColumns } from '@/components/GameBoard';
import AdventureRun, { resetHudInspectTipForTest } from '@/adventure/components/AdventureRun';
import { BoardSlotOverlay } from '@/adventure/components/BoardOverlays';
import { ChallengeStrip, CompactChallengePill, MovesLeftBadge } from '@/adventure/components/BattleHudShared';
import DefeatFreezeOverlay from '@/adventure/components/DefeatFreezeOverlay';
import { DimensionHud } from '@/adventure/components/DimensionHud';
import { EvoBuddyExplainerModal, EvoCounterExplainerProvider } from '@/adventure/components/EvoCounterExplainer';
import FighterTutorialBar from '@/adventure/components/FighterTutorialBar';
import FighterTutorialPrompt from '@/adventure/components/FighterTutorialPrompt';
import HudInspector from '@/adventure/components/HudInspector';
import ParryIntentBar, { COUNTER_BAR_TRAY_COMPACT_H, COUNTER_BAR_TRAY_H } from '@/adventure/components/ParryIntentBar';
import StageBubble from '@/adventure/components/StageBubble';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { SLOWMO_SKIP_GUARD_MS } from '@/adventure/fx/KillCamOverlay';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import type { DimensionProfile, LevelDef, ParrySpec, ParryState, RunState } from '@/adventure/types';
import { FeedbackProvider } from '@/feedback/FeedbackContext';
import { __resetKeyboardNavForTests } from '@/hooks/useKeyboardNav';
import {
  SpotlightOverlay,
  SpotlightProvider,
  SpotlightStorage,
  SpotlightTarget,
  useSpotlight,
  useSpotlightTarget,
  type SpotlightContextValue,
} from '@/spotlight';
import { useCombatSpotlights } from '@/spotlight/useCombatSpotlights';
import type { Card, PlayerStats } from '@/types';
import { KeybindingsStorage } from '@/utils/keybindings';
import { storage } from '@/utils/storage';
import { TextSizeStorage } from '@/utils/textSizeStorage';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, current: 'title', gridMs: 62.5 },
    {
      get(target, key: string) {
        if (key in target) return (target as Record<string, unknown>)[key];
        return () => undefined;
      },
    }
  );
  return { sfx: () => undefined, music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});
jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    FighterAvatar: ({ testID }: { testID?: string }) => ReactActual.createElement(RNView, { testID }),
  };
});
jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    EnemyAvatar: ({ testID }: { testID?: string }) => ReactActual.createElement(RNView, { testID }),
  };
});
jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    WeaponAvatar: ({ testID }: { testID?: string }) => ReactActual.createElement(RNView, { testID }),
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <FeedbackProvider>
      <EvoCounterExplainerProvider>{ui}</EvoCounterExplainerProvider>
    </FeedbackProvider>
  </SafeAreaProvider>
);

const noop = () => {};
const runCbs = { onFinish: noop, onQuit: noop, onRestart: noop, onCoachMarkSeen: noop };

/** Parse `#RRGGBB` hex to WCAG 2.1 relative luminance and contrast ratio. */
const hexToRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
};
const relLum = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastRatio = (fg: string, bg: string): number => {
  const l1 = relLum(fg);
  const l2 = relLum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

const effectiveHitSize = (
  style: StyleProp<ViewStyle>,
  hitSlop?: number | { top?: number; bottom?: number; left?: number; right?: number },
  fallbackW = 0,
  fallbackH = 0
) => {
  const flat = StyleSheet.flatten(style) ?? {};
  const w = Number(flat.width ?? flat.minWidth ?? fallbackW);
  const h = Number(flat.height ?? flat.minHeight ?? fallbackH);
  const slop = typeof hitSlop === 'number'
    ? { top: hitSlop, bottom: hitSlop, left: hitSlop, right: hitSlop }
    : (hitSlop ?? {});
  return {
    width: w + (slop.left ?? 0) + (slop.right ?? 0),
    height: h + (slop.top ?? 0) + (slop.bottom ?? 0),
  };
};

const collectAllText = (node: unknown): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectAllText).join(' ');
  if (typeof node === 'object' && 'children' in (node as Record<string, unknown>)) {
    return collectAllText((node as { children?: unknown }).children);
  }
  return '';
};

const makeCard = (over: Partial<Card> = {}): Card => ({
  id: over.id ?? 'c-1',
  shape: over.shape ?? 'oval',
  color: over.color ?? 'red',
  number: over.number ?? 1,
  shading: over.shading ?? 'solid',
  background: over.background ?? 'white',
  selected: over.selected ?? false,
  ...over,
});

const withWebPlatform = (fn: (dispatchKey: (key: string) => void) => void | Promise<void>) => {
  const origOs = Platform.OS;
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const hadWindow = 'window' in g && g.window !== undefined;
  const win = (hadWindow ? g.window! : (g.window = {})) as Record<string, unknown>;
  const origAdd = win.addEventListener;
  const origRemove = win.removeEventListener;
  const origMatchMedia = win.matchMedia;
  win.matchMedia = () => ({ matches: false, addEventListener: noop, removeEventListener: noop });
  const listeners = new Set<(e: unknown) => void>();
  win.addEventListener = (type: string, cb: (e: unknown) => void) => {
    if (type === 'keydown') listeners.add(cb);
  };
  win.removeEventListener = (type: string, cb: (e: unknown) => void) => {
    if (type === 'keydown') listeners.delete(cb);
  };
  const dispatchKey = (key: string) => {
    act(() => {
      const event = { key, metaKey: false, ctrlKey: false, altKey: false, target: null, preventDefault: noop };
      [...listeners].forEach(cb => cb(event));
    });
  };
  (Platform as { OS: string }).OS = 'web';
  const restore = () => {
    cleanup();
    __resetKeyboardNavForTests();
    (Platform as { OS: string }).OS = origOs;
    if (hadWindow) {
      win.addEventListener = origAdd;
      win.removeEventListener = origRemove;
      win.matchMedia = origMatchMedia;
    } else {
      delete g.window;
    }
  };
  try {
    const res = fn(dispatchKey);
    if (res && typeof (res as Promise<void>).finally === 'function') {
      return (res as Promise<void>).finally(restore);
    }
    restore();
  } catch (err) {
    restore();
    throw err;
  }
};

const makeStubAnchors = () => ({
  rect: (name: string) =>
    name === 'board'
      ? { x: 12, y: 240, w: 366, h: 400 }
      : name === 'foe'
        ? { x: 250, y: 90, w: 84, h: 84 }
        : { x: 40, y: 90, w: 68, h: 68 },
  ref: () => noop,
  rootRef: noop,
  measure: noop,
});

describe('UI/Combat Top 100 Fixes (#31–#100)', () => {
  beforeEach(() => {
    storage.clearAll();
    SpotlightStorage.resetAll();
    KeybindingsStorage.reset();
    TextSizeStorage.set('normal');
    resetHudInspectTipForTest();
    __resetKeyboardNavForTests();
  });

  afterEach(() => {
    jest.useRealTimers();
    TextSizeStorage.set('normal');
  });

  it('[#31] removes allowFontScaling={false} from EvoCounterExplainer and scales combat UI text with TextSizeStorage', () => {
    const evoSrc = fs.readFileSync(path.join(process.cwd(), 'src/adventure/components/EvoCounterExplainer.tsx'), 'utf8');
    expect(evoSrc).not.toMatch(/allowFontScaling=\{false\}/);

    TextSizeStorage.set('normal');
    const evoNormal = render(
      wrap(<EvoBuddyExplainerModal visible fighter="Orange Tabby" evoCounter={3} firstTime triggeredEvoName="Solar Flare" onClose={noop} />)
    );
    expect(evoNormal.getByText('Now: 3').props.allowFontScaling).not.toBe(false);
    expect(evoNormal.getByText('Solar Flare Awakened!').props.allowFontScaling).not.toBe(false);
    const normalCountFont = StyleSheet.flatten(evoNormal.getByText('Now: 3').props.style).fontSize;
    evoNormal.unmount();

    TextSizeStorage.set('large');
    const evoLarge = render(
      wrap(<EvoBuddyExplainerModal visible fighter="Orange Tabby" evoCounter={3} firstTime triggeredEvoName="Solar Flare" onClose={noop} />)
    );
    const largeCountFont = StyleSheet.flatten(evoLarge.getByText('Now: 3').props.style).fontSize;
    expect(largeCountFont).toBeGreaterThan(normalCountFont);
    evoLarge.unmount();

    TextSizeStorage.set('normal');
    const barNormal = render(<FighterTutorialBar fighter="Orange Tabby" stepIndex={0} totalSteps={3} stepGoal="Make a red match" completed={false} returnLabel="Done" onDone={noop} />);
    const barNormalFs = StyleSheet.flatten(barNormal.getByText('Make a red match').props.style).fontSize;
    barNormal.unmount();

    TextSizeStorage.set('large');
    const barLarge = render(<FighterTutorialBar fighter="Orange Tabby" stepIndex={0} totalSteps={3} stepGoal="Make a red match" completed={false} returnLabel="Done" onDone={noop} />);
    const barLargeFs = StyleSheet.flatten(barLarge.getByText('Make a red match').props.style).fontSize;
    expect(barLargeFs).toBeGreaterThan(barNormalFs);
    barLarge.unmount();

    const promptView = render(<FighterTutorialPrompt fighter="Orange Tabby" onStartTutorial={noop} onSkip={noop} />);
    expect(StyleSheet.flatten(promptView.getByText('PRACTICE DRILL').props.style).fontSize).toBeGreaterThan(11);
    promptView.unmount();

    const bubbleView = render(<StageBubble speaker="Orange Tabby" text="Nice match!" />);
    expect(StyleSheet.flatten(bubbleView.getByText('Nice match!').props.style).fontSize).toBeGreaterThan(12);
    bubbleView.unmount();

    const cardView = render(
      <CardBoardProvider overlay={{ backgroundAttributeActive: false }} clockMs={null}>
        <CardView card={makeCard({ holo: true, bonusPoints: 5 })} onClick={noop} effects={false} />
      </CardBoardProvider>
    );
    expect(StyleSheet.flatten(cardView.getByText('HOLO').props.style).fontSize).toBeGreaterThan(11);
    cardView.unmount();
  });

  it('[#32] meets WCAG AA >= 4.5:1 contrast on BattleHudShared pills/stars and FighterTutorialBar done pill', () => {
    const movesNormal = render(<MovesLeftBadge movesLeft={8} effects={false} />);
    const pillStyle = StyleSheet.flatten(movesNormal.getByTestId('run-moves-count-pill').props.style);
    const numStyle = StyleSheet.flatten(movesNormal.getByText('8').props.style);
    expect(contrastRatio(String(numStyle.color), String(pillStyle.backgroundColor))).toBeGreaterThanOrEqual(4.5);
    movesNormal.unmount();

    const movesLow = render(<MovesLeftBadge movesLeft={4} effects={false} />);
    const lowPillStyle = StyleSheet.flatten(movesLow.getByTestId('run-moves-count-pill').props.style);
    const lowNumStyle = StyleSheet.flatten(movesLow.getByText('4').props.style);
    expect(contrastRatio(String(lowNumStyle.color), String(lowPillStyle.backgroundColor))).toBeGreaterThanOrEqual(4.5);
    movesLow.unmount();

    const movesCrit = render(<MovesLeftBadge movesLeft={2} effects={false} />);
    const critPillStyle = StyleSheet.flatten(movesCrit.getByTestId('run-moves-count-pill').props.style);
    const critNumStyle = StyleSheet.flatten(movesCrit.getByText('2').props.style);
    expect(contrastRatio(String(critNumStyle.color), String(critPillStyle.backgroundColor))).toBeGreaterThanOrEqual(4.5);
    movesCrit.unmount();

    const strip = render(<ChallengeStrip text="Make 2 matches" met={false} failed={false} starLabel="+1★" />);
    const starStyle = StyleSheet.flatten(strip.getByText('+1★').props.style);
    expect(contrastRatio(String(starStyle.color), '#FFFDF7')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(String(starStyle.color), '#D4F4EE')).toBeGreaterThanOrEqual(4.5);
    strip.unmount();

    const compactPill = render(<CompactChallengePill text="Make 2/3 matches" met={false} failed={false} starLabel="+1★" />);
    const compactStarStyle = StyleSheet.flatten(compactPill.getByText('+1★').props.style);
    expect(contrastRatio(String(compactStarStyle.color), '#FFFDF7')).toBeGreaterThanOrEqual(4.5);
    compactPill.unmount();

    const tutDone = render(<FighterTutorialBar fighter="Orange Tabby" stepIndex={2} totalSteps={3} stepGoal="Done!" completed returnLabel="Back" onDone={noop} />);
    const doneBadgeStyle = StyleSheet.flatten(tutDone.getByTestId('fighter-tutorial-step-pill').props.style);
    const doneTextStyle = StyleSheet.flatten(tutDone.getByText('COMPLETE').props.style);
    expect(contrastRatio(String(doneTextStyle.color), String(doneBadgeStyle.backgroundColor))).toBeGreaterThanOrEqual(4.5);
    tutDone.unmount();
  });

  it('[#33] fixes Card veiled peek placement & instant pressIn, interactive overflow status popover, hazard a11y, and BoardOverlays border exclusivity', () => {
    const onClick = jest.fn();
    const onPeekShell = jest.fn();
    const veiledCard = makeCard({ id: 'veiled-1', veiled: true, bonusMoney: 3 });

    const veiledView = render(
      <CardBoardProvider overlay={{ onPeekShell }} clockMs={null}>
        <CardView card={veiledCard} onClick={onClick} effects={false} />
      </CardBoardProvider>
    );

    const peekBtn = veiledView.getByTestId('card-shell-peek-btn');
    const peekStyle = StyleSheet.flatten(peekBtn.props.style);
    expect(peekStyle.position).not.toBe('absolute');
    fireEvent.press(peekBtn);
    expect(onPeekShell).toHaveBeenCalledWith('veiled-1');

    // Veiled card selects immediately on pressIn just like normal cards (no artificial delay)
    const cardTouchable = veiledView.getByTestId('card-oval-red-1-solid');
    fireEvent(cardTouchable, 'pressIn');
    expect(onClick).toHaveBeenCalledTimes(1);
    veiledView.unmount();

    // Multi-hazard card: a11y announces all active hazards, +N overflow pill opens inspectable popover
    const hazardCard = makeCard({
      id: 'haz-1',
      hasBomb: true,
      hasCountdown: true,
      countdownTimer: 8,
      cursedUntil: 15_000,
      onFire: true,
      frozen: 2,
      thornAt: 10_000,
    });
    const hazardView = render(
      <CardBoardProvider overlay={{}} clockMs={5_000}>
        <CardView card={hazardCard} onClick={noop} effects={false} />
      </CardBoardProvider>
    );
    const a11y = String(hazardView.getByTestId('card-oval-red-1-solid-bomb-countdown').props.accessibilityLabel);
    expect(a11y).toMatch(/time bomb/i);
    expect(a11y).toMatch(/countdown/i);
    expect(a11y).toMatch(/cursed/i);
    expect(a11y).toMatch(/on fire/i);
    expect(a11y).toMatch(/frozen 2/i);
    expect(a11y).toMatch(/thorn/i);

    const overflowBtn = hazardView.getByTestId('card-state-overflow');
    expect(overflowBtn.props.accessibilityRole).toBe('button');
    expect(String(overflowBtn.props.accessibilityLabel)).toMatch(/more effects/i);
    expect(hazardView.queryByTestId('card-state-overflow-popover')).toBeNull();
    fireEvent.press(overflowBtn);
    expect(hazardView.getByTestId('card-state-overflow-popover')).toBeTruthy();
    hazardView.unmount();

    // BoardSlotOverlay: zero non-selection borders + corner badge placement (never top/bottom center)
    const board = [makeCard({ id: 'b0', health: 2 }), makeCard({ id: 'b1' }), makeCard({ id: 'b2' })];
    const overlayView = render(
      <BoardSlotOverlay
        board={board}
        slotBonus={[12, 0, 0]}
        rows={1}
        columns={3}
        effects={false}
        reduced
        turtleSpot={{ slot: 1, damage: 15, misses: 1, maxMisses: 3 }}
      />
    );
    const slotWrapStyle = StyleSheet.flatten(overlayView.getByTestId('slot-power-badge-anchor-0').props.style);
    expect(slotWrapStyle.right).toBe(3);
    expect(slotWrapStyle.left).toBeUndefined();

    const turtleWrapStyle = StyleSheet.flatten(overlayView.getByTestId('turtle-spot-badge-anchor').props.style);
    expect(turtleWrapStyle.right).toBe(3);
    expect(turtleWrapStyle.left).toBeUndefined();

    // None of the unselected overlay frames draw an outer border
    for (const viewNode of overlayView.UNSAFE_getAllByType(View)) {
      const flat = StyleSheet.flatten(viewNode.props.style) ?? {};
      if (flat.position === 'absolute' && flat.top === 0 && flat.bottom === 0 && flat.left === 0 && flat.right === 0) {
        expect(flat.borderWidth ?? 0).toBe(0);
      }
    }
    overlayView.unmount();
  });

  it('[#34] prevents first-evolution modal stacking and paces blocking urgent spotlights to at most one per match', async () => {
    const lvl14 = getLevel('1-4');
    const save14 = { ...createNewSave(), stars: { '1-1': 3, '1-2': 3, '1-3': 3 }, seenCoachMarks: [] };
    const baseRun = createRun(lvl14, save14, { seed: 7 });
    const cleanBoard = baseRun.board.map(c => ({
      ...c, hasBomb: false, hasCountdown: false, isArmor: false, isDud: false, isFaceDown: false,
      bonusMoney: 0, bonusPoints: 0, holo: false, isWild: false, marked: false, isPinata: false,
    }));

    const parrySpec: ParrySpec = {
      attackName: 'Prism Slam',
      icon: 'lorc/sword-clash',
      counter: { kind: 'color', color: 'red' },
      cooldownMs: 12000,
      windupMs: 12000,
      perfectWindowMs: 3000,
      penalty: 'heart',
    };
    const windupRun: RunState = {
      ...baseRun,
      matches: 1,
      replacing: [],
      board: cleanBoard,
      parry: {
        phase: 'windup', msLeft: 8000, durationMs: 12000, warned: false, stallsUsed: 0,
        parries: 0, perfectParries: 0, spec: parrySpec, perfectStartPct: 0.4, perfectEndPct: 0.65,
      },
    };

    let api!: SpotlightContextValue;
    const Probe: React.FC<{ run: RunState; suppressEvo?: boolean }> = ({ run, suppressEvo }) => {
      api = useSpotlight();
      const stageOriginRef = React.useRef<View | null>(null);
      useCombatSpotlights({
        run,
        level: lvl14,
        anchors: makeStubAnchors() as never,
        stageOriginRef,
        autoPlayer: false,
        isCoop: false,
        isSpire: false,
        practice: false,
        ended: false,
        opening: false,
        fxBusy: false,
        blockedByModal: false,
        evolutionCutInActive: false,
        suppressEvoIgnitedSpotlight: suppressEvo,
        showPassivesHud: false,
        showDamageHud: true,
        canInspectScoreBar: true,
        sacrificeUnlocked: false,
        showInactivityBar: false,
      });
      return (
        <SpotlightTarget id="combat:parry-bar">
          <View />
        </SpotlightTarget>
      );
    };

    const view = render(
      wrap(
        <SpotlightProvider>
          <Probe run={windupRun} suppressEvo={false} />
        </SpotlightProvider>
      )
    );

    // 1. First urgent tour fires (`combat_counter_bar`)
    await waitFor(() => expect(api.session?.tour.id).toBe('combat_counter_bar'));
    // Dismiss it on the SAME match — `combat_counter_specific` must NOT immediately chain on the same match!
    act(() => { api.skip(); });
    await waitFor(() => expect(api.isActive).toBe(false));
    expect(SpotlightStorage.hasSeen('combat_counter_specific')).toBe(false);

    // 2. When `suppressEvoIgnitedSpotlight` is true, `combat_evolution_ignited` never fires over EvoCounterExplainer
    const evoRun: RunState = {
      ...baseRun,
      matches: 2,
      replacing: [],
      board: cleanBoard,
      parry: null,
      weaponEvolutions: [{
        weaponId: 'blast-powder', evoId: 'blast-powder:chain-fuse', phase: 'active', progress: 1, target: 1,
        almostReady: false, activeRemainingMs: 10_000, durationMs: 10_000, cooldownRemainingMs: 0,
        triggersCount: 1, permanent: false, ascensionTier: 0,
      }],
    };
    view.rerender(
      wrap(
        <SpotlightProvider>
          <Probe run={evoRun} suppressEvo />
        </SpotlightProvider>
      )
    );
    await waitFor(() => expect(api.isActive).toBe(false));
    expect(SpotlightStorage.hasSeen('combat_evolution_ignited')).toBe(false);
    view.unmount();
  });

  it('[#46] keeps ParryIntentBar fixed-height across calm, windup, and shatter phases without layout jumps', () => {
    jest.useFakeTimers();
    const spec: ParrySpec = {
      attackName: 'Prism Dive', icon: 'lorc/sword-clash', counter: { kind: 'any' },
      cooldownMs: 12000, windupMs: 12000, perfectWindowMs: 3000, penalty: 'heart',
    };
    const calmParry: ParryState = { phase: 'calm', msLeft: 12000, durationMs: 12000, warned: false, stallsUsed: 0, parries: 0, perfectParries: 0, spec };
    const windupParry: ParryState = { ...calmParry, phase: 'windup', msLeft: 6000, perfectStartPct: 0.4, perfectEndPct: 0.65 };

    const view = render(wrap(<ParryIntentBar parry={calmParry} active effects />));
    expect(StyleSheet.flatten(view.getByTestId('parry-tray').props.style).height).toBe(COUNTER_BAR_TRAY_H);

    view.rerender(wrap(<ParryIntentBar parry={windupParry} active effects />));
    expect(StyleSheet.flatten(view.getByTestId('parry-tray').props.style).height).toBe(COUNTER_BAR_TRAY_H);

    view.rerender(wrap(<ParryIntentBar parry={{ ...windupParry, phase: 'calm', parries: 1, perfectParries: 1 }} active effects />));
    expect(StyleSheet.flatten(view.getByTestId('parry-tray').props.style).height).toBe(COUNTER_BAR_TRAY_H);

    act(() => { jest.advanceTimersByTime(400); });
    expect(StyleSheet.flatten(view.getByTestId('parry-tray').props.style).height).toBe(COUNTER_BAR_TRAY_H);
    view.unmount();

    const compactView = render(wrap(<ParryIntentBar parry={calmParry} active compact effects />));
    expect(StyleSheet.flatten(compactView.getByTestId('parry-tray').props.style).height).toBe(COUNTER_BAR_TRAY_COMPACT_H);
    compactView.unmount();
  });

  it('[#47] consolidates single-goal portrait challenge into top bar on DimensionHud levels while keeping 1-2 dual goals', () => {
    const save = { ...createMaxedSave(), charms: ['blast-powder'] };
    const view = render(wrap(<AdventureRun level={getLevel('2-8')} save={save} seed={19} effects={false} {...runCbs} />));
    // Consolidated top-bar challenge pill renders `run-challenge` compactly without a separate dual-row strip
    expect(view.getByTestId('run-challenge')).toBeTruthy();
    expect(view.queryByTestId('run-challenge-star2')).toBeNull();
    view.unmount();
  });

  it('[#71] enforces >=11px fonts, Card hitSlop=2, >=44x44 Spotlight buttons, and 4–5 col landscape GameBoard', async () => {
    // 1. Static zero <11px check across all owned source files
    const ownedFiles = [
      'src/components/Card.tsx',
      'src/components/GameBoard.tsx',
      'src/spotlight/SpotlightOverlay.tsx',
      'src/adventure/components/AdventureRun.tsx',
      'src/adventure/components/ParryIntentBar.tsx',
      'src/adventure/components/BoardOverlays.tsx',
      'src/adventure/components/DimensionHud.tsx',
      'src/adventure/components/BattleHudShared.tsx',
      'src/adventure/components/StageBubble.tsx',
      'src/adventure/components/FighterTutorialBar.tsx',
      'src/adventure/components/FighterTutorialPrompt.tsx',
      'src/adventure/components/HudInspector.tsx',
      'src/adventure/components/EvoCounterExplainer.tsx',
      'src/adventure/components/DefeatFreezeOverlay.tsx',
    ];
    for (const rel of ownedFiles) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      for (const m of src.matchAll(/fontSize:\s*([0-9]+(?:\.[0-9]+)?)/g)) {
        expect(Number(m[1])).toBeGreaterThanOrEqual(11);
      }
    }

    // 2. Card hitSlop === 2 (non-overlapping across 5px gap)
    const cardView = render(
      <CardBoardProvider overlay={{}} clockMs={null}>
        <CardView card={makeCard()} onClick={noop} effects={false} />
      </CardBoardProvider>
    );
    expect(cardView.getByTestId('card-oval-red-1-solid').props.hitSlop).toEqual({ top: 2, bottom: 2, left: 2, right: 2 });
    cardView.unmount();

    // 3. Landscape column resolver & GameBoard row layout
    expect(resolveBoardColumns(12, false, false)).toBe(3);
    expect(resolveBoardColumns(12, true, false)).toBe(4);
    expect(resolveBoardColumns(15, true, false)).toBe(5);
    expect(resolveBoardColumns(12, true, true)).toBe(3); // 2x2 Giant card stays 3 cols

    const dimSpy = jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 844, height: 390, scale: 2, fontScale: 1 });
    try {
      const cards12 = Array.from({ length: 12 }, (_, i) => makeCard({ id: `l-${i}` }));
      const stubStats = {
        hints: 3, maxHealth: 3, health: 3, money: 0, score: 0,
        fieldSize: 12, grace: 0, freeHint: 0, hintRecharge: 0, timeGain: 0,
        healingChance: 0, echoChance: 0, fireChance: 0, lightningChance: 0,
        explosionChance: 0, laserChance: 0, ricochetChance: 0,
      } as unknown as PlayerStats;
      const gbView = render(
        <CardBoardProvider overlay={{}} clockMs={null}>
          <GameBoard cards={cards12} columns={4} playerStats={stubStats} onMatch={noop} onInvalidSelection={noop} isPlayerTurn effects={false} />
        </CardBoardProvider>
      );
      expect(gbView.getByTestId('card-row-0')).toBeTruthy();
      expect(gbView.getByTestId('card-row-2')).toBeTruthy();
      expect(gbView.queryByTestId('card-row-3')).toBeNull();
      gbView.unmount();

      // Snared cards require 3-column alignment so arrow directions match engine `snareTarget(..., GRID_COLS)`
      const snared12 = cards12.map((c, i) => (i === 4 ? { ...c, snare: 'down' as const } : c));
      const snareGbView = render(
        <CardBoardProvider overlay={{}} clockMs={null}>
          <GameBoard cards={snared12} playerStats={stubStats} onMatch={noop} onInvalidSelection={noop} isPlayerTurn effects={false} />
        </CardBoardProvider>
      );
      expect(snareGbView.getByTestId('card-row-3')).toBeTruthy();
      snareGbView.unmount();
    } finally {
      dimSpy.mockRestore();
    }

    // 4. SpotlightOverlay buttons >= 44x44 effective touch targets
    let api!: SpotlightContextValue;
    const Trigger: React.FC = () => {
      api = useSpotlight();
      return null;
    };
    const spotView = render(
      wrap(
        <SpotlightProvider>
          <Trigger />
          <SpotlightOverlay />
        </SpotlightProvider>
      )
    );
    act(() => {
      api.triggerTour('adv_map_intro', { force: true });
    });
    await waitFor(() => expect(spotView.getByTestId('spotlight-next')).toBeTruthy());
    for (const id of ['spotlight-exit-all', 'spotlight-next']) {
      const btn = spotView.getByTestId(id);
      const hit = effectiveHitSize(btn.props.style, btn.props.hitSlop);
      expect(hit.width).toBeGreaterThanOrEqual(44);
      expect(hit.height).toBeGreaterThanOrEqual(44);
    }
    spotView.unmount();
  });

  it('[#72] skips DefeatFreezeOverlay via useKeyboardNav (Enter/Escape) with zero raw window keydown listeners', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/adventure/components/DefeatFreezeOverlay.tsx'), 'utf8');
    expect(src).not.toMatch(/addEventListener\(['"]keydown['"]/);
    expect(src).toMatch(/useKeyboardNav/);

    jest.useFakeTimers();
    withWebPlatform(dispatchKey => {
      const onComplete = jest.fn();
      const view = render(
        <DefeatFreezeOverlay
          active
          fatal={{ anchor: 'foe', tag: 'FOE STRIKE!', icon: 'lorc/sword-clash' }}
          anchors={makeStubAnchors() as never}
          stageSize={{ w: 390, h: 844 }}
          enabled
          bulletTime
          durationMs={2000}
          onComplete={onComplete}
        />
      );
      act(() => { jest.advanceTimersByTime(SLOWMO_SKIP_GUARD_MS + 30); });
      dispatchKey('Enter');
      expect(onComplete).toHaveBeenCalledTimes(1);
      view.unmount();
    });
  });

  it('[#73] preserves pure White card stock on 5-attribute boards for Hint & Holo and renders non-tinting card-hint-marker', () => {
    const white5Attr = makeCard({ id: 'w-5d', background: 'white', holo: true });
    const view = render(
      <CardBoardProvider overlay={{ backgroundAttributeActive: true }} clockMs={null}>
        <CardView card={white5Attr} onClick={noop} isHint effects={false} />
      </CardBoardProvider>
    );
    const cardBtnStyle = StyleSheet.flatten(view.getByTestId('card-oval-red-1-solid').props.style);
    expect(cardBtnStyle.backgroundColor).toBe('#F9F4E8');
    expect(cardBtnStyle.backgroundColor).not.toBe('#FBE588');
    expect(cardBtnStyle.backgroundColor).not.toBe('#FAF5FF');
    expect(view.getByTestId('card-hint-marker')).toBeTruthy();
    view.unmount();
  });

  it('[#74] emits hud-guard-hint-toast on guarded HUD taps and enforces 2-step confirmation with auto-reset on SWAP 1♥', () => {
    jest.useFakeTimers();
    // Part A: thumbZoneGuarded tap gives feedback toast without opening modal
    const save28 = { ...createMaxedSave(), charms: ['blast-powder'] };
    const guardView = render(wrap(<AdventureRun level={getLevel('2-8')} save={save28} seed={19} effects={false} {...runCbs} />));
    fireEvent.press(guardView.getAllByTestId(/^card-(diamond|oval|squiggle)-/)[0]);
    fireEvent.press(guardView.getByTestId('run-challenge'));
    expect(guardView.queryByTestId('hud-inspector-modal')).toBeNull();
    expect(guardView.getByTestId('hud-guard-hint-toast')).toHaveTextContent(/Hold chip to inspect/i);
    act(() => { jest.advanceTimersByTime(2500); });
    expect(guardView.queryByTestId('hud-guard-hint-toast')).toBeNull();
    guardView.unmount();

    // Part B: 2-step SWAP 1♥ confirmation
    const save26 = { ...createNewSave(), stars: { '1-3': 3, '2-5': 3 }, workshopUnlocked: true };
    const swapView = render(wrap(<AdventureRun level={getLevel('2-6')} save={save26} seed={26} effects={false} {...runCbs} />));
    expect(swapView.getByText('SWAP 1♥')).toBeTruthy();
    expect(swapView.getByLabelText('Your hearts: 4 of 4')).toBeTruthy();

    // First tap arms confirmation without spending a heart
    fireEvent.press(swapView.getByTestId('run-sacrifice'));
    expect(swapView.getByText('CONFIRM -1♥?')).toBeTruthy();
    expect(swapView.getByLabelText('Your hearts: 4 of 4')).toBeTruthy();

    // Timeout disarms back to SWAP 1♥
    act(() => { jest.advanceTimersByTime(3100); });
    expect(swapView.getByText('SWAP 1♥')).toBeTruthy();
    expect(swapView.getByLabelText('Your hearts: 4 of 4')).toBeTruthy();

    // Two consecutive taps execute Swap and spend 1 heart
    fireEvent.press(swapView.getByTestId('run-sacrifice'));
    expect(swapView.getByText('CONFIRM -1♥?')).toBeTruthy();
    fireEvent.press(swapView.getByTestId('run-sacrifice'));
    expect(swapView.getByLabelText('Your hearts: 3 of 4')).toBeTruthy();
    swapView.unmount();
  });

  it('[#76] controls SpotlightOverlay with Enter, ArrowLeft, ArrowRight, and Escape via useKeyboardNav', async () => {
    await withWebPlatform(async dispatchKey => {
      let api!: SpotlightContextValue;
      const Trigger: React.FC = () => {
        api = useSpotlight();
        return null;
      };
      const MeasuredTarget: React.FC<{ id: string; x: number }> = ({ id, x }) => {
        const ref = useSpotlightTarget(id, { measure: async () => ({ x, y: 12, width: 120, height: 36 }) });
        return <View ref={ref} />;
      };
      const view = render(
        wrap(
          <SpotlightProvider>
            <MeasuredTarget id="map:stars" x={12} />
            <MeasuredTarget id="map:camp-btn" x={160} />
            <Trigger />
            <SpotlightOverlay />
          </SpotlightProvider>
        )
      );
      act(() => {
        api.triggerTour('adv_map_intro', { force: true });
      });
      await waitFor(() => expect(api.session?.measuring).toBe(false));
      expect(api.session?.stepIndex).toBe(0);

      dispatchKey('Enter');
      await waitFor(() => expect(api.session?.stepIndex).toBe(1));
      await waitFor(() => expect(api.session?.measuring).toBe(false));

      dispatchKey('ArrowLeft');
      await waitFor(() => expect(api.session?.stepIndex).toBe(0));
      await waitFor(() => expect(api.session?.measuring).toBe(false));

      dispatchKey('ArrowRight');
      await waitFor(() => expect(api.session?.stepIndex).toBe(1));
      await waitFor(() => expect(api.session?.measuring).toBe(false));

      dispatchKey('Escape');
      await waitFor(() => expect(api.isActive).toBe(false));
      view.unmount();
    });
  });

  it('[#78] scrubs banned jargon across EvoCounterExplainer, HudInspector, and AdventureRun', () => {
    const evoView = render(
      wrap(<EvoBuddyExplainerModal visible fighter="Orange Tabby" evoCounter={2} firstTime onClose={noop} />)
    );
    const evoText = collectAllText(evoView.toJSON());
    expect(evoText).not.toMatch(/squared|cubed|anti-Evo|\bEvos\b|\bDMG\b|\bDPM\b/i);
    evoView.unmount();

    const save = createMaxedSave();
    const run = createRun(getLevel('1-2'), save, { seed: 42 });
    const inspView = render(
      wrap(
        <HudInspector
          target={{ kind: 'score' }}
          run={run}
          shownHp={run.foeHp}
          challenge={{ text: 'Make 2 matches', met: false, failed: false }}
          save={save}
          knownEvolutions={new Set()}
          showGuardTip
          onClose={noop}
        />
      )
    );
    const inspText = collectAllText(inspView.toJSON());
    expect(inspText).not.toMatch(/base damage|score bar|\bDPM\b/i);
    expect(inspText).toMatch(/Damage bar/i);
    inspView.unmount();

    const hudInspSrc = fs.readFileSync(path.join(process.cwd(), 'src/adventure/components/HudInspector.tsx'), 'utf8');
    expect(hudInspSrc).not.toMatch(/base damage|score bar|\bDMG\b|\bDPM\b/i);
  });

  it('[#89] calls resolveKillCamMode in AdventureRun so routine replays do not hardcode full slow-mo', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/adventure/components/AdventureRun.tsx'), 'utf8');
    expect(src).toMatch(/resolveKillCamMode\(/);
    expect(src).not.toMatch(/const killCamMode = slowMoCinema \? 'full' : 'brisk'/);
  });

  it('[#93] disables GearBelt long-press QA feedback modal when __DEV__ is false', () => {
    const g = globalThis as unknown as { __DEV__: boolean };
    const prevDev = g.__DEV__;
    g.__DEV__ = false;
    try {
      const save = { ...createMaxedSave(), charms: ['blast-powder'] };
      const view = render(wrap(<AdventureRun level={getLevel('2-8')} save={save} seed={19} effects={false} {...runCbs} />));
      fireEvent(view.getByTestId('belt-blast-powder'), 'longPress');
      expect(view.queryByTestId('item-feedback-modal')).toBeNull();
      view.unmount();
    } finally {
      g.__DEV__ = prevDev;
    }
  });

  it('[#100] renders active Surge timer alongside pending dimension ladder step in DimensionHud', () => {
    const save = createMaxedSave();
    const baseLevel = getLevel('1-5');
    const profile: DimensionProfile = {
      start: ['number'],
      locks: { shape: 'squiggle', color: 'green', shading: 'solid' },
      steps: [{ addTrait: 'color', atMoves: 4 }, { addTrait: 'shape', atMoves: 7 }],
    };
    const dimLevel: LevelDef = {
      ...baseLevel,
      id: 'dim-surge-test',
      rules: { ...baseLevel.rules, attributes: [...profile.start], dimensions: profile },
    };
    const base = createRun(dimLevel, save, { seed: 11 });
    const runWithBoth: RunState = {
      ...base,
      surge: {
        active: true,
        msLeft: 9_000,
        count: 1,
        sets: 0,
        surgeTrait: 'background',
        surgeMs: 15_000,
      },
    };
    const view = render(<DimensionHud run={runWithBoth} compact effects={false} />);
    expect(view.getByTestId('dimension-hud-next')).toBeTruthy();
    expect(view.getByTestId('dimension-hud-surge-timer')).toBeTruthy();
    expect(view.getByTestId('dimension-hud-surge-fill')).toBeTruthy();
    expect(view.getByText(/SURGE \+Background · 9s/i)).toBeTruthy();
    view.unmount();
  });
});
