/** Hero Fighters motion shots: species acting, blinks, sleepy zZz, streak pill, aura, and sprite continuity gates. */
import { clickTestId, findCards, holdCenterDown, padRect, pickTwoCards, scrollToId, waitDirectFight } from '../shot-kit.mjs';

const cardOf = card => `studio-fighter-card-${card}`;
const pressFighter = (page, r) => clickTestId(page, `studio-fighter-react-${r}`);
const pressMood = (page, m) => clickTestId(page, `studio-mood-${m}`);

const studioFighterShot = (
  id, about,
  { card = 0, reaction = null, mood = null, hp = null, streak, advanceMs = 1200, frames = 72, trigger, actions, loop, settleMs, preroll, ambient, spriteGate, mute } = {},
) => ({
  id, about, path: '/dev/fighters',
  ready: (page, h) => h.until('studio-tab-fighters'),
  prepare: async (page, h) => {
    if (mood !== null) await h.go(`studio-mood-${mood}`);
    if (hp !== null) await h.go(`studio-hp-${hp}`);
    if (streak !== undefined) await h.go(`studio-streak-${streak}`);
    await scrollToId(page, cardOf(card));
    await h.advance(advanceMs);
  },
  trigger: trigger ?? (reaction ? page => pressFighter(page, reaction) : async () => {}),
  clip: cardOf(card),
  frames,
  ...(settleMs !== undefined ? { settleMs } : {}),
  ...(preroll !== undefined ? { preroll } : {}),
  ...(loop ? { loop } : {}),
  ...(actions ? { actions } : {}),
  ...(ambient !== undefined ? { ambient } : {}),
  ...(spriteGate !== undefined ? { spriteGate } : {}),
  ...(mute ? { mute } : {}),
});

const fightThrowShot = (id, fighterName, about, extra = {}) => {
  let third = null;
  return {
    id, about,
    path: `/dev/adventure?save=maxed&level=1-3&weapons=&fighter=${encodeURIComponent(fighterName)}&seed=4242&intro=false`,
    ready: (page, h) => h.until('run-foe-hp'),
    prepare: async (page, h) => {
      await waitDirectFight(h, 2800);
      const cards = await findCards(page, true);
      if (!cards) throw new Error(`No Set available for ${fighterName} throw shot`);
      third = await pickTwoCards(h, cards, 220);
    },
    trigger: (page, h) => h.tap(third),
    clip: page => padRect(page, '[data-testid="adventure-run-fighter"]', [24, 24, 40, 20]),
    frames: 48,
    ambient: 0,
    mute: ['ALL-AT-ONCE'],
    spriteGate: { snapFrames: [2, 3, 4, 5, 6, 7, 8, 9], stabilizeStageShake: true },
    ...extra,
  };
};

export default {
  'fighter-blink-3step': studioFighterShot('fighter-blink-3step', 'Orange Tabby deterministic 3-step organic upper-eyelid blink (0 open -> 1 half-lid -> 2 shut -> 1 half-lid -> 0 open)', {
    advanceMs: 3472, settleMs: 160, preroll: 4, frames: 24, ambient: 0, mute: ['DEAD-STRETCH', 'NO-CHANGE'],
  }),
  'fighter-tabby-pounce': fightThrowShot('fighter-tabby-pounce', 'Orange Tabby', 'Orange Tabby Set launch: deep pounce-crouch coil -> high-paw diagonal swipe + 1-2f strike smear'),
  'fighter-fox-dart': fightThrowShot('fighter-fox-dart', 'Sly Fox', 'Sly Fox Set launch: tight low horizontal rogue dart (lungeTx x1.25, sharp forward tilt, flame-tail whip)'),
  'fighter-penguin-cast': fightThrowShot('fighter-penguin-cast', 'Emperor Penguin', 'Emperor Penguin Set launch: tall regal draw-up (scaleY 1.06) -> sweeping casting-flipper arc & halo flare'),
  'fighter-panda-jab': fightThrowShot('fighter-panda-jab', 'Panda', 'Panda Set launch: heavy rear uppercut cock-back -> haymaker cross jab (pawTx/pawRotate + heavy recoil)', {
    spriteGate: { snapFrames: [2, 3, 4, 5, 6, 7, 8, 9, 10], stabilizeStageShake: true },
  }),
  'fighter-corgi-zoomie': studioFighterShot('fighter-corgi-zoomie', 'Corgi ecstatic cheer: butt-wiggle anticipation crouch -> zoomie sploot bounce + frantic nub-tail blur', {
    card: 3, reaction: 'ecstatic', mood: 'idle', hp: 0, streak: 3, frames: 72,
  }),
  'fighter-axolotl-cheer': studioFighterShot('fighter-axolotl-cheer', 'Axolotl ecstatic cheer: joyful pond hop + buoyant gill wiggle & staggered splash burst', {
    card: 4, reaction: 'ecstatic', mood: 'idle', hp: 0, streak: 3, frames: 72,
  }),
  'fighter-sleepy-zzz': studioFighterShot('fighter-sleepy-zzz', 'Orange Tabby sleepy zZz ambient loop: rising S-curve letters with smooth fade-in/out (no closed oval)', {
    mood: 'sleepy', advanceMs: 1400, frames: 120, loop: { frames: 120 }, ambient: 0, mute: ['DEAD-STRETCH'],
  }),
  'fighter-streak-pill': studioFighterShot('fighter-streak-pill', 'Framed FighterAvatar 3x streak pill & frame highlight smooth enter (f0) and exit (f24)', {
    streak: 0, advanceMs: 800, frames: 48, ambient: 0,
    trigger: p => clickTestId(p, 'studio-streak-3'),
    actions: [{ at: 24, do: p => clickTestId(p, 'studio-streak-0') }],
  }),
  'fighter-sprite-idle-loop': studioFighterShot('fighter-sprite-idle-loop', 'Orange Tabby Option B 32-frame 16fps seamless video-loop idle (2000ms cycle + wrap) on /dev/fighters', {
    advanceMs: 400, frames: 68, ambient: 0, mute: ['DEAD-STRETCH'], spriteGate: { snapFrames: [] },
  }),
  'fighter-tx-mood-tempo': studioFighterShot('fighter-tx-mood-tempo', 'Orange Tabby mood tempo continuity on /dev/fighters: idle -> curious (f12) -> anticipation (f28) -> idle (f48) with zero phase-reset pops', {
    mood: 'idle', hp: 0, streak: 0, advanceMs: 600, frames: 72, ambient: 0, mute: ['DEAD-STRETCH'], spriteGate: { snapFrames: [] },
    actions: [{ at: 12, do: p => pressMood(p, 'curious') }, { at: 28, do: p => pressMood(p, 'anticipation') }, { at: 48, do: p => pressMood(p, 'idle') }],
  }),
  'fighter-tx-throw-full-cycle': fightThrowShot('fighter-tx-throw-full-cycle', 'Orange Tabby', 'Orange Tabby full throw cycle on 1-3: Set 3rd-card tap -> windup -> 1f Sakurai strike snap -> animated recovery -> 20+ frames of smooth idle (no exit pop)', {
    frames: 84, spriteGate: { snapFrames: [2, 3, 4, 5, 6, 7, 8, 9], stabilizeStageShake: true },
  }),
  'fighter-tx-combat-interrupt': studioFighterShot('fighter-tx-combat-interrupt', 'Orange Tabby mid-action combat interrupt on /dev/fighters: ecstatic cheer -> pain recoil (f10) -> chained 2nd pain (f22) -> smooth settle back to idle', {
    reaction: 'ecstatic', mood: 'idle', hp: 0, streak: 0, frames: 64, mute: ['DEAD-STRETCH'],
    actions: [{ at: 10, do: p => pressFighter(p, 'pain') }, { at: 22, do: p => pressFighter(p, 'pain') }],
    spriteGate: { snapFrames: [1, 2, 10, 11, 12, 22, 23, 24] },
  }),
  'fighter-tx-sleepy-wake': studioFighterShot('fighter-tx-sleepy-wake', 'Orange Tabby sleepy bridge & wake on /dev/fighters: idle -> sleepy drowsy bridge & living snooze (f8) -> wake back to idle (f36)', {
    mood: 'idle', hp: 0, streak: 0, advanceMs: 600, frames: 60, ambient: 0, mute: ['DEAD-STRETCH'], spriteGate: { snapFrames: [] },
    actions: [{ at: 8, do: p => pressMood(p, 'sleepy') }, { at: 36, do: p => pressMood(p, 'idle') }],
  }),
  'fighter-tx-mainmenu-press': {
    id: 'fighter-tx-mainmenu-press',
    about: 'MainMenu mascot transitions: idle -> PLAY pointerdown anticipation coil (f10) -> pointerup release to idle (f30) -> mascot swap tap (f44)',
    path: '/',
    ready: (page, h) => h.until('menu-hero-stage'),
    prepare: async (page, h) => { await h.until('menu-adventure'); await h.advance(1400); },
    trigger: async () => {},
    actions: [
      { at: 10, do: p => holdCenterDown(p, 'menu-adventure') },
      { at: 30, do: async p => { await p.mouse.move(4, 4); await p.mouse.up(); } },
      { at: 44, do: async (p, h) => h.tap((await h.present('main-menu-mascot-tap')) ? 'main-menu-mascot-tap' : 'main-menu-mascot') },
    ],
    clip: 'menu-hero-stage', frames: 72, ambient: 0, mute: ['DEAD-STRETCH'],
    spriteGate: { snapFrames: [44, 45, 46, 47], trackViewport: true, roiInset: 4 },
  },
  'fighter-aura-loop': {
    id: 'fighter-aura-loop',
    about: 'FighterBuildAura in Camp with equipped charms: organic breathing halo & orbiting glints',
    path: '/dev/adventure?save=maxed&intro=false',
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.go('map-dock-camp');
      await h.go('camp-tab-fighters');
      await h.until('camp-fighter-build-aura');
      await h.reveal('camp-fighter-Orange Tabby');
      await h.advance(800);
    },
    trigger: async () => {},
    clip: page => padRect(page, '[data-testid="camp-fighter-build-aura"]', 10),
    frames: 120, ambient: 0, mute: ['DEAD-STRETCH'],
  },
};
