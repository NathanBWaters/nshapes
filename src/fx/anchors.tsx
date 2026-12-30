/** Named fight screen anchors measured in stage coordinates with spring jump bumps. */
import React,{ createContext,useCallback,useContext,useEffect,useMemo,useRef } from 'react';
import { Platform,View,type StyleProp,type ViewStyle } from 'react-native';
import Animated,{ cancelAnimation,useSharedValue,withSequence,withSpring,withTiming } from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CURVE,EASE,MS,SCALE,SPRING,cssBezier } from '@/utils/motion';
import { fxClock,fxMs } from './clock';
import { useScaleStyle } from './fxShared';
import type { AnchorName,Rect } from './types';

type Node = View | null;
type Measurable = {
  isConnected?: boolean; offsetWidth?: number; offsetHeight?: number;
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
};

export interface Anchors {
  ref: (name: AnchorName) => (node: Node) => void;
  rootRef: (node: Node) => void;
  rect: (name: AnchorName) => Rect | null;
  measureLive?: (name: AnchorName) => Promise<{ x: number; y: number; width: number; height: number } | null>;
  measure: () => void;
  bump: (name: AnchorName) => void;
  onBump: (name: AnchorName, fn: () => void) => () => void;
}

const isValidBox = (x: number, y: number, w: number, h: number): boolean => Number.isFinite(x) && Number.isFinite(y) && w > 0 && h > 0;

const windowRect = (node: Measurable, cb: (r: Rect) => void) => {
  if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
    if ('isConnected' in node && !node.isConnected) return;
    const b = node.getBoundingClientRect();
    if (isValidBox(b.left, b.top, b.width, b.height)) cb({ x: b.left, y: b.top, w: b.width, h: b.height });
    return;
  }
  node.measureInWindow?.((x, y, w, h) => { if (isValidBox(x, y, w, h)) cb({ x, y, w, h }); });
};

export const useAnchors = (): Anchors => {
  const nodes = useRef(new Map<string, Measurable>()), rects = useRef(new Map<string, Rect>());
  const refs = useRef(new Map<string, (node: Node) => void>()), listeners = useRef(new Map<string, Set<() => void>>());
  const root = useRef<Measurable | null>(null);
  const queued = useRef<ReturnType<typeof setTimeout> | null>(null), settleQueued = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (queued.current) clearTimeout(queued.current); if (settleQueued.current) clearTimeout(settleQueued.current); }, []);

  const anchors = useMemo<Anchors>(() => {
    const runMeasure = () => {
      const stage = root.current;
      if (!stage) return;
      windowRect(stage, origin => {
        const sx = Platform.OS === 'web' && typeof stage.offsetWidth === 'number' && stage.offsetWidth > 0 && origin.w > 0 ? origin.w / stage.offsetWidth : 1;
        const sy = Platform.OS === 'web' && typeof stage.offsetHeight === 'number' && stage.offsetHeight > 0 && origin.h > 0 ? origin.h / stage.offsetHeight : 1;
        for (const [name, node] of nodes.current) {
          windowRect(node, r => rects.current.set(name, { x: (r.x - origin.x) / sx, y: (r.y - origin.y) / sy, w: r.w / sx, h: r.h / sy }));
        }
      });
    };
    const measure = () => {
      if (!queued.current) queued.current = setTimeout(() => { queued.current = null; runMeasure(); }, 16);
      if (settleQueued.current) clearTimeout(settleQueued.current);
      settleQueued.current = setTimeout(() => { settleQueued.current = null; runMeasure(); }, 250);
    };
    return {
      ref: name => {
        let fn = refs.current.get(name);
        if (!fn) {
          fn = node => {
            const m = node as unknown as Measurable | null;
            if ((nodes.current.get(name) ?? null) === m) return;
            if (m) nodes.current.set(name, m); else nodes.current.delete(name);
            measure();
          };
          refs.current.set(name, fn);
        }
        return fn;
      },
      rootRef: node => { root.current = node as unknown as Measurable | null; measure(); },
      rect: name => rects.current.get(name) ?? null,
      measureLive: async name => {
        const node = nodes.current.get(name);
        if (!node) return null;
        if (Platform.OS === 'web') {
          if (('isConnected' in node && !node.isConnected) || typeof node.getBoundingClientRect !== 'function') return null;
          const b = node.getBoundingClientRect();
          return isValidBox(b.left, b.top, b.width, b.height) ? { x: b.left, y: b.top, width: b.width, height: b.height } : null;
        }
        if (typeof node.measureInWindow !== 'function') return null;
        return new Promise(resolve => {
          try { node.measureInWindow!((x, y, width, height) => resolve(isValidBox(x, y, width, height) ? { x, y, width, height } : null)); }
          catch { resolve(null); }
        });
      },
      measure,
      bump: name => listeners.current.get(name)?.forEach(fn => fn()),
      onBump: (name, fn) => {
        const set = listeners.current.get(name) ?? new Set();
        set.add(fn); listeners.current.set(name, set);
        return () => { set.delete(fn); };
      },
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onOrient = () => anchors.measure(), vv = window.visualViewport;
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('orientationchange', onOrient, { passive: true });
      window.addEventListener('resize', onOrient, { passive: true });
    }
    if (typeof vv?.addEventListener === 'function') vv.addEventListener('resize', onOrient, { passive: true });
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('orientationchange', onOrient);
        window.removeEventListener('resize', onOrient);
      }
      if (typeof vv?.removeEventListener === 'function') vv.removeEventListener('resize', onOrient);
    };
  }, [anchors]);
  return anchors;
};

interface AnchorsConfig { quiet: boolean; skipFoeJump: boolean }
const AnchorsContext = createContext<Anchors | null>(null);
const AnchorsConfigContext = createContext<AnchorsConfig>({ quiet: false, skipFoeJump: true });

export interface AnchorsProviderProps { value: Anchors | null; quiet?: boolean; skipFoeJump?: boolean; children?: React.ReactNode }

export const AnchorsProvider: React.FC<AnchorsProviderProps> = ({ value, quiet = false, skipFoeJump = true, children }) => {
  const config = useMemo<AnchorsConfig>(() => ({ quiet, skipFoeJump }), [quiet, skipFoeJump]);
  return <AnchorsContext.Provider value={value}><AnchorsConfigContext.Provider value={config}>{children}</AnchorsConfigContext.Provider></AnchorsContext.Provider>;
};

export const useAnchorsContext = (): Anchors | null => useContext(AnchorsContext);

export const useBump = (name: AnchorName, fn: () => void) => {
  const anchors = useAnchorsContext(), latest = useRef(fn);
  latest.current = fn;
  useEffect(() => anchors?.onBump(name, () => latest.current()), [anchors, name]);
};

export const shouldSkipAnchorJump = (name: AnchorName, opts: { skipFoeJump?: boolean; quiet?: boolean; reducedMotion?: boolean } = {}): boolean =>
  Boolean(opts.quiet || opts.reducedMotion || (name === 'foe' && opts.skipFoeJump !== false));

type AnchorProps = {
  name: AnchorName; style?: StyleProp<ViewStyle>; children?: React.ReactNode; testID?: string; skipFoeJump?: boolean; quiet?: boolean;
};

type WebAnimatableView = View & {
  animate?: (keyframes: Keyframe[], options?: KeyframeAnimationOptions) => Animation;
};

const AnchorWeb: React.FC<AnchorProps> = ({ name, style, children, testID, skipFoeJump, quiet }) => {
  const anchors = useAnchorsContext(), config = useContext(AnchorsConfigContext);
  const appActive = useAppActive(), reducedMotion = useReducedMotion();
  const animRef = useRef<WebAnimatableView | null>(null);
  const activeAnimRef = useRef<Animation | null>(null);
  const skip = !appActive || shouldSkipAnchorJump(name, { skipFoeJump: skipFoeJump ?? config.skipFoeJump, quiet: quiet ?? config.quiet, reducedMotion: Boolean(reducedMotion) });

  useEffect(() => {
    if (skip && activeAnimRef.current) {
      try { activeAnimRef.current.cancel(); } catch { /* noop */ }
      activeAnimRef.current = null;
    }
    return () => {
      if (activeAnimRef.current) {
        try { activeAnimRef.current.cancel(); } catch { /* noop */ }
        activeAnimRef.current = null;
      }
    };
  }, [skip]);

  const jump = useCallback(() => {
    if (skip) return;
    const el = animRef.current;
    if (!el || typeof el.animate !== 'function') return;
    if (activeAnimRef.current) {
      try { activeAnimRef.current.cancel(); } catch { /* noop */ }
    }
    const dur = Math.max(90, fxMs(70 + MS.quick));
    try {
      activeAnimRef.current = el.animate(
        [
          { transform: 'scale(1)' },
          { transform: `scale(${SCALE.reward})`, offset: 0.24 },
          { transform: 'scale(0.97)', offset: 0.68 },
          { transform: 'scale(1)' },
        ],
        { duration: dur, easing: cssBezier(CURVE.enterSoft), fill: 'none' },
      );
    } catch { /* ignore headless fallback */ }
  }, [skip]);

  useBump(name, jump);
  return <View ref={anchors?.ref(name)} collapsable={false} style={style} testID={testID} onLayout={anchors?.measure}><View ref={animRef}>{children}</View></View>;
};

const AnchorNative: React.FC<AnchorProps> = ({ name, style, children, testID, skipFoeJump, quiet }) => {
  const anchors = useAnchorsContext(), config = useContext(AnchorsConfigContext);
  const appActive = useAppActive(), reducedMotion = useReducedMotion(), scale = useSharedValue(1);
  const skip = !appActive || shouldSkipAnchorJump(name, { skipFoeJump: skipFoeJump ?? config.skipFoeJump, quiet: quiet ?? config.quiet, reducedMotion: Boolean(reducedMotion) });

  useEffect(() => {
    if (skip) { cancelAnimation(scale); scale.value = 1; }
    return () => cancelAnimation(scale);
  }, [skip, scale]);

  const jump = useCallback(() => {
    if (skip) return;
    cancelAnimation(scale);
    const settle = fxClock.slow > 1 ? withTiming(1, { duration: fxMs(MS.quick), easing: EASE.enterSoft }) : withSpring(1, SPRING.lively);
    scale.value = withSequence(withTiming(SCALE.reward, { duration: fxMs(Math.round(MS.feedback * 0.6)), easing: EASE.enter }), settle);
  }, [skip, scale]);

  useBump(name, jump);
  const st = useScaleStyle(scale);
  return <View ref={anchors?.ref(name)} collapsable={false} style={style} testID={testID} onLayout={anchors?.measure}><Animated.View style={st}>{children}</Animated.View></View>;
};

export const Anchor: React.FC<AnchorProps> = Platform.OS === 'web' ? AnchorWeb : AnchorNative;
