/**
 * The words on every Summit Peak card. This file is the ONLY place they are written: the full rule, the price tag and
 * the text for screen readers are all made from these lines (`catalog.ts`), so a card can never say two things.
 *
 * The test for a card: someone who is 70 and has never played reads it once and knows what it is for.
 *  - ONE idea. A second line only finishes the first ("2 Mines on the board" / "Match one to blast all around it").
 *  - `when` says when, the lines say what. The same moment always has the same words ("Every Crit", "Sets under 5 seconds").
 *  - A red line only where the price is the point of the card. Never a small tax on some other effect.
 *  - Everyday verbs: match, pop, burn, turn, get. Extra damage is "+N damage", wherever it comes from.
 *  - What the card says is all the engine does. Checked by `scripts/validate-summit-peak.ts` and `labItemBullets.test.ts`.
 */
import type { CharacterName } from '@/types';
import type { LabAttrId, LabBullet, LabBulletIcon, LabBullets, LabSetPattern } from './types';

type Line = readonly [LabBulletIcon, string];
interface Extra { when?: string; set?: LabSetPattern; bad?: Line }

const line = ([icon, text]: Line): LabBullet => ({ icon, text });
const does = (good: readonly [Line] | readonly [Line, Line], extra: Extra = {}): LabBullets => ({
  good: good.map(line),
  ...(extra.when ? { when: extra.when } : null),
  ...(extra.set ? { set: extra.set } : null),
  ...(extra.bad ? { bad: line(extra.bad) } : null),
});

/** Moments that many cards wait for. One moment, one wording. */
const FAST = 'Sets under 5 seconds';
const EVERY_3RD = 'Every 3rd Set';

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
  'Cairn Turtle': does([['slot_power', '+6 damage on the middle spot'], ['slot_power', '+12 more every time you use it']], { bad: ['hit', '−10% damage without it'] }),
  'Emperor Penguin': does([['laser', 'Fires a free Laser'], ['laser', '1 more Laser every 4 Rainbows']], { set: 'rainbow', bad: ['hit', '−25% damage on other Sets'] }),
  Axolotl: does([['echo', '+96% Echo chance'], ['vitality', 'Every Echo heals 1 heart']], { bad: ['hit', '−1% damage on Sets you make'] }),
  Monkey: does([['copy', 'The card across from it pops too'], ['copy', 'Match 2 and your weapons fire twice']], { when: 'Match a left or right card' }),
  Panda: does([['hit', 'Everything deals ×1.92 damage']], { bad: ['board', 'Only 3 weapons'] }),
  'Crafty Platypus': does([['hit', 'Weapons and items deal ×3 damage']], { bad: ['hit', 'Your Sets alone deal 0 damage'] }),
  'March Hare': does([['crit', 'Always Crits'], ['echo', 'Everything fires 3 times']], { when: EVERY_3RD, bad: ['hit', '−25% damage on other Sets'] }),
  'Sleepy Sloth': does([['hit', 'Wait 4 seconds for ×1.4 damage'], ['hourglass', 'The clock runs 25% slower']], { bad: ['hourglass', '−35% damage if you rush'] }),
  'Plump Pig': does([['hit', '+1% damage per 4 coins you hold'], ['coins', '+8% on your coins every Shop']], { bad: ['coins', 'Spending makes you weaker'] }),
  'Bandit Raccoon': does([['board', 'Hold 9 weapons for +18% damage each'], ['roll', '2 free Rolls in every Shop']]),
  'Orange Tabby': does([['hit', '+120% damage'], ['vitality', '+20% per heart paid in Shop up to 3']], { bad: ['vitality', 'Paying costs hearts all climb'] }),
  'Sly Fox': does([['copy', 'All weapons fire twice'], ['hourglass', '+1 second']], { when: FAST, bad: ['hourglass', '12% less time'] }),
  Corgi: does([['hit', '+168 damage and ×2'], ['holo', 'It turns Holo and Gold for good']], { when: 'Match the golden ball' }),
  'Ember Tiger': does([['fire', 'Starts a free Fire'], ['paint', 'Burned cards come back orange']], { set: 'orange', bad: ['hit', '−55% damage on other Sets'] }),
  'Chill Capybara': does([['bolts', 'Zaps every other bolt card'], ['bolts', 'Turns 1 deck card into a bolt']], { set: 'bolts', bad: ['hit', '−30% damage on other Sets'] }),
};

// ─── 36 weapons ──────────────────────────────────────────────────────────────

export const LAB_WEAPON_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['links', 'Links 2 cards every Set'], ['hit', 'Match one and both pop for +48']]),
  'blast-powder': does([['blast', '65% chance to blast nearby cards'], ['circle', 'Always for 3 circles']]),
  'flint-spark': does([['fire', '35% chance to burn 2 cards'], ['fire', 'Always for 3 orange cards']]),
  'paint-roller': does([['paint', 'Paints 2 nearby cards your color'], ['hit', '+6 damage on each']]),
  'falling-tiles': does([['board', 'Cards fall to fill the gaps'], ['hit', '+12 damage for each row they fall']]),
  'neat-freak': does([['board', 'Keeps the board sorted'], ['hit', '+60 damage when your 3 cards touch']]),
  'field-stone': does([['board', '+3 cards on the board']]),
  magnet: does([['marks', 'Marks 2 cards on the board'], ['hit', '+38 damage when you match one']]),
  'war-drum': does([['streak', '+17 damage per fast Set in a row']], { when: FAST }),
  'keen-dagger': does([['crit', '+40% Crit chance'], ['hit', '+35% damage']], { bad: ['coins', '−20% coins'] }),
  snowball: does([['hit', 'Grows +8 damage every Set']], { bad: ['mistake', 'A mistake cuts it in half'] }),
  'mirror-splitter': does([['laser', 'Puts 2 Mirrors on the board'], ['laser', 'Match one to fire a Laser']]),
  'oil-canister': does([['fire', 'Spills Oil on 2 cards'], ['fire', 'Match one to burn its whole row']]),
  'mirror-shard': does([['slot_power', '+7 damage on that spot']], { when: 'Use a spot 2 Sets in a row' }),
  'prismatic-ray': does([['laser', '30% chance to Laser a whole row'], ['rainbow', 'Always on a Rainbow']]),
  'chaos-shard': does([['ricochet', '35% chance to Bounce on 3 cards']]),
  'rally-horn': does([['bolts', 'Start floors with 2 extra bolts'], ['bolts', 'Grows +5 Bolt damage on 3 bolts']]),
  pinata: does([['hit', '+195 damage'], ['coins', '+12 coins']], { when: 'Match the Piñata twice' }),
  'greedy-chest': does([['hit', '+68 damage inside'], ['coins', '+6 coins inside']], { when: 'Every Set you leave the Chest' }),
  'aegis-ward': does([['shields', '2 Shields every floor'], ['hit', '+40 damage for each Shield you have']]),
  'trash-compactor': does([['hit', '+42 damage every Set'], ['blast', '+35% Blast chance']], { bad: ['board', '−3 cards on the board'] }),
  'crossbow-sight': does([['crit', 'Marked cards always Crit'], ['marks', 'Matching one Marks another card']]),
  'bowling-ball': does([['hit', 'Match 2 in a line to clear the line'], ['hit', '+60 damage for all 3 in a line']]),
  'card-lasso': does([['hit', '+14 damage for each one']], { when: 'Cards caught between your 3' }),
  'twin-seed': does([['clones', 'Cards that look the same pop too'], ['hit', '+40 damage for each one']]),
  'golden-goose': does([['hit', '+68 damage'], ['holo', '1 card turns Holo or Gold']], { when: 'Every Set you leave the Egg', bad: ['mistake', 'Matching the Egg breaks it'] }),
  'clone-mirror': does([['clones', 'Copies your last card 2 times'], ['hit', 'Copies get +10 damage']]),
  'proximity-mine': does([['blast', 'Puts 2 Mines on the board'], ['blast', 'Match one to blast all around it']]),
  'bonsai-sapling': does([['board', 'Leave the tree to grow for 3 Sets'], ['hit', 'Then match it for +11% damage']]),
  'wild-card': does([['wild', '5% of new cards match anything'], ['hourglass', '+15 damage and +4s when used']], { bad: ['hit', 'They deal half damage'] }),
  'echo-stone': does([['echo', '+30% Echo chance'], ['hit', 'Echoes deal +92 more damage']]),
  'prism-compass': does([['laser', '+10% Laser and Blast all climb']], { set: 'different' }),
  'overvolt-coil': does([['bolts', '+45 damage'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts' }),
  'sniper-lens': does([['crit', '+30% Crit chance'], ['slot_power', 'Every Crit adds +3 to a spot']]),
  understudy: does([['copy', 'Copies the weapon on its left']], { bad: ['mistake', 'Does nothing in first place'] }),
  'world-brush': does([['paint', 'Paints the whole board one color']], { when: '25% chance every Set' }),
};

/** Evolution A: more of what the weapon does. */
export const LAB_WEAPON_EVO_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['links', 'Adds 2 Links every Set'], ['links', 'Links chain for +70 damage each']]),
  'blast-powder': does([['blast', 'Blasts clear a whole column'], ['fire', 'Then start a small Fire']]),
  'flint-spark': does([['fire', 'Fires burn 5 cards'], ['fire', '+15% Fire chance']]),
  'paint-roller': does([['paint', 'Paints 4 cards and turns 2 Holo'], ['hit', '+30 damage on each']]),
  'falling-tiles': does([['hit', '+12 damage for each row they fall'], ['coins', 'Cards that fell pay +2 coins']]),
  'neat-freak': does([['hit', '+75 damage'], ['slot_power', '+5 damage on those spots']], { when: 'Your 3 cards touch' }),
  'field-stone': does([['board', '+6 cards on the board'], ['slot_power', '+4 damage on your 3 spots']]),
  magnet: does([['marks', 'Marks 3 cards on the board'], ['laser', 'Each Mark fires a Laser']]),
  'war-drum': does([['ricochet', '+20% Bounce chance this floor'], ['slot_power', '+2 damage on those spots']], { when: FAST }),
  'keen-dagger': does([['crit', '+65% Crit chance']], { bad: ['coins', '−20% coins'] }),
  snowball: does([['hit', 'Grows +11 damage every Set'], ['blast', 'Every 3rd Set fires a Blast']], { bad: ['mistake', 'A mistake cuts it in half'] }),
  'mirror-splitter': does([['laser', 'Puts 4 Mirrors on the board'], ['laser', 'Match one to fire 2 Lasers']]),
  'oil-canister': does([['fire', 'Spills Oil on 3 cards'], ['paint', 'Burned cards come back orange']]),
  'mirror-shard': does([['slot_power', '+12 damage on its whole row']], { when: 'Use a spot 2 Sets in a row' }),
  'prismatic-ray': does([['laser', 'Lasers hit a row and a column']]),
  'chaos-shard': does([['ricochet', 'Bounces hit 5 cards'], ['holo', 'Then turn 1 card Holo']]),
  'rally-horn': does([['bolts', 'Grows +8 Bolt damage every time'], ['laser', 'Fires a free Laser']], { set: 'bolts' }),
  pinata: does([['holo', 'Turns all 8 around it Holo'], ['coins', 'Pays ×2.5 damage and coins']], { when: 'Break the Piñata' }),
  'greedy-chest': does([['chest', '2 new Chests appear']], { when: 'Match the Chest' }),
  'aegis-ward': does([['shields', '3 Shields every floor'], ['shields', '1 more every 3rd Set']]),
  'trash-compactor': does([['hit', '+65 damage every Set'], ['blast', 'Every 3rd Set clears the board']]),
  'crossbow-sight': does([['marks', 'Marks 3 cards that always Crit'], ['marks', 'Marked Crits deal ×3.25 and Mark 2']]),
  'bowling-ball': does([['slot_power', '+5 damage on every spot it clears']]),
  'card-lasso': does([['hit', '+32 damage for each one'], ['hit', '+16 more when you match it later']], { when: 'Cards caught between your 3' }),
  'twin-seed': does([['clones', 'More cards arrive as twins'], ['echo', 'Popping one adds +15% Echo chance']]),
  'golden-goose': does([['hit', '+85 damage'], ['holo', '1 card turns Holo and Gold']], { when: 'Every Set you leave the Egg' }),
  'clone-mirror': does([['clones', 'Copies your last card 3 times'], ['holo', 'Copies get +15 damage and turn Holo']]),
  'proximity-mine': does([['blast', 'Puts 4 Mines on the board'], ['blast', 'They set each other off']]),
  'bonsai-sapling': does([['board', 'Grows in 2 Sets for +22% damage'], ['board', 'Then a new one appears']]),
  'wild-card': does([['wild', '10% of new cards have a wild trait'], ['hit', 'They deal full damage']]),
  'echo-stone': does([['echo', '+55% Echo chance'], ['holo', 'Every Echo turns 3 cards Holo']]),
  'prism-compass': does([['laser', '+10% Laser and Blast all climb'], ['echo', '+3% Echo all climb']], { set: 'different' }),
  'overvolt-coil': does([['bolts', '+56 damage'], ['bolts', 'Turns 2 deck cards into bolts']], { set: 'bolts' }),
  'sniper-lens': does([['crit', '+45% Crit chance'], ['slot_power', 'Every Crit adds +3 to all 3 spots']]),
  understudy: does([['copy', 'Copies the weapons on both sides']]),
  'world-brush': does([['paint', 'Paints the whole board 1 color'], ['holo', '+55% damage and 3 cards turn Holo']], { when: '40% chance every Set' }),
};

/** Evolution B: the same thing, much bigger. */
export const LAB_WEAPON_EVO_B_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['hit', 'Every Link that pops deals +110']]),
  'blast-powder': does([['blast', 'Blasts hit all 8 cards around']]),
  'flint-spark': does([['fire', 'Fires deal ×3 damage']]),
  'paint-roller': does([['hit', '×1.85 damage'], ['holo', 'Painted cards turn Holo']], { when: 'All 3 the same color' }),
  'falling-tiles': does([['hit', '+20 damage for each row they fall']]),
  'neat-freak': does([['hit', '+140 damage']], { when: 'Your 3 cards touch' }),
  'field-stone': does([['board', 'Cards start Sticky and last 2 Sets'], ['hit', '+20% damage for every 3 you clear']]),
  magnet: does([['hit', '+65 damage'], ['echo', '+25% Echo chance']], { when: 'For each Marked card you match' }),
  'war-drum': does([['streak', '+34 damage per fast Set in a row'], ['crit', '+15% Crit chance this floor']], { when: FAST }),
  'keen-dagger': does([['crit', '+40% Crit chance'], ['crit', 'Crits deal ×2.2 damage']], { bad: ['coins', '−20% coins'] }),
  snowball: does([['hit', 'Grows +15 damage every Set']], { bad: ['mistake', 'A mistake cuts it in half'] }),
  'mirror-splitter': does([['laser', 'Mirror Lasers deal double damage'], ['holo', 'They turn 1 card Holo']]),
  'oil-canister': does([['fire', 'Oil Fires deal double damage'], ['blast', 'Then fire a free Blast']]),
  'mirror-shard': does([['slot_power', '+20 damage on that spot']], { when: 'Use a spot 2 Sets in a row' }),
  'prismatic-ray': does([['laser', 'Lasers deal double damage']]),
  'chaos-shard': does([['ricochet', '50% chance to Bounce on 3 cards'], ['hit', 'Bounces deal double damage']]),
  'rally-horn': does([['bolts', '+65% Bolt damage'], ['laser', 'Fires a free Laser']], { set: 'bolts' }),
  pinata: does([['blast', 'Match both to clear the board']], { when: 'Hangs 2 Piñatas on the board' }),
  'greedy-chest': does([['hit', 'The damage and coins double'], ['chest', 'Match it and a new one appears']], { when: 'Every Set you leave the Chest' }),
  'aegis-ward': does([['shields', '3 Shields every floor'], ['blast', 'Every 3rd Set each fires a Blast']]),
  'trash-compactor': does([['hit', 'Double damage'], ['board', 'Only 6 cards on the board']]),
  'crossbow-sight': does([['laser', 'Fires a free Laser']], { when: 'For each Marked card you match' }),
  'bowling-ball': does([['hit', 'Deals double damage']]),
  'card-lasso': does([['hit', '+44 damage for each one']], { when: 'Cards caught between your 3' }),
  'twin-seed': does([['hit', '+115 damage for each twin that pops']]),
  'golden-goose': does([['hit', 'Stores +110 damage inside'], ['hit', 'Match it to burst and lay a new Egg']], { when: 'Every Set you leave the Egg' }),
  'clone-mirror': does([['hit', 'Double damage'], ['holo', '2 cards turn Holo']], { set: 'identical' }),
  'proximity-mine': does([['blast', 'Mines deal double damage'], ['slot_power', '+4 damage on every spot they hit']]),
  'bonsai-sapling': does([['hit', '+30% damage all climb'], ['coins', '+25 coins']], { when: 'Match the grown tree' }),
  'wild-card': does([['coins', '+15 coins'], ['hit', 'Double damage on your next Set']], { when: 'Match a Wild card' }),
  'echo-stone': does([['echo', 'Echoes deal ×1.45 damage'], ['echo', '+5% Echo this floor every Set']]),
  'prism-compass': does([['laser', '+20% Laser and Blast all climb'], ['blast', 'Fires 3 Lasers and 3 Blasts']], { set: 'different' }),
  'overvolt-coil': does([['bolts', '+84 damage']], { set: 'bolts' }),
  'sniper-lens': does([['crit', '+45% Crit chance'], ['crit', 'Crits deal ×2.2 damage']]),
  understudy: does([['copy', 'Copies the left weapon twice'], ['crit', '+30% Crit chance']]),
  'world-brush': does([['paint', 'Paints the whole board 1 color'], ['coins', '+75% damage and 3 cards turn Gold']], { when: '40% chance every Set' }),
};

// ─── 102 items ───────────────────────────────────────────────────────────────

export const LAB_RELIC_BULLETS: Readonly<Record<string, LabBullets>> = {
  // Tier 1
  'lucky-clover': does([['luck', '+15 Luck']], { bad: ['hit', '−5% damage'] }),
  'copper-coil': does([['blast', '+45% Blast chance'], ['blast', '+30% Blast damage']]),
  'prism-shard': does([['laser', '+45% Laser chance']]),
  'bouncer-pin': does([['ricochet', '+35% Bounce chance']]),
  'gilded-tethers': does([['coins', '+2 coins for each Link']], { when: 'Every Set' }),
  'pyro-mint': does([['coins', '+7 coins']], { when: 'Every Fire' }),
  'speed-sparks': does([['fire', '+10% Fire chance this floor']], { when: FAST }),
  'holo-mint': does([['coins', '+10 coins']], { when: 'Match a Holo card' }),
  'shield-mint': does([['shields', '+1 Shield']], { when: 'Every 2nd Set at full hearts' }),
  'sticky-shrapnel': does([['blast', 'Fires a free Blast']], { when: 'Clear a Sticky card' }),
  'sharp-whetstone': does([['crit', '+25% Crit chance']], { bad: ['luck', '−10 Luck'] }),
  'medic-pouch': does([['vitality', 'Heals 1 heart']], { when: 'Every 5th Set', bad: ['hit', '−15% damage'] }),
  'coupon-clip': does([['coins', '10% off items and Rolls']]),
  'clarity-lens': does([['eye', '1 trait stops counting for 2 Sets']], { when: EVERY_3RD }),
  'mark-spread': does([['marks', 'Marks 2 more cards on the board']], { when: 'Match a Marked card' }),
  'bounty-mint': does([['coins', '+6 coins']], { when: 'For each Marked card you match' }),
  'static-mint': does([['bolts', '+3 Bolt damage all climb'], ['coins', '+10 coins']], { set: 'bolts' }),
  'hot-spot': does([['slot_power', '+6 damage there all climb']], { when: 'Use the middle spot' }),
  'twin-mint': does([['coins', '+15 coins'], ['holo', '1 card turns Holo']], { set: 'identical' }),

  // Tier 2
  'rainbow-focus': does([['hit', '+75% damage']], { set: 'rainbow', bad: ['hit', 'Half damage on other Sets'] }),
  'volt-purist': does([['hit', '+75% damage']], { set: 'bolts', bad: ['hit', 'Half damage on other Sets'] }),
  'loaded-dice': does([['luck', '+40 Luck']], { bad: ['vitality', '−1 heart'] }),
  'heavy-purse': does([['hit', '+1 damage per 4 coins you hold']]),
  'holo-fuse': does([['blast', 'Fires a free Blast']], { when: 'Match a Holo card' }),
  'cramped-dynamite': does([['blast', '+45% Blast chance'], ['fire', '+25% Fire chance']], { bad: ['board', '−3 cards on the board'] }),
  'laser-mint': does([['coins', '+8 coins']], { when: 'Every Laser' }),
  'rainbow-mint': does([['coins', '+15 coins']], { set: 'rainbow' }),
  'crit-shrapnel': does([['crit', '+15% Crit chance'], ['blast', 'Every 2nd Crit fires a Blast']]),
  'overheal-cannon': does([['blast', 'Fires a free Blast']], { when: 'Heal at full hearts' }),
  'link-mender': does([['vitality', 'Heals 1 heart']], { when: 'Pop 2 Links in one Set' }),
  'devils-bargain': does([['hit', '+12 damage'], ['hit', '+12 more for every heart you lost']], { bad: ['vitality', '−1 heart'] }),
  'piggy-bank': does([['coins', '+15% on the coins you saved'], ['coins', 'Up to +30 coins']], { when: 'Every new floor' }),
  'lucky-bunny': does([['roll', '2 free Rolls in every Shop']]),
  'bone-dice': does([['hit', '+10% damage all climb']], { when: 'Every Shop Roll', bad: ['vitality', 'Costs 1 heart'] }),
  'cursed-hook': does([['lock', 'It costs 35% less'], ['hit', '+10% damage all climb']], { when: 'Lock an item until the next Shop' }),
  'treasure-map': does([['chest', '+25% Hidden Chest chance'], ['coins', '+20 coins for each one you open']]),
  'flawless-crystal': does([['hit', '+3% damage this floor']], { when: 'Every Set without a mistake', bad: ['mistake', 'A mistake takes it all away'] }),
  'tardigrade-shell': does([['shields', '+1 Shield every floor']], { bad: ['mistake', 'Adds 1 Spike trap to your deck'] }),
  'glass-lance': does([['crit', '+10% Crit chance'], ['laser', 'The first Crit fires a Laser']], { bad: ['vitality', '−1 heart'] }),
  'heart-siphon': does([['crit', '+15% Crit chance'], ['vitality', 'Every 3rd Crit heals 1 heart']]),
  'bingo-card': does([['hit', 'Clears that line for +30 damage'], ['hit', 'Each clear adds +15 damage all climb']], { when: 'Use every spot in a line' }),
  'piggy-nest': does([['coins', '+5 coins and +3 more each time'], ['coins', 'Match the Nest for triple']], { when: 'Every Set you leave the Nest' }),
  'prism-chrysalis': does([['board', 'Adds 6 Chrysalis cards to your deck'], ['hit', 'Leave 3 Sets then match for triple']], { bad: ['fire', '−30% Fire damage'] }),
  'amber-hammer': does([['hit', '+70 damage']], { when: 'Clear a Sticky card' }),
  'double-dip-sap': does([['hit', '+45 damage and +10 coins'], ['board', 'Sticky cards last 1 more Set']], { when: 'Match a Sticky card' }),
  'smelt-hammer': does([['hit', '+80 damage and +50 coins']], { when: 'Blast a Steel card', bad: ['mistake', 'Destroys that card from your deck'] }),
  'ascending-ladder': does([['hit', '+40% damage all climb']], { when: 'Differ in 1 then 2 then 3 traits' }),
  'color-waltz': does([['hit', '+20% damage all climb']], { when: 'Orange then blue then purple' }),
  'shape-carousel': does([['hit', '+35% damage all climb']], { when: 'Circles then triangles then bolts' }),
  'clean-floor': does([['evolve', '+1 Hint'], ['hit', '+20% damage all climb']], { when: 'A floor with no mistake or Hint' }),
  'super-ball': does([['ricochet', 'Hits 2 more cards']], { when: 'Every Bounce', bad: ['blast', '−25% Blast damage'] }),
  'power-nap': does([['crit', 'Always Crits'], ['hourglass', '+1 second']], { when: 'Wait 4 seconds' }),
  'lightning-tail': does([['echo', 'Always Echoes'], ['hourglass', '+1 second']], { when: FAST }),
  'marked-column': does([['blast', 'Blasts its whole column']], { when: 'Match a Marked card' }),
  'target-surge': does([['hit', '+10% damage all climb']], { when: 'Match 2 or more Marked cards' }),
  'candy-cannon': does([['hit', '+5% damage all climb']], { when: 'Clear a Sticky card' }),
  'arc-conductor': does([['ricochet', '+25 damage and a free Bounce'], ['bolts', 'Brings back 2 bolt cards']], { set: 'bolts' }),
  'pressure-cooker': does([['hit', '+6% damage per card under 12']]),
  'mirror-echo': does([['hit', '+85% damage'], ['echo', 'Fires a free Echo']], { set: 'identical' }),

  // Tier 3
  'powder-purse': does([['blast', '+5% Blast chance all climb']], { when: 'Every 110 coins you earn', bad: ['laser', '−30% Laser damage'] }),
  'coin-beam': does([['laser', '+5% Laser chance all climb']], { when: 'Every 80 coins you earn', bad: ['blast', '−30% Blast damage'] }),
  'gilded-ember': does([['fire', '+5% Fire chance all climb']], { when: 'Every 120 coins you earn', bad: ['ricochet', '−30% Bounce damage'] }),
  'golden-catalyst': does([['echo', '+5% Echo chance all climb']], { when: 'Every 200 coins you earn' }),
  'optic-focus': does([['laser', '+35% Laser damage']], { when: 'For every Laser weapon you have' }),
  'inferno-core': does([['blast', 'Fires a free Blast']], { when: 'Every Fire' }),
  'shrapnel-loom': does([['links', 'Links 2 cards']], { when: 'Every 4 cards you Blast' }),
  'volatile-tethers': does([['echo', '+35% Echo chance']], { when: 'Pop 2 Links in one Set' }),
  'smelters-echo': does([['echo', '+10% Echo chance all climb']], { when: 'Every 10 cards you burn' }),
  'echo-mint': does([['coins', '+12 coins']], { when: 'Every Echo' }),
  'midas-debt': does([['coins', '+30% coins']], { bad: ['hit', '−20% damage'] }),
  'pinball-bombs': does([['blast', 'Fires a free Blast']], { when: 'Every 4 cards a Bounce hits' }),
  'razor-links': does([['crit', '+15% Crit chance for each Link']], { bad: ['laser', '−30% Laser damage'] }),
  'unique-purist': does([['hit', '+60% damage']], { set: 'different', bad: ['hit', '−25% damage on other Sets'] }),
  'crit-echo': does([['crit', '+15% Crit chance'], ['echo', 'Every Crit adds +10% Echo chance']]),
  'phoenix-feather': does([['vitality', 'Come back from death with 1 heart'], ['blast', 'Wipe the whole board']], { when: 'Once a floor' }),
  'dread-banner': does([['coins', '+50% coins'], ['chest', 'A Hidden Chest every floor']], { bad: ['foe', 'Foes have +20% health'] }),
  'silver-bullet': does([['hit', '+30% damage to Elites and Bosses']]),
  'duplicator-mirror': does([['copy', 'Next item you buy is duplicated']]),
  'trait-sculptor': does([['paint', 'New cards often share it too']], { when: 'When all 3 cards share a trait' }),
  'prism-veil': does([['coins', '+6 coins every Set']], { bad: ['shading', '+1 extra trait on the next floor'] }),
  'miracle-fertilizer': does([['board', 'Chests and trees grow twice as fast']], { bad: ['coins', '−15% coins'] }),
  'harvest-scythe': does([['board', 'Things you grew pay +50%'], ['board', 'Then a new one appears']], { bad: ['vitality', '−1 heart'] }),
  'kintsugi-gold': does([['hit', '+25% damage all climb']], { when: 'A Glass card breaks' }),
  'slim-deck-blade': does([['hit', '+4% damage']], { when: 'For every card you removed' }),
  'count-cadence': does([['echo', 'The last Set plays 3 times']], { when: 'All 1s then all 2s then all 3s' }),
  'chameleon-crown': does([['evolve', '+1 Hint'], ['hit', '+25% damage all climb']], { when: '4 Rainbow Sets in a row', bad: ['hit', '−20% damage on same-color Sets'] }),
  'living-mountain': does([['slot_power', 'Its damage counts twice']], { when: 'Use your strongest spot' }),
  'iron-bamboo': does([['copy', 'Your first 3 weapons fire twice']]),
  'fourth-beat': does([['crit', 'Always Crits'], ['copy', 'All weapons fire twice']], { when: 'Every 4th Set' }),
  'nine-lives': does([['vitality', 'Come back with 1 heart'], ['hit', 'Then deal double damage']], { when: 'Once a floor' }),
  'golden-bone': does([['holo', '1 deck card turns Holo and Gold']], { when: 'Every 2nd Set' }),
  'eternal-flame': does([['fire', 'Burns the whole board']], { when: 'Every 4th Fire' }),
  'black-market': does([['coins', '1 item is free']], { when: 'Every Shop' }),
  'mark-dominion': does([['marks', '+15% damage per Mark on the board']]),
  'tar-detonator': does([['board', 'Makes 2 cards Sticky'], ['blast', 'Clearing Sticky fires a free Blast']], { when: 'Every 2nd Set' }),
  'lightning-rod': does([['bolts', 'Zaps every bolt card on board'], ['bolts', '+3 Bolt damage all climb']], { when: 'Match a Marked card' }),
  'storm-capacitor': does([['bolts', '+50% Bolt damage'], ['laser', 'Fires a free Laser']], { set: 'bolts' }),
  'kinetic-coil': does([['ricochet', '+5% Bounce damage all climb'], ['coins', '+6 coins']], { when: 'Every Bounce' }),
  'bulwark-bash': does([['shields', '1 Shield every floor'], ['hit', 'Deal double damage with 3+ Shields']], { bad: ['shields', 'Getting hit removes all Shields'] }),
  'blood-pact': does([['hit', '+10% damage per heart under 8'], ['crit', '+10% Crit per heart under 8']]),
  'tempo-engine': does([['hourglass', '+2 seconds']], { when: FAST }),
  'gilded-deck': does([['hit', '+3% damage per upgraded deck card']]),

  // Tier 4
  'pure-optics-rig': does([['laser', 'A free Laser every Set'], ['laser', '+105% Laser damage']], { when: 'If you have any Laser gear', bad: ['blast', 'No more Blasts or Fires'] }),
  'glass-furnace': does([['hit', 'Everything deals ×1.4 damage']], { bad: ['vitality', '−3 hearts'] }),
  'bolt-surge': does([['blast', '+2% Blast and Echo chance']], { when: 'Every 15 Bolt damage' }),
  'unique-snowball': does([['blast', '+5% Blast chance this floor']], { set: 'different' }),
  'jackpot-crown': does([['luck', '+25 Luck'], ['laser', '+5% Laser and Blast per 10 Luck']], { bad: ['vitality', '−2 hearts'] }),
  'chroma-supernova': does([['laser', 'Fires a free Laser'], ['blast', 'Fires a free Blast']], { set: 'rainbow', bad: ['hit', '−30% damage on other Sets'] }),
  'omega-anvil': does([['slot_power', 'Spot damage counts ×3.1']]),
  'executioners-crown': does([['crit', '+10% Crit chance'], ['crit', 'Crits deal double damage']], { bad: ['vitality', '−4 hearts'] }),
  'immortal-bloom': does([['vitality', '+1 heart'], ['crit', '+20% Crit and Echo at full hearts']]),
  'chain-reaction': does([['echo', 'Echoes can Echo 1 more time'], ['echo', 'Every Echo adds +2% Echo chance']], { bad: ['hit', '−20% damage'] }),
  'master-anvil': does([['evolve', 'Evolve 1 weapon for free now']]),
  'five-star-genius': does([['evolve', '+1 Hint'], ['hit', '+30% damage all climb']], { when: '5 all-different Sets in a row' }),
  'northern-lights': does([['laser', '+60% Laser damage'], ['rainbow', 'Rainbows fire 1 more Laser']]),
  'high-tide': does([['echo', 'Echoes deal ×1.25 damage'], ['vitality', '+1 heart if yours are full']]),
  'top-banana': does([['copy', 'The card across from it pops too'], ['hit', 'It hits for ×1.35 damage']], { when: 'Pick a side card last' }),
  'money-cannon': does([['hit', 'Deals 1 damage']], { when: 'Every 15 coins you earn in a fight' }),
  thunderhead: does([['bolts', 'Zaps every bolt on the board'], ['ricochet', 'Fires a free Bounce']], { set: 'bolts' }),
  'chain-bounty': does([['marks', 'Pops all other Marks for +45'], ['echo', 'Fires a free Echo']], { when: 'Match 2 or more Marked cards' }),
  'confetti-nova': does([['holo', 'Turns 2 cards Holo'], ['echo', '+12% Echo chance this Set']], { when: 'Clear a Sticky card' }),
  'ricochet-prism': does([['ricochet', 'Bounces deal double damage'], ['laser', 'Fires a free Laser']], { when: 'Every Bounce' }),
  'web-conductor': does([['hit', '+50% damage on that Set'], ['ricochet', 'Fires a free Bounce']], { when: 'Pop a Link' }),
  'aegis-nova': does([['shields', '1 Shield every floor'], ['echo', '+5% Echo per Shield you hold']], { bad: ['crit', '−25% Crit chance'] }),
};

// ─── Two weapons in one ──────────────────────────────────────────────────────

/** A weapon joined with a copy of itself. */
export const LAB_SELF_UNION_BULLETS: LabBullets = does([['hit', 'Twice as strong'], ['board', 'Takes only 1 weapon slot']]);

/** What two different weapons do on top of their own effects once they are one. */
export const LAB_UNION_BULLETS: Readonly<Record<string, LabBullets>> = {
  'union-gilded-dragon': does([['hit', '+35 damage and Chest grows +35'], ['holo', '2 cards turn Holo']], { when: 'Every Set' }),
  'union-nova-cannon': does([['blast', 'Fires a free Blast'], ['blast', 'Up to 3 in one Set']], { when: 'Every Laser' }),
  'union-accordion-grid': does([['hit', '+40 damage'], ['slot_power', '+4 damage on your 3 spots']], { when: 'Every Set' }),
  'union-twin-kaleidoscope': does([['hit', '+36 damage'], ['clones', 'Copies your last card 2 more times']], { when: 'Every Set' }),
  'union-arc-pinball': does([['ricochet', 'Fires a double Bounce'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts' }),
  'union-avalanche-peak': does([['hit', 'The Snowball grows +8 more'], ['blast', 'Fires a free Blast']], { when: 'Every Set' }),
  'union-solar-refinery': does([['fire', 'Mirror Lasers start a double Fire'], ['fire', 'Spills Oil on 1 card every Set']]),
  'union-streamer-pinata': does([['links', 'Adds 2 more Links every Set'], ['hit', '+28 damage for each Link that pops']]),
  'union-sonic-boom': does([['echo', 'Fast Sets get +20% Echo chance'], ['hourglass', 'Every Echo adds 2 seconds']]),
  'union-mural-master': does([['paint', 'Paints the whole row your color'], ['slot_power', '+4 damage on that row']], { when: 'Every Set' }),
  'union-scorched-alley': does([['fire', 'Starts a free Fire']], { when: 'Every Set' }),
  'union-bounty-corral': does([['marks', 'Marks 2 more cards every Set'], ['hit', 'Match one for +25 more damage']]),
  'union-deadeye-scope': does([['hit', '+30 more damage'], ['slot_power', '+5 damage on your 3 spots']], { when: 'Match a Marked card' }),
  'union-ironwood-grove': does([['slot_power', '+6 damage on your 3 spots'], ['board', 'The tree grows 1 more time']], { when: 'Use a spot 2 Sets in a row' }),
  'union-chain-crater': does([['blast', 'Puts a Mine on the board every Set'], ['blast', 'Any Blast sets off all the Mines']]),
  'union-storm-beam': does([['laser', 'Fires 2 free Lasers'], ['bolts', 'Brings back 3 bolt cards']], { set: 'bolts' }),
  'union-dragon-forge': does([['hit', '+12 damage and +4 coins in the Chest']], { when: 'Every Fire' }),
  'union-twin-joker': does([['hit', '+28 damage every Set'], ['wild', '+52 instead with a Wild card']]),
  'union-mirage-chorus': does([['hit', '+32 damage']], { when: 'Every Echo' }),
  'union-bulwark-anvil': does([['slot_power', '+5 damage on your 3 spots']], { when: 'For every Shield you have' }),
  'union-woven-grid': does([['hit', '+24 more damage'], ['links', 'Adds 2 more Links']], { when: 'Your 3 cards touch' }),
  'union-zenith-prism': does([['laser', 'Fires 2 free Lasers'], ['laser', '+20% Laser chance all climb']], { set: 'different' }),
  'union-frostbite-shiv': does([['hit', 'The Snowball grows +8 more'], ['hit', 'Then it hits again']], { when: 'Every Crit' }),
  'union-gilded-canvas': does([['hit', '+30 damage and paints 3 cards'], ['coins', '2 of them turn Gold']], { when: 'Every Set' }),
  'union-storm-magnet': does([['bolts', 'Zaps every bolt card on board'], ['bolts', 'Brings back 2 bolt cards']], { when: 'Match a Marked card' }),
  'union-confetti-keg': does([['hit', 'Adds +40 damage to the Piñata'], ['board', 'Makes 1 card Sticky']], { when: 'Every Blast' }),
  'union-voltaic-tether': does([['links', 'Links 3 cards on the board'], ['bolts', '+6 Bolt damage all climb']], { set: 'bolts' }),
  'union-pinball-tether': does([['ricochet', 'Fires a free Bounce'], ['links', 'Links 2 more cards']], { when: 'Pop a Link' }),
  'union-crushed-bulwark': does([['hit', '+35 damage per Shield you hold'], ['shields', '+1 Shield every 3rd Set']]),
  'union-painted-pinata': does([['paint', 'Paints the board one color'], ['holo', 'Turns 3 cards Holo']], { when: 'Break the Piñata' }),
};

// ─── Shop work on the deck and the board ─────────────────────────────────────

export const LAB_CRAFT_BULLETS: Readonly<Record<string, LabBullets>> = {
  'craft-remove-5': does([['board', 'Removes 5 plain cards from your deck']]),
  'craft-repaint-8': does([['paint', 'Paints 8 deck cards the same color']]),
  'craft-glass-6': does([['hit', 'Makes 6 deck cards Glass'], ['hit', 'Glass cards deal double damage']], { bad: ['mistake', 'Half the time they break'] }),
  'craft-gold-4': does([['coins', 'Makes 4 deck cards Gold'], ['coins', 'Gold cards pay double coins']]),
  'craft-gold-card': does([['coins', '1 deck card pays +20 coins']]),
  'craft-sticky-7': does([['board', 'Makes 7 deck cards Sticky'], ['board', 'Sticky cards stay for 2 Sets']]),
  'craft-steel-2': does([['hit', 'Makes 2 deck cards Steel'], ['hit', '+20% damage while you see one']], { bad: ['mistake', 'You cannot match them'] }),
  'craft-wild-2': does([['wild', 'Gives 2 deck cards a wild trait'], ['wild', 'A wild trait matches anything']]),
  'craft-oil-3': does([['fire', 'Puts Oil on 3 deck cards'], ['fire', 'Match one to burn its whole row']]),
  'craft-powder-3': does([['blast', 'Puts Mines on 3 deck cards'], ['blast', 'Match one to blast all around it']]),
  'craft-prism-3': does([['laser', 'Puts Prisms on 3 deck cards'], ['laser', 'Match one to fire a Laser']]),
  'craft-mirror-3': does([['copy', 'Puts Copy marks on 3 deck cards'], ['copy', 'It copies itself over another card']]),
  'craft-time-3': does([['hourglass', 'Puts Clocks on 3 deck cards'], ['hourglass', 'Match one for +8 seconds']]),
  'craft-retrigger': does([['echo', 'Puts Replay on 3 deck cards'], ['echo', 'Match one to play the Set again']]),
  'craft-tile-power': does([['slot_power', 'Pick a spot on the board'], ['slot_power', '+8 damage there all climb']]),
  'craft-echo-well': does([['echo', 'Pick a spot on the board'], ['echo', 'Sets there play 1 more time']]),
  'craft-bolt-8': does([['bolts', 'Turns 12 deck cards into bolts']]),
  'craft-links-2': does([['links', 'Start every floor with 2 more Links']]),
  'craft-mark-6': does([['marks', 'Marks 6 deck cards for good']]),
};

export const LAB_DARE_BULLETS: Readonly<Record<string, LabBullets>> = {
  hourglass_hoard: does([['chest', 'Puts 4 Treasure Chests in your deck']], { bad: ['hourglass', 'Matching one costs 15 seconds'] }),
  glass_vow: does([['coins', '+35% coins all climb']], { bad: ['vitality', 'Next floor 2 hearts and no Shields'] }),
  tight_box_vow: does([['hit', '+25% damage all climb']], { bad: ['board', 'Only 6 cards on the next floor'] }),
  bombed_chest: does([['chest', 'Opens a Treasure Chest']], { when: 'Match the Chest in 15 seconds', bad: ['vitality', 'Costs 1 heart either way'] }),
  guillotine_crown: does([['hit', '+30% damage all climb']], { when: 'Match the Trap in 14 seconds', bad: ['foe', 'Miss it and you lose at once'] }),
  clockwork_snare: does([['echo', 'Puts Replay on 3 deck cards']], { when: 'Match the Trap in 14 seconds', bad: ['foe', 'Miss it and you lose at once'] }),
};

/** What a word on a card means, in one plain line. */
export const LAB_WORD_MEANINGS: Readonly<Record<LabAttrId, string>> = {
  slot_power: 'Extra damage from a spot on the board. It stays all climb',
  links: 'Ties 2 cards together. Match one and both pop',
  blast: 'Blows up the cards next to your Set',
  coins: 'Spend them in the Shop',
  fire: 'Burns other cards. Those spots then hit a little harder',
  echo: 'The game makes a free extra Set for you',
  holo: 'Shiny cards that deal +15% damage each',
  board: 'How many cards you can pick from',
  laser: 'Zaps a whole row of cards',
  ricochet: 'Lightning that jumps from card to card',
  marks: 'Cards with a target on them. Match them',
  shields: 'Each one blocks a mistake',
  bolts: 'Extra damage for 3-bolt Sets. It grows all climb',
  rainbow: 'A Set with all 3 colors',
  prism: 'A Set where nothing is the same',
  streak: 'How many fast Sets you made in a row',
  luck: 'Better items in the Shop and more Gold cards',
  crit: 'A lucky hit for double damage',
  vitality: 'Your hearts. A mistake costs one',
  clones: 'A Set of 3 identical cards',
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

/** The whole card in one breath, for screen readers and every place that shows text only. */
export const labBulletsText = (b: LabBullets): string => {
  const when = b.when ?? (b.set ? LAB_SET_WORDS[b.set] : '');
  return [when, ...b.good.map(g => g.text), b.bad?.text ?? ''].filter(Boolean).join('. ') + '.';
};
