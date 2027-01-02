/**
 * What an item or hero does, told to somebody who has never played: what to look for, what you do, what happens,
 * and any price, downside, or prerequisite.
 * Shown behind the "?" of any card (`LabItemExplain.tsx`), beside a real-engine board demo (`LabItemDemo.tsx`).
 *
 * - Friendly, crystal-clear everyday sentences. Special game words are welcome because `LabItemExplain.tsx`
 *   automatically explains every special word right below.
 * - NO tuned percentage numbers (`\d%`) that drift from the card right above it.
 * - ZERO `"Set"` / `"Sets"` (always `"Match"` / `"Matches"`).
 * - Dedicated entries for every base weapon (36), every evolution A & B (72), every relic (154, incl. 30 promoted
 *   standalone combo relics), every Shop craft (19), every Crimson Dare (6), and every Playable Hero (15) = 302 entries.
 */
import { HERO } from './heroNumbers';

const FAST_S = HERO.foxFastMs / 1000;
const FAST_4T_S = HERO.foxFast4tMs / 1000;

const WEAPONS: Readonly<Record<string, string>> = {
  // 1. Link Stone
  'link-stone': 'After each Match, colored lines tie cards on the board together. Use any linked card in a Match to pop its partner too, dealing extra damage and clearing space for new cards.',
  'link-stone:A': 'After each Match, colored lines tie cards into branching webs. Use any linked card in a Match to pop its partner and chain up to 2 Links deep, dealing bigger damage for each Link popped.',
  'link-stone:B': 'After each Match, colored lines still tie cards together. Use a linked card in a Match to pop its partner for a huge hit. Every Link you pop deals this big damage, even Links from other items.',

  // 2. Blast Powder
  'blast-powder': 'When you make a Match, cards next to it can blow up, and 3 circles add a guaranteed extra Blast on top of your regular roll. Each blasted card hurts the foe and brings a new card. The price: your Lasers deal half damage.',
  'blast-powder:A': 'When you make a Match, a whole column can blow up from top to bottom. Matching 3 circles adds a guaranteed extra Blast on top of your regular roll. After a Blast, a guaranteed Fire burns extra cards and strengthens their spots, growing stronger as you upgrade it. Your Lasers deal full damage again.',
  'blast-powder:B': 'When you make a Match, a huge Blast can blow up a card and all 8 cards around it, including corners. Matching 3 circles adds a guaranteed extra Blast on top of your regular roll. Blasts also hit harder, and your Lasers deal full damage again.',

  // 3. Flint Spark
  'flint-spark': 'When you make a Match, other cards on the board can catch fire, and 3 orange cards add a guaranteed extra Fire on top of your regular roll. Each burned card hurts the foe, brings a new card, and leaves a stronger spot for good.',
  'flint-spark:A': 'Your Matches catch fire more often, and 3 orange cards add a guaranteed extra Fire on top of your regular roll. Every Fire now burns many more cards across the board. Each burned card hurts the foe, brings a new card, and leaves a stronger spot for good.',
  'flint-spark:B': 'Your Matches can still catch fire, and 3 orange cards add a guaranteed extra Fire on top of your regular roll. Every Fire you start now deals much bigger multiplied damage, even Fires from Oil or other items. Each burned card leaves a stronger spot for good.',

  // 4. Paint Roller
  'paint-roller': 'After every Match, nearby cards change to the color of the last card you tapped, making same-color Matches easier to spot. Each painted card also gets extra damage shown in its bottom-right corner until matched or cleared.',
  'paint-roller:A': 'After every Match, more nearby cards change to the color of the last card you tapped and gain big extra damage in their bottom-right corner. Several of those painted cards also turn Holo with a purple shimmer.',
  'paint-roller:B': 'Still paints nearby cards the color of your last card with extra damage after every Match. Whenever all 3 cards in your Match are the same color, your whole Match hits much harder and those painted cards turn Holo too.',

  // 5. Falling Tiles
  'falling-tiles': 'Whenever cards leave the board, the cards above them drop down to fill the gaps. Each card that falls gains extra damage for every row it drops. Look for the plus number in its bottom-right corner, then match it.',
  'falling-tiles:A': 'Cards above empty gaps still fall down, gaining much more extra damage for every row they drop. Every card that falls also picks up bonus coins, shown by a yellow coin badge. Match a fallen card to collect both.',
  'falling-tiles:B': 'Cards above empty gaps still fall down, gaining huge extra damage for every row they drop. The farther a card falls, the bigger the plus number in its bottom-right corner grows. Match a fallen card to cash in.',

  // 6. Neat Freak
  'neat-freak': 'Keeps the board neatly sorted by color, shape, and count so matching cards sit right beside each other. Whenever your 3 matched cards touch side by side or up and down (not diagonally), your Match deals big bonus damage.',
  'neat-freak:A': 'Still keeps the board neatly sorted by color, shape, and count. When your 3 matched cards touch side by side or up and down (not diagonally), your Match deals bonus damage. Those 3 board spots also get stronger all climb.',
  'neat-freak:B': 'Still keeps the board neatly sorted by color, shape, and count so matching cards cluster together. Whenever your 3 matched cards touch side by side or up and down (not diagonally), your Match unleashes massive bonus damage.',

  // 7. Field Stone
  'field-stone': 'Your board holds extra cards on every floor (up to 18) and deals bonus damage on every Match. You do nothing to activate it: with more cards in front of you, there is almost always a Match to spot.',
  'field-stone:A': 'The board grows to 18 cards, so there is almost always a Match in sight. Every Match you make also powers up its 3 board spots for the whole climb. Watch the numbers above each spot grow.',
  'field-stone:B': 'Your board holds extra cards, and every card dealt at floor start is Sticky with a honey-drop badge showing 2. A Sticky card stays after its first Match and clears on the second. Every 3 cleared boost all damage all climb.',

  // 8. Magnet
  magnet: 'Cards on the board get a small round target badge. Match a Marked card for extra damage (matching more than one pays for each), and new targets appear afterward. The price: your Fires deal half damage.',
  'magnet:A': 'More cards on the board get a small round target badge, and the Half Fire penalty is gone. Every Marked card you use in a Match deals extra damage and fires a Laser across a whole row, then new targets appear.',
  'magnet:B': 'Cards on the board get a small round target badge, and the Half Fire penalty is gone. Each Marked card you use in a Match deals much bigger damage and gives a chance for a free Echo Match right afterward.',

  // 9. War Drum
  'war-drum': `Be quick! Make Matches under ${FAST_S} seconds (${FAST_4T_S}s on 4-trait floors; Match 1 counts). Each fast Match in a row deals more damage. Waiting longer or a mistake resets the count, and slower Matches hit less hard.`,
  'war-drum:A': `Keep moving fast! Matches under ${FAST_S} seconds (${FAST_4T_S}s on 4-trait floors; Match 1 counts) build fast-Match damage, and the slower-Match penalty is gone. Each fast Match raises Bounce chance this floor and powers up its 3 spots all climb.`,
  'war-drum:B': `Go fast and build momentum! Matches under ${FAST_S} seconds (${FAST_4T_S}s on 4-trait floors; Match 1 counts) build huge fast-Match damage, and the slower-Match penalty is gone. Each fast Match also raises your Crit chance for this floor.`,

  // 10. Keen Dagger
  'keen-dagger': 'Your Matches and board attacks can land a Crit — a lucky hit for double damage. It works on its own with no special Match needed. The price: you earn fewer coins.',
  'keen-dagger:A': 'Most of your Matches and board attacks now land as Crits for double damage, with no special Match needed. Going above full Crit chance unlocks even stronger Super Crits. You still earn fewer coins.',
  'keen-dagger:B': 'Your Matches and board attacks have a better chance to land a Crit. Every Crit now hits even harder than double damage, including Crits from your other items. You still earn fewer coins.',

  // 11. Snowball
  snowball: 'Every Match you make grows the Snowball, and it hits the foe on every Match. It keeps its size from floor to floor all climb. Be careful: a wrong pick without a Shield melts half of it away!',
  'snowball:A': 'Every Match you make grows this rolling hit faster, and it strikes on every Match all climb. On every third Match of a floor, it also fires Blasts that blow up nearby cards. A wrong pick without a Shield still melts half!',
  'snowball:B': 'Every Match you make grows this glacier hit much faster, and its multiplied hits crush the foe on every Match. It keeps its huge size from floor to floor all climb. A wrong pick without a Shield still melts half!',

  // 12. Mirror Splitter
  'mirror-splitter': 'Look for the blue Mirror badge on cards. Use a Mirror card in a Match to fire a boosted Laser across its row, and new Mirrors appear. Lasers hitting a Mirror bend across its column too. Price: Blasts deal half damage.',
  'mirror-splitter:A': 'Look for more blue Mirror badges on the board, and your Blasts deal full damage again. Use a Mirror card in a Match to fire multiple boosted Lasers at once across rows and columns. Lasers hitting other Mirrors bend too!',
  'mirror-splitter:B': 'Look for the blue Mirror badge on cards, and your Blasts deal full damage again. Use a Mirror card in a Match to fire a multiplied Laser across its row and turn remaining cards shiny Holo. Bent Lasers hit just as hard.',

  // 13. Oil Canister
  'oil-canister': 'Look for the black oil drop on cards. Use an Oil card in a Match and its whole row burns with boosted Fire, along with other Oil cards. Burned cards strengthen their spots. Price: Lasers deal half damage.',
  'oil-canister:A': 'Look for more black oil drops on the board, and your Lasers deal full damage again. Use an Oil card in a Match to burn its whole row and other Oil cards with boosted Oil Fire. Burned cards strengthen their spots and come back orange.',
  'oil-canister:B': 'Look for the black oil drop on cards, and your Lasers deal full damage again. Match or burn an Oil card to light its row and other Oil cards for multiplied Fire damage. Burned cards strengthen their spots and fire free Blasts.',

  // 14. Mirror Shard
  'mirror-shard': 'Look for the Again tab over the 3 spots from your last Match. Use one of those spots in your next Match, and that spot gets permanently stronger for all future Matches on this climb. The number above a spot shows its bonus.',
  'mirror-shard:A': 'Look for the Again tab over the 3 spots from your last Match. Use one of those spots in your next Match, and every spot in its whole row gets permanently stronger for the whole climb. Watch the numbers above those spots grow.',
  'mirror-shard:B': 'Look for the Again tab over the 3 spots from your last Match. Use one of those spots in your next Match to forge a huge permanent damage boost onto that single spot for the whole climb. The number above shows its bonus.',

  // 15. Prismatic Ray
  'prismatic-ray': 'Whenever you make a Match, a Laser can zap a whole row of cards, hurting the foe for every card it clears. Make a Rainbow Match — one orange, one blue, and one purple card — to fire a guaranteed extra Laser on top of your regular roll.',
  'prismatic-ray:A': 'Every Laser you fire — from this weapon or anything else — hits harder and zaps both a row and a column in a cross. Any Match can fire a Laser, and a Rainbow Match adds a guaranteed extra Laser on top of your regular roll.',
  'prismatic-ray:B': 'Every Laser you fire — from this weapon or anything else — deals multiplied damage across a whole row of cards. Any Match can fire a Laser, and a Rainbow Match (all 3 colors) adds a guaranteed extra Laser on top of your regular roll.',

  // 16. Chaos Shard
  'chaos-shard': 'When you make a Match, lightning can jump across random cards on the board. Every card it hits hurts the foe, and new cards take their place.',
  'chaos-shard:A': 'When you make a Match, lightning can jump across more random cards on the board. Every card it hits hurts the foe, and each Bounce turns cards on the board shiny Holo for extra damage.',
  'chaos-shard:B': 'When you make a Match, lightning jumps across cards on the board more often, and every Bounce deals multiplied damage. Every card it hits hurts the foe, and new cards take their place.',

  // 17. Rally Horn
  'rally-horn': 'A bolt is the lightning shape on cards. Every floor starts with extra bolt cards on the board. Make a Match of 3 bolts to deal Bolt damage, bring fresh bolts back, and grow Bolt damage all climb. Overlapping bolt refills use your highest count.',
  'rally-horn:A': 'A bolt is the lightning shape on cards, and every floor starts with extra bolts. Make a Match of 3 bolts to deal Bolt damage and grow it much faster all climb. Fresh bolts return (using your highest refill count), plus free Lasers zap rows.',
  'rally-horn:B': 'A bolt is the lightning shape on cards, and every floor starts with extra bolts. Make a Match of 3 bolts to grow Bolt damage all climb and multiply damage from all Bolt effects. Fresh bolts return (using your highest refill count), plus free Lasers.',

  // 18. Piñata
  pinata: 'Look for the card with the Piñata badge. Use it in a Match and it stays on the board, cracked for a small hit. Match it a second time and it bursts for huge damage and coins, then a new Piñata hangs on the board.',
  'pinata:A': 'Look for the card with the Piñata badge. Match it once to crack it, then match it again to break it open. Breaking it pays much more damage and coins, turns every card around that spot shiny Holo, and hangs a new Piñata.',
  'pinata:B': 'Two Piñatas hang on the board at once. You can still match one twice to break it for damage and coins. Even better: use both Piñatas in the same Match to burst both right away and wipe the whole board for huge damage!',

  // 19. Greedy Chest
  'greedy-chest': 'One Chest sits on a card each floor. Leave it alone and it fills up with damage and coins after every Match you make. Use its card in a Match to open it — the longer you wait, the bigger the payout.',
  'greedy-chest:A': 'A Chest sits on one card and fills up with damage and coins after every Match you leave it alone. Match its card to open it, and multiple new Chests appear on the board so you can keep chaining vaults (up to 4 at once).',
  'greedy-chest:B': 'A Chest sits on one card. Every Match you make without it doubles the damage and coins inside, so waiting just a few Matches builds a huge hoard. Match its card to claim it, and a new Chest appears on the board.',

  // 20. Aegis Ward
  'aegis-ward': 'You start every floor with Shields (up to 8). Each Shield blocks a hit for you — from a wrong pick, trap, or foe — so you keep your hearts. While you hold Shields, every Match hits harder, at the cost of fewer Crits.',
  'aegis-ward:A': 'You start every floor with more Shields, and every third Match you make adds Shields (up to 8). Each Shield blocks a hit for you and makes every Match hit harder, with no Crit penalty.',
  'aegis-ward:B': 'You start every floor with more Shields, and every Match hits harder for each Shield you hold. On every third Match you make, every Shield you still have fires a Blast that blows up nearby cards, with no Crit penalty.',

  // 21. Trash Compactor
  'trash-compactor': 'The board shrinks by 3 cards, so there are fewer cards to choose from. In return, every Match hits harder and gets a better chance to Blast nearby cards.',
  'trash-compactor:A': 'The board stays 3 cards smaller, so you have fewer cards to pick from. Every Match hits much harder, keeps its extra Blast chance, and every few Matches wipes the whole board for big damage.',
  'trash-compactor:B': 'Crushes the board down to just 6 cards, even if you own items that grow the board. In return, you keep the base Match damage and Blast chance, and everything you do hits much harder.',

  // 22. Crossbow Sight
  'crossbow-sight': 'Cards on the board get a target Mark. Use any Marked card in a Match and that Match is always a Crit with bonus damage, then another card on the board gets a Mark.',
  'crossbow-sight:A': 'More cards on the board get target Marks. Match any Marked card for a guaranteed super-strong Crit, and 2 more cards on the board get Marks so you can keep chaining Crits.',
  'crossbow-sight:B': 'Cards on the board get target Marks. Match any Marked card for a guaranteed Crit with bonus damage, Mark another card, and fire free Lasers across rows for every Marked card in your Match.',

  // 23. Bowling Ball
  'bowling-ball': 'Look at where your 3 cards sit on the board. If 2 of them share a row or column, the whole line is cleared for extra damage. Putting all 3 in one line deals a big Strike hit. The price: Echoes deal half damage.',
  'bowling-ball:A': 'Matching 2 cards in a row or column clears that whole line for extra damage, and all 3 in one line deals a big Strike hit. Every spot in that line permanently gains extra damage all climb, and your Echo penalty is gone.',
  'bowling-ball:B': 'When 2 or 3 cards in your Match share a row or column, that whole line is cleared for multiplied Bowling Ball damage. Putting all 3 in one line delivers a massive Strike hit, and your Echo penalty is gone.',

  // 24. Card Lasso
  'card-lasso': 'Pick 3 cards spread far apart on the board. Every card sitting inside the rectangle between your 3 cards is caught in the lasso and deals extra damage to the foe. The price: your Fires deal half damage.',
  'card-lasso:A': 'Pick 3 cards spread far apart. Every card caught inside the rectangle between them deals big damage right away and gets extra damage on the card. Match those powered-up cards later to cash it in, with no Fire penalty.',
  'card-lasso:B': 'Pick 3 cards spread far apart. Every card caught inside the rectangle between them deals much heavier damage to the foe — making wide Matches hit like a truck, with no Fire penalty.',

  // 25. Twin Seed
  'twin-seed': 'Some new cards arrive as twins — exact copies of cards already on the board. Whenever you make a Match, any matching twin on the board pops too and hurts the foe. The price: Rainbows hit less hard.',
  'twin-seed:A': 'Many more new cards arrive as twins on the board. Whenever your Match pops a twin, it hits harder and boosts your chance of a free Echo Match right afterward. Rainbows deal full damage again.',
  'twin-seed:B': 'Some new cards arrive as twins on the board. Whenever your Match pops a twin, it hits the foe for huge bonus damage. Rainbows deal full damage again.',

  // 26. Golden Goose
  'golden-goose': 'A golden Egg lies on one card. Leave it alone! Every Match you make without it hurts the foe and turns other cards Holo or Gold. Match its card and the Egg breaks until the next floor.',
  'golden-goose:A': 'A golden Egg lies on one card. Leave it alone! Every Match you make without it hits harder and turns other cards both Holo and Gold. Match its card and the Egg still breaks until the next floor.',
  'golden-goose:B': 'A golden Egg lies on one card. Leave it alone and it stores more damage with every Match you make. Match its card to burst all that stored damage at once, then a new Egg is laid.',

  // 27. Clone Mirror
  'clone-mirror': 'After each Match, there is a chance to permanently add copies of the third card you tapped into your deck. Every copy keeps all effects on that card, like Holo, Gold, Marks, Oil, or bonus damage. Tap your best card last to fill your deck with copies all climb.',
  'clone-mirror:A': 'Your Matches have a higher chance to permanently copy the third card you tapped into your deck, adding even more copies each time. Every copy keeps all effects on that card and also turns Holo with permanent bonus damage. Copying an already powered card stacks its bonus higher all climb.',
  'clone-mirror:B': 'Keeps the chance to permanently add copies of your third card to your deck with all its effects. Whenever you match three identical cards, that Match deals multiplied damage and is guaranteed to copy your third card into your deck. Build up copies early, then cash in with huge identical Matches.',

  // 28. Proximity Mine
  'proximity-mine': 'Mines lie on some cards. Use one in a Match and all the cards around it blow up for boosted damage, then new Mines appear. The price: Bounces deal half damage.',
  'proximity-mine:A': 'More Mines lie on the board, and your Bounces deal full damage again. Match a Mine to blow up all the cards around it, and any other Mine caught in any Blast blows up too in a chain reaction.',
  'proximity-mine:B': 'Mines lie on some cards, and your Bounces deal full damage again. Match one to blast all the cards around it for much more damage, and every spot the blast hits grows stronger for the whole climb.',

  // 29. Bonsai Sapling
  'bonsai-sapling': 'A small tree grows on one card. Leave it alone until its counter is full, then use it in a Match to hit harder for the whole climb. Matching it too early gives nothing.',
  'bonsai-sapling:A': 'A small tree grows faster on one card. Leave it alone until its counter is full, then match it for a bigger climb-long damage boost and a new tree right away. Matching it too early gives nothing and no new tree.',
  'bonsai-sapling:B': 'A small tree grows on one card. Leave it alone until its counter is full, then match it for a huge climb-long damage boost and a pile of coins. Matching it too early gives nothing.',

  // 30. Wild Card
  'wild-card': 'Now and then a new card arrives as a Wild card that fits into any Match. Using it gives bonus damage and adds time to your clock, but the whole Match deals half damage.',
  'wild-card:A': 'Each floor starts with a card that has one wild trait, and more arrive as you play. For that trait it matches anything, deals full damage, and still adds bonus damage and time to your clock.',
  'wild-card:B': 'Now and then a new card is Wild and fits into any Match. Using it still deals half damage, but pays bonus coins, damage, and time — and multiplies your next non-Wild Match.',

  // 31. Echo Stone
  'echo-stone': 'After your Match, the game can make an extra Match for you, for free. That is an Echo, and it hits extra hard. The price: Matches you make yourself hit less hard.',
  'echo-stone:A': 'After your Match, the game often makes a free extra Match — an Echo — that hits extra hard. Each Echo also turns several board cards Holo, and your own Matches no longer pay a damage penalty.',
  'echo-stone:B': 'After your Match, your base Echo chance can fire a free Echo Match with extra and multiplied damage. Every Match you make also raises your Echo chance for the rest of this floor, with no damage penalty.',

  // 32. Prism Compass
  'prism-compass': 'Make a Match where nothing is the same: every active trait is different on all 3 cards. Each time you do, Lasers and Blasts happen more often for the whole climb.',
  'prism-compass:A': 'Make a Match where nothing is the same: every active trait is different on all 3 cards. Each time you do, Lasers, Blasts, and free Echo Matches happen more often for the whole climb.',
  'prism-compass:B': 'Make a Match where nothing is the same: every active trait is different on all 3 cards. It fires a barrage of Lasers and Blasts right away, and makes Lasers and Blasts happen much more often all climb.',

  // 33. Overvolt Coil
  'overvolt-coil': 'A bolt is one of the 3 shapes. Make a Match of 3 bolts for extra damage. Fresh bolt cards then return onto the board (using your highest bolt-refill count), so you can keep chaining bolt Matches.',
  'overvolt-coil:A': 'A bolt is one of the 3 shapes. Make a Match of 3 bolts for bigger damage and fresh bolts on the board (using your highest bolt-refill count). It also turns cards in your deck into bolts for good.',
  'overvolt-coil:B': 'A bolt is one of the 3 shapes. Make a Match of 3 bolts for a huge burst of damage. Fresh bolt cards then return onto the board (using your highest bolt-refill count), so you can keep chaining them.',

  // 34. Sniper Lens
  'sniper-lens': 'A Crit is a lucky hit that deals double damage. Every Crit makes one of your spots stronger for good — the number above a spot shows its bonus. The price: Blasts hit only half as hard.',
  'sniper-lens:A': 'A Crit is a lucky hit that deals double damage. Every Crit makes all 3 spots you matched stronger for good — watch the numbers above those spots grow, with no Blast penalty.',
  'sniper-lens:B': 'A Crit is a lucky hit, and now your Crits happen far more often and hit much harder than normal. Every Crit also makes one spot stronger for good, with no Blast penalty.',

  // 35. Understudy
  understudy: 'It copies the weapon on its left and adds bonus damage. Put your best weapon to its left — in the first slot, it does nothing. You can reorder weapons on the Build page.',
  'understudy:A': 'It copies both the weapon on its left and the weapon on its right, plus adds bonus damage. Put it between your two best weapons — you can reorder weapons on the Build page.',
  'understudy:B': 'It copies the weapon on its left multiple times and raises your Crit chance. Put your best weapon to its left on the Build page.',

  // 36. World Brush
  'world-brush': 'Now and then, a Match paints the whole board the color of the last card you tapped and deals bonus damage on that Match. After that, every card shares one color, so scanning is much easier.',
  'world-brush:A': 'Often, a Match paints the whole board the color of the last card you tapped. When it does, it also deals big extra damage on that Match and turns several board cards Holo.',
  'world-brush:B': 'Often, a Match paints the whole board the color of the last card you tapped. When it does, it also deals huge extra damage on that Match and turns several board cards Gold for double coins.',
};

const RELICS: Readonly<Record<string, string>> = {
  // Tier 1
  'lucky-clover': 'More Luck brings rarer items in the Shop, more cards with bonus coins, and more Hidden Chests on floors. The price: everything you do hits a little less hard.',
  'copper-coil': 'Your Blasts hit harder for every Blast weapon and item you hold, including Copper Fuse itself. Without something that makes Blasts, it does nothing.',
  'prism-shard': 'Your Lasers hit harder for every Laser weapon and item you hold, including Prism Lens itself. Without a Laser source, it does nothing. The price: your Fires deal half damage.',
  'bouncer-pin': 'Your Bounces hit harder for every Bounce weapon and item you hold, including Bouncer Pin itself. Without something that makes Bounces, it does nothing.',
  'gilded-tethers': 'Every Match pays coins for each Link sitting on the board. Links are the colored lines tying two cards together. You need something that makes Links.',
  'pyro-mint': 'Every time a Fire burns cards, you get coins. You need a hero, weapon, item, or Oil card that starts Fires.',
  'speed-sparks': `Every quick Match under ${FAST_S} seconds (${FAST_4T_S} seconds on 4-trait floors; Match 1 always counts) makes cards more likely to catch fire. Each one adds more Fire chance until this floor ends, so start fast.`,
  'holo-mint': 'Shiny cards with sparkles are Holo. Match one to earn coins, once per Match. You need something that makes Holo cards.',
  'shield-mint': 'While you have all your hearts, every second Match gives you a Shield, up to 8. Each Shield blocks your next heart loss.',
  'sticky-shrapnel': 'A Sticky card (or Piñata) stays on the board after its first Match. When its final hit clears it, nearby cards blow up in a free Blast. You need something that makes Sticky cards or Piñatas.',
  'sharp-whetstone': 'Your Matches and board attacks can land a Crit, a lucky hit for double damage. It works on its own. The price: less Luck in the Shop and on the board.',
  'medic-pouch': 'Keep making Matches on a floor and you heal a heart again and again. It cannot take you past full hearts. The price: you hit a little less hard.',
  'coupon-clip': 'Everything in the Shop costs less, and so does a new Roll. The earlier you buy it, the more you save.',
  'clarity-lens': 'Every third Match on floors with 3 or more traits, one trait turns off for 2 Matches while keeping that floor trait bonus. All cards match in that trait, so scanning is easier. The price: every Match hits less hard.',
  'mark-spread': 'Use a Marked card in a Match, and more cards on the board get targets. You need something that puts the first Marks there.',
  'bounty-mint': 'Every Marked card you use in a Match pays coins. You need something that puts Marks on cards.',
  'static-mint': 'A bolt is one of the 3 shapes. A Match of 3 bolts pays coins, deals your Bolt damage, and grows Bolt damage for the whole climb.',
  'hot-spot': 'Look at the spot marked Hot in the middle of the board. Every Match that uses it makes it stronger for good. The number above it shows how strong.',
  'twin-mint': 'Make a Match of 3 cards that look the exact same. It pays coins and turns other cards on the board Holo for this fight.',

  // Tier 2
  'rainbow-focus': 'A Rainbow is a Match with all 3 colors: orange, blue, and purple. It hits much harder now. But every other Match hits only half as hard, so look for 3 colors.',
  'volt-purist': 'A bolt is one of the 3 shapes. A Match of 3 bolts hits much harder now. Every other Match hits only half as hard, so look for 3 bolts.',
  'loaded-dice': 'Much more Luck: rarer items in the Shop, more cards with bonus coins, and more Hidden Chests. Buying it permanently removes one max heart for the whole climb, and you cannot heal it back.',
  'heavy-purse': 'Every Match deals extra damage based on the coins in your purse right now. Spending coins in the Shop lowers the bonus, so think twice before you spend.',
  'holo-fuse': 'Some cards shine: they are Holo. Use a Holo card in a Match and the cards next to it blow up in a free Blast, once per Match. You need something that makes cards Holo.',
  'cramped-dynamite': 'Blasts come more often, and both Blasts and Fires hit much harder. But the board is smaller, so there are fewer cards to choose from.',
  'laser-mint': 'Every time a Laser fires, you get coins. You need a hero, weapon, item, or Prism card that fires Lasers.',
  'rainbow-mint': 'A Rainbow is a Match with all 3 colors: orange, blue, and purple. Every Rainbow pays you coins.',
  'crit-shrapnel': 'A Crit is a lucky hit that deals double damage. You get more of them, and every second Crit blows up nearby cards. The price: your Bounces deal half damage.',
  'overheal-cannon': 'When something heals you and your hearts are already full, the cards next to your Match blow up in a free Blast. Healing is never wasted. You need something that heals.',
  'link-mender': 'Links are the lines that tie two cards together. Make one Match that pops 2 or more Links and you get a heart back. You need something that makes Links.',
  'devils-bargain': 'Every Match hits harder, plus extra damage for every heart you are missing or have spent from your starting total. Buying it permanently removes one max heart for the climb, which counts right away.',
  'piggy-bank': 'Keep some coins when you leave the Shop. At the start of each new floor, you earn extra coins on top of what you saved, up to a limit.',
  'lucky-bunny': 'In the Shop, Roll puts new cards on the shelves. Now you get more free Rolls right away and in every Shop after, so you can hunt for the cards you want.',
  'bone-dice': 'Press Roll in the Shop for new cards, and you hit harder for the whole climb. Even free Rolls cost a heart, and you cannot Roll on your last heart, though you can heal those hearts back.',
  'cursed-hook': 'Tap Lock on a card in the Shop and beat the next floor first. In the next Shop, that locked card costs less, and buying it makes you hit harder for the whole climb.',
  'treasure-map': 'A golden Treasure Chest hides behind a card more often. Clear that card in a Match or with any hit to grab it, and open it after the floor for bonus coins too.',
  'flawless-crystal': 'Every Match you make hits a little harder for the rest of this floor, as long as you make no mistake. One wrong pick without a Shield, and the bonus starts over.',
  'tardigrade-shell': 'You start every floor with a Shield that blocks the first hit. In return, a spiky trap card joins your deck for good: matching it costs a heart or Shield.',
  'glass-lance': 'A Crit is a lucky hit that deals double damage. You get more Crits, and the first Crit on each Match also fires a Laser across a row. Buying it permanently removes one max heart for the whole climb.',
  'heart-siphon': 'A Crit is a lucky hit that deals double damage. This gives you more Crits, and every third Crit on a floor heals a missing heart.',
  'bingo-card': 'Every spot you use gets a red dot. Fill a row, column, or diagonal to clear that line for big damage. Each Bingo makes future Bingos hit even harder for the whole climb.',
  'piggy-nest': 'A coin Nest sits on one card each floor. Leave it alone and it pays more coins after every Match. Use its card in a Match for triple coins, then a new Nest appears next floor.',
  'prism-chrysalis': 'New Chrysalis cards join your deck. Leave one on the board until it is fully grown, then use it in a Match for triple damage. The price: your Fires deal half damage.',
  'amber-hammer': 'A Sticky card (or Piñata) stays on the board after its first Match. When its final hit clears it, the foe takes a big hit. You need something that makes Sticky cards or Piñatas.',
  'double-dip-sap': 'A Sticky card (or Piñata) stays on the board to be matched again. Sticky cards and Piñatas start with one extra Match, and each Match with one pays damage and coins. You need something that makes Sticky cards or Piñatas.',
  'smelt-hammer': 'A Steel card cannot be matched and boosts your damage while on the board. Blow it up with a Blast for a huge hit and coins, losing it from your deck. You need Steel cards and a Blast source.',
  'ascending-ladder': 'Make three Matches in a row: first 1 trait differs, then 2, then 3 or more. Each time you finish the ladder, you hit harder for the whole climb. Needs at least 3 active traits.',
  'color-waltz': 'Make three same-color Matches in a row: orange, then blue, then purple. Rainbow Matches pause your count without breaking it. Each time you finish, you hit much harder for the whole climb.',
  'shape-carousel': 'Make three same-shape Matches in a row: circles, then triangles, then bolts. Matches with all 3 shapes pause your count without breaking it. Each time you finish, you hit harder for the whole climb.',
  'clean-floor': 'Beat a floor with zero wrong picks and zero Hints. Each time you do, you get a Hint and hit harder for the whole climb. Full Hints pay coins and extra damage instead. Buying it permanently removes one max heart.',
  'super-ball': 'When a Bounce jumps over the board, it hits harder and reaches more cards. You need a Bounce weapon or item. The price: your Blasts deal half damage.',
  'power-nap': 'Do not hurry. Wait 4 seconds before you make your Match: it is always a Crit, a lucky hit, and adds time to the clock. Matches made sooner hit less hard.',
  'lightning-tail': `Be quick! Find a Match under ${FAST_S} seconds (${FAST_4T_S}s on 4-trait floors; Match 1 counts). It gives you a second back and raises your chance for a free Echo Match. Slower Matches hit less hard.`,
  'marked-column': 'Use a Marked card with a target in a Match, and its whole column blows up from top to bottom. You need something that puts Marks on cards.',
  'target-surge': 'Make a Match with 2 or more Marked cards that have a target. Each time, you hit harder for the whole climb. You need something that puts Marks on cards.',
  'candy-cannon': 'A Sticky card (or Piñata) stays on the board after its first Match. Each time you clear one, you hit harder for the whole climb. You need something that makes Sticky cards or Piñatas.',
  'arc-conductor': 'A bolt is one of the 3 shapes. A Match of 3 bolts hits harder, sends a free Bounce over the board, and brings new bolt cards.',
  'pressure-cooker': 'You hit harder for each card fewer than twelve on the board. On a normal 12-card board it does nothing, so pair it with something that makes the board smaller.',
  'mirror-echo': 'Make a Match of 3 cards that look the exact same. It hits harder, and the game makes a free Echo Match for you. Rainbows with all 3 colors hit less hard.',

  // Tier 3
  'powder-purse': 'The more coins you earn on this climb, the more often nearby cards blow up in Blasts. Spending coins still counts. The price: your Lasers deal half damage.',
  'coin-beam': 'The more coins you earn on this climb, the more often a Laser fires across a row. Spending coins still counts. The price: your Blasts deal half damage.',
  'gilded-ember': 'The more coins you earn on this climb, the more often cards catch fire. Spending coins still counts. The price: your Bounces deal half damage.',
  'golden-catalyst': 'The more coins you earn on this climb, the higher your Echo chance grows so the game makes free extra Matches more often. Spending coins still counts. The price: fewer Crits.',
  'optic-focus': 'Your Lasers deal more damage for every Laser weapon and item you own, including Optic Focus itself. You need a hero, weapon, item, or Prism card that fires Lasers.',
  'inferno-core': 'Your Fires deal more damage for every Fire weapon and item you own, including Inferno Core itself. You need a hero, weapon, item, or Oil card that starts Fires.',
  'shrapnel-loom': 'When Blasts blow up cards, two cards on the board get tied together with a Link — a colored line between them. Match either linked card and both pop. You need a Blast source.',
  'volatile-tethers': 'Links are the colored lines that tie two cards together. Pop 2 or more Links in one Match to fire a free Echo — an extra Match the game makes for you. You need a Link source.',
  'smelters-echo': 'Every card burned by Fire counts toward raising your Echo chance for the whole climb, so the game makes free extra Matches more often. You need something that starts Fires.',
  'echo-mint': 'An Echo is a free extra Match that the game makes for you. Every Echo pays bonus coins. You need a hero, weapon, or item that makes Echoes.',
  'midas-debt': 'You earn way more coins from Matches and cleared floors, so you can buy much more in the Shop. The price: all your hits deal less damage for the rest of the climb.',
  'pinball-bombs': 'A Bounce is lightning that jumps from card to card. Every 3 cards your Bounces hit, a free Blast blows up nearby cards too. You need a weapon or item that makes Bounces.',
  'razor-links': 'Links are the colored lines that tie two cards together. Each Link sitting on the board raises your Crit chance, so let them pile up. You need a Link source. The price: Lasers deal half damage.',
  'unique-purist': 'Make a Match where nothing is the same: every active trait is different on all 3 cards. That Match hits much harder, while all other Matches hit a little less hard.',
  'crit-echo': 'You get more Crits, which are lucky hits for double damage. Each Crit makes the game more likely to fire a free Echo Match for the rest of this floor. The price: Lasers deal half damage.',
  'phoenix-feather': 'When you lose your last heart, you stay in the fight with one heart left. The whole board is wiped for damage and new cards are dealt. It works once on every floor.',
  'dread-banner': 'You earn more coins, and every floor before the Boss hides a Treasure Chest behind a glowing card. Clear that card to claim it after the fight. The price: foes have more health.',
  'silver-bullet': 'All your damage hits harder against the foes that matter most: the Elites and the Boss at the top. Against regular foes, you hit a little less hard.',
  'duplicator-mirror': 'Buy this first. The next stackable item, deck upgrade, or weapon under level 4 arrives doubled (new weapons start at level 2, upgrades jump 2 levels). If an item cannot stack, it waits for the next one.',
  'trait-sculptor': 'Make a Match where all 3 cards share a trait, like the same color or shape. New cards are pulled from your deck with that same trait, so matching and upgraded cards show up more often.',
  'prism-veil': 'Every Match pays extra coins for the rest of your climb. The price lasts only one fight: on the next floor, one extra trait counts, so Matches are harder to find there.',
  'miracle-fertilizer': 'Some weapons and items put a growing card on the board, like a Chest, Tree, Egg, Nest, or Chrysalis. Now every growing card powers up twice as fast while left alone. You need one first.',
  'harvest-scythe': 'When you match a grown Chest, Tree, Nest, Chrysalis, or Golden Motherlode Egg, it pays much more and a new one starts growing. You need one of those growing items first. Buying it permanently removes one max heart.',
  'kintsugi-gold': 'Glass cards deal double damage when you match them, but they can break and leave your deck. Each Glass card that breaks makes all your hits stronger all climb. Make Glass cards in the Shop.',
  'slim-deck-blade': 'Your deck starts with 81 cards, and a smaller deck hits harder. Every card below 81 — from removing cards in the Shop or breaking Glass — boosts all your damage. Check your Deck page.',
  'count-cadence': 'Count how many shapes are on each card. Make a Match of all 1s, then all 2s, then all 3s in a row — that last Match scores 3 times! A 1-2-3 Match pauses without breaking your chain.',
  'chameleon-crown': 'A Rainbow is a Match with all 3 colors: orange, blue, and purple. Make 4 Rainbows in a row (carrying across floors) for a Hint and big climb-long damage. Same-color Matches deal less damage.',
  'living-mountain': 'The numbers above the cards show each spot bonus, and a stacked stone cairn icon sits on the spot tab with your biggest damage number. Use that spot in your Match and its spot damage counts twice. Tied spots all count!',
  'iron-bamboo': 'The first 2 weapons on the left of your belt do their thing twice. Put your strongest weapons in spots 1 and 2 — you can reorder weapons anytime on the Build page.',
  'fourth-beat': 'Count your Matches on each floor: 1, 2, 3, 4! Every 4th Match is always a Crit for double damage, and all your weapons fire 3 times. The count starts fresh on each new floor.',
  'nine-lives': 'If a mistake or foe takes your last heart, you stay in the fight with 1 heart and deal double damage for the rest of that floor. Works once per floor (cannot save from timeout).',
  'golden-bone': 'Every second Match on a floor permanently turns one of your matched cards Holo and Gold in your deck. Whenever that card comes back, it hits harder (Holo) and pays double coins (Gold).',
  'eternal-flame': 'Every Fire on a floor counts toward 4 (you need something that starts Fires). On every 4th Fire, the whole board burns at once and strengthens every spot! The price: Blasts deal half damage.',
  'black-market': 'Starting next Shop, one card on the first shelf costs zero coins — look for the green Free tag. Grab or Lock it before you Roll, since Rolling does not add another free card.',
  'mark-dominion': 'Every Mark sitting on the board boosts all your damage, including Piñatas, Mines, Chests, and Marks inside your Match. Leave Marks out to stack hits (needs a Mark source). Price: Echoes deal half damage.',
  'tar-detonator': 'Every second Match turns 2 cards Sticky for this floor: they stay after one hit and clear on the second. Whenever you clear any Sticky card or Piñata, a free Blast blows up nearby cards.',
  'lightning-rod': 'Match a Marked card and every bolt card on the board gets zapped for your Bolt damage — and your Bolt damage grows permanently all climb. A bolt is one of the 3 shapes; needs a Mark source.',
  'storm-capacitor': 'A bolt is one of the 3 shapes. When you make a Match of 3 bolts, all Bolt damage from your weapons and items hits twice as hard, and a free Laser zaps a whole row.',
  'kinetic-coil': 'Every time a Bounce jumps across the board, future Bounces hit harder for the whole climb and you earn extra coins. You need a Bounce weapon or item. The price: Echoes deal half damage.',
  'bulwark-bash': 'You start every floor with a Shield. Whenever you hold 3 or more Shields, all your damage is doubled — pair with another Shield item to reach 3. Taking any hit blocks heart loss but breaks all Shields.',
  'blood-pact': 'For every heart you are below 8, all your damage and Crit chance go up. Both missing hearts and spent max hearts count, so playing under 8 hearts hits much harder if you can handle the risk.',
  'tempo-engine': `Find a Match under ${FAST_S} seconds (${FAST_4T_S}s on 4-trait floors; Match 1 counts) to add time to the clock. You can gain up to 15 extra seconds per floor, never past the starting clock. Slower Matches hit less hard.`,
  'gilded-deck': 'Every permanently upgraded card in your deck — like Holo, Gold, Glass, Steel, Sticky, Wild, Replay, or stamped cards — boosts all your damage all climb. Check your Deck page to see them.',

  // Tier 4
  'pure-optics-rig': 'As long as you own a weapon or item that fires Lasers, every Match fires a free Laser and all your Lasers deal more than double damage. In return, Blasts and Fires are turned off all climb.',
  'glass-furnace': 'Every Match, weapon, and item hits much harder for the rest of the climb. Buying it permanently removes 3 of your max hearts, so you cannot heal them back and have less room for mistakes.',
  'bolt-surge': 'Some weapons and items grow your Bolt damage over the climb. The more Bolt damage you build up, the more often Blasts and free Echo Matches happen on every floor.',
  'unique-snowball': 'Make a Match where nothing is the same: every active trait is different on all 3 cards. Each time, Blasts hit much harder all climb (pair with a Blast source). In return, your board holds fewer cards.',
  'jackpot-crown': 'Gives you Luck right away, bringing rarer Shop items, more coin cards, and more Hidden Chests. Your Luck also makes Lasers and Blasts happen more often. Buying it permanently removes 2 max hearts.',
  'chroma-supernova': 'A Rainbow is a Match with all 3 colors: orange, blue, and purple. Every Rainbow fires 3 free Lasers and 3 free Blasts right away. In return, single-color Matches deal less damage.',
  'omega-anvil': 'The numbers above the cards show each board spot bonus. With Titan Anvil, every spot you match counts more than 3 times as much. Pair it with weapons or Shop forges that add spot damage.',
  'executioners-crown': 'A Crit is a lucky hit that normally deals double damage. You get Crits more often, and every Crit now deals twice as much as before. Buying it permanently removes 4 of your max hearts.',
  'immortal-bloom': 'Permanently adds one max heart and fills it right away. While all your hearts are full, Crits and free Echo Matches happen much more often. If you take a hit, heal back to full to turn it back on!',
  'chain-reaction': 'An Echo is a free extra Match the game plays for you. Normally up to 2 Echoes can chain; now up to 3 can chain, and every Echo raises Echo chance all climb. You need something that makes Echoes. In return, all damage is lower.',
  'master-anvil': 'Pick one of your unevolved weapons and choose between its 2 evolved forms right away, keeping all of its upgrade levels for the rest of the climb.',
  'five-star-genius': 'Make Matches where every active trait is different on all 3 cards. Do 3 in a row (carrying across floors) for a Hint and permanent climb damage, then start the next 3! Hinted or full Wild Matches pause your count, while other Matches reset it.',
  'northern-lights': 'All your Lasers hit harder for the whole climb. On top of that, every Rainbow (a Match with orange, blue, and purple) fires a free Laser across a row, even with no Laser weapon.',
  'high-tide': 'An Echo is a free extra Match the game makes for you. Every Echo weapon and item you own — including High Tide itself — makes all your Echoes hit harder all climb. You need an Echo source.',
  'top-banana': 'Pay attention to the 3rd card you tap in a Match. If it sits in the left or right column, the card straight across from it in the same row pops too for double damage. Middle column cards do nothing.',
  'money-cannon': 'Every time you earn enough coins during a fight, the cannon hits the foe for heavy damage — and you still keep all your coins! Leftover coins carry across Matches in the same fight.',
  thunderhead: 'A bolt is one of the 3 shapes. Match 3 bolts to zap every other bolt on the board for Bolt damage, plus fire a free Bounce that jumps across random cards!',
  'chain-bounty': 'Match 2 or more Marked cards (cards with a target) in one Match. Every other Mark on the board pops for bonus damage too, and you get a free Echo Match. You need a Mark source.',
  'confetti-nova': 'A Sticky card stays after its first Match and clears on its last hit (Piñatas count too). Whenever you clear one, 2 board cards turn Holo in your deck for the whole climb. You need a Sticky source.',
  'ricochet-prism': 'Every time a Bounce jumps across cards, it deals double damage and also fires a free Laser across a row. You need a weapon or item that makes Bounces.',
  'web-conductor': 'Links are the lines that tie two cards together. When your Match pops a Link, the whole Match chain hits much harder and fires a free Bounce across random cards. You need a Link source.',
  'aegis-nova': 'You start every floor with a Shield that blocks a heart loss. Each Shield you hold raises your chance for a free Echo Match (up to 8 Shields; losing Shields lowers it). Price: Crits happen less often.',

  // Promoted Standalone Combo Relics (30 relics!)
  'union-gilded-dragon': 'Every Match deals extra damage and turns 2 board cards shiny Holo for bonus damage when matched. The price: your Fires deal half damage.',
  'union-nova-cannon': 'Every time a Laser fires, cards next to it blow up in a free Blast (up to 3 in one Match). You need a weapon or item that fires Lasers.',
  'union-accordion-grid': 'Every Match hits harder and makes the 3 board spots you used stronger for the rest of the climb. The price: your Echoes deal half damage.',
  'union-twin-kaleidoscope': 'Every Match deals extra damage and copies the 3rd card you tapped onto 2 other spots on the board. Cards that look the same make easy Identical Matches.',
  'union-arc-pinball': 'A bolt is one of the 3 shapes. A Match of 3 bolts sends lightning bouncing for double damage and brings back 3 bolt cards so you can keep chaining.',
  'union-avalanche-peak': 'Every second Match permanently adds extra damage to all future Matches for the whole climb and blows up nearby cards in a free Blast. The price: your Lasers deal half damage.',
  'union-solar-refinery': 'Every Laser starts a double-strength Fire, and Oil spills onto 1 card after every Match. You need something that fires Lasers.',
  'union-streamer-pinata': 'After every Match, 1 more Link ties two cards together on the board. Whenever your Match pops any Links, each Link popped deals extra damage.',
  'union-sonic-boom': `Fast Matches under ${FAST_S} seconds (${FAST_4T_S}s on 4-trait floors; Match 1 counts) boost your Echo chance. Every free Echo Match puts 2 extra seconds back on your clock (up to 15 extra seconds per floor).`,
  'union-mural-master': 'Every Match paints its whole row your color and makes every spot in that row stronger for the whole climb. The price: Rainbows with all 3 colors hit less hard.',
  'union-scorched-alley': 'Every Match starts a free Fire that burns cards on the board and strengthens their spots for good. The price: your Lasers deal half damage.',
  'union-bounty-corral': 'After every Match, 2 more cards on the board get a target Mark. Use any Marked card in a Match for extra damage per Mark matched.',
  'union-deadeye-scope': 'Use any card with a target Mark in a Match for extra damage (more for multiple Marks) and permanently strengthen all 3 board spots you used. You need a Mark source.',
  'union-ironwood-grove': 'Watch the spots marked Again from your last Match. Reuse one in your next Match to make all 3 spots stronger for the whole climb and grow every growing card on the board 1 extra step.',
  'union-chain-crater': 'One card on the board gets a Mine after every Match. Whenever any Blast goes off, every Mine on the board blows up together in a huge chain!',
  'union-storm-beam': 'A bolt is one of the 3 shapes. A Match of 3 bolts fires two free Lasers (one across a row and one down a column) and brings back 3 bolt cards.',
  'union-dragon-forge': 'Every time cards catch fire, those burned spots permanently grow stronger for the whole climb and you earn bonus coins. You need something that starts Fires.',
  'union-twin-joker': 'Every Match deals extra damage, and a Match with a Wild card hits even harder. Even without Wild Card, new cards can arrive Wild so it works on its own.',
  'union-mirage-chorus': 'An Echo is a free extra Match the game makes for you. Every Echo deals extra damage and raises your Echo chance for the rest of this floor. You need an Echo source.',
  'union-bulwark-anvil': 'While you hold Shields, every Match permanently adds extra damage to all 3 spots you used — the more Shields you hold, the bigger the boost. You need something that gives Shields.',
  'union-woven-grid': 'Make a Match of 3 cards that touch each other side by side or up and down (not diagonally). It deals extra damage and adds 2 more Links on the board.',
  'union-zenith-prism': 'Make a Match where every active trait is different on all 3 cards. It fires a free Laser across a row and makes Lasers happen more often for the whole climb.',
  'union-frostbite-shiv': 'Every lucky Crit permanently grows a climb-long damage bonus and strikes the foe again with that growing damage. Pair with Crit weapons or items for runaway hits.',
  'union-gilded-canvas': 'Every Match deals extra damage, paints 3 cards your color, and turns 2 of them Gold for double coins. The price: Rainbows with all 3 colors hit less hard.',
  'union-storm-magnet': 'Use a card with a target Mark in a Match to zap every bolt card on the board for Bolt damage and bring back 2 fresh bolts. A bolt is one of the 3 shapes; needs a Mark source.',
  'union-confetti-keg': 'Every Blast deals extra damage and turns a card on the board Sticky so it stays for 2 Matches. You need something that makes Blasts.',
  'union-voltaic-tether': 'A bolt is one of the 3 shapes. A Match of 3 bolts adds 3 Links tying cards together on the board and grows your Bolt damage for the whole climb.',
  'union-pinball-tether': 'Links are the lines that tie two cards together. Pop a Link in a Match to fire a free Bounce across random cards and add 2 more Links on the board. You need a Link source.',
  'union-crushed-bulwark': 'Every Match deals big bonus damage for each Shield you hold, and every third Match gives you another Shield (up to 8). Each Shield also blocks a heart loss.',
  'union-painted-pinata': 'A Sticky card (or Piñata) stays after its first Match and clears on its last hit. Whenever you clear one, the whole board is painted one color and 3 cards turn shiny Holo. Needs a Sticky source.',
};

const CRAFTS: Readonly<Record<string, string>> = {
  'craft-remove-5': 'Your deck is every card that can be dealt onto the board. Removing plain cards shrinks your deck so your upgraded cards show up much more often. Your deck never shrinks below 15 cards.',
  'craft-repaint-8': 'Your deck is every card that can be dealt onto the board. Eight cards are repainted into one shared color, making all-one-color Matches much easier to spot on every floor.',
  'craft-glass-6': 'Turns 6 cards in your deck into Glass. Whenever you include a Glass card in a Match, that Match deals double damage. Watch out: half the time it shatters and leaves your deck for good.',
  'craft-gold-4': 'Turns 4 cards in your deck into Gold. Whenever you match a Gold card, you earn double coins from that Match — and matching 2 Gold cards multiplies coins even more!',
  'craft-gold-card': 'Puts a permanent pile of coins onto one card in your deck. Look for the gold coin badge on that card and match it to collect the coins — it pays again every time it returns.',
  'craft-sticky-7': 'Coats 7 cards in your deck with honey so they become Sticky. A Sticky card stays right on the board after you match it once, letting you match it a second time before it leaves.',
  'craft-steel-2': 'Turns 2 cards in your deck into heavy Steel plates. You cannot pick a Steel card in a Match, so it takes up a board spot. While it sits on the board, every Match hits much harder, and Steel cards stack.',
  'craft-wild-2': 'Gives 2 cards in your deck one wild trait, like a rainbow color or a star shape. For that one trait, the card counts as whatever you need to finish a Match — with full damage and zero penalty.',
  'craft-oil-3': 'Pours Oil onto 3 cards in your deck. Match an Oil card (or hit it with Fire or another effect) and its whole row bursts into flames. Burned spots grow stronger, and other Oil cards catch fire too.',
  'craft-powder-3': 'Puts a Mine onto 3 cards in your deck. Match a Mine card to blow up every card around it in a big crater. Mines do not chain into other Mines unless you own Minefield Grid or Chain Crater.',
  'craft-prism-3': 'Puts a Prism onto 3 cards in your deck. Match a Prism card to fire a Laser across its entire row — and if a Laser slices another Prism card, it bends into a second Laser!',
  'craft-mirror-3': 'Puts a Copy mark on 3 cards in your deck. When you include one in a Match, it permanently turns another card from that Match into an exact copy in your deck — making future identical Matches easy.',
  'craft-time-3': 'Puts a Clock onto 3 cards in your deck. Matching a Clock card puts extra seconds back on your fight clock. You can gain up to 15 extra seconds per floor, never past the starting clock.',
  'craft-retrigger': 'Puts Replay onto 3 cards in your deck. Match a Replay card and that Match scores its own damage, spot damage, card bonuses, and Crit chance again for free. It does not activate your weapons a second time.',
  'craft-tile-power': 'After buying this, tap any spot on your board to power it up permanently. Every Match that uses a card on that spot deals big extra damage all climb — the center spot is easy to keep your eye on!',
  'craft-echo-well': 'After buying this, tap any spot on your board to place an Echo Well there for the whole climb. Every Match using that spot scores its own damage, spot damage, card bonuses, and Crit chance again for free. It does not activate your weapons a second time.',
  'craft-bolt-8': 'A bolt is one of the 3 card shapes, alongside circles and triangles. This permanently reshapes 12 cards in your deck into bolts, making 3-bolt Matches much easier to spot on every floor.',
  'craft-links-2': 'Links are glowing lines that tie two cards together on the board. Match either linked card and its partner pops too for bonus damage! Buying this starts every future floor with 2 more Links (up to 6).',
  'craft-mark-6': 'Puts a permanent target Mark onto 6 cards in your deck. Marks do nothing on their own, but weapons and items that care about targets — like Magnet or Crossbow Sight — activate every time you match one.',
};

const DARES: Readonly<Record<string, string>> = {
  hourglass_hoard: 'Four cards in your deck get a Treasure Chest that costs clock time. Match one to win a Chest after the floor, taking seconds off your clock. If you already won a Chest on that floor, it pays coins instead with no time lost.',
  glass_vow: 'You earn more coins for the rest of the climb, starting right away. The price is the next floor: you only have 2 hearts and cannot use Shields. Beat that floor and your hearts return.',
  tight_box_vow: 'The next floor has only 6 cards on the board, even if your weapons normally add more. Survive that tight board and beat the floor, and everything you do hits harder for the rest of the climb.',
  bombed_chest: 'At the start of the next floor, a ticking Chest appears on one card. Match that card before its timer hits zero to win a Treasure Chest after the floor. Win or miss, it hits you for 1 heart, though a Shield blocks it.',
  guillotine_crown: 'After your first Match on the next floor, a deadly ticking Trap appears and Hints lock. Match it before time runs out to hit much harder all climb (on Big Brain, a second Trap arms right after for an even bigger boost). If time runs out, Shields cannot save you and the climb ends!',
  clockwork_snare: 'After your first Match on the next floor, a deadly ticking Trap appears and Hints lock. Match it in time to put Replay onto deck cards so they score again (on Big Brain, disarm 2 Traps in a row for an extra Replay card). If time runs out, Shields cannot save you and the climb ends!',
};

const HEROES: Readonly<Record<string, string>> = {
  'Cairn Turtle': 'Look for the crowned middle spot on the board. Every Match you make using the card on that spot permanently powers it up for the whole climb. Matches that skip the middle spot hit a little less hard.',
  'Emperor Penguin': `Look for Rainbows: Matches with one orange, one blue, and one purple card. Every Rainbow fires a free Laser across a row, and every ${HERO.penguinRainbowsPerLaser} Rainbows adds one more Laser for the whole climb. Other Matches deal less damage.`,
  Axolotl: 'After you make a Match, the game is much more likely to make a free extra Match for you — an Echo. Every Echo heals 1 of your hearts. Your own Matches hit a tiny bit less hard.',
  Monkey: 'Purple mirror lines connect the left and right columns of the board. Match a card on either side and the card straight across pops too for extra damage. Use 2 or more side cards in one Match and all your weapons fire twice.',
  Panda: `Every Match, weapon, and item you own hits much harder than normal. The catch is a tiny belt: you can only carry ${HERO.pandaMaxWeapons} weapons at once, so pick strong ones and upgrade them in place!`,
  'Crafty Platypus': 'Plain Matches deal zero damage on their own, so your gadgets do all the fighting. Every weapon, item, and Spot damage hits three times as hard, and you start with extra coins to gear up early.',
  'March Hare': `Watch the 1-2-3 beat badge beside March Hare. Your first two Matches hit a little less hard, building up to a giant third Match. That third Match always Crits, hits much harder, and fires your Match and weapons ${HERO.hareSalvoReplays} times — with Replay cards stacking on top!`,
  'Sleepy Sloth': 'Do not hurry! Watch the ring beside Sleepy Sloth fill up between Matches. When it is full after 4 seconds, your whole Match hits much harder. The floor clock also runs slower, and rushing before the ring fills lowers your damage.',
  'Plump Pig': 'Keep coins in your purse! The more coins you hold, the harder every Match hits, and you start with extra coins. Each Shop pays bonus coins on your savings, but paid Shop Rolls cost twice as much.',
  'Bandit Raccoon': `Your belt holds up to ${HERO.raccoonMaxWeapons} weapons instead of 6. Every weapon level on your belt — new weapons and upgrades alike — boosts all your damage! You also start with extra coins and Luck, plus extra free Rolls in every Shop.`,
  'Orange Tabby': 'You start with 12 hearts, extra coins, and 6 Links on every floor, and hit much harder right away. In the Shop, tap Pay 1 beside a card to buy it with a heart instead of coins, keeping at least 4 hearts. Your first 3 paid hearts boost damage even more, and paid hearts stay gone all climb.',
  'Sly Fox': `Be quick! Watch the ring beside Sly Fox drain between Matches. Match under ${FAST_S} seconds (${FAST_4T_S}s on 4-trait floors; Match 1 counts) to fire all your weapons ${HERO.foxWeaponRepeats} times and add ${HERO.foxSeconds} seconds to the clock. You can gain up to 15 extra seconds per floor, and floors start shorter.`,
  Corgi: 'Look for the golden ball badge on one card. Match it for huge damage, and the ball bounces to another card. That card permanently turns Holo and Gold in your deck — or gains lasting card damage if already both. You start with extra coins and Luck.',
  'Ember Tiger': 'Look for Matches of 3 orange cards. Matching them starts 3 free Fires across the board, and every burned card comes back orange so the next orange Match is easy to spot! Other Matches hit a little less hard.',
  'Chill Capybara': 'A bolt is the lightning shape on cards. Match 3 bolts to zap every other bolt on the board and permanently turn a deck card into a bolt. Fresh bolts return (sharing your highest refill count with Rally Horn, Overvolt Coil, or other bolt items). Other Matches hit much less hard.',
};

export type ItemHowKind = 'weapon' | 'relic' | 'craft' | 'dare' | 'hero';

export const itemHow = (kind: ItemHowKind, id: string, branch?: 'A' | 'B'): string | null => {
  if (kind === 'hero') return HEROES[id] ?? null;
  if (kind === 'weapon') return (branch && WEAPONS[`${id}:${branch}`]) || WEAPONS[id] || null;
  return (kind === 'relic' ? RELICS : kind === 'craft' ? CRAFTS : DARES)[id] ?? null;
};

export const ALL_ITEM_HOWS: readonly (readonly [string, string])[] = [
  ...Object.entries(WEAPONS).map(([k, v]) => [`weapon:${k}`, v] as const),
  ...Object.entries(RELICS).map(([k, v]) => [`relic:${k}`, v] as const),
  ...Object.entries(CRAFTS).map(([k, v]) => [`craft:${k}`, v] as const),
  ...Object.entries(DARES).map(([k, v]) => [`dare:${k}`, v] as const),
  ...Object.entries(HEROES).map(([k, v]) => [`hero:${k}`, v] as const),
];
