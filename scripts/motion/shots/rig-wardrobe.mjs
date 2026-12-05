/** Skeletal Rig & Free Style Store motion-loop shots: live cross-character emotes and tactile cosmetic equip pops. */

export default {
  'rig-emote-boogie': {
    id: 'rig-emote-boogie',
    about: 'SkeletalRigRenderer Victory Boogie looping emote across Orange Tabby wearing full free outfit (/dev/rig-studio)',
    path: '/dev/rig-studio',
    viewport: { width: 1024, height: 800 },
    ready: (page, h) => h.until('rig-studio-fit-matrix'),
    prepare: async (page, h) => {
      await h.go('rig-studio-tab-emotes_silhouette');
      await h.until('rig-studio-emote-matrix');
      await h.go('rig-studio-emote-victory_boogie');
      await h.go('rig-studio-scrub-0');
      await h.reveal('rig-studio-emote-matrix');
      await h.advance(160);
    },
    trigger: (page, h) => h.tap('rig-studio-emote-live'),
    clip: async (page) => {
      const box = await page.locator('[data-testid="rig-studio-emote-matrix"] > div').first().boundingBox();
      if (!box) return null;
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    },
    frames: 90,
    loop: { frames: 88 },
    ambient: 0,
    mute: ['DEAD-STRETCH'],
  },

  'rig-emote-zoomies': {
    id: 'rig-emote-zoomies',
    about: 'SkeletalRigRenderer Happy Zoomies Spin 360° midair twirl (crouch anticipation -> airborne flip -> landing squash)',
    path: '/dev/rig-studio',
    viewport: { width: 1024, height: 800 },
    ready: (page, h) => h.until('rig-studio-fit-matrix'),
    prepare: async (page, h) => {
      await h.go('rig-studio-tab-emotes_silhouette');
      await h.until('rig-studio-emote-matrix');
      await h.go('rig-studio-emote-happy_zoomies_spin');
      await h.go('rig-studio-scrub-0');
      await h.reveal('rig-studio-emote-matrix');
      await h.advance(160);
    },
    trigger: (page, h) => h.tap('rig-studio-emote-live'),
    clip: async (page) => {
      const box = await page.locator('[data-testid="rig-studio-emote-matrix"] > div').first().boundingBox();
      if (!box) return null;
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    },
    frames: 90,
    ambient: 0,
    mute: ['DEAD-STRETCH'],
  },

  'rig-store-equip': {
    id: 'rig-store-equip',
    about: 'Free Style Store cosmetic equip stage bounce + reaction acting on mobile portrait (375x667)',
    path: '/',
    ready: (page, h) => h.until('menu-style-store'),
    prepare: async (page, h) => {
      await h.go('menu-style-store');
      await h.until('style-store-modal');
      await h.advance(320);
    },
    trigger: (page, h) => h.tap('style-store-item-propeller_beanie'),
    clip: 'style-store-hero-stage',
    frames: 48,
    ambient: 0,
    mute: ['DEAD-STRETCH'],
  },

  'axolotl-living-idle': {
    id: 'axolotl-living-idle',
    about: 'Axolotl Ref #08 studio-craft rig living underwater idle (6-frond cascading gills, curved visor-lid blink, buoyant hover & tummy-knead)',
    path: '/dev/rig-studio?stage=1&char=axolotl&mode=idle&bare=1&size=260&controls=0&label=0',
    viewport: { width: 420, height: 420 },
    ready: async (page) => {
      await page.waitForSelector('svg', { timeout: 15000 });
    },
    frames: 90,
    ambient: 0,
    mute: ['DEAD-STRETCH'],
  },
};
