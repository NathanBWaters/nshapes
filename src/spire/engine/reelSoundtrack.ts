/**
 * Highlight Reel Weapon-Driven Celebration Soundtrack Controller.
 *
 * Drives the existing adaptive Synthwave / Classic `band` engine across all
 * Starfall Summit Highlight Reel beats (Cold Open -> 1-6 Weapon Hero Spotlights
 * / Solo Greatest Hit -> All-Star Crew Finale), supporting 1 to 6 weapons per
 * hero, live evolution solo / stereo twin-lead climaxes, smooth pause muffling,
 * user-gesture video-capture unlock, and clean teardown/restoration.
 *
 * CRITICAL: Never calls `sfx('victory')` or `band.finale()` (which call
 * `band.halt()` and kill the live music sequencer mid-reel).
 */
import {
  band,
  classifyWeaponRole,
  setMusicEnabled,
  setSfxEnabled,
  unlockAudio,
  type FightMood,
} from '@/audio';
import { NO_ALERTS } from '@/audio/director';
import { MS } from '@/utils/motion';
import { MusicStorage, SoundStorage } from '@/utils/storage';

export interface ReelSoundtrackWeapon {
  id: string;
  level: number;
  evolutionId?: string;
}

export interface ReelSoundtrackBeatInput {
  kind: 'cold_open' | 'member_spotlight' | 'greatest_hit' | 'crew_finale';
  won: boolean;
  fighter?: string;
  /** Weapons (1-6) for the featured hero, or union of crew weapons for Cold Open / Finale. */
  weapons: readonly ReelSoundtrackWeapon[];
  /** All unique crew weapons across the squad (up to 6) for Cold Open & Finale fallback/ensemble. */
  ensembleWeapons: readonly ReelSoundtrackWeapon[];
  /** Optional beat index for subtle melodic escalation across hero spotlights. */
  spotlightIndex?: number;
  spotlightTotal?: number;
  paused?: boolean;
}

export interface ReelSoundtrackSession {
  /** Start or transition live weapon-driven celebration music for the current beat. */
  syncBeat: (input: ReelSoundtrackBeatInput, opts?: { triggerStings?: boolean }) => void;
  /** Update paused/muffled state cleanly without killing the beat grid. */
  setPaused: (paused: boolean) => void;
  /** Unlock audio on user gesture (e.g. Save Video click) so chip.tapAudioStream() captures live music. */
  prepareForVideoCapture: () => void;
  /** Cleanly stop reel music, cancel pending sting timers, and restore whatever screen music was playing before. */
  dispose: () => void;
}

interface NormalizedReelWeapon {
  id: string;
  level: number;
  evolutionId?: string;
}

interface BandSnapshot {
  wasPlaying: boolean;
  prevCurrent: string | null;
  wasInFight: boolean;
}

const MAX_REEL_WEAPONS = 6;
const MAX_REEL_EVOLUTIONS = 2;
const MAX_ENTRANCE_STINGS = 4;
const STING_STAGGER_SHORT_MS = 160;
const STING_STAGGER_FULL_MS = 150;
const FOLLOWUP_STING_DELAY_MS = 1250;

const safeCall = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

const safeRun = (fn: () => void): void => {
  try {
    fn();
  } catch {
    // Headless / SSR / unavailable Web Audio safety
  }
};

const normalizeLevel = (level: number): number =>
  Number.isFinite(level) ? Math.max(1, Math.round(level)) : 1;

/**
 * Deduplicate, sanitize, and order weapons with evolved weapons first, then
 * highest level first (stable on ties), capped at `maxCount` (6).
 */
const normalizeReelWeapons = (
  items: readonly ReelSoundtrackWeapon[],
  maxCount = MAX_REEL_WEAPONS
): NormalizedReelWeapon[] => {
  const byId = new Map<string, NormalizedReelWeapon>();
  const order: string[] = [];

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
    if (!id) continue;
    const level = normalizeLevel(raw.level);
    const evo =
      typeof raw.evolutionId === 'string' && raw.evolutionId.trim().length > 0
        ? raw.evolutionId.trim()
        : undefined;
    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, { id, level, evolutionId: evo });
      order.push(id);
    } else {
      if (level > prev.level) prev.level = level;
      if (!prev.evolutionId && evo) prev.evolutionId = evo;
    }
  }

  const ordered = order.map(id => byId.get(id)!);
  ordered.sort((a, b) => {
    const evoDiff = (b.evolutionId ? 1 : 0) - (a.evolutionId ? 1 : 0);
    if (evoDiff !== 0) return evoDiff;
    return b.level - a.level;
  });

  return ordered.slice(0, maxCount);
};

const extractWeaponLevels = (
  weapons: readonly NormalizedReelWeapon[]
): Record<string, number> => {
  const levels: Record<string, number> = {};
  for (let i = 0; i < weapons.length; i++) {
    const w = weapons[i];
    levels[w.id] = w.level;
  }
  return levels;
};

const extractEvolutions = (
  weapons: readonly NormalizedReelWeapon[],
  maxCount = MAX_REEL_EVOLUTIONS
): string[] => {
  const evos: string[] = [];
  for (let i = 0; i < weapons.length && evos.length < maxCount; i++) {
    const evoId = weapons[i].evolutionId;
    if (evoId && !evos.includes(evoId)) {
      evos.push(evoId);
    }
  }
  return evos;
};

const resolveBeatWeapons = (input: ReelSoundtrackBeatInput): NormalizedReelWeapon[] => {
  if (input.kind === 'cold_open') {
    const source =
      input.ensembleWeapons.length > 0 ? input.ensembleWeapons : input.weapons;
    return normalizeReelWeapons(source, MAX_REEL_WEAPONS);
  }
  if (input.kind === 'crew_finale') {
    return normalizeReelWeapons(
      [...input.ensembleWeapons, ...input.weapons],
      MAX_REEL_WEAPONS
    );
  }
  const source =
    input.weapons.length > 0 ? input.weapons : input.ensembleWeapons;
  return normalizeReelWeapons(source, MAX_REEL_WEAPONS);
};

/**
 * Pure builder mapping a Highlight Reel beat into a celebratory `FightMood`
 * for `band.enterFight` / `band.setMood`.
 */
export function buildReelCelebrationMood(input: ReelSoundtrackBeatInput): FightMood {
  const ordered = resolveBeatWeapons(input);
  const weaponIds = ordered.map(w => w.id);
  const weaponLevels = extractWeaponLevels(ordered);
  const paused = Boolean(input.paused);

  const base: Omit<
    FightMood,
    'battlePhase' | 'foeHp' | 'wave' | 'combo' | 'hotStreak' | 'evolutions' | 'boonCount'
  > = {
    arrangement: 'summit',
    boss: false,
    status: 'playing',
    paused,
    hearts: null,
    maxHearts: null,
    timeLeft: null,
    timeTotal: null,
    waves: 3,
    evolutionEndsMs: Infinity,
    idleMs: 0,
    frozen: false,
    weapons: weaponIds,
    alerts: NO_ALERTS,
    weaponLevels,
    passives: [],
  };

  if (input.kind === 'cold_open') {
    return {
      ...base,
      battlePhase: 'intro',
      foeHp: 0.72,
      wave: 0,
      combo: 3,
      hotStreak: false,
      evolutions: [],
      boonCount: 1,
    };
  }

  if (input.kind === 'crew_finale') {
    return {
      ...base,
      battlePhase: 'battle',
      foeHp: 0,
      wave: 2,
      combo: 8,
      hotStreak: true,
      evolutions: extractEvolutions(ordered, MAX_REEL_EVOLUTIONS),
      boonCount: 3,
    };
  }

  // Hero Spotlight (`member_spotlight`) & Solo Greatest Hit (`greatest_hit`)
  const spotIdx = Math.max(0, Math.floor(input.spotlightIndex ?? 0));
  return {
    ...base,
    battlePhase: 'battle',
    foeHp: 0.35,
    wave: 1,
    combo: 5 + Math.min(3, spotIdx),
    hotStreak: true,
    evolutions: extractEvolutions(ordered, MAX_REEL_EVOLUTIONS),
    boonCount: 1,
  };
}

/**
 * Select staggered scale-locked entrance stings for 1 to 6 weapons.
 * - 1-3 weapons: every weapon announces itself (~160 ms apart).
 * - 4 weapons: all 4 announce themselves (~150 ms apart).
 * - 5-6 weapons: 4 rhythmic stings (~150 ms apart) pairing the top 2 signature
 *   weapons with 2 distinct-role voices from slots 3-5 so the second battle trio
 *   immediately heats up and shines across the stereo field.
 */
export function pickReelEntranceStings(
  weapons: readonly ReelSoundtrackWeapon[],
  initialDelayMs = 0,
): { weaponId: string; slot: number; afterMs: number; level: number }[] {
  const ordered = normalizeReelWeapons(weapons, MAX_REEL_WEAPONS);
  if (ordered.length === 0) return [];

  let chosen: NormalizedReelWeapon[];
  if (ordered.length <= MAX_ENTRANCE_STINGS) {
    chosen = ordered;
  } else {
    chosen = [ordered[0], ordered[1]];
    const usedRoles = new Set<string>([
      classifyWeaponRole(ordered[0].id),
      classifyWeaponRole(ordered[1].id),
    ]);
    // Prioritize slots 3..5 first (the second battle trio), then slot 2
    const candidates = [...ordered.slice(3), ordered[2]];

    for (let i = 0; i < candidates.length && chosen.length < MAX_ENTRANCE_STINGS; i++) {
      const cand = candidates[i];
      const role = classifyWeaponRole(cand.id);
      if (!usedRoles.has(role)) {
        usedRoles.add(role);
        chosen.push(cand);
      }
    }
    for (let i = 0; i < candidates.length && chosen.length < MAX_ENTRANCE_STINGS; i++) {
      const cand = candidates[i];
      if (!chosen.some(item => item.id === cand.id)) {
        chosen.push(cand);
      }
    }
  }

  const staggerMs =
    chosen.length <= 3 ? STING_STAGGER_SHORT_MS : STING_STAGGER_FULL_MS;

  return chosen.map((w, idx) => ({
    weaponId: w.id,
    slot: idx,
    afterMs: initialDelayMs + idx * staggerMs,
    level: w.level,
  }));
}

const captureBandSnapshot = (): BandSnapshot => ({
  wasPlaying: safeCall(() => band.isPlaying, false),
  prevCurrent: safeCall(() => band.current, null as string | null),
  wasInFight: safeCall(() => band.inFight, false),
});

/**
 * Create a self-contained, zero-leak Highlight Reel soundtrack session.
 */
export function createReelSoundtrackSession(): ReelSoundtrackSession {
  let snapshot: BandSnapshot = captureBandSnapshot();
  let hasSynced = false;
  let enteredFight = false;
  let disposed = false;
  let beatSeq = 0;
  let lastMood: FightMood | null = null;
  let pendingPaused: boolean | null = null;
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();

  const clearPendingTimers = () => {
    for (const timer of pendingTimers) {
      clearTimeout(timer);
    }
    pendingTimers.clear();
  };

  const syncPrefsAndUnlock = (): { musicEnabled: boolean; sfxEnabled: boolean } => {
    const musicEnabled = safeCall(() => MusicStorage.get(), true);
    const sfxEnabled = safeCall(() => SoundStorage.get(), true);
    safeRun(() => setMusicEnabled(musicEnabled));
    safeRun(() => setSfxEnabled(sfxEnabled));
    if (musicEnabled || sfxEnabled) {
      safeRun(() => unlockAudio());
    }
    return { musicEnabled, sfxEnabled };
  };

  const scheduleFollowUpStings = (
    orderedWeapons: readonly NormalizedReelWeapon[],
    openingStings: readonly { weaponId: string }[],
    expectedSeq: number
  ) => {
    if (orderedWeapons.length <= openingStings.length) return;
    if (typeof setTimeout !== 'function') return;

    const alreadyFired = new Set(openingStings.map(s => s.weaponId));
    const remaining = orderedWeapons.filter(w => !alreadyFired.has(w.id));
    if (remaining.length === 0) return;

    const timer = setTimeout(() => {
      pendingTimers.delete(timer);
      if (disposed || beatSeq !== expectedSeq || lastMood?.paused) return;
      for (let i = 0; i < remaining.length; i++) {
        const w = remaining[i];
        safeRun(() => band.fire(w.id, i, i * STING_STAGGER_FULL_MS, w.level));
      }
    }, FOLLOWUP_STING_DELAY_MS);
    pendingTimers.add(timer);
  };

  const fireBeatEntranceCues = (
    input: ReelSoundtrackBeatInput,
    mood: FightMood,
    orderedWeapons: readonly NormalizedReelWeapon[],
    expectedSeq: number,
    sfxEnabled: boolean
  ) => {
    if (input.kind === 'cold_open') {
      if (sfxEnabled) {
        safeRun(() => band.cue('warDrum'));
        safeRun(() => band.cue('multStep', { amount: 2, afterMs: 120 }));
      }
      return;
    }

    if (input.kind === 'crew_finale') {
      if (sfxEnabled) {
        safeRun(() => band.cue('storyClimax'));
        safeRun(() => band.cue('star', { amount: input.won ? 3 : 2, afterMs: 120 }));
      }
      const stings = pickReelEntranceStings(orderedWeapons);
      for (let i = 0; i < stings.length; i++) {
        const s = stings[i];
        safeRun(() => band.fire(s.weaponId, s.slot, s.afterMs, s.level));
      }
      scheduleFollowUpStings(orderedWeapons, stings, expectedSeq);
      return;
    }

    // Hero Spotlight (`member_spotlight`) / Solo Greatest Hit (`greatest_hit`):
    // Offset sting #0 by `MS.quick` (180 ms) so audio lands frame-locked with `WeaponArsenalShowcase`'s visual entrance (never early).
    const stings = pickReelEntranceStings(orderedWeapons, MS.quick);
    for (let i = 0; i < stings.length; i++) {
      const s = stings[i];
      safeRun(() => band.fire(s.weaponId, s.slot, s.afterMs, s.level));
    }
    if (sfxEnabled && input.fighter) {
      const fighterName = input.fighter;
      safeRun(() => band.fighterCall(fighterName, 'cheer', { bypassCooldown: true }));
    }
    if (sfxEnabled && mood.evolutions.length > 0) {
      safeRun(() => band.cue('boonGain', { afterMs: 220 }));
    }
    scheduleFollowUpStings(orderedWeapons, stings, expectedSeq);
  };

  return {
    syncBeat(input, opts) {
      if (disposed) return;

      if (!hasSynced) {
        snapshot = captureBandSnapshot();
        hasSynced = true;
      }

      beatSeq += 1;
      const currentSeq = beatSeq;
      clearPendingTimers();

      const effectivePaused = input.paused ?? pendingPaused ?? false;
      pendingPaused = null;

      const orderedWeapons = resolveBeatWeapons(input);
      const mood = buildReelCelebrationMood({
        ...input,
        paused: effectivePaused,
      });
      lastMood = mood;

      const { musicEnabled, sfxEnabled } = syncPrefsAndUnlock();

      if (musicEnabled) {
        if (!enteredFight) {
          safeRun(() => band.enterFight(mood));
          enteredFight = true;
        } else {
          safeRun(() => band.setMood(mood));
          if (!mood.paused && !safeCall(() => band.isPlaying, false)) {
            safeRun(() => band.play(mood.arrangement));
          }
        }
      } else if (enteredFight) {
        safeRun(() => band.leaveFight());
        enteredFight = false;
      }

      const shouldTriggerStings = opts?.triggerStings ?? !mood.paused;
      if (shouldTriggerStings && (musicEnabled || sfxEnabled)) {
        fireBeatEntranceCues(input, mood, orderedWeapons, currentSeq, sfxEnabled);
      }
    },

    setPaused(paused) {
      if (disposed) return;
      if (paused) {
        clearPendingTimers();
      }
      if (!lastMood) {
        pendingPaused = paused;
        return;
      }
      const nextMood: FightMood = { ...lastMood, paused };
      lastMood = nextMood;

      const musicEnabled = safeCall(() => MusicStorage.get(), true);
      if (!musicEnabled) return;

      if (!paused) {
        safeRun(() => unlockAudio());
      }
      if (enteredFight) {
        safeRun(() => band.setMood(nextMood));
        if (!paused && !safeCall(() => band.isPlaying, false)) {
          safeRun(() => band.play(nextMood.arrangement));
        }
      } else if (!paused) {
        safeRun(() => band.enterFight(nextMood));
        enteredFight = true;
      }
    },

    prepareForVideoCapture() {
      if (disposed) return;
      const { musicEnabled } = syncPrefsAndUnlock();
      const mood = lastMood;
      if (musicEnabled && mood) {
        if (!enteredFight) {
          safeRun(() => band.enterFight(mood));
          enteredFight = true;
        } else if (!mood.paused && !safeCall(() => band.isPlaying, false)) {
          safeRun(() => band.play(mood.arrangement));
        }
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      beatSeq += 1;
      clearPendingTimers();
      enteredFight = false;
      lastMood = null;

      safeRun(() => band.leaveFight());
      safeRun(() => band.setLoadoutPreview(null));

      if (snapshot.wasPlaying && snapshot.prevCurrent) {
        const musicEnabled = safeCall(() => MusicStorage.get(), true);
        if (musicEnabled) {
          safeRun(() => band.play(snapshot.prevCurrent!));
        } else {
          safeRun(() => band.stop());
        }
      } else {
        safeRun(() => band.stop());
      }
    },
  };
}
