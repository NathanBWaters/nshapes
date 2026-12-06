/**
 * Interruptible animated modal host (Web implementation).
 *
 * React Native Web's `<Modal>` wraps children inside fixed `ModalAnimation` and
 * `ModalContent` divs (`z-index: 9999`, default `pointer-events: auto`) and a
 * `ModalFocusTrap`, so keeping `<Modal visible={mounted}>` alive during an exit
 * animation swallows taps meant for the screen underneath.
 *
 * This web portal mounts directly to `document.body` and flips
 * `data-motion-modal-exiting="true"` synchronously on the render `interactive`
 * becomes `false`, applying `pointer-events: none !important` across the entire
 * exiting subtree (beating RN Web's `Pressable` `box-none > *` rule) so clicks
 * pass straight through to the underlying screen on frame 0 of exit.
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { MotionModalProps } from './MotionModal';

const useIsomorphicLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect;

export type { MotionModalProps };

const { createPortal } = require('react-dom') as {
  createPortal: (children: React.ReactNode, container: Element) => React.ReactPortal;
};

const STYLE_TAG_ID = 'nshapes-motion-modal-css';
const activeModalStack: string[] = [];

function ensureExitStyles(): void {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_TAG_ID)) return;
  const styleEl = document.createElement('style');
  styleEl.id = STYLE_TAG_ID;
  styleEl.textContent =
    'div[data-motion-modal-exiting="true"], div[data-motion-modal-exiting="true"] * { pointer-events: none !important; }';
  document.head.appendChild(styleEl);
}

const MotionModalPortal: React.FC<MotionModalProps> = ({
  interactive,
  onRequestClose,
  transparent = true,
  testID,
  children,
}) => {
  const modalId = useId();
  const onRequestCloseRef = useRef(onRequestClose);
  onRequestCloseRef.current = onRequestClose;
  const [hostEl] = useState<HTMLDivElement | null>(() => {
    if (typeof document === 'undefined') return null;
    return document.createElement('div');
  });

  useIsomorphicLayoutEffect(() => {
    if (!hostEl || typeof document === 'undefined' || !document.body) return;
    ensureExitStyles();
    if (!hostEl.parentNode) {
      document.body.appendChild(hostEl);
    }
    return () => {
      if (hostEl.parentNode) {
        hostEl.parentNode.removeChild(hostEl);
      }
    };
  }, [hostEl]);

  useEffect(() => {
    if (!interactive || typeof document === 'undefined') return;
    const prevIdx = activeModalStack.indexOf(modalId);
    if (prevIdx !== -1) activeModalStack.splice(prevIdx, 1);
    activeModalStack.push(modalId);

    // Only close on keyup('Escape') when we observed the matching keydown('Escape') while
    // this modal was already top-of-stack and unhandled by app-level keyboard shortcuts.
    // Otherwise opening a modal via keydown('Escape') (e.g. Prism / Adventure Pause) would
    // immediately close on the keyup of that same keypress.
    let sawEscapeKeyDown = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
      if (activeModalStack[activeModalStack.length - 1] !== modalId) return;
      sawEscapeKeyDown = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!sawEscapeKeyDown) return;
      sawEscapeKeyDown = false;
      if (activeModalStack[activeModalStack.length - 1] !== modalId) return;
      e.stopPropagation();
      onRequestCloseRef.current?.();
    };
    const onBlur = () => {
      sawEscapeKeyDown = false;
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onKeyDown, false);
      window.addEventListener('blur', onBlur, false);
    }
    document.addEventListener('keyup', onKeyUp, false);
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onKeyDown, false);
        window.removeEventListener('blur', onBlur, false);
      }
      document.removeEventListener('keyup', onKeyUp, false);
      const idx = activeModalStack.indexOf(modalId);
      if (idx !== -1) activeModalStack.splice(idx, 1);
    };
  }, [interactive, modalId]);

  if (!hostEl) return null;

  const containerStyle: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
    backgroundColor: transparent ? 'transparent' : '#FFFFFF',
    pointerEvents: interactive ? 'auto' : 'none',
    overflow: 'hidden',
  };

  return createPortal(
    React.createElement(
      'div',
      {
        'data-testid': testID,
        'data-motion-modal-exiting': interactive ? 'false' : 'true',
        role: interactive ? 'dialog' : undefined,
        'aria-modal': interactive ? true : undefined,
        'aria-hidden': interactive ? undefined : true,
        style: containerStyle,
      },
      children
    ),
    hostEl
  );
};

export const MotionModal: React.FC<MotionModalProps> = props => {
  if (!props.visible) return null;
  return <MotionModalPortal {...props} />;
};
