/** End-to-end tests for the public Item Feedback system: catalog, offline sync queue, FeedbackDeckScreen, and in-game entry points. */
import React from 'react';
import { fireEvent,render,within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsSheet } from '@/components/SettingsSheet';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { FeedbackProvider } from '@/feedback/FeedbackContext';
import {
__resetFeedbackStoreForTests,clearItemFeedback,flushPendingFeedback,getFeedbackSnapshot,
saveItemFeedback,setFeedbackAuthorName,syncMyFeedbackFromServer,
} from '@/feedback/store';
import { LAB_WEAPONS } from '@/lab/catalog';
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

const LAB_EVO_ID = `${LAB_WEAPONS[0].id}-evolved`;

describe('Offline-first Feedback Store & Sync Queue', () => {
  it('saves immediately offline, flushes pending mutations when online, and merges agent addressed replies', async () => {
    setFeedbackAuthorName('Nathan');
    const saved = saveItemFeedback({
      targetType: 'evolution', targetId: LAB_EVO_ID, verdict: 'needs_work',
      tags: ['hard_to_trigger', 'awesome_tradeoff'], note: 'Great risk/reward, make Parry timing slightly kinder.',
    });
    expect(saved.authorName).toBe('Nathan');
    expect(saved.copySnapshot).toContain(LAB_WEAPONS[0].evoSummary);
    expect(getFeedbackSnapshot().pendingCount).toBe(1);

    const serverEntry: ItemFeedbackEntry = {
      ...saved, id: 'srv-fb-1', status: 'addressed', agentReply: 'Widened Parry window in v0.1.277.',
      resolvedInVersion: '0.1.277', updatedAt: saved.updatedAt + 5000,
    };
    const fetchImpl = mkFeedbackFetch(serverEntry, true);

    expect(await flushPendingFeedback({ fetchImpl })).toBe(1);
    expect(getFeedbackSnapshot().pendingCount).toBe(0);
    expect(await syncMyFeedbackFromServer({ fetchImpl })).toBe(true);
    const merged = getFeedbackSnapshot().entriesByKey[`evolution:${LAB_EVO_ID}`];
    expect(merged.status).toBe('addressed');
    expect(merged.agentReply).toContain('Widened Parry');

    clearItemFeedback('evolution', LAB_EVO_ID, { fetchImpl });
    expect(getFeedbackSnapshot().entriesByKey[`evolution:${LAB_EVO_ID}`]).toBeUndefined();
  });
});

describe('FeedbackDeckScreen & In-Game Entry Points', () => {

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
});
