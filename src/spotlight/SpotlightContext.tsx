/** Spotlight Coach Provider — built on `guideway` tour state machine. */
import React, { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Platform, useWindowDimensions, type View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { createTourState, tourReducer, type StepDefinition, type TourDefinition, type TourState } from 'guideway';
import type { CharacterName } from '@/types';
import { sfx } from '@/audio';
import { SPOTLIGHT_BY_ID, SPOTLIGHT_CATALOG } from './catalog';
import { intersectRect } from './geometry';
import { SpotlightStorage } from './storage';
import type {
  SpeakerPlacement, SpotlightPersistedState, SpotlightStepSpec,
  SpotlightTargetEntry, SpotlightTourSpec, TargetRect, TriggerTourOptions,
} from './types';

type WebElementLike = {
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
  measureLayout?: (rel: unknown, ok: (x: number, y: number, w: number, h: number) => void, fail?: () => void) => void;
  parentElement?: WebElementLike | null;
  scrollTop?: number; scrollLeft?: number; scrollHeight?: number; clientHeight?: number;
  scrollWidth?: number; clientWidth?: number; isConnected?: boolean;
  scrollIntoView?: (arg?: ScrollIntoViewOptions) => void;
};
type NativeScroller = {
  scrollTo?: (opts: { y: number; animated?: boolean }) => void;
  scrollToOffset?: (opts: { offset: number; animated?: boolean }) => void;
  getNativeScrollRef?: () => unknown; getScrollableNode?: () => unknown;
};
type SessionOverride = {
  speaker?: CharacterName;
  speakerPosition?: SpeakerPlacement;
  forced?: boolean;
  nonBlocking?: boolean;
  titleOverride?: string;
  bodyOverride?: string;
};

const LIMITS = { minVis: 8, minThin: 2, maxFails: 2, settleMs: 80, settleMaxMs: 640 };
const RETRY_DELAYS_MS = [0, 60, 140, 260];

const isClipOverflow = (v?: string) => v === 'hidden' || v === 'auto' || v === 'scroll' || v === 'clip';
const isScrollOverflow = (v?: string) => v === 'auto' || v === 'scroll';
const isValidRect = (r: TargetRect | null | undefined, requireSize = true): r is TargetRect =>
  Boolean(r && Number.isFinite(r.x) && Number.isFinite(r.y) && (!requireSize || (r.width > 0 && r.height > 0)));
const rectsClose = (a: TargetRect, b: TargetRect, eps: number) =>
  Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps &&
  Math.abs(a.width - b.width) <= eps && Math.abs(a.height - b.height) <= eps;

const readDomRect = (el: WebElementLike, requireSize = true): TargetRect | null => {
  if (typeof el.getBoundingClientRect !== 'function') return null;
  const b = el.getBoundingClientRect();
  const rect = { x: b.left, y: b.top, width: b.width, height: b.height };
  return isValidRect(rect, requireSize) ? rect : null;
};

const walkWebAncestors = (
  node: WebElementLike | null | undefined,
  visit: (parent: WebElementLike, cs: CSSStyleDeclaration) => boolean | void
) => {
  if (!node || typeof window === 'undefined' || typeof document === 'undefined' || typeof window.getComputedStyle !== 'function') return;
  for (let p = node.parentElement ?? null; p && (p as unknown) !== document.body && (p as unknown) !== document.documentElement; p = p.parentElement ?? null) {
    try {
      if (visit(p, window.getComputedStyle(p as unknown as Element)) === false) return;
    } catch {
      return;
    }
  }
};

function clipRectToWebViewportAndAncestors(rawRect: TargetRect, node: WebElementLike | null | undefined): TargetRect | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return rawRect;
  let visible: TargetRect | null = window.innerWidth > 0 && window.innerHeight > 0
    ? intersectRect(rawRect, { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight })
    : rawRect;
  if (!visible) return null;
  if (node && 'parentElement' in node) {
    walkWebAncestors(node, (parent, cs) => {
      if (!visible) return false;
      const clipX = isClipOverflow(cs.overflowX) || isClipOverflow(cs.overflow);
      const clipY = isClipOverflow(cs.overflowY) || isClipOverflow(cs.overflow);
      if ((!clipX && !clipY) || typeof parent.getBoundingClientRect !== 'function') return;
      const pb = parent.getBoundingClientRect();
      visible = pb.width > 0 && pb.height > 0 ? intersectRect(visible, {
        x: clipX ? pb.left : visible.x, y: clipY ? pb.top : visible.y,
        width: clipX ? pb.width : visible.width, height: clipY ? pb.height : visible.height,
      }) : null;
      if (!visible) return false;
    });
  }
  if (!visible) return null;
  return visible.width >= Math.max(LIMITS.minThin, Math.min(LIMITS.minVis, rawRect.width)) &&
    visible.height >= Math.max(LIMITS.minThin, Math.min(LIMITS.minVis, rawRect.height))
    ? visible : null;
}

export function measureViewWindowRect(
  view: View | null | undefined,
  androidTopOffset = 0,
  requireSize = true
): Promise<TargetRect | null> {
  const node = (view as unknown as WebElementLike | null | undefined) ?? null;
  if (!node) return Promise.resolve(null);
  if (Platform.OS === 'web') {
    if ('isConnected' in node && node.isConnected === false) return Promise.resolve(null);
    return Promise.resolve(readDomRect(node, requireSize));
  }
  if (typeof node.measureInWindow !== 'function') return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    const done = (val: TargetRect | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      resolve(val);
    };
    const guard = setTimeout(() => done(null), 250);
    try {
      node.measureInWindow!((x, y, width, height) => {
        const rect = { x, y: Platform.OS === 'android' ? y + androidTopOffset : y, width, height };
        done(isValidRect(rect, requireSize) ? rect : null);
      });
    } catch {
      done(null);
    }
  });
}

async function measureRawSpotlightEntry(
  entry: SpotlightTargetEntry | undefined,
  androidTopOffset = 0
): Promise<{ rect: TargetRect; node: WebElementLike | null } | null> {
  if (!entry) return null;
  if (typeof entry.measure === 'function') {
    try {
      const r = await entry.measure();
      return isValidRect(r) ? { rect: r, node: null } : null;
    } catch {
      return null;
    }
  }
  const rect = await measureViewWindowRect(entry.ref.current, androidTopOffset, true);
  return rect ? { rect, node: entry.ref.current as unknown as WebElementLike } : null;
}

export async function measureSpotlightEntry(
  entry: SpotlightTargetEntry | undefined,
  androidTopOffset = 0
): Promise<TargetRect | null> {
  const raw = await measureRawSpotlightEntry(entry, androidTopOffset);
  return raw ? clipRectToWebViewportAndAncestors(raw.rect, raw.node) : null;
}

async function maybeScrollEntryIntoView(
  entry: SpotlightTargetEntry | undefined,
  viewportHeight: number,
  androidTopOffset = 0
): Promise<boolean> {
  if (!entry) return false;
  const target = entry.ref.current as unknown as WebElementLike | null | undefined;
  const raw = await measureRawSpotlightEntry(entry, androidTopOffset);

  if (Platform.OS === 'web' && target && typeof window !== 'undefined' && typeof document !== 'undefined') {
    let scrolledAny = false;
    let foundScrollable = false;
    let curRect = raw?.rect ?? null;
    walkWebAncestors(target, (parent, cs) => {
      if (typeof parent.getBoundingClientRect !== 'function') return;
      const sb = parent.getBoundingClientRect();
      const padY = Math.min(36, Math.round(sb.height * 0.14));
      const padX = Math.min(24, Math.round(sb.width * 0.1));
      const scrollAxis = (
        prop: 'scrollTop' | 'scrollLeft', ov: string, sc: number | undefined, cl: number | undefined,
        pos: number, size: number, lo: number, hi: number, center: number
      ) => {
        if (!isScrollOverflow(ov) || (sc ?? 0) <= (cl ?? 0) + 2) return;
        foundScrollable = true;
        const cur = parent[prop];
        if (!curRect || typeof cur !== 'number' || (pos >= lo && pos + size <= hi)) return;
        const next = Math.max(0, Math.min(Math.max(0, (sc ?? 0) - (cl ?? 0)), cur + (pos + size / 2 - center)));
        if (Math.abs(next - cur) < 2) return;
        parent[prop] = next;
        scrolledAny = true;
        curRect = readDomRect(target) ?? curRect;
      };
      scrollAxis('scrollTop', cs.overflowY, parent.scrollHeight, parent.clientHeight, curRect?.y ?? 0, curRect?.height ?? 0, Math.max(sb.top + padY, 44), Math.min(sb.top + sb.height - padY, viewportHeight - 52), sb.top + sb.height / 2);
      scrollAxis('scrollLeft', cs.overflowX, parent.scrollWidth, parent.clientWidth, curRect?.x ?? 0, curRect?.width ?? 0, sb.left + padX, sb.left + sb.width - padX, sb.left + sb.width / 2);
    });
    if (scrolledAny) return true;
    if (!foundScrollable && curRect && (curRect.y < 48 || curRect.y + curRect.height > viewportHeight - 64) && typeof target.scrollIntoView === 'function') {
      for (const opts of [{ behavior: 'instant' as ScrollBehavior, block: 'center' as const }, { block: 'center' as const }]) {
        try {
          target.scrollIntoView(opts);
          return true;
        } catch {}
      }
    }
    return false;
  }

  const scroller = entry.scrollRef?.current as NativeScroller | null | undefined;
  const rect = raw?.rect ?? null;
  if (!scroller || !target || (rect && rect.y >= 48 && rect.y + rect.height <= viewportHeight - 64) || typeof target.measureLayout !== 'function') return false;
  const rel = scroller.getNativeScrollRef?.() ?? scroller.getScrollableNode?.() ?? scroller;
  return new Promise<boolean>(resolve => {
    try {
      target.measureLayout!(rel, (_x, top, _w, h) => {
        const y = Math.max(0, top - (viewportHeight - h) / 2);
        if (scroller.scrollTo) scroller.scrollTo({ y, animated: true });
        else if (scroller.scrollToOffset) scroller.scrollToOffset({ offset: y, animated: true });
        resolve(Boolean(scroller.scrollTo || scroller.scrollToOffset));
      }, () => resolve(false));
    } catch {
      resolve(false);
    }
  });
}

const GUIDEWAY_TOURS: TourDefinition[] = SPOTLIGHT_CATALOG.map(spec => ({
  id: spec.id,
  steps: spec.steps.map<StepDefinition>(s => ({ id: `${spec.id}::${s.stepId}`, title: s.title, body: s.body, cutout: s.cutout })),
}));

export interface ActiveSpotlightSession {
  tour: SpotlightTourSpec; step: SpotlightStepSpec; stepIndex: number; totalSteps: number;
  isFirst: boolean; isLast: boolean; speaker: CharacterName; speakerPosition: SpeakerPlacement;
  rect: TargetRect | null; measuring: boolean; nonBlocking: boolean;
}
export interface SpotlightContextValue {
  persisted: SpotlightPersistedState; isActive: boolean; isBlockingActive: boolean; session: ActiveSpotlightSession | null;
  speaker: CharacterName; setSpeaker: (fighter: CharacterName) => void;
  autoEnabled: boolean; setAutoEnabled: (enabled: boolean) => void;
  triggerTour: (tourId: string, options?: TriggerTourOptions) => boolean;
  next: () => void; back: () => void; skip: () => void; exitAllTutorials: () => void;
  dismissTransient: (tourId?: string) => void; setGuidesDisabled: (disabled: boolean) => void;
  resetAllGuides: () => void; markSeen: (tourId: string) => void;
  registerTarget: (entry: SpotlightTargetEntry) => void;
  unregisterTarget: (id: string, ref: React.RefObject<View | null>) => void;
  hasTarget: (id: string) => boolean; notifyTargetActivated: (targetId: string) => void;
  remeasure: () => void; registerPortalHost: (hostId: string) => void;
  unregisterPortalHost: (hostId: string) => void; activePortalHostId: string | null;
  tourState: TourState;
}
export interface SpotlightProviderProps {
  children: React.ReactNode; initialSpeaker?: CharacterName;
  initialAutoEnabled?: boolean; renderOverlay?: () => React.ReactNode;
}

const SpotlightContext = createContext<SpotlightContextValue | null>(null);
const EMPTY_VIEW = { override: {} as SessionOverride, rect: null as TargetRect | null, measuring: false };

export const SpotlightProvider: React.FC<SpotlightProviderProps> = ({
  children, initialSpeaker = 'Orange Tabby', initialAutoEnabled = true, renderOverlay,
}) => {
  const { width, height } = useWindowDimensions();
  const safeInsets = useContext(SafeAreaInsetsContext);
  const androidTopOffset = Platform.OS === 'android' ? (safeInsets?.top ?? 0) : 0;

  const [tourState, dispatch] = useReducer(tourReducer, GUIDEWAY_TOURS, createTourState);
  const [persisted, setPersisted] = useState<SpotlightPersistedState>(() => SpotlightStorage.get());
  const [speaker, setSpeaker] = useState<CharacterName>(initialSpeaker);
  const [autoEnabled, setAutoEnabled] = useState(initialAutoEnabled);
  const [view, setView] = useState(EMPTY_VIEW);
  const [measureNonce, setMeasureNonce] = useState(0);
  const [targetsVersion, setTargetsVersion] = useState(0);
  const [portalStack, setPortalStack] = useState<string[]>([]);

  const metaRef = useRef({
    targets: new Map<string, SpotlightTargetEntry[]>(),
    shown: false, autoShown: new Set<string>(),
    failed: new Map<string, { targetRef: React.RefObject<View | null> | null; attempts: number }>(),
    pendingId: null as string | null, lastStepKey: '',
    restTimer: null as ReturnType<typeof setTimeout> | null,
  });
  const latestRef = useRef({ androidTopOffset, tourState, persisted, autoEnabled, override: view.override });
  latestRef.current = { androidTopOffset, tourState, persisted, autoEnabled, override: view.override };

  useEffect(() => () => { if (metaRef.current.restTimer) clearTimeout(metaRef.current.restTimer); }, []);

  const { publicActions, internal } = useMemo(() => {
    const meta = metaRef.current;
    const getActiveTarget = (id: string) => {
      const stack = meta.targets.get(id);
      return stack?.length ? stack[stack.length - 1] : undefined;
    };
    const hasTarget = (id: string) => Boolean(getActiveTarget(id));
    const getActive = () => {
      const st = latestRef.current.tourState;
      const spec = st.status === 'active' && st.activeTourId ? SPOTLIGHT_BY_ID[st.activeTourId] : undefined;
      return spec ? { st, spec, step: spec.steps[st.stepIndex] } : null;
    };
    const markSeen = (tourId: string) => {
      if (!tourId) return;
      meta.autoShown.add(tourId);
      meta.failed.delete(tourId);
      latestRef.current.persisted = SpotlightStorage.markSeen(tourId);
    };
    const endSession = (action: 'STOP' | 'SKIP' | 'NEXT' = 'STOP', seenId?: string) => {
      if (seenId) markSeen(seenId);
      meta.pendingId = null;
      meta.lastStepKey = '';
      dispatch({ type: action });
      setView(EMPTY_VIEW);
    };
    const advanceOrFinish = (spec: SpotlightTourSpec, stepIndex: number) =>
      stepIndex >= spec.steps.length - 1 ? endSession('NEXT', spec.id) : dispatch({ type: 'NEXT' });
    const stepReady = (s: SpotlightStepSpec, allowRequiredUnmounted: boolean) =>
      hasTarget(s.targetId) || Boolean(s.allowFloatingFallback) || (!s.optional && allowRequiredUnmounted);
    const closeWithBack = (disableAll: boolean) => {
      const id = latestRef.current.tourState.activeTourId;
      sfx('back');
      if (id) markSeen(id);
      if (disableAll) latestRef.current.persisted = SpotlightStorage.setDisabled(true);
      endSession(disableAll ? 'STOP' : 'SKIP');
    };
    const onTargetChanged = (id: string, onCurrentStep: (active: NonNullable<ReturnType<typeof getActive>>) => void) => {
      const active = getActive();
      if (active?.spec.steps.some(s => s.targetId === id)) setTargetsVersion(v => v + 1);
      if (active?.step?.targetId === id) onCurrentStep(active);
    };
    const completeCurrentTour = () => {
      const { tourState: st, override: ov } = latestRef.current;
      const id = st.activeTourId;
      if (id && !meta.shown && !ov.forced) {
        const spec = SPOTLIGHT_BY_ID[id];
        const step = spec?.steps[st.stepIndex] ?? spec?.steps[0];
        const entry = step ? getActiveTarget(step.targetId) : undefined;
        meta.failed.set(id, { targetRef: entry?.ref ?? null, attempts: (meta.failed.get(id)?.attempts ?? 0) + 1 });
      }
      endSession('STOP', id && meta.shown ? id : undefined);
    };

    const publicActions = {
      hasTarget, markSeen,
      remeasure: () => setMeasureNonce(n => n + 1),
      next: () => {
        const st = latestRef.current.tourState;
        if (st.status !== 'active' || !st.activeTourId) return;
        const spec = SPOTLIGHT_BY_ID[st.activeTourId];
        if (!spec) return endSession('STOP');
        sfx('click');
        if (spec.steps[st.stepIndex]?.interaction !== 'tap-target') {
          const nextIdx = spec.steps.findIndex((s, i) => i > st.stepIndex && stepReady(s, true));
          if (nextIdx < 0) return endSession('STOP', spec.id);
          if (nextIdx !== st.stepIndex + 1) return dispatch({ type: 'GOTO', stepId: `${spec.id}::${spec.steps[nextIdx].stepId}` });
        }
        advanceOrFinish(spec, st.stepIndex);
      },
      back: () => {
        const active = getActive();
        if (!active || active.st.stepIndex <= 0) return;
        const isForced = Boolean(latestRef.current.override.forced);
        for (let i = active.st.stepIndex - 1; i >= 0; i--) {
          if (stepReady(active.spec.steps[i], isForced)) {
            sfx('back');
            return dispatch({ type: 'GOTO', stepId: `${active.spec.id}::${active.spec.steps[i].stepId}` });
          }
        }
      },
      skip: () => closeWithBack(false),
      exitAllTutorials: () => closeWithBack(true),
      dismissTransient: (tourId?: string) => {
        const { tourState: st, override: ov } = latestRef.current;
        if (st.status !== 'active' || (tourId && st.activeTourId !== tourId)) return;
        endSession('STOP', st.activeTourId && meta.shown && !ov.forced ? st.activeTourId : undefined);
      },
      setGuidesDisabled: (disabled: boolean) => {
        latestRef.current.persisted = SpotlightStorage.setDisabled(disabled);
        if (disabled && latestRef.current.tourState.status === 'active') endSession('STOP');
      },
      resetAllGuides: () => {
        meta.autoShown.clear();
        meta.failed.clear();
        meta.pendingId = null;
        latestRef.current.persisted = SpotlightStorage.resetAll();
      },
      triggerTour: (tourId: string, options: TriggerTourOptions = {}): boolean => {
        const spec = SPOTLIGHT_BY_ID[tourId];
        if (!spec || spec.enabled === false || !spec.steps.length) return false;
        const force = Boolean(options.force);
        const allowReplay = Boolean(options.allowReplay);
        const { tourState: curSt, override: curOv, autoEnabled: curAuto } = latestRef.current;
        const failed = meta.failed.get(tourId);
        if (force) {
          meta.failed.delete(tourId);
        } else {
          if (!curAuto) return false;
          const latest = (latestRef.current.persisted = SpotlightStorage.get());
          if (latest.disabledAll) return false;
          if (!allowReplay && (latest.seenIds.includes(tourId) || meta.autoShown.has(tourId))) return false;
          if (allowReplay) meta.failed.delete(tourId);
          if (meta.pendingId === tourId || (failed && failed.attempts >= LIMITS.maxFails)) return false;
          if (curSt.status === 'active') {
            const curPrio = curSt.activeTourId ? (SPOTLIGHT_BY_ID[curSt.activeTourId]?.priority ?? 0) : 0;
            if (curOv.forced || curSt.activeTourId === tourId || (spec.priority ?? 0) <= curPrio) return false;
          }
        }
        if (options.when && !options.when()) return false;
        const foundIdx = spec.steps.findIndex(s => hasTarget(s.targetId) || Boolean(s.allowFloatingFallback));
        const blockedBefore = (foundIdx < 0 ? spec.steps : spec.steps.slice(0, foundIdx)).some(s => !s.optional);
        if (!force && (foundIdx < 0 || blockedBefore)) return false;
        const startIdx = foundIdx < 0 ? 0 : foundIdx;
        if (!force) {
          const s0 = spec.steps[startIdx];
          if (failed?.targetRef && s0 && !s0.allowFloatingFallback && getActiveTarget(s0.targetId)?.ref === failed.targetRef) return false;
          if (curSt.status === 'active' && curSt.activeTourId && meta.shown && !curOv.forced) markSeen(curSt.activeTourId);
        }
        meta.shown = false;
        meta.pendingId = tourId;
        meta.lastStepKey = '';
        setView(v => ({
          ...v,
          override: {
            speaker: options.speaker,
            speakerPosition: options.speakerPosition,
            forced: force,
            nonBlocking: Boolean(options.nonBlocking),
            titleOverride: options.titleOverride,
            bodyOverride: options.bodyOverride,
          },
          measuring: true,
        }));
        dispatch({ type: 'START', tourId, fromIndex: startIdx });
        return true;
      },
      registerTarget: (entry: SpotlightTargetEntry) => {
        const stack = meta.targets.get(entry.id) ?? [];
        const idx = stack.findIndex(e => e.ref === entry.ref);
        if (idx >= 0) {
          stack[idx] = entry;
          return;
        }
        stack.push(entry);
        meta.targets.set(entry.id, stack);
        onTargetChanged(entry.id, () => setMeasureNonce(n => n + 1));
      },
      unregisterTarget: (id: string, ref: React.RefObject<View | null>) => {
        const stack = meta.targets.get(id);
        const idx = stack ? stack.findIndex(e => e.ref === ref) : -1;
        const wasTop = Boolean(stack && idx === stack.length - 1);
        if (stack && idx >= 0) stack.splice(idx, 1);
        const remaining = stack?.length ?? 0;
        if (stack && remaining === 0) meta.targets.delete(id);
        onTargetChanged(id, active => {
          if (remaining === 0 && active.step?.advanceOnUnmount) advanceOrFinish(active.spec, active.st.stepIndex);
          else if (wasTop && remaining > 0) setMeasureNonce(n => n + 1);
        });
      },
      notifyTargetActivated: (targetId: string) => {
        const active = getActive();
        if (active?.step?.targetId !== targetId || active.step.interaction !== 'tap-target') return;
        const { spec, st, step } = active;
        if (!step.restMs) return advanceOrFinish(spec, st.stepIndex);
        if (meta.restTimer) return;
        // What the tap did is seen first; then the guide moves on, if it is still where it was.
        meta.restTimer = setTimeout(() => {
          meta.restTimer = null;
          const now = getActive();
          if (now?.spec.id === spec.id && now.st.stepIndex === st.stepIndex) advanceOrFinish(spec, st.stepIndex);
        }, step.restMs);
      },
      registerPortalHost: (hostId: string) => setPortalStack(prev => (prev.includes(hostId) ? prev : [...prev, hostId])),
      unregisterPortalHost: (hostId: string) => setPortalStack(prev => prev.filter(id => id !== hostId)),
    };
    return { publicActions, internal: { getActiveTarget, stepReady, completeCurrentTour } };
  }, []);

  useEffect(() => SpotlightStorage.subscribe(next => {
    latestRef.current.persisted = next;
    for (const id of Array.from(metaRef.current.autoShown)) if (!next.seenIds.includes(id)) metaRef.current.autoShown.delete(id);
    if (next.seenIds.length === 0 && !next.disabledAll) metaRef.current.failed.clear();
    setPersisted(next);
  }), []);

  const activeTour = tourState.status === 'active' && tourState.activeTourId ? SPOTLIGHT_BY_ID[tourState.activeTourId] ?? null : null;
  const activeStep = activeTour && tourState.stepIndex >= 0 ? activeTour.steps[tourState.stepIndex] ?? null : null;

  useEffect(() => {
    if (tourState.status !== 'active' || !activeTour || !activeStep) {
      metaRef.current.pendingId = null;
      metaRef.current.lastStepKey = '';
      setView(v => (v.rect || v.measuring ? { ...v, rect: null, measuring: false } : v));
      return;
    }

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) => new Promise<boolean>(res => void timers.push(setTimeout(() => res(!cancelled), ms)));
    const isTestEnv = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
    const meta = metaRef.current;
    const stepKey = `${activeTour.id}::${tourState.stepIndex}`;
    if (meta.lastStepKey !== stepKey) setView(v => (v.measuring ? v : { ...v, measuring: true }));

    const commitVisible = (resolved: TargetRect | null) => {
      meta.shown = true;
      meta.lastStepKey = stepKey;
      meta.failed.delete(activeTour.id);
      if (!latestRef.current.override.forced) publicActions.markSeen(activeTour.id);
      setView(v => ({ ...v, rect: resolved, measuring: false }));
    };

    void (async () => {
      for (let attempt = 0; attempt < RETRY_DELAYS_MS.length; attempt++) {
        if (attempt > 0 && !(await wait(RETRY_DELAYS_MS[attempt]))) return;
        let entry = internal.getActiveTarget(activeStep.targetId);
        if (entry && attempt === 0 && (Platform.OS === 'web' || entry.scrollRef?.current)) {
          const didScroll = await maybeScrollEntryIntoView(entry, height, latestRef.current.androidTopOffset);
          if (cancelled) return;
          if (didScroll) {
            if (!(await wait(Platform.OS === 'web' ? 32 : 280))) return;
            attempt = 1;
            entry = internal.getActiveTarget(activeStep.targetId);
          }
        }
        const rect = await measureSpotlightEntry(entry, latestRef.current.androidTopOffset);
        if (cancelled) return;
        if (rect) {
          commitVisible(rect);
          if (!isTestEnv) {
            let last = rect;
            for (let stable = 0, elapsed = 0; stable < 2 && elapsed < LIMITS.settleMaxMs; elapsed += LIMITS.settleMs) {
              if (!(await wait(LIMITS.settleMs))) return;
              const settled = await measureSpotlightEntry(internal.getActiveTarget(activeStep.targetId), latestRef.current.androidTopOffset);
              if (cancelled || !settled) return;
              if (rectsClose(settled, last, 1)) stable += 1;
              else {
                stable = 0;
                last = settled;
                setView(v => ({ ...v, rect: settled }));
              }
            }
          }
          return;
        }
      }
      const isForced = Boolean(latestRef.current.override.forced);
      const hasLater = activeTour.steps.slice(tourState.stepIndex + 1).some(s => internal.stepReady(s, isForced));
      if (activeStep.allowFloatingFallback || (isForced && (!activeStep.optional || (!metaRef.current.shown && !hasLater)))) commitVisible(null);
      else if (tourState.stepIndex < activeTour.steps.length - 1) dispatch({ type: 'NEXT' });
      else internal.completeCurrentTour();
    })();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [tourState.status, tourState.activeTourId, tourState.stepIndex, activeTour, activeStep, width, height, measureNonce, publicActions, internal]);

  useEffect(() => {
    if (tourState.status !== 'active' || !activeStep || Platform.OS !== 'web' || typeof window === 'undefined') return;
    let disposed = false;
    let rafId: number | null = null;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      rafId = null;
      const entry = !disposed ? internal.getActiveTarget(activeStep.targetId) : undefined;
      if (entry) {
        void measureSpotlightEntry(entry, latestRef.current.androidTopOffset).then(nextRect => {
          if (!disposed && nextRect) setView(v => (v.rect && rectsClose(v.rect, nextRect, 0.5) ? v : { ...v, rect: nextRect }));
        });
      }
    };
    const schedule = () => {
      if (!disposed && rafId === null) {
        if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(flush);
        else flush();
      }
    };
    const onResize = () => {
      schedule();
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!disposed) setMeasureNonce(n => n + 1);
      }, 90);
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', schedule, true);
      if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      if (resizeTimer) clearTimeout(resizeTimer);
    };
  }, [tourState.status, activeStep, internal]);

  const activePortalHostId = portalStack.length ? portalStack[portalStack.length - 1] : null;

  const session = useMemo<ActiveSpotlightSession | null>(() => {
    void targetsVersion;
    if (tourState.status !== 'active' || !activeTour || !activeStep) return null;
    const isForced = Boolean(view.override.forced);
    const available: number[] = [];
    let sawTap = false;
    for (let i = 0; i < activeTour.steps.length; i++) {
      const s = activeTour.steps[i];
      const mounted = publicActions.hasTarget(s.targetId);
      if (i === tourState.stepIndex || mounted || s.allowFloatingFallback || (!s.optional && (isForced || i > tourState.stepIndex)) || (i > tourState.stepIndex && sawTap && s.optional)) {
        available.push(i);
        if (i >= tourState.stepIndex && s.interaction === 'tap-target' && (mounted || i === tourState.stepIndex)) sawTap = true;
      }
    }
    const stepIndex = Math.max(0, available.indexOf(tourState.stepIndex));
    const totalSteps = Math.max(1, available.length);
    const resolvedStep: SpotlightStepSpec =
      tourState.stepIndex === 0 && (view.override.titleOverride || view.override.bodyOverride)
        ? {
            ...activeStep,
            ...(view.override.titleOverride ? { title: view.override.titleOverride } : null),
            ...(view.override.bodyOverride ? { body: view.override.bodyOverride } : null),
          }
        : activeStep;
    return {
      tour: activeTour, step: resolvedStep, stepIndex, totalSteps,
      isFirst: stepIndex === 0, isLast: stepIndex >= totalSteps - 1,
      speaker: view.override.speaker ?? speaker,
      speakerPosition: view.override.speakerPosition ?? activeTour.speakerPosition,
      rect: view.rect, measuring: view.measuring,
      nonBlocking: Boolean(view.override.nonBlocking),
    };
  }, [tourState.status, tourState.stepIndex, activeTour, activeStep, view, speaker, targetsVersion, publicActions]);

  const isBlockingActive = tourState.status === 'active' && !view.override.nonBlocking;
  const value = useMemo<SpotlightContextValue>(
    () => ({
      ...publicActions, persisted, isActive: tourState.status === 'active', isBlockingActive, session,
      speaker, setSpeaker, autoEnabled, setAutoEnabled, activePortalHostId, tourState,
    }),
    [publicActions, persisted, tourState, isBlockingActive, session, speaker, autoEnabled, activePortalHostId]
  );

  return (
    <SpotlightContext.Provider value={value}>
      {children}
      {activePortalHostId === null && renderOverlay ? renderOverlay() : null}
    </SpotlightContext.Provider>
  );
};

export const useSpotlightOptional = (): SpotlightContextValue | null => useContext(SpotlightContext);
export const useSpotlight = (): SpotlightContextValue => {
  const ctx = useContext(SpotlightContext);
  if (!ctx) throw new Error('useSpotlight must be used inside SpotlightProvider');
  return ctx;
};
