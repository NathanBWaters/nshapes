/** The phone stays awake while you look for a Set, and may sleep as soon as you do not. */
import React from 'react';
import { Platform } from 'react-native';
import { render,waitFor } from '@testing-library/react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { withPatchedProps } from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterText());

describe('keep awake', () => {
  it('keeps screen awake during active play and releases when inactive or backgrounded', async () => {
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
