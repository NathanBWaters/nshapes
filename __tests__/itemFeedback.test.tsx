/**
 * End-to-end tests for the public Item Feedback system:
 * - Complete item catalog (60 weapons, 180 evolutions, 21 innate fighter passives, 15 fighters)
 * - Offline-first MMKV store, pending sync queue, remote flush & agent resolution merge
 * - Full mobile FeedbackDeckScreen (all 4 tabs, filters, search, Deck Save & Next, List jump)
 * - Global FeedbackProvider + GearBelt long-press Quick Modal + SettingsSheet public entry
 */
import React from 'react';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { FIGHTERS } from '@/adventure/data/fighters';
import { PASSIVES } from '@/adventure/data/passives';
import { evolutionsForWeapon, WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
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
  it('includes all 60 weapons, 180 evolutions, innate fighter passives, and 15 fighters with non-empty copy snapshots', () => {
    const weapons = getFeedbackCatalogByType('weapon');
    const evos = getFeedbackCatalogByType('evolution');
    const passives = getFeedbackCatalogByType('passive');
    const fighters = getFeedbackCatalogByType('fighter');
    const expectedPassiveCount = Object.keys(PASSIVES).length;

    expect(weapons).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(evos).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(passives).toHaveLength(expectedPassiveCount);
    expect(fighters).toHaveLength(FIGHTERS.length);
    expect(getFeedbackCatalog()).toHaveLength(
      ALL_ARMORY_WEAPON_IDS.length + WEAPON_EVOLUTIONS.length + expectedPassiveCount + FIGHTERS.length,
    );

    for (const item of getFeedbackCatalog()) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.copySnapshot.length).toBeGreaterThan(0);
    }

    const mendingRelated = relatedItemsForFeedbackTarget('weapon', 'mending-charm');
    expect(mendingRelated).toHaveLength(4); // 1 weapon + 3 evolutions
    expect(mendingRelated[0].targetType).toBe('weapon');

    const tabbyFighter = FIGHTERS.find(f => f.name === 'Orange Tabby')!;
    const tabbyRelated = relatedItemsForFeedbackTarget('fighter', 'Orange Tabby');
    expect(tabbyRelated).toHaveLength(1 + tabbyFighter.passives.length); // 1 fighter + innate passives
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
  it('renders 4 independent feedback sections (Base Weapon + 3 Evolutions) on one Weapon page and grouped innate passives on one Fighter page', () => {
    const firstWeaponId = ALL_ARMORY_WEAPON_IDS[0];
    const firstWeaponEvos = evolutionsForWeapon(firstWeaponId);
    expect(firstWeaponEvos).toHaveLength(3);

    const view = render(wrap(<FeedbackDeckScreen />));

    expect(view.getByTestId('feedback-deck-screen')).toBeTruthy();
    expect(view.getByTestId('feedback-group-strip')).toBeTruthy();

    // All 4 feedback composers are rendered together on the same Weapon page!
    const baseComposer = view.getByTestId(`feedback-composer-weapon-${firstWeaponId}`);
    const evo1Composer = view.getByTestId(`feedback-composer-evolution-${firstWeaponEvos[0].id}`);
    const evo2Composer = view.getByTestId(`feedback-composer-evolution-${firstWeaponEvos[1].id}`);
    const evo3Composer = view.getByTestId(`feedback-composer-evolution-${firstWeaponEvos[2].id}`);
    expect(baseComposer).toBeTruthy();
    expect(evo1Composer).toBeTruthy();
    expect(evo2Composer).toBeTruthy();
    expect(evo3Composer).toBeTruthy();

    // Rate the Base Weapon independently
    fireEvent.press(within(baseComposer).getByTestId('feedback-verdict-love'));
    fireEvent.press(within(baseComposer).getByTestId('feedback-tag-clear_first_read'));
    fireEvent.changeText(within(baseComposer).getByTestId('feedback-note-input'), 'Super punchy base!');
    fireEvent.press(within(baseComposer).getByTestId('feedback-save-btn'));

    // Rate Evolution 2 independently on the exact same page!
    fireEvent.press(within(evo2Composer).getByTestId('feedback-verdict-needs_work'));
    fireEvent.press(within(evo2Composer).getByTestId('feedback-tag-too_weak'));
    fireEvent.changeText(within(evo2Composer).getByTestId('feedback-note-input'), 'Buff evo 2 payoff');
    fireEvent.press(within(evo2Composer).getByTestId('feedback-save-btn'));

    const entries = getFeedbackSnapshot().entriesByKey;
    expect(entries[`weapon:${firstWeaponId}`].verdict).toBe('love');
    expect(entries[`weapon:${firstWeaponId}`].note).toBe('Super punchy base!');
    expect(entries[`evolution:${firstWeaponEvos[1].id}`].verdict).toBe('needs_work');
    expect(entries[`evolution:${firstWeaponEvos[1].id}`].note).toBe('Buff evo 2 payoff');

    // Weapon stays in Unreviewed (2/4 rated) while Evolutions 1 & 3 are still unreviewed
    expect(view.getByTestId('feedback-group-strip')).toHaveTextContent(/2\/4 rated/);

    // Switch to Passives (single-item tab) and Fighters (grouped Fighter + innate passive sections)
    const expectedPassiveCount = Object.keys(PASSIVES).length;
    fireEvent.press(view.getByTestId('feedback-tab-passive'));
    expect(view.getByTestId('feedback-deck-counter')).toHaveTextContent(new RegExp(`1 of ${expectedPassiveCount}`));

    fireEvent.press(view.getByTestId('feedback-tab-fighter'));
    expect(view.getByTestId('feedback-deck-counter')).toHaveTextContent(/1 of 15/);
    const firstFighter = FIGHTERS[0];
    expect(view.getByTestId(`feedback-composer-fighter-${firstFighter.name}`)).toBeTruthy();
    for (const pid of firstFighter.passives) {
      expect(view.getByTestId(`feedback-composer-passive-${pid}`)).toBeTruthy();
    }

    // Switch to List Mode and filter by search
    fireEvent.press(view.getByTestId('feedback-mode-list'));
    fireEvent.changeText(view.getByTestId('feedback-search-input'), 'Corgi');
    expect(view.getByTestId('feedback-list-row-fighter-Corgi')).toBeTruthy();
  });

  it('targets Base Weapon vs Evolution accurately when long-pressing WeaponExplainer header vs Evolution card', async () => {
    const mending = armoryBaseWeapon('mending-charm')!;
    const view = render(
      wrap(
        <WeaponExplainer
          weapon={mending}
          evolutionMode="select"
          allEvolutionsUnlocked
          showEvolutionsWhenClosed
          equippedEvolutionId="mending-charm:sanctuary-pulse"
          onSelectEvolution={() => {}}
        />,
      ),
    );

    // 1. Long-press Base Weapon header -> opens Quick Feedback targeted at Base Weapon
    fireEvent(view.getByTestId('weapon-explainer-toggle-mending-charm'), 'longPress');
    await waitFor(() => {
      expect(view.getByTestId('item-feedback-modal')).toBeTruthy();
    });
    expect(view.getByTestId('item-feedback-scope-badge')).toHaveTextContent('Base Weapon');
    expect(view.getByTestId('feedback-composer-weapon-mending-charm')).toBeTruthy();
    fireEvent.press(view.getByTestId('item-feedback-close'));

    // 2. Long-press an Evolution card -> opens Quick Feedback targeted directly at that Evolution
    fireEvent(view.getByTestId('evo-option-mending-charm:sanctuary-pulse'), 'longPress');
    await waitFor(() => {
      expect(view.getByTestId('item-feedback-modal')).toBeTruthy();
    });
    expect(view.getByTestId('item-feedback-scope-badge')).toHaveTextContent('Evolution');
    expect(view.getByTestId('feedback-composer-evolution-mending-charm:sanctuary-pulse')).toBeTruthy();
  });

  it('displays the Change Ledger for addressed feedback and lets the user submit fresh follow-up notes without losing old rounds', async () => {
    const initialSaved = saveItemFeedback({
      targetType: 'weapon',
      targetId: 'fortune-token',
      verdict: 'needs_work',
      tags: ['too_weak'],
      note: '5% is too low, needs scaling!',
    });

    const addressedFromServer: ItemFeedbackEntry = {
      ...initialSaved,
      id: 'srv-ft-1',
      status: 'addressed',
      agentReply: 'Raised base chance to 15% and added 3-color streak growth (+10% up to 50%).',
      resolvedInVersion: '0.1.281',
      history: [
        {
          id: 'hist-1',
          round: 1,
          verdict: 'needs_work',
          tags: ['too_weak'],
          note: '5% is too low, needs scaling!',
          copySnapshot: initialSaved.copySnapshot,
          appVersion: '0.1.278',
          balanceEra: 'E39',
          submittedAt: initialSaved.updatedAt,
          agentReply: 'Raised base chance to 15% and added 3-color streak growth (+10% up to 50%).',
          resolvedInVersion: '0.1.281',
          resolvedAt: initialSaved.updatedAt + 5000,
        },
      ],
      updatedAt: initialSaved.updatedAt + 5000,
    };

    const mockFetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/feedback') && init?.method === 'POST') {
        return {
          ok: true,
          status: 201,
          json: async () => ({ entry: { ...addressedFromServer, status: 'open' }, created: true }),
        } as Response;
      }
      if (url.includes('/feedback/mine')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ entries: [addressedFromServer], playerId: 'p-1' }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    await flushPendingFeedback({ fetchImpl: mockFetch as unknown as typeof fetch });
    await syncMyFeedbackFromServer({ fetchImpl: mockFetch as unknown as typeof fetch });

    const view = render(wrap(<FeedbackDeckScreen initialType="weapon" initialItemId="fortune-token" />));
    const baseComposer = view.getByTestId('feedback-composer-weapon-fortune-token');

    // Change Ledger shows Round 1 old feedback + AI change note!
    expect(within(baseComposer).getByTestId('feedback-change-ledger')).toBeTruthy();
    expect(within(baseComposer).getByTestId('feedback-ledger-round-1')).toHaveTextContent(/5% is too low/);
    expect(within(baseComposer).getByTestId('feedback-ledger-round-1')).toHaveTextContent(/Raised base chance to 15%/);

    // Composer starts fresh & blank for follow-up notes on the updated weapon!
    expect(within(baseComposer).getByTestId('feedback-note-input').props.value).toBe('');

    // Submit Round 2 follow-up note -> preserves Round 1 permanently in the Change Ledger!
    fireEvent.press(within(baseComposer).getByTestId('feedback-verdict-love'));
    fireEvent.changeText(within(baseComposer).getByTestId('feedback-note-input'), '15% + streak feels great now!');
    fireEvent.press(within(baseComposer).getByTestId('feedback-save-btn'));

    const updated = getFeedbackSnapshot().entriesByKey['weapon:fortune-token'];
    expect(updated.status).toBe('open');
    expect(updated.verdict).toBe('love');
    expect(updated.note).toBe('15% + streak feels great now!');
    expect(updated.history).toHaveLength(1);
    expect(updated.history?.[0].note).toBe('5% is too low, needs scaling!');
    expect(updated.history?.[0].resolvedInVersion).toBe('0.1.281');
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
