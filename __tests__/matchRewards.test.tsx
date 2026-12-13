import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import GameBoard from '@/components/GameBoard';
import { Card as CardType, PlayerStats } from '@/types';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';

jest.mock('@/components/Card', () => {
  const React = require('react');
  const { TouchableOpacity, Text, View } = require('react-native');
  return function MockCard({ card, onClick, disabled }: { card: CardType; onClick: (c: CardType) => void; disabled?: boolean }) {
    return (
      <TouchableOpacity testID={`card-${card.id}`} onPress={() => !disabled && onClick(card)} disabled={disabled}>
        <Text>{card.id}</Text>
        <View testID={`card-shape-${card.shape}`} />
        <View testID={`card-color-${card.color}`} />
        <View testID={`card-number-${card.number}`} />
      </TouchableOpacity>
    );
  };
});

jest.mock('@/components/RewardReveal', () => {
  const { View, Text } = require('react-native');
  return function MockRewardReveal({ reward }: { reward: { cardId: string; effectType?: string; points?: number; money?: number } }) {
    return (
      <View testID={`reward-reveal-${reward.cardId}`}>
        <Text testID={`reward-effect-${reward.cardId}`}>{reward.effectType || 'match'}</Text>
        {reward.points && <Text testID={`reward-points-${reward.cardId}`}>+{reward.points}</Text>}
        {reward.money && <Text testID={`reward-money-${reward.cardId}`}>${reward.money}</Text>}
      </View>
    );
  };
});

const mkCard = (
  id: string,
  shape: CardType['shape'],
  color: CardType['color'],
  number: CardType['number'],
  shading: CardType['shading'] = 'solid',
): CardType => ({ id, shape, color, number, shading, background: 'white', selected: false });

const boardCards = (): CardType[] => [
  mkCard('card-1', 'diamond', 'red', 1),
  mkCard('card-2', 'diamond', 'green', 1),
  mkCard('card-3', 'diamond', 'purple', 1),
  mkCard('card-4', 'oval', 'red', 2, 'striped'),
  mkCard('card-5', 'squiggle', 'green', 3, 'open'),
  mkCard('card-6', 'diamond', 'purple', 2, 'striped'),
];
const defaultPlayerStats: PlayerStats = { ...DEFAULT_PLAYER_STATS };

const renderBoard = (overrides: Partial<React.ComponentProps<typeof GameBoard>> = {}) => {
  const onMatch = jest.fn();
  const view = render(
    <GameBoard
      cards={boardCards()}
      onMatch={onMatch}
      onInvalidSelection={jest.fn()}
      playerStats={defaultPlayerStats}
      isPlayerTurn={true}
      activeAttributes={['shape', 'color', 'number']}
      {...overrides}
    />
  );
  return { ...view, onMatch };
};

const pickValidSet = (getByTestId: (id: string) => ReturnType<ReturnType<typeof render>['getByTestId']>) => {
  for (const id of ['card-card-1', 'card-card-2', 'card-card-3']) fireEvent.press(getByTestId(id));
  act(() => { jest.advanceTimersByTime(250); });
};

describe('Match Rewards Display', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('should call onMatch immediately when valid SET is selected', () => {
    const { getByTestId, onMatch } = renderBoard();
    pickValidSet(getByTestId);
    expect(onMatch).toHaveBeenCalledTimes(1);
    expect(onMatch).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ id: 'card-1' }),
        expect.objectContaining({ id: 'card-2' }),
        expect.objectContaining({ id: 'card-3' }),
      ]),
      expect.any(Array),
      expect.any(Object),
      expect.objectContaining({ hinted: false, pickOffsetsMs: expect.any(Array) }),
    );
  });

  it('should show RewardReveal components for matched cards', () => {
    const { getByTestId, queryByTestId } = renderBoard();
    for (const id of ['card-1', 'card-2', 'card-3']) expect(queryByTestId(`reward-reveal-${id}`)).toBeNull();
    pickValidSet(getByTestId);
    for (const id of ['card-1', 'card-2', 'card-3']) expect(getByTestId(`reward-reveal-${id}`)).toBeTruthy();
  });

  it('should clear rewards after 1.5 seconds', () => {
    const { getByTestId, queryByTestId } = renderBoard();
    pickValidSet(getByTestId);
    expect(getByTestId('reward-reveal-card-1')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(1200); });
    expect(queryByTestId('reward-reveal-card-1')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(300); });
    expect(queryByTestId('reward-reveal-card-1')).toBeNull();
  });

  it('should include rewards with points and money in onMatch callback', () => {
    const { getByTestId, onMatch } = renderBoard();
    pickValidSet(getByTestId);
    const [, rewards] = onMatch.mock.calls[0];
    expect(rewards.length).toBe(3);
    expect(rewards[0]).toMatchObject({ cardId: expect.any(String), points: expect.any(Number), money: expect.any(Number) });
  });
});

describe('GameBoard Hint Guard', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('blocks spamming Hint while hintCards are already highlighted on the board', () => {
    const cards = boardCards();
    const onUseHint = jest.fn();
    const makeEl = (triggerHint: number, hints: number) => (
      <GameBoard
        cards={cards}
        onMatch={jest.fn()}
        onInvalidSelection={jest.fn()}
        onUseHint={onUseHint}
        triggerHint={triggerHint}
        playerStats={{ ...defaultPlayerStats, hints }}
        isPlayerTurn={true}
        activeAttributes={['shape', 'color', 'number']}
      />
    );
    const { rerender } = render(makeEl(1, 3));
    expect(onUseHint).toHaveBeenCalledTimes(1);
    rerender(makeEl(2, 2));
    rerender(makeEl(3, 2));
    expect(onUseHint).toHaveBeenCalledTimes(1);
  });
});
