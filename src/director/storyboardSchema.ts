/**
 * Declarative Storyboard & Match Intelligence Contracts (`src/director/storyboardSchema.ts`).
 *
 * Bridges:
 *  1. `matchAnalyzer.ts` (deterministic counterfactual Stockfish eval + synergy blueprint)
 *  2. `geminiDirector.ts` (verified facts → DirectorStoryboard JSON)
 *  3. `geminiVoice.ts` (signature Hype Analyst TTS + word-level timing alignment)
 *  4. `remotion/src/DirectorCut.tsx` (pure frame-driven 1080×1920 Remotion composition)
 */
import type { IconName } from '../components/Icon';
import type { BoardConnection, Card, CharacterName } from '../types';
import type { BiomeId } from '../adventure/types';
import type { WardrobeLoadout } from '../rig/types';
import type { DirectorDurationSec, DirectorRecordedMeta } from './protocol';

// ─── 1. Deterministic Match Analysis Dossier ("Stockfish Output") ───────────

export type MoveRating = 'brilliant' | 'great' | 'clutch' | 'clincher' | 'solid';

export interface TraitCheckSummary {
  trait: 'shape' | 'color' | 'number' | 'shading' | 'background';
  label: string;
  relation: 'all_same' | 'all_different';
  values: [string, string, string];
}

export interface EquationStep {
  label: string;
  valueText: string;
  kind: 'base' | 'multiplier' | 'bonus' | 'total';
  accent: 'gold' | 'teal' | 'crimson' | 'violet' | 'ink';
}

export interface EvaluatedCascadeBeat {
  atMs: number;
  flightMs: number;
  kind: 'hit' | 'blast' | 'laser' | 'ricochet' | 'link_burst' | 'echo' | 'evo' | 'parry' | 'burn';
  sourceLabel: string;
  sourceWeaponId?: string;
  sourceIcon: IconName;
  amount: number;
  slots?: number[];
  isFinishingBlow?: boolean;
}

export interface AnalyzedMove {
  moveIndex: number;
  setNumber: number;
  atMs: number;
  /** Exact board state right before this move fired. */
  boardBefore: Card[];
  /** Board state right after replacement cards arrived. */
  boardAfter: Card[];
  /** 0-based indices on `boardBefore` belonging to the 3 matched cards. */
  chosenSlots: number[];
  chosenCards: Card[];
  /** Active card-link connections before the move. */
  connections: BoardConnection[];
  /** Permanent board-slot power values before the move. */
  slotBonus: number[];
  /** Per-card tap offsets (ms from tap 1) for authentic player cadence. */
  pickOffsetsMs: number[];
  /** Total time from card 1 tap to card 3 tap (ms), or estimated from moveGapMs. */
  spotTimeMs: number;
  /** Counterfactual "Stockfish" evaluation across ALL legal Sets on `boardBefore`. */
  legalSetCount: number;
  chosenDamage: number;
  bestLegalDamage: number;
  medianLegalDamage: number;
  /** `chosenDamage / max(1, medianLegalDamage)` — proves brilliance mathematically. */
  damageRatioVsMedian: number;
  /** 1 = strongest legal move on the board. */
  rankAmongLegalSets: number;
  /** Alternative legal Set indices (for subtle ghost comparisons if desired). */
  bestAlternativeSlots?: number[];
  bestAlternativeDamage?: number;
  /** Rating badge stamped in freeze-frame overlays. */
  rating: MoveRating;
  ratingTag: string;
  /** Why these 3 cards legally form a TrioEvo SET (used for newcomer micro-onboarding & freeze spotlights). */
  traitChecks: TraitCheckSummary[];
  /** Number of differing traits (`3` or `4` = Rainbow Set!). */
  differentTraitCount: number;
  isRainbow: boolean;
  isParry: boolean;
  isPerfectParry: boolean;
  surgeMultiplier: number;
  comboCount: number;
  triggeredEvolutions: { id: string; name: string; weaponId: string; icon: IconName }[];
  triggeredWeapons: string[];
  cascadeDepth: number;
  /** Pure deterministic cascade beats from `script.ts` for frame-exact Remotion FX. */
  cascadeBeats: EvaluatedCascadeBeat[];
  /** Cascading damage equation steps for `EquationWaterfall.tsx`. */
  equationSteps: EquationStep[];
  foeHpBefore: number;
  foeHpAfter: number;
  foeMaxHp: number;
  heartsBefore: number;
  maxHearts: number;
  /** Overall director highlight score (combines Stockfish ratio, damage, evo, parry, clutch, clincher). */
  directorScore: number;
}

export interface BuildWeaponSummary {
  id: string;
  name: string;
  icon: IconName;
  level: number;
  plainSummary: string;
  evolutionId?: string;
  evolutionName?: string;
  evolutionSummary?: string;
  totalDamage: number;
  damageSharePct: number;
  hits: number;
  synergyTags: string[];
}

export interface SynergyBridgeSummary {
  fromWeaponId: string;
  fromName: string;
  toWeaponId: string;
  toName: string;
  sharedTag: string;
  plainReason: string;
}

export interface DamageCurvePoint {
  tMs: number;
  label: string;
  totalCumulative: number;
  stepDamage: number;
  bySource: Record<string, number>;
}

export interface DamageSourceChartSeries {
  id: string;
  name: string;
  kind: 'weapon' | 'passive' | 'skill' | 'evolution' | 'set' | 'bonus';
  weaponId?: string;
  icon: IconName;
  color: string;
  totalDamage: number;
  sharePct: number;
  hits: number;
  biggestHit: number;
}

export interface MatchAnalysisDossier {
  replayId: string;
  displayName: string;
  mode: 'adventure' | 'summit';
  levelId: string;
  levelName: string;
  biomeId: BiomeId;
  fighter: CharacterName;
  fighterPassiveName: string;
  fighterPassivePlain: string;
  scalingPassiveName?: string;
  scalingPassivePlain?: string;
  wardrobe: WardrobeLoadout;
  foeName: string;
  foeIcon: IconName;
  foeTier: 1 | 2 | 3 | 4;
  foeMaxHp: number;
  won: boolean;
  stars: number;
  clearMs: number;
  totalDamage: number;
  biggestHit: number;
  dpm: number;
  totalSets: number;
  manualMatchActions: number;
  hintActions: number;
  mistakes: number;
  parries: number;
  perfectParries: number;
  evolutionsTriggered: number;
  maxHearts: number;
  endingHearts: number;
  /** True when official recorded numbers (e.g. historical balance era PostHog) exceed replayed engine scale; we display authentic headline numbers while animating exact board moves. */
  headlineScaleFactor: number;
  recordedMeta?: DirectorRecordedMeta | null;
  weapons: BuildWeaponSummary[];
  synergyBridges: SynergyBridgeSummary[];
  /** Headline plain-English thesis explaining how this build breaks the math. */
  buildArchetypeTitle: string;
  buildThesis: string;
  /** Top curated signature moves (ordered chronologically) for Director scenes. */
  signatureMoves: AnalyzedMove[];
  /** Exact move index of the biggest hit & final clincher. */
  peakMoveIndex: number;
  clincherMoveIndex: number;
  /** Inflection point on the cumulative DamageStory curve where scaling turns vertical. */
  inflectionPoint: {
    tMs: number;
    moveIndex: number;
    label: string;
    reason: string;
    cumulativeAtPoint: number;
  } | null;
  damageSeries: DamageSourceChartSeries[];
  damageCurve: DamageCurvePoint[];
}

// ─── 2. Declarative Director Storyboard & Timed Captions ────────────────────

export type DirectorSceneKind =
  | 'cold_open_hook'
  | 'rules_micro_onboard'
  | 'build_blueprint'
  | 'tactical_play'
  | 'climax_ko'
  | 'damage_autopsy'
  | 'outro_cta';

export type VocalDeliveryTone = 'intrigued' | 'crisp_explainer' | 'building' | 'awe' | 'explosive';

export interface WordCaption {
  word: string;
  startSec: number;
  endSec: number;
  emphasis?: boolean;
}

export interface DirectorCalloutAnnotation {
  badgeText: string;
  subText: string;
  badgeStyle: 'brilliant' | 'great' | 'clutch' | 'evo' | 'parry' | 'ko';
  highlightSlots: number[];
  showTraitTicks?: boolean;
  showStockfishPill?: boolean;
}

export interface DirectorScenePlan {
  id: string;
  kind: DirectorSceneKind;
  /** Short comic chapter kicker shown top-left (safe zone). */
  kicker: string;
  /** Bold on-screen display headline (3–7 words). */
  headline: string;
  /** Optional subtitle / stat pill under headline. */
  subline?: string;
  /** Exact spoken line for the signature Hype Analyst narrator. */
  narration: string;
  /** Delivery direction sent via Gemini 3.8 `speech_metadata.style`. */
  vocalTone: VocalDeliveryTone;
  /** Words in `narration` to pop in Action Yellow inside kinetic captions. */
  emphasisWords: string[];
  /** Referenced `moveIndex` from `MatchAnalysisDossier.signatureMoves` (for gameplay scenes). */
  moveIndex?: number;
  /** Freeze-frame tactical callout config (for `tactical_play` & `climax_ko`). */
  callout?: DirectorCalloutAnnotation;
  /** Enable Persona/Manga halftone impact frames at hit impact. */
  useImpactFrame?: boolean;
  /** Enable slow-motion bullet-time (`0.3×`) cascade reveal. */
  useBulletTime?: boolean;
  /** Show `EquationWaterfall` math slam during cascade. */
  showEquationWaterfall?: boolean;
  /** Weapon IDs to spotlight (for `build_blueprint`). */
  spotlightWeaponIds?: string[];
  /** Planned target duration in seconds (updated to exact measured TTS + breathing room). */
  durationSec: number;
  /** Populated after TTS synthesis: data URI or file path to this scene's WAV voiceover. */
  voiceAudioSrc?: string;
  /** Measured WAV audio duration in seconds. */
  voiceDurationSec?: number;
  /** Offset (seconds from scene start) when narration starts speaking. */
  voiceStartOffsetSec?: number;
  /** Word-level timestamps (seconds relative to scene start) for kinetic captions. */
  captions?: WordCaption[];
}

export interface DirectorStoryboard {
  schemaVersion: number;
  durationPreset: DirectorDurationSec;
  fps: 30 | 60;
  width: number;
  height: number;
  /** Video title / TikTok hook caption. */
  videoTitle: string;
  /** Signature Hype Analyst voice config used for TTS. */
  narratorVoice: {
    speaker: string;
    prebuiltVoice: string;
    personaStyle: string;
  };
  /** Music arrangement name from TrioEvo `songs.ts` (`battle`, `boss`, `canyon`, etc.). */
  musicArrangement: string;
  musicBpm: number;
  scenes: DirectorScenePlan[];
  /** Total computed duration across all scenes (frames & seconds). */
  totalDurationSec: number;
  totalFrames: number;
  /** True if generated via live Gemini LLM; false if offline deterministic fallback. */
  generatedByAi: boolean;
  /** True if synthesized via live Gemini 3.8 TTS; false if offline silent/tone fallback. */
  voicedByAi: boolean;
}

/** Root input props passed into Remotion `<DirectorCut />` composition. */
export interface DirectorRenderProps {
  dossier: MatchAnalysisDossier;
  storyboard: DirectorStoryboard;
  /** Pre-mixed or standalone TrioEvo music bed audio URL / data URI. */
  musicAudioSrc?: string;
  /** Pre-rendered frame-locked TrioEvo SFX stem URL / data URI. */
  sfxAudioSrc?: string;
}
