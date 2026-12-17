/** Fighter Mechanics Tutorials: short live-board Practice Mode drills showcasing each fighter's core passives. */
import type { AttributeName, Card, CharacterName } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import type { AdventureSave, FeatureFlag, LevelDef, RunState } from './types';
import { getLevel } from './data/levels';
import { PASSIVE_TUNING } from './data/passives';
import { companionVoice, evaluateTripleTraits, explainInvalidPick, resolvePracticeLevel, type GuidedBoardHint, type TraitCheckPill } from './coach';
import { createRun } from './engine/run';
import { dimensionStepMultiplier, effectiveDimensions } from './engine/dimensions';
import { allSets, countDifferentAttributes, isSelectable } from './engine/sets';
import { isInPerfectWindow } from './engine/parry';
import { beatPocketForValues, patientWindowMsForMods } from './engine/passives';

export interface FighterTutorialMeta {
  fighter: CharacterName; shortPitch: string; takeaway: string; estimatedSeconds: number;
  stepTitles: readonly string[]; usesParry?: boolean; showsTraitChecks?: boolean;
}
type TutorialRow = readonly [CharacterName, string, string, number, readonly string[], { usesParry?: true; showsTraitChecks?: true }?];

const fmtSec = (ms: number): string => {
  const s = ms / 1000;
  return Number.isInteger(s) ? `${s}s` : `${Number(s.toFixed(1))}s`;
};
const fmtMult = (m: number): string => (Number.isInteger(m) ? `${m}` : m.toFixed(2));
const FOX_WIN = fmtSec(PASSIVE_TUNING.combo['combo.windowMs']);
const FOX_STEP = PASSIVE_TUNING.combo['combo.perStep'];
const FOX_HOT_DMG = PASSIVE_TUNING.hot_streak['hotStreak.damage'];
const FOX_HOT_MULT = fmtMult(PASSIVE_TUNING.hot_streak['hotStreak.multiplier']);
const PENG_WIN = fmtSec(PASSIVE_TUNING.patience['patience.windowMs']);
const PENG_DMG = PASSIVE_TUNING.patience['patience.damage'];
const CAIRN_START = PASSIVE_TUNING.living_monument['cairn.startDamage'];
const CAIRN_STEP = PASSIVE_TUNING.living_monument['cairn.stepDamage'];
const CAIRN_OFF_PCT = Math.round((1 - PASSIVE_TUNING.living_monument['cairn.unanchoredMult']) * 100);
const EMBER_DUR = fmtSec(PASSIVE_TUNING.crucible_blaze['ember.durationMs']);
const EMBER_START = PASSIVE_TUNING.crucible_blaze['ember.startDamage'];
const EMBER_STEP = PASSIVE_TUNING.crucible_blaze['ember.stepDamage'];
const EMBER_LESS_PCT = Math.round((1 - PASSIVE_TUNING.crucible_blaze['ember.coldBiteMult']) * 100);
const PIG_REPEAT_PCT = Math.round((1 - PASSIVE_TUNING.chromatic_ladder['ladder.repeatMult']) * 100);
const RACCOON_FLAT = PASSIVE_TUNING.counterfeit_stamp['contraband.flat'];
const RACCOON_MULT = fmtMult(PASSIVE_TUNING.counterfeit_stamp['contraband.mult']);
const STORM_DUR = fmtSec(PASSIVE_TUNING.voltaic_storm['storm.durationMs']);
const SLOTH_CHAIN = fmtSec(PASSIVE_TUNING.coiled_ambush['viper.chainWindowMs']);

const TUTORIAL_ROWS: readonly TutorialRow[] = [
  ['Orange Tabby', "Try Orange Tabby's +4 claw bonus, Wave-1 Shield, and comeback power in a quick practice drill.", 'Tabby adds +4 claws on every match (+3 per missing heart), starts Wave 1 with a Shield, and survives one knockout!', 15, ['Claw Bonus', 'One More']],
  ['Sly Fox', `Practice Sly Fox's fast ${FOX_WIN} Combo chain and +${FOX_HOT_DMG} / ×${FOX_HOT_MULT} Hot Streak finisher.`, `Match within ${FOX_WIN} to build Combo (+${FOX_STEP} each), and unleash Hot Streak (+${FOX_HOT_DMG} & ×${FOX_HOT_MULT}) every 3 steps!`, 20, ['Start Fast', 'Build Combo', 'Hot Streak!']],
  ['Panda', "Feel Panda's 2× Last Stand power while down to your final 1 heart — no wrong moves needed!", 'Last Stand doubles all of Panda’s damage (2×) whenever you are at 1 heart — stay sharp or pair with Overshields on the edge!', 15, ['Last Stand (2×)', 'Stay Sharp!']],
  ['Emperor Penguin', `Feel Emperor Penguin's ${PENG_WIN} Patience bonus and Rainbow Match Deep Freeze.`, `Wait ${PENG_WIN}+ for +${PENG_DMG} Patience hits, and match all 3 colors (Rainbow) to Freeze timers while Patience keeps charging!`, 20, ['Wait for Patience', 'Deep Freeze'], { showsTraitChecks: true }],
  ['Corgi', "Practice Fetching fresh bonus cards and triggering Corgi's 5th-match Zoomies board refresh.", 'Match glowing bonus cards to Fetch more, and every 5th match unleashes Zoomies (fresh board, 2 Power cards & Shield)!', 20, ['Fetch Bonus', 'Zoomies!']],
  ['Axolotl', "Practice Axolotl's wider golden Perfect Parry window and Big Scoop free Echo Matches.", 'Parry enemy attacks (wider gold sweet spot!) for +8 splash damage and +2 speed toward Big Scoop Echo Matches!', 20, ['Tidal Counter', 'Big Scoop Echo'], { usesParry: true }],
  ['Cairn Turtle', `Grow your Turtle board spot (+${CAIRN_STEP} each match on it), then skip it 3 times in a row to shatter it for 2×!`, `Match on the Turtle board spot to grow it +${CAIRN_STEP} each time (+${CAIRN_START} → +${CAIRN_START + CAIRN_STEP} → +${CAIRN_START + CAIRN_STEP * 2}). Matches without it deal ${CAIRN_OFF_PCT}% less — skip it 3 times in a row and it shatters for 2× damage and vanishes!`, 20, ['Match Turtle Spot', 'Grow It Bigger', '3 Skips = Shatter!']],
  ['Ember Tiger', `Chain burning ${EMBER_DUR} Ember cards for escalating +${EMBER_START}, +${EMBER_START + EMBER_STEP}, +${EMBER_START + EMBER_STEP * 2}… damage!`, `Every match lights 1 random Ember card for ${EMBER_DUR} (guaranteed to be in a match!). Catch it anytime for +${EMBER_START}, growing +${EMBER_STEP} each burn in a row — skipping it deals ${EMBER_LESS_PCT}% less and expired Embers become Ash Duds!`, 20, ['Light Ember', `Burn (+${EMBER_START})`, `Chain (+${EMBER_START + EMBER_STEP})`]],
  ['Plump Pig', "Climb Plump Pig's Chromatic Ladder from 1 differing feature up to 2 and 3 in a row.", 'Climb differing features in order (1 → 2 → 3) for rising damage — never repeat the same count twice!', 20, ['1 Difference', '2 Differences', 'All 3 Different'], { showsTraitChecks: true }],
  ['Bandit Raccoon', "Use Bandit Raccoon's Counterfeit Stamp to turn a 1-feature near-miss into a boosted Contraband hit.", 'With your Stamp ready, play 1-feature near-misses for boosted Contraband hits — avoid 2+ misses!', 15, ['Forge Contraband', 'Recharge Stamp'], { showsTraitChecks: true }],
  ['Crafty Platypus', 'Watch a fresh card flash before flipping face-down, then match it blind for a Shell Game bonus.', 'Memorize newly dealt cards before they flip face-down — matching them chains ×1.30, ×1.60, ×1.90… (Peek is free)!', 20, ['Watch Flip', 'Match Face-Down']],
  ['Chill Capybara', `Match 3 Bolts to summon a ${STORM_DUR} Voltaic Storm and score a huge extra-feature hit.`, `Match 3 Bolts to summon a ${STORM_DUR} Storm (+1 board feature for a huge trait-step jump) — always land 1 unhinted match before it ends!`, 20, ['Call the Storm', 'Ride the Storm'], { showsTraitChecks: true }],
  ['Sleepy Sloth', `Let Nap Charge climb, then snap two matches back-to-back within ${SLOTH_CHAIN}.`, `Pre-spot 2 Sets while Nap Charge builds up to ×1.5, then snap Match 2 within ${SLOTH_CHAIN} (and Match 3 for ×2)!`, 20, ['Nap Charge', `${SLOTH_CHAIN} Snap`]],
  ['March Hare', "Feel March Hare's pulsing 4/4 Beat Pocket and match inside the green ON BEAT window.", 'Watch the pulsing beat bar — match inside the green ON BEAT zone to stack Harmony (never rush or drag)!', 20, ['Downbeat Opener', 'Catch the Beat']],
  ['Monkey', "Practice Monkey's tap order: 1st & 2nd cards count half (½×), and your 3rd card counts triple (3×)!", 'Your 1st & 2nd picks count half (½×), and your 3rd pick counts triple (3×) — always tap your best bonus card LAST!', 20, ['Crown 3rd Card', 'Try Again']],
];
export const FIGHTER_TUTORIALS: Record<CharacterName, FighterTutorialMeta> = Object.fromEntries(
  TUTORIAL_ROWS.map(([fighter, shortPitch, takeaway, estimatedSeconds, stepTitles, flags]) => [
    fighter, { fighter, shortPitch, takeaway, estimatedSeconds, stepTitles, ...flags },
  ])
) as Record<CharacterName, FighterTutorialMeta>;

export interface FighterTutorialTracker {
  fighter: CharacterName; stepIndex: number; completed: boolean;
  seenEventSeq: number; eventsSeen: Record<string, number>; matchesAtContraband: number | null;
}
export const createFighterTutorialTracker = (fighter: CharacterName): FighterTutorialTracker => ({
  fighter, stepIndex: 0, completed: false, seenEventSeq: 0, eventsSeen: {}, matchesAtContraband: null,
});
export const totalStepsForFighter = (fighter: CharacterName, attrCount: number): number =>
  fighter === 'Plump Pig' ? Math.max(2, Math.min(3, attrCount)) : FIGHTER_TUTORIALS[fighter].stepTitles.length;

export const advanceFighterTutorialTracker = (prev: FighterTutorialTracker, run: RunState): FighterTutorialTracker => {
  const newEvents = run.events.filter(e => e.id > prev.seenEventSeq);
  let { seenEventSeq, eventsSeen, matchesAtContraband, stepIndex, completed } = prev;
  if (newEvents.length > 0) {
    eventsSeen = { ...prev.eventsSeen };
    for (const ev of newEvents) {
      if (ev.id > seenEventSeq) seenEventSeq = ev.id;
      eventsSeen[ev.type] = (eventsSeen[ev.type] ?? 0) + 1;
      if (ev.type === 'contraband' && matchesAtContraband === null) matchesAtContraband = run.matches;
    }
  }
  const c = (type: string) => eventsSeen[type] ?? 0;
  const at = (cond: boolean, step: number) => { if (cond) stepIndex = Math.max(stepIndex, step); };
  const finish = (cond: boolean, minStep = 0) => { if (cond) { stepIndex = Math.max(stepIndex, minStep); completed = true; } };

  if (!completed) {
    switch (prev.fighter) {
      case 'Orange Tabby':
      case 'Monkey': at(run.matches >= 1, 1); finish(run.matches >= 2); break;
      case 'Sly Fox': at(run.matches >= 1, 1); at(run.passive.hotStreak || c('hot_streak') >= 1 || c('hot_streak_hit') >= 1, 2); finish(c('hot_streak_hit') >= 1); break;
      case 'Panda': at(run.matches >= 1 || c('last_stand') >= 1, 1); finish(c('last_stand') >= 2 || (c('last_stand') >= 1 && run.matches >= 2), 1); break;
      case 'Emperor Penguin': at(c('patience') >= 1 || run.fightMetrics.patientSets >= 1, 1); finish(stepIndex >= 1 && (c('freeze') >= 1 || run.fightMetrics.freezes >= 1)); break;
      case 'Corgi': at(c('fetch') >= 1, 1); finish(c('redeal') >= 1, 1); break;
      case 'Axolotl': at(run.passive.tidalCounters >= 1 || c('tidal_counter') >= 1, 1); finish(c('scoop') >= 1, 1); break;
      case 'Cairn Turtle': {
        const hits = c('cairn_chisel');
        at(hits >= 1 || run.passive.turtleSpotDamage >= CAIRN_START + CAIRN_STEP || run.passive.cairnShatteredCount >= 1, 1);
        at(hits >= 2 || run.passive.turtleSpotDamage >= CAIRN_START + CAIRN_STEP * 2 || run.passive.cairnShatteredCount >= 1, 2);
        finish(run.passive.cairnShatteredCount >= 1 || c('cairn_shatter') >= 1, 2);
        break;
      }
      case 'Ember Tiger': {
        const hasEmber = run.board.some(card => !card.isDud && (card.emberUntil !== undefined || (card.emberSetsLeft ?? 0) > 0));
        const streak = run.passive.emberStreak ?? 0;
        const devours = c('ember_devour');
        at(c('ember_kindle') >= 1 || hasEmber || devours >= 1 || streak >= 1, 1);
        at(devours >= 1 || streak >= 1, 2);
        finish(streak >= 2 || devours >= 2, 2);
        break;
      }
      case 'Plump Pig': {
        const targetRungs = totalStepsForFighter('Plump Pig', run.attributes.length);
        if (run.passive.prismRung >= targetRungs) { stepIndex = targetRungs - 1; completed = true; }
        else stepIndex = Math.min(targetRungs - 1, Math.max(0, run.passive.prismRung));
        break;
      }
      case 'Bandit Raccoon':
        if (c('contraband') >= 1) { stepIndex = Math.max(stepIndex, 1); if (matchesAtContraband === null) matchesAtContraband = run.matches; }
        finish(stepIndex >= 1 && matchesAtContraband !== null && run.matches > matchesAtContraband); break;
      case 'Crafty Platypus': at(run.matches >= 1 || c('shell_veil') >= 1, 1); finish(c('shell_match') >= 1, 1); break;
      case 'Chill Capybara': at(run.passive.stormTier >= 1 || c('storm_start') >= 1, 1); finish(run.passive.stormSatisfied || c('storm_satisfied') >= 1, 1); break;
      case 'Sleepy Sloth': at(run.passive.viperFlurryStep >= 1 || c('viper_strike') >= 1, 1); finish(run.passive.viperFlurryStep >= 2 || c('viper_strike') >= 2, 1); break;
      case 'March Hare': at(run.matches >= 1 || run.passive.hareHarmony >= 1, 1); finish(run.passive.hareHarmony >= 2, 1); break;
    }
  }
  return stepIndex === prev.stepIndex && completed === prev.completed && seenEventSeq === prev.seenEventSeq &&
    eventsSeen === prev.eventsSeen && matchesAtContraband === prev.matchesAtContraband
    ? prev : { ...prev, stepIndex, completed, seenEventSeq, eventsSeen, matchesAtContraband };
};

const isBonusCard = (c: Card): boolean => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || Boolean(c.holo);
const isAllColorsDiff = (cards: readonly Card[]): boolean => cards.length === 3 && new Set(cards.map(c => c.color)).size === 3;
const isAllBolts = (cards: readonly Card[]): boolean => cards.length === 3 && cards.every(c => c.shape === 'squiggle');

export const findMismatchTriple = (cards: readonly Card[], attributes: readonly AttributeName[], exactInvalidCount: number): Card[] | null => {
  for (let i = 0; i < cards.length - 2; i++) {
    for (let j = i + 1; j < cards.length - 1; j++) {
      for (let k = j + 1; k < cards.length; k++) {
        const triple = [cards[i], cards[j], cards[k]];
        const res = isValidCombination(triple, [...attributes]);
        if (!res.isValid && res.invalidAttributes.length === exactInvalidCount) return triple;
      }
    }
  }
  return null;
};

const preferWithHeld = (sets: Card[][], held: readonly Card[]): Card[] | null =>
  sets.length === 0 ? null : ((held.length > 0 && sets.find(s => held.every(h => s.some(c => c.id === h.id)))) || sets[0]);

const tapCountCue = (selectedCards: readonly Card[], target: readonly Card[], ask: string): string => {
  if (selectedCards.length === 0) return ask;
  const targetIds = new Set(target.map(c => c.id));
  return selectedCards.every(c => targetIds.has(c.id)) ? (selectedCards.length === 1 ? 'Two more!' : 'One more!') : ask;
};

export interface FighterTutorialGuidance {
  hint: GuidedBoardHint; stepIndex: number; totalSteps: number; stepTitle: string; stepGoal: string;
  completed: boolean; takeaway: string; wantsParryWindup: boolean; showTraitChecks: boolean; addedTrait?: AttributeName | null;
}

export const computeFighterTutorialGuidance = (
  run: RunState, tracker: FighterTutorialTracker,
  opts: { selectedCount?: number; selectedCards?: readonly Card[]; mistakeNote?: string | null; mistakeCards?: readonly Card[] | null; colorblind?: boolean; returnLabel?: string } = {}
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
  const othersOf = (glowIds: readonly string[]) => run.board.filter(c => !glowIds.includes(c.id)).map(c => c.id);
  const stormAdded = run.passive.stormAddedAttrs ?? [];
  const addedTrait = stormAdded[stormAdded.length - 1] ?? null;
  const showTraitChecks = Boolean(
    meta.showsTraitChecks && (tracker.fighter !== 'Chill Capybara' || run.passive.stormTier > 0) && (tracker.fighter !== 'Emperor Penguin' || clampedStep >= 1)
  );

  const build = (
    message: string, stepGoal: string,
    o: {
      mood?: GuidedBoardHint['mood']; kind?: GuidedBoardHint['kind']; target?: readonly Card[] | null; glowIds?: string[];
      dimOpacity?: number; dimFromIds?: string[]; useCue?: boolean; fallbackMsg?: string; pills?: TraitCheckPill[];
      wantsParryWindup?: boolean; showTraitChecks?: boolean; overrideStepIndex?: number; overrideTitle?: string; completed?: boolean;
    } = {}
  ): FighterTutorialGuidance => {
    const glowIds = o.glowIds ?? (o.target ? o.target.map(c => c.id) : []);
    const hasDim = o.dimOpacity !== undefined && o.dimOpacity < 1 && (o.dimFromIds !== undefined || Boolean(o.target));
    const text = o.useCue === false ? message : o.target ? tapCountCue(selectedCards, o.target, message) : (o.fallbackMsg ?? message);
    return {
      hint: {
        glowIds, dimIds: hasDim ? othersOf(o.dimFromIds ?? glowIds) : [], dimOpacity: hasDim ? o.dimOpacity! : 1,
        message: text, mood: o.mood ?? 'victory', kind: o.kind ?? 'lesson', ...(o.pills ? { pills: o.pills } : {}),
      },
      stepIndex: o.overrideStepIndex ?? clampedStep, totalSteps, stepTitle: o.overrideTitle ?? stepTitle, stepGoal,
      completed: Boolean(o.completed), takeaway: meta.takeaway, wantsParryWindup: Boolean(o.wantsParryWindup),
      showTraitChecks: o.showTraitChecks ?? showTraitChecks, addedTrait,
    };
  };

  if (tracker.completed) {
    return build(`${voice.cheer} You've got ${tracker.fighter} down! Keep practicing or tap ${opts.returnLabel ?? 'Done'}!`, meta.takeaway, {
      kind: 'cheer', useCue: false, overrideStepIndex: totalSteps - 1, overrideTitle: 'Complete!', completed: true, showTraitChecks: false,
    });
  }
  if (run.replacing.length > 0 && run.matches > 0) return build(`${voice.cheer} Nice hit!`, stepTitle, { kind: 'cheer', useCue: false });

  const intentionalNonMatchStep = tracker.fighter === 'Bandit Raccoon' && clampedStep === 0;
  if (opts.mistakeNote && selectedCount === 0 && !intentionalNonMatchStep && sets.length > 0) {
    const hasTriple = opts.mistakeCards?.length === 3;
    const explain = hasTriple ? explainInvalidPick(opts.mistakeCards!, run.attributes, run.fighter, colorblind) : opts.mistakeNote;
    return build(`${explain} Try these 3!`, `Try the glowing 3 cards — ${stepTitle}`, {
      glowIds: sets[0].map(c => c.id), mood: 'anticipation', kind: 'mistake', useCue: false,
      pills: hasTriple ? evaluateTripleTraits(opts.mistakeCards!, run.attributes, colorblind) : undefined,
      wantsParryWindup: Boolean(meta.usesParry && (!run.parry || run.parry.phase === 'calm')),
    });
  }

  const anyTarget = preferWithHeld(sets, selectedCards);
  const anyGlow = anyTarget ? anyTarget.map(c => c.id) : [];

  switch (tracker.fighter) {
    case 'Orange Tabby':
      return clampedStep === 0 && anyTarget
        ? build(`${voice.hello} Every match gets +4 claws — tap these 3!`, 'Match the 3 glowing cards to feel +4 Scrappy claws', { target: anyTarget, dimOpacity: 0.42 })
        : build('Your blue Shield blocks 1 hit, and missing hearts add +3 claws! Find 1 more match!', 'Make 1 more match on your own', {
            glowIds: run.elapsedMs - run.lastMatchAtMs >= 6000 ? anyGlow : [], mood: 'curious', useCue: false,
          });

    case 'Sly Fox':
      if (clampedStep === 0) return build(`${voice.hello} Match fast (within ${FOX_WIN}) for Combo — tap these 3!`, `Make a match to start Sly Fox’s ${FOX_WIN} Combo window`, { target: anyTarget, dimOpacity: 0.42, fallbackMsg: `${voice.hello} Match fast within ${FOX_WIN} to build Combo!` });
      if (clampedStep === 1) {
        const msg = run.combo <= 0 ? 'Combo cooled off — tap these 3 quickly to start again!'
          : run.combo === 1 ? `Quick! Tap these 3 within ${FOX_WIN} for Combo ×2 (+${FOX_STEP} dmg)!`
            : run.combo === 2 ? `Combo ×2 (+${FOX_STEP} dmg)! Keep rolling — tap these 3 fast!` : `Combo ×3 (+${FOX_STEP * 2} dmg)! One more quick match arms Hot Streak!`;
        return build(msg, `Keep matching within ${FOX_WIN} to arm Hot Streak (Combo ×${Math.max(1, run.combo)}/4)`, { target: anyTarget, mood: 'streak' });
      }
      return build(`HOT STREAK READY! Tap these 3 for +${FOX_HOT_DMG} dmg & ×${FOX_HOT_MULT}!`, `Unleash Hot Streak (+${FOX_HOT_DMG} damage & ×${FOX_HOT_MULT})!`, { target: anyTarget, dimOpacity: 0.45, fallbackMsg: `HOT STREAK READY! Make a match for +${FOX_HOT_DMG} dmg & ×${FOX_HOT_MULT}!` });

    case 'Panda':
      if (clampedStep === 0) {
        return build(`${voice.hello} Down to 1 heart — 2× LAST STAND is active! Tap these 3 matching cards to smash for double damage!`, 'Match the 3 glowing cards at 1 heart to unleash 2× Last Stand damage!', {
          target: anyTarget, dimOpacity: 0.42, fallbackMsg: `${voice.hello} At 1 heart, Last Stand doubles your damage — make a match!`,
        });
      }
      return build('Double damage! Stay sharp at 1 heart (zero wrong taps!) — tap these 3 to finish the drill!', 'Land 1 more clean 2× Last Stand match without a mistake!', {
        target: anyTarget, dimOpacity: 0.42, mood: 'streak', fallbackMsg: 'Make 1 more clean match at 1 heart for 2× Last Stand damage!',
      });

    case 'Emperor Penguin': {
      if (clampedStep === 0) {
        const waitMs = patientWindowMsForMods(undefined, run.attributes.length);
        const sinceReal = (run.realElapsedMs ?? run.elapsedMs) - (run.lastMatchRealMs ?? run.lastMatchAtMs);
        if (sinceReal < waitMs) {
          const secsLeft = Math.max(1, Math.ceil((waitMs - sinceReal) / 1000));
          return build(`${voice.hello} Pause ${secsLeft}s until Patience lights up "ready" (+${PENG_DMG} dmg)…`, `Wait ${secsLeft}s without matching until Patience says ready`, { mood: 'curious', useCue: false });
        }
        const nonRainbow = sets.find(s => !isAllColorsDiff(s));
        return build(`Patience is READY (+${PENG_DMG} dmg)! Tap these 3 for a sniper hit!`, `Patience is ready — match these 3 cards for +${PENG_DMG} sniper damage!`, {
          target: preferWithHeld(nonRainbow ? [nonRainbow, ...sets] : sets, selectedCards), dimOpacity: 0.42, fallbackMsg: `Patience is READY (+${PENG_DMG} dmg)! Make a match!`,
        });
      }
      const rainbow = preferWithHeld(sets.filter(isAllColorsDiff), selectedCards);
      return rainbow
        ? build('Now tap this Rainbow Match (all 3 colors) to trigger Deep Freeze!', 'Make a Rainbow Match (all 3 colors) to trigger Deep Freeze!', { target: rainbow, dimOpacity: 0.42, pills: evaluateTripleTraits(rainbow, run.attributes, colorblind) })
        : build('Clear these 3 to deal fresh colors, then we’ll catch a Rainbow!', 'Clear a match to deal a Rainbow Match (all 3 colors)', { glowIds: anyGlow, mood: 'curious', useCue: false });
    }

    case 'Corgi': {
      const bonusSets = sets.filter(s => s.some(isBonusCard));
      const target = preferWithHeld(bonusSets.length > 0 ? bonusSets : sets, selectedCards);
      if (clampedStep === 0) return build(`${voice.hello} Match this glowing bonus card to Fetch a new one!`, 'Match a glowing Power or Holo card to trigger Fetch!', { target, dimOpacity: 0.42, fallbackMsg: `${voice.hello} Match a glowing bonus card to Fetch another!` });
      const left = Math.max(1, run.passive.zoomiesIn);
      return build(
        left === 1 ? 'Last one! Match these 3 to unleash ZOOMIES (fresh board, 2 Power cards & Shield)!' : `Nice Fetch! ${left} more matches until Zoomies refreshes the board!`,
        left === 1 ? 'Make 1 more match to trigger Zoomies!' : `Match ${left} more times to trigger Zoomies (fresh board + 2 Power cards)`,
        { target, mood: left === 1 ? 'victory' : 'streak' }
      );
    }

    case 'Axolotl': {
      const inWindup = run.parry?.phase === 'windup';
      const inPerfect = isInPerfectWindow(run.parry);
      const wantsParryWindup = !run.parry || run.parry.phase === 'calm';
      if (clampedStep === 0) {
        return build(
          inPerfect ? 'GOLD ZONE! Tap these 3 right now for a PERFECT Tidal Counter!' : `${voice.hello} Attack bar winding up — match these 3 to Parry (gold = Perfect)!`,
          inPerfect ? 'Match NOW inside the gold sweet spot!' : 'Match these 3 while the enemy attack bar winds up to Parry!',
          { target: anyTarget, dimOpacity: 0.45, mood: inPerfect ? 'victory' : 'anticipation', wantsParryWindup }
        );
      }
      const msg = inWindup
        ? (inPerfect ? 'GOLD ZONE! Parry these 3 to fire a free Big Scoop Echo Match!' : 'Tidal Counter sped Big Scoop up +2! Parry these 3 to fire an Echo Match!')
        : `Countered! Match these 3 (Big Scoop in ${run.passive.scoopIn} — Parries jump it +2)!`;
      return build(msg, `Parry once more (or match ${run.passive.scoopIn}×) to fire Big Scoop's free Echo Match!`, { target: anyTarget, wantsParryWindup });
    }

    case 'Cairn Turtle': {
      const slot = run.passive.turtleSlot;
      const turtleCard = slot !== null ? run.board[slot] : undefined;
      const spotDmg = run.passive.turtleSpotDamage;
      const misses = run.passive.turtleSpotMisses;
      const spotSets = turtleCard ? sets.filter(s => s.some(c => c.id === turtleCard.id)) : [];
      const offSets = turtleCard ? sets.filter(s => s.every(c => c.id !== turtleCard.id)) : sets;
      if (clampedStep < 2) {
        const spotTarget = preferWithHeld(spotSets, selectedCards);
        if (spotTarget) {
          const msg = clampedStep === 0
            ? `${voice.hello} See the Turtle spot (+${spotDmg})? Tap these 3 using that spot to grow it to +${spotDmg + CAIRN_STEP}!`
            : `Now the Turtle spot is +${spotDmg}! Match the new card on that same spot to grow it to +${spotDmg + CAIRN_STEP}!`;
          const goal = clampedStep === 0
            ? `Match 3 cards including the Turtle spot (+${spotDmg} → +${spotDmg + CAIRN_STEP})`
            : `Match on the Turtle spot again (+${spotDmg} → +${spotDmg + CAIRN_STEP})`;
          return build(msg, goal, { target: spotTarget, dimOpacity: 0.42, mood: clampedStep === 0 ? 'victory' : 'streak' });
        }
        return build(
          'No match uses the Turtle spot right now — clear these 3 to deal a fresh card into it!',
          'Clear a match to deal a new card into the Turtle spot',
          { target: anyTarget, dimOpacity: 0.42, mood: 'curious' }
        );
      }
      const offTarget = preferWithHeld(offSets, selectedCards);
      if (offTarget) {
        const shatterDmg = Math.max(0, spotDmg * 2);
        const msg = misses === 0
          ? `Nice (+${spotDmg})! Off-spot matches deal ${CAIRN_OFF_PCT}% less — skip the Turtle spot 3 times in a row to SHATTER it for 2×! Skip 1/3:`
          : misses === 1
            ? '1 of 3 skips! Skip the Turtle spot once more — tap these 3 (2/3):'
            : `2 of 3 skips — one more! Tap these 3 off-spot cards to SHATTER the Turtle spot for 2× (+${shatterDmg})!`;
        const goal = misses >= 2
          ? `Make 1 more off-spot match (3/3) to shatter the Turtle spot for 2× (+${shatterDmg})!`
          : `Skip the Turtle spot (${misses + 1}/3 in a row) to trigger the 2× shatter`;
        return build(msg, goal, { target: offTarget, dimOpacity: 0.42, mood: misses >= 2 ? 'victory' : 'anticipation' });
      }
      return build(
        'Every match touches the Turtle spot right now — clear these 3 to grow it even bigger and deal fresh cards!',
        'Clear a match to deal an off-spot match for your 3-skip shatter',
        { target: anyTarget, dimOpacity: 0.42, mood: 'curious' }
      );
    }

    case 'Ember Tiger': {
      if (clampedStep === 0) return build(`${voice.hello} Every match lights an ${EMBER_DUR} Ember — tap these 3!`, `Match these 3 cards to light your first ${EMBER_DUR} Ember`, { target: anyTarget, dimOpacity: 0.42, fallbackMsg: `${voice.hello} Make a match to light an Ember card!` });
      const isEmber = (c: Card) => !c.isDud && (c.emberUntil !== undefined || (c.emberSetsLeft ?? 0) > 0);
      const emberTarget = preferWithHeld(sets.filter(s => s.some(isEmber)), selectedCards);
      const streak = run.passive.emberStreak ?? 0;
      const nextBonus = EMBER_START + streak * EMBER_STEP;
      if (emberTarget) {
        return build(
          clampedStep === 1
            ? `Every Ember is guaranteed to have a match! Tap these 3 anytime within ${EMBER_DUR} for +${nextBonus} damage!`
            : `Burn streak rolling! Grab this next Ember for +${nextBonus} damage (+${EMBER_STEP} bigger every burn in a row)!`,
          `Match the glowing Ember within ${EMBER_DUR} for +${nextBonus} damage!`,
          { target: emberTarget, dimOpacity: 0.45, mood: clampedStep >= 2 ? 'victory' : 'anticipation' }
        );
      }
      const hasLiveEmber = run.board.some(isEmber);
      return build(hasLiveEmber ? 'Clear these 3 to spark a fresh Ember!' : 'That Ember burned to Ash! Tap these 3 to light a fresh Ember!', hasLiveEmber ? 'Clear a match to light a fresh Ember' : 'Make a match to light a fresh Ember', { glowIds: anyGlow, mood: 'curious', useCue: false });
    }

    case 'Plump Pig': {
      const liveRung = run.passive.prismRung;
      const wantedDiff = liveRung === 0 ? 1 : Math.min(run.attributes.length, run.passive.prismPrevDiff + 1);
      const exactSets = sets.filter(s => countDifferentAttributes(s, run.attributes) === wantedDiff);
      const climbSets = sets.filter(s => countDifferentAttributes(s, run.attributes) > run.passive.prismPrevDiff)
        .sort((a, b) => countDifferentAttributes(a, run.attributes) - countDifferentAttributes(b, run.attributes));
      const target = preferWithHeld(exactSets.length > 0 ? exactSets : climbSets, selectedCards);
      if (!target) return build('No higher step on board — clear these 3 for fresh cards!', 'Clear a match to deal a higher-difference Set', { glowIds: anyGlow, mood: 'curious', useCue: false });
      const diff = countDifferentAttributes(target, run.attributes);
      const msg = liveRung === 0
        ? ((tracker.eventsSeen.ladder_repeat ?? 0) > 0 ? `Same count twice resets the Ladder (-${PIG_REPEAT_PCT}%)! Start fresh with 1 difference!` : `${voice.hello} Climb the Ladder! Start small with a ${diff}-difference match!`)
        : diff >= totalSteps ? `Rung ${liveRung}! Now climb to ALL ${diff} different features for the big payoff!` : `Rung ${liveRung}! Step UP to ${diff} different features (never repeat ${run.passive.prismPrevDiff})!`;
      return build(msg, liveRung === 0 ? `Match ${diff} differing feature to start Step 1 of the Ladder` : `Step UP to ${diff} differing features (more than your last match!)`, {
        target, dimOpacity: 0.42, mood: diff >= totalSteps ? 'victory' : 'streak', pills: evaluateTripleTraits(target, run.attributes, colorblind),
      });
    }

    case 'Bandit Raccoon': {
      if (clampedStep === 0) {
        const nearMiss = findMismatchTriple(available, run.attributes, 1);
        return build(`${voice.hello} Stamp READY! Tap these 3 (1 feature off) to forge Contraband!`, 'Tap these 3 cards (1 feature off) so your Stamp forges a Contraband match!', {
          target: nearMiss, dimOpacity: 0.42, fallbackMsg: `${voice.hello} Pick 3 cards off by just 1 feature to forge a Contraband hit!`,
          pills: nearMiss ? evaluateTripleTraits(nearMiss, run.attributes, colorblind) : undefined,
        });
      }
      return build(`Smooth steal (+${RACCOON_FLAT} & ×${RACCOON_MULT})! Real matches recharge your Stamp — tap these 3!`, 'Make 1 honest match to start recharging your Stamp (avoid 2-feature misses!)', {
        target: anyTarget, dimOpacity: 0.42, mood: 'curious', fallbackMsg: 'Real matches recharge your Stamp (never miss by 2+ features)!',
        pills: anyTarget ? evaluateTripleTraits(anyTarget, run.attributes, colorblind) : undefined,
      });
    }

    case 'Crafty Platypus': {
      if (clampedStep === 0) return build(`${voice.hello} Match these 3 — watch the flashing new card before it flips!`, 'Match these 3 cards and watch which new card flashes face-up', { target: anyTarget, dimOpacity: 0.42, fallbackMsg: `${voice.hello} Make a match and memorize the flashing new card!` });
      const veiledTarget = preferWithHeld(sets.filter(s => s.some(c => c.veiled)), selectedCards);
      if (veiledTarget) return build('Tap this Set with the face-down card for ×1.30! (Tip: Peek is free!)', 'Match the face-down Shell card for ×1.30 (+30% per face-down chain!)', { target: veiledTarget, dimOpacity: 0.45 });
      const flashing = run.board.filter(c => !c.isDud && !c.veiled && c.veiledFlashUntilMs !== undefined);
      return flashing.length > 0
        ? build('Memorize that flashing card — it is about to flip face-down!', 'Memorize the flashing card before it flips face-down…', { glowIds: flashing.map(c => c.id), mood: 'curious', useCue: false })
        : build('Clear these 3 to give the face-down card a matching pair!', 'Clear a match to deal partners for your face-down Shell card', { glowIds: anyGlow, mood: 'curious', useCue: false });
    }

    case 'Chill Capybara': {
      if (clampedStep === 0 || run.passive.stormTier === 0) {
        const boltTarget = preferWithHeld(sets.filter(isAllBolts), selectedCards);
        return boltTarget
          ? build(clampedStep > 0 ? `Storm ended! Match 3 Bolts to summon it again, then land 1 match in ${STORM_DUR}!` : `${voice.hello} Match 3 Bolts to call a ${STORM_DUR} Storm & add a board feature!`, `Match 3 Lightning Bolts to summon a ${STORM_DUR} Voltaic Storm!`, { target: boltTarget, dimOpacity: 0.42 })
          : build('Clear these 3 to deal more Bolts, then match 3 Bolts for a Storm!', 'Clear a match to bring 3 Bolts onto the board', { glowIds: anyGlow, mood: 'curious', useCue: false });
      }
      const traitName = addedTrait === 'shading' ? 'Shading' : addedTrait === 'number' ? 'Number' : addedTrait === 'background' ? 'Card Color' : 'the new feature';
      const stormAdded = run.passive.stormAddedAttrs ?? [];
      const effDim = effectiveDimensions(run);
      const nonStormDim = effectiveDimensions({ attributes: run.attributes.filter(a => !stormAdded.includes(a)), simplified: run.simplified });
      const stormStep = dimensionStepMultiplier(nonStormDim, effDim);
      return build(`STORM ACTIVE (×${stormStep} dmg)! Check ${traitName} too — tap these 3 before ${STORM_DUR} ends!`, `Storm is live (+${traitName}, ×${stormStep} dmg)! Land 1 match before the ${STORM_DUR} timer runs out!`, {
        target: anyTarget, dimOpacity: 0.42, fallbackMsg: `STORM ACTIVE (×${stormStep} dmg)! Match before the ${STORM_DUR} timer ends!`,
        pills: anyTarget ? evaluateTripleTraits(anyTarget, run.attributes, colorblind) : undefined, showTraitChecks: true,
      });
    }

    case 'Sleepy Sloth': {
      if (clampedStep === 0 || run.passive.viperFlurryStep === 0) {
        if (clampedStep === 0 && run.passive.viperCoilMult < 1.12) {
          return build(`${voice.hello} Pause a moment to build Nap Charge (spot 2 Sets first!)…`, `Charging Nap Power (${run.passive.viperCoilMult.toFixed(2)}×) — spot 2 Sets before striking!`, { mood: 'curious', useCue: false });
        }
        return build(
          clampedStep > 0 ? `${SLOTH_CHAIN} ran out! Tap these 3, then snap a 2nd match fast within ${SLOTH_CHAIN}!` : `Nap Charged (${run.passive.viperCoilMult.toFixed(2)}×)! Tap these 3, then strike again in ${SLOTH_CHAIN}!`,
          `Strike Match 1 now — get ready to snap Match 2 within ${SLOTH_CHAIN}!`, { target: anyTarget, dimOpacity: 0.42, mood: 'anticipation' }
        );
      }
      const secs = (Math.max(0, run.passive.viperChainMsLeft) / 1000).toFixed(1);
      return build(`SNAP! Tap these 3 within ${secs}s to finish the ambush!`, `Land Match 2 within ${secs}s (a 3rd match within ${SLOTH_CHAIN} hits ×2!)`, { target: anyTarget, fallbackMsg: `SNAP! Make a 2nd match within ${secs}s!` });
    }

    case 'March Hare': {
      if (clampedStep === 0) return build(`${voice.hello} Your opening match is always ON BEAT — tap these 3!`, 'Tap these 3 cards for your free ON BEAT opener!', { target: anyTarget, dimOpacity: 0.42, fallbackMsg: `${voice.hello} Make your opening match ON BEAT!` });
      const { minMs, maxMs } = beatPocketForValues(
        PASSIVE_TUNING.four_four_pocket['beat.minMs'],
        PASSIVE_TUNING.four_four_pocket['beat.maxMs'],
        run.attributes.length,
        0
      );
      const elapsed = run.passive.hareBeatElapsedMs;
      const zone = elapsed < minMs ? 'RUSH' : elapsed <= maxMs ? 'ON_BEAT' : 'DRAG';
      return build(
        zone === 'RUSH' ? 'Hold on (RUSHING)… wait for the bar to enter green ON BEAT!' : zone === 'ON_BEAT' ? 'GREEN — ON BEAT! Tap these 3 right now to stack Harmony!' : 'Past the beat (DRAGGING)! Tap these 3 to reset, then catch the green zone!',
        zone === 'RUSH' ? 'Wait for the pulsing beat bar to reach the green ON BEAT pocket…' : zone === 'ON_BEAT' ? 'ON BEAT NOW! Match the 3 glowing cards to build Harmony!' : 'Match to reset the beat bar, then catch the green ON BEAT pocket!',
        { glowIds: anyGlow, target: zone === 'ON_BEAT' ? anyTarget : null, useCue: zone === 'ON_BEAT', mood: zone === 'ON_BEAT' ? 'victory' : 'anticipation' }
      );
    }

    case 'Monkey': {
      const bonusSets = sets.filter(s => s.some(isBonusCard));
      const target = preferWithHeld(bonusSets.length > 0 ? bonusSets : sets, selectedCards);
      if (!target) return build(`${voice.hello} Save your strongest card for your 3rd tap (3×)!`, 'Save your strongest card for your 3rd tap (3×)!', { mood: 'curious', useCue: false });
      const crownCard = target.find(c => (c.bonusPoints ?? 0) > 0) ?? target.find(c => Boolean(c.holo)) ?? target.find(c => (c.bonusMoney ?? 0) > 0) ?? target[2];
      const plainCards = target.filter(c => c.id !== crownCard.id);
      const heldIds = new Set(selectedCards.map(c => c.id));
      const heldPlain = plainCards.filter(c => heldIds.has(c.id));
      const remainingPlain = plainCards.filter(c => !heldIds.has(c.id));
      const targetIds = target.map(c => c.id);
      if (clampedStep === 0) {
        if (heldIds.has(crownCard.id) && selectedCount < 3) return build('Save the glowing bonus card for your 3rd tap (3×)! Tap it again to unselect.', 'Unselect the bonus card and save it for your 3rd tap (3×)!', { glowIds: [crownCard.id], mood: 'anticipation', useCue: false });
        if (selectedCount === 0) return build(`${voice.hello} 1st & 2nd taps count ½× — tap these 2 plain cards FIRST!`, 'Tap the 2 glowing plain cards 1st & 2nd (save the bonus card for 3rd!)', { glowIds: plainCards.map(c => c.id), dimFromIds: targetIds, dimOpacity: 0.42, useCue: false });
        if (heldPlain.length === 1 && selectedCount === 1 && remainingPlain.length === 1) return build('Nice (½×)! Tap the 2nd plain card next — save the bonus card for 3rd!', 'Tap the 2nd plain card next — save the bonus card for last!', { glowIds: [remainingPlain[0].id], dimFromIds: targetIds, dimOpacity: 0.42, mood: 'curious', useCue: false });
        if (heldPlain.length === 2 && selectedCount === 2) return build('NOW tap the glowing bonus card 3rd for TRIPLE (3×) value!', 'Crown the glowing bonus card as your 3rd tap for 3× value!', { glowIds: [crownCard.id], dimFromIds: targetIds, dimOpacity: 0.42, useCue: false });
      }
      return build(clampedStep === 0 ? 'Tap 2 plain cards first (½×), then your best card 3rd (3×)!' : 'Triple crown! Make 1 more match — remember to tap your best card 3rd!', 'Make 1 more match — tap your strongest card 3rd for 3× value!', { glowIds: targetIds, useCue: false });
    }
  }
};

export const featuresForFighterTutorial = (fighter: CharacterName): Set<FeatureFlag> => {
  const flags = new Set<FeatureFlag>(['hearts', 'gear']);
  if (fighter === 'Emperor Penguin') flags.add('rainbow');
  if (fighter === 'Corgi' || fighter === 'Monkey') { flags.add('power'); flags.add('coins'); }
  return flags;
};

export const buildFighterTutorialSave = (fighter: CharacterName, save: AdventureSave): AdventureSave => ({
  ...save, selectedFighter: fighter,
  unlockedFighters: save.unlockedFighters.includes(fighter) ? save.unlockedFighters : [...save.unlockedFighters, fighter],
  charms: [], equippedEvolutions: {}, upgrades: {},
});

const openingBoardMatchesFighter = (fighter: CharacterName, run: RunState): boolean => {
  const available = run.board.filter(isSelectable);
  const sets = allSets(available, run.attributes);
  if (sets.length === 0) return false;
  switch (fighter) {
    case 'Cairn Turtle': {
      const slot = run.passive.turtleSlot;
      const turtleCard = slot !== null ? run.board[slot] : undefined;
      return Boolean(
        turtleCard &&
        sets.some(s => s.some(c => c.id === turtleCard.id)) &&
        sets.some(s => s.every(c => c.id !== turtleCard.id))
      );
    }
    case 'Chill Capybara': return sets.some(isAllBolts);
    case 'Emperor Penguin': return sets.some(isAllColorsDiff) && sets.some(s => !isAllColorsDiff(s));
    case 'Corgi': case 'Monkey': return sets.some(s => s.some(isBonusCard));
    case 'Plump Pig': return sets.some(s => countDifferentAttributes(s, run.attributes) === 1);
    case 'Bandit Raccoon': return findMismatchTriple(available, run.attributes, 1) !== null;
    default: return sets.length >= 2;
  }
};

const SEED_CACHE = new Map<string, number>();

export const pickFighterTutorialSeed = (fighter: CharacterName, level: LevelDef, tutorialSave: AdventureSave, features: Set<FeatureFlag>): number => {
  const cacheKey = `${fighter}:${level.rules.attributes.join(',')}:${level.rules.boardSize ?? 0}`;
  const cached = SEED_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  for (let candidate = 101; candidate <= 260; candidate++) {
    if (openingBoardMatchesFighter(fighter, createRun(level, tutorialSave, { seed: candidate, features }))) {
      SEED_CACHE.set(cacheKey, candidate);
      return candidate;
    }
  }
  SEED_CACHE.set(cacheKey, 101);
  return 101;
};

export const buildFighterTutorialConfig = (fighter: CharacterName, save: AdventureSave): {
  level: LevelDef; tutorialSave: AdventureSave; features: Set<FeatureFlag>; seed: number;
} => {
  const tutorialSave = buildFighterTutorialSave(fighter, save);
  const resolved = resolvePracticeLevel(getLevel('1-4D'), save);
  const features = featuresForFighterTutorial(fighter);
  const level: LevelDef = {
    ...resolved,
    rules: {
      ...resolved.rules,
      startingHints: 0,
      ...(fighter === 'Panda' ? { hearts: 1 } : {}),
    },
  };
  return { level, tutorialSave, features, seed: pickFighterTutorialSeed(fighter, level, tutorialSave, features) };
};
