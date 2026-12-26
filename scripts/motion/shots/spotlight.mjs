/** Spotlight Coach motion shots. */

const sandboxShot = (id, btn, about, actions, frames) => ({
  id, about, path: '/dev/spotlight', ready: (p, h) => h.until(btn),
  prepare: async (p, h) => { await h.reveal(btn); await h.advance(300); },
  trigger: (p, h) => h.tap(btn), actions, frames, mute: ['DEAD-STRETCH'],
});

export default {
  'spotlight-menu': sandboxShot('spotlight-menu', 'sandbox-launch-shop', 'A calm menu guide: the dark cutout over the Shop, the hero enters at the right, then leaves',
    [{ at: 40, do: (p, h) => h.tap('spotlight-skip') }], 72),
};
