import React from 'react';
import { render, act } from '@testing-library/react-native';
import GameBoard from '@/components/GameBoard';
import { Card as CardType, PlayerStats, CardReward } from '@/types';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';

// Mock Card with deterministic burn timer to isolate GameBoard's onCardBurn wiring
jest.mock('@/components/Card', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  const FIRE_BURN_DURATION = 7500;

  return function MockCard({
    card,
    onBurnComplete,
    isPaused = false,
  }: {
    card: CardType;
    onClick: (card: CardType) => void;
    disabled?: boolean;
    onBurnComplete?: (card: CardType) => void;
    isPaused?: boolean;
  }) {
    const accumulatedTimeRef = React.useRef(0);
    const lastTickRef = React.useRef(null as number | null);
    const burnCompleteCalledRef = React.useRef(false);

    React.useEffect(() => {
      if (card.onFire && card.fireStartTime) {
        burnCompleteCalledRef.current = false;
        accumulatedTimeRef.current = 0;
        lastTickRef.current = Date.now();
      }
    }, [card.onFire, card.fireStartTime]);

    React.useEffect(() => {
      if (!card.onFire || !card.fireStartTime) {
        accumulatedTimeRef.current = 0;
        lastTickRef.current = null;
        return;
      }
      if (isPaused) {
        lastTickRef.current = null;
        return;
      }

      const updateProgress = () => {
        const now = Date.now();
        if (lastTickRef.current !== null) {
          accumulatedTimeRef.current += now - lastTickRef.current;
        }
        lastTickRef.current = now;
        if (accumulatedTimeRef.current >= FIRE_BURN_DURATION && onBurnComplete && !burnCompleteCalledRef.current) {
          burnCompleteCalledRef.current = true;
          onBurnComplete(card);
        }
      };

      updateProgress();
      const interval = setInterval(updateProgress, 100);
      return () => clearInterval(interval);
    }, [card.onFire, card.fireStartTime, isPaused, onBurnComplete, card]);

    return (
      <View testID={`card-${card.id}`}>
        <Text>{card.id}</Text>
        {card.onFire && <Text testID={`fire-${card.id}`}>ON FIRE</Text>}
      </View>
    );
  };
});

jest.mock('@/components/RewardReveal', () => {
  const { View, Text } = require('react-native');
  return function MockRewardReveal({ reward }: { reward: CardReward }) {
    return (
      <View testID={`reward-${reward.cardId}`}>
        <Text>{reward.effectType || 'reward'}</Text>
      </View>
    );
  };
});

const createTestCard = (id: string, onFire = false, fireStartTime?: number): CardType => ({
  id,
  shape: 'oval',
  color: 'red',
  number: 1,
  shading: 'solid',
  background: 'white',
  selected: false,
  onFire,
  fireStartTime,
});

const defaultPlayerStats: PlayerStats = { ...DEFAULT_PLAYER_STATS };

describe('GameBoard Burn Rewards', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('calls onCardBurn when a burning card completes its timer', () => {
    const onCardBurn = jest.fn();
    const fireStartTime = Date.now();
    const cards = [
      createTestCard('card-1', true, fireStartTime),
      createTestCard('card-2'),
      createTestCard('card-3'),
    ];

    render(
      <GameBoard
        cards={cards}
        onMatch={jest.fn()}
        onInvalidSelection={jest.fn()}
        playerStats={defaultPlayerStats}
        isPlayerTurn={true}
        onCardBurn={onCardBurn}
        isPaused={false}
      />
    );

    act(() => {
      jest.advanceTimersByTime(7600);
    });

    expect(onCardBurn).toHaveBeenCalledTimes(1);
    expect(onCardBurn).toHaveBeenCalledWith(expect.objectContaining({ id: 'card-1' }));
  });

  it('allows multiple burning cards to trigger onCardBurn concurrently', () => {
    const onCardBurn = jest.fn();
    const fireStartTime = Date.now();
    const cards = [
      createTestCard('card-1', true, fireStartTime),
      createTestCard('card-2', true, fireStartTime),
      createTestCard('card-3'),
    ];

    render(
      <GameBoard
        cards={cards}
        onMatch={jest.fn()}
        onInvalidSelection={jest.fn()}
        playerStats={defaultPlayerStats}
        isPlayerTurn={true}
        onCardBurn={onCardBurn}
        isPaused={false}
      />
    );

    act(() => {
      jest.advanceTimersByTime(7600);
    });

    expect(onCardBurn).toHaveBeenCalledTimes(2);
  });
});
