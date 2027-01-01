// Jest setup file

// Mock react-native-mmkv globally so transitive storage imports work without native NitroModules
jest.mock('react-native-mmkv', () => {
  const stores = new Map();
  const createStore = (id = 'default') => {
    let mem = stores.get(id);
    if (!mem) {
      mem = new Map();
      stores.set(id, mem);
    }
    return {
      set: (key, value) => {
        mem.set(key, value);
      },
      getString: (key) => {
        const v = mem.get(key);
        return typeof v === 'string' ? v : undefined;
      },
      getNumber: (key) => {
        const v = mem.get(key);
        return typeof v === 'number' ? v : undefined;
      },
      getBoolean: (key) => {
        const v = mem.get(key);
        return typeof v === 'boolean' ? v : undefined;
      },
      contains: (key) => mem.has(key),
      remove: (key) => mem.delete(key),
      delete: (key) => {
        mem.delete(key);
      },
      getAllKeys: () => Array.from(mem.keys()),
      clearAll: () => {
        mem.clear();
      },
    };
  };
  const createMMKV = (config) => createStore(config?.id);
  function MMKV(config) {
    return createStore(config?.id);
  }
  return {
    __esModule: true,
    createMMKV,
    MMKV,
  };
});

// Mock react-native-svg for testing
jest.mock('react-native-svg', () => {
  return {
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
    Use: 'Use',
    Image: 'Image',
    Symbol: 'Symbol',
    Defs: 'Defs',
    Pattern: 'Pattern',
    LinearGradient: 'LinearGradient',
    RadialGradient: 'RadialGradient',
    Stop: 'Stop',
    ClipPath: 'ClipPath',
    Mask: 'Mask',
  };
});

// Mock react-native-audio-api so Jest tests do not load native C++ JSI audio bindings
jest.mock(
  'react-native-audio-api',
  () => ({
    __esModule: true,
    AudioContext: undefined,
    AudioManager: {
      setSystemOptions: jest.fn(),
      setAudioSessionActivity: jest.fn(() => Promise.resolve()),
      observeAudioInterruptions: jest.fn(),
      addSystemEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
  }),
  { virtual: true }
);

// Mock react-native-view-shot so Jest tests do not load native view capture bindings
jest.mock(
  'react-native-view-shot',
  () => ({
    __esModule: true,
    captureRef: jest.fn(() => Promise.resolve('file:///mock-summit-photo.png')),
  }),
  { virtual: true }
);

// Mock sounds module cleanly in unit tests
jest.mock('@/utils/sounds', () => ({
  playSound: jest.fn(),
  preloadSound: jest.fn(),
  preloadAllSounds: jest.fn(),
  setAudioEnabled: jest.fn(),
  isAudioEnabled: jest.fn(() => true),
  initAudio: jest.fn(),
  playCardDealing: jest.fn(),
  playLinkBurst: jest.fn(),
  playSelect: jest.fn(),
}));

// Reanimated 4's built-in Jest mock omits `useFrameCallback` ("ADD ME IF NEEDED"), so
// `FrameCallbackRegistryJS` schedules `prepareUIRegistry()` via real `setTimeout(..., 0)`
// and pumps active callbacks at 0ms intervals via `mockedRequestAnimationFrame`. Under
// `jest.useFakeTimers()`, that causes both an init race (`_frameCallbackRegistry` undefined)
// and a 1000Hz skeletal-rig frame storm on every `jest.advanceTimersByTime(...)`.
// Mocking only the internal registry preserves the real `useFrameCallback` hook contract
// and avoids interfering with test files that mock `react-native-reanimated` directly.
jest.mock('react-native-reanimated/lib/module/frameCallback/FrameCallbackRegistryJS', () => {
  class MockFrameCallbackRegistryJS {
    constructor() {
      this.nextCallbackId = 0;
    }
    registerFrameCallback(callback) {
      if (!callback) return -1;
      const id = this.nextCallbackId;
      this.nextCallbackId += 1;
      return id;
    }
    unregisterFrameCallback() {}
    manageStateFrameCallback() {}
  }
  return {
    __esModule: true,
    default: MockFrameCallbackRegistryJS,
  };
});

// Silence console warnings during tests
global.console = {
  ...console,
  warn: jest.fn(),
  error: jest.fn(),
};
