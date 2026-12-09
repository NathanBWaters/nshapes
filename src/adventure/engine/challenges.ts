/** ★★★ challenge descriptions, live progress, and checks. */
import type { ChallengeDef, LevelDef, RunState } from '../types';
import { levelDefeatCondition } from '../data/foes';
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
    case 'noGrace': return 'Win without using a Grace';
    case 'hintsLeft': return `Win with ${c.n}+ hints unused`;
    case 'enemy': return (level ? levelDefeatCondition(level) : undefined) ?? 'Defeat the enemy';
    case 'useHints': return `Use ${plural(c.n, 'hint')}`;
    case 'graceSaves': return `Get saved by ${plural(c.n, 'Grace')}`;
    case 'evolutions': return c.n === 1 ? 'Trigger an Evolution' : `Trigger ${c.n} Evolutions`;
    case 'defuseTraps': return `Defuse ${plural(c.n, 'trap')}`;
    case 'comboReach': return `Chain a ${c.n}-match combo`;
    case 'bonusCards': return `Match ${plural(c.n, 'power or gold card')}`;
    case 'explosions': return `Trigger ${plural(c.n, 'explosion')}`;
    case 'purityChain': return `Climb a ${c.n}-step Purity chain`;
    case 'bigHit': return `Deal ${c.n}+ damage in one match`;
    case 'surgeSets': return c.n === 1 ? 'Make a match during a Shading Surge' : `Make ${c.n} matches during Shading Surges`;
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
  }
};

export const describeChallenge = (level: LevelDef): string =>
  describeChallengeDef(level.challenge, level);

export interface ChallengeProgress {
  text: string;
  met: boolean;
  /** Can no longer be achieved this run */
  failed: boolean;
}

/** Live count toward a "do this n times" challenge, or null for pass/fail ones. */
export const challengeCount = (run: RunState, c: ChallengeDef): number | null => {
  const s = run.roundStats;
  switch (c.kind) {
    case 'rainbows': return run.fightMetrics?.rainbows ?? s.allDifferentMatches;
    case 'streak': return s.maxStreak;
    case 'useHints': return s.hintsUsed;
    case 'graceSaves': return s.gracesUsed;
    case 'evolutions': return run.evolutionsTriggered;
    case 'defuseTraps': return run.trapsDefused;
    case 'comboReach': return run.maxCombo;
    case 'bonusCards': return run.bonusCardsMatched;
    case 'explosions': return run.explosionsTriggered;
    case 'purityChain': return run.maxPurityChain;
    case 'bigHit': return run.biggestHit;
    case 'surgeSets': return run.surge?.sets ?? 0;
    case 'colorSets': return run.colorSets[c.color];
    case 'shapeSets': return c.consecutive ? (run.maxShapeSetStreak?.[c.shape] ?? 0) : (run.shapeSets?.[c.shape] ?? 0);
    case 'sameColorSets': return s.allSameColorMatches;
    case 'diffNumberSets': return run.fightMetrics?.numberTriadSets ?? 0;
    case 'allDiffSets': return s.allDifferentMatches;
    case 'pinatas': return Math.max(run.pinatasMatched ?? 0, run.fightMetrics?.pinatasBroken ?? 0);
    default: return null;
  }
};

/** Evaluate progress for any specific ChallengeDef against a live or finished RunState. */
export const evaluateChallenge = (run: RunState, c: ChallengeDef): ChallengeProgress => {
  const s = run.roundStats;
  const text = describeChallengeDef(c, run.level);
  switch (c.kind) {
    case 'noMistakes': return { text, met: run.mistakes === 0, failed: run.mistakes > 0 };
    case 'fullHearts': return { text, met: s.damageReceived === 0, failed: s.damageReceived > 0 };
    case 'movesLeft': return { text, met: (run.movesLeft ?? 0) >= c.n, failed: (run.movesLeft ?? 0) < c.n };
    case 'timeLeft': return { text, met: (run.timeLeft ?? 0) >= c.n, failed: (run.timeLeft ?? 0) < c.n };
    case 'noGrace': return { text, met: s.gracesUsed === 0, failed: s.gracesUsed > 0 };
    case 'hintsLeft': return { text, met: run.stats.hints >= c.n, failed: run.stats.hints < c.n };
    case 'enemy': return { text, met: run.foe.checkDefeatCondition(s), failed: false };
    case 'streak': return { text: `${text} (best ${s.maxStreak}/${c.n})`, met: s.maxStreak >= c.n, failed: false };
    case 'bigHit': return { text: `${text} (best ${run.biggestHit})`, met: run.biggestHit >= c.n, failed: false };
    default: {
      const count = challengeCount(run, c) ?? 0;
      return { text: `${text} (${Math.min(count, c.n)}/${c.n})`, met: count >= c.n, failed: false };
    }
  }
};

export const challengeProgress = (run: RunState): ChallengeProgress =>
  evaluateChallenge(run, run.level.challenge);

/** The three star goals for a level, in plain words (preview + results). */
export const starGoals = (level: LevelDef, foeName: string): [string, string, string] => {
  const rule = level.starRule;
  if (rule?.kind === 'accuracy') {
    if (rule.alwaysThreeStars) {
      return [
        'Match by Color & Shape',
        'Combine Color & Shape',
        `Knock out ${foeName} with Blast Powder`,
      ];
    }
    const mistakes = (n: number) => plural(n, 'mistake');
    return [
      `Beat ${foeName}`,
      `At most ${mistakes(rule.twoStarMax)}`,
      rule.threeStarMax === 0 ? 'Zero mistakes' : `At most ${mistakes(rule.threeStarMax)}`,
    ];
  }
  const target = level.foes.length > 1 ? `all ${level.foes.length} waves` : foeName;
  if (rule?.kind === 'goals') {
    return [
      `Beat ${target}`,
      describeChallengeDef(rule.star2, level),
      describeChallengeDef(rule.star3, level),
    ];
  }
  const survive = level.rules.timer
    ? `Survive ${level.rules.timer}s`
    : level.rules.moves
      ? `Finish all ${level.rules.moves} matches`
      : level.rules.sandbox
        ? 'Free practice'
        : `Beat ${target}`;
  return [survive, `Knock out ${target}`, `${describeChallenge(level)}`];
};

export interface StarCheckRow {
  star: 1 | 2 | 3;
  earned: boolean;
  goal: string;
  /** Plain-English reason why the player hit or missed this star */
  reason: string;
}

/** Post-battle checklist explaining why each star (★, ★★, ★★★) was or was not earned. */
export const explainStarBreakdown = (level: LevelDef, run: RunState, stars: number): [StarCheckRow, StarCheckRow, StarCheckRow] => {
  const goals = starGoals(level, run.foeName);
  const rule = level.starRule;
  if (rule?.kind === 'accuracy') {
    if (rule.alwaysThreeStars) {
      return [
        { star: 1, earned: stars >= 1, goal: goals[0], reason: stars >= 1 ? `${run.matches} matches!` : 'Stopped early' },
        { star: 2, earned: stars >= 2, goal: goals[1], reason: stars >= 2 ? 'Mastered!' : 'Stopped early' },
        { star: 3, earned: stars >= 3, goal: goals[2], reason: stars >= 3 ? 'Boom!' : 'Stopped early' },
      ];
    }
    const m = run.mistakes;
    const mText = `${m} mistake${m === 1 ? '' : 's'}`;
    return [
      {
        star: 1,
        earned: stars >= 1,
        goal: goals[0],
        reason: stars >= 1 ? `${run.matches} matches!` : 'Stopped early',
      },
      {
        star: 2,
        earned: stars >= 2,
        goal: goals[1],
        reason: stars >= 2 ? mText : `${mText} (max ${rule.twoStarMax})`,
      },
      {
        star: 3,
        earned: stars >= 3,
        goal: goals[2],
        reason: stars >= 3 ? (m === 0 ? 'Flawless!' : mText) : `${mText} (max ${rule.threeStarMax})`,
      },
    ];
  }

  const shortGoalKindOf = (ch: ChallengeDef): string => {
    switch (ch.kind) {
      case 'allDiffSets': return 'All Unique Matches';
      case 'colorSets': return `all-${formatColorName(ch.color).toLowerCase()} matches`;
      case 'shapeSets': return `all-${formatShapeName(ch.shape).toLowerCase()} matches`;
      case 'sameColorSets': return 'single-color matches';
      case 'diffNumberSets': return 'Ascending Matches';
      case 'rainbows': return 'Rainbow Matches';
      case 'pinatas': return 'Piñatas';
      default: return 'done';
    }
  };

  const explainGoalStatus = (ch: ChallengeDef, met: boolean, defeated: boolean): string => {
    const s = run.roundStats;
    const count = challengeCount(run, ch);
    if (met && defeated) {
      if (ch.kind === 'bigHit') return `Best hit ${run.biggestHit}!`;
      if (count !== null && 'n' in ch) return `${count}/${ch.n} done!`;
      if (ch.kind === 'noMistakes') return '0 mistakes!';
      if (ch.kind === 'fullHearts') return 'No Hearts lost!';
      if (ch.kind === 'timeLeft' && run.timeLeft !== null) return `${formatRemainingTimeLeft(run.timeLeft)}!`;
      return 'Complete!';
    }
    if (met && !defeated) {
      return `Goal met — also knock out ${run.foeName}`;
    }
    switch (ch.kind) {
      case 'noMistakes': return `${run.mistakes} mistake${run.mistakes === 1 ? '' : 's'} (need 0)`;
      case 'fullHearts': return 'Lost a Heart';
      case 'movesLeft': return `${run.movesLeft ?? 0} left (need ${ch.n}+)`;
      case 'timeLeft': return `${Math.max(0, Math.floor(run.timeLeft ?? 0))}s left (need ${ch.n}s+)`;
      case 'noGrace': return `Used ${s.gracesUsed} Grace${s.gracesUsed === 1 ? '' : 's'}`;
      case 'hintsLeft': return `${run.stats.hints} unused (need ${ch.n}+)`;
      case 'bigHit': return `Best hit ${run.biggestHit} (need ${ch.n}+)`;
      case 'streak': return `Best ${s.maxStreak}/${ch.n} in a row`;
      case 'enemy': return 'Bonus goal missed';
      default: {
        const n = 'n' in ch ? ch.n : 0;
        return `${count ?? 0}/${n} ${shortGoalKindOf(ch)}`;
      }
    }
  };

  if (rule?.kind === 'goals') {
    const lostHearts = run.hearts !== null && run.hearts <= 0;
    const defeated = run.status === 'won' && run.endReason === 'defeated';
    const hpLeft = Math.max(1, Math.ceil(run.foeHp));
    const eval2 = evaluateChallenge(run, rule.star2);
    const eval3 = evaluateChallenge(run, rule.star3);
    const star1Reason = defeated
      ? 'Knocked out!'
      : lostHearts
        ? 'Ran out of Hearts'
        : `Knock out ${run.foeName} (${hpLeft} HP left)`;
    return [
      { star: 1, earned: defeated && stars >= 1, goal: goals[0], reason: star1Reason },
      { star: 2, earned: defeated && eval2.met, goal: goals[1], reason: explainGoalStatus(rule.star2, eval2.met, defeated) },
      { star: 3, earned: defeated && eval3.met, goal: goals[2], reason: explainGoalStatus(rule.star3, eval3.met, defeated) },
    ];
  }

  const s = run.roundStats;
  const c = level.challenge;
  const prog = challengeProgress(run);
  const count = challengeCount(run, c);
  const hpLeft = Math.max(1, Math.ceil(run.foeHp));

  const lostHearts = run.hearts !== null && run.hearts <= 0;
  const star1Reason =
    stars >= 1
      ? 'Cleared!'
      : lostHearts
        ? 'Ran out of Hearts'
        : run.movesLeft !== null && run.movesLeft <= 0
          ? 'Out of matches'
          : 'Not cleared';
  const star2Reason =
    stars >= 2
      ? 'Knocked out!'
      : lostHearts
        ? 'Ran out of Hearts'
        : `Knock out ${run.foeName} (${hpLeft} HP left)`;

  const shortGoalKind = (): string => shortGoalKindOf(c);

  let star3Reason = 'Complete!';
  if (stars >= 3) {
    if (c.kind === 'bigHit') star3Reason = `Best hit ${run.biggestHit}!`;
    else if (count !== null && 'n' in c) star3Reason = `${count}/${c.n} done!`;
    else if (c.kind === 'noMistakes') star3Reason = '0 mistakes!';
    else if (c.kind === 'fullHearts') star3Reason = 'No Hearts lost!';
    else if (c.kind === 'timeLeft' && run.timeLeft !== null) star3Reason = `${formatRemainingTimeLeft(run.timeLeft)}!`;
    else if (c.kind === 'enemy') star3Reason = 'Bonus goal met!';
  } else if (prog.met && stars < 2) {
    if (stars === 0) {
      star3Reason = 'Goal met, but ran out of Hearts';
    } else if (c.kind === 'bigHit') {
      star3Reason = `Best hit ${run.biggestHit} — also knock out ${run.foeName} for ★★★`;
    } else if (count !== null && 'n' in c) {
      star3Reason = `${Math.min(count, c.n)}/${c.n} ${shortGoalKind()} — also knock out ${run.foeName} for ★★★`;
    } else {
      star3Reason = `Goal met — also knock out ${run.foeName} for ★★★`;
    }
  } else {
    switch (c.kind) {
      case 'noMistakes':
        star3Reason = `${run.mistakes} mistake${run.mistakes === 1 ? '' : 's'} (need 0)`;
        break;
      case 'fullHearts':
        star3Reason = 'Lost a Heart';
        break;
      case 'movesLeft':
        star3Reason = `${run.movesLeft ?? 0} left (need ${c.n}+)`;
        break;
      case 'timeLeft':
        star3Reason = `${Math.max(0, Math.floor(run.timeLeft ?? 0))}s left (need ${c.n}s+)`;
        break;
      case 'noGrace':
        star3Reason = `Used ${s.gracesUsed} Grace${s.gracesUsed === 1 ? '' : 's'}`;
        break;
      case 'hintsLeft':
        star3Reason = `${run.stats.hints} unused (need ${c.n}+)`;
        break;
      case 'bigHit':
        star3Reason = `Best hit ${run.biggestHit} (need ${c.n}+)`;
        break;
      case 'streak':
        star3Reason = `Best ${s.maxStreak}/${c.n} in a row`;
        break;
      case 'enemy':
        star3Reason = 'Bonus goal missed';
        break;
      default: {
        const n = 'n' in c ? c.n : 0;
        star3Reason = `${count ?? 0}/${n} ${shortGoalKind()}`;
        break;
      }
    }
  }

  return [
    { star: 1, earned: stars >= 1, goal: goals[0], reason: star1Reason },
    { star: 2, earned: stars >= 2, goal: goals[1], reason: star2Reason },
    { star: 3, earned: stars >= 3, goal: `${goals[2]} + Knock Out`, reason: star3Reason },
  ];
};
