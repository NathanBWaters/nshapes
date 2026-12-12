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
import { fireEvent, render, act } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CUE_NAMES } from '@/audio/band';
import { FIGHTERS, STARTING_FIGHTERS } from '@/adventure/data/fighters';
import { LEVELS, MAIN_LEVELS, getLevel } from '@/adventure/data/levels';
import {
  MAP_KEYS,
  RESCUABLE_FIGHTERS,
  isMapKeyClaimed,
  isMapKeyReached,
  lockedFighters,
  readyMapKeys,
} from '@/adventure/data/mapKeys';
import { starRewards, unlockHint } from '@/adventure/data/rewards';
import { STORY } from '@/adventure/data/story';
import {
  claimMapKey,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  reconcileUnlocks,
} from '@/adventure/progress';
import { createRun } from '@/adventure/engine/run';
import AdventureMode from '@/adventure/AdventureMode';
import { computeMapLayout } from '@/adventure/components/AdventureMap';
import StoryIntro from '@/adventure/components/StoryIntro';
import { companionMapGreeting } from '@/adventure/coach';

const mockKvStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => { mockKvStore.set(key, val); },
    remove: (key: string) => { mockKvStore.delete(key); },
  },
}));

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  music: { play: jest.fn(), stop: jest.fn() },
  band: {
    play: jest.fn(),
    stop: jest.fn(),
    halt: jest.fn(),
    cue: jest.fn(),
    select: jest.fn(),
    deselect: jest.fn(),
    payout: jest.fn(),
    evolve: jest.fn(),
    devolve: jest.fn(),
    audition: jest.fn(),
    auditionEvolution: jest.fn(),
    storyBeat: jest.fn(),
    slowMoDefeat: jest.fn(),
    finale: jest.fn(),
    setMood: jest.fn(),
    gridMs: 60,
    inFight: false,
  },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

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

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) => ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, bottom: 34, left: 0, right: 0 },
};
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

describe('Golden Rescue Keys — data & progression', () => {
  it('places 5 keys one-to-one with rescueable friends on consecutive same-biome main road segments', () => {
    expect(MAP_KEYS).toHaveLength(RESCUABLE_FIGHTERS.length);
    const ids = new Set<string>();
    const defaults = new Set<string>();

    for (const k of MAP_KEYS) {
      expect(ids.has(k.id)).toBe(false);
      ids.add(k.id);

      const aIdx = MAIN_LEVELS.findIndex(l => l.id === k.afterLevel);
      const bIdx = MAIN_LEVELS.findIndex(l => l.id === k.beforeLevel);
      expect(aIdx).toBeGreaterThanOrEqual(0);
      expect(bIdx).toBe(aIdx + 1);
      // Same biome guarantees no biome header banner overlaps the key
      expect(MAIN_LEVELS[aIdx].biome).toBe(MAIN_LEVELS[bIdx].biome);

      expect(STARTING_FIGHTERS).not.toContain(k.defaultFighter);
      expect(FIGHTERS.some(f => f.name === k.defaultFighter)).toBe(true);
      expect(defaults.has(k.defaultFighter)).toBe(false);
      defaults.add(k.defaultFighter);
    }

    // No fixed character star rewards remain in campaign levels
    const fixedCharacterRewards = LEVELS.flatMap(l => starRewards(l).filter(r => Boolean(r.character)));
    expect(fixedCharacterRewards).toHaveLength(0);
  });

  it('registers keyFound and friendRescued cues in band audio', () => {
    expect(CUE_NAMES).toContain('keyFound');
    expect(CUE_NAMES).toContain('friendRescued');
  });

  it('lets the player free ANY caged friend in ANY order and enforces guards', () => {
    const fresh = createNewSave();
    expect(readyMapKeys(fresh)).toHaveLength(0);
    // Cannot claim an unreached key
    expect(claimMapKey(fresh, 'key-1', 'Axolotl')).toBe(fresh);

    // Clear 1-4 -> key-1 becomes ready! ([GP-14] pulled forward to 1-4 <-> 1-5)
    let save = createSaveBefore('1-5', { leaveKeysReady: true });
    expect(isMapKeyReached(save, MAP_KEYS[0])).toBe(true);
    expect(isMapKeyClaimed(save, MAP_KEYS[0])).toBe(false);
    expect(readyMapKeys(save).map(k => k.id)).toEqual(['key-1']);
    expect(lockedFighters(save)).toHaveLength(14);

    // Choose Axolotl FIRST (last of original 6!) on key-1
    save = claimMapKey(save, 'key-1', 'Axolotl');
    expect(save.unlockedFighters).toContain('Axolotl');
    expect(save.claimedMapKeys['key-1']).toBe('Axolotl');
    expect(readyMapKeys(save)).toHaveLength(0);

    // Double-claiming the same key is a no-op
    expect(claimMapKey(save, 'key-1', 'Corgi')).toBe(save);

    // Reach all remaining keys across Worlds 1–5 (`key-2` on 1-6 -> 3rd fighter right after 1-6!) and claim in arbitrary order
    save = {
      ...save,
      stars: {
        ...save.stars,
        '1-6': 1,
        '2-5': 1,
        '2-9': 1,
        '3-5': 1,
        '3-7': 1,
        '3-9': 1,
        '4-2': 1,
        '4-5': 1,
        '4-8': 1,
        '4-10': 1,
        '5-1': 1,
        '5-2': 1,
        '5-3': 1,
      },
    };
    // Cannot re-claim an already-unlocked friend on key-2
    expect(claimMapKey(save, 'key-2', 'Axolotl')).toBe(save);

    save = claimMapKey(save, 'key-2', 'March Hare');
    save = claimMapKey(save, 'key-3', 'Emperor Penguin');
    save = claimMapKey(save, 'key-4', 'Sleepy Sloth');
    save = claimMapKey(save, 'key-5', 'Panda');
    save = claimMapKey(save, 'key-6', 'Chill Capybara');
    save = claimMapKey(save, 'key-7', 'Corgi');
    save = claimMapKey(save, 'key-8', 'Crafty Platypus');
    save = claimMapKey(save, 'key-9', 'Sly Fox');
    save = claimMapKey(save, 'key-10', 'Bandit Raccoon');
    save = claimMapKey(save, 'key-11', 'Plump Pig');
    save = claimMapKey(save, 'key-12', 'Ember Tiger');
    save = claimMapKey(save, 'key-14', 'Monkey');
    save = claimMapKey(save, 'key-13', 'Cairn Turtle');

    expect(save.unlockedFighters).toHaveLength(FIGHTERS.length);
    expect(lockedFighters(save)).toHaveLength(0);
    expect(readyMapKeys(save)).toHaveLength(0);
  });

  it('migrates legacy saves cleanly in reconcileUnlocks without losing friends or duplicating keys', () => {
    const legacy = {
      ...createNewSave(),
      stars: { '1-1': 3, '1-4': 3, '1-5': 3, '1-6': 3, '2-5': 2 },
      unlockedFighters: ['Orange Tabby' as const, 'Sly Fox' as const, 'Corgi' as const],
      claimedMapKeys: {},
    };
    const reconciled = reconcileUnlocks(legacy);
    expect(reconciled.unlockedFighters).toEqual(['Orange Tabby', 'Sly Fox', 'Corgi']);
    expect(Object.keys(reconciled.claimedMapKeys)).toEqual(['key-1', 'key-2']);
    expect(Object.values(reconciled.claimedMapKeys)).toEqual(['Sly Fox', 'Corgi']);
    // key-3 (after 2-5) is immediately ready for the player's next choice!
    expect(readyMapKeys(reconciled).map(k => k.id)).toEqual(['key-3']);
  });

  it('places key-1 on 1-4 and key-2 on 1-6 (3rd fighter after 1-6), flips Adventure Map bottom-to-top, and anchors keys directly ON battle nodes', () => {
    expect(MAP_KEYS[0].afterLevel).toBe('1-4');
    expect(MAP_KEYS[1].afterLevel).toBe('1-6');

    // Clearing through 1-6 reaches 2 keys -> 3 total fighters (starter + 2 rescued)
    const after16 = createSaveBefore('1-7');
    expect(after16.unlockedFighters).toHaveLength(3);

    // Bottom-to-top map layout: 1-1 sits at the bottom (largest Y), spine climbs strictly upward,
    // and the 3 forked finale Overlord nodes sit above 5-4 with 5-5 at the apex peak!
    const lay = computeMapLayout(390, () => false);
    const spine = lay.nodes.filter(n => !n.level.forkOf);
    for (let i = 1; i < spine.length; i++) {
      expect(spine[i].y).toBeLessThan(spine[i - 1].y);
    }
    const byIdForPeak = new Map(lay.nodes.map(n => [n.level.id, n]));
    expect(byIdForPeak.get('5-5B')!.y).toBeLessThan(byIdForPeak.get('5-4')!.y);
    expect(byIdForPeak.get('5-5C')!.y).toBeLessThan(byIdForPeak.get('5-4')!.y);
    expect(byIdForPeak.get('5-5')!.y).toBeLessThan(byIdForPeak.get('5-5B')!.y);
    expect(byIdForPeak.get('5-5')!.y).toBeLessThan(byIdForPeak.get('5-5C')!.y);
    // Upright biome bands partition [0, height] with World 5 at top (y = 0) and World 1 at bottom
    expect(lay.banners[lay.banners.length - 1].y).toBe(0);
    const firstBand = lay.banners[0];
    expect(firstBand.y + firstBand.height).toBe(lay.height);
    for (const band of lay.banners) {
      expect(band.height).toBeGreaterThan(100);
    }
    // Every Golden Rescue Key sits anchored directly ON its battle node (not halfway along an empty road)
    const byId = new Map(lay.nodes.map(n => [n.level.id, n]));
    expect(lay.mapKeys).toHaveLength(MAP_KEYS.length);
    for (const kp of lay.mapKeys) {
      const battleNode = byId.get(kp.keyDef.afterLevel)!;
      expect(battleNode).toBeDefined();
      expect(Math.hypot(kp.x - battleNode.x, kp.y - battleNode.y)).toBeLessThanOrEqual(48);
    }
  });

  it('produces accurate Golden Key unlock hints and companion map greeting', () => {
    const fresh = createNewSave();
    expect(unlockHint({ kind: 'fighter', id: 'Corgi' }, fresh)).toContain('Golden Key');
    expect(unlockHint({ kind: 'fighter', id: 'Corgi' }, fresh)).toContain('1-4');

    const ready = createSaveBefore('1-5', { leaveKeysReady: true });
    expect(unlockHint({ kind: 'fighter', id: 'Corgi' }, ready)).toContain('waiting on the map');
    expect(companionMapGreeting(ready, getLevel('1-5'), 12)).toContain('Golden Key');

    const maxed = createMaxedSave();
    expect(maxed.unlockedFighters).toHaveLength(FIGHTERS.length);
    expect(Object.keys(maxed.claimedMapKeys)).toHaveLength(MAP_KEYS.length);
  });
});

describe('Golden Rescue Keys — UI flow & Save Your Friends story', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockKvStore.clear();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('tapping a ready Golden Key on the map lets the player pick Corgi, frees them, and switches fighter', () => {
    const save = createSaveBefore('1-5', { leaveKeysReady: true });
    const screen = render(wrap(<AdventureMode initialSave={save} coldOpen={false} onExit={() => {}} />));

    // Ready Golden Key is rendered on the road
    const keyBtn = screen.getByTestId('map-key-key-1');
    expect(keyBtn.props.accessibilityState?.disabled).toBe(false);

    // Tap it → FriendRescueModal opens showing top simplest caged friends (Sly Fox, Emperor Penguin, Corgi)
    fireEvent.press(keyBtn);
    expect(screen.getByTestId('friend-rescue-modal')).toBeTruthy();
    expect(screen.getByTestId('rescue-option-Sly Fox')).toBeTruthy();
    expect(screen.getByTestId('rescue-option-Emperor Penguin')).toBeTruthy();
    expect(screen.getByTestId('rescue-option-Corgi')).toBeTruthy();

    // Deferring once leaves the key unclaimed on the map
    fireEvent.press(screen.getByTestId('rescue-later-btn'));
    expect(screen.queryByTestId('friend-rescue-modal')).toBeNull();

    // Re-open, select Corgi, and free Corgi!
    fireEvent.press(screen.getByTestId('map-key-key-1'));
    fireEvent.press(screen.getByTestId('rescue-option-Corgi'));
    fireEvent.press(screen.getByTestId('rescue-confirm-btn'));

    // Celebration phase plays and settles into PLAY AS CORGI!
    expect(screen.getByTestId('rescue-celebration')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(900); });
    fireEvent.press(screen.getByTestId('rescue-use-fighter'));
    expect(screen.queryByTestId('friend-rescue-modal')).toBeNull();

    // Map key now displays Corgi's rescued badge!
    const freedKey = screen.getByTestId('map-key-key-1');
    expect(freedKey.props.accessibilityLabel).toContain('Corgi');
  });

  it('includes key-1 as a mandatory, unskippable step inside post-battle rewards after clearing 1-4 before guiding to the map', () => {
    const level14 = getLevel('1-4');
    const before14 = createSaveBefore('1-4');
    const wonRun = {
      ...createRun(level14, before14, { seed: 7 }),
      status: 'won' as const,
      endReason: 'defeated' as const,
      foeHp: 0,
      matches: 6,
    };

    // Path 1: Normal step-through on 1-4 ★★ -> Results -> See Rewards -> loot -> mandatory Golden Key -> Secret Path -> Map
    const screenNormal = render(
      wrap(
        <AdventureMode
          initialSave={before14}
          coldOpen={false}
          devResult={{ levelId: '1-4', run: wonRun, stars: 2 }}
          onExit={() => {}}
        />
      )
    );
    // Stays cleanly on Results without auto-yanking; bottom CTA is See Rewards (no Map/Next bypass!)
    act(() => { jest.advanceTimersByTime(4000); });
    expect(screenNormal.queryByTestId('unlock-modal')).toBeNull();
    expect(screenNormal.queryByTestId('friend-rescue-modal')).toBeNull();
    expect(screenNormal.queryByTestId('results-map')).toBeNull();
    expect(screenNormal.queryByTestId('results-next')).toBeNull();
    expect(screenNormal.getByTestId('results-unlocked-key-0')).toBeTruthy();

    fireEvent.press(screenNormal.getByTestId('results-claim-rewards'));
    // Step through non-key loot reveals until FriendRescueModal opens automatically
    let guard = 0;
    while (!screenNormal.queryByTestId('friend-rescue-modal') && guard++ < 10) {
      if (screenNormal.queryByTestId('unlock-reveal')) {
        fireEvent.press(screenNormal.getByTestId('unlock-reveal'));
        act(() => { jest.advanceTimersByTime(1100); });
      }
      if (screenNormal.queryByTestId('unlock-primary')) {
        fireEvent.press(screenNormal.getByTestId('unlock-primary'));
        act(() => { jest.advanceTimersByTime(600); });
      }
    }

    // Golden Rescue Key opens inside rewards and CANNOT be skipped ("Save key for later" is hidden!)
    expect(screenNormal.getByTestId('friend-rescue-modal')).toBeTruthy();
    expect(screenNormal.queryByTestId('rescue-later-btn')).toBeNull();

    // Free Sly Fox on key-1
    fireEvent.press(screenNormal.getByTestId('rescue-option-Sly Fox'));
    fireEvent.press(screenNormal.getByTestId('rescue-confirm-btn'));
    act(() => { jest.advanceTimersByTime(800); });
    fireEvent.press(screenNormal.getByTestId('rescue-use-fighter'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(screenNormal.queryByTestId('friend-rescue-modal')).toBeNull();

    // Trailing guiding reward (Secret Path 1-4D) comes LAST and leads straight onto the Adventure Map!
    expect(screenNormal.getByTestId('unlock-modal')).toBeTruthy();
    fireEvent.press(screenNormal.getByTestId('unlock-reveal'));
    act(() => { jest.advanceTimersByTime(1100); });
    expect(screenNormal.getByText('Show me on the map')).toBeTruthy();
    expect(screenNormal.queryByTestId('unlock-later')).toBeNull();
    fireEvent.press(screenNormal.getByTestId('unlock-primary'));
    act(() => { jest.advanceTimersByTime(600); });

    // Arrives straight on the Adventure Map with Sly Fox already rescued on key-1 (never back on Results!)
    expect(screenNormal.queryByTestId('results-title')).toBeNull();
    expect(screenNormal.getByTestId('map-key-key-1').props.accessibilityLabel).toContain('Sly Fox');
    screenNormal.unmount();

    // Path 2: Even tapping Claim All during loot reveals NEVER skips key-1!
    const screenClaimAll = render(
      wrap(
        <AdventureMode
          initialSave={before14}
          coldOpen={false}
          devResult={{ levelId: '1-4', run: wonRun, stars: 2 }}
          onExit={() => {}}
        />
      )
    );
    fireEvent.press(screenClaimAll.getByTestId('results-claim-rewards'));
    expect(screenClaimAll.getByTestId('unlock-claim-all')).toBeTruthy();
    fireEvent.press(screenClaimAll.getByTestId('unlock-claim-all'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(screenClaimAll.getByTestId('friend-rescue-modal')).toBeTruthy();
    expect(screenClaimAll.queryByTestId('rescue-later-btn')).toBeNull();
    fireEvent.press(screenClaimAll.getByTestId('rescue-option-Corgi'));
    fireEvent.press(screenClaimAll.getByTestId('rescue-confirm-btn'));
    act(() => { jest.advanceTimersByTime(800); });
    fireEvent.press(screenClaimAll.getByTestId('rescue-keep-fighter'));
    act(() => { jest.advanceTimersByTime(600); });
    expect(screenClaimAll.getByTestId('map-key-key-1').props.accessibilityLabel).toContain('Corgi');
    screenClaimAll.unmount();
  }, 30_000);

  it('StoryIntro plays all 3 "Save Your Friends" alien invasion beats and supports Skip', () => {
    const onDone = jest.fn();
    const screen = render(wrap(<StoryIntro fighter="Orange Tabby" onDone={onDone} />));

    expect(STORY.welcome).toHaveLength(3);
    expect(screen.getByText(STORY.welcome[0].title)).toBeTruthy();

    fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText(STORY.welcome[1].title)).toBeTruthy();

    fireEvent.press(screen.getByTestId('story-next'));
    expect(screen.getByText(`“${STORY.welcome[2].title}”`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('story-next'));
    expect(onDone).toHaveBeenCalledTimes(1);

    // Skip immediately exits from beat 1
    const onSkip = jest.fn();
    const skipped = render(wrap(<StoryIntro fighter="Orange Tabby" onDone={onSkip} />));
    fireEvent.press(skipped.getByTestId('story-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
