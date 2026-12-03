import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  DraggableBeltSlot,
  resolveReachableSlotIndex,
  resolveUnderstudyDragPreview,
  shouldActivateBeltDrag,
  useDeclarativeBeltDrag,
  type BeltSlotRect,
} from '@/adventure/components/armory/DeclarativeBeltReorder';
import { WeaponBeltBanners } from '@/adventure/components/armory/WeaponBeltStrip';
import LevelPreview from '@/adventure/components/LevelPreview';
import { UNDERSTUDY_ID } from '@/adventure/data/adventureWeapons';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';

let mockReducedMotion = false;

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Pattern: 'Pattern',
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    {},
    {
      get: (_target, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined),
    }
  );
  return {
    sfx: jest.fn(),
    music: band,
    band,
    setMusicEnabled: jest.fn(),
    setSfxOverride: jest.fn(),
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(RNText, { testID: `icon-${name}` }, name);
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNView, { testID: testID ?? `fighter-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: { name: string } }) =>
      ReactActual.createElement(RNView, { testID: testID ?? `enemy-${enemy.name}` }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon: { id: string } }) =>
      ReactActual.createElement(RNView, { testID: testID ?? `weapon-${weapon.id}` }),
  };
});

const THREE_SLOT_RECTS: BeltSlotRect[] = [
  { x: 0, width: 42 },   // center 21
  { x: 48, width: 42 },  // center 69 (midpoint 0↔1 = 45)
  { x: 96, width: 42 },  // center 117 (midpoint 1↔2 = 93)
];

const FIVE_SLOT_RECTS_WITH_LOCKED: BeltSlotRect[] = [
  ...THREE_SLOT_RECTS,
  { x: 144, width: 42 }, // locked slot 4
  { x: 192, width: 42 }, // locked slot 5
];

const BeltHarness: React.FC<{
  unlockedCount: number;
  enabled?: boolean;
  onReorder: (from: number, to: number) => void;
  onSlotPress: (index: number) => void;
}> = ({ unlockedCount, enabled = true, onReorder, onSlotPress }) => {
  const drag = useDeclarativeBeltDrag({ unlockedCount, enabled, onReorder });
  return (
    <View testID="belt-harness">
      {Array.from({ length: unlockedCount }, (_, i) => (
        <DraggableBeltSlot
          key={i}
          index={i}
          hasWeapon
          enabled={enabled}
          unlockedCount={unlockedCount}
          dragController={drag}
          dropRingTestID={`slot-drop-ring-${i}`}
        >
          <TouchableOpacity testID={`slot-btn-${i}`} onPress={() => onSlotPress(i)}>
            <Text>{`Slot ${i}`}</Text>
          </TouchableOpacity>
        </DraggableBeltSlot>
      ))}
    </View>
  );
};

describe('DeclarativeBeltReorder', () => {
  beforeEach(() => {
    mockReducedMotion = false;
  });

  describe('resolveReachableSlotIndex', () => {
    it('clamps to slot 0 at the left edge', () => {
      expect(resolveReachableSlotIndex(-120, THREE_SLOT_RECTS, 3, 1)).toBe(0);
      expect(resolveReachableSlotIndex(0, THREE_SLOT_RECTS, 3, 2)).toBe(0);
    });

    it('resolves across midpoints with tie hysteresis on fallbackIndex', () => {
      // Midpoint between slot 0 (center 21) and slot 1 (center 69) is 45
      expect(resolveReachableSlotIndex(44, THREE_SLOT_RECTS, 3, 0)).toBe(0);
      expect(resolveReachableSlotIndex(45, THREE_SLOT_RECTS, 3, 0)).toBe(0);
      expect(resolveReachableSlotIndex(45, THREE_SLOT_RECTS, 3, 1)).toBe(1);
      expect(resolveReachableSlotIndex(46, THREE_SLOT_RECTS, 3, 0)).toBe(1);

      // Midpoint between slot 1 (69) and slot 2 (117) is 93
      expect(resolveReachableSlotIndex(92, THREE_SLOT_RECTS, 3, 1)).toBe(1);
      expect(resolveReachableSlotIndex(94, THREE_SLOT_RECTS, 3, 1)).toBe(2);
    });

    it('clamps to last unlocked slot at the right edge', () => {
      expect(resolveReachableSlotIndex(500, THREE_SLOT_RECTS, 3, 0)).toBe(2);
    });

    it('excludes locked slots beyond unlockedCount even when their rects exist', () => {
      expect(resolveReachableSlotIndex(210, FIVE_SLOT_RECTS_WITH_LOCKED, 3, 0)).toBe(2);
      expect(resolveReachableSlotIndex(165, FIVE_SLOT_RECTS_WITH_LOCKED, 3, 1)).toBe(2);
    });

    it('handles single slot and empty / unmeasured rects safely', () => {
      expect(resolveReachableSlotIndex(200, THREE_SLOT_RECTS, 1, 0)).toBe(0);
      expect(resolveReachableSlotIndex(-50, THREE_SLOT_RECTS, 1, 0)).toBe(0);
      expect(resolveReachableSlotIndex(50, [], 3, 1)).toBe(1);
      expect(resolveReachableSlotIndex(50, THREE_SLOT_RECTS, 0, 0)).toBe(0);
    });
  });

  describe('shouldActivateBeltDrag', () => {
    it('rejects single/double taps, micro-jitter, and vertical scroll gestures', () => {
      expect(shouldActivateBeltDrag(0, 0, true, 3)).toBe(false);
      expect(shouldActivateBeltDrag(5, 1, true, 3)).toBe(false);
      expect(shouldActivateBeltDrag(8, 10, true, 3)).toBe(false);
      expect(shouldActivateBeltDrag(2, 32, true, 3)).toBe(false);
      expect(shouldActivateBeltDrag(12, 2, false, 3)).toBe(false);
      expect(shouldActivateBeltDrag(12, 2, true, 1)).toBe(false);
    });

    it('activates only on clear horizontal drag beyond 6px and 1.3x dy', () => {
      expect(shouldActivateBeltDrag(12, 3, true, 3)).toBe(true);
      expect(shouldActivateBeltDrag(-14, -4, true, 3)).toBe(true);
    });
  });

  describe('resolveUnderstudyDragPreview', () => {
    const names: Record<string, string> = {
      'flint-spark': 'Flint Spark',
      'blast-powder': 'Blast Powder',
      'rally-horn': 'Rally Horn',
      [UNDERSTUDY_ID]: 'Understudy',
    };
    const lookup = (id: string) => names[id];

    it('previews new copy partner when dragging Understudy rightward from slot 1', () => {
      const charms = [UNDERSTUDY_ID, 'flint-spark', 'blast-powder'];
      expect(
        resolveUnderstudyDragPreview(charms, { fromIndex: 0, targetIndex: 1 }, lookup)
      ).toBe('Preview: Slot 2 Understudy ← WILL COPY Flint Spark');
      expect(
        resolveUnderstudyDragPreview(charms, { fromIndex: 0, targetIndex: 2 }, lookup)
      ).toBe('Preview: Slot 3 Understudy ← WILL COPY Blast Powder');
    });

    it('previews Slot 1 warning when dragging Understudy into index 0', () => {
      const charms = ['flint-spark', UNDERSTUDY_ID, 'blast-powder'];
      expect(
        resolveUnderstudyDragPreview(charms, { fromIndex: 1, targetIndex: 0 }, lookup)
      ).toBe('Preview: Slot 1 Understudy has no partner to its left');
    });

    it('previews updated partner when dragging another weapon past Understudy', () => {
      const charms = ['flint-spark', UNDERSTUDY_ID, 'rally-horn'];
      expect(
        resolveUnderstudyDragPreview(charms, { fromIndex: 2, targetIndex: 1 }, lookup)
      ).toBe('Preview: Slot 3 Understudy ← WILL COPY Rally Horn');
    });

    it('returns null when Understudy is absent or target equals source', () => {
      expect(
        resolveUnderstudyDragPreview(['flint-spark', 'blast-powder'], { fromIndex: 0, targetIndex: 1 }, lookup)
      ).toBeNull();
      expect(
        resolveUnderstudyDragPreview([UNDERSTUDY_ID, 'flint-spark'], { fromIndex: 0, targetIndex: 0 }, lookup)
      ).toBeNull();
      expect(resolveUnderstudyDragPreview([UNDERSTUDY_ID, 'flint-spark'], null, lookup)).toBeNull();
    });
  });

  describe('DraggableBeltSlot & WeaponBeltBanners integration', () => {
    it('passes taps through cleanly to child slot buttons without firing reorder', () => {
      const onReorder = jest.fn();
      const onSlotPress = jest.fn();
      const view = render(
        <BeltHarness unlockedCount={3} onReorder={onReorder} onSlotPress={onSlotPress} />
      );

      fireEvent.press(view.getByTestId('slot-btn-0'));
      fireEvent.press(view.getByTestId('slot-btn-1'));

      expect(onSlotPress).toHaveBeenNthCalledWith(1, 0);
      expect(onSlotPress).toHaveBeenNthCalledWith(2, 1);
      expect(onReorder).not.toHaveBeenCalled();
    });

    it('highlights target drop ring while dragging and reorders on release (including reducedMotion)', () => {
      for (const reduced of [false, true]) {
        mockReducedMotion = reduced;
        const onReorder = jest.fn();
        const onSlotPress = jest.fn();
        const view = render(
          <BeltHarness unlockedCount={3} onReorder={onReorder} onSlotPress={onSlotPress} />
        );

        const animatedNodes = view.UNSAFE_getAllByType(require('react-native-reanimated').default.View);
        expect(animatedNodes.length).toBe(3);

        // Register layout measurements for slots 0..2
        THREE_SLOT_RECTS.forEach((rect, idx) => {
          fireEvent(animatedNodes[idx], 'layout', {
            nativeEvent: { layout: { ...rect, y: 0, height: 42 } },
          });
        });

        const mkTouchEvent = (
          startX: number,
          startY: number,
          curX: number,
          curY: number,
          ts: number
        ) => ({
          nativeEvent: { touches: [{ pageX: curX, pageY: curY }] },
          touchHistory: {
            mostRecentTimeStamp: ts,
            numberActiveTouches: 1,
            indexOfSingleActiveTouch: 0,
            touchBank: [
              {
                touchActive: true,
                startTimeStamp: 1,
                startPageX: startX,
                startPageY: startY,
                currentTimeStamp: ts,
                currentPageX: curX,
                currentPageY: curY,
                previousTimeStamp: ts - 1,
                previousPageX: startX,
                previousPageY: startY,
              },
            ],
          },
        });

        const slot0Props = animatedNodes[0].props;
        // Taps / small moves / vertical drags should NOT claim responder
        expect(slot0Props.onStartShouldSetResponder?.(mkTouchEvent(20, 20, 20, 20, 1))).toBe(false);
        expect(
          slot0Props.onStartShouldSetResponderCapture?.(mkTouchEvent(20, 20, 20, 20, 1))
        ).toBe(false);
        expect(
          slot0Props.onMoveShouldSetResponderCapture?.(mkTouchEvent(20, 20, 23, 20, 2))
        ).toBe(false);
        expect(
          slot0Props.onMoveShouldSetResponderCapture?.(mkTouchEvent(20, 20, 26, 36, 3))
        ).toBe(false);

        // Clear horizontal drag claims responder and highlights target slot 2
        expect(
          slot0Props.onMoveShouldSetResponderCapture?.(mkTouchEvent(20, 20, 38, 22, 4))
        ).toBe(true);

        act(() => {
          slot0Props.onResponderGrant?.(mkTouchEvent(20, 20, 20, 20, 5));
          slot0Props.onResponderMove?.(mkTouchEvent(20, 20, 116, 22, 6));
        });

        expect(view.getByTestId('slot-drop-ring-2')).toBeTruthy();

        act(() => {
          slot0Props.onResponderRelease?.(mkTouchEvent(20, 20, 116, 22, 7));
        });

        expect(onReorder).toHaveBeenCalledWith(0, 2);
        expect(view.queryByTestId('slot-drop-ring-2')).toBeNull();
      }
    });

    it('renders live Understudy preview banner inside WeaponBeltBanners during drag', () => {
      const view = render(
        <WeaponBeltBanners
          testIdPrefix="camp"
          lockedSlotTip={null}
          workshopUnlocked={false}
          understudyIdx={0}
          previewUnderstudyText="Preview: Slot 2 Understudy ← WILL COPY Flint Spark"
        />
      );

      expect(view.getByTestId('camp-understudy-preview')).toHaveTextContent(
        /Preview: Slot 2 Understudy ← WILL COPY Flint Spark/
      );
      expect(view.queryByTestId('camp-understudy-warning')).toBeNull();
    });

    it('renders LevelPreview NEW lesson folded gold tag and Loadout belt slots cleanly', () => {
      const save = createNewSave();
      save.armory = ['flint-spark', 'blast-powder', 'mending-charm', UNDERSTUDY_ID];
      save.charms = ['flint-spark', 'blast-powder', UNDERSTUDY_ID];
      const level = getLevel('1-3');
      if (!level) throw new Error('Missing level 1-3');

      const preview = render(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 390, height: 844 },
            insets: { top: 0, bottom: 0, left: 0, right: 0 },
          }}
        >
          <LevelPreview
            level={level}
            save={save}
            onClose={jest.fn()}
            onPlay={jest.fn()}
            onSelectFighter={jest.fn()}
            onSelectCharm={jest.fn()}
            onShowMechanic={jest.fn()}
            onApplyLoadout={jest.fn()}
          />
        </SafeAreaProvider>
      );

      expect(preview.getByTestId('preview-lesson')).toBeTruthy();
      expect(preview.getByTestId('preview-lesson-new-tag')).toHaveTextContent('NEW');

      fireEvent.press(preview.getByTestId('preview-tab-loadout'));
      expect(preview.getByTestId('preview-slot-0')).toBeTruthy();
      expect(preview.getByTestId('preview-slot-2')).toBeTruthy();
      expect(preview.getByTestId('preview-understudy-link')).toBeTruthy();
    });
  });
});
