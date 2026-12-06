/**
 * End-to-end unit & UI tests for the Visual FX Grading System (`weapon_fx` + `board_fx`):
 * - Complete 103-item Visual FX catalog (60 Armory Weapon FX + 43 Board/Event/Passive FX)
 * - Unified lookup/snapshot resolution without breaking the 296-item catalog
 * - Looping FxFeedbackDeckScreen (tabs, categories, search, loop controls, VFX tags,
 *   independent DB-backed grading, Save & Next, List mode, and Change Ledger rounds)
 * - Entry points from SettingsSheet ("Visual FX Feedback") and FeedbackDeckScreen switcher
 */
import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { SettingsSheet } from '@/components/SettingsSheet';
import {
  getCurrentCopySnapshot,
  getFeedbackCatalog,
  getFeedbackCatalogByType,
  getFxFeedbackCatalog,
  getFxFeedbackCatalogByType,
  lookupFeedbackItem,
} from '@/feedback/catalog';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { FxFeedbackDeckScreen } from '@/feedback/components/FxFeedbackDeckScreen';
import { FeedbackProvider } from '@/feedback/FeedbackContext';
import {
  __resetFeedbackStoreForTests,
  flushPendingFeedback,
  getFeedbackSnapshot,
  saveItemFeedback,
  syncMyFeedbackFromServer,
} from '@/feedback/store';
import { fxClock } from '@/adventure/fx';
import type { ItemFeedbackEntry } from '@/feedback/protocol';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Mask: 'Mask',
  Text: 'SvgText',
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(Text, null, name),
  };
});

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { inFight: false, audition: jest.fn(), auditionEvolution: jest.fn(), setMood: jest.fn() },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <FeedbackProvider>{node}</FeedbackProvider>
  </SafeAreaProvider>
);

beforeEach(() => {
  __resetFeedbackStoreForTests();
  fxClock.slow = 1;
  (global as unknown as { fetch?: unknown }).fetch = jest.fn(() =>
    Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) }),
  );
});

afterEach(() => {
  fxClock.slow = 1;
});

describe('Visual FX Feedback Catalog', () => {
  it('covers all 60 Armory weapons plus 43 Board/Event/Passive FX with non-empty VFX snapshots', () => {
    const weaponFx = getFxFeedbackCatalogByType('weapon_fx');
    const boardFx = getFxFeedbackCatalogByType('board_fx');
    const allFx = getFxFeedbackCatalog();

    expect(weaponFx).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(boardFx.length).toBeGreaterThanOrEqual(40);
    expect(allFx).toHaveLength(weaponFx.length + boardFx.length);

    // Existing item catalog stays cleanly separated at 296 items while lookup resolves all 6 types
    expect(getFeedbackCatalog()).toHaveLength(296);
    expect(getFeedbackCatalogByType('weapon_fx')).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(getFeedbackCatalogByType('board_fx')).toHaveLength(boardFx.length);

    const seenKeys = new Set<string>();
    for (const item of allFx) {
      expect(seenKeys.has(item.key)).toBe(false);
      seenKeys.add(item.key);
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.copySnapshot).toContain('Break:');
      expect(item.copySnapshot).toContain('Sig:');
      expect(item.copySnapshot).toContain('Tether:');
      expect(item.copySnapshot).toContain('Particles:');
      expect(lookupFeedbackItem(item.targetType, item.targetId)?.key).toBe(item.key);
      expect(getCurrentCopySnapshot(item.targetType, item.targetId)).toBe(item.copySnapshot);
    }
  });
});

describe('FxFeedbackDeckScreen (Looping Visual FX Grader)', () => {
  it('plays looping Weapon FX & Board FX previews, exposes VFX tags, grades independently, and resets fxClock on unmount', () => {
    const firstWeaponId = ALL_ARMORY_WEAPON_IDS[0];
    const secondWeaponId = ALL_ARMORY_WEAPON_IDS[1];

    const view = render(wrap(<FxFeedbackDeckScreen />));

    expect(view.getByTestId('fx-feedback-deck-screen')).toBeTruthy();
    expect(view.getByTestId('fx-preview-stage')).toBeTruthy();
    expect(view.getByTestId('fx-preview-recipe')).toBeTruthy();
    expect(view.getByTestId('fx-feedback-deck-counter')).toHaveTextContent(
      new RegExp(`1 of ${ALL_ARMORY_WEAPON_IDS.length}`),
    );

    // Loop & slow-mo inspection controls work cleanly
    fireEvent.press(view.getByTestId('fx-preview-speed-4'));
    expect(fxClock.slow).toBe(4);
    fireEvent.press(view.getByTestId('fx-preview-loop-toggle'));
    expect(view.getByTestId('fx-preview-loop-status')).toHaveTextContent('PAUSED');
    fireEvent.press(view.getByTestId('fx-preview-loop-toggle'));
    fireEvent.press(view.getByTestId('fx-preview-dopamine-toggle'));
    fireEvent.press(view.getByTestId('fx-preview-chain-toggle'));
    fireEvent.press(view.getByTestId('fx-preview-replay'));

    // Composer shows VFX-specific tags (not item balance tags)
    const composer = view.getByTestId(`feedback-composer-weapon_fx-${firstWeaponId}`);
    expect(within(composer).getByTestId('feedback-tag-fx_weak_card_break')).toBeTruthy();
    expect(within(composer).getByTestId('feedback-tag-fx_hype_juice')).toBeTruthy();
    expect(within(composer).queryByTestId('feedback-tag-too_weak')).toBeNull();

    // Grade first weapon's visualization and advance via Save & Next
    fireEvent.press(within(composer).getByTestId('feedback-verdict-needs_work'));
    fireEvent.press(within(composer).getByTestId('feedback-tag-fx_too_subtle'));
    fireEvent.press(within(composer).getByTestId('feedback-tag-fx_weak_card_break'));
    fireEvent.changeText(
      within(composer).getByTestId('feedback-note-input'),
      'Boost initial flash frame and make shards fly further.',
    );
    fireEvent.press(within(composer).getByTestId('feedback-save-next-btn'));

    // Saved cleanly to database sync queue with full VFX recipe snapshot
    const saved = getFeedbackSnapshot().entriesByKey[`weapon_fx:${firstWeaponId}`];
    expect(saved).toBeTruthy();
    expect(saved.verdict).toBe('needs_work');
    expect(saved.tags).toEqual(['fx_too_subtle', 'fx_weak_card_break']);
    expect(saved.copySnapshot).toContain('Break:');
    expect(getFeedbackSnapshot().pendingCount).toBe(1);

    // Automatically advanced to the next unreviewed weapon
    expect(view.getByTestId(`feedback-composer-weapon_fx-${secondWeaponId}`)).toBeTruthy();

    // Switch to Board & Event FX tab and verify independent grading
    fireEvent.press(view.getByTestId('fx-feedback-tab-board_fx'));
    expect(view.getByTestId('feedback-composer-board_fx-hyper-cascade')).toBeTruthy();

    // Switch to List mode and search by keyword ("parry")
    fireEvent.press(view.getByTestId('fx-feedback-mode-list'));
    fireEvent.changeText(view.getByTestId('fx-feedback-search-input'), 'perfect_parry');
    expect(view.getByTestId('fx-feedback-list-row-board_fx-perfect_parry')).toBeTruthy();

    // Tapping a list row jumps right back to Deck mode focused on that FX
    fireEvent.press(view.getByTestId('fx-feedback-list-row-board_fx-perfect_parry'));
    expect(view.getByTestId('feedback-composer-board_fx-perfect_parry')).toBeTruthy();

    // Unmounting cleanly restores real-time fxClock
    view.unmount();
    expect(fxClock.slow).toBe(1);
  });

  it('shows Change Ledger rounds for addressed Visual FX entries and opens from SettingsSheet & Item Deck switcher', async () => {
    const initial = saveItemFeedback({
      targetType: 'weapon_fx',
      targetId: 'glass-sword',
      verdict: 'needs_work',
      tags: ['fx_too_fast'],
      note: 'Diagonal slice vanishes a bit too quickly.',
    });

    const addressed: ItemFeedbackEntry = {
      ...initial,
      id: 'srv-vfx-1',
      status: 'addressed',
      agentReply: 'Extended slice separation hold by 40ms and sharpened specular sheen.',
      resolvedInVersion: '0.1.294',
      history: [
        {
          id: 'hist-vfx-1',
          round: 1,
          verdict: 'needs_work',
          tags: ['fx_too_fast'],
          note: 'Diagonal slice vanishes a bit too quickly.',
          copySnapshot: initial.copySnapshot,
          appVersion: '0.1.293',
          balanceEra: 'E44',
          submittedAt: initial.updatedAt,
          agentReply: 'Extended slice separation hold by 40ms and sharpened specular sheen.',
          resolvedInVersion: '0.1.294',
          resolvedAt: initial.updatedAt + 5000,
        },
      ],
      updatedAt: initial.updatedAt + 5000,
    };

    const mockFetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/feedback') && init?.method === 'POST') {
        return {
          ok: true,
          status: 201,
          json: async () => ({ entry: { ...addressed, status: 'open' }, created: true }),
        } as Response;
      }
      if (url.includes('/feedback/mine')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ entries: [addressed], playerId: 'p-vfx' }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    await flushPendingFeedback({ fetchImpl: mockFetch as unknown as typeof fetch });
    await syncMyFeedbackFromServer({ fetchImpl: mockFetch as unknown as typeof fetch });

    const deck = render(
      wrap(<FxFeedbackDeckScreen initialType="weapon_fx" initialItemId="glass-sword" />),
    );
    const composer = deck.getByTestId('feedback-composer-weapon_fx-glass-sword');
    expect(within(composer).getByTestId('feedback-change-ledger')).toBeTruthy();
    expect(within(composer).getByTestId('feedback-ledger-round-1')).toHaveTextContent(
      /Extended slice separation hold/,
    );
    deck.unmount();

    // Open Visual FX Deck directly from SettingsSheet
    const onClose = jest.fn();
    const settings = render(wrap(<SettingsSheet visible onClose={onClose} />));
    const fxBtn = settings.getByTestId('options-fx-feedback-open');
    fireEvent.press(fxBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(settings.getByTestId('fx-feedback-deck-modal')).toBeTruthy();
    settings.unmount();

    // Verify top-bar switcher between Item Feedback Deck and Visual FX Deck
    const onSwitchToFx = jest.fn();
    const itemDeck = render(wrap(<FeedbackDeckScreen onSwitchToFx={onSwitchToFx} />));
    fireEvent.press(itemDeck.getByTestId('feedback-deck-switch-fx'));
    expect(onSwitchToFx).toHaveBeenCalledTimes(1);
  });
});
