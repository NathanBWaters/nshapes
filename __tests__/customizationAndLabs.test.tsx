/**
 * Wave 3 Lane C (`w3-customization-labs`) verification suite covering [GP-20], [GP-21], [GP-23], [UI-20], [TP-11..14].
 */
import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import { fxClock } from '@/fx/clock';
import DevStudioHub,{ DEV_STUDIOS } from '../app/dev/index';

import { wrapSafeArea as wrap } from './testUtils/mockPresets';

let mockReducedMotion = false;
const mockRouterPush = jest.fn();
const mockStorageMap = new Map<string, string>();
const mockClipboardSet = jest.fn(async (_text: string) => true);

jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockRouterPush(...args) } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockClipboardSet(text) }));
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((key: string) => mockStorageMap.get(key)),
    set: jest.fn((key: string, val: string) => { mockStorageMap.set(key, val); }),
    remove: jest.fn((key: string) => { mockStorageMap.delete(key); }),
  },
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => true }));
jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());

const noop = () => {};
const press = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) fireEvent.press(v.getByTestId(id)); };
const expectIds = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) expect(v.getByTestId(id)).toBeTruthy(); };
const expectNoIds = (v: ReturnType<typeof render>, ...ids: string[]) => { for (const id of ids) expect(v.queryByTestId(id)).toBeNull(); };

beforeEach(() => { mockReducedMotion = false; mockRouterPush.mockClear(); mockClipboardSet.mockClear(); mockStorageMap.clear(); fxClock.slow = 1; });

describe('[TP-11] /dev Studio Hub', () => {

  it('/dev Studio Hub links cleanly to every live studios and preset routes', () => {
    const view = render(wrap(<DevStudioHub />));
    for (const studio of DEV_STUDIOS) expectIds(view, `dev-studio-card-${studio.id}`);
    for (const [testId, route] of [
      ['dev-preset-lab-demo', '/dev/lab?view=demo'], ['dev-preset-lab-win', '/dev/lab?view=victory&crew=4'],
      ['dev-studio-link-lab', '/dev/lab'], ['dev-studio-link-rig-studio', '/dev/rig-studio'], ['dev-studio-link-svg-pipeline', '/dev/svg-pipeline'],
      ['dev-studio-link-living-items', '/dev/living-items'], ['dev-studio-link-spotlight', '/dev/spotlight'],
    ] as const) { press(view, testId); expect(mockRouterPush).toHaveBeenCalledWith(route); }
  });
});
