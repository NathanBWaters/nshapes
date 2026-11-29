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

/** Measure a registered target in window coordinates across Web, iOS, Android, and Jest. */
export async function measureSpotlightEntry(
  entry: SpotlightTargetEntry | undefined
): Promise<TargetRect | null> {
  if (!entry) return null;
  if (typeof entry.measure === 'function') {
    try {
      const r = await entry.measure();
      if (r && Number.isFinite(r.x) && Number.isFinite(r.y) && r.width > 0 && r.height > 0) {
        return r;
      }
    } catch {
      // fall through to ref measurement
    }
  }

  const node = entry.ref.current as unknown as MeasurableNode | null | undefined;
  if (!node) return null;

  if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
    const b = node.getBoundingClientRect();
    if (
      Number.isFinite(b.left) &&
      Number.isFinite(b.top) &&
      b.width > 0 &&
      b.height > 0
    ) {
      return { x: b.left, y: b.top, width: b.width, height: b.height };
    }
    return null;
  }

  if (typeof node.measureInWindow === 'function') {
    return new Promise<TargetRect | null>(resolve => {
      try {
        node.measureInWindow!((x, y, width, height) => {
          if (
            Number.isFinite(x) &&
            Number.isFinite(y) &&
            width > 0 &&
            height > 0
          ) {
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
}

/** Attempt to scroll an off-screen ScrollView target into view before measuring. */
async function maybeScrollEntryIntoView(
  entry: SpotlightTargetEntry | undefined,
  viewportHeight: number
): Promise<boolean> {
  const scroller = entry?.scrollRef?.current as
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
  if (!entry || !scroller) return false;

  const rect = await measureSpotlightEntry(entry);
  if (rect && rect.y >= 48 && rect.y + rect.height <= viewportHeight - 64) {
    // Already comfortably inside the viewport — zero scrolling needed!
    return false;
  }

  const target = entry.ref.current as unknown as MeasurableNode | null | undefined;
  if (!target) return false;

  // Web DOM fast path
  if (
    Platform.OS === 'web' &&
    typeof (target as unknown as { scrollIntoView?: (arg?: ScrollIntoViewOptions) => void })
      .scrollIntoView === 'function'
  ) {
    try {
      (target as unknown as { scrollIntoView: (arg?: ScrollIntoViewOptions) => void }).scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      return true;
    } catch {
      return false;
    }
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
  /** Stop the current tour immediately without marking seen (e.g. mode exit). */
  dismissTransient: () => void;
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
  const [portalStack, setPortalStack] = useState<string[]>([]);

  const targetsRef = useRef<Map<string, SpotlightTargetEntry>>(new Map());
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

  // Keep persisted state synced across storage writes (SettingsSheet, reset, etc.)
  useEffect(() => SpotlightStorage.subscribe(setPersisted), []);

  const activeTour = useMemo<SpotlightTourSpec | null>(() => {
    if (tourState.status !== 'active' || !tourState.activeTourId) return null;
    return SPOTLIGHT_BY_ID[tourState.activeTourId] ?? null;
  }, [tourState.status, tourState.activeTourId]);

  const activeStep = useMemo<SpotlightStepSpec | null>(() => {
    if (!activeTour || tourState.stepIndex < 0) return null;
    return activeTour.steps[tourState.stepIndex] ?? null;
  }, [activeTour, tourState.stepIndex]);

  const completeCurrentTour = useCallback(() => {
    const id = tourStateRef.current.activeTourId;
    if (id && !sessionOverrideRef.current.forced) {
      SpotlightStorage.markSeen(id);
    } else if (id) {
      SpotlightStorage.markSeen(id);
    }
    dispatch({ type: 'STOP' });
    setCurrentRect(null);
    setMeasuring(false);
  }, []);

  const next = useCallback(() => {
    const st = tourStateRef.current;
    if (st.status !== 'active' || !st.activeTourId) return;
    const spec = SPOTLIGHT_BY_ID[st.activeTourId];
    if (!spec) {
      dispatch({ type: 'STOP' });
      return;
    }
    sfx('click');
    if (st.stepIndex >= spec.steps.length - 1) {
      SpotlightStorage.markSeen(spec.id);
      dispatch({ type: 'NEXT' });
      setCurrentRect(null);
      setMeasuring(false);
      return;
    }
    dispatch({ type: 'NEXT' });
  }, []);

  const back = useCallback(() => {
    const st = tourStateRef.current;
    if (st.status !== 'active' || st.stepIndex <= 0) return;
    sfx('back');
    dispatch({ type: 'BACK' });
  }, []);

  const skip = useCallback(() => {
    const id = tourStateRef.current.activeTourId;
    sfx('back');
    if (id) SpotlightStorage.markSeen(id);
    dispatch({ type: 'SKIP' });
    setCurrentRect(null);
    setMeasuring(false);
  }, []);

  const exitAllTutorials = useCallback(() => {
    const id = tourStateRef.current.activeTourId;
    sfx('back');
    if (id) SpotlightStorage.markSeen(id);
    SpotlightStorage.setDisabled(true);
    dispatch({ type: 'STOP' });
    setCurrentRect(null);
    setMeasuring(false);
  }, []);

  const dismissTransient = useCallback(() => {
    if (tourStateRef.current.status !== 'active') return;
    dispatch({ type: 'STOP' });
    setCurrentRect(null);
    setMeasuring(false);
  }, []);

  const setGuidesDisabled = useCallback((disabled: boolean) => {
    SpotlightStorage.setDisabled(disabled);
    if (disabled && tourStateRef.current.status === 'active') {
      dispatch({ type: 'STOP' });
      setCurrentRect(null);
      setMeasuring(false);
    }
  }, []);

  const resetAllGuides = useCallback(() => {
    SpotlightStorage.resetAll();
  }, []);

  const markSeen = useCallback((tourId: string) => {
    SpotlightStorage.markSeen(tourId);
  }, []);

  const remeasure = useCallback(() => {
    setMeasureNonce(n => n + 1);
  }, []);

  const triggerTour = useCallback((tourId: string, options: TriggerTourOptions = {}): boolean => {
    const spec = SPOTLIGHT_BY_ID[tourId];
    if (!spec || spec.enabled === false || spec.steps.length === 0) return false;

    const force = Boolean(options.force);
    if (!force) {
      if (!autoEnabledRef.current) return false;
      if (persistedRef.current.disabledAll) return false;
      if (persistedRef.current.seenIds.includes(tourId)) return false;
      if (tourStateRef.current.status === 'active') {
        const curId = tourStateRef.current.activeTourId;
        const curPriority = curId ? (SPOTLIGHT_BY_ID[curId]?.priority ?? 0) : 0;
        const nextPriority = spec.priority ?? 0;
        // Never interrupt an active tour unless strictly higher priority
        if (nextPriority <= curPriority) return false;
      }
    }

    if (options.when && !options.when()) return false;

    // Pick first available step (skip leading optional steps whose targets aren't mounted)
    let startIdx = -1;
    for (let i = 0; i < spec.steps.length; i++) {
      const s = spec.steps[i];
      if (targetsRef.current.has(s.targetId) || s.allowFloatingFallback) {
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

    setSessionOverride({
      speaker: options.speaker,
      speakerPosition: options.speakerPosition,
      forced: force,
    });
    setMeasuring(true);
    dispatch({ type: 'START', tourId, fromIndex: startIdx });
    return true;
  }, []);

  // Measure active step target with short settle retry; auto-skip missing optional steps
  useEffect(() => {
    if (tourState.status !== 'active' || !activeTour || !activeStep) {
      setCurrentRect(null);
      setMeasuring(false);
      return;
    }

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    setMeasuring(true);

    const attemptMeasure = async (attemptIdx: number) => {
      if (cancelled) return;
      const entry = targetsRef.current.get(activeStep.targetId);

      if (entry && attemptIdx === 0 && entry.scrollRef?.current) {
        const didScroll = await maybeScrollEntryIntoView(entry, height);
        if (cancelled) return;
        if (didScroll) {
          const t = setTimeout(() => {
            void attemptMeasure(1);
          }, 280);
          timers.push(t);
          return;
        }
      }

      const rect = await measureSpotlightEntry(entry);
      if (cancelled) return;

      if (rect) {
        setCurrentRect(rect);
        setMeasuring(false);
        // Post-settle stability check: if the target lives inside a sliding sheet/modal
        // (e.g. SkillTree NodeDetail), snap cleanly onto its final resting box once settled.
        const settleTimer = setTimeout(() => {
          void (async () => {
            if (cancelled) return;
            const settled = await measureSpotlightEntry(targetsRef.current.get(activeStep.targetId));
            if (cancelled || !settled) return;
            if (
              Math.abs(settled.x - rect.x) > 2 ||
              Math.abs(settled.y - rect.y) > 2 ||
              Math.abs(settled.width - rect.width) > 2 ||
              Math.abs(settled.height - rect.height) > 2
            ) {
              setCurrentRect(settled);
            }
          })();
        }, 260);
        timers.push(settleTimer);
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

      // Target still not measurable after retries
      if (activeStep.allowFloatingFallback || sessionOverrideRef.current.forced) {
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
  ]);

  const registerTarget = useCallback((entry: SpotlightTargetEntry) => {
    const prev = targetsRef.current.get(entry.id);
    targetsRef.current.set(entry.id, entry);
    if (prev && prev.ref === entry.ref) return;
    const st = tourStateRef.current;
    if (st.status === 'active' && st.activeTourId) {
      const spec = SPOTLIGHT_BY_ID[st.activeTourId];
      const cur = spec?.steps[st.stepIndex];
      if (cur && cur.targetId === entry.id) {
        setMeasureNonce(n => n + 1);
      }
    }
  }, []);

  const unregisterTarget = useCallback((id: string, ref: React.RefObject<View | null>) => {
    const existing = targetsRef.current.get(id);
    if (existing && existing.ref === ref) {
      targetsRef.current.delete(id);
    }
    const st = tourStateRef.current;
    if (st.status === 'active' && st.activeTourId) {
      const spec = SPOTLIGHT_BY_ID[st.activeTourId];
      const cur = spec?.steps[st.stepIndex];
      if (cur && cur.targetId === id && cur.advanceOnUnmount) {
        if (st.stepIndex >= spec.steps.length - 1) {
          SpotlightStorage.markSeen(spec.id);
          dispatch({ type: 'NEXT' });
          setCurrentRect(null);
          setMeasuring(false);
        } else {
          dispatch({ type: 'NEXT' });
        }
      }
    }
  }, []);

  const hasTarget = useCallback((id: string) => targetsRef.current.has(id), []);

  const notifyTargetActivated = useCallback((targetId: string) => {
    const st = tourStateRef.current;
    if (st.status !== 'active' || !st.activeTourId) return;
    const spec = SPOTLIGHT_BY_ID[st.activeTourId];
    const cur = spec?.steps[st.stepIndex];
    if (!cur || cur.targetId !== targetId || cur.interaction !== 'tap-target') return;

    if (st.stepIndex >= spec.steps.length - 1) {
      SpotlightStorage.markSeen(spec.id);
      dispatch({ type: 'NEXT' });
      setCurrentRect(null);
      setMeasuring(false);
    } else {
      dispatch({ type: 'NEXT' });
    }
  }, []);

  const registerPortalHost = useCallback((hostId: string) => {
    setPortalStack(prev => (prev.includes(hostId) ? prev : [...prev, hostId]));
  }, []);

  const unregisterPortalHost = useCallback((hostId: string) => {
    setPortalStack(prev => prev.filter(id => id !== hostId));
  }, []);

  const activePortalHostId = portalStack.length > 0 ? portalStack[portalStack.length - 1] : null;

  const session = useMemo<ActiveSpotlightSession | null>(() => {
    if (tourState.status !== 'active' || !activeTour || !activeStep) return null;
    return {
      tour: activeTour,
      step: activeStep,
      stepIndex: tourState.stepIndex,
      totalSteps: activeTour.steps.length,
      isFirst: tourState.stepIndex === 0,
      isLast: tourState.stepIndex >= activeTour.steps.length - 1,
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
    speaker,
    currentRect,
    measuring,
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
