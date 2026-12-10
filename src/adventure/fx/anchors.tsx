/**
 * Anchors: named places on the fight screen (the foe, the hearts, a weapon on
 * the belt, a card slot…) that the effects aim at.
 *
 * A HUD part wraps itself in <Anchor name="coins">. The registry measures
 * every anchor against the stage (so the numbers hold on any screen size) and
 * lets the stage make one jump ("bump") when something lands on it.
 *
 * `name === 'foe'` skips `Anchor.jump` by default so
 * `EnemyAvatar` is the single transform owner of hitstop squash/recoil, and
 * every anchor respects `useReducedMotion`, `quiet`, and `fxClock.slow`.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAppActive } from '@/hooks/useAppActive';
import { EASE, MS, SPRING } from '@/utils/motion';
import { fxClock, fxMs } from './clock';
import type { AnchorName, Rect } from './types';

type Node = View | null;
type Measurable = {
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
};

export interface Anchors {
  /** A stable ref callback for the View at this place */
  ref: (name: AnchorName) => (node: Node) => void;
  /** The stage itself: every rect is measured against it */
  rootRef: (node: Node) => void;
  /** Where the place is right now, in stage coordinates (null until it has been measured) */
  rect: (name: AnchorName) => Rect | null;
  /** Measure an anchor's live window coordinates directly from its mounted View (null if unmounted/hidden). */
  measureLive?: (
    name: AnchorName
  ) => Promise<{ x: number; y: number; width: number; height: number } | null>;
  /** Measure everything again soon (cheap: at most once per frame) */
  measure: () => void;
  /** Make the HUD part at this place jump */
  bump: (name: AnchorName) => void;
  /** Hear about bumps of a place; returns the unsubscribe */
  onBump: (name: AnchorName, fn: () => void) => () => void;
}

const windowRect = (node: Measurable, cb: (r: Rect) => void) => {
  if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
    if ('isConnected' in node && !(node as { isConnected?: boolean }).isConnected) return;
    const b = node.getBoundingClientRect();
    if (Number.isFinite(b.left) && Number.isFinite(b.top) && b.width > 0 && b.height > 0) {
      cb({ x: b.left, y: b.top, w: b.width, h: b.height });
    }
    return;
  }
  node.measureInWindow?.((x, y, w, h) => {
    if (Number.isFinite(x) && Number.isFinite(y) && w > 0 && h > 0) cb({ x, y, w, h });
  });
};

export const useAnchors = (): Anchors => {
  const nodes = useRef(new Map<string, Measurable>());
  const rects = useRef(new Map<string, Rect>());
  const refs = useRef(new Map<string, (node: Node) => void>());
  const listeners = useRef(new Map<string, Set<() => void>>());
  const root = useRef<Measurable | null>(null);
  const queued = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleQueued = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (queued.current) clearTimeout(queued.current);
    if (settleQueued.current) clearTimeout(settleQueued.current);
  }, []);

  const anchors = useMemo<Anchors>(() => {
    const runMeasure = () => {
      const stage = root.current;
      if (!stage) return;
      windowRect(stage, origin => {
        // On Web, when an ancestor applies CSS `transform: scale(s)` (e.g. scaled preview modals),
        // `getBoundingClientRect()` returns scaled screen pixels while layout & `FxStage` coordinates
        // live in unscaled stage space (`offsetWidth` × `offsetHeight`). Divide out the CSS scale so
        // anchors stay 0.0px pixel-aligned with cards at any preview zoom.
        const domStage = stage as unknown as { offsetWidth?: number; offsetHeight?: number };
        const scaleX =
          Platform.OS === 'web' &&
          typeof domStage.offsetWidth === 'number' &&
          domStage.offsetWidth > 0 &&
          origin.w > 0
            ? origin.w / domStage.offsetWidth
            : 1;
        const scaleY =
          Platform.OS === 'web' &&
          typeof domStage.offsetHeight === 'number' &&
          domStage.offsetHeight > 0 &&
          origin.h > 0
            ? origin.h / domStage.offsetHeight
            : 1;
        for (const [name, node] of nodes.current) {
          windowRect(node, r =>
            rects.current.set(name, {
              x: (r.x - origin.x) / scaleX,
              y: (r.y - origin.y) / scaleY,
              w: r.w / scaleX,
              h: r.h / scaleY,
            }),
          );
        }
      });
    };
    const measureNow = () => {
      queued.current = null;
      runMeasure();
    };
    const measureSettled = () => {
      settleQueued.current = null;
      runMeasure();
    };
    const measure = () => {
      if (!queued.current) queued.current = setTimeout(measureNow, 16);
      if (settleQueued.current) clearTimeout(settleQueued.current);
      settleQueued.current = setTimeout(measureSettled, 250);
    };
    return {
      ref: name => {
        let fn = refs.current.get(name);
        if (!fn) {
          fn = node => {
            const m = node as unknown as Measurable | null;
            const prev = nodes.current.get(name) ?? null;
            if (prev === m) return;
            // Keep the last rect if a slot briefly detaches until the new one is measured
            if (m) nodes.current.set(name, m);
            else nodes.current.delete(name);
            measure();
          };
          refs.current.set(name, fn);
        }
        return fn;
      },
      rootRef: node => {
        root.current = node as unknown as Measurable | null;
        measure();
      },
      rect: name => rects.current.get(name) ?? null,
      measureLive: async name => {
        const node = nodes.current.get(name);
        if (!node) return null;
        if (Platform.OS === 'web') {
          if ('isConnected' in node && !(node as { isConnected?: boolean }).isConnected) {
            return null;
          }
          if (typeof node.getBoundingClientRect === 'function') {
            const b = node.getBoundingClientRect();
            if (Number.isFinite(b.left) && Number.isFinite(b.top) && b.width > 0 && b.height > 0) {
              return { x: b.left, y: b.top, width: b.width, height: b.height };
            }
            return null;
          }
        }
        if (typeof node.measureInWindow === 'function') {
          return new Promise<{ x: number; y: number; width: number; height: number } | null>(resolve => {
            try {
              node.measureInWindow!((x, y, width, height) => {
                if (Number.isFinite(x) && Number.isFinite(y) && width > 0 && height > 0) {
                  resolve({ x, y, width, height });
                } else {
                  resolve(null);
                }
              });
            } catch {
              resolve(null);
            }
          });
        }
        return null;
      },
      measure,
      bump: name => listeners.current.get(name)?.forEach(fn => fn()),
      onBump: (name, fn) => {
        const set = listeners.current.get(name) ?? new Set();
        set.add(fn);
        listeners.current.set(name, set);
        return () => {
          set.delete(fn);
        };
      },
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const win = window;
    const onOrient = () => anchors.measure();
    const hasWinListeners = typeof win.addEventListener === 'function' && typeof win.removeEventListener === 'function';
    if (hasWinListeners) {
      win.addEventListener('orientationchange', onOrient, { passive: true });
    }
    const vv = win.visualViewport;
    const hasVvListeners = typeof vv?.addEventListener === 'function' && typeof vv?.removeEventListener === 'function';
    if (hasVvListeners) {
      vv.addEventListener('resize', onOrient, { passive: true });
    }
    return () => {
      if (hasWinListeners && typeof win.removeEventListener === 'function') {
        win.removeEventListener('orientationchange', onOrient);
      }
      if (hasVvListeners && typeof vv?.removeEventListener === 'function') {
        vv.removeEventListener('resize', onOrient);
      }
    };
  }, [anchors]);

  return anchors;
};

interface AnchorsConfig {
  quiet: boolean;
  skipFoeJump: boolean;
}

const DEFAULT_ANCHORS_CONFIG: AnchorsConfig = { quiet: false, skipFoeJump: true };

const AnchorsContext = createContext<Anchors | null>(null);
const AnchorsConfigContext = createContext<AnchorsConfig>(DEFAULT_ANCHORS_CONFIG);

export interface AnchorsProviderProps {
  value: Anchors | null;
  /** Suppresses HUD anchor jump animations when Effects are off. */
  quiet?: boolean;
  /** Skip `Anchor.jump` on `name === 'foe'` so `EnemyAvatar` owns hitstop. Defaults true. */
  skipFoeJump?: boolean;
  children?: React.ReactNode;
}

export const AnchorsProvider: React.FC<AnchorsProviderProps> = ({
  value,
  quiet = false,
  skipFoeJump = true,
  children,
}) => {
  const config = useMemo<AnchorsConfig>(() => ({ quiet, skipFoeJump }), [quiet, skipFoeJump]);
  return (
    <AnchorsContext.Provider value={value}>
      <AnchorsConfigContext.Provider value={config}>{children}</AnchorsConfigContext.Provider>
    </AnchorsContext.Provider>
  );
};

export const useAnchorsContext = (): Anchors | null => useContext(AnchorsContext);

/** Run `fn` whenever the place called `name` is bumped. */
export const useBump = (name: AnchorName, fn: () => void) => {
  const anchors = useAnchorsContext();
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => anchors?.onBump(name, () => latest.current()), [anchors, name]);
};

/** Pure predicate for whether an anchor should skip its scale jump. */
export const shouldSkipAnchorJump = (
  name: AnchorName,
  opts: { skipFoeJump?: boolean; quiet?: boolean; reducedMotion?: boolean } = {}
): boolean => {
  if (opts.quiet || opts.reducedMotion) return true;
  if (name === 'foe' && opts.skipFoeJump !== false) return true;
  return false;
};

/**
 * A place the effects can aim at. Its children jump when something lands on
 * it. Outside a fight (no provider) it is a plain View.
 */
export const Anchor: React.FC<{
  name: AnchorName;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  testID?: string;
  /** Skip scale jump on `name === 'foe'` so EnemyAvatar owns hitstop. Defaults true. */
  skipFoeJump?: boolean;
  /** Suppress scale jump when Effects are off. */
  quiet?: boolean;
}> = ({ name, style, children, testID, skipFoeJump, quiet }) => {
  const anchors = useAnchorsContext();
  const config = useContext(AnchorsConfigContext);
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const effectiveSkipFoe = skipFoeJump ?? config.skipFoeJump;
  const effectiveQuiet = quiet ?? config.quiet;
  const skip =
    !appActive ||
    shouldSkipAnchorJump(name, {
      skipFoeJump: effectiveSkipFoe,
      quiet: effectiveQuiet,
      reducedMotion: Boolean(reducedMotion),
    });

  useEffect(() => {
    if (skip) {
      cancelAnimation(scale);
      scale.value = 1;
    }
    return () => cancelAnimation(scale);
  }, [skip, scale]);

  const jump = useCallback(() => {
    if (skip) return;
    cancelAnimation(scale);
    const settle =
      fxClock.slow > 1
        ? withTiming(1, { duration: fxMs(MS.quick), easing: EASE.enterSoft })
        : withSpring(1, SPRING.lively);
    scale.value = withSequence(
      withTiming(1.28, { duration: fxMs(70), easing: EASE.ui }),
      settle
    );
  }, [skip, scale]);

  useBump(name, jump);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <View ref={anchors?.ref(name)} collapsable={false} style={style} testID={testID} onLayout={anchors?.measure}>
      <Animated.View style={st}>{children}</Animated.View>
    </View>
  );
};
