/**
 * Motion shots for the Spotlight Coach overlay:
 *  - `spotlight-combat`: Combat top-left character freeze + dark cutout scrim + step crossfade + micro-nod.
 *  - `spotlight-hand`: Menu bottom-right dialogue + interactive 4-band cutout hole + animated PointingHand bob.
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
};
