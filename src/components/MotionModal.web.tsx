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
  styleEl.textContent = 'div[data-motion-modal-exiting="true"], div[data-motion-modal-exiting="true"] * { pointer-events: none !important; }';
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
    pointerEvents: interactive ? 'auto' : 'none', overflow: 'hidden',
    overscrollBehavior: 'contain',
    outline: 'none',
  };

  return createPortal(
    React.createElement('div', {
      ref: dialogRef,
      tabIndex: interactive ? -1 : undefined,
      'data-testid': testID, 'data-motion-modal-exiting': interactive ? 'false' : 'true',
      role: interactive ? 'dialog' : undefined, 'aria-modal': interactive ? true : undefined,
      'aria-label': interactive ? accessibilityLabel : undefined,
      'aria-hidden': interactive ? undefined : true, style: containerStyle,
    }, children),
    hostEl
  );
};

export const MotionModal: React.FC<MotionModalProps> = props => (props.visible ? <MotionModalPortal {...props} /> : null);
