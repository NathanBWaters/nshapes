/** End-to-end tests for the public Item Feedback system: catalog, offline sync queue, FeedbackDeckScreen, and in-game entry points. */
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
import { getFeedbackCatalog, getFeedbackCatalogByType, lookupFeedbackItem, relatedItemsForFeedbackTarget } from '@/feedback/catalog';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { FeedbackProvider, useItemFeedback } from '@/feedback/FeedbackContext';
import {
  __resetFeedbackStoreForTests, clearItemFeedback, flushPendingFeedback, getFeedbackSnapshot,
  saveItemFeedback, setFeedbackAuthorName, syncMyFeedbackFromServer,
} from '@/feedback/store';
import type { ItemFeedbackEntry } from '@/feedback/protocol';
import { SocialProfileStorage } from '@/social/profile';

jest.mock('@/components/Icon', () => {
  const R = require('react');
  const { Text } = require('react-native');
  return { __esModule: true, default: ({ name }: { name: string }) => R.createElement(Text, null, name) };
});
jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { inFight: false, audition: jest.fn(), auditionEvolution: jest.fn(), setMood: jest.fn() },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

const SAFE_METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}><FeedbackProvider>{node}</FeedbackProvider></SafeAreaProvider>
);
const jsonResp = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;
const mkFeedbackFetch = (serverEntry: ItemFeedbackEntry, allowDelete = false) =>
  jest.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/feedback') && init?.method === 'POST') return jsonResp(201, { entry: { ...serverEntry, status: 'open' }, created: true });
    if (url.includes('/feedback/mine')) return jsonResp(200, { entries: [serverEntry], playerId: 'p-1' });
    if (allowDelete && url.includes('/feedback/evolution/') && init?.method === 'DELETE') return jsonResp(200, { removed: true });
    return jsonResp(404, {});
  }) as unknown as typeof fetch;

beforeEach(() => {
  __resetFeedbackStoreForTests();
  SocialProfileStorage.save({
    playerId: 'p-1',
    token: 'tok_feedback_test_12345',
    friendCode: 'FBK123',
    displayName: 'Nathan',
    hasCustomName: true,
    fighter: 'Sly Fox',
    createdAt: 1000,
    updatedAt: 1000,
  });
  (global as unknown as { fetch?: unknown }).fetch = jest.fn(() => Promise.resolve(jsonResp(503, {})));
});

describe('Item Feedback Catalog', () => {
  it('includes all 56 weapons, 168 evolutions, innate fighter passives, and 15 fighters with non-empty copy snapshots', () => {
    const expectedPassiveCount = Object.keys(PASSIVES).length;
    expect(getFeedbackCatalogByType('weapon')).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(getFeedbackCatalogByType('evolution')).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(getFeedbackCatalogByType('passive')).toHaveLength(expectedPassiveCount);
    expect(getFeedbackCatalogByType('fighter')).toHaveLength(FIGHTERS.length);
    expect(getFeedbackCatalog()).toHaveLength(ALL_ARMORY_WEAPON_IDS.length + WEAPON_EVOLUTIONS.length + expectedPassiveCount + FIGHTERS.length);
    for (const item of getFeedbackCatalog()) {
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.copySnapshot.length).toBeGreaterThan(0);
    }

    const mendingRelated = relatedItemsForFeedbackTarget('weapon', 'mending-charm');
    expect(mendingRelated).toHaveLength(4);
    expect(mendingRelated[0].targetType).toBe('weapon');

    const tabbyFighter = FIGHTERS.find(f => f.name === 'Orange Tabby')!;
    expect(relatedItemsForFeedbackTarget('fighter', 'Orange Tabby')).toHaveLength(1 + tabbyFighter.passives.length);
    expect(lookupFeedbackItem('evolution', 'mending-charm:sanctuary-pulse')?.name).toBe('Sanctuary Pulse');
  });
});

describe('Offline-first Feedback Store & Sync Queue', () => {
  it('saves immediately offline, flushes pending mutations when online, and merges agent addressed replies', async () => {
    setFeedbackAuthorName('Nathan');
    const saved = saveItemFeedback({
      targetType: 'evolution', targetId: 'mending-charm:sanctuary-pulse', verdict: 'needs_work',
      tags: ['hard_to_trigger', 'awesome_tradeoff'], note: 'Great risk/reward, make Parry timing slightly kinder.',
    });
    expect(saved.authorName).toBe('Nathan');
    expect(saved.copySnapshot).toContain('Parrying at full hearts');
    expect(getFeedbackSnapshot().pendingCount).toBe(1);

    const serverEntry: ItemFeedbackEntry = {
      ...saved, id: 'srv-fb-1', status: 'addressed', agentReply: 'Widened Parry window in v0.1.277.',
      resolvedInVersion: '0.1.277', updatedAt: saved.updatedAt + 5000,
    };
    const fetchImpl = mkFeedbackFetch(serverEntry, true);

    expect(await flushPendingFeedback({ fetchImpl })).toBe(1);
    expect(getFeedbackSnapshot().pendingCount).toBe(0);
    expect(await syncMyFeedbackFromServer({ fetchImpl })).toBe(true);
    const merged = getFeedbackSnapshot().entriesByKey['evolution:mending-charm:sanctuary-pulse'];
    expect(merged.status).toBe('addressed');
    expect(merged.agentReply).toContain('Widened Parry');

    clearItemFeedback('evolution', 'mending-charm:sanctuary-pulse', { fetchImpl });
    expect(getFeedbackSnapshot().entriesByKey['evolution:mending-charm:sanctuary-pulse']).toBeUndefined();
  });
});

describe('FeedbackDeckScreen & In-Game Entry Points', () => {
  it('renders 4 independent feedback sections (Base Weapon + 3 Evolutions) on one Weapon page and grouped innate passives on one Fighter page', () => {
    const firstWeaponId = ALL_ARMORY_WEAPON_IDS[0];
    const evos = evolutionsForWeapon(firstWeaponId);
    expect(evos).toHaveLength(3);

    const view = render(wrap(<FeedbackDeckScreen />));
    expect(view.getByTestId('feedback-deck-screen')).toBeTruthy();
    expect(view.getByTestId('feedback-group-strip')).toBeTruthy();

    const baseComposer = view.getByTestId(`feedback-composer-weapon-${firstWeaponId}`);
    const evoComposers = evos.map(e => view.getByTestId(`feedback-composer-evolution-${e.id}`));
    expect(baseComposer).toBeTruthy();
    for (const c of evoComposers) expect(c).toBeTruthy();

    fireEvent.press(within(baseComposer).getByTestId('feedback-verdict-love'));
    fireEvent.press(within(baseComposer).getByTestId('feedback-tag-clear_first_read'));
    fireEvent.changeText(within(baseComposer).getByTestId('feedback-note-input'), 'Super punchy base!');
    fireEvent.press(within(baseComposer).getByTestId('feedback-save-btn'));

    fireEvent.press(within(evoComposers[1]).getByTestId('feedback-verdict-needs_work'));
    fireEvent.press(within(evoComposers[1]).getByTestId('feedback-tag-too_weak'));
    fireEvent.changeText(within(evoComposers[1]).getByTestId('feedback-note-input'), 'Buff evo 2 payoff');
    fireEvent.press(within(evoComposers[1]).getByTestId('feedback-save-btn'));

    const entries = getFeedbackSnapshot().entriesByKey;
    expect(entries[`weapon:${firstWeaponId}`]).toMatchObject({ verdict: 'love', note: 'Super punchy base!' });
    expect(entries[`evolution:${evos[1].id}`]).toMatchObject({ verdict: 'needs_work', note: 'Buff evo 2 payoff' });
    expect(view.getByTestId('feedback-group-strip')).toHaveTextContent(/2\/4 rated/);

    fireEvent.press(view.getByTestId('feedback-tab-passive'));
    expect(view.getByTestId('feedback-deck-counter')).toHaveTextContent(new RegExp(`1 of ${Object.keys(PASSIVES).length}`));

    fireEvent.press(view.getByTestId('feedback-tab-fighter'));
    expect(view.getByTestId('feedback-deck-counter')).toHaveTextContent(/1 of 15/);
    const firstFighter = FIGHTERS[0];
    expect(view.getByTestId(`feedback-composer-fighter-${firstFighter.name}`)).toBeTruthy();
    for (const pid of firstFighter.passives) expect(view.getByTestId(`feedback-composer-passive-${pid}`)).toBeTruthy();

    fireEvent.press(view.getByTestId('feedback-mode-list'));
    fireEvent.changeText(view.getByTestId('feedback-search-input'), 'Corgi');
    expect(view.getByTestId('feedback-list-row-fighter-Corgi')).toBeTruthy();
  });

  it('targets Base Weapon vs Evolution accurately when long-pressing WeaponExplainer header vs Evolution card', async () => {
    const view = render(wrap(
      <WeaponExplainer
        weapon={armoryBaseWeapon('mending-charm')!}
        evolutionMode="select"
        allEvolutionsUnlocked
        showEvolutionsWhenClosed
        equippedEvolutionId="mending-charm:sanctuary-pulse"
        onSelectEvolution={() => {}}
      />,
    ));

    fireEvent(view.getByTestId('weapon-explainer-toggle-mending-charm'), 'longPress');
    await waitFor(() => expect(view.getByTestId('item-feedback-modal')).toBeTruthy());
    expect(view.getByTestId('item-feedback-scope-badge')).toHaveTextContent('Base Weapon');
    expect(view.getByTestId('feedback-composer-weapon-mending-charm')).toBeTruthy();
    fireEvent.press(view.getByTestId('item-feedback-close'));

    fireEvent(view.getByTestId('evo-option-mending-charm:sanctuary-pulse'), 'longPress');
    await waitFor(() => expect(view.getByTestId('item-feedback-modal')).toBeTruthy());
    expect(view.getByTestId('item-feedback-scope-badge')).toHaveTextContent('Evolution');
    expect(view.getByTestId('feedback-composer-evolution-mending-charm:sanctuary-pulse')).toBeTruthy();
  });

  it('displays the Change Ledger for addressed feedback and lets the user submit fresh follow-up notes without losing old rounds', async () => {
    const init = saveItemFeedback({
      targetType: 'weapon', targetId: 'greedy-chest', verdict: 'needs_work',
      tags: ['too_weak'], note: '5% is too low, needs scaling!',
    });
    const agentReply = 'Raised base chance to 15% and added 3-color streak growth (+10% up to 50%).';
    const addressed: ItemFeedbackEntry = {
      ...init, id: 'srv-ft-1', status: 'addressed', agentReply, resolvedInVersion: '0.1.281',
      history: [{
        id: 'hist-1', round: 1, verdict: 'needs_work', tags: ['too_weak'], note: init.note,
        copySnapshot: init.copySnapshot, appVersion: '0.1.278', balanceEra: 'E39',
        submittedAt: init.updatedAt, agentReply, resolvedInVersion: '0.1.281', resolvedAt: init.updatedAt + 5000,
      }],
      updatedAt: init.updatedAt + 5000,
    };
    const fetchImpl = mkFeedbackFetch(addressed);
    await flushPendingFeedback({ fetchImpl });
    await syncMyFeedbackFromServer({ fetchImpl });

    const view = render(wrap(<FeedbackDeckScreen initialType="weapon" initialItemId="greedy-chest" />));
    const baseComposer = view.getByTestId('feedback-composer-weapon-greedy-chest');
    expect(within(baseComposer).getByTestId('feedback-change-ledger')).toBeTruthy();
    expect(within(baseComposer).getByTestId('feedback-ledger-round-1')).toHaveTextContent(/5% is too low/);
    expect(within(baseComposer).getByTestId('feedback-ledger-round-1')).toHaveTextContent(/Raised base chance to 15%/);
    expect(within(baseComposer).getByTestId('feedback-note-input').props.value).toBe('');

    fireEvent.press(within(baseComposer).getByTestId('feedback-verdict-love'));
    fireEvent.changeText(within(baseComposer).getByTestId('feedback-note-input'), '15% + streak feels great now!');
    fireEvent.press(within(baseComposer).getByTestId('feedback-save-btn'));

    const updated = getFeedbackSnapshot().entriesByKey['weapon:greedy-chest'];
    expect(updated).toMatchObject({ status: 'open', verdict: 'love', note: '15% + streak feels great now!' });
    expect(updated.history).toHaveLength(1);
    expect(updated.history?.[0]).toMatchObject({ note: '5% is too low, needs scaling!', resolvedInVersion: '0.1.281' });
  });

  it('opens the public Feedback Deck straight from SettingsSheet', () => {
    const onClose = jest.fn();
    const view = render(wrap(<SettingsSheet visible onClose={onClose} />));
    fireEvent.press(view.getByTestId('options-feedback-open'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(view.getByTestId('feedback-deck-modal')).toBeTruthy();
  });

  it('opens the Quick Feedback Modal on GearBelt long-press with fight-paused badge and weapon->evo switcher', async () => {
    const mending = armoryBaseWeapon('mending-charm')!;
    const BeltHost: React.FC = () => {
      const { openItemFeedback } = useItemFeedback();
      return (
        <GearBelt
          weapons={[mending]} width={360} effects={false} guardPress={false} onInspect={() => {}}
          onFeedback={w => openItemFeedback({
            targetType: 'weapon', targetId: w.id, equippedEvolutionId: 'mending-charm:sanctuary-pulse',
            fightContext: { mode: 'adventure', levelId: '2-8', fighter: 'Orange Tabby', damageDealt: 450 },
          })}
        />
      );
    };
    const view = render(wrap(<BeltHost />));
    fireEvent(view.getByTestId('belt-mending-charm'), 'longPress');
    await waitFor(() => expect(view.getByTestId('item-feedback-modal')).toBeTruthy());
    expect(view.getByTestId('item-feedback-paused-badge')).toHaveTextContent(/Fight paused · Level 2-8/);

    fireEvent.press(view.getByTestId('item-feedback-switch-evolution-mending-charm:sanctuary-pulse'));
    expect(view.getByTestId('feedback-preview-evolution-mending-charm:sanctuary-pulse')).toBeTruthy();

    fireEvent.press(view.getByTestId('feedback-verdict-delete'));
    fireEvent.press(view.getByTestId('feedback-tag-boring_generic'));
    fireEvent.press(view.getByTestId('feedback-save-btn'));

    const saved = getFeedbackSnapshot().entriesByKey['evolution:mending-charm:sanctuary-pulse'];
    expect(saved.verdict).toBe('delete');
    expect(saved.fightContext?.levelId).toBe('2-8');
  });
});
