/** Skeletal Rig, Style Store, Stage Coherence & Stepped Combat Cadence motion-loop shots. */
import { clickTestId, padRect, scrollToId } from '../shot-kit.mjs';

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

const heroAct = (id, hero, clip, frames, about) => ({
  id, about,
  path: `/dev/rig-studio?stage=1&char=${hero}&mode=emote&clip=${clip}&bare=1&size=260&controls=1&label=0&shadow=1`,
  viewport: { width: 420, height: 520 },
  ready: (p, h) => h.until('rig-studio-stage-rig'),
  prepare: (p, h) => h.advance(3200),
  trigger: (p, h) => h.tap('rig-studio-stage-trigger'),
  clip: 'rig-studio-stage-box', frames, ambient: 0, mute: ['DEAD-STRETCH'],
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
  'hero-act-topple': heroAct('hero-act-topple', 'panda', 'panda_topple', 180, 'Panda leans, tips over sideways, lies there, rolls back up'),
  'hero-act-slip': heroAct('hero-act-slip', 'emperor_penguin', 'penguin_slip', 150, 'Penguin struts, slips, flails, recovers and pretends nothing happened'),
  'hero-act-roar': heroAct('hero-act-roar', 'ember_tiger', 'tiger_roar', 145, 'Tiger roars, then gets shy about it'),
  'axolotl-living-idle': {
    id: 'axolotl-living-idle', about: 'Axolotl Ref #08 studio-craft rig living underwater idle (6-frond cascading gills, curved visor-lid blink, buoyant hover & tummy-knead)',
    path: '/dev/rig-studio?stage=1&char=axolotl&mode=idle&bare=1&size=260&controls=0&label=0',
    viewport: { width: 420, height: 420 },
    ready: (p, h) => h.until('rig-studio-stage-rig'),
    trigger: async () => {},
    frames: 90, ambient: 0, mute: ['DEAD-STRETCH'],
  },
  'rig-stage-coherence': {
    id: 'rig-stage-coherence',
    about: 'Desktop (1280x800) 5-biome Hero-vs-Alien Standee coherence audit (/dev/rig-studio?tab=stage_coherence): Dressed -> Peaks/Summit scroll -> Battered (1 heart) -> Bare',
    path: '/dev/rig-studio?tab=stage_coherence&char=orange_tabby&look=dressed&facing=right&cadence=storybook',
    viewport: { width: 1280, height: 800 },
    ready: (p, h) => h.until('rig-studio-stage-coherence'),
    prepare: async (p, h) => {
      await h.until('rig-coherence-biome-meadow');
      await h.until('rig-coherence-biome-summit');
      await scrollToId(p, 'rig-coherence-biome-meadow');
      await h.advance(480);
    },
    trigger: async () => {},
    actions: [
      { at: 12, do: p => scrollToId(p, 'rig-coherence-biome-peaks') },
      { at: 24, do: async p => { await clickTestId(p, 'rig-coherence-look-battered'); await scrollToId(p, 'rig-coherence-biome-meadow'); } },
      { at: 36, do: p => clickTestId(p, 'rig-coherence-look-bare') },
    ],
    frames: 48, preroll: 2, settleMs: 360, ambient: 0, mute: ['DEAD-STRETCH'],
  },
  'rig-stage-coherence-mobile': {
    id: 'rig-stage-coherence-mobile',
    about: 'Mobile portrait (390x844) 5-biome Hero-vs-Alien Standee coherence audit across Meadow, Woods, Canyon, Peaks & Summit (48px combat strip + 124px close-up)',
    path: '/dev/rig-studio?tab=stage_coherence&char=orange_tabby&look=dressed&facing=right&cadence=storybook',
    viewport: { width: 390, height: 844 },
    ready: (p, h) => h.until('rig-coherence-biome-meadow'),
    prepare: async (p, h) => {
      await scrollToId(p, 'rig-coherence-biome-meadow');
      await h.advance(480);
    },
    trigger: async () => {},
    actions: [
      { at: 12, do: p => scrollToId(p, 'rig-coherence-biome-woods') },
      { at: 24, do: p => scrollToId(p, 'rig-coherence-biome-canyon') },
      { at: 36, do: p => scrollToId(p, 'rig-coherence-biome-peaks') },
      { at: 48, do: p => scrollToId(p, 'rig-coherence-biome-summit') },
    ],
    frames: 60, preroll: 2, settleMs: 360, ambient: 0, mute: ['DEAD-STRETCH'],
  },
  'rig-combat-cadence': {
    id: 'rig-combat-cadence',
    about: 'Meadow stage 3/4 RIGHT combat idle (16fps stepped poses) -> Throw attack (20fps active poses + 60fps smooth root lunge, f0) -> Pain hurt recoil (f36) vs Gloop-Hop',
    path: '/dev/rig-studio?tab=stage_coherence&char=orange_tabby&look=dressed&facing=right&cadence=storybook',
    viewport: { width: 640, height: 520 },
    ready: (p, h) => h.until('rig-coherence-stage-closeup-meadow'),
    prepare: async (p, h) => {
      await scrollToId(p, 'rig-coherence-stage-closeup-meadow');
      await h.advance(640);
    },
    trigger: p => clickTestId(p, 'rig-coherence-react-throw'),
    actions: [
      { at: 36, do: p => clickTestId(p, 'rig-coherence-react-pain') },
    ],
    clip: p => padRect(p, '[data-testid="rig-coherence-stage-closeup-meadow"]', [4, 4, 4, 4]),
    frames: 84, preroll: 8, settleMs: 320, ambient: 0, mute: ['DEAD-STRETCH'],
    spriteGate: { snapFrames: [0, 1, 2, 3, 4, 5, 6, 36, 37, 38, 39, 40, 41, 42] },
  },
  ...Object.fromEntries([['hats', ['propeller_beanie', 'golden_halo', 'sprout_leaf', 'plunger_crown_hat']], ['kit', ['jet_pack', 'fairy_wings', 'cozy_scarf_tails', 'orbiting_mind_cards']]].map(([name, ids]) => [`wardrobe-${name}`, {
    id: `wardrobe-${name}`,
    about: `Painted wardrobe pieces that move on their own, set off by a happy hop: ${ids.join(', ')}`,
    path: `/dev/living-items?only=${ids.join(',')}&size=200`,
    viewport: { width: 940, height: 360 },
    ready: (p, h) => h.until(`living-${ids[3]}`),
    prepare: (p, h) => h.advance(900),
    trigger: async p => { for (const id of ids) await clickTestId(p, `living-${id}`); },
    frames: 84, preroll: 4, settleMs: 320, ambient: 0, mute: ['DEAD-STRETCH'],
  }])),
  ...Object.fromEntries([['hats', ['goldfish_bowl', 'teapot_hat', 'pancake_stack', 'birthday_cake']], ['kit', ['toaster_jets', 'balloon_bunch', 'box_robot', 'angry_goose']]].map(([name, ids]) => [`living-${name}`, {
    id: `living-${name}`,
    about: `Living items set off by a happy hop, four at once: ${ids.join(', ')}`,
    path: `/dev/living-items?only=${ids.join(',')}&size=200`,
    viewport: { width: 940, height: 360 },
    ready: (p, h) => h.until(`living-${ids[3]}`),
    prepare: (p, h) => h.advance(900),
    trigger: async p => { for (const id of ids) await clickTestId(p, `living-${id}`); },
    frames: 84, preroll: 4, settleMs: 320, ambient: 0, mute: ['DEAD-STRETCH'],
  }])),
};
