/**
 * What every Summit Peak hero, weapon, 2-way evolution, and item does, in pure Green + / Red − bullets (`itemBullets.ts`).
 *
 * Pure visual polarity laws (enforced by `scripts/validate-summit-peak.ts` & `__tests__/labItemBullets.test.ts`):
 *  - At most TWO green `+` bullets and at most ONE red `−` bullet.
 *  - ZERO `"Catch:"`, ZERO `"Downside:"`, ZERO `"Gambit"`, ZERO `"dimension"`, ZERO `"Pink"`,
 *    ZERO `"Set damage"` vs `"effect damage"`, ZERO `"HP"`, ZERO `"dmg"`, ZERO `"Rare+"`.
 *  - Each bullet is one short plain fact (<= 36 chars, no commas/semicolons/brackets/arrows/exclamation marks).
 *  - Every number here matches `catalog.ts` and `engine.ts` verbatim.
 */
import type { CharacterName } from '@/types';
import type { LabAttrId, LabBullet, LabBulletIcon, LabBullets, LabSetPattern } from './types';

type Line = readonly [LabBulletIcon, string];
interface Extra { when?: string; set?: LabSetPattern; bad?: Line; trimmed?: true }

const line = ([icon, text]: Line): LabBullet => ({ icon, text });
const does = (good: readonly [Line] | readonly [Line, Line], extra: Extra = {}): LabBullets => ({
  good: good.map(line),
  ...(extra.when ? { when: extra.when } : null),
  ...(extra.set ? { set: extra.set } : null),
  ...(extra.bad ? { bad: line(extra.bad) } : null),
  ...(extra.trimmed ? { trimmed: true } : null),
});

/** The words under each small picture of a Set. */
export const LAB_SET_WORDS: Readonly<Record<LabSetPattern, string>> = {
  orange: 'All 3 orange', blue: 'All 3 blue', purple: 'All 3 purple',
  circles: 'All 3 circles', triangles: 'All 3 triangles', bolts: 'All 3 bolts',
  ones: 'All 3 are 1s', twos: 'All 3 are 2s', threes: 'All 3 are 3s',
  sameCount: 'All the same count', countUp: 'One 1 and one 2 and one 3',
  solid: 'All 3 solid', striped: 'All 3 striped', outline: 'All 3 outlines', shadings: 'All 3 shadings',
  shapes: 'All 3 shapes', rainbow: 'Rainbow: all 3 colors',
  identical: '3 identical cards', different: 'Nothing the same',
  orangeCircles: '3 orange circles', blueBolts: '3 blue bolts', purpleTriangles: '3 purple triangles',
};

const SHADING_COST: Line = ['shading', 'Shading turns on'];

// ─── All 15 Rule-Breaking Heroes (Pure Green + <=14w / Red − <=8w) ───────────

export const LAB_HERO_BULLETS: Partial<Record<CharacterName, LabBullets>> = {
  'Cairn Turtle': does(
    [['slot_power', 'Middle Spot starts at +20 power'], ['slot_power', 'Grows +15 each time you use it']],
    { bad: ['hit', '−25% damage without Middle Spot'] }
  ),
  'Emperor Penguin': does(
    [['laser', 'Fires 1 free Laser'], ['laser', '+1 Laser every 10 Rainbows']],
    { set: 'rainbow', bad: ['hit', '−35% damage on non-Rainbow Sets'] }
  ),
  Axolotl: does(
    [['echo', '+20% Echo chance from the start'], ['vitality', 'Echo heals 1 heart and +1% Echo']],
    { bad: ['hit', '−15% damage on manual Sets'] }
  ),
  Monkey: does(
    [['copy', 'Left and Right cards mirror across'], ['hit', 'Pops opposite cards at full damage']],
    { bad: ['board', 'Middle column cards never mirror'] }
  ),
  Panda: does(
    [['hit', '×1.75 damage from everything']],
    { bad: ['board', 'Can only hold 3 Weapons'] }
  ),
  'Crafty Platypus': does(
    [['ricochet', '×3 damage on all Weapons'], ['blast', '×3 on Lasers Blasts Fire and Bounce']],
    { bad: ['hit', 'Bare Set match deals 0 damage'] }
  ),
  'March Hare': does(
    [['crit', 'Always Crits'], ['echo', 'Fires your whole chain 3 times']],
    { when: 'Every 3rd Set', bad: ['hit', 'Sets 1 and 2 deal 10% less damage'] }
  ),
  'Sleepy Sloth': does(
    [['hourglass', 'Floor clock runs 15% slower'], ['hit', 'Wait 4 seconds for ×1.4 damage']],
    { bad: ['hourglass', 'Half damage under 4 seconds'] }
  ),
  'Plump Pig': does(
    [['coins', '+15% coin interest every Shop'], ['hit', '+1% damage per 3 coins you hold']],
    { bad: ['coins', 'Shop items cost 5% more'] }
  ),
  'Bandit Raccoon': does(
    [['board', 'Hold up to 9 Weapons at once'], ['roll', '+2 free Shop Rolls every visit']],
    { bad: ['hit', '−5% damage on all Sets'] }
  ),
  'Orange Tabby': does(
    [['vitality', 'Start with 10 Max Hearts'], ['vitality', 'Trade 1 Max Heart for any Shop item']],
    { bad: ['coins', 'Earn half coins from fights'] }
  ),
  'Sly Fox': does(
    [['streak', 'All Weapons fire 2 times'], ['hourglass', '+1 extra second on the clock']],
    { when: 'Sets under 5 seconds', bad: ['hourglass', '35% shorter clocks and −15% damage'] }
  ),
  Corgi: does(
    [['holo', 'Fetch Ball for +16 and turn it Holo'], ['coins', 'Ball turns Gold all climb']],
    { bad: ['hit', '−10% damage without the Ball'] }
  ),
  'Ember Tiger': does(
    [['fire', 'Fires 1 free Fire'], ['fire', 'Burned cards refill Orange with Oil']],
    { set: 'orange', bad: ['hit', '−55% damage on non-Orange Sets'] }
  ),
  'Chill Capybara': does(
    [['bolts', 'Zaps every other Bolt on the board'], ['bolts', 'Turns 1 deck card into a Bolt']],
    { set: 'bolts', bad: ['hit', '−25% damage on non-Bolt Sets'] }
  ),
};

// ─── 36 Base Weapons ─────────────────────────────────────────────────────────

export const LAB_WEAPON_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['links', 'Weaves 1 Link between 2 cards'], ['hit', '+15 damage when you snap a Link']]),
  'blast-powder': does([['blast', '+35% chance to Blast nearby cards'], ['circle', '+20% more on all-circle Sets']], { trimmed: true }),
  'flint-spark': does([['fire', '+35% chance to burn 2 neighbors'], ['fire', '+20% more on all-orange Sets']], { trimmed: true }),
  'paint-roller': does([['paint', 'Paints 1 nearby card for +6 power'], ['paint', 'One-color Sets paint 3 for +10']]),
  'falling-tiles': does([['board', 'Cards fall down to fill the gaps'], ['hit', '+7 power per row a card falls']]),
  'neat-freak': does([['board', 'Sorts the board cleanly'], ['hit', '+38 damage when 3 cards touch']], { trimmed: true }),
  'field-stone': does([['board', '+3 cards on the board'], ['slot_power', '+3 Spot Power on the bottom row']]),
  magnet: does([['marks', 'Keeps 2 Marked cards on the board'], ['hit', '+38 damage when you match 1']]),
  'war-drum': does([['streak', '+5 damage per Streak in a row'], ['hit', '+5 power on 2 other cards']], { when: 'Sets under 5 seconds' }),
  'keen-dagger': does([['crit', '+35% Crit chance'], ['crit', '+25% more on one-shape Sets']]),
  snowball: does([['hit', 'Grows +3 damage every clean Set'], ['hourglass', 'Lasts all climb']], { bad: ['mistake', 'A mistake cuts it in half'] }),
  'mirror-splitter': does([['laser', 'Places 2 Mirrors on the board'], ['laser', 'Bends Lasers 90 degrees for +50%']]),
  'oil-canister': does([['fire', 'Coats 2 spots in Oil Slick'], ['fire', 'Ignites its whole row and all Oil']]),
  'mirror-shard': does([['slot_power', '+6 Spot Power on that spot']], { when: 'Reuse a spot from your last Set' }),
  'prismatic-ray': does([['laser', '+30% chance to Laser a fresh row'], ['rainbow', 'Always fires on Rainbow Sets']], { trimmed: true }),
  'chaos-shard': does([['ricochet', '+35% chance to Bounce 3 cards'], ['hit', '+13 damage per card hit']]),
  'rally-horn': does([['bolts', '+4 Bolt Charge all climb'], ['bolts', 'Refills 1 Bolt card']], { set: 'bolts' }),
  pinata: does([['hit', '+80 damage'], ['coins', '+12 coins']], { when: 'Match the Piñata card twice' }),
  'greedy-chest': does([['hit', '+20 damage inside'], ['coins', '+5 coins inside']], { when: 'Every safe Set the Chest waits' }),
  'aegis-ward': does([['shields', '+2 Shields every floor'], ['laser', '+14 damage and +15% Laser a Shield']]),
  'trash-compactor': does([['hit', '+20 damage every Set'], ['blast', '+35% Blast chance']], { bad: ['board', '−3 cards on the board'] }),
  'crossbow-sight': does([['crit', '+30% Crit chance'], ['marks', 'Marked cards always Crit']]),
  'bowling-ball': does([['hit', '+14 damage a card for 2 in a line'], ['hit', '+60 damage for all 3 in a line']]),
  'card-lasso': does([['hit', '+14 damage per card caught'], ['hit', '+5 power on cards caught inside']], { when: 'Cards caught between your 3' }),
  'twin-seed': does([['clones', '30% chance a new card is a Twin'], ['hit', '+32 damage when you pop a Twin']]),
  'golden-goose': does([['hit', 'Deals +30 damage'], ['holo', '1 card turns Holo or Gold']], { when: 'Every safe Set without the Egg', bad: ['mistake', 'Matching the Egg breaks it'] }),
  'clone-mirror': does([['clones', 'Copies your last card onto 2 spots'], ['clones', '15% chance to copy it onto 6 spots']]),
  'proximity-mine': does([['blast', 'Plants 2 Mine cards on the board'], ['blast', 'Blasts all 8 cards around a Mine']]),
  'bonsai-sapling': does([['board', 'Grows across 3 safe Sets'], ['hit', '+15% damage all climb at 3/3']]),
  'wild-card': does([['wild', '5% chance of a Full Wildcard'], ['hourglass', '+4 extra seconds when matched']], { bad: ['hit', 'Deals half damage'] }),
  'echo-stone': does([['echo', '+25% Echo chance'], ['echo', 'Auto-matches a free extra Set']], { bad: ['hit', '−5% damage'] }),
  'prism-compass': does([['laser', '+10% Laser chance all climb'], ['blast', '+10% Blast chance all climb']], { set: 'different' }),
  'overvolt-coil': does([['bolts', '+15 damage and refills 3 Bolts'], ['ricochet', '+20% Bounce chance this floor']], { set: 'bolts', trimmed: true }),
  'sniper-lens': does([['crit', '+30% Crit chance'], ['slot_power', '+3 Spot Power on every Crit']]),
  understudy: does([['copy', 'Fires the weapon on its left twice']], { bad: ['mistake', 'Does nothing in Slot 1'] }),
  'world-brush': does([['paint', 'Shifts board toward your 3rd card'], ['slot_power', '+3 Spot Power']], { when: '25% chance every Set' }),
};

// ─── 36 Branch A Evolutions (Board / Deck Engine — default `LAB_WEAPON_EVO_BULLETS`) ─

export const LAB_WEAPON_EVO_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['links', 'Weaves 2 Links every Set'], ['links', 'Chains snap 2 hops deep']]),
  'blast-powder': does([['blast', 'Blasts wipe the whole column'], ['fire', 'Ignites every card hit']]),
  'flint-spark': does([['fire', 'Burns 4 cards at once'], ['fire', 'Coats 2 spots in Oil Slick']]),
  'paint-roller': does([['paint', 'Paints 4 touching cards for +12'], ['links', 'Weaves 1 Link between them']]),
  'falling-tiles': does([['hit', '+7 power per row a card falls'], ['coins', 'Turns Gold after falling 2 rows']]),
  'neat-freak': does([['hit', '+38 damage when 3 cards touch'], ['slot_power', '+3 Spot Power on those spots']]),
  'field-stone': does([['board', 'Row Sets add +3 cards'], ['slot_power', '+5 Spot Power on that row']]),
  magnet: does([['marks', 'Keeps 3 Marks on the board'], ['laser', 'Matching a Mark fires 1 Laser']]),
  'war-drum': does([['ricochet', '+20% Bounce chance this floor'], ['slot_power', '+2 Spot Power']], { when: 'Fast Sets' }),
  'keen-dagger': does([['crit', '+45% Crit chance'], ['marks', 'Every Crit Marks 2 cards']]),
  snowball: does([['hit', 'Grows +3 damage every clean Set'], ['blast', 'Fires 1 free Blast every 3rd Set']]),
  'mirror-splitter': does([['laser', 'Places 3 Mirrors on the board'], ['laser', 'Splits every Laser both ways']]),
  'oil-canister': does([['fire', 'Coats 3 spots in Oil Slick'], ['paint', 'Burned refills arrive Orange']]),
  'mirror-shard': does([['slot_power', '+6 Spot Power across its whole row']], { when: 'Reuse a spot' }),
  'prismatic-ray': does([['laser', 'Lasers slice row and column'], ['paint', 'Paints 2 cards missing colors']]),
  'chaos-shard': does([['ricochet', 'Bounces across 5 cards for +17'], ['holo', 'Turns 1 bounced card Holo']]),
  'rally-horn': does([['bolts', '+6 Bolt Charge and 2 Bolts'], ['laser', 'Fires 1 free Laser']], { set: 'bolts' }),
  pinata: does([['holo', 'Turns touching cards Holo'], ['board', 'Hangs a fresh Piñata right away']], { when: 'Crack a Piñata' }),
  'greedy-chest': does([['chest', 'Spawns 2 fresh Chests right away']], { when: 'Open a Chest' }),
  'aegis-ward': does([['shields', 'Starts every floor with 3 Shields'], ['shields', '+1 Shield every 3rd Set']]),
  'trash-compactor': does([['blast', 'Wipes the board'], ['holo', 'Turns 2 cards Glass']], { when: 'Every 3rd Set' }),
  'crossbow-sight': does([['crit', '+40% Crit chance'], ['marks', 'Marked Sets Crit and add 1 Mark']]),
  'bowling-ball': does([['slot_power', 'Bowled lines stamp +5 Spot Power'], ['holo', 'End card turns Holo']]),
  'card-lasso': does([['hit', 'Caught cards gain +8 power'], ['links', 'Weaves 1 Link and turns 1 Gold']]),
  'twin-seed': does([['clones', '45% chance of a Twin refill'], ['echo', 'Twins weave 1 Link and +10% Echo']]),
  'golden-goose': does([['hit', 'Deals +38 damage'], ['holo', 'Turns 1 card Holo and 1 Gold']], { when: 'Every safe Set' }),
  'clone-mirror': does([['clones', 'Copies your last card onto 3 spots'], ['clones', '25% chance to copy the whole board']]),
  'proximity-mine': does([['blast', 'Plants 3 Mines at once'], ['blast', 'Chains through every Mine on board']]),
  'bonsai-sapling': does([['board', 'Ripens in 2 safe Sets'], ['board', 'Replants a fresh sprout right away']]),
  'wild-card': does([['wild', '10% Single-Trait Wildcards instead'], ['hit', 'Deals full damage']]),
  'echo-stone': does([['echo', '+40% Echo chance'], ['holo', 'Every Echo turns 2 cards Holo']]),
  'prism-compass': does([['laser', '+15% Laser and +15% Blast'], ['echo', '+5% Echo chance']], { set: 'different' }),
  'overvolt-coil': does([['bolts', 'Refills 3 Bolts on the board'], ['bolts', 'Adds 2 Bolts into your deck']], { set: 'bolts' }),
  'sniper-lens': does([['crit', '+45% Crit chance'], ['slot_power', 'Crits give +4 Spot and +8 coins']]),
  understudy: does([['copy', 'Copies weapons on left and right']]),
  'world-brush': does([['paint', 'Shifts color and shape'], ['holo', 'Turns 2 cards Holo']], { when: '40% chance every Set' }),
};

// ─── 36 Branch B Evolutions (Explosive Payoff / Nuke) ────────────────────────

export const LAB_WEAPON_EVO_B_BULLETS: Readonly<Record<string, LabBullets>> = {
  'link-stone': does([['hit', 'Snapped Links deal +36 damage each'], ['blast', 'Fires 1 free Blast']]),
  'blast-powder': does([['blast', '+10% Board Wipe chance per 1-2-3'], ['blast', 'Triggers on every Blast']]),
  'flint-spark': does([['fire', 'Fire deals double damage'], ['slot_power', '+3 Spot Power on every burn']]),
  'paint-roller': does([['holo', 'Turns 2 painted cards Holo'], ['hit', 'Double damage']], { when: 'One-color Sets' }),
  'falling-tiles': does([['blast', 'Cards falling 2 rows Blast nearby'], ['hit', '+12 power per row fallen']]),
  'neat-freak': does([['crit', '+60 damage and always Crits'], ['blast', 'Triggers 1 free fresh Blast']]),
  'field-stone': does([['board', 'Whole board turns Sticky'], ['hit', '+30% damage every 3 Sticky cleared']]),
  magnet: does([['hit', 'Matching a Mark deals +65 damage'], ['echo', '+25% Echo chance']]),
  'war-drum': does([['streak', '+14 damage per Streak'], ['crit', '+15% Crit chance']], { when: 'Fast Sets' }),
  'keen-dagger': does([['crit', '+45% Crit chance'], ['crit', 'Crits deal ×2.5 damage']]),
  snowball: does([['hit', 'Grows +7 damage every clean Set'], ['crit', 'Always Crits once past 30']]),
  'mirror-splitter': does([['laser', 'Bent Lasers deal double damage'], ['holo', 'Turns 1 sliced card Holo']]),
  'oil-canister': does([['fire', 'Ignited Oil burns for double'], ['blast', 'Fires 1 free Blast']]),
  'mirror-shard': does([['slot_power', '+9 Spot Power on reused spot'], ['slot_power', 'Counts that Spot Power twice']]),
  'prismatic-ray': does([['laser', 'Lasers hit your strongest row'], ['hit', 'Triple Laser damage']]),
  'chaos-shard': does([['ricochet', '+50% Bounce chance'], ['hit', 'Bounces deal double damage']]),
  'rally-horn': does([['bolts', 'Double Bolt Charge damage'], ['laser', 'Zaps the whole row']], { set: 'bolts' }),
  pinata: does([['blast', 'Wipes the whole board'], ['hit', '+50% damage']], { when: 'Match 2 Piñatas together' }),
  'greedy-chest': does([['hit', 'Damage and coins double each Set']], { when: 'Every safe Set the Chest waits' }),
  'aegis-ward': does([['shields', 'Starts with 3 Shields'], ['blast', '1 Blast per Shield every 3rd Set']]),
  'trash-compactor': does([['board', 'Shrinks 3 more cards down to 6'], ['hit', 'Double damage at 6 cards']]),
  'crossbow-sight': does([['crit', 'Marked Crits deal triple damage'], ['laser', 'Fires 1 free Laser']]),
  'bowling-ball': does([['blast', 'Every 3rd Strike wipes the board'], ['hit', 'Double Bowling damage']]),
  'card-lasso': does([['hit', 'Caught cards add +22 damage'], ['blast', 'Catch 4 for 1 free Blast']]),
  'twin-seed': does([['hit', 'Popping a Twin deals +50 damage'], ['blast', 'Fires 1 free Blast']]),
  'golden-goose': does([['hit', 'Safe Sets store +40% power'], ['hit', 'Match the Egg to unleash it']]),
  'clone-mirror': does([['hit', 'Double damage'], ['holo', 'Turns 2 new cards Holo']], { set: 'identical' }),
  'proximity-mine': does([['blast', 'Mine blasts deal double damage'], ['slot_power', 'Stamps +4 Spot Power']]),
  'bonsai-sapling': does([['hit', '+30% damage all climb'], ['coins', '+15 coins']], { when: 'Harvest a ripe Bonsai' }),
  'wild-card': does([['coins', 'Full Wildcards pay +15 coins'], ['hit', 'Doubles your next real Set']]),
  'echo-stone': does([['echo', 'Echoes deal ×1.3 damage'], ['echo', '+10% Echo chance this floor']]),
  'prism-compass': does([['laser', '+15% Laser and +15% Blast'], ['blast', 'Fires 2 free Lasers and 2 Blasts']], { set: 'different' }),
  'overvolt-coil': does([['bolts', 'Double Bolt damage'], ['links', 'Zaps every Linked card']], { set: 'bolts' }),
  'sniper-lens': does([['crit', '+40% Crit chance and triple Crits'], ['laser', 'Crits fire 1 free Laser']]),
  understudy: does([['copy', 'Fires left weapon 3 times'], ['crit', '+30% Crit chance']]),
  'world-brush': does([['coins', 'Board shifts turn 3 cards Gold'], ['hit', '+50% damage']]),
};

// ─── 101 Razor-Sharp Green + / Red − Relics ──────────────────────────────────

export const LAB_RELIC_BULLETS: Readonly<Record<string, LabBullets>> = {
  // Tier 1 (14)
  'lucky-clover': does([['luck', '+15 Luck all climb']], { bad: ['hit', '−5% damage'] }),
  'copper-coil': does([['blast', '+35% Blast chance']], { bad: ['fire', '−15% Fire chance'] }),
  'prism-shard': does([['laser', '+35% Laser chance']], { bad: ['blast', '−15% Blast chance'] }),
  'bouncer-pin': does([['ricochet', '+35% Bounce chance']], { bad: ['fire', '−15% Fire chance'] }),
  'gilded-tethers': does([['coins', '+2 coins a Set per active Link']]),
  'pyro-mint': does([['coins', '+5 coins'], ['coins', 'Turns 1 card Gold']], { when: 'Every Fire' }),
  'speed-sparks': does([['fire', '+15% Fire chance this floor'], ['coins', '+4 coins']], { when: 'Sets under 5 seconds' }),
  'holo-mint': does([['coins', '+8 coins'], ['luck', '+4 Luck all climb']], { when: 'Match a Holo card' }),
  'shield-mint': does([['shields', '+1 Shield'], ['coins', '+4 coins']], { when: 'Every 2nd Set at full hearts' }),
  'sticky-shrapnel': does([['blast', 'Fires 1 free Blast'], ['slot_power', '+3 Spot Power']], { when: 'Break a Sticky card' }),
  'sharp-whetstone': does([['crit', '+25% Crit chance']], { bad: ['coins', '−10% coins'] }),
  'medic-pouch': does([['vitality', '+1 heart or +8 coins if full'], ['vitality', 'Shop Heal gives +1 more']], { when: 'Every 4th Set' }),
  'coupon-clip': does([['coins', 'Shop prices are 10% lower'], ['roll', 'Shop Rolls cost 15% less']]),
  'clarity-lens': does([['eye', 'Eases 1 trait for 2 Sets'], ['hit', 'Keeps full trait bonus']], { when: 'Every 3rd Set' }),

  // Tier 2 (35)
  'rainbow-focus': does([['hit', '+75% damage']], { set: 'rainbow', bad: ['hit', 'Other Sets deal half damage'] }),
  'volt-purist': does([['hit', '+15% damage'], ['bolts', '+1 Bolt Charge']], { set: 'bolts', bad: ['hit', 'Other Sets deal half damage'] }),
  'loaded-dice': does([['luck', '+25 Luck all climb'], ['blast', '+15% Blast and Laser per Gold']], { bad: ['vitality', '−1 Max Heart'] }),
  'heavy-purse': does([['hit', '+1 damage per 12 coins held']], { bad: ['coins', '−10% coins'] }),
  'holo-fuse': does([['blast', 'Fires 1 free fresh Blast']], { when: 'Manual Holo match', bad: ['fire', '−10% Fire chance'] }),
  'cramped-dynamite': does([['blast', '+45% Blast chance'], ['fire', '+25% Fire chance']], { bad: ['board', '−3 cards on the board'] }),
  'laser-mint': does([['coins', '+6 coins'], ['coins', 'Turns 1 card Gold']], { when: 'Every Laser' }),
  'rainbow-mint': does([['coins', '+10 coins'], ['holo', 'Turns 1 card Holo']], { set: 'rainbow' }),
  'crit-shrapnel': does([['crit', '+15% Crit chance'], ['blast', 'Fires 1 Blast every 2nd Crit']], { bad: ['laser', '−10% Laser chance'] }),
  'overheal-cannon': does([['blast', 'Fires 1 free fresh Blast'], ['hit', '+5 bonus damage']], { when: 'Heal at full hearts' }),
  'link-mender': does([['vitality', '+1 heart once a floor'], ['shields', '+1 Shield if at full hearts']], { when: 'Snap 2 Links in one Set' }),
  'devils-bargain': does([['hit', '+15 damage and +10% Crit'], ['vitality', 'Same again per lost heart']], { bad: ['vitality', '−1 Max Heart'] }),
  'piggy-bank': does([['coins', '+15% interest on saved coins'], ['coins', 'Up to +30 coins']], { when: 'Every new floor' }),
  'lucky-bunny': does([['roll', '+1 free Shop Roll every visit'], ['luck', '+15 Luck all climb']]),
  'bone-dice': does([['roll', '+15% damage all climb']], { when: 'Every Shop Roll', bad: ['vitality', 'Costs 1 heart per Roll'] }),
  'cursed-hook': does([['lock', 'Costs 35% less'], ['luck', '+10% damage and +10 Luck']], { when: 'Buy a Locked item', bad: ['foe', 'Foes have +5% health'] }),
  'treasure-map': does([['chest', '+25% Hidden Chest chance'], ['coins', '+20 coins and +5 Luck per Chest']]),
  'flawless-crystal': does([['hit', '+3% damage and +5% Crit'], ['hourglass', 'Up to 3 times a floor']], { when: 'Every clean Set', bad: ['mistake', 'A mistake resets it'] }),
  'tardigrade-shell': does([['shields', '+1 Shield every floor'], ['laser', 'Blocking fires 1 Bounce and Laser']]),
  'glass-lance': does([['crit', '+15% Crit chance'], ['laser', 'First Crit fires 1 free Laser']], { bad: ['vitality', '−1 Max Heart'] }),
  'heart-siphon': does([['crit', '+15% Crit chance'], ['vitality', '+1 heart or Blast every 3rd Crit']]),
  'bingo-card': does([['hit', '+25 damage across the line'], ['hit', '+15 more each Bingo']], { when: 'Finish a row column or diagonal' }),
  'polar-opposites': does([['hit', '×1.35 damage'], ['crit', '+15% Crit chance']], { when: 'All new colors or all new shapes' }),
  'piggy-nest': does([['coins', 'Safe Sets pay +5 coins'], ['coins', 'Grows +3 each Set smash for ×3']]),
  'prism-chrysalis': does([['board', 'Grows across 3 safe Sets'], ['hit', 'Triple damage when matched at 3/3']]),
  'amber-hammer': does([['hit', '+25 damage'], ['blast', '+10% Blast chance this floor']], { when: 'Break a Sticky card' }),
  'double-dip-sap': does([['board', 'Sticky cards stay 1 extra match'], ['coins', '+5 coins each hit']]),
  'smelt-hammer': does([['hit', '+80 damage'], ['coins', '+10 coins']], { when: 'Wipe a Steel card' }),
  'ascending-ladder': does([['hit', '+20% damage all climb']], { when: 'Match 1 then 2 then 3 traits' }),
  'color-waltz': does([['hit', '+20% damage all climb']], { when: 'Orange then Blue then Purple' }),
  'shape-carousel': does([['hit', '+15% damage'], ['crit', '+5% Crit chance']], { when: 'Circles then Triangles then Bolts' }),
  'clean-floor': does([['evolve', '+1 Hint'], ['hit', '+15% damage all climb']], { when: '0 mistakes or Hints all floor' }),
  'super-ball': does([['ricochet', 'Splits into 2 extra Bounces']], { when: 'Every Bounce' }),
  'power-nap': does([['crit', 'Always Crits'], ['hourglass', '+1 extra second']], { when: 'Wait 4 seconds before a Set' }),
  'lightning-tail': does([['hourglass', '+1 extra second'], ['echo', 'Triggers 1 sure Echo']], { when: 'Sets under 5 seconds' }),

  // Tier 3 (35)
  'powder-purse': does([['blast', '+5% Blast all climb']], { when: 'Every 90 coins you earn', bad: ['fire', '−15% Fire chance'] }),
  'coin-beam': does([['laser', '+5% Laser all climb']], { when: 'Every 75 coins you earn', bad: ['blast', '−15% Blast chance'] }),
  'gilded-ember': does([['fire', '+5% Fire all climb']], { when: 'Every 75 coins you earn' }),
  'golden-catalyst': does([['echo', '+5% Echo all climb']], { when: 'Every 70 coins you earn' }),
  'optic-focus': does([['laser', '+25% Laser damage per Laser gear']]),
  'inferno-core': does([['blast', 'Triggers 1 free fresh Blast']], { when: 'Every Fire' }),
  'shrapnel-loom': does([['links', 'Weaves 1 new Link']], { when: 'Every 4 Blasted cards' }),
  'volatile-tethers': does([['echo', '+35% Echo chance']], { when: 'Snap 2 Links in one Set', bad: ['blast', '−15% Blast chance'] }),
  'smelters-echo': does([['echo', '+10% Echo all climb']], { when: 'Every 6 burned cards', bad: ['laser', '−15% Laser chance'] }),
  'echo-mint': does([['coins', '+8 coins'], ['links', 'Weaves 1 new Link']], { when: 'Every Echo' }),
  'midas-debt': does([['coins', '×1.3 coins from everything']], { bad: ['hit', '−10% damage'] }),
  'pinball-bombs': does([['blast', 'Fires 1 free fresh Blast']], { when: 'Every 4 Bounce hits' }),
  'razor-links': does([['crit', '+15% Crit chance per active Link']], { bad: ['laser', '−10% Laser chance'] }),
  'unique-purist': does([['hit', '+80% damage'], ['laser', '+15% Laser chance']], { set: 'different', bad: ['hit', 'Other Sets −25% damage'] }),
  'crit-echo': does([['crit', '+15% Crit chance'], ['echo', '+30% Echo on every Crit']], { bad: ['blast', '−15% Blast chance'] }),
  'titans-heart': does([['vitality', '+2 Max Hearts'], ['hit', '+4 damage per heart held']], { bad: ['coins', '−15% coins'] }),
  'phoenix-feather': does([['vitality', 'Survive knockout at 1 heart'], ['blast', 'Fires 1 free fresh Blast']], { when: 'Once a floor' }),
  'dread-banner': does([['coins', '×1.5 coins every floor'], ['chest', '1 Hidden Chest every floor']], { bad: ['foe', 'Foes have +20% health'] }),
  'silver-bullet': does([['hit', '+25% damage to Elites and Bosses'], ['crit', 'Crits slice 3% of foe health']]),
  'duplicator-mirror': does([['copy', 'Duplicates your next Shop item']]),
  'trait-sculptor': does([['paint', 'Refills copy your shared traits']]),
  'prism-veil': does([['coins', '+6 coins every Set'], ['hit', '+15% damage if Shading is on']], { bad: SHADING_COST, trimmed: true }),
  'miracle-fertilizer': does([['board', 'Orchard crops grow twice as fast']]),
  'harvest-scythe': does([['board', 'Ripe harvests hit ×1.5'], ['board', 'Replants a fresh sprout right away']]),
  'kintsugi-gold': does([['hit', '+20% damage all climb'], ['coins', '+10 coins']], { when: 'Every shattered Glass card' }),
  'slim-deck-blade': does([['hit', '+3% damage per card below 81']]),
  'count-cadence': does([['echo', 'Every 3rd Set replays']], { when: 'All-1s then All-2s then All-3s' }),
  'chameleon-crown': does([['evolve', '+1 Hint'], ['hit', '+20% damage all climb']], { when: '6 Sets with fresh color patterns' }),
  'shading-sage': does([['evolve', '+1 Hint every 5 clean 4-trait'], ['hit', '+10% damage if Shading is on']], { bad: SHADING_COST }),
  'living-mountain': does([['slot_power', 'Counts its Spot Power 3 times']], { when: 'Use your strongest spot' }),
  'iron-bamboo': does([['copy', 'Your first 3 Weapons fire 2 times']]),
  'fourth-beat': does([['crit', 'Always Crits'], ['copy', 'Fires every Weapon 2 times']], { when: 'Every 4th Set' }),
  'nine-lives': does([['vitality', 'Survive knockout at 1 heart'], ['hit', '+100% damage this floor']], { when: 'Once a floor' }),
  'golden-bone': does([['holo', 'Fetch upgrades 2 cards'], ['coins', 'Other heroes upgrade 1 every 3rd']]),
  'eternal-flame': does([['fire', 'Ignites the entire board']], { when: 'Every 3rd Fire' }),
  'black-market': does([['coins', '1 random Shop item is free']], { when: 'Every Shop visit' }),

  // Tier 4 (17)
  'pure-optics-rig': does([['laser', '+75% Laser damage'], ['laser', '+1 free fresh Laser every Set']], { bad: ['blast', 'Blasts and Fires turn off'] }),
  'glass-furnace': does([['hit', '×1.4 damage from everything']], { bad: ['vitality', '−3 Max Hearts'] }),
  'bolt-surge': does([['blast', '+3% Blast chance'], ['echo', '+3% Echo chance']], { when: 'Every 6 Bolt Charge' }),
  'unique-snowball': does([['blast', '+5% Blast and +2% Echo'], ['coins', '+4 coins']], { set: 'different' }),
  'jackpot-crown': does([['luck', '+25 Luck'], ['blast', '+5% Blast and Laser per 10 Luck']], { bad: ['vitality', '−2 Max Hearts'], trimmed: true }),
  'chroma-supernova': does([['blast', 'Fires 1 free fresh Blast'], ['laser', 'Fires 1 free fresh Laser']], { set: 'rainbow', bad: ['hit', 'Other Sets −30% damage'] }),
  'omega-anvil': does([['slot_power', 'Doubles Spot Power on every Set'], ['slot_power', '+1 Spot Power on matched spots']], { bad: ['coins', '−20% coins'] }),
  'executioners-crown': does([['crit', '+20% Crit chance'], ['crit', 'Crits deal ×2.25 damage']], { bad: ['vitality', '−2 Max Hearts'], trimmed: true }),
  'immortal-bloom': does([['vitality', '+1 Max Heart'], ['crit', '+20% Crit and +15% Echo if full']], { trimmed: true }),
  'chain-reaction': does([['echo', 'Echoes can chain 3 deep'], ['echo', '+2% Echo all climb every Echo']], { bad: ['hit', '−20% damage'] }),
  'master-anvil': does([['evolve', '+1 free weapon Evolution right away']]),
  'five-star-genius': does([['evolve', '+1 Hint'], ['hit', '+30% damage all climb']], { when: '5 All-Different Sets in a row' }),
  'northern-lights': does([['laser', 'Rainbow Sets fire 1 extra Laser'], ['laser', 'All Lasers deal +60% damage']]),
  'high-tide': does([['echo', 'Echoes deal ×1.35 damage'], ['vitality', '+1 Max Heart at full hearts']]),
  'top-banana': does([['copy', '3rd Left or Right card mirrors'], ['hit', 'Monkey Mirrors deal ×1.35 damage']]),
  'money-cannon': does([['hit', 'Deals 1 damage to the foe']], { when: 'Every coin earned in a fight' }),
  thunderhead: does([['bolts', 'Zaps every Bolt on the board'], ['ricochet', 'Fires 1 free Chain Bounce']], { set: 'bolts' }),
};

/** What a word on a card means, in one plain line. */
export const LAB_WORD_MEANINGS: Readonly<Record<LabAttrId, string>> = {
  slot_power: 'Some spots on the board add extra damage',
  links: 'Ties 2 cards together. Match one and both pop',
  blast: 'Blows up cards next to your Set',
  coins: 'Spend them in the Shop',
  fire: 'Burns other cards for damage',
  echo: 'The game makes a free extra Set for you',
  holo: 'Shiny cards that deal +15% damage each',
  board: 'How many cards you can pick from',
  laser: 'Zaps a whole fresh row of cards',
  ricochet: 'Lightning that jumps between cards',
  marks: 'Special cards that pay off when you match them',
  shields: 'Each one blocks a mistake',
  bolts: 'Grows with all-bolt Sets and powers your bolt gear',
  rainbow: 'A Set with all 3 colors',
  prism: 'A Set where nothing is the same',
  streak: 'How many fast Sets you made in a row',
  luck: 'Higher-tier items in the Shop and more Gold cards',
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

/** The bullets as plain sentences, for screen readers and text-only surfaces (ZERO "Catch:"!). */
export const labBulletsText = (b: LabBullets): string => {
  const when = b.when ?? (b.set ? LAB_SET_WORDS[b.set] : '');
  return [when, ...b.good.map(g => g.text), b.bad ? `− ${b.bad.text}` : ''].filter(Boolean).join('. ') + '.';
};
