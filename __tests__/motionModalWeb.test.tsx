/**
 * Behavioral tests for Web MotionModal (#72):
 * focus trapping (Tab / Shift+Tab / focusin), initial focus, focus restoration,
 * and custom KeybindingsStorage `cancel` binding support.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { KeybindingsStorage } from '@/utils/keybindings';
import { storage } from '@/utils/storage';

jest.mock('react-dom', () => ({
  createPortal: (node: React.ReactNode) => node,
}));

interface MockEl {
  tagName: string;
  style: Record<string, string>;
  parentNode: MockEl | null;
  children: MockEl[];
  isConnected: boolean;
  attrs: Record<string, string>;
  focus: jest.Mock;
  getAttribute: (k: string) => string | null;
  closest: (sel: string) => MockEl | null;
  contains: (node: unknown) => boolean;
  querySelectorAll: (sel: string) => MockEl[];
  appendChild: (child: MockEl) => MockEl;
  removeChild: (child: MockEl) => MockEl;
}

class FakeHTMLElement implements MockEl {
  tagName: string;
  style: Record<string, string> = {};
  parentNode: MockEl | null = null;
  children: MockEl[] = [];
  isConnected = true;
  attrs: Record<string, string> = {};
  focus = jest.fn(() => {
    docState.activeElement = this;
  });

  constructor(tag = 'DIV', private focusables: MockEl[] = []) {
    this.tagName = tag;
  }

  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  closest() {
    return null;
  }
  contains(node: unknown): boolean {
    if (node === this) return true;
    return this.focusables.includes(node as MockEl) || this.children.some(c => c.contains(node));
  }
  querySelectorAll() {
    return this.focusables;
  }
  appendChild(child: MockEl) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild(child: MockEl) {
    child.parentNode = null;
    this.children = this.children.filter(c => c !== child);
    return child;
  }
}

const docState: { activeElement: MockEl | null } = { activeElement: null };

describe('MotionModal.web (#72 Focus Trap, Focus Restoration & Custom Cancel Binding)', () => {
  const g = globalThis as unknown as {
    document?: Record<string, unknown>;
    window?: Record<string, unknown>;
    HTMLElement?: unknown;
  };
  let origDoc: unknown;
  let origWin: unknown;
  let origHTMLElement: unknown;

  beforeEach(() => {
    storage.clearAll();
    KeybindingsStorage.reset();
    origDoc = g.document;
    origWin = g.window;
    origHTMLElement = g.HTMLElement;
    docState.activeElement = null;
  });

  afterEach(() => {
    g.document = origDoc as Record<string, unknown>;
    g.window = origWin as Record<string, unknown>;
    g.HTMLElement = origHTMLElement;
  });

  it('moves initial focus inside modal, wraps Tab/Shift+Tab, honors custom cancel binding, and restores focus on close', () => {
    const winListeners = new Map<string, Set<(e: Record<string, unknown>) => void>>();
    const docListeners = new Map<string, Set<(e: Record<string, unknown>) => void>>();
    const add = (m: Map<string, Set<(e: Record<string, unknown>) => void>>, ev: string, fn: (e: Record<string, unknown>) => void) => {
      if (!m.has(ev)) m.set(ev, new Set());
      m.get(ev)!.add(fn);
    };
    const rem = (m: Map<string, Set<(e: Record<string, unknown>) => void>>, ev: string, fn: (e: Record<string, unknown>) => void) => {
      m.get(ev)?.delete(fn);
    };
    const fire = (m: Map<string, Set<(e: Record<string, unknown>) => void>>, ev: string, payload: Record<string, unknown>) => {
      m.get(ev)?.forEach(fn => fn(payload));
    };

    const triggerBtn = new FakeHTMLElement('BUTTON');
    const firstBtn = new FakeHTMLElement('BUTTON');
    const lastBtn = new FakeHTMLElement('BUTTON');
    const outsideBtn = new FakeHTMLElement('BUTTON');
    const dialogNode = new FakeHTMLElement('DIV', [firstBtn, lastBtn]);
    const head = new FakeHTMLElement('HEAD');
    const body = new FakeHTMLElement('BODY');
    docState.activeElement = triggerBtn;

    g.HTMLElement = FakeHTMLElement;
    g.window = {
      addEventListener: (ev: string, fn: (e: Record<string, unknown>) => void) => add(winListeners, ev, fn),
      removeEventListener: (ev: string, fn: (e: Record<string, unknown>) => void) => rem(winListeners, ev, fn),
    };
    g.document = {
      head,
      body,
      get activeElement() {
        return docState.activeElement;
      },
      getElementById: () => null,
      createElement: () => new FakeHTMLElement('DIV'),
      addEventListener: (ev: string, fn: (e: Record<string, unknown>) => void) => add(docListeners, ev, fn),
      removeEventListener: (ev: string, fn: (e: Record<string, unknown>) => void) => rem(docListeners, ev, fn),
    };

    const { MotionModal } = require('@/components/MotionModal.web') as typeof import('@/components/MotionModal.web');
    const onRequestClose = jest.fn();

    // Render with custom ref mock so dialogRef receives our FakeHTMLElement with [firstBtn, lastBtn]
    const view = render(
      <MotionModal visible interactive onRequestClose={onRequestClose} testID="web-modal">
        <React.Fragment />
      </MotionModal>,
      {
        createNodeMock: (el) => (el.type === 'div' ? dialogNode : null),
      }
    );

    // 1. Initial focus moved into modal's first focusable element
    expect(firstBtn.focus).toHaveBeenCalled();
    expect(docState.activeElement).toBe(firstBtn);

    // 2. Shift+Tab on first focusable wraps to last focusable
    const shiftTabPrevent = jest.fn();
    fire(winListeners, 'keydown', { key: 'Tab', shiftKey: true, preventDefault: shiftTabPrevent });
    expect(shiftTabPrevent).toHaveBeenCalledTimes(1);
    expect(docState.activeElement).toBe(lastBtn);

    // 3. Tab on last focusable wraps back to first focusable
    const tabPrevent = jest.fn();
    fire(winListeners, 'keydown', { key: 'Tab', shiftKey: false, preventDefault: tabPrevent });
    expect(tabPrevent).toHaveBeenCalledTimes(1);
    expect(docState.activeElement).toBe(firstBtn);

    // 4. Focus escaping outside modal is pulled back inside via focusin
    docState.activeElement = outsideBtn;
    fire(docListeners, 'focusin', { target: outsideBtn });
    expect(docState.activeElement).toBe(firstBtn);

    // 5. Custom cancel binding honored (rebind cancel from Escape -> 'q')
    KeybindingsStorage.bindAction('cancel', 'q');
    const stopProp = jest.fn();
    fire(winListeners, 'keydown', { key: 'Escape', repeat: false, defaultPrevented: false });
    fire(docListeners, 'keyup', { key: 'Escape', stopPropagation: stopProp });
    expect(onRequestClose).not.toHaveBeenCalled();

    fire(winListeners, 'keydown', { key: 'q', repeat: false, defaultPrevented: false });
    fire(docListeners, 'keyup', { key: 'q', stopPropagation: stopProp });
    expect(onRequestClose).toHaveBeenCalledTimes(1);

    // 6. Closing/unmounting restores focus to original trigger button
    view.unmount();
    expect(triggerBtn.focus).toHaveBeenCalledTimes(1);
    expect(docState.activeElement).toBe(triggerBtn);
  });
});
