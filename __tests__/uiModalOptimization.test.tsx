/**
 * Performance & render-budget regression tests for StyleStoreModal,
 * SpireFighterPicker / SpireSetup, and LeaderboardModal.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { CharacterName } from '@/types';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { SpireFighterPicker } from '@/spire/components/SpireFighterPicker';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import { FIGHTERS } from '@/adventure/data/fighters';
import { CHARACTERS, HATS } from '@/rig';
import { WardrobeStorage } from '@/rig/wardrobeStore';

const fighterAvatarCalls: {
  character: string;
  lightweight?: boolean;
  animate?: boolean;
}[] = [];

const skeletalRigCalls: {
  characterId: string;
  lightweight?: boolean;
  animate?: boolean;
  closeup?: string;
}[] = [];

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
}));

jest.mock('@/utils/haptics', () => ({
  triggerHaptic: jest.fn(),
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(RNText, null, name),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ReactActual.memo(function MockFighterAvatar(props: {
      character: string | { name: string };
      lightweight?: boolean;
      animate?: boolean;
    }) {
      const name = typeof props.character === 'string' ? props.character : props.character.name;
      fighterAvatarCalls.push({
        character: name,
        lightweight: props.lightweight,
        animate: props.animate,
      });
      return ReactActual.createElement(RNText, null, name);
    }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { name: string } }) =>
      ReactActual.createElement(RNText, null, weapon.name),
  };
});

jest.mock('@/rig', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  const actual = jest.requireActual('@/rig');
  return {
    ...actual,
    SkeletalRigRenderer: ReactActual.memo(function MockSkeletalRigRenderer(props: {
      character: { id: string };
      lightweight?: boolean;
      animate?: boolean;
      closeup?: string;
      testID?: string;
    }) {
      skeletalRigCalls.push({
        characterId: props.character.id,
        lightweight: props.lightweight,
        animate: props.animate,
        closeup: props.closeup,
      });
      return ReactActual.createElement(RNView, { testID: props.testID });
    }),
  };
});

jest.mock('@/components/wardrobe/Style3DAxolotlPreview', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  const actual = jest.requireActual('@/components/wardrobe/Style3DAxolotlPreview.native');
  return {
    ...actual,
    Style3DAxolotlPreview: ({ testID }: { testID?: string }) =>
      ReactActual.createElement(RNView, { testID: testID ?? 'style-store-3d-axolotl' }),
  };
});

const mockFetchSocialLeaderboard = jest.fn();
const mockEnsureSocialProfile = jest.fn(async () => ({
  playerId: 'self-1',
  displayName: 'Swift Tabby',
  hasCustomName: true,
  fighter: 'Orange Tabby',
  friendCode: 'CAT123',
  createdAt: 1,
  updatedAt: 1,
  token: 'tok',
}));
const mockFetchSocialFriends = jest.fn(async () => ({ ok: true, friends: [] }));

jest.mock('@/social/client', () => ({
  ensureSocialProfile: () => mockEnsureSocialProfile(),
  fetchSocialFriends: () => mockFetchSocialFriends(),
  fetchSocialLeaderboard: (...args: unknown[]) => mockFetchSocialLeaderboard(...args),
  fetchSocialReplay: jest.fn(async () => ({ ok: false, error: 'none' })),
  pairSocialFriend: jest.fn(async () => ({ ok: false, error: 'none' })),
  removeSocialFriend: jest.fn(async () => ({ ok: true })),
  subscribeSocialInvalidation: jest.fn(() => () => {}),
  updateSocialUsername: jest.fn(async () => ({ ok: false, error: 'none' })),
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function makeLeaderboardEntries(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    rank: idx + 1,
    replayId: `REP${String(idx + 1).padStart(4, '0')}`,
    scope: 'adventure:1-1',
    mode: 'adventure' as const,
    playerId: `player-${idx + 1}`,
    displayName: `Climber${idx + 1}`,
    fighter: FIGHTERS[idx % FIGHTERS.length].name,
    friendCode: `ABC${String(100 + idx)}`,
    appearance: null,
    seed: 1000 + idx,
    hasRecording: true,
    stats: {
      dpm: 900 - idx * 10,
      clearMs: 25000 + idx * 500,
      biggestHit: 120 - idx,
      totalDamage: 300,
      matches: 12,
      mistakes: 0,
      stars: 3,
      victory: true,
    },
    build: {
      fighter: FIGHTERS[idx % FIGHTERS.length].name,
      weapons: [{ id: 'blast-powder', level: 2 }],
      skillNodes: [],
    },
    paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }],
    createdAt: 1730000000000 + idx,
  }));
}

describe('Modal, Roster & Hydration Performance Optimizations', () => {
  beforeEach(() => {
    fighterAvatarCalls.length = 0;
    skeletalRigCalls.length = 0;
    jest.clearAllMocks();
    WardrobeStorage.resetAll();
  });

  it('SpireFighterPicker uses lightweight animate={false}, windows off-screen avatars, and only re-renders 2 tiles on fighter tap', () => {
    const dimSpy = jest.spyOn(Dimensions, 'get').mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 1,
    });
    try {
      const Harness: React.FC = () => {
        const [selected, setSelected] = React.useState<CharacterName>('Orange Tabby');
        return (
          <SpireFighterPicker
            selectedFighter={selected}
            onSelectFighter={setSelected}
            testIdPrefix="spire-fighter"
            kitTestID="spire-starter-kit"
          />
        );
      };

      const view = render(<Harness />);

      // All 15 tile buttons stay mounted for accessibility / E2E scrollIntoViewIfNeeded
      for (const f of FIGHTERS) {
        expect(view.getByTestId(`spire-fighter-${f.name}`)).toBeTruthy();
      }

      // Only the visible + overscan columns mount FighterAvatar initially (<= 10 instead of 15)
      expect(fighterAvatarCalls.length).toBeGreaterThanOrEqual(6);
      expect(fighterAvatarCalls.length).toBeLessThanOrEqual(10);
      for (const call of fighterAvatarCalls) {
        expect(call.lightweight).toBe(true);
        expect(call.animate).toBe(false);
      }

      // Selecting Corgi (in visible window) must ONLY re-render the 2 changed tiles (Orange Tabby + Corgi)
      fighterAvatarCalls.length = 0;
      fireEvent.press(view.getByTestId('spire-fighter-Corgi'));
      expect(fighterAvatarCalls.map(c => c.character).sort()).toEqual(['Corgi', 'Orange Tabby']);
      for (const call of fighterAvatarCalls) {
        expect(call.lightweight).toBe(true);
        expect(call.animate).toBe(false);
      }

      view.unmount();
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('StyleStoreModal windows off-screen character strip portraits on mobile and avoids cascading rig re-renders on item equip', () => {
    const dimSpy = jest.spyOn(Dimensions, 'get').mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 1,
    });
    try {
      const view = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <WardrobeProvider>
            <StyleStoreModal visible onClose={jest.fn()} initialCharacter="orange_tabby" />
          </WardrobeProvider>
        </SafeAreaProvider>
      );

      // All 15 character buttons remain mounted for instant tap & tests
      for (const char of CHARACTERS) {
        expect(view.getByTestId(`style-store-char-${char.id}`)).toBeTruthy();
      }

      // Character strip mounts only visible+overscan portraits (all lightweight animate={false}) + 1 animated hero
      const stripPortraits = skeletalRigCalls.filter(c => c.closeup === 'face');
      expect(stripPortraits.length).toBeGreaterThanOrEqual(4);
      expect(stripPortraits.length).toBeLessThan(CHARACTERS.length);
      for (const call of stripPortraits) {
        expect(call.lightweight).toBe(true);
        expect(call.animate).toBe(false);
      }

      // Equipping a hat on Orange Tabby only re-renders Orange Tabby's strip pill + hero (NOT unrelated pills)
      skeletalRigCalls.length = 0;
      fireEvent.press(view.getByTestId(`style-store-item-${HATS[0].id}`));
      const updatedStripIds = skeletalRigCalls
        .filter(c => c.closeup === 'face')
        .map(c => c.characterId);
      expect(updatedStripIds).toEqual(['orange_tabby']);

      view.unmount();
    } finally {
      dimSpy.mockRestore();
    }
  });

  it('LeaderboardModal uses lightweight animate={false} avatars, slices 30 rows to 4 initially, and ignores late responses after close', async () => {
    const thirtyEntries = makeLeaderboardEntries(30);
    mockFetchSocialLeaderboard.mockResolvedValueOnce({
      ok: true,
      data: {
        scope: 'adventure:1-1',
        metric: 'dpm',
        view: 'global',
        entries: thirtyEntries,
        selfEntry: null,
        totalCount: 30,
        friendCount: 0,
      },
    });

    const view = render(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <LeaderboardModal
          visible
          initialScope="adventure:1-1"
          initialView="global"
          onClose={jest.fn()}
        />
      </SafeAreaProvider>
    );

    await waitFor(() => {
      expect(view.getByTestId('leaderboard-row-1')).toBeTruthy();
      expect(view.getByTestId('leaderboard-row-4')).toBeTruthy();
    });

    // Rows 5..30 are deferred until scroll / Show more
    expect(view.queryByTestId('leaderboard-row-5')).toBeNull();
    expect(view.getByTestId('leaderboard-load-more')).toBeTruthy();

    // Every mounted FighterAvatar uses lightweight animate={false}
    expect(fighterAvatarCalls.length).toBeGreaterThan(0);
    for (const call of fighterAvatarCalls) {
      expect(call.lightweight).toBe(true);
      expect(call.animate).toBe(false);
    }

    // Pressing Show more reveals the next batch cleanly
    fireEvent.press(view.getByTestId('leaderboard-load-more'));
    expect(view.getByTestId('leaderboard-row-10')).toBeTruthy();
    expect(view.queryByTestId('leaderboard-row-11')).toBeNull();
    view.unmount();

    // Late fetch resolving AFTER visible turns false must not mount rows or throw
    let resolveLate!: (val: unknown) => void;
    mockFetchSocialLeaderboard.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveLate = resolve;
        })
    );

    const view2 = render(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <LeaderboardModal
          visible
          initialScope="adventure:1-1"
          initialView="global"
          onClose={jest.fn()}
        />
      </SafeAreaProvider>
    );
    view2.rerender(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <LeaderboardModal
          visible={false}
          initialScope="adventure:1-1"
          initialView="global"
          onClose={jest.fn()}
        />
      </SafeAreaProvider>
    );
    await act(async () => {
      resolveLate({
        ok: true,
        data: {
          scope: 'adventure:1-1',
          metric: 'dpm',
          view: 'global',
          entries: thirtyEntries,
          selfEntry: null,
          totalCount: 30,
          friendCount: 0,
        },
      });
    });
    expect(view2.queryByTestId('leaderboard-row-1')).toBeNull();
    view2.unmount();
  });
});
