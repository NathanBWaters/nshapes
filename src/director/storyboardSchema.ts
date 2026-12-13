/** Declarative Storyboard & Match Intelligence Contracts (`src/director/storyboardSchema.ts`). */
import type { IconName } from '../components/Icon';
import type { BoardConnection, Card, CharacterName } from '../types';
import type { BiomeId } from '../adventure/types';
import type { WardrobeLoadout } from '../rig/types';
import type { DirectorDurationSec, DirectorRecordedMeta } from './protocol';

export type MoveRating = 'brilliant' | 'great' | 'clutch' | 'clincher' | 'solid';
export type DirectorSceneKind =
  | 'cold_open_hook' | 'rules_micro_onboard' | 'build_blueprint'
  | 'tactical_play' | 'climax_ko' | 'damage_autopsy' | 'outro_cta';
export type VocalDeliveryTone = 'intrigued' | 'crisp_explainer' | 'building' | 'awe' | 'explosive';

export interface TraitCheckSummary {
  trait: 'shape' | 'color' | 'number' | 'shading' | 'background';
  label: string;
  relation: 'all_same' | 'all_different';
  values: [string, string, string];
}

export interface EquationStep {
  label: string; valueText: string;
  kind: 'base' | 'multiplier' | 'bonus' | 'total';
  accent: 'gold' | 'teal' | 'crimson' | 'violet' | 'ink';
}

export interface EvaluatedCascadeBeat {
  atMs: number; flightMs: number;
  kind: 'hit' | 'blast' | 'laser' | 'ricochet' | 'link_burst' | 'echo' | 'evo' | 'parry' | 'burn';
  sourceLabel: string; sourceWeaponId?: string; sourceIcon: IconName;
  amount: number; slots?: number[]; isFinishingBlow?: boolean;
}

export interface AnalyzedMove {
  moveIndex: number; setNumber: number; atMs: number;
  boardBefore: Card[]; boardAfter: Card[];
  chosenSlots: number[]; chosenCards: Card[];
  connections: BoardConnection[]; slotBonus: number[];
  pickOffsetsMs: number[]; spotTimeMs: number;
  legalSetCount: number; chosenDamage: number;
  bestLegalDamage: number; medianLegalDamage: number;
  damageRatioVsMedian: number; rankAmongLegalSets: number;
  bestAlternativeSlots?: number[]; bestAlternativeDamage?: number;
  rating: MoveRating; ratingTag: string;
  traitChecks: TraitCheckSummary[]; differentTraitCount: number;
  isRainbow: boolean; isParry: boolean; isPerfectParry: boolean;
  surgeMultiplier: number; comboCount: number;
  triggeredEvolutions: { id: string; name: string; weaponId: string; icon: IconName }[];
  triggeredWeapons: string[];
  cascadeDepth: number; cascadeBeats: EvaluatedCascadeBeat[];
  equationSteps: EquationStep[];
  foeHpBefore: number; foeHpAfter: number; foeMaxHp: number;
  heartsBefore: number; maxHearts: number;
  directorScore: number;
}

export interface BuildWeaponSummary {
  id: string; name: string; icon: IconName; level: number;
  plainSummary: string;
  evolutionId?: string; evolutionName?: string; evolutionSummary?: string;
  totalDamage: number; damageSharePct: number; hits: number;
  synergyTags: string[];
}

export interface SynergyBridgeSummary {
  fromWeaponId: string; fromName: string;
  toWeaponId: string; toName: string;
  sharedTag: string; plainReason: string;
}

export interface DamageCurvePoint {
  tMs: number; label: string;
  totalCumulative: number; stepDamage: number;
  bySource: Record<string, number>;
}

export interface DamageSourceChartSeries {
  id: string; name: string;
  kind: 'weapon' | 'passive' | 'skill' | 'evolution' | 'set' | 'bonus';
  weaponId?: string; icon: IconName; color: string;
  totalDamage: number; sharePct: number; hits: number; biggestHit: number;
}

export interface MatchAnalysisDossier {
  replayId: string; displayName: string; mode: 'adventure' | 'summit';
  levelId: string; levelName: string; biomeId: BiomeId;
  fighter: CharacterName; fighterPassiveName: string; fighterPassivePlain: string;
  scalingPassiveName?: string; scalingPassivePlain?: string;
  wardrobe: WardrobeLoadout;
  foeName: string; foeIcon: IconName; foeTier: 1 | 2 | 3 | 4; foeMaxHp: number;
  won: boolean; stars: number; clearMs: number;
  totalDamage: number; biggestHit: number; dpm: number;
  totalSets: number; manualMatchActions: number; hintActions: number; mistakes: number;
  parries: number; perfectParries: number; evolutionsTriggered: number;
  maxHearts: number; endingHearts: number;
  headlineScaleFactor: number;
  recordedMeta?: DirectorRecordedMeta | null;
  weapons: BuildWeaponSummary[]; synergyBridges: SynergyBridgeSummary[];
  buildArchetypeTitle: string; buildThesis: string;
  signatureMoves: AnalyzedMove[];
  peakMoveIndex: number; clincherMoveIndex: number;
  inflectionPoint: { tMs: number; moveIndex: number; label: string; reason: string; cumulativeAtPoint: number } | null;
  damageSeries: DamageSourceChartSeries[]; damageCurve: DamageCurvePoint[];
}

export interface WordCaption {
  word: string; startSec: number; endSec: number; emphasis?: boolean;
}

export interface DirectorCalloutAnnotation {
  badgeText: string; subText: string;
  badgeStyle: 'brilliant' | 'great' | 'clutch' | 'evo' | 'parry' | 'ko';
  highlightSlots: number[];
  showTraitTicks?: boolean; showStockfishPill?: boolean;
}

export interface DirectorScenePlan {
  id: string; kind: DirectorSceneKind;
  kicker: string; headline: string; subline?: string;
  narration: string; vocalTone: VocalDeliveryTone; emphasisWords: string[];
  moveIndex?: number; callout?: DirectorCalloutAnnotation;
  useImpactFrame?: boolean; useBulletTime?: boolean; showEquationWaterfall?: boolean;
  spotlightWeaponIds?: string[];
  durationSec: number;
  voiceAudioSrc?: string; voiceDurationSec?: number; voiceStartOffsetSec?: number;
  captions?: WordCaption[];
}

export interface DirectorStoryboard {
  schemaVersion: number; durationPreset: DirectorDurationSec;
  fps: 30 | 60; width: number; height: number;
  videoTitle: string;
  narratorVoice: { speaker: string; prebuiltVoice: string; personaStyle: string };
  musicArrangement: string; musicBpm: number;
  scenes: DirectorScenePlan[];
  totalDurationSec: number; totalFrames: number;
  generatedByAi: boolean; voicedByAi: boolean;
}

export interface DirectorRenderProps {
  dossier: MatchAnalysisDossier;
  storyboard: DirectorStoryboard;
  musicAudioSrc?: string; sfxAudioSrc?: string;
}
