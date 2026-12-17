/**
 * Plain-English, zero-number 1-sentence summaries for all 69 Armory weapons and
 * all 207 Weapon Evolutions — matching the Fighter Gold Standard (`fighters.ts`).
 *
 * Shown on the collapsed card surface so any newcomer can read a card once and
 * immediately understand what it does; exact numbers, formulas, `{evo}` scaling,
 * growth tracks, stats, and synergy tags stay neatly inside `Details ▾`.
 */
import type { Weapon } from '@/types';
import type { WeaponEvolutionDef } from '../types';

/** Grandma-readable 1-sentence summaries for every Armory weapon (zero digits, zero math symbols). */
export const WEAPON_SUMMARIES: Readonly<Record<string, string>> = {
  // ── Classic / Core Armory ────────────────────────────────────────────────
  'blast-powder': 'Matching all Circles can explode every touching card — and it stays on your belt forever.',
  'field-stone': 'Starts every fight with extra cards on the board.',
  'growth-seed': 'Your matches can add a new card to the board and give every current card bonus power.',
  'flint-spark': 'Matching all Orange cards can ignite a rising wildfire across every touching card and leave lasting power on your matched spots.',
  'life-vessel': 'Starts every fight with an extra max heart and gives matches a chance to heal you.',
  'mending-charm': 'Your matches can heal a heart, or grant a protective shield when your hearts are already full.',
  'crystal-orb': 'Starts every fight with extra hints, and using a hint briefly freezes the clock and enemy.',
  'seeker-lens': 'Your matches can earn hints, and every unspent hint you hold makes your matches hit harder.',
  'fortunes-favor': 'Earns bonus coins from matches and turns a card into a Gold coin card every few matches.',
  'chrono-shard': 'Adds extra time and slows the clock in timed fights, or boosts match damage in untimed fights.',
  'time-drop': 'Your matches can add extra seconds to the clock, or deal bonus damage in untimed fights.',
  'prismatic-ray': 'Your matches can fire a laser straight across an entire row or column.',
  'chaos-shard': 'Your matches can bounce energy into random extra cards for free bonus hits.',
  'echo-stone': 'Your matches can automatically trigger a bonus Echo Match that fires your other weapons too.',
  'chain-reaction': 'Your matches can trigger bonus Echo Matches that can even chain into a second Echo Match.',
  'temporal-rift': 'Your matches can add extra time, and every time gain can trigger a bonus Echo Match.',
  'soul-harvest': 'Ricochets into extra cards, and extra cards you destroy can heal you and strike the enemy back.',
  'cascade-core': 'Your matches can trigger bonus Echo Matches that can light a card on fire.',
  'fortunes-blessing': 'Creates Gold coin cards, pays extra coins on special cards, and can turn earned coins into hints.',
  'life-link': 'Starts with an extra heart and wave shield, blasts cards at full hearts, and blasts back if you get hurt.',
  connector: 'Links pairs of board spots so clearing one clears both, carrying unbroken links into the next wave.',
  'web-weaver': 'Starts every wave with linked cards, spins new links regularly, and hits the enemy whenever a link snaps.',
  'echo-chamber': 'Starts every wave with linked cards and adds extra time whenever a link snaps.',
  'neural-network': 'Links board spots that can branch into a third card and deal bonus damage when snapped.',

  // ── Adventure Damage & Tricks ────────────────────────────────────────────
  'rainbow-charm': 'Rainbow matches with all three different colors deal big bonus damage.',
  'clarity-lens': 'Every few matches, briefly makes one card feature match across the whole board and boosts every card.',
  'war-drum': 'Making quick matches in a row slams the enemy and powers up every card on the board.',
  'amplifier-coil': 'Your matches can shock the enemy and double your very next weapon trigger.',
  pinata: 'Hangs a sticky Piñata on a card — match it twice to crack it open for big bonus damage.',
  'catalyst-prism': 'Rainbow matches deal bonus damage, turn a card shimmering Holo, and charge your evolutions.',
  'rally-horn': 'Powers up your opening match each wave and every few matches, growing permanently when triggered with all Bolts.',
  'revenge-linker': 'Links cards every few matches or when you defuse a trap, and blasts back if you lose a heart.',
  magnet: 'Marks a card after each match so including Marked cards in future matches deals bonus damage.',
  'bounty-poster': 'Marks every card with a Wanted feature so matching Wanted cards deals bonus damage.',
  'mirror-shard': 'Reusing a spot from your previous match deals bonus damage and powers up that spot for the fight.',
  'odd-one-out': 'Rewards matches where almost every feature is the same and only one feature differs.',
  'devils-bargain': 'Starts you down a heart, and makes every match hit harder for each heart you are missing.',
  snowball: 'Every match in a row adds growing damage with no limit, until a mistake resets it.',
  'collectors-album': 'Collect one-feature-different matches for each card feature to stamp pages and earn a big finish.',
  'wild-card': 'Can deal a shimmering Wild Card that completes any match and powers up every card on the board.',
  'twin-seed': 'Can deal an exact twin of another card — matching one pops its twin for free bonus damage.',
  'glass-sword': 'Adds strong damage to every match, but breaks if you miss or wait too long until you repair it.',
  'fog-lantern': 'Can deal a face-down card that soon flips up with big bonus damage.',
  understudy: 'Copies whatever weapon sits directly to its left on your belt.',
  'encore-mask': 'Fires a big blast and powers up your next match whenever any evolution awakens again or finishes.',

  // ── Board Gambles & Spatial Tactics ──────────────────────────────────────
  'cursed-idol': 'Can deal a locked cursed card that soon lifts into a big Marked reward — or spreads to a neighbor.',
  'chain-gang': 'Chains two cards together — match both at once for big damage, or a lone match leaves it Sticky.',
  'thorn-bush': 'Can grow thorns on a card — clear it before the timer runs out for big damage, or lose a heart.',
  rust: 'Unused cards lose power each match until the oldest one turns golden for huge damage and coins.',
  'tar-pit': 'Turns one row Sticky so cards need two hits, and adds bonus damage whenever you match inside it.',
  decoy: 'Can deal a hidden near-twin card — spot and match the near-twin pair together for huge damage.',
  'long-fuse': 'Can deal a burning fuse card — match it when the fuse turns red for big damage, or it becomes a dud.',
  'ice-block': 'Freezes one card until you make a few matches, then thaws it into a supercharged Holo card.',
  'greedy-chest': 'Marks a card as a treasure chest that grows richer every match you wait, resetting on a mistake.',
  tightrope: 'Rewards matching on or beside your previous match spots, while stepping off the trail weakens your hit.',
  'hot-potato': 'Marks a card that jumps around the board for fiery bonus damage, while mistakes cost extra hearts.',
  'card-lasso': 'Draws a rectangle around your match and rewards you for trapping untouched cards inside it.',
  'bowling-ball': 'Matching cards in the same row or column bowls through that line — align all three for a huge strike!',
  'board-pendulum': 'Alternate matches between the top half and bottom half of the board for growing hits and middle blasts.',
  'long-shot': 'Match three cards that do not touch each other for bigger damage the farther apart they sit.',
  'bingo-card': 'Stamps every spot you match — finish any row, column, or diagonal to blast the whole line!',
  'falling-tiles': 'Drops cards downward into cleared spots like blocks, giving fallen cards extra power for every row dropped.',
  'trash-compactor': 'Shrinks and crushes a card after every match until the walls slam shut for a huge board wipe.',
  'giant-card': 'Fuses four neighboring spots into one oversized Giant Card that triples your match when used.',
  'paint-roller': 'Matching three cards of the same color splashes that color and extra power onto touching neighbors.',
  'neat-freak': 'Automatically sorts the board by color and shape, rewarding matches made from three touching cards.',
  'polar-opposites': 'Doubles your match damage when it shares no colors or no shapes with your previous match.',
  'keystone-crown': 'Crowns the single card involved in the most live matches so you can spot matches faster.',
  'golden-goose': 'Places a fragile Golden Egg on a card — avoid matching it so every other match hatches Holo or Gold cards.',
};

/** Grandma-readable 1-sentence summaries for every Weapon Evolution (zero digits, zero math symbols). */
export const EVOLUTION_SUMMARIES: Readonly<Record<string, string>> = {
  // Blast Powder
  'blast-powder:cluster-charge': 'Matching a Marked card blows up its entire column and grows stronger with evolutions.',
  'blast-powder:napalm-payload': 'Explosions can light nearby cards on fire, and Orange matches hit harder as evolutions awaken.',
  'blast-powder:supernova-core': 'Explosions gain a rising chance to wipe the whole board as you make all-different-number matches.',

  // Rainbow Charm
  'rainbow-charm:spectrum-flare': 'Briefly turns card shading on for bigger hits, powering up spots whenever you make a full Rainbow match.',
  'rainbow-charm:chroma-cascade': 'Rainbow matches refill shimmering Holo cards, and parrying with a Rainbow triples your next match.',
  'rainbow-charm:prismatic-apotheosis': 'One-time finisher: your next single-color match shatters that whole color and boosts future hits.',

  // Flint Spark
  'flint-spark:cinder-trail': 'Burned cards refill Orange with lasting spot power and shrink the board for stronger small-board hits.',
  'flint-spark:smelting-forge': 'Puts out fires to supercharge future damage, while Blue matches heal you and hit harder.',
  'flint-spark:hellfire-corona': 'Burning a Sticky card melts it right away, lights its whole row on fire, and boosts fire damage.',

  // Prismatic Ray
  'prismatic-ray:sweep-beam': 'Stops Circles from refilling so Triangle matches fire row lasers and turn a whole row into Triangles.',
  'prismatic-ray:prism-refraction': 'Turns cards shimmering Holo so Holo lasers fire in a cross shape for massive board clears.',
  'prismatic-ray:orbital-lance': 'Lasers stop breaking cards and instead Mark them with huge temporary power for giant matches.',

  // Chaos Shard
  'chaos-shard:pinball-frenzy': 'Stops Triangles from refilling so Circle ricochets bounce even more and refill Circles.',
  'chaos-shard:butterfly-effect': 'Ricochets shrink the board tighter and bounce more often the smaller the board becomes.',
  'chaos-shard:shatterstorm': 'Fires extra ricochets right away and turns any board wipe into a flurry of spot-empowering bounces.',

  // War Drum
  'war-drum:battle-cadence': 'Quick matches stamp lasting power across a cluster of spots around your match.',
  'war-drum:thunder-anthem': 'Building a fast Speed Combo powers up cards and widens Parries for massive combo hits.',
  'war-drum:warpath-crescendo': 'One-time finisher: cashes in your Speed Combo to boost all future matches and power up every spot.',

  // Rally Horn
  'rally-horn:vanguard-blast': 'Rally Horn fires twice as often and permanently grows stronger each time it sounds.',
  'rally-horn:counter-fanfare': 'One-time finisher: your next Parry doubles Rally damage and boosts all future matches for the fight.',
  'rally-horn:brass-apocalypse': 'Every Rally blast clears an entire row and fires a bonus Echo Match.',

  // Piñata
  'pinata:candy-barrage': 'Parrying with a Piñata packs the entire right column with fresh Piñatas and supercharges Piñata hits.',
  'pinata:powder-keg': 'Circle matches hang a Piñata, and matching two Piñatas at once wipes the entire board.',
  'pinata:gilded-jackpot': 'Every other Piñata you crack turns all surrounding cards shimmering Holo and boosts Holo bonuses.',

  // Amplifier Coil
  'amplifier-coil:overvolt-arc': 'Whenever Amplifier Coil fires, those spots refill as all Bolts and supercharge match damage.',
  'amplifier-coil:power-grid': 'Links several card pairs so breaking links doubles your next weapon trigger and boosts linked boards.',
  'amplifier-coil:harmonic-overload': 'One-time finisher: spends a little clock time to triple your next match and boost future hits.',

  // Marker (Magnet)
  'magnet:lodestone-pull': 'Matching a Marked card links the old spot to the new Mark and turns it Pink.',
  'magnet:shrapnel-magnet': 'Every other match without Marks fires a laser across a Marked row and boosts unmarked matches.',
  'magnet:gold-detector': 'Matching a Mark with all Bolts refills fresh Bolts and boosts both Marks and Bolt matches.',

  // Bounty Poster
  'bounty-poster:dead-or-alive': 'Every other Wanted match spends some coins to fire a bonus Echo Match.',
  'bounty-poster:most-wanted': 'Parrying with a Wanted card instantly claims every Wanted card on the board for huge damage.',
  'bounty-poster:witch-hunt': 'Skipping a Parry spends coins to grant a shield and place fresh Marks across the board.',

  // Mirror Shard
  'mirror-shard:hall-of-mirrors': 'Matching mirrored left-right board spots also triggers Mirror Shard and can create Holo cards.',
  'mirror-shard:looking-glass': 'Reused Mirror spots gain big lasting power and refill with matching numbers.',
  'mirror-shard:silver-reflection': 'One-time finisher: drains all your lasting spot power for one giant blast and stronger future hits.',

  // Odd One Out
  'odd-one-out:spot-the-difference': 'One-difference matches clear extra Shading for a free hint and multiply damage with evolutions.',
  'odd-one-out:outlier-surge': 'Stops other weapons from evolving and drops Orange refills to supercharge one-difference matches.',
  'odd-one-out:purity-conductor': 'Same-number, one-difference matches keep refilling matching numbers for steady repeat hits.',

  // Collector's Album
  'collectors-album:sticker-book': 'One-time finisher: finishing your Album wipes the board, starts a new Album, and boosts future hits.',
  'collectors-album:foil-edition': 'Album pages turn cards Holo, finishing triggers an Echo Match, and multi-Holo matches hit huge.',
  'collectors-album:mint-completion': 'Stops your stamped colors from refilling and multiplies every match as evolutions awaken.',

  // Snowball
  'snowball:avalanche-roll': 'Drops Triangles so Circle matches build Snowball faster and deal massive damage once Snowball is huge.',
  'snowball:frostbite-glide': 'Blue matches freeze a Sticky Holo card that guards your Snowball streak and multiplies damage.',
  'snowball:glacier-juggernaut': 'One-time finisher: cashes in a big Snowball streak to wipe the board and boost all future matches.',

  // Glass Sword
  'glass-sword:tempered-edge': 'Whenever Glass Sword shatters and repairs itself, it boosts future hits, widens Parries, and creates Holo cards.',
  'glass-sword:knife-edge-parry': 'Costs one max heart so Glass Sword never breaks and every Parry becomes a Perfect Parry.',
  'glass-sword:diamond-cleave': 'One-time finisher: intentionally shatters Glass Sword for a triple-damage blast and stronger future hits.',

  // Devil's Bargain
  'devils-bargain:blood-tithe': 'Skipping a Parry or spending a shield blasts nearby cards, while missing hearts multiply match damage.',
  'devils-bargain:brimstone-contract': 'Drops Blue refills so Orange or final-heart matches light cards on fire and multiply Orange hits.',
  'devils-bargain:faustian-zenith': 'Stops you from healing — blocked heals blast nearby cards, and fighting at one heart triples evolution scaling.',

  // Tightrope
  'tightrope:high-wire-act': 'Tightrope matches gradually shrink the board tighter so compact matches hit harder.',
  'tightrope:compass-walk': 'Matching in one row or column along the rope empowers that line and triples evolution scaling on streaks.',
  'tightrope:acrobat-encore': 'One-time finisher: cash in a long Tightrope streak for a big blast and stronger future hits.',

  // Understudy
  'understudy:dress-rehearsal': 'Shrinks the board so Understudy copies both its left and right neighbors whenever the board is small.',
  'understudy:body-double': 'Briefly turns Shading on so your left weapon fires twice and Shaded matches build evolutions.',
  'understudy:doppelganger-cast': 'Every other match drains a shimmering Holo card to fire your left weapon twice.',

  // Cursed Idol
  'cursed-idol:evil-eye': 'Every few unlocked Curses heal you, raise your max hearts, and boost your match damage.',
  'cursed-idol:ancient-relic': 'Unlocked Curses turn Pink, and Pink matches smash every locked Curse on the board at once.',
  'cursed-idol:hex-monolith': 'Lets you spend a heart to match locked Curses right away for triple damage and a protective shield.',

  // Chain Gang
  'chain-gang:shackle-line': 'Matching only one chained card turns its partner into a bonus Piñata instead of wasting it.',
  'chain-gang:ball-and-chain': 'Blocks your next board wipe to protect and power up your links while multiplying linked matches.',
  'chain-gang:iron-brotherhood': 'Chained pairs always share the same number, making same-number matches easier and stronger.',

  // Thorn Bush
  'thorn-bush:rose-garden': 'Clearing Thorns heals you and creates Pink Holo cards, with last-second clears hitting for triple.',
  'thorn-bush:bramble-patch': 'Drops Pink refills so Triangle matches refill Triangles and sprout extra high-value Thorns.',
  'thorn-bush:crown-of-thorns': 'Losing a heart or blocking with a shield blasts a full row and boosts all future match damage.',

  // Rust
  'rust:patina-polish': 'Explosions spare Rusted cards and age them faster toward turning golden.',
  'rust:old-powder': 'Every other match spends a few coins so golden cards explode their touching neighbors.',
  'rust:alchemical-gold': 'One-time finisher: spends battle coins to shatter every Rusted card, wipe the board, and boost future hits.',

  // Tar Pit
  'tar-pit:quicksand-snare': 'Matching all three cards inside the Sticky row empowers that row and multiplies damage with evolutions.',
  'tar-pit:mangrove-mire': 'Orange cards in the Sticky row clear the stickiness and light the entire row on fire.',
  'tar-pit:fossil-amber': 'Cracking Sticky cards adds fresh cards to the board and rewards matching on a large board.',

  // Decoy
  'decoy:private-eye': 'Using hints exposes hidden Decoys as Marked Holo cards, and Decoys place extra Marks.',
  'decoy:red-herring': 'Skipping a Parry grants a protective shield and blasts a row, while shielded matches scale with evolutions.',
  'decoy:master-counterfeit': 'Briefly turns Shading on so catching Decoys triggers a Holo Echo Match and multiplies Shaded hits.',

  // Long Fuse
  'long-fuse:countdown-rush': 'Matching a Fuse at the very last moments lights extra cards on fire for huge triple damage.',
  'long-fuse:playing-with-fire': 'Blue matches safely defuse hot Fuses for healing, hints, and growing match damage.',
  'long-fuse:demolition-clock': 'One-time finisher: when two hot Fuses are out, matching one blows up everything and boosts future hits.',

  // Ice Block
  'ice-block:glacier-clock': 'Thawed Ice cards refill all Blue and briefly freeze time, while Blue matches multiply damage.',
  'ice-block:cryo-prism': 'Fire or explosions instantly thaw frozen Ice in a shimmering Holo blast.',
  'ice-block:absolute-zero': 'Stores Echo Matches while a card is frozen and unleashes them all at once when it thaws.',

  // Greedy Chest
  'greedy-chest:treasure-hunt': 'Leaving a treasure chest unopened adds extra cards to the board and drops bonus coins.',
  'greedy-chest:mimic-bite': 'Shrinks the board so chests grow much faster, though opening one too early bites back.',
  'greedy-chest:kings-vault': 'Board wipes double chest loot, and opening a chest with enough evolutions wipes the whole board.',

  // Hot Potato
  'hot-potato:hot-shrapnel': 'Orange matches toss the Hot Potato for fiery bonus damage and refill Orange cards.',
  'hot-potato:sizzle-sprint': 'Drops Circles so fast Hot Potato matches refill Bolts, build Speed Combo, and boost future hits.',
  'hot-potato:volcanic-toss': 'Pauses another evolution for stronger hits while Hot Potato puts out fires to heal and shield you.',

  // Twin Seed
  'twin-seed:burning-twins': 'Twin cards arrive already linked together, making linked boards deal bigger damage.',
  'twin-seed:sprouting-doubles': 'Drops Triangles so Circle matches create Sticky Twin cards for bigger payouts.',
  'twin-seed:mirrored-echo': 'Matching Twins can trigger a same-number Echo Match and strengthen same-number matches.',

  // Fog Lantern
  'fog-lantern:lighthouse-beam': 'Face-down Fog cards flip up Blue, firing a column laser when matched quickly.',
  'fog-lantern:smoke-bomb': 'Using hints flips and Marks every face-down Fog card with extra bonus power.',
  'fog-lantern:whiteout-mirage': 'Flipping a Fog card turns it Holo and briefly enables Shading for stronger Shaded hits.',

  // Field Stone
  'field-stone:fertile-expanse': 'Immediately adds extra cards to the board and boosts your damage for every extra card past normal size.',
  'field-stone:megalith-quiver': 'Matching three cards across one row or column expands the board and permanently powers up that line.',
  'field-stone:horizon-monolith': 'Adds lots of cards and turns the whole board Sticky, rewarding giant boards with massive damage.',

  // Growth Seed
  'growth-seed:overgrowth-bloom': 'Growing the board leaves lasting power along the bottom row, and board wipes grow the board back.',
  'growth-seed:sunflower-harvest': 'One-time finisher: prunes extra cards for big damage, heals a heart, and boosts all future matches.',
  'growth-seed:world-tree': 'Refills favor different numbers, and repeated all-different-number matches grow the board with Holo cards.',

  // Clarity Lens
  'clarity-lens:crystal-focus': 'Clarity turns cards shimmering Holo and can clear Shading for a protective shield.',
  'clarity-lens:prism-optics': 'Clarity locks the board to matching numbers so same-number matches hit for double damage.',
  'clarity-lens:omniscient-sweep': 'One-time finisher: spends held hints to wipe the whole board and boost all future matches.',

  // Wild Card
  'wild-card:jokers-rainbow': 'Wild Cards count as Rainbow matches and briefly turn Shading on for bigger Rainbow hits.',
  'wild-card:stacked-deck': 'Wild Cards arrive Sticky and pay bonus coins whenever you crack them open.',
  'wild-card:chaos-royal': 'Cancels your next board wipe to drop powered-up Wild Cards and supercharge Wild Rainbow matches.',

  // Mending Charm
  'mending-charm:sanctuary-pulse': 'Parrying at full hearts trades one heart for extra board cards and multiplies Parry damage.',
  'mending-charm:phoenix-pyre': 'Every other match heals a heart, and every heal Marks cards, turns a row Sticky, and boosts future hits.',
  'mending-charm:immortal-bloom': 'All-different-shape matches can raise your max hearts and damage, while Orange matches shrink the board.',

  // Life Vessel
  'life-vessel:vital-bastion': 'Fighting at full hearts boosts match damage for every max heart you have, especially while shielded.',
  'life-vessel:bloodline-beam': 'While at full hearts, every other match fires a row laser and leaves lasting power along that row.',
  'life-vessel:titans-pulse': 'One-time finisher: trades one max heart to heal full, blast the enemy, and boost all future matches.',

  // Life Link
  'life-link:heartblast-ward': 'Skipping a Parry or spending a shield blasts nearby cards and links pairs together.',
  'life-link:martyrs-retort': 'Breaking a link grants a protective shield and empowers linked spots, boosting shielded matches.',
  'life-link:crimson-superpulse': 'Drops Orange refills so Pink matches can spend a heart to fire a giant cross laser.',

  // Soul Harvest
  'soul-harvest:reapers-toll': 'Repeated full-heart heals burst for big damage, and getting hurt spends evolutions to heal and shield you.',
  'soul-harvest:pyre-of-souls': 'Orange matches light cards on fire, and burning enough cards heals you back up.',
  'soul-harvest:spectral-choir': 'Repeated heals blast extra cards, and board wipes heal you and boost future damage.',

  // Revenge Linker
  'revenge-linker:tripwire-web': 'Every few matches or defused traps links extra cards, refills Triangles, and boosts Link damage.',
  'revenge-linker:trap-counter': 'Parrying grants a wave shield, clears a board trap, and multiplies your damage with evolutions.',
  'revenge-linker:vendetta-matrix': 'One-time finisher: parrying while a Link is out doubles Link damage and boosts all future matches.',

  // Seeker Lens
  'seeker-lens:hoarders-glare': 'Every unspent hint you hold multiplies your match damage even further.',
  'seeker-lens:seeker-swarm': 'Using a hint Marks all three hinted cards as high-value Sticky targets and boosts future matches.',
  'seeker-lens:eureka-flash': 'Burns all your hints into lasting spot power and multiplies every match while you hold zero hints.',

  // Crystal Orb
  'crystal-orb:time-stop-vault': 'Held hints boost match damage, while Circle matches grant shimmering Holo Circles and fresh hints.',
  'crystal-orb:crystal-garden': 'Using a hint shrinks the board by one card so compact-board matches hit harder.',
  'crystal-orb:astral-archive': 'One-time finisher: spends held hints to unleash bonus Echo Matches and boost all future matches.',

  // Fortune's Favor
  'fortunes-favor:golden-touch': 'Hoarded coins boost match damage, while big spot power and evolutions can be cashed in for piles of coins.',
  'fortunes-favor:gold-rush-blast': 'Every other match spends a handful of coins to blast nearby cards and spark fire.',
  'fortunes-favor:midas-cascade': 'Same-number matches drop bonus coins, deal matching numbers, and boost future hits.',

  // Fortune's Blessing
  'fortunes-blessing:gilded-oracle': 'Marked cards drop extra coins, and earning a hint automatically Marks a card on the board.',
  'fortunes-blessing:treasure-map': 'Every few matches spends coins to add extra cards with lasting spot power and boost damage.',
  'fortunes-blessing:sovereign-mint': 'Drops Bolts so Circle matches refill Circles, empower spots, and rain down bonus coins.',

  // Chrono Shard
  'chrono-shard:tempo-lock': 'Drops Orange refills so repeated Blue matches briefly freeze the clock and refill Blue.',
  'chrono-shard:time-sight': 'Freezes time right away and extends freezes with Blue matches, multiplying damage while time is frozen.',
  'chrono-shard:chronosphere': 'Bolt matches refill Bolts, add extra seconds, and charge up your other evolutions.',

  // Time Drop
  'time-drop:golden-hour': 'Taking your time cashes in Speed Combo for extra seconds and puts out fires to heal you.',
  'time-drop:broken-hourglass': 'Every other match spends clock time to shrink the board and turn a card shimmering Holo.',
  'time-drop:second-spring': 'Briefly turns Shading on, and gaining time clears Shading to heal you and fire an Echo Match.',

  // Temporal Rift
  'temporal-rift:deja-vu': 'Echo Matches refill with all-different numbers and add time, powering up all-different-number matches.',
  'temporal-rift:rewind-ward': 'Parries widen the golden sweet spot, restore broken Links, and can fire bonus Echo Matches.',
  'temporal-rift:paradox-loop': 'One-time finisher: saves up bonus Echo Matches and unleashes them together as a board wipe.',

  // Catalyst Prism
  'catalyst-prism:ignition-catalyst': 'Every other match drains a Holo card to charge evolutions and empower spots.',
  'catalyst-prism:prism-cannon': 'Every evolution gives an extra evolution boost, while Rainbow and Triangle matches fire Holo lasers.',
  'catalyst-prism:harmonic-convergence': 'One-time finisher: drains all Holo cards and evolutions to load the board with lasting spot power.',

  // Encore Mask
  'encore-mask:second-act': 'Whenever another evolution powers up or ends, fires a Pink Echo Match and boosts evolutions.',
  'encore-mask:curtain-of-gold': 'Helps other evolutions recharge faster and earns bonus coins and stronger scaling.',
  'encore-mask:standing-ovation': 'Other weapon evolutions heal you, and building enough evolutions multiplies every match.',

  // Echo Stone
  'echo-stone:resonance-wave': 'Echo Matches target traps, Marks, and Holo cards first, growing Echo odds every time a trap is cleared.',
  'echo-stone:lullaby-chime': 'Echo Matches automatically charge your other evolutions and boost Echo odds each time one awakens.',
  'echo-stone:echo-bomb-chorus': 'Every card cleared by an Echo Match refills as Orange and makes future Echo Matches hit harder.',

  // Chain Reaction
  'chain-reaction:feedback-loop': 'Every Echo Match permanently raises your Echo chance and adds extra Echo damage for the fight.',
  'chain-reaction:cascade-beam': 'Matching all Bolts fires a bonus Echo Match that can double up and refill Bolts.',
  'chain-reaction:crystal-choir': 'Drops Bolts so non-Bolt Echo Matches fire a row laser and boost blast damage.',

  // Cascade Core
  'cascade-core:wildfire-echo': 'Drops Blue refills so Orange matches can trigger fiery Echo Matches that burn nearby cards.',
  'cascade-core:ember-swarm': 'Echo Matches deal all-different numbers and ignite cards, strengthening all-different-number hits.',
  'cascade-core:solar-flare-loop': 'One-time finisher: boosts all future Echoes and trades your next Echo fires for healing and Echo power.',

  // Link Stone (Connector)
  'connector:living-loom': 'Every match links a pair of cards, and snapping links leaves lasting power on those spots.',
  'connector:stitch-and-mend': 'Repeated broken Links heal you and strip Sticky off linked cards while boosting Link damage.',
  'connector:circuit-breaker': 'One-time finisher: snaps every Link on the board at once for big damage — enough Links wipe the board!',

  // Web Spinner (Web Weaver)
  'web-weaver:silk-snare': 'Linked refills arrive Sticky and Marked, boosting Link damage whenever Sticky cards are out.',
  'web-weaver:web-of-echoes': 'Linked Triangle matches refill fresh Triangles and can trigger a bonus Echo Match.',
  'web-weaver:gilded-gossamer': 'Breaking Links drops bonus coins, and board wipes immediately weave fresh Links.',

  // Neural Network
  'neural-network:synapse-surge': 'Creating a Link refills a Bolt and builds Speed Combo for stronger linked hits.',
  'neural-network:deep-learning': 'Briefly turns Shading on so Shaded matches weave extra Links and earn bonus hints.',
  'neural-network:hivemind-singularity': 'Shrinks the board tight so broken Links can trigger Echo Matches and multiply linked hits.',

  // Chrono Tether (Echo Chamber)
  'echo-chamber:overclock-web': 'Linked refills keep the same number, powering up spots and strengthening same-number matches.',
  'echo-chamber:acoustic-vault': 'Explosions spare your linked cards, giving them lasting spot power and extra clock time instead.',
  'echo-chamber:chrono-symphony': 'One-time finisher: turns Bolts into Circles to grant extra time, Links, Echo Matches, and stronger hits.',

  // Card Lasso
  'card-lasso:blast-corral': 'Every Card Lasso blows up every untouched card caught inside the box.',
  'card-lasso:ranch-expander': 'Expands the board right away and lets every Card Lasso add extra power to the whole board.',
  'card-lasso:hogtie-links': 'Every Card Lasso links a pair of cards, making matches with active Links hit harder.',

  // Bowling Ball
  'bowling-ball:split-pickup': 'Every Bowling Ball hit also fires a column laser straight down the lane.',
  'bowling-ball:alley-inferno': 'Every Bowling Ball hit lights cards on fire along the lane.',
  'bowling-ball:perfect-game': 'One-time finisher: wipes the entire board for huge damage and boosts all future matches.',

  // Board Pendulum
  'board-pendulum:grand-clockwork': 'Every clean Pendulum swing adds extra seconds to the clock and grows match damage.',
  'board-pendulum:shockwave-swing': 'Every Pendulum swing blasts an entire row and stamps lasting power onto matched spots.',
  'board-pendulum:momentum-echo': 'Every other Pendulum swing triggers a bonus Echo Match.',

  // Long Shot
  'long-shot:horizon-beam': 'Every Long Shot fires a horizontal laser across your matched row.',
  'long-shot:eagle-eye-scope': 'Long Shots place Marks on the board and regularly grant bonus hints.',
  'long-shot:deep-range-echo': 'Expands the board and lets repeated Long Shots fire bonus Echo Matches.',

  // Bingo Card
  'bingo-card:blackout-slam': 'One-time finisher: wipes the whole board for huge damage, bonus coins, and stronger future hits.',
  'bingo-card:inked-sockets': 'Every completed Bingo stamps lasting power onto every spot along that winning line.',
  'bingo-card:lucky-dauber': 'Every completed Bingo turns cards shimmering Holo and pays bonus coins.',

  // Falling Tiles
  'falling-tiles:bedrock-drop': 'Every card that falls into a lower spot leaves lasting power behind on that spot.',
  'falling-tiles:cascade-avalanche': 'Every other gravity drop blasts random cards so even more cards cascade downward.',
  'falling-tiles:sky-tower': 'Expands the board taller and powers up every card whenever tiles fall.',

  // Trash Compactor
  'trash-compactor:scrap-foundry': 'Every board wipe stamps lasting power onto every spot and drops bonus coins.',
  'trash-compactor:hydraulic-press': 'Board wipes blast extra cards, and small boards regularly grant protective shields and scaling damage.',
  'trash-compactor:garbage-fire': 'Every Compactor crush lights cards on fire, and board wipes ignite even more.',

  // Giant Card
  'giant-card:colossus-shine': 'Every new Giant Card arrives shimmering Holo, and Holo matches grow stronger.',
  'giant-card:titan-footprint': 'Expands the board and stamps lasting power onto spots whenever you match a Giant Card.',
  'giant-card:giant-shatter': 'One-time finisher: blasts random cards, triggers a bonus Echo Match, and boosts all future matches.',

  // Paint Roller
  'paint-roller:marked-primer': 'Paint Roller also Marks every card it splashes with color for bigger Marked hits.',
  'paint-roller:monochrome-flood': 'Repeated Paint Splashes fire a bonus Echo Match, and same-color matches hit harder.',
  'paint-roller:wet-varnish': 'Every Paint Splash turns a card Holo and leaves lasting power on your matched spots.',

  // Neat Freak
  'neat-freak:prismatic-shelf': 'Every touching Neat Cluster refills a shimmering Holo card and boosts Holo hits.',
  'neat-freak:tidy-ledger': 'Every Neat Cluster pays bonus coins and stamps lasting power onto matched spots.',
  'neat-freak:spotless-ward': 'Repeated Neat Clusters clear a hazard and grant a protective shield while clean streaks hit harder.',

  // Polar Opposites
  'polar-opposites:magnetic-poles': 'Sharing neither colors nor shapes hits even harder, and every Polar Opposite links a pair of cards.',
  'polar-opposites:spectrum-flip': 'Every Polar Opposite adds extra time and stamps lasting power onto your matched spots.',
  'polar-opposites:antimatter-burst': 'One-time finisher: fires a huge cross laser, triggers an Echo Match, and boosts all future matches.',

  // Keystone Crown
  'keystone-crown:royal-insight': 'Repeatedly matching the Crowned card earns a bonus hint and briefly freezes the clock.',
  'keystone-crown:crown-treasury': 'Matching the Crowned card pays bonus coins and regularly turns a card shimmering Holo.',
  'keystone-crown:sovereign-clock': 'Matching the Crowned card adds extra clock time and regularly triggers a bonus Echo Match.',

  // Golden Goose
  'golden-goose:twin-nest': 'Safe matches without touching the Golden Egg hatch twice as many bonus cards.',
  'golden-goose:gilded-shield': 'Repeated safe Golden Egg hatches heal you and grant a protective shield.',
  'golden-goose:golden-omelet': 'One-time finisher: drains all Holo cards on the board for huge damage, coins, and stronger future hits.',
};

const lowerFirst = (s: string): string => (s.length > 0 ? s[0].toLowerCase() + s.slice(1) : s);

/**
 * Plain-English 1-sentence summary for a weapon. When Understudy is mirroring
 * a partner weapon on the belt, reflects that live partner seamlessly.
 */
export const weaponSummary = (
  weapon: Pick<Weapon, 'id' | 'name' | 'description'>,
  mirroredWeapon?: Pick<Weapon, 'id' | 'name' | 'description'> | null
): string => {
  if (weapon.id === 'understudy' && mirroredWeapon && mirroredWeapon.id !== 'understudy') {
    const targetSummary = WEAPON_SUMMARIES[mirroredWeapon.id] ?? mirroredWeapon.description;
    return `Copies ${mirroredWeapon.name}: ${lowerFirst(targetSummary)}`;
  }
  return WEAPON_SUMMARIES[weapon.id] ?? weapon.description;
};

/** Plain-English 1-sentence summary for an evolution. */
export const evolutionSummary = (
  evo: Pick<WeaponEvolutionDef, 'id' | 'tagline'> & { summary?: string }
): string => evo.summary ?? EVOLUTION_SUMMARIES[evo.id] ?? evo.tagline;
