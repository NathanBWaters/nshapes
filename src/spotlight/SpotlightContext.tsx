/**
 * Spotlight Coach Provider — Powered by `guideway`'s pure tour state machine
 * (`tourReducer`, `createTourState`, `TourDefinition`, `StepDefinition`).
 *
 * Extends `guideway` cleanly for NShapes' exact requirements:
 * - Per-step `interaction: 'pause' | 'tap-target'` (real 4-band click-through + animated hand)
 * - Fixed-corner character speaker (`combat-top-left` when board is out, `menu-bottom-right` in menus)
 * - Smart gating & missing-optional-step skipping so no player is ever trapped
 * - Portal-host stack so spotlights render cleanly ABOVE React Native `<Modal>` sheets
 * - Cross-platform measurement (Web `getBoundingClientRect` + Native `measureInWindow`)
 * - Shared MMKV persistence (`SpotlightStorage`) + global "Exit All Tutorials" toggle
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Platform, useWindowDimensions, type FlatList, type ScrollView, type View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import {
  createTourState,
  tourReducer,
  type StepDefinition,
  type TourDefinition,
  type TourState,
} from 'guideway';
import type { CharacterName } from '@/types';
import { sfx } from '@/audio';
import { SPOTLIGHT_BY_ID, SPOTLIGHT_CATALOG } from './catalog';
import { intersectRect } from './geometry';
import { SpotlightStorage } from './storage';
import type {
  SpeakerPlacement,
  SpotlightPersistedState,
  SpotlightStepSpec,
  SpotlightTargetEntry,
  SpotlightTourSpec,
  TargetRect,
  TriggerTourOptions,
} from './types';

type MeasurableNode = {
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
  measureLayout?: (
    relativeTo: unknown,
    onSuccess: (x: number, y: number, w: number, h: number) => void,
    onFail?: () => void
  ) => void;
};

type WebElementLike = MeasurableNode & {
  parentElement?: WebElementLike | null;
  scrollTop?: number;
  scrollLeft?: number;
  scrollHeight?: number;
  clientHeight?: number;
  scrollWidth?: number;
  clientWidth?: number;
  isConnected?: boolean;
  scrollIntoView?: (arg?: ScrollIntoViewOptions) => void;
};

const MIN_VISIBLE_TARGET_PX = 8;
/** Slim progress bars (e.g. Pounce-Bloop's 4–6px inactivity meter) are valid when their full height is visible. */
const MIN_RAW_THIN_TARGET_PX = 2;
/** Hard cap on automatic retry attempts per tour in a session if measurement keeps failing. */
const MAX_AUTO_MEASURE_FAILS_PER_SESSION = 2;
const SETTLE_INTERVAL_MS = 80;
const SETTLE_MAX_MS = 640;

const isClippingOverflow = (val: string | undefined): boolean =>
  val === 'hidden' || val === 'auto' || val === 'scroll' || val === 'clip';

const isScrollableOverflow = (val: string | undefined): boolean =>
  val === 'auto' || val === 'scroll';

/** Clip a raw window rect against the Web viewport and any clipping ancestor (`overflow: hidden|auto|scroll|clip`). */
function clipRectToWebViewportAndAncestors(
  rawRect: TargetRect,
  node: WebElementLike | null | undefined
): TargetRect | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return rawRect;
  }

  let visible: TargetRect = rawRect;

  if (window.innerWidth > 0 && window.innerHeight > 0) {
    const vp = intersectRect(visible, {
      x: 0,
      y: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    });
    if (!vp) return null;
    visible = vp;
  }

  if (
    node &&
    typeof window.getComputedStyle === 'function' &&
    typeof document !== 'undefined' &&
    'parentElement' in node
  ) {
    let parent = node.parentElement ?? null;
    while (
      parent &&
      (parent as unknown) !== document.body &&
      (parent as unknown) !== document.documentElement
    ) {
      try {
        const cs = window.getComputedStyle(parent as unknown as Element);
        const clipX = isClippingOverflow(cs.overflowX) || isClippingOverflow(cs.overflow);
        const clipY = isClippingOverflow(cs.overflowY) || isClippingOverflow(cs.overflow);
        if ((clipX || clipY) && typeof parent.getBoundingClientRect === 'function') {
          const pb = parent.getBoundingClientRect();
          if (pb.width <= 0 || pb.height <= 0) return null;
          const clipBox: TargetRect = {
            x: clipX ? pb.left : visible.x,
            y: clipY ? pb.top : visible.y,
            width: clipX ? pb.width : visible.width,
            height: clipY ? pb.height : visible.height,
          };
          const next = intersectRect(visible, clipBox);
          if (!next) return null;
          visible = next;
        }
      } catch {
        // Ignore non-Element host nodes in synthetic environments
        break;
      }
      parent = parent.parentElement ?? null;
    }
  }

  const minVisibleW = Math.min(MIN_VISIBLE_TARGET_PX, rawRect.width);
  const minVisibleH = Math.min(MIN_VISIBLE_TARGET_PX, rawRect.height);
  if (
    visible.width < MIN_RAW_THIN_TARGET_PX ||
    visible.height < MIN_RAW_THIN_TARGET_PX ||
    visible.width < minVisibleW ||
    visible.height < minVisibleH
  ) {
    return null;
  }
  return visible;
}

/** Measure a registered target's raw window rect before Web ancestor clipping. */
async function measureRawSpotlightEntry(
  entry: SpotlightTargetEntry | undefined,
  androidTopOffset = 0
): Promise<{ rect: TargetRect; node: WebElementLike | null } | null> {
  if (!entry) return null;
  const node = (entry.ref.current as unknown as WebElementLike | null | undefined) ?? null;

  if (typeof entry.measure === 'function') {
    try {
      const r = await entry.measure();
      if (r && Number.isFinite(r.x) && Number.isFinite(r.y) && r.width > 0 && r.height > 0) {
        return { rect: r, node: null };
      }
      return null;
    } catch {
      return null;
    }
  }

  if (!node) return null;

  if (Platform.OS === 'web') {
    if ('isConnected' in node && node.isConnected === false) return null;
    if (typeof node.getBoundingClientRect === 'function') {
      const b = node.getBoundingClientRect();
      if (Number.isFinite(b.left) && Number.isFinite(b.top) && b.width > 0 && b.height > 0) {
        return {
          rect: { x: b.left, y: b.top, width: b.width, height: b.height },
          node,
        };
      }
      return null;
    }
  }

  if (typeof node.measureInWindow === 'function') {
    return new Promise<{ rect: TargetRect; node: WebElementLike | null } | null>(resolve => {
      let settled = false;
      const done = (val: { rect: TargetRect; node: WebElementLike | null } | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(guardTimer);
        resolve(val);
      };
      const guardTimer = setTimeout(() => done(null), 250);
      try {
        node.measureInWindow!((x, y, width, height) => {
          if (Number.isFinite(x) && Number.isFinite(y) && width > 0 && height > 0) {
            const adjustedY = Platform.OS === 'android' ? y + androidTopOffset : y;
            done({ rect: { x, y: adjustedY, width, height }, node });
          } else {
            done(null);
          }
        });
      } catch {
        done(null);
      }
    });
  }

  return null;
}

/** Measure a registered target in visible window coordinates across Web, iOS, Android, and Jest. */
export async function measureSpotlightEntry(
  entry: SpotlightTargetEntry | undefined,
  androidTopOffset = 0
): Promise<TargetRect | null> {
  const raw = await measureRawSpotlightEntry(entry, androidTopOffset);
  if (!raw) return null;
  return clipRectToWebViewportAndAncestors(raw.rect, raw.node);
}

/** Attempt to scroll an off-screen or clipped ScrollView target into view before measuring. */
async function maybeScrollEntryIntoView(
  entry: SpotlightTargetEntry | undefined,
  viewportHeight: number,
  androidTopOffset = 0
): Promise<boolean> {
  if (!entry) return false;

  const target = entry.ref.current as unknown as WebElementLike | null | undefined;
  const raw = await measureRawSpotlightEntry(entry, androidTopOffset);

  // Web DOM fast path: works even when `entry.scrollRef` was not passed by walking up to
  // any scrollable ancestor (`overflowY: auto|scroll`) and scrolling instantly (0ms drift!).
  if (
    Platform.OS === 'web' &&
    target &&
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof window.getComputedStyle === 'function'
  ) {
    let scrolledAny = false;
    let foundScrollableAncestor = false;
    let parent = target.parentElement ?? null;
    let curRect = raw?.rect ?? null;

    while (
      parent &&
      (parent as unknown) !== document.body &&
      (parent as unknown) !== document.documentElement
    ) {
      try {
        const cs = window.getComputedStyle(parent as unknown as Element);
        const canScrollY =
          isScrollableOverflow(cs.overflowY) &&
          typeof parent.scrollHeight === 'number' &&
          typeof parent.clientHeight === 'number' &&
          parent.scrollHeight > parent.clientHeight + 2;
        const canScrollX =
          isScrollableOverflow(cs.overflowX) &&
          typeof parent.scrollWidth === 'number' &&
          typeof parent.clientWidth === 'number' &&
          parent.scrollWidth > parent.clientWidth + 2;

        if ((canScrollY || canScrollX) && typeof parent.getBoundingClientRect === 'function') {
          foundScrollableAncestor = true;
          const sb = parent.getBoundingClientRect();
          if (curRect) {
            if (canScrollY && typeof parent.scrollTop === 'number') {
              const padY = Math.min(36, Math.round(sb.height * 0.14));
              const comfyTop = Math.max(sb.top + padY, 44);
              const comfyBottom = Math.min(sb.top + sb.height - padY, viewportHeight - 52);
              const needsY =
                curRect.y < comfyTop || curRect.y + curRect.height > comfyBottom;
              if (needsY) {
                const targetCenterY = curRect.y + curRect.height / 2;
                const containerCenterY = sb.top + sb.height / 2;
                const maxTop = Math.max(0, parent.scrollHeight! - parent.clientHeight!);
                const nextTop = Math.max(
                  0,
                  Math.min(maxTop, parent.scrollTop + (targetCenterY - containerCenterY))
                );
                if (Math.abs(nextTop - parent.scrollTop) >= 2) {
                  parent.scrollTop = nextTop;
                  scrolledAny = true;
                  if (typeof target.getBoundingClientRect === 'function') {
                    const nb = target.getBoundingClientRect();
                    curRect = { x: nb.left, y: nb.top, width: nb.width, height: nb.height };
                  }
                }
              }
            }
            if (canScrollX && typeof parent.scrollLeft === 'number') {
              const padX = Math.min(24, Math.round(sb.width * 0.1));
              const needsX =
                curRect.x < sb.left + padX || curRect.x + curRect.width > sb.left + sb.width - padX;
              if (needsX) {
                const targetCenterX = curRect.x + curRect.width / 2;
                const containerCenterX = sb.left + sb.width / 2;
                const maxLeft = Math.max(0, parent.scrollWidth! - parent.clientWidth!);
                const nextLeft = Math.max(
                  0,
                  Math.min(maxLeft, parent.scrollLeft + (targetCenterX - containerCenterX))
                );
                if (Math.abs(nextLeft - parent.scrollLeft) >= 2) {
                  parent.scrollLeft = nextLeft;
                  scrolledAny = true;
                  if (typeof target.getBoundingClientRect === 'function') {
                    const nb = target.getBoundingClientRect();
                    curRect = { x: nb.left, y: nb.top, width: nb.width, height: nb.height };
                  }
                }
              }
            }
          }
        }
      } catch {
        break;
      }
      parent = parent.parentElement ?? null;
    }

    if (scrolledAny) return true;

    // Fallback when target is outside the viewport and no inner scroll container handled it
    if (
      !foundScrollableAncestor &&
      curRect &&
      (curRect.y < 48 || curRect.y + curRect.height > viewportHeight - 64) &&
      typeof target.scrollIntoView === 'function'
    ) {
      try {
        target.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'center' });
        return true;
      } catch {
        try {
          target.scrollIntoView({ block: 'center' });
          return true;
        } catch {
          return false;
        }
      }
    }
    return false;
  }

  const scroller = entry.scrollRef?.current as
    | (ScrollView & {
        scrollTo?: (opts: { y: number; animated?: boolean }) => void;
        scrollToOffset?: (opts: { offset: number; animated?: boolean }) => void;
        getNativeScrollRef?: () => unknown;
        getScrollableNode?: () => unknown;
      })
    | (FlatList<unknown> & {
        scrollToOffset?: (opts: { offset: number; animated?: boolean }) => void;
      })
    | null
    | undefined;
  if (!scroller || !target) return false;

  const rect = raw?.rect ?? null;
  if (rect && rect.y >= 48 && rect.y + rect.height <= viewportHeight - 64) {
    // Already comfortably inside the viewport — zero scrolling needed!
    return false;
  }

  if (typeof target.measureLayout !== 'function') return false;
  const relativeTo =
    typeof (scroller as { getNativeScrollRef?: () => unknown }).getNativeScrollRef === 'function'
      ? (scroller as { getNativeScrollRef: () => unknown }).getNativeScrollRef()
      : typeof (scroller as { getScrollableNode?: () => unknown }).getScrollableNode === 'function'
        ? (scroller as { getScrollableNode: () => unknown }).getScrollableNode()
        : scroller;

  return new Promise<boolean>(resolve => {
    try {
      target.measureLayout!(
        relativeTo,
        (_x, top, _w, h) => {
          const desired = Math.max(0, top - (viewportHeight - h) / 2);
          if (typeof (scroller as { scrollTo?: (o: { y: number; animated?: boolean }) => void }).scrollTo === 'function') {
            (scroller as { scrollTo: (o: { y: number; animated?: boolean }) => void }).scrollTo({
              y: desired,
              animated: true,
            });
            resolve(true);
            return;
          }
          if (
            typeof (scroller as { scrollToOffset?: (o: { offset: number; animated?: boolean }) => void })
              .scrollToOffset === 'function'
          ) {
            (scroller as { scrollToOffset: (o: { offset: number; animated?: boolean }) => void }).scrollToOffset({
              offset: desired,
              animated: true,
            });
            resolve(true);
            return;
          }
          resolve(false);
        },
        () => resolve(false)
      );
    } catch {
      resolve(false);
    }
  });
}

/** Convert NShapes `SpotlightTourSpec` catalog into `guideway` `TourDefinition[]`. */
const toGuidewayTours = (specs: readonly SpotlightTourSpec[]): TourDefinition[] =>
  specs.map(spec => ({
    id: spec.id,
    steps: spec.steps.map<StepDefinition>(s => ({
      id: `${spec.id}::${s.stepId}`,
      title: s.title,
      body: s.body,
      cutout: s.cutout,
    })),
  }));

export interface ActiveSpotlightSession {
  tour: SpotlightTourSpec;
  step: SpotlightStepSpec;
  stepIndex: number;
  totalSteps: number;
  isFirst: boolean;
  isLast: boolean;
  speaker: CharacterName;
  speakerPosition: SpeakerPlacement;
  rect: TargetRect | null;
  /** True while we are waiting a beat for a target to measure (prevents flash at 0,0). */
  measuring: boolean;
}

export interface SpotlightContextValue {
  /** Persisted seen IDs + disabledAll flag. */
  persisted: SpotlightPersistedState;
  /** True when a spotlight guide is currently visible on screen. */
  isActive: boolean;
  /** Active tour + resolved step + measured target rect, or null. */
  session: ActiveSpotlightSession | null;
  /** Default speaking fighter (automatically kept in sync by Adventure / Spire). */
  speaker: CharacterName;
  setSpeaker: (fighter: CharacterName) => void;
  /** Whether automatic first-time spotlights are enabled in this route/session. */
  autoEnabled: boolean;
  setAutoEnabled: (enabled: boolean) => void;
  /** Trigger a tour by ID if unseen & smart-gated (or force-replay if `force: true`). */
  triggerTour: (tourId: string, options?: TriggerTourOptions) => boolean;
  /** Advance to the next step (or complete if on the last step). */
  next: () => void;
  /** Go back one step. */
  back: () => void;
  /** Skip the current tour (marks it seen so it won't auto-repeat). */
  skip: () => void;
  /** Exit all tutorials globally (persists `disabledAll = true`, recoverable in Settings). */
  exitAllTutorials: () => void;
  /** Stop the current tour immediately without marking seen (optionally scoped to `tourId`). */
  dismissTransient: (tourId?: string) => void;
  /** Re-enable or disable automatic guides globally. */
  setGuidesDisabled: (disabled: boolean) => void;
  /** Clear all seen guides and re-enable tutorials. */
  resetAllGuides: () => void;
  /** Mark a tour seen directly. */
  markSeen: (tourId: string) => void;
  /** Register / unregister a target element ref. */
  registerTarget: (entry: SpotlightTargetEntry) => void;
  unregisterTarget: (id: string, ref: React.RefObject<View | null>) => void;
  /** Check if a target ID is currently mounted. */
  hasTarget: (id: string) => boolean;
  /** Notify the active spotlight that the user interacted with target `id`. */
  notifyTargetActivated: (targetId: string) => void;
  /** Re-measure the current target immediately (e.g. after scroll or layout change). */
  remeasure: () => void;
  /** Portal host stack for rendering above open React Native `<Modal>` sheets. */
  registerPortalHost: (hostId: string) => void;
  unregisterPortalHost: (hostId: string) => void;
  activePortalHostId: string | null;
  /** Expose underlying guideway state for diagnostics/tests. */
  tourState: TourState;
}

const SpotlightContext = createContext<SpotlightContextValue | null>(null);

const GUIDEWAY_TOURS = toGuidewayTours(SPOTLIGHT_CATALOG);
const MEASURE_RETRY_DELAYS_MS = [0, 60, 140, 260];

export interface SpotlightProviderProps {
  children: React.ReactNode;
  /** Initial active fighter (defaults to Orange Tabby). */
  initialSpeaker?: CharacterName;
  /** Allow automatic spotlights to trigger (defaults to true). */
  initialAutoEnabled?: boolean;
  /** Render the overlay component injected from SpotlightOverlay (avoids circular import). */
  renderOverlay?: () => React.ReactNode;
}

export const SpotlightProvider: React.FC<SpotlightProviderProps> = ({
  children,
  initialSpeaker = 'Orange Tabby',
  initialAutoEnabled = true,
  renderOverlay,
}) => {
  const { width, height } = useWindowDimensions();
  const safeInsets = useContext(SafeAreaInsetsContext);
  const androidTopOffset = Platform.OS === 'android' ? (safeInsets?.top ?? 0) : 0;
  const androidTopOffsetRef = useRef(androidTopOffset);
  androidTopOffsetRef.current = androidTopOffset;
  const [tourState, dispatch] = useReducer(tourReducer, GUIDEWAY_TOURS, createTourState);
  const [persisted, setPersisted] = useState<SpotlightPersistedState>(() => SpotlightStorage.get());
  const [speaker, setSpeaker] = useState<CharacterName>(initialSpeaker);
  const [autoEnabled, setAutoEnabled] = useState<boolean>(initialAutoEnabled);
  const [sessionOverride, setSessionOverride] = useState<{
    speaker?: CharacterName;
    speakerPosition?: SpeakerPlacement;
    forced?: boolean;
  }>({});
  const [currentRect, setCurrentRect] = useState<TargetRect | null>(null);
  const [measuring, setMeasuring] = useState<boolean>(false);
  const [measureNonce, setMeasureNonce] = useState(0);
  const [targetsVersion, setTargetsVersion] = useState(0);
  const [portalStack, setPortalStack] = useState<string[]>([]);

  const targetsRef = useRef<Map<string, SpotlightTargetEntry[]>>(new Map());
  const hasShownStepRef = useRef<boolean>(false);
  /** Synchronous session latch of every non-forced tour already displayed (immune to async React state races). */
  const autoShownIdsRef = useRef<Set<string>>(new Set());
  /** Circuit breaker preventing unmeasurable targets from ever entering an infinite auto-trigger loop. */
  const failedAutoTargetsRef = useRef<
    Map<string, { targetRef: React.RefObject<View | null> | null; attempts: number }>
  >(new Map());
  /** Prevents same-tick double `triggerTour` before React commits `tourState`. */
  const pendingStartTourIdRef = useRef<string | null>(null);
  /** Tracks the last measured `tourId::stepIndex` so same-step remeasures don't flicker the overlay. */
  const lastMeasuredStepKeyRef = useRef<string>('');
  const tourStateRef = useRef(tourState);
  tourStateRef.current = tourState;
  const persistedRef = useRef(persisted);
  persistedRef.current = persisted;
  const autoEnabledRef = useRef(autoEnabled);
  autoEnabledRef.current = autoEnabled;
  const speakerRef = useRef(speaker);
  speakerRef.current = speaker;
  const sessionOverrideRef = useRef(sessionOverride);
  sessionOverrideRef.current = sessionOverride;

  const markTourSeenSync = useCallback((tourId: string) => {
    if (!tourId) return;
    autoShownIdsRef.current.add(tourId);
    failedAutoTargetsRef.current.delete(tourId);
    const updated = SpotlightStorage.markSeen(tourId);
    persistedRef.current = updated;
  }, []);

  const getActiveTarget = useCallback((id: string): SpotlightTargetEntry | undefined => {
    const stack = targetsRef.current.get(id);
    return stack && stack.length > 0 ? stack[stack.length - 1] : undefined;
  }, []);

  const hasActiveTarget = useCallback((id: string): boolean => {
    const stack = targetsRef.current.get(id);
    return Boolean(stack && stack.length > 0);
  }, []);

  // Keep persisted state synced across storage writes (SettingsSheet, reset, etc.)
  useEffect(
    () =>
      SpotlightStorage.subscribe(next => {
        persistedRef.current = next;
        for (const id of Array.from(autoShownIdsRef.current)) {
          if (!next.seenIds.includes(id)) {
            autoShownIdsRef.current.delete(id);
          }
        }
        if (next.seenIds.length === 0 && !next.disabledAll) {
          failedAutoTargetsRef.current.clear();
        }
        setPersisted(next);
      }),
    []
  );

  const activeTour = useMemo<SpotlightTourSpec | null>(() => {
    if (tourState.status !== 'active' || !tourState.activeTourId) return null;
    return SPOTLIGHT_BY_ID[tourState.activeTourId] ?? null;
  }, [tourState.status, tourState.activeTourId]);

  const activeStep = useMemo<SpotlightStepSpec | null>(() => {
    if (!activeTour || tourState.stepIndex < 0) return null;
    return activeTour.steps[tourState.stepIndex] ?? null;
  }, [activeTour, tourState.stepIndex]);

  const completeCurrentTour = useCallback(() => {
    const st = tourStateRef.current;
    const id = st.activeTourId;
    if (id) {
      if (hasShownStepRef.current) {
        markTourSeenSync(id);
      } else if (!sessionOverrideRef.current.forced) {
        const spec = SPOTLIGHT_BY_ID[id];
        const step = spec?.steps[st.stepIndex] ?? spec?.steps[0];
        const entry = step ? getActiveTarget(step.targetId) : undefined;
        const prev = failedAutoTargetsRef.current.get(id);
        failedAutoTargetsRef.current.set(id, {
          targetRef: entry?.ref ?? null,
          attempts: (prev?.attempts ?? 0) + 1,
        });
      }
    }
    pendingStartTourIdRef.current = null;
    lastMeasuredStepKeyRef.current = '';
    dispatch({ type: 'STOP' });
    setSessionOverride({});
    setCurrentRect(null);
    setMeasuring(false);
  }, [getActiveTarget, markTourSeenSync]);

  const next = useCallback(() => {
    const st = tourStateRef.current;
    if (st.status !== 'active' || !st.activeTourId) return;
    const spec = SPOTLIGHT_BY_ID[st.activeTourId];
    if (!spec) {
      pendingStartTourIdRef.current = null;
      lastMeasuredStepKeyRef.current = '';
      dispatch({ type: 'STOP' });
      setSessionOverride({});
      return;
    }
    sfx('click');

    const curStep = spec.steps[st.stepIndex];
    // For pause steps, jump directly over any unmounted optional follow-up steps so the
    // tour never flickers or lands on an invisible step; for tap-target steps, advance
    // sequentially so a target mounted by the tap gets its full retry window.
    if (curStep?.interaction !== 'tap-target') {
      let nextIdx = -1;
      for (let i = st.stepIndex + 1; i < spec.steps.length; i++) {
        const s = spec.steps[i];
        if (hasActiveTarget(s.targetId) || s.allowFloatingFallback || !s.optional) {
          nextIdx = i;
          break;
        }
      }
      if (nextIdx < 0) {
        markTourSeenSync(spec.id);
        pendingStartTourIdRef.current = null;
        lastMeasuredStepKeyRef.current = '';
        dispatch({ type: 'STOP' });
        setSessionOverride({});
        setCurrentRect(null);
        setMeasuring(false);
        return;
      }
      if (nextIdx !== st.stepIndex + 1) {
        dispatch({ type: 'GOTO', stepId: `${spec.id}::${spec.steps[nextIdx].stepId}` });
        return;
      }
    }

    if (st.stepIndex >= spec.steps.length - 1) {
      markTourSeenSync(spec.id);
      pendingStartTourIdRef.current = null;
      lastMeasuredStepKeyRef.current = '';
      dispatch({ type: 'NEXT' });
      setSessionOverride({});
      setCurrentRect(null);
      setMeasuring(false);
      return;
    }
    dispatch({ type: 'NEXT' });
  }, [hasActiveTarget, markTourSeenSync]);

  const back = useCallback(() => {
    const st = tourStateRef.current;
    if (st.status !== 'active' || !st.activeTourId || st.stepIndex <= 0) return;
    const spec = SPOTLIGHT_BY_ID[st.activeTourId];
    if (!spec) return;
    const isForced = Boolean(sessionOverrideRef.current.forced);

    // Jump straight to the nearest earlier step that is actually mountable / fallback-allowed,
    // avoiding the bounce loop where BACK lands on an unmounted optional step and auto-advances.
    let prevIdx = -1;
    for (let i = st.stepIndex - 1; i >= 0; i--) {
      const s = spec.steps[i];
      if (
        hasActiveTarget(s.targetId) ||
        s.allowFloatingFallback ||
        (!s.optional && isForced)
      ) {
        prevIdx = i;
        break;
      }
    }
    if (prevIdx < 0) return;
    sfx('back');
    dispatch({ type: 'GOTO', stepId: `${spec.id}::${spec.steps[prevIdx].stepId}` });
  }, [hasActiveTarget]);

  const skip = useCallback(() => {
    const id = tourStateRef.current.activeTourId;
    sfx('back');
    if (id) markTourSeenSync(id);
    pendingStartTourIdRef.current = null;
    lastMeasuredStepKeyRef.current = '';
    dispatch({ type: 'SKIP' });
    setSessionOverride({});
    setCurrentRect(null);
    setMeasuring(false);
  }, [markTourSeenSync]);

  const exitAllTutorials = useCallback(() => {
    const id = tourStateRef.current.activeTourId;
    sfx('back');
    if (id) markTourSeenSync(id);
    const updated = SpotlightStorage.setDisabled(true);
    persistedRef.current = updated;
    pendingStartTourIdRef.current = null;
    lastMeasuredStepKeyRef.current = '';
    dispatch({ type: 'STOP' });
    setSessionOverride({});
    setCurrentRect(null);
    setMeasuring(false);
  }, [markTourSeenSync]);

  const dismissTransient = useCallback((tourId?: string) => {
    const st = tourStateRef.current;
    if (st.status !== 'active') return;
    if (tourId && st.activeTourId !== tourId) return;
    // Once a non-forced tooltip has visibly appeared on screen, dismissing it on navigation/unmount
    // must still count as seen so it never re-appears over and over on subsequent visits.
    if (st.activeTourId && hasShownStepRef.current && !sessionOverrideRef.current.forced) {
      markTourSeenSync(st.activeTourId);
    }
    pendingStartTourIdRef.current = null;
    lastMeasuredStepKeyRef.current = '';
    dispatch({ type: 'STOP' });
    setSessionOverride({});
    setCurrentRect(null);
    setMeasuring(false);
  }, [markTourSeenSync]);

  const setGuidesDisabled = useCallback((disabled: boolean) => {
    const updated = SpotlightStorage.setDisabled(disabled);
    persistedRef.current = updated;
    if (disabled && tourStateRef.current.status === 'active') {
      pendingStartTourIdRef.current = null;
      lastMeasuredStepKeyRef.current = '';
      dispatch({ type: 'STOP' });
      setSessionOverride({});
      setCurrentRect(null);
      setMeasuring(false);
    }
  }, []);

  const resetAllGuides = useCallback(() => {
    autoShownIdsRef.current.clear();
    failedAutoTargetsRef.current.clear();
    pendingStartTourIdRef.current = null;
    const reset = SpotlightStorage.resetAll();
    persistedRef.current = reset;
  }, []);

  const markSeen = useCallback((tourId: string) => {
    markTourSeenSync(tourId);
  }, [markTourSeenSync]);

  const remeasure = useCallback(() => {
    setMeasureNonce(n => n + 1);
  }, []);

  const triggerTour = useCallback((tourId: string, options: TriggerTourOptions = {}): boolean => {
    const spec = SPOTLIGHT_BY_ID[tourId];
    if (!spec || spec.enabled === false || spec.steps.length === 0) return false;

    const force = Boolean(options.force);
    if (!force) {
      if (!autoEnabledRef.current) return false;
      // Always check live storage + synchronous session latches so stale React state can never re-trigger a tour
      const latest = SpotlightStorage.get();
      persistedRef.current = latest;
      if (latest.disabledAll) return false;
      if (latest.seenIds.includes(tourId) || autoShownIdsRef.current.has(tourId)) return false;
      if (pendingStartTourIdRef.current === tourId) return false;

      const failed = failedAutoTargetsRef.current.get(tourId);
      if (failed && failed.attempts >= MAX_AUTO_MEASURE_FAILS_PER_SESSION) {
        return false;
      }

      if (tourStateRef.current.status === 'active') {
        if (sessionOverrideRef.current.forced) return false;
        const curId = tourStateRef.current.activeTourId;
        if (curId === tourId) return false;
        const curPriority = curId ? (SPOTLIGHT_BY_ID[curId]?.priority ?? 0) : 0;
        const nextPriority = spec.priority ?? 0;
        // Never interrupt an active tour unless strictly higher priority
        if (nextPriority <= curPriority) return false;
      }
    } else {
      failedAutoTargetsRef.current.delete(tourId);
    }

    if (options.when && !options.when()) return false;

    // Pick first available step (skip leading optional steps whose targets aren't mounted)
    let startIdx = -1;
    for (let i = 0; i < spec.steps.length; i++) {
      const s = spec.steps[i];
      if (hasActiveTarget(s.targetId) || s.allowFloatingFallback) {
        startIdx = i;
        break;
      }
      if (!s.optional && !force) {
        // Primary target not mounted yet — wait for a later render/effect to trigger
        return false;
      }
    }
    if (startIdx < 0) {
      if (!force) return false;
      startIdx = 0;
    }

    // Circuit breaker: if this tour already failed to measure on this exact mounted target, do not retry in a loop
    if (!force) {
      const failed = failedAutoTargetsRef.current.get(tourId);
      const startStep = spec.steps[startIdx];
      if (failed && startStep && !startStep.allowFloatingFallback) {
        const entry = getActiveTarget(startStep.targetId);
        if (entry && failed.targetRef && entry.ref === failed.targetRef) {
          return false;
        }
      }
      // If preempting an already-visible lower-priority auto tour, preserve its seen status so it never replays later
      if (
        tourStateRef.current.status === 'active' &&
        tourStateRef.current.activeTourId &&
        hasShownStepRef.current &&
        !sessionOverrideRef.current.forced
      ) {
        markTourSeenSync(tourStateRef.current.activeTourId);
      }
    }

    hasShownStepRef.current = false;
    pendingStartTourIdRef.current = tourId;
    lastMeasuredStepKeyRef.current = '';
    setSessionOverride({
      speaker: options.speaker,
      speakerPosition: options.speakerPosition,
      forced: force,
    });
    setMeasuring(true);
    dispatch({ type: 'START', tourId, fromIndex: startIdx });
    return true;
  }, [getActiveTarget, hasActiveTarget, markTourSeenSync]);

  // Measure active step target with instant Web auto-scroll, 80ms stability settle loop
  // (up to 640ms), and clean skipping of unmounted optional steps.
  useEffect(() => {
    if (tourState.status !== 'active' || !activeTour || !activeStep) {
      pendingStartTourIdRef.current = null;
      lastMeasuredStepKeyRef.current = '';
      setCurrentRect(null);
      setMeasuring(false);
      return;
    }

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const isTestEnv = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
    const stepKey = `${activeTour.id}::${tourState.stepIndex}`;
    if (lastMeasuredStepKeyRef.current !== stepKey) {
      setMeasuring(true);
    }

    const attemptMeasure = async (attemptIdx: number) => {
      if (cancelled) return;
      const entry = getActiveTarget(activeStep.targetId);

      if (entry && attemptIdx === 0 && (Platform.OS === 'web' || entry.scrollRef?.current)) {
        const didScroll = await maybeScrollEntryIntoView(entry, height, androidTopOffsetRef.current);
        if (cancelled) return;
        if (didScroll) {
          const scrollSettleMs = Platform.OS === 'web' ? 32 : 280;
          const t = setTimeout(() => {
            void attemptMeasure(1);
          }, scrollSettleMs);
          timers.push(t);
          return;
        }
      }

      const rect = await measureSpotlightEntry(entry, androidTopOffsetRef.current);
      if (cancelled) return;

      if (rect) {
        hasShownStepRef.current = true;
        lastMeasuredStepKeyRef.current = stepKey;
        failedAutoTargetsRef.current.delete(activeTour.id);
        // Mark non-forced tours seen the moment they render visibly on screen so closing,
        // navigating away, refreshing, or interrupting can never cause them to repeat.
        if (!sessionOverrideRef.current.forced) {
          markTourSeenSync(activeTour.id);
        }
        setCurrentRect(rect);
        setMeasuring(false);

        // Short 80ms stability settle loop (stops after 2 consecutive reads agree within <= 1px,
        // max 640ms) so animated sheets/modals/staggered items snap cleanly onto their resting box.
        if (!isTestEnv) {
          let lastRect = rect;
          let stableCount = 0;
          let elapsedMs = 0;

          const scheduleSettleTick = () => {
            if (cancelled || elapsedMs >= SETTLE_MAX_MS) return;
            const settleTimer = setTimeout(() => {
              void (async () => {
                if (cancelled) return;
                elapsedMs += SETTLE_INTERVAL_MS;
                const settled = await measureSpotlightEntry(
                  getActiveTarget(activeStep.targetId),
                  androidTopOffsetRef.current
                );
                if (cancelled || !settled) return;
                const delta = Math.max(
                  Math.abs(settled.x - lastRect.x),
                  Math.abs(settled.y - lastRect.y),
                  Math.abs(settled.width - lastRect.width),
                  Math.abs(settled.height - lastRect.height)
                );
                if (delta <= 1) {
                  stableCount += 1;
                  if (stableCount >= 2) return;
                } else {
                  stableCount = 0;
                  lastRect = settled;
                  setCurrentRect(settled);
                }
                scheduleSettleTick();
              })();
            }, SETTLE_INTERVAL_MS);
            timers.push(settleTimer);
          };

          scheduleSettleTick();
        }
        return;
      }

      const nextAttempt = attemptIdx + 1;
      if (nextAttempt < MEASURE_RETRY_DELAYS_MS.length) {
        const t = setTimeout(() => {
          void attemptMeasure(nextAttempt);
        }, MEASURE_RETRY_DELAYS_MS[nextAttempt]);
        timers.push(t);
        return;
      }

      // Target still not measurable after retries.
      // Even on forced `?` replay, skip unmounted `optional: true` steps unless
      // `allowFloatingFallback` is set OR zero steps in the forced tour have shown/can mount.
      const isForced = Boolean(sessionOverrideRef.current.forced);
      const hasLaterMountable = activeTour.steps
        .slice(tourState.stepIndex + 1)
        .some(
          s =>
            hasActiveTarget(s.targetId) ||
            Boolean(s.allowFloatingFallback) ||
            (!s.optional && isForced)
        );
      const shouldFloatFallback =
        Boolean(activeStep.allowFloatingFallback) ||
        (isForced && (!activeStep.optional || (!hasShownStepRef.current && !hasLaterMountable)));

      if (shouldFloatFallback) {
        hasShownStepRef.current = true;
        lastMeasuredStepKeyRef.current = stepKey;
        failedAutoTargetsRef.current.delete(activeTour.id);
        if (!sessionOverrideRef.current.forced) {
          markTourSeenSync(activeTour.id);
        }
        setCurrentRect(null);
        setMeasuring(false);
        return;
      }

      // Optional step (or vanished target): advance cleanly so we never softlock
      if (tourState.stepIndex < activeTour.steps.length - 1) {
        dispatch({ type: 'NEXT' });
      } else {
        completeCurrentTour();
      }
    };

    void attemptMeasure(0);

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [
    tourState.status,
    tourState.activeTourId,
    tourState.stepIndex,
    activeTour,
    activeStep,
    width,
    height,
    measureNonce,
    completeCurrentTour,
    getActiveTarget,
    hasActiveTarget,
    markTourSeenSync,
  ]);

  // Live Web re-measurement on window resize and passive scroll while a spotlight is active
  useEffect(() => {
    if (
      tourState.status !== 'active' ||
      !activeStep ||
      Platform.OS !== 'web' ||
      typeof window === 'undefined'
    ) {
      return;
    }

    let disposed = false;
    let rafId: number | null = null;
    let resizeSettleTimer: ReturnType<typeof setTimeout> | null = null;

    const flushMeasure = () => {
      rafId = null;
      if (disposed) return;
      const entry = getActiveTarget(activeStep.targetId);
      if (!entry) return;
      void measureSpotlightEntry(entry, androidTopOffsetRef.current).then(nextRect => {
        if (disposed || !nextRect) return;
        setCurrentRect(prev => {
          if (
            prev &&
            Math.abs(prev.x - nextRect.x) <= 0.5 &&
            Math.abs(prev.y - nextRect.y) <= 0.5 &&
            Math.abs(prev.width - nextRect.width) <= 0.5 &&
            Math.abs(prev.height - nextRect.height) <= 0.5
          ) {
            return prev;
          }
          return nextRect;
        });
      });
    };

    const scheduleMeasure = () => {
      if (disposed || rafId !== null) return;
      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(flushMeasure);
      } else {
        flushMeasure();
      }
    };

    const onResize = () => {
      scheduleMeasure();
      if (resizeSettleTimer) clearTimeout(resizeSettleTimer);
      resizeSettleTimer = setTimeout(() => {
        resizeSettleTimer = null;
        if (!disposed) setMeasureNonce(n => n + 1);
      }, 90);
    };

    const onScroll = () => {
      scheduleMeasure();
    };

    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });

    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (resizeSettleTimer) clearTimeout(resizeSettleTimer);
    };
  }, [tourState.status, activeStep, getActiveTarget]);

  const registerTarget = useCallback((entry: SpotlightTargetEntry) => {
    const existing = targetsRef.current.get(entry.id);
    if (existing) {
      const sameIdx = existing.findIndex(e => e.ref === entry.ref);
      if (sameIdx >= 0) {
        existing[sameIdx] = entry;
        return;
      }
      existing.push(entry);
    } else {
      targetsRef.current.set(entry.id, [entry]);
    }
    const st = tourStateRef.current;
    if (st.status === 'active' && st.activeTourId) {
      const spec = SPOTLIGHT_BY_ID[st.activeTourId];
      if (spec?.steps.some(s => s.targetId === entry.id)) {
        setTargetsVersion(v => v + 1);
      }
      const cur = spec?.steps[st.stepIndex];
      if (cur && cur.targetId === entry.id) {
        setMeasureNonce(n => n + 1);
      }
    }
  }, []);

  const unregisterTarget = useCallback((id: string, ref: React.RefObject<View | null>) => {
    const existing = targetsRef.current.get(id);
    let wasTop = false;
    let remaining = 0;
    if (existing) {
      const idx = existing.findIndex(e => e.ref === ref);
      if (idx >= 0) {
        wasTop = idx === existing.length - 1;
        existing.splice(idx, 1);
      }
      remaining = existing.length;
      if (remaining === 0) {
        targetsRef.current.delete(id);
      }
    }
    const st = tourStateRef.current;
    if (st.status === 'active' && st.activeTourId) {
      const spec = SPOTLIGHT_BY_ID[st.activeTourId];
      if (spec?.steps.some(s => s.targetId === id)) {
        setTargetsVersion(v => v + 1);
      }
      const cur = spec?.steps[st.stepIndex];
      if (cur && cur.targetId === id) {
        if (remaining === 0 && cur.advanceOnUnmount) {
          if (st.stepIndex >= spec.steps.length - 1) {
            markTourSeenSync(spec.id);
            pendingStartTourIdRef.current = null;
            lastMeasuredStepKeyRef.current = '';
            dispatch({ type: 'NEXT' });
            setSessionOverride({});
            setCurrentRect(null);
            setMeasuring(false);
          } else {
            dispatch({ type: 'NEXT' });
          }
        } else if (wasTop && remaining > 0) {
          setMeasureNonce(n => n + 1);
        }
      }
    }
  }, [markTourSeenSync]);

  const hasTarget = useCallback((id: string) => hasActiveTarget(id), [hasActiveTarget]);

  const notifyTargetActivated = useCallback((targetId: string) => {
    const st = tourStateRef.current;
    if (st.status !== 'active' || !st.activeTourId) return;
    const spec = SPOTLIGHT_BY_ID[st.activeTourId];
    const cur = spec?.steps[st.stepIndex];
    if (!cur || cur.targetId !== targetId || cur.interaction !== 'tap-target') return;

    if (st.stepIndex >= spec.steps.length - 1) {
      markTourSeenSync(spec.id);
      pendingStartTourIdRef.current = null;
      lastMeasuredStepKeyRef.current = '';
      dispatch({ type: 'NEXT' });
      setSessionOverride({});
      setCurrentRect(null);
      setMeasuring(false);
    } else {
      dispatch({ type: 'NEXT' });
    }
  }, [markTourSeenSync]);

  const registerPortalHost = useCallback((hostId: string) => {
    setPortalStack(prev => (prev.includes(hostId) ? prev : [...prev, hostId]));
  }, []);

  const unregisterPortalHost = useCallback((hostId: string) => {
    setPortalStack(prev => prev.filter(id => id !== hostId));
  }, []);

  const activePortalHostId = portalStack.length > 0 ? portalStack[portalStack.length - 1] : null;

  const session = useMemo<ActiveSpotlightSession | null>(() => {
    void targetsVersion;
    if (tourState.status !== 'active' || !activeTour || !activeStep) return null;
    const isForced = Boolean(sessionOverride.forced);
    const availableIndices: number[] = [];
    let sawReachableTapTarget = false;

    for (let i = 0; i < activeTour.steps.length; i++) {
      const s = activeTour.steps[i];
      const mounted = hasActiveTarget(s.targetId);
      const directlyAvailable =
        i === tourState.stepIndex ||
        mounted ||
        Boolean(s.allowFloatingFallback) ||
        (!s.optional && (isForced || i > tourState.stepIndex));
      const reachableAfterTap =
        i > tourState.stepIndex && sawReachableTapTarget && Boolean(s.optional);

      if (directlyAvailable || reachableAfterTap) {
        availableIndices.push(i);
        if (
          i >= tourState.stepIndex &&
          s.interaction === 'tap-target' &&
          (mounted || i === tourState.stepIndex)
        ) {
          sawReachableTapTarget = true;
        }
      }
    }

    const displayIdx = Math.max(0, availableIndices.indexOf(tourState.stepIndex));
    const totalAvailable = Math.max(1, availableIndices.length);

    return {
      tour: activeTour,
      step: activeStep,
      stepIndex: displayIdx,
      totalSteps: totalAvailable,
      isFirst: displayIdx === 0,
      isLast: displayIdx >= totalAvailable - 1,
      speaker: sessionOverride.speaker ?? speaker,
      speakerPosition: sessionOverride.speakerPosition ?? activeTour.speakerPosition,
      rect: currentRect,
      measuring,
    };
  }, [
    tourState.status,
    tourState.stepIndex,
    activeTour,
    activeStep,
    sessionOverride.speaker,
    sessionOverride.speakerPosition,
    sessionOverride.forced,
    speaker,
    currentRect,
    measuring,
    targetsVersion,
    hasActiveTarget,
  ]);

  const value = useMemo<SpotlightContextValue>(
    () => ({
      persisted,
      isActive: tourState.status === 'active',
      session,
      speaker,
      setSpeaker,
      autoEnabled,
      setAutoEnabled,
      triggerTour,
      next,
      back,
      skip,
      exitAllTutorials,
      dismissTransient,
      setGuidesDisabled,
      resetAllGuides,
      markSeen,
      registerTarget,
      unregisterTarget,
      hasTarget,
      notifyTargetActivated,
      remeasure,
      registerPortalHost,
      unregisterPortalHost,
      activePortalHostId,
      tourState,
    }),
    [
      persisted,
      tourState,
      session,
      speaker,
      autoEnabled,
      triggerTour,
      next,
      back,
      skip,
      exitAllTutorials,
      dismissTransient,
      setGuidesDisabled,
      resetAllGuides,
      markSeen,
      registerTarget,
      unregisterTarget,
      hasTarget,
      notifyTargetActivated,
      remeasure,
      registerPortalHost,
      unregisterPortalHost,
      activePortalHostId,
    ]
  );

  return (
    <SpotlightContext.Provider value={value}>
      {children}
      {activePortalHostId === null && renderOverlay ? renderOverlay() : null}
    </SpotlightContext.Provider>
  );
};

/** Safe hook: returns null if mounted outside SpotlightProvider (e.g. isolated unit tests). */
export const useSpotlightOptional = (): SpotlightContextValue | null =>
  useContext(SpotlightContext);

/** Strict hook when inside SpotlightProvider. */
export const useSpotlight = (): SpotlightContextValue => {
  const ctx = useContext(SpotlightContext);
  if (!ctx) {
    throw new Error('useSpotlight must be used inside SpotlightProvider');
  }
  return ctx;
};
