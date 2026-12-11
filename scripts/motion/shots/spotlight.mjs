import { mapPath, openPreview } from '../shot-kit.mjs';

/**
 * Motion shots for the Spotlight Coach overlay & Visual Match Examples modal:
 *  - `spotlight-combat`: Combat top-left character freeze + dark cutout scrim + step crossfade + micro-nod.
 *  - `spotlight-hand`: Menu bottom-right dialogue + interactive 4-band cutout hole + animated PointingHand bob.
 *  - `set-examples-color`: World 1-1 Phase 1 Color Examples modal (3 valid ✓ / 2 invalid ✗ + bottom-right fighter) enter & dismiss.
 *  - `set-examples-number`: World 1-5 Numbers (3rd dimension) Examples modal enter & dismiss.
 */
export default {
  'spotlight-combat': {
    id: 'spotlight-combat',
    about: 'Combat Top-Left spotlight: dark cutout over Counter Bar, fighter portrait enters top-left, Next step crossfades with nod',
    path: '/dev/spotlight',
    ready: (page, h) => h.until('sandbox-launch-combat'),
    prepare: async (page, h) => {
      await h.reveal('sandbox-launch-combat');
      await h.advance(300);
    },
    trigger: (page, h) => h.tap('sandbox-launch-combat'),
    actions: [
      { at: 28, do: (page, h) => h.tap('spotlight-next') },
      { at: 56, do: (page, h) => h.tap('spotlight-next') },
    ],
    frames: 72,
    mute: ['DEAD-STRETCH'],
  },
  'spotlight-hand': {
    id: 'spotlight-hand',
    about: 'Menu Bottom-Right interactive spotlight: animated PointingHand beckons over Camp button, tapping real button completes guide',
    path: '/dev/spotlight',
    ready: (page, h) => h.until('sandbox-launch-menu'),
    prepare: async (page, h) => {
      await h.reveal('sandbox-launch-menu');
      await h.advance(300);
    },
    trigger: (page, h) => h.tap('sandbox-launch-menu'),
    actions: [
      { at: 54, do: (page, h) => h.tap('sandbox-interactive-btn') },
    ],
    frames: 70,
    mute: ['DEAD-STRETCH'],
  },
  'set-examples-color': {
    id: 'set-examples-color',
    about: 'World 1-1 Phase 1 board-first character tutorial tooltip -> Next -> Valid Color Matches modal (rotating orange->blue at 1.5s) -> Invalid Color Matches modal -> live board',
    path: '/dev/adventure?save=fresh',
    ready: (page, h) => h.until('story-skip'),
    prepare: async (page, h) => {
      await h.advance(250);
    },
    trigger: (page, h) => h.tap('story-skip'),
    actions: [
      { at: 20, do: (page, h) => h.tap('tutorial-tooltip-next') },
      { at: 126, do: (page, h) => h.tap('set-examples-cta') },
      { at: 152, do: (page, h) => h.tap('set-examples-cta') },
    ],
    frames: 170,
    mute: ['DEAD-STRETCH'],
  },
  'set-examples-number': {
    id: 'set-examples-number',
    about: 'World 1-5 Numbers (3rd dimension) Visual Match Examples modal (3 valid + 2 invalid 3-trait sets & bottom-right fighter) entering and dismissing',
    path: mapPath('before:1-5'),
    ready: (page, h) => h.until('map-play-next'),
    prepare: async (page, h) => {
      await openPreview(h, '1-5');
      await h.advance(420);
    },
    trigger: (page, h) => h.tap('preview-play'),
    actions: [
      { at: 48, do: (page, h) => h.tap('set-examples-cta') },
    ],
    frames: 70,
    mute: ['DEAD-STRETCH'],
  },
};
