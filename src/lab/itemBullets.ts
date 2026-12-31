/**
 * The words on every Summit Peak card. This file is the ONLY place they are written: the full rule, the price tag,
 * the Shop's "What do these words mean?" terms (`words`), and the text for screen readers are all made from these
 * entries (`catalog.ts`, `LabBullets.tsx`), so a card and its glossary stay together in one place.
 *
 * The test for a card: someone who is 70 and has never played reads it once and knows what it is for.
 *  - ONE idea. A second line only finishes the first ("2 Mines on the board" / "Match one to blast all around it").
 *  - `when` says when, the lines say what. The same moment always has the same words ("Every Crit", "Sets under 5 seconds").
 *  - A red line is a real choice: it takes from another stat, so it hurts some builds and is free for others. Those
 *    come from `prices.ts` and are not written here. Never a small tax on everybody.
 *  - Everyday verbs: match, pop, burn, turn, get. Extra damage is "+N damage", wherever it comes from.
 *  - Every card stores its own `words` list for any game-unique term a non-roguelike player might not know.
 *  - What the card says is all the engine does. Checked by `scripts/validate-summit-peak.ts` and `labItemBullets.test.ts`.
 */
import type { CharacterName } from '@/types';
import { ITEM } from './itemNumbers';
import { LAB_PRICES, type LabPrice, type PricedLane, type PricedSet } from './prices';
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
const FAST = 'Sets under 5 seconds';
const EVERY_3RD = 'Every 3rd Set';

const LANE_NAMES: Readonly<Record<PricedLane, string>> = { laser: 'Laser', blast: 'Blast', fire: 'Fire', ricochet: 'Bounce', echo: 'Echo' };
const PRICED_SETS: Readonly<Record<PricedSet, Line>> = {
  slower: ['hourglass', ' damage on slower Sets'],
  rushed: ['hourglass', ' damage on Sets under 4 seconds'],
  rainbow: ['rainbow', ' damage on Rainbows'],
  made: ['hit', ' damage on Sets you make'],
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

/** The words under each small picture of a Set. */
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
  'Emperor Penguin': does([['laser', 'Fires a free Laser'], ['laser', '1 more Laser every 12 Rainbows']], { set: 'rainbow', bad: ['hit', '−40% damage on other Sets'], words: ['rainbow', 'laser'] }),
  Axolotl: does([['echo', '+70% Echo chance'], ['vitality', 'Every Echo heals 1 heart']], { bad: ['hit', '−1% damage on Sets you make'], words: ['echo'] }),
  Monkey: does([['copy', 'The card across from it pops too'], ['copy', 'Match 2 and your weapons fire twice']], { when: 'Match a left or right card', words: ['weapon'] }),
  Panda: does([['hit', 'Everything deals ×2.6 damage']], { bad: ['board', 'Only 3 weapons'], words: ['weapon'] }),
  'Crafty Platypus': does([['hit', 'Weapons and items deal ×3 damage']], { bad: ['hit', 'Your Sets alone deal 0 damage'], words: ['weapon'] }),
  'March Hare': does([['crit', 'Always Crits and hits ×3'], ['echo', 'Everything fires 5 times']], { when: EVERY_3RD, bad: ['hit', '−10% damage on other Sets'], words: ['crit', 'replay'] }),
  'Sleepy Sloth': does([['hit', 'Wait 4 seconds for ×1.4 damage'], ['hourglass', 'The clock runs 25% slower']], { bad: ['hourglass', '−15% damage if you rush'] }),
  'Plump Pig': does([['hit', '+1% damage per 3 coins you hold'], ['coins', '+10% on your coins every Shop']], { bad: ['roll', 'Rolls cost twice as much'], words: ['roll'] }),
  'Bandit Raccoon': does([['board', 'Hold 9 weapons for +25% damage each'], ['roll', '2 more free Rolls in every Shop']], { words: ['weapon', 'roll'] }),
  'Orange Tabby': does([['hit', '+140% damage'], ['vitality', '+20% per heart paid in Shop up to 3']], { bad: ['vitality', 'Paying costs hearts all climb'], words: ['all_climb'] }),
  'Sly Fox': does([['copy', 'All weapons fire 3 times'], ['hourglass', '+3 seconds']], { when: 'Sets under 7 seconds', bad: ['hourglass', '10% less time'], words: ['weapon'] }),
  Corgi: does([['hit', '+150 damage and ×4'], ['holo', 'It turns Holo and Gold for good']], { when: 'Match the golden ball', words: ['holo', 'gold'] }),
  'Ember Tiger': does([['fire', 'Starts 3 free Fires'], ['paint', 'Burned cards come back orange']], { set: 'orange', bad: ['hit', '−10% damage on other Sets'], words: ['fire'] }),
  'Chill Capybara': does([['bolts', 'Zaps every other bolt card'], ['bolts', 'Turns 1 deck card into a bolt']], { set: 'bolts', bad: ['hit', '−60% damage on other Sets'], words: ['bolts', 'deck'] }),
};

// ─── 36 weapons ──────────────────────────────────────────────────────────────

export const LAB_WEAPON_BULLETS: Readonly<Record<string, LabBullets>> = withPrices('weapon', {
  'link-stone': does([['links', 'Links 2 cards every Set'], ['hit', 'Match one and both pop for +48']], { words: ['links'] }),
  'blast-powder': does([['blast', '65% chance to blast nearby cards'], ['circle', 'Always for 3 circles']], { words: ['blast'] }),
  'flint-spark': does([['fire', '35% chance to burn 2 cards'], ['fire', 'Always for 3 orange cards']], { words: ['fire'] }),
  'paint-roller': does([['paint', 'Paints 2 nearby cards your color'], ['hit', '+6 damage on each']]),
  'falling-tiles': does([['board', 'Cards fall to fill the gaps'], ['hit', '+12 damage for each row they fall']]),
  'neat-freak': does([['board', 'Keeps the board sorted'], ['hit', '+60 damage when your 3 cards touch']], { words: ['touch'] }),
  'field-stone': does([['board', '+3 cards on the board']], { words: ['board'] }),
  magnet: does([['marks', 'Marks 2 cards on the board'], ['hit', '+30 damage when you match one']], { words: ['marks'] }),
  'war-drum': does([['streak', '+17 damage per fast Set in a row']], { when: FAST, words: ['fast_set'] }),
  'keen-dagger': does([['crit', '+30% Crit chance']], { bad: ['coins', '−20% coins'], words: ['crit'] }),
  snowball: does([['hit', 'Grows +5 damage every Set']], { bad: ['mistake', 'A mistake cuts it in half'] }),
  'mirror-splitter': does([['laser', 'Puts 2 Mirrors on the board'], ['laser', 'Match one to fire a Laser']], { words: ['laser'] }),
  'oil-canister': does([['fire', 'Spills Oil on 2 cards'], ['fire', 'Match one to burn its whole row']], { words: ['oil', 'fire'] }),
  'mirror-shard': does([['slot_power', '+7 damage on that spot']], { when: 'Use a spot 2 Sets in a row', words: ['slot_power'] }),
  'prismatic-ray': does([['laser', '30% chance to Laser a whole row'], ['rainbow', 'Always on a Rainbow']], { words: ['laser', 'rainbow'] }),
  'chaos-shard': does([['ricochet', '35% chance to Bounce on 3 cards']], { words: ['ricochet'] }),
  'rally-horn': does([['bolts', 'Start floors with 2 extra bolts'], ['bolts', 'Grows +5 Bolt damage on 3 bolts']], { words: ['bolts'] }),
  pinata: does([['hit', '+195 damage'], ['coins', '+12 coins']], { when: 'Match the Piñata twice', words: ['pinata'] }),
  'greedy-chest': does([['hit', '+68 damage inside'], ['coins', '+6 coins inside']], { when: 'Every Set you leave the Chest', words: ['growing'] }),
  'aegis-ward': does([['shields', '2 Shields every floor'], ['hit', '+12 damage for each Shield you have']], { words: ['shields'] }),
  'trash-compactor': does([['hit', '+34 damage every Set'], ['blast', '+25% Blast chance']], { bad: ['board', '−3 cards on the board'], words: ['blast', 'board'] }),
  'crossbow-sight': does([['crit', 'Marked cards always Crit'], ['marks', 'Matching one Marks another card']], { words: ['marks', 'crit'] }),
  'bowling-ball': does([['hit', 'Match 2 in a line to clear the line'], ['hit', '+60 damage for all 3 in a line']], { words: ['line'] }),
  'card-lasso': does([['hit', '+14 damage for each one']], { when: 'Cards caught between your 3', words: ['between'] }),
  'twin-seed': does([['clones', 'Cards that look the same pop too'], ['hit', '+40 damage for each one']], { words: ['clones'] }),
  'golden-goose': does([['hit', '+68 damage'], ['holo', '1 card turns Holo or Gold']], { when: 'Every Set you leave the Egg', bad: ['mistake', 'Matching the Egg breaks it'], words: ['growing', 'holo', 'gold'] }),
  'clone-mirror': does([['clones', 'Copies your last card 2 times'], ['hit', 'Copies get +10 damage']]),
  'proximity-mine': does([['blast', 'Puts 2 Mines on the board'], ['blast', 'Match one to blast all around it']], { words: ['mine', 'blast'] }),
  'bonsai-sapling': does([['board', 'Leave the tree to grow for 3 Sets'], ['hit', 'Then match it for +11% damage']], { words: ['growing'] }),
  'wild-card': does([['wild', '5% of new cards match anything'], ['hourglass', '+15 damage and +2s when used']], { bad: ['hit', 'They deal half damage'], words: ['wild'] }),
  'echo-stone': does([['echo', '+30% Echo chance'], ['hit', 'Echoes deal +45 more damage']], { words: ['echo'] }),
  'prism-compass': does([['laser', '+10% Laser and Blast all climb']], { set: 'different', words: ['prism', 'laser', 'blast', 'all_climb'] }),
  'overvolt-coil': does([['bolts', '+45 damage'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts' }),
  'sniper-lens': does([['crit', '+15% Crit chance'], ['slot_power', 'Every Crit adds +3 to a spot']], { words: ['crit', 'slot_power'] }),
  understudy: does([['copy', 'Copies the weapon on its left']], { bad: ['mistake', 'Does nothing in first place'], words: ['weapon'] }),
  'world-brush': does([['paint', 'Paints the whole board one color']], { when: '25% chance every Set' }),
});

/** Evolution A: more of what the weapon does. */
export const LAB_WEAPON_EVO_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['links', 'Adds 2 Links every Set'], ['links', 'Links chain for +70 damage each']], { words: ['links'] }),
  'blast-powder': does([['blast', 'Blasts clear a whole column'], ['fire', 'Then start a small Fire']], { words: ['blast', 'fire'] }),
  'flint-spark': does([['fire', 'Fires burn 5 cards'], ['fire', '+15% Fire chance']], { words: ['fire'] }),
  'paint-roller': does([['paint', 'Paints 4 cards and turns 2 Holo'], ['hit', '+30 damage on each']], { words: ['holo'] }),
  'falling-tiles': does([['hit', `+${ITEM.avalancheDrop.damage} damage for each row they fall`], ['coins', `Cards that fell pay +${ITEM.avalancheDrop.coins} coins`]]),
  'neat-freak': does([['hit', '+75 damage'], ['slot_power', '+5 damage on those spots']], { when: 'Your 3 cards touch', words: ['touch', 'slot_power'] }),
  'field-stone': does([['board', '+6 cards on the board'], ['slot_power', '+4 damage on your 3 spots']], { words: ['board', 'slot_power'] }),
  magnet: does([['marks', 'Marks 3 cards on the board'], ['laser', 'Each Mark fires a Laser']], { words: ['marks', 'laser'] }),
  'war-drum': does([['ricochet', '+20% Bounce chance this floor'], ['slot_power', '+2 damage on those spots']], { when: FAST, words: ['fast_set', 'ricochet', 'this_floor', 'slot_power'] }),
  'keen-dagger': does([['crit', '+70% Crit chance']], { bad: ['coins', '−20% coins'], words: ['crit'] }),
  snowball: does([['hit', 'Grows +9 damage every Set'], ['blast', 'Every 3rd Set fires a Blast']], { bad: ['mistake', 'A mistake cuts it in half'], words: ['blast'] }),
  'mirror-splitter': does([['laser', 'Puts 4 Mirrors on the board'], ['laser', 'Match one to fire 2 Lasers']], { words: ['laser'] }),
  'oil-canister': does([['fire', 'Spills Oil on 3 cards'], ['paint', 'Burned cards come back orange']], { words: ['oil', 'fire'] }),
  'mirror-shard': does([['slot_power', '+12 damage on its whole row']], { when: 'Use a spot 2 Sets in a row', words: ['slot_power'] }),
  'prismatic-ray': does([['laser', 'Lasers hit a row and a column']], { words: ['laser'] }),
  'chaos-shard': does([['ricochet', 'Bounces hit 5 cards'], ['holo', 'Then turn 1 card Holo']], { words: ['ricochet', 'holo'] }),
  'rally-horn': does([['bolts', 'Grows +12 Bolt damage every time'], ['laser', 'Fires a free Laser']], { set: 'bolts', words: ['bolts', 'laser'] }),
  pinata: does([['holo', 'Turns all 8 around it Holo'], ['coins', 'Pays ×2.5 damage and coins']], { when: 'Break the Piñata', words: ['pinata', 'holo'] }),
  'greedy-chest': does([['chest', '2 new Chests appear']], { when: 'Match the Chest', words: ['growing'] }),
  'aegis-ward': does([['shields', '3 Shields every floor'], ['shields', '1 more every 3rd Set']], { words: ['shields'] }),
  'trash-compactor': does([['hit', '+80 damage every Set'], ['blast', 'Every 3rd Set clears the board']], { words: ['board_wipe'] }),
  'crossbow-sight': does([['marks', 'Marks 3 cards that always Crit'], ['marks', 'Marked Crits deal ×3.25 and Mark 2']], { words: ['marks', 'crit'] }),
  'bowling-ball': does([['slot_power', '+5 damage on every spot it clears']], { words: ['slot_power'] }),
  'card-lasso': does([['hit', '+32 damage for each one'], ['hit', '+16 more when you match it later']], { when: 'Cards caught between your 3', words: ['between'] }),
  'twin-seed': does([['clones', 'More cards arrive as twins'], ['echo', 'Popping one adds +15% Echo chance']], { words: ['clones', 'echo'] }),
  'golden-goose': does([['hit', '+110 damage'], ['holo', '1 card turns Holo and Gold']], { when: 'Every Set you leave the Egg', words: ['growing', 'holo', 'gold'] }),
  'clone-mirror': does([['clones', 'Copies your last card 3 times'], ['holo', 'Copies get +15 damage and turn Holo']], { words: ['holo'] }),
  'proximity-mine': does([['blast', 'Puts 3 Mines on the board'], ['blast', 'They set each other off']], { words: ['mine', 'blast'] }),
  'bonsai-sapling': does([['board', 'Grows in 2 Sets for +22% damage'], ['board', 'Then a new one appears']], { words: ['growing'] }),
  'wild-card': does([['wild', '10% of new cards have a wild trait'], ['hit', 'They deal full damage']], { words: ['wild', 'trait'] }),
  'echo-stone': does([['echo', '+55% Echo chance'], ['holo', 'Every Echo turns 3 cards Holo']], { words: ['echo', 'holo'] }),
  'prism-compass': does([['laser', '+15% Laser and Blast all climb'], ['echo', '+3% Echo all climb']], { set: 'different', words: ['prism', 'laser', 'blast', 'echo', 'all_climb'] }),
  'overvolt-coil': does([['bolts', '+65 damage'], ['bolts', 'Turns 2 deck cards into bolts']], { set: 'bolts', words: ['deck'] }),
  'sniper-lens': does([['crit', '+45% Crit chance'], ['slot_power', 'Every Crit adds +3 to all 3 spots']], { words: ['crit', 'slot_power'] }),
  understudy: does([['copy', 'Copies the weapons on both sides']], { words: ['weapon'] }),
  'world-brush': does([['paint', 'Paints the whole board 1 color'], ['holo', '+100% damage and 3 cards turn Holo']], { when: '40% chance every Set', words: ['holo'] }),
};

/** Evolution B: the same thing, much bigger. */
export const LAB_WEAPON_EVO_B_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['hit', 'Every Link that pops deals +110']], { words: ['links'] }),
  'blast-powder': does([['blast', 'Blasts hit all 8 cards around']], { words: ['blast'] }),
  'flint-spark': does([['fire', 'Fires deal ×3 damage']], { words: ['fire'] }),
  'paint-roller': does([['hit', '×1.85 damage'], ['holo', 'Painted cards turn Holo']], { when: 'All 3 the same color', words: ['holo'] }),
  'falling-tiles': does([['hit', '+22 damage for each row they fall']]),
  'neat-freak': does([['hit', '+140 damage']], { when: 'Your 3 cards touch', words: ['touch'] }),
  'field-stone': does([['board', 'Cards start Sticky and last 2 Sets'], ['hit', '+5% damage all climb per 3 cleared']], { words: ['sticky', 'all_climb'] }),
  magnet: does([['hit', '+65 damage'], ['echo', '+25% Echo chance']], { when: 'For each Marked card you match', words: ['marks', 'echo'] }),
  'war-drum': does([['streak', '+34 damage per fast Set in a row'], ['crit', '+15% Crit chance this floor']], { when: FAST, words: ['fast_set', 'crit', 'this_floor'] }),
  'keen-dagger': does([['crit', '+40% Crit chance'], ['crit', 'Crits deal ×2.5 damage']], { bad: ['coins', '−20% coins'], words: ['crit'] }),
  snowball: does([['hit', 'Grows +13 damage every Set']], { bad: ['mistake', 'A mistake cuts it in half'] }),
  'mirror-splitter': does([['laser', 'Mirror Lasers deal double damage'], ['holo', 'They turn 1 card Holo']], { words: ['laser', 'holo'] }),
  'oil-canister': does([['fire', 'Oil Fires deal double damage'], ['blast', 'Then fire a free Blast']], { words: ['oil', 'fire', 'blast'] }),
  'mirror-shard': does([['slot_power', '+20 damage on that spot']], { when: 'Use a spot 2 Sets in a row', words: ['slot_power'] }),
  'prismatic-ray': does([['laser', 'Lasers deal double damage']], { words: ['laser'] }),
  'chaos-shard': does([['ricochet', '50% chance to Bounce on 3 cards'], ['hit', 'Bounces deal double damage']], { words: ['ricochet'] }),
  'rally-horn': does([['bolts', 'Double Bolt damage'], ['laser', 'Fires a free Laser']], { set: 'bolts', words: ['bolts', 'laser'] }),
  pinata: does([['blast', 'Match both to clear the board']], { when: 'Hangs 2 Piñatas on the board', words: ['pinata', 'board_wipe'] }),
  'greedy-chest': does([['hit', 'The damage and coins double'], ['chest', 'Match it and a new one appears']], { when: 'Every Set you leave the Chest', words: ['growing'] }),
  'aegis-ward': does([['shields', '3 Shields every floor'], ['blast', 'Every 3rd Set each fires a Blast']], { words: ['shields', 'blast'] }),
  'trash-compactor': does([['hit', '+25% damage'], ['board', 'Only 6 cards on the board']], { words: ['board'] }),
  'crossbow-sight': does([['laser', 'Fires a free Laser']], { when: 'For each Marked card you match', words: ['marks', 'laser'] }),
  'bowling-ball': does([['hit', 'Deals double damage']]),
  'card-lasso': does([['hit', '+44 damage for each one']], { when: 'Cards caught between your 3', words: ['between'] }),
  'twin-seed': does([['hit', '+115 damage for each twin that pops']], { words: ['clones'] }),
  'golden-goose': does([['hit', 'Stores +110 damage inside'], ['hit', 'Match it to burst and lay a new Egg']], { when: 'Every Set you leave the Egg', words: ['growing'] }),
  'clone-mirror': does([['hit', 'Double damage'], ['holo', '2 cards turn Holo']], { set: 'identical', words: ['clones', 'holo'] }),
  'proximity-mine': does([['blast', 'Mines deal +50% damage'], ['slot_power', '+4 damage on every spot they hit']], { words: ['mine', 'slot_power'] }),
  'bonsai-sapling': does([['hit', `+${ITEM.worldTree.damagePct}% damage all climb`], ['coins', `+${ITEM.worldTree.coins} coins`]], { when: 'Match the grown tree', words: ['growing', 'all_climb'] }),
  'wild-card': does([['coins', '+15 coins'], ['hit', 'Double damage on your next Set']], { when: 'Match a Wild card', words: ['wild'] }),
  'echo-stone': does([['echo', 'Echoes deal ×1.15 damage'], ['echo', '+3% Echo this floor every Set']], { words: ['echo', 'this_floor'] }),
  'prism-compass': does([['laser', '+20% Laser and Blast all climb'], ['blast', 'Fires 3 Lasers and 3 Blasts']], { set: 'different', words: ['prism', 'laser', 'blast', 'all_climb'] }),
  'overvolt-coil': does([['bolts', '+110 damage']], { set: 'bolts' }),
  'sniper-lens': does([['crit', '+45% Crit chance'], ['crit', 'Crits deal ×2.2 damage']], { words: ['crit'] }),
  understudy: does([['copy', 'Copies the left weapon twice'], ['crit', '+30% Crit chance']], { words: ['weapon', 'crit'] }),
  'world-brush': does([['paint', 'Paints the whole board 1 color'], ['coins', '+125% damage and 3 cards turn Gold']], { when: '40% chance every Set', words: ['gold'] }),
};

// ─── 102 items ───────────────────────────────────────────────────────────────

export const LAB_RELIC_BULLETS: Readonly<Record<string, LabBullets>> = withPrices('relic', {
  // Tier 1
  'lucky-clover': does([['luck', '+25 Luck']], { bad: ['hit', '−5% damage'], words: ['luck'] }),
  'copper-coil': does([['blast', '+50% Blast damage']], { when: 'For every Blast weapon and item', words: ['blast', 'weapon'] }),
  'prism-shard': does([['laser', '+50% Laser damage']], { when: 'For every Laser weapon and item', words: ['laser', 'weapon'] }),
  'bouncer-pin': does([['ricochet', '+65% Bounce damage']], { when: 'For every Bounce weapon and item', words: ['ricochet', 'weapon'] }),
  'gilded-tethers': does([['coins', '+2 coins for each Link']], { when: 'Every Set', words: ['links'] }),
  'pyro-mint': does([['coins', '+7 coins']], { when: 'Every Fire', words: ['fire'] }),
  'speed-sparks': does([['fire', '+10% Fire chance this floor']], { when: FAST, words: ['fast_set', 'fire', 'this_floor'] }),
  'holo-mint': does([['coins', '+10 coins']], { when: 'Match a Holo card', words: ['holo'] }),
  'shield-mint': does([['shields', '+1 Shield']], { when: 'Every 2nd Set at full hearts', words: ['full_hearts', 'shields'] }),
  'sticky-shrapnel': does([['blast', 'Fires a free Blast']], { when: 'Clear a Sticky card', words: ['sticky', 'blast'] }),
  'sharp-whetstone': does([['crit', '+25% Crit chance']], { bad: ['luck', '−10 Luck'], words: ['crit', 'luck'] }),
  'medic-pouch': does([['vitality', 'Heals 1 heart']], { when: 'Every 5th Set', bad: ['hit', '−10% damage'] }),
  'coupon-clip': does([['coins', '10% off items and Rolls']], { words: ['roll'] }),
  'clarity-lens': does([['eye', '1 trait stops counting for 2 Sets']], { when: EVERY_3RD, words: ['trait'] }),
  'mark-spread': does([['marks', 'Marks 2 more cards on the board']], { when: 'Match a Marked card', words: ['marks'] }),
  'bounty-mint': does([['coins', '+6 coins']], { when: 'For each Marked card you match', words: ['marks'] }),
  'static-mint': does([['bolts', '+6 Bolt damage all climb'], ['coins', '+10 coins']], { set: 'bolts', words: ['bolts', 'all_climb'] }),
  'hot-spot': does([['slot_power', '+14 damage there all climb']], { when: 'Use the middle spot', words: ['slot_power', 'all_climb'] }),
  'twin-mint': does([['coins', `+${ITEM.mirrorMint.coins} coins`], ['holo', `${ITEM.mirrorMint.holo} cards turn Holo`]], { set: 'identical', words: ['clones', 'holo'] }),

  // Tier 2
  'rainbow-focus': does([['hit', '+125% damage']], { set: 'rainbow', bad: ['hit', 'Half damage on other Sets'], words: ['rainbow'] }),
  'volt-purist': does([['hit', '+125% damage']], { set: 'bolts', bad: ['hit', 'Half damage on other Sets'] }),
  'loaded-dice': does([['luck', '+40 Luck']], { bad: ['vitality', '−1 heart'], words: ['luck'] }),
  'heavy-purse': does([['hit', '+1 damage per 4 coins you hold']]),
  'holo-fuse': does([['blast', 'Fires a free Blast']], { when: 'Match a Holo card', words: ['holo', 'blast'] }),
  'cramped-dynamite': does([['fire', '+110% Blast and Fire damage'], ['blast', '+20% Blast chance']], { bad: ['board', '−3 cards on the board'], words: ['blast', 'fire', 'board'] }),
  'laser-mint': does([['coins', '+8 coins']], { when: 'Every Laser', words: ['laser'] }),
  'rainbow-mint': does([['coins', '+15 coins']], { set: 'rainbow', words: ['rainbow'] }),
  'crit-shrapnel': does([['crit', '+15% Crit chance'], ['blast', 'Every 2nd Crit fires a Blast']], { words: ['crit', 'blast'] }),
  'overheal-cannon': does([['blast', 'Fires a free Blast']], { when: 'Heal at full hearts', words: ['full_hearts', 'blast'] }),
  'link-mender': does([['vitality', 'Heals 1 heart']], { when: 'Pop 2 Links in one Set', words: ['links'] }),
  'devils-bargain': does([['hit', '+12 damage'], ['hit', '+12 more for every heart you lost']], { bad: ['vitality', '−1 heart'] }),
  'piggy-bank': does([['coins', '+15% on the coins you saved'], ['coins', 'Up to +30 coins']], { when: 'Every new floor' }),
  'lucky-bunny': does([['roll', '2 more free Rolls in every Shop']], { words: ['roll'] }),
  'bone-dice': does([['hit', '+10% damage all climb']], { when: 'Every Shop Roll', bad: ['vitality', 'Costs 1 heart'], words: ['roll', 'all_climb'] }),
  'cursed-hook': does([['lock', 'It costs 35% less'], ['hit', '+30% damage all climb']], { when: 'Lock an item until the next Shop', words: ['lock', 'all_climb'] }),
  'treasure-map': does([['chest', '+25% Hidden Chest chance'], ['coins', '+20 coins for each one you open']], { words: ['hidden_chest'] }),
  'flawless-crystal': does([['hit', '+2% damage this floor']], { when: 'Every Set without a mistake', bad: ['mistake', 'A mistake takes it all away'], words: ['this_floor'] }),
  'tardigrade-shell': does([['shields', '+1 Shield every floor']], { bad: ['mistake', 'Adds 1 Spike trap to your deck'], words: ['shields', 'spike_trap', 'deck'] }),
  'glass-lance': does([['crit', '+10% Crit chance'], ['laser', 'The first Crit fires a Laser']], { bad: ['vitality', '−1 heart'], words: ['crit', 'laser'] }),
  'heart-siphon': does([['crit', '+15% Crit chance'], ['vitality', 'Every 3rd Crit heals 1 heart']], { words: ['crit'] }),
  'bingo-card': does([['hit', 'Clears that line for +30 damage'], ['hit', 'Each clear adds +10 damage all climb']], { when: 'Use every spot in a line', words: ['line', 'all_climb'] }),
  'piggy-nest': does([['coins', '+5 coins and +3 more each time'], ['coins', 'Match the Nest for triple']], { when: 'Every Set you leave the Nest', words: ['growing'] }),
  'prism-chrysalis': does([['board', 'Adds 6 Chrysalis cards to your deck'], ['hit', 'Leave 3 Sets then match for triple']], { words: ['growing', 'deck'] }),
  'amber-hammer': does([['hit', '+70 damage']], { when: 'Clear a Sticky card', words: ['sticky'] }),
  'double-dip-sap': does([['hit', '+150 damage and +10 coins'], ['board', 'Sticky cards last 1 more Set']], { when: 'Match a Sticky card', words: ['sticky'] }),
  'smelt-hammer': does([['hit', `+${ITEM.smeltHammer.damage} damage and +${ITEM.smeltHammer.coins} coins`]], { when: 'Blast a Steel card', bad: ['mistake', 'Destroys that card from your deck'], words: ['blast', 'steel', 'deck'] }),
  'ascending-ladder': does([['hit', '+70% damage all climb']], { when: 'Differ in 1 then 2 then 3 traits', words: ['trait', 'all_climb'] }),
  'color-waltz': does([['hit', '+100% damage all climb']], { when: 'Orange then blue then purple', words: ['all_climb'] }),
  'shape-carousel': does([['hit', '+35% damage all climb']], { when: 'Circles then triangles then bolts', words: ['all_climb'] }),
  'clean-floor': does([['evolve', '+1 Hint'], ['hit', '+30% damage all climb']], { when: 'A floor with no mistake or Hint', bad: ['vitality', '−1 heart'], words: ['hint', 'all_climb'] }),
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
  'volatile-tethers': does([['echo', `+${ITEM.volatileTethers.echoPct}% Echo chance`]], { when: 'Pop 2 Links in one Set', words: ['links', 'echo'] }),
  'smelters-echo': does([['echo', '+5% Echo chance all climb']], { when: 'Every 10 cards you burn', words: ['fire', 'echo', 'all_climb'] }),
  'echo-mint': does([['coins', '+12 coins']], { when: 'Every Echo', words: ['echo'] }),
  'midas-debt': does([['coins', '+80% coins']], { bad: ['hit', '−20% damage'] }),
  'pinball-bombs': does([['blast', 'Fires a free Blast']], { when: 'Every 3 cards a Bounce hits', words: ['ricochet', 'blast'] }),
  'razor-links': does([['crit', '+15% Crit chance for each Link']], { words: ['crit', 'links'] }),
  'unique-purist': does([['hit', `+${ITEM.uniquePurist.pct}% damage`]], { set: 'different', bad: ['hit', '−15% damage on other Sets'], words: ['prism'] }),
  'crit-echo': does([['crit', '+15% Crit chance'], ['echo', 'Every Crit adds +10% Echo chance']], { words: ['crit', 'echo'] }),
  'phoenix-feather': does([['vitality', 'Come back from death with 1 heart'], ['blast', 'Wipe the whole board']], { when: 'Once a floor', words: ['board_wipe'] }),
  'dread-banner': does([['coins', '+50% coins'], ['chest', 'A Hidden Chest every floor']], { bad: ['foe', 'Foes have +10% health'], words: ['hidden_chest'] }),
  'silver-bullet': does([['hit', '+25% damage to Elites and Bosses']], { words: ['elite_boss'] }),
  'duplicator-mirror': does([['copy', 'Next item you buy is duplicated']]),
  'trait-sculptor': does([['paint', 'New cards often share it too']], { when: 'When all 3 cards share a trait', words: ['trait'] }),
  'prism-veil': does([['coins', '+4 coins every Set']], { bad: ['shading', '+1 extra trait on the next floor'], words: ['trait'] }),
  'miracle-fertilizer': does([['board', 'Chests and trees grow twice as fast']], { words: ['growing'] }),
  'harvest-scythe': does([['board', `Things you grew pay ${ITEM.harvestScythe.times} times`], ['board', 'Then a new one appears']], { bad: ['vitality', '−1 heart'], words: ['growing'] }),
  'kintsugi-gold': does([['hit', '+25% damage all climb']], { when: 'A Glass card breaks', words: ['glass', 'all_climb'] }),
  'slim-deck-blade': does([['hit', `+${ITEM.slimDeck.pctPerCard}% damage`]], { when: 'For every card you removed', words: ['deck'] }),
  'count-cadence': does([['echo', 'The last Set plays 5 times']], { when: 'All 1s then all 2s then all 3s', words: ['replay'] }),
  'chameleon-crown': does([['evolve', '+1 Hint'], ['hit', `+${ITEM.chameleon.damagePct}% damage all climb`]], { when: `${ITEM.chameleon.inARow} Rainbow Sets in a row`, bad: ['hit', '−10% damage on same-color Sets'], words: ['rainbow', 'hint', 'all_climb'] }),
  'living-mountain': does([['slot_power', 'Its damage counts twice']], { when: 'Use your strongest spot', words: ['slot_power'] }),
  'iron-bamboo': does([['copy', 'Your first 2 weapons fire twice']], { words: ['weapon'] }),
  'fourth-beat': does([['crit', 'Always Crits'], ['copy', 'All weapons fire 3 times']], { when: 'Every 4th Set', words: ['crit', 'weapon'] }),
  'nine-lives': does([['vitality', 'Come back with 1 heart'], ['hit', 'Then deal double damage']], { when: 'Once a floor' }),
  'golden-bone': does([['holo', '1 deck card turns Holo and Gold']], { when: 'Every 2nd Set', words: ['deck', 'holo', 'gold'] }),
  'eternal-flame': does([['fire', 'Burns the whole board']], { when: 'Every 4th Fire', words: ['fire', 'board_wipe'] }),
  'black-market': does([['coins', '1 item is free']], { when: 'Every Shop' }),
  'mark-dominion': does([['marks', '+15% damage per Mark on the board']], { words: ['marks'] }),
  'tar-detonator': does([['board', 'Makes 2 cards Sticky'], ['blast', 'Clearing Sticky fires a free Blast']], { when: 'Every 2nd Set', words: ['sticky', 'blast'] }),
  'lightning-rod': does([['bolts', 'Zaps every bolt card on board'], ['bolts', '+3 Bolt damage all climb']], { when: 'Match a Marked card', words: ['marks', 'bolts', 'all_climb'] }),
  'storm-capacitor': does([['bolts', 'Double Bolt damage'], ['laser', 'Fires a free Laser']], { set: 'bolts', words: ['bolts', 'laser'] }),
  'kinetic-coil': does([['ricochet', `+${ITEM.pinballBumper.bouncePct}% Bounce damage all climb`], ['coins', `+${ITEM.pinballBumper.coins} coins`]], { when: 'Every Bounce', words: ['ricochet', 'all_climb'] }),
  'bulwark-bash': does([['shields', '1 Shield every floor'], ['hit', 'Deal double damage with 3+ Shields']], { bad: ['shields', 'Getting hit removes all Shields'], words: ['shields'] }),
  'blood-pact': does([['hit', `+${ITEM.bloodPact.damagePct}% damage per heart under 8`], ['crit', `+${ITEM.bloodPact.critPct}% Crit per heart under 8`]], { words: ['crit'] }),
  'tempo-engine': does([['hourglass', '+2 seconds']], { when: FAST, words: ['fast_set'] }),
  'gilded-deck': does([['hit', `+${ITEM.gildedDeck.pctPerCard}% damage per upgraded deck card`]], { words: ['upgraded_card', 'deck'] }),

  // Tier 4
  'pure-optics-rig': does([['laser', 'A free Laser every Set'], ['laser', '+105% Laser damage']], { when: 'If you have any Laser gear', bad: ['blast', 'No more Blasts or Fires'], words: ['laser', 'blast', 'fire'] }),
  'glass-furnace': does([['hit', 'Everything deals ×1.4 damage']], { bad: ['vitality', '−3 hearts'] }),
  'bolt-surge': does([['blast', `+${ITEM.boltSurge.pct}% Blast and Echo chance`]], { when: 'Every 15 Bolt damage', words: ['bolts', 'blast', 'echo'] }),
  'unique-snowball': does([['blast', `+${ITEM.uniqueCatalyst.blastPct}% Blast damage all climb`]], { set: 'different', bad: ['board', '−2 cards on the board'], words: ['prism', 'blast', 'all_climb', 'board'] }),
  'jackpot-crown': does([['luck', '+25 Luck'], ['laser', `+${ITEM.jackpotCrown.pctPer10Luck}% Laser and Blast per 10 Luck`]], { bad: ['vitality', '−2 hearts'], words: ['luck', 'laser', 'blast'] }),
  'chroma-supernova': does([['laser', `Fires ${ITEM.chromaSupernova.shots} free Lasers`], ['blast', `Fires ${ITEM.chromaSupernova.shots} free Blasts`]], { set: 'rainbow', bad: ['hit', '−20% damage on other Sets'], words: ['rainbow', 'laser', 'blast'] }),
  'omega-anvil': does([['slot_power', 'Spot damage counts ×3.1']], { words: ['slot_power'] }),
  'executioners-crown': does([['crit', '+10% Crit chance'], ['crit', 'Crits deal double damage']], { bad: ['vitality', '−4 hearts'], words: ['crit'] }),
  'immortal-bloom': does([['vitality', '+1 heart'], ['crit', '+20% Crit and Echo at full hearts']], { words: ['crit', 'echo', 'full_hearts'] }),
  'chain-reaction': does([['echo', 'Echoes can Echo 1 more time'], ['echo', `Every Echo adds +${ITEM.chainReaction.echoPct}% Echo chance`]], { bad: ['hit', '−10% damage'], words: ['echo'] }),
  'master-anvil': does([['evolve', 'Evolve 1 weapon for free now']], { words: ['evolve', 'weapon'] }),
  'five-star-genius': does([['evolve', '+1 Hint'], ['hit', `+${ITEM.fiveStar.damagePct}% damage all climb`]], { when: `${ITEM.fiveStar.inARow} all-different Sets in a row`, words: ['prism', 'hint', 'all_climb'] }),
  'northern-lights': does([['laser', '+60% Laser damage'], ['rainbow', 'Rainbows fire 1 more Laser']], { words: ['laser', 'rainbow'] }),
  'high-tide': does([['echo', '+20% Echo damage']], { when: 'For every Echo weapon and item', words: ['echo', 'weapon'] }),
  'top-banana': does([['copy', 'The card across from it pops too'], ['hit', 'It hits for ×2 damage']], { when: 'Pick a side card last' }),
  'money-cannon': does([['hit', `Deals ${ITEM.moneyCannon.damage} damage`]], { when: `Every ${ITEM.moneyCannon.coins} coins you earn in a fight` }),
  thunderhead: does([['bolts', 'Zaps every bolt on the board'], ['ricochet', 'Fires a free Bounce']], { set: 'bolts', words: ['bolts', 'ricochet'] }),
  'chain-bounty': does([['marks', 'Pops all other Marks for +45'], ['echo', 'Fires a free Echo']], { when: 'Match 2 or more Marked cards', words: ['marks', 'echo'] }),
  'confetti-nova': does([['holo', 'Turns 2 cards Holo for good']], { when: 'Clear a Sticky card', words: ['sticky', 'holo'] }),
  'ricochet-prism': does([['ricochet', 'Bounces deal double damage'], ['laser', 'Fires a free Laser']], { when: 'Every Bounce', words: ['ricochet', 'laser'] }),
  'web-conductor': does([['hit', '+75% damage on that Set'], ['ricochet', 'Fires a free Bounce']], { when: 'Pop a Link', words: ['links', 'ricochet'] }),
  'aegis-nova': does([['shields', '1 Shield every floor'], ['echo', '+12% Echo per Shield you hold']], { words: ['shields', 'echo'] }),
});

// ─── Two weapons in one ──────────────────────────────────────────────────────

/** A weapon joined with a copy of itself. */
export const LAB_SELF_UNION_BULLETS: LabBullets = does([['hit', 'Twice as strong'], ['board', 'Takes only 1 weapon slot']], { words: ['weapon'] });

/** What two different weapons do on top of their own effects once they are one. */
export const LAB_UNION_BULLETS: Readonly<Record<string, LabBullets>> = {
  'union-gilded-dragon': does([['hit', '+35 damage and Chest grows +35'], ['holo', '2 cards turn Holo']], { when: 'Every Set', words: ['growing', 'holo'] }),
  'union-nova-cannon': does([['blast', 'Fires a free Blast'], ['blast', 'Up to 3 in one Set']], { when: 'Every Laser', words: ['laser', 'blast'] }),
  'union-accordion-grid': does([['hit', '+40 damage'], ['slot_power', '+4 damage on your 3 spots']], { when: 'Every Set', words: ['slot_power'] }),
  'union-twin-kaleidoscope': does([['hit', '+36 damage'], ['clones', 'Copies your last card 2 more times']], { when: 'Every Set' }),
  'union-arc-pinball': does([['ricochet', 'Fires a double Bounce'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts', words: ['ricochet'] }),
  'union-avalanche-peak': does([['hit', 'The Snowball grows +8 more'], ['blast', 'Fires a free Blast']], { when: 'Every Set', words: ['blast'] }),
  'union-solar-refinery': does([['fire', 'Mirror Lasers start a double Fire'], ['fire', 'Spills Oil on 1 card every Set']], { words: ['laser', 'fire', 'oil'] }),
  'union-streamer-pinata': does([['links', 'Adds 2 more Links every Set'], ['hit', '+28 damage for each Link that pops']], { words: ['links'] }),
  'union-sonic-boom': does([['echo', 'Fast Sets get +20% Echo chance'], ['hourglass', 'Every Echo adds 2 seconds']], { words: ['fast_set', 'echo'] }),
  'union-mural-master': does([['paint', 'Paints the whole row your color'], ['slot_power', '+4 damage on that row']], { when: 'Every Set', words: ['slot_power'] }),
  'union-scorched-alley': does([['fire', 'Starts a free Fire']], { when: 'Every Set', words: ['fire'] }),
  'union-bounty-corral': does([['marks', 'Marks 2 more cards every Set'], ['hit', 'Match one for +25 more damage']], { words: ['marks'] }),
  'union-deadeye-scope': does([['hit', '+30 more damage'], ['slot_power', '+5 damage on your 3 spots']], { when: 'Match a Marked card', words: ['marks', 'slot_power'] }),
  'union-ironwood-grove': does([['slot_power', '+6 damage on your 3 spots'], ['board', 'The tree grows 1 more time']], { when: 'Use a spot 2 Sets in a row', words: ['slot_power', 'growing'] }),
  'union-chain-crater': does([['blast', 'Puts a Mine on the board every Set'], ['blast', 'Any Blast sets off all the Mines']], { words: ['mine', 'blast'] }),
  'union-storm-beam': does([['laser', 'Fires 2 free Lasers'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts', words: ['laser'] }),
  'union-dragon-forge': does([['hit', '+12 damage and +4 coins in the Chest']], { when: 'Every Fire', words: ['fire', 'growing'] }),
  'union-twin-joker': does([['hit', '+28 damage every Set'], ['wild', '+52 instead with a Wild card']], { words: ['wild'] }),
  'union-mirage-chorus': does([['hit', '+32 damage']], { when: 'Every Echo', words: ['echo'] }),
  'union-bulwark-anvil': does([['slot_power', '+5 damage on your 3 spots']], { when: 'For every Shield you have', words: ['shields', 'slot_power'] }),
  'union-woven-grid': does([['hit', '+24 more damage'], ['links', 'Adds 2 more Links']], { when: 'Your 3 cards touch', words: ['touch', 'links'] }),
  'union-zenith-prism': does([['laser', 'Fires 2 free Lasers'], ['laser', '+20% Laser chance all climb']], { set: 'different', words: ['prism', 'laser', 'all_climb'] }),
  'union-frostbite-shiv': does([['hit', 'The Snowball grows +8 more'], ['hit', 'Then it hits again']], { when: 'Every Crit', words: ['crit'] }),
  'union-gilded-canvas': does([['hit', '+30 damage and paints 3 cards'], ['coins', '2 of them turn Gold']], { when: 'Every Set', words: ['gold'] }),
  'union-storm-magnet': does([['bolts', 'Zaps every bolt card on board'], ['bolts', 'Brings back 2 bolt cards']], { when: 'Match a Marked card', words: ['marks', 'bolts'] }),
  'union-confetti-keg': does([['hit', 'Adds +40 damage to the Piñata'], ['board', 'Makes 1 card Sticky']], { when: 'Every Blast', words: ['blast', 'pinata', 'sticky'] }),
  'union-voltaic-tether': does([['links', 'Links 3 cards on the board'], ['bolts', '+6 Bolt damage all climb']], { set: 'bolts', words: ['links', 'bolts', 'all_climb'] }),
  'union-pinball-tether': does([['ricochet', 'Fires a free Bounce'], ['links', 'Links 2 more cards']], { when: 'Pop a Link', words: ['links', 'ricochet'] }),
  'union-crushed-bulwark': does([['hit', '+35 damage per Shield you hold'], ['shields', '+1 Shield every 3rd Set']], { words: ['shields'] }),
  'union-painted-pinata': does([['paint', 'Paints the board one color'], ['holo', 'Turns 3 cards Holo']], { when: 'Break the Piñata', words: ['pinata', 'holo'] }),
};

// ─── Shop work on the deck and the board ─────────────────────────────────────

export const LAB_CRAFT_BULLETS: Readonly<Record<string, LabBullets>> = {
  'craft-remove-5': does([['board', 'Removes 5 plain cards from your deck']], { words: ['deck'] }),
  'craft-repaint-8': does([['paint', 'Paints 8 deck cards the same color']], { words: ['deck'] }),
  'craft-glass-6': does([['hit', 'Makes 6 deck cards Glass'], ['hit', 'Glass cards deal double damage']], { bad: ['mistake', 'Half the time they break'], words: ['deck', 'glass'] }),
  'craft-gold-4': does([['coins', 'Makes 4 deck cards Gold'], ['coins', 'Gold cards pay double coins']], { words: ['deck', 'gold'] }),
  'craft-gold-card': does([['coins', '1 deck card pays +20 coins']], { words: ['deck'] }),
  'craft-sticky-7': does([['board', 'Makes 7 deck cards Sticky'], ['board', 'Sticky cards stay for 2 Sets']], { words: ['deck', 'sticky'] }),
  'craft-steel-2': does([['hit', 'Makes 2 deck cards Steel'], ['hit', '+30% damage while you see one']], { bad: ['mistake', 'You cannot match them'], words: ['deck', 'steel'] }),
  'craft-wild-2': does([['wild', 'Gives 2 deck cards a wild trait'], ['wild', 'A wild trait matches anything']], { words: ['deck', 'wild', 'trait'] }),
  'craft-oil-3': does([['fire', 'Puts Oil on 3 deck cards'], ['fire', 'Match one to burn its whole row']], { words: ['deck', 'oil', 'fire'] }),
  'craft-powder-3': does([['blast', 'Puts Mines on 3 deck cards'], ['blast', 'Match one to blast all around it']], { words: ['deck', 'mine', 'blast'] }),
  'craft-prism-3': does([['laser', 'Puts Prisms on 3 deck cards'], ['laser', 'Match one to fire a Laser']], { words: ['deck', 'laser'] }),
  'craft-mirror-3': does([['copy', 'Puts Copy marks on 3 deck cards'], ['copy', 'It copies itself over another card']], { words: ['deck', 'copy_mark'] }),
  'craft-time-3': does([['hourglass', 'Puts Clocks on 3 deck cards'], ['hourglass', 'Match one for +8 seconds']], { words: ['deck'] }),
  'craft-retrigger': does([['echo', 'Puts Replay on 3 deck cards'], ['echo', 'Match one to play the Set again']], { words: ['deck', 'replay'] }),
  'craft-tile-power': does([['slot_power', 'Pick a spot on the board'], ['slot_power', `+${ITEM.tileAnvil.damage} damage there all climb`]], { words: ['slot_power', 'all_climb'] }),
  'craft-echo-well': does([['echo', 'Pick a spot on the board'], ['echo', 'Sets there play 1 more time']], { words: ['replay'] }),
  'craft-bolt-8': does([['bolts', 'Turns 12 deck cards into bolts']], { words: ['deck'] }),
  'craft-links-2': does([['links', 'Start every floor with 2 more Links']], { words: ['links'] }),
  'craft-mark-6': does([['marks', 'Marks 6 deck cards for good']], { words: ['marks', 'deck'] }),
};

export const LAB_DARE_BULLETS: Readonly<Record<string, LabBullets>> = {
  hourglass_hoard: does([['chest', 'Puts 4 Treasure Chests in your deck']], { bad: ['hourglass', 'Matching one costs 15 seconds'], words: ['hidden_chest', 'deck'] }),
  glass_vow: does([['coins', '+35% coins all climb']], { bad: ['vitality', 'Next floor 2 hearts and no Shields'], words: ['all_climb', 'shields'] }),
  tight_box_vow: does([['hit', '+25% damage all climb']], { bad: ['board', 'Only 6 cards on the next floor'], words: ['all_climb', 'board'] }),
  bombed_chest: does([['chest', 'Opens a Treasure Chest']], { when: 'Match the Chest in 15 seconds', bad: ['vitality', 'Costs 1 heart either way'], words: ['hidden_chest', 'timed_trap'] }),
  guillotine_crown: does([['hit', '+30% damage all climb']], { when: 'Match the Trap in 14 seconds', bad: ['foe', 'Miss it and you lose at once'], words: ['timed_trap', 'all_climb'] }),
  clockwork_snare: does([['echo', 'Puts Replay on 3 deck cards']], { when: 'Match the Trap in 14 seconds', bad: ['foe', 'Miss it and you lose at once'], words: ['timed_trap', 'replay', 'deck'] }),
};

/** What each of the 20 run attributes means, in one plain line (shared by Build, HUD, and Shop glossary). */
export const LAB_WORD_MEANINGS: Readonly<Record<LabAttrId, string>> = {
  slot_power: 'Extra damage from a spot on the board. It stays all climb',
  links: 'Ties 2 cards together. Match one and both pop',
  blast: 'Blows up the cards next to your Set',
  coins: 'Spend them in the Shop',
  fire: 'Burns other cards. Those spots then hit a little harder',
  echo: 'The game makes a free extra Set for you',
  holo: 'Shiny cards that deal +15% damage each',
  board: 'How many cards are on the board at once. Normally 12',
  laser: 'Zaps a whole row of cards',
  ricochet: 'Lightning that jumps from card to card',
  marks: 'Cards with a target on them. Match them for a bonus',
  shields: 'Each one stops you from losing a heart',
  bolts: 'Extra damage for 3-bolt Sets and bolt zaps. It grows all climb',
  rainbow: 'A Set with all 3 colors: orange, blue, and purple',
  prism: 'A Set where every active trait is different on all 3 cards',
  streak: 'How many fast Sets under 5 seconds you made in a row',
  luck: 'Better items in the Shop and more Gold cards',
  crit: 'A lucky hit for double damage',
  vitality: 'Your hearts. A mistake or trap costs one',
  clones: 'A Set of 3 cards that look the exact same',
};

/**
 * Extra game-unique glossary terms beyond the 20 run attributes, stored alongside cards so
 * a 70-year-old who has never played roguelikes can look up any word on the 4 Shop cards above.
 */
export const LAB_EXTRA_WORDS: Readonly<Record<LabGlossaryTermId, LabGlossaryTermMeta>> = {
  sticky: {
    label: 'Sticky',
    icon: 'delapouite/sticky-boot',
    color: '#B45309',
    bg: '#FEF3C7',
    meaning: 'Stays on the board for 2 Sets instead of leaving after 1. The last hit clears it',
  },
  gold: {
    label: 'Gold card',
    icon: 'lorc/gold-scarab',
    color: '#A16207',
    bg: '#FEF9C3',
    meaning: 'Matching a Gold card pays double coins on that Set',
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
    meaning: 'Color, shape, count, or shading. All 3 cards in a Set must match or differ',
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
    icon: 'delapouite/barrel',
    color: '#92400E',
    bg: '#FEF3C7',
    meaning: 'Match or burn an Oil card to set its whole row on Fire',
  },
  mine: {
    label: 'Mine',
    icon: 'lorc/time-bomb',
    color: '#C2410C',
    bg: '#FFEDD5',
    meaning: 'Match or blast a Mine card to blow up all the cards around it',
  },
  copy_mark: {
    label: 'Copy mark',
    icon: 'lorc/mirror-mirror',
    color: '#4338CA',
    bg: '#E0E7FF',
    meaning: 'Matching it permanently turns another card in your Set into an exact copy',
  },
  replay: {
    label: 'Replay',
    icon: 'lorc/cycle',
    color: '#0F766E',
    bg: '#CCFBF1',
    meaning: 'Plays your whole Set again for free, weapons and all',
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
    meaning: 'A Chest, Egg, Tree, Nest, or Chrysalis card that powers up each Set you leave it alone',
  },
  hidden_chest: {
    label: 'Treasure Chest',
    icon: 'skoll/open-treasure-chest',
    color: '#A16207',
    bg: '#FEF9C3',
    meaning: 'Match it to win a free pick of 3 items after you beat the floor',
  },
  spike_trap: {
    label: 'Spike trap',
    icon: 'lorc/spiked-halo',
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
    meaning: 'The dice button below that deals 4 new cards in the Shop',
  },
  lock: {
    label: 'Lock',
    icon: 'lorc/padlock',
    color: '#8A4B0F',
    bg: '#FEF3C7',
    meaning: 'Tap Lock below to save a Shop card for the next floor',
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
    meaning: 'Highlights a valid Set for you during a fight',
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
    meaning: 'The gear on your belt below that fires automatically during fights',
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
    meaning: 'A straight row across or column down on the board',
  },
  between: {
    label: 'Caught between',
    icon: 'delapouite/lasso',
    color: '#B45309',
    bg: '#FEF3C7',
    meaning: 'Cards sitting inside the box formed by your 3 matched cards',
  },
  fast_set: {
    label: 'Fast Set',
    icon: 'delapouite/drum',
    color: '#EA580C',
    bg: '#FFEDD5',
    meaning: 'A Set you find in under 5 seconds. Waiting longer resets your count',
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
  fuse: {
    label: 'Fuse',
    icon: 'lorc/linked-rings',
    color: '#6D28D9',
    bg: '#EDE9FE',
    meaning: 'Combines 2 weapons into 1 stronger weapon to free up a belt slot',
  },
};

export const labWeaponBullets = (
  id: string,
  evolved = false,
  branch: 'A' | 'B' = 'A'
): LabBullets | undefined => {
  if (!evolved) return LAB_WEAPON_BULLETS[id];
  return branch === 'B' ? LAB_WEAPON_EVO_B_BULLETS[id] : LAB_WEAPON_EVO_BULLETS[id];
};

export const labHeroBullets = (fighter: CharacterName): LabBullets =>
  LAB_HERO_BULLETS[fighter] ?? LAB_HERO_BULLETS['Cairn Turtle']!;

const LANE_WORDS: Readonly<Record<PricedLane, RegExp>> = {
  laser: /\bLasers?\b/, blast: /\bBlasts?\b/, fire: /\bFires?\b(?! a\b)|\b[Bb]urn/, ricochet: /\bBounces?\b/, echo: /\bEcho(es)?\b/,
};

/** "Every Blast weapon and item": the ones whose card gives you something and says the word, as anybody can read. */
export const LAB_LANE_CARDS: Readonly<Record<PricedLane, ReadonlySet<string>>> = Object.fromEntries(
  (Object.keys(LANE_WORDS) as PricedLane[]).map(lane => {
    const says = (kind: string, cards: Readonly<Record<string, LabBullets>>) =>
      Object.entries(cards)
        .filter(([, b]) => [b.when ?? '', ...b.good.map(g => g.text)].some(text => LANE_WORDS[lane].test(text)) || b.good.some(g => g.icon === lane))
        .map(([id]) => `${kind}:${id}`);
    return [lane, new Set([...says('weapon', LAB_WEAPON_BULLETS), ...says('relic', LAB_RELIC_BULLETS)])];
  })
) as unknown as Record<PricedLane, ReadonlySet<string>>;

/** The whole card in one breath, for screen readers and every place that shows text only. */
export const labBulletsText = (b: LabBullets): string => {
  const when = b.when ?? (b.set ? LAB_SET_WORDS[b.set] : '');
  return [when, ...b.good.map(g => g.text), b.bad?.text ?? ''].filter(Boolean).join('. ') + '.';
};
