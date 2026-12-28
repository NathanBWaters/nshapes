/**
 * What you keep between climbs: who is in the cast, which signature items are in the shops, and who has won what.
 *
 * A win pays at most three things. The first win of a hero at each difficulty brings a new hero. The first win of a
 * hero brings the item made for them. And a win brings that hero's look for the difficulty, with every easier one
 * they did not have yet (`looks.ts`).
 */
import type { AttributeName, CharacterName } from '@/types';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { storage } from '@/utils/storage';
import { LAB_DIFFICULTIES, labDifficulty, labDifficultyRank } from './difficulty';
import { looksUpTo, LAB_LOOKS, type LabLook } from './looks';
import { LAB_RUN_KEY } from './runSave';
import { inTeachingOrder, SET_TRAITS, type SetTrait } from './setCheck';
import { LAB_FRIEND_OF, LAB_LOCKED_HEROES, LAB_SIGNATURE_ITEM, LAB_STARTING_HEROES } from './signatures';
import type { LabDifficultyId, LabRunState } from './types';

export const SUMMIT_PROGRESS_KEY = 'summit_progress';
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
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function loadSummitProgress(): SummitProgress {
  const base = fresh();
  try {
    const raw = JSON.parse(storage.getString(SUMMIT_PROGRESS_KEY) ?? 'null') as Partial<SummitProgress> | null;
    if (!raw || typeof raw !== 'object') return base;
    // From before there were lessons: somebody who has reached the top knows every trait, a climb means colors and shapes.
    const won = !Array.isArray(raw.taught) && Boolean(raw.wins && typeof raw.wins === 'object' && Object.keys(raw.wins).length);
    const old = !Array.isArray(raw.taught) && (raw.climbs ?? 0) > 0;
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
      rewards: raw.rewards && typeof raw.rewards.runId === 'string' && Array.isArray(raw.rewards.looks) ? raw.rewards : null,
      taught: won ? [...SET_TRAITS] : inTeachingOrder(strings(raw.taught) as AttributeName[]),
      practice: won ? allPracticed(SET_TRAITS) : old ? allPracticed(['color', 'shape']) : raw.practice && typeof raw.practice === 'object' ? raw.practice : {},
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
