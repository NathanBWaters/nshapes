/**
 * Main Objective & Optional Challenge (1–5★) descriptions, live progress,
 * evaluation, and post-battle breakdown.
 *
 * Shared cleanly across Adventure Mode (`LevelPreview`, `AdventureRun`,
 * `HudInspector`, `LevelResults`, `engine/run.ts`, `engine/bot.ts`) and
 * Starfall Summit (`src/spire/engine/challenges.ts`).
 */
import type { ChallengeDef, LevelChallengeDef, LevelDef, RunState } from '../types';
import { levelDefeatCondition } from '../data/foes';
import { describeMainObjective, levelChallengesOf } from '../data/levelChallenges';
import { formatColorName, formatShapeName } from '@/utils/cardVisuals';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Plain-English description of any single ChallengeDef. */
export const describeChallengeDef = (c: ChallengeDef, level?: LevelDef): string => {
  switch (c.kind) {
    case 'noMistakes': return 'Win without a single wrong match';
    case 'fullHearts': return 'Win without losing a Heart';
    case 'movesLeft': return `Win with ${c.n}+ match${c.n === 1 ? '' : 'es'} to spare`;
    case 'timeLeft': return `Win with ${c.n}+ seconds left`;
    case 'rainbows': return `Land ${plural(c.n, 'Rainbow Match', 'Rainbow Matches')}`;
    case 'streak': return `Make ${c.n} matches in a row without a mistake`;
    case 'hintsLeft': return `Win with ${c.n}+ hints unused`;
    case 'enemy': return (level ? levelDefeatCondition(level) : undefined) ?? 'Defeat the enemy';
    case 'useHints': return `Use ${plural(c.n, 'hint')}`;
    case 'evolutions': return c.n === 1 ? 'Trigger a Weapon Evolution' : `Trigger ${c.n} Weapon Evolutions`;
    case 'distinctEvolutions': return `Ignite ${c.n} different Weapon Evolutions`;
    case 'defuseTraps': return `Defuse ${plural(c.n, 'trap')}`;
    case 'comboReach': return `Chain a ${c.n}-match combo`;
    case 'bonusCards': return `Match ${plural(c.n, 'Power or Gold card')}`;
    case 'explosions': return `Trigger ${plural(c.n, 'Blast or Explosion', 'Blasts or Explosions')}`;
    case 'purityChain': return `Climb a ${c.n}-step Purity chain`;
    case 'bigHit': return `Deal ${c.n.toLocaleString('en-US')}+ damage in one match`;
    case 'surgeSets': return c.n === 1 ? 'Make a match during a Trait Surge' : `Make ${c.n} matches during Trait Surges`;
    case 'colorSets': {
      const colorName = formatColorName(c.color).toLowerCase();
      return `Make ${plural(c.n, `all-${colorName} match`, `all-${colorName} matches`)}`;
    }
    case 'shapeSets': {
      const shapeName = formatShapeName(c.shape).toLowerCase();
      return c.consecutive
        ? `Make ${plural(c.n, `all-${shapeName} match`, `all-${shapeName} matches`)} in a row`
        : `Make ${plural(c.n, `all-${shapeName} match`, `all-${shapeName} matches`)}`;
    }
    case 'sameColorSets': return `Make ${plural(c.n, 'single-color match', 'single-color matches')}`;
    case 'diffNumberSets': return `Make ${plural(c.n, 'Ascending Match (1-2-3)', 'Ascending Matches (1-2-3)')}`;
    case 'allDiffSets': return `Make ${plural(c.n, 'All Unique Match', 'All Unique Matches')}`;
    case 'pinatas': return `Match ${plural(c.n, 'Piñata')}`;
    case 'parries': return `Land ${plural(c.n, 'Parry', 'Parries')}`;
    case 'perfectParries': return `Land ${plural(c.n, 'Perfect Parry', 'Perfect Parries')}`;
    case 'cardsBurned': return `Burn ${plural(c.n, 'card')}`;
    case 'lasers': return `Trigger ${plural(c.n, 'Laser')}`;
    case 'ricochets': return `Trigger ${plural(c.n, 'Ricochet')}`;
    case 'echoes': return `Trigger ${plural(c.n, 'Echo Set')}`;
    case 'linksDestroyed': return `Break ${plural(c.n, 'Linked card')}`;
    case 'slotPowerAdded': return `Add +${c.n} Board-Slot Power`;
    case 'holoCards': return `Match ${plural(c.n, 'Holo card')}`;
    case 'goldCards': return `Match ${plural(c.n, 'Gold card')}`;
    case 'stickyBroken': return `Break ${plural(c.n, 'Sticky or Piñata card')}`;
    case 'doubledTriggers': return `Double ${plural(c.n, 'weapon trigger')}`;
    case 'timeGained': return `Gain ${c.n}+ seconds of bonus time`;
    case 'boardSizeReach': return `Expand the board to ${c.n}+ cards`;
    case 'oneDiffSets': return `Make ${plural(c.n, '1-trait-different match', '1-trait-different matches')}`;
    case 'sameNumberSets': return `Make ${plural(c.n, 'Same-Number match', 'Same-Number matches')}`;
    case 'sameShapeSets': return `Make ${plural(c.n, 'Same-Shape match', 'Same-Shape matches')}`;
    case 'quickSets': return `Make ${plural(c.n, 'quick match', 'quick matches')}`;
    case 'noHints': return 'Win without using a single Hint';
    case 'maxOverkill': return `Finish with ${c.n.toLocaleString('en-US')}+ Overkill damage`;
    case 'maxSimultaneousEvos': return `Have ${c.n} Weapon Evolutions active at once`;
    case 'maxCardsDestroyedInSet': return `Destroy ${c.n}+ cards in a single match`;
    case 'sameRowSets': return `Make ${plural(c.n, 'single-row or column match', 'single-row or column matches')}`;
    case 'colorSweep': return 'Make an All-Orange, All-Blue, and All-Pink match';
    case 'shapeSweep': return 'Make an All-Circle, All-Triangle, and All-Bolt match';
    case 'patientSets': return `Make ${plural(c.n, 'patient match (5s+ pause)', 'patient matches (5s+ pause)')}`;
    case 'speedClear': return `Win in under ${c.seconds} seconds`;
  }
};

export const describeChallenge = (level: LevelDef): string =>
  describeChallengeDef(level.challenge, level);

export const PRESERVATION_CHALLENGE_KINDS: ReadonlySet<ChallengeDef['kind']> = new Set([
  'noMistakes', 'fullHearts', 'movesLeft', 'timeLeft', 'hintsLeft', 'noHints', 'speedClear',
]);

export const isPreservationChallenge = (c?: ChallengeDef | null): boolean =>
  Boolean(c && PRESERVATION_CHALLENGE_KINDS.has(c.kind));

export interface ChallengeProgress {
  text: string;
  met: boolean;
  /** Can no longer be achieved this run */
  failed: boolean;
  /** True when the objective starts met and must be preserved until victory (never dismiss mid-fight). */
  isPreservation?: boolean;
}

/** Live count toward a "do this n times" challenge, or null for pass/fail ones. */
export const challengeCount = (run: RunState, c: ChallengeDef): number | null => {
  const s = run.roundStats;
  const fm = run.fightMetrics;
  switch (c.kind) {
    case 'rainbows': return fm?.rainbows ?? s.allDifferentMatches;
    case 'streak': return s.maxStreak;
    case 'useHints': return s.hintsUsed;
    case 'evolutions': return run.evolutionsTriggered;
    case 'distinctEvolutions': return fm?.distinctWeaponsEvolved ?? 0;
    case 'defuseTraps': return run.trapsDefused;
    case 'comboReach': return run.maxCombo;
    case 'bonusCards': return run.bonusCardsMatched;
    case 'explosions': return Math.max(run.explosionsTriggered, fm?.blasts ?? 0);
    case 'purityChain': return run.maxPurityChain;
    case 'bigHit': return run.biggestHit;
    case 'surgeSets': return run.surge?.sets ?? 0;
    case 'colorSets': return run.colorSets[c.color];
    case 'shapeSets': return c.consecutive ? (run.maxShapeSetStreak?.[c.shape] ?? 0) : (run.shapeSets?.[c.shape] ?? 0);
    case 'sameColorSets': return s.allSameColorMatches;
    case 'diffNumberSets': return fm?.numberTriadSets ?? 0;
    case 'allDiffSets': return s.allDifferentMatches;
    case 'pinatas': return Math.max(run.pinatasMatched ?? 0, fm?.pinatasBroken ?? 0);
    case 'parries': return Math.max(run.parriesLanded ?? 0, fm?.parries ?? 0);
    case 'perfectParries': return Math.max(run.perfectParriesLanded ?? 0, fm?.perfectParries ?? 0);
    case 'cardsBurned': return Math.max(fm?.cardsBurned ?? 0, fm?.burns ?? 0);
    case 'lasers': return fm?.lasers ?? 0;
    case 'ricochets': return fm?.ricochets ?? 0;
    case 'echoes': return fm?.echoes ?? 0;
    case 'linksDestroyed': return fm?.linksDestroyed ?? 0;
    case 'slotPowerAdded': return Math.round(fm?.slotPowerAdded ?? 0);
    case 'holoCards': return fm?.holoCards ?? 0;
    case 'goldCards': return fm?.goldCards ?? 0;
    case 'stickyBroken': return Math.max(fm?.stickyBroken ?? 0, (fm?.pinatasBroken ?? 0) + (fm?.stickyBroken ?? 0));
    case 'doubledTriggers': return fm?.doubledTriggers ?? 0;
    case 'timeGained': return Math.floor(fm?.timeGainedSec ?? 0);
    case 'boardSizeReach': return Math.max(fm?.maxBoardSize ?? 0, run.board.length);
    case 'oneDiffSets': return fm?.oneDiffSets ?? 0;
    case 'sameNumberSets': return fm?.synergy?.number_same ?? 0;
    case 'sameShapeSets': return fm?.sameShapeSets ?? 0;
    case 'quickSets': return fm?.quickSets ?? 0;
    case 'maxOverkill': return Math.round(fm?.maxOverkill ?? run.overkillDamage ?? 0);
    case 'maxSimultaneousEvos': return fm?.maxSimultaneousEvos ?? 0;
    case 'maxCardsDestroyedInSet': return fm?.maxCardsDestroyedInSet ?? 0;
    case 'sameRowSets': return fm?.sameRowSets ?? 0;
    case 'patientSets': return fm?.patientSets ?? 0;
    case 'colorSweep':
      return (
        (run.colorSets.red >= 1 ? 1 : 0) +
        (run.colorSets.green >= 1 ? 1 : 0) +
        (run.colorSets.purple >= 1 ? 1 : 0)
      );
    case 'shapeSweep':
      return (
        ((run.shapeSets?.oval ?? 0) >= 1 ? 1 : 0) +
        ((run.shapeSets?.diamond ?? 0) >= 1 ? 1 : 0) +
        ((run.shapeSets?.squiggle ?? 0) >= 1 ? 1 : 0)
      );
    default: return null;
  }
};

/** Evaluate progress for any specific ChallengeDef against a live or finished RunState. */
export const evaluateChallenge = (run: RunState, c: ChallengeDef): ChallengeProgress => {
  const s = run.roundStats;
  const text = describeChallengeDef(c, run.level);
  switch (c.kind) {
    case 'noMistakes': return { text, met: run.mistakes === 0, failed: run.mistakes > 0, isPreservation: true };
    case 'fullHearts': return { text, met: s.damageReceived === 0, failed: s.damageReceived > 0, isPreservation: true };
    case 'movesLeft': return { text, met: (run.movesLeft ?? 0) >= c.n, failed: (run.movesLeft ?? 0) < c.n, isPreservation: true };
    case 'timeLeft': return { text, met: (run.timeLeft ?? 0) >= c.n, failed: (run.timeLeft ?? 0) < c.n, isPreservation: true };
    case 'hintsLeft': return { text, met: run.stats.hints >= c.n, failed: run.stats.hints < c.n, isPreservation: true };
    case 'noHints': return { text, met: s.hintsUsed === 0, failed: s.hintsUsed > 0, isPreservation: true };
    case 'speedClear': {
      const elapsedSec = run.elapsedMs / 1000;
      return { text, met: elapsedSec <= c.seconds, failed: elapsedSec > c.seconds, isPreservation: true };
    }
    case 'colorSweep': {
      const done = challengeCount(run, c) ?? 0;
      return { text: `${text} (${done}/3)`, met: done >= 3, failed: false, isPreservation: false };
    }
    case 'shapeSweep': {
      const done = challengeCount(run, c) ?? 0;
      return { text: `${text} (${done}/3)`, met: done >= 3, failed: false, isPreservation: false };
    }
    case 'enemy': return { text, met: run.foe.checkDefeatCondition(s), failed: false, isPreservation: false };
    case 'streak': return { text: `${text} (best ${s.maxStreak}/${c.n})`, met: s.maxStreak >= c.n, failed: false, isPreservation: false };
    case 'bigHit': return { text: `${text} (best ${Math.round(run.biggestHit).toLocaleString('en-US')})`, met: run.biggestHit >= c.n, failed: false, isPreservation: false };
    case 'maxOverkill': {
      const best = challengeCount(run, c) ?? 0;
      return { text: `${text} (best ${best.toLocaleString('en-US')})`, met: best >= c.n, failed: false, isPreservation: false };
    }
    default: {
      const count = challengeCount(run, c) ?? 0;
      const target = 'n' in c ? c.n : 1;
      return { text: `${text} (${Math.min(count, target)}/${target})`, met: count >= target, failed: false, isPreservation: false };
    }
  }
};

export const challengeProgress = (run: RunState): ChallengeProgress =>
  evaluateChallenge(run, run.level.challenge);

// ─── Structured Level Optional Challenges (1–5★) ─────────────────────────────

export interface EvaluatedLevelChallenge {
  challenge: LevelChallengeDef;
  /** True when active in this run (all `always_on` + any toggled-ON `toggle` challenges) */
  active: boolean;
  /** True when the challenge criteria are satisfied (note: winning the Main Objective is also required to claim stars) */
  met: boolean;
  /** True when the challenge can no longer be completed in this run */
  failed: boolean;
  /** True when the challenge starts met and must be preserved until victory (never auto-dismissed mid-fight) */
  isPreservation: boolean;
  /** Compact progress text (e.g. `"3/8"`, `"Best 142/300"`, `"ACTIVE"`, `"OFF"`) */
  statusText: string;
  /** Full progress description for HUD & Inspector */
  progressText: string;
}

/** Evaluate a single structured Optional Challenge (`always_on` or `toggle`) on a live or finished run. */
export const evaluateLevelChallenge = (
  run: RunState,
  ch: LevelChallengeDef
): EvaluatedLevelChallenge => {
  const isGuidedIntro = run.level.mainObjective?.kind === 'guided_intro' || run.level.id === '1-1';
  if (ch.mode === 'toggle') {
    const active = !run.tailwindActive && Boolean(run.activeChallengeIds?.includes(ch.id));
    if (!active) {
      return {
        challenge: ch,
        active: false,
        met: false,
        failed: false,
        isPreservation: ch.condition ? isPreservationChallenge(ch.condition) : true,
        statusText: 'OFF',
        progressText: `${ch.title} — Off (turn on in Briefing for +${ch.stars}★)`,
      };
    }
    if (ch.condition) {
      const evalCond = evaluateChallenge(run, ch.condition);
      const count = challengeCount(run, ch.condition);
      const frac = count !== null && 'n' in ch.condition ? `${Math.min(count, ch.condition.n)}/${ch.condition.n}` : '';
      return {
        challenge: ch,
        active: true,
        met: evalCond.met,
        failed: evalCond.failed,
        isPreservation: Boolean(evalCond.isPreservation),
        statusText: evalCond.met ? 'READY' : evalCond.failed ? 'MISSED' : frac || 'ACTIVE',
        progressText: evalCond.text,
      };
    }
    // Pure difficulty modifier: met as soon as the player wins the fight!
    return {
      challenge: ch,
      active: true,
      met: true,
      failed: false,
      isPreservation: true,
      statusText: run.status === 'won' ? 'DONE' : 'ACTIVE',
      progressText: `${ch.title} active — defeat the enemy for +${ch.stars}★`,
    };
  }

  // Always-on challenge
  if (isGuidedIntro && run.status === 'won') {
    return {
      challenge: ch,
      active: true,
      met: true,
      failed: false,
      isPreservation: false,
      statusText: 'DONE',
      progressText: ch.description,
    };
  }
  if (!ch.condition) {
    return {
      challenge: ch,
      active: true,
      met: run.status === 'won',
      failed: false,
      isPreservation: false,
      statusText: run.status === 'won' ? 'DONE' : 'ACTIVE',
      progressText: ch.description,
    };
  }

  const evalCond = evaluateChallenge(run, ch.condition);
  const count = challengeCount(run, ch.condition);
  let statusText = '';
  if (evalCond.met) {
    statusText = 'DONE';
  } else if (evalCond.failed) {
    statusText = 'MISSED';
  } else if (ch.condition.kind === 'bigHit') {
    statusText = `${Math.round(run.biggestHit).toLocaleString('en-US')}/${ch.condition.n.toLocaleString('en-US')}`;
  } else if (ch.condition.kind === 'maxOverkill') {
    statusText = `${Math.round(count ?? 0).toLocaleString('en-US')}/${ch.condition.n.toLocaleString('en-US')}`;
  } else if (ch.condition.kind === 'colorSweep' || ch.condition.kind === 'shapeSweep') {
    statusText = `${Math.min(count ?? 0, 3)}/3`;
  } else if (ch.condition.kind === 'speedClear') {
    statusText = `${Math.floor(run.elapsedMs / 1000)}s / ${ch.condition.seconds}s`;
  } else if (count !== null && 'n' in ch.condition) {
    statusText = `${Math.min(count, ch.condition.n)}/${ch.condition.n}`;
  } else if (ch.condition.kind === 'timeLeft' && run.timeLeft !== null) {
    statusText = `${Math.max(0, Math.floor(run.timeLeft))}s / ${ch.condition.n}s`;
  }

  return {
    challenge: ch,
    active: true,
    met: evalCond.met,
    failed: evalCond.failed,
    isPreservation: Boolean(evalCond.isPreservation),
    statusText,
    progressText: evalCond.text,
  };
};

/** Evaluate every Optional Challenge defined on `run.level`. */
export const evaluateLevelChallenges = (run: RunState): EvaluatedLevelChallenge[] =>
  levelChallengesOf(run.level).map(ch => evaluateLevelChallenge(run, ch));

/** IDs of Optional Challenges earned on victory (empty on defeat or while Friendly Tailwind is ON). */
export const computeRunCompletedChallengeIds = (run: RunState): string[] => {
  if (run.status !== 'won') return [];
  if (run.tailwindActive || run.relief?.starCap === 0) return [];
  const list = evaluateLevelChallenges(run);
  return list.filter(e => e.active && e.met).map(e => e.challenge.id);
};

/** Total stars earned from Optional Challenges in this specific run. */
export const computeRunEarnedStars = (run: RunState): number => {
  if (run.status !== 'won') return 0;
  if (run.tailwindActive || run.relief?.starCap === 0) return 0;
  const completedIds = new Set(run.completedChallengeIds ?? computeRunCompletedChallengeIds(run));
  let total = 0;
  for (const ch of levelChallengesOf(run.level)) {
    if (completedIds.has(ch.id)) total += ch.stars;
  }
  return total;
};

/** Backwards-compatible summary strings for a level's objectives (Main Objective + first two challenges). */
export const starGoals = (level: LevelDef, foeName: string): [string, string, string] => {
  const main = describeMainObjective(level, foeName);
  const challenges = levelChallengesOf(level);
  return [
    main,
    challenges[0]?.description ?? describeChallenge(level),
    challenges[1]?.description ?? challenges[0]?.description ?? describeChallenge(level),
  ];
};

export interface OutcomeChallengeRow {
  key: string;
  kind: 'main' | 'challenge';
  /** Star reward (`0` for Main Objective, `1..5` for Optional Challenges) */
  stars: number;
  mode?: LevelChallengeDef['mode'];
  title: string;
  description: string;
  /** True when completed in THIS run (or previously completed when `alreadyEarned` is true) */
  earned: boolean;
  /** True when earned for the FIRST time in this run */
  newlyEarned: boolean;
  /** True when previously earned before this run */
  alreadyEarned: boolean;
  /** True when a toggleable challenge was left OFF this run */
  turnedOff: boolean;
  /** Short status / progress text (e.g. `"3/8"`, `"OFF"`, `"CLEARED!"`) */
  reason: string;
}

/**
 * Full post-battle breakdown:
 *  - Row 0: Main Objective (`Defeat [Enemy]`)
 *  - Following rows: Every Optional Challenge (Always-On & Toggleable, 1–5★ each)
 */
export const explainRunOutcome = (
  level: LevelDef,
  run: RunState,
  previouslyCompletedIds: readonly string[] = []
): OutcomeChallengeRow[] => {
  const won = run.status === 'won';
  const lostHearts = run.hearts !== null && run.hearts <= 0;
  const hpLeft = Math.max(1, Math.ceil(run.foeHp));
  const prevSet = new Set(previouslyCompletedIds);

  const mainReason = won
    ? 'Cleared!'
    : lostHearts
      ? 'Ran out of Hearts'
      : run.timeLeft !== null && run.timeLeft <= 0
        ? `Time up (${hpLeft.toLocaleString('en-US')} HP left)`
        : run.movesLeft !== null && run.movesLeft <= 0
          ? `Out of matches (${hpLeft.toLocaleString('en-US')} HP left)`
          : `${hpLeft.toLocaleString('en-US')} HP left`;

  const rows: OutcomeChallengeRow[] = [
    {
      key: 'main-objective',
      kind: 'main',
      stars: 0,
      title: 'Main Objective',
      description: describeMainObjective(level, run.foeName),
      earned: won,
      newlyEarned: won,
      alreadyEarned: false,
      turnedOff: false,
      reason: mainReason,
    },
  ];

  const evals = evaluateLevelChallenges(run);
  const tailwindBlocked = Boolean(run.tailwindActive || run.relief?.starCap === 0);

  for (const ev of evals) {
    const { challenge: ch } = ev;
    const alreadyEarned = prevSet.has(ch.id);
    const turnedOff = ch.mode === 'toggle' && !ev.active;
    const earnedNow = won && !tailwindBlocked && ev.active && ev.met;
    const newlyEarned = earnedNow && !alreadyEarned;

    let reason = '';
    if (earnedNow) {
      reason = newlyEarned ? `+${ch.stars}★` : 'Done';
    } else if (alreadyEarned) {
      reason = 'Already won';
    } else if (tailwindBlocked) {
      reason = 'Tailwind ON';
    } else if (turnedOff) {
      reason = 'Turn on in Briefing';
    } else if (!won && ev.met) {
      reason = `Met — also defeat ${run.foeName}`;
    } else if (ev.statusText && ev.statusText !== 'ACTIVE') {
      reason = ev.statusText;
    } else if (ch.condition?.kind === 'timeLeft' && run.timeLeft !== null) {
      reason = `${formatRemainingTimeLeft(run.timeLeft)}`;
    } else {
      reason = 'Missed';
    }

    rows.push({
      key: ch.id,
      kind: 'challenge',
      stars: ch.stars,
      mode: ch.mode,
      title: ch.title,
      description: ch.description,
      earned: earnedNow || alreadyEarned,
      newlyEarned,
      alreadyEarned,
      turnedOff,
      reason,
    });
  }

  return rows;
};

export interface StarCheckRow {
  star: 1 | 2 | 3;
  earned: boolean;
  goal: string;
  /** Plain-English reason why the player hit or missed this goal */
  reason: string;
}

/** Legacy 3-row adapter preserved for tests/callers expecting StarCheckRow tuple. */
export const explainStarBreakdown = (
  level: LevelDef,
  run: RunState,
  stars: number
): [StarCheckRow, StarCheckRow, StarCheckRow] => {
  const goals = starGoals(level, run.foeName);
  const won = run.status === 'won';
  const knockedOut = won && run.endReason === 'defeated';
  const hpLeft = Math.max(1, Math.ceil(run.foeHp));

  const explainDef = (c: ChallengeDef, met: boolean): string => {
    if (c.kind === 'bigHit') {
      const best = Math.round(run.biggestHit);
      return met ? `Best hit ${best}!` : `Best hit ${best} (needed ${c.n}+)`;
    }
    if (c.kind === 'timeLeft') {
      const left = Math.max(0, Math.ceil(run.timeLeft ?? 0));
      return met ? `${left}s left!` : `${left}s left (needed ${c.n}s+)`;
    }
    if (c.kind === 'movesLeft') {
      const left = Math.max(0, run.movesLeft ?? 0);
      return met ? `${left} matches left!` : `${left} left (needed ${c.n}+)`;
    }
    if (c.kind === 'noMistakes') {
      return met ? 'Zero mistakes!' : `${run.mistakes} mistake${run.mistakes === 1 ? '' : 's'}`;
    }
    if (c.kind === 'fullHearts') {
      return met ? 'Full Hearts!' : `${run.hearts ?? 0}/${run.maxHearts ?? 0} Hearts left`;
    }
    const cnt = challengeCount(run, c);
    if (cnt !== null && 'n' in c) {
      return met ? `${cnt}/${c.n}!` : `${cnt}/${c.n}`;
    }
    return met ? 'Done!' : 'Missed';
  };

  if (level.starRule?.kind === 'goals') {
    const s2 = evaluateChallenge(run, level.starRule.star2);
    const s3 = evaluateChallenge(run, level.starRule.star3);
    return [
      {
        star: 1,
        earned: stars >= 1 || knockedOut,
        goal: describeMainObjective(level, run.foeName),
        reason: knockedOut ? 'Cleared!' : `${hpLeft} HP left`,
      },
      {
        star: 2,
        earned: s2.met && (stars >= 2 || knockedOut),
        goal: describeChallengeDef(level.starRule.star2),
        reason: explainDef(level.starRule.star2, s2.met),
      },
      {
        star: 3,
        earned: s3.met && (stars >= 3 || knockedOut),
        goal: describeChallengeDef(level.starRule.star3),
        reason: explainDef(level.starRule.star3, s3.met),
      },
    ];
  }

  const chEval = evaluateChallenge(run, level.challenge);
  const star1Earned = stars >= 1 || won;
  const star2Earned = stars >= 2 || knockedOut;
  const star3Earned = stars >= 3 || (knockedOut && chEval.met);
  return [
    {
      star: 1,
      earned: star1Earned,
      goal: goals[0],
      reason: star1Earned ? 'Cleared!' : `${hpLeft} HP left`,
    },
    {
      star: 2,
      earned: star2Earned,
      goal: `Defeat ${run.foeName}`,
      reason: star2Earned ? 'Knocked out!' : `${hpLeft} HP left`,
    },
    {
      star: 3,
      earned: star3Earned,
      goal: describeChallengeDef(level.challenge),
      reason: explainDef(level.challenge, chEval.met),
    },
  ];
};
