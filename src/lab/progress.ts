/**
 * What you keep between climbs: who is in the cast, which signature items are in the shops, and who has won what.
 *
 * A win pays at most three things. The first win of a hero at each difficulty brings a new hero. The first win of a
 * hero brings the item made for them. And a win brings that hero's look for the difficulty, with every easier one
 * they did not have yet (`looks.ts`).
 *
 * Hardened with total-function, prototype-safe hydration (`sanitizeLabProgress`), unreadable-save quarantine
 * (`LAB_PROGRESS_UNREADABLE_KEY`), and storage write error surfacing (`reportLabStorageError`).
 */
import type { AttributeName, CharacterName } from '@/types';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';
import { safeStorageSetWithRescue } from '@/utils/storageQuota';
import { LAB_DIFFICULTIES, labDifficulty, labDifficultyRank } from './difficulty';
import { looksUpTo, LAB_LOOKS, type LabLook } from './looks';
import { clearLastLabStorageError, LAB_RUN_KEY, reportLabStorageError } from './runSave';
import { inTeachingOrder, SET_TRAITS, type SetTrait } from './setCheck';
import { LAB_FRIEND_OF, LAB_LOCKED_HEROES, LAB_SIGNATURE_ITEM, LAB_STARTING_HEROES } from './signatures';
import type { LabDifficultyId, LabRunState } from './types';

export const SUMMIT_PROGRESS_KEY = 'summit_progress';
export const LAB_PROGRESS_UNREADABLE_KEY = 'trioevo_lab_progress_v1_unreadable';
/** Written by the modes this game used to have, and by Summit Peak before it kept progress: not a new player. */
export const PLAYED_BEFORE_KEYS = ['adventure_v2_save', 'spire_v1_meta', 'spire_v1_run', 'lab_souvenirs', LAB_RUN_KEY] as const;

/** One win's prizes. Kept with the progress, so the summit screen shows the same three things however often it opens. */
export interface SummitRewards {
  runId: string;
  hero: CharacterName | null;
  item: string | null;
  /** The looks this win brought, by their difficulty, easiest first. */
  looks: LabDifficultyId[];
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
  /** Traits this player has been shown (the demo, or the lesson before the first floor that has one). */
  taught: SetTrait[];
  /** Sets made in a climb with each trait, up to `PRACTICED`: until then the Set check helps. */
  practice: Partial<Record<SetTrait, number>>;
}

/** After this many Sets with a trait the help goes away. */
export const PRACTICED = 8;
const allPracticed = (traits: readonly SetTrait[]): SummitProgress['practice'] => Object.fromEntries(traits.map(t => [t, PRACTICED]));

const fresh = (): SummitProgress => ({
  v: 1, heroes: [...LAB_STARTING_HEROES], items: [], wins: {}, demoDone: false, climbs: 0, lastHero: null, lastDifficulty: 'standard', rewards: null, taught: [], practice: {},
});

const CAST: ReadonlySet<string> = new Set([...LAB_STARTING_HEROES, ...LAB_LOCKED_HEROES]);
const SIGNATURES: ReadonlySet<string> = new Set(Object.values(LAB_SIGNATURE_ITEM));
const DIFF_IDS: ReadonlySet<string> = new Set(LAB_DIFFICULTIES.map(d => d.id));
const SET_TRAIT_SET: ReadonlySet<string> = new Set(SET_TRAITS);
const BLOCKED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const clampInt = (v: unknown, fallback: number, min = 0, max = 1_000_000): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fallback;

const sanitizeWins = (raw: unknown): SummitProgress['wins'] => {
  const out: SummitProgress['wins'] = {};
  if (!isObject(raw)) return out;
  for (const hero of Object.keys(raw)) {
    if (BLOCKED_KEYS.has(hero) || !hasOwn(raw, hero) || !CAST.has(hero)) continue;
    const byDiff = raw[hero];
    if (!isObject(byDiff)) continue;
    const cleanDiffs: Partial<Record<LabDifficultyId, number>> = {};
    let any = false;
    for (const diff of Object.keys(byDiff)) {
      if (BLOCKED_KEYS.has(diff) || !hasOwn(byDiff, diff) || !DIFF_IDS.has(diff)) continue;
      const count = clampInt(byDiff[diff], 0, 0, 1_000_000);
      if (count > 0) {
        cleanDiffs[diff as LabDifficultyId] = count;
        any = true;
      }
    }
    if (any) out[hero as CharacterName] = cleanDiffs;
  }
  return out;
};

const sanitizePractice = (raw: unknown): SummitProgress['practice'] => {
  const out: SummitProgress['practice'] = {};
  if (!isObject(raw)) return out;
  for (const trait of Object.keys(raw)) {
    if (BLOCKED_KEYS.has(trait) || !hasOwn(raw, trait) || !SET_TRAIT_SET.has(trait)) continue;
    const count = clampInt(raw[trait], 0, 0, PRACTICED);
    if (count > 0) out[trait as SetTrait] = count;
  }
  return out;
};

const sanitizeRewards = (raw: unknown): SummitRewards | null => {
  if (!isObject(raw)) return null;
  if (typeof raw.runId !== 'string' || raw.runId.length === 0 || !Array.isArray(raw.looks)) return null;
  const hero = typeof raw.hero === 'string' && CAST.has(raw.hero) ? (raw.hero as CharacterName) : null;
  const item = typeof raw.item === 'string' && SIGNATURES.has(raw.item) ? raw.item : null;
  const looks = [...new Set(raw.looks.filter((d): d is LabDifficultyId => typeof d === 'string' && DIFF_IDS.has(d)))];
  return { runId: raw.runId, hero, item, looks };
};

/**
 * Total-function, prototype-safe, idempotent sanitizer for `SummitProgress`.
 * Never throws on arbitrary hostile/corrupted JSON and strips all `Object.prototype` keys.
 */
export function sanitizeLabProgress(raw: unknown): SummitProgress {
  const base = fresh();
  if (!isObject(raw)) return base;

  const wins = sanitizeWins(raw.wins);
  const climbs = clampInt(raw.climbs, 0, 0, 1_000_000);
  // From before there were lessons: somebody who has reached the top knows every trait, a climb means colors and shapes.
  const hasTaughtArray = Array.isArray(raw.taught);
  const won = !hasTaughtArray && Object.keys(wins).length > 0;
  const old = !hasTaughtArray && climbs > 0;

  const heroes = strings(raw.heroes).filter(h => CAST.has(h)) as CharacterName[];
  const lastHero = typeof raw.lastHero === 'string' && CAST.has(raw.lastHero) ? (raw.lastHero as CharacterName) : null;
  const lastDifficulty =
    typeof raw.lastDifficulty === 'string' && DIFF_IDS.has(raw.lastDifficulty)
      ? (raw.lastDifficulty as LabDifficultyId)
      : 'standard';

  return {
    v: 1,
    heroes: [...new Set([...LAB_STARTING_HEROES, ...heroes])],
    items: [...new Set(strings(raw.items).filter(id => SIGNATURES.has(id)))],
    wins,
    demoDone: raw.demoDone === true,
    climbs,
    lastHero,
    lastDifficulty,
    rewards: sanitizeRewards(raw.rewards),
    taught: won ? [...SET_TRAITS] : inTeachingOrder(strings(raw.taught) as AttributeName[]),
    practice: won ? allPracticed(SET_TRAITS) : old ? allPracticed(['color', 'shape']) : sanitizePractice(raw.practice),
  };
}

const quarantineUnreadableProgress = (rawText: string): void => {
  try {
    storage.set(LAB_PROGRESS_UNREADABLE_KEY, rawText);
  } catch (err) {
    reportLabStorageError('quarantineLabProgress', err);
  }
};

export function loadSummitProgress(): SummitProgress {
  let rawText: string | undefined;
  try {
    rawText = storage.getString(SUMMIT_PROGRESS_KEY);
  } catch (err) {
    reportLabStorageError('loadSummitProgress', err);
    return fresh();
  }
  if (!rawText) return fresh();
  const trimmed = rawText.trim();
  if (!trimmed || trimmed === 'null') return fresh();

  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!isObject(parsed)) {
      quarantineUnreadableProgress(rawText);
      return fresh();
    }
    return sanitizeLabProgress(parsed);
  } catch {
    quarantineUnreadableProgress(rawText);
    return fresh();
  }
}

const progressListeners = new Set<() => void>();

/** Notify listeners (MainMenu, EndScreen, Setup) when `summit_progress` changes locally or via backup/cloud/cross-tab sync. */
export const notifySummitProgressChanged = (): void => {
  progressListeners.forEach(fn => {
    try { fn(); } catch { /* isolate listener */ }
  });
};

/** Subscribe to `summit_progress` mutations so UI screens never display stale hero/item/look unlocks. */
export const subscribeSummitProgressChange = (listener: () => void): (() => void) => {
  progressListeners.add(listener);
  return () => { progressListeners.delete(listener); };
};

const save = (p: SummitProgress): SummitProgress => {
  const res = safeStorageSetWithRescue(storage, SUMMIT_PROGRESS_KEY, JSON.stringify(p));
  if (res.ok) {
    clearLastLabStorageError();
  } else {
    reportLabStorageError('saveSummitProgress', res.error);
  }
  notifySummitProgressChanged();
  return p;
};
const change = (patch: Partial<SummitProgress>): SummitProgress => save({ ...loadSummitProgress(), ...patch });

/** Never played anything here: Start opens the demo. */
export function isNewPlayer(): boolean {
  const p = loadSummitProgress();
  if (p.demoDone || p.climbs > 0) return false;
  try { return !PLAYED_BEFORE_KEYS.some(k => Boolean(storage.getString(k))); } catch { return true; }
}

/** 3-Stage Onboarding Ramp (Master Plan v3 §8.2): Stage 1 = Run 1, Stage 2 = 1+ win or 3+ climbs, Stage 3 = 2+ wins or Chal/BB. */
export function getSummitOnboardingStage(
  p: SummitProgress = loadSummitProgress(),
  difficulty?: LabDifficultyId | null
): 1 | 2 | 3 {
  if (difficulty === 'challenging' || difficulty === 'big_brain') return 3;
  let totalWins = 0;
  for (const byDiff of Object.values(p.wins)) {
    if (!byDiff) continue;
    for (const count of Object.values(byDiff)) {
      if (typeof count === 'number' && count > 0) totalWins += count;
    }
  }
  if (totalWins >= 2) return 3;
  if (totalWins >= 1 || p.climbs >= 3) return 2;
  return 1;
}

export const markDemoDone = (): void => { change({ demoDone: true, taught: inTeachingOrder(['color', 'shape', ...loadSummitProgress().taught]) }); };

/** The traits of these that this player has not been shown yet. Everybody who has played before knows colors and shapes. */
export function traitsToTeach(traits: readonly AttributeName[]): SetTrait[] {
  const { taught } = loadSummitProgress(), played = !isNewPlayer();
  return inTeachingOrder(traits).filter(t => !taught.includes(t) && !(played && (t === 'color' || t === 'shape')));
}
export const markTaught = (traits: readonly AttributeName[]): void => { change({ taught: inTeachingOrder([...loadSummitProgress().taught, ...traits]) }); };
/** Still learning one of these: the Set check stays under the gear. */
export const isPracticing = (traits: readonly AttributeName[]): boolean => {
  const { practice } = loadSummitProgress();
  return inTeachingOrder(traits).some(t => (practice[t] ?? 0) < PRACTICED);
};
export function countPractice(traits: readonly AttributeName[]): void {
  const { practice } = loadSummitProgress();
  const due = inTeachingOrder(traits).filter(t => (practice[t] ?? 0) < PRACTICED);
  if (due.length) change({ practice: { ...practice, ...Object.fromEntries(due.map(t => [t, (practice[t] ?? 0) + 1])) } });
}
/** "Show the tips again" brings the lessons back too. */
export const forgetLessons = (): void => { change({ taught: [], practice: {} }); };
export const rememberPick = (hero: CharacterName, difficulty: LabDifficultyId): void => { change({ lastHero: hero, lastDifficulty: difficulty }); };
export const countClimb = (hero: CharacterName, difficulty: LabDifficultyId): void => {
  change({ climbs: loadSummitProgress().climbs + 1, lastHero: hero, lastDifficulty: difficulty, demoDone: true });
};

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

/** A look is won by a win at its difficulty or a harder one. */
export const hasLook = (p: SummitProgress, look: LabLook): boolean => labDifficultyRank(hardestWin(p, look.hero)) >= labDifficultyRank(look.difficulty) && hardestWin(p, look.hero) !== null;
export const looksWon = (p: SummitProgress): number => LAB_LOOKS.filter(look => hasLook(p, look)).length;

/** The next look this hero has not won, if there is one. */
export const nextLook = (p: SummitProgress, hero: CharacterName): LabLook | null =>
  LAB_LOOKS.find(look => look.hero === hero && !hasLook(p, look)) ?? null;

/** Every look that has been won is in the wardrobe, also for wins from before there were looks. */
export function giveWonLooks(p: SummitProgress = loadSummitProgress()): void {
  WardrobeStorage.unlockAssets(LAB_LOOKS.filter(look => hasLook(p, look)).flatMap(look => look.pieces));
}

/** A climb reached the top. Pays once per climb; asking again gives the same answer. */
export function winSummit(run: Pick<LabRunState, 'runId' | 'seed' | 'fighter' | 'difficulty'>): SummitRewards {
  const p = loadSummitProgress();
  if (p.rewards?.runId === run.runId) return p.rewards;
  const difficulty = labDifficulty(run.difficulty);
  // A borrowed hero (co-op) who wins stays.
  const borrowed = CAST.has(run.fighter) && !p.heroes.includes(run.fighter) ? run.fighter : null;
  const hero = borrowed ?? heroNextIn(p, run.fighter, difficulty.id);
  const signature = LAB_SIGNATURE_ITEM[run.fighter] ?? null;
  const item = signature && !p.items.includes(signature) ? signature : null;
  const wins = p.wins[run.fighter] ?? {};
  const rewards: SummitRewards = {
    runId: run.runId, hero, item,
    looks: looksUpTo(run.fighter, difficulty.id).filter(look => !hasLook(p, look)).map(look => look.difficulty),
  };
  giveWonLooks(save({
    ...p, rewards, taught: [...SET_TRAITS], practice: allPracticed(SET_TRAITS),
    heroes: hero ? [...p.heroes, hero] : p.heroes,
    items: item ? [...p.items, item] : p.items,
    wins: { ...p.wins, [run.fighter]: { ...wins, [difficulty.id]: (wins[difficulty.id] ?? 0) + 1 } },
  }));
  return rewards;
}

/** Dev pages and tests: the whole cast and every item. */
export const unlockWholeSummit = (): void => {
  change({ heroes: [...LAB_STARTING_HEROES, ...LAB_LOCKED_HEROES], items: [...SIGNATURES], demoDone: true });
};
export const resetSummitProgress = (): void => { save(fresh()); };
