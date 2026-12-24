/** Main menu, settings and button motion shots. */
import { holdCenterDown } from '../shot-kit.mjs';

export default {
  'menu-open': {
    id: 'menu-open', about: 'MainMenu arrives on mount: title, mascot matchup card, and secondary shelf entrance',
    path: '/', ready: async () => {}, trigger: async () => {}, preroll: 1, settleMs: 0, frames: 45,
  },
  'menu-to-summit': {
    id: 'menu-to-summit', about: 'MainMenu Hero CTA pressed → directional ScreenTransition exit into Summit Peak (no hard cut)',
    path: '/', ready: (p, h) => h.until('menu-start'), prepare: (p, h) => h.advance(600), trigger: (p, h) => h.tap('menu-start'), frames: 45,
  },
  'menu-mascot-tap': {
    id: 'menu-mascot-tap', about: 'Tapping the MainMenu mascot gives a tactile non-nested pop, golden ring burst & companion swap/cheer',
    path: '/', ready: (p, h) => h.until('main-menu-mascot'), prepare: (p, h) => h.advance(600), clip: 'menu-hero-stage', ambient: 0, frames: 40,
    trigger: async (p, h) => h.tap((await h.present('main-menu-mascot-tap')) ? 'main-menu-mascot-tap' : 'main-menu-mascot'),
  },
  'menu-foe-breath': {
    id: 'menu-foe-breath', about: 'MainMenu Frontier Foe continuous lightweight GPU breathing loop (unfrozen, incommensurate with mascot)',
    path: '/', ready: (p, h) => h.until('menu-frontier-foe'), prepare: (p, h) => h.advance(700), trigger: async () => {},
    clip: 'menu-frontier-foe', preroll: 2, settleMs: 0, ambient: 0, frames: 90,
  },
  'btn-tactile-press': {
    id: 'btn-tactile-press', about: 'Holding and releasing a tactile tabletop button on MainMenu (60 ms push-down + snappy spring rebound)',
    path: '/', ready: (p, h) => h.until('menu-options'),
    prepare: async (p, h) => { await h.advance(600); },
    clip: 'menu-options', ambient: 0, frames: 28,
    trigger: p => holdCenterDown(p, 'menu-options'),
    actions: [{ at: 6, do: async p => { await p.mouse.move(2, 2); await p.mouse.up(); } }],
  },
  'settings-sheet-toggle': {
    id: 'settings-sheet-toggle', about: 'Opening SettingsSheet from MainMenu, letting it settle, and closing it cleanly (verifies full enter AND exit choreography)',
    path: '/', ready: (p, h) => h.until('menu-options'), prepare: (p, h) => h.advance(600),
    trigger: (p, h) => h.tap('menu-options'), actions: [{ at: 32, do: (p, h) => h.tap('options-close') }], frames: 64,
  },
  'keybinding-sheet-toggle': {
    id: 'keybinding-sheet-toggle', about: 'Opening KeybindingSheet from Settings, activating listening banner on a card slot, and closing cleanly',
    path: '/', ready: (p, h) => h.until('menu-options'),
    prepare: async (p, h) => {
      await h.advance(600);
      await h.go('menu-options');
      await h.until('options-keyboard-controls');
      await h.reveal('options-keyboard-controls');
      await h.advance(400);
    },
    trigger: (p, h) => h.tap('options-keyboard-controls'),
    actions: [
      { at: 20, do: (p, h) => h.tap('keybinding-diagram-card_0') },
      { at: 38, do: (p, h) => h.tap('keybinding-done') },
    ],
    frames: 68,
  },
};
