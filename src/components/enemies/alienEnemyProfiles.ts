/**
 * Lean runtime alien visual & code-motion profile table extracted from
 * `docs/alien-roster-manifest.json` (excludes NB3 art prompt strings so
 * mobile/Web bundles stay ~21 KB instead of ~574 KB).
 *
 * Parity with `docs/alien-roster-manifest.json` is enforced by
 * `__tests__/alienStandeeRig.test.tsx`.
 */
import type { AlienManifestEntryLike } from './alienEnemyTypes';

export const ALIEN_MANIFEST_PROFILES: readonly AlienManifestEntryLike[] = [
  {
    "slug": "scout-bloop",
    "legacyKey": "Dozy Bunny",
    "legacyName": "Dozy Bunny",
    "alienName": "Scout Bloop",
    "brainTier": 1,
    "accentColor": "#9EE0C5",
    "secondaryColor": "#3B261D",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "rotating_eye",
      "dizzy_stars"
    ]
  },
  {
    "slug": "poko-spike",
    "legacyKey": "Prickle",
    "legacyName": "Prickle",
    "alienName": "Poko-Spike",
    "brainTier": 1,
    "accentColor": "#DF5A00",
    "secondaryColor": "#FFD166",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "gloop-hop",
    "legacyKey": "Clover Frog",
    "legacyName": "Clover Frog",
    "alienName": "Gloop-Hop",
    "brainTier": 1,
    "accentColor": "#D8F1FF",
    "secondaryColor": "#FFFFFF",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "orbiting_shapes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "flip-blink",
    "legacyKey": "Sunny Gecko",
    "legacyName": "Sunny Gecko",
    "alienName": "Flip-Blink",
    "brainTier": 1,
    "accentColor": "#F97316",
    "secondaryColor": "#C2410C",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "orbiting_cards",
      "rotating_eye",
      "dizzy_stars"
    ]
  },
  {
    "slug": "cardboard-ufo-dummy",
    "legacyKey": "Training Dummy",
    "legacyName": "Training Dummy",
    "alienName": "Cardboard UFO Dummy",
    "brainTier": 1,
    "accentColor": "#16AA98",
    "secondaryColor": "#DF5A00",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "dizzy_stars"
    ]
  },
  {
    "slug": "tally-pip",
    "legacyKey": "Nutkin",
    "legacyName": "Nutkin",
    "alienName": "Tally-Pip",
    "brainTier": 1,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "pounce-bloop",
    "legacyKey": "Stalking Wolf",
    "legacyName": "Stalking Wolf",
    "alienName": "Pounce-Bloop",
    "brainTier": 1,
    "accentColor": "#DC2626",
    "secondaryColor": "#FEF3C7",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "rotating_eye",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "prism-wing-zyl",
    "legacyKey": "Prism Moth",
    "legacyName": "Prism Moth",
    "alienName": "Prism-Wing Zyl",
    "brainTier": 1,
    "accentColor": "#38BDF8",
    "secondaryColor": "#F59E0B",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "orbiting_shapes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "toot-quill",
    "legacyKey": "Old Quillback",
    "legacyName": "Old Quillback",
    "alienName": "Toot-Quill",
    "brainTier": 1,
    "accentColor": "#D1D5DB",
    "secondaryColor": "#9CA3AF",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "musical_notes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "bling-digger",
    "legacyKey": "Golden Mole",
    "legacyName": "Golden Mole",
    "alienName": "Bling-Digger",
    "brainTier": 1,
    "accentColor": "#F59E0B",
    "secondaryColor": "#92400E",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "buzz-fuzz",
    "legacyKey": "Bumble Bomber",
    "legacyName": "Bumble Bomber",
    "alienName": "Buzz-Fuzz",
    "brainTier": 1,
    "accentColor": "#334155",
    "secondaryColor": "#FDE047",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "commander-clank-dome",
    "legacyKey": "Iron Shell",
    "legacyName": "Iron Shell",
    "alienName": "Commander Clank-Dome",
    "brainTier": 1,
    "accentColor": "#CBD5E1",
    "secondaryColor": "#64748B",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "spark_burst",
      "musical_notes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "snooze-jar",
    "legacyKey": "Lazy Sloth",
    "legacyName": "Lazy Sloth",
    "alienName": "Snooze-Jar",
    "brainTier": 2,
    "accentColor": "#D97706",
    "secondaryColor": "#FEF3C7",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "ember-gloop",
    "legacyKey": "Cinder Toad",
    "legacyName": "Cinder Toad",
    "alienName": "Ember-Gloop",
    "brainTier": 2,
    "accentColor": "#EF4444",
    "secondaryColor": "#F59E0B",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "snare-spinner",
    "legacyKey": "Thicket Spider",
    "legacyName": "Thicket Spider",
    "alienName": "Snare-Spinner",
    "brainTier": 2,
    "accentColor": "#DC2626",
    "secondaryColor": "#334155",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "inspector-shush-lens",
    "legacyKey": "Masked Bandit",
    "legacyName": "Masked Bandit",
    "alienName": "Inspector Shush-Lens",
    "brainTier": 2,
    "accentColor": "#BAE6FD",
    "secondaryColor": "#64748B",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "rotating_eye",
      "dizzy_stars"
    ]
  },
  {
    "slug": "hoard-bot",
    "legacyKey": "Greedy Squirrel",
    "legacyName": "Greedy Squirrel",
    "alienName": "Hoard-Bot",
    "brainTier": 2,
    "accentColor": "#8EC5C8",
    "secondaryColor": "#DF5A00",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "napper-tug",
    "legacyKey": "Lazy Tapir",
    "legacyName": "Lazy Tapir",
    "alienName": "Napper-Tug",
    "brainTier": 2,
    "accentColor": "#64748B",
    "secondaryColor": "#E2E8F0",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "junk-worm",
    "legacyKey": "Junk Rat",
    "legacyName": "Junk Rat",
    "alienName": "Junk-Worm",
    "brainTier": 2,
    "accentColor": "#DC2626",
    "secondaryColor": "#991B1B",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "hoot-beam",
    "legacyKey": "Night Owl",
    "legacyName": "Night Owl",
    "alienName": "Hoot-Beam",
    "brainTier": 2,
    "accentColor": "#7DA8C4",
    "secondaryColor": "#CBD5E1",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "rotating_eye",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "feint-pip",
    "legacyKey": "Whisker Trickster",
    "legacyName": "Whisker Trickster",
    "alienName": "Feint-Pip",
    "brainTier": 2,
    "accentColor": "#10B981",
    "secondaryColor": "#047857",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "ram-grudge",
    "legacyKey": "Bully Boar",
    "legacyName": "Bully Boar",
    "alienName": "Ram-Grudge",
    "brainTier": 2,
    "accentColor": "#FACC15",
    "secondaryColor": "#B45309",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "glint-bot",
    "legacyKey": "Magpie",
    "legacyName": "Magpie",
    "alienName": "Glint-Bot",
    "brainTier": 2,
    "accentColor": "#007ED9",
    "secondaryColor": "#F472B6",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "orbiting_shapes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "chrono-swoop",
    "legacyKey": "Diving Hawk",
    "legacyName": "Diving Hawk",
    "alienName": "Chrono-Swoop",
    "brainTier": 2,
    "accentColor": "#E11D48",
    "secondaryColor": "#FDA4AF",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "dr-web-plunger",
    "legacyKey": "Trap Weaver",
    "legacyName": "Trap Weaver",
    "alienName": "Dr. Web-Plunger",
    "brainTier": 2,
    "accentColor": "#E11D48",
    "secondaryColor": "#FDE047",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "spark_burst",
      "orbiting_shapes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "cinder-dish",
    "legacyKey": "Dusty Mammoth",
    "legacyName": "Dusty Mammoth",
    "alienName": "Cinder-Dish",
    "brainTier": 3,
    "accentColor": "#94A3B8",
    "secondaryColor": "#38BDF8",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "jammer-zix",
    "legacyKey": "Goblin Saboteur",
    "legacyName": "Goblin Saboteur",
    "alienName": "Jammer-Zix",
    "brainTier": 3,
    "accentColor": "#2A9D8F",
    "secondaryColor": "#334155",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "musical_notes",
      "spark_burst",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "drone-ant-bip",
    "legacyKey": "Scout Ant",
    "legacyName": "Scout Ant",
    "alienName": "Drone-Ant Bip",
    "brainTier": 3,
    "accentColor": "#B45309",
    "secondaryColor": "#475569",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "rotating_eye",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "trooper-ant-bop",
    "legacyKey": "Soldier Ant",
    "legacyName": "Soldier Ant",
    "alienName": "Trooper-Ant Bop",
    "brainTier": 3,
    "accentColor": "#4ADE80",
    "secondaryColor": "#FFFFFF",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "musical_notes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "matriarch-vox-ant",
    "legacyKey": "Queen Ant",
    "legacyName": "Queen Ant",
    "alienName": "Matriarch Vox-Ant",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_shapes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "detonator-swarm-pods",
    "legacyKey": "Swarming Ants",
    "legacyName": "Swarming Ants",
    "alienName": "Detonator Swarm-Pods",
    "brainTier": 3,
    "accentColor": "#334155",
    "secondaryColor": "#FDE047",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "spark_burst",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "fang-circuit",
    "legacyKey": "Venomous Cobra",
    "legacyName": "Venomous Cobra",
    "alienName": "Fang-Circuit",
    "brainTier": 3,
    "accentColor": "#A855F7",
    "secondaryColor": "#3B0764",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "hustle-giggle",
    "legacyKey": "Pickpocket Hyena",
    "legacyName": "Pickpocket Hyena",
    "alienName": "Hustle-Giggle",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#FFFBEB",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "haggler-zing",
    "legacyKey": "Haggling Hyena",
    "legacyName": "Haggling Hyena",
    "alienName": "Haggler-Zing",
    "brainTier": 3,
    "accentColor": "#06B6D4",
    "secondaryColor": "#EC4899",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "tycoon-giggle-dome",
    "legacyKey": "Hyena Boss",
    "legacyName": "Hyena Boss",
    "alienName": "Tycoon Giggle-Dome",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "dam-bot-chomp",
    "legacyKey": "Busy Beaver",
    "legacyName": "Busy Beaver",
    "alienName": "Dam-Bot Chomp",
    "brainTier": 3,
    "accentColor": "#FACC15",
    "secondaryColor": "#78350F",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "hydro-pinch",
    "legacyKey": "Wet Crab",
    "legacyName": "Wet Crab",
    "alienName": "Hydro-Pinch",
    "brainTier": 3,
    "accentColor": "#06B6D4",
    "secondaryColor": "#E0F2FE",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "gamble-imp-krax",
    "legacyKey": "Wicked Imp",
    "legacyName": "Wicked Imp",
    "alienName": "Gamble-Imp Krax",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "orbiting_cards",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "tunnel-bore",
    "legacyKey": "Burrowing Mole",
    "legacyName": "Burrowing Mole",
    "alienName": "Tunnel-Bore",
    "brainTier": 3,
    "accentColor": "#B45309",
    "secondaryColor": "#78350F",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "chroma-disco",
    "legacyKey": "Shifting Chameleon",
    "legacyName": "Shifting Chameleon",
    "alienName": "Chroma-Disco",
    "brainTier": 3,
    "accentColor": "#E2E8F0",
    "secondaryColor": "#F472B6",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "orbiting_cards",
      "orbiting_shapes",
      "musical_notes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "ink-nebula",
    "legacyKey": "Nightmare Squid",
    "legacyName": "Nightmare Squid",
    "alienName": "Ink-Nebula",
    "brainTier": 3,
    "accentColor": "#C084FC",
    "secondaryColor": "#F97316",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "chrono-crow",
    "legacyKey": "Thieving Raven",
    "legacyName": "Thieving Raven",
    "alienName": "Chrono-Crow",
    "brainTier": 3,
    "accentColor": "#7DD3FC",
    "secondaryColor": "#0284C7",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "dj-ram-toaster",
    "legacyKey": "Charging Boar",
    "legacyName": "Charging Boar",
    "alienName": "DJ Ram-Toaster",
    "brainTier": 3,
    "accentColor": "#CBD5E1",
    "secondaryColor": "#EF4444",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "musical_notes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "wave-surfer-vex",
    "legacyKey": "Snow Hare",
    "legacyName": "Snow Hare",
    "alienName": "Wave-Surfer Vex",
    "brainTier": 4,
    "accentColor": "#F97316",
    "secondaryColor": "#334155",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "hyper-buzz",
    "legacyKey": "Swift Bee",
    "legacyName": "Swift Bee",
    "alienName": "Hyper-Buzz",
    "brainTier": 4,
    "accentColor": "#E0F2FE",
    "secondaryColor": "#94A3B8",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_shapes",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "slam-cortex",
    "legacyKey": "Raging Bear",
    "legacyName": "Raging Bear",
    "alienName": "Slam-Cortex",
    "brainTier": 4,
    "accentColor": "#F97316",
    "secondaryColor": "#475569",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "razor-pulse",
    "legacyKey": "Savage Claws",
    "legacyName": "Savage Claws",
    "alienName": "Razor-Pulse",
    "brainTier": 4,
    "accentColor": "#DF5A00",
    "secondaryColor": "#FEF3C7",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "spark_burst",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "orbit-vulture",
    "legacyKey": "Circling Vulture",
    "legacyName": "Circling Vulture",
    "alienName": "Orbit-Vulture",
    "brainTier": 4,
    "accentColor": "#007ED9",
    "secondaryColor": "#1E293B",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_shapes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "sting-lotus",
    "legacyKey": "Stinging Scorpion",
    "legacyName": "Stinging Scorpion",
    "alienName": "Sting-Lotus",
    "brainTier": 4,
    "accentColor": "#F87171",
    "secondaryColor": "#FDE047",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_shapes",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "magistrate-frost-mind",
    "legacyKey": "Punishing Ermine",
    "legacyName": "Punishing Ermine",
    "alienName": "Magistrate Frost-Mind",
    "brainTier": 4,
    "accentColor": "#B45309",
    "secondaryColor": "#FEF3C7",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "monolith-brain",
    "legacyKey": "Stone Sentinel",
    "legacyName": "Stone Sentinel",
    "alienName": "Monolith-Brain",
    "brainTier": 4,
    "accentColor": "#EF4444",
    "secondaryColor": "#FACC15",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_shapes",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "viper-clock",
    "legacyKey": "Ticking Viper",
    "legacyName": "Ticking Viper",
    "alienName": "Viper-Clock",
    "brainTier": 4,
    "accentColor": "#5EEAD4",
    "secondaryColor": "#F472B6",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_shapes",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "honk-vortex",
    "legacyKey": "Wild Goose",
    "legacyName": "Wild Goose",
    "alienName": "Honk-Vortex",
    "brainTier": 4,
    "accentColor": "#F59E0B",
    "secondaryColor": "#FEF08A",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "orbiting_cards",
      "musical_notes",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "vault-beav",
    "legacyKey": "Hoarding Beaver",
    "legacyName": "Hoarding Beaver",
    "alienName": "Vault-Beav",
    "brainTier": 4,
    "accentColor": "#EAB308",
    "secondaryColor": "#475569",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "octo-oracle",
    "legacyKey": "Abyssal Octopus",
    "legacyName": "Abyssal Octopus",
    "alienName": "Octo-Oracle",
    "brainTier": 4,
    "accentColor": "#940E65",
    "secondaryColor": "#FDE68A",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "cryo-cortex",
    "legacyKey": "Polar Guardian",
    "legacyName": "Polar Guardian",
    "alienName": "Cryo-Cortex",
    "brainTier": 4,
    "accentColor": "#38BDF8",
    "secondaryColor": "#0284C7",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "orbiting_shapes",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "oracle-cyclo-vox",
    "legacyKey": "One-Eyed Terror",
    "legacyName": "One-Eyed Terror",
    "alienName": "Oracle Cyclo-Vox",
    "brainTier": 4,
    "accentColor": "#FACC15",
    "secondaryColor": "#FFFFFF",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "rotating_eye",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "fang-dominion",
    "legacyKey": "Feral Fangs",
    "legacyName": "Feral Fangs",
    "alienName": "Fang-Dominion",
    "brainTier": 4,
    "accentColor": "#7DD3FC",
    "secondaryColor": "#F472B6",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "arch-psychic-draconis",
    "legacyKey": "Ancient Dragon",
    "legacyName": "Ancient Dragon",
    "alienName": "Arch-Psychic Draconis",
    "brainTier": 4,
    "accentColor": "#9333EA",
    "secondaryColor": "#38BDF8",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "lightning_halo",
      "orbiting_cards",
      "orbiting_shapes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "admiral-tentacortex",
    "legacyKey": "Kraken's Grasp",
    "legacyName": "Kraken's Grasp",
    "alienName": "Admiral Tentacortex",
    "brainTier": 5,
    "accentColor": "#7C3AED",
    "secondaryColor": "#DDD6FE",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "void-maw-omega",
    "legacyKey": "World Eater",
    "legacyName": "World Eater",
    "alienName": "Void-Maw Omega",
    "brainTier": 5,
    "accentColor": "#F59E0B",
    "secondaryColor": "#940E65",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "lightning_halo",
      "dizzy_stars"
    ]
  },
  {
    "slug": "chrono-reaper-nyx",
    "legacyKey": "The Reaper",
    "legacyName": "The Reaper",
    "alienName": "Chrono-Reaper Nyx",
    "brainTier": 5,
    "accentColor": "#312E81",
    "secondaryColor": "#C084FC",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_shapes",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "viceroy-quill-star",
    "legacyKey": "Merciless Porcupine",
    "legacyName": "Merciless Porcupine",
    "alienName": "Viceroy Quill-Star",
    "brainTier": 5,
    "accentColor": "#3730A3",
    "secondaryColor": "#F472B6",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "lightning_halo",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "all-the-brains",
    "legacyKey": "All the Brains",
    "legacyName": "All the Brains",
    "alienName": "All the Brains",
    "brainTier": 5,
    "accentColor": "#F472B6",
    "secondaryColor": "#FACC15",
    "hover": false,
    "codeMotionLayers": [
      "brain_pulse",
      "orbiting_cards",
      "orbiting_shapes",
      "rotating_eye",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "nebula-tri-hydra",
    "legacyKey": "The Hydra",
    "legacyName": "The Hydra",
    "alienName": "Nebula Tri-Hydra",
    "brainTier": 5,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": false,
    "codeMotionLayers": [
      "lightning_halo",
      "orbiting_shapes",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "chrono-architect-zero",
    "legacyKey": "Chrono-Architect Zero",
    "legacyName": "Chrono-Architect Zero",
    "alienName": "Chrono-Architect Zero",
    "brainTier": 5,
    "accentColor": "#F59E0B",
    "secondaryColor": "#7DD3FC",
    "hover": true,
    "codeMotionLayers": [
      "orbiting_cards",
      "brain_pulse",
      "ufo_hover_beam",
      "rotating_eye",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "mist-bloop",
    "legacyKey": "Foggy Frog",
    "legacyName": "Foggy Frog",
    "alienName": "Mist-Bloop",
    "brainTier": 1,
    "accentColor": "#16AA98",
    "secondaryColor": "#DF5A00",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "dizzy_stars"
    ]
  },
  {
    "slug": "radar-flutter",
    "legacyKey": "Shadow Bat",
    "legacyName": "Shadow Bat",
    "alienName": "Radar-Flutter",
    "brainTier": 1,
    "accentColor": "#16AA98",
    "secondaryColor": "#DF5A00",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "squeak-nibbler",
    "legacyKey": "Sneaky Mouse",
    "legacyName": "Sneaky Mouse",
    "alienName": "Squeak-Nibbler",
    "brainTier": 1,
    "accentColor": "#16AA98",
    "secondaryColor": "#DF5A00",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "dizzy_stars"
    ]
  },
  {
    "slug": "puff-burr",
    "legacyKey": "Spiny Hedgehog",
    "legacyName": "Spiny Hedgehog",
    "alienName": "Puff-Burr",
    "brainTier": 1,
    "accentColor": "#16AA98",
    "secondaryColor": "#DF5A00",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "plated-bumper",
    "legacyKey": "Armored Tusks",
    "legacyName": "Armored Tusks",
    "alienName": "Plated-Bumper",
    "brainTier": 2,
    "accentColor": "#007ED9",
    "secondaryColor": "#F472B6",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "static-cackler",
    "legacyKey": "Cackling Hyena",
    "legacyName": "Cackling Hyena",
    "alienName": "Static-Cackler",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "musical_notes",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "umbra-lens",
    "legacyKey": "Creeping Shadow",
    "legacyName": "Creeping Shadow",
    "alienName": "Umbra-Lens",
    "brainTier": 2,
    "accentColor": "#007ED9",
    "secondaryColor": "#F472B6",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "rotating_eye",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "spite-claw",
    "legacyKey": "Fierce Wolverine",
    "legacyName": "Fierce Wolverine",
    "alienName": "Spite-Claw",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "spark_burst",
      "dizzy_stars"
    ]
  },
  {
    "slug": "talon-dome",
    "legacyKey": "Hunting Eagle",
    "legacyName": "Hunting Eagle",
    "alienName": "Talon-Dome",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "dizzy_stars"
    ]
  },
  {
    "slug": "fin-saucer",
    "legacyKey": "Lurking Shark",
    "legacyName": "Lurking Shark",
    "alienName": "Fin-Saucer",
    "brainTier": 2,
    "accentColor": "#007ED9",
    "secondaryColor": "#F472B6",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  },
  {
    "slug": "howl-scrambler",
    "legacyKey": "Prowling Direwolf",
    "legacyName": "Prowling Direwolf",
    "alienName": "Howl-Scrambler",
    "brainTier": 3,
    "accentColor": "#DF5A00",
    "secondaryColor": "#940E65",
    "hover": false,
    "codeMotionLayers": [
      "standee_pedestal",
      "brain_pulse",
      "orbiting_cards",
      "musical_notes",
      "dizzy_stars"
    ]
  },
  {
    "slug": "gulp-cortex",
    "legacyKey": "Ravenous Tapir",
    "legacyName": "Ravenous Tapir",
    "alienName": "Gulp-Cortex",
    "brainTier": 4,
    "accentColor": "#38BDF8",
    "secondaryColor": "#C084FC",
    "hover": true,
    "codeMotionLayers": [
      "ufo_hover_beam",
      "brain_pulse",
      "orbiting_cards",
      "dizzy_stars"
    ]
  }
] as const;

export const ALIEN_MANIFEST_LEGACY_ALIASES: Readonly<Record<string, string>> = {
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
} as const;
