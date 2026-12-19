/** Skeletal Rig & Style Store motion-loop shots. */
const emoteShot = (id, emote, about, extra = {}) => ({
  id, about, path: '/dev/rig-studio', viewport: { width: 1024, height: 800 },
  ready: (p, h) => h.until('rig-studio-fit-matrix'),
  prepare: async (p, h) => {
    await h.go('rig-studio-tab-emotes_silhouette');
    await h.until('rig-studio-emote-matrix');
    await h.go(`rig-studio-emote-${emote}`);
    await h.go('rig-studio-scrub-0');
    await h.reveal('rig-studio-emote-matrix');
    await h.advance(160);
  },
  trigger: (p, h) => h.tap('rig-studio-emote-live'),
  clip: async p => {
    const b = await p.locator('[data-testid="rig-studio-emote-matrix"] > div').first().boundingBox();
    return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
  },
  frames: 90, ambient: 0, mute: ['DEAD-STRETCH'], ...extra,
});

export default {
  'rig-emote-boogie': emoteShot('rig-emote-boogie', 'victory_boogie', 'SkeletalRigRenderer Victory Boogie looping emote across Orange Tabby wearing full free outfit (/dev/rig-studio)', { loop: { frames: 88 } }),
  'rig-emote-zoomies': emoteShot('rig-emote-zoomies', 'happy_zoomies_spin', 'SkeletalRigRenderer Happy Zoomies Spin 360° midair twirl (crouch anticipation -> airborne flip -> landing squash)'),
  'rig-store-equip': {
    id: 'rig-store-equip', about: 'Free Style Store cosmetic equip stage bounce + reaction acting on mobile portrait (375x667)',
    path: '/', ready: (p, h) => h.until('menu-style-store'),
    prepare: async (p, h) => { await h.go('menu-style-store'); await h.until('style-store-modal'); await h.advance(320); },
    trigger: (p, h) => h.tap('style-store-item-propeller_beanie'),
    clip: 'style-store-hero-stage', frames: 48, ambient: 0, mute: ['DEAD-STRETCH'],
  },
  'axolotl-living-idle': {
    id: 'axolotl-living-idle', about: 'Axolotl Ref #08 studio-craft rig living underwater idle (6-frond cascading gills, curved visor-lid blink, buoyant hover & tummy-knead)',
    path: '/dev/rig-studio?stage=1&char=axolotl&mode=idle&bare=1&size=260&controls=0&label=0',
    viewport: { width: 420, height: 420 },
    ready: (p, h) => h.until('rig-studio-stage-rig'),
    trigger: async () => {},
    frames: 90, ambient: 0, mute: ['DEAD-STRETCH'],
  },
};
