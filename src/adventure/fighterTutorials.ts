/**
 * Fighter Mechanics Tutorials (Adventure Mode Practice Drills).
 *
 * Mirrors the exact "show, then say — live on the board" clarity of World 1-1:
 *  - Zero pre-fight lecture slides; you learn on a live, zero-pressure sandbox board.
 *  - No weapon or late-game clutter so ONLY the fighter's core passives shine.
 *  - Deterministic opening seed guarantees the exact showcase Set on Move 1
 *    (e.g., All-Bolts for Chill Capybara, Rainbow for Emperor Penguin,
 *    Power/Holo bonus card for Corgi & Monkey, 1-diff Set for Plump Pig,
 *    1-feature near-miss for Bandit Raccoon).
 *  - Short 2–3 step drills (~15–25s) with live glowing cards, fighter-voiced
 *    StageBubble lines, and instant exit at any time.
 */
import type { AttributeName, Card, CharacterName } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import type { AdventureSave, FeatureFlag, LevelDef, RunState } from './types';
import { getLevel } from './data/levels';
import {
  companionVoice,
  evaluateTripleTraits,
  explainInvalidPick,
  resolvePracticeLevel,
  type GuidedBoardHint,
} from './coach';
import { createRun } from './engine/run';
import { allSets, countDifferentAttributes, isSelectable } from './engine/sets';
import { isInPerfectWindow } from './engine/parry';
import { beatPocketForValues, isCardWhiteHotEmber, patientWindowMsForMods } from './engine/passives';

export interface FighterTutorialMeta {
  fighter: CharacterName;
  /** 1-sentence Mom-readable pitch for the optional pre-tutorial prompt */
  shortPitch: string;
  /** 1-sentence celebratory takeaway shown when all steps finish */
  takeaway: string;
  /** Approximate duration shown on the prompt CTA (seconds) */
  estimatedSeconds: number;
  /** Short labels for step dots & accessibility */
  stepTitles: readonly string[];
  /** Auto-triggers practice enemy attack wind-ups (Axolotl) */
  usesParry?: boolean;
  /** Keeps TraitChecks strip visible when traits/differences are the core lesson */
  showsTraitChecks?: boolean;
}

export const FIGHTER_TUTORIALS: Record<CharacterName, FighterTutorialMeta> = {
  'Orange Tabby': {
    fighter: 'Orange Tabby',
    shortPitch: "Try Orange Tabby's +4 claw bonus, Wave-1 Shield, and comeback power in a quick practice drill.",
    takeaway: 'Tabby adds +4 claws on every match (+3 per missing heart), starts Wave 1 with a Shield, and survives one knockout!',
    estimatedSeconds: 15,
    stepTitles: ['Claw Bonus', 'One More'],
  },
  'Sly Fox': {
    fighter: 'Sly Fox',
    shortPitch: "Practice Sly Fox's fast 6-second Combo chain and +10 / ×1.35 Hot Streak finisher.",
    takeaway: 'Match within 6s to build Combo (+3 each), and unleash Hot Streak (+10 & ×1.35) every 3 steps!',
    estimatedSeconds: 20,
    stepTitles: ['Start Fast', 'Build Combo', 'Hot Streak!'],
  },
  Panda: {
    fighter: 'Panda',
    shortPitch: "Test Panda's Wave Overshield blocking a hit to charge Grudge (+6), then unleash it.",
    takeaway: 'Thick Hide starts every wave with a Shield — blocking a hit or losing a heart fuels Grudge (+6) on your next match!',
    estimatedSeconds: 15,
    stepTitles: ['Block & Charge', 'Unleash Grudge'],
  },
  'Emperor Penguin': {
    fighter: 'Emperor Penguin',
    shortPitch: "Feel Emperor Penguin's 5-second Patience bonus and Rainbow Match Deep Freeze.",
    takeaway: 'Wait 5s+ for +5 Patience hits, and match all 3 colors (Rainbow) to Freeze timers while Patience keeps charging!',
    estimatedSeconds: 20,
    stepTitles: ['Wait for Patience', 'Deep Freeze'],
    showsTraitChecks: true,
  },
  Corgi: {
    fighter: 'Corgi',
    shortPitch: "Practice Fetching fresh bonus cards and triggering Corgi's 5th-match Zoomies board refresh.",
    takeaway: 'Match glowing bonus cards to Fetch more, and every 5th match unleashes Zoomies (fresh board, 2 Power cards & Shield)!',
    estimatedSeconds: 20,
    stepTitles: ['Fetch Bonus', 'Zoomies!'],
  },
  Axolotl: {
    fighter: 'Axolotl',
    shortPitch: "Practice Axolotl's wider golden Perfect Parry window and Big Scoop free Echo Matches.",
    takeaway: 'Parry enemy attacks (wider gold sweet spot!) for +8 splash damage and +2 speed toward Big Scoop Echo Matches!',
    estimatedSeconds: 20,
    stepTitles: ['Tidal Counter', 'Big Scoop Echo'],
    usesParry: true,
  },
  'Cairn Turtle': {
    fighter: 'Cairn Turtle',
    shortPitch: "Carve a Sticky Cairn, grow it through matches, and shatter it in a 2×2 blast.",
    takeaway: 'Carve a Sticky Cairn, then keep matching through it to grow and shatter it in a 2×2 blast!',
    estimatedSeconds: 20,
    stepTitles: ['Carve Cairn', 'Grow Cairn', 'Shatter!'],
  },
  'Ember Tiger': {
    fighter: 'Ember Tiger',
    shortPitch: "Ignite burning Ember cards and catch them White-Hot right before they turn to Ash.",
    takeaway: 'Match burning Embers before they turn to Ash — catch them White-Hot in the final 2.5s for massive damage!',
    estimatedSeconds: 20,
    stepTitles: ['Light Ember', 'Devour Ember'],
  },
  'Plump Pig': {
    fighter: 'Plump Pig',
    shortPitch: "Climb Plump Pig's Chromatic Ladder from 1 differing feature up to 2 and 3 in a row.",
    takeaway: 'Climb differing features in order (1 → 2 → 3) for rising damage — never repeat the same count twice!',
    estimatedSeconds: 20,
    stepTitles: ['1 Difference', '2 Differences', 'All 3 Different'],
    showsTraitChecks: true,
  },
  'Bandit Raccoon': {
    fighter: 'Bandit Raccoon',
    shortPitch: "Use Bandit Raccoon's Counterfeit Stamp to turn a 1-feature near-miss into a boosted Contraband hit.",
    takeaway: 'With your Stamp ready (or Graces held), play 1-feature near-misses for boosted Contraband hits — avoid 2+ misses!',
    estimatedSeconds: 15,
    stepTitles: ['Forge Contraband', 'Recharge Stamp'],
    showsTraitChecks: true,
  },
  'Crafty Platypus': {
    fighter: 'Crafty Platypus',
    shortPitch: "Watch a fresh card flash before flipping face-down, then match it blind for a Shell Game bonus.",
    takeaway: 'Memorize newly dealt cards before they flip face-down — matching them chains ×1.30, ×1.60, ×1.90… (Peek is free)!',
    estimatedSeconds: 20,
    stepTitles: ['Watch Flip', 'Match Face-Down'],
  },
  'Chill Capybara': {
    fighter: 'Chill Capybara',
    shortPitch: "Match 3 Bolts to summon a 7-second Voltaic Storm and score a huge extra-feature hit.",
    takeaway: 'Match 3 Bolts to summon a 7s Storm (+1 board feature & ×4 damage) — always land 1 unhinted match before it ends!',
    estimatedSeconds: 20,
    stepTitles: ['Call the Storm', 'Ride the Storm'],
    showsTraitChecks: true,
  },
  'Sleepy Sloth': {
    fighter: 'Sleepy Sloth',
    shortPitch: "Let Nap Charge climb, then snap two matches back-to-back within 3 seconds.",
    takeaway: 'Pre-spot 2 Sets while Nap Charge builds up to ×1.5, then snap Match 2 within 3s (and Match 3 for ×2)!',
    estimatedSeconds: 20,
    stepTitles: ['Nap Charge', '3-Second Snap'],
  },
  'March Hare': {
    fighter: 'March Hare',
    shortPitch: "Feel March Hare's pulsing 4/4 Beat Pocket and match inside the green ON BEAT window.",
    takeaway: 'Watch the pulsing beat bar — match inside the green ON BEAT zone to stack Harmony (never rush or drag)!',
    estimatedSeconds: 20,
    stepTitles: ['Downbeat Opener', 'Catch the Beat'],
  },
  Monkey: {
    fighter: 'Monkey',
    shortPitch: "Practice Monkey's tap order: 1st & 2nd cards count half (½×), and your 3rd card counts triple (3×)!",
    takeaway: 'Your 1st & 2nd picks count half (½×), and your 3rd pick counts triple (3×) — always tap your best bonus card LAST!',
    estimatedSeconds: 20,
    stepTitles: ['Crown 3rd Card', 'Try Again'],
  },
};

export interface FighterTutorialTracker {
  fighter: CharacterName;
  stepIndex: number;
  completed: boolean;
  seenEventSeq: number;
  eventsSeen: Record<string, number>;
  /** Matches count when Bandit Raccoon forged Contraband (so we detect 1 honest match after) */
  matchesAtContraband: number | null;
}

export const createFighterTutorialTracker = (fighter: CharacterName): FighterTutorialTracker => ({
  fighter,
  stepIndex: 0,
  completed: false,
  seenEventSeq: 0,
  eventsSeen: {},
  matchesAtContraband: null,
});

export const totalStepsForFighter = (fighter: CharacterName, attrCount: number): number => {
  if (fighter === 'Plump Pig') return Math.max(2, Math.min(3, attrCount));
  return FIGHTER_TUTORIALS[fighter].stepTitles.length;
};

/** Pure monotonic step advancement driven directly off authentic RunState events & passive state. */
export const advanceFighterTutorialTracker = (
  prev: FighterTutorialTracker,
  run: RunState
): FighterTutorialTracker => {
  const newEvents = run.events.filter(e => e.id > prev.seenEventSeq);
  let seenEventSeq = prev.seenEventSeq;
  let eventsSeen = prev.eventsSeen;
  let matchesAtContraband = prev.matchesAtContraband;

  if (newEvents.length > 0) {
    eventsSeen = { ...prev.eventsSeen };
    for (const ev of newEvents) {
      if (ev.id > seenEventSeq) seenEventSeq = ev.id;
      eventsSeen[ev.type] = (eventsSeen[ev.type] ?? 0) + 1;
      if (ev.type === 'contraband' && matchesAtContraband === null) {
        matchesAtContraband = run.matches;
      }
    }
  }

  let stepIndex = prev.stepIndex;
  let completed = prev.completed;
  const count = (type: string) => eventsSeen[type] ?? 0;

  if (!completed) {
    switch (prev.fighter) {
      case 'Orange Tabby': {
        if (run.matches >= 1) stepIndex = Math.max(stepIndex, 1);
        if (run.matches >= 2) completed = true;
        break;
      }
      case 'Sly Fox': {
        if (run.matches >= 1) stepIndex = Math.max(stepIndex, 1);
        if (run.passive.hotStreak || count('hot_streak') >= 1 || count('hot_streak_hit') >= 1) {
          stepIndex = Math.max(stepIndex, 2);
        }
        if (count('hot_streak_hit') >= 1) completed = true;
        break;
      }
      case 'Panda': {
        if (run.passive.grudge > 0 || count('shield_blocked') >= 1 || count('grudge') >= 1 || count('grudge_release') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (count('grudge_release') >= 1) completed = true;
        break;
      }
      case 'Emperor Penguin': {
        if (count('patience') >= 1 || run.fightMetrics.patientSets >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (stepIndex >= 1 && (count('freeze') >= 1 || run.fightMetrics.freezes >= 1)) {
          completed = true;
        }
        break;
      }
      case 'Corgi': {
        if (count('fetch') >= 1) stepIndex = Math.max(stepIndex, 1);
        if (count('redeal') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
          completed = true;
        }
        break;
      }
      case 'Axolotl': {
        if (run.passive.tidalCounters >= 1 || count('tidal_counter') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (count('scoop') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
          completed = true;
        }
        break;
      }
      case 'Cairn Turtle': {
        const maxCairnTier = run.board.reduce((mx, c) => Math.max(mx, c.cairnTier ?? 0), 0);
        if (count('cairn_petrify') >= 1 || maxCairnTier >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (count('cairn_chisel') >= 1 || maxCairnTier >= 2 || run.passive.cairnShatteredCount >= 1) {
          stepIndex = Math.max(stepIndex, 2);
        }
        if (run.passive.cairnShatteredCount >= 1 || count('cairn_shatter') >= 1) {
          stepIndex = Math.max(stepIndex, 2);
          completed = true;
        }
        break;
      }
      case 'Ember Tiger': {
        const hasEmber = run.board.some(c => !c.isDud && (c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0));
        if (count('ember_kindle') >= 1 || hasEmber || count('ember_devour') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (count('ember_devour') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
          completed = true;
        }
        break;
      }
      case 'Plump Pig': {
        const targetRungs = totalStepsForFighter('Plump Pig', run.attributes.length);
        // Track live rung while active so the progress strip mirrors the live ladder cleanly
        const liveRung = run.passive.prismRung;
        if (liveRung >= targetRungs) {
          stepIndex = targetRungs - 1;
          completed = true;
        } else {
          stepIndex = Math.min(targetRungs - 1, Math.max(0, liveRung));
        }
        break;
      }
      case 'Bandit Raccoon': {
        if (count('contraband') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
          if (matchesAtContraband === null) matchesAtContraband = run.matches;
        }
        if (stepIndex >= 1 && matchesAtContraband !== null && run.matches > matchesAtContraband) {
          completed = true;
        }
        break;
      }
      case 'Crafty Platypus': {
        if (run.matches >= 1 || count('shell_veil') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (count('shell_match') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
          completed = true;
        }
        break;
      }
      case 'Chill Capybara': {
        if (run.passive.stormTier >= 1 || count('storm_start') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (run.passive.stormSatisfied || count('storm_satisfied') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
          completed = true;
        }
        break;
      }
      case 'Sleepy Sloth': {
        if (run.passive.viperFlurryStep >= 1 || count('viper_strike') >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (run.passive.viperFlurryStep >= 2 || count('viper_strike') >= 2) {
          stepIndex = Math.max(stepIndex, 1);
          completed = true;
        }
        break;
      }
      case 'March Hare': {
        if (run.matches >= 1 || run.passive.hareHarmony >= 1) {
          stepIndex = Math.max(stepIndex, 1);
        }
        if (run.passive.hareHarmony >= 2) {
          stepIndex = Math.max(stepIndex, 1);
          completed = true;
        }
        break;
      }
      case 'Monkey': {
        if (run.matches >= 1) stepIndex = Math.max(stepIndex, 1);
        if (run.matches >= 2) completed = true;
        break;
      }
    }
  }

  if (
    stepIndex === prev.stepIndex &&
    completed === prev.completed &&
    seenEventSeq === prev.seenEventSeq &&
    eventsSeen === prev.eventsSeen &&
    matchesAtContraband === prev.matchesAtContraband
  ) {
    return prev;
  }
  return {
    ...prev,
    stepIndex,
    completed,
    seenEventSeq,
    eventsSeen,
    matchesAtContraband,
  };
};

// ─── Board search helpers ───────────────────────────────────────────────────

const isBonusCard = (c: Card): boolean =>
  (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || Boolean(c.holo);

const isAllColorsDiff = (cards: readonly Card[]): boolean =>
  cards.length === 3 && new Set(cards.map(c => c.color)).size === 3;

const isAllBolts = (cards: readonly Card[]): boolean =>
  cards.length === 3 && cards.every(c => c.shape === 'squiggle');

/** Find 3 selectable cards failing on `exactInvalidCount` traits (e.g. 1 for Bandit Raccoon, 2 for Panda). */
export const findMismatchTriple = (
  cards: readonly Card[],
  attributes: readonly AttributeName[],
  exactInvalidCount: number
): Card[] | null => {
  const n = cards.length;
  for (let i = 0; i < n - 2; i++) {
    for (let j = i + 1; j < n - 1; j++) {
      for (let k = j + 1; k < n; k++) {
        const triple = [cards[i], cards[j], cards[k]];
        const res = isValidCombination(triple, [...attributes]);
        if (!res.isValid && res.invalidAttributes.length === exactInvalidCount) {
          return triple;
        }
      }
    }
  }
  return null;
};

/** Prefer a Set that already includes the player's currently held cards when valid. */
const preferWithHeld = (sets: Card[][], held: readonly Card[]): Card[] | null => {
  if (sets.length === 0) return null;
  if (held.length > 0) {
    const matching = sets.find(s => held.every(h => s.some(c => c.id === h.id)));
    if (matching) return matching;
  }
  return sets[0];
};

const tapCountCue = (
  selectedCards: readonly Card[],
  target: readonly Card[],
  ask: string
): string => {
  if (selectedCards.length === 0) return ask;
  const targetIds = new Set(target.map(c => c.id));
  if (selectedCards.every(c => targetIds.has(c.id))) {
    return selectedCards.length === 1 ? 'Two more!' : 'One more!';
  }
  return ask;
};

export interface FighterTutorialGuidance {
  hint: GuidedBoardHint;
  stepIndex: number;
  totalSteps: number;
  stepTitle: string;
  stepGoal: string;
  completed: boolean;
  takeaway: string;
  wantsParryWindup: boolean;
  showTraitChecks: boolean;
  addedTrait?: AttributeName | null;
}

/**
 * Compute live board highlights, speech bubble line, and tutorial progress strip
 * for the active fighter tutorial step.
 */
export const computeFighterTutorialGuidance = (
  run: RunState,
  tracker: FighterTutorialTracker,
  opts: {
    selectedCount?: number;
    selectedCards?: readonly Card[];
    mistakeNote?: string | null;
    mistakeCards?: readonly Card[] | null;
    colorblind?: boolean;
    returnLabel?: string;
  } = {}
): FighterTutorialGuidance => {
  const meta = FIGHTER_TUTORIALS[tracker.fighter];
  const voice = companionVoice(tracker.fighter);
  const totalSteps = totalStepsForFighter(tracker.fighter, run.attributes.length);
  const clampedStep = Math.min(tracker.stepIndex, totalSteps - 1);
  const stepTitle = meta.stepTitles[clampedStep] ?? meta.stepTitles[meta.stepTitles.length - 1];
  const selectedCount = opts.selectedCount ?? 0;
  const selectedCards = opts.selectedCards ?? [];
  const colorblind = Boolean(opts.colorblind);

  const available = run.board.filter(c => isSelectable(c) && !run.replacing.includes(c.id));
  const sets = allSets(available, run.attributes);
  const othersOf = (glowIds: readonly string[]) =>
    run.board.filter(c => !glowIds.includes(c.id)).map(c => c.id);

  const stormAddedList = run.passive.stormAddedAttrs ?? [];
  const latestStormTrait = stormAddedList.length > 0 ? stormAddedList[stormAddedList.length - 1] : null;
  const showTraitChecks = Boolean(
    meta.showsTraitChecks &&
      (tracker.fighter !== 'Chill Capybara' || run.passive.stormTier > 0) &&
      (tracker.fighter !== 'Emperor Penguin' || clampedStep >= 1)
  );

  // Completed state: celebrate and let them keep playing freely or return
  if (tracker.completed) {
    const doneCta = opts.returnLabel ?? 'Done';
    return {
      hint: {
        glowIds: [],
        dimIds: [],
        dimOpacity: 1,
        message: `${voice.cheer} You've got ${tracker.fighter} down! Keep practicing or tap ${doneCta}!`,
        mood: 'victory',
        kind: 'cheer',
      },
      stepIndex: totalSteps - 1,
      totalSteps,
      stepTitle: 'Complete!',
      stepGoal: meta.takeaway,
      completed: true,
      takeaway: meta.takeaway,
      wantsParryWindup: false,
      showTraitChecks: false,
      addedTrait: latestStormTrait,
    };
  }

  // While a matched Set is flying off the board, keep a crisp celebratory line instead of flashing next-step highlights early
  if (run.replacing.length > 0 && run.matches > 0) {
    return {
      hint: {
        glowIds: [],
        dimIds: [],
        dimOpacity: 1,
        message: `${voice.cheer} Nice hit!`,
        mood: 'victory',
        kind: 'cheer',
      },
      stepIndex: clampedStep,
      totalSteps,
      stepTitle,
      stepGoal: stepTitle,
      completed: false,
      takeaway: meta.takeaway,
      wantsParryWindup: false,
      showTraitChecks,
      addedTrait: latestStormTrait,
    };
  }

  // Mistake helper (except Panda Step 0 & Bandit Raccoon Step 0 where intentional non-matches ARE the lesson!)
  const intentionalNonMatchStep =
    (tracker.fighter === 'Panda' && clampedStep === 0) ||
    (tracker.fighter === 'Bandit Raccoon' && clampedStep === 0);
  if (opts.mistakeNote && selectedCount === 0 && !intentionalNonMatchStep && sets.length > 0) {
    const rescueSet = sets[0];
    const pills =
      opts.mistakeCards && opts.mistakeCards.length === 3
        ? evaluateTripleTraits(opts.mistakeCards, run.attributes, colorblind)
        : undefined;
    const explain =
      opts.mistakeCards && opts.mistakeCards.length === 3
        ? explainInvalidPick(opts.mistakeCards, run.attributes, run.fighter, colorblind)
        : opts.mistakeNote;
    return {
      hint: {
        glowIds: rescueSet.map(c => c.id),
        dimIds: [],
        dimOpacity: 1,
        message: `${explain} Try these 3!`,
        mood: 'anticipation',
        kind: 'mistake',
        pills,
      },
      stepIndex: clampedStep,
      totalSteps,
      stepTitle,
      stepGoal: `Try the glowing 3 cards — ${stepTitle}`,
      completed: false,
      takeaway: meta.takeaway,
      wantsParryWindup: Boolean(meta.usesParry && (!run.parry || run.parry.phase === 'calm')),
      showTraitChecks,
      addedTrait: latestStormTrait,
    };
  }

  const wrap = (
    hint: GuidedBoardHint,
    stepGoal: string,
    extra?: { wantsParryWindup?: boolean; showTraitChecks?: boolean }
  ): FighterTutorialGuidance => ({
    hint,
    stepIndex: clampedStep,
    totalSteps,
    stepTitle,
    stepGoal,
    completed: false,
    takeaway: meta.takeaway,
    wantsParryWindup: Boolean(extra?.wantsParryWindup),
    showTraitChecks: extra?.showTraitChecks ?? showTraitChecks,
    addedTrait: latestStormTrait,
  });

  const anyTarget = preferWithHeld(sets, selectedCards);

  switch (tracker.fighter) {
    case 'Orange Tabby': {
      if (clampedStep === 0 && anyTarget) {
        const glowIds = anyTarget.map(c => c.id);
        return wrap(
          {
            glowIds,
            dimIds: othersOf(glowIds),
            dimOpacity: 0.42,
            message: tapCountCue(selectedCards, anyTarget, `${voice.hello} Every match gets +4 claws — tap these 3!`),
            mood: 'victory',
            kind: 'lesson',
          },
          'Match the 3 glowing cards to feel +4 Scrappy claws'
        );
      }
      const quiet = run.elapsedMs - run.lastMatchAtMs >= 6000;
      const glowIds = quiet && anyTarget ? anyTarget.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: 'Your blue Shield blocks 1 hit, and missing hearts add +3 claws! Find 1 more match!',
          mood: 'curious',
          kind: 'lesson',
        },
        'Make 1 more match on your own'
      );
    }

    case 'Sly Fox': {
      const target = anyTarget;
      const glowIds = target ? target.map(c => c.id) : [];
      if (clampedStep === 0) {
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target
              ? tapCountCue(selectedCards, target, `${voice.hello} Match fast (within 6s) for Combo — tap these 3!`)
              : `${voice.hello} Match fast within 6s to build Combo!`,
            mood: 'victory',
            kind: 'lesson',
          },
          'Make a match to start Sly Fox’s 6s Combo window'
        );
      }
      if (clampedStep === 1) {
        const msg =
          run.combo <= 0
            ? 'Combo cooled off — tap these 3 quickly to start again!'
            : run.combo === 1
              ? 'Quick! Tap these 3 within 6s for Combo ×2 (+3 dmg)!'
              : run.combo === 2
                ? 'Combo ×2 (+3 dmg)! Keep rolling — tap these 3 fast!'
                : 'Combo ×3 (+6 dmg)! One more quick match arms Hot Streak!';
        return wrap(
          {
            glowIds,
            dimIds: [],
            dimOpacity: 1,
            message: target ? tapCountCue(selectedCards, target, msg) : msg,
            mood: 'streak',
            kind: 'lesson',
          },
          `Keep matching within 6s to arm Hot Streak (Combo ×${Math.max(1, run.combo)}/4)`
        );
      }
      return wrap(
        {
          glowIds,
          dimIds: target ? othersOf(glowIds) : [],
          dimOpacity: target ? 0.45 : 1,
          message: target
            ? tapCountCue(selectedCards, target, 'HOT STREAK READY! Tap these 3 for +10 dmg & ×1.35!')
            : 'HOT STREAK READY! Make a match for +10 dmg & ×1.35!',
          mood: 'victory',
          kind: 'lesson',
        },
        'Unleash Hot Streak (+10 damage & ×1.35)!'
      );
    }

    case 'Panda': {
      if (clampedStep === 0) {
        const mismatch =
          findMismatchTriple(available, run.attributes, 2) ??
          findMismatchTriple(available, run.attributes, 1);
        const glowIds = mismatch ? mismatch.map(c => c.id) : [];
        return wrap(
          {
            glowIds,
            dimIds: mismatch ? othersOf(glowIds) : [],
            dimOpacity: mismatch ? 0.42 : 1,
            message: mismatch
              ? tapCountCue(
                  selectedCards,
                  mismatch,
                  `${voice.hello} Shield blocks hits & charges Grudge! Tap these 3 non-matching cards!`
                )
              : `${voice.hello} Tap 3 non-matching cards to test Thick Hide Shield & Grudge!`,
            mood: 'curious',
            kind: 'lesson',
          },
          'Tap the 3 glowing non-matching cards so your Shield blocks it & charges Grudge'
        );
      }
      const glowIds = anyTarget ? anyTarget.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: anyTarget ? othersOf(glowIds) : [],
          dimOpacity: anyTarget ? 0.42 : 1,
          message: anyTarget
            ? tapCountCue(selectedCards, anyTarget, 'Shield blocked it — Grudge (+6) is charged! Tap these 3 to smash!')
            : 'Grudge (+6) is charged! Make a match to unleash it!',
          mood: 'victory',
          kind: 'lesson',
        },
        'Match these 3 cards to unleash your stored Grudge (+6)!'
      );
    }

    case 'Emperor Penguin': {
      if (clampedStep === 0) {
        const waitMs = patientWindowMsForMods(undefined, run.attributes.length);
        const sinceReal = (run.realElapsedMs ?? run.elapsedMs) - (run.lastMatchRealMs ?? run.lastMatchAtMs);
        const ready = sinceReal >= waitMs;
        if (!ready) {
          const secsLeft = Math.max(1, Math.ceil((waitMs - sinceReal) / 1000));
          return wrap(
            {
              glowIds: [],
              dimIds: [],
              dimOpacity: 1,
              message: `${voice.hello} Pause ${secsLeft}s until Patience lights up "ready" (+5 dmg)…`,
              mood: 'curious',
              kind: 'lesson',
            },
            `Wait ${secsLeft}s without matching until Patience says ready`
          );
        }
        const nonRainbow = sets.find(s => !isAllColorsDiff(s));
        const target = preferWithHeld(nonRainbow ? [nonRainbow, ...sets] : sets, selectedCards);
        const glowIds = target ? target.map(c => c.id) : [];
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target
              ? tapCountCue(selectedCards, target, 'Patience is READY (+5 dmg)! Tap these 3 for a sniper hit!')
              : 'Patience is READY (+5 dmg)! Make a match!',
            mood: 'victory',
            kind: 'lesson',
          },
          'Patience is ready — match these 3 cards for +5 sniper damage!'
        );
      }
      const rainbowSets = sets.filter(isAllColorsDiff);
      const rainbow = preferWithHeld(rainbowSets, selectedCards);
      if (rainbow) {
        const glowIds = rainbow.map(c => c.id);
        return wrap(
          {
            glowIds,
            dimIds: othersOf(glowIds),
            dimOpacity: 0.42,
            message: tapCountCue(
              selectedCards,
              rainbow,
              'Now tap this Rainbow Match (all 3 colors) to trigger Deep Freeze!'
            ),
            mood: 'victory',
            kind: 'lesson',
            pills: evaluateTripleTraits(rainbow, run.attributes, colorblind),
          },
          'Make a Rainbow Match (all 3 colors) to trigger Deep Freeze!'
        );
      }
      const fallback = anyTarget;
      const glowIds = fallback ? fallback.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: 'Clear these 3 to deal fresh colors, then we’ll catch a Rainbow!',
          mood: 'curious',
          kind: 'lesson',
        },
        'Clear a match to deal a Rainbow Match (all 3 colors)'
      );
    }

    case 'Corgi': {
      const bonusSets = sets.filter(s => s.some(isBonusCard));
      const target = preferWithHeld(bonusSets.length > 0 ? bonusSets : sets, selectedCards);
      const glowIds = target ? target.map(c => c.id) : [];
      if (clampedStep === 0) {
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target
              ? tapCountCue(selectedCards, target, `${voice.hello} Match this glowing bonus card to Fetch a new one!`)
              : `${voice.hello} Match a glowing bonus card to Fetch another!`,
            mood: 'victory',
            kind: 'lesson',
          },
          'Match a glowing Power or Holo card to trigger Fetch!'
        );
      }
      const left = Math.max(1, run.passive.zoomiesIn);
      const msg =
        left === 1
          ? 'Last one! Match these 3 to unleash ZOOMIES (fresh board, 2 Power cards & Shield)!'
          : `Nice Fetch! ${left} more matches until Zoomies refreshes the board!`;
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: target ? tapCountCue(selectedCards, target, msg) : msg,
          mood: left === 1 ? 'victory' : 'streak',
          kind: 'lesson',
        },
        left === 1
          ? 'Make 1 more match to trigger Zoomies!'
          : `Match ${left} more times to trigger Zoomies (fresh board + 2 Power cards)`
      );
    }

    case 'Axolotl': {
      const target = anyTarget;
      const glowIds = target ? target.map(c => c.id) : [];
      const inWindup = run.parry?.phase === 'windup';
      const inPerfect = isInPerfectWindow(run.parry);
      const wantsParryWindup = !run.parry || run.parry.phase === 'calm';
      if (clampedStep === 0) {
        const msg = inPerfect
          ? 'GOLD ZONE! Tap these 3 right now for a PERFECT Tidal Counter!'
          : `${voice.hello} Attack bar winding up — match these 3 to Parry (gold = Perfect)!`;
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.45 : 1,
            message: target ? tapCountCue(selectedCards, target, msg) : msg,
            mood: inPerfect ? 'victory' : 'anticipation',
            kind: 'lesson',
          },
          inPerfect ? 'Match NOW inside the gold sweet spot!' : 'Match these 3 while the enemy attack bar winds up to Parry!',
          { wantsParryWindup }
        );
      }
      const msg = inWindup
        ? inPerfect
          ? 'GOLD ZONE! Parry these 3 to fire a free Big Scoop Echo Match!'
          : 'Tidal Counter sped Big Scoop up +2! Parry these 3 to fire an Echo Match!'
        : `Staggered! Match these 3 (Big Scoop in ${run.passive.scoopIn} — Parries jump it +2)!`;
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: target ? tapCountCue(selectedCards, target, msg) : msg,
          mood: 'victory',
          kind: 'lesson',
        },
        `Parry once more (or match ${run.passive.scoopIn}×) to fire Big Scoop's free Echo Match!`,
        { wantsParryWindup }
      );
    }

    case 'Cairn Turtle': {
      if (clampedStep === 0) {
        const target = anyTarget;
        const glowIds = target ? target.map(c => c.id) : [];
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target
              ? tapCountCue(selectedCards, target, `${voice.hello} Match these 3 to carve a Sticky Cairn!`)
              : `${voice.hello} Make a match to carve a Sticky Cairn!`,
            mood: 'victory',
            kind: 'lesson',
          },
          'Match these 3 cards to carve a Sticky Cairn on the board'
        );
      }
      const cairnSets = sets
        .filter(s => s.some(c => (c.cairnTier ?? 0) > 0))
        .sort(
          (a, b) =>
            Math.max(...b.map(c => c.cairnTier ?? 0)) - Math.max(...a.map(c => c.cairnTier ?? 0))
        );
      const cairnTarget = preferWithHeld(cairnSets, selectedCards);
      if (cairnTarget) {
        const topTier = Math.max(...cairnTarget.map(c => c.cairnTier ?? 0));
        const glowIds = cairnTarget.map(c => c.id);
        const msg =
          topTier >= 3
            ? 'Tier 3 Cairn! Match through it now to SHATTER it in a 2×2 blast!'
            : topTier === 2
              ? 'Tier 2 Cairn! Match through it again to reach a 2×2 Shatter!'
              : 'See the stone Cairn? Match through it to grow it (skipping deals 20% less)!';
        return wrap(
          {
            glowIds,
            dimIds: othersOf(glowIds),
            dimOpacity: 0.42,
            message: tapCountCue(selectedCards, cairnTarget, msg),
            mood: topTier >= 3 ? 'victory' : 'streak',
            kind: 'lesson',
          },
          topTier >= 3
            ? 'Match through your Tier 3 Cairn to shatter it in a 2×2 blast!'
            : `Match through the Sticky Cairn (Tier ${topTier} → 3) to grow it!`
        );
      }
      const hasCairn = run.board.some(c => !c.isDud && (c.cairnTier ?? 0) > 0);
      const glowIds = anyTarget ? anyTarget.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: hasCairn
            ? 'No match with the Cairn yet — clear these 3 to deal it new partners!'
            : 'That Cairn crumbled! Match these 3 to carve a fresh Sticky Cairn!',
          mood: 'curious',
          kind: 'lesson',
        },
        hasCairn ? 'Clear a match to deal new partners for your Cairn' : 'Make a match to carve a fresh Cairn'
      );
    }

    case 'Ember Tiger': {
      if (clampedStep === 0) {
        const target = anyTarget;
        const glowIds = target ? target.map(c => c.id) : [];
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target
              ? tapCountCue(selectedCards, target, `${voice.hello} Every match lights an Ember — tap these 3!`)
              : `${voice.hello} Make a match to ignite an Ember card!`,
            mood: 'victory',
            kind: 'lesson',
          },
          'Match these 3 cards to ignite a burning Ember'
        );
      }
      const emberSets = sets.filter(s =>
        s.some(c => !c.isDud && (c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0))
      );
      const emberTarget = preferWithHeld(emberSets, selectedCards);
      if (emberTarget) {
        const glowIds = emberTarget.map(c => c.id);
        const whiteHot = emberTarget.some(c => isCardWhiteHotEmber(c, run));
        const msg = whiteHot
          ? 'WHITE-HOT (+14 dmg)! Tap these 3 RIGHT NOW before it turns to Ash!'
          : 'See the burning Ember? Wait for White-Hot (+14!) or tap these 3 before it expires!';
        return wrap(
          {
            glowIds,
            dimIds: othersOf(glowIds),
            dimOpacity: 0.45,
            message: tapCountCue(selectedCards, emberTarget, msg),
            mood: whiteHot ? 'victory' : 'anticipation',
            kind: 'lesson',
          },
          whiteHot
            ? 'Match the White-Hot Ember now for +14 bonus damage!'
            : 'Match the glowing Ember before it cools to Ash (final 2.5s = White-Hot!)'
        );
      }
      const hasLiveEmber = run.board.some(
        c => !c.isDud && (c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0)
      );
      const glowIds = anyTarget ? anyTarget.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: hasLiveEmber
            ? 'Clear these 3 to deal the Ember a matching pair!'
            : 'That Ember burned to Ash! Tap these 3 to spark a fresh Ember!',
          mood: 'curious',
          kind: 'lesson',
        },
        hasLiveEmber ? 'Clear a match to deal partners for your Ember' : 'Make a match to light a fresh Ember'
      );
    }

    case 'Plump Pig': {
      const liveRung = run.passive.prismRung;
      const wantedDiff = liveRung === 0 ? 1 : Math.min(run.attributes.length, run.passive.prismPrevDiff + 1);
      const exactSets = sets.filter(s => countDifferentAttributes(s, run.attributes) === wantedDiff);
      const climbSets = sets
        .filter(s => countDifferentAttributes(s, run.attributes) > run.passive.prismPrevDiff)
        .sort(
          (a, b) =>
            countDifferentAttributes(a, run.attributes) - countDifferentAttributes(b, run.attributes)
        );
      const target = preferWithHeld(exactSets.length > 0 ? exactSets : climbSets, selectedCards);
      if (target) {
        const diff = countDifferentAttributes(target, run.attributes);
        const glowIds = target.map(c => c.id);
        const repeatedBefore = (tracker.eventsSeen.ladder_repeat ?? 0) > 0 && liveRung === 0;
        const msg =
          liveRung === 0
            ? repeatedBefore
              ? 'Same count twice resets the Ladder (-25%)! Start fresh with 1 difference!'
              : `${voice.hello} Climb the Ladder! Start small with a ${diff}-difference match!`
            : diff >= totalSteps
              ? `Rung ${liveRung}! Now climb to ALL ${diff} different features for the big payoff!`
              : `Rung ${liveRung}! Step UP to ${diff} different features (never repeat ${run.passive.prismPrevDiff})!`;
        return wrap(
          {
            glowIds,
            dimIds: othersOf(glowIds),
            dimOpacity: 0.42,
            message: tapCountCue(selectedCards, target, msg),
            mood: diff >= totalSteps ? 'victory' : 'streak',
            kind: 'lesson',
            pills: evaluateTripleTraits(target, run.attributes, colorblind),
          },
          liveRung === 0
            ? `Match ${diff} differing feature to start Step 1 of the Ladder`
            : `Step UP to ${diff} differing features (more than your last match!)`
        );
      }
      const fallback = anyTarget;
      const glowIds = fallback ? fallback.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: 'No higher step on board — clear these 3 for fresh cards!',
          mood: 'curious',
          kind: 'lesson',
        },
        'Clear a match to deal a higher-difference Set'
      );
    }

    case 'Bandit Raccoon': {
      if (clampedStep === 0) {
        const nearMiss = findMismatchTriple(available, run.attributes, 1);
        const glowIds = nearMiss ? nearMiss.map(c => c.id) : [];
        return wrap(
          {
            glowIds,
            dimIds: nearMiss ? othersOf(glowIds) : [],
            dimOpacity: nearMiss ? 0.42 : 1,
            message: nearMiss
              ? tapCountCue(
                  selectedCards,
                  nearMiss,
                  `${voice.hello} Stamp READY! Tap these 3 (1 feature off) to forge Contraband!`
                )
              : `${voice.hello} Pick 3 cards off by just 1 feature to forge a Contraband hit!`,
            mood: 'victory',
            kind: 'lesson',
            pills: nearMiss ? evaluateTripleTraits(nearMiss, run.attributes, colorblind) : undefined,
          },
          'Tap these 3 cards (1 feature off) so your Stamp forges a Contraband match!'
        );
      }
      const target = anyTarget;
      const glowIds = target ? target.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: target ? othersOf(glowIds) : [],
          dimOpacity: target ? 0.42 : 1,
          message: target
            ? tapCountCue(
                selectedCards,
                target,
                'Smooth steal (+6 & ×1.15)! Real matches recharge your Stamp — tap these 3!'
              )
            : 'Real matches recharge your Stamp (never miss by 2+ features)!',
          mood: 'curious',
          kind: 'lesson',
          pills: target ? evaluateTripleTraits(target, run.attributes, colorblind) : undefined,
        },
        'Make 1 honest match to start recharging your Stamp (avoid 2-feature misses!)'
      );
    }

    case 'Crafty Platypus': {
      if (clampedStep === 0) {
        const target = anyTarget;
        const glowIds = target ? target.map(c => c.id) : [];
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target
              ? tapCountCue(
                  selectedCards,
                  target,
                  `${voice.hello} Match these 3 — watch the flashing new card before it flips!`
                )
              : `${voice.hello} Make a match and memorize the flashing new card!`,
            mood: 'victory',
            kind: 'lesson',
          },
          'Match these 3 cards and watch which new card flashes face-up'
        );
      }
      const veiledSets = sets.filter(s => s.some(c => c.veiled));
      const veiledTarget = preferWithHeld(veiledSets, selectedCards);
      if (veiledTarget) {
        const glowIds = veiledTarget.map(c => c.id);
        return wrap(
          {
            glowIds,
            dimIds: othersOf(glowIds),
            dimOpacity: 0.45,
            message: tapCountCue(
              selectedCards,
              veiledTarget,
              'Tap this Set with the face-down card for ×1.30! (Tip: Peek is free!)'
            ),
            mood: 'victory',
            kind: 'lesson',
          },
          'Match the face-down Shell card for ×1.30 (+30% per face-down chain!)'
        );
      }
      const flashing = run.board.filter(c => !c.isDud && !c.veiled && c.veiledFlashUntilMs !== undefined);
      if (flashing.length > 0) {
        return wrap(
          {
            glowIds: flashing.map(c => c.id),
            dimIds: [],
            dimOpacity: 1,
            message: 'Memorize that flashing card — it is about to flip face-down!',
            mood: 'curious',
            kind: 'lesson',
          },
          'Memorize the flashing card before it flips face-down…'
        );
      }
      const glowIds = anyTarget ? anyTarget.map(c => c.id) : [];
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: 'Clear these 3 to give the face-down card a matching pair!',
          mood: 'curious',
          kind: 'lesson',
        },
        'Clear a match to deal partners for your face-down Shell card'
      );
    }

    case 'Chill Capybara': {
      if (clampedStep === 0 || run.passive.stormTier === 0) {
        const boltSets = sets.filter(isAllBolts);
        const boltTarget = preferWithHeld(boltSets, selectedCards);
        if (boltTarget) {
          const glowIds = boltTarget.map(c => c.id);
          const msg =
            clampedStep > 0
              ? 'Storm ended! Match 3 Bolts to summon it again, then land 1 match in 7s!'
              : `${voice.hello} Match 3 Bolts to call a 7s Storm & add a board feature!`;
          return wrap(
            {
              glowIds,
              dimIds: othersOf(glowIds),
              dimOpacity: 0.42,
              message: tapCountCue(selectedCards, boltTarget, msg),
              mood: 'victory',
              kind: 'lesson',
            },
            'Match 3 Lightning Bolts to summon a 7-second Voltaic Storm!'
          );
        }
        const glowIds = anyTarget ? anyTarget.map(c => c.id) : [];
        return wrap(
          {
            glowIds,
            dimIds: [],
            dimOpacity: 1,
            message: 'Clear these 3 to deal more Bolts, then match 3 Bolts for a Storm!',
            mood: 'curious',
            kind: 'lesson',
          },
          'Clear a match to bring 3 Bolts onto the board'
        );
      }
      const target = anyTarget;
      const glowIds = target ? target.map(c => c.id) : [];
      const traitName =
        latestStormTrait === 'shading'
          ? 'Shading'
          : latestStormTrait === 'number'
            ? 'Number'
            : latestStormTrait === 'background'
              ? 'Card Color'
              : 'the new feature';
      return wrap(
        {
          glowIds,
          dimIds: target ? othersOf(glowIds) : [],
          dimOpacity: target ? 0.42 : 1,
          message: target
            ? tapCountCue(
                selectedCards,
                target,
                `STORM ACTIVE (×4 dmg)! Check ${traitName} too — tap these 3 before 7s ends!`
              )
            : `STORM ACTIVE (×4 dmg)! Match before the 7s timer ends!`,
          mood: 'victory',
          kind: 'lesson',
          pills: target ? evaluateTripleTraits(target, run.attributes, colorblind) : undefined,
        },
        `Storm is live (+${traitName}, ×4 dmg)! Land 1 match before the 7s timer runs out!`,
        { showTraitChecks: true }
      );
    }

    case 'Sleepy Sloth': {
      const target = anyTarget;
      const glowIds = target ? target.map(c => c.id) : [];
      if (clampedStep === 0 || run.passive.viperFlurryStep === 0) {
        if (clampedStep === 0 && run.passive.viperCoilMult < 1.12) {
          return wrap(
            {
              glowIds: [],
              dimIds: [],
              dimOpacity: 1,
              message: `${voice.hello} Pause a moment to build Nap Charge (spot 2 Sets first!)…`,
              mood: 'curious',
              kind: 'lesson',
            },
            `Charging Nap Power (${run.passive.viperCoilMult.toFixed(2)}×) — spot 2 Sets before striking!`
          );
        }
        const msg =
          clampedStep > 0
            ? '3s ran out! Tap these 3, then snap a 2nd match fast within 3s!'
            : `Nap Charged (${run.passive.viperCoilMult.toFixed(2)}×)! Tap these 3, then strike again in 3s!`;
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target ? tapCountCue(selectedCards, target, msg) : msg,
            mood: 'anticipation',
            kind: 'lesson',
          },
          'Strike Match 1 now — get ready to snap Match 2 within 3 seconds!'
        );
      }
      const secs = (Math.max(0, run.passive.viperChainMsLeft) / 1000).toFixed(1);
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: target
            ? tapCountCue(selectedCards, target, `SNAP! Tap these 3 within ${secs}s to finish the ambush!`)
            : `SNAP! Make a 2nd match within ${secs}s!`,
          mood: 'victory',
          kind: 'lesson',
        },
        `Land Match 2 within ${secs}s (a 3rd match within 3s hits ×2!)`
      );
    }

    case 'March Hare': {
      const target = anyTarget;
      const glowIds = target ? target.map(c => c.id) : [];
      if (clampedStep === 0) {
        return wrap(
          {
            glowIds,
            dimIds: target ? othersOf(glowIds) : [],
            dimOpacity: target ? 0.42 : 1,
            message: target
              ? tapCountCue(selectedCards, target, `${voice.hello} Your opening match is always ON BEAT — tap these 3!`)
              : `${voice.hello} Make your opening match ON BEAT!`,
            mood: 'victory',
            kind: 'lesson',
          },
          'Tap these 3 cards for your free ON BEAT opener!'
        );
      }
      const { minMs, maxMs } = beatPocketForValues(2200, 4400, run.attributes.length, 0);
      const elapsed = run.passive.hareBeatElapsedMs;
      const zone = elapsed < minMs ? 'RUSH' : elapsed <= maxMs ? 'ON_BEAT' : 'DRAG';
      const msg =
        zone === 'RUSH'
          ? 'Hold on (RUSHING)… wait for the bar to enter green ON BEAT!'
          : zone === 'ON_BEAT'
            ? 'GREEN — ON BEAT! Tap these 3 right now to stack Harmony!'
            : 'Past the beat (DRAGGING)! Tap these 3 to reset, then catch the green zone!';
      return wrap(
        {
          glowIds,
          dimIds: [],
          dimOpacity: 1,
          message: zone === 'ON_BEAT' && target ? tapCountCue(selectedCards, target, msg) : msg,
          mood: zone === 'ON_BEAT' ? 'victory' : 'anticipation',
          kind: 'lesson',
        },
        zone === 'RUSH'
          ? 'Wait for the pulsing beat bar to reach the green ON BEAT pocket…'
          : zone === 'ON_BEAT'
            ? 'ON BEAT NOW! Match the 3 glowing cards to build Harmony!'
            : 'Match to reset the beat bar, then catch the green ON BEAT pocket!'
      );
    }

    case 'Monkey': {
      const bonusSets = sets.filter(s => s.some(isBonusCard));
      const target = preferWithHeld(bonusSets.length > 0 ? bonusSets : sets, selectedCards);
      if (target) {
        const crownCard =
          target.find(c => (c.bonusPoints ?? 0) > 0) ??
          target.find(c => Boolean(c.holo)) ??
          target.find(c => (c.bonusMoney ?? 0) > 0) ??
          target[2];
        const plainCards = target.filter(c => c.id !== crownCard.id);
        const heldIds = new Set(selectedCards.map(c => c.id));
        const heldCrownEarly = heldIds.has(crownCard.id) && selectedCount < 3;
        const heldPlain = plainCards.filter(c => heldIds.has(c.id));
        const remainingPlain = plainCards.filter(c => !heldIds.has(c.id));

        if (clampedStep === 0) {
          if (heldCrownEarly) {
            return wrap(
              {
                glowIds: [crownCard.id],
                dimIds: [],
                dimOpacity: 1,
                message: 'Save the glowing bonus card for your 3rd tap (3×)! Tap it again to unselect.',
                mood: 'anticipation',
                kind: 'lesson',
              },
              'Unselect the bonus card and save it for your 3rd tap (3×)!'
            );
          }
          if (selectedCount === 0) {
            const glowIds = plainCards.map(c => c.id);
            return wrap(
              {
                glowIds,
                dimIds: othersOf(target.map(c => c.id)),
                dimOpacity: 0.42,
                message: `${voice.hello} 1st & 2nd taps count ½× — tap these 2 plain cards FIRST!`,
                mood: 'victory',
                kind: 'lesson',
              },
              'Tap the 2 glowing plain cards 1st & 2nd (save the bonus card for 3rd!)'
            );
          }
          if (heldPlain.length === 1 && selectedCount === 1 && remainingPlain.length === 1) {
            const glowIds = [remainingPlain[0].id];
            return wrap(
              {
                glowIds,
                dimIds: othersOf(target.map(c => c.id)),
                dimOpacity: 0.42,
                message: 'Nice (½×)! Tap the 2nd plain card next — save the bonus card for 3rd!',
                mood: 'curious',
                kind: 'lesson',
              },
              'Tap the 2nd plain card next — save the bonus card for last!'
            );
          }
          if (heldPlain.length === 2 && selectedCount === 2) {
            const glowIds = [crownCard.id];
            return wrap(
              {
                glowIds,
                dimIds: othersOf(target.map(c => c.id)),
                dimOpacity: 0.42,
                message: 'NOW tap the glowing bonus card 3rd for TRIPLE (3×) value!',
                mood: 'victory',
                kind: 'lesson',
              },
              'Crown the glowing bonus card as your 3rd tap for 3× value!'
            );
          }
        }
        const glowIds = target.map(c => c.id);
        return wrap(
          {
            glowIds,
            dimIds: [],
            dimOpacity: 1,
            message:
              clampedStep === 0
                ? 'Tap 2 plain cards first (½×), then your best card 3rd (3×)!'
                : 'Triple crown! Make 1 more match — remember to tap your best card 3rd!',
            mood: 'victory',
            kind: 'lesson',
          },
          'Make 1 more match — tap your strongest card 3rd for 3× value!'
        );
      }
      return wrap(
        {
          glowIds: [],
          dimIds: [],
          dimOpacity: 1,
          message: `${voice.hello} Save your strongest card for your 3rd tap (3×)!`,
          mood: 'curious',
          kind: 'lesson',
        },
        'Save your strongest card for your 3rd tap (3×)!'
      );
    }
  }
};

// ─── Clean Tutorial Sandbox Setup & Deterministic Showcase Seed Picker ───────

/** Features enabled for this fighter's tutorial (only what the fighter's mechanic actually needs). */
export const featuresForFighterTutorial = (fighter: CharacterName): Set<FeatureFlag> => {
  const flags = new Set<FeatureFlag>(['hearts', 'gear']);
  if (fighter === 'Emperor Penguin') flags.add('rainbow');
  if (fighter === 'Corgi' || fighter === 'Monkey') {
    flags.add('power');
    flags.add('coins');
  }
  if (fighter === 'Bandit Raccoon') flags.add('graces');
  return flags;
};

/** Clean practice save snapshot: selected fighter's core passives only (zero weapon clutter). */
export const buildFighterTutorialSave = (
  fighter: CharacterName,
  save: AdventureSave
): AdventureSave => ({
  ...save,
  selectedFighter: fighter,
  unlockedFighters: save.unlockedFighters.includes(fighter)
    ? save.unlockedFighters
    : [...save.unlockedFighters, fighter],
  charms: [],
  equippedEvolutions: {},
  upgrades: {},
});

const openingBoardMatchesFighter = (fighter: CharacterName, run: RunState): boolean => {
  const available = run.board.filter(isSelectable);
  const sets = allSets(available, run.attributes);
  if (sets.length === 0) return false;

  switch (fighter) {
    case 'Chill Capybara':
      return sets.some(isAllBolts);
    case 'Emperor Penguin':
      return sets.some(isAllColorsDiff) && sets.some(s => !isAllColorsDiff(s));
    case 'Corgi':
    case 'Monkey':
      return sets.some(s => s.some(isBonusCard));
    case 'Plump Pig':
      return sets.some(s => countDifferentAttributes(s, run.attributes) === 1);
    case 'Bandit Raccoon':
      return findMismatchTriple(available, run.attributes, 1) !== null;
    case 'Panda':
      return (
        findMismatchTriple(available, run.attributes, 2) !== null ||
        findMismatchTriple(available, run.attributes, 1) !== null
      );
    default:
      return sets.length >= 2;
  }
};

/**
 * Pick a deterministic seed whose opening board immediately showcases this fighter's
 * signature move on Move 1 (cached in-memory per fighter + trait count for instant launches).
 */
const SEED_CACHE = new Map<string, number>();

export const pickFighterTutorialSeed = (
  fighter: CharacterName,
  level: LevelDef,
  tutorialSave: AdventureSave,
  features: Set<FeatureFlag>
): number => {
  const cacheKey = `${fighter}:${level.rules.attributes.join(',')}:${level.rules.boardSize ?? 0}`;
  const cached = SEED_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;

  for (let candidate = 101; candidate <= 260; candidate++) {
    const probe = createRun(level, tutorialSave, { seed: candidate, features });
    if (openingBoardMatchesFighter(fighter, probe)) {
      SEED_CACHE.set(cacheKey, candidate);
      return candidate;
    }
  }
  const fallback = 101;
  SEED_CACHE.set(cacheKey, fallback);
  return fallback;
};

/**
 * Complete self-contained configuration to launch a fighter's Practice Mode tutorial.
 */
export const buildFighterTutorialConfig = (
  fighter: CharacterName,
  save: AdventureSave
): {
  level: LevelDef;
  tutorialSave: AdventureSave;
  features: Set<FeatureFlag>;
  seed: number;
} => {
  const tutorialSave = buildFighterTutorialSave(fighter, save);
  const rawPractice = getLevel('1-4D');
  const resolved = resolvePracticeLevel(rawPractice, save);
  const features = featuresForFighterTutorial(fighter);
  const level: LevelDef = {
    ...resolved,
    rules: {
      ...resolved.rules,
      startingHints: 0,
      startingGraces: fighter === 'Bandit Raccoon' ? 0 : 0, // Bandit's initPassives grants 2 Graces cleanly
    },
  };
  const seed = pickFighterTutorialSeed(fighter, level, tutorialSave, features);
  return { level, tutorialSave, features, seed };
};
