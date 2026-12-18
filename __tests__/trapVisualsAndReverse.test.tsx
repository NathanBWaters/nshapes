/**
 * Focused verification for:
 *  - Steady (NON-pulsating) deadly card crimson visuals + Snare cobweb/warning/emerald safe-target highlights
 *  - 3×3 "Uno Reverse" trap defusal blast (+10/card, up to 9×10 = +90; clears caught duds/hazards; excludes Face-Down/Dud)
 *  - HeartLossSource attribution (`heartLossesBySource`) + exact-slot hurt VFX callouts
 *  - Trap audio overhaul (9s bomb warning, foeFuse on bomb arrival, trapSet spider-twang, snare tap warning bonk, heroic trapDefused)
 *  - GameBoard `helped_sets` telemetry fix + `LiveDemoBoard` optional props
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import Card, { CardBoardProvider, isDeadlyCard } from '@/components/Card';
import GameBoard from '@/components/GameBoard';
import { BoardSlotOverlay } from '@/adventure/components/BoardOverlays';
import { resolveFatalSource } from '@/adventure/components/DefeatFreezeOverlay';
import { runReducer } from '@/adventure/engine/run';
import { TRAP_REVERSE_DAMAGE_PER_CARD, trapReverseZoneSlots } from '@/adventure/engine/hazards';
import { EVENT_FX } from '@/adventure/fx/catalog';
import { ALERT_MS, alertsOf, soundsFor } from '@/audio/fightAudio';
import { band } from '@/audio/band';
import { chip } from '@/audio/chip';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import { COLORS } from '@/utils/colors';
import type { Card as CardType } from '@/types';
import type { RunEvent } from '@/adventure/types';
import { eventsOf, miss, playSet, startFight, testLevel, tick } from './testUtils/adventureFight';
import { createMockAudioContext } from './testUtils/mockPresets';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return function MockIcon({ name, size }: { name: string; size?: number }) {
    return ReactLib.createElement(View, { testID: `mock-icon-${name}`, iconSize: size });
  };
});

const mkCard = (id: string, overrides: Partial<CardType> = {}): CardType => ({
  id,
  shape: 'oval',
  color: 'red',
  number: 1,
  shading: 'solid',
  selected: false,
  ...overrides,
});

const mk9Board = (): CardType[] => [
  mkCard('c0', { shape: 'oval', color: 'red', number: 1 }),
  mkCard('c1', { shape: 'oval', color: 'red', number: 2 }),
  mkCard('c2', { shape: 'oval', color: 'red', number: 3 }),
  mkCard('c3', { shape: 'diamond', color: 'green', number: 1 }),
  mkCard('c4', { shape: 'diamond', color: 'green', number: 2 }),
  mkCard('c5', { shape: 'diamond', color: 'green', number: 3 }),
  mkCard('c6', { shape: 'squiggle', color: 'purple', number: 1 }),
  mkCard('c7', { shape: 'squiggle', color: 'purple', number: 2 }),
  mkCard('c8', { shape: 'squiggle', color: 'purple', number: 3 }),
];

describe('Steady (NON-pulsating) Deadly Card Visuals & Snare Highlights', () => {
  it('marks heart-damaging cards as deadly with a calm static crimson glow/border and excludes passive Duds & Face-Down cards', () => {
    const deadlyCases: Partial<CardType>[] = [
      { hasBomb: true, bombTimer: 12 },
      { hasCountdown: true, countdownTimer: 15 },
      { snare: 'right' },
      { thornAt: 12000 },
      { hot: true },
    ];
    for (const patch of deadlyCases) {
      const card = mkCard('d1', patch);
      expect(isDeadlyCard(card)).toBe(true);
      const view = render(<Card card={card} onClick={jest.fn()} />);
      expect(view.getByTestId('card-deadly-glow')).toBeTruthy();
      expect(view.getByTestId('card-deadly-border')).toBeTruthy();
      view.unmount();
    }

    for (const passivePatch of [{ isDud: true }, { isFaceDown: true }, {}] as Partial<CardType>[]) {
      const card = mkCard('p1', passivePatch);
      expect(isDeadlyCard(card)).toBe(false);
      const view = render(<Card card={card} onClick={jest.fn()} />);
      expect(view.queryByTestId('card-deadly-glow')).toBeNull();
      expect(view.queryByTestId('card-deadly-border')).toBeNull();
      view.unmount();
    }
  });

  it('shows deeper steady crimson badge + DEFUSE cue at <= 10s on Time Bombs/Countdowns and MATCH TO DEFUSE on intro stage', () => {
    const calmBomb = render(<Card card={mkCard('b-calm', { hasCountdown: true, countdownTimer: 14 })} onClick={jest.fn()} />);
    expect(calmBomb.queryByTestId('card-bomb-defuse-badge')).toBeNull();
    expect(StyleSheet.flatten(calmBomb.getByTestId('card-timer-countdown').props.style).backgroundColor).toBe('#FEF2F2');
    calmBomb.unmount();

    const urgentBomb = render(<Card card={mkCard('b-urg', { hasCountdown: true, countdownTimer: 9 })} onClick={jest.fn()} />);
    expect(StyleSheet.flatten(urgentBomb.getByTestId('card-timer-countdown').props.style).backgroundColor).toBe(COLORS.redSurface);
    expect(urgentBomb.getByTestId('card-bomb-defuse-badge')).toHaveTextContent('DEFUSE');
    urgentBomb.unmount();

    const introBomb = render(
      <CardBoardProvider overlay={{ showBombDefuseHint: true }} clockMs={0}>
        <Card card={mkCard('b-intro', { hasCountdown: true, countdownTimer: 18 })} onClick={jest.fn()} />
      </CardBoardProvider>
    );
    expect(introBomb.getByTestId('card-bomb-defuse-badge')).toHaveTextContent('MATCH TO DEFUSE');
    introBomb.unmount();
  });

  it('renders red cobweb + DON\'T TAP badge on snared card and auto-derives emerald DEFUSE ✓ target highlight inside GameBoard & BoardSlotOverlay', () => {
    const cards = mk9Board();
    cards[4] = { ...cards[4], snare: 'right' }; // slot 4 points right -> slot 5 is safe target!

    const boardView = render(
      <GameBoard
        cards={cards}
        columns={3}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        onMatch={jest.fn()}
        onInvalidSelection={jest.fn()}
      />
    );
    expect(boardView.getByTestId('card-snare-cobweb')).toBeTruthy();
    expect(boardView.getByTestId('card-snare-warning')).toHaveTextContent("✕ DON'T TAP");
    expect(boardView.getByTestId('card-snare-badge')).toBeTruthy();
    expect(boardView.getByTestId('card-snare-safe-glow')).toBeTruthy();
    expect(boardView.getByTestId('card-snare-safe-border')).toBeTruthy();
    expect(boardView.getByTestId('card-snare-safe-badge')).toHaveTextContent('DEFUSE ✓');
    boardView.unmount();

    const overlayView = render(
      <BoardSlotOverlay board={cards} rows={3} columns={3} effects reduced={false} />
    );
    expect(overlayView.getByTestId('slot-danger-glow-4')).toBeTruthy();
    expect(overlayView.getByTestId('slot-snare-safe-5')).toBeTruthy();
    overlayView.unmount();
  });
});

describe('3×3 Uno-Reverse Trap Defusal & Synchronous Hazard Sweep', () => {
  it('computes exact 3×3 zone counts (corner 4, edge 6, center 9) and blasts caught duds/face-down/hazards synchronously', () => {
    expect(trapReverseZoneSlots(0, 9, 3)).toEqual([0, 1, 3, 4]);
    expect(trapReverseZoneSlots(1, 9, 3)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(trapReverseZoneSlots(4, 9, 3)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);

    let s = startFight({
      save: { selectedFighter: 'Axolotl', charms: [], armory: [] },
      level: testLevel({
        foes: [{ name: 'Dummy', hp: 500_000 }],
        rules: { attributes: ['shape', 'color', 'number'], boardSize: 9, timer: 120, hazards: { timeBombs: { every: 99, seconds: 20 } } },
      }),
      features: ['hearts', 'gear'],
    });
    const board = mk9Board().map((c, idx) => {
      if (idx === 4) return { ...c, hasCountdown: true, countdownTimer: 12 }; // center bomb
      if (idx === 0) return { ...c, isDud: true }; // dud caught in 3×3 blast
      if (idx === 6) return { ...c, isFaceDown: true }; // face-down caught in 3×3 blast
      if (idx === 8) return { ...c, snare: 'left' as const }; // secondary snare caught as collateral in 3×3 blast (points at slot 7, NOT in set)
      return c;
    });
    s = { ...s, timeBombIds: [board[4].id], board };
    const set = [board[3], board[4], board[5]]; // middle row Set defusing center bomb
    const hpBefore = s.foeHp;

    // Single synchronous MATCH action must blast all 6 non-matched cards in the 3×3 zone immediately!
    const afterMatch = runReducer(s, { type: 'MATCH', cards: set, resolveWeapons: true });
    expect(hpBefore - afterMatch.foeHp).toBe((6 + 9 * TRAP_REVERSE_DAMAGE_PER_CARD) * 5);
    expect(afterMatch.trapsDefused).toBe(1);
    expect(afterMatch.board[0].isDud).toBeFalsy();
    expect(afterMatch.board[6].isFaceDown).toBeFalsy();
    expect(afterMatch.board[8].snare).toBeUndefined();
    const defuseEv = eventsOf(afterMatch, 'trap_defused')[0];
    expect(defuseEv.amount).toBe(90);
    expect(defuseEv.slots).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(EVENT_FX.trap_defused?.label?.(defuseEv)).toBe('UNO REVERSE! +90');
  });

  it('runs the 3×3 Uno-Reverse blast BEFORE afterSetGear so freshly stamped post-match gear buffs (e.g. Magnet Mark) survive', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl', charms: ['magnet'], armory: ['magnet'] },
      level: testLevel({
        foes: [{ name: 'Dummy', hp: 500_000 }],
        rules: { attributes: ['shape', 'color', 'number'], boardSize: 9, timer: 120, hazards: { timeBombs: { every: 99, seconds: 20 } } },
      }),
      features: ['hearts', 'gear'],
    });
    const board = mk9Board().map((c, idx) =>
      idx === 4 ? { ...c, hasCountdown: true, countdownTimer: 12, marked: true, marks: 1 } : { ...c, marked: false, marks: 0 }
    );
    s = { ...s, timeBombIds: [board[4].id], board };
    // Defusing center bomb blasts ALL 6 non-matched cards in the 3×3 zone BEFORE afterSetGear stamps the next Magnet Mark!
    const afterMatch = runReducer(s, { type: 'MATCH', cards: [board[3], board[4], board[5]], resolveWeapons: true });
    expect(afterMatch.trapsDefused).toBe(1);
    const liveMarked = afterMatch.board.filter(c => !afterMatch.replacing.includes(c.id) && (c.marked || (c.marks ?? 0) > 0));
    expect(liveMarked.length).toBeGreaterThanOrEqual(1);
  });

  it('does NOT trigger Uno-Reverse when only passive Face-Down or Dud cards are on the board', () => {
    let s = startFight({
      save: { selectedFighter: 'Axolotl', charms: [], armory: [] },
      level: testLevel({
        foes: [{ name: 'Dummy', hp: 500_000 }],
        rules: { attributes: ['shape', 'color', 'number'], boardSize: 9, timer: 120 },
      }),
      features: ['hearts', 'gear'],
    });
    const board = mk9Board().map((c, idx) => (idx === 6 ? { ...c, isDud: true } : idx === 7 ? { ...c, isFaceDown: true } : c));
    s = { ...s, board };
    const hpBefore = s.foeHp;
    const after = playSet(s, [board[0], board[1], board[2]]);
    expect(hpBefore - after.foeHp).toBe(6 * 5);
    expect(after.trapsDefused).toBe(0);
    expect(eventsOf(after, 'trap_defused')).toHaveLength(0);
  });
});

describe('Hurt Attribution (`heartLossesBySource`) & Exact-Slot Hurt FX', () => {
  it('attributes Time Bomb explosions, mistakes, and sprung Snares to heartLossesBySource with exact card slot metadata', () => {
    let s = startFight({
      level: testLevel({
        foes: [{ name: 'Dummy', hp: 500_000 }],
        rules: { hearts: 5, hazards: { timeBombs: { every: 99, seconds: 3 } } },
      }),
      save: { selectedFighter: 'Corgi' },
      features: ['hearts', 'gear'],
    });
    const bombSlot = s.board.findIndex(c => c.id === s.timeBombIds[0]);
    s = tick(s, 3000, 1000);
    expect(s.fightMetrics.heartLossesBySource?.time_bomb).toBe(1);
    const sprungEv = eventsOf(s, 'trap_sprung')[0];
    expect(sprungEv.text).toBe('bomb');
    expect(sprungEv.slots).toEqual([bombSlot]);
    expect(EVENT_FX.trap_sprung?.label?.(sprungEv)).toBe('BOMB EXPLODED! −1♥');
    expect(EVENT_FX.trap_sprung?.to).toBe('hearts');
    expect(resolveFatalSource(s)).toEqual({ anchor: `slot:${bombSlot}`, tag: 'BOMB!', icon: 'lorc/time-bomb' });

    const afterMiss = miss(s);
    expect(afterMiss.fightMetrics.heartLossesBySource?.mistake).toBe(1);
    expect(afterMiss.fightMetrics.heartLossesBySource?.time_bomb).toBe(1);
  });

  it('formats distinct trap_sprung callouts for bomb, snare, and countdown', () => {
    const mkEv = (text: string): RunEvent => ({ id: 1, type: 'trap_sprung', amount: 1, text, slots: [4] });
    expect(EVENT_FX.trap_sprung?.label?.(mkEv('bomb'))).toBe('BOMB EXPLODED! −1♥');
    expect(EVENT_FX.trap_sprung?.label?.(mkEv('snare'))).toBe('SNARE BITE! −1♥');
    expect(EVENT_FX.trap_sprung?.label?.(mkEv('countdown'))).toBe('COUNTDOWN! −1♥');
  });
});

describe('Trap Audio Overhaul & GameBoard Demo / Snare Tap Warning Props', () => {
  it('raises bombSeconds alert to 9s and routes bomb trap_placed to foeFuse vs snare trap_placed to trapSet', () => {
    expect(ALERT_MS.bombSeconds).toBe(9);
    const bombFight = startFight({ level: testLevel({ rules: { hazards: { timeBombs: { every: 99, seconds: 9 } } } }), features: ['hearts', 'gear'] });
    expect(alertsOf(bombFight).bombSoon).toBe(true);
    const calmFight = startFight({ level: testLevel({ rules: { hazards: { timeBombs: { every: 99, seconds: 12 } } } }), features: ['hearts', 'gear'] });
    expect(alertsOf(calmFight).bombSoon).toBe(false);
    const bombSounds = soundsFor([{ id: 1, type: 'trap_placed', text: 'bomb', amount: 20 }], { weapons: [], combo: 1 });
    const snareSounds = soundsFor([{ id: 2, type: 'trap_placed', text: 'snare' }], { weapons: [], combo: 1 });
    expect(bombSounds).toEqual([expect.objectContaining({ kind: 'cue', name: 'foeFuse' })]);
    expect(snareSounds).toEqual([expect.objectContaining({ kind: 'cue', name: 'trapSet' })]);

    const restore = chip.useContext(createMockAudioContext(44100));
    try {
      const playSpy = jest.spyOn(chip, 'play');
      band.atTime(2.0, () => {
        band.playSnareTapWarning();
        band.cue('foeFuse');
        band.cue('trapSet');
        band.cue('trapDefused');
        band.cue('trapSprung');
      });
      expect(playSpy.mock.calls.length).toBeGreaterThan(8);
      playSpy.mockRestore();
    } finally {
      restore();
    }
  });

  it('fires onSnareTapWarning + bonk when tapping a snared card as pick #1 or #2, and supports LiveDemoBoard controlled props', () => {
    const cards = mk9Board();
    cards[4] = { ...cards[4], snare: 'right' }; // safe neighbor is cards[5]
    const onSnareTapWarning = jest.fn();
    const bonkSpy = jest.spyOn(band, 'playSnareTapWarning').mockImplementation(() => {});
    try {
      const view = render(
        <GameBoard
          cards={cards}
          columns={3}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          onMatch={jest.fn()}
          onInvalidSelection={jest.fn()}
          onSnareTapWarning={onSnareTapWarning}
        />
      );
      // Pick #1 = snared card -> fires warning + bonk
      fireEvent.press(view.getByTestId('card-diamond-green-2-solid'));
      expect(onSnareTapWarning).toHaveBeenCalledTimes(1);
      expect(onSnareTapWarning).toHaveBeenCalledWith(expect.objectContaining({ id: 'c4' }), expect.objectContaining({ id: 'c5' }));
      expect(bonkSpy).toHaveBeenCalledTimes(1);

      // Deselecting snared card does NOT fire warning again
      fireEvent.press(view.getByTestId('card-diamond-green-2-solid'));
      expect(onSnareTapWarning).toHaveBeenCalledTimes(1);

      // Pick #1 = non-snared, pick #2 = snared -> fires warning
      fireEvent.press(view.getByTestId('card-oval-red-1-solid'));
      fireEvent.press(view.getByTestId('card-diamond-green-2-solid'));
      expect(onSnareTapWarning).toHaveBeenCalledTimes(2);
      view.unmount();

      // LiveDemoBoard optional props: demoSelectedIds, demoMissedIds, demoSpotlightSlot, demoQuiet
      const demoView = render(
        <GameBoard
          cards={cards}
          columns={3}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn={false}
          activeAttributes={['shape', 'color', 'number']}
          onMatch={jest.fn()}
          onInvalidSelection={jest.fn()}
          demoSelectedIds={['c0', 'c1']}
          demoMissedIds={['c2']}
          demoSpotlightSlot={4}
          demoQuiet
        />
      );
      expect(demoView.getByTestId('game-board').props.pointerEvents).toBe('none');
      expect(demoView.getAllByTestId('card-selected-check')).toHaveLength(2);
      const spotlightSlotStyle = StyleSheet.flatten(demoView.getByTestId('card-slot-1-1').props.style);
      expect(spotlightSlotStyle.zIndex).toBe(25);
      expect(spotlightSlotStyle.transform).toEqual([{ scale: 1.12 }]);
      // demoQuiet avoids disabled opacity dimming even when isPlayerTurn={false}
      const card0Style = StyleSheet.flatten(demoView.getByTestId('card-oval-red-1-solid').props.style);
      expect(card0Style.opacity).toBeUndefined();
      demoView.unmount();
    } finally {
      bonkSpy.mockRestore();
    }
  });
});
