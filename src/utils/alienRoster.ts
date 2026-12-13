/**
 * Canonical Alien Invasion Roster — 78 unique Cerebrum Armada enemies.
 *
 * Compact runtime metadata extracted 1:1 from `docs/alien-roster-manifest.json`
 * (excluding heavy NB3 art prompts so RN/web bundles stay lean).
 * Provides backward-compatible legacy animal alias resolution and the
 * Three Slay-the-Spire Finale Overlords shared across Adventure 5-5 & Starfall Summit.
 */
import type { IconName } from "@/components/Icon";

export type FinaleBossSlug = "all-the-brains" | "nebula-tri-hydra" | "chrono-architect-zero";

export const FINALE_BOSS_SLUGS: readonly FinaleBossSlug[] = [
  "all-the-brains",
  "nebula-tri-hydra",
  "chrono-architect-zero",
] as const;

export interface AlienRosterEntry {
  readonly slug: string;
  readonly legacyKey: string;
  readonly legacyName: string;
  readonly alienName: string;
  readonly title: string;
  readonly world: number;
  readonly biome: string;
  readonly brainTier: 1 | 2 | 3 | 4 | 5;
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
    slug: "all-the-brains",
    index: 1,
    alienName: "All the Brains",
    legacyKey: "All the Brains",
    icon: "lorc/brain",
    title: "Supreme Hive-Mind Mastermind",
    archetype: "Adapt & Outsmart",
    taunt: "Foolish Earth-fluffs! I AM ALL THE BRAINS—and your match-math is TOO FUN to stop!",
    shortHint: "Synapse Chains + Switch Patterns",
    prepHint: "Draft versatile Rainbow, Mark & Evolution tools — switch match patterns to beat Brainwave Audit and clear all 3 Synapse cards for ×2.5 Overload!",
    signatureMechanic: "Hive-Mind Sync & Synapse Overload: every 20s links 3 cards with Synapse Chains and audits your last-repeated pattern; matching all 3 Synapse cards triggers Brain-Melt Overload (×2.5 damage + 6s Stagger).",
    parryCadence: "Cerebral Override — alternates All Unique & 2 Traits Same (−2 ♥ Heavy Slam).",
    accentColor: "#F472B6",
    cosmeticRewardIds: ["all_brains_dome", "orbiting_mind_cards", "scepter_of_nshapes"],
  },
  "nebula-tri-hydra": {
    slug: "nebula-tri-hydra",
    index: 2,
    alienName: "Nebula Tri-Hydra",
    legacyKey: "The Hydra",
    icon: "lorc/hydra",
    title: "3-Head Galaxy Vortex",
    archetype: "Endurance & Scaling",
    taunt: "Three cosmic brains! One galaxy vortex! Ready for our multi-phase brain-melt finale?!",
    shortHint: "3 Heads · Bombs, Shifts & Surge",
    prepHint: "Build durable scaling, Evolutions & defense — weather shifting traits, 12s Nebula Bombs, 4-Trait Shading Surge & All-Unique Hydra Apocalypse!",
    signatureMechanic: "3-Phase Tri-Cortex Singularity: Head I shifts traits + 14s Countdowns; Head II plants 12s Nebula Bombs + rapid 1-2-3 Parries; Head III ignites 4-Trait Shading Surge + All-Unique Apocalypse + Cosmic Slam (−2 ♥).",
    parryCadence: "Hydra Snap (1-2-3 Numbers) → Hydra Apocalypse (All Unique w/ Boss Enrage).",
    accentColor: "#A855F7",
    cosmeticRewardIds: ["tri_lightning_halo", "galaxy_portal_cape", "prism_collar_crest"],
  },
  "chrono-architect-zero": {
    slug: "chrono-architect-zero",
    index: 3,
    alienName: "Chrono-Architect Zero",
    legacyKey: "Chrono-Architect Zero",
    icon: "lorc/hourglass",
    title: "Time-Bending Relic Titan",
    archetype: "Tempo & Burst Timing",
    taunt: "HYPER-ERA! STASIS-ERA! Ride my cosmic pendulum or get frozen between seconds!",
    shortHint: "Hyper 1.6× ↔ Stasis Time-Shatter",
    prepHint: "Pack burst damage, Time tools & crisp Parries — bank huge hits in Hyper-Era (+50% dmg, 1.6× clock), charge Time-Shatter in frozen Stasis-Era, and Perfect Parry to steal +8s!",
    signatureMechanic: "Temporal Pendulum: swings every 15s between HYPER-ERA (1.6× clock, +50% damage) and STASIS-ERA (8s frozen clock, Temporal Ice & Time-Shatter burst charge).",
    parryCadence: "Chrono-Paradox — 2 Traits Diff in Hyper-Era, Same Number in Stasis-Era (Perfect Parry steals +8s!).",
    accentColor: "#38BDF8",
    cosmeticRewardIds: ["hourglass_brain_helm", "astrolabe_time_rings", "retro_alarm_staff"],
  },
} as const;

export const ALIEN_ROSTER: readonly AlienRosterEntry[] = [
  {
    "slug": "scout-bloop",
    "legacyKey": "Dozy Bunny",
    "legacyName": "Dozy Bunny",
    "alienName": "Scout Bloop",
    "title": "Pea-Brain Picnic Scout",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-1"
    ],
    "modeScope": "adventure",
    "taunt": "Bloop… huh? Wanna trade your cards for my sacred Earth spoon?",
    "cosmeticDropIds": [
      "antennae_bobble_band",
      "wooden_spoon_scepter",
      "pajama_cape_blanket"
    ]
  },
  {
    "slug": "poko-spike",
    "legacyKey": "Prickle",
    "legacyName": "Prickle",
    "alienName": "Poko-Spike",
    "title": "Prickly Orange-Fan Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-2"
    ],
    "modeScope": "adventure",
    "taunt": "Careful! My laser-quills only respect All-Orange matches!",
    "cosmeticDropIds": [
      "blast_powder_belt",
      "pinata_confetti_pack"
    ]
  },
  {
    "slug": "gloop-hop",
    "legacyKey": "Clover Frog",
    "legacyName": "Clover Frog",
    "alienName": "Gloop-Hop",
    "title": "Jelly-Blob Hopper",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-3"
    ],
    "modeScope": "adventure",
    "taunt": "Bloop-ribbit! Bet your tiny Earth brain can’t mix all three shapes!",
    "cosmeticDropIds": [
      "snowball_fluff_hood",
      "lollipop"
    ]
  },
  {
    "slug": "flip-blink",
    "legacyKey": "Sunny Gecko",
    "legacyName": "Sunny Gecko",
    "alienName": "Flip-Blink",
    "title": "Card-Flipping Peekaboo Scout",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-4"
    ],
    "modeScope": "adventure",
    "taunt": "Peekaboo! Watch me flip your cards face-down—wait, where’d I put them?!",
    "cosmeticDropIds": [
      "traffic_cone_spire",
      "gecko_goggles"
    ]
  },
  {
    "slug": "cardboard-ufo-dummy",
    "legacyKey": "Training Dummy",
    "legacyName": "Training Dummy",
    "alienName": "Cardboard UFO Dummy",
    "title": "Bloop-Cadet Target Rig",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-4D"
    ],
    "modeScope": "practice",
    "taunt": "…*wobbles on a broomstick and squeaks like a rubber toy*…",
    "cosmeticDropIds": []
  },
  {
    "slug": "tally-pip",
    "legacyKey": "Nutkin",
    "legacyName": "Nutkin",
    "alienName": "Tally-Pip",
    "title": "1-2-3 Number-Counting Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-5"
    ],
    "modeScope": "adventure",
    "taunt": "One! Two! Three! My counting-hoodie holds ALL the shapes!",
    "cosmeticDropIds": [
      "dice_123_antenna",
      "cozy_hoodie"
    ]
  },
  {
    "slug": "pounce-bloop",
    "legacyKey": "Stalking Wolf",
    "legacyName": "Stalking Wolf",
    "alienName": "Pounce-Bloop",
    "title": "Lawn-Gnome Ambush Scout",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-5F"
    ],
    "modeScope": "adventure",
    "taunt": "Don’t stall, fuzzy! My garden-gnome radar counts down fast!",
    "cosmeticDropIds": [
      "garden_gnome_hat",
      "echo_ripple_collar"
    ]
  },
  {
    "slug": "prism-wing-zyl",
    "legacyKey": "Prism Moth",
    "legacyName": "Prism Moth",
    "alienName": "Prism-Wing Zyl",
    "title": "Rainbow-Beam Flutter Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-6"
    ],
    "modeScope": "adventure",
    "taunt": "Ooooh, shiny! Match all THREE colors to out-sparkle my prism!",
    "cosmeticDropIds": [
      "prism_headband",
      "tractor_beam_cape"
    ]
  },
  {
    "slug": "toot-quill",
    "legacyKey": "Old Quillback",
    "legacyName": "Old Quillback",
    "alienName": "Toot-Quill",
    "title": "Tin-Foil Veteran Bloop",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-7"
    ],
    "modeScope": "adventure",
    "taunt": "Testing… testing! Seen a hundred Earthlings—hit me for 12+!",
    "cosmeticDropIds": [
      "tinfoil_emperor_crown",
      "karaoke_mic_prop"
    ]
  },
  {
    "slug": "bling-digger",
    "legacyKey": "Golden Mole",
    "legacyName": "Golden Mole",
    "alienName": "Bling-Digger",
    "title": "Shiny-Stash Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-8"
    ],
    "modeScope": "adventure",
    "taunt": "Ooh! Shiny Earth coins AND a shiny orange sphere! Hands off!",
    "cosmeticDropIds": [
      "golden_coin_monocle",
      "perched_tangerine"
    ]
  },
  {
    "slug": "buzz-fuzz",
    "legacyKey": "Bumble Bomber",
    "legacyName": "Bumble Bomber",
    "alienName": "Buzz-Fuzz",
    "title": "Fuse-Dropping Drone Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "1-9"
    ],
    "modeScope": "adventure",
    "taunt": "Bzz-tick-bzz! Catch my sparkle-bombs before they go POP!",
    "cosmeticDropIds": [
      "fuse_spark_headband",
      "hive_wing_pack"
    ]
  },
  {
    "slug": "commander-clank-dome",
    "legacyKey": "Iron Shell",
    "legacyName": "Iron Shell",
    "alienName": "Commander Clank-Dome",
    "title": "World 1 Boss · Colander Captain",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": true,
    "isFinaleBoss": false,
    "levelIds": [
      "1-10"
    ],
    "modeScope": "adventure",
    "taunt": "Still hunting our Golden Pod Keys? Nothing cracks my sacred Pasta-Armor!",
    "cosmeticDropIds": [
      "colander_space_helm",
      "knight_tunic",
      "plasma_ray_wand"
    ]
  },
  {
    "slug": "snooze-jar",
    "legacyKey": "Lazy Sloth",
    "legacyName": "Lazy Sloth",
    "alienName": "Snooze-Jar",
    "title": "Slow-Mo Glass-Brain Bot",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-1"
    ],
    "modeScope": "adventure",
    "taunt": "Take… your… tiiime… my brain-jar runs on nap-speed…",
    "cosmeticDropIds": [
      "sleepy_nightcap",
      "time_hourglass_pack"
    ]
  },
  {
    "slug": "ember-gloop",
    "legacyKey": "Cinder Toad",
    "legacyName": "Cinder Toad",
    "alienName": "Ember-Gloop",
    "title": "Plasma-Campfire Saucer Hopper",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-2"
    ],
    "modeScope": "adventure",
    "taunt": "Bloop-crackle! Try evolving a weapon while I toast marshmallows!",
    "cosmeticDropIds": [
      "oven_mitt_gauntlets",
      "party_cone"
    ]
  },
  {
    "slug": "snare-spinner",
    "legacyKey": "Thicket Spider",
    "legacyName": "Thicket Spider",
    "alienName": "Snare-Spinner",
    "title": "Laser-Tripwire Tinkering Bot",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-3"
    ],
    "modeScope": "adventure",
    "taunt": "Follow the glowing laser-arrow! Or get tangled in my craft web!",
    "cosmeticDropIds": [
      "magnet_mark_collar",
      "frog_bucket_hat"
    ]
  },
  {
    "slug": "inspector-shush-lens",
    "legacyKey": "Masked Bandit",
    "legacyName": "Masked Bandit",
    "alienName": "Inspector Shush-Lens",
    "title": "No-Peeking Glass-Brain Bot",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-4"
    ],
    "modeScope": "adventure",
    "taunt": "Hey, those Golden Pod Keys are ours—and NO free hint-peeks in my woods!",
    "cosmeticDropIds": [
      "glass_brain_jar",
      "scholar_glasses"
    ]
  },
  {
    "slug": "hoard-bot",
    "legacyKey": "Greedy Squirrel",
    "legacyName": "Greedy Squirrel",
    "alienName": "Hoard-Bot",
    "title": "Card-Swiping Dome-Bot",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-5"
    ],
    "modeScope": "adventure",
    "taunt": "Two refill cards for you—the whole rest of the deck is MINE!",
    "cosmeticDropIds": [
      "riveted_bot_chassis",
      "red_bell_collar"
    ]
  },
  {
    "slug": "napper-tug",
    "legacyKey": "Lazy Tapir",
    "legacyName": "Lazy Tapir",
    "alienName": "Napper-Tug",
    "title": "Chain-Pulling Saucer Snoozer",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-5C"
    ],
    "modeScope": "adventure",
    "taunt": "Fetch bonus cards? In this cosmic humidity? Good luck!",
    "cosmeticDropIds": [
      "link_ring_sash",
      "explorer_cap"
    ]
  },
  {
    "slug": "junk-worm",
    "legacyKey": "Junk Rat",
    "legacyName": "Junk Rat",
    "alienName": "Junk-Worm",
    "title": "Scrap-Hurling Saucer Scavenger",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-6"
    ],
    "modeScope": "adventure",
    "taunt": "One Earthling’s kitchen junk is MY unstoppable space deck!",
    "cosmeticDropIds": [
      "shopping_basket_armor",
      "rubber_duck_perch"
    ]
  },
  {
    "slug": "hoot-beam",
    "legacyKey": "Night Owl",
    "legacyName": "Night Owl",
    "alienName": "Hoot-Beam",
    "title": "Lights-Out Saucer Watcher",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-7"
    ],
    "modeScope": "adventure",
    "taunt": "Whooo turned off the lights? Spot my hidden Pink cards if you can!",
    "cosmeticDropIds": [
      "hover_saucer_ring",
      "void_lantern_prop"
    ]
  },
  {
    "slug": "feint-pip",
    "legacyKey": "Whisker Trickster",
    "legacyName": "Whisker Trickster",
    "alienName": "Feint-Pip",
    "title": "Near-Miss Prankster Bot",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-8"
    ],
    "modeScope": "adventure",
    "taunt": "Careful now! Slip up without an Overshield and I’ll nibble your hearts right away!",
    "cosmeticDropIds": [
      "clover_feather_badge",
      "ribbed_knit_beanie"
    ]
  },
  {
    "slug": "ram-grudge",
    "legacyKey": "Bully Boar",
    "legacyName": "Bully Boar",
    "alienName": "Ram-Grudge",
    "title": "Rain-Boot Brawler Dome",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-8B"
    ],
    "modeScope": "adventure",
    "taunt": "Go on, Panda! Miss a match on purpose—I dare ya!",
    "cosmeticDropIds": [
      "rubber_boot_hat",
      "explorer_neckerchief"
    ]
  },
  {
    "slug": "glint-bot",
    "legacyKey": "Magpie",
    "legacyName": "Magpie",
    "alienName": "Glint-Bot",
    "title": "Prism-Hoarding Tin Magpie",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-9"
    ],
    "modeScope": "adventure",
    "taunt": "Shiny! Shiny! Climb that 1-diff to 2-diff chain if you want my chest!",
    "cosmeticDropIds": [
      "rainbow_sweater",
      "sunbeam_shades"
    ]
  },
  {
    "slug": "chrono-swoop",
    "legacyKey": "Diving Hawk",
    "legacyName": "Diving Hawk",
    "alienName": "Chrono-Swoop",
    "title": "Turbo-Clock Plunger Ace",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "2-9P"
    ],
    "modeScope": "adventure",
    "taunt": "Clock’s ticking 35% faster! Freeze it with Rainbows if you can catch me!",
    "cosmeticDropIds": [
      "plunger_crown_hat"
    ]
  },
  {
    "slug": "dr-web-plunger",
    "legacyKey": "Trap Weaver",
    "legacyName": "Trap Weaver",
    "alienName": "Dr. Web-Plunger",
    "title": "World 2 Boss · Grand Plunger-Sorcerer",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": true,
    "isFinaleBoss": false,
    "levelIds": [
      "2-10"
    ],
    "modeScope": "adventure",
    "taunt": "Step lightly! My arcane Suction-Staff wired the whole woods with bombs!",
    "cosmeticDropIds": [
      "wizard_hat",
      "plunger_magic_wand",
      "fairy_wings"
    ]
  },
  {
    "slug": "cinder-dish",
    "legacyKey": "Dusty Mammoth",
    "legacyName": "Dusty Mammoth",
    "alienName": "Cinder-Dish",
    "title": "4-Trait Surge Broadcaster",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-1"
    ],
    "modeScope": "adventure",
    "taunt": "Solid! Striped! Open! Ride my 4-Trait Shading Surge or get flattened!",
    "cosmeticDropIds": [
      "dish_antennae_band",
      "bounty_wanted_poncho",
      "lava_lamp_pack"
    ]
  },
  {
    "slug": "jammer-zix",
    "legacyKey": "Goblin Saboteur",
    "legacyName": "Goblin Saboteur",
    "alienName": "Jammer-Zix",
    "title": "Boombox Gear-Jammer",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-2"
    ],
    "modeScope": "adventure",
    "taunt": "Nice weapon belt! Shame if my sick 80s bassline jammed HALF of it!",
    "cosmeticDropIds": [
      "retro_boombox_prop",
      "cassette_tape_chain",
      "cowboy_hat"
    ]
  },
  {
    "slug": "drone-ant-bip",
    "legacyKey": "Scout Ant",
    "legacyName": "Scout Ant",
    "alienName": "Drone-Ant Bip",
    "title": "Marching Hive · Wave 1 Scout",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-3"
    ],
    "modeScope": "adventure",
    "taunt": "Beep-march! Wave 1 scouting for shiny Triangle matches!",
    "cosmeticDropIds": [
      "alien_scanner_goggles"
    ]
  },
  {
    "slug": "trooper-ant-bop",
    "legacyKey": "Soldier Ant",
    "legacyName": "Soldier Ant",
    "alienName": "Trooper-Ant Bop",
    "title": "Marching Hive · Wave 2 Enforcer",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-3"
    ],
    "modeScope": "adventure",
    "taunt": "Hup-two! Wave 2 reporting with extra jelly-armor!",
    "cosmeticDropIds": [
      "bio_slime_poncho"
    ]
  },
  {
    "slug": "matriarch-vox-ant",
    "legacyKey": "Queen Ant",
    "legacyName": "Queen Ant",
    "alienName": "Matriarch Vox-Ant",
    "title": "Marching Hive · Wave 3 Hive-Queen",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-3"
    ],
    "modeScope": "adventure",
    "taunt": "You brain-melted my squad?! Time for a Royal 4-Trait Beatdown!",
    "cosmeticDropIds": [
      "shading_stripe_scarf"
    ]
  },
  {
    "slug": "detonator-swarm-pods",
    "legacyKey": "Swarming Ants",
    "legacyName": "Swarming Ants",
    "alienName": "Detonator Swarm-Pods",
    "title": "Elite Bomb-Swarm Trio",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-3E"
    ],
    "modeScope": "adventure",
    "taunt": "Tick! Tick! Tick! Fire bounces off us—defuse ALL our countdown pods!",
    "cosmeticDropIds": [
      "plasma_bomb_collar"
    ]
  },
  {
    "slug": "fang-circuit",
    "legacyKey": "Venomous Cobra",
    "legacyName": "Venomous Cobra",
    "alienName": "Fang-Circuit",
    "title": "Elite Morphing Plasma-Serpent",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-3E2"
    ],
    "modeScope": "adventure",
    "taunt": "Every card a circuit! Every circuit a ticking fuse—hiss-zap!",
    "cosmeticDropIds": [
      "cyber_coil_hood"
    ]
  },
  {
    "slug": "hustle-giggle",
    "legacyKey": "Pickpocket Hyena",
    "legacyName": "Pickpocket Hyena",
    "alienName": "Hustle-Giggle",
    "title": "Flea-Market Crew · Wave 1",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-4"
    ],
    "modeScope": "adventure",
    "taunt": "Hehehe! Step right up to the Intergalactic Yard Sale—pay your Bazaar Tax!",
    "cosmeticDropIds": [
      "twin_badge_bandana"
    ]
  },
  {
    "slug": "haggler-zing",
    "legacyKey": "Haggling Hyena",
    "legacyName": "Haggling Hyena",
    "alienName": "Haggler-Zing",
    "title": "Flea-Market Crew · Wave 2",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-4"
    ],
    "modeScope": "adventure",
    "taunt": "Three rare Earth spoons for ONE match?! Deal of the galaxy!",
    "cosmeticDropIds": [
      "neon_price_shades"
    ]
  },
  {
    "slug": "tycoon-giggle-dome",
    "legacyKey": "Hyena Boss",
    "legacyName": "Hyena Boss",
    "alienName": "Tycoon Giggle-Dome",
    "title": "Flea-Market Crew · Wave 3 Boss",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-4"
    ],
    "modeScope": "adventure",
    "taunt": "EVERYTHING in Ember Canyon has a price—and I’m wearing the tallest crown!",
    "cosmeticDropIds": [
      "chef_toque"
    ]
  },
  {
    "slug": "dam-bot-chomp",
    "legacyKey": "Busy Beaver",
    "legacyName": "Busy Beaver",
    "alienName": "Dam-Bot Chomp",
    "title": "Canyon-Wall Space Engineer",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-5"
    ],
    "modeScope": "adventure",
    "taunt": "Built this 4-Trait laser-dam all season! Try punching through my Circles!",
    "cosmeticDropIds": [
      "pirate_vest",
      "hard_hat_dome"
    ]
  },
  {
    "slug": "hydro-pinch",
    "legacyKey": "Wet Crab",
    "legacyName": "Wet Crab",
    "alienName": "Hydro-Pinch",
    "title": "Fire-Dousing Lagoon Alien",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-5P"
    ],
    "modeScope": "adventure",
    "taunt": "Bring fire! I dare ya! My splash-dome douses flames in a snap!",
    "cosmeticDropIds": [
      "rubber_chicken",
      "snorkel_brain_mask"
    ]
  },
  {
    "slug": "gamble-imp-krax",
    "legacyKey": "Wicked Imp",
    "legacyName": "Wicked Imp",
    "alienName": "Gamble-Imp Krax",
    "title": "Double-or-Nothing Brain-Dealer",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-6"
    ],
    "modeScope": "adventure",
    "taunt": "Double or nothing, hero! Every hit’s 2×—bring an All-Unique hand!",
    "cosmeticDropIds": [
      "tiny_green_fedora",
      "dapper_bowtie"
    ]
  },
  {
    "slug": "tunnel-bore",
    "legacyKey": "Burrowing Mole",
    "legacyName": "Burrowing Mole",
    "alienName": "Tunnel-Bore",
    "title": "Card-Swallowing Drill Saucer",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-7"
    ],
    "modeScope": "adventure",
    "taunt": "Dig, dig, zap… POOF! Where’d your favorite board card go?!",
    "cosmeticDropIds": [
      "headlamp_mining_cap",
      "fog_cloak_shawl"
    ]
  },
  {
    "slug": "chroma-disco",
    "legacyKey": "Shifting Chameleon",
    "legacyName": "Shifting Chameleon",
    "alienName": "Chroma-Disco",
    "title": "Trait-Shifting Mirror Groover",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-8"
    ],
    "modeScope": "adventure",
    "taunt": "Now it’s Orange—now it’s PINK! Stay groovy while I scramble your deck!",
    "cosmeticDropIds": [
      "disco_ball_helmet",
      "heart_glasses"
    ]
  },
  {
    "slug": "ink-nebula",
    "legacyKey": "Nightmare Squid",
    "legacyName": "Nightmare Squid",
    "alienName": "Ink-Nebula",
    "title": "Elite Deep-Space Shuffle-Squid",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-8E"
    ],
    "modeScope": "adventure",
    "taunt": "Down in my space-ink cloud, cards flip dark and shuffle on beat!",
    "cosmeticDropIds": [
      "wildcard_jester_cap",
      "ink_cloud_cape"
    ]
  },
  {
    "slug": "chrono-crow",
    "legacyKey": "Thieving Raven",
    "legacyName": "Thieving Raven",
    "alienName": "Chrono-Crow",
    "title": "Second-Snatching Time-Corvid",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "3-9"
    ],
    "modeScope": "adventure",
    "taunt": "Caw-tick! Every match you make feeds five sweet seconds to my coat!",
    "cosmeticDropIds": [
      "glass_blade_scepter",
      "stolen_watch_bandolier"
    ]
  },
  {
    "slug": "dj-ram-toaster",
    "legacyKey": "Charging Boar",
    "legacyName": "Charging Boar",
    "alienName": "DJ Ram-Toaster",
    "title": "World 3 Boss · Chrome Stampede Overlord",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": true,
    "isFinaleBoss": false,
    "levelIds": [
      "3-10"
    ],
    "modeScope": "adventure",
    "taunt": "Stand still for 35 seconds and my Turbo-Toaster turns you into cosmic toast!",
    "cosmeticDropIds": [
      "viking_helm",
      "toaster_chest_plate",
      "hot_potato_wand"
    ]
  },
  {
    "slug": "wave-surfer-vex",
    "legacyKey": "Snow Hare",
    "legacyName": "Snow Hare",
    "alienName": "Wave-Surfer Vex",
    "title": "4-Trait Surge Cryo-Psychic",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-1"
    ],
    "modeScope": "adventure",
    "taunt": "Catch my 4-Trait Shading wave! Bet your deck can’t surf a 40+ multiplier hit!",
    "cosmeticDropIds": [
      "combo_meter_visor",
      "holo_card_cape"
    ]
  },
  {
    "slug": "hyper-buzz",
    "legacyKey": "Swift Bee",
    "legacyName": "Swift Bee",
    "alienName": "Hyper-Buzz",
    "title": "Supersonic Overclocked Brain-Drone",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-2"
    ],
    "modeScope": "adventure",
    "taunt": "Bzzz-FAST! Clock’s overclocked +20%—keep up with my Mirror echoes!",
    "cosmeticDropIds": [
      "mirror_shard_monocle",
      "speed_goggles_helm"
    ]
  },
  {
    "slug": "slam-cortex",
    "legacyKey": "Raging Bear",
    "legacyName": "Raging Bear",
    "alienName": "Slam-Cortex",
    "title": "Elite Heavy-Slam Psychic Jock",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-2E"
    ],
    "modeScope": "adventure",
    "taunt": "NEVER skip brain day! Pause 30 seconds and feel my 2× Gravity Slam!",
    "cosmeticDropIds": [
      "gravity_dumbbell_prop"
    ]
  },
  {
    "slug": "razor-pulse",
    "legacyKey": "Savage Claws",
    "legacyName": "Savage Claws",
    "alienName": "Razor-Pulse",
    "title": "Elite Hyper-Clock Decoy Predator",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-2E2"
    ],
    "modeScope": "adventure",
    "taunt": "Faster! FASTER! My 50% turbo-clock & Orange claws shred slow hands!",
    "cosmeticDropIds": [
      "decoy_duck_mask"
    ]
  },
  {
    "slug": "orbit-vulture",
    "legacyKey": "Circling Vulture",
    "legacyName": "Circling Vulture",
    "alienName": "Orbit-Vulture",
    "title": "Score-Draining Cryo-Glider",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-3"
    ],
    "modeScope": "adventure",
    "taunt": "I can circle forever… sipping points from your score every ten ticks!",
    "cosmeticDropIds": [
      "hover_drone_visor",
      "striped_fringe_scarf"
    ]
  },
  {
    "slug": "sting-lotus",
    "legacyKey": "Stinging Scorpion",
    "legacyName": "Stinging Scorpion",
    "alienName": "Sting-Lotus",
    "title": "Five-Eyed Lotus-Throne Psychic",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-4"
    ],
    "modeScope": "adventure",
    "taunt": "One psychic sting is ×2 damage—can your feeble brain handle All-Unique?",
    "cosmeticDropIds": [
      "coral_psychic_crest",
      "lotus_thruster_pack"
    ]
  },
  {
    "slug": "magistrate-frost-mind",
    "legacyKey": "Punishing Ermine",
    "legacyName": "Punishing Ermine",
    "alienName": "Magistrate Frost-Mind",
    "title": "Zero-Mistake Cryo-Judge",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-5"
    ],
    "modeScope": "adventure",
    "taunt": "Order in the Peaks! Every invalid match costs TWO cards—no appeals!",
    "cosmeticDropIds": [
      "gavel_laser_prop",
      "chunky_knit_muffler"
    ]
  },
  {
    "slug": "monolith-brain",
    "legacyKey": "Stone Sentinel",
    "legacyName": "Stone Sentinel",
    "alienName": "Monolith-Brain",
    "title": "Elite Twin-Shield Arcade Titan",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-5E"
    ],
    "modeScope": "adventure",
    "taunt": "Two triple-armored shields! Zero weaknesses! Up-Up-Down-Down-SLAM!",
    "cosmeticDropIds": [
      "arcade_joystick_prop",
      "tar_shield_poncho"
    ]
  },
  {
    "slug": "viper-clock",
    "legacyKey": "Ticking Viper",
    "legacyName": "Ticking Viper",
    "alienName": "Viper-Clock",
    "title": "Orbital Countdown Psychic",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-6"
    ],
    "modeScope": "adventure",
    "taunt": "Tick… tock… hisss! Clear my 15s countdown Circle before your heart pops!",
    "cosmeticDropIds": [
      "gravity_halo"
    ]
  },
  {
    "slug": "honk-vortex",
    "legacyKey": "Wild Goose",
    "legacyName": "Wild Goose",
    "alienName": "Honk-Vortex",
    "title": "Board-Scrambling Chaos Aristocrat",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-7"
    ],
    "modeScope": "adventure",
    "taunt": "HONK-ZAP! Loved that match you spotted? Oops—I shuffled the WHOLE board!",
    "cosmeticDropIds": [
      "vortex_honk_horn",
      "cozy_scarf_tails"
    ]
  },
  {
    "slug": "vault-beav",
    "legacyKey": "Hoarding Beaver",
    "legacyName": "Hoarding Beaver",
    "alienName": "Vault-Beav",
    "title": "Elite Board-Shrinking Vault Tycoon",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-7E"
    ],
    "modeScope": "adventure",
    "taunt": "Mine! Mine! Also mine! Every 18 seconds another card enters MY vault!",
    "cosmeticDropIds": [
      "monocle",
      "rotary_phone_pack"
    ]
  },
  {
    "slug": "octo-oracle",
    "legacyKey": "Abyssal Octopus",
    "legacyName": "Abyssal Octopus",
    "alienName": "Octo-Oracle",
    "title": "Elite Eight-Armed Curtain-Caller",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-7E2"
    ],
    "modeScope": "adventure",
    "taunt": "Eight psychic arms! Zero light! Shuffle, countdown, and ENCORE!",
    "cosmeticDropIds": [
      "encore_theater_mask",
      "psychic_bubble_crown"
    ]
  },
  {
    "slug": "cryo-cortex",
    "legacyKey": "Polar Guardian",
    "legacyName": "Polar Guardian",
    "alienName": "Cryo-Cortex",
    "title": "Super-Cooled Glass-Cannon Titan",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-8"
    ],
    "modeScope": "adventure",
    "taunt": "Absolute zero keeps my 400-IQ dome chill—lasers bounce, hits deal 2×!",
    "cosmeticDropIds": [
      "cryo_dome_collar"
    ]
  },
  {
    "slug": "oracle-cyclo-vox",
    "legacyKey": "One-Eyed Terror",
    "legacyName": "One-Eyed Terror",
    "alienName": "Oracle Cyclo-Vox",
    "title": "All-Seeing Gaze-Drain Psychic",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-9"
    ],
    "modeScope": "adventure",
    "taunt": "Meet my THIRD eye—if you dare! Every 16 seconds I stare down a card!",
    "cosmeticDropIds": [
      "psychic_third_eye",
      "long_fuse_sash"
    ]
  },
  {
    "slug": "fang-dominion",
    "legacyKey": "Feral Fangs",
    "legacyName": "Feral Fangs",
    "alienName": "Fang-Dominion",
    "title": "Cryo-Ninja Dud-Slicer",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "4-10"
    ],
    "modeScope": "adventure",
    "taunt": "Duds, triple-armor, and vanishing cards—pick your frostbite!",
    "cosmeticDropIds": [
      "ice_prism_crest",
      "ninja_gi"
    ]
  },
  {
    "slug": "arch-psychic-draconis",
    "legacyKey": "Ancient Dragon",
    "legacyName": "Ancient Dragon",
    "alienName": "Arch-Psychic Draconis",
    "title": "World 4 Boss · Grand Observatory Dragon",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": true,
    "isFinaleBoss": false,
    "levelIds": [
      "4-11"
    ],
    "modeScope": "adventure",
    "taunt": "My Cryo-Cortex calculated a billion hands before these peaks froze! Show me All-Unique!",
    "cosmeticDropIds": [
      "crystal_dragon_horns",
      "wizard_robe",
      "magic_wand"
    ]
  },
  {
    "slug": "admiral-tentacortex",
    "legacyKey": "Kraken's Grasp",
    "legacyName": "Kraken's Grasp",
    "alienName": "Admiral Tentacortex",
    "title": "Mothership Fleet-Lock Admiral",
    "world": 5,
    "biome": "summit",
    "brainTier": 5,
    "caste": "Singularity Overlords",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "5-1"
    ],
    "modeScope": "adventure",
    "taunt": "My cosmic tentacles lock your favorite weapon! Snap the marked card for ×1.5!",
    "cosmeticDropIds": [
      "tentacle_scarf",
      "starburst_shades"
    ]
  },
  {
    "slug": "void-maw-omega",
    "legacyKey": "World Eater",
    "legacyName": "World Eater",
    "alienName": "Void-Maw Omega",
    "title": "Board-Devouring Singularity Lord",
    "world": 5,
    "biome": "summit",
    "brainTier": 5,
    "caste": "Singularity Overlords",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "5-2"
    ],
    "modeScope": "adventure",
    "taunt": "Chomp-chomp! Every card you play, my pocket black-hole swallows TWO!",
    "cosmeticDropIds": [
      "tri_shape_crown",
      "astronaut_suit"
    ]
  },
  {
    "slug": "chrono-reaper-nyx",
    "legacyKey": "The Reaper",
    "legacyName": "The Reaper",
    "alienName": "Chrono-Reaper Nyx",
    "title": "Mothership Time-Scythe Herald",
    "world": 5,
    "biome": "summit",
    "brainTier": 5,
    "caste": "Singularity Overlords",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "5-3"
    ],
    "modeScope": "adventure",
    "taunt": "No hints! Weakened time gear! Everyone runs out of time aboard the Noggin!",
    "cosmeticDropIds": [
      "starlight_hood_veil",
      "jet_pack"
    ]
  },
  {
    "slug": "viceroy-quill-star",
    "legacyKey": "Merciless Porcupine",
    "legacyName": "Merciless Porcupine",
    "alienName": "Viceroy Quill-Star",
    "title": "Royal Mothership Gatekeeper",
    "world": 5,
    "biome": "summit",
    "brainTier": 5,
    "caste": "Singularity Overlords",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [
      "5-4"
    ],
    "modeScope": "adventure",
    "taunt": "One wrong move is all I need! Only perfection boards the Throne-Deck!",
    "cosmeticDropIds": [
      "mothership_admiral_coat",
      "album_stamp_visor"
    ]
  },
  {
    "slug": "all-the-brains",
    "legacyKey": "All the Brains",
    "legacyName": "All the Brains",
    "alienName": "All the Brains",
    "title": "Finale Overlord I · Supreme Hive-Mind Mastermind",
    "world": 5,
    "biome": "summit",
    "brainTier": 5,
    "caste": "Singularity Overlords",
    "isBoss": true,
    "isFinaleBoss": true,
    "levelIds": [
      "5-5"
    ],
    "modeScope": "finale_boss",
    "taunt": "Foolish Earth-fluffs! I AM ALL THE BRAINS—and your match-math is TOO FUN to stop!",
    "cosmeticDropIds": [
      "all_brains_dome",
      "orbiting_mind_cards",
      "scepter_of_nshapes"
    ]
  },
  {
    "slug": "nebula-tri-hydra",
    "legacyKey": "The Hydra",
    "legacyName": "The Hydra",
    "alienName": "Nebula Tri-Hydra",
    "title": "Finale Overlord II · The Tri-Cortex Galaxy Vortex",
    "world": 5,
    "biome": "summit",
    "brainTier": 5,
    "caste": "Singularity Overlords",
    "isBoss": true,
    "isFinaleBoss": true,
    "levelIds": [
      "5-5B"
    ],
    "modeScope": "finale_boss",
    "taunt": "Short-circuit one cortex and TWO more rise! Everything you learned—ALL AT ONCE!",
    "cosmeticDropIds": [
      "tri_lightning_halo",
      "galaxy_portal_cape",
      "prism_collar_crest"
    ]
  },
  {
    "slug": "chrono-architect-zero",
    "legacyKey": "Chrono-Architect Zero",
    "legacyName": "Chrono-Architect Zero",
    "alienName": "Chrono-Architect Zero",
    "title": "Finale Overlord III · The Time-Bending Relic Titan",
    "world": 5,
    "biome": "summit",
    "brainTier": 5,
    "caste": "Singularity Overlords",
    "isBoss": true,
    "isFinaleBoss": true,
    "levelIds": [
      "5-5C"
    ],
    "modeScope": "finale_boss",
    "taunt": "HYPER-ERA! STASIS-ERA! Ride my cosmic pendulum or get frozen between seconds!",
    "cosmeticDropIds": [
      "hourglass_brain_helm",
      "astrolabe_time_rings",
      "retro_alarm_staff"
    ]
  },
  {
    "slug": "mist-bloop",
    "legacyKey": "Foggy Frog",
    "legacyName": "Foggy Frog",
    "alienName": "Mist-Bloop",
    "title": "Hint-Fogging Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Bloop-poof! Good luck spotting hints through my cozy pastel mist!",
    "cosmeticDropIds": [
      "sprout_leaf"
    ]
  },
  {
    "slug": "radar-flutter",
    "legacyKey": "Shadow Bat",
    "legacyName": "Shadow Bat",
    "alienName": "Radar-Flutter",
    "title": "Laser-Bending Flutter Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Squeak-ping! My prism wings scatter your lasers into disco sparkles!",
    "cosmeticDropIds": [
      "pixel_shades"
    ]
  },
  {
    "slug": "squeak-nibbler",
    "legacyKey": "Sneaky Mouse",
    "legacyName": "Sneaky Mouse",
    "alienName": "Squeak-Nibbler",
    "title": "Heart-Nibbling Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Squeak! Better not slip—my propeller hat blows your healing vibes away!",
    "cosmeticDropIds": [
      "propeller_beanie"
    ]
  },
  {
    "slug": "puff-burr",
    "legacyKey": "Spiny Hedgehog",
    "legacyName": "Spiny Hedgehog",
    "alienName": "Puff-Burr",
    "title": "Blast-Cushioning Cadet",
    "world": 1,
    "biome": "meadow",
    "brainTier": 1,
    "caste": "Bloop-Cadets",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Bloop-boing! My squishy space-quills bounce Blast Powder right off!",
    "cosmeticDropIds": [
      "foam_finger"
    ]
  },
  {
    "slug": "plated-bumper",
    "legacyKey": "Armored Tusks",
    "legacyName": "Armored Tusks",
    "alienName": "Plated-Bumper",
    "title": "Fireproof Bumper-Dome Bot",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Honk-clank! My chrome bumper shrugs off fire AND blasts!",
    "cosmeticDropIds": [
      "explorer_vest"
    ]
  },
  {
    "slug": "static-cackler",
    "legacyKey": "Cackling Hyena",
    "legacyName": "Cackling Hyena",
    "alienName": "Static-Cackler",
    "title": "Clock-Snicking Radio Punk",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Hzzt-HAHA! Minus three seconds per match AND weak healing!",
    "cosmeticDropIds": [
      "cool_shades"
    ]
  },
  {
    "slug": "umbra-lens",
    "legacyKey": "Creeping Shadow",
    "legacyName": "Creeping Shadow",
    "alienName": "Umbra-Lens",
    "title": "Total-Blackout Scanner Bot",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "No auto hints. No manual hints. Trust your own squishy Earth eyes!",
    "cosmeticDropIds": [
      "cyber_visor"
    ]
  },
  {
    "slug": "spite-claw",
    "legacyKey": "Fierce Wolverine",
    "legacyName": "Fierce Wolverine",
    "alienName": "Spite-Claw",
    "title": "Double-Stakes Plasma Brawler",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Double damage BOTH ways—and miss once to watch TWO cards vanish!",
    "cosmeticDropIds": [
      "star_bandana"
    ]
  },
  {
    "slug": "talon-dome",
    "legacyKey": "Hunting Eagle",
    "legacyName": "Hunting Eagle",
    "alienName": "Talon-Dome",
    "title": "Armored-Card Sky Captain",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Crack my triple-armored talon card while I clip your bonus seconds!",
    "cosmeticDropIds": [
      "hero_cape"
    ]
  },
  {
    "slug": "fin-saucer",
    "legacyKey": "Lurking Shark",
    "legacyName": "Lurking Shark",
    "alienName": "Fin-Saucer",
    "title": "Face-Down Fin-Skimmer",
    "world": 2,
    "biome": "woods",
    "brainTier": 2,
    "caste": "Dome-Bots & Saucer-Worms",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Duh-dun… tap my face-down cards before my saucer fin flips more!",
    "cosmeticDropIds": [
      "star_backpack"
    ]
  },
  {
    "slug": "howl-scrambler",
    "legacyKey": "Prowling Direwolf",
    "legacyName": "Prowling Direwolf",
    "alienName": "Howl-Scrambler",
    "title": "Dapper Dud-Shuffling Howler",
    "world": 3,
    "biome": "canyon",
    "brainTier": 3,
    "caste": "Boom-Wave Hustlers",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "Awooo-BEEP! Dud cards AND 50-second shuffles—always dressed to impress!",
    "cosmeticDropIds": [
      "tiny_top_hat"
    ]
  },
  {
    "slug": "gulp-cortex",
    "legacyKey": "Ravenous Tapir",
    "legacyName": "Ravenous Tapir",
    "alienName": "Gulp-Cortex",
    "title": "Card-Vacuuming Trophy Psychic",
    "world": 4,
    "biome": "peaks",
    "brainTier": 4,
    "caste": "Cerebral Aristocrats",
    "isBoss": false,
    "isFinaleBoss": false,
    "levelIds": [],
    "modeScope": "freeplay_only",
    "taunt": "SLURP! One card per match, one card every 15s—I’m collecting the whole board!",
    "cosmeticDropIds": [
      "champion_trophy"
    ]
  }
] as const;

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
  "The Hydra#3": "nebula-tri-hydra"
};

const ENTRY_BY_SLUG = new Map<string, AlienRosterEntry>();
const ENTRY_BY_KEY_LOWER = new Map<string, AlienRosterEntry>();

for (const entry of ALIEN_ROSTER) {
  ENTRY_BY_SLUG.set(entry.slug, entry);
  ENTRY_BY_KEY_LOWER.set(entry.slug.toLowerCase(), entry);
  ENTRY_BY_KEY_LOWER.set(entry.alienName.toLowerCase(), entry);
  ENTRY_BY_KEY_LOWER.set(entry.legacyName.toLowerCase(), entry);
  ENTRY_BY_KEY_LOWER.set(entry.legacyKey.toLowerCase(), entry);
}

for (const [alias, slug] of Object.entries(MANIFEST_LEGACY_ALIASES)) {
  const target = ENTRY_BY_SLUG.get(slug);
  if (target) ENTRY_BY_KEY_LOWER.set(alias.toLowerCase(), target);
}

/** Maps legacy animal names (and manifest aliases) -> canonical Alien Invasion display names. */
export const LEGACY_TO_ALIEN_NAME: Readonly<Record<string, string>> = (() => {
  const out: Record<string, string> = {};
  for (const entry of ALIEN_ROSTER) {
    if (entry.legacyName && entry.legacyName !== entry.alienName) {
      out[entry.legacyName] = entry.alienName;
    }
    if (entry.legacyKey && entry.legacyKey !== entry.alienName) {
      out[entry.legacyKey] = entry.alienName;
    }
  }
  for (const [alias, slug] of Object.entries(MANIFEST_LEGACY_ALIASES)) {
    const target = ENTRY_BY_SLUG.get(slug);
    if (target && alias !== target.alienName) {
      out[alias] = target.alienName;
    }
  }
  return out;
})();

/** Look up the full AlienRosterEntry by slug, alienName, legacyName, or legacyKey. */
export function getAlienRosterEntry(nameOrSlug: string | null | undefined): AlienRosterEntry | undefined {
  if (!nameOrSlug) return undefined;
  const trimmed = nameOrSlug.trim();
  if (!trimmed) return undefined;
  return ENTRY_BY_SLUG.get(trimmed) ?? ENTRY_BY_KEY_LOWER.get(trimmed.toLowerCase());
}

/** Resolve any legacy animal name, slug, or canonical alien name to its canonical Alien Invasion name. */
export function resolveCanonicalEnemyName(nameOrSlug: string): string {
  const entry = getAlienRosterEntry(nameOrSlug);
  return entry ? entry.alienName : nameOrSlug;
}

/** Resolve any enemy name, legacy animal name, or slug to its canonical manifest `alienSlug`. */
export function resolveAlienSlug(nameOrSlug: string | null | undefined): string | undefined {
  return getAlienRosterEntry(nameOrSlug)?.slug;
}

/** True if `slug` is one of the 3 Slay-the-Spire Finale Overlord slugs. */
export function isFinaleBossSlug(value: string | null | undefined): value is FinaleBossSlug {
  return value === "all-the-brains" || value === "nebula-tri-hydra" || value === "chrono-architect-zero";
}

/** Resolve a FinaleBossProfile from a slug, alienName, or legacyKey (e.g. "The Hydra"). */
export function getFinaleBossProfile(nameOrSlug: string | null | undefined): FinaleBossProfile | undefined {
  if (!nameOrSlug) return undefined;
  if (isFinaleBossSlug(nameOrSlug)) return FINALE_BOSS_PROFILES[nameOrSlug];
  const slug = resolveAlienSlug(nameOrSlug);
  return slug && isFinaleBossSlug(slug) ? FINALE_BOSS_PROFILES[slug] : undefined;
}
