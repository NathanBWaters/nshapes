import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Card } from '@/types';
import { BIOMES } from '@/utils/biomes';

jest.mock('@/components/fighters', () => {
  const { Text: T } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => <T>{character}</T> };
});
jest.mock('@/components/enemies', () => {
  const { Text: T } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: string | { name: string } }) => <T>{typeof enemy === 'string' ? enemy : enemy.name}</T> };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 44, bottom: 34, left: 0, right: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;
const makeBoard = (count = 12): Card[] => Array.from({ length: count }, (_, i) => ({ id: `card-${i}`, shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false }));

describe('[GP-18] Softened Star Gates, Friendly Tailwind, Hidden Purse & Retreat Coins', () => {
  it('sets Optional Challenge biome star gates to 0 / 8 / 25 / 58 / 105', () => {
    expect(BIOMES.map(b => b.starGate)).toEqual([0, 8, 25, 58, 105]);
  });
});
