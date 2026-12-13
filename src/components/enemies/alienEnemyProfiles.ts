/**
 * Lean runtime alien visual & code-motion profile table derived 1:1 from
 * `ALIEN_ROSTER` + compact per-slug color/motion rows (excludes heavy NB3 art prompts).
 * Parity with `docs/alien-roster-manifest.json` is enforced by `__tests__/alienStandeeRig.test.tsx`.
 */
import { ALIEN_ROSTER, MANIFEST_LEGACY_ALIASES } from '@/utils/alienRoster';
import type { AlienCodeMotionEffect, AlienManifestEntryLike } from './alienEnemyTypes';

const PED: AlienCodeMotionEffect = 'standee_pedestal';
const UFO: AlienCodeMotionEffect = 'ufo_hover_beam';
const EYE: AlienCodeMotionEffect = 'rotating_eye';
const BRN: AlienCodeMotionEffect = 'brain_pulse';
const HAL: AlienCodeMotionEffect = 'lightning_halo';
const CRD: AlienCodeMotionEffect = 'orbiting_cards';
const SHP: AlienCodeMotionEffect = 'orbiting_shapes';
const MUS: AlienCodeMotionEffect = 'musical_notes';
const SPK: AlienCodeMotionEffect = 'spark_burst';
const DIZ: AlienCodeMotionEffect = 'dizzy_stars';

type VisualRow = readonly [accent: string, secondary: string, layers: readonly AlienCodeMotionEffect[]];

const ALIEN_VISUAL_ROWS: Readonly<Record<string, VisualRow>> = {
  "scout-bloop": ["#9EE0C5", "#3B261D", [PED, EYE, DIZ]],
  "poko-spike": ["#DF5A00", "#FFD166", [PED, SPK, DIZ]],
  "gloop-hop": ["#D8F1FF", "#FFFFFF", [PED, SHP, DIZ]],
  "flip-blink": ["#F97316", "#C2410C", [PED, CRD, EYE, DIZ]],
  "cardboard-ufo-dummy": ["#16AA98", "#DF5A00", [PED, DIZ]],
  "tally-pip": ["#DF5A00", "#940E65", [PED, CRD, DIZ]],
  "pounce-bloop": ["#DC2626", "#FEF3C7", [PED, EYE, SPK, DIZ]],
  "prism-wing-zyl": ["#38BDF8", "#F59E0B", [UFO, SHP, DIZ]],
  "toot-quill": ["#D1D5DB", "#9CA3AF", [PED, MUS, DIZ]],
  "bling-digger": ["#F59E0B", "#92400E", [PED, SPK, DIZ]],
  "buzz-fuzz": ["#334155", "#FDE047", [UFO, SPK, DIZ]],
  "commander-clank-dome": ["#CBD5E1", "#64748B", [PED, SPK, MUS, DIZ]],
  "snooze-jar": ["#D97706", "#FEF3C7", [PED, BRN, DIZ]],
  "ember-gloop": ["#EF4444", "#F59E0B", [UFO, BRN, SPK, DIZ]],
  "snare-spinner": ["#DC2626", "#334155", [PED, BRN, SPK, DIZ]],
  "inspector-shush-lens": ["#BAE6FD", "#64748B", [PED, BRN, EYE, DIZ]],
  "hoard-bot": ["#8EC5C8", "#DF5A00", [PED, BRN, CRD, DIZ]],
  "napper-tug": ["#64748B", "#E2E8F0", [UFO, BRN, DIZ]],
  "junk-worm": ["#DC2626", "#991B1B", [UFO, SPK, DIZ]],
  "hoot-beam": ["#7DA8C4", "#CBD5E1", [UFO, EYE, CRD, DIZ]],
  "feint-pip": ["#10B981", "#047857", [PED, BRN, CRD, DIZ]],
  "ram-grudge": ["#FACC15", "#B45309", [PED, BRN, SPK, DIZ]],
  "glint-bot": ["#007ED9", "#F472B6", [PED, BRN, SHP, DIZ]],
  "chrono-swoop": ["#E11D48", "#FDA4AF", [UFO, BRN, SPK, DIZ]],
  "dr-web-plunger": ["#E11D48", "#FDE047", [UFO, BRN, SPK, SHP, DIZ]],
  "cinder-dish": ["#94A3B8", "#38BDF8", [PED, BRN, SPK, CRD, DIZ]],
  "jammer-zix": ["#2A9D8F", "#334155", [PED, MUS, SPK, BRN, DIZ]],
  "drone-ant-bip": ["#B45309", "#475569", [PED, EYE, BRN, DIZ]],
  "trooper-ant-bop": ["#4ADE80", "#FFFFFF", [PED, BRN, MUS, DIZ]],
  "matriarch-vox-ant": ["#DF5A00", "#940E65", [UFO, BRN, SHP, DIZ]],
  "detonator-swarm-pods": ["#334155", "#FDE047", [UFO, SPK, BRN, DIZ]],
  "fang-circuit": ["#A855F7", "#3B0764", [PED, BRN, SPK, CRD, DIZ]],
  "hustle-giggle": ["#DF5A00", "#FFFBEB", [PED, CRD, DIZ]],
  "haggler-zing": ["#06B6D4", "#EC4899", [PED, SPK, DIZ]],
  "tycoon-giggle-dome": ["#DF5A00", "#940E65", [PED, BRN, SPK, DIZ]],
  "dam-bot-chomp": ["#FACC15", "#78350F", [PED, BRN, SPK, DIZ]],
  "hydro-pinch": ["#06B6D4", "#E0F2FE", [PED, BRN, SPK, DIZ]],
  "gamble-imp-krax": ["#DF5A00", "#940E65", [UFO, CRD, BRN, DIZ]],
  "tunnel-bore": ["#B45309", "#78350F", [PED, BRN, SPK, DIZ]],
  "chroma-disco": ["#E2E8F0", "#F472B6", [PED, CRD, SHP, MUS, DIZ]],
  "ink-nebula": ["#C084FC", "#F97316", [UFO, BRN, CRD, DIZ]],
  "chrono-crow": ["#7DD3FC", "#0284C7", [UFO, BRN, SPK, DIZ]],
  "dj-ram-toaster": ["#CBD5E1", "#EF4444", [PED, BRN, SPK, MUS, DIZ]],
  "wave-surfer-vex": ["#F97316", "#334155", [UFO, BRN, CRD, DIZ]],
  "hyper-buzz": ["#E0F2FE", "#94A3B8", [UFO, BRN, SHP, SPK, DIZ]],
  "slam-cortex": ["#F97316", "#475569", [PED, BRN, SPK, DIZ]],
  "razor-pulse": ["#DF5A00", "#FEF3C7", [UFO, BRN, SPK, CRD, DIZ]],
  "orbit-vulture": ["#007ED9", "#1E293B", [UFO, BRN, SHP, DIZ]],
  "sting-lotus": ["#F87171", "#FDE047", [UFO, BRN, SHP, CRD, DIZ]],
  "magistrate-frost-mind": ["#B45309", "#FEF3C7", [UFO, BRN, SPK, DIZ]],
  "monolith-brain": ["#EF4444", "#FACC15", [UFO, BRN, SHP, SPK, DIZ]],
  "viper-clock": ["#5EEAD4", "#F472B6", [UFO, BRN, SHP, SPK, DIZ]],
  "honk-vortex": ["#F59E0B", "#FEF08A", [UFO, CRD, MUS, BRN, DIZ]],
  "vault-beav": ["#EAB308", "#475569", [UFO, BRN, CRD, DIZ]],
  "octo-oracle": ["#940E65", "#FDE68A", [UFO, BRN, CRD, SPK, DIZ]],
  "cryo-cortex": ["#38BDF8", "#0284C7", [PED, BRN, SHP, SPK, DIZ]],
  "oracle-cyclo-vox": ["#FACC15", "#FFFFFF", [UFO, EYE, BRN, CRD, DIZ]],
  "fang-dominion": ["#7DD3FC", "#F472B6", [PED, BRN, SPK, CRD, DIZ]],
  "arch-psychic-draconis": ["#9333EA", "#38BDF8", [UFO, BRN, HAL, CRD, SHP, DIZ]],
  "admiral-tentacortex": ["#7C3AED", "#DDD6FE", [UFO, BRN, CRD, SPK, DIZ]],
  "void-maw-omega": ["#F59E0B", "#940E65", [UFO, BRN, CRD, HAL, DIZ]],
  "chrono-reaper-nyx": ["#312E81", "#C084FC", [UFO, BRN, SHP, SPK, DIZ]],
  "viceroy-quill-star": ["#3730A3", "#F472B6", [UFO, BRN, HAL, CRD, DIZ]],
  "all-the-brains": ["#F472B6", "#FACC15", [BRN, CRD, SHP, EYE, SPK, DIZ]],
  "nebula-tri-hydra": ["#DF5A00", "#940E65", [HAL, SHP, BRN, SPK, DIZ]],
  "chrono-architect-zero": ["#F59E0B", "#7DD3FC", [CRD, BRN, UFO, EYE, SPK, DIZ]],
  "mist-bloop": ["#16AA98", "#DF5A00", [PED, DIZ]],
  "radar-flutter": ["#16AA98", "#DF5A00", [UFO, SPK, DIZ]],
  "squeak-nibbler": ["#16AA98", "#DF5A00", [PED, DIZ]],
  "puff-burr": ["#16AA98", "#DF5A00", [PED, SPK, DIZ]],
  "plated-bumper": ["#007ED9", "#F472B6", [PED, BRN, SPK, DIZ]],
  "static-cackler": ["#DF5A00", "#940E65", [PED, BRN, MUS, SPK, DIZ]],
  "umbra-lens": ["#007ED9", "#F472B6", [UFO, EYE, BRN, DIZ]],
  "spite-claw": ["#DF5A00", "#940E65", [PED, BRN, SPK, DIZ]],
  "talon-dome": ["#DF5A00", "#940E65", [UFO, BRN, DIZ]],
  "fin-saucer": ["#007ED9", "#F472B6", [UFO, BRN, CRD, DIZ]],
  "howl-scrambler": ["#DF5A00", "#940E65", [PED, BRN, CRD, MUS, DIZ]],
  "gulp-cortex": ["#38BDF8", "#C084FC", [UFO, BRN, CRD, DIZ]],
};

export const ALIEN_MANIFEST_PROFILES: readonly AlienManifestEntryLike[] = ALIEN_ROSTER.map(
  ({ slug, legacyKey, legacyName, alienName, brainTier }) => {
    const [accentColor, secondaryColor, codeMotionLayers] = ALIEN_VISUAL_ROWS[slug];
    return {
      slug,
      legacyKey,
      legacyName,
      alienName,
      brainTier,
      accentColor,
      secondaryColor,
      hover: codeMotionLayers.includes('ufo_hover_beam'),
      codeMotionLayers,
    };
  }
);

export const ALIEN_MANIFEST_LEGACY_ALIASES: Readonly<Record<string, string>> = MANIFEST_LEGACY_ALIASES;
