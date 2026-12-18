/**
 * Canonical Alien Invasion Roster — 78 unique Cerebrum Armada enemies.
 *
 * Compact runtime metadata extracted 1:1 from `docs/alien-roster-manifest.json`
 * (excluding heavy NB3 art prompts so RN/web bundles stay lean).
 * Provides backward-compatible legacy animal alias resolution and the
 * Three Slay-the-Spire Finale Overlords shared across Adventure 5-5 & Starfall Summit.
 */
import type { IconName } from '@/components/Icon';

export type FinaleBossSlug = 'all-the-brains' | 'nebula-tri-hydra' | 'chrono-architect-zero';
type BrainTier = 1 | 2 | 3 | 4 | 5;

export const FINALE_BOSS_SLUGS: readonly FinaleBossSlug[] = [
  'all-the-brains',
  'nebula-tri-hydra',
  'chrono-architect-zero',
] as const;

export interface AlienRosterEntry {
  readonly slug: string;
  readonly legacyKey: string;
  readonly legacyName: string;
  readonly alienName: string;
  readonly title: string;
  readonly world: number;
  readonly biome: string;
  readonly brainTier: BrainTier;
  readonly caste: string;
  readonly isBoss: boolean;
  readonly isFinaleBoss: boolean;
  readonly levelIds: readonly string[];
  readonly modeScope: string;
  readonly taunt: string;
  readonly cosmeticDropIds: readonly string[];
}

export interface FinaleBossProfile {
  readonly slug: FinaleBossSlug;
  readonly index: 1 | 2 | 3;
  readonly alienName: string;
  readonly legacyKey: string;
  readonly icon: IconName;
  readonly title: string;
  readonly archetype: string;
  readonly taunt: string;
  readonly shortHint: string;
  readonly prepHint: string;
  readonly signatureMechanic: string;
  readonly parryCadence: string;
  readonly accentColor: string;
  readonly cosmeticRewardIds: readonly string[];
}

export const FINALE_BOSS_PROFILES: Readonly<Record<FinaleBossSlug, FinaleBossProfile>> = {
  "all-the-brains": {
    "slug": "all-the-brains",
    "index": 1,
    "alienName": "All the Brains",
    "legacyKey": "All the Brains",
    "icon": "lorc/brain",
    "title": "Supreme Hive-Mind Mastermind",
    "archetype": "Adapt & Outsmart",
    "taunt": "Foolish Earth-fluffs! I AM ALL THE BRAINS—and your match-math is TOO FUN to stop!",
    "shortHint": "Synapse Chains + Switch Patterns",
    "prepHint": "Draft versatile Rainbow, Mark & Evolution tools — switch match patterns to beat Brainwave Audit and clear all 3 Synapse cards for ×2.5 Overload!",
    "signatureMechanic": "Hive-Mind Sync & Synapse Overload: every 20s links 3 cards with Synapse Chains and audits your last-repeated pattern; matching all 3 Synapse cards triggers Brain-Melt Overload (×2.5 damage).",
    "parryCadence": "Cerebral Override — alternates All Unique & 2 Traits Same (−2 ♥ Heavy Slam).",
    "accentColor": "#F472B6",
    "cosmeticRewardIds": [
      "all_brains_dome",
      "orbiting_mind_cards",
      "scepter_of_trioevo"
    ]
  },
  "nebula-tri-hydra": {
    "slug": "nebula-tri-hydra",
    "index": 2,
    "alienName": "Nebula Tri-Hydra",
    "legacyKey": "The Hydra",
    "icon": "lorc/hydra",
    "title": "3-Head Galaxy Vortex",
    "archetype": "Endurance & Scaling",
    "taunt": "Three cosmic brains! One galaxy vortex! Ready for our multi-phase brain-melt finale?!",
    "shortHint": "3 Heads · Bombs, Shifts & Surge",
    "prepHint": "Build durable scaling, Evolutions & defense — weather shifting traits, 12s Nebula Bombs, 4-Trait Surges & All-Unique Hydra Apocalypse!",
    "signatureMechanic": "3-Phase Tri-Cortex Singularity: Head I shifts traits + 14s Countdowns; Head II plants 12s Nebula Bombs + rapid 1-2-3 Parries; Head III ignites 4-Trait Surges + All-Unique Apocalypse + Cosmic Slam (−2 ♥).",
    "parryCadence": "Hydra Snap (1-2-3 Numbers) → Hydra Apocalypse (All Unique w/ Boss Enrage).",
    "accentColor": "#A855F7",
    "cosmeticRewardIds": [
      "tri_lightning_halo",
      "galaxy_portal_cape",
      "prism_collar_crest"
    ]
  },
  "chrono-architect-zero": {
    "slug": "chrono-architect-zero",
    "index": 3,
    "alienName": "Chrono-Architect Zero",
    "legacyKey": "Chrono-Architect Zero",
    "icon": "lorc/hourglass",
    "title": "Time-Bending Relic Titan",
    "archetype": "Tempo & Burst Timing",
    "taunt": "HYPER-ERA! STASIS-ERA! Ride my cosmic pendulum or get frozen between seconds!",
    "shortHint": "Hyper 1.6× ↔ Stasis Time-Shatter",
    "prepHint": "Pack burst damage, Time tools & crisp Parries — bank huge hits in Hyper-Era (+50% dmg, 1.6× clock), charge Time-Shatter in frozen Stasis-Era, and Perfect Parry to steal +8s!",
    "signatureMechanic": "Temporal Pendulum: swings every 15s between HYPER-ERA (1.6× clock, +50% damage) and STASIS-ERA (8s frozen clock, Temporal Ice & Time-Shatter burst charge).",
    "parryCadence": "Chrono-Paradox — 2 Traits Diff in Hyper-Era, Same Number in Stasis-Era (Perfect Parry steals +8s!).",
    "accentColor": "#38BDF8",
    "cosmeticRewardIds": [
      "hourglass_brain_helm",
      "astrolabe_time_rings",
      "retro_alarm_staff"
    ]
  }
} as const;

const WORLD_META: Record<BrainTier, readonly [biome: string, caste: string]> = {
  1: ['meadow', 'Bloop-Cadets'],
  2: ['woods', 'Dome-Bots & Saucer-Worms'],
  3: ['canyon', 'Boom-Wave Hustlers'],
  4: ['peaks', 'Cerebral Aristocrats'],
  5: ['summit', 'Singularity Overlords'],
};

type RosterRow = readonly [
  slug: string,
  legacyKey: string,
  alienName: string,
  title: string,
  world: BrainTier,
  levelId: string,
  dropsCsv: string,
  taunt: string,
  flag?: 'B' | 'F' | 'P',
];

const ROSTER_ROWS: readonly RosterRow[] = [
  ["scout-bloop", "Dozy Bunny", "Scout Bloop", "Pea-Brain Picnic Scout", 1, "1-1", "antennae_bobble_band,wooden_spoon_scepter,pajama_cape_blanket",
    "Bloop… huh? Wanna trade your cards for my sacred Earth spoon?"],
  ["poko-spike", "Prickle", "Poko-Spike", "Prickly Orange-Fan Cadet", 1, "1-2", "blast_powder_belt,pinata_confetti_pack",
    "Careful! My laser-quills only respect All-Orange matches!"],
  ["gloop-hop", "Clover Frog", "Gloop-Hop", "Jelly-Blob Hopper", 1, "1-3", "snowball_fluff_hood,lollipop",
    "Bloop-ribbit! Bet your tiny Earth brain can’t mix all three shapes!"],
  ["flip-blink", "Sunny Gecko", "Flip-Blink", "Card-Flipping Peekaboo Scout", 1, "1-4", "traffic_cone_spire,gecko_goggles",
    "Peekaboo! Watch me flip your cards face-down—wait, where’d I put them?!"],
  ["cardboard-ufo-dummy", "Training Dummy", "Cardboard UFO Dummy", "Bloop-Cadet Target Rig", 1, "1-4D", "",
    "…*wobbles on a broomstick and squeaks like a rubber toy*…", "P"],
  ["tally-pip", "Nutkin", "Tally-Pip", "1-2-3 Number-Counting Cadet", 1, "1-5", "dice_123_antenna,cozy_hoodie",
    "One! Two! Three! My counting-hoodie holds ALL the shapes!"],
  ["pounce-bloop", "Stalking Wolf", "Pounce-Bloop", "Lawn-Gnome Ambush Scout", 1, "1-5F", "garden_gnome_hat,echo_ripple_collar",
    "Don’t stall, fuzzy! My garden-gnome radar counts down fast!"],
  ["prism-wing-zyl", "Prism Moth", "Prism-Wing Zyl", "Rainbow-Beam Flutter Cadet", 1, "1-6", "prism_headband,tractor_beam_cape",
    "Ooooh, shiny! Match all THREE colors to out-sparkle my prism!"],
  ["toot-quill", "Old Quillback", "Toot-Quill", "Tin-Foil Veteran Bloop", 1, "1-7", "tinfoil_emperor_crown,karaoke_mic_prop",
    "Testing… testing! Seen a hundred Earthlings—hit me for 300+!"],
  ["bling-digger", "Golden Mole", "Bling-Digger", "Shiny-Stash Cadet", 1, "1-8", "golden_coin_monocle,perched_tangerine",
    "Ooh! Shiny Earth coins AND a shiny orange sphere! Hands off!"],
  ["buzz-fuzz", "Bumble Bomber", "Buzz-Fuzz", "Fuse-Dropping Drone Cadet", 1, "1-9", "fuse_spark_headband,hive_wing_pack",
    "Bzz-tick-bzz! Catch my sparkle-bombs before they go POP!"],
  ["commander-clank-dome", "Iron Shell", "Commander Clank-Dome", "World 1 Boss · Colander Captain", 1, "1-10", "colander_space_helm,knight_tunic,plasma_ray_wand",
    "Still hunting our Golden Pod Keys? Nothing cracks my sacred Pasta-Armor!", "B"],
  ["snooze-jar", "Lazy Sloth", "Snooze-Jar", "Slow-Mo Glass-Brain Bot", 2, "2-1", "sleepy_nightcap,time_hourglass_pack",
    "Take… your… tiiime… my brain-jar runs on nap-speed…"],
  ["ember-gloop", "Cinder Toad", "Ember-Gloop", "Plasma-Campfire Saucer Hopper", 2, "2-2", "oven_mitt_gauntlets,party_cone",
    "Bloop-crackle! Try evolving a weapon while I toast marshmallows!"],
  ["snare-spinner", "Thicket Spider", "Snare-Spinner", "Laser-Tripwire Tinkering Bot", 2, "2-3", "magnet_mark_collar,frog_bucket_hat",
    "Follow the glowing laser-arrow! Or get tangled in my craft web!"],
  ["inspector-shush-lens", "Masked Bandit", "Inspector Shush-Lens", "No-Peeking Glass-Brain Bot", 2, "2-4", "glass_brain_jar,scholar_glasses",
    "Hey, those Golden Pod Keys are ours—and NO free hint-peeks in my woods!"],
  ["hoard-bot", "Greedy Squirrel", "Hoard-Bot", "Card-Swiping Dome-Bot", 2, "2-5", "riveted_bot_chassis,red_bell_collar",
    "Every match you make, I swipe one extra card straight off the board!"],
  ["napper-tug", "Lazy Tapir", "Napper-Tug", "Chain-Pulling Saucer Snoozer", 2, "2-5C", "link_ring_sash,explorer_cap",
    "Fetch bonus cards? In this cosmic humidity? Good luck!"],
  ["junk-worm", "Junk Rat", "Junk-Worm", "Scrap-Hurling Saucer Scavenger", 2, "2-6", "shopping_basket_armor,rubber_duck_perch",
    "One Earthling’s kitchen junk is MY unstoppable space deck!"],
  ["hoot-beam", "Night Owl", "Hoot-Beam", "Lights-Out Saucer Watcher", 2, "2-7", "hover_saucer_ring,void_lantern_prop",
    "Whooo turned off the lights? Spot my hidden Purple cards if you can!"],
  ["feint-pip", "Whisker Trickster", "Feint-Pip", "Near-Miss Prankster Bot", 2, "2-8", "clover_feather_badge,ribbed_knit_beanie",
    "Careful now! Slip up without an Overshield and I’ll nibble your hearts right away!"],
  ["ram-grudge", "Bully Boar", "Ram-Grudge", "Rain-Boot Brawler Dome", 2, "2-8B", "rubber_boot_hat,explorer_neckerchief",
    "Drop down to 1 heart if you dare, Panda—let’s see that Last Stand!"],
  ["glint-bot", "Magpie", "Glint-Bot", "Prism-Hoarding Glint Bot", 2, "2-9", "rainbow_sweater,sunbeam_shades",
    "Shiny! Shiny! Climb that 1-diff to 2-diff chain if you want my chest!"],
  ["chrono-swoop", "Diving Hawk", "Chrono-Swoop", "Turbo-Clock Plunger Ace", 2, "2-9P", "plunger_crown_hat",
    "Clock’s ticking 35% faster! Freeze it with Rainbows if you can catch me!"],
  ["dr-web-plunger", "Trap Weaver", "Dr. Web-Plunger", "World 2 Boss · Grand Plunger-Sorcerer", 2, "2-10", "wizard_hat,plunger_magic_wand,fairy_wings",
    "Step lightly! My arcane Suction-Staff wired a 10-second bomb right onto your opening board!", "B"],
  ["cinder-dish", "Dusty Mammoth", "Cinder-Dish", "4-Trait Surge Broadcaster", 3, "3-1", "dish_antennae_band,bounty_wanted_poncho,lava_lamp_pack",
    "Solid! Striped! Open! Ride my Trait Surge or get flattened!"],
  ["jammer-zix", "Goblin Saboteur", "Jammer-Zix", "Boombox Gear-Jammer", 3, "3-2", "retro_boombox_prop,cassette_tape_chain,cowboy_hat",
    "Nice weapon belt! Shame if my sick 80s bassline jammed three whole weapon types!"],
  ["drone-ant-bip", "Scout Ant", "Drone-Bip", "Wave Squad · Wave 1 Scout", 3, "3-3", "alien_scanner_goggles",
    "Beep-march! Wave 1 scouting for shiny Triangle matches!"],
  ["trooper-ant-bop", "Soldier Ant", "Trooper-Bop", "Wave Squad · Wave 2 Enforcer", 3, "3-3", "bio_slime_poncho",
    "Hup-two! Wave 2 reporting with extra jelly-armor!"],
  ["matriarch-vox-ant", "Queen Ant", "Matriarch Vox", "Wave Squad · Wave 3 Commander", 3, "3-3", "shading_stripe_scarf",
    "You brain-melted my squad?! Time for a Royal 4-Trait Beatdown!"],
  ["detonator-swarm-pods", "Swarming Ants", "Detonator Swarm-Pods", "Elite Bomb-Swarm Trio", 3, "3-3E", "plasma_bomb_collar",
    "Tick! Tick! Tick! Fire fizzles out on us—defuse our bomb pods fast!"],
  ["fang-circuit", "Venomous Cobra", "Fang-Circuit", "Elite Morphing Plasma-Serpent", 3, "3-3E2", "cyber_coil_hood",
    "Every card a circuit! Every circuit a ticking fuse—hiss-zap!"],
  ["hustle-giggle", "Pickpocket Hyena", "Hustle-Giggle", "Flea-Market Crew · Wave 1", 3, "3-4", "twin_badge_bandana",
    "Hehehe! Step right up to the Intergalactic Yard Sale—pay your Bazaar Tax!"],
  ["haggler-zing", "Haggling Hyena", "Haggler-Zing", "Flea-Market Crew · Wave 2", 3, "3-4", "neon_price_shades",
    "Three rare Earth spoons for ONE match?! Deal of the galaxy!"],
  ["tycoon-giggle-dome", "Hyena Boss", "Tycoon Giggle-Dome", "Flea-Market Crew · Wave 3 Boss", 3, "3-4", "chef_toque",
    "EVERYTHING aboard the S.S. Galaxy Noggin has a price—and I’m wearing the tallest crown!"],
  ["dam-bot-chomp", "Busy Beaver", "Dam-Bot Chomp", "Spaceship Bulkhead Engineer", 3, "3-5", "pirate_vest,hard_hat_dome",
    "Built this 4-Trait laser-dam all season! Try punching through my Circles!"],
  ["hydro-pinch", "Wet Crab", "Hydro-Pinch", "Fire-Dousing Lagoon Alien", 3, "3-5P", "rubber_chicken,snorkel_brain_mask",
    "Bring fire! I dare ya! My splash-dome douses flames in a snap!"],
  ["gamble-imp-krax", "Wicked Imp", "Gamble-Imp Krax", "Double-or-Nothing Brain-Dealer", 3, "3-6", "tiny_green_fedora,dapper_bowtie",
    "Double or nothing, hero! Every hit’s 2×—bring an All-Unique hand!"],
  ["tunnel-bore", "Burrowing Mole", "Tunnel-Bore", "Card-Swallowing Drill Saucer", 3, "3-7", "headlamp_mining_cap,fog_cloak_shawl",
    "Dig, dig, zap… POOF! Where’d your favorite board card go?!"],
  ["chroma-disco", "Shifting Chameleon", "Chroma-Disco", "Trait-Shifting Mirror Groover", 3, "3-8", "disco_ball_helmet,heart_glasses",
    "Now it’s Orange—now it’s PURPLE! Stay groovy while I scramble your deck!"],
  ["ink-nebula", "Nightmare Squid", "Ink-Nebula", "Elite Deep-Space Shuffle-Squid", 3, "3-8E", "wildcard_jester_cap,ink_cloud_cape",
    "Down in my space-ink cloud, cards flip dark and shuffle on beat!"],
  ["chrono-crow", "Thieving Raven", "Chrono-Crow", "Second-Snatching Time-Corvid", 3, "3-9", "glass_blade_scepter,stolen_watch_bandolier",
    "Caw-tick! Every match you make feeds five sweet seconds to my coat!"],
  ["dj-ram-toaster", "Charging Boar", "DJ Ram-Toaster", "World 3 Boss · Chrome Stampede Overlord", 3, "3-10", "viking_helm,toaster_chest_plate,hot_potato_wand",
    "Stand still for 35 seconds and my Turbo-Toaster turns you into cosmic toast!", "B"],
  ["wave-surfer-vex", "Snow Hare", "Wave-Surfer Vex", "4-Trait Surge Cryo-Psychic", 4, "4-1", "combo_meter_visor,holo_card_cape",
    "Catch my ×5 Trait Surge wave! Bet your deck can’t surf this peak!"],
  ["hyper-buzz", "Swift Bee", "Hyper-Buzz", "Supersonic Overclocked Brain-Drone", 4, "4-2", "mirror_shard_monocle,speed_goggles_helm",
    "Bzzz-FAST! Clock’s overclocked +20%—keep up with my Mirror echoes!"],
  ["slam-cortex", "Raging Bear", "Slam-Cortex", "Elite Heavy-Slam Psychic Jock", 4, "4-2E", "gravity_dumbbell_prop",
    "NEVER skip brain day! Pause 30 seconds and feel my 2× Gravity Slam!"],
  ["razor-pulse", "Savage Claws", "Razor-Pulse", "Elite Hyper-Clock Decoy Predator", 4, "4-2E2", "decoy_duck_mask",
    "Faster! FASTER! My 50% turbo-clock & Orange claws shred slow hands!"],
  ["orbit-vulture", "Circling Vulture", "Orbit-Vulture", "Self-Mending Orbital Glider", 4, "4-3", "hover_drone_visor,striped_fringe_scarf",
    "I can orbit forever… patching up my hull every ten ticks!"],
  ["sting-lotus", "Stinging Scorpion", "Sting-Lotus", "Five-Eyed Lotus-Throne Psychic", 4, "4-4", "coral_psychic_crest,lotus_thruster_pack",
    "One psychic sting is ×2 damage—can your feeble brain handle All-Unique?"],
  ["magistrate-frost-mind", "Punishing Ermine", "Magistrate Frost-Mind", "Zero-Mistake Cryo-Judge", 4, "4-5", "gavel_laser_prop,chunky_knit_muffler",
    "Order on Noggin-9! Every invalid match costs TWO cards—no appeals!"],
  ["monolith-brain", "Stone Sentinel", "Monolith-Brain", "Elite Twin-Shield Arcade Titan", 4, "4-5E", "arcade_joystick_prop,tar_shield_poncho",
    "Two triple-armored shields! Zero weaknesses! Up-Up-Down-Down-SLAM!"],
  ["viper-clock", "Ticking Viper", "Viper-Clock", "Orbital Countdown Psychic", 4, "4-6", "gravity_halo",
    "Tick… tock… hisss! Clear my 15s countdown Circle before your heart pops!"],
  ["honk-vortex", "Wild Goose", "Honk-Vortex", "Board-Scrambling Chaos Aristocrat", 4, "4-7", "vortex_honk_horn,cozy_scarf_tails",
    "HONK-ZAP! Loved that match you spotted? Oops—I shuffled the WHOLE board!"],
  ["vault-beav", "Hoarding Beaver", "Vault-Beav", "Elite Board-Shrinking Vault Tycoon", 4, "4-7E", "monocle,rotary_phone_pack",
    "Mine! Mine! Also mine! Every 18 seconds another card enters MY vault!"],
  ["octo-oracle", "Abyssal Octopus", "Octo-Oracle", "Elite Eight-Armed Curtain-Caller", 4, "4-7E2", "encore_theater_mask,psychic_bubble_crown",
    "Eight psychic arms! Zero light! Shuffle, countdown, and ENCORE!"],
  ["cryo-cortex", "Polar Guardian", "Cryo-Cortex", "Super-Cooled Glass-Cannon Titan", 4, "4-8", "cryo_dome_collar",
    "Absolute zero keeps my 400-IQ dome chill—lasers bounce, hits deal 2×!"],
  ["oracle-cyclo-vox", "One-Eyed Terror", "Oracle Cyclo-Vox", "All-Seeing Gaze-Drain Psychic", 4, "4-9", "psychic_third_eye,long_fuse_sash",
    "Meet my THIRD eye—if you dare! Every 16 seconds I stare down a card!"],
  ["fang-dominion", "Feral Fangs", "Fang-Dominion", "Cryo-Ninja Dud-Slicer", 4, "4-10", "ice_prism_crest,ninja_gi",
    "Duds, triple-armor, and vanishing cards—pick your frostbite!"],
  ["arch-psychic-draconis", "Ancient Dragon", "Arch-Psychic Draconis", "World 4 Boss · Grand Observatory Dragon", 4, "4-11", "crystal_dragon_horns,wizard_robe,magic_wand",
    "My hyper-brain calculated a billion hands across Noggin-9! Show me All-Unique!", "B"],
  ["admiral-tentacortex", "Kraken's Grasp", "Admiral Tentacortex", "Mothership Fleet-Lock Admiral", 5, "5-1", "tentacle_scarf,starburst_shades",
    "My cosmic tentacles lock your favorite weapon! Snap the marked card for ×1.5!"],
  ["void-maw-omega", "World Eater", "Void-Maw Omega", "Board-Devouring Singularity Lord", 5, "5-2", "tri_shape_crown,astronaut_suit",
    "Chomp-chomp! Every card you play, my pocket black-hole swallows TWO!"],
  ["chrono-reaper-nyx", "The Reaper", "Chrono-Reaper Nyx", "Mothership Time-Scythe Herald", 5, "5-3", "starlight_hood_veil,jet_pack",
    "No hints! Weakened time gear! Everyone runs out of time in the Citadel!"],
  ["viceroy-quill-star", "Merciless Porcupine", "Viceroy Quill-Star", "Royal Mothership Gatekeeper", 5, "5-4", "mothership_admiral_coat,album_stamp_visor",
    "One wrong move is all I need! Only perfection boards the Throne-Deck!"],
  ["all-the-brains", "All the Brains", "All the Brains", "Finale Overlord I · Supreme Hive-Mind Mastermind", 5, "5-5", "all_brains_dome,orbiting_mind_cards,scepter_of_trioevo",
    "Foolish Earth-fluffs! I AM ALL THE BRAINS—and your match-math is TOO FUN to stop!", "F"],
  ["nebula-tri-hydra", "The Hydra", "Nebula Tri-Hydra", "Finale Overlord II · The Tri-Cortex Galaxy Vortex", 5, "5-5B", "tri_lightning_halo,galaxy_portal_cape,prism_collar_crest",
    "Three cosmic brains! One galaxy vortex! Ready for our multi-phase brain-melt finale?!", "F"],
  ["chrono-architect-zero", "Chrono-Architect Zero", "Chrono-Architect Zero", "Finale Overlord III · The Time-Bending Relic Titan", 5, "5-5C", "hourglass_brain_helm,astrolabe_time_rings,retro_alarm_staff",
    "HYPER-ERA! STASIS-ERA! Ride my cosmic pendulum or get frozen between seconds!", "F"],
  ["mist-bloop", "Foggy Frog", "Mist-Bloop", "Hint-Fogging Cadet", 1, "", "sprout_leaf",
    "Bloop-poof! Good luck spotting hints through my cozy pastel mist!"],
  ["radar-flutter", "Shadow Bat", "Radar-Flutter", "Laser-Bending Flutter Cadet", 1, "", "pixel_shades",
    "Squeak-ping! My prism wings scatter your lasers into disco sparkles!"],
  ["squeak-nibbler", "Sneaky Mouse", "Squeak-Nibbler", "Heart-Nibbling Cadet", 1, "", "propeller_beanie",
    "Squeak! Better not slip—my propeller hat blows your healing vibes away!"],
  ["puff-burr", "Spiny Hedgehog", "Puff-Burr", "Blast-Cushioning Cadet", 1, "", "foam_finger",
    "Bloop-boing! My squishy space-quills bounce Blast Powder right off!"],
  ["plated-bumper", "Armored Tusks", "Plated-Bumper", "Fireproof Bumper-Dome Bot", 2, "", "explorer_vest",
    "Honk-clank! My chrome bumper shrugs off fire AND blasts!"],
  ["static-cackler", "Cackling Hyena", "Static-Cackler", "Clock-Snicking Radio Punk", 3, "", "cool_shades",
    "Hzzt-HAHA! Minus three seconds per match AND weak healing!"],
  ["umbra-lens", "Creeping Shadow", "Umbra-Lens", "Total-Blackout Scanner Bot", 2, "", "cyber_visor",
    "No auto hints. No manual hints. Trust your own squishy Earth eyes!"],
  ["spite-claw", "Fierce Wolverine", "Spite-Claw", "Double-Stakes Plasma Brawler", 3, "", "star_bandana",
    "Double damage BOTH ways—and miss once to watch TWO cards vanish!"],
  ["talon-dome", "Hunting Eagle", "Talon-Dome", "Armored-Card Sky Captain", 3, "", "hero_cape",
    "Crack my triple-armored talon card while I clip your bonus seconds!"],
  ["fin-saucer", "Lurking Shark", "Fin-Saucer", "Face-Down Fin-Skimmer", 2, "", "star_backpack",
    "Duh-dun… match fast to flip my face-down cards before my saucer fin hides more!"],
  ["howl-scrambler", "Prowling Direwolf", "Howl-Scrambler", "Dapper Dud-Shuffling Howler", 3, "", "tiny_top_hat",
    "Awooo-BEEP! Dud cards AND 50-second shuffles—always dressed to impress!"],
  ["gulp-cortex", "Ravenous Tapir", "Gulp-Cortex", "Card-Vacuuming Trophy Psychic", 4, "", "champion_trophy",
    "SLURP! One card per match, one card every 15s—I’m collecting the whole board!"],
];

export const ALIEN_ROSTER: readonly AlienRosterEntry[] = ROSTER_ROWS.map(
  ([slug, legacyKey, alienName, title, world, levelId, dropsCsv, taunt, flag]) => {
    const [biome, caste] = WORLD_META[world];
    const isFinaleBoss = flag === 'F';
    const isBoss = isFinaleBoss || flag === 'B';
    const modeScope = isFinaleBoss
      ? 'finale_boss'
      : flag === 'P'
        ? 'practice'
        : levelId
          ? 'adventure'
          : 'summit_pool';
    return {
      slug,
      legacyKey,
      legacyName: legacyKey,
      alienName,
      title,
      world,
      biome,
      brainTier: world,
      caste,
      isBoss,
      isFinaleBoss,
      levelIds: levelId ? [levelId] : [],
      modeScope,
      taunt,
      cosmeticDropIds: dropsCsv ? dropsCsv.split(',') : [],
    };
  }
);

export const MANIFEST_LEGACY_ALIASES: Readonly<Record<string, string>> = {
  "Bramble Frog": "gloop-hop",
  "Mammoth": "cinder-dish",
  "Rabbit": "scout-bloop",
  "Snake": "viper-clock",
  "Chihuahua": "junk-worm",
  "Jellyfish": "octo-oracle",
  "Sparring Foe": "cardboard-ufo-dummy",
  "Dummy": "cardboard-ufo-dummy",
  "The Hydra#1": "nebula-tri-hydra",
  "The Hydra#2": "nebula-tri-hydra",
  "The Hydra#3": "nebula-tri-hydra",
  "Drone-Ant Bip": "drone-ant-bip",
  "Trooper-Ant Bop": "trooper-ant-bop",
  "Matriarch Vox-Ant": "matriarch-vox-ant"
};

const ENTRY_BY_SLUG = new Map<string, AlienRosterEntry>();
const ENTRY_BY_KEY_LOWER = new Map<string, AlienRosterEntry>();

for (const entry of ALIEN_ROSTER) {
  ENTRY_BY_SLUG.set(entry.slug, entry);
  for (const key of [entry.slug, entry.alienName, entry.legacyName, entry.legacyKey]) {
    ENTRY_BY_KEY_LOWER.set(key.toLowerCase(), entry);
  }
}

for (const [alias, slug] of Object.entries(MANIFEST_LEGACY_ALIASES)) {
  const target = ENTRY_BY_SLUG.get(slug);
  if (target) ENTRY_BY_KEY_LOWER.set(alias.toLowerCase(), target);
}

/** Maps legacy animal names (and manifest aliases) -> canonical Alien Invasion display names. */
export const LEGACY_TO_ALIEN_NAME: Readonly<Record<string, string>> = (() => {
  const out: Record<string, string> = {};
  for (const entry of ALIEN_ROSTER) {
    if (entry.legacyName && entry.legacyName !== entry.alienName) out[entry.legacyName] = entry.alienName;
    if (entry.legacyKey && entry.legacyKey !== entry.alienName) out[entry.legacyKey] = entry.alienName;
  }
  for (const [alias, slug] of Object.entries(MANIFEST_LEGACY_ALIASES)) {
    const target = ENTRY_BY_SLUG.get(slug);
    if (target && alias !== target.alienName) out[alias] = target.alienName;
  }
  return out;
})();

/** Look up the full AlienRosterEntry by slug, alienName, legacyName, or legacyKey. */
export function getAlienRosterEntry(nameOrSlug: string | null | undefined): AlienRosterEntry | undefined {
  const trimmed = nameOrSlug?.trim();
  if (!trimmed) return undefined;
  return ENTRY_BY_SLUG.get(trimmed) ?? ENTRY_BY_KEY_LOWER.get(trimmed.toLowerCase());
}

/** Resolve any legacy animal name, slug, or canonical alien name to its canonical Alien Invasion name. */
export function resolveCanonicalEnemyName(nameOrSlug: string): string {
  return getAlienRosterEntry(nameOrSlug)?.alienName ?? nameOrSlug;
}

/** Resolve any enemy name, legacy animal name, or slug to its canonical manifest `alienSlug`. */
export function resolveAlienSlug(nameOrSlug: string | null | undefined): string | undefined {
  return getAlienRosterEntry(nameOrSlug)?.slug;
}

/** True if `slug` is one of the 3 Slay-the-Spire Finale Overlord slugs. */
export function isFinaleBossSlug(value: string | null | undefined): value is FinaleBossSlug {
  return value === 'all-the-brains' || value === 'nebula-tri-hydra' || value === 'chrono-architect-zero';
}

/** 12 extra non-campaign Cerebrum Armada aliens reserved for the Starfall Summit enemy pool. */
export const SUMMIT_BONUS_ALIENS: readonly AlienRosterEntry[] = ALIEN_ROSTER.filter(
  e => e.modeScope === 'summit_pool'
);

/** Resolve a FinaleBossProfile from a slug, alienName, or legacyKey (e.g. "The Hydra"). */
export function getFinaleBossProfile(nameOrSlug: string | null | undefined): FinaleBossProfile | undefined {
  if (!nameOrSlug) return undefined;
  if (isFinaleBossSlug(nameOrSlug)) return FINALE_BOSS_PROFILES[nameOrSlug];
  const slug = resolveAlienSlug(nameOrSlug);
  return slug && isFinaleBossSlug(slug) ? FINALE_BOSS_PROFILES[slug] : undefined;
}
