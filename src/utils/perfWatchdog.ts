import { getIsAppActive, subscribeAppActive } from '@/utils/appLifecycle';

export const MAX_CONCURRENT_FRAME_LOOPS = 12;

export type PerfViolationKind =
  | 'excessive-frame-loops' | 'background-frame-loop' | 'background-interval' | 'background-animation' | 'background-audio' | 'render-storm';

export interface PerfViolation { kind: PerfViolationKind; detail: string; atMs: number; }
export interface PerfAudioStatus {
  state: string;
  voiceCount: number;
  idleSuspended?: boolean;
  schedulerIntervalMs?: number;
  musicDspActive?: boolean;
  speakerMuted?: boolean;
  masterHealCount?: number;
  samplerReady?: boolean;
  samplerBakedHits?: number;
  samplerLiveFallbacks?: number;
}
export interface PerfSnapshot {
  appActive: boolean;
  activeFrameLoops: number;
  frameLoopsByLabel: Record<string, number>;
  activeIntervals: number;
  intervalsByLabel: Record<string, number>;
  activeInfiniteAnimations: number;
  infiniteAnimationsByLabel: Record<string, number>;
  audio: PerfAudioStatus;
  violations: PerfViolation[];
}

const MAX_VIOLATIONS = 100;
const frameLoops = { count: 0, byLabel: {} as Record<string, number> };
const intervals = { count: 0, byLabel: {} as Record<string, number> };
const infiniteAnimations = { count: 0, byLabel: {} as Record<string, number> };
let excessiveWarned = false;
let audioInspector: (() => PerfAudioStatus) | null = null;
const violations: PerfViolation[] = [];
const renderWindows = new Map<string, { windowStartMs: number; count: number; warned: boolean }>();
let renderStormOverride: boolean | null = null;
let installedUnsub: (() => void) | null = null;
let bgAuditTimer: ReturnType<typeof setTimeout> | null = null;

const isDevRuntime = (): boolean =>
  typeof __DEV__ !== 'undefined' && Boolean(__DEV__) && !(typeof process !== 'undefined' && process.env?.NODE_ENV === 'test');

const pushViolation = (kind: PerfViolationKind, detail: string): void => {
  violations.push({ kind, detail, atMs: Date.now() });
  if (violations.length > MAX_VIOLATIONS) violations.shift();
  if (isDevRuntime()) console.warn(`[TrioEvo Perf] ${kind}: ${detail}`);
};

function trackResource(
  bucket: { count: number; byLabel: Record<string, number> },
  bgKind: 'background-frame-loop' | 'background-interval' | 'background-animation',
  label: string,
  onChange?: () => void,
): () => void {
  bucket.count += 1;
  bucket.byLabel[label] = (bucket.byLabel[label] ?? 0) + 1;
  if (!getIsAppActive()) pushViolation(bgKind, label);
  onChange?.();
  let cleaned = false;
  return () => {
    if (cleaned) return;
    cleaned = true;
    bucket.count = Math.max(0, bucket.count - 1);
    const rem = (bucket.byLabel[label] ?? 0) - 1;
    if (rem <= 0) delete bucket.byLabel[label];
    else bucket.byLabel[label] = rem;
    onChange?.();
  };
}

export const registerFrameLoop = (label: string): (() => void) =>
  trackResource(frameLoops, 'background-frame-loop', label, () => {
    if (frameLoops.count > MAX_CONCURRENT_FRAME_LOOPS && !excessiveWarned) {
      excessiveWarned = true;
      pushViolation('excessive-frame-loops', `${frameLoops.count} active (max ${MAX_CONCURRENT_FRAME_LOOPS}) triggered by ${label}`);
    } else if (frameLoops.count <= MAX_CONCURRENT_FRAME_LOOPS) {
      excessiveWarned = false;
    }
  });

export const registerInterval = (label: string): (() => void) =>
  trackResource(intervals, 'background-interval', label);

export const registerInfiniteAnimation = (label: string): (() => void) =>
  trackResource(infiniteAnimations, 'background-animation', label);

export const registerAudioInspector = (fn: () => PerfAudioStatus): void => { audioInspector = fn; };
export const setRenderStormDetection = (enabled: boolean): void => { renderStormOverride = enabled; };

export function recordComponentRender(name: string, maxCommitsPerSec = 60): void {
  if (!(renderStormOverride ?? isDevRuntime()) || !getIsAppActive()) return;
  const now = Date.now();
  const prev = renderWindows.get(name);
  if (!prev || now - prev.windowStartMs >= 1000) {
    renderWindows.set(name, { windowStartMs: now, count: 1, warned: false });
    return;
  }
  prev.count += 1;
  if (prev.count > maxCommitsPerSec && !prev.warned) {
    prev.warned = true;
    pushViolation('render-storm', `${name} rendered ${prev.count} times in <=1000ms`);
  }
}

export function getPerfSnapshot(): PerfSnapshot {
  return {
    appActive: getIsAppActive(),
    activeFrameLoops: frameLoops.count,
    frameLoopsByLabel: { ...frameLoops.byLabel },
    activeIntervals: intervals.count,
    intervalsByLabel: { ...intervals.byLabel },
    activeInfiniteAnimations: infiniteAnimations.count,
    infiniteAnimationsByLabel: { ...infiniteAnimations.byLabel },
    audio: audioInspector ? audioInspector() : { state: 'uninitialized', voiceCount: 0 },
    violations: [...violations],
  };
}

export function resetPerfViolations(): void {
  violations.length = 0;
  renderWindows.clear();
  excessiveWarned = frameLoops.count > MAX_CONCURRENT_FRAME_LOOPS;
}

export function installPerfWatchdog(): () => void {
  if (typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>).__TRIOEVO_PERF__ = {
      getSnapshot: getPerfSnapshot,
      resetViolations: resetPerfViolations,
    };
  }
  if (installedUnsub) return installedUnsub;

  const clearAudit = () => {
    if (bgAuditTimer !== null) { clearTimeout(bgAuditTimer); bgAuditTimer = null; }
  };

  const unsubApp = subscribeAppActive(active => {
    clearAudit();
    if (active) return;
    bgAuditTimer = setTimeout(() => {
      bgAuditTimer = null;
      if (getIsAppActive()) return;
      if (frameLoops.count > 0) {
        pushViolation('background-frame-loop', `${frameLoops.count} active (${Object.keys(frameLoops.byLabel).join(', ') || 'unknown'})`);
      }
      if (intervals.count > 0) {
        pushViolation('background-interval', `${intervals.count} active (${Object.keys(intervals.byLabel).join(', ') || 'unknown'})`);
      }
      if (infiniteAnimations.count > 0) {
        pushViolation('background-animation', `${infiniteAnimations.count} active (${Object.keys(infiniteAnimations.byLabel).join(', ') || 'unknown'})`);
      }
      const audio = audioInspector?.();
      if (audio?.state === 'running') {
        pushViolation('background-audio', `AudioContext still running (${audio.voiceCount} voices)`);
      }
    }, 150);
    (bgAuditTimer as unknown as { unref?: () => void })?.unref?.();
  });

  return (installedUnsub = () => { clearAudit(); unsubApp(); installedUnsub = null; });
}
