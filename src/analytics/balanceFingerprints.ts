/**
 * Notices balance changes by itself (Node/Jest only, never in the app bundle), with no false alarms from
 * copy, sound or motion work:
 *  1. a hash of each file that decides how a fight plays out,
 *  2. a hash of every weapon, evolution, item, hero and floor without its words and pictures.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { LAB_FIGHTER_PASSIVES, LAB_RELICS, LAB_WEAPONS } from '@/lab/catalog';
import { LAB_DIFFICULTIES, labEnemyFor } from '@/lab/difficulty';
import { LAB_FINAL_FLOOR } from '@/lab/engine';
import type {
  BalanceCategory, BalanceEraInvalidation, BalanceEraScope, BalanceFingerprintsSnapshot,
} from './balanceEras';

/** Files whose change means old fights no longer tell us how the game plays now. */
export const WATCHED_ENGINE_FILES: readonly string[] = [
  'src/lab/engine.ts',
  'src/lab/signatures.ts',
  'src/lab/heroRules.ts',
  'src/lab/heroNumbers.ts',
  'src/lab/prices.ts',
  'src/lab/difficulty.ts',
  'src/lab/deckEngine.ts',
  'src/lab/enemyEngine.ts',
  'src/lab/balance/archetypeManifest.ts',
];

const COSMETIC_KEYS = new Set([
  'name', 'title', 'icon', 'accent', 'summary', 'evoName', 'evoSummary', 'description', 'text', 'blurb', 'taunt', 'biome', 'enemy',
  'tradeoffLabel', 'bridgeLabel', 'label', 'tagline',
]);

/** Recursively canonicalizes a value (sorted keys, strips cosmetic fields) for stable hashing. */
const canonicalize = (val: unknown, stripCosmetic: boolean = true): unknown => {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : String(val);
  if (typeof val === 'string' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) return val.map(v => canonicalize(v, stripCosmetic));
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    for (const [k, v] of entries) {
      if (v === undefined || typeof v === 'function') continue;
      if (stripCosmetic && COSMETIC_KEYS.has(k)) continue;
      out[k] = canonicalize(v, stripCosmetic);
    }
    return out;
  }
  return String(val);
};

const sha256Short = (content: string | Buffer): string =>
  crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);

const hashMechanical = (payload: unknown): string =>
  sha256Short(JSON.stringify(canonicalize(payload, true)));

const byId = <T,>(list: readonly T[], idOf: (item: T) => string, payloadOf: (item: T) => unknown = item => item): Record<string, string> =>
  Object.fromEntries([...list].sort((a, b) => idOf(a).localeCompare(idOf(b))).map(item => [idOf(item), hashMechanical(payloadOf(item))]));

/** One hash per weapon, evolution, item, hero and floor (a floor covers every difficulty). */
export const computeItemFingerprints = (): BalanceFingerprintsSnapshot['items'] => ({
  weapons: byId(LAB_WEAPONS, w => w.id),
  evolutions: byId(LAB_WEAPONS, w => w.id, w => ({ id: w.id, rarity: w.rarity })),
  relics: byId(LAB_RELICS, r => r.id),
  fighters: byId(LAB_FIGHTER_PASSIVES, f => f.fighter),
  levels: byId(
    Array.from({ length: LAB_FINAL_FLOOR }, (_, i) => i + 1), f => `lab-floor-${f}`,
    f => LAB_DIFFICULTIES.map(d => ({ difficulty: d.id, foe: labEnemyFor(f, d.id) })),
  ),
});

/** One hash per watched file (line endings evened out, so every machine agrees). */
export const computeEngineFileHashes = (repoRoot: string): Record<string, string> => Object.fromEntries(
  WATCHED_ENGINE_FILES.map(file => {
    const abs = path.resolve(repoRoot, file);
    return [file, fs.existsSync(abs) ? sha256Short(fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n')) : 'MISSING'];
  })
);

/** Computes the complete hybrid balance fingerprint snapshot for the repository. */
export const computeBalanceFingerprints = (repoRoot: string): BalanceFingerprintsSnapshot => ({
  engineFiles: computeEngineFileHashes(repoRoot),
  items: computeItemFingerprints(),
});

export interface BalanceFingerprintDiff {
  hasChanges: boolean;
  changedEngineFiles: string[];
  addedEngineFiles: string[];
  removedEngineFiles: string[];
  changedItems: Record<BalanceCategory, string[]>;
  addedItems: Record<BalanceCategory, string[]>;
  removedItems: Record<BalanceCategory, string[]>;
  inferredScope: BalanceEraScope;
  inferredInvalidation: BalanceEraInvalidation;
}

const CATEGORIES: readonly BalanceCategory[] = ['weapons', 'evolutions', 'relics', 'fighters', 'levels'];

const perCategory = (): Record<BalanceCategory, string[]> => ({ weapons: [], evolutions: [], relics: [], fighters: [], levels: [] });

const diffRecord = (
  prev: Record<string, string>,
  curr: Record<string, string>
): { changed: string[]; added: string[]; removed: string[] } => {
  const changed: string[] = [];
  const added: string[] = [];
  const removed: string[] = [];
  for (const [k, v] of Object.entries(curr)) {
    if (!(k in prev)) added.push(k);
    else if (prev[k] !== v) changed.push(k);
  }
  for (const k of Object.keys(prev)) {
    if (!(k in curr)) removed.push(k);
  }
  changed.sort();
  added.sort();
  removed.sort();
  return { changed, added, removed };
};

/**
 * Compares two fingerprint snapshots and automatically infers whether the balance
 * change is about the whole mode, whole categories, or single items.
 */
export const diffBalanceFingerprints = (
  previous: BalanceFingerprintsSnapshot,
  current: BalanceFingerprintsSnapshot
): BalanceFingerprintDiff => {
  const eng = diffRecord(previous.engineFiles ?? {}, current.engineFiles ?? {});
  const changedItems: Record<BalanceCategory, string[]> = perCategory();
  const addedItems: Record<BalanceCategory, string[]> = perCategory();
  const removedItems: Record<BalanceCategory, string[]> = perCategory();

  let anyItemDiff = false;
  for (const cat of CATEGORIES) {
    const d = diffRecord(previous.items?.[cat] ?? {}, current.items?.[cat] ?? {});
    changedItems[cat] = d.changed;
    addedItems[cat] = d.added;
    removedItems[cat] = d.removed;
    if (d.changed.length + d.added.length + d.removed.length > 0) anyItemDiff = true;
  }

  const allEngTouched = [...eng.changed, ...eng.added, ...eng.removed];
  const hasChanges = allEngTouched.length > 0 || anyItemDiff;

  const invalidated: BalanceEraInvalidation = {};
  let inferredScope: BalanceEraScope = 'item';
  if (allEngTouched.length > 0) {
    inferredScope = 'mode';
    invalidated.modes = ['lab'];
  } else {
    const whole: BalanceCategory[] = [];
    for (const cat of CATEGORIES) {
      const ids = [...new Set([...changedItems[cat], ...addedItems[cat], ...removedItems[cat]])].sort();
      if (ids.length === 0) continue;
      // Half a category or more counts as all of it.
      if (ids.length / Math.max(1, Object.keys(current.items[cat] ?? {}).length) >= 0.5) whole.push(cat);
      else invalidated[cat] = ids;
    }
    if (whole.length > 0) { invalidated.categories = whole; inferredScope = 'category'; }
  }

  return {
    hasChanges,
    changedEngineFiles: eng.changed,
    addedEngineFiles: eng.added,
    removedEngineFiles: eng.removed,
    changedItems,
    addedItems,
    removedItems,
    inferredScope,
    inferredInvalidation: invalidated,
  };
};
