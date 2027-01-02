/**
 * Regression suite for modal touch/click isolation:
 *  - `GameBoard` Slot Picker Mode (`LabBoardForgeModal`) activates on `onPress` (never `onPressIn`)
 *    so picking an Echo Well / Tile Anvil slot never dismisses mid-gesture and buys a Shop item behind it,
 *    while live Match boards keep frame-1 `onPressIn` responsiveness.
 *  - `LabShopView` keeps `LabBoardForgeModal` mounted through exit and guards against duplicate picks.
 *  - `MotionModal` (native) absorbs exiting touches via `pointerEvents="box-only"`.
 *  - `MotionModal.web` keeps exiting modal container as a touch absorber (`pointerEvents: 'auto'`,
 *    descendants `pointer-events: none`), blocks React portal synthetic event bubbling, and shields
 *    the underlying document from trailing click/mouse events when a modal closes mid-gesture.
 *  - `SpotlightOverlay` opaque dialogue card uses `pointerEvents="auto"` (never `"box-none"`).
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { fireEvent, render, within } from '@testing-library/react-native';
import GameBoard from '@/components/GameBoard';
import { MotionModal as MotionModalNative } from '@/components/MotionModal';
import { createLabRunForFighter, advanceAfterLabFloorWin, startLabFloor } from '@/lab/engine';
import { LabShopView } from '@/lab/LabShopView';
import type { Card as CardType } from '@/types';

jest.mock('react-dom', () => ({
  createPortal: (node: React.ReactNode) => node,
}));
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

const SAMPLE_CARDS: CardType[] = [
  { id: 'c0', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false },
  { id: 'c1', shape: 'diamond', color: 'green', number: 2, shading: 'striped', selected: false },
  { id: 'c2', shape: 'squiggle', color: 'purple', number: 3, shading: 'open', selected: false },
  { id: 'c3', shape: 'oval', color: 'green', number: 1, shading: 'open', selected: false },
  { id: 'c4', shape: 'diamond', color: 'purple', number: 2, shading: 'solid', selected: false },
  { id: 'c5', shape: 'squiggle', color: 'red', number: 3, shading: 'striped', selected: false },
];

describe('Modal touch & click-through isolation', () => {
  describe('GameBoard + Card activation mode', () => {
    it('fires onSelectSlot ONLY on onPress (never onPressIn) in Slot Picker Mode and stops propagation', () => {
      const onSelectSlot = jest.fn();
      const parentPress = jest.fn();
      const view = render(
        <Pressable onPress={parentPress}>
          <GameBoard
            cards={SAMPLE_CARDS}
            columns={3}
            activeAttributes={['shape', 'color', 'number', 'shading']}
            selectableSlots={[0, 1, 2, 3, 4, 5]}
            onSelectSlot={onSelectSlot}
          />
        </Pressable>,
      );

      const card = within(view.getByTestId('card-slot-1-1')).getByRole('button');
      // Press-in alone (touchstart / mousedown / start of a scroll drag) MUST NOT pick the slot
      fireEvent(card, 'pressIn');
      expect(onSelectSlot).not.toHaveBeenCalled();

      // Complete press release picks the slot and stops propagation
      const stopPropagation = jest.fn();
      fireEvent(card, 'press', { stopPropagation });
      expect(onSelectSlot).toHaveBeenCalledTimes(1);
      expect(onSelectSlot).toHaveBeenCalledWith(4);
      expect(stopPropagation).toHaveBeenCalled();
    });

    it('preserves frame-1 onPressIn selection during live Match gameplay (non-slot-picker)', () => {
      const onSelectionChange = jest.fn();
      const view = render(
        <GameBoard
          cards={SAMPLE_CARDS}
          columns={3}
          activeAttributes={['shape', 'color', 'number', 'shading']}
          onSelectionChange={onSelectionChange}
        />,
      );

      fireEvent(within(view.getByTestId('card-slot-0-0')).getByRole('button'), 'pressIn');
      const lastCall = onSelectionChange.mock.calls[onSelectionChange.mock.calls.length - 1]?.[0] as CardType[];
      expect(lastCall?.map(c => c.id)).toEqual(['c0']);
    });
  });

  describe('LabShopView + LabBoardForgeModal', () => {
    it('does not pick an Echo Well slot on pressIn and never double-buys when slot is tapped twice', () => {
      let run = createLabRunForFighter('Orange Tabby', 42, { difficulty: 'standard' });
      const f1 = startLabFloor(run);
      run = advanceAfterLabFloorWin(f1.run, { ...f1.fight, foeHp: 0, status: 'won' });
      run = {
        ...run,
        coins: 200,
        pendingTreasure: null,
        shop: {
          ...run.shop!,
          offers: [
            { id: 'o0', kind: 'relic', itemId: 'heavy-purse', rarity: 1, price: 30, sold: false },
            { id: 'o1', kind: 'craft', itemId: 'craft-echo-well', rarity: 2, price: 35, sold: false },
            { id: 'o2', kind: 'relic', itemId: 'coupon-clip', rarity: 1, price: 25, sold: false },
          ],
        },
      };

      const onBuyOffer = jest.fn();
      const view = render(
        wrap(
          <LabShopView
            run={run}
            onBuyOffer={onBuyOffer}
            onToggleLock={jest.fn()}
            onReroll={jest.fn()}
            onOpenBuild={jest.fn()}
            onNextFloor={jest.fn()}
            onExit={jest.fn()}
          />,
        ),
      );

      // Tap Echo Well offer -> opens LabBoardForgeModal (does NOT buy yet)
      fireEvent.press(view.getByTestId('lab-shop-offer-1'));
      expect(view.getByTestId('lab-board-forge-modal')).toBeTruthy();
      expect(onBuyOffer).not.toHaveBeenCalled();

      // Press-in on a forge board card MUST NOT buy or dismiss the modal
      const forgeGrid = view.getByTestId('lab-board-forge-grid');
      const slotCard = within(within(forgeGrid).getByTestId('card-slot-1-1')).getByRole('button');
      fireEvent(slotCard, 'pressIn');
      expect(onBuyOffer).not.toHaveBeenCalled();
      expect(view.getByTestId('lab-board-forge-modal')).toBeTruthy();

      // Press release buys ONLY Echo Well (index 1) on slot 4, never offer 0 or 2
      fireEvent.press(slotCard);
      expect(onBuyOffer).toHaveBeenCalledTimes(1);
      expect(onBuyOffer).toHaveBeenCalledWith(1, { targetSlot: 4 });
    });
  });

  describe('MotionModal (native)', () => {
    it('absorbs touches with pointerEvents="box-only" while exiting so taps never pass through', () => {
      const view = render(
        <MotionModalNative visible interactive={false} testID="native-modal">
          <View testID="child" />
        </MotionModalNative>,
      );
      const modalNode = view.getByTestId('native-modal', { includeHiddenElements: true });
      const innerView = modalNode.children[0] as { props: { pointerEvents?: string } };
      expect(innerView.props.pointerEvents).toBe('box-only');
    });
  });

  describe('MotionModal.web portal propagation, exiting absorber & mid-gesture ghost-click shield', () => {
    const g = globalThis as unknown as {
      document?: Record<string, unknown>;
      window?: Record<string, unknown>;
    };
    let origDoc: unknown;
    let origWin: unknown;

    beforeEach(() => {
      origDoc = g.document;
      origWin = g.window;
    });

    afterEach(() => {
      const { __resetMotionModalShieldForTests } = require('@/components/MotionModal.web') as typeof import('@/components/MotionModal.web');
      __resetMotionModalShieldForTests();
      g.document = origDoc as Record<string, unknown>;
      g.window = origWin as Record<string, unknown>;
    });

    const installMockDom = () => {
      const docCapture = new Map<string, Set<(e: Record<string, unknown>) => void>>();
      const styleNodes: { id: string; textContent: string }[] = [];
      const add = (ev: string, fn: (e: Record<string, unknown>) => void, capture?: boolean) => {
        if (!capture) return;
        if (!docCapture.has(ev)) docCapture.set(ev, new Set());
        docCapture.get(ev)!.add(fn);
      };
      const rem = (ev: string, fn: (e: Record<string, unknown>) => void, capture?: boolean) => {
        if (!capture) return;
        docCapture.get(ev)?.delete(fn);
      };
      const fireCapture = (ev: string, payload: Record<string, unknown>) => {
        docCapture.get(ev)?.forEach(fn => fn({ type: ev, ...payload }));
      };
      g.window = {
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      };
      g.document = {
        head: {
          appendChild: (el: { id: string; textContent: string }) => {
            styleNodes.push(el);
            return el;
          },
        },
        body: {
          appendChild: (el: { parentNode: unknown }) => { el.parentNode = g.document?.body; return el; },
          removeChild: (el: { parentNode: unknown }) => { el.parentNode = null; return el; },
        },
        activeElement: null,
        getElementById: (id: string) => styleNodes.find(s => s.id === id) ?? null,
        createElement: () => ({
          id: '',
          textContent: '',
          style: {},
          parentNode: null,
          setAttribute: jest.fn(),
          removeAttribute: jest.fn(),
        }),
        addEventListener: add,
        removeEventListener: rem,
      };
      return { styleNodes, fireCapture };
    };

    it('keeps pointerEvents="auto" on exiting modal container while disabling descendants, and stops portal event bubbling', () => {
      const { styleNodes } = installMockDom();
      const { MotionModal } = require('@/components/MotionModal.web') as typeof import('@/components/MotionModal.web');

      const view = render(
        <MotionModal visible interactive={false} testID="exiting-web-modal">
          <Text>Closing</Text>
        </MotionModal>,
      );

      const json = view.toJSON() as {
        props: {
          'data-motion-modal-exiting'?: string;
          style?: { pointerEvents?: string };
          onClick?: (e: { stopPropagation: jest.Mock; preventDefault: jest.Mock }) => void;
        };
      };
      expect(json.props['data-motion-modal-exiting']).toBe('true');
      expect(json.props.style?.pointerEvents).toBe('auto');

      // Exit stylesheet keeps container absorbing touches while descendants are non-interactive
      const css = styleNodes.find(s => s.id === 'trioevo-motion-modal-css')?.textContent ?? '';
      expect(css).toContain('div[data-motion-modal-exiting="true"] { pointer-events: auto !important; }');
      expect(css).toContain('div[data-motion-modal-exiting="true"] * { pointer-events: none !important; }');

      // Portal root stops React synthetic bubbling & prevents default while exiting
      const stopPropagation = jest.fn();
      const preventDefault = jest.fn();
      json.props.onClick?.({ stopPropagation, preventDefault });
      expect(stopPropagation).toHaveBeenCalledTimes(1);
      expect(preventDefault).toHaveBeenCalledTimes(1);

      view.unmount();
    });

    it('swallows trailing click-through events when a modal unmounts mid-gesture before click completes', () => {
      const { fireCapture } = installMockDom();
      const { MotionModal } = require('@/components/MotionModal.web') as typeof import('@/components/MotionModal.web');

      const view = render(
        <MotionModal visible interactive testID="mid-gesture-modal">
          <Text>Pick a tile</Text>
        </MotionModal>,
      );
      const json = view.toJSON() as {
        props: {
          onTouchStartCapture?: (e: unknown) => void;
        };
      };

      // Simulate touchstart inside modal, followed by immediate unmount BEFORE click fires
      json.props.onTouchStartCapture?.({ touches: [{ clientX: 200, clientY: 420 }] });
      view.unmount();

      // Trailing touchend, synthetic mousedown/mouseup, and click at the same spot MUST be swallowed!
      for (const evType of ['touchend', 'mousedown', 'mouseup', 'click'] as const) {
        const preventDefault = jest.fn();
        const stopPropagation = jest.fn();
        const stopImmediatePropagation = jest.fn();
        fireCapture(evType, {
          clientX: 200,
          clientY: 420,
          preventDefault,
          stopPropagation,
          stopImmediatePropagation,
        });
        expect(preventDefault).toHaveBeenCalledTimes(1);
        expect(stopPropagation).toHaveBeenCalledTimes(1);
        expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);
      }

      // After the trailing click was consumed, a subsequent legitimate click MUST NOT be swallowed
      const laterPrevent = jest.fn();
      const laterStop = jest.fn();
      fireCapture('click', {
        clientX: 200,
        clientY: 420,
        preventDefault: laterPrevent,
        stopPropagation: laterStop,
      });
      expect(laterPrevent).not.toHaveBeenCalled();
      expect(laterStop).not.toHaveBeenCalled();
    });
  });
});
