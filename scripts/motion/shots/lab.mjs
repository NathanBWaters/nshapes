/** Summit Peak (`src/lab/`) — Hidden Treasure Chest under-card glow & its opening before the Shop. */
import { pickTwoCards } from '../shot-kit.mjs';

const dismissSpotlights = async h => {
  for (let pass = 0; pass < 3; pass++) {
    await h.advance(420);
    if (await h.present('spotlight-scrim')) {
      await h.tap('spotlight-scrim');
      await h.advance(320);
    } else {
      break;
    }
  }
};

/** A Set, read off the cards on screen; `slot` for a card it must have. All four traits are compared, whatever counts on the floor: one that does not count is the same on every card. */
const findLabSet = (page, slot = -1) => page.evaluate(must => {
  const cards = [...document.querySelectorAll('[data-testid^="card-slot-"]')].map(slot =>
    slot.querySelector('[data-testid="card-frost-badge"]') ? null : [...slot.querySelectorAll('[data-testid]')].map(el => el.dataset.testid).find(id => /^card-(diamond|squiggle|oval)-/.test(id))?.split('-').slice(1));
  for (let a = 0; a < cards.length; a++) for (let b = a + 1; b < cards.length; b++) for (let c = b + 1; c < cards.length; c++) {
    const trio = [cards[a], cards[b], cards[c]];
    if ((must < 0 || [a, b, c].includes(must)) && trio.every(Boolean) && trio[0].every((_, k) => new Set(trio.map(card => card[k])).size !== 2)) return [a, b, c];
  }
  return null;
}, slot);
let thirdOfSet = null;

/** No first-time guide over the screen. */
const withoutGuides = async (p, h, ready) => {
  await p.evaluate(() => localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true })));
  await p.reload({ waitUntil: 'domcontentloaded' });
  await h.until(ready);
};

export default {
  'lab-set': {
    id: 'lab-set',
    about: 'Summit Peak, a Set: the third tap, each weapon and item hopping on its beat, the damage adding up in the middle of the board, the foe taking it',
    path: '/dev/lab?start=true&seed=4242',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => {
      await withoutGuides(p, h, 'lab-fight-screen');
      await h.advance(1200);
      const set = await findLabSet(p);
      if (!set) throw new Error('No Set on the first Summit board');
      thirdOfSet = await pickTwoCards(h, set);
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 130,
  },
  'lab-big-number': {
    id: 'lab-big-number',
    about: 'Summit Peak, a strong build on floor 5: the Set\'s total in the middle of the board climbing hit by hit, the last slam, and how it leaves',
    path: '/dev/lab?view=fight&floor=5&seed=39',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
      await h.advance(1200);
      const set = await findLabSet(p);
      if (!set) throw new Error('No Set on this Summit board');
      thirdOfSet = await pickTwoCards(h, set);
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 210,
  },
  'lab-combo': {
    id: 'lab-combo',
    about: 'Summit Peak, a long chain on floor 6: ten items flying out to their seats above the number, five stats bubbling up below it, the spikes getting wilder',
    path: '/dev/lab?view=fight&floor=6&seed=13',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
      await h.advance(1200);
      const set = await findLabSet(p);
      if (!set) throw new Error('No Set on this Summit board');
      thirdOfSet = await pickTwoCards(h, set);
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 330,
  },
  'lab-growth': {
    id: 'lab-growth',
    about: 'The floor is won, on its own screen: the coins fly into the purse one by one, third and second place land on the podium, a held breath, the best item is slammed down, then every stat the floor raised counts up',
    path: '/dev/lab?view=win&floor=6&fighter=Corgi&seed=7',
    ready: (p, h) => withoutGuides(p, h, 'lab-win-screen'),
    // Opening the screen is the trigger: capture from its first frames.
    settleMs: 0,
    trigger: async () => {},
    frames: 190,
  },
  'lab-win-hurry': {
    id: 'lab-win-hurry',
    about: 'A tap in the middle of the show of a won floor: everything stands at once, and the best item still gets its slam',
    path: '/dev/lab?view=win&floor=6&fighter=Corgi&seed=7',
    ready: (p, h) => withoutGuides(p, h, 'lab-win-screen'),
    settleMs: 500,
    trigger: (p, h) => h.tap('lab-win-best'),
    frames: 60,
  },
  'lab-foe-in': {
    id: 'lab-foe-in',
    about: 'Who comes next, between the Shop and the fight: the foe drops in and lands, what it does and the cards to look for come up under it',
    path: '/dev/lab?view=shop&floor=4&seed=7',
    ready: (p, h) => withoutGuides(p, h, 'lab-shop-view'),
    prepare: (p, h) => h.advance(1500),
    trigger: (p, h) => h.tap('lab-shop-next-floor'),
    frames: 60,
  },
  'lab-evo-pick': {
    id: 'lab-evo-pick',
    about: 'A free Evolution: another weapon is tapped, and the two things it can become come up into place',
    path: '/dev/lab?view=evo&floor=4&seed=7',
    ready: (p, h) => withoutGuides(p, h, 'lab-evo-window'),
    prepare: (p, h) => h.advance(900),
    trigger: async p => { await p.locator('[data-testid^="lab-evo-weapon-"]').nth(3).click(); },
    frames: 36,
  },
  'lab-finisher': {
    id: 'lab-finisher',
    about: 'Summit Peak, the Set that beats the foe: its chain, then 0.1× bullet-time with torn cards sailing at the lens, YOU WIN! slammed down over it, then time rushing back (capture with --gpu)',
    path: '/dev/lab?view=fight&floor=8&seed=7&hp=1',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
      await h.advance(1200);
      const set = await findLabSet(p);
      if (!set) throw new Error('No Set on this Summit board');
      thirdOfSet = await pickTwoCards(h, set);
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 290,
  },
  'lab-build-open': {
    id: 'lab-build-open',
    about: 'Summit Peak, Build: the backpack opening over the fight, and closing again',
    path: '/dev/lab?start=true&seed=4242',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
      await h.advance(1200);
    },
    trigger: (p, h) => h.tap('lab-open-build'),
    actions: [{ at: 36, do: (p, h) => h.tap('lab-drawer-close') }],
    frames: 60,
  },
  'lab-pause': {
    id: 'lab-pause',
    about: 'A break: the page covers the fight, the clock stands still, then Keep playing',
    path: '/dev/lab?view=fight&floor=3&fighter=Axolotl&seed=11',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => { await dismissSpotlights(h); await h.advance(1200); },
    trigger: (p, h) => h.tap('lab-pause'),
    actions: [{ at: 40, do: (p, h) => h.tap('lab-pause-go') }],
    frames: 64,
  },
  'lab-cards-down': {
    id: 'lab-cards-down',
    about: 'The clock stands still because Build is open: every card turns its back, and turns over again',
    path: '/dev/lab?view=fight&floor=3&fighter=Axolotl&seed=11',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => { await dismissSpotlights(h); await h.advance(1200); },
    trigger: (p, h) => h.tap('lab-open-build'),
    actions: [{ at: 36, do: (p, h) => h.tap('lab-drawer-close') }],
    frames: 60,
  },
  'lab-hint-calls': {
    id: 'lab-hint-calls',
    about: 'A long look without a Set: the Hint button hops, once, and again after a pause',
    path: '/dev/lab?view=fight&floor=3&fighter=Axolotl&seed=11',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => { await dismissSpotlights(h); await h.advance(10600); },
    trigger: () => {},
    frames: 130,
  },
  'lab-deck-card': {
    id: 'lab-deck-card',
    about: 'Build, Deck: a changed card is tapped and says what was done to it, then one in the next row',
    path: '/dev/lab?view=shop&floor=6&fighter=Corgi&seed=7',
    ready: async (p, h) => {
      await p.evaluate(() => localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true })));
      await p.reload({ waitUntil: 'domcontentloaded' });
      await h.until('lab-shop-view');
    },
    prepare: async (p, h) => {
      await h.advance(2500);
      await h.tap('lab-shop-build-btn');
      await h.advance(700);
      await h.tap('lab-drawer-tab-deck');
      await h.advance(700);
      await p.evaluate(() => { document.querySelector('[data-testid="lab-deck-tab-content"]').scrollTop = 260; });
      await h.advance(100);
    },
    trigger: async p => { await p.locator('[data-testid^="lab-deck-card-"]').nth(0).click(); },
    actions: [{ at: 26, do: async p => { await p.locator('[data-testid^="lab-deck-card-"]').nth(5).click(); } }],
    frames: 56,
  },
  'lab-pick-hero': {
    id: 'lab-pick-hero',
    about: 'Summit Peak, base camp: another hero is tapped and steps onto the snow',
    path: '/dev/lab',
    ready: (p, h) => h.until('lab-setup-screen'),
    prepare: (p, h) => h.advance(900),
    trigger: (p, h) => h.tap('lab-fighter-axolotl_echo'),
    frames: 36,
  },
  'lab-chest-reveal': {
    id: 'lab-chest-reveal',
    about: 'The Treasure Chest after a won fight: it drops in, shudders, bursts open, three free items fan out, one is taken and the Shop opens',
    path: '/dev/lab?view=chest-reveal&chest=4&seed=4242',
    ready: async (p, h) => {
      // No first-time guide over the Shop.
      await p.evaluate(() => localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true })));
      await p.reload({ waitUntil: 'domcontentloaded' });
      await h.until('lab-treasure-modal');
    },
    // Opening the page is the trigger: capture from its first frames.
    settleMs: 0,
    trigger: async () => {},
    actions: [{ at: 84, do: (p, h) => h.tap('lab-treasure-choice-0') }],
    frames: 130,
  },
  'lab-chest-found': {
    id: 'lab-chest-found',
    about: 'A Set uncovers a Treasure Chest: it hops out of its card, is held up, jumps to the hero and stays there; the fight goes on',
    path: '/dev/lab?start=true&chest=4&seed=4242',
    ready: (p, h) => h.until('lab-hidden-chest-glow-4'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
      await h.advance(1200);
      const set = await findLabSet(p);
      if (!set) throw new Error('No Set with the chest card on this board');
      thirdOfSet = await pickTwoCards(h, set);
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 170,
  },
  'lab-chest-board': {
    id: 'lab-chest-board',
    about: 'Summit Peak battle board: steady warm golden under-card glow breathing gently behind the card concealing a Hidden Treasure Chest (slot 4)',
    path: '/dev/lab?start=true&chest=4&seed=4242',
    ready: (p, h) => h.until('lab-hidden-chest-glow-4'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
    },
    trigger: async () => {},
    ambient: 0,
    frames: 60,
  },
  'lab-souvenir': {
    id: 'lab-souvenir',
    about: 'Summit Peak, the end of a lost climb: the piece you found pops in, then it is put on',
    path: '/dev/lab?view=defeat&floor=5&fighter=Fox&seed=9',
    viewport: { width: 390, height: 844 },
    ready: (p, h) => h.until('lab-souvenirs'),
    trigger: async () => {},
    actions: [{ at: 60, do: p => p.locator('[data-testid^="lab-souvenir-wear-"]').first().dispatchEvent('click') }],
    frames: 110, preroll: 1, settleMs: 0, ambient: 0, mute: ['DEAD-STRETCH'],
  },
  'lab-demo-rule': {
    id: 'lab-demo-rule',
    about: 'The demo opens with the rule as one picture: all the same, all different, and 2 and 1, which is never a Set; then "Let me try!" deals the board',
    path: '/dev/lab?view=demo&seed=3',
    ready: (p, h) => h.until('lab-demo-rule-page'),
    settleMs: 0,
    trigger: async () => {},
    actions: [{ at: 90, do: (p, h) => h.tap('lab-demo-go') }],
    frames: 130,
  },
  'lab-demo-goal': {
    id: 'lab-demo-goal',
    about: 'The demo, the first Set a new player makes: the cards fly at the foe and the Set check says why it is one, the goal gets its tick',
    path: '/dev/lab?view=demo&seed=3',
    ready: (p, h) => h.until('lab-demo-line'),
    prepare: async (p, h) => {
      await h.advance(900);
      await h.tap('lab-demo-go');
      await h.advance(1200);
      // The first thing it asks for: three of the same color.
      thirdOfSet = await pickTwoCards(h, await p.evaluate(() => {
        const color = [...document.querySelectorAll('[data-testid^="card-slot-"]')].map(slot => [...slot.querySelectorAll('[data-testid]')].map(el => /^card-(?:diamond|squiggle|oval)-(\w+)/.exec(el.dataset.testid)?.[1]).find(Boolean));
        return ['red', 'green', 'purple'].map(c => color.flatMap((x, i) => (x === c ? [i] : []))).find(at => at.length >= 3).slice(0, 3);
      }));
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 110,
  },
  'lab-demo-both': {
    id: 'lab-demo-both',
    about: 'The demo with two traits: how long the ticks of a Set stay after the big number has gone, then the goals come back',
    path: '/dev/lab?view=demo&seed=3&lesson=both',
    ready: (p, h) => h.until('lab-demo-line'),
    prepare: async (p, h) => {
      await h.advance(900);
      // One color, and each shape.
      thirdOfSet = await pickTwoCards(h, await p.evaluate(() => {
        const look = [...document.querySelectorAll('[data-testid^="card-slot-"]')].map(slot => [...slot.querySelectorAll('[data-testid]')].map(el => /^card-(diamond|squiggle|oval)-(\w+)/.exec(el.dataset.testid)).find(Boolean));
        return ['red', 'green', 'purple'].map(c => ['oval', 'diamond', 'squiggle'].map(s => look.findIndex(l => l && l[1] === s && l[2] === c))).find(at => at.every(i => i >= 0));
      }));
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 220,
  },
  'lab-quiz-turn': {
    id: 'lab-quiz-turn',
    about: 'The demo\'s quiz, from the first question to the next: the old cards leave, the new ones come in with a second trait',
    path: '/dev/lab?view=demo&seed=3&lesson=quiz',
    ready: (p, h) => h.until('lab-set-quiz'),
    prepare: async (p, h) => { await h.advance(700); await h.tap('lab-quiz-no'); await h.advance(900); },
    trigger: (p, h) => h.tap('lab-quiz-next'),
    frames: 50,
  },
  'lab-quiz-last': {
    id: 'lab-quiz-last',
    about: 'The end of the demo\'s quiz: two traits, all different. The ticks come down the list, the bomb is full, the hero says the rule once more',
    path: '/dev/lab?view=demo&seed=3&lesson=quiz',
    ready: (p, h) => h.until('lab-set-quiz'),
    prepare: async (p, h) => {
      await h.advance(700);
      for (const answer of ['no', 'yes', 'no']) { await h.tap(`lab-quiz-${answer}`); await h.advance(400); await h.tap('lab-quiz-next'); await h.advance(700); }
    },
    trigger: (p, h) => h.tap('lab-quiz-yes'),
    frames: 90,
  },
  'lab-foe-waits': {
    id: 'lab-foe-waits',
    about: 'A foe acts on its own clock: the red line counts down over the scene, no Set in time, a heart goes, the note says why',
    path: '/dev/lab?view=fight&floor=2&seed=7&fighter=Panda&against=stall_striker',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => { await dismissSpotlights(h); for (let i = 0; i < 60 && !/♥ in 1$/m.test(await p.evaluate(() => document.body.innerText)); i++) await h.advance(250); },
    trigger: () => {},
    frames: 260,
  },
  'lab-foe-spikes': {
    id: 'lab-foe-spikes',
    about: 'A foe acts on a Set: one of the cards has spikes, the heart goes and the note says why',
    path: '/dev/lab?view=fight&floor=3&seed=2&fighter=Panda&difficulty=big_brain&against=spike_trapper',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
      await h.advance(1200);
      const spiky = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="card-slot-"]')].flatMap((el, i) => (el.querySelector('[data-testid="card-trap-spike-badge"]') ? [i] : [])));
      let set = null;
      for (const slot of spiky) set ??= await findLabSet(p, slot);
      if (!set) throw new Error('No Set with a spiky card on this board');
      thirdOfSet = await pickTwoCards(h, set);
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 200,
  },
  'lab-learn-miss': {
    id: 'lab-learn-miss',
    about: 'Three cards that are not a Set: the crosses, then the clock stands still and the sheet says why, then Got it!',
    path: '/dev/lab?start=true&seed=7&learn=true',
    ready: (p, h) => h.until('lab-fight-screen'),
    prepare: async (p, h) => { await dismissSpotlights(h); await h.advance(1200); thirdOfSet = await pickTwoCards(h, [0, 1, 3]); },
    trigger: (p, h) => h.tap(thirdOfSet),
    actions: [{ at: 96, do: (p, h) => h.tap('lab-miss-got-it') }],
    frames: 125,
  },
  'lab-item-info': {
    id: 'lab-item-info',
    about: 'The "?" beside a card in the Shop: the page about it opens, its board is dealt, then Got it! closes it',
    path: '/dev/lab?view=shop&floor=3&seed=5',
    ready: (p, h) => h.until('lab-shop-view'),
    prepare: async (p, h) => { await h.advance(900); await dismissSpotlights(h); await h.advance(700); },
    trigger: (p, h) => h.tap('lab-shop-why-1'),
    actions: [{ at: 72, do: (p, h) => h.tap('lab-item-explain-got-it') }],
    frames: 96,
  },
  'lab-item-demo': {
    id: 'lab-item-demo',
    about: 'Inside the page about an item: the third card is picked, the Set hits, the Blast goes off, new cards come in',
    path: '/dev/items?ref=weapon:blast-powder',
    ready: (p, h) => h.until('lab-item-demo'),
    prepare: async (p, h) => { await h.advance(2000); },
    trigger: async () => {},
    frames: 420,
  },
  'lab-lesson': {
    id: 'lab-lesson',
    about: 'Before a floor with a new trait: the lesson opens over the Shop, then its first question',
    path: '/dev/lab?view=shop&floor=2&seed=7&learn=true',
    ready: (p, h) => h.until('lab-shop-view'),
    prepare: async (p, h) => { await h.advance(900); if (await h.present('spotlight-skip')) await h.tap('spotlight-skip'); await h.advance(700); },
    trigger: (p, h) => h.tap('lab-shop-next-floor'),
    actions: [{ at: 60, do: (p, h) => h.tap('lab-lesson-go') }],
    frames: 100,
  },
  'lab-lesson-examples': {
    id: 'lab-lesson-examples',
    about: 'One new trait: the same, different, and what is not a Set come in one after the other, as real cards',
    path: '/dev/lab?view=shop&floor=2&seed=7&learn=true',
    ready: async (p, h) => {
      await h.until('lab-shop-view');
      await p.evaluate(() => localStorage.setItem('trioevo-storage\\summit_progress', JSON.stringify({ v: 1, demoDone: true, taught: ['color', 'shape'], practice: {} })));
      await p.reload();
      await h.until('lab-shop-view');
    },
    prepare: async (p, h) => { await h.advance(900); if (await h.present('spotlight-skip')) await h.tap('spotlight-skip'); await h.advance(700); },
    trigger: (p, h) => h.tap('lab-shop-next-floor'),
    frames: 50,
  },
  'lab-quiz': {
    id: 'lab-quiz',
    about: 'The quiz, one answer: the check colors in, the hero says why, the bar fills, then the next three cards',
    path: '/dev/lab?view=shop&floor=2&seed=7&learn=true',
    ready: (p, h) => h.until('lab-shop-view'),
    prepare: async (p, h) => {
      await h.advance(900); if (await h.present('spotlight-skip')) await h.tap('spotlight-skip'); await h.advance(700);
      await h.tap('lab-shop-next-floor'); await h.advance(900); await h.tap('lab-lesson-go'); await h.advance(900);
    },
    trigger: async (p, h) => {
      const said = await p.locator('[data-testid="lab-quiz-check"]').getAttribute('aria-label');
      await h.tap(said.split('. ').every(l => new Set(l.split(': ')[1].split(', ')).size !== 2) ? 'lab-quiz-yes' : 'lab-quiz-no');
    },
    actions: [{ at: 60, do: (p, h) => h.tap('lab-quiz-next') }],
    frames: 100,
  },
  'lab-shop-guide': {
    id: 'lab-shop-guide',
    about: 'The first Shop, by doing: a card is bought, the guide says that it works by itself, then moves on to the way out',
    path: '/dev/lab?view=shop&floor=2&seed=7&learn=true',
    ready: (p, h) => h.until('lab-shop-view'),
    prepare: (p, h) => h.advance(2200),
    trigger: async (p, h) => { await h.tap('lab-shop-offer-0'); },
    actions: [{ at: 90, do: (p, h) => h.tap('spotlight-next') }],
    frames: 135,
  },
  'lab-shop-auto-buy': {
    id: 'lab-shop-auto-buy',
    about: 'Summit Peak Shop Auto Buy: tapping Auto Buy beside Roll steps through build-smart buys and rolls on a 500 ms beat: the bought card is stamped in its corner, rolled cards are dealt in, and the hero says why in a bubble at the stall',
    path: '/dev/lab?view=shop&floor=4&fighter=Emperor%20Penguin&seed=7',
    ready: async (p, h) => {
      await p.evaluate(() => localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true })));
      await p.reload({ waitUntil: 'domcontentloaded' });
      await h.until('lab-shop-auto-buy');
    },
    prepare: (p, h) => h.advance(1200),
    trigger: (p, h) => h.tap('lab-shop-auto-buy'),
    frames: 160,
  },
  'lab-win-prizes': {
    id: 'lab-win-prizes',
    about: 'The top of Summit Peak, one prize at a time: the look springs in and is put on, then the new hero, then the item',
    path: '/dev/lab?view=victory&fighter=Panda&seed=7&unlock=none&crew=4',
    ready: (p, h) => h.until('lab-win-rewards'),
    actions: [
      { at: 60, do: p => p.locator('[data-testid^="lab-look-wear-"]').dispatchEvent('click') },
      { at: 95, do: (p, h) => h.tap('lab-next-prize') },
      { at: 135, do: (p, h) => h.tap('lab-next-prize') },
    ],
    trigger: async () => {},
    frames: 175, preroll: 1, settleMs: 0, ambient: 0,
  },
  'lab-difficulty': {
    id: 'lab-difficulty',
    about: 'Base camp: the hero is picked, and "how hard?" opens as a screen of its own',
    path: '/dev/lab',
    ready: (p, h) => h.until('lab-setup-screen'),
    prepare: (p, h) => h.advance(1500),
    trigger: (p, h) => h.tap('lab-start-run'),
    frames: 40,
  },
  'lab-hero-tell': {
    id: 'lab-hero-tell',
    about: 'The sign beside a hero whose habit is about time: the sloth’s ring fills up and turns gold',
    path: '/dev/lab?start=true&fighter=Sleepy%20Sloth&seed=4242',
    ready: (p, h) => h.until('lab-hero-tell'),
    prepare: async (p, h) => { await dismissSpotlights(h); await h.advance(3000); },
    trigger: () => {},
    frames: 90,
  },
  'lab-photo': {
    id: 'lab-photo',
    about: 'The team photo at the top: the page opens, the shutter is pressed, the flash and the finished picture',
    path: '/dev/lab?view=victory&fighter=Panda&seed=7&unlock=none&crew=4',
    ready: (p, h) => h.until('lab-win-rewards'),
    // Three prizes stand before it.
    prepare: async (p, h) => { for (let i = 0; i < 3; i++) { await h.advance(700); await h.tap('lab-next-prize'); } await h.advance(900); },
    trigger: (p, h) => h.tap('lab-take-photo'),
    actions: [{ at: 50, do: (p, h) => h.tap('lab-photo-snap') }],
    frames: 110,
  },
  'lab-squad-member-ko': {
    id: 'lab-squad-member-ko',
    about: 'Endless Fight (Floor 8, 2 foes): a Set knocks out Enemy 1 — its HP bar empties to 0, KO! stamp pops as it tumbles off stage in KO pose, and Enemy 2 hops forward with a fresh full HP bar',
    path: '/dev/lab?view=fight&floor=8&fighter=Corgi&seed=19&targethp=1',
    ready: async (p, h) => {
      await p.evaluate(() => localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true })));
      await p.reload({ waitUntil: 'domcontentloaded' });
      await h.until('lab-enemy-squad');
    },
    prepare: async (p, h) => {
      await dismissSpotlights(h);
      await h.advance(1200);
      const set = await findLabSet(p);
      if (!set) throw new Error('No Set on Floor 8 board');
      thirdOfSet = await pickTwoCards(h, set);
    },
    trigger: (p, h) => h.tap(thirdOfSet),
    frames: 170,
  },
};
