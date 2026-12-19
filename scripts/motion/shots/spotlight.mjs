/** Spotlight Coach overlay & Visual Match Examples modal motion shots. */
import { mapPath, openPreview } from '../shot-kit.mjs';

const sandboxShot = (id, btn, about, actions, frames) => ({
  id, about, path: '/dev/spotlight', ready: (p, h) => h.until(btn),
  prepare: async (p, h) => { await h.reveal(btn); await h.advance(300); },
  trigger: (p, h) => h.tap(btn), actions, frames, mute: ['DEAD-STRETCH'],
});

export default {
  'spotlight-combat': sandboxShot('spotlight-combat', 'sandbox-launch-combat',
    'Combat Top-Left spotlight: dark cutout over Counter Bar, fighter portrait enters top-left, Next step crossfades with nod',
    [{ at: 28, do: (p, h) => h.tap('spotlight-next') }, { at: 56, do: (p, h) => h.tap('spotlight-next') }], 72),
  'spotlight-hand': {
    id: 'spotlight-hand',
    about: 'Menu Bottom-Right interactive spotlight: animated PointingHand beckons over Camp button on AdventureMap, tapping Camp completes guide',
    path: '/dev/adventure?save=before:1-7&guides=true',
    ready: (p, h) => h.until('spotlight-pointing-hand'),
    prepare: (p, h) => h.advance(100),
    trigger: async () => {},
    actions: [{ at: 48, do: (p, h) => h.tap('map-dock-camp') }],
    preroll: 1, settleMs: 0, frames: 70, mute: ['DEAD-STRETCH'],
  },
  'set-examples-color': {
    id: 'set-examples-color', about: 'World 1-1 Phase 1 board-first character tutorial tooltip -> Next -> Valid Color Matches modal (rotating orange->blue at 1.5s) -> Invalid Color Matches modal -> live board',
    path: '/dev/adventure?save=fresh', ready: (p, h) => h.until('story-skip'),
    prepare: (p, h) => h.advance(250), trigger: (p, h) => h.tap('story-skip'),
    actions: [{ at: 20, do: (p, h) => h.tap('tutorial-tooltip-next') }, { at: 126, do: (p, h) => h.tap('set-examples-cta') }, { at: 152, do: (p, h) => h.tap('set-examples-cta') }],
    frames: 170, mute: ['DEAD-STRETCH'],
  },
  'set-examples-number': {
    id: 'set-examples-number', about: 'World 1-5 Numbers (3rd dimension) Visual Match Examples modal (3 valid + 2 invalid 3-trait sets & bottom-right fighter) entering and dismissing',
    path: mapPath('before:1-5'), ready: (p, h) => h.until('map-play-next'),
    prepare: async (p, h) => { await openPreview(h, '1-5'); await h.advance(420); },
    trigger: (p, h) => h.tap('preview-play'),
    actions: [{ at: 48, do: (p, h) => h.tap('set-examples-cta') }],
    frames: 70, mute: ['DEAD-STRETCH'],
  },
};
