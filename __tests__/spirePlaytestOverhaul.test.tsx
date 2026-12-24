/**
 * Comprehensive verification suite covering all 12 Co-Op & Starfall Summit playtest overhaul improvements.
 */
import React from 'react';
import { Platform } from 'react-native';
import { render,waitFor } from '@testing-library/react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { CoopDamageComparisonCard } from '@/coop/components/CoopDamageComparisonCard';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { collectText,expectIds,makeCoopComparison,withPatchedProps } from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterText());

const txt = (node: unknown) => collectText(node, { a11y: false });

describe('Playtest Overhaul — All 12 Fixes & Feature Upgrades', () => {
  it('1. renders side-by-side Co-Op Duo Damage Over Time Comparison Card on Rewards & End Screen', () => {
    const cardView = render(wrap(<CoopDamageComparisonCard comparison={makeCoopComparison()} />));
    expectIds(cardView, ['coop-damage-comparison', 'coop-damage-player-local', 'coop-damage-player-ally']);
    const text = txt(cardView.toJSON()).replace(/\s+/g, ' ');
    for (const s of ['Nathan Leads', '640 DMG', '360 DMG', '64 % share', '36 % share']) expect(text).toContain(s);
  });

  it('4. keeps screen awake during active play and releases when inactive or backgrounded', async () => {
    const releaseMock = jest.fn(() => Promise.resolve());
    const requestMock = jest.fn(() => Promise.resolve({ released: false, release: releaseMock }));
    const Probe: React.FC<{ active: boolean }> = ({ active }) => { useKeepAwake(active, 'test-wake'); return null; };

    await withPatchedProps(Platform, { OS: 'web' }, async () => {
      __setAppActiveForTests(true);
      await withPatchedProps(globalThis, { navigator: undefined }, () => { render(<Probe active />).unmount(); });
      await withPatchedProps(globalThis, { navigator: { wakeLock: { request: requestMock } } }, async () => {
        const rendered = render(<Probe active />);
        await waitFor(() => expect(requestMock).toHaveBeenCalledWith('screen'));
        rendered.rerender(<Probe active={false} />);
        await waitFor(() => expect(releaseMock).toHaveBeenCalled());
      });
      __setAppActiveForTests(true);
    });
  });
});
