/**
 * Interruptible animated modal host (Web portal implementation).
 */
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { MotionModalProps } from './MotionModal';

export type { MotionModalProps };

const useIsomorphicLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect;
const { createPortal } = require('react-dom') as {
  createPortal: (children: React.ReactNode, container: Element) => React.ReactPortal;
};
const STYLE_TAG_ID = 'nshapes-motion-modal-css';
const activeModalStack: string[] = [];

function ensureExitStyles(): void {
  if (typeof document === 'undefined' || !document.head || document.getElementById(STYLE_TAG_ID)) return;
  const styleEl = document.createElement('style');
  styleEl.id = STYLE_TAG_ID;
  styleEl.textContent = 'div[data-motion-modal-exiting="true"], div[data-motion-modal-exiting="true"] * { pointer-events: none !important; }';
  document.head.appendChild(styleEl);
}

const MotionModalPortal: React.FC<MotionModalProps> = ({ interactive, onRequestClose, transparent = true, testID, children }) => {
  const modalId = useId();
  const onRequestCloseRef = useRef(onRequestClose);
  onRequestCloseRef.current = onRequestClose;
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

    let sawEscapeKeyDown = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || activeModalStack[activeModalStack.length - 1] !== modalId) return;
      sawEscapeKeyDown = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !sawEscapeKeyDown) return;
      sawEscapeKeyDown = false;
      if (activeModalStack[activeModalStack.length - 1] !== modalId) return;
      e.stopPropagation();
      onRequestCloseRef.current?.();
    };
    const onBlur = () => { sawEscapeKeyDown = false; };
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
    position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, zIndex: 9999,
    display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
    backgroundColor: transparent ? 'transparent' : '#FFFFFF',
    pointerEvents: interactive ? 'auto' : 'none', overflow: 'hidden',
  };

  return createPortal(
    React.createElement('div', {
      'data-testid': testID, 'data-motion-modal-exiting': interactive ? 'false' : 'true',
      role: interactive ? 'dialog' : undefined, 'aria-modal': interactive ? true : undefined,
      'aria-hidden': interactive ? undefined : true, style: containerStyle,
    }, children),
    hostEl
  );
};

export const MotionModal: React.FC<MotionModalProps> = props => (props.visible ? <MotionModalPortal {...props} /> : null);
