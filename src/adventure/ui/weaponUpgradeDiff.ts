/** Read-only view-model helpers for exact weapon stat diffs across level upgrades. */
import type { Weapon } from '@/types';
import { type StatUnit } from '../data/weapons/schema';
import { MAX_WEAPON_LEVEL, count, formatStat, weaponStatLines } from '../data/weaponStats';

const clampLevel = (level: number) => Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(level) || 1));
const tidy = (n: number) => Math.round(n * 100) / 100;
const num = (n: number) => String(tidy(Math.round(n * 10) / 10));
const num2 = (n: number) => String(tidy(n));

export interface WeaponStatDelta {
  key: string; label: string; unit: StatUnit; whole: boolean;
  from: number; to: number; delta: number; maxValue: number;
  fromText: string; toText: string; deltaText: string;
}

export interface WeaponLevelDiff {
  fromLevel: number; toLevel: number; maxLevel: number;
  stats: WeaponStatDelta[];
  changes: WeaponStatDelta[];
  nextBreakpoint?: { level: number; changes: WeaponStatDelta[] };
}

export const formatStatDelta = (unit: StatUnit, delta: number): string => {
  const sign = delta >= 0 ? '+' : '−';
  const abs = tidy(Math.abs(delta));
  if (unit === '%') return `${sign}${num(abs)}%`;
  if (unit === 's') return `${sign}${num(abs)}s`;
  if (unit === 'dmg') return `${sign}${num(abs)} damage`;
  if (unit === '×') return `${sign}×${num2(abs)}`;
  return `${sign}${count(abs)}`;
};

type StatLine = ReturnType<typeof weaponStatLines>[number];

const buildDeltas = (base: readonly StatLine[], target: readonly StatLine[], max: readonly StatLine[]): WeaponStatDelta[] =>
  base.map((line, idx) => {
    const toLine = target[idx] ?? line;
    const maxLine = max[idx] ?? toLine;
    const delta = tidy(toLine.value - line.value);
    return {
      key: line.key, label: line.label, unit: line.unit, whole: line.whole === true,
      from: line.value, to: toLine.value, delta, maxValue: maxLine.value,
      fromText: formatStat(line.unit, line.value),
      toText: formatStat(line.unit, toLine.value),
      deltaText: formatStatDelta(line.unit, delta),
    };
  });

export const weaponLevelDiff = (
  w: Weapon,
  fromLevel: number,
  toLevel: number,
  tuning: Record<string, number> = {}
): WeaponLevelDiff => {
  const from = clampLevel(fromLevel);
  const to = clampLevel(toLevel);
  const fromLines = weaponStatLines(w, { level: from, tuning });
  const toLines = weaponStatLines(w, { level: to, tuning });
  const maxLines = weaponStatLines(w, { level: MAX_WEAPON_LEVEL, tuning });
  const stats = buildDeltas(fromLines, toLines, maxLines);
  const changes = stats.filter(s => s.delta !== 0);

  let nextBreakpoint: WeaponLevelDiff['nextBreakpoint'];
  if (changes.length === 0 && to < MAX_WEAPON_LEVEL) {
    for (let nl = to + 1; nl <= MAX_WEAPON_LEVEL; nl++) {
      const futureChanges = buildDeltas(toLines, weaponStatLines(w, { level: nl, tuning }), maxLines).filter(s => s.delta !== 0);
      if (futureChanges.length > 0) {
        nextBreakpoint = { level: nl, changes: futureChanges };
        break;
      }
    }
  }
  return { fromLevel: from, toLevel: to, maxLevel: MAX_WEAPON_LEVEL, stats, changes, nextBreakpoint };
};
