/**
 * Starfall Summit — Dynamic Pre-Fight Challenges & Concrete Loot Rewards.
 *
 * Reuses Adventure Mode's canonical `challengeProgress` and `describeChallenge`
 * so challenge evaluation shares 100% of combat truth without duplicate logic.
 */
import type { Weapon } from '@/types';
import type { ChallengeDef, LevelDef, RunState, SynergyAttrId } from '@/adventure/types';
import { challengeProgress, describeChallenge } from '@/adventure/engine/challenges';
import { createFoe } from '@/adventure/data/foes';
import { createEnemy, isEnemyRegistered } from '@/utils/enemyFactory';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { weaponSynergyAttrs } from '@/adventure/data/synergy';
import { liveSources } from '@/adventure/engine/sources';
import type { Rng } from '@/adventure/engine/rng';
import type {
  SpireBattleChallenge,
  SpireChallengeRewardKind,
  SpireChallengeResult,
  SpireEncounter,
  SpireRun,
} from '../types';
import { FINAL_SUMMIT_ACT } from '../data/encounters';
import { buildSpireWeaponBuilds, spireEquippedEvolutions } from './bridge';

const CHALLENGE_LABEL_OVERRIDES: Partial<Record<ChallengeDef['kind'], string>> = {
  fullHearts: "Don't lose a Heart",
  noMistakes: 'Win with 0 wrong matches',
};

const formatSpireChallengeText = (def: ChallengeDef, foeName: string): string => {
  const override = CHALLENGE_LABEL_OVERRIDES[def.kind];
  if (override) return override;
  const dummyLevel = {
    challenge: def,
    foes: [{ name: foeName }],
  } as unknown as LevelDef;
  return describeChallenge(dummyLevel);
};

interface CandidateChallenge {
  challenge: ChallengeDef;
  inspiredBy?: string;
}

/**
 * True iff `w` can proactively trigger board explosions during normal Sets
 * (never non-explosive Destruction weapons like Twin Seed, Prismatic Ray,
 * Chaos Shard, Soul Harvest, hurt-only Revenge Linker, or
 * full-heart-gated Life Link whose own `+maxHealth` makes climbers start below full HP).
 */
export const weaponCanTriggerExplosions = (w: Weapon): boolean => {
  if (w.specialEffect === 'explosive') return true;
  if ((w.effects?.explosionChance ?? 0) >= 15) return true;
  const srcs = liveSources({ weapons: [w], weaponEvolutions: [], boardLength: 12 });
  return srcs.some(({ source }) =>
    (source.rules ?? []).some(
      r =>
        r.trigger.on !== 'hurt' &&
        !(r.when ?? []).some(cond => cond.kind === 'heartsFull') &&
        r.effects.some(e => e.do === 'explode')
    )
  );
};

const METADATA_RNG = (): number => 0;

/** True iff any foe in `encounter` disables manual Hints (e.g. The Reaper, Creeping Shadow). */
const encounterDisablesManualHints = (encounter: SpireEncounter): boolean => {
  for (const foeDef of encounter.foes ?? []) {
    const { foe, sparring } = createFoe(foeDef, METADATA_RNG);
    if (!sparring && foe.getUIModifiers().disableManualHint) return true;
    const fallbackName = foeDef.enemy ?? foeDef.name;
    if (sparring && fallbackName && isEnemyRegistered(fallbackName)) {
      if (createEnemy(fallbackName, METADATA_RNG).getUIModifiers().disableManualHint) return true;
    }
  }
  if (encounter.name && isEnemyRegistered(encounter.name)) {
    if (createEnemy(encounter.name, METADATA_RNG).getUIModifiers().disableManualHint) return true;
  }
  return false;
};

const roundCleanDamageTarget = (raw: number, floor: number): number => {
  const v = Math.max(floor, Math.round(raw));
  if (v < 1000) return Math.round(v / 50) * 50;
  const pow = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.max(floor, Math.round(v / pow) * pow);
};

/** Encounter-HP-scaled single-match hit target (~35% of encounter HP, cleanly rounded across Acts 1–20+). */
export const scaledSpireBigHitTarget = (encounter: Pick<SpireEncounter, 'foes'>, act: number): number => {
  const totalHp = (encounter.foes ?? []).reduce((sum, f) => sum + (f.hp ?? 0), 0);
  const fallback = act >= 3 ? 5_000_000 : act === 2 ? 250_000 : 1_500;
  if (totalHp <= 0) return fallback;
  return roundCleanDamageTarget(totalHp * 0.35, 300);
};

/** Encounter-HP-scaled Overkill knockout target (~20% of encounter HP, cleanly rounded). */
export const scaledSpireOverkillTarget = (encounter: Pick<SpireEncounter, 'foes'>, act: number): number => {
  const totalHp = (encounter.foes ?? []).reduce((sum, f) => sum + (f.hp ?? 0), 0);
  const fallback = act >= 3 ? 2_500_000 : act === 2 ? 120_000 : 800;
  if (totalHp <= 0) return fallback;
  return roundCleanDamageTarget(totalHp * 0.2, 200);
};

const buildWeaponInspiredCandidates = (
  run: Pick<SpireRun, 'weapons' | 'act' | 'unlockedEvolutions' | 'equippedEvolutions'> & {
    weaponLevels?: SpireRun['weaponLevels'];
  },
  encounter: SpireEncounter
): CandidateChallenge[] => {
  const candidates: CandidateChallenge[] = [];
  const seenKinds = new Set<string>();
  const builds = run.weaponLevels ? buildSpireWeaponBuilds({ weaponLevels: run.weaponLevels }) : undefined;

  const pushUnique = (c: ChallengeDef, inspiredBy?: string) => {
    if (seenKinds.has(c.kind)) return;
    seenKinds.add(c.kind);
    candidates.push({ challenge: c, inspiredBy });
  };

  for (const wid of run.weapons) {
    const w = getArmoryWeapon(wid, builds);
    const attrs = new Set<SynergyAttrId>(weaponSynergyAttrs(wid));
    const wName = w?.name ?? wid;

    if (w && weaponCanTriggerExplosions(w)) {
      pushUnique(
        { kind: 'explosions', n: run.act >= 2 ? 3 : 2 },
        `Inspired by ${wName}`
      );
    }
    if (attrs.has('prism') || attrs.has('holo') || wid === 'rainbow-charm') {
      pushUnique(
        { kind: 'rainbows', n: run.act >= 2 ? 2 : 1 },
        `Inspired by ${wName}`
      );
    }
    if (attrs.has('streaks')) {
      pushUnique(
        { kind: 'comboReach', n: run.act >= 2 ? 4 : 3 },
        `Inspired by ${wName}`
      );
    }
    if (attrs.has('field_size') || attrs.has('coins') || attrs.has('marks')) {
      pushUnique(
        { kind: 'bonusCards', n: run.act >= 2 ? 4 : 3 },
        `Inspired by ${wName}`
      );
    }
    if (attrs.has('board_power') || attrs.has('vitality') || attrs.has('echoes')) {
      pushUnique(
        { kind: 'bigHit', n: scaledSpireBigHitTarget(encounter, run.act) },
        `Inspired by ${wName}`
      );
    }
  }

  const equippedEvoWeapons = Object.keys(spireEquippedEvolutions(run));
  if (equippedEvoWeapons.length > 0) {
    const firstW = getArmoryWeapon(equippedEvoWeapons[0], builds)?.name;
    pushUnique(
      { kind: 'evolutions', n: 1 },
      firstW ? `Inspired by ${firstW} Evolution` : 'Evolution Mastery'
    );
  }

  if (encounter.hazards?.snares || encounter.hazards?.timeBombs) {
    pushUnique({ kind: 'defuseTraps', n: 2 }, `Vs ${encounter.name}`);
  }

  // Universal creative pattern & power fallbacks so every build gets varied options without back-to-back repeats
  pushUnique({ kind: 'allDiffSets', n: 2 }, 'Pattern Mastery');
  pushUnique({ kind: 'diffNumberSets', n: 3 }, 'Pattern Mastery');
  pushUnique({ kind: 'sameRowSets', n: 2 }, 'Board Geometry');
  pushUnique({ kind: 'oneDiffSets', n: 3 }, 'Sharp Eyes');
  pushUnique({ kind: 'colorSweep' }, 'Palette Mastery');
  pushUnique({ kind: 'shapeSweep' }, 'Shape Mastery');
  pushUnique({ kind: 'purityChain', n: 2 }, 'Pattern Mastery');
  pushUnique({ kind: 'bigHit', n: scaledSpireBigHitTarget(encounter, run.act) }, 'Power Surge');
  pushUnique({ kind: 'maxOverkill', n: scaledSpireOverkillTarget(encounter, run.act) }, 'Knockout Flair');
  pushUnique({ kind: 'rainbows', n: 2 }, 'Color Mastery');

  return candidates;
};

const rewardForSlot = (
  kind: SpireChallengeRewardKind,
  amount?: number
): { rewardKind: SpireChallengeRewardKind; rewardLabel: string; rewardAmount?: number } => {
  switch (kind) {
    case 'upgrade_weapon':
      return { rewardKind: 'upgrade_weapon', rewardLabel: 'Upgraded Weapon Draft' };
    case 'heal_heart':
      return { rewardKind: 'heal_heart', rewardLabel: '+1 ♥ Heal', rewardAmount: 1 };
    case 'free_reroll':
      return { rewardKind: 'free_reroll', rewardLabel: 'Free Reroll' };
    case 'bonus_coins': {
      const coins = amount ?? 45;
      return { rewardKind: 'bonus_coins', rewardLabel: `+${coins} Coins Bonus`, rewardAmount: coins };
    }
    case 'swap_forge':
      return { rewardKind: 'swap_forge', rewardLabel: 'Swap Forge' };
  }
};

/**
 * Deterministically roll 2 dynamic combat challenges for a Starfall Summit encounter:
 *  - #1 Build/Weapon-inspired challenge (reflects held belt weapons & encounter hazards)
 *  - #2 Tactical mastery challenge (no Heart loss, 0 mistakes, remaining time, etc.)
 * Never rolls any challenge kind used in the immediately preceding battle (`run.lastChallengeKinds`).
 * Returns `[]` on the Final Summit Boss (no post-victory upgrades on campaign clear).
 */
export const generateSpireChallenges = (
  run: Pick<
    SpireRun,
    'weapons' | 'act' | 'hearts' | 'maxHearts' | 'endless' | 'stats' | 'unlockedEvolutions' | 'equippedEvolutions'
  > & {
    weaponLevels?: SpireRun['weaponLevels'];
    lastChallengeKinds?: readonly string[];
    startingHints?: SpireRun['startingHints'];
    upgrades?: SpireRun['upgrades'];
  },
  encounter: SpireEncounter,
  rng: Rng
): SpireBattleChallenge[] => {
  if (encounter.kind === 'boss' && run.act === FINAL_SUMMIT_ACT && !run.endless) {
    return [];
  }

  const recentKinds = new Set<string>(run.lastChallengeKinds ?? []);
  const fullWeaponPool = buildWeaponInspiredCandidates(run, encounter);
  const freshWeaponPool = fullWeaponPool.filter(c => !recentKinds.has(c.challenge.kind));
  const weaponPool = freshWeaponPool.length > 0 ? freshWeaponPool : fullWeaponPool;
  const firstPick = weaponPool[0]
    ? weaponPool[Math.floor(rng.next() * Math.min(3, weaponPool.length))]
    : { challenge: { kind: 'allDiffSets', n: 2 } as ChallengeDef, inspiredBy: 'Pattern Mastery' };

  const effectiveStartingHints =
    (run.startingHints ?? 2) + Math.max(0, run.upgrades?.sharp_eyes ?? 0);
  const canUseHintsLeft =
    effectiveStartingHints >= 1 && !encounterDisablesManualHints(encounter);

  const masteryRaw: CandidateChallenge[] = [
    { challenge: { kind: 'fullHearts' }, inspiredBy: 'Clean Defense' },
    { challenge: { kind: 'noMistakes' }, inspiredBy: 'Precision Play' },
    {
      challenge: { kind: 'timeLeft', n: Math.max(15, Math.round(encounter.timer * 0.2)) },
      inspiredBy: 'Speed Clear',
    },
    { challenge: { kind: 'streak', n: run.act >= 2 ? 5 : 4 }, inspiredBy: 'Hot Streak' },
    ...(canUseHintsLeft
      ? [{ challenge: { kind: 'hintsLeft', n: 1 } as ChallengeDef, inspiredBy: 'Sharp Eyes' }]
      : []),
  ];
  const freshMastery = masteryRaw.filter(
    c => c.challenge.kind !== firstPick.challenge.kind && !recentKinds.has(c.challenge.kind)
  );
  const masteryPool =
    freshMastery.length > 0
      ? freshMastery
      : masteryRaw.filter(c => c.challenge.kind !== firstPick.challenge.kind);

  const secondPick =
    rng.pick(masteryPool) ?? ({ challenge: { kind: 'fullHearts' }, inspiredBy: 'Clean Defense' } as CandidateChallenge);

  const swapInSlot1 =
    encounter.kind === 'elite' ||
    encounter.kind === 'boss' ||
    (encounter.kind === 'skirmish' && ((run.stats.skirmishesWon + 1) % 2 === 1));

  // Every non-Final-Boss battle guarantees 1 of the 2 challenges unlocks the Swap Forge:
  //  - Odd Skirmishes, Elites, Endless Bosses: Slot 1 = 'swap_forge', Slot 2 = survival/economy
  //  - Even Skirmishes: Slot 1 = 'upgrade_weapon', Slot 2 = 'swap_forge'
  const slot1Reward = swapInSlot1
    ? rewardForSlot('swap_forge')
    : rewardForSlot('upgrade_weapon');

  const slot2Kind: SpireChallengeRewardKind =
    swapInSlot1
      ? run.hearts < run.maxHearts
        ? 'heal_heart'
        : rng.next() < 0.5
          ? 'free_reroll'
          : 'bonus_coins'
      : 'swap_forge';
  const slot2Reward = rewardForSlot(slot2Kind, slot2Kind === 'bonus_coins' ? 40 + run.act * 10 : undefined);

  return [
    {
      id: `ch-${encounter.id}-1`,
      challenge: firstPick.challenge,
      text: formatSpireChallengeText(firstPick.challenge, encounter.name),
      inspiredBy: firstPick.inspiredBy,
      ...slot1Reward,
    },
    {
      id: `ch-${encounter.id}-2`,
      challenge: secondPick.challenge,
      text: formatSpireChallengeText(secondPick.challenge, encounter.name),
      inspiredBy: secondPick.inspiredBy,
      ...slot2Reward,
    },
  ];
};

/** Evaluate all active Starfall Summit fight challenges against the resolved `RunState`. */
export const evaluateSpireChallenges = (
  challenges: readonly SpireBattleChallenge[],
  fightRun: RunState
): SpireChallengeResult[] => {
  if (!challenges.length) return [];
  return challenges.map(c => {
    const evalRun: RunState = {
      ...fightRun,
      level: {
        ...fightRun.level,
        challenge: c.challenge,
      },
    };
    const prog = challengeProgress(evalRun);
    return {
      ...c,
      completed: prog.met,
      detail: prog.met ? 'Complete!' : prog.text,
    };
  });
};
