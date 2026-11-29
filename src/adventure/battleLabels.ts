/**
 * Plain-English battle numbering & opponent labels shared across Map, Preview,
 * Home, and Results so players never misread "1-2" as "1 through 2".
 */

const MAIN_LEVEL_RE = /^(\d+)-(\d+)$/;
const PRACTICE_LEVEL_RE = /^(\d+)-\d+D$/;
const BONUS_LEVEL_RE = /^(\d+)-\d+[A-Z]\d*$/;

/** Full battle heading (e.g. "World 1 · Battle 2", "Practice Arena", "World 1 · Bonus Battle"). */
export const formatBattleTitle = (levelId: string): string => {
  if (PRACTICE_LEVEL_RE.test(levelId)) return 'Practice Arena';
  const main = MAIN_LEVEL_RE.exec(levelId);
  if (main) return `World ${main[1]} · Battle ${main[2]}`;
  const bonus = BONUS_LEVEL_RE.exec(levelId);
  if (bonus) return `World ${bonus[1]} · Bonus Battle`;
  return levelId;
};

/** Compact battle label (e.g. "Battle 2", "Practice", "Bonus Battle"). */
export const formatBattleShort = (levelId: string): string => {
  if (PRACTICE_LEVEL_RE.test(levelId)) return 'Practice';
  const main = MAIN_LEVEL_RE.exec(levelId);
  if (main) return `Battle ${main[2]}`;
  if (BONUS_LEVEL_RE.test(levelId)) return 'Bonus Battle';
  return levelId;
};

/** Opponent subtitle (e.g. "vs Prickle", or "Practice · Training Dummy" in practice arena). */
export const formatVsFoe = (foeName: string, isPractice = false): string =>
  isPractice ? `Practice · ${foeName}` : `vs ${foeName}`;

/** Short map-node badge (e.g. "2", "Practice", "Bonus"). */
export const formatNodeBadge = (levelId: string): string => {
  if (PRACTICE_LEVEL_RE.test(levelId)) return 'Practice';
  const main = MAIN_LEVEL_RE.exec(levelId);
  if (main) return main[2];
  if (BONUS_LEVEL_RE.test(levelId)) return 'Bonus';
  return levelId;
};
