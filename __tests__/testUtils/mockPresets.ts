/**
 * Shared Jest mock presets & UI test helpers for `__tests__/`.
 * Use inside hoisted `jest.mock(...)` via `require('./testUtils/mockPresets').<preset>()`.
 */
import React from 'react';
import { Text, View } from 'react-native';

export const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

export const wrapSafeArea = (ui: React.ReactElement): React.ReactElement => {
  const { SafeAreaProvider } = require('react-native-safe-area-context');
  return React.createElement(SafeAreaProvider, { initialMetrics: SAFE_METRICS }, ui);
};

/** Proxy mock mapping every `react-native-svg` primitive to a `View` wrapper. */
export const mockSvgProxy = (): Record<string, unknown> => {
  const make = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      React.createElement(View, props, props?.children as React.ReactNode);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = make('Svg');
  return new Proxy({ __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>, {
    get(target, prop: string) {
      if (!(prop in target)) target[prop] = make(String(prop));
      return target[prop];
    },
  });
};

/** String-tag mock for `react-native-svg` primitives. */
export const mockSvgTags = () => ({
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
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Mask: 'Mask',
  Pattern: 'Pattern',
});

export const mockIconView = () => {
  const MockIcon = ({ name }: { name: string }) =>
    React.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
};

export const mockIconText = () => {
  const MockIcon = ({ name }: { name: string }) => React.createElement(Text, null, name);
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
};

export const mockIconFallbackView = () => {
  const MockIcon = ({ name }: { name: string }) =>
    React.createElement(View, { testID: `fallback-icon-${name}` }, React.createElement(Text, null, name));
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
};

export const mockIconTestIdText = () => {
  const MockIcon = ({ name }: { name: string }) =>
    React.createElement(Text, { testID: `icon-${name}` }, name);
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
};

export const mockAudioProxy = () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return {
    sfx: () => undefined,
    music: band,
    band,
    setMusicEnabled: () => undefined,
    setSfxOverride: () => undefined,
  };
};

export const mockFighterView = (withSize = false) => ({
  FighterAvatar: ({
    testID,
    character,
    size,
    hasShield,
  }: {
    testID?: string;
    character: string;
    size?: number;
    hasShield?: boolean;
  }) =>
    React.createElement(View, {
      testID,
      ...(hasShield !== undefined ? { hasShield: Boolean(hasShield) } : {}),
      ...(withSize ? { style: size ? { width: size, height: size } : undefined } : {}),
      accessibilityLabel: `fighter-avatar-${character}`,
    }),
});

export const mockWeaponView = (mode: 'name' | 'id' | 'sized' | 'text' = 'name') => ({
  WeaponAvatar: ({ testID, weapon, size }: { testID?: string; weapon?: { id?: string; name?: string }; size?: number }) =>
    mode === 'text'
      ? React.createElement(Text, { testID }, weapon?.name ?? 'weapon')
      : React.createElement(View, {
          testID,
          ...(mode === 'sized' ? { style: size ? { width: size, height: size } : undefined } : {}),
          accessibilityLabel: `weapon-avatar-${mode === 'id' ? (weapon?.id ?? 'weapon') : (weapon?.name ?? 'weapon')}`,
        }),
});

export const mockEnemyView = (mode: 'name' | 'sized' | 'text' = 'name') => ({
  EnemyAvatar: ({ testID, enemy, size }: { testID?: string; enemy?: { name?: string }; size?: number }) =>
    mode === 'text'
      ? React.createElement(Text, { testID }, enemy?.name ?? 'foe')
      : React.createElement(View, {
          testID,
          ...(mode === 'sized' ? { style: size ? { width: size, height: size } : undefined } : {}),
          accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}`,
        }),
});

export const mockAsyncStorage = () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
});

export const mockSafeAreaContext = (
  insets = { top: 0, right: 0, bottom: 0, left: 0 },
  withComponents = false
) => ({
  useSafeAreaInsets: () => insets,
  SafeAreaInsetsContext: React.createContext(insets),
  ...(withComponents
    ? { SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children, SafeAreaView: View }
    : {}),
});

export interface MockCanvasCtx {
  ctx: CanvasRenderingContext2D;
  calls: Record<string, number>;
  strokeStyles: string[];
  fillStyles: string[];
}

export function createMockCanvasContext(): MockCanvasCtx {
  const calls: Record<string, number> = {};
  const strokeStyles: string[] = [];
  const fillStyles: string[] = [];
  const bump = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
  };
  let currentStroke = '';
  let currentFill = '';
  const mock: Record<string, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    get strokeStyle() { return currentStroke; },
    set strokeStyle(v: string) { currentStroke = v; strokeStyles.push(v); },
    get fillStyle() { return currentFill; },
    set fillStyle(v: string) { currentFill = v; fillStyles.push(v); },
  };
  for (const fn of [
    'clearRect', 'save', 'restore', 'translate', 'rotate', 'scale', 'setTransform',
    'beginPath', 'closePath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo',
    'arc', 'ellipse', 'rect', 'fill', 'stroke', 'fillRect', 'strokeRect', 'setLineDash',
    'drawImage', 'clip',
  ]) {
    mock[fn] = jest.fn(() => bump(fn));
  }
  mock.createRadialGradient = jest.fn(() => {
    bump('createRadialGradient');
    return { addColorStop: jest.fn() };
  });
  mock.createLinearGradient = jest.fn(() => {
    bump('createLinearGradient');
    return { addColorStop: jest.fn() };
  });
  return { ctx: mock as unknown as CanvasRenderingContext2D, calls, strokeStyles, fillStyles };
}

export function createMockAudioContext(sampleRate = 44100): BaseAudioContext {
  const mkParam = (initial = 0) => {
    const p = {
      value: initial,
      setValueAtTime: jest.fn((v: number) => { p.value = v; }),
      linearRampToValueAtTime: jest.fn(),
      exponentialRampToValueAtTime: jest.fn(),
      setTargetAtTime: jest.fn(),
      cancelScheduledValues: jest.fn(),
    };
    return p;
  };
  const mkNode = (extra: Record<string, unknown> = {}) => ({
    connect: jest.fn((dest: unknown) => dest),
    disconnect: jest.fn(),
    ...extra,
  });
  return {
    sampleRate,
    currentTime: 1,
    state: 'running',
    destination: { channelCount: 2, connect: jest.fn() },
    createGain: jest.fn(() =>
      mkNode({ gain: mkParam(1), channelCount: 2, channelCountMode: 'max', channelInterpretation: 'speakers' })
    ),
    createBiquadFilter: jest.fn(() =>
      mkNode({ type: 'lowpass', frequency: mkParam(1000), Q: mkParam(0.7), gain: mkParam(0) })
    ),
    createDynamicsCompressor: jest.fn(() =>
      mkNode({ threshold: mkParam(-6), knee: mkParam(2), ratio: mkParam(20), attack: mkParam(0.001), release: mkParam(0.09) })
    ),
    createWaveShaper: jest.fn(() => mkNode({ curve: null, oversample: 'none' })),
    createConvolver: jest.fn(() => mkNode({ buffer: null })),
    createDelay: jest.fn(() => mkNode({ delayTime: mkParam(0) })),
    createStereoPanner: jest.fn(() => mkNode({ pan: mkParam(0) })),
    createPeriodicWave: jest.fn(() => ({})),
    createBuffer: jest.fn((_ch: number, len: number) => ({ length: len, getChannelData: () => new Float32Array(len) })),
    createBufferSource: jest.fn(() => mkNode({ buffer: null, loop: false, playbackRate: mkParam(1), start: jest.fn(), stop: jest.fn() })),
    createOscillator: jest.fn(() => mkNode({ type: 'sine', frequency: mkParam(440), detune: mkParam(0), setPeriodicWave: jest.fn(), start: jest.fn(), stop: jest.fn() })),
  } as unknown as BaseAudioContext;
}

export const mockIconSimpleText = () => {
  const MockIcon = ({ name, testID }: { name: string; testID?: string }) =>
    React.createElement(Text, { testID }, name);
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
};

export const mockFighterText = () => ({
  FighterAvatar: ({ testID, character }: { testID?: string; character: string | { name: string } }) =>
    React.createElement(Text, { testID }, typeof character === 'string' ? character : character.name),
});

export const mockAudioSpies = () => ({
  sfx: jest.fn(),
  music: { play: jest.fn(), stop: jest.fn() },
  band: {
    play: jest.fn(), stop: jest.fn(), halt: jest.fn(), cue: jest.fn(),
    select: jest.fn(), deselect: jest.fn(), payout: jest.fn(), evolve: jest.fn(),
    devolve: jest.fn(), audition: jest.fn(), auditionEvolution: jest.fn(),
    storyBeat: jest.fn(), slowMoDefeat: jest.fn(), finale: jest.fn(), setMood: jest.fn(),
    gridMs: 60, inFight: false,
  },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
});
