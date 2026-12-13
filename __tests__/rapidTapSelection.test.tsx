import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import GameBoard from '@/components/GameBoard';
import Card from '@/components/Card';
import { CARD_MOTION } from '@/components/CardMotion';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import type { Card as CardType } from '@/types';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const mkCard = (
  id: string,
  shape: CardType['shape'],
  color: CardType['color'],
  number: CardType['number'],
  extra: Partial<CardType> = {}
): CardType => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

describe('Rapid-tap card selection responsiveness', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('registers 100% of 3 rapid finger-down (onPressIn) taps within a single React batch without dropping any tap', () => {
    jest.useFakeTimers();
    const cards: CardType[] = [
      mkCard('c1', 'oval', 'red', 1),
      mkCard('c2', 'oval', 'green', 1),
      mkCard('c3', 'oval', 'purple', 1),
      mkCard('c4', 'diamond', 'red', 2),
      mkCard('c5', 'diamond', 'green', 2),
      mkCard('c6', 'diamond', 'purple', 2),
    ];
    const onMatch = jest.fn();
    const onSelectedCardsChange = jest.fn();

    const view = render(
      <GameBoard
        cards={cards}
        onMatch={onMatch}
        onInvalidSelection={jest.fn()}
        onSelectedCardsChange={onSelectedCardsChange}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    const card1 = view.getByTestId('card-oval-red-1-solid');
    const card2 = view.getByTestId('card-oval-green-1-solid');
    const card3 = view.getByTestId('card-oval-purple-1-solid');

    // Simulate ultra-fast 3-finger / rapid sequential pressIn burst inside one synchronous batch
    // (including cases where fast sliding thumbs cancel trailing onPress!)
    act(() => {
      fireEvent(card1, 'pressIn');
      fireEvent(card2, 'pressIn');
      fireEvent(card3, 'pressIn');
    });

    const latestSelected = onSelectedCardsChange.mock.calls[onSelectedCardsChange.mock.calls.length - 1][0];
    expect(latestSelected.map((c: CardType) => c.id)).toEqual(['c1', 'c2', 'c3']);

    // Trailing pressOut + press from the same taps must NOT double-toggle/deselect the cards
    act(() => {
      fireEvent(card1, 'pressOut');
      fireEvent.press(card1);
      fireEvent(card2, 'pressOut');
      fireEvent.press(card2);
      fireEvent(card3, 'pressOut');
      fireEvent.press(card3);
    });

    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });

    expect(onMatch).toHaveBeenCalledTimes(1);
    const [matchedCards] = onMatch.mock.calls[0];
    expect(matchedCards.map((c: CardType) => c.id)).toEqual(['c1', 'c2', 'c3']);
  });

  it('registers 6 rapid sequential taps (2 back-to-back matches) without dropping a single tap or double-selecting matched cards', () => {
    jest.useFakeTimers();
    const cards: CardType[] = [
      mkCard('c1', 'oval', 'red', 1),
      mkCard('c2', 'oval', 'green', 1),
      mkCard('c3', 'oval', 'purple', 1),
      mkCard('c4', 'diamond', 'red', 2),
      mkCard('c5', 'diamond', 'green', 2),
      mkCard('c6', 'diamond', 'purple', 2),
    ];
    const onMatch = jest.fn();

    const view = render(
      <GameBoard
        cards={cards}
        onMatch={onMatch}
        onInvalidSelection={jest.fn()}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    const nodes = [
      view.getByTestId('card-oval-red-1-solid'),
      view.getByTestId('card-oval-green-1-solid'),
      view.getByTestId('card-oval-purple-1-solid'),
      view.getByTestId('card-diamond-red-2-solid'),
      view.getByTestId('card-diamond-green-2-solid'),
      view.getByTestId('card-diamond-purple-2-solid'),
    ];

    // All 6 taps fired rapidly inside a single batch (4th tap flushes match 1 synchronously!)
    act(() => {
      for (const n of nodes) {
        fireEvent(n, 'pressIn');
        fireEvent(n, 'pressOut');
        fireEvent.press(n);
      }
      // Extra stray tap on already-matched card 1 must be ignored
      fireEvent(nodes[0], 'pressIn');
    });

    // First match already flushed on tap 4
    expect(onMatch).toHaveBeenCalledTimes(1);

    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });

    // Second match lands cleanly right after confirmMs
    expect(onMatch).toHaveBeenCalledTimes(2);
    expect(onMatch.mock.calls[0][0].map((c: CardType) => c.id)).toEqual(['c1', 'c2', 'c3']);
    expect(onMatch.mock.calls[1][0].map((c: CardType) => c.id)).toEqual(['c4', 'c5', 'c6']);
  });

  it('recovers immediately when tapping a fresh card during a lingering invalid-trio shake', () => {
    jest.useFakeTimers();
    const cards: CardType[] = [
      mkCard('a1', 'oval', 'red', 1),
      mkCard('a2', 'oval', 'red', 2),
      mkCard('a3', 'oval', 'green', 3), // invalid with a1+a2 (color: red, red, green)
      mkCard('b1', 'diamond', 'red', 1),
      mkCard('b2', 'diamond', 'green', 1),
      mkCard('b3', 'diamond', 'purple', 1),
    ];
    const onInvalid = jest.fn();
    const onMatch = jest.fn();

    const view = render(
      <GameBoard
        cards={cards}
        onMatch={onMatch}
        onInvalidSelection={onInvalid}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    // Trigger an invalid trio
    act(() => {
      fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-red-2-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-green-3-solid'), 'pressIn');
    });
    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });
    expect(onInvalid).toHaveBeenCalledTimes(1);

    // 40ms into the 380ms invalid shake, immediately rapid-tap a valid trio [b1, b2, b3]
    act(() => {
      jest.advanceTimersByTime(40);
      fireEvent(view.getByTestId('card-diamond-red-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-diamond-green-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-diamond-purple-1-solid'), 'pressIn');
    });
    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });

    expect(onMatch).toHaveBeenCalledTimes(1);
    expect(onMatch.mock.calls[0][0].map((c: CardType) => c.id)).toEqual(['b1', 'b2', 'b3']);
  });

  it('keeps Mark: Piñata chip visible (never hidden by MAX_VISIBLE_STATE_CHIPS overflow) when sticky + fire/snare also exist', () => {
    const pinataCard = mkCard('p1', 'oval', 'red', 1, {
      bounty: 14,
      health: 2,
      onFire: true,
      snare: 'right',
    });
    const view = render(<Card card={pinataCard} onClick={jest.fn()} />);
    expect(view.getByTestId('card-marked-badge')).toBeTruthy();
    expect(view.getByText('+14')).toBeTruthy();
  });

  it('4th tap during 80ms confirm window on an INVALID trio commits the miss without pre-selecting card 4 (and tap 5 never wipes a fresh pick)', () => {
    jest.useFakeTimers();
    const cards: CardType[] = [
      mkCard('a1', 'oval', 'red', 1),
      mkCard('a2', 'oval', 'red', 2),
      mkCard('a3', 'oval', 'green', 3), // invalid trio with a1+a2
      mkCard('b1', 'diamond', 'red', 1),
      mkCard('b2', 'diamond', 'green', 1),
      mkCard('b3', 'diamond', 'purple', 1),
    ];
    const onMatch = jest.fn();
    const onInvalid = jest.fn();
    const onSelectedCardsChange = jest.fn();

    const view = render(
      <GameBoard
        cards={cards}
        onMatch={onMatch}
        onInvalidSelection={onInvalid}
        onSelectedCardsChange={onSelectedCardsChange}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    // Rapidly tap invalid trio [a1, a2, a3], then tap 4th card b1 inside the 80ms confirm window
    act(() => {
      fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-red-2-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-green-3-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-diamond-red-1-solid'), 'pressIn');
    });

    expect(onInvalid).toHaveBeenCalledTimes(1);
    const latestAfter4 = onSelectedCardsChange.mock.calls[onSelectedCardsChange.mock.calls.length - 1][0];
    // b1 must NOT be pre-selected behind the invalid shake / mismatch modal
    expect(latestAfter4.map((c: CardType) => c.id)).not.toContain('b1');

    // Now tap b1, b2, b3 cleanly during the shake recovery window — tap 5 (b2) must NOT wipe b1!
    act(() => {
      fireEvent(view.getByTestId('card-diamond-red-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-diamond-green-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-diamond-purple-1-solid'), 'pressIn');
    });
    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });

    expect(onMatch).toHaveBeenCalledTimes(1);
    expect(onMatch.mock.calls[0][0].map((c: CardType) => c.id)).toEqual(['b1', 'b2', 'b3']);
  });

  it('cancels pending 80ms confirm when isPlayerTurn flips false before confirmMs elapses', () => {
    jest.useFakeTimers();
    const cards: CardType[] = [
      mkCard('c1', 'oval', 'red', 1),
      mkCard('c2', 'oval', 'green', 1),
      mkCard('c3', 'oval', 'purple', 1),
    ];
    const onMatch = jest.fn();
    const onSelectedCardsChange = jest.fn();

    const view = render(
      <GameBoard
        cards={cards}
        onMatch={onMatch}
        onInvalidSelection={jest.fn()}
        onSelectedCardsChange={onSelectedCardsChange}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    act(() => {
      fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-green-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-purple-1-solid'), 'pressIn');
    });

    // Halfway through the 80ms confirm window, input locks (e.g. fight ends / modal / clock 0)
    act(() => {
      jest.advanceTimersByTime(Math.floor(CARD_MOTION.confirmMs / 2));
    });
    view.rerender(
      <GameBoard
        cards={cards}
        onMatch={onMatch}
        onInvalidSelection={jest.fn()}
        onSelectedCardsChange={onSelectedCardsChange}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn={false}
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 50);
    });

    expect(onMatch).not.toHaveBeenCalled();
    const finalSelected = onSelectedCardsChange.mock.calls[onSelectedCardsChange.mock.calls.length - 1][0];
    expect(finalSelected).toEqual([]);
  });

  it('cancels pending 80ms confirm and prunes selection when a selected card becomes unselectable in-place (isFaceDown / locked / isDud)', () => {
    jest.useFakeTimers();
    const cards: CardType[] = [
      mkCard('c1', 'oval', 'red', 1),
      mkCard('c2', 'oval', 'green', 1),
      mkCard('c3', 'oval', 'purple', 1),
    ];
    const onMatch = jest.fn();
    const onSelectedCardsChange = jest.fn();

    const view = render(
      <GameBoard
        cards={cards}
        onMatch={onMatch}
        onInvalidSelection={jest.fn()}
        onSelectedCardsChange={onSelectedCardsChange}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    act(() => {
      fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-green-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-purple-1-solid'), 'pressIn');
    });

    // Enemy flips c2 face-down in-place before 80ms confirm fires
    const mutatedCards = cards.map(c => (c.id === 'c2' ? { ...c, isFaceDown: true } : c));
    view.rerender(
      <GameBoard
        cards={mutatedCards}
        onMatch={onMatch}
        onInvalidSelection={jest.fn()}
        onSelectedCardsChange={onSelectedCardsChange}
        playerStats={DEFAULT_PLAYER_STATS}
        isPlayerTurn
        activeAttributes={['shape', 'color', 'number']}
        quietRewards
      />
    );

    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 50);
    });

    expect(onMatch).not.toHaveBeenCalled();
    const finalSelected = onSelectedCardsChange.mock.calls[onSelectedCardsChange.mock.calls.length - 1][0];
    expect(finalSelected.map((c: CardType) => c.id)).toEqual(['c1', 'c3']);
  });

  it('Card monotonic press-cycle guard ignores a slow-frame trailing onPress (>120ms after pressOut) without double-toggling', () => {
    jest.useFakeTimers();
    const onClick = jest.fn();
    const card = mkCard('slow-1', 'oval', 'red', 1);
    const view = render(<Card card={card} onClick={onClick} />);
    const node = view.getByTestId('card-oval-red-1-solid');

    act(() => {
      fireEvent(node, 'pressIn');
      fireEvent(node, 'pressOut');
    });
    expect(onClick).toHaveBeenCalledTimes(1);

    // Simulate a slow frame delaying trailing `onPress` by 250ms (past the old 120ms timeout bug)
    act(() => {
      jest.advanceTimersByTime(250);
      fireEvent.press(node);
    });
    expect(onClick).toHaveBeenCalledTimes(1);

    // A genuine second tap via pressIn still toggles cleanly
    act(() => {
      fireEvent(node, 'pressIn');
      fireEvent(node, 'pressOut');
      fireEvent.press(node);
    });
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('keeps an in-place petrified Cairn stone card immediately visible and clickable on the very next match', () => {
    jest.useFakeTimers();
    const initialCards: CardType[] = [
      mkCard('c1', 'oval', 'red', 1),
      mkCard('c2', 'oval', 'green', 1),
      mkCard('c3', 'oval', 'purple', 1),
      mkCard('c4', 'diamond', 'green', 1),
      mkCard('c5', 'squiggle', 'green', 1),
      mkCard('c6', 'diamond', 'red', 2),
    ];
    const onMatch = jest.fn();

    const Harness: React.FC = () => {
      const [cards, setCards] = React.useState(initialCards);
      const [replacing, setReplacing] = React.useState<string[]>([]);
      const handleMatch = (matched: CardType[]) => {
        onMatch(matched);
        // Simulate Cairn Turtle petrifying c2 in place while c1 and c3 leave the board
        if (matched.some(c => c.id === 'c2') && !matched.some(c => (c.cairnTier ?? 0) > 0)) {
          setCards(prev =>
            prev.map(c =>
              c.id === 'c2'
                ? { ...c, health: 2, cairnTier: 1, bounty: 10, cairnErosion: 2 }
                : c
            )
          );
          setReplacing(['c1', 'c3']);
          setTimeout(() => {
            setCards(prev =>
              prev.map(c =>
                c.id === 'c1'
                  ? mkCard('c1-new', 'diamond', 'purple', 3)
                  : c.id === 'c3'
                    ? mkCard('c3-new', 'squiggle', 'red', 3)
                    : c
              )
            );
            setReplacing([]);
          }, 260);
        }
      };
      return (
        <GameBoard
          cards={cards}
          replacingCardIds={replacing}
          onMatch={handleMatch}
          onInvalidSelection={jest.fn()}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn
          activeAttributes={['shape', 'color', 'number']}
          quietRewards
        />
      );
    };

    const view = render(<Harness />);

    // Match 1: petrifies c2 (oval-green-1) in place
    act(() => {
      fireEvent(view.getByTestId('card-oval-red-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-green-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-purple-1-solid'), 'pressIn');
    });
    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });
    expect(onMatch).toHaveBeenCalledTimes(1);

    // Even immediately after Match 1 (before 260ms refill and before 1500ms reward clear),
    // the petrified Cairn stone c2 must stay visible and clickable!
    expect(view.getByTestId('card-cairn-badge')).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(300);
    });

    // Match 2: click c4, c5, and the petrified Cairn stone c2
    act(() => {
      fireEvent(view.getByTestId('card-diamond-green-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-squiggle-green-1-solid'), 'pressIn');
      fireEvent(view.getByTestId('card-oval-green-1-solid'), 'pressIn');
    });
    act(() => {
      jest.advanceTimersByTime(CARD_MOTION.confirmMs + 10);
    });

    expect(onMatch).toHaveBeenCalledTimes(2);
    expect(onMatch.mock.calls[1][0].map((c: CardType) => c.id)).toEqual(['c4', 'c5', 'c2']);
  });
});
