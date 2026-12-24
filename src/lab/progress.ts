/**
 * What you keep between climbs: who is in the cast, which signature items are in the shops, and which styles you won.
 *
 * A win pays at most three things. The first win of a hero at each difficulty brings a new hero. The first win of a
 * hero brings the item made for them. And every win lets you keep styles: 1, 2 or 3 of them, by difficulty.
 */
import type { CharacterName } from '@/types';
import { ALL_WARDROBE_ASSET_KEYS, describeWardrobeAsset, PEAK_SOUVENIRS, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';
import { LAB_DIFFICULTIES, labDifficulty, labDifficultyRank } from './difficulty';
import { LAB_RUN_KEY } from './runSave';
import { LAB_FRIEND_OF, LAB_LOCKED_HEROES, LAB_SIGNATURE_ITEM, LAB_STARTING_HEROES } from './signatures';
import type { LabDifficultyId, LabRunState } from './types';

export const SUMMIT_PROGRESS_KEY = 'summit_progress';
/** Written by the modes this game used to have, and by Summit Peak before it kept progress: not a new player. */
export const PLAYED_BEFORE_KEYS = ['adventure_v2_save', 'spire_v1_meta', 'spire_v1_run', 'lab_souvenirs', LAB_RUN_KEY] as const;
export const STYLE_CHOICES = 3;

/** One win's prizes. Kept with the progress, so the summit screen shows the same three things however often it opens. */
export interface SummitRewards {
  runId: string;
  hero: CharacterName | null;
  item: string | null;
  /** One row of styles per pick. */
  rounds: WardrobeAssetKey[][];
  kept: WardrobeAssetKey[];
}

export interface SummitProgress {
  v: 1;
  heroes: CharacterName[];
  items: string[];
  wins: Partial<Record<CharacterName, Partial<Record<LabDifficultyId, number>>>>;
  demoDone: boolean;
  climbs: number;
  lastHero: CharacterName | null;
  lastDifficulty: LabDifficultyId;
  rewards: SummitRewards | null;
}

const fresh = (): SummitProgress => ({
  v: 1, heroes: [...LAB_STARTING_HEROES], items: [], wins: {}, demoDone: false, climbs: 0, lastHero: null, lastDifficulty: 'standard', rewards: null,
});

const CAST: ReadonlySet<string> = new Set([...LAB_STARTING_HEROES, ...LAB_LOCKED_HEROES]);
const SIGNATURES: ReadonlySet<string> = new Set(Object.values(LAB_SIGNATURE_ITEM));
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function loadSummitProgress(): SummitProgress {
  const base = fresh();
  try {
    const raw = JSON.parse(storage.getString(SUMMIT_PROGRESS_KEY) ?? 'null') as Partial<SummitProgress> | null;
    if (!raw || typeof raw !== 'object') return base;
    const heroes = strings(raw.heroes).filter(h => CAST.has(h)) as CharacterName[];
    return {
      ...base,
      heroes: [...new Set([...LAB_STARTING_HEROES, ...heroes])],
      items: [...new Set(strings(raw.items).filter(id => SIGNATURES.has(id)))],
      wins: raw.wins && typeof raw.wins === 'object' ? raw.wins : {},
      demoDone: raw.demoDone === true,
      climbs: Number.isFinite(raw.climbs) ? Math.max(0, Math.floor(raw.climbs as number)) : 0,
      lastHero: raw.lastHero && CAST.has(raw.lastHero) ? raw.lastHero : null,
      lastDifficulty: LAB_DIFFICULTIES.some(d => d.id === raw.lastDifficulty) ? (raw.lastDifficulty as LabDifficultyId) : 'standard',
      rewards: raw.rewards && typeof raw.rewards.runId === 'string' && Array.isArray(raw.rewards.rounds) && Array.isArray(raw.rewards.kept) ? raw.rewards : null,
    };
  } catch { return base; }
}

const save = (p: SummitProgress): SummitProgress => {
  try { storage.set(SUMMIT_PROGRESS_KEY, JSON.stringify(p)); } catch { /* storage full: play on */ }
  return p;
};
const change = (patch: Partial<SummitProgress>): SummitProgress => save({ ...loadSummitProgress(), ...patch });

/** Never played anything here: Start opens the demo. */
export function isNewPlayer(): boolean {
  const p = loadSummitProgress();
  if (p.demoDone || p.climbs > 0) return false;
  try { return !PLAYED_BEFORE_KEYS.some(k => Boolean(storage.getString(k))); } catch { return true; }
}

export const markDemoDone = (): void => { change({ demoDone: true }); };
export const rememberPick = (hero: CharacterName, difficulty: LabDifficultyId): void => { change({ lastHero: hero, lastDifficulty: difficulty }); };
export const countClimb = (hero: CharacterName, difficulty: LabDifficultyId): void => {
  change({ climbs: loadSummitProgress().climbs + 1, lastHero: hero, lastDifficulty: difficulty, demoDone: true });
};

export const winsWith = (p: SummitProgress, hero: CharacterName): number =>
  Object.values(p.wins[hero] ?? {}).reduce((sum, n) => sum + (n ?? 0), 0);

/** The hardest climb this hero has won, for the mark on their face. */
export function hardestWin(p: SummitProgress, hero: CharacterName): LabDifficultyId | null {
  const won = LAB_DIFFICULTIES.filter(d => (p.wins[hero]?.[d.id] ?? 0) > 0);
  return won.length ? won[won.length - 1].id : null;
}

/** Who comes along if this hero wins at this difficulty for the first time. */
export function heroNextIn(p: SummitProgress, hero: CharacterName, difficulty: LabDifficultyId): CharacterName | null {
  if ((p.wins[hero]?.[difficulty] ?? 0) > 0) return null;
  const friend = LAB_FRIEND_OF[hero];
  if (friend && !p.heroes.includes(friend)) return friend;
  return LAB_LOCKED_HEROES.find(h => h !== hero && !p.heroes.includes(h)) ?? null;
}

const dice = (seed: number) => {
  let x = (seed * 2654435761) >>> 0 || 1;
  return (n: number) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
};
const kindOf = (key: WardrobeAssetKey): string => { const d = describeWardrobeAsset(key); return d?.slot ?? d?.kind ?? 'other'; };

/** Rows of three to pick from: never the same kind twice in a row, and something alive in each while there is any. */
export function rollStyleRounds(seed: number, picks: number, owned: ReadonlySet<string>): WardrobeAssetKey[][] {
  const roll = dice(seed);
  let left = ALL_WARDROBE_ASSET_KEYS.filter(k => !owned.has(k));
  const rounds: WardrobeAssetKey[][] = [];
  for (let i = 0; i < picks && left.length > 0; i++) {
    const row: WardrobeAssetKey[] = [];
    while (row.length < STYLE_CHOICES && left.length > 0) {
      const kinds = new Set(row.map(kindOf));
      const alive = row.length === 0 ? left.filter(k => PEAK_SOUVENIRS.includes(k)) : [];
      const other = left.filter(k => !kinds.has(kindOf(k)));
      const from = alive.length ? alive : other.length ? other : left;
      const got = from[roll(from.length)];
      row.push(got);
      left = left.filter(k => k !== got);
    }
    // The living one is not always first.
    row.push(...row.splice(0, roll(row.length)));
    rounds.push(row);
  }
  return rounds;
}

/** Styles nobody picked (the app was closed on the summit): the first of each row is yours, so a win always pays. */
export function settleStyles(p: SummitProgress = loadSummitProgress()): SummitProgress {
  const r = p.rewards;
  if (!r || r.kept.length >= r.rounds.length) return p;
  const rest = r.rounds.slice(r.kept.length).map(row => row[0]).filter(Boolean);
  WardrobeStorage.unlockAssets(rest);
  return save({ ...p, rewards: { ...r, kept: [...r.kept, ...rest] } });
}

/** A climb reached the top. Pays once per climb; asking again gives the same answer. */
export function winSummit(run: Pick<LabRunState, 'runId' | 'seed' | 'fighter' | 'difficulty'>): SummitRewards {
  const before = loadSummitProgress();
  if (before.rewards?.runId === run.runId) return before.rewards;
  const p = settleStyles(before);
  const difficulty = labDifficulty(run.difficulty);
  // A borrowed hero (co-op) who wins stays.
  const borrowed = CAST.has(run.fighter) && !p.heroes.includes(run.fighter) ? run.fighter : null;
  const hero = borrowed ?? heroNextIn(p, run.fighter, difficulty.id);
  const signature = LAB_SIGNATURE_ITEM[run.fighter] ?? null;
  const item = signature && !p.items.includes(signature) ? signature : null;
  const wins = p.wins[run.fighter] ?? {};
  const rewards: SummitRewards = {
    runId: run.runId, hero, item, kept: [],
    rounds: rollStyleRounds(run.seed + p.climbs * 97 + labDifficultyRank(difficulty.id), difficulty.styles, WardrobeStorage.getUnlockedAssets()),
  };
  save({
    ...p, rewards,
    heroes: hero ? [...p.heroes, hero] : p.heroes,
    items: item ? [...p.items, item] : p.items,
    wins: { ...p.wins, [run.fighter]: { ...wins, [difficulty.id]: (wins[difficulty.id] ?? 0) + 1 } },
  });
  return rewards;
}

/** Keep one style from the row that is open now. */
export function keepStyle(runId: string, key: WardrobeAssetKey): SummitRewards | null {
  const p = loadSummitProgress(), r = p.rewards;
  if (!r || r.runId !== runId || !r.rounds[r.kept.length]?.includes(key)) return r;
  WardrobeStorage.unlockAssets([key]);
  return save({ ...p, rewards: { ...r, kept: [...r.kept, key] } }).rewards;
}

/** Dev pages and tests: the whole cast and every item. */
export const unlockWholeSummit = (): void => {
  change({ heroes: [...LAB_STARTING_HEROES, ...LAB_LOCKED_HEROES], items: [...SIGNATURES], demoDone: true });
};
export const resetSummitProgress = (): void => { save(fresh()); };
