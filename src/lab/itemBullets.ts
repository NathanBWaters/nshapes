/**
 * The words on every Summit Peak card. This file is the ONLY place they are written: the full rule, the price tag,
 * the Shop's "What do these words mean?" terms (`words`), and the text for screen readers are all made from these
 * entries (`catalog.ts`, `LabBullets.tsx`), so a card and its glossary stay together in one place.
 *
 * The test for a card: someone who is 70 and has never played reads it once and knows what it is for.
 *  - ONE idea. A second line only finishes the first ("2 Mines on the board" / "Match one to blast all around it").
 *  - `when` says when, the lines say what. The same moment always has the same words ("Every Crit", "Matches under 8 seconds").
 *  - A red line is a real choice: it takes from another stat, so it hurts some builds and is free for others. Those
 *    come from `prices.ts` and are not written here. Never a small tax on everybody.
 *  - Everyday verbs: match, pop, burn, turn, get. Extra damage is "+N damage", wherever it comes from.
 *  - Every card stores its own `words` list for any game-unique term a non-roguelike player might not know.
 *  - What the card says is all the engine does. Checked by `scripts/validate-summit-peak.ts` and `labItemBullets.test.ts`.
 */
import type { CharacterName } from '@/types';
import { HERO } from './heroNumbers';
import { ITEM } from './itemNumbers';
import { LAB_PRICES, type LabPrice, type PricedLane, type PricedSet } from './prices';
import { buildWeaponBullets, WEAPON_UPGRADES } from './weaponUpgrades';
import type {
  LabAttrId,
  LabBullet,
  LabBulletIcon,
  LabBullets,
  LabGlossaryTermId,
  LabGlossaryTermMeta,
  LabSetPattern,
  LabWordId,
} from './types';

type Line = readonly [LabBulletIcon, string];
interface Extra {
  when?: string;
  set?: LabSetPattern;
  bad?: Line;
  /** Game-specific terms on this card explained in the Shop's "What do these words mean?" list. */
  words?: readonly LabWordId[];
}

const line = ([icon, text]: Line): LabBullet => ({ icon, text });
const does = (good: readonly [Line] | readonly [Line, Line], extra: Extra = {}): LabBullets => ({
  good: good.map(line),
  ...(extra.when ? { when: extra.when } : null),
  ...(extra.set ? { set: extra.set } : null),
  ...(extra.bad ? { bad: line(extra.bad) } : null),
  ...(extra.words?.length ? { words: extra.words } : null),
});

/** Moments that many cards wait for. One moment, one wording. */
const FAST = `Matches under ${HERO.foxFastMs / 1000} seconds`;
const EVERY_3RD = 'Every 3rd Match';

const LANE_NAMES: Readonly<Record<PricedLane, string>> = { laser: 'Laser', blast: 'Blast', fire: 'Fire', ricochet: 'Bounce', echo: 'Echo' };
const PRICED_SETS: Readonly<Record<PricedSet, Line>> = {
  slower: ['hourglass', ' damage on slower Matches'],
  rushed: ['hourglass', ' damage on Matches under 4s'],
  rainbow: ['rainbow', ' damage on Rainbows'],
  made: ['hit', ' damage on Matches you make'],
  small_foe: ['foe', ' damage to other foes'],
  any: ['hit', ' damage'],
};

/** The red line of a card with a price (`prices.ts`). */
const priceLine = (price: LabPrice): LabBullet => {
  if (price.kind === 'lane') return line([price.lane, price.pct === 50 ? `Half ${LANE_NAMES[price.lane]} damage` : `−${price.pct}% ${LANE_NAMES[price.lane]} damage`]);
  if (price.kind === 'crit') return line(['crit', `−${price.pct}% Crit chance`]);
  const [icon, words] = PRICED_SETS[price.when];
  return line([icon, `−${price.pct}%${words}`]);
};

/** The words of that red line which the Shop has to explain. */
const priceWords = (price: LabPrice): readonly LabWordId[] => {
  if (price.kind === 'lane') return [price.lane];
  if (price.kind === 'crit') return ['crit'];
  if (price.when === 'rainbow') return ['rainbow'];
  return price.when === 'small_foe' ? ['elite_boss'] : [];
};

const withPrices = (kind: 'weapon' | 'relic', cards: Readonly<Record<string, LabBullets>>): Readonly<Record<string, LabBullets>> =>
  Object.fromEntries(
    Object.entries(cards).map(([id, card]) => {
      const price = LAB_PRICES[`${kind}:${id}`];
      if (!price) return [id, card];
      const words = [...new Set([...(card.words ?? []), ...priceWords(price)])];
      return [id, { ...card, bad: priceLine(price), ...(words.length > 0 ? { words } : null) }];
    })
  );

/** The words under each small picture of a Match. */
export const LAB_SET_WORDS: Readonly<Record<LabSetPattern, string>> = {
  orange: '3 orange cards', blue: '3 blue cards', purple: '3 purple cards',
  circles: '3 circles', triangles: '3 triangles', bolts: '3 bolts',
  ones: 'Three 1s', twos: 'Three 2s', threes: 'Three 3s',
  sameCount: 'All the same count', countUp: 'A 1 and a 2 and a 3',
  solid: '3 solid cards', striped: '3 striped cards', outline: '3 outlined cards', shadings: 'All 3 shadings',
  shapes: 'All 3 shapes', rainbow: 'Rainbow: all 3 colors',
  identical: '3 identical cards', different: 'Nothing the same',
  orangeCircles: '3 orange circles', blueBolts: '3 blue bolts', purpleTriangles: '3 purple triangles',
};

// ─── 15 heroes: a habit, and what it costs to do without it ──────────────────

export const LAB_HERO_BULLETS: Partial<Record<CharacterName, LabBullets>> = {
  'Cairn Turtle': does([['slot_power', '+6 damage on the middle spot'], ['slot_power', '+32 more every time you use it']], { bad: ['hit', '−10% damage without it'], words: ['slot_power'] }),
  'Emperor Penguin': does([['laser', 'Fires a free Laser'], ['laser', `1 more Laser every ${HERO.penguinRainbowsPerLaser} Rainbows`]], { set: 'rainbow', bad: ['hit', `−${Math.round((1 - HERO.penguinOther) * 100)}% damage on other Matches`], words: ['rainbow', 'laser', 'all_climb'] }),
  Axolotl: does([['echo', `+${HERO.axolotlEcho}% Echo chance`], ['vitality', 'Every Echo heals 1 heart']], { bad: ['hit', '−1% damage on Matches you make'], words: ['echo'] }),
  Monkey: does([['copy', 'The card across from it pops too'], ['copy', '2 side cards fire weapons twice']], { when: 'Match a left or right card', words: ['weapon'] }),
  Panda: does([['hit', `Everything deals ×${HERO.pandaAllDmgMult} damage`]], { bad: ['board', `Only ${HERO.pandaMaxWeapons} weapons`], words: ['weapon'] }),
  'Crafty Platypus': does([['hit', `Weapons and items deal ×${HERO.platypusGearMult} damage`]], { bad: ['hit', 'Your Matches alone deal 0 damage'], words: ['weapon'] }),
  'March Hare': does([['crit', `Always Crits and hits ×${HERO.hareOnBeat}`], ['replay', `Everything fires ${HERO.hareSalvoReplays} times`]], { when: EVERY_3RD, bad: ['hit', `−${Math.round((1 - HERO.hareOffBeat) * 100)}% damage on other Matches`], words: ['crit', 'replay', 'weapon'] }),
  'Sleepy Sloth': does([['hit', 'Wait 4 seconds for ×1.4 damage'], ['hourglass', 'The clock runs 25% slower']], { bad: ['hourglass', '−15% damage if you rush'] }),
  'Plump Pig': does([['hit', '+1% damage per 3 coins you hold'], ['coins', '+10% on your coins every Shop']], { bad: ['roll', 'Paid Rolls cost twice as much'], words: ['coins', 'roll'] }),
  'Bandit Raccoon': does([['board', `Up to ${HERO.raccoonMaxWeapons} weapons +25% per level`], ['roll', `${HERO.raccoonRolls} more free Rolls every Shop`]], { words: ['weapon', 'roll'] }),
  'Orange Tabby': does([['vitality', 'Buy Shop cards with 1 heart'], ['hit', '+140% damage & +20% first 3 paid']], { bad: ['vitality', 'Paid hearts stay gone all climb'], words: ['vitality', 'all_climb'] }),
  'Sly Fox': does([['copy', `All weapons fire ${HERO.foxWeaponRepeats} times`], ['hourglass', `+${HERO.foxSeconds} seconds`]], { when: `Matches under ${HERO.foxFastMs / 1000} seconds`, bad: ['hourglass', '10% less time'], words: ['weapon', 'fast_set'] }),
  Corgi: does([['hit', '+150 damage and ×4'], ['holo', 'It turns Holo and Gold for good']], { when: 'Match the golden ball', words: ['holo', 'gold', 'deck'] }),
  'Ember Tiger': does([['fire', 'Starts 3 free Fires'], ['paint', 'Burned cards come back orange']], { set: 'orange', bad: ['hit', '−10% damage on other Matches'], words: ['fire'] }),
  'Chill Capybara': does([['bolts', 'Zaps every other bolt card'], ['bolts', `Turns ${HERO.capybaraDeckConverts} deck card into a bolt`]], { set: 'bolts', bad: ['hit', `−${Math.round((1 - HERO.capybaraOther) * 100)}% damage on other Matches`], words: ['bolts', 'deck'] }),
};

// ─── 36 weapons (Lv 1 canonical bullets — Lv 1..5 built dynamically by `weaponUpgrades.ts`) ──

const WEAPON_IDS = Object.keys(WEAPON_UPGRADES);

export const LAB_WEAPON_BULLETS: Readonly<Record<string, LabBullets>> = Object.fromEntries(
  WEAPON_IDS.map(id => [id, buildWeaponBullets(id, 1, false, 'A')!])
);

/** Evolution A: more of what the weapon does (Lv 1 canonical bullets; scales Lv 1..5!). */
export const LAB_WEAPON_EVO_BULLETS: Readonly<Record<string, LabBullets>> = Object.fromEntries(
  WEAPON_IDS.map(id => [id, buildWeaponBullets(id, 1, true, 'A')!])
);

/** Evolution B: the same thing, much bigger (Lv 1 canonical bullets; scales Lv 1..5!). */
export const LAB_WEAPON_EVO_B_BULLETS: Readonly<Record<string, LabBullets>> = Object.fromEntries(
  WEAPON_IDS.map(id => [id, buildWeaponBullets(id, 1, true, 'B')!])
);

// ─── 154 items (124 core relics + 30 promoted standalone combo relics) ───────

export const LAB_RELIC_BULLETS: Readonly<Record<string, LabBullets>> = withPrices('relic', {
  // Tier 1
  'lucky-clover': does([['luck', '+25 Luck']], { bad: ['hit', '−5% damage'], words: ['luck'] }),
  'copper-coil': does([['blast', '+50% Blast damage']], { when: 'For every Blast weapon and item', words: ['blast', 'weapon'] }),
  'prism-shard': does([['laser', '+50% Laser damage']], { when: 'For every Laser weapon and item', words: ['laser', 'weapon'] }),
  'bouncer-pin': does([['ricochet', '+65% Bounce damage']], { when: 'For every Bounce weapon and item', words: ['ricochet', 'weapon'] }),
  'gilded-tethers': does([['coins', '+2 coins for each Link']], { when: 'Every Match', words: ['links'] }),
  'pyro-mint': does([['coins', '+7 coins']], { when: 'Every Fire', words: ['fire'] }),
  'speed-sparks': does([['fire', '+10% Fire chance this floor']], { when: FAST, words: ['fast_set', 'fire', 'this_floor'] }),
  'holo-mint': does([['coins', '+10 coins']], { when: 'Match a Holo card', words: ['holo'] }),
  'shield-mint': does([['shields', '+1 Shield']], { when: 'Every 2nd Match at full hearts', words: ['full_hearts', 'shields'] }),
  'sticky-shrapnel': does([['blast', 'Fires a free Blast']], { when: 'Clear a Sticky card', words: ['sticky', 'blast'] }),
  'sharp-whetstone': does([['crit', '+25% Crit chance']], { bad: ['luck', '−10 Luck'], words: ['crit', 'luck'] }),
  'medic-pouch': does([['vitality', 'Heals 1 heart']], { when: 'Every 5th Match', bad: ['hit', '−10% damage'] }),
  'coupon-clip': does([['coins', '10% off the Shop and Rolls']], { words: ['roll'] }),
  'clarity-lens': does([['eye', '1 trait stops counting for 2 Matches']], { when: EVERY_3RD, words: ['trait'] }),
  'mark-spread': does([['marks', 'Marks 2 more cards on the board']], { when: 'Match a Marked card', words: ['marks'] }),
  'bounty-mint': does([['coins', '+6 coins']], { when: 'For each Marked card you match', words: ['marks'] }),
  'static-mint': does([['bolts', '+6 Bolt damage all climb'], ['coins', '+10 coins']], { set: 'bolts', words: ['bolts', 'all_climb'] }),
  'hot-spot': does([['slot_power', '+14 damage there all climb']], { when: 'Use the middle spot', words: ['slot_power', 'all_climb'] }),
  'twin-mint': does([['coins', `+${ITEM.mirrorMint.coins} coins`], ['holo', `${ITEM.mirrorMint.holo} board cards turn Holo`]], { set: 'identical', words: ['clones', 'holo'] }),

  // Tier 2
  'rainbow-focus': does([['hit', '+125% damage']], { set: 'rainbow', bad: ['hit', 'Half damage on other Matches'], words: ['rainbow'] }),
  'volt-purist': does([['hit', '+125% damage']], { set: 'bolts', bad: ['hit', 'Half damage on other Matches'] }),
  'loaded-dice': does([['luck', '+40 Luck']], { bad: ['vitality', '−1 heart all climb'], words: ['luck', 'all_climb'] }),
  'heavy-purse': does([['hit', '+1 damage per 4 coins you hold']]),
  'holo-fuse': does([['blast', 'Fires a free Blast']], { when: 'Match a Holo card', words: ['holo', 'blast'] }),
  'cramped-dynamite': does([['fire', '+110% Blast and Fire damage'], ['blast', '+20% Blast chance']], { bad: ['board', '−3 cards on the board'], words: ['blast', 'fire', 'board'] }),
  'laser-mint': does([['coins', '+8 coins']], { when: 'Every Laser', words: ['laser'] }),
  'rainbow-mint': does([['coins', '+15 coins']], { set: 'rainbow', words: ['rainbow'] }),
  'crit-shrapnel': does([['crit', '+15% Crit chance'], ['blast', 'Every 2nd Crit fires a Blast']], { words: ['crit', 'blast'] }),
  'overheal-cannon': does([['blast', 'Fires a free Blast']], { when: 'Heal at full hearts', words: ['full_hearts', 'blast'] }),
  'link-mender': does([['vitality', 'Heals 1 heart']], { when: 'Pop 2 Links in one Match', words: ['links'] }),
  'devils-bargain': does([['hit', '+12 damage'], ['hit', '+12 more for every heart you lost']], { bad: ['vitality', '−1 heart all climb'], words: ['all_climb'] }),
  'piggy-bank': does([['coins', '+15% on the coins you saved'], ['coins', 'Up to +30 coins']], { when: 'Every new floor' }),
  'lucky-bunny': does([['roll', '2 more free Rolls in every Shop']], { words: ['roll'] }),
  'bone-dice': does([['hit', '+10% damage all climb']], { when: 'Every Shop Roll', bad: ['vitality', 'Costs 1 heart'], words: ['roll', 'all_climb'] }),
  'cursed-hook': does([['lock', 'It costs 35% less'], ['hit', 'Buy it for +30% damage all climb']], { when: 'Lock a card until the next Shop', words: ['lock', 'all_climb'] }),
  'treasure-map': does([['chest', '+25% Treasure Chest chance'], ['coins', '+20 coins for each one you open']], { words: ['hidden_chest'] }),
  'flawless-crystal': does([['hit', '+2% damage this floor']], { when: 'Every Match without a mistake', bad: ['mistake', 'A mistake takes it all away'], words: ['this_floor'] }),
  'tardigrade-shell': does([['shields', '+1 Shield every floor']], { bad: ['mistake', 'Adds 1 Spike trap to your deck'], words: ['shields', 'spike_trap', 'deck'] }),
  'glass-lance': does([['crit', '+10% Crit chance'], ['laser', 'First Crit each Match fires a Laser']], { bad: ['vitality', '−1 heart all climb'], words: ['crit', 'laser', 'all_climb'] }),
  'heart-siphon': does([['crit', '+15% Crit chance'], ['vitality', 'Every 3rd Crit heals 1 heart']], { words: ['crit'] }),
  'bingo-card': does([['hit', 'Clears that line for +30 damage'], ['hit', 'Bingo grows +10 damage all climb']], { when: 'Use every spot in a line', words: ['line', 'all_climb'] }),
  'piggy-nest': does([['coins', '+5 coins and +3 more each time'], ['coins', 'Match the Nest for triple']], { when: 'Every Match you leave the Nest', words: ['growing'] }),
  'prism-chrysalis': does([['board', 'Adds 6 Chrysalis cards to your deck'], ['hit', 'Leave 3 Matches then match for ×3']], { words: ['growing', 'deck'] }),
  'amber-hammer': does([['hit', '+70 damage']], { when: 'Clear a Sticky card', words: ['sticky'] }),
  'double-dip-sap': does([['hit', '+150 damage and +10 coins'], ['board', 'Sticky cards start with +1 Match']], { when: 'Match a Sticky card', words: ['sticky'] }),
  'smelt-hammer': does([['hit', `+${ITEM.smeltHammer.damage} damage and +${ITEM.smeltHammer.coins} coins`]], { when: 'Blast a Steel card', bad: ['mistake', 'Destroys that card from your deck'], words: ['blast', 'steel', 'deck'] }),
  'ascending-ladder': does([['hit', '+70% damage all climb']], { when: 'Differ in 1 then 2 then 3+ traits', words: ['trait', 'all_climb'] }),
  'color-waltz': does([['hit', '+100% damage all climb'], ['rainbow', 'Rainbows do not break the order']], { when: 'All orange then blue then purple', words: ['all_climb', 'rainbow'] }),
  'shape-carousel': does([['hit', '+35% damage all climb'], ['prism', '3 different shapes do not break it']], { when: 'Circles then triangles then bolts', words: ['all_climb'] }),
  'clean-floor': does([['eye', '+1 Hint'], ['hit', '+30% damage all climb']], { when: 'A floor with no mistake or Hint', bad: ['vitality', '−1 heart all climb'], words: ['hint', 'all_climb'] }),
  'super-ball': does([['ricochet', '+75% damage'], ['ricochet', 'Hits 2 more cards']], { when: 'Every Bounce', words: ['ricochet'] }),
  'power-nap': does([['crit', 'Always Crits'], ['hourglass', '+1 second']], { when: 'Wait 4 seconds', words: ['crit'] }),
  'lightning-tail': does([['echo', '+20% Echo chance'], ['hourglass', '+1 second']], { when: FAST, words: ['fast_set', 'echo'] }),
  'marked-column': does([['blast', 'Blasts its whole column']], { when: 'Match a Marked card', words: ['marks', 'blast'] }),
  'target-surge': does([['hit', '+10% damage all climb']], { when: 'Match 2 or more Marked cards', words: ['marks', 'all_climb'] }),
  'candy-cannon': does([['hit', '+2% damage all climb']], { when: 'Clear a Sticky card', words: ['sticky', 'all_climb'] }),
  'arc-conductor': does([['ricochet', '+25 damage and a free Bounce'], ['bolts', 'Brings back 2 bolt cards']], { set: 'bolts', words: ['ricochet'] }),
  'pressure-cooker': does([['hit', '+6% damage per card under 12']], { words: ['board'] }),
  'mirror-echo': does([['hit', '+85% damage'], ['echo', 'Fires a free Echo']], { set: 'identical', words: ['clones', 'echo'] }),

  // Tier 3
  'powder-purse': does([['blast', '+10% Blast chance all climb']], { when: 'Every 60 coins you earn', words: ['blast', 'all_climb'] }),
  'coin-beam': does([['laser', '+10% Laser chance all climb']], { when: 'Every 60 coins you earn', words: ['laser', 'all_climb'] }),
  'gilded-ember': does([['fire', '+10% Fire chance all climb']], { when: 'Every 60 coins you earn', words: ['fire', 'all_climb'] }),
  'golden-catalyst': does([['echo', '+5% Echo chance all climb']], { when: 'Every 200 coins you earn', words: ['echo', 'all_climb'] }),
  'optic-focus': does([['laser', '+40% Laser damage']], { when: 'For every Laser weapon and item', words: ['laser', 'weapon'] }),
  'inferno-core': does([['fire', '+75% Fire damage']], { when: 'For every Fire weapon and item', words: ['fire', 'weapon'] }),
  'shrapnel-loom': does([['links', 'Links 2 cards']], { when: `Every ${ITEM.shrapnelLoom.cards} cards you Blast`, words: ['blast', 'links'] }),
  'volatile-tethers': does([['echo', 'Fires a free Echo']], { when: 'Pop 2+ Links in one Match', words: ['links', 'echo'] }),
  'smelters-echo': does([['echo', '+5% Echo chance all climb']], { when: 'Every 10 cards you burn', words: ['fire', 'echo', 'all_climb'] }),
  'echo-mint': does([['coins', '+12 coins']], { when: 'Every Echo', words: ['echo'] }),
  'midas-debt': does([['coins', '+80% coins']], { bad: ['hit', '−20% damage'] }),
  'pinball-bombs': does([['blast', 'Fires a free Blast']], { when: 'Every 3 cards a Bounce hits', words: ['ricochet', 'blast'] }),
  'razor-links': does([['crit', '+15% Crit chance for each Link']], { words: ['crit', 'links'] }),
  'unique-purist': does([['hit', `+${ITEM.uniquePurist.pct}% damage`]], { set: 'different', bad: ['hit', '−15% damage on other Matches'], words: ['prism', 'trait'] }),
  'crit-echo': does([['crit', '+15% Crit chance'], ['echo', 'Crits add +10% Echo this floor']], { words: ['crit', 'echo', 'this_floor'] }),
  'phoenix-feather': does([['vitality', 'Come back from death with 1 heart'], ['board', 'Wipe the whole board']], { when: 'Once a floor', words: ['board_wipe'] }),
  'dread-banner': does([['coins', '+50% coins'], ['chest', 'A Treasure Chest every floor']], { bad: ['foe', 'Foes have +10% health'], words: ['hidden_chest'] }),
  'silver-bullet': does([['hit', '+25% damage to Elites and Bosses']], { words: ['elite_boss'] }),
  'duplicator-mirror': does([['copy', 'Next item you buy is duplicated']]),
  'trait-sculptor': does([['paint', 'Pulls matching cards from your deck']], { when: 'When all 3 cards share a trait', words: ['trait', 'deck'] }),
  'prism-veil': does([['coins', '+4 coins every Match all climb']], { bad: ['shading', '+1 extra trait on the next floor'], words: ['all_climb', 'trait'] }),
  'miracle-fertilizer': does([['board', 'Growing cards grow twice as fast']], { words: ['growing'] }),
  'harvest-scythe': does([['board', `Growing cards pay ${ITEM.harvestScythe.times} times as much`], ['board', 'Then a new one appears']], { bad: ['vitality', '−1 heart all climb'], words: ['growing', 'all_climb'] }),
  'kintsugi-gold': does([['hit', '+25% damage all climb']], { when: 'A Glass card breaks', words: ['glass', 'all_climb'] }),
  'slim-deck-blade': does([['hit', `+${ITEM.slimDeck.pctPerCard}% damage`]], { when: 'For each card under 81 in deck', words: ['deck'] }),
  'count-cadence': does([['replay', 'The last Match plays 3 times']], { when: 'All 1s then all 2s then all 3s', words: ['replay'] }),
  'chameleon-crown': does([['eye', '+1 Hint'], ['hit', `+${ITEM.chameleon.damagePct}% damage all climb`]], { when: `${ITEM.chameleon.inARow} Rainbow Matches in a row`, bad: ['hit', '−10% damage on same-color Matches'], words: ['rainbow', 'hint', 'all_climb'] }),
  'living-mountain': does([['slot_power', 'Its damage counts twice']], { when: 'Use your strongest spot', words: ['slot_power'] }),
  'iron-bamboo': does([['copy', 'Your first 2 weapons fire twice']], { words: ['weapon'] }),
  'fourth-beat': does([['crit', 'Always Crits'], ['copy', 'All weapons fire 3 times']], { when: 'Every 4th Match', words: ['crit', 'weapon'] }),
  'nine-lives': does([['vitality', 'Come back from death with 1 heart'], ['hit', 'Deal double damage this floor']], { when: 'Once a floor', words: ['this_floor'] }),
  'golden-bone': does([['holo', '1 deck card turns Holo and Gold']], { when: 'Every 2nd Match', words: ['deck', 'holo', 'gold'] }),
  'eternal-flame': does([['fire', 'Burns the whole board']], { when: 'Every 4th Fire', words: ['fire'] }),
  'black-market': does([['coins', '1 item is free']], { when: 'Every Shop' }),
  'mark-dominion': does([['marks', '+15% damage per Mark on the board']], { words: ['marks'] }),
  'tar-detonator': does([['board', '2 cards turn Sticky every 2nd Match'], ['blast', 'Clearing Sticky fires a free Blast']], { words: ['sticky', 'blast'] }),
  'lightning-rod': does([['bolts', 'Zaps every bolt card on the board'], ['bolts', '+3 Bolt damage all climb']], { when: 'Match a Marked card', words: ['marks', 'bolts', 'all_climb'] }),
  'storm-capacitor': does([['bolts', 'Double Bolt damage'], ['laser', 'Fires a free Laser']], { set: 'bolts', words: ['bolts', 'laser'] }),
  'kinetic-coil': does([['ricochet', `+${ITEM.pinballBumper.bouncePct}% Bounce damage all climb`], ['coins', `+${ITEM.pinballBumper.coins} coins`]], { when: 'Every Bounce', words: ['ricochet', 'all_climb'] }),
  'bulwark-bash': does([['shields', '+1 Shield every floor'], ['hit', 'Deal double damage with 3+ Shields']], { bad: ['shields', 'Getting hit removes all Shields'], words: ['shields'] }),
  'blood-pact': does([['hit', `+${ITEM.bloodPact.damagePct}% damage per heart under 8`], ['crit', `+${ITEM.bloodPact.critPct}% Crit per heart under 8`]], { words: ['crit'] }),
  'tempo-engine': does([['hourglass', '+2 seconds']], { when: FAST, words: ['fast_set'] }),
  'gilded-deck': does([['hit', `+${ITEM.gildedDeck.pctPerCard}% damage per upgraded deck card`]], { words: ['upgraded_card', 'deck'] }),

  // Tier 4
  'pure-optics-rig': does([['laser', 'A free Laser every Match'], ['laser', '+105% Laser damage']], { when: 'With a Laser weapon or item', bad: ['blast', 'No more Blasts or Fires'], words: ['laser', 'blast', 'fire', 'weapon'] }),
  'glass-furnace': does([['hit', 'Everything deals ×1.4 damage']], { bad: ['vitality', '−3 hearts all climb'], words: ['all_climb'] }),
  'bolt-surge': does([['blast', `+${ITEM.boltSurge.pct}% Blast and Echo chance`]], { when: 'For every 15 Bolt damage', words: ['bolts', 'blast', 'echo'] }),
  'unique-snowball': does([['blast', `+${ITEM.uniqueCatalyst.blastPct}% Blast damage all climb`]], { set: 'different', bad: ['board', '−2 cards on the board'], words: ['prism', 'blast', 'all_climb', 'board'] }),
  'jackpot-crown': does([['luck', '+25 Luck'], ['laser', `+${ITEM.jackpotCrown.pctPer10Luck}% Laser & Blast odds per 10 Luck`]], { bad: ['vitality', '−2 hearts all climb'], words: ['luck', 'laser', 'blast', 'all_climb'] }),
  'chroma-supernova': does([['laser', `Fires ${ITEM.chromaSupernova.shots} free Lasers`], ['blast', `Fires ${ITEM.chromaSupernova.shots} free Blasts`]], { set: 'rainbow', bad: ['hit', '−20% damage on other Matches'], words: ['rainbow', 'laser', 'blast'] }),
  'omega-anvil': does([['slot_power', 'Spot damage counts ×3.1']], { words: ['slot_power'] }),
  'executioners-crown': does([['crit', '+10% Crit chance'], ['crit', 'Crits hit twice as hard']], { bad: ['vitality', '−4 hearts all climb'], words: ['crit', 'all_climb'] }),
  'immortal-bloom': does([['vitality', '+1 heart all climb'], ['crit', '+20% Crit and Echo at full hearts']], { words: ['all_climb', 'crit', 'echo', 'full_hearts'] }),
  'chain-reaction': does([['echo', 'Echoes can Echo 1 more time'], ['echo', `Echoes add +${ITEM.chainReaction.echoPct}% Echo chance all climb`]], { bad: ['hit', '−10% damage'], words: ['echo', 'all_climb'] }),
  'master-anvil': does([['evolve', 'Evolve 1 weapon right now']], { words: ['evolve', 'weapon'] }),
  'five-star-genius': does([['eye', '+1 Hint'], ['hit', `+${ITEM.fiveStar.damagePct}% damage all climb`]], { when: `${ITEM.fiveStar.inARow} all-different Matches in a row`, words: ['prism', 'trait', 'hint', 'all_climb'] }),
  'northern-lights': does([['laser', '+60% Laser damage'], ['rainbow', 'Rainbows fire a free Laser']], { words: ['laser', 'rainbow'] }),
  'high-tide': does([['echo', '+20% Echo damage']], { when: 'For every Echo weapon and item', words: ['echo', 'weapon'] }),
  'top-banana': does([['copy', 'The card across from it pops too'], ['hit', 'It hits for ×2 damage']], { when: 'Pick a side card last' }),
  'money-cannon': does([['hit', `Deals ${ITEM.moneyCannon.damage} damage`]], { when: `Every ${ITEM.moneyCannon.coins} coins you earn in a fight` }),
  thunderhead: does([['bolts', 'Zaps every other bolt on the board'], ['ricochet', 'Fires a free Bounce']], { set: 'bolts', words: ['bolts', 'ricochet'] }),
  'chain-bounty': does([['marks', 'Other Marks pop for +45 damage each'], ['echo', 'Fires a free Echo']], { when: 'Match 2 or more Marked cards', words: ['marks', 'echo'] }),
  'confetti-nova': does([['holo', 'Turns 2 cards Holo for good']], { when: 'Clear a Sticky card', words: ['sticky', 'holo', 'deck'] }),
  'ricochet-prism': does([['ricochet', 'Bounces deal double damage'], ['laser', 'Fires a free Laser']], { when: 'Every Bounce', words: ['ricochet', 'laser'] }),
  'web-conductor': does([['hit', '+75% damage on that Match'], ['ricochet', 'Fires a free Bounce']], { when: 'Pop a Link', words: ['links', 'ricochet'] }),
  'aegis-nova': does([['shields', '+1 Shield every floor'], ['echo', '+12% Echo chance per Shield']], { words: ['shields', 'echo'] }),

  // Promoted Cross-Synergy Relics (30 standalone combo relics!)
  'union-gilded-dragon': does([['hit', '+35 damage'], ['holo', '2 cards turn Holo']], { when: 'Every Match', words: ['holo'] }),
  'union-nova-cannon': does([['blast', 'Fires a free Blast'], ['blast', 'Up to 3 in one Match']], { when: 'Every Laser', words: ['laser', 'blast'] }),
  'union-accordion-grid': does([['hit', '+40 damage'], ['slot_power', '+4 damage on your 3 spots']], { when: 'Every Match', words: ['slot_power'] }),
  'union-twin-kaleidoscope': does([['hit', '+36 damage'], ['clones', 'Copies your 3rd card 2 more times']], { when: 'Every Match', words: ['clones'] }),
  'union-arc-pinball': does([['ricochet', 'Fires a double Bounce'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts', words: ['ricochet'] }),
  'union-avalanche-peak': does([['hit', 'Grows +8 damage all climb'], ['blast', 'Fires a free Blast']], { when: 'Every 2nd Match', words: ['all_climb', 'blast'] }),
  'union-solar-refinery': does([['fire', 'Lasers start a double Fire'], ['fire', 'Spills Oil on 1 card every Match']], { words: ['laser', 'fire', 'oil'] }),
  'union-streamer-pinata': does([['links', 'Adds 1 more Link every Match'], ['hit', '+20 damage for each Link that pops']], { words: ['links'] }),
  'union-sonic-boom': does([['echo', 'Fast Matches get +20% Echo chance'], ['hourglass', 'Every Echo adds 2 seconds']], { words: ['fast_set', 'echo'] }),
  'union-mural-master': does([['paint', 'Paints the whole row your color'], ['slot_power', '+4 damage on that row']], { when: 'Every Match', words: ['slot_power'] }),
  'union-scorched-alley': does([['fire', 'Starts a free Fire']], { when: 'Every Match', words: ['fire'] }),
  'union-bounty-corral': does([['marks', 'Marks 2 more cards every Match'], ['hit', '+25 damage per Marked card matched']], { words: ['marks'] }),
  'union-deadeye-scope': does([['hit', '+30 damage per Marked card'], ['slot_power', '+5 damage on your 3 spots']], { when: 'Match a Marked card', words: ['marks', 'slot_power'] }),
  'union-ironwood-grove': does([['slot_power', '+8 damage on your 3 spots'], ['board', 'Growing cards grow 1 more time']], { when: 'Use a spot 2 Matches in a row', words: ['slot_power', 'growing'] }),
  'union-chain-crater': does([['blast', 'Puts a Mine on the board every Match'], ['blast', 'Any Blast blows up all the Mines']], { words: ['mine', 'blast'] }),
  'union-storm-beam': does([['laser', 'Fires 2 free Lasers'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts', words: ['laser'] }),
  'union-dragon-forge': does([['slot_power', '+4 damage on burned spots'], ['coins', '+4 coins']], { when: 'Every Fire', words: ['fire', 'slot_power'] }),
  'union-twin-joker': does([['hit', '+28 damage every Match'], ['wild', '+52 instead with a Wild card']], { words: ['wild'] }),
  'union-mirage-chorus': does([['hit', '+45 damage'], ['echo', '+10% Echo chance this floor']], { when: 'Every Echo', words: ['echo', 'this_floor'] }),
  'union-bulwark-anvil': does([['slot_power', '+5 damage on your 3 spots']], { when: 'For each Shield every Match', words: ['shields', 'slot_power'] }),
  'union-woven-grid': does([['hit', '+24 more damage'], ['links', 'Adds 2 more Links']], { when: 'Your 3 cards touch', words: ['touch', 'links'] }),
  'union-zenith-prism': does([['laser', 'Fires a free Laser'], ['laser', '+15% Laser chance all climb']], { set: 'different', words: ['prism', 'laser', 'all_climb', 'trait'] }),
  'union-frostbite-shiv': does([['hit', 'Grows +8 damage all climb'], ['hit', 'Then hits again with that bonus']], { when: 'Every Crit', words: ['crit', 'all_climb'] }),
  'union-gilded-canvas': does([['hit', '+30 damage and paints 3 cards'], ['coins', '2 of them turn Gold']], { when: 'Every Match', words: ['gold'] }),
  'union-storm-magnet': does([['bolts', 'Zaps every bolt card on the board'], ['bolts', 'Brings back 2 bolt cards']], { when: 'Match a Marked card', words: ['marks', 'bolts'] }),
  'union-confetti-keg': does([['blast', '+40 damage on every Blast'], ['board', 'Makes 1 card Sticky']], { when: 'Every Blast', words: ['blast', 'sticky'] }),
  'union-voltaic-tether': does([['links', 'Adds 3 Links on the board'], ['bolts', '+6 Bolt damage all climb']], { set: 'bolts', words: ['links', 'bolts', 'all_climb'] }),
  'union-pinball-tether': does([['ricochet', 'Fires a free Bounce'], ['links', 'Adds 2 more Links']], { when: 'Pop a Link', words: ['links', 'ricochet'] }),
  'union-crushed-bulwark': does([['hit', '+35 damage per Shield you hold'], ['shields', '+1 Shield every 3rd Match']], { words: ['shields'] }),
  'union-painted-pinata': does([['paint', 'Paints the board one color'], ['holo', 'Turns 3 cards Holo']], { when: 'Clear a Sticky card', words: ['sticky', 'holo'] }),
});

// ─── Shop work on the deck and the board ─────────────────────────────────────

export const LAB_CRAFT_BULLETS: Readonly<Record<string, LabBullets>> = {
  'craft-remove-5': does([['board', 'Removes 5 plain cards from your deck']], { words: ['deck'] }),
  'craft-repaint-8': does([['paint', 'Paints 8 deck cards the same color']], { words: ['deck'] }),
  'craft-glass-6': does([['hit', 'Makes 6 deck cards Glass'], ['hit', 'Glass cards deal double damage']], { bad: ['mistake', 'Half the time they break'], words: ['deck', 'glass'] }),
  'craft-gold-4': does([['coins', 'Makes 4 deck cards Gold'], ['coins', 'Gold cards pay double coins']], { words: ['deck', 'gold'] }),
  'craft-gold-card': does([['coins', '1 deck card pays +20 coins']], { words: ['deck', 'coins'] }),
  'craft-sticky-7': does([['board', 'Makes 7 deck cards Sticky'], ['board', 'Sticky cards stay for 2 Matches']], { words: ['deck', 'sticky'] }),
  'craft-steel-2': does([['hit', 'Makes 2 deck cards Steel'], ['hit', '+30% damage while you see one']], { bad: ['mistake', 'You cannot match them'], words: ['deck', 'steel'] }),
  'craft-wild-2': does([['wild', 'Gives 2 deck cards a wild trait'], ['wild', 'A wild trait matches anything']], { words: ['deck', 'wild', 'trait'] }),
  'craft-oil-3': does([['fire', 'Puts Oil on 3 deck cards'], ['fire', 'Match one to burn its whole row']], { words: ['deck', 'oil', 'fire'] }),
  'craft-powder-3': does([['blast', 'Puts Mines on 3 deck cards'], ['blast', 'Match one to blast all around it']], { words: ['deck', 'mine', 'blast'] }),
  'craft-prism-3': does([['laser', 'Puts Prisms on 3 deck cards'], ['laser', 'Match one to fire a Laser']], { words: ['deck', 'laser'] }),
  'craft-mirror-3': does([['copy', 'Puts Copy marks on 3 deck cards'], ['copy', 'It copies itself over another card']], { words: ['deck', 'copy_mark'] }),
  'craft-time-3': does([['hourglass', 'Puts Clocks on 3 deck cards'], ['hourglass', 'Match one for +8 seconds']], { words: ['deck'] }),
  'craft-retrigger': does([['replay', 'Puts Replay on 3 deck cards'], ['replay', 'Match one to score it again']], { words: ['deck', 'replay'] }),
  'craft-tile-power': does([['slot_power', 'Pick a spot on the board'], ['slot_power', `+${ITEM.tileAnvil.damage} damage there all climb`]], { words: ['slot_power', 'all_climb'] }),
  'craft-echo-well': does([['replay', 'Pick a spot on the board'], ['replay', 'Matches there score 1 more time']], { words: ['replay', 'all_climb'] }),
  'craft-bolt-8': does([['bolts', 'Turns 12 deck cards into bolts']], { words: ['deck'] }),
  'craft-links-2': does([['links', 'Start every floor with 2 more Links']], { words: ['links'] }),
  'craft-mark-6': does([['marks', 'Marks 6 deck cards for good'], ['marks', 'Powers up Magnet and Mark items']], { words: ['marks', 'deck'] }),
};

export const LAB_DARE_BULLETS: Readonly<Record<string, LabBullets>> = {
  hourglass_hoard: does([['chest', 'Puts 4 Treasure Chests in your deck']], { bad: ['hourglass', 'Matching one costs 15 seconds'], words: ['hidden_chest', 'deck'] }),
  glass_vow: does([['coins', '+35% coins all climb']], { bad: ['vitality', 'Next floor 2 hearts and no Shields'], words: ['all_climb', 'shields'] }),
  tight_box_vow: does([['hit', 'Win it for +25% damage all climb']], { bad: ['board', 'Only 6 cards on the next floor'], words: ['all_climb', 'board'] }),
  bombed_chest: does([['chest', 'Opens a Treasure Chest']], { when: 'Match the Chest before time is up', bad: ['vitality', 'Costs 1 heart either way'], words: ['hidden_chest', 'timed_trap', 'shields'] }),
  guillotine_crown: does([['hit', '+30% damage all climb']], { when: 'Match the Trap before time is up', bad: ['foe', 'Miss it and you lose at once'], words: ['timed_trap', 'all_climb', 'hint'] }),
  clockwork_snare: does([['replay', 'Puts Replay on 3 deck cards']], { when: 'Match the Trap before time is up', bad: ['foe', 'Miss it and you lose at once'], words: ['timed_trap', 'replay', 'deck', 'hint'] }),
};

/** What each of the 20 run attributes means, in one plain line (shared by Build, HUD, and Shop glossary). */
export const LAB_WORD_MEANINGS: Readonly<Record<LabAttrId, string>> = {
  slot_power: 'Extra damage from a spot on the board. It stays all climb',
  links: 'Ties 2 cards together. Match one and both pop',
  blast: 'Blows up the cards next to your Match',
  coins: 'Spend them in the Shop',
  fire: 'Burns other cards. Those spots then hit a little harder',
  echo: 'The game makes a free extra Match for you',
  holo: 'Shiny cards that deal +15% damage each',
  board: 'How many cards are on the board at once. Normally 12',
  laser: 'Zaps a whole row of cards',
  ricochet: 'Lightning that jumps from card to card and hurts the foe',
  marks: 'Cards with a target — plus Mines, Piñatas, and Chests — count for Mark bonuses',
  shields: 'Each one blocks a heart loss (up to 8 Shields at once)',
  bolts: 'Extra damage for 3-bolt Matches and bolt zaps. It grows all climb',
  rainbow: 'A Match with all 3 colors: orange, blue, and purple',
  prism: 'A Match where every active trait is different on all 3 cards',
  streak: `How many fast Matches (under ${HERO.foxFastMs / 1000}s, or ${HERO.foxFast4tMs / 1000}s on 4 traits) you made in a row`,
  luck: 'Better Shop rarity, more +4 coin cards, and more Treasure Chests',
  crit: 'A lucky hit for double damage. Going past 100% Crit unlocks even stronger Super Crits',
  vitality: 'Your hearts. A mistake or trap costs one',
  clones: 'A Match of 3 cards that look the exact same',
};

/**
 * Extra game-unique glossary terms beyond the 20 run attributes, stored alongside cards so
 * a 70-year-old who has never played roguelikes can look up any word on the 4 Shop cards above.
 */
export const LAB_EXTRA_WORDS: Readonly<Record<LabGlossaryTermId, LabGlossaryTermMeta>> = {
  sticky: {
    label: 'Sticky',
    icon: 'trioevo/honey-drop',
    color: '#B45309',
    bg: '#FEF3C7',
    meaning: 'Stays on the board for 2 Matches instead of leaving after 1. The last hit clears it',
  },
  gold: {
    label: 'Gold card',
    icon: 'delapouite/two-coins',
    color: '#A16207',
    bg: '#FEF9C3',
    meaning: 'Matching a Gold card pays double coins on that Match',
  },
  glass: {
    label: 'Glass card',
    icon: 'lorc/crystal-shine',
    color: '#0D9488',
    bg: '#CCFBF1',
    meaning: 'Deals double damage when matched, with a 50% chance to break',
  },
  steel: {
    label: 'Steel card',
    icon: 'lorc/anvil',
    color: '#475569',
    bg: '#E2E8F0',
    meaning: 'Cannot be matched, but gives +30% damage while it sits on the board',
  },
  wild: {
    label: 'Wild',
    icon: 'delapouite/card-joker',
    color: '#7C3AED',
    bg: '#EDE9FE',
    meaning: 'Stands in for whatever color, shape, count, or shading you need',
  },
  deck: {
    label: 'Deck',
    icon: 'delapouite/card-exchange',
    color: '#475569',
    bg: '#E2E8F0',
    meaning: 'Your 81 cards for the climb. Changes to your deck stay on every floor',
  },
  trait: {
    label: 'Trait',
    icon: 'delapouite/stamper',
    color: '#6D28D9',
    bg: '#EDE9FE',
    meaning: 'Color, shape, count, or shading. All 3 cards in a Match must match or differ',
  },
  all_climb: {
    label: 'All climb',
    icon: 'lorc/trophy',
    color: '#92400E',
    bg: '#FEF3C7',
    meaning: 'Keeps working across every floor until this climb ends',
  },
  this_floor: {
    label: 'This floor',
    icon: 'lorc/hourglass',
    color: '#075985',
    bg: '#E0F2FE',
    meaning: 'Only lasts for the next fight, then resets on the floor after',
  },
  oil: {
    label: 'Oil',
    icon: 'trioevo/oil-spill',
    color: '#92400E',
    bg: '#FEF3C7',
    meaning: 'Match or burn an Oil card to light its whole row and other Oil cards on Fire',
  },
  mine: {
    label: 'Mine',
    icon: 'trioevo/proximity-mine',
    color: '#C2410C',
    bg: '#FFEDD5',
    meaning: 'Match a Mine card to blow up all the cards around it',
  },
  copy_mark: {
    label: 'Copy mark',
    icon: 'lorc/body-swapping',
    color: '#4338CA',
    bg: '#E0E7FF',
    meaning: 'Matching it permanently turns another card in your Match into an exact copy',
  },
  replay: {
    label: 'Replay',
    icon: 'lorc/cycle',
    color: '#4F46E5',
    bg: '#EEF2FF',
    meaning: 'Scores your Match again for free, keeping spot damage, bonuses, and Crit chances',
  },
  pinata: {
    label: 'Piñata',
    icon: 'delapouite/pinata',
    color: '#DB2777',
    bg: '#FCE7F3',
    meaning: 'A special card on the board. It stays after 1 match and breaks on the 2nd',
  },
  growing: {
    label: 'Growing card',
    icon: 'lorc/sprout',
    color: '#15803D',
    bg: '#DCFCE7',
    meaning: 'A Chest, Egg, Tree, Nest, or Chrysalis card that pays off or powers up each Match you leave it alone',
  },
  hidden_chest: {
    label: 'Treasure Chest',
    icon: 'lorc/locked-chest',
    color: '#A16207',
    bg: '#FEF9C3',
    meaning: 'Match it to win a free pick of 3 items after you beat the floor',
  },
  spike_trap: {
    label: 'Spike trap',
    icon: 'lorc/claw-slashes',
    color: '#B42318',
    bg: '#FEE2E2',
    meaning: 'A spiky card in your deck. Matching it costs 1 heart',
  },
  timed_trap: {
    label: 'Trap',
    icon: 'lorc/time-trap',
    color: '#B91C1C',
    bg: '#FEE2E2',
    meaning: 'A ticking card on the board. Match it before its timer hits zero',
  },
  roll: {
    label: 'Roll',
    icon: 'delapouite/rolling-dices',
    color: '#4A3826',
    bg: '#F5EFE2',
    meaning: 'Puts new cards in the Shop',
  },
  lock: {
    label: 'Lock',
    icon: 'lorc/padlock',
    color: '#8A4B0F',
    bg: '#FEF3C7',
    meaning: 'Keeps a card for the next Shop. Tap Lock beside the card',
  },
  evolve: {
    label: 'Evolve',
    icon: 'delapouite/sparkles',
    color: '#7C3AED',
    bg: '#EDE9FE',
    meaning: 'Permanently upgrades one of your weapons into a stronger form',
  },
  hint: {
    label: 'Hint',
    icon: 'lorc/sheikah-eye',
    color: '#0284C7',
    bg: '#E0F2FE',
    meaning: 'Highlights a valid Match for you during a fight',
  },
  elite_boss: {
    label: 'Elites & Bosses',
    icon: 'lorc/daemon-skull',
    color: '#7C2D12',
    bg: '#FFEDD5',
    meaning: 'Tougher foes on Floors 3 and 5 (Elites) and the final Floor 6 Boss',
  },
  board_wipe: {
    label: 'Wipe the board',
    icon: 'lorc/bright-explosion',
    color: '#C2410C',
    bg: '#FFEDD5',
    meaning: 'Clears every card on the board at once for damage and deals new cards',
  },
  weapon: {
    label: 'Weapon',
    icon: 'lorc/fist',
    color: '#9A3412',
    bg: '#FFEDD5',
    meaning: 'Weapons work by themselves, every time you make a Match',
  },
  touch: {
    label: 'Touching cards',
    icon: 'delapouite/feather-duster',
    color: '#0891B2',
    bg: '#CFFAFE',
    meaning: 'Your 3 cards sit side by side or up and down, connected together',
  },
  line: {
    label: 'In a line',
    icon: 'delapouite/bowling-strike',
    color: '#475569',
    bg: '#E2E8F0',
    meaning: 'A straight row across or column down on the board (and diagonals for Bingo Card)',
  },
  between: {
    label: 'Caught between',
    icon: 'delapouite/lasso',
    color: '#B45309',
    bg: '#FEF3C7',
    meaning: 'Cards sitting inside the box formed by your 3 matched cards',
  },
  fast_set: {
    label: 'Fast Match',
    icon: 'delapouite/drum',
    color: '#EA580C',
    bg: '#FFEDD5',
    meaning: `A Match found in under ${HERO.foxFastMs / 1000} seconds (${HERO.foxFast4tMs / 1000} seconds on 4-trait floors; your first Match always counts)`,
  },
  upgraded_card: {
    label: 'Upgraded card',
    icon: 'delapouite/sparkles',
    color: '#A16207',
    bg: '#FEF9C3',
    meaning: 'Any deck card with a special power like Holo, Gold, Glass, Sticky, or Oil',
  },
  full_hearts: {
    label: 'Full hearts',
    icon: 'lorc/shining-heart',
    color: '#DC2626',
    bg: '#FFE4E6',
    meaning: 'Having all your hearts. Healing while full still triggers bonuses',
  },
};

export const labWeaponBullets = (
  id: string,
  evolved = false,
  branch: 'A' | 'B' = 'A',
  level = 1
): LabBullets | undefined => buildWeaponBullets(id, level, evolved, branch);

export const labHeroBullets = (fighter: CharacterName): LabBullets =>
  LAB_HERO_BULLETS[fighter] ?? LAB_HERO_BULLETS['Cairn Turtle']!;

const LANE_WORDS: Readonly<Record<PricedLane, RegExp>> = {
  laser: /\bLasers?\b/,
  blast: /\b[Bb]lasts?\b/,
  fire: /\bFire\b|\bFires\b(?!\s+(?:a|an|\d+|free|its)\b)|\b[Bb]urn/,
  ricochet: /\bBounces?\b/,
  echo: /\bEcho(?:es)?\b/,
};

const cardMentionsLane = (b: LabBullets, lane: PricedLane): boolean =>
  [b.when ?? '', ...b.good.map(g => g.text)].some(text => LANE_WORDS[lane].test(text));

/**
 * "Every Blast weapon and item": the cards whose positive text names that effect (never bullet icons or the verb
 * "Fires 3 free Lasers"), including evolved weapon branches (`weapon:<id>:A` / `weapon:<id>:B`) and all Relics
 * (including promoted `relic:union-*` Relics).
 */
export const LAB_LANE_CARDS: Readonly<Record<PricedLane, ReadonlySet<string>>> = Object.fromEntries(
  (Object.keys(LANE_WORDS) as PricedLane[]).map(lane => {
    const says = (prefix: string, cards: Readonly<Record<string, LabBullets>>, suffix = '') =>
      Object.entries(cards)
        .filter(([, b]) => cardMentionsLane(b, lane))
        .map(([id]) => `${prefix}:${id}${suffix}`);
    return [
      lane,
      new Set([
        ...says('weapon', LAB_WEAPON_BULLETS),
        ...says('weapon', LAB_WEAPON_EVO_BULLETS, ':A'),
        ...says('weapon', LAB_WEAPON_EVO_B_BULLETS, ':B'),
        ...says('relic', LAB_RELIC_BULLETS),
      ]),
    ];
  })
) as unknown as Record<PricedLane, ReadonlySet<string>>;

/** Whether a weapon (optionally evolved to branch A or B) or relic counts for a damage lane. */
export const isLabLaneCard = (
  lane: PricedLane,
  kind: 'weapon' | 'relic',
  id: string,
  branch?: 'A' | 'B'
): boolean => {
  const says = LAB_LANE_CARDS[lane];
  if (kind === 'relic') return says.has(`relic:${id}`);
  if (branch && says.has(`weapon:${id}:${branch}`)) return true;
  return says.has(`weapon:${id}`);
};

/** The whole card in one breath, for screen readers and every place that shows text only. */
export const labBulletsText = (b: LabBullets): string => {
  const when = b.when ?? (b.set ? LAB_SET_WORDS[b.set] : '');
  return [when, ...b.good.map(g => g.text), b.bad?.text ?? ''].filter(Boolean).join('. ') + '.';
};
