import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import {
  WEAPON_FIRST_TRIGGER_COPY,
  detectTriggeredWeaponIds,
  pickFirstUnseenTriggeredWeapon,
  snapshotWeaponTriggerState,
  weaponFirstTriggerCoachKey,
  weaponFirstTriggerCopy,
} from '@/adventure/data/weaponFirstTriggerCopy';
import { getLevel } from '@/adventure/data/levels';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets, isSelectable } from '@/adventure/engine/sets';
import { createMaxedSave, createNewSave, createSaveBefore } from '@/adventure/progress';
import { fxClock } from '@/adventure/fx';
import AdventureRun from '@/adventure/components/AdventureRun';
import { MovesLeftBadge } from '@/adventure/components/BattleHudShared';
import WeaponFirstTriggerBanner from '@/adventure/components/WeaponFirstTriggerBanner';
import { SpotlightProvider } from '@/spotlight';
import type { Card } from '@/types';
import type { CoopCombatSession, RunEvent, RunState } from '@/adventure/types';

jest.mock('@/audio', () => ({
  band: {
    enterFight: jest.fn(),
    leaveFight: jest.fn(),
    setMood: jest.fn(),
    cue: jest.fn(),
    finale: jest.fn(),
    cushion: jest.fn(),
    slowMoDefeat: jest.fn(),
    fighterCall: jest.fn(),
    gridMs: 62.5,
    inFight: false,
  },
  sfx: jest.fn(),
}));
jest.mock('@/audio/fightAudio', () => ({
  ...jest.requireActual('@/audio/fightAudio'),
  playSounds: jest.fn(() => 0),
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <SpotlightProvider>{node}</SpotlightProvider>
  </SafeAreaProvider>
);

const noop = () => {};

const contrastRatio = (fgHex: string, bgHex: string): number => {
  const lum = (hex: string): number => {
    const clean = hex.replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const l1 = lum(fgHex);
  const l2 = lum(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

const pickAllCircleTripleFromView = (view: ReturnType<typeof render>) => {
  const nodes = view.getAllByTestId(/^card-(oval|diamond|squiggle)-/);
  const parsed = nodes.map(node => {
    const parts = String(node.props.testID).split('-');
    return { node, shape: parts[1], color: parts[2], number: parts[3] };
  });
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      for (let k = j + 1; k < parsed.length; k++) {
        const tri = [parsed[i], parsed[j], parsed[k]];
        if (tri.every(x => x.shape === 'oval')) {
          const colors = new Set(tri.map(x => x.color)).size;
          if (colors === 1 || colors === 3) return tri;
        }
      }
    }
  }
  return null;
};

const pickValidTwoTraitTripleFromView = (view: ReturnType<typeof render>) => {
  const nodes = view.getAllByTestId(/^card-(oval|diamond|squiggle)-/);
  const parsed = nodes.map(node => {
    const parts = String(node.props.testID).split('-');
    return { node, shape: parts[1], color: parts[2], number: parts[3] };
  });
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      for (let k = j + 1; k < parsed.length; k++) {
        const tri = [parsed[i], parsed[j], parsed[k]];
        const shapes = new Set(tri.map(x => x.shape)).size;
        const colors = new Set(tri.map(x => x.color)).size;
        if ((shapes === 1 || shapes === 3) && (colors === 1 || colors === 3)) {
          return tri;
        }
      }
    }
  }
  return null;
};

describe('weaponFirstTriggerCopy (all 69 Armory weapons)', () => {
  it('covers all 69 Armory weapons with zero missing IDs, zero orphans, zero Pink, and zero banned jargon', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(69);
    const copyKeys = Object.keys(WEAPON_FIRST_TRIGGER_COPY);
    expect(copyKeys).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);

    const banned = /\b(pink|diffCount|overheal|compound|compounding|dimensions?|[1-5]D|perm|mult|dmg|evo|hp|points|set|sets)\b/i;

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const story = weaponFirstTriggerCopy(id);
      expect(story).toBeTruthy();
      expect(typeof story).toBe('string');
      expect(story!.length).toBeGreaterThanOrEqual(30);
      expect(story!.length).toBeLessThanOrEqual(165);
      expect(story!).not.toMatch(banned);
    }

    for (const key of copyKeys) {
      expect(ALL_ARMORY_WEAPON_IDS).toContain(key);
    }
  });

  it('explains exact trigger + payoff for key starter/playtest weapons and dynamic Understudy copy', () => {
    expect(weaponFirstTriggerCopy('blast-powder')).toMatch(/3 Circles/i);
    expect(weaponFirstTriggerCopy('blast-powder')).toMatch(/touching card/i);
    expect(weaponFirstTriggerCopy('snowball')).toMatch(/in a row/i);
    expect(weaponFirstTriggerCopy('magnet')).toMatch(/Marked card/i);
    expect(weaponFirstTriggerCopy('rainbow-charm')).toMatch(/Orange, Blue & Purple/i);
    expect(weaponFirstTriggerCopy('flint-spark')).toMatch(/3 Orange/i);
    expect(weaponFirstTriggerCopy('understudy', 'Blast Powder')).toMatch(/copied Blast Powder to its left/i);
  });

  it('detects active procs, trick payouts, ignition flat/mult items, Understudy, and always-on passives while ignoring negative callouts', () => {
    const save = {
      ...createMaxedSave(),
      charms: ['blast-powder', 'understudy', 'snowball', 'magnet', 'field-stone'],
    };
    const baseRun = createRun(getLevel('1-2'), save, { seed: 7 });
    const prev = snapshotWeaponTriggerState(baseRun);

    // Wave-0 setup before match 1 should NOT celebrate passive weapons
    expect(detectTriggeredWeaponIds(prev, baseRun, [{ id: 1, type: 'pinata', text: 'Piñata!' }])).toEqual([]);

    // Active blast event triggers blast-powder first, plus understudy copying its left neighbor, plus field-stone passive last
    const afterBlast: RunState = {
      ...baseRun,
      matches: 1,
    };
    const blastEvs: RunEvent[] = [{ id: 10, type: 'blast', amount: 12, text: '3' }];
    const blastIds = detectTriggeredWeaponIds(prev, afterBlast, blastEvs);
    expect(blastIds[0]).toBe('blast-powder');
    expect(blastIds).toContain('understudy');
    expect(blastIds).toContain('field-stone');

    // Already seen blast-powder -> picks next unseen (understudy)
    const seen = new Set([weaponFirstTriggerCoachKey('blast-powder')]);
    expect(pickFirstUnseenTriggeredWeapon(blastIds, seen)).toBe('understudy');

    // Trick payout (Magnet) detected via fightMetrics.trickPayouts delta
    const afterMagnet: RunState = {
      ...baseRun,
      matches: 1,
      fightMetrics: { ...baseRun.fightMetrics, trickPayouts: { magnet: 1 } },
    };
    expect(detectTriggeredWeaponIds(prev, afterMagnet, [])).toContain('magnet');

    // Snowball detected via lastSetIgnition flatItems
    const afterSnowball: RunState = {
      ...baseRun,
      matches: 2,
      lastSetIgnition: {
        id: 22,
        turnDamage: 18,
        lethal: false,
        isBossOrElite: false,
        foeName: 'Poko-Spike',
        beltBadges: { snowball: { text: '+2', kind: 'flat' } },
        math: {
          cards: 6,
          baseCards: 6,
          collateral: {},
          flatBonus: 2,
          flatItems: [{ label: 'Snowball', amount: 2, note: '2-match streak', sourceRef: 'weapon:snowball' }],
          multiplier: 1,
          rainbow: false,
          extra: 0,
          hit: 8,
          diffTraits: 1,
          sinceLastMs: 1200,
          combo: 1,
        },
      },
    };
    expect(detectTriggeredWeaponIds(prev, afterSnowball, [])).toContain('snowball');

    // Negative penalty callouts must NEVER trigger a celebration
    const glassSave = { ...createNewSave(), armory: ['glass-sword'], charms: ['glass-sword'] };
    const glassRun = createRun(getLevel('1-2'), glassSave, { seed: 3 });
    const glassPrev = snapshotWeaponTriggerState(glassRun);
    const shatteredEvs: RunEvent[] = [{ id: 30, type: 'rule', text: 'Glass Sword shattered (mistake)' }];
    expect(detectTriggeredWeaponIds(glassPrev, { ...glassRun, matches: 1 }, shatteredEvs)).not.toContain('glass-sword');
  });
});

describe('WeaponFirstTriggerBanner component', () => {
  it('renders weapon name, 1-sentence story, and Tap to continue pill, and dismisses on tap', () => {
    const onDismiss = jest.fn();
    const blast = armoryBaseWeapon('blast-powder')!;
    const story = weaponFirstTriggerCopy('blast-powder')!;
    const view = render(
      <WeaponFirstTriggerBanner weapon={blast} story={story} effects={false} onDismiss={onDismiss} />
    );

    expect(view.getByTestId('weapon-first-trigger-title')).toHaveTextContent('Blast Powder');
    expect(view.getByTestId('weapon-first-trigger-story')).toHaveTextContent(story);
    expect(view.getByTestId('weapon-first-trigger-continue')).toHaveTextContent('Tap to continue');

    // Outer overlay Pressable must NOT declare accessibilityRole="button" while containing
    // the inner TactilePressable CTA button, or RN Web emits nested `<button>` hydration errors.
    expect(view.getByTestId('weapon-first-trigger-banner').props.accessibilityRole).not.toBe('button');
    expect(view.getByTestId('weapon-first-trigger-continue').props.accessibilityRole).toBe('button');

    fireEvent.press(view.getByTestId('weapon-first-trigger-banner'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

describe('AdventureRun: First-Time Weapon Slow-Mo, DimensionHud Removal & Move-Limit Cues', () => {
  const prevSlow = fxClock.slow;

  beforeEach(() => {
    jest.useFakeTimers();
    fxClock.slow = 1;
  });

  afterEach(() => {
    act(() => { jest.clearAllTimers(); });
    jest.useRealTimers();
    fxClock.slow = prevSlow;
  });

  it('removes DimensionHud completely inside combat on both portrait and desktop layouts', () => {
    const save = { ...createMaxedSave(), charms: ['blast-powder', 'snowball'] };
    for (const id of ['1-2', '1-5', '2-8'] as const) {
      const view = render(
        wrap(
          <AdventureRun
            level={getLevel(id)}
            save={save}
            seed={19}
            effects={false}
            onFinish={noop}
            onQuit={noop}
            onRestart={noop}
            onCoachMarkSeen={noop}
          />
        )
      );
      expect(view.queryByTestId('dimension-hud')).toBeNull();
      expect(view.queryByTestId('dimension-hud-mult')).toBeNull();
      view.unmount();
    }

    const dimSpy = jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 1024, height: 768, scale: 2, fontScale: 1 });
    try {
      const wideView = render(
        wrap(
          <AdventureRun
            level={getLevel('2-8')}
            save={save}
            seed={19}
            effects={false}
            onFinish={noop}
            onQuit={noop}
            onRestart={noop}
            onCoachMarkSeen={noop}
          />
        )
      );
      expect(wideView.queryByTestId('dimension-hud')).toBeNull();
      wideView.unmount();
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('shows 1-time non-blocking Moves callout on 1-2 ("9 matches to knock out Poko-Spike!") and never repeats once seen', () => {
    const onCoachMarkSeen = jest.fn();
    const save12 = { ...createSaveBefore('1-2'), seenCoachMarks: [] };
    const view = render(
      wrap(
        <AdventureRun
          level={getLevel('1-2')}
          save={save12}
          seed={12}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={onCoachMarkSeen}
        />
      )
    );

    const callout = view.getByTestId('moves-limit-callout');
    expect(callout).toHaveTextContent('9 matches to knock out Poko-Spike!');
    expect(onCoachMarkSeen).toHaveBeenCalledWith('moves_limit_intro_1_2');

    // Tapping dismisses immediately
    fireEvent.press(callout);
    expect(view.queryByTestId('moves-limit-callout')).toBeNull();
    view.unmount();

    // Once seen in save.seenCoachMarks, it does NOT reappear
    const viewAgain = render(
      wrap(
        <AdventureRun
          level={getLevel('1-2')}
          save={{ ...save12, seenCoachMarks: ['moves_limit_intro_1_2'] }}
          seed={12}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(viewAgain.queryByTestId('moves-limit-callout')).toBeNull();
    viewAgain.unmount();
  });

  it('shows steady warm-amber moves-low-warning & unobtrusive endgame nudge at <= 3 moves on moves-only levels (and WCAG AA contrast)', () => {
    // Standalone badge contrast & threshold checks
    const b4 = render(<MovesLeftBadge movesLeft={4} effects={false} movesOnly />);
    expect(b4.queryByTestId('moves-low-warning')).toBeNull();
    b4.unmount();

    const b3 = render(<MovesLeftBadge movesLeft={3} effects={false} movesOnly />);
    expect(b3.getByTestId('moves-low-warning')).toBeTruthy();
    const pill3 = StyleSheet.flatten(b3.getByTestId('run-moves-count-pill').props.style);
    const text3 = StyleSheet.flatten(b3.getByText('3').props.style);
    expect(contrastRatio(String(text3.color), String(pill3.backgroundColor))).toBeGreaterThanOrEqual(4.5);
    b3.unmount();

    // Timed mode (`movesOnly={false}`) suppresses moves-only warning ring
    const bTimed = render(<MovesLeftBadge movesLeft={3} effects={false} movesOnly={false} />);
    expect(bTimed.queryByTestId('moves-low-warning')).toBeNull();
    bTimed.unmount();

    // Live AdventureRun on a moves-only level with 3 moves left -> warm-amber warning + "3 matches left!"
    const save = { ...createSaveBefore('1-3'), seenCoachMarks: ['moves_limit_intro_1_2'] };
    const low3Level = { ...getLevel('1-3'), rules: { ...getLevel('1-3').rules, moves: 3 } };
    const view3 = render(
      wrap(
        <AdventureRun
          level={low3Level}
          save={save}
          seed={9}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(view3.getByTestId('moves-low-warning')).toBeTruthy();
    expect(view3.getByTestId('moves-low-nudge')).toHaveTextContent('3 matches left!');
    view3.unmount();

    // 1 move left -> "Final match!"
    const low1Level = { ...getLevel('1-3'), rules: { ...getLevel('1-3').rules, moves: 1 } };
    const view1 = render(
      wrap(
        <AdventureRun
          level={low1Level}
          save={save}
          seed={9}
          effects={false}
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    expect(view1.getByTestId('moves-low-warning')).toBeTruthy();
    expect(view1.getByTestId('moves-low-nudge')).toHaveTextContent('Final match!');
    view1.unmount();
  });

  it('triggers slow-mo + WeaponFirstTriggerBanner ONCE on first real-player weapon fire, resumes on tap, and skips autoPlayer/practice/isCoop/replay', () => {
    const onCoachMarkSeen = jest.fn();
    const save = {
      ...createNewSave(),
      stars: { '1-1': 3 },
      armory: ['field-stone'],
      charms: ['field-stone'],
      seenCoachMarks: ['moves_limit_intro_1_2'],
    };

    const view = render(
      wrap(
        <AdventureRun
          level={getLevel('1-2')}
          save={save}
          seed={12}
          effects
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={onCoachMarkSeen}
        />
      )
    );

    const triple = pickValidTwoTraitTripleFromView(view);
    expect(triple).not.toBeNull();
    act(() => {
      for (const c of triple!) fireEvent(c.node, 'pressIn');
      jest.advanceTimersByTime(150);
    });

    // Banner shown, slow-mo engaged, coach mark persisted
    expect(view.getByTestId('weapon-first-trigger-banner')).toBeTruthy();
    expect(view.getByTestId('weapon-first-trigger-story')).toHaveTextContent(
      WEAPON_FIRST_TRIGGER_COPY['field-stone']
    );
    expect(fxClock.slow).toBeGreaterThan(1);
    expect(onCoachMarkSeen).toHaveBeenCalledWith('weapon_first_trigger:field-stone');

    // Tapping immediately dismisses and restores fxClock.slow to 1
    act(() => {
      fireEvent.press(view.getByTestId('weapon-first-trigger-banner'));
    });
    expect(view.queryByTestId('weapon-first-trigger-banner')).toBeNull();
    expect(fxClock.slow).toBe(1);
    view.unmount();

    // Already seen in save -> NEVER shows again or slows fxClock
    const seenSave = { ...save, seenCoachMarks: [...save.seenCoachMarks, 'weapon_first_trigger:field-stone'] };
    const viewSeen = render(
      wrap(
        <AdventureRun
          level={getLevel('1-2')}
          save={seenSave}
          seed={12}
          effects
          onFinish={noop}
          onQuit={noop}
          onRestart={noop}
          onCoachMarkSeen={noop}
        />
      )
    );
    const triple2 = pickValidTwoTraitTripleFromView(viewSeen);
    expect(triple2).not.toBeNull();
    act(() => {
      for (const c of triple2!) fireEvent(c.node, 'pressIn');
      jest.advanceTimersByTime(150);
    });
    expect(viewSeen.queryByTestId('weapon-first-trigger-banner')).toBeNull();
    expect(fxClock.slow).toBe(1);
    viewSeen.unmount();

    // Skipped in autoPlayer, practice (sandbox), and Co-Op!
    for (const mode of ['autoPlayer', 'practice', 'coop'] as const) {
      const level = mode === 'practice'
        ? { ...getLevel('1-2'), rules: { ...getLevel('1-2').rules, sandbox: true } }
        : getLevel('1-2');
      const coopSession: CoopCombatSession | undefined = mode === 'coop'
        ? {
            state: {
              allyFighter: 'Sly Fox', allyName: 'Fox', allyHearts: 3, allyMaxHearts: 3,
              allyCaged: false, allyConnected: true, allyCombo: 0, localCaged: false,
              localMovesExhausted: false, rescueProgress: 0, rescueNeeded: 3,
              sharedBossHp: 500, sharedBossMaxHp: 500, inboundEvents: [],
            },
            callbacks: {
              onDealDamage: noop, onParryLanded: noop, onSynergyDelta: noop,
              onHeartStateChange: noop, onBoardCounterStatus: noop, onSendGift: noop,
              onSendEmote: noop, onMovesExhausted: noop,
            },
          }
        : undefined;
      const modeView = render(
        wrap(
          <AdventureRun
            level={level}
            save={save}
            seed={12}
            autoPlayer={mode === 'autoPlayer'}
            coopSession={coopSession}
            effects
            onFinish={noop}
            onQuit={noop}
            onRestart={noop}
            onCoachMarkSeen={noop}
          />
        )
      );
      const t = pickValidTwoTraitTripleFromView(modeView);
      if (t) {
        act(() => {
          for (const c of t) fireEvent(c.node, 'pressIn');
          jest.advanceTimersByTime(150);
        });
      }
      expect(modeView.queryByTestId('weapon-first-trigger-banner')).toBeNull();
      expect(fxClock.slow).toBe(1);
      modeView.unmount();
    }
  });

  it('triggers Blast Powder slow-mo story cleanly on 1-1 Phase 4 explosion without locking openingTutorial', () => {
    const onCoachMarkSeen = jest.fn();
    // Advance a real 1-1 tutorial run to Phase 4 (`weapon` with `forceNextBlast: true`) via pure reducer
    let state = createRun(getLevel('1-1'), createNewSave(), { seed: 42 });
    let guard = 0;
    while (state.openingTutorial && state.openingTutorial.phase !== 'weapon' && guard++ < 40) {
      const avail = state.board.filter(c => isSelectable(c) && !state.replacing.includes(c.id));
      const sets = allSets(avail, state.attributes);
      const pick = sets[0];
      if (!pick) break;
      state = runReducer(state, { type: 'MATCH', cards: pick, rewards: [] });
      state = runReducer(state, { type: 'REPLACE', ids: state.replacing });
    }
    expect(state.openingTutorial?.phase).toBe('weapon');
    expect(state.openingTutorial?.forceNextBlast).toBe(true);
    expect(state.weapons.some(w => w.id === 'blast-powder')).toBe(true);

    // Find a valid All-Circle match in Phase 4 to fire the forced Blast Powder explosion
    const availP4 = state.board.filter(c => isSelectable(c));
    const circleSet = allSets(availP4, state.attributes).find(s => s.every((c: Card) => c.shape === 'oval'));
    expect(circleSet).toBeDefined();
    const prevSnap = snapshotWeaponTriggerState(state);
    const afterBlast = runReducer(state, { type: 'MATCH', cards: circleSet!, rewards: [] });
    expect(afterBlast.openingTutorial?.firstBlastLanded).toBe(true);
    const freshBlastEvents = afterBlast.events.filter(e => e.id > (state.events[state.events.length - 1]?.id ?? 0));
    const triggered = detectTriggeredWeaponIds(prevSnap, afterBlast, freshBlastEvents);
    expect(triggered[0]).toBe('blast-powder');
    expect(weaponFirstTriggerCopy('blast-powder')).toMatch(/3 Circles/i);

    // Also verify live AdventureRun on a 1-2 Blast Powder 3-Circle match auto-resumes after 2400ms
    const saveBlast = {
      ...createNewSave(),
      stars: { '1-1': 3 },
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      seenCoachMarks: ['moves_limit_intro_1_2'],
    };
    let blastView: ReturnType<typeof render> | null = null;
    for (let s = 1; s <= 25; s++) {
      const candidate = render(
        wrap(
          <AdventureRun
            level={getLevel('1-2')}
            save={saveBlast}
            seed={s}
            effects
            onFinish={noop}
            onQuit={noop}
            onRestart={noop}
            onCoachMarkSeen={onCoachMarkSeen}
          />
        )
      );
      const circles = pickAllCircleTripleFromView(candidate);
      if (circles) {
        act(() => {
          for (const c of circles) fireEvent(c.node, 'pressIn');
          jest.advanceTimersByTime(150);
        });
        if (candidate.queryByTestId('weapon-first-trigger-blast-powder')) {
          blastView = candidate;
          break;
        }
      }
      candidate.unmount();
    }
    expect(blastView).not.toBeNull();
    expect(blastView!.getByTestId('weapon-first-trigger-story')).toHaveTextContent(/3 Circles/i);
    expect(fxClock.slow).toBeGreaterThan(1);
    expect(onCoachMarkSeen).toHaveBeenCalledWith('weapon_first_trigger:blast-powder');

    // Auto-resumes cleanly after 2400ms
    act(() => { jest.advanceTimersByTime(2450); });
    expect(blastView!.queryByTestId('weapon-first-trigger-banner')).toBeNull();
    expect(fxClock.slow).toBe(1);
    blastView!.unmount();
  });
});
