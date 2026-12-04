/**
 * Read-only view-model helpers computing exact weapon stat differences across
 * level upgrades (`1→2..4→5` or multi-level shop duplicate jumps), plus
 * honest stepping-stone `nextBreakpoint` info for whole-unit levels.
 */
import type { Weapon } from '@/types';
import { type StatUnit } from '../data/weapons/schema';
import {
  MAX_WEAPON_LEVEL,
  count,
  formatStat,
  weaponStatLines,
} from '../data/weaponStats';

const clampLevel = (level: number) =>
  Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(level) || 1));
const tidy = (n: number) => Math.round(n * 100) / 100;
const num = (n: number) => String(tidy(Math.round(n * 10) / 10));
const num2 = (n: number) => String(tidy(n));

export interface WeaponStatDelta {
  key: string;
  label: string;
  unit: StatUnit;
  whole: boolean;
  from: number;
  to: number;
  delta: number;
  maxValue: number;
  fromText: string;
  toText: string;
  deltaText: string;
}

export interface WeaponLevelDiff {
  fromLevel: number;
  toLevel: number;
  maxLevel: number;
  /** All stat lines for the weapon (both changed and unchanged). */
  stats: WeaponStatDelta[];
  /** Only stats whose value actually changed between `fromLevel` and `toLevel`. */
  changes: WeaponStatDelta[];
  /**
   * When `changes` is empty (whole-unit stepping-stone levels), the next higher
   * level where at least one stat increases and the exact gains unlocked there.
   */
  nextBreakpoint?: {
    level: number;
    changes: WeaponStatDelta[];
  };
}

/** Format a signed delta for an upgrade chip ("+5%", "+1 dmg", "+2s", "+1"). */
export const formatStatDelta = (unit: StatUnit, delta: number): string => {
  const sign = delta >= 0 ? '+' : '−';
  const abs = tidy(Math.abs(delta));
  if (unit === '%') return `${sign}${num(abs)}%`;
  if (unit === 's') return `${sign}${num(abs)}s`;
  if (unit === 'dmg') return `${sign}${num(abs)} dmg`;
  if (unit === '×') return `${sign}×${num2(abs)}`;
  return `${sign}${count(abs)}`;
};

/** Compute exact stat differences when upgrading a weapon from `fromLevel` to `toLevel`. */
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

  const stats: WeaponStatDelta[] = fromLines.map((line, idx) => {
    const toLine = toLines[idx] ?? line;
    const maxLine = maxLines[idx] ?? toLine;
    const delta = tidy(toLine.value - line.value);
    return {
      key: line.key,
      label: line.label,
      unit: line.unit,
      whole: line.whole === true,
      from: line.value,
      to: toLine.value,
      delta,
      maxValue: maxLine.value,
      fromText: formatStat(line.unit, line.value),
      toText: formatStat(line.unit, toLine.value),
      deltaText: formatStatDelta(line.unit, delta),
    };
  });

  const changes = stats.filter(s => s.delta !== 0);
  let nextBreakpoint: WeaponLevelDiff['nextBreakpoint'];
  if (changes.length === 0 && to < MAX_WEAPON_LEVEL) {
    for (let nl = to + 1; nl <= MAX_WEAPON_LEVEL; nl++) {
      const nextLines = weaponStatLines(w, { level: nl, tuning });
      const futureChanges: WeaponStatDelta[] = toLines
        .map((line, idx) => {
          const nLine = nextLines[idx] ?? line;
          const maxLine = maxLines[idx] ?? nLine;
          const delta = tidy(nLine.value - line.value);
          return {
            key: line.key,
            label: line.label,
            unit: line.unit,
            whole: line.whole === true,
            from: line.value,
            to: nLine.value,
            delta,
            maxValue: maxLine.value,
            fromText: formatStat(line.unit, line.value),
            toText: formatStat(line.unit, nLine.value),
            deltaText: formatStatDelta(line.unit, delta),
          };
        })
        .filter(s => s.delta !== 0);
      if (futureChanges.length > 0) {
        nextBreakpoint = { level: nl, changes: futureChanges };
        break;
      }
    }
  }

  return {
    fromLevel: from,
    toLevel: to,
    maxLevel: MAX_WEAPON_LEVEL,
    stats,
    changes,
    nextBreakpoint,
  };
};
