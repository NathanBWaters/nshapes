/**
 * TrioEvo Director's Cut — Gemini Hype Analyst Scriptwriter (`src/director/geminiDirector.ts`).
 *
 * Turns a verified `MatchAnalysisDossier` (counterfactual Stockfish move proof +
 * build synergy blueprint + DamageStory inflection data) into a declarative
 * `DirectorStoryboard` tuned for 9:16 TikTok / Reels / YouTube Shorts (`30s` / `60s` / `120s`).
 *
 * Uses the current Gemini Interactions REST API (`gemini-4-neon` with transient
 * fallback to `gemini-4-hydrogen`) over standard `fetch` — zero extra npm dependencies,
 * isomorphic across Node 26 CLI, Cloudflare Workers/Containers, and Jest.
 */
import { FACTORY_AUDIO_CONFIG } from '../audio/defaults';
import { formatBigNumber, formatMultiplier } from '../utils/bigNumber';
import {
  DIRECTOR_SCHEMA_VERSION,
  DIRECTOR_VIDEO_HEIGHT,
  DIRECTOR_VIDEO_WIDTH,
  normalizeDirectorDuration,
  normalizeDirectorFps,
  type DirectorDurationSec,
} from './protocol';
import type {
  AnalyzedMove,
  DirectorCalloutAnnotation,
  DirectorSceneKind,
  DirectorScenePlan,
  DirectorStoryboard,
  MatchAnalysisDossier,
  VocalDeliveryTone,
} from './storyboardSchema';

export const GEMINI_SCRIPT_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';
export const GEMINI_SCRIPT_PRIMARY_MODEL = 'gemini-4-neon';
export const GEMINI_SCRIPT_FALLBACK_MODEL = 'gemini-4-hydrogen';

export const SIGNATURE_NARRATOR_VOICE = {
  speaker: 'TrioEvo Analyst',
  prebuiltVoice: 'Puck',
  personaStyle:
    'GothamChess meets Super Smash Bros. Ultimate hype analyst — crisp, charismatic, kinetic, genuinely awestruck by brilliant plays and exponential combos, plain English zero jargon',
} as const;

const VALID_SCENE_KINDS: readonly DirectorSceneKind[] = [
  'cold_open_hook',
  'rules_micro_onboard',
  'build_blueprint',
  'tactical_play',
  'climax_ko',
  'damage_autopsy',
  'outro_cta',
];

const VALID_VOCAL_TONES: readonly VocalDeliveryTone[] = [
  'intrigued',
  'crisp_explainer',
  'building',
  'awe',
  'explosive',
];

const VALID_BADGE_STYLES: readonly DirectorCalloutAnnotation['badgeStyle'][] = [
  'brilliant',
  'great',
  'clutch',
  'evo',
  'parry',
  'ko',
];

export interface GenerateDirectorStoryboardOptions {
  /** Target video preset (`30`, `60`, or `120` seconds). Default `60`. */
  durationSec?: DirectorDurationSec;
  /** Output frame rate (`30` or `60`). Default `60`. */
  fps?: 30 | 60;
  /** Gemini API key (falls back to `process.env.GEMINI_API_KEY`). */
  apiKey?: string;
  /** Skip live API calls and produce the deterministic offline Director script. */
  offlineFallback?: boolean;
  /** Fall back cleanly to offline script if live API calls fail after retries. Default `true`. */
  fallbackOnApiError?: boolean;
  /** Injectable `fetch` implementation for Jest tests or custom runtimes. */
  fetchImpl?: typeof fetch;
  /** Per-request timeout in ms. Default `45000`. */
  timeoutMs?: number;
  /** Override primary model (default `gemini-4-neon`). */
  primaryModel?: string;
  /** Override fallback model (default `gemini-4-hydrogen`). */
  fallbackModel?: string;
}

/** Structured output JSON Schema sent to Gemini Interactions API (`response_format.schema`). */
export const DIRECTOR_STORYBOARD_JSON_SCHEMA = {
  type: 'object',
  required: ['videoTitle', 'scenes'],
  properties: {
    videoTitle: {
      type: 'string',
      description: 'Punchy viral short-form video title (6-12 words, plain English, zero emojis).',
    },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'id',
          'kind',
          'kicker',
          'headline',
          'narration',
          'vocalTone',
          'emphasisWords',
          'durationSec',
        ],
        properties: {
          id: { type: 'string' },
          kind: {
            type: 'string',
            enum: [...VALID_SCENE_KINDS],
          },
          kicker: {
            type: 'string',
            description: 'Short uppercase comic chapter tag (2-4 words, e.g. COLD OPEN, BRILLIANT MOVE).',
          },
          headline: {
            type: 'string',
            description: 'Bold on-screen display headline (3-7 words, crisp and punchy).',
          },
          subline: {
            type: 'string',
            description: 'Optional crisp stat pill under headline.',
          },
          narration: {
            type: 'string',
            description:
              'Exact spoken voiceover line in natural plain English. Spell large numbers cleanly for speech (e.g. "71.4 trillion"). Zero internal IDs or jargon.',
          },
          vocalTone: {
            type: 'string',
            enum: [...VALID_VOCAL_TONES],
          },
          emphasisWords: {
            type: 'array',
            items: { type: 'string' },
            description: '2-5 key words or short phrases from narration to pop in Action Yellow.',
          },
          moveIndex: {
            type: 'integer',
            description: 'Exact moveIndex from the verified signatureMoves table for gameplay scenes.',
          },
          callout: {
            type: 'object',
            required: ['badgeText', 'subText', 'badgeStyle', 'highlightSlots'],
            properties: {
              badgeText: { type: 'string' },
              subText: { type: 'string' },
              badgeStyle: {
                type: 'string',
                enum: [...VALID_BADGE_STYLES],
              },
              highlightSlots: {
                type: 'array',
                items: { type: 'integer' },
              },
              showTraitTicks: { type: 'boolean' },
              showStockfishPill: { type: 'boolean' },
            },
          },
          useImpactFrame: { type: 'boolean' },
          useBulletTime: { type: 'boolean' },
          showEquationWaterfall: { type: 'boolean' },
          spotlightWeaponIds: {
            type: 'array',
            items: { type: 'string' },
          },
          durationSec: { type: 'number' },
        },
      },
    },
  },
} as const;

// ─── Formatting & Music Helpers ─────────────────────────────────────────────

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Format a large number in crisp spoken English for TTS & hype scripts (e.g. `71.4 trillion`). */
export function formatSpokenNumber(value: number): string {
  if (!Number.isFinite(value)) return 'zero';
  const abs = Math.abs(value);
  const sign = value < 0 ? 'minus ' : '';
  const clean = (n: number): string => {
    const rounded = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  };
  if (abs >= 1e15) return `${sign}${clean(abs / 1e15)} quadrillion`;
  if (abs >= 1e12) return `${sign}${clean(abs / 1e12)} trillion`;
  if (abs >= 1e9) return `${sign}${clean(abs / 1e9)} billion`;
  if (abs >= 1e6) return `${sign}${clean(abs / 1e6)} million`;
  if (abs >= 1e4) return `${sign}${clean(abs / 1e3)} thousand`;
  if (abs >= 1e3) return `${sign}${Math.round(abs).toLocaleString('en-US')}`;
  return `${sign}${Math.round(abs)}`;
}

/** Format milliseconds into crisp human speech (e.g. `0.68 seconds`, `42 seconds`, `1 minute 18`). */
export function formatSpokenSeconds(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'under a second';
  const sec = ms / 1000;
  if (sec < 1) return `${sec.toFixed(2)} seconds`;
  if (sec < 10) return `${sec.toFixed(1)} seconds`;
  if (sec < 60) return `${Math.round(sec)} seconds`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return rem === 0 ? `${mins} minute${mins === 1 ? '' : 's'}` : `${mins} minute${mins === 1 ? '' : 's'} ${rem}`;
}

/** Resolve TrioEvo's canonical music arrangement and BPM for a dossier. */
export function pickMusicArrangement(dossier: MatchAnalysisDossier): {
  arrangement: string;
  bpm: number;
} {
  const arrangements = FACTORY_AUDIO_CONFIG.arrangements;
  let key: string = dossier.biomeId || 'meadow';
  if (dossier.mode === 'summit') {
    key = dossier.foeTier >= 4 ? 'boss' : 'summit';
  } else if (dossier.foeTier >= 3) {
    key = 'boss';
  }
  if (!arrangements[key]) {
    key = 'summit';
  }
  return {
    arrangement: key,
    bpm: arrangements[key]?.bpm ?? 128,
  };
}

/** Build a readable plain-English summary of a move's trait checks. */
function describeTraitChecksPlain(move: AnalyzedMove): string {
  if (!move.traitChecks || move.traitChecks.length === 0) {
    return move.isRainbow
      ? 'every single trait is all different for a Rainbow Set'
      : 'every trait is all the same or all different';
  }
  const allDiff = move.traitChecks.filter((t) => t.relation === 'all_different');
  const allSame = move.traitChecks.filter((t) => t.relation === 'all_same');
  if (allDiff.length === move.traitChecks.length && allDiff.length >= 3) {
    return `all different ${allDiff.map((t) => t.trait).join(', ')} — a full Rainbow Set`;
  }
  const parts: string[] = [];
  if (allSame.length > 0) {
    parts.push(`matching ${allSame.map((t) => t.trait).join(' and ')}`);
  }
  if (allDiff.length > 0) {
    parts.push(`all-different ${allDiff.map((t) => t.trait).join(' and ')}`);
  }
  return parts.join(' with ');
}

function formatRatioPlain(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 1.05) return 'top-ranked';
  const rounded = ratio >= 10 ? Math.round(ratio) : Math.round(ratio * 10) / 10;
  return `${rounded} times stronger`;
}

function getFloorOrStageLabel(dossier: MatchAnalysisDossier): string {
  if (dossier.mode === 'summit') {
    const floor = dossier.recordedMeta?.floor;
    return floor ? `Starfall Summit Floor ${floor}` : `Starfall Summit`;
  }
  return dossier.levelName || 'Adventure';
}

function badgeStyleForMove(move: AnalyzedMove, isClimax: boolean): DirectorCalloutAnnotation['badgeStyle'] {
  if (isClimax || move.rating === 'clincher') return 'ko';
  if (move.isPerfectParry || move.isParry) return 'parry';
  if (move.triggeredEvolutions.length > 0) return 'evo';
  if (move.rating === 'brilliant') return 'brilliant';
  if (move.rating === 'clutch') return 'clutch';
  return 'great';
}

function badgeTextForMove(move: AnalyzedMove, isClimax: boolean): string {
  if (isClimax || move.rating === 'clincher') return 'K.O. CLINCHER';
  if (move.isPerfectParry) return 'PERFECT PARRY';
  if (move.isParry) return 'CLUTCH PARRY';
  if (move.triggeredEvolutions.length > 0) return 'EVO AWAKENED';
  if (move.rating === 'brilliant') return '!! BRILLIANT';
  if (move.rating === 'clutch') return 'CLUTCH SAVE';
  return '! BEST MOVE';
}

function subTextForMove(move: AnalyzedMove, isClimax: boolean): string {
  const parts: string[] = [];
  if (move.legalSetCount > 1 && move.rankAmongLegalSets === 1) {
    parts.push(`#1 OF ${move.legalSetCount} SETS`);
  }
  if (move.damageRatioVsMedian >= 1.35) {
    parts.push(`${move.damageRatioVsMedian.toFixed(1)}× STRONGER`);
  }
  if (move.isRainbow) {
    parts.push('RAINBOW');
  }
  if (move.spotTimeMs > 0 && move.spotTimeMs < 4000) {
    parts.push(`${(move.spotTimeMs / 1000).toFixed(2)}s SPOT`);
  }
  if (isClimax && move.chosenDamage > 0) {
    parts.unshift(`${formatBigNumber(move.chosenDamage)} DMG`);
  }
  return parts.slice(0, 3).join(' · ') || `${formatBigNumber(move.chosenDamage)} DMG`;
}

function buildCalloutForMove(move: AnalyzedMove, isClimax: boolean): DirectorCalloutAnnotation {
  return {
    badgeText: badgeTextForMove(move, isClimax),
    subText: subTextForMove(move, isClimax),
    badgeStyle: badgeStyleForMove(move, isClimax),
    highlightSlots: move.chosenSlots.slice(0, 3),
    showTraitTicks: !isClimax,
    showStockfishPill: move.legalSetCount > 1,
  };
}

/** Pick distinct curated moves across the fight for showcase scenes (always preserving climax & best `!!`). */
function pickShowcaseMoves(dossier: MatchAnalysisDossier, tacticalCount: number): {
  hookMove?: AnalyzedMove;
  onboardMove?: AnalyzedMove;
  tacticalMoves: AnalyzedMove[];
  climaxMove?: AnalyzedMove;
} {
  const moves = dossier.signatureMoves;
  if (moves.length === 0) {
    return { tacticalMoves: [] };
  }

  const byIndex = new Map(moves.map((m) => [m.moveIndex, m]));
  const climaxMove =
    byIndex.get(dossier.clincherMoveIndex) ??
    byIndex.get(dossier.peakMoveIndex) ??
    moves[moves.length - 1];
  const peakMove = byIndex.get(dossier.peakMoveIndex) ?? climaxMove;

  // Score candidates for tactical plays (preferring non-climax moves first)
  const nonClimax = moves.filter((m) => m.moveIndex !== climaxMove.moveIndex);
  const pool = nonClimax.length > 0 ? nonClimax : moves;

  const ranked = [...pool].sort((a, b) => {
    const scoreA =
      a.directorScore +
      (a.rating === 'brilliant' ? 40 : 0) +
      (a.isPerfectParry ? 35 : 0) +
      (a.triggeredEvolutions.length > 0 ? 25 : 0) +
      Math.min(30, a.damageRatioVsMedian * 6);
    const scoreB =
      b.directorScore +
      (b.rating === 'brilliant' ? 40 : 0) +
      (b.isPerfectParry ? 35 : 0) +
      (b.triggeredEvolutions.length > 0 ? 25 : 0) +
      Math.min(30, b.damageRatioVsMedian * 6);
    return scoreB - scoreA;
  });

  const picked: AnalyzedMove[] = [];
  const used = new Set<number>();

  // First guarantee the highest-scoring brilliant / Stockfish proof move
  for (const m of ranked) {
    if (picked.length >= tacticalCount) break;
    if (!used.has(m.moveIndex)) {
      picked.push(m);
      used.add(m.moveIndex);
    }
  }

  // If we still need more tactical moves than distinct non-climax moves, fill from all moves
  for (const m of moves) {
    if (picked.length >= tacticalCount) break;
    if (!used.has(m.moveIndex)) {
      picked.push(m);
      used.add(m.moveIndex);
    }
  }
  while (picked.length < tacticalCount && moves.length > 0) {
    picked.push(ranked[picked.length % ranked.length] ?? climaxMove);
  }

  // Sort tactical plays chronologically so the match tells a rising story!
  picked.sort((a, b) => a.moveIndex - b.moveIndex);

  const onboardMove =
    moves.find((m) => m.traitChecks.length >= 3 && m.chosenCards.length === 3) ??
    picked[0] ??
    climaxMove;

  return {
    hookMove: peakMove,
    onboardMove,
    tacticalMoves: picked,
    climaxMove,
  };
}

/** Auto-pick 2–4 high-impact emphasis tokens present in narration. */
function autoPickEmphasisWords(narration: string, preferred: string[] = []): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const lowerNarration = narration.toLowerCase();

  for (const raw of preferred) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key) && lowerNarration.includes(key)) {
      seen.add(key);
      result.push(clean);
    }
    if (result.length >= 5) return result;
  }

  const hypeRegex =
    /\b(\d+(?:\.\d+)?(?:\s*(?:trillion|billion|million|thousand|times|seconds?))?|rainbow|brilliant|perfect\s+parry|zero\s+mistakes|knockout|evolution|trillion|billion|million|set)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = hypeRegex.exec(narration)) !== null && result.length < 5) {
    const candidate = match[0].trim();
    const key = candidate.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(candidate);
    }
  }
  return result;
}

// ─── Prompt Builder ─────────────────────────────────────────────────────────

/** Build the GothamChess × Smash Bros. Ultimate Hype Analyst prompt for Gemini. */
export function buildDirectorPrompt(
  dossier: MatchAnalysisDossier,
  durationSec: DirectorDurationSec,
): string {
  const stageLabel = getFloorOrStageLabel(dossier);
  const totalDmgCompact = formatBigNumber(dossier.totalDamage);
  const totalDmgSpoken = formatSpokenNumber(dossier.totalDamage);
  const bigHitCompact = formatBigNumber(dossier.biggestHit);
  const bigHitSpoken = formatSpokenNumber(dossier.biggestHit);
  const bossHpCompact = formatBigNumber(dossier.foeMaxHp);
  const clearSpoken = formatSpokenSeconds(dossier.clearMs);

  const weaponLines = dossier.weapons.slice(0, 6).map((w, idx) => {
    const evoPart = w.evolutionName
      ? ` | Evolved into "${w.evolutionName}" (${w.evolutionSummary || 'upgraded power'})`
      : '';
    return `  ${idx + 1}. id="${w.id}" | Name: "${w.name}" (Lv${w.level}) | ${w.damageSharePct.toFixed(0)}% of damage (${formatBigNumber(w.totalDamage)}) | Plain effect: ${w.plainSummary}${evoPart}`;
  });

  const bridgeLines = dossier.synergyBridges.slice(0, 5).map(
    (b) => `  - "${b.fromName}" + "${b.toName}": ${b.plainReason}`,
  );

  const moveLines = dossier.signatureMoves.map((m) => {
    const evos = m.triggeredEvolutions.map((e) => e.name).join(', ');
    const eq = m.equationSteps.map((s) => `${s.label}:${s.valueText}`).join(' -> ');
    const flags = [
      m.isRainbow ? 'RAINBOW' : null,
      m.isPerfectParry ? 'PERFECT PARRY' : m.isParry ? 'PARRY' : null,
      evos ? `EVO(${evos})` : null,
      m.moveIndex === dossier.peakMoveIndex ? 'PEAK HIT' : null,
      m.moveIndex === dossier.clincherMoveIndex ? 'FINAL CLINCHER' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return (
      `  - moveIndex=${m.moveIndex} (Set #${m.setNumber}, rating=${m.rating} "${m.ratingTag}"): ` +
      `damage=${formatBigNumber(m.chosenDamage)} (${formatSpokenNumber(m.chosenDamage)}), ` +
      `Stockfish rank #${m.rankAmongLegalSets}/${m.legalSetCount} legal sets (${m.damageRatioVsMedian.toFixed(1)}x vs median), ` +
      `spotTime=${(m.spotTimeMs / 1000).toFixed(2)}s, slots=[${m.chosenSlots.join(',')}], ` +
      `combo=${m.comboCount}, surge=${formatMultiplier(m.surgeMultiplier)}, ` +
      `hearts=${m.heartsBefore}/${m.maxHearts}, traits=${describeTraitChecksPlain(m)}` +
      (flags ? `, highlights=[${flags}]` : '') +
      (eq ? `, equation=[${eq}]` : '')
    );
  });

  const inflectionLine = dossier.inflectionPoint
    ? `Inflection Point: moveIndex=${dossier.inflectionPoint.moveIndex} ("${dossier.inflectionPoint.label}") — ${dossier.inflectionPoint.reason} (cumulative ${formatBigNumber(dossier.inflectionPoint.cumulativeAtPoint)}).`
    : 'Inflection Point: steady accelerating climb into the final knockout wave.';

  const blueprint =
    durationSec === 30
      ? `TARGET LENGTH: 30 SECONDS — EXACTLY 5 SCENES (65-85 total spoken words, electric TikTok pace):
  1. cold_open_hook (~3.5s, 8-12 words): Jaw-dropping flash-forward hook naming the fighter and biggest number.
  2. rules_micro_onboard (~4.5s, 11-16 words): 3-second plain-English TrioEvo rule explainer ("Match three cards where every trait is all the same or all different, and every weapon fires at once").
  3. tactical_play (~10.0s, 22-30 words): Best "!!" brilliant move with freeze spotlight, Stockfish proof, and equation waterfall.
  4. climax_ko (~7.5s, 16-24 words): Finishing knockout / peak explosion with useImpactFrame=true, useBulletTime=true, showEquationWaterfall=true.
  5. outro_cta (~4.5s, 9-14 words): Hype challenge sign-off inviting viewers to try TrioEvo.`
      : durationSec === 60
        ? `TARGET LENGTH: 60 SECONDS — EXACTLY 8 SCENES (135-170 total spoken words, viral GothamChess masterclass pace):
  1. cold_open_hook (~4.5s): Electric flash-forward hook teasing the wild result.
  2. rules_micro_onboard (~6.0s): Crisp newcomer explainer referencing the actual cards and gear belt.
  3. build_blueprint (~10.0s): Spotlight 3-4 weapons (spotlightWeaponIds) and explain how their synergy engine compounds in plain English.
  4. tactical_play #1 (~10.5s): Early engine ignition, evolution awakening, or clutch parry with freeze callout.
  5. tactical_play #2 (~11.5s): Biggest "!!" Stockfish genius play proving why this exact 3-card Set blew past every alternative on the board.
  6. climax_ko (~8.5s): Peak explosion / KO with useImpactFrame=true, useBulletTime=true, showEquationWaterfall=true.
  7. damage_autopsy (~5.5s): DamageStory inflection curve & MVP weapon crown.
  8. outro_cta (~3.5s): Punchy challenge sign-off ("Play TrioEvo free — can you beat this run?").`
        : `TARGET LENGTH: 120 SECONDS — EXACTLY 10 SCENES (265-320 total spoken words, full Smash Bros. Ultimate multi-chapter breakdown):
  1. cold_open_hook (~5.5s): Dramatic flash-forward hook setting the stakes.
  2. rules_micro_onboard (~7.5s): Welcoming newcomer visual breakdown of matching Sets & firing weapons.
  3. build_blueprint (~14.5s): Deep synergy blueprint spotlighting the fighter passive and 4 key weapons (spotlightWeaponIds).
  4. tactical_play #1 (~13.5s): Opening setup & engine ignition.
  5. tactical_play #2 (~14.5s): Mid-fight turning point (evolution awakening or clutch parry).
  6. tactical_play #3 (~15.5s): Peak "!!" Stockfish masterpiece proving human vision vs every legal Set.
  7. tactical_play #4 (~13.0s): Pre-KO avalanche / inflection wave.
  8. climax_ko (~13.5s): Full bullet-time + Persona impact frame + equation waterfall knockout!
  9. damage_autopsy (~14.0s): Complete DamageStory curve breakdown, inflection moment, and MVP weapon stats.
  10. outro_cta (~8.5s): Trophy wrap-up & viral challenge call to action.`;

  return [
    `You are the signature Hype Analyst for "TrioEvo Director's Cut" — channeling GothamChess's thrilling move-by-move clarity mixed with Super Smash Bros. Ultimate tournament finals energy.`,
    ``,
    `STRICT EDITORIAL RULES (NON-NEGOTIABLE):`,
    `- PURE BRILLIANCE & AWE ONLY: ZERO blunder roasts, ZERO sarcasm, ZERO mocking. Celebrate smart pattern recognition, synergy craft, and clutch timing.`,
    `- MOM-READABLE PLAIN ENGLISH: A 70-year-old newcomer must understand every sentence on first listen. NEVER output raw internal IDs (never write "echo-stone", "blast-powder", "axolotl_prophetic_tide", or camelCase identifiers) inside narration, headlines, or kickers! Always use clean display names (e.g. "Echo Stone", "Blast Powder").`,
    `- SPOKEN-READY NUMBERS: In narration, write numbers the way an excited human speaks ("71.4 trillion", "six times stronger", "under a second", "zero mistakes"). In headlines/sublines, crisp compact stats ("71.4T DMG", "0 MISTAKES", "!! BRILLIANT") are great.`,
    `- 100% FACTUAL HONESTY: Every stat, damage figure, weapon name, Stockfish ratio, and moveIndex MUST come strictly from the VERIFIED MATCH DOSSIER below. NEVER invent moves, weapons, or numbers.`,
    `- EXACT REFERENCES: For every tactical_play and climax_ko scene, set moveIndex to one of the exact moveIndex values listed below, and set callout.highlightSlots to that move's slots. For build_blueprint, set spotlightWeaponIds ONLY to exact weapon id="..." strings listed below.`,
    `- ZERO EMOJIS anywhere in any field.`,
    ``,
    blueprint,
    ``,
    `=== VERIFIED MATCH DOSSIER ===`,
    `Player: ${dossier.displayName} | Mode: ${stageLabel} | Outcome: ${dossier.won ? 'VICTORY' : 'VALIANT STAND'} (${dossier.stars} stars)`,
    `Fighter: ${dossier.fighter} — Passive "${dossier.fighterPassiveName}": ${dossier.fighterPassivePlain}`,
    dossier.scalingPassiveName
      ? `Scaling Passive: "${dossier.scalingPassiveName}": ${dossier.scalingPassivePlain || 'compounds power through the fight'}`
      : null,
    `Boss: ${dossier.foeName} (Max HP: ${bossHpCompact})`,
    `Headline Stats: Total Damage ${totalDmgCompact} (${totalDmgSpoken}) | Biggest Hit ${bigHitCompact} (${bigHitSpoken}) | Clear Time ${clearSpoken} | Sets Matched ${dossier.totalSets} (${dossier.manualMatchActions} manual, ${dossier.hintActions} hints) | Mistakes ${dossier.mistakes} | Parries ${dossier.parries} (${dossier.perfectParries} perfect) | Evolutions Triggered ${dossier.evolutionsTriggered} | Hearts Left ${dossier.endingHearts}/${dossier.maxHearts}`,
    dossier.recordedMeta?.leaderboardNote
      ? `Leaderboard Context: ${dossier.recordedMeta.leaderboardNote}`
      : null,
    `Build Archetype: "${dossier.buildArchetypeTitle}"`,
    `Build Thesis: ${dossier.buildThesis}`,
    ``,
    `EQUIPPED WEAPONS:`,
    ...(weaponLines.length > 0 ? weaponLines : ['  (Base Set loadout — pure speed & precision!)']),
    ``,
    `SYNERGY BRIDGES:`,
    ...(bridgeLines.length > 0 ? bridgeLines : ['  - Every matched Set compounds directly through the fighter passive.']),
    ``,
    `SIGNATURE MOVES (exact moveIndex values allowed):`,
    ...(moveLines.length > 0 ? moveLines : ['  (No recorded moves available)']),
    ``,
    inflectionLine,
    ``,
    `Return ONLY valid JSON matching the required response schema.`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

// ─── Deterministic Offline Director Fallback ────────────────────────────────

function buildTacticalNarration(
  move: AnalyzedMove,
  dossier: MatchAnalysisDossier,
  slotIndex: number,
  totalTactical: number,
): { kicker: string; headline: string; narration: string; tone: VocalDeliveryTone } {
  const dmgSpoken = formatSpokenNumber(move.chosenDamage);
  const ratioPlain = formatRatioPlain(move.damageRatioVsMedian);
  const spotPart =
    move.spotTimeMs > 0 && move.spotTimeMs < 2500
      ? ` in ${formatSpokenSeconds(move.spotTimeMs)}`
      : '';
  const evoName = move.triggeredEvolutions[0]?.name;

  if (move.isPerfectParry) {
    return {
      kicker: 'CLUTCH PARRY',
      headline: `PERFECT PARRY FOR ${formatBigNumber(move.chosenDamage)}!`,
      narration: `Watch the boss wind up — ${dossier.displayName} snaps a match right on the flash for a Perfect Parry${spotPart}, turning danger into ${dmgSpoken} counter damage!`,
      tone: 'explosive',
    };
  }

  if (evoName && (slotIndex === 0 || totalTactical >= 2)) {
    return {
      kicker: 'EVOLUTION AWAKENS',
      headline: `${evoName.toUpperCase()} IGNITES!`,
      narration: `On Set ${move.setNumber}, ${evoName} wakes up! ${dossier.displayName} spots ${describeTraitChecksPlain(move)}${spotPart} and blasts ${dmgSpoken} damage straight across the board.`,
      tone: 'building',
    };
  }

  if (move.rankAmongLegalSets === 1 && move.legalSetCount >= 2 && move.damageRatioVsMedian >= 1.4) {
    return {
      kicker: 'BRILLIANT MOVE',
      headline: `#1 OF ${move.legalSetCount} SETS — ${move.damageRatioVsMedian.toFixed(1)}× STRONGER!`,
      narration: `Pause the clock! Out of ${move.legalSetCount} legal Sets on this board, ${dossier.displayName} spots the single strongest line${spotPart} — ${ratioPlain} than the average move, unleashing ${dmgSpoken} damage!`,
      tone: 'awe',
    };
  }

  if (move.isRainbow) {
    return {
      kicker: 'RAINBOW CASCADE',
      headline: `FULL RAINBOW FOR ${formatBigNumber(move.chosenDamage)}!`,
      narration: `Every single trait is different on these three cards — a full Rainbow Set${spotPart}! That triggers a ${move.cascadeDepth}-hit chain reaction worth ${dmgSpoken} damage.`,
      tone: 'awe',
    };
  }

  const label = slotIndex === 0 ? 'ENGINE IGNITES' : 'MOMENTUM SURGE';
  return {
    kicker: label,
    headline: `SET #${move.setNumber} HITS ${formatBigNumber(move.chosenDamage)}!`,
    narration: `Look at Set ${move.setNumber} — ${dossier.displayName} locks in ${describeTraitChecksPlain(move)}${spotPart}, stacking the combo to ${move.comboCount} and slamming ${dmgSpoken} damage into ${dossier.foeName}.`,
    tone: 'building',
  };
}

/**
 * Deterministic, data-rich offline Director's Cut storyboard generator.
 * Produces vivid, hype-analyst scripts backed 100% by `dossier`'s real stats,
 * Stockfish counterfactual ratios, weapon synergies, and DamageStory curves.
 */
export function buildOfflineStoryboard(
  dossier: MatchAnalysisDossier,
  durationSec: DirectorDurationSec = 60,
  fps: 30 | 60 = 60,
): DirectorStoryboard {
  const preset = normalizeDirectorDuration(durationSec);
  const safeFps = normalizeDirectorFps(fps, 'local');
  const { arrangement, bpm } = pickMusicArrangement(dossier);
  const stageLabel = getFloorOrStageLabel(dossier);

  const tacticalCount = preset === 30 ? 1 : preset === 60 ? 2 : 4;
  const { hookMove, onboardMove, tacticalMoves, climaxMove } = pickShowcaseMoves(
    dossier,
    tacticalCount,
  );

  const topWeapons = dossier.weapons.slice(0, preset === 120 ? 4 : 3);
  const mvpWeapon = topWeapons[0];
  const secondWeapon = topWeapons[1];
  const topBridge = dossier.synergyBridges[0];
  const totalDmgCompact = formatBigNumber(dossier.totalDamage);
  const totalDmgSpoken = formatSpokenNumber(dossier.totalDamage);
  const bigHitCompact = formatBigNumber(dossier.biggestHit);
  const bigHitSpoken = formatSpokenNumber(dossier.biggestHit);
  const mistakesTag =
    dossier.mistakes === 0 ? 'zero mistakes' : `${dossier.totalSets} clean Sets`;

  const scenes: DirectorScenePlan[] = [];

  // 1. Cold Open Hook
  const hookNarration =
    preset === 30
      ? `Watch ${dossier.displayName}'s ${dossier.fighter} turn three cards into ${totalDmgSpoken} damage with ${mistakesTag}!`
      : `How does ${dossier.displayName}'s ${dossier.fighter} deal ${totalDmgSpoken} damage on ${stageLabel} with ${mistakesTag}? Watch this.`;

  scenes.push({
    id: 'scene-1-cold-open',
    kind: 'cold_open_hook',
    kicker: `${stageLabel.toUpperCase()} · DIRECTOR'S CUT`,
    headline: `${totalDmgCompact} DAMAGE WITH ${dossier.fighter.toUpperCase()}!`,
    subline: `${dossier.totalSets} SETS · ${dossier.mistakes} MISTAKES · ${bigHitCompact} PEAK HIT`,
    narration: hookNarration,
    vocalTone: 'intrigued',
    emphasisWords: autoPickEmphasisWords(hookNarration, [
      dossier.fighter,
      totalDmgSpoken,
      mistakesTag,
    ]),
    moveIndex: hookMove?.moveIndex,
    useImpactFrame: true,
    durationSec: preset === 30 ? 3.5 : preset === 60 ? 4.5 : 5.5,
  });

  // 2. Rules Micro-Onboard (Mom-readable 3-second game explainer using real cards)
  const onboardTraitHint = onboardMove
    ? describeTraitChecksPlain(onboardMove)
    : 'every shape, color, and count all the same or all different';
  const onboardNarration =
    preset === 30
      ? `In TrioEvo, match three cards where every trait is all the same or all different — and every weapon fires at once!`
      : `New to TrioEvo? Spot three cards with ${onboardTraitHint}. Every valid Set fires your whole weapon belt straight at the boss!`;

  scenes.push({
    id: 'scene-2-rules-onboard',
    kind: 'rules_micro_onboard',
    kicker: 'HOW TRIOEVO WORKS',
    headline: '3 CARDS → VALID SET → FULL BARRAGE',
    subline: 'ALL SAME OR ALL DIFFERENT ON EVERY TRAIT',
    narration: onboardNarration,
    vocalTone: 'crisp_explainer',
    emphasisWords: autoPickEmphasisWords(onboardNarration, [
      'TrioEvo',
      'three cards',
      'valid Set',
      'weapon',
    ]),
    moveIndex: onboardMove?.moveIndex,
    durationSec: preset === 30 ? 4.5 : preset === 60 ? 6.0 : 7.5,
  });

  // 3. Build Blueprint (60s & 120s)
  if (preset >= 60) {
    const weaponListSpoken =
      mvpWeapon && secondWeapon
        ? `${mvpWeapon.name} and ${secondWeapon.name}`
        : mvpWeapon
          ? mvpWeapon.name
          : `${dossier.fighter}'s signature passive`;
    const bridgeLine = topBridge
      ? ` ${topBridge.plainReason}`
      : ` ${dossier.buildThesis}`;
    const blueprintNarration =
      preset === 60
        ? `Here is the engine: ${dossier.fighter} pairs ${dossier.fighterPassiveName} with ${weaponListSpoken}.${bridgeLine}`
        : `Here is how ${dossier.displayName} breaks the math. ${dossier.fighter}'s ${dossier.fighterPassiveName} powers an engine built around ${weaponListSpoken}.${bridgeLine} Once the evolutions start rolling, every single Set snowballs out of control.`;

    scenes.push({
      id: 'scene-3-build-blueprint',
      kind: 'build_blueprint',
      kicker: 'THE SYNERGY ENGINE',
      headline: dossier.buildArchetypeTitle.toUpperCase().slice(0, 48),
      subline: `${dossier.fighter.toUpperCase()} · ${dossier.weapons.length} WEAPONS · ${dossier.evolutionsTriggered} EVOS`,
      narration: blueprintNarration,
      vocalTone: 'building',
      emphasisWords: autoPickEmphasisWords(blueprintNarration, [
        dossier.fighter,
        mvpWeapon?.name ?? '',
        secondWeapon?.name ?? '',
        dossier.fighterPassiveName,
      ]),
      spotlightWeaponIds: topWeapons.map((w) => w.id),
      durationSec: preset === 60 ? 10.0 : 14.5,
    });
  }

  // 4. Tactical Play Scene(s)
  const tacticalDurations: Record<DirectorDurationSec, number[]> = {
    30: [10.0],
    60: [10.5, 11.5],
    120: [13.5, 14.5, 15.5, 13.0],
  };
  tacticalMoves.forEach((move, idx) => {
    const copy = buildTacticalNarration(move, dossier, idx, tacticalMoves.length);
    const isBestShowcase = idx === tacticalMoves.length - 1;
    scenes.push({
      id: `scene-${scenes.length + 1}-tactical-${idx + 1}`,
      kind: 'tactical_play',
      kicker: copy.kicker,
      headline: copy.headline,
      subline: subTextForMove(move, false),
      narration: copy.narration,
      vocalTone: copy.tone,
      emphasisWords: autoPickEmphasisWords(copy.narration, [
        formatSpokenNumber(move.chosenDamage),
        move.isPerfectParry ? 'Perfect Parry' : '',
        move.isRainbow ? 'Rainbow' : '',
        move.triggeredEvolutions[0]?.name ?? '',
      ]),
      moveIndex: move.moveIndex,
      callout: buildCalloutForMove(move, false),
      useImpactFrame: move.isPerfectParry || (isBestShowcase && move.rating === 'brilliant'),
      useBulletTime: isBestShowcase || move.isPerfectParry,
      showEquationWaterfall: isBestShowcase || move.equationSteps.length >= 3,
      durationSec: tacticalDurations[preset][idx] ?? 11.0,
    });
  });

  // 5. Climax KO Scene
  const climaxDmgSpoken = formatSpokenNumber(climaxMove?.chosenDamage ?? dossier.biggestHit);
  const climaxCompact = formatBigNumber(climaxMove?.chosenDamage ?? dossier.biggestHit);
  const climaxNarration =
    preset === 30
      ? `Then comes the knockout — ${climaxDmgSpoken} damage in one tidal wave, erasing ${dossier.foeName} off the screen!`
      : `Now watch the finishing blow in slow motion! Every multiplier stacks at once — ${climaxDmgSpoken} damage in a single cascade, completely vaporizing ${dossier.foeName}!`;

  scenes.push({
    id: `scene-${scenes.length + 1}-climax-ko`,
    kind: 'climax_ko',
    kicker: 'THE KNOCKOUT',
    headline: `${climaxCompact} SINGLE-SET ANNIHILATION!`,
    subline: `${dossier.foeName.toUpperCase()} DEFEATED · ${formatSpokenSeconds(dossier.clearMs).toUpperCase()}`,
    narration: climaxNarration,
    vocalTone: 'explosive',
    emphasisWords: autoPickEmphasisWords(climaxNarration, [
      climaxDmgSpoken,
      'knockout',
      'finishing blow',
      dossier.foeName,
    ]),
    moveIndex: climaxMove?.moveIndex,
    callout: climaxMove ? buildCalloutForMove(climaxMove, true) : undefined,
    useImpactFrame: true,
    useBulletTime: true,
    showEquationWaterfall: true,
    durationSec: preset === 30 ? 7.5 : preset === 60 ? 8.5 : 13.5,
  });

  // 6. DamageStory Autopsy (60s & 120s)
  if (preset >= 60) {
    const mvpText = mvpWeapon
      ? `${mvpWeapon.name} led the chart at ${Math.round(mvpWeapon.damageSharePct)} percent of total damage`
      : `Every matched Set pulled its weight`;
    const inflectionText = dossier.inflectionPoint
      ? ` Right at ${dossier.inflectionPoint.label}, the curve went straight vertical.`
      : '';
    const autopsyNarration =
      preset === 60
        ? `Check the damage curve: ${mvpText} as total damage soared to ${totalDmgSpoken}!${inflectionText}`
        : `Look at the full DamageStory replay curve. ${mvpText}, pushing the run to ${totalDmgSpoken} total damage with a ${bigHitSpoken} peak hit across ${dossier.totalSets} Sets.${inflectionText}`;

    scenes.push({
      id: `scene-${scenes.length + 1}-damage-autopsy`,
      kind: 'damage_autopsy',
      kicker: 'DAMAGE AUTOPSY',
      headline: `${totalDmgCompact} TOTAL · ${mvpWeapon ? mvpWeapon.name.toUpperCase() : 'MVP'} CROWNED`,
      subline: `${dossier.totalSets} SETS · ${dossier.evolutionsTriggered} EVOS · ${dossier.mistakes} MISTAKES`,
      narration: autopsyNarration,
      vocalTone: 'awe',
      emphasisWords: autoPickEmphasisWords(autopsyNarration, [
        mvpWeapon?.name ?? '',
        totalDmgSpoken,
        bigHitSpoken,
        'vertical',
      ]),
      durationSec: preset === 60 ? 5.5 : 14.0,
    });
  }

  // 7. Outro CTA
  const outroNarration =
    preset === 30
      ? `${dossier.mistakes === 0 ? 'Zero mistakes.' : 'Pure mastery.'} Think you can top ${dossier.displayName}'s run? Play TrioEvo free!`
      : preset === 60
        ? `${dossier.totalSets} Sets, ${mistakesTag}. Can you beat ${dossier.displayName}'s ${dossier.fighter} build? Play TrioEvo free!`
        : `${totalDmgSpoken} damage, ${dossier.totalSets} Sets, and ${mistakesTag} on ${stageLabel}. Drop into TrioEvo free and see if your build can beat ${dossier.displayName}'s run!`;

  scenes.push({
    id: `scene-${scenes.length + 1}-outro-cta`,
    kind: 'outro_cta',
    kicker: 'YOUR TURN',
    headline: `CAN YOU BEAT ${dossier.displayName.toUpperCase()}?`,
    subline: `PLAY TRIOEVO.COM · REPLAY ${dossier.replayId}`,
    narration: outroNarration,
    vocalTone: 'intrigued',
    emphasisWords: autoPickEmphasisWords(outroNarration, [
      'TrioEvo',
      dossier.displayName,
      mistakesTag,
      totalDmgSpoken,
    ]),
    durationSec: preset === 30 ? 4.5 : preset === 60 ? 3.5 : 8.5,
  });

  const totalDurationSec = round2(scenes.reduce((acc, s) => acc + s.durationSec, 0));

  return {
    schemaVersion: DIRECTOR_SCHEMA_VERSION,
    durationPreset: preset,
    fps: safeFps,
    width: DIRECTOR_VIDEO_WIDTH,
    height: DIRECTOR_VIDEO_HEIGHT,
    videoTitle: `${dossier.displayName}'s ${dossier.fighter} Hits ${totalDmgCompact} Damage on ${stageLabel}!`,
    narratorVoice: { ...SIGNATURE_NARRATOR_VOICE },
    musicArrangement: arrangement,
    musicBpm: bpm,
    scenes,
    totalDurationSec,
    totalFrames: Math.max(1, Math.round(totalDurationSec * safeFps)),
    generatedByAi: false,
    voicedByAi: false,
  };
}

// ─── Response Parsing & Strict Validation / Auto-Repair ─────────────────────

/** Extract raw text payload from a Gemini Interactions REST API response JSON object. */
export function extractInteractionText(json: unknown): string {
  if (!json || typeof json !== 'object') return '';
  const obj = json as Record<string, unknown>;

  if (typeof obj.output_text === 'string' && obj.output_text.trim().length > 0) {
    return obj.output_text.trim();
  }

  // Standard Interactions API `steps`: collect trailing `model_output` text blocks
  if (Array.isArray(obj.steps)) {
    const modelSteps = obj.steps.filter(
      (s): s is Record<string, unknown> =>
        Boolean(s) && typeof s === 'object' && (s as Record<string, unknown>).type === 'model_output',
    );
    const targetSteps = modelSteps.length > 0 ? [modelSteps[modelSteps.length - 1]] : obj.steps;
    const chunks: string[] = [];
    for (const step of targetSteps) {
      if (!step || typeof step !== 'object') continue;
      const content = (step as Record<string, unknown>).content;
      if (typeof content === 'string') {
        chunks.push(content);
      } else if (Array.isArray(content)) {
        for (const item of content) {
          if (item && typeof item === 'object') {
            const rec = item as Record<string, unknown>;
            if (typeof rec.text === 'string' && (rec.type === 'text' || rec.type === undefined)) {
              chunks.push(rec.text);
            }
          }
        }
      }
    }
    const joined = chunks.join('').trim();
    if (joined.length > 0) return joined;
  }

  // Alternate Interactions API `outputs` array
  if (Array.isArray(obj.outputs)) {
    const chunks: string[] = [];
    for (const out of obj.outputs) {
      if (out && typeof out === 'object') {
        const rec = out as Record<string, unknown>;
        if (typeof rec.text === 'string' && (rec.type === 'text' || rec.type === undefined)) {
          chunks.push(rec.text);
        }
      }
    }
    const joined = chunks.join('').trim();
    if (joined.length > 0) return joined;
  }

  return '';
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

/** Replace any accidental raw weapon IDs (e.g. `blast-powder`) with clean display names (`Blast Powder`). */
function scrubInternalIds(text: string, dossier: MatchAnalysisDossier): string {
  let clean = text;
  for (const w of dossier.weapons) {
    if (w.id.includes('-') || w.id.includes('_')) {
      const escaped = w.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      clean = clean.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), w.name);
    }
    if (w.evolutionId && w.evolutionName && (w.evolutionId.includes('-') || w.evolutionId.includes(':'))) {
      const escaped = w.evolutionId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      clean = clean.replace(new RegExp(escaped, 'gi'), w.evolutionName);
    }
  }
  // Remove any snake_case internal passive keys like `axolotl_prophetic_tide`
  clean = clean.replace(/\b[a-z]+_[a-z]+(?:_[a-z]+)+\b/g, (token) =>
    token
      .split('_')
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' '),
  );
  return clean.replace(/\s+/g, ' ').trim();
}

function nearestSignatureMove(
  desiredIndex: number | undefined,
  moves: AnalyzedMove[],
  fallback?: AnalyzedMove,
): AnalyzedMove | undefined {
  if (moves.length === 0) return undefined;
  if (typeof desiredIndex === 'number' && Number.isFinite(desiredIndex)) {
    const exact = moves.find((m) => m.moveIndex === desiredIndex);
    if (exact) return exact;
    let best = moves[0];
    let bestDist = Math.abs(moves[0].moveIndex - desiredIndex);
    for (const m of moves) {
      const d = Math.abs(m.moveIndex - desiredIndex);
      if (d < bestDist) {
        best = m;
        bestDist = d;
      }
    }
    return best;
  }
  return fallback ?? moves[0];
}

const SCENE_COUNT_BOUNDS: Record<DirectorDurationSec, { min: number; max: number }> = {
  30: { min: 4, max: 6 },
  60: { min: 6, max: 9 },
  120: { min: 8, max: 11 },
};

/**
 * Strictly validates and auto-repairs a raw Gemini storyboard payload against
 * `dossier`, guaranteeing Remotion can ALWAYS render every scene without errors.
 */
export function validateAndRepairStoryboard(
  raw: unknown,
  dossier: MatchAnalysisDossier,
  durationSec: DirectorDurationSec,
  fps: 30 | 60,
  generatedByAi = true,
): DirectorStoryboard {
  const preset = normalizeDirectorDuration(durationSec);
  const safeFps = normalizeDirectorFps(fps, 'local');
  const offline = buildOfflineStoryboard(dossier, preset, safeFps);

  if (!raw || typeof raw !== 'object') {
    return offline;
  }

  const obj = raw as Record<string, unknown>;
  const rawScenes = Array.isArray(obj.scenes) ? obj.scenes : [];
  const bounds = SCENE_COUNT_BOUNDS[preset];
  if (rawScenes.length < bounds.min) {
    return offline;
  }

  const validWeaponIds = new Set(dossier.weapons.map((w) => w.id));
  const validMoves = dossier.signatureMoves;
  const moveByIndex = new Map(validMoves.map((m) => [m.moveIndex, m]));
  const climaxFallbackMove =
    moveByIndex.get(dossier.clincherMoveIndex) ??
    moveByIndex.get(dossier.peakMoveIndex) ??
    validMoves[validMoves.length - 1];

  const clippedRawScenes = rawScenes.slice(0, bounds.max);
  const repairedScenes: DirectorScenePlan[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < clippedRawScenes.length; i++) {
    const item = clippedRawScenes[i];
    const offlineFallbackScene = offline.scenes[Math.min(i, offline.scenes.length - 1)];
    if (!item || typeof item !== 'object') {
      repairedScenes.push({ ...offlineFallbackScene });
      continue;
    }

    const rec = item as Record<string, unknown>;
    const kind: DirectorSceneKind = VALID_SCENE_KINDS.includes(rec.kind as DirectorSceneKind)
      ? (rec.kind as DirectorSceneKind)
      : offlineFallbackScene.kind;

    const matchingOffline =
      offline.scenes.find((s) => s.kind === kind) ?? offlineFallbackScene;

    let id =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40)
        : `scene-${i + 1}-${kind}`;
    while (usedIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    usedIds.add(id);

    const kicker =
      typeof rec.kicker === 'string' && rec.kicker.trim().length > 0
        ? scrubInternalIds(rec.kicker, dossier).slice(0, 44)
        : matchingOffline.kicker;

    const headline =
      typeof rec.headline === 'string' && rec.headline.trim().length > 0
        ? scrubInternalIds(rec.headline, dossier).slice(0, 72)
        : matchingOffline.headline;

    const subline =
      typeof rec.subline === 'string' && rec.subline.trim().length > 0
        ? scrubInternalIds(rec.subline, dossier).slice(0, 80)
        : matchingOffline.subline;

    const rawNarration =
      typeof rec.narration === 'string' && rec.narration.trim().length >= 8
        ? scrubInternalIds(rec.narration, dossier)
        : matchingOffline.narration;

    const vocalTone: VocalDeliveryTone = VALID_VOCAL_TONES.includes(
      rec.vocalTone as VocalDeliveryTone,
    )
      ? (rec.vocalTone as VocalDeliveryTone)
      : matchingOffline.vocalTone;

    const rawEmphasis = Array.isArray(rec.emphasisWords)
      ? rec.emphasisWords.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
      : [];
    const emphasisWords = autoPickEmphasisWords(rawNarration, rawEmphasis);

    // Move binding & strict clamping
    const needsMove = kind === 'tactical_play' || kind === 'climax_ko';
    const wantsOptionalMove =
      needsMove || kind === 'cold_open_hook' || kind === 'rules_micro_onboard';
    let resolvedMove: AnalyzedMove | undefined;
    if (validMoves.length > 0 && wantsOptionalMove) {
      const parsedMoveIndex =
        typeof rec.moveIndex === 'number' && Number.isFinite(rec.moveIndex)
          ? Math.round(rec.moveIndex)
          : undefined;
      const defaultMove =
        kind === 'climax_ko'
          ? climaxFallbackMove
          : matchingOffline.moveIndex !== undefined
            ? moveByIndex.get(matchingOffline.moveIndex)
            : validMoves[Math.min(i, validMoves.length - 1)];
      resolvedMove = nearestSignatureMove(parsedMoveIndex, validMoves, defaultMove);
    }

    // Callout validation & slot clamping
    let callout: DirectorCalloutAnnotation | undefined;
    if (rec.callout && typeof rec.callout === 'object' && resolvedMove) {
      const c = rec.callout as Record<string, unknown>;
      const maxSlot = Math.max(0, resolvedMove.boardBefore.length - 1);
      const rawSlots = Array.isArray(c.highlightSlots)
        ? c.highlightSlots
            .filter((n): n is number => typeof n === 'number' && Number.isInteger(n))
            .filter((n) => n >= 0 && n <= maxSlot)
        : [];
      const uniqueSlots = Array.from(new Set(rawSlots)).slice(0, 3);
      const safeSlots =
        uniqueSlots.length === 3 ? uniqueSlots : resolvedMove.chosenSlots.slice(0, 3);

      const defaultCallout = buildCalloutForMove(resolvedMove, kind === 'climax_ko');
      callout = {
        badgeText:
          typeof c.badgeText === 'string' && c.badgeText.trim().length > 0
            ? scrubInternalIds(c.badgeText, dossier).slice(0, 28)
            : defaultCallout.badgeText,
        subText:
          typeof c.subText === 'string' && c.subText.trim().length > 0
            ? scrubInternalIds(c.subText, dossier).slice(0, 56)
            : defaultCallout.subText,
        badgeStyle: VALID_BADGE_STYLES.includes(
          c.badgeStyle as DirectorCalloutAnnotation['badgeStyle'],
        )
          ? (c.badgeStyle as DirectorCalloutAnnotation['badgeStyle'])
          : defaultCallout.badgeStyle,
        highlightSlots: safeSlots,
        showTraitTicks:
          typeof c.showTraitTicks === 'boolean' ? c.showTraitTicks : defaultCallout.showTraitTicks,
        showStockfishPill:
          typeof c.showStockfishPill === 'boolean'
            ? c.showStockfishPill
            : defaultCallout.showStockfishPill,
      };
    } else if (needsMove && resolvedMove) {
      callout = buildCalloutForMove(resolvedMove, kind === 'climax_ko');
    }

    // Spotlight weapons validation
    let spotlightWeaponIds: string[] | undefined;
    if (Array.isArray(rec.spotlightWeaponIds)) {
      const filtered = Array.from(
        new Set(
          rec.spotlightWeaponIds.filter(
            (wid): wid is string => typeof wid === 'string' && validWeaponIds.has(wid),
          ),
        ),
      ).slice(0, 5);
      if (filtered.length > 0) {
        spotlightWeaponIds = filtered;
      }
    }
    if (kind === 'build_blueprint' && (!spotlightWeaponIds || spotlightWeaponIds.length === 0)) {
      spotlightWeaponIds = dossier.weapons.slice(0, preset === 120 ? 4 : 3).map((w) => w.id);
    }

    const rawDur =
      typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec)
        ? rec.durationSec
        : matchingOffline.durationSec;
    const duration = round2(Math.max(2.5, Math.min(24.0, rawDur)));

    repairedScenes.push({
      id,
      kind,
      kicker,
      headline,
      subline,
      narration: rawNarration,
      vocalTone,
      emphasisWords,
      moveIndex: resolvedMove?.moveIndex,
      callout,
      useImpactFrame:
        typeof rec.useImpactFrame === 'boolean'
          ? rec.useImpactFrame
          : kind === 'climax_ko'
            ? true
            : matchingOffline.useImpactFrame,
      useBulletTime:
        typeof rec.useBulletTime === 'boolean'
          ? rec.useBulletTime
          : kind === 'climax_ko'
            ? true
            : matchingOffline.useBulletTime,
      showEquationWaterfall:
        typeof rec.showEquationWaterfall === 'boolean'
          ? rec.showEquationWaterfall
          : kind === 'climax_ko'
            ? true
            : matchingOffline.showEquationWaterfall,
      spotlightWeaponIds,
      durationSec: duration,
    });
  }

  const videoTitle =
    typeof obj.videoTitle === 'string' && obj.videoTitle.trim().length > 0
      ? scrubInternalIds(obj.videoTitle, dossier).slice(0, 110)
      : offline.videoTitle;

  const totalDurationSec = round2(repairedScenes.reduce((acc, s) => acc + s.durationSec, 0));

  return {
    schemaVersion: DIRECTOR_SCHEMA_VERSION,
    durationPreset: preset,
    fps: safeFps,
    width: DIRECTOR_VIDEO_WIDTH,
    height: DIRECTOR_VIDEO_HEIGHT,
    videoTitle,
    narratorVoice: { ...SIGNATURE_NARRATOR_VOICE },
    musicArrangement: offline.musicArrangement,
    musicBpm: offline.musicBpm,
    scenes: repairedScenes,
    totalDurationSec,
    totalFrames: Math.max(1, Math.round(totalDurationSec * safeFps)),
    generatedByAi,
    voicedByAi: false,
  };
}

// ─── Live Gemini Interactions API Invocation ────────────────────────────────

class GeminiTransientError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'GeminiTransientError';
    this.status = status;
  }
}

async function callGeminiScriptModel(params: {
  model: string;
  prompt: string;
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
}): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const res = await params.fetchImpl(GEMINI_SCRIPT_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify({
        model: params.model,
        input: params.prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: DIRECTOR_STORYBOARD_JSON_SCHEMA,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      const snippet = bodyText.slice(0, 260);
      if (res.status === 429 || res.status >= 500) {
        throw new GeminiTransientError(
          `Gemini ${params.model} transient HTTP ${res.status}: ${snippet}`,
          res.status,
        );
      }
      throw new Error(`Gemini ${params.model} HTTP ${res.status}: ${snippet}`);
    }

    const json = (await res.json()) as unknown;
    const text = extractInteractionText(json);
    if (!text) {
      throw new GeminiTransientError(`Gemini ${params.model} returned empty interaction text`);
    }
    const stripped = stripJsonFences(text);
    return JSON.parse(stripped) as unknown;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GeminiTransientError(`Gemini ${params.model} timed out after ${params.timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generate a complete, validated `DirectorStoryboard` for a verified `MatchAnalysisDossier`.
 *
 * Uses `gemini-4-neon` (with automatic transient 429/5xx fallback to `gemini-4-hydrogen`),
 * strictly validates/repairs all references against `dossier`, and seamlessly supports
 * deterministic offline fallback when `offlineFallback: true` or no API key is configured.
 */
export async function generateDirectorStoryboard(
  dossier: MatchAnalysisDossier,
  options: GenerateDirectorStoryboardOptions = {},
): Promise<DirectorStoryboard> {
  const durationSec = normalizeDirectorDuration(options.durationSec ?? 60);
  const fps = normalizeDirectorFps(options.fps ?? 60, 'local');
  const apiKey =
    options.apiKey ??
    (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : undefined);

  if (options.offlineFallback || !apiKey || apiKey.trim().length === 0) {
    return buildOfflineStoryboard(dossier, durationSec, fps);
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 45_000;
  const primaryModel = options.primaryModel ?? GEMINI_SCRIPT_PRIMARY_MODEL;
  const fallbackModel = options.fallbackModel ?? GEMINI_SCRIPT_FALLBACK_MODEL;
  const prompt = buildDirectorPrompt(dossier, durationSec);

  try {
    const raw = await callGeminiScriptModel({
      model: primaryModel,
      prompt,
      apiKey: apiKey.trim(),
      fetchImpl,
      timeoutMs,
    });
    return validateAndRepairStoryboard(raw, dossier, durationSec, fps, true);
  } catch (primaryErr) {
    const shouldTryFallback =
      primaryModel !== fallbackModel &&
      (primaryErr instanceof GeminiTransientError || primaryErr instanceof SyntaxError);

    if (shouldTryFallback) {
      try {
        const raw = await callGeminiScriptModel({
          model: fallbackModel,
          prompt,
          apiKey: apiKey.trim(),
          fetchImpl,
          timeoutMs,
        });
        return validateAndRepairStoryboard(raw, dossier, durationSec, fps, true);
      } catch (fallbackErr) {
        if (options.fallbackOnApiError === false) {
          throw fallbackErr;
        }
        return buildOfflineStoryboard(dossier, durationSec, fps);
      }
    }

    if (options.fallbackOnApiError === false) {
      throw primaryErr;
    }
    return buildOfflineStoryboard(dossier, durationSec, fps);
  }
}
