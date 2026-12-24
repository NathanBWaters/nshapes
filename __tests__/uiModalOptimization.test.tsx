/**
 * Performance & render-budget regression tests for StyleStoreModal,
 * SpireFighterPicker / SpireSetup, and LeaderboardModal.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent,render } from '@testing-library/react-native';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { CHARACTERS,HATS } from '@/rig';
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

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconSimpleText());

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

describe('Modal, Roster & Hydration Performance Optimizations', () => {
  beforeEach(() => {
    fighterAvatarCalls.length = 0;
    skeletalRigCalls.length = 0;
    jest.clearAllMocks();
    WardrobeStorage.resetAll();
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
});
