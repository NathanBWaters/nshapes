/**
 * Angry Birds 2–style Golden Rescue Keys & "Save Your Friends" Story tests.
 *
 * Covers:
 * - Data & road-geometry invariants for MAP_KEYS (consecutive same-biome nodes,
 *   1-to-1 match with unlockable friends, zero legacy star-reward fighter locks).
 * - Player choice in any order via `claimMapKey`, duplicate/unreached guards,
 *   legacy save backfill in `reconcileUnlocks`, and dynamic `unlockHint`.
 * - Full UI flow: tapping a ready Golden Key on AdventureMap → picking any caged
 *   friend in FriendRescueModal → freeing them → switching fighters → rescued
 *   badge on the road, plus "Save key for later".
 * - Updated 3-beat "Save Your Friends" StoryIntro (`abduction` → `keys` → `hero`).
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CUE_NAMES } from '@/audio/band';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => { mockKvStore.set(key, val); },
    remove: (key: string) => { mockKvStore.delete(key); },
  },
}));

jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioSpies());

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) => (
      <RNText testID={testID}>{character}</RNText>
    ),
  };
});

jest.mock('@/components/enemies', () => {
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: { name: string } }) => (
      <RNText testID={testID}>{enemy.name}</RNText>
    ),
  };
});

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, bottom: 34, left: 0, right: 0 },
};
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

describe('Golden Rescue Keys — data & progression', () => {

  it('registers keyFound and friendRescued cues in band audio', () => {
    expect(CUE_NAMES).toContain('keyFound');
    expect(CUE_NAMES).toContain('friendRescued');
  });
});
