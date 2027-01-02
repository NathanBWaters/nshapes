/**
 * Interruptible animated modal host (Web portal implementation) with WCAG focus trapping,
 * initial focus, focus restoration, and customizable `cancel` keybinding support.
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { matchesAction, normalizeKey } from '@/utils/keybindings';
import type { MotionModalProps } from './MotionModal';

export type { MotionModalProps };

const useIsomorphicLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect;
const { createPortal } = require('react-dom') as {
  createPortal: (children: React.ReactNode, container: Element) => React.ReactPortal;
};
const STYLE_TAG_ID = 'trioevo-motion-modal-css';
const activeModalStack: string[] = [];

/**
 * Tracks the most recent pointer/touch gesture initiated inside any interactive web modal so
 * closing or unmounting a modal mid-gesture (e.g., on press-in/touchstart/touchend before the
 * browser's trailing `click` or mobile synthetic compatibility mouse events fire) can never
 * bleed through and activate anything behind the modal.
 */
interface ModalGestureState {
  downAt: number;
  x: number;
  y: number;
  isTouch: boolean;
  clickCompleted: boolean;
}

const MODAL_GESTURE_RECENT_MS = 1500;
const POST_CLOSE_SHIELD_MS = 420;
const POST_CLOSE_TOUCH_RADIUS_PX = 40;

let lastModalGesture: ModalGestureState | null = null;
let disarmActiveShield: (() => void) | null = null;

function extractPoint(e: unknown): { x: number; y: number } {
  if (!e || typeof e !== 'object') return { x: 0, y: 0 };
  const ev = e as {
    clientX?: number;
    clientY?: number;
    touches?: { length: number; [0]?: { clientX?: number; clientY?: number } };
    changedTouches?: { length: number; [0]?: { clientX?: number; clientY?: number } };
  };
  if (ev.touches && ev.touches.length > 0 && ev.touches[0]) {
    return { x: ev.touches[0].clientX ?? 0, y: ev.touches[0].clientY ?? 0 };
  }
  if (ev.changedTouches && ev.changedTouches.length > 0 && ev.changedTouches[0]) {
    return { x: ev.changedTouches[0].clientX ?? 0, y: ev.changedTouches[0].clientY ?? 0 };
  }
  return { x: ev.clientX ?? 0, y: ev.clientY ?? 0 };
}

function recordModalGestureDown(e: unknown, isTouch: boolean): void {
  const { x, y } = extractPoint(e);
  lastModalGesture = {
    downAt: Date.now(),
    x,
    y,
    isTouch: isTouch || (lastModalGesture !== null && lastModalGesture.isTouch && Date.now() - lastModalGesture.downAt < 80),
    clickCompleted: false,
  };
}

function recordModalGestureClick(): void {
  if (lastModalGesture) {
    lastModalGesture.clickCompleted = true;
  }
}

function armPostModalClickShield(gesture: ModalGestureState): void {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  if (disarmActiveShield) {
    disarmActiveShield();
    disarmActiveShield = null;
  }

  const armedAt = Date.now();
  const midGesture = !gesture.clickCompleted;
  let sawRelease = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const isNearGesture = (e: Event): boolean => {
    const pt = extractPoint(e);
    if (pt.x === 0 && pt.y === 0 && gesture.x === 0 && gesture.y === 0) return true;
    return Math.hypot(pt.x - gesture.x, pt.y - gesture.y) <= POST_CLOSE_TOUCH_RADIUS_PX;
  };

  const cleanup = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('pointerdown', onFreshStart, true);
      document.removeEventListener('touchstart', onFreshStart, true);
      document.removeEventListener('mousedown', onTrailing, true);
      document.removeEventListener('pointerup', onTrailing, true);
      document.removeEventListener('mouseup', onTrailing, true);
      document.removeEventListener('touchend', onTrailing, true);
      document.removeEventListener('click', onTrailing, true);
    }
    if (disarmActiveShield === cleanup) disarmActiveShield = null;
  };

  const swallow = (e: Event) => {
    if (e.cancelable !== false && typeof e.preventDefault === 'function') e.preventDefault();
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof (e as Event & { stopImmediatePropagation?: () => void }).stopImmediatePropagation === 'function') {
      (e as Event & { stopImmediatePropagation: () => void }).stopImmediatePropagation();
    }
  };

  const onFreshStart = (e: Event) => {
    // A brand-new finger touch or a fresh pointerdown after the previous gesture released
    // means the player intentionally started a new interaction — disarm immediately.
    const isFreshTouch = e.type === 'touchstart';
    const ptrType = (e as PointerEvent).pointerType;
    const elapsed = Date.now() - armedAt;
    if (isFreshTouch && (sawRelease || elapsed > 25)) {
      cleanup();
      return;
    }
    if (e.type === 'pointerdown' && (sawRelease || (!midGesture && ptrType !== 'mouse') || elapsed > 80)) {
      cleanup();
    }
  };

  const onTrailing = (e: Event) => {
    if (Date.now() - armedAt > POST_CLOSE_SHIELD_MS) {
      cleanup();
      return;
    }
    if (midGesture) {
      // A modal closed BEFORE the tap/click finished: block the trailing release + click from hitting behind it.
      if (e.type === 'touchend' || e.type === 'pointerup' || e.type === 'mouseup') {
        sawRelease = true;
        swallow(e);
        return;
      }
      if (e.type === 'mousedown') {
        // Synthetic touch compatibility mousedown (or stale mousedown while finger still down) — swallow.
        // If a mouse user already released and starts a fresh mouse click later, let it through and disarm.
        if (sawRelease && !gesture.isTouch) {
          cleanup();
          return;
        }
        swallow(e);
        return;
      }
      if (e.type === 'click') {
        swallow(e);
        cleanup();
        return;
      }
      return;
    }

    // Completed touch gesture: only absorb phantom compatibility mouse/click events near the same spot.
    if (gesture.isTouch && (e.type === 'mousedown' || e.type === 'mouseup' || e.type === 'click') && isNearGesture(e)) {
      swallow(e);
      if (e.type === 'click') cleanup();
    }
  };

  document.addEventListener('pointerdown', onFreshStart, true);
  document.addEventListener('touchstart', onFreshStart, true);
  document.addEventListener('mousedown', onTrailing, true);
  document.addEventListener('pointerup', onTrailing, true);
  document.addEventListener('mouseup', onTrailing, true);
  document.addEventListener('touchend', onTrailing, { capture: true, passive: false });
  document.addEventListener('click', onTrailing, true);

  timer = setTimeout(cleanup, POST_CLOSE_SHIELD_MS);
  disarmActiveShield = cleanup;
}

/** Test-only helper to clear modal gesture/ghost-click state between unit tests. */
export function __resetMotionModalShieldForTests(): void {
  lastModalGesture = null;
  if (disarmActiveShield) {
    disarmActiveShield();
    disarmActiveShield = null;
  }
}

type InertHTMLElement = HTMLElement & {
  inert?: boolean;
  setAttribute?: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
  hasAttribute?: (name: string) => boolean;
};

let inertRootCount = 0;
let inertRootWasAlreadyInert = false;

function acquireRootInert(): void {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  if (inertRootCount === 0) {
    const rootEl = document.getElementById('root') as InertHTMLElement | null;
    if (rootEl) {
      inertRootWasAlreadyInert = Boolean(
        rootEl.inert || (typeof rootEl.hasAttribute === 'function' && rootEl.hasAttribute('inert'))
      );
      if (!inertRootWasAlreadyInert) {
        rootEl.inert = true;
        if (typeof rootEl.setAttribute === 'function') rootEl.setAttribute('inert', '');
      }
    } else {
      inertRootWasAlreadyInert = false;
    }
  }
  inertRootCount += 1;
}

function releaseRootInert(): void {
  if (inertRootCount <= 0) return;
  inertRootCount -= 1;
  if (inertRootCount > 0) return;
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  if (!inertRootWasAlreadyInert) {
    const rootEl = document.getElementById('root') as InertHTMLElement | null;
    if (rootEl) {
      rootEl.inert = false;
      if (typeof rootEl.removeAttribute === 'function') rootEl.removeAttribute('inert');
    }
  }
  inertRootWasAlreadyInert = false;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[role="button"]:not([aria-disabled="true"])',
  '[role="switch"]:not([aria-disabled="true"])',
  '[role="link"]:not([aria-disabled="true"])',
].join(', ');

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
};

const isElementHidden = (el: HTMLElement): boolean => {
  if (el.getAttribute('aria-hidden') === 'true') return true;
  if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return true;
  if (typeof el.closest === 'function' && el.closest('[aria-hidden="true"]')) return true;
  return false;
};

const getFocusableElements = (container: HTMLElement): HTMLElement[] => {
  if (typeof container.querySelectorAll !== 'function') return [];
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter(el => !isElementHidden(el) && typeof el.focus === 'function');
};

function ensureExitStyles(): void {
  if (typeof document === 'undefined' || !document.head || document.getElementById(STYLE_TAG_ID)) return;
  const styleEl = document.createElement('style');
  styleEl.id = STYLE_TAG_ID;
  // Exiting modal stays a full-screen touch absorber so taps on a visibly closing modal
  // never pass through to controls behind it, while all descendants are non-interactive.
  styleEl.textContent =
    'div[data-motion-modal-exiting="true"] { pointer-events: auto !important; } div[data-motion-modal-exiting="true"] * { pointer-events: none !important; }';
  document.head.appendChild(styleEl);
}

const MotionModalPortal: React.FC<MotionModalProps> = ({
  interactive, onRequestClose, transparent = true, accessibilityLabel, testID, children,
}) => {
  const modalId = useId();
  const onRequestCloseRef = useRef(onRequestClose);
  onRequestCloseRef.current = onRequestClose;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [hostEl] = useState<HTMLDivElement | null>(() => (typeof document === 'undefined' ? null : document.createElement('div')));

  useIsomorphicLayoutEffect(() => {
    if (!hostEl || typeof document === 'undefined' || !document.body) return;
    ensureExitStyles();
    if (!hostEl.parentNode) document.body.appendChild(hostEl);
    return () => { if (hostEl.parentNode) hostEl.parentNode.removeChild(hostEl); };
  }, [hostEl]);

  useEffect(() => {
    if (!interactive || typeof document === 'undefined') return;
    const prevIdx = activeModalStack.indexOf(modalId);
    if (prevIdx !== -1) activeModalStack.splice(prevIdx, 1);
    activeModalStack.push(modalId);

    // Capture `document.activeElement` BEFORE marking `#root` inert: under the WHATWG HTML
    // `inert` spec, setting `rootEl.inert = true` synchronously triggers focus fixup and blurs
    // any focused element inside `#root` back to `document.body`.
    const dialog = dialogRef.current;
    const rawActive = document.activeElement as HTMLElement | null | undefined;
    const prevEl =
      rawActive && typeof rawActive === 'object' && typeof rawActive.focus === 'function'
        ? rawActive
        : null;
    if (prevEl && (!dialog || typeof dialog.contains !== 'function' || !dialog.contains(prevEl))) {
      previousFocusRef.current = prevEl;
    }

    acquireRootInert();

    const focusInitial = () => {
      const el = dialogRef.current;
      if (!el || activeModalStack[activeModalStack.length - 1] !== modalId) return;
      if (document.activeElement && typeof el.contains === 'function' && el.contains(document.activeElement)) return;
      const focusables = getFocusableElements(el);
      if (focusables.length > 0) focusables[0].focus();
      else if (typeof el.focus === 'function') el.focus();
    };
    focusInitial();
    const rafId = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(focusInitial) : null;

    let sawCancelKeyDown: string | null = null;
    const isCancelEvent = (e: KeyboardEvent): boolean => {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      const norm = normalizeKey(e.key);
      if (!norm) return false;
      if (norm !== 'Escape' && isEditableTarget(e.target)) return false;
      return matchesAction(norm, 'cancel');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (activeModalStack[activeModalStack.length - 1] !== modalId) return;
      if (e.key === 'Tab') {
        const el = dialogRef.current;
        if (!el) return;
        const focusables = getFocusableElements(el);
        if (focusables.length === 0) {
          e.preventDefault();
          if (typeof el.focus === 'function') el.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || active === el || !el.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !el.contains(active)) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.repeat || e.defaultPrevented) return;
      if (isCancelEvent(e)) {
        sawCancelKeyDown = normalizeKey(e.key);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!sawCancelKeyDown) return;
      const norm = normalizeKey(e.key);
      if (norm !== sawCancelKeyDown) return;
      sawCancelKeyDown = null;
      if (activeModalStack[activeModalStack.length - 1] !== modalId) return;
      e.stopPropagation();
      onRequestCloseRef.current?.();
    };

    const onFocusIn = (e: FocusEvent) => {
      if (activeModalStack[activeModalStack.length - 1] !== modalId) return;
      const el = dialogRef.current;
      const target = e.target as Node | null;
      if (!el || !target || (typeof el.contains === 'function' && el.contains(target))) return;
      const focusables = getFocusableElements(el);
      if (focusables.length > 0) focusables[0].focus();
      else if (typeof el.focus === 'function') el.focus();
    };

    const onBlur = () => { sawCancelKeyDown = null; };
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('keydown', onKeyDown, false);
      window.addEventListener('blur', onBlur, false);
    }
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('keyup', onKeyUp, false);
      document.addEventListener('focusin', onFocusIn, false);
    }

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', onKeyDown, false);
        window.removeEventListener('blur', onBlur, false);
      }
      if (typeof document.removeEventListener === 'function') {
        document.removeEventListener('keyup', onKeyUp, false);
        document.removeEventListener('focusin', onFocusIn, false);
      }
      const wasTop = activeModalStack[activeModalStack.length - 1] === modalId;
      const idx = activeModalStack.indexOf(modalId);
      if (idx !== -1) activeModalStack.splice(idx, 1);
      // If a gesture started inside this modal and has not finished its `click` (or was a touch
      // tap that may emit compatibility mouse/click events), shield the underlying screen from
      // trailing click-through events.
      const gesture = lastModalGesture;
      if (
        gesture &&
        Date.now() - gesture.downAt < MODAL_GESTURE_RECENT_MS &&
        (!gesture.clickCompleted || gesture.isTouch)
      ) {
        armPostModalClickShield(gesture);
        lastModalGesture = null;
      }
      // Release `#root` inert BEFORE restoring focus so the browser accepts `.focus()` on the invoker.
      releaseRootInert();
      if (wasTop) {
        const restoreTarget = previousFocusRef.current;
        previousFocusRef.current = null;
        if (restoreTarget && restoreTarget.isConnected !== false && typeof restoreTarget.focus === 'function') {
          try { restoreTarget.focus(); } catch { /* ignore */ }
        }
      }
    };
  }, [interactive, modalId]);

  if (!hostEl) return null;
  const containerStyle: React.CSSProperties = {
    position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, zIndex: 9999,
    display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
    backgroundColor: transparent ? 'transparent' : '#FFFFFF',
    // Keep pointer-events active through exit so touching a visibly closing modal absorbs the
    // gesture instead of passing through to buttons/items behind it.
    pointerEvents: 'auto', overflow: 'hidden',
    overscrollBehavior: 'contain',
    outline: 'none',
  };

  // Stop React synthetic event bubbling out of `createPortal` into parent React trees
  // (e.g., nested modals or pressable ancestors), and absorb non-passive events while exiting.
  const stopBubble = (e: { stopPropagation?: () => void; preventDefault?: () => void; cancelable?: boolean }) => {
    e.stopPropagation?.();
    if (!interactive && e.cancelable !== false) e.preventDefault?.();
  };
  // React registers touch listeners as passive on Web: never call `preventDefault` inside them.
  const stopTouchBubble = (e: { stopPropagation?: () => void }) => {
    e.stopPropagation?.();
  };

  return createPortal(
    React.createElement('div', {
      ref: dialogRef,
      tabIndex: interactive ? -1 : undefined,
      'data-testid': testID, 'data-motion-modal-exiting': interactive ? 'false' : 'true',
      role: interactive ? 'dialog' : undefined, 'aria-modal': interactive ? true : undefined,
      'aria-label': interactive ? accessibilityLabel : undefined,
      'aria-hidden': interactive ? undefined : true, style: containerStyle,
      onPointerDownCapture: (e: unknown) => {
        if (!interactive) return;
        const ptrType = (e as { pointerType?: string } | null)?.pointerType;
        recordModalGestureDown(e, ptrType === 'touch');
      },
      onTouchStartCapture: (e: unknown) => {
        if (!interactive) return;
        recordModalGestureDown(e, true);
      },
      onMouseDownCapture: (e: unknown) => {
        if (!interactive) return;
        recordModalGestureDown(e, false);
      },
      onClickCapture: () => {
        if (!interactive) return;
        recordModalGestureClick();
      },
      onClick: stopBubble,
      onMouseDown: stopBubble,
      onMouseUp: stopBubble,
      onPointerDown: stopBubble,
      onPointerUp: stopBubble,
      onTouchStart: stopTouchBubble,
      onTouchEnd: stopTouchBubble,
      onContextMenu: stopBubble,
    }, children),
    hostEl
  );
};

export const MotionModal: React.FC<MotionModalProps> = props => (props.visible ? <MotionModalPortal {...props} /> : null);
