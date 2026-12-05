/**
 * End-to-end tests for the public Item Feedback system:
 * - Complete 296-item catalog (60 weapons, 180 evolutions, 42 scaling passives, 14 fighters)
 * - Offline-first MMKV store, pending sync queue, remote flush & agent resolution merge
 * - Full mobile FeedbackDeckScreen (all 4 tabs, filters, search, Deck Save & Next, List jump)
 * - Global FeedbackProvider + GearBelt long-press Quick Modal + SettingsSheet public entry
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { FIGHTERS } from '@/adventure/data/fighters';
import { ALL_SCALING_PASSIVES } from '@/adventure/data/passives';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
import { GearBelt } from '@/adventure/fx/GearBelt';
import { SettingsSheet } from '@/components/SettingsSheet';
import {
  getFeedbackCatalog,
  getFeedbackCatalogByType,
  lookupFeedbackItem,
  relatedItemsForFeedbackTarget,
} from '@/feedback/catalog';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { FeedbackProvider, useItemFeedback } from '@/feedback/FeedbackContext';
import {
  __resetFeedbackStoreForTests,
  clearItemFeedback,
  flushPendingFeedback,
  getFeedbackSnapshot,
  saveItemFeedback,
  setFeedbackAuthorName,
  syncMyFeedbackFromServer,
} from '@/feedback/store';
import type { ItemFeedbackEntry } from '@/feedback/protocol';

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
  (global as unknown as { fetch?: unknown }).fetch = jest.fn(() =>
    Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) }),
  );
});

describe('Item Feedback Catalog', () => {
  it('includes all 60 weapons, 180 evolutions, 42 passives, and 14 fighters with non-empty copy snapshots', () => {
    const weapons = getFeedbackCatalogByType('weapon');
    const evos = getFeedbackCatalogByType('evolution');
    const passives = getFeedbackCatalogByType('passive');
    const fighters = getFeedbackCatalogByType('fighter');

    expect(weapons).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(evos).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(passives).toHaveLength(ALL_SCALING_PASSIVES.length);
    expect(fighters).toHaveLength(FIGHTERS.length);
    expect(getFeedbackCatalog()).toHaveLength(
      ALL_ARMORY_WEAPON_IDS.length + WEAPON_EVOLUTIONS.length + ALL_SCALING_PASSIVES.length + FIGHTERS.length,
    );

    for (const item of getFeedbackCatalog()) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.copySnapshot.length).toBeGreaterThan(0);
    }

    const mendingRelated = relatedItemsForFeedbackTarget('weapon', 'mending-charm');
    expect(mendingRelated).toHaveLength(4); // 1 weapon + 3 evolutions
    expect(mendingRelated[0].targetType).toBe('weapon');

    const tabbyRelated = relatedItemsForFeedbackTarget('fighter', 'Orange Tabby');
    expect(tabbyRelated).toHaveLength(4); // 1 fighter + 3 scaling passives
    expect(lookupFeedbackItem('evolution', 'mending-charm:sanctuary-pulse')?.name).toBe('Sanctuary Pulse');
  });
});

describe('Offline-first Feedback Store & Sync Queue', () => {
  it('saves immediately offline, flushes pending mutations when online, and merges agent addressed replies', async () => {
    setFeedbackAuthorName('Nathan');
    const saved = saveItemFeedback({
      targetType: 'evolution',
      targetId: 'mending-charm:sanctuary-pulse',
      verdict: 'needs_work',
      tags: ['hard_to_trigger', 'awesome_tradeoff'],
      note: 'Great risk/reward, make Parry timing slightly kinder.',
    });

    expect(saved.authorName).toBe('Nathan');
    expect(saved.copySnapshot).toContain('Parrying at full hearts');
    expect(getFeedbackSnapshot().pendingCount).toBe(1);

    const serverEntry: ItemFeedbackEntry = {
      ...saved,
      id: 'srv-fb-1',
      status: 'addressed',
      agentReply: 'Widened Parry window in v0.1.277.',
      resolvedInVersion: '0.1.277',
      updatedAt: saved.updatedAt + 5000,
    };

    const mockFetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/feedback') && init?.method === 'POST') {
        return {
          ok: true,
          status: 201,
          json: async () => ({ entry: { ...serverEntry, status: 'open' }, created: true }),
        } as Response;
      }
      if (url.includes('/feedback/mine')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ entries: [serverEntry], playerId: 'p-1' }),
        } as Response;
      }
      if (url.includes('/feedback/evolution/') && init?.method === 'DELETE') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ removed: true }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    const flushed = await flushPendingFeedback({ fetchImpl: mockFetch as unknown as typeof fetch });
    expect(flushed).toBe(1);
    expect(getFeedbackSnapshot().pendingCount).toBe(0);

    const synced = await syncMyFeedbackFromServer({ fetchImpl: mockFetch as unknown as typeof fetch });
    expect(synced).toBe(true);
    const merged = getFeedbackSnapshot().entriesByKey['evolution:mending-charm:sanctuary-pulse'];
    expect(merged.status).toBe('addressed');
    expect(merged.agentReply).toContain('Widened Parry');

    clearItemFeedback('evolution', 'mending-charm:sanctuary-pulse', {
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(getFeedbackSnapshot().entriesByKey['evolution:mending-charm:sanctuary-pulse']).toBeUndefined();
  });
});

describe('FeedbackDeckScreen & In-Game Entry Points', () => {
  it('lets anyone browse all 4 tabs, rate items, write free-form notes, and advance with Save & Next', () => {
    const view = render(wrap(<FeedbackDeckScreen />));

    expect(view.getByTestId('feedback-deck-screen')).toBeTruthy();
    expect(view.getByTestId('feedback-tab-weapon')).toBeTruthy();
    expect(view.getByTestId('feedback-tab-evolution')).toBeTruthy();
    expect(view.getByTestId('feedback-tab-passive')).toBeTruthy();
    expect(view.getByTestId('feedback-tab-fighter')).toBeTruthy();

    // Rate first weapon with verdict + quick tag + free-form note and Save & Next
    fireEvent.press(view.getByTestId('feedback-verdict-love'));
    fireEvent.press(view.getByTestId('feedback-tag-clear_first_read'));
    fireEvent.changeText(view.getByTestId('feedback-note-input'), 'Super punchy and clear!');
    fireEvent.press(view.getByTestId('feedback-save-next-btn'));

    expect(Object.keys(getFeedbackSnapshot().entriesByKey)).toHaveLength(1);
    const firstEntry = Object.values(getFeedbackSnapshot().entriesByKey)[0];
    expect(firstEntry.verdict).toBe('love');
    expect(firstEntry.tags).toEqual(['clear_first_read']);
    expect(firstEntry.note).toBe('Super punchy and clear!');

    // Switch to Passives and Fighters tabs cleanly
    fireEvent.press(view.getByTestId('feedback-tab-passive'));
    expect(view.getByTestId('feedback-deck-counter')).toHaveTextContent(/1 of 42/);

    fireEvent.press(view.getByTestId('feedback-tab-fighter'));
    expect(view.getByTestId('feedback-deck-counter')).toHaveTextContent(/1 of 14/);

    // Switch to List Mode and filter by search
    fireEvent.press(view.getByTestId('feedback-mode-list'));
    fireEvent.changeText(view.getByTestId('feedback-search-input'), 'Corgi');
    expect(view.getByTestId('feedback-list-row-fighter-Corgi')).toBeTruthy();
  });

  it('opens the public Feedback Deck straight from SettingsSheet', () => {
    const onClose = jest.fn();
    const view = render(wrap(<SettingsSheet visible onClose={onClose} />));

    const feedbackBtn = view.getByTestId('options-feedback-open');
    expect(feedbackBtn).toBeTruthy();
    fireEvent.press(feedbackBtn);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('feedback-deck-modal')).toBeTruthy();
  });

  it('opens the Quick Feedback Modal on GearBelt long-press with fight-paused badge and weapon->evo switcher', async () => {
    const mending = armoryBaseWeapon('mending-charm')!;
    const BeltHost: React.FC = () => {
      const { openItemFeedback } = useItemFeedback();
      return (
        <GearBelt
          weapons={[mending]}
          width={360}
          effects={false}
          guardPress={false}
          onInspect={() => {}}
          onFeedback={w =>
            openItemFeedback({
              targetType: 'weapon',
              targetId: w.id,
              equippedEvolutionId: 'mending-charm:sanctuary-pulse',
              fightContext: { mode: 'adventure', levelId: '2-8', fighter: 'Orange Tabby', damageDealt: 450 },
            })
          }
        />
      );
    };

    const view = render(wrap(<BeltHost />));
    fireEvent(view.getByTestId('belt-mending-charm'), 'longPress');

    await waitFor(() => {
      expect(view.getByTestId('item-feedback-modal')).toBeTruthy();
    });
    expect(view.getByTestId('item-feedback-paused-badge')).toHaveTextContent(/Fight paused · Level 2-8/);

    // Switch to equipped evolution tab inside Quick Feedback Modal
    fireEvent.press(view.getByTestId('item-feedback-switch-evolution-mending-charm:sanctuary-pulse'));
    expect(view.getByTestId('feedback-preview-evolution-mending-charm:sanctuary-pulse')).toBeTruthy();

    // Save a Cut/Delete vote with tag
    fireEvent.press(view.getByTestId('feedback-verdict-delete'));
    fireEvent.press(view.getByTestId('feedback-tag-boring_generic'));
    fireEvent.press(view.getByTestId('feedback-save-btn'));

    const saved = getFeedbackSnapshot().entriesByKey['evolution:mending-charm:sanctuary-pulse'];
    expect(saved.verdict).toBe('delete');
    expect(saved.fightContext?.levelId).toBe('2-8');
  });
});
