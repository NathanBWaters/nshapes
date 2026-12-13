/** Plain-English battle numbering & opponent labels shared across Map, Preview, Home, and Results. */

const MAIN_RE = /^(\d+)-(\d+)$/;
const FORK_RE = /^5-5([BC])$/;
const PRACTICE_RE = /^(\d+)-\d+D$/;
const BONUS_RE = /^(\d+)-\d+[A-Z]\d*$/;

export const formatBattleTitle = (levelId: string): string => {
  if (PRACTICE_RE.test(levelId)) return 'Practice Arena';
  const fork = FORK_RE.exec(levelId);
  if (fork) return `World 5 · Battle 5${fork[1]}`;
  const main = MAIN_RE.exec(levelId);
  if (main) return `World ${main[1]} · Battle ${main[2]}`;
  const bonus = BONUS_RE.exec(levelId);
  return bonus ? `World ${bonus[1]} · Bonus Battle` : levelId;
};

export const formatBattleShort = (levelId: string): string => {
  if (PRACTICE_RE.test(levelId)) return 'Practice';
  const fork = FORK_RE.exec(levelId);
  if (fork) return `Battle 5${fork[1]}`;
  const main = MAIN_RE.exec(levelId);
  if (main) return `Battle ${main[2]}`;
  return BONUS_RE.test(levelId) ? 'Bonus Battle' : levelId;
};

export const formatVsFoe = (foeName: string, isPractice = false): string =>
  isPractice ? `Practice · ${foeName}` : `vs ${foeName}`;

export const formatNodeBadge = (levelId: string): string => {
  if (PRACTICE_RE.test(levelId)) return 'Practice';
  const fork = FORK_RE.exec(levelId);
  if (fork) return `5${fork[1]}`;
  const main = MAIN_RE.exec(levelId);
  if (main) return main[2];
  return BONUS_RE.test(levelId) ? 'Bonus' : levelId;
};
