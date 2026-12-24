# What the game used to be: Adventure and Starfall Summit

On 2026-12-24 TrioEvo became one game, Summit Peak. Two older modes were taken out: **Adventure**, a map campaign, and **Starfall Summit**, a roguelike with a branching map. This page keeps what was in them, so a good idea can come back without digging. The lists below were written out from the game data itself.

To see the code, or run the old modes, check out commit `46d10bd9` (v0.1.468), the last one with both:

```bash
git worktree add ../trioevo-old-modes 46d10bd9
```

There, Adventure is in `src/adventure/`, Starfall Summit in `src/spire/`, and their design docs are `docs/adventure-design.md`, `docs/adventure-v3-design.md` and `docs/balance-system.md`.

## The storyteller, parked

The old game could turn a climb into a short film: a "director" read the fight log, picked the best moments, and played them back or rendered them to a video. It is **parked, not thrown away**. Its analyzer and player read the old engine's fight log, so they went with that engine; they are in git at `46d10bd9` under `src/director/`. Still here: the storyboard format (`src/director/protocol.ts`, `storyboardSchema.ts`), the renderer (`remotion/`) and the video service (`workers/clip-renderer/`). To bring it back, Summit Peak needs a log of its big moments that the director can read. "Who was who" at the end of a climb is the small version of the same idea.

## Adventure in short

A path of 61 fights across 5 worlds. Each level taught one new thing, paid up to three stars, and some hid a secret side path. Between fights you went to Camp to grow your heroes.

- **Fights:** find Sets to hurt one foe before the moves, the clock or your hearts ran out. Foes had tricks: bombs, snares, thefts, telegraphed attacks you could parry with the right Set.
- **Heroes:** two passives each, and a skill tree of about two dozen nodes bought with stars.
- **Weapons:** 69, worn on a belt of 3 to 6 charms. Each found its levels in the world, could be tuned at the Workshop, and grew during a fight when you did what it liked.
- **Evolutions:** 207, three per weapon. Each had a feat to do in a fight; doing it woke the evolution, and doing it again made it stronger.
- **Camp:** heroes, Armory, Workshop, Bounties, and a history of every battle with a replay.
- **Story:** aliens on a joyride had caught your friends. Four picture pages told it before the first fight.
- **Social:** friend codes, leaderboards per level, watching a friend's run, copying their build, challenges.

## Starfall Summit in short

A roguelike climb on the Adventure engine. You chose a route on a branching map of fights, elites, events, shops, rests and a boss, drafted Adventure weapons and evolutions, and could play with 2 to 8 friends. It had 20 ascension levels, a daily climb with a mutator, a highlight reel cut by an automatic director, and the group photo that Summit Peak now has.

## What came over to Summit Peak

- The learn-by-playing demo (written again, shorter), the START HERE menu, resuming a climb.
- The group photo and "who was who" titles.
- Heroes you unlock by winning, and the cosmetics.
- Weapons and items with the same name in both: Blast Powder, Field Stone, Flint Spark, Prismatic Ray, Chaos Shard, Echo Stone, Chain Reaction, Cascade Core, Link Stone, Clarity Lens, War Drum, Amplifier Coil, Piñata, Rally Horn, Mirror Shard, Devil's Bargain, Snowball, Wild Card, Twin Seed, Understudy, Greedy Chest, Card Lasso, Bowling Ball, Bingo Card, Falling Tiles, Trash Compactor, Paint Roller, Neat Freak, Polar Opposites, Golden Goose.

## What was left behind, and what might be worth another look

| What | Worth bringing back? |
|---|---|
| Daily climb: one seed for everyone, with a mutator | Yes. Summit Peak already runs on seeds, and it gives a reason to come back tomorrow |
| Leaderboard for the daily climb | Yes, together with the daily. The server for it still exists |
| Highlight reel and automatic storyteller | Maybe. The crew titles carry most of the feeling for a fraction of the code |
| Parries: answer a foe's wind-up with the Set it asks for | Maybe, for one boss. It made fights tense, and also hard to read |
| Board gambles (Cursed Idol, Chain Gang, Ice Block, Hot Potato…) | Maybe, as a few items. A harder board for a bigger payoff fits Big Brain |
| Weapon growth during a fight | No. Items that grow all climb already do this, and more clearly |
| Evolutions woken by a feat | No. Evolving in the Shop is one tap and easier to plan |
| Skill trees, Workshop, stars, bounties | No. Power bought between runs makes the early game dull and the late game easy |
| Events and a branching map | No. They slow down the fight, Shop, fight rhythm |
| Twenty ascensions | No. Three difficulties say it better |
| Story | No |

## Weapons and evolutions

### Blast Powder

All-Circle matches have a 70% chance to explode every touching card for 4 damage each.

- **Marked Column** (Trigger 3 explosions): Matching a Marked card blows up its whole column (+4 blast damage) and deals +6 plus N bonus damage.
- **Napalm Payload** (Make 3 Orange matches): Explosions have a 50% chance to ignite neighbors (×1.25 Burn damage), and Orange matches add +4 × N bonus damage.
- **Supernova Core** (Make 6 Ascending Matches (1-2-3)): Blasts start at 5% Wipe odds (+10% per 1-2-3 Match), and 1-2-3 Matches double damage for every N.

### Field Stone

Start every fight with +3 extra cards on the board.

- **Fertile Expanse** (Score 6 matches on a 15+ card field): Adds 3 board cards right away; past 12 cards, gain +10% per extra card and +5 plus N bonus damage.
- **Row by Row** (Make 3 matches in one row or column): Matching 3 cards in one row or column adds 3 cards, +4 permanent Board-Slot Power to that line, and +20% match damage.
- **Horizon Monolith** (Score 5 matches on an 18+ card field): Add 6 cards and make the whole board Sticky; while at 21+ cards, Matches add N × N × N damage.

### Growth Seed

20% chance per match to add a card to the board and give every card currently on the board +4 temporary Card Power.

- **Overgrowth Bloom** (Grow the field 3 times): Growing stamps +3 bottom-row Slot Power (Wipes add 3 cards & ×1.3 Slot Power), plus +5 plus N Match damage.
- **Prune & Harvest** (Score 3 matches on a 15+ card field): Shrink the board by 6 cards for 25 damage each, heal 1 heart, and boost all future matches by ×1.5, then this evolution ends.
- **1-2-3 Sprout** (Make 4 Ascending Matches (1-2-3)): Refills avoid repeating numbers, and every 3rd Ascending Match (1-2-3) adds 2 cards, turns 1 card Holo, and boosts matches by ×1.15.

### Flint Spark

All-Orange matches have a 70% chance to ignite touching cards (4 burn damage each) and add +1 Board-Slot Power to matched spots.

- **Scorched Earth** (Burn 18 cards): Burned cards refill Orange (+3 Slot Power) and shrink toward 6; under 12 cards, matches add +4 × N damage.
- **Steam Quench** (Make 3 Blue matches): Quenches Fires for ×2.5 future damage; Blue matches heal 1 heart (up to 2 per wave) and deal +5 × N bonus damage.
- **Wildfire Melt** (Start 5 fires): Burning Sticky cards melts them, ignites their row, boosts Burn ×1.3, and adds +6 plus N Match damage.

### Life Vessel

Start every fight with +1 extra max heart, with a 10% chance per match to heal 1 heart.

- **Pristine Edge** (Make 3 matches at full hearts): At full hearts, gain +10% damage per Max Heart, ×1.25 while Shielded, and +5 × N bonus damage.
- **Heartline Laser** (Make 4 matches at full hearts): While at full hearts, every 2nd match fires a row laser and permanently gives every spot in that row +3 Board-Slot Power.
- **Crack the Vessel** (Lose 3 hearts): Give up 1 Max Heart to heal to full; each Max Heart left deals 35 damage and adds +30% to all future matches, then this evolution ends.

### Mending Charm

10% chance per match to heal 1 heart. At full hearts, grants an Overshield that blocks your next heart loss.

- **Sanctuary Pulse** (Land 3 Parries at full hearts): Parrying at full hearts spends 1 heart for +3 board cards, and every Parry doubles damage for every N.
- **Phoenix Pyre** (Trigger 3 heals): Every 2nd match heals 1 heart; each heal Marks 2 cards, makes 1 random row Sticky, and adds +15% to all future match damage.
- **Immortal Bloom** (Make 3 all-different-shape matches): Matches with 3 different shapes have a 35% chance for +1 Max Heart (up to +4) and +25% future match damage; Orange matches shrink the board by 1.

### Crystal Orb

Start every fight with +2 filled hint slots. Spending a hint freezes the clock and enemy for 2s.

- **Crystal Circles** (Make 3 Circle matches): Held Hints add +10% damage each (up to double); Circle matches grant +1 Holo Circle, +1 Hint, and +4 × N.
- **Compact Vision** (Use or gain 3 Hints): Using a Hint shrinks the board by 1 card, and compact matches (<12 cards) add +5 × N bonus damage.
- **Astral Cash-In** (Make 6 unhinted matches): With 2+ Hints held, your next match spends up to 3 Hints to fire 1 Echo Match each and boost all future matches by ×1.5, then ends.

### Seeker Lens

15% chance per match to gain a hint. Every unspent hint you hold adds +2 base damage to every match.

- **Hoarder's Glare** (Make 4 unhinted matches): Each Hint held adds +20% Match damage (up to ×2.5) plus +5 plus N bonus damage.
- **Hint Bounties** (Use or gain 3 Hints): Using a Hint Marks all 3 hinted cards as Sticky (+25 bounty) and boosts all future matches by ×1.2.
- **Blind Genius** (Make 3 unhinted matches): Burns all Hints (+10 Slot Power; new Hints burn for +2); while at 0 Hints, matches multiply damage by N × N.

### Fortune's Favor

25% chance per match for +1 coin, +25% coins from all sources, and every 3rd match turns 1 card Gold.

- **Paid Explosives** (Gain coins 6 times): Every 2nd match, spend 12 coins for a 2×2 blast (+10% Blast, ignite 1), adding +6 plus N at 10+ coins.
- **Golden Touch** (Earn 80 battle coins): Gain +5% per 10 coins (up to double), drain 10+ Slot Power into 2× coins, and every 3rd match at 3+ N cashes N for +15 coins each.
- **Golden Numbers** (Make 3 Same-Number matches): Same-number matches drop +10 coins, deal 2 matching numbers (+15% hits), and add +5 × N bonus damage.

### Chrono Shard

Adds +8s to timed fights and slows the clock by 5%. On untimed fights, that slow turns into +5% base match damage.

- **Blue Freeze Clock** (Make 3 Blue matches): Banishes Orange; every 2nd Blue match freezes the clock 2s & refills 1 Blue, and Blue adds +5 × N damage.
- **Anchor Time** (Make 5 quick matches (under 5s)): Freeze 7s (Wipes freeze time, 2nd Blue +2s Freeze); Matches while Frozen multiply damage by N × N.
- **Bolt Overclock** (Make 3 Bolt matches): Bolt matches refill 1 Bolt, add +2s, charge other evolutions, and add +1 N every 2nd Bolt match.

### Time Drop

15% chance per match to add +3s to the clock (extra time past the cap or on untimed fights becomes bonus match damage).

- **Patient Dew** (Make 3 slow matches (5+ seconds)): Slow matches (5s+) cash in Combo (+5% per step, +3s), quench Fires to heal 1 heart, and deal +N × N damage.
- **Sand Shrink** (Make 5 matches or gain time 3 times): Every 2nd match spends 5s to shrink the board by 1 and turn 1 card Holo; compact matches add +5 × N damage.
- **Shading Dew** (Make 3 Blue matches): Turns Shading ON for 15s (Time clears Shading to heal and Echo), and Shaded matches add N × N damage.

### Prismatic Ray

15% chance per match to fire a laser across a full row or column. Each card hit deals 11 damage.

- **Triangle Prism** (Make 3 Triangle matches): Banishes Circles; Triangle matches fire a row laser (×1.25 Blasts), turn a row into Triangles, and deal +5 × N.
- **Holo Refraction** (Make 4 Rainbow Matches): Turns 2 cards Holo (Holo lasers fire cross lasers & +20% Blasts), and Holo boards add N × N damage.
- **Dull the Beam** (Fire 3 lasers): Lasers Mark cards with +80 Card Power (+35% per laser) instead of breaking them, adding +5 plus N damage.

### Chaos Shard

20% chance per match to ricochet into a random card, with a 25% chance to keep bouncing. Each hit deals 6 damage.

- **Circle Pinball** (Make 3 Circle matches): Banishes Triangles; Circle ricochets bounce +20% more as Circles (×1.25 Blasts), and Circle matches add +5 × N.
- **Pinball Cage** (Trigger 3 ricochets): Ricochets shrink toward 6 cards (+10% bounce per missing card), and compact matches add +4 × N damage.
- **Wipe Catcher** (Trigger 4 ricochets): Turns Board Wipes into 8 ricochets (+1 Slot Power), fires 3 ricochets on activation, and adds N × N damage.

### Echo Stone

15% chance per match to auto-match a bonus Echo Match for +8 damage. Echo Matches trigger all your other on-match effects too.

- **Resonance Wave** (Trigger 3 Echoes): Echo Matches target traps, Marks, and Holo first; defusing traps adds +20% Echo chance and +1 N.
- **Buddy Gem** (Trigger 3 Echoes): Echo Matches automatically charge your other evolutions, and each one triggered adds +10% Echo chance (up to +50%).
- **Red Rum** (Make 3 Orange matches): Every card cleared by an Echo Match is replaced with an Orange card, and each Echo boosts future Echo damage by +15%.

### Chain Reaction

10% chance per match to trigger an Echo Match, and 30% of Echo Matches chain into a second Echo Match. Every Echo Match hits the enemy for +5 damage.

- **Feedback Loop** (Trigger 3 Echoes): Every Echo Match adds +5% Echo chance (up to +25%) and +5 bonus Echo damage for the rest of the fight.
- **Bolt Chain** (Make 3 Bolt matches): Manual Bolt matches fire an Echo (50% for two, +20% Echoes, 1 Bolt refill) and add +5 × N damage.
- **Ground the Circuit** (Make 3 non-Bolt matches): Banishes Bolts; Echoes without Bolts fire a row laser (+20% Blasts), and non-Bolt matches add +4 × N damage.

### Temporal Rift

15% chance per match to add +4s to the clock (or bonus damage on untimed fights). Every time gain has a 30% chance to trigger an Echo Match.

- **Déjà Vu Trio** (Trigger 3 Echoes): Echo Matches refill as 1-2-3 cards (+2s, +15% Echoes), and 1-2-3 matches add +4 × N bonus damage.
- **Parry Rewind** (Land 3 Parries): Parries widen the Gold Zone 30%, restore a Link (50% Echo chance), and multiply damage by N × N.
- **Echo Bank** (Trigger 3 Echoes): Store your next 2 Echo Matches; your next manual match unleashes them as a Board Wipe and boosts future matches by ×1.6, then ends.

### Soul Harvest

15% chance per match to ricochet a card for 3 damage. Extra cleared cards have a 15% chance to heal 1 heart, and each heal deals +5 damage.

- **Ash Harvest** (Make 3 Orange matches): Orange matches ignite 2 cards (4 burns heal 1 heart & ×1.3 Burn), and Orange matches add +4 × N damage.
- **Overstuffed Soul** (Destroy 4 cards): Every 3 full-heart heals burst for 30 (+1 Max Heart); when hurt, spend 2 N to heal 1 heart and gain a Shield.
- **Wipe Resurrection** (Destroy 4 cards): Every 2nd heal blasts 2 (+15% damage); Wipes heal 2 (+Max Heart, ×1.4), and every match adds +5 × N damage.

### Cascade Core

15% chance per match to trigger an Echo Match. Every Echo Match has a 50% chance to ignite a card for 6 burn damage.

- **Wildfire Echo** (Make 3 Orange matches): Banishes Blue; Orange matches have a 50% Echo chance (Echoes ignite 2 cards, +20% Burn) and add +4 × N damage.
- **Number Cascade** (Make 5 Ascending Matches (1-2-3)): Stops same-number refills; Echoes deal 1-2-3 cards and ignite 2 (+20% Burn), and 1-2-3 matches add +4 × N.
- **Vent the Core** (Trigger 3 Echoes): Boost all future Echoes by ×1.5; cancel your next 2 Echo fires to heal 1 heart and add +15 permanent Echo damage each, then ends.

### Fortune's Blessing

Turns 1 card Gold each wave and every 4th match (+2 coins on Gold, Power, or Holo cards). Earning coins has a 30% chance to grant a hint.

- **Bounty Atlas** (Make 4 matches with a Gold or Power card): Marked cards pay +3 coins; gaining a Hint Marks 1 card (+10% Mark damage), and Marked matches add +6 plus N.
- **Buy-a-Row** (Make 5 matches with a Gold or Power card): Every 4th match, spend 25 coins to add 3 cards with +3 permanent Board-Slot Power each and add +15% match damage.
- **Mint Circles** (Make 3 Circle matches): Banishes Bolts; Circle matches refill 2 Circles, add +2 Slot Power, drop +8 coins, and add +5 × N damage.

### Life Link

Start with +1 max heart and a wave Overshield. At full hearts, every 4th match blasts 2 cards (+5 damage) and Links 1 pair; losing a heart has a 35% chance to blast 4 cards back.

- **Grudge Counter** (Score 3 matches while Shielded): Skip a Parry (×1.25) or spend a Shield (+25%) to blast 4 and Link 2, and 2+ Links add N × N damage.
- **Crimson Buffer** (Create or destroy 5 Links): Broken Links grant a Shield (+2 Linked Slot Power; blocks blast 3), and Shielded matches add +6 plus N damage.
- **Heart Sacrifice Beam** (Make 3 Purple matches): Banish Orange; Purple matches spend 1 heart (at 2+) for a cross laser, Purple refill, and +N × N damage.

### Link Stone

40% chance per match to link two spots, unbroken links stay across waves, and all Link damage deals +25% more.

- **Living Loom** (Create 4 Links): Every match creates 1 Link, and whenever a Link breaks, those spots gain +2 permanent Board-Slot Power.
- **Stitch & Mend** (Destroy 4 Links): Every 3rd broken Link heals 1 heart, strips Linked Sticky (+18, +25% Links), and Linked boards add +6 plus N.
- **Circuit Breaker** (Destroy 4 Links): Snap every Link on your next match for +15 damage and +25% future match damage per Link (5+ Links wipe the board), then ends.

### Web Spinner

Start every wave with 2 pre-wired links and spin 1 more every 3rd match. Every snapped link hits the foe for +6 damage.

- **Sticky Web** (Destroy 5 Links): Linked refills arrive Sticky and Marked (+8; Sticky boosts Links +5%), and Linked boards add +5 plus N damage.
- **Triangle Web** (Make 3 Triangle matches): Linked Triangle matches refill Triangles with a 50% Echo chance (+20% Links), and Triangle matches add +5 × N damage.
- **Gilded Web** (Destroy 3 Links): Broken Links drop +4 coins (Board Wipes weave 3 Links), and Linked boards add +5 × N Match damage.

### Chrono Tether

Start every wave with 2 links and weave 1 more every 3rd match. Every snapped link adds +1.5s to the clock (or bonus match damage on untimed fights).

- **Same-Number Chamber** (Create or destroy 3 Links): Linked refills keep the same number (+2 Slot Power), and same-number matches add +4 × N bonus damage.
- **Silent Chamber** (Destroy 3 Links): Blasts spare Linked cards (+1 Slot Power, +1s), and active Links add +5% damage plus +4 × N.
- **Ground & Echo** (Make 3 Bolt matches): With 3+ Bolts on board, turn all Bolts into Circles for +3s, 2 Links, 1 Echo per 3 Bolts (up to 2), and ×1.4 future matches, then ends.

### Neural Network

25% chance per match to link two spots, with a 40% chance to branch that link into a 3rd card. Every broken link deals +8 damage.

- **Synapse Bolts** (Create 4 Links): Creating a Link refills 1 Bolt and adds +1 Combo (+4 Combo damage per 2nd Link), plus +4 × N Match damage.
- **Shading Network** (Create 4 Links): Turns Shading ON 15s; every 2nd Shaded match weaves 2 Links (+20% Links, +1 Hint), and Shaded adds +5 × N.
- **Compact Hivemind** (Destroy 5 Links): Shrinks the board by 3; at 9 or fewer cards, broken Links have a 50% Echo chance and Linked matches multiply by N × N.

### Rainbow Charm

Rainbow Matches (all different colors) deal +6 extra damage and ×1.3 total damage.

- **Four-Way Prism** (Make 6 Rainbow Matches): Turns Shading ON for 15s (×1.25 matches); 4-feature Rainbows boost Slot Power by 35% and add N × N damage.
- **Parry Refraction** (Make an Orange, Blue, and Purple match): Rainbows refill Orange, Blue, and Purple Holo; Rainbow Parries give 3× next match, and Rainbows add N × N × N.
- **Monochrome Collapse** (Make 3 matches with only 1 different feature): Your next single-color match shatters that color (6+ wipes the board) and boosts future matches by ×1.55, then ends.

### Clarity Lens

Every 5th match simplifies 1 board trait for 10s (keeping your full trait multiplier!) and gives every card on the board +16 temporary Card Power.

- **Quench Clarity** (Trigger Clarity 3 times): Clarity turns 2 cards Holo (quenches Shading for a Shield), and Holo boards add +5 × N Match damage.
- **All-Same Lens** (Make 3 Same-Number matches): Clarity locks the board to matching numbers; same-number matches deal double damage plus +5 × N.
- **Omniscient Purge** (Trigger Clarity 3 times): Your next manual match (or Clarity) with 2+ Hints spends 2 Hints to wipe the board and boost all future matches by ×1.75, then ends.

### War Drum

3 matches within 14s hit the enemy for +14 damage and add +2 temporary Card Power to every card on the board.

- **Battle Cadence** (Make 3 quick matches (under 5s)): Quick matches (under 5s) stamp +3 Slot Power in a 3×3 (every 3rd ×1.35 Slot Power) and add +5 × N bonus damage.
- **Thunder Anthem** (Reach 3× Speed Combo 4 times): Combo steps add +8 Card Power, Parries add +2 Combo and widen the Gold Zone 30%, and 4+ Combo adds N × N × N.
- **Warpath Crescendo** (Make 3 matches on boosted cards): Resets your Speed Combo to add +15% future match damage per step lost and +4 Board-Slot Power everywhere, then ends.

### Amplifier Coil

Each match has a 35% chance to shock the enemy for +8 damage and double ANY next weapon trigger (including Echo Stone, blasts, lasers, fire, and heals).

- **Overvolt Arc** (Double 3 weapon triggers): When Amplifier Coil fires, those slots refill as all Bolts and multiply Match damage by N × N × N.
- **Power Grid** (Create or destroy 4 Links): Links 3 pairs (every 2nd broken Link doubles your next trigger & +15% Links), and Linked boards add +4 × N.
- **Harmonic Overload** (Make 5 quick matches (under 5s)): Spends 5 seconds to make your next match deal 3× damage and permanently add +25% to all future matches, then ends.

### Piñata

Marks 1 card as a Sticky Piñata at battle start, and each match has a 25% chance to add another. Match a Piñata twice to burst it open for +15 bonus damage.

- **Candy Barrage** (Crack 3 Piñatas): Parrying with a Piñata fills the right column with Piñatas, and Piñata matches multiply damage by N × N.
- **Powder Keg** (Make 3 Circle matches): Circle matches hang a Piñata; matching 2 Piñatas in one match wipes the board and doubles damage for every N.
- **Gilded Jackpot** (Match 3 Marked cards): Every 2nd Piñata cracked turns its 3×3 area Holo and permanently adds +15% to every Holo shine bonus.

### Catalyst Prism

Rainbow Matches (all different colors) hit for +4 bonus damage, turn 1 card Holo, and advance all active evolutions by +1 step.

- **Holo Siphon** (Make 4 matches with a Holo card): Every 2nd manual match drains 1 Holo card to charge evolutions (+3 Slot Power); every 3rd Holo Rainbow adds +1 N.
- **Triangle Prism Beam** (Make 3 Triangle matches): Every evolution grants +1 extra N; Rainbow and Triangle matches fire a Holo laser (+15% Blasts) and add +N × N.
- **Spectrum Collapse** (Make 4 matches with a Holo card): At 3+ Holo, drain all Holo (+5 Slot Power & +30% each) and cash in all N (+4 board Slot Power each), then ends.

### Rally Horn

Your first match each wave and every 4th match deals +18 base damage. Triggering Rally with all Bolts adds +10 Rally damage and +25% future match damage for the fight.

- **Vanguard Blast** (Sound Rally Horn 3 times): Rally sounds every 2nd match (+5 permanent Rally damage) and adds +8 plus N bonus damage on Rally.
- **Counter Fanfare** (Land 3 Parries): Your next Parry doubles Rally damage and boosts all future matches by ×1.75 for the rest of the fight, then ends.
- **Brass Apocalypse** (Make 3 same-number matches): Every Rally blasts a row, fires an Echo (×1.25 Echo damage), and adds +6 × N bonus damage.

### Revenge Linker

Every 4th match (and every trap you defuse) links 2 cards and hits for +10 damage. Losing a heart blasts a card for +20 damage and links 2 more cards.

- **Tripwire Triangles** (Create 3 Links): Every 4th match or defused trap Links 2 cards (+2 Triangles, +20% Links), and Links add +6 plus N damage.
- **Counter Snare** (Land 3 Parries): Parrying grants a wave Shield, clears 1 trap (+3 Linked Slot Power), and multiplies damage by N × N.
- **Vendetta Counter** (Create or destroy 5 Links): Your next Parry with a Link on the board doubles all Link damage and boosts future matches by ×1.4, then ends.

### Marker

Marks 1 card after each match (and at battle start) — match any Marked card for +4 bonus damage per Mark (stacks up to 5×)!

- **Polarity Tether** (Match 3 Marked cards): Matching a Mark links old to new, turns it Purple (×1.25 Links), and adds +5 × N bonus damage.
- **Repel Field** (Make 3 matches without Marks): Every 2nd unmarked match fires a Marked-row laser (+15% Blasts), and unmarked matches add +4 × N damage.
- **Bolt Lodestone** (Make 3 Bolt matches): Matching a Mark in Bolts refills 2 Bolts (×1.35 Marks), and Bolt matches add +6 × N bonus damage.

### Bounty Poster

Marks every card matching the Wanted trait (for example, purple). Matching a Wanted card deals +4 base damage, and a new target appears after 3.

- **Hired Gun** (Match 4 Wanted cards): Every 2nd Wanted match spends 15 coins for an Echo (+20% Echoes), and Wanted matches add +5 × N damage.
- **Dead-Eye Parry** (Land 3 Parries): Parrying with a Wanted card claims every Wanted card on board and multiplies damage by ×1.5 per N.
- **Bribe the Boss** (Match 4 Wanted cards): Skipping a Parry spends 20 coins for a Shield and 3 Marks, and Marked matches add +4 × N bonus damage.

### Mirror Shard

A match that reuses a spot from your last match deals +10 base damage and permanently adds +1 Board-Slot Power to each reused spot.

- **Symmetric Axis** (Trigger Mirror Shard 3 times): Left-right mirror spots trigger Mirror Shard (25% Holo, +15% Slot Power), adding +4 × N damage at 3+ Slot Power.
- **Twin Number Lock** (Make 3 same-number matches): Reused Mirror spots refill matching numbers (+4 Slot Power), and same-number matches add +5 × N damage.
- **Shattered Glass** (Trigger Mirror Shard 4 times): At 6+ total Board-Slot Power, drains it all for 2.5× that power in damage and +30% future match damage per 10 drained, then ends.

### Odd One Out

Matches with only 1 feature different deal +15 base damage. On boards with 4 or more features, matches with only 1 feature the same also pay.

- **Flat World** (Make 4 matches with only 1 different feature): 1-different-feature matches clear Shading for +1 Hint and double Match damage for every N.
- **Banish Orange** (Make 3 matches without Orange): Stops other weapons from evolving and banishes Orange; 1-different-feature matches deal ×2.5, and non-Orange ones stack ×1.35.
- **Number Lock** (Make 3 same-number matches): Stops 1-2-3 refills; same-number matches with 1 different feature refill matching numbers and add +6 × N damage.

### Devil's Bargain

Start every fight with 1 fewer max heart. Every match deals +8 base damage for each heart you are missing (including that one).

- **Skipped-Parry Grudge** (Make 4 matches at half hearts or fewer): Skip a Parry or spend a Shield to blast 2×2; while missing hearts, Matches multiply damage by N × N.
- **Brimstone Pact** (Make 3 Orange matches): Banishes Blue; Orange or 1-heart matches ignite 3 cards (×1.25 Burn) and refill Orange, and Orange matches multiply by N × N.
- **Hollow Vessel** (Make 4 matches at half hearts or fewer): You cannot heal (blocked heals blast 2×2 for +1 empty Max Heart), and Matches at 1 heart triple damage for every N.

### Snowball

Every match in a row adds +1 damage (no limit!). A mistake resets it to 0.

- **Circle Roll** (Reach 9 Snowball): Banishes Triangles and refills Circles (+2 Snowball); at 10+ Snowball, Circle matches add N × N × N damage.
- **Permafrost Glue** (Make 3 Blue matches): Blue matches freeze a Sticky Holo (guards Snowball) and multiply Match damage by N × N.
- **Avalanche Crash** (Reach 6 Snowball): At 6+ Snowball, resets Snowball to wipe the whole board and add +20% future match damage for each Snowball spent, then ends.

### Collector's Album

Stamp each card trait by making matches where only that trait differs. Earlier pages deal +6 damage; the final page deals +44 and starts a fresh album.

- **Complete Collection Wipe** (Stamp 4 Album pages): Finishing your Album wipes the whole board, starts a fresh Album, and multiplies all future matches by ×2.25, then ends.
- **Foil Sleeves** (Make 5 matches with 3 different shapes): Album pages turn 2 cards Holo (completing fires Echo); matching 2+ Holo cards adds N × N × N damage.
- **Banish the Commons** (Stamp 3 Album pages): Banishes up to 2 stamped colors (+40% each) and multiplies every match by N × N.

### Wild Card

10% chance a new card arrives as a Holo Wild Card that completes any match (one on the board at a time). Matching it also gives every card on the board +2 temporary Card Power.

- **Joker's Shading** (Match 3 Wild cards): Wild cards count as Rainbows, turn Shading ON 10s (+15% hits), and Rainbows add N × N bonus damage.
- **Wild Piñata** (Match 3 Wild cards): Wild cards arrive Sticky and pay 10 coins when cracked, and every match adds +4 × N bonus damage.
- **Wild Anchor** (Make 5 Rainbow Matches): Cancels your next Board Wipe for 4 Wilds (+15 Card Power), and Wild Rainbows multiply damage by N × N.

### Twin Seed

20% chance a new card arrives as an exact twin of another card on the board. Twins can't share a match, but matching one pops the other for +13 damage.

- **Twin Links** (Match 3 Twin cards): Twins arrive Linked (+12 per Link, +20% Link damage), and Linked boards add +4 × N Match damage.
- **Circle Twins** (Make 3 Circle matches): Banishes Triangles; Circle matches create 2 Sticky Twins (+22 damage, +15% hits) and add +5 × N damage.
- **Twin Echoes** (Match 4 Twin cards): Twins have a 35% chance to fire a same-number Echo (+15% Echoes), and same-number matches add +4 × N bonus damage.

### Glass Sword

Every match deals +10 base damage, but a mistake or waiting 8s shatters the sword (extra time on 4+ feature boards). Make a Rainbow Match, Parry, or 3 clean matches in a row to repair it.

- **Kintsugi Blade** (Land 4 Parries or Rainbows): When Glass Sword reforges, boost future matches ×1.25, turn 2 cards Holo, widen Parry 50%, and add N × N.
- **Razor Sacrifice** (Land 3 Parries): Give up 1 Max Heart so Glass never breaks and all Parries are Perfect; Parrying with a Shield doubles damage for every N.
- **Intentional Shatter** (Hit 6 clean matches): Shatter Glass Sword on your next manual match for 3× damage, a 3×3 blast, and ×1.5 future match damage, then ends.

### Fog Lantern

10% chance a new card arrives face-down. After 8s it flips up worth +18 base damage.

- **Lighthouse Sweep** (Match 3 Fog-revealed cards): Fog flips Blue (fast Fog fires a column laser, +2 Slot Power & ×1.35 matches), and Blue matches multiply by N × N.
- **Fog Horn Hint** (Match 3 Fog-revealed cards): Hints flip and Mark all Fog cards (+15 Card Power), and Marked matches add +4 × N bonus damage.
- **Shading Mist** (Make 3 slow matches (5s+)): Flipping Fog turns Shading ON for 8s as Holo (+2 Slot Power), and Shaded matches add N × N damage.

### Understudy

Copies the weapon directly to its left at that weapon's level (at least level 1). Does nothing in the first slot.

- **Tight Stage** (Trigger left weapon 7 times): Shrinks the board by 3; under 12 cards, copy both neighbors and add +6 plus N match damage.
- **Shaded Double** (Trigger left weapon 8 times): Turn Shading ON for 12s; your left weapon fires twice during Shading and every 4th Shaded match adds +1 N.
- **Holo Encore** (Trigger left weapon 7 times): Every 2nd manual match drains 1 Holo card to fire your left weapon twice, and matches add +5 × N damage.

### Encore Mask

Whenever any weapon evolution powers up again (or a 1-shot finishes), it blasts the enemy for +24 damage, replays its opening effect, and makes your next match deal ×1.3 damage.

- **Encore Echo** (Trigger 3 evolutions): When another evolution powers up or ends, fire a Purple Echo (+1 N on power-up), and every match adds +6 × N damage.
- **Quick Curtain** (Make 8 quick matches (under 5s)): Other evolutions recharge 25% faster (+1 N, +15 coins), trade 3s for ×1.2 & +10% scaling, and add +5 × N.
- **Standing Ovation** (Make 3 Purple matches): Other weapon evolutions heal 1 heart (+2 Max Hearts cap); at 3+ N, matches multiply by N × N × N.

### Cursed Idol

10% chance a new card arrives locked for 8s. When it lifts, 50% it becomes a Marked reward (+24 damage, ×1.35) and 50% it spreads to a neighbor.

- **Hex Vitality** (Match 3 unlocked Cursed cards): Every 3rd unlocked Curse heals 1 heart (+1 Max Heart, ×1.25 hits), and matches add N × N bonus damage.
- **Purple Hex** (Make 3 Purple matches): Unlocked Curses turn Purple; Purple matches break all locked Curses for +20 each and multiply by N × N.
- **Blood Curse** (Match 3 unlocked Cursed cards): Spend 1 heart to match locked Curses for 3× and a Shield; at 3 or fewer hearts, Matches multiply by N × N.

### Chain Gang

Links and chains two cards together on the board. Match both in the same match for +14 base damage; matching just one leaves it Sticky on the board.

- **Sticky Sentence** (Match 3 Chained cards): Matching 1 Chained card turns its partner into a +20 Piñata, and matches add N × N × N bonus damage.
- **Heavy Iron Anchor** (Match 3 Chained pairs): Cancels your next Board Wipe to save and power up Links, and Linked matches multiply damage by N × N.
- **Twin Count Gang** (Make 3 Same-Number matches): Chained pairs share the same number (no 1-2-3 refills), and same-number matches add +5 × N damage.

### Thorn Bush

10% chance a new card grows thorns (one at a time). Match it within 30s for +24 base damage (extra time on 4+ feature boards), or lose 1 heart when time runs out.

- **Last-Second Prune** (Defuse 3 Thorn cards): Clearing Thorns heals 1 heart with Purple Holo (final 3s deal 3×), and every Match multiplies by N × N.
- **Triangle Briars** (Make 3 Triangle matches): Banishes Purple; Triangle matches refill 2 Triangles, sprout 2 Thorns (+20 damage), and add +5 × N damage.
- **Martyr's Crown** (Defuse 3 Thorn cards): Losing a heart or blocking with a Shield blasts a row (×1.4 future damage) and multiplies every Match by N × N.

### Rust

Every card loses 1 damage for each match it sits unused (never below 0). Once the oldest card has sat for 4 matches, it turns golden for +30 base damage and +8 coins.

- **Blast-Proof Gold** (Match 3 Golden Rusted cards): Blasts spare Rusted cards and age them 2 matches closer to Gold, and matches add N × N bonus damage.
- **Coin Detonator** (Match 3 Golden Rusted cards): Every 2nd match, spend 8 coins so Gold blasts neighbors (+15% Blast), adding N × N damage at 15+ coins.
- **Gilded Liquidation** (Match 3 Golden Rusted cards): Spend 50 battle coins on your next match to shatter every Rusted card, wipe the board, and multiply future matches by ×1.75, then ends.

### Tar Pit

Makes one row Sticky each wave (cards take 2 matches to clear). Every match using a card in that Sticky row deals +11 base damage.

- **Full Mire Wade** (Match 6 Tar Pit cards): Matching all 3 cards inside the Tar row adds +4 row Slot Power and doubles Match damage for every N.
- **Oil Slick Ignition** (Make 3 Orange matches): Orange cards in the Tar row clear Sticky and ignite the row (×1.3 Burn), and Orange matches multiply by N × N.
- **Amber Expansion** (Crack 3 Sticky cards): Cracking Sticky adds 2 cards as 1-2-3, and matches on 13+ cards add +4 × N bonus damage.

### Decoy

25% chance a new card arrives as a hidden Decoy — identical to another card except for 1 changed feature. Spot and match a near-twin pair together in one match for +48 base damage.

- **Marked Surveillance** (Match 3 Decoy pairs): Hints expose Decoys as Marked Holo (×1.25); Decoys Mark 2 (×1.25), and Marked matches multiply by N × N.
- **Decoy Trap** (Match 3 Decoy pairs): Skip a Parry for a Shield and row blast (×1.35); Shielded matches multiply damage by ×1.5 for every N.
- **Shading Mirage** (Make 3 matches where only 1 feature differs): Turns Shading ON for 12s (catching Decoys fires Holo Echo), and Shaded matches multiply damage by N × N.

### Long Fuse

20% chance a new card carries a 16s fuse. Match it in its final 8s for +18 base damage and 2 ignited cards, or it burns out into a dud.

- **Final Two Seconds** (Match 3 hot Fuse cards): Matching a Fuse in its final 2 seconds ignites 3 cards and hits for 3× plus ×1.5 per N.
- **Blue Douse** (Make 3 Blue matches): Defuses Fuses for ×1.45 hits; Blue defuses Fuses (+25, +15%, heal 1, +1 Hint) and multiplies by N × N.
- **Grand Finale Fuse** (Match 4 hot Fuse cards): With 2 hot Fuses on the board, matching one blows them all up, wipes the board, and multiplies future matches by ×1.75, then ends.

### Ice Block

Freezes 1 card on the board so it can't be matched. After 3 of your matches it thaws into a Holo card worth +64 base damage, then a new card freezes.

- **Glacial Refill** (Make 3 Blue matches): Thawed Ice refills all Blue and freezes time for 3s, and Blue matches multiply damage by N × N.
- **Steam Shatter** (Thaw 3 Ice Blocks): Fire or blasts thaw frozen Ice in a 2×2 Holo blast; with Holo on board, matches multiply by N × N.
- **Frozen Echo Bank** (Thaw 3 Ice Blocks): Bank up to 3 Echoes while frozen (thawing unleashes them & ×1.45 future hits), and every match adds N × N × N.

### Greedy Chest

Marks 1 card as a Chest (+10 damage, +2 coins). Each match you leave it adds +8 damage and +1 coin; a mistake resets it to +10.

- **Gilded Expansion** (Open 3 Greedy Chests): Leaving a Chest unopened adds 1 board card, pays 5 coins, and every match adds N × N bonus damage.
- **Mimic Compact** (Open 3 Greedy Chests): Shrinks board by 3; at 12 or fewer cards, Chests grow +14 per match (biting under 24) and matches multiply by N × N.
- **Wipe Treasure** (Open 3 Greedy Chests): Board Wipes double Chest loot for ×1.75 future matches; opening a Chest at 4+ N cashes in all N to Wipe.

### Tightrope

Making a match on or next to a spot from your last match deals +7 base damage. Stepping off the rope deals 30% less damage.

- **Tighter Rope** (Land 4 Tightrope Matches): Tightrope Matches shrink the board by 1 (down to 6), and compact matches add +5 × N bonus damage.
- **Row Tightrope** (Make 3 matches in one row or column): Line Tightrope matches (row/column) add +4 row Board-Slot Power, and at 3+ streak they triple damage for every N.
- **Leap of Faith** (Land 5 Tightrope Matches): Hit a 5+ Tightrope streak for a 3×3 blast and +5% future match damage per streak step, then ends.

### Hot Potato

Puts a Hot Potato Mark on 1 card that jumps every 16s. Matching it deals +16 base damage and ignites a card, but mistakes cost +1 extra heart while it is out.

- **Orange Toss** (Match 3 Hot cards): Orange matches toss the Hot Potato for +20 damage (refilling Orange, ×1.25 Burn) and add N × N damage.
- **Bolt Toss** (Make 4 quick matches (under 5s)): Banish Circles; fast Hot Potato matches (under 5s) refill 2 Bolts, add +2 Speed Combo, and add +15% to future matches.
- **Cool Off** (Make 3 Blue matches): Suppresses another evolution (+1 heart & 3 fires) for ×1.4 hits; Potato quenches fire to heal & Shield, and every 2nd Blue adds +15%.

### Card Lasso

Draws a box around your 3 matched cards. When untouched cards are caught inside, every card in the box adds +1 base damage and each caught card gains +1 temporary Card Power.

- **Blast Corral** (Trigger Card Lasso 3 times): Every Card Lasso blasts all caught cards inside the box and adds +5 × N damage on large 12+ boards.
- **Ranch Expander** (Score 3 matches on a 12+ card board): Grows the board by 3 cards right away; every Card Lasso adds +2 Card Power to the board, and matches on 12+ cards add +4 × N.
- **Hogtie Links** (Trigger Card Lasso 4 times): Every Card Lasso links 1 pair of cards, and matches with active Links gain +6 × N base damage.

### Bowling Ball

Matching 2 cards in one row or column bowls through that line for +3 damage per card. Aligning all 3 scores a STRIKE for +15 base damage!

- **Split Pickup** (Trigger Bowling Ball 3 times): Every Bowling Ball hit fires a column laser down the lane, and every match adds +5 × N damage.
- **Alley Inferno** (Trigger Bowling Ball 3 times): Bowling Ball ignites 2 cards down the lane on every strike or spare, and every match adds +5 × N damage.
- **Perfect Game** (Trigger Bowling Ball 6 times): Wipes the whole board for +60 bonus damage and boosts all future matches by ×1.20, then ends.

### Board Pendulum

Alternate matches between the top and bottom halves of the board. Each clean swing adds +7 stacked damage and blasts 2 middle cards on swing 2+.

- **Grand Clockwork** (Trigger Board Pendulum 3 times): Each Pendulum swing adds +2 seconds on the clock, and every match adds +5 × N damage.
- **Shockwave Swing** (Trigger Board Pendulum 3 times): Every Pendulum swing blasts a full row, deals +10 damage, and stamps +2 permanent Board-Slot Power, plus +7 × N.
- **Momentum Echo** (Make 5 clean matches): Every 2nd Pendulum swing fires a bonus Echo Match, and every match adds +5 × N damage.

### Long Shot

Match 3 cards that don't touch each other for +10% match damage, plus +5% more for every untouched card between them.

- **Horizon Beam** (Trigger Long Shot 3 times): Every Long Shot fires a horizontal laser across your matched row and adds +5 × N damage on 12+ boards.
- **Eagle-Eye Scope** (Trigger Long Shot 3 times): Long Shots stamp 2 Marks on the board, every 3rd gives +1 Hint, and Marked matches add +6 × N damage.
- **Deep-Range Echo** (Trigger Long Shot 4 times): Grows the board by 2 cards and every 3rd Long Shot fires a bonus Echo Match, plus +5 × N on 12+ boards.

### Bingo Card

Every matched card stamps its spot on the board. Complete any row, column, or diagonal to yell BINGO — blasting that line for +10 damage, clearing stamps, and adding +3 to future Bingos.

- **Blackout Slam** (Complete 4 BINGO lines): Slams a full Board Wipe for +60 damage, +15 coins, and ×1.20 future match damage, then ends.
- **Inked Sockets** (Make 4 clean matches): Every completed BINGO stamps +4 permanent Board-Slot Power along its line and adds +6 × N damage.
- **Lucky Dauber** (Make 4 clean matches): Every BINGO turns 2 cards Holo and pays +8 coins, while every match adds +5 × N damage.

### Falling Tiles

Matched spots pull cards above them straight down like blocks, with fresh cards arriving at the top. Every row a card falls adds +2 temporary Card Power to it.

- **Bedrock Drop** (Drop cards with Falling Tiles 3 times): Every card that drops onto a lower spot stamps +1 permanent Board-Slot Power there, plus +5 × N damage.
- **Cascade Avalanche** (Drop cards with Falling Tiles 4 times): Every 2nd Gravity drop blasts 2 random cards to pull the board down, plus +6 × N damage.
- **Sky Tower** (Drop cards with Falling Tiles 3 times): Grows the board by 3 cards, adds +2 Card Power to every card on Gravity drops, and adds +5 × N on 12+ cards.

### Trash Compactor

Every match shrinks the board by 1 card, crushing it into the enemy for +5 damage. At 6 cards, the walls slam shut for +18 damage, a Board Wipe, and a full reopen.

- **Scrap Foundry** (Crush 4 cards with Trash Compactor): Every Board Wipe stamps +4 permanent Board-Slot Power onto all spots and pays +10 coins, plus +6 × N damage.
- **Hydraulic Press** (Score 3 matches on 9 or fewer cards): Board Wipes blast 3 random cards; on 9 or fewer cards, every 3rd match grants +1 Overshield and multiplies damage by ×1.25 per N.
- **Garbage Fire** (Crush 4 cards with Trash Compactor): Every Compactor crush ignites 2 cards, Board Wipes ignite 4 more, and every match adds +6 × N damage.

### Giant Card

Merges 4 neighboring cards into 1 Giant Card (leaving 3 fewer cards on the board to scan). Matching the Giant Card multiplies your match by ×3.

- **Colossus Shine** (Match the Giant Card 3 times): Every new Giant Card arrives Holo and matching a Holo card adds +7 × N damage across the fight.
- **Titan Footprint** (Match the Giant Card 3 times): Grows the board by 3 cards, stamps +3 permanent Board-Slot Power when you match a Giant Card, and adds +6 × N.
- **Giant Shatter** (Match the Giant Card 5 times): Blasts 4 random cards, triggers a bonus Echo Match, and makes all future matches deal ×1.25 damage, then ends.

### Paint Roller

Matching 3 cards of the same color splashes that exact color onto every touching card on the board and gives each one +2 temporary Card Power.

- **Marked Primer** (Make 3 single-color matches): Paint Roller also stamps 1 Mark onto every splashed card, and Marked matches add +6 × N damage.
- **Monochrome Flood** (Make 4 single-color matches): Every 3rd Paint Splash fires a bonus Echo Match, and same-color matches add +6 × N damage.
- **Wet Varnish** (Make 3 single-color matches): Every Paint Splash turns 1 card Holo and stamps +2 permanent Board-Slot Power on matched spots, plus +5 × N.

### Neat Freak

Automatically sorts the whole board neatly by color and shape after every match. Matching 3 cards sitting together in one touching cluster deals +60% damage.

- **Rainbow Shelf** (Land 3 Neat Freak clusters): Every touching Neat Cluster refills 1 Holo card, and Holo matches gain +6 × N damage.
- **Tidy Ledger** (Land 3 Neat Freak clusters): Every Neat Cluster pays +4 coins and stamps +2 permanent Board-Slot Power on matched spots, plus +5 × N.
- **Spotless Ward** (Make 4 clean matches): Every 3rd Neat Cluster cleanses a hazard and grants +1 Overshield, and a 3+ clean streak adds +5 × N damage.

### Polar Opposites

Make a match sharing no colors with your last match (like Orange → Blue) or no shapes (like Circles → Bolts) to deal ×2 damage.

- **Magnetic Poles** (Trigger Polar Opposites 3 times): True Opposites (zero colors AND shapes shared) add +100% more, every Polar Opposite links 1 pair, plus +6 × N.
- **Spectrum Flip** (Trigger Polar Opposites 3 times): Every Polar Opposite adds +2 seconds and stamps +2 permanent Board-Slot Power on matched spots, plus +6 × N.
- **Antimatter Burst** (Trigger Polar Opposites 4 times): Fires a cross laser for +50 damage, triggers a bonus Echo Match, and boosts future matches by ×1.35, then ends.

### Keystone Crown

Crowns the 1 card on the board that belongs to the most possible matches and shows its match count. Pure scanning aid — adds no bonus damage.

- **Royal Insight** (Match a Crowned card 3 times): Every 3rd Crowned card matched grants +1 Hint and freezes the clock for 2s, while held Hints add +5 × N.
- **Crown Treasury** (Match a Crowned card 3 times): Every Crowned card matched pays +3 coins and every 3rd turns a card Holo, plus +5 × N damage.
- **Sovereign Clock** (Match a Crowned card 4 times): Every Crowned match adds +1.5 seconds and every 4th triggers a bonus Echo Match, plus +4 × N damage.

### Golden Goose

Places 1 fragile Golden Egg on a card each wave. Every match made without touching it hatches a Holo (35%) or Gold (+3 coins) card elsewhere; matching the Egg breaks it for the wave.

- **Twin Nest** (Hatch 3 Golden Eggs without breaking the Egg): Every safe match without the Egg hatches 2 cards instead of 1, and Holo matches gain +6 × N damage.
- **Gilded Shield** (Hatch 3 Golden Eggs without breaking the Egg): Every 3rd Golden Egg hatch grants +1 Overshield and heals 1 heart, while every match adds +6 × N damage.
- **Golden Omelet** (Match 3 Holo cards): Drains all Holo cards on board for +30 damage and +20% future damage each, plus +12 coins, then ends.

## Heroes

| Hero | What they were | Passives |
|---|---|---|
| Orange Tabby | Scrappy Brawler: hits harder when hurt and survives a knockout. | **Nine Lives**: Once per fight, a knockout leaves you on 1 heart. Starts Wave 1 with 1 Overshield (blocks any 1 hit in Wave 1).<br>**Scrappy**: +4 claw damage on every match, plus +3 per missing heart. |
| Sly Fox | Speed Demon: powers up when you make matches quickly. | **Combo**: Keep matches within 6.5s to build Combo and deal more damage (+5 per step, up to +15; a little longer with 4 or 5 features). A mistake breaks it.<br>**Hot Streak**: Every 3 Combo steps powers up your next manual match for +15 damage and +50% extra damage. |
| Panda | Last Stand: deals double damage when down to your final heart. | **Last Stand**: While at 1 heart, you deal Double Damage. |
| Emperor Penguin | Patient Sniper: hits harder when you take your time and slows enemies on Rainbow matches. | **Patience**: A match made 4s+ after the last one deals +15 damage (keeps ticking during Deep Freeze).<br>**Deep Freeze**: Every Rainbow match (all 3 colors) slows enemies & freezes timers in timed fights for 2.5s while Patience keeps ticking. |
| Corgi | Board Shaper: fills the board with glowing bonus cards and refreshes it regularly. | **Zoomies**: Every 5th manual match deals a fresh, clean board. Also creates 2 glowing Power cards (+5 bonus damage) and grants 1 Shield.<br>**Fetch**: Matching a glowing Power card (+5 bonus damage), Gold coin card, or shimmering Holo bonus card brings a new bonus card onto your board. |
| Axolotl | Tide Counter-Striker: makes enemy attacks easier to counter and triggers bonus Echo matches. | **Big Scoop**: Every 6th manual match triggers an Echo Match (full match damage & all on-match effects).<br>**Tidal Counter**: +35% wider Perfect Parry window (matching in the golden sweet spot of an enemy attack bar). Parries deal +8 damage and speed up Big Scoop by 2. |
| Cairn Turtle | Turtle Spot: grows a special board spot bigger every time you match on it, or shatters it if you skip it too many times. | **Turtle Spot**: + One board spot has a Turtle icon (starts at +10 damage); every match on it adds +10 damage to that spot. − While active, matches without it deal 15% less, and 3 matches in a row without it shatter the spot for Double its damage (ending both the spot and its penalty). |
| Ember Tiger | Ember Chainer: lights a burning card after every match — keep catching them in time for bigger and bigger hits. | **Crucible Blaze**: + Every match lights 1 Ember card for 8s. Matching it anytime before time runs out adds +15 damage, growing by +15 for each burn in a row (+15, +30, +45…). − Skipping a live Ember deals 20% less, burned-out Embers turn into Ash Duds, and either resets your bonus. |
| Plump Pig | Color Climber: powers up when each match has more differing features than the last. | **Chromatic Ladder**: + Make matches with more differing features in a row (1, 2, 3, or 4) to climb for +6 (×1.2), +12 (×1.35), and +20 (×1.55) plus +1 evolution charge at step 3+. − Repeating the same number of differences twice in a row deals 15% less and resets. |
| Bandit Raccoon | Masked Forger: turns close near-misses into bonus matches with a special stamp. | **Counterfeit Stamp**: + Start with a Forgery Stamp (recharges every 2 honest manual matches) so 1-feature near-misses count as full matches (+12 damage and ×1.35). − Honest matches deal 10% less, and any un-forged mistake costs 2 hearts. |
| Crafty Platypus | Memory Trickster: flips fresh cards face-down for big bonus hits if you remember them. | **Shell Game**: + After every match, 1 new card flashes face-up for 2.5s before flipping face-down. Matching a face-down card deals ×1.3 and adds +30% per face-down match in a row. − Skipping face-down cards resets your chain, and missing on one flips it up and costs 3s or 1 move (Free Peek anytime). |
| Chill Capybara | Storm Caller: matches all-bolt cards to summon a storm that adds extra features for huge hits. | **Voltaic Storm**: + Match all Bolts to start a 9s Storm that adds +1 board feature like Shading (up to ×5 damage); match all Bolts again to add a 2nd feature like Background Color (up to ×30 damage) and +9s. − Matches outside a Storm deal 15% less, and failing to match without a hint in 9s costs 1 heart. |
| Sleepy Sloth | Ambush Napper: waits to charge up a big match, then chains fast follow-up matches. | **Slow Stretch**: + Pause up to 7.5s to boost your next match up to ×1.5. After your 1st match, a 2nd match within 4.5s hits ×1.25, and a 3rd match within 4.5s deals Double Damage. − Fail to make your 2nd match within 4.5s and you lose 1 heart (cannot knock you out at 1 heart). |
| March Hare | Rhythm Conductor: powers up when you make matches in a steady beat. | **The 4/4 Pocket**: + Match inside the beat window (1.8s–5.2s; Perfect Parries always count) to build Harmony (+4 damage and +10% per stack, up to 5); at Peak Harmony (4+ stacks), every 2nd beat doubles your next weapon trigger. − Matching too early or too late deals 15% less and resets Harmony. |
| Monkey | Tap-Order Trickster: makes the last card you tap in a match worth way more than the rest. | **Third-Card Crown**: + Your 3rd selected card in a match deals Triple Damage (and boosts Holo shine and Gold coins too)! − Your 1st and 2nd selected cards count for half — pick your strongest card 3rd. |

## Levels

### Sunny Meadow

| Level | Name | Foe | Taught |
|---|---|---|---|
| 1-1 | First Light | Scout Bloop | How to Match |
| 1-2 | Orange Clover | Poko-Spike | Hearts |
| 1-3 | All Kinds | Gloop-Hop | All Unique Match |
| 1-4 | Boom Practice | Flip-Blink | Weapon Belt |
| 1-5 | Counting 1-2-3 | Tally-Pip | New Trait: Number |
| 1-6 | Rainbow Hunt | Prism-Wing Zyl | Rainbow Matches |
| 1-7 | Star Power | Toot-Quill | Big Hits |
| 1-8 | Shiny Loot |  | Bling-Digger |
| 1-9 | First Awakening | Feint-Pip | The EVO Counter |
| 1-10 | Colander Clash |  | Armored Card |
| 1-5F (side path of 1-6) | Fox Den |  | Sly Fox: Combo & Hot Streak |
| 1-4D (side path of 1-4) | The Back Field | Cardboard UFO Dummy | Cardboard UFO Dummy |

### Crash-Site Woods

| Level | Name | Foe | Taught |
|---|---|---|---|
| 2-1 | Ticking Clock |  | The Clock |
| 2-2 | Evolution Rising | Ember-Gloop | Evolutions |
| 2-3 | A Little Help |  | Hints |
| 2-4 | Fuse Woods | Buzz-Fuzz | Time Bombs |
| 2-5 | Tangled Thicket | Snare-Spinner | Snares |
| 2-6 | Power Up |  | Power & Holo Cards |
| 2-7 | Junk Drawer |  | Duds |
| 2-8 | Lights Out |  | Face-Down Cards |
| 2-9 | Prism Rush | Glint-Bot | Escalating Purity |
| 2-10 | The Web |  | Opening Bomb |
| 2-5C (side path of 2-6) | Corgi's Yard | Napper-Tug | Corgi: Zoomies & Fetch |
| 2-8B (side path of 2-8) | Panda's Grove | Ram-Grudge | Panda: Last Stand |
| 2-9P (side path of 2-9) | Ice Floe |  | Emperor Penguin: Patience & Deep Freeze |

### S.S. Galaxy Noggin

| Level | Name | Foe | Taught |
|---|---|---|---|
| 3-1 | Fourth Trait | Cinder-Dish | Shading & Surges |
| 3-2 | Sabotage! |  | Weapon Slots |
| 3-3 | Wave Squad | Drone-Bip, Trooper-Bop, Matriarch Vox | Waves |
| 3-4 | Market Day | Hustle-Giggle, Haggler-Zing, Tycoon Giggle-Dome | Coin Rush |
| 3-5 | Dam Breaker | Dam-Bot Chomp | Surge Mastery |
| 3-6 | Fortune's Wheel |  | Double or Nothing |
| 3-7 | Drill Shaft |  | Shrinking Board |
| 3-8 | Color Me Gone |  | Shifting Cards |
| 3-9 | Sticky Talons |  | Time Thief |
| 3-10 | Stampede |  | Restless Foe |
| 3-3E (side path of 3-3) | Detonator Bay |  | Bomb Swarm |
| 3-3E2 (side path of 3-3E) | Circuit Trap |  | Circuit Trap |
| 3-5P (side path of 3-5) | Axolotl's Lagoon |  | Axolotl: Big Scoop & Tidal Counter |
| 3-8E (side path of 3-8) | The Deep |  | The Deep |

### Planet Noggin-9

| Level | Name | Foe | Taught |
|---|---|---|---|
| 4-1 | Ride the Wave | Wave-Surfer Vex | Ride the Wave |
| 4-2 | Buzzing |  | Overclocked Clock |
| 4-3 | Circling |  | Regeneration |
| 4-4 | Glass Cannon |  | Glass Cannon |
| 4-5 | Cold Justice |  | Harsh Penalty |
| 4-6 | Tick Tock |  | 15s Countdown Card |
| 4-7 | Vortex Shuffle |  | Board Shuffle |
| 4-8 | Polar Night |  | Cryo-Cortex |
| 4-9 | The Glare |  | The Glare |
| 4-10 | Dominion Pass |  | Fang-Dominion |
| 4-11 | Observatory Spire |  | Arch-Psychic Draconis |
| 4-2E (side path of 4-2) | Slam Arena |  | No Hesitation |
| 4-2E2 (side path of 4-2E) | Pulse Ridge |  | Razor-Pulse |
| 4-5E (side path of 4-5) | Sentinel Ruins |  | Double Armor |
| 4-7E (side path of 4-7) | Hoarder's Vault |  | Elite Foe: Hoarder |
| 4-7E2 (side path of 4-7E) | Oracle Chamber |  | Oracle Chamber |

### Overlord’s Citadel

| Level | Name | Foe | Taught |
|---|---|---|---|
| 5-1 | Tentacle Dock |  | Tentacle Lock |
| 5-2 | The Devourer |  | Void-Maw Omega |
| 5-3 | Last Light |  | No Mercy |
| 5-4 | Quill Deck |  | Needles |
| 5-5 | Starfall | All the Brains | All the Brains |
| 5-5B | Nebula Vortex | Nebula Tri-Hydra, Nebula Tri-Hydra, Nebula Tri-Hydra | Nebula Tri-Hydra |
| 5-5C | Chrono Spire | Chrono-Architect Zero | Chrono-Architect Zero |

## Everything a level could teach

- **How to Match**: Pick 3 cards where Shape and Color are each all the same, or all different.
- **Hearts**: You have 3 hearts — wrong matches cost 1!
- **All Unique Match**: Every active trait different — a bold high-skill match!
- **New Trait: Number**: Cards now show 1, 2, or 3 shapes — all different numbers make an Ascending Match!
- **Big Hits**: Combine your fighter ability and weapons to land a huge hit.
- **Power & Holo Cards**: Power Cards (+5) and Holo Cards (+4 & ×1.2) hit much harder.
- **Weapon Belt**: Hunt shimmering Gold cards (+15 to +25 coins) while your Weapon Belt fires automatically!
- **Rainbow Matches**: All three colors different (orange, blue, purple) — that is all it takes!
- **Time Bombs**: Match the bombed card before 0s for a huge 3×3 Uno-Reverse blast!
- **Coin Drops**: Matches drop coins now — shimmering Gold cards pay +15 to +25 bonus coins!
- **Bling-Digger**: Shimmering +15 to +25 Gold coin cards keep popping up — scoop them all!
- **The Clock**: Beat the foe before the countdown clock hits zero.
- **Snares**: Skip the red Snare — match its green arrow neighbor for a 3×3 blast!
- **Armored Card**: One card takes 3 matches to crack.
- **Hints**: Stuck? Tap the top-right golden bulb to light up a match!
- **Duds**: Junk cards that can't be matched.
- **Face-Down Cards**: Hidden cards flip when you make matches.
- **Overshields**: Block any heart loss — mistakes, bombs, traps, or enemy hits.
- **Surge Mastery**: Ride Trait Surges for a massive ×5 burst.
- **Double or Nothing**: Every hit doubles both ways — and time gear weakens.
- **15s Countdown Card**: Match the countdown card before 0s for a 3×3 Uno-Reverse blast!
- **Board Shuffle**: Every 60 seconds the board scrambles into new positions.
- **Opening Bomb**: Dr. Web-Plunger opens with a live 10-second Bomb — defuse it for a 3×3 blast!
- **Shading & Surges**: Each added trait escalates damage (2 Traits = ×2, 3 = ×5, 4 = ×25) — and Surges add one more!
- **Weapon Slots**: 3 slots to start, 4 after World 1, 5 after World 2 — build a Synergy belt!
- **Waves**: Several alien foes, one after another.
- **Coin Rush**: Three alien waves, extra coins for Camp.
- **Shrinking Board**: Tunnel-Bore pulls 1 card off the board every 20 seconds.
- **Shifting Cards**: Cards change a trait over time.
- **Time Thief**: Every match costs 5 seconds off your clock.
- **Regeneration**: The foe heals over time.
- **Restless Foe**: Go 35 seconds without a match and DJ Ram-Toaster charges.
- **Ride the Wave**: Big base damage + multipliers skyrocket ×5 during a 4th-trait Surge.
- **Overclocked Clock**: Clock runs 20% faster, and every match hits 20% harder.
- **Glass Cannon**: Mistakes cost 2 hearts, and every match deals double damage.
- **Harsh Penalty**: Every wrong match removes 2 extra cards permanently.
- **All the Brains**: Links 3 Synapse cards & audits repeated match patterns — switch patterns to outsmart!
- **Nebula Tri-Hydra**: Three cosmic heads in sequence — shifting traits, 12s Nebula Bombs & 4-Trait Surge!
- **Chrono-Architect Zero**: Swings between HYPER-ERA (fast clock, +50% damage) and STASIS-ERA (frozen clock + Time-Shatter)!
- **Cryo-Cortex**: Hits hurt double. Lasers fizzle.
- **The Glare**: Gaze Drain countdowns, shifting traits, and weaker hint weapons.
- **Fang-Dominion**: Duds, armor and a shrinking board.
- **Tentacle Lock**: Wraps one weapon type every 18s — match the locked card to snap it!
- **Void-Maw Omega**: The board is being eaten.
- **Needles**: One wrong match costs three cards.
- **Elite Foe: Hoarder**: Every match you make costs you a card.
- **Sabotage**: Three random weapon types are cut to a third.
- **Double Armor**: Two armored cards, and blasts & lasers weaken.
- **No Hesitation**: 30 seconds without a match triggers a Heavy Slam (−2 ♥).
- **Bomb Swarm**: Bombs keep coming.
- **The Deep**: Hidden cards, shuffling, and a foe that heals.
- **Arch-Psychic Draconis**: Armored Dragon Scales, a 35% faster clock, and double damage.
- **No Mercy**: No hints, weak time gear, double damage.
- **Circuit Trap**: Shifting traits, fused cards and snares.
- **Razor-Pulse**: A sprinting clock that bites every match.
- **Oracle Chamber**: Hidden cards, shuffles and a short fuse.
- **Cardboard UFO Dummy**: It never falls and there is no clock. Try anything.
- **Orange Tabby: Nine Lives & Scrappy**: Low health is a weapon.
- **Sly Fox: Combo & Hot Streak**: Never stop moving.
- **Panda: Last Stand**: Live on the edge: Double Damage at 1 heart.
- **Emperor Penguin: Patience & Deep Freeze**: Slow, deliberate, deadly.
- **Corgi: Zoomies & Fetch**: Shape the board.
- **Axolotl: Big Scoop & Tidal Counter**: Ride the counter-wave and unleash Echo Matches.
- **Cairn Turtle: Turtle Spot**: Grow one Turtle spot +10 each match — skip it 3 times to shatter it for Double Damage!
- **Ember Tiger: Crucible Blaze**: Chain 8s burning Embers for rising +15 → +30 → +45… damage!
- **Plump Pig: Chromatic Ladder**: Make matches with more differing features in a row — never repeat twice!
- **Bandit Raccoon: Counterfeit Stamp**: Turn exact 1-trait near-misses into explosive Contraband Matches.
- **Crafty Platypus: Shell Game**: Remember newly flipped face-down cards to build a rising blind-match chain.
- **Chill Capybara: Voltaic Storm**: Match All-Bolt matches to flip ON extra traits and ride a 9s lightning dare.
- **Sleepy Sloth: Slow Stretch**: Rest patiently for a boost, then chain 2–3 matches inside 4.5 seconds!
- **March Hare: The 4/4 Pocket**: Hit the pulsing emerald beat pocket — never rush, never drag.
- **Monkey: Third-Card Crown**: Tap two ordinary cards first, then pick your strongest card 3rd for Triple Damage!
- **The Workshop**: Spend coins on permanent upgrades & weapon tuning at Camp.
- **Escalating Purity**: Climb from simple matches up to All Unique Matches!
- **Evolutions**: Pick 1 of 3 Evolutions per weapon — hit its in-fight goal to awaken it!
- **Bounty Board**: Every Armory weapon opens its own Bounties — unlock Evolutions & new gear!
- **Countering**: Make a match while a foe winds up to shatter their attack for huge Counter damage!
- **Specific Counters**: Match the foe’s counter rule to shatter their attack for massive damage!
- **The EVO Counter**: Every evolution raises your EVO Counter by +1 and supercharges your other evolutions!
- **Swap Lenses**: Replace one rule on a weapon cleanly — zero clutter, 100% free to move!

## Workshop upgrades

Heavy Hitter (3 levels) · Tough Hide (3 levels) · Lucky Purse (5 levels) · Hourglass (3 levels) · Sharp Eyes (3 levels) · Weapon Belt (1 level) · Evolution Lab (3 levels)

## Bounties

215 small quests, most of them for one weapon. Those that were not:

- **Evolution Alchemist**: Trigger 5 Weapon Evolutions across Adventure fights.
- **Star Collector**: Complete all Optional Challenges on 4 different Adventure stages.
- **Giant Slayer**: Knock out 3 optional side-branch foes.
- **Treasure Hoard**: Accumulate 1,500 lifetime coins across Adventure runs.
- **Counter Virtuoso**: Land 15 Parries across Adventure fights.
- **Pack Leader**: Earn a knockout win with 4 different fighters.
- **Full-Belt Overdrive**: Trigger 3 different Weapon Evolutions in the same fight.
- **Ascending Mind**: Trigger 10 Escalating Purity chains across Adventure fights.

## Starfall Summit: events

- **The Shattered Star Shrine**: Absorb the Core (Lose 1 ♥ → Draft a Level 2 weapon & gain +1 Evolution Lab (Permanent Evolutions power up faster)); Pocket the Starlight Dust (Gain +65 coins with zero risk); Warm by the Basin (Heal +2 ♥)
- **The Runic Anvil**: Overclock Forge (Lose 1 ♥ → Upgrade a chosen weapon by +2 Levels (up to Lv 5)); Careful Polish (Upgrade a random weapon by +1 Level for free); Salvage Star-Iron (Gain +2 base damage on every match)
- **The Mirror Pond**: Draft from Your Reflection (Pay 35 coins → Draft 1 of 3 Level 2 Synergy Weapons); Drink the Starlight (Restore to FULL Hearts); Toss a Lucky Coin (Gain +2 Starting Hints & +20 coins for the rest of the run)
- **The Wandering Alchemist**: Drink the Volatile Elixir (Lose 1 ♥ → Draft a Level 2 weapon & gain +2 base damage on every match); Drink the Crimson Brew (+1 Max Heart & Heal +2 ♥); Pocket the Resonance Flask (+1 Evolution Lab (Permanent Evolutions power up faster) & +1 opening Board-Slot Power)
- **The Gambler's Table**: Roll High Stakes (45 coins) (65% chance: win +135 coins & a free Weapon (or upgrade at 6/6)! 35% chance: lose 45 coins); Take the House Freebie (Guaranteed +40 coins); Keep Walking (Gain +8s on every future timed fight)
- **The Sleeping Guardian's Hoard**: Challenge the Guardian! (Fight an immediate Elite for DOUBLE coins + full Elite loot!); Tiptoe with a Pouch (Safely grab +55 coins without waking anyone)
- **The Starfall Archive**: Study Weapon Tomes (Upgrade a chosen weapon +1 Level & gain +1 opening Board-Slot Power); Transcribe Evolution Blueprints (+1 Evolution Lab (Permanent Evolutions power up faster) & +10% Summit Resonance damage); Memorize Pattern Tables (+2 Starting Hints & +8s on every future clock)
- **Bounty Hunter's Arsenal**: Blood Pact for Gear (Lose 1 Max ♥ (min 3) → Draft a Level 2 weapon + gain +85 coins); Share Bandages (Heal +3 ♥); Quick Sparring Drill (+4 base damage on every match)
- **The Mystery Crate**: Crack Open the Crate (55 coins) (Receive a Level 3 Synergy Weapon (or upgrade/swap at 6/6)!); Trade for Trail Supplies (Free +1 Starting Hint & +35 coins)
- **The Prism Obelisk**: Attune Your Belt (Upgrade TWO random held weapons by +1 Level, take 1 ♥ recoil); Harvest a Prism Shard (Gain +4 base damage on every match, +1 opening Board-Slot Power & +1 Evolution Lab (Evolutions power up faster)); Bask in Warm Light (+1 Max Heart & Heal +1 ♥)
- **The Starlight Cairn**: Channel the Cairn (40 coins) (Pay 40 Coins → Upgrade a chosen weapon by +1 Level & gain +1 opening Board-Slot Power); Draw Starfall Sparks (+1 Evolution Lab (Permanent Evolutions power up faster) & +1 opening Board-Slot Power); Rest Beside the Stones (Heal +2 ♥ & pocket +35 coins)
- **The Echoing Cavern**: Follow the Echo (Draft 1 of 3 Synergy Weapons for free!); Listen to the Acoustics (Gain +2 Starting Hints & +25 coins for the rest of this climb); Shatter a Resonance Crystal (Gain +2 base damage on every match)

## Starfall Summit: daily mutators

- **Evolution Surge**: Start with +1 Evolution Lab tier — permanent evolutions need 1 fewer step to power up again (minimum 2).
- **Double Elites**: +1 Elite room per Act map and +35% bonus coins from every Elite victory.
- **Gamble Mastery**: Start with +45 coins, +1 Hint, and boosted Board Gamble offers.
- **Hyper Parries**: Foes wind up 12% faster, and every Parry pays +8 bonus coins.
- **Golden Bazaar**: Start with +60 coins and enjoy 15% off all Merchant Shop wares.
- **Starfall Sprint**: Start with −1 Max Heart (min 3), +4 base match damage, and +1 Starting Hint.

## Starfall Summit: ascensions

0. Standard Climb — balanced 1-Act Summit gauntlet.
1. More Elites stalk the Summit (+1 Elite per map).
2. All foes gain +15% HP.
3. Start with −1 Max Heart.
4. Fight clocks are 8% shorter.
5. Specific Counter-Parries appear earlier in the climb.
6. Merchant prices rise by 15%.
7. Elites and Bosses gain +15% bonus HP and extra traps.
8. All foes gain +15% HP and telegraphed attacks wind up 8% faster.
9. Foe telegraphed attacks wind up another 8% faster.
10. Start with 25 fewer Coins.
11. All foes gain another +15% HP.
12. Fight clocks shorten by another 4%.
13. Elites and Bosses gain another +15% HP.
14. Merchant prices rise another 10%.
15. All foes gain +15% HP and telegraphed attacks wind up another 8% faster.
16. All foes gain another +10% HP.
17. Start with another −1 Max Heart (min 3).
18. Elites and Bosses gain another +10% HP.
19. Fight clocks shorten by another 4%.
20. STARFALL APEX — final gauntlet (+15% Elite & Boss HP & faster Parries).
