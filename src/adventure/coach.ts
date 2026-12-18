/** Companion coaching: live board guidance, trait checks, mistake explanations, voices, and HUD gating. */
import type { AttributeName, Background, Card, CharacterName, Color, Number as CardNumber, Shading, Shape } from '@/types';
import { normalizeFighterName } from '@/utils/fighterMigration';
import { cardBgPatternMeta, cardColorLabel } from '@/utils/cardColors';
import { formatParryCounterMeta, formatShapeName } from '@/utils/cardVisuals';
import { formatCoins } from '@/utils/currency';
import { isValidCombination } from '@/utils/gameUtils';
import type { AdventureSave, FeatureFlag, HeartLossSource, LevelDef, ParryState, RunState } from './types';
import { allSets, countDifferentAttributes, isAllUniqueMatch, isRainbowMatch, isSelectable } from './engine/sets';
import { matchesTutorialPattern, OPENING_TUTORIAL_TARGETS, tutorialMissingPattern, tutorialPhaseChecklistProgress, type TutorialPattern } from './engine/openingTutorial';
import { dimensionStepMultiplier, effectiveDimensions } from './engine/dimensions';
import { isInPerfectWindow } from './engine/parry';
import { PARRY_RULES } from './data/parry';
import { mainIndexOf, getLevel, MAIN_LEVELS } from './data/levels';
import { worldNumber } from './data/biomes';
import { isMapKeyClaimed, mapKeyOnLevel, readyMapKeys } from './data/mapKeys';
import { levelFoe } from './data/foes';
import { MECHANICS } from './data/mechanics';
import type { IconName } from '@/components/Icon';
import { ASSIST_RULES, SURGE_RULES } from './data/rules';
import { getArmoryWeapon } from './data/armory';
import { weaponStatLines } from './data/weaponStats';
import { evolutionConditionShort, getWeaponEvolution } from './data/evolutions';
import { isCardMarked } from './engine/cardPredicates';
import {
  COACH_KEYS,
  canBuyUpgrade,
  canTune,
  getUnlockedUpgrades,
  isLevelCleared,
  refundableCoins,
  weaponBuild,
} from './progress';
import { levelMaxStars } from './data/levelChallenges';
import { getSwapLens } from './swaps/catalog';
import type { AppliedWeaponSwap } from './swaps/types';

export const FIRST_MISMATCH_PAUSE_COACH_KEY = COACH_KEYS.firstMismatchPause;
export interface TraitCheckPill { attr: AttributeName; label: string; detail: string; brief: string; status: 'pass' | 'fail' | 'hint' | 'info'; }
export type GuidanceKind = 'lesson' | 'opening' | 'pair' | 'rescue' | 'mistake' | 'cheer';
export interface GuidedBoardHint {
  glowIds: string[]; dimIds: string[]; dimOpacity: number; message: string;
  mood: 'curious' | 'victory' | 'anticipation' | 'streak'; kind: GuidanceKind; pills?: TraitCheckPill[];
}
export interface CompanionVoice {
  hello: string; cheer: string; petName: string; win3: string; win2: string; win1: string; loss: string;
  halfway: string; wobble: string; streak: string; lowHeart: string;
}

type VoiceRow = readonly [CharacterName, string, string, string, string, string, string, string, string, string, string, string];
const VOICE_ROWS: readonly VoiceRow[] = [
  ['Orange Tabby', 'Meow!', 'Purr-fect!', 'pal', 'Purr-fect! Every challenge star is ours!', 'Clean knockout, pal! Extra challenge stars await!', 'Stage cleared, pal! Ready to chase extra challenge stars?', 'Shake it off, pal. We go again.', 'Halfway there — claws out!', '{foe} is wobbling — pounce!', 'Purr-fect rhythm — keep rolling!', 'One Heart left — stay sharp, pal!'],
  ['Sly Fox', 'Yip-yip!', 'Sharp paws!', 'partner', 'Clean sweep, partner. Every challenge star bagged!', 'Slick knockout! More challenge stars waiting on the board.', 'Stage cleared, partner! Flip a challenge on next time!', 'Sneaky board. We will get them next run.', 'Halfway down — keep the heat on!', '{foe} is cornered — finish it!', 'Slick streak, partner!', 'Down to one Heart — pick clean!'],
  ['Emperor Penguin', 'Waddle on!', 'Brr-illiant!', 'friend', 'Brr-illiant! Cool, steady, total stage mastery.', 'A cool knockout, friend. More challenge stars ahead.', 'Steady flippers! Chase extra stars anytime.', 'Deep breath, friend. No rush next time.', 'Halfway — cool and steady!', '{foe} is slipping — stay crisp!', 'Brr-illiant flow, friend!', 'One Heart left — breathe steady!'],
  ['Panda', 'Roll on!', 'Big tumble!', 'champ', 'Boom! Total star sweep, champ — snack time.', 'Plush knockout! Extra challenge stars left to roll out.', 'Rolled right through, champ! Extra challenges wait.', 'No sweat, champ. Next Last Stand hits even harder!', 'Halfway rolled — dig into that bamboo!', '{foe} is wobbling — big belly slam!', 'Unstoppable tumble, champ!', 'Last Stand awake — Double Damage at 1 Heart!'],
  ['Corgi', 'Woof!', 'Tail-wagging good!', 'bestie', 'WOOF! Every single challenge star fetched!', 'Big knockout! More challenge stars to fetch.', 'Good clear, bestie! Ready to fetch extra stars?', 'Aww, ruff bounce. Again?', 'Tail wagging — halfway there!', '{foe} is wobbling — finish it!', 'Zoomies mode — on a roll!', 'One Heart left — eyes sharp, bestie!'],
  ['Axolotl', 'Bloop!', 'Glowing!', 'pal', 'Bloop! Every star mastered, easy as floating.', 'Dreamy knockout, pal. Extra challenge stars drifting by.', 'Calm waters! Objective cleared — chase stars anytime.', 'Float it off, pal. The next current is ours.', 'Halfway across — riding the gentle current!', '{foe} is bobbing — scoop it up!', 'Smooth ripples — right in the flow!', 'One Heart left — drift steady, pal!'],
  ['Cairn Turtle', 'Steady shell!', 'Rock solid!', 'friend', 'Shell-solid! Every challenge star stands tall.', 'Big shatter, friend! More challenge stars wait ahead.', 'Shell held firm! Chase extra stars anytime.', 'Dust off that shell, friend. We go again stronger.', 'Halfway there — keep feeding the Turtle Spot!', '{foe} is cracking — power up that Turtle Spot!', 'Steady turtle power, friend!', 'One Heart left — anchor on your Turtle Spot!'],
  ['Ember Tiger', 'Roar up!', 'Blazing!', 'stoker', 'Blazing perfection! Every challenge star forged in fire.', 'Scorching knockout, stoker! More stars still glow.', 'Victory forged! Crank up the heat for extra challenge stars.', 'Rekindle the embers, stoker. Next roar is ours.', 'Halfway melted — keep that burn streak rolling!', '{foe} is roasting — chain the next Ember!', 'Crucible roaring — keep stacking the heat!', 'One Heart left — catch that Ember before it ashes!'],
  ['Plump Pig', 'Oink!', 'In tune!', 'maestro', 'Pure symphony! Every challenge star in perfect harmony.', 'Crisp trot, maestro! Extra challenge notes still wait.', 'Nice clear, maestro! Replay for bonus stars anytime.', 'Shake off the flat note, maestro. Climb again!', 'Halfway up the scale — keep ascending!', '{foe} is off-key — hit the Rainbow Apex!', 'Chromatic climb — never repeat a step!', 'One Heart left — pick clean intervals!'],
  ['Bandit Raccoon', 'Psst — heist time!', 'Smooth steal!', 'boss', 'Clean getaway, boss! Every single star in the bag.', 'Slick score! Extra challenge stars still in the vault.', 'Vault cleared, boss! Grab extra stars anytime.', 'Busted this time, boss. Reload the stamp!', 'Halfway cracked — stamp a 1-off heist!', '{foe} is cornered — drop the Contraband!', 'Master forger at work, boss!', 'One Heart left — no un-forged misses!'],
  ['Crafty Platypus', 'Pick a shell!', 'Presto!', 'partner', 'Standing ovation! Every challenge star conjured clean.', 'Slick trick, partner! More magic stars await.', 'Curtain call! Objective cleared — try a challenge next!', 'Reset the shells, partner. Keep that blind chain rolling!', 'Halfway through the act — keep matching face-down cards!', '{foe} is fooled — sweep those face-down shells!', 'Pure sleight of flipper — chain climbing!', 'One Heart left — Peek freely if unsure!'],
  ['Chill Capybara', 'Stay chill… zap!', 'Easy voltage!', 'spark', 'Cataclysm clear! Every challenge star charged bright.', 'Shocking knockout, spark! More stars ready to strike.', 'Smooth clear, spark! Extra challenge stars await.', 'Ground the surge, spark. Call the Bolts again!', 'Halfway charged — hunt All-Bolt matches!', '{foe} is shorting out — unleash Tier 2 Storm!', 'Riding the lightning effortlessly!', 'One Heart left — satisfy that 7s Storm!'],
  ['Sleepy Sloth', 'Yaaawn… steady…', 'Sudden snap!', 'hunter', 'Dreamy sweep! Every challenge star in one ambush.', 'Sharp strike, hunter! More challenge stars still lurk.', 'Clean clear, hunter! Hunt extra stars anytime.', 'Recoil bit back, hunter. Pre-read Match 2 first!', 'Halfway down — nap-charge, then strike twice!', '{foe} is exposed — triple-claw finish!', 'Sleepy-to-snappy 3-second precision!', 'One Heart left — spot Match 2 before striking!'],
  ['March Hare', 'And-a-one, two!', 'Right on beat!', 'conductor', 'Bravo! Every challenge star locked in the 4/4 pocket.', 'Snappy tempo, conductor! Encore stars still waiting.', 'Clean bar, conductor! Return for encore stars anytime.', 'Off-tempo bar, conductor. Count it back in!', 'Halfway through the score — hold the pocket!', '{foe} is off-beat — crescendo finish!', 'Peak Harmony — feel that pulse!', 'One Heart left — breathe and hit the green!'],
  ['Monkey', 'Ooh-ooh! Save the best for last!', 'Triple crown!', 'pal', 'Crown jewel! Every challenge star swung straight from the canopy.', 'Big 3rd-card swing, pal! More stars up in the branches.', 'Nice climb, pal! Swing back for bonus stars anytime.', 'Tangled vine, pal. Save your biggest card for 3rd!', 'Halfway swung — line up that 3rd card!', '{foe} is dizzy — finish on a 3× crown!', 'Canopy royalty — every 3rd tap shines!', 'One Heart left — pick clean and crown 3rd!'],
];
export const COMPANION_VOICES: Record<CharacterName, CompanionVoice> = Object.fromEntries(
  VOICE_ROWS.map(([name, hello, cheer, petName, win3, win2, win1, loss, halfway, wobble, streak, lowHeart]) => [
    name, { hello, cheer, petName, win3, win2, win1, loss, halfway, wobble, streak, lowHeart },
  ])
) as Record<CharacterName, CompanionVoice>;

export const companionVoice = (fighter?: CharacterName | string): CompanionVoice => {
  const canonical = fighter ? (normalizeFighterName(fighter) as CharacterName) : undefined;
  return (canonical && COMPANION_VOICES[canonical]) || COMPANION_VOICES['Orange Tabby'];
};

const shapeWord = (s: Shape, plural = false): string => formatShapeName(s, plural).toLowerCase();
const ATTR_DOMAINS: Record<AttributeName, readonly (string | number)[]> = {
  shape: ['diamond', 'oval', 'squiggle'] as readonly Shape[],
  color: ['red', 'green', 'purple'] as readonly Color[],
  number: [1, 2, 3] as readonly CardNumber[],
  shading: ['solid', 'striped', 'open'] as readonly Shading[],
  background: ['white', 'beige', 'charcoal'] as readonly Background[],
};
const ATTR_TITLE: Record<AttributeName, string> = { color: 'Color', shape: 'Shape', number: 'Number', shading: 'Shading', background: 'Back' };
const attrValueOf = (card: Card, attr: AttributeName): string | number => (attr === 'background' ? (card.background ?? 'white') : card[attr]);
const traitWord = (attr: AttributeName, value: string | number, colorblind: boolean, plural = false): string =>
  attr === 'shape' ? shapeWord(value as Shape, plural) : attr === 'color' ? cardColorLabel(String(value), colorblind)
    : attr === 'background' ? cardBgPatternMeta(String(value), colorblind).word : String(value);
const inReadingOrder = (attributes: readonly AttributeName[]): AttributeName[] => [
  ...(attributes.includes('color') ? (['color'] as const) : []),
  ...(attributes.includes('shape') ? (['shape'] as const) : []),
  ...attributes.filter(a => a !== 'color' && a !== 'shape'),
];

const twoAndOne = (cards: readonly Card[], attr: AttributeName, colorblind = false): { pair: string; odd: string } => {
  const counts = new Map<string | number, number>();
  for (const c of cards) { const v = attrValueOf(c, attr); counts.set(v, (counts.get(v) ?? 0) + 1); }
  let pairVal: string | number = '';
  let oddVal: string | number = '';
  for (const [v, n] of counts.entries()) { if (n === 2) pairVal = v; else oddVal = v; }
  if (attr === 'shape') return { pair: `2 ${shapeWord(pairVal as Shape, true)}`, odd: `1 ${shapeWord(oddVal as Shape)}` };
  if (attr === 'number') return { pair: `two ${pairVal}s`, odd: `one ${oddVal}` };
  return { pair: `2 ${traitWord(attr, pairVal, colorblind)}`, odd: `1 ${traitWord(attr, oddVal, colorblind)}` };
};

export const evaluateTripleTraits = (cards: readonly Card[], attributes: readonly AttributeName[], colorblind = false): TraitCheckPill[] =>
  cards.length !== 3 ? [] : inReadingOrder(attributes).map(attr => {
    const vals = cards.map(c => attrValueOf(c, attr));
    const unique = new Set(vals).size;
    const title = ATTR_TITLE[attr];
    if (unique === 1) {
      const desc = attr === 'shape' ? `all ${shapeWord(vals[0] as Shape, true)}` : attr === 'number' ? `all ${vals[0]}s` : `all ${traitWord(attr, vals[0], colorblind)}`;
      return { attr, status: 'pass', label: `${title}: ${desc}`, detail: desc, brief: desc };
    }
    if (unique === 3) {
      const desc = attr === 'number' ? '1 · 2 · 3' : 'all different';
      return { attr, status: 'pass', label: `${title}: ${desc}`, detail: desc, brief: desc };
    }
    const { pair, odd } = twoAndOne(cards, attr, colorblind);
    return { attr, status: 'fail', label: `${title}: ${pair} + ${odd}`, detail: `${pair} + ${odd}`, brief: '2 + 1' };
  });

export const describeSingleCardTraits = (card: Card, attributes: readonly AttributeName[], colorblind = false): TraitCheckPill[] =>
  inReadingOrder(attributes).map(attr => {
    const val = traitWord(attr, attrValueOf(card, attr), colorblind);
    return { attr, status: 'info', label: `${ATTR_TITLE[attr]}: ${val}`, detail: val, brief: val };
  });

const thirdValue = <T extends string | number>(a: T, b: T, domain: readonly T[]): T =>
  a === b ? a : (domain.find(x => x !== a && x !== b) ?? a);

export const predictThirdCard = (
  pair: readonly Card[], attributes: readonly AttributeName[], boardCards?: readonly Card[], colorblind = false
): { pills: TraitCheckPill[]; neededSummary: string; existsOnBoard: boolean; cardId: string | null; identicalPair: boolean } | null => {
  if (pair.length !== 2) return null;
  const [a, b] = pair;
  const ordered = inReadingOrder(attributes);
  const others = (boardCards ?? []).filter(c => c.id !== a.id && c.id !== b.id);
  if (a.isWild || b.isWild) {
    const found = others.find(isSelectable) ?? others[0] ?? null;
    return {
      pills: ordered.map(attr => ({ attr, status: 'hint', label: `${ATTR_TITLE[attr]}: any (Wildcard)`, detail: 'any (Wild)', brief: 'Wild' })),
      neededSummary: 'any card (Wildcard!)', existsOnBoard: boardCards === undefined ? true : !!found, cardId: found?.id ?? null, identicalPair: false,
    };
  }
  const needed: Partial<Record<AttributeName, string | number>> = {};
  const pills: TraitCheckPill[] = [];
  const identicalPair = ordered.every(attr => attrValueOf(a, attr) === attrValueOf(b, attr));
  for (const attr of ordered) {
    const [va, vb] = [attrValueOf(a, attr), attrValueOf(b, attr)];
    const target = thirdValue(va, vb, ATTR_DOMAINS[attr]);
    needed[attr] = target;
    const how = va === vb ? 'same' : 'different';
    const shownTarget = traitWord(attr, target, colorblind);
    pills.push({ attr, status: 'hint', label: `${ATTR_TITLE[attr]}: ${how} → ${shownTarget}`, detail: `${shownTarget} (${how})`, brief: `${shownTarget}` });
  }
  const num = needed.number as CardNumber | undefined;
  const words: string[] = [];
  if (needed.shading) words.push(needed.shading as Shading);
  if (needed.color) words.push(cardColorLabel(needed.color as Color, colorblind));
  if (needed.shape) words.push(shapeWord(needed.shape as Shape, Boolean(num && num > 1)));
  else if (needed.color && a.shape === b.shape) words.push(shapeWord(a.shape, Boolean(num && num > 1)));
  const core = words.join(' ') || 'matching card';
  const neededSummary = num ? `${num} ${core}` : /^[aeiou]/i.test(core) ? `an ${core}` : `a ${core}`;
  const found = others.find(c => c.isWild || ordered.every(attr => attrValueOf(c, attr) === needed[attr]));
  return { pills, neededSummary, existsOnBoard: boardCards === undefined ? true : !!found, cardId: found?.id ?? null, identicalPair };
};

const RULE_LINE = 'Each trait: all the same or all different.';

export const describeValidSetWhy = (cards: readonly Card[], attributes: readonly AttributeName[], colorblind = false): string => {
  if (cards.length !== 3) return RULE_LINE;
  const same: string[] = [];
  const different: string[] = [];
  let counted = '';
  for (const attr of inReadingOrder(attributes)) {
    const vals = cards.map(c => attrValueOf(c, attr));
    const distinct = new Set(vals).size;
    if (distinct === 2) return RULE_LINE;
    if (distinct === 3) {
      if (attr === 'number') counted = '1-2-3';
      else different.push(attr === 'color' ? 'colors' : attr === 'shape' ? 'shapes' : attr === 'shading' ? 'shadings' : 'backgrounds');
    } else if (attr === 'shape') same.push(`all ${shapeWord(vals[0] as Shape, true)}`);
    else if (attr === 'number') same.push(`all ${vals[0]}s`);
    else if (attr === 'background') same.push('one background');
    else same.push(`all ${traitWord(attr, vals[0], colorblind)}`);
  }
  const line = [...same, ...(different.length > 0 ? [`all different ${different.join(' and ')}`] : []), ...(counted ? [counted] : [])].join(', ');
  return line ? `${line[0].toUpperCase()}${line.slice(1)}.` : RULE_LINE;
};

export const explainInvalidPick = (cards: readonly Card[], attributes: readonly AttributeName[], _fighter?: CharacterName, colorblind = false): string => {
  if (cards.length !== 3) return RULE_LINE;
  const bad = (isValidCombination([...cards], [...attributes]).invalidAttributes as AttributeName[]) ?? [];
  if (bad.length === 0) return RULE_LINE;
  if (bad.length >= 2) return `Not a match: ${inReadingOrder(bad).map(a => ATTR_TITLE[a]).join(' and ')} were 2 alike + 1 odd.`;
  const { pair, odd } = twoAndOne(cards, bad[0], colorblind);
  return `Almost! ${ATTR_TITLE[bad[0]]} was ${pair} + ${odd}.`;
};

export const MAX_LEVEL_1_4_ASSISTS = 2;

export const assistCapFor = (level: LevelDef, _consecutiveLosses = 0): number | null =>
  level.rules.sandbox
    ? 0
    : level.id === '1-4'
      ? MAX_LEVEL_1_4_ASSISTS
      : level.biome === 'meadow' && level.rules.attributes.length <= 2
        ? null
        : 0;
export const assistStepsFor = (level: LevelDef, _consecutiveLosses = 0): readonly number[] | null =>
  level.rules.sandbox
    ? null
    : level.id === MAIN_LEVELS[0].id
      ? ASSIST_RULES.firstLevel
      : level.biome === 'meadow' && level.rules.attributes.length <= 2
        ? ASSIST_RULES.twoTraits
        : [];
export const assistCardsFor = (level: LevelDef, quietMs: number, consecutiveLosses = 0): number => {
  const steps = assistStepsFor(level, consecutiveLosses);
  return steps?.length ? steps.filter(s => quietMs >= s * 1000).length : 0;
};

const helpfulSet = (run: RunState, sets: Card[][], held: readonly Card[]): Card[] | null => {
  if (sets.length === 0) return null;
  const withHeld = held.length > 0 ? sets.filter(s => held.every(h => s.some(c => c.id === h.id))) : [];
  const pool = withHeld.length > 0 ? withHeld : sets;
  const c = run.level.challenge;
  const wanted = (s: Card[]): boolean => {
    switch (c.kind) {
      case 'colorSets': return s.every(x => x.color === c.color);
      case 'shapeSets': return s.every(x => x.shape === c.shape);
      case 'sameColorSets': return s.every(x => x.color === s[0].color);
      case 'diffNumberSets': return new Set(s.map(x => x.number)).size === 3;
      case 'allDiffSets': return isAllUniqueMatch(s, run.attributes);
      case 'rainbows': return isRainbowMatch(s, run.attributes);
      case 'pinatas': return s.some(x => (x.bounty ?? 0) > 0 && !(x.cairnTier && x.cairnTier > 0));
      default: return false;
    }
  };
  return (run.challengeMet ? undefined : pool.find(wanted)) ?? pool[0];
};

const BASE_SET_DAMAGE = 6;
const RESCUE_LINES = ['Stuck? Start with this one.', 'These two go together…', 'Here is one. Tap all three!'];
export const YOUR_TURN_LINE = 'Your turn! Tap any 3 matching cards anywhere on the board!';
type SetLook = 'color' | 'shape' | 'different' | 'other';
const WALK_THROUGH: readonly SetLook[] = ['color', 'shape', 'different'];

const lookOf = (set: readonly Card[], attributes: readonly AttributeName[]): SetLook => {
  if (set.length !== 3) return 'other';
  if (countDifferentAttributes([...set], [...attributes]) === attributes.length) return 'different';
  const [oneColor, oneShape] = [set.every(c => c.color === set[0].color), set.every(c => c.shape === set[0].shape)];
  return oneColor && !oneShape ? 'color' : oneShape && !oneColor ? 'shape' : 'other';
};

const firstLevelPraise = (matches: number, look: SetLook): string =>
  matches <= 1 ? 'That is a match! Every match deals damage!'
    : matches <= 3
      ? (look === 'shape' ? 'Rainbow Match! Same shape, all different colors!' : look === 'different' ? 'All Unique Match! Different colors & shapes!' : look === 'color' ? 'Geo Match! Same color, all different shapes!' : 'Great match!')
      : matches === 4 ? 'You found one yourself!' : 'Yes!';

const shortWhy = (cards: readonly Card[], attributes: readonly AttributeName[], colorblind = false): string => {
  const look = lookOf(cards, attributes);
  if (look === 'color') return `all ${cardColorLabel(cards[0].color, colorblind)}, all different shapes`;
  if (look === 'shape') return `all ${shapeWord(cards[0].shape, true)}, all different colors`;
  if (look === 'different') return 'all different colors & shapes';
  const why = describeValidSetWhy(cards, attributes, colorblind).replace(/\.$/, '');
  return `${why[0].toLowerCase()}${why.slice(1)}`;
};

export const checksOfSet = (cards: readonly Card[] | null | undefined, attributes: readonly AttributeName[], colorblind = false): TraitCheckPill[] | undefined => {
  if (!cards || cards.length !== 3) return undefined;
  const pills = evaluateTripleTraits(cards, attributes, colorblind);
  return pills.length > 0 && pills.every(p => p.status === 'pass') ? pills : undefined;
};
export const showsTraitChecks = (level: LevelDef): boolean =>
  !level.rules.sandbox && level.biome === 'meadow' && mainIndexOf(level) >= 0 && mainIndexOf(level) <= 5;
export const traitAddedBy = (level: LevelDef): AttributeName | null => {
  const idx = MAIN_LEVELS.findIndex(l => l.id === level.id);
  return idx <= 0 ? null : (level.rules.attributes.find(a => !MAIN_LEVELS[idx - 1].rules.attributes.includes(a)) ?? null);
};
const exampleOfTrait = (sets: Card[][], trait: AttributeName, attributes: readonly AttributeName[]): Card[] => {
  const cost = (s: Card[]) => (new Set(s.map(c => attrValueOf(c, trait))).size === 3 ? 0 : 10) + countDifferentAttributes(s, [...attributes]);
  return sets.reduce((best, s) => (cost(s) < cost(best) ? s : best), sets[0]);
};
const makeHint = (
  message: string, mood: GuidedBoardHint['mood'], kind: GuidanceKind,
  extra?: { glowIds?: string[]; dimIds?: string[]; dimOpacity?: number; pills?: TraitCheckPill[] }
): GuidedBoardHint => ({
  glowIds: extra?.glowIds ?? [], dimIds: extra?.dimIds ?? [], dimOpacity: extra?.dimOpacity ?? 1,
  message, mood, kind, ...(extra?.pills ? { pills: extra.pills } : {}),
});

// ─── Swap Lens / Blueprint live guidance (World 3 Phase B tutorial) ─────────

const primarySwappedEntry = (run: RunState): AppliedWeaponSwap | null => {
  const swaps = run.weaponSwaps;
  if (!swaps || swaps.length === 0) return null;
  const heldIds = new Set(run.weapons.map(w => w.id));
  const heldSwaps = swaps.filter(s => heldIds.has(s.weaponId));
  if (heldSwaps.length === 0) return null;
  return heldSwaps.find(s => s.source === 'lens') ?? heldSwaps[0];
};

const hasSelectableMarkedCard = (run: RunState): boolean =>
  run.board.some(
    c => isSelectable(c) && !run.replacing.includes(c.id) && isCardMarked(c, run.gear.bounty)
  );

/**
 * Weapon IDs whose Swapped trigger or Swapped Evolution is currently 1 step away
 * (primed to fire on the next qualifying play — drives Beat 2 anticipation & belt badge pop).
 */
export const primedSwappedWeaponIds = (run: RunState): Set<string> => {
  const out = new Set<string>();
  if (run.status !== 'playing' || !run.weaponSwaps?.length) return out;
  const heldIds = new Set(run.weapons.map(w => w.id));
  for (const swap of run.weaponSwaps) {
    if (!heldIds.has(swap.weaponId)) continue;
    if (swap.payload.slot === 'base_trigger') {
      const trig = swap.payload.spec.trigger;
      if (trig.on === 'everyNthSet' && trig.n >= 2 && run.manualMatches % trig.n === trig.n - 1) {
        out.add(swap.weaponId);
      } else if (trig.on === 'parry' && run.parry?.phase === 'windup') {
        out.add(swap.weaponId);
      } else if (trig.on === 'markedMatched' && hasSelectableMarkedCard(run)) {
        out.add(swap.weaponId);
      }
    } else if (swap.payload.slot === 'evo_condition') {
      const tracker = run.weaponEvolutions.find(
        t => t.weaponId === swap.weaponId && t.phase === 'charging' && t.almostReady
      );
      if (tracker) out.add(swap.weaponId);
    }
  }
  return out;
};

const fitBubble = (longLine: string, shortLine: string): string =>
  longLine.length <= 64 ? longLine : shortLine;

const formatSwapOpeningLine = (swap: AppliedWeaponSwap, weaponName: string, swapName: string): string => {
  if (swap.payload.slot === 'base_trigger') {
    const spec = swap.payload.spec;
    const trig = spec.trigger;
    if (trig.on === 'everyNthSet') {
      return fitBubble(
        `${swapName} active on ${weaponName}! Make ${trig.n} matches to watch it fire!`,
        `${swapName} on ${weaponName}! ${trig.n} matches to fire!`
      );
    }
    if (trig.on === 'parry') {
      return fitBubble(
        `${swapName} active on ${weaponName}! Land a Parry to fire at 2×!`,
        `${swapName} on ${weaponName}! Parry to fire at 2×!`
      );
    }
    if (trig.on === 'markedMatched') {
      return fitBubble(
        `${swapName} active on ${weaponName}! Match a Marked card to fire!`,
        `${swapName} on ${weaponName}! Match Marked cards!`
      );
    }
    if (trig.on === 'healed') {
      return fitBubble(
        `${swapName} active on ${weaponName}! Heal a heart to fire (+50%)!`,
        `${swapName} on ${weaponName}! Healing triggers it!`
      );
    }
    if (trig.on === 'hurt') {
      return fitBubble(
        `${swapName} active on ${weaponName}! Losing a heart fires at 2×!`,
        `${swapName} on ${weaponName}! Lose 1♥ to fire 2×!`
      );
    }
    if (trig.on === 'rainbow') {
      return fitBubble(
        `${swapName} active on ${weaponName}! Make a Rainbow Match for 2×!`,
        `${swapName} on ${weaponName}! Rainbow fires 2×!`
      );
    }
    return fitBubble(
      `${swapName} active on ${weaponName}! ${spec.phrase} fire it!`,
      `${swapName} on ${weaponName}: ${spec.phrase}!`
    );
  }
  if (swap.payload.slot === 'evo_condition') {
    return fitBubble(
      `${swapName} active on ${weaponName}! Its new evolution goal is live!`,
      `${swapName} on ${weaponName}! Swapped goal live!`
    );
  }
  return fitBubble(
    `${swapName} active on ${weaponName}! Its swapped rule is live!`,
    `${swapName} active on ${weaponName}!`
  );
};

/**
 * Live 1-1-grade Swap Lens guidance (Phase B):
 *  - Beat 1 (Match 0, non-blocking `StageBubble`): dynamically names the active Lens & Weapon.
 *  - Beat 2 (1 Step Away, mood `'anticipation'`): alerts when 1 match/step away from firing.
 * Stays silent once `seenSwapFirstTrigger` is true.
 */
export const swapLiveTutorialGuidance = (
  run: RunState,
  opts: {
    seenSwapFirstTrigger?: boolean;
    seenIntro?: boolean;
    phase?: 'all' | 'opening' | 'primed';
  } = {}
): GuidedBoardHint | null => {
  if (run.status !== 'playing' || opts.seenSwapFirstTrigger) return null;
  const swap = primarySwappedEntry(run);
  if (!swap) return null;
  const phase = opts.phase ?? 'all';
  const weapon = run.weapons.find(w => w.id === swap.weaponId) ?? getArmoryWeapon(swap.weaponId);
  const weaponName = weapon?.name ?? swap.weaponId;
  const swapName = (swap.lensId ? getSwapLens(swap.lensId)?.name : undefined) ?? swap.label;

  // Beat 2: 1 step away from firing the Swapped trigger/evolution (mood: 'anticipation')
  if (phase === 'all' || phase === 'primed') {
    if (swap.payload.slot === 'base_trigger') {
      const trig = swap.payload.spec.trigger;
      if (trig.on === 'everyNthSet' && trig.n >= 2 && run.manualMatches % trig.n === trig.n - 1) {
        return {
          glowIds: [],
          dimIds: [],
          dimOpacity: 1,
          message: fitBubble(
            `1 more match — ${weaponName}’s Swap is primed!`,
            `1 more match — ${weaponName} primed!`
          ),
          mood: 'anticipation',
          kind: 'lesson',
        };
      }
      if (trig.on === 'parry' && run.parry?.phase === 'windup') {
        return {
          glowIds: [],
          dimIds: [],
          dimOpacity: 1,
          message: fitBubble(
            `Parry now — ${weaponName}’s Swap is primed (2×)!`,
            `Parry now — ${weaponName} primed!`
          ),
          mood: 'anticipation',
          kind: 'lesson',
        };
      }
      if (trig.on === 'markedMatched' && run.matches > 0 && hasSelectableMarkedCard(run)) {
        return {
          glowIds: [],
          dimIds: [],
          dimOpacity: 1,
          message: fitBubble(
            `Marked card ready — match it to fire ${weaponName}’s Swap!`,
            `Match the Marked card to fire ${weaponName}!`
          ),
          mood: 'anticipation',
          kind: 'lesson',
        };
      }
    } else if (swap.payload.slot === 'evo_condition') {
      const tracker = run.weaponEvolutions.find(
        t => t.weaponId === swap.weaponId && t.phase === 'charging' && t.almostReady
      );
      if (tracker) {
        return {
          glowIds: [],
          dimIds: [],
          dimOpacity: 1,
          message: fitBubble(
            `1 more step — ${weaponName}’s Swapped Evolution is primed!`,
            `1 more step — ${weaponName} evolves!`
          ),
          mood: 'anticipation',
          kind: 'lesson',
        };
      }
    }
  }

  // Beat 1: Match 0 opening line dynamically naming the active Lens & Weapon
  if ((phase === 'all' || phase === 'opening') && run.matches === 0 && !opts.seenIntro) {
    return {
      glowIds: [],
      dimIds: [],
      dimOpacity: 1,
      message: formatSwapOpeningLine(swap, weaponName, swapName),
      mood: 'curious',
      kind: 'opening',
    };
  }

  return null;
};

export const computeLiveGuidance = (
  run: RunState,
  opts: {
    selectedCount?: number; selectedCards?: readonly Card[]; mistakeNote?: string | null; mistakeCards?: readonly Card[] | null;
    seenIntro?: boolean; noAssist?: boolean; colorblind?: boolean; consecutiveLosses?: number; surgeGuidedCount?: number; assistsUsed?: number;
    seenSwapFirstTrigger?: boolean;
  } = {}
): GuidedBoardHint | null => {
  if (run.status !== 'playing') return null;
  if (run.level.rules.sandbox) {
    return swapLiveTutorialGuidance(run, {
      seenSwapFirstTrigger: opts.seenSwapFirstTrigger,
      seenIntro: opts.seenIntro,
    });
  }
  const {
    selectedCount = 0, selectedCards = [], mistakeNote = null, mistakeCards = null,
    seenIntro = false, noAssist = false, colorblind = false, consecutiveLosses = 0, surgeGuidedCount = 2, assistsUsed = 0,
    seenSwapFirstTrigger = false,
  } = opts;
  const first = run.level.id === MAIN_LEVELS[0].id;
  const idx = mainIndexOf(run.level);
  const quietMs = run.elapsedMs - run.lastMatchAtMs;
  const cap = assistCapFor(run.level, consecutiveLosses);
  const assistCapped = cap !== null && assistsUsed >= cap;
  const assist = noAssist || assistCapped ? 0 : assistCardsFor(run.level, quietMs, consecutiveLosses);
  const surgeNudgeDue = Boolean(run.surge?.active) && !noAssist && surgeGuidedCount < 2 && SURGE_RULES.surgeMs - run.surge!.msLeft >= 5000 && quietMs >= 5000;
  const world1MistakeDue = Boolean(mistakeNote) && selectedCount === 0 && idx > 0 && idx <= 9;
  const pairHelpDue = selectedCards.length === 2 && (showsTraitChecks(run.level) || assist > 0);
  const meadowEndgameDue = run.level.biome === 'meadow' && run.foeHp > 0 && run.matches > 0 && selectedCount === 0 && (run.foeHp <= BASE_SET_DAMAGE || run.movesLeft === 1);
  const openingDue = run.matches === 0 && Boolean(MECHANICS[run.level.introduces]);
  const swapGuidanceDue = !seenSwapFirstTrigger && Boolean(primarySwappedEntry(run));
  if (!first && !world1MistakeDue && !pairHelpDue && !surgeNudgeDue && assist === 0 && !meadowEndgameDue && !openingDue && !swapGuidanceDue) return null;

  const voice = companionVoice(run.fighter);
  let cachedAvailable: Card[] | null = null;
  const getAvailable = () => (cachedAvailable ??= run.board.filter(c => isSelectable(c) && !run.replacing.includes(c.id)));
  let cachedSets: Card[][] | null = null;
  const getSets = () => (cachedSets ??= allSets(getAvailable(), run.attributes));
  const mistakePills = mistakeCards?.length === 3 ? evaluateTripleTraits(mistakeCards, run.attributes, colorblind) : undefined;
  const others = (glow: string[]) => run.board.filter(c => !glow.includes(c.id)).map(c => c.id);

  const rescue = (n: number): GuidedBoardHint | null => {
    const sets = getSets();
    const target = helpfulSet(run, sets, selectedCards);
    if (!target) return null;
    if (selectedCards.length > 0 && !sets.some(s => selectedCards.every(h => s.some(c => c.id === h.id)))) {
      return makeHint('No match with that card. Swap to this!', 'curious', 'rescue', { glowIds: [target[0].id] });
    }
    const held = new Set(selectedCards.map(c => c.id));
    const lit = [...target.filter(c => held.has(c.id)), ...target.filter(c => !held.has(c.id))].slice(0, Math.max(n, Math.min(3, held.size + 1)));
    return makeHint(RESCUE_LINES[Math.min(RESCUE_LINES.length, lit.length) - 1], 'curious', 'rescue', {
      glowIds: lit.map(c => c.id), pills: lit.length >= 3 ? evaluateTripleTraits(target, run.attributes, colorblind) : undefined,
    });
  };

  const pairHelp = (lightAfterAWhile: boolean): GuidedBoardHint | null => {
    const pred = selectedCards.length === 2 ? predictThirdCard(selectedCards, run.attributes, getAvailable(), colorblind) : null;
    if (!pred) return null;
    const missing = !pred.existsOnBoard;
    const message = missing
      ? (pred.identicalPair && run.attributes.length > 1 ? 'Identical pair! Swap one card.' : `No ${pred.neededSummary.replace(/^an? /, '')} out there. Swap one!`)
      : run.level.introduces === 'rainbow' && pred.pills.some(p => p.attr === 'color' && p.label.includes('different')) && `Rainbow Match! Find ${pred.neededSummary}!`.length <= 60
        ? `Rainbow Match! Find ${pred.neededSummary}!`
        : `Find ${pred.neededSummary}!`;
    return makeHint(message, 'curious', 'pair', { glowIds: !missing && lightAfterAWhile && assist > 0 && pred.cardId ? [pred.cardId] : [], pills: pred.pills });
  };

  if (first && run.openingTutorial) {
    const t = run.openingTutorial;
    const findPatternSet = (p: TutorialPattern | null) => (p ? (getSets().find(s => matchesTutorialPattern(s, run.attributes, p)) ?? null) : null);
    if (run.replacing.length > 0 && run.matches > 0) {
      const leaving = run.board.filter(c => run.replacing.includes(c.id));
      let cheerMsg = voice.cheer;
      if (t.pendingPhase === 'shape') cheerMsg = 'Color mastered! Now off to Shapes!';
      else if (t.pendingPhase === 'combine') cheerMsg = 'Shapes mastered! Now combine Color + Shape!';
      else if (t.pendingPhase === 'weapon') cheerMsg = 'You’ve got it! Blast Powder is on your belt forever!';
      else if (t.phase === 'color') cheerMsg = leaving.length === 3 && new Set(leaving.map(c => c.color)).size === 1 ? 'Nice! All the same color!' : 'Nice! All different colors!';
      else if (t.phase === 'shape') cheerMsg = leaving.length === 3 && new Set(leaving.map(c => c.shape)).size === 1 ? 'Nice! All the same shape!' : 'Nice! All different shapes!';
      else if (t.phase === 'combine') {
        const look = lookOf(leaving, run.attributes);
        cheerMsg = look === 'different' ? 'All different colors & shapes — both pass!' : look === 'shape' ? 'Same shape, all different colors — both pass!' : look === 'color' ? 'Same color, all different shapes — both pass!' : 'Great match!';
      } else if (t.phase === 'weapon' && t.firstBlastLanded && run.lastSetIgnition) cheerMsg = `BOOM! Your Bomb dealt ${run.lastSetIgnition.turnDamage} damage — kept forever!`;
      return makeHint(cheerMsg, 'victory', 'cheer', { pills: checksOfSet(leaving, run.attributes, colorblind) });
    }
    const sets = getSets();
    if (sets.length === 0) return null;
    const missing = tutorialMissingPattern(t);
    if (mistakeNote && selectedCount === 0) {
      const target = findPatternSet(missing) ?? helpfulSet(run, sets, []) ?? sets[0];
      return makeHint(`${mistakeNote} Try these!`, 'anticipation', 'mistake', { glowIds: target.map(c => c.id), pills: mistakePills });
    }
    const pair = pairHelp(true);
    if (pair) return pair;
    if (assist > 0) {
      const target = findPatternSet(missing) ?? helpfulSet(run, sets, selectedCards) ?? sets[0];
      return target ? makeHint(RESCUE_LINES[2], 'curious', 'rescue', { glowIds: target.map(c => c.id), pills: evaluateTripleTraits(target, run.attributes, colorblind) }) : rescue(3);
    }
    if (t.phase === 'color' || t.phase === 'shape') {
      const isColor = t.phase === 'color';
      if (t.phaseMatches === 0) return makeHint(isColor ? 'Pick 3 circles anywhere: all the same color, or all different!' : 'New trait (Shape): all the same shape, or all different!', 'curious', 'lesson');
      const { done = 0, total = 4 } = tutorialPhaseChecklistProgress(t) ?? {};
      if (missing) {
        const target = t.phaseMatches > done ? findPatternSet(missing) : null;
        let prompt = `Now try 3 all different ${isColor ? 'colors' : 'shapes'}!`;
        if (isColor && missing.startsWith('same_color:')) prompt = `Now try 3 all ${cardColorLabel(missing.slice(11) as Color, colorblind)}!`;
        else if (!isColor && missing.startsWith('same_shape:')) prompt = `Now try 3 all ${shapeWord(missing.slice(11) as Shape, true)}!`;
        else if (missing === 'same') prompt = `Now try 3 all the same ${isColor ? 'color' : 'shape'}!`;
        return makeHint(`${done}/${total} — ${prompt}`, 'curious', 'lesson', { glowIds: target ? target.map(c => c.id) : [], pills: target ? evaluateTripleTraits(target, run.attributes, colorblind) : undefined });
      }
      return makeHint(`Awesome! All ${isColor ? 'color' : 'shape'} patterns done!`, 'victory', 'lesson');
    }
    if (t.phase === 'combine') {
      if (t.phaseMatches === 0) return makeHint('Combine both! Color AND Shape: all same or all different.', 'curious', 'lesson');
      if (t.phaseMatches >= 3 && missing) {
        const target = t.phaseMatches >= OPENING_TUTORIAL_TARGETS.combineMinMatches - 1 ? findPatternSet(missing) : null;
        const nudge = missing === 'all_diff' ? 'Don’t forget: all different colors AND shapes works too!'
          : missing === 'same_shape' ? 'Try all the same shape with all different colors!' : 'Try all the same color with all different shapes!';
        return makeHint(nudge, 'curious', 'lesson', { glowIds: target ? target.map(c => c.id) : [], pills: target ? evaluateTripleTraits(target, run.attributes, colorblind) : undefined });
      }
      const left = Math.max(1, OPENING_TUTORIAL_TARGETS.combineMinMatches - t.phaseMatches);
      return makeHint(
        !missing ? (left === 1 ? 'You tried all 3 combos! 1 more match!' : `You tried all 3 combos! ${left} more to go!`)
          : `Nice! Keep finding Color + Shape matches! (${t.phaseMatches}/${OPENING_TUTORIAL_TARGETS.combineMinMatches})`,
        'victory', 'lesson'
      );
    }
    if (t.forceNextBlast) {
      const target = t.phaseMatches >= 1 ? findPatternSet('same_shape:oval') : null;
      return makeHint('New Bomb weapon on your belt forever — match 3 Circles to blast every touching card!', 'victory', 'lesson', {
        glowIds: target ? target.map(c => c.id) : [],
        pills: target ? evaluateTripleTraits(target, run.attributes, colorblind) : undefined,
      });
    }
    return makeHint(run.foeHp <= BASE_SET_DAMAGE ? `${voice.cheer} One more match knocks out ${run.foeName}!` : `${voice.cheer} Keep matching to knock out ${run.foeName}!`, 'victory', 'cheer');
  }

  if (first) {
    if (run.replacing.length > 0 && run.matches > 0) {
      const leaving = run.board.filter(c => run.replacing.includes(c.id));
      return makeHint(firstLevelPraise(run.matches, lookOf(leaving, run.attributes)), 'victory', 'cheer', { pills: checksOfSet(leaving, run.attributes, colorblind) });
    }
    const sets = getSets();
    if (sets.length === 0) return null;
    if (mistakeNote && selectedCount === 0) {
      const target = helpfulSet(run, sets, []) ?? sets[0];
      return makeHint(`${mistakeNote} Try these!`, 'anticipation', 'mistake', { glowIds: target.map(c => c.id), pills: mistakePills });
    }
    if (run.matches === 0) {
      const wanted = WALK_THROUGH.find(look => sets.some(s => lookOf(s, run.attributes) === look));
      const target = sets.find(s => lookOf(s, run.attributes) === wanted) ?? sets[0];
      const glowIds = target.map(c => c.id);
      const ask = `${voice.hello} Tap these 3: ${shortWhy(target, run.attributes, colorblind)}!`;
      return makeHint(selectedCount === 0 ? ask : selectedCount === 1 ? 'Two more!' : 'One more!', 'victory', 'lesson', {
        glowIds, dimIds: others(glowIds), dimOpacity: 0.38, pills: evaluateTripleTraits(target, run.attributes, colorblind),
      });
    }
    const pair = pairHelp(true);
    if (pair) return pair;
    if (assist > 0) return rescue(run.matches <= 2 ? 3 : assist);
    const left = Math.max(1, Math.ceil(run.foeHp / BASE_SET_DAMAGE));
    if (run.matches === 1) return makeHint(YOUR_TURN_LINE, 'curious', 'lesson');
    if (run.matches === 2) return makeHint('All Unique Match (all different) works too — find another!', 'curious', 'lesson');
    return makeHint(left === 1 ? `${voice.cheer} One more match wins it!` : `${voice.cheer} ${left} more to go!`, 'victory', 'cheer');
  }

  if (world1MistakeDue && mistakeNote) return makeHint(mistakeNote, 'anticipation', 'mistake', { pills: mistakePills });
  if (pairHelpDue) { const pair = pairHelp(assist > 0); if (pair) return pair; }
  if (surgeNudgeDue) {
    const sets = getSets();
    if (sets.length > 0) {
      const target = helpfulSet(run, sets, selectedCards) ?? sets[0];
      const held = new Set(selectedCards.map(c => c.id));
      const effDim = effectiveDimensions(run);
      const surgeMult = dimensionStepMultiplier(Math.max(1, effDim - 1), effDim);
      return makeHint(`Trait Surge ×${surgeMult}! Start with this card!`, 'curious', 'rescue', { glowIds: [(target.find(c => !held.has(c.id)) ?? target[0]).id] });
    }
  }
  if (assist > 0) { const help = rescue(assist); if (help) return help; }
  if (meadowEndgameDue) {
    if (run.foeHp <= BASE_SET_DAMAGE) return makeHint(`${voice.cheer} One more match does it!`, 'victory', 'cheer');
    if (run.movesLeft === 1) return makeHint('Last move. Make it count!', 'anticipation', 'cheer');
  }
  // ── World 3 Swap tutorial Beat 2: 1 step away from firing a Swapped trigger ──
  const swapPrimed = swapLiveTutorialGuidance(run, {
    seenSwapFirstTrigger,
    seenIntro,
    phase: 'primed',
  });
  if (swapPrimed) return swapPrimed;

  if (run.matches === 0) {
    // World 3 Swap tutorial Beat 1: celebrate the active Swap Lens & Weapon right at Match 0
    const swapOpening = swapLiveTutorialGuidance(run, {
      seenSwapFirstTrigger,
      seenIntro,
      phase: 'opening',
    });
    if (swapOpening) return swapOpening;
  }
  if (openingDue) {
    const mech = MECHANICS[run.level.introduces];
    const line = mech ? mech.coach ?? `${mech.title}: ${mech.tagline}` : null;
    const added = traitAddedBy(run.level);
    if (line && added && !noAssist && getSets().length > 0) {
      const target = exampleOfTrait(getSets(), added, run.attributes);
      return makeHint(line, 'curious', 'lesson', { glowIds: target.map(c => c.id), pills: evaluateTripleTraits(target, run.attributes, colorblind) });
    }
    if (line && !seenIntro) {
      const wantsKind = ['colorSets', 'shapeSets', 'sameColorSets', 'diffNumberSets', 'allDiffSets', 'rainbows', 'pinatas'].includes(run.level.challenge.kind);
      const target = wantsKind && !assistCapped && run.level.biome === 'meadow' && run.level.rules.attributes.length <= 2 ? helpfulSet(run, getSets(), []) : null;
      return makeHint(line, 'curious', 'opening', { glowIds: target ? [target[0].id] : [] });
    }
  }
  return null;
};

export const fightRemarks = (run: RunState, challengeMet: boolean): { key: string; text: string }[] => {
  if (run.status !== 'playing' || run.level.rules.sandbox || run.level.id === MAIN_LEVELS[0].id) return [];
  const voice = companionVoice(run.fighter);
  const out: { key: string; text: string }[] = [];
  if (run.hearts === 1 && (run.maxHearts ?? 0) > 1) out.push({ key: 'last-heart', text: voice.lowHeart });
  if (run.level.id === '1-2' && run.gear.snowball >= 4) out.push({ key: 'snowball-streak-1-2', text: `${voice.cheer} Snowball is rolling! Keep that clean streak alive!` });
  if (challengeMet && run.level.challenge.kind !== 'enemy') out.push({ key: 'goal', text: `${voice.cheer} Bonus challenge: done!` });
  const share = run.foeMaxHp > 0 ? run.foeHp / run.foeMaxHp : 1;
  if (run.foeHp > BASE_SET_DAMAGE && share <= 0.25) {
    const wobble = voice.wobble.replace('{foe}', run.foeName);
    out.push({ key: `wobble-${run.wave}`, text: wobble.length <= 64 ? wobble : `${run.foeName} is wobbling!` });
  } else if (run.foeHp > 0 && share <= 0.5) out.push({ key: `half-${run.wave}`, text: voice.halfway });
  if (run.combo >= 3) out.push({ key: 'roll', text: voice.streak });
  return out;
};

export const foeMidFightBark = (run: RunState): { key: string; text: string } | null => {
  if (run.status !== 'playing' || run.level.rules.sandbox || (!run.level.isBoss && run.foe.tier < 3)) return null;
  const share = run.foeMaxHp > 0 ? run.foeHp / run.foeMaxHp : 1;
  return run.foeHp > 0 && share <= 0.5
    ? { key: `foe-half-${run.wave}`, text: run.level.isBoss ? 'Not bad… now feel my full power!' : 'Hold still, pesky Earthling!' }
    : null;
};

export const parryOnboardingCallout = (
  parry: ParryState | null, opts: { colorblind?: boolean; seenWindup: boolean; seenPerfect: boolean; seenCounter: boolean }
): { key: string; text: string } | null => {
  if (!parry || parry.phase !== 'windup') return null;
  if (parry.spec.counter.kind !== 'any') {
    if (opts.seenCounter) return null;
    const { shortLabel } = formatParryCounterMeta(parry.spec.counter, opts.colorblind);
    const full = `${parry.spec.attackName}! Match ${shortLabel} to Counter!`;
    return { key: COACH_KEYS.counterParryFirst, text: full.length <= 64 ? full : `Match ${shortLabel} to Counter!` };
  }
  if (isInPerfectWindow(parry) && !opts.seenPerfect) return { key: COACH_KEYS.parryFirstPerfect, text: `Gold glow! Match now for PERFECT COUNTER (+${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult})!` };
  return !opts.seenWindup ? { key: COACH_KEYS.parryFirstWindup, text: `${parry.spec.attackName} coming! Make ANY match to Counter!` } : null;
};

export const EVO_ALMOST_COACH_KEY = 'evo_almost_first';
export const WEAPON_SLOT_UNLOCK_COACH_KEY = 'weapon_slot_unlock_first';

export const evoAlmostOnboardingCallout = (run: RunState, opts: { seenEvoAlmost: boolean; colorblind?: boolean }): { key: string; text: string } | null => {
  if (opts.seenEvoAlmost || run.status !== 'playing' || run.level.rules.sandbox) return null;
  const ready = run.weaponEvolutions.find(t => t.phase === 'charging' && t.almostReady);
  if (!ready) return null;
  const weaponName = (run.weapons.find(w => w.id === ready.weaponId) ?? getArmoryWeapon(ready.weaponId))?.name ?? ready.weaponId;
  const evoDef = getWeaponEvolution(ready.evoId);
  const condShort = evoDef ? evolutionConditionShort(evoDef, opts.colorblind) : '';
  const withCond = condShort ? `1 step to evolve ${weaponName}! (${condShort})` : '';
  return { key: EVO_ALMOST_COACH_KEY, text: withCond && withCond.length <= 64 ? withCond : `1 more step to evolve ${weaponName}!` };
};

export const weaponSlotUnlockCoachLine = (slotNumber: 4 | 5, fighter?: CharacterName): { key: string; text: string } => {
  const voice = companionVoice(fighter);
  return {
    key: `${WEAPON_SLOT_UNLOCK_COACH_KEY}_${slotNumber}`,
    text: slotNumber === 4
      ? `${voice.cheer} 4th weapon slot unlocked — add a new Synergy partner!`
      : `${voice.cheer} 5th weapon slot unlocked — unleash a full-belt engine!`,
  };
};

export type HeartLossSourceKey = HeartLossSource;

export interface HeartLossEntry {
  source: HeartLossSourceKey;
  count: number;
  icon: IconName;
  label: string;
  tip: string;
}

const HEART_LOSS_META: Record<HeartLossSourceKey, { icon: IconName; label: string; tip: string }> = {
  time_bomb: {
    icon: 'lorc/time-bomb',
    label: 'Bombs',
    tip: 'Match ticking Bomb cards before 0s — defusing a Bomb or Snare triggers a 3×3 Uno-Reverse blast!',
  },
  countdown: {
    icon: 'lorc/time-bomb',
    label: 'Bombs',
    tip: 'Match ticking Bomb cards before 0s — defusing a Bomb or Snare triggers a 3×3 Uno-Reverse blast!',
  },
  snare: {
    icon: 'lorc/wolf-trap',
    label: 'Snares',
    tip: 'Don’t tap the webbed card — match the green card it points to! Defusing a Bomb or Snare triggers a 3×3 Uno-Reverse blast!',
  },
  mistake: {
    icon: 'lorc/cross-mark',
    label: 'Wrong Match',
    tip: 'Pause and check one trait at a time — all the same or all different!',
  },
  parry: {
    icon: 'lorc/sword-clash',
    label: 'Enemy Attack',
    tip: 'Make the requested Counter match before the attack bar fills up!',
  },
  foe: {
    icon: 'lorc/crossed-swords',
    label: 'Enemy Strike',
    tip: 'Keep landing steady matches to stay ahead of the foe’s strikes!',
  },
  thorn: {
    icon: 'lorc/thorny-vine',
    label: 'Thorns',
    tip: 'Clear Thorn cards early in a match before their timer runs out!',
  },
  potato: {
    icon: 'delapouite/potato',
    label: 'Hot Potato',
    tip: 'Avoid wrong picks while Hot Potato is sizzling on the board!',
  },
  passive: {
    icon: 'lorc/broken-heart',
    label: 'Fighter Risk',
    tip: 'Watch your fighter’s built-in risk rule before committing a match!',
  },
};

const HEART_LOSS_ORDER: readonly HeartLossSourceKey[] = [
  'time_bomb', 'countdown', 'snare', 'mistake', 'parry', 'foe', 'thorn', 'potato', 'passive',
];

export const readHeartLossesBySource = (run: RunState): Partial<Record<HeartLossSource, number>> => {
  const tracked = run.fightMetrics?.heartLossesBySource;
  if (tracked && Object.values(tracked).some(v => typeof v === 'number' && v > 0)) {
    const clean: Partial<Record<HeartLossSource, number>> = {};
    for (const key of HEART_LOSS_ORDER) {
      const n = tracked[key];
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) clean[key] = Math.round(n);
    }
    return clean;
  }
  // Fallback derivation for synthetic / legacy runs without `heartLossesBySource`
  const fallback: Partial<Record<HeartLossSource, number>> = {};
  if (run.mistakes > 0) fallback.mistake = run.mistakes;
  for (const entry of run.log) {
    for (const line of entry.lines) {
      if (line.type === 'trap_sprung') {
        const src: HeartLossSource = line.source === 'snare' ? 'snare' : 'time_bomb';
        fallback[src] = (fallback[src] ?? 0) + 1;
      } else if (line.type === 'foe_strike') {
        fallback.parry = (fallback.parry ?? 0) + 1;
      }
    }
  }
  return fallback;
};

export const getHeartLossBreakdown = (run: RunState): { entries: HeartLossEntry[]; topKiller: HeartLossEntry | null } => {
  const raw = readHeartLossesBySource(run);
  // Combine `time_bomb` and `countdown` into one crisp Bombs chip when both occur
  const combinedBombs = (raw.time_bomb ?? 0) + (raw.countdown ?? 0);
  const entries: HeartLossEntry[] = [];
  if (combinedBombs > 0) {
    entries.push({ source: 'time_bomb', count: combinedBombs, ...HEART_LOSS_META.time_bomb });
  }
  for (const source of HEART_LOSS_ORDER) {
    if (source === 'time_bomb' || source === 'countdown') continue;
    const count = raw[source] ?? 0;
    if (count > 0) entries.push({ source, count, ...HEART_LOSS_META[source] });
  }
  entries.sort((a, b) => b.count - a.count);
  return { entries, topKiller: entries[0] ?? null };
};

export const maxDroughtMsOf = (run: RunState): number => {
  let maxGap = Math.max(0, run.elapsedMs - run.lastMatchAtMs);
  for (const entry of run.log) {
    if (entry.kind === 'set' && entry.set && Number.isFinite(entry.set.sinceLastMs)) {
      if (entry.set.sinceLastMs > maxGap) maxGap = entry.set.sinceLastMs;
    }
  }
  return maxGap;
};

export const diedWithUnusedHints = (run: RunState): boolean =>
  run.features.has('hints') && run.stats.hints > 0 && maxDroughtMsOf(run) >= 15_000;

export const isOutOfTimeWithHeartsLeft = (run: RunState): boolean =>
  Boolean(run.level.rules.timer) &&
  (run.endReason === 'survived' || (run.timeLeft !== null && run.timeLeft <= 0)) &&
  (run.hearts === null || run.hearts > 0);

export const isOutOfMatchesWithHeartsLeft = (run: RunState): boolean =>
  !run.level.rules.timer &&
  run.movesLeft !== null &&
  run.movesLeft <= 0 &&
  (run.hearts === null || run.hearts > 0);

export const shouldSuggestWorkshopRespec = (run: RunState, save: AdventureSave): boolean => {
  if (!save.workshopUnlocked || (save.upgrades?.tough_hide ?? 0) < 2) return false;
  if (isOutOfTimeWithHeartsLeft(run)) {
    return (save.upgrades?.heavy_hitter ?? 0) === 0 || (save.upgrades?.hourglass ?? 0) === 0;
  }
  if (isOutOfMatchesWithHeartsLeft(run)) {
    return (save.upgrades?.heavy_hitter ?? 0) === 0;
  }
  return false;
};

/**
 * True when Workshop is unlocked and the player can currently afford at least one
 * unlocked Workshop upgrade OR at least one tuning point on a weapon they own.
 */
export const canAffordAnyWorkshopPurchase = (save: AdventureSave): boolean => {
  if (!save.workshopUnlocked || !Number.isFinite(save.coins) || save.coins <= 0) return false;
  if (getUnlockedUpgrades(save).some(u => canBuyUpgrade(save, u.id))) return true;
  for (const weaponId of save.armory ?? []) {
    const weapon = getArmoryWeapon(weaponId);
    if (!weapon) continue;
    const lines = weaponStatLines(weapon, weaponBuild(save, weaponId));
    if (lines.some(line => line.tunable && canTune(save, weaponId, line.key))) return true;
  }
  return false;
};

const TIME_THEMED_WEAPON_IDS = new Set(['chrono-shard', 'time-drop', 'temporal-rift', 'echo-chamber']);

const primaryEquippedOwnedWeaponName = (
  run: RunState,
  save: AdventureSave,
  hasTimer: boolean,
): string | null => {
  const ownedSet = new Set(save.armory ?? []);
  if (ownedSet.size === 0) return null;
  const eligible = (id: string) => ownedSet.has(id) && (hasTimer || !TIME_THEMED_WEAPON_IDS.has(id));
  const held = run.weapons.find(w => eligible(w.id));
  if (held) return held.name;
  const equippedId = (save.charms ?? []).find(eligible);
  if (equippedId) return getArmoryWeapon(equippedId)?.name ?? null;
  const firstOwned = (save.armory ?? []).find(eligible);
  return firstOwned ? (getArmoryWeapon(firstOwned)?.name ?? null) : null;
};

// ─── Forced Camp → Workshop Spotlight Tour + 3-Level Re-Force ───────────────

export const CAMP_TOUR_COACH_PREFIX = 'camp_tour_forced_at:';
export const CAMP_TOUR_REFORCE_LEVEL_DELTA = 3;
export const CAMP_TOUR_MIN_COINS = 200;

export const totalWorkshopSpend = (save: AdventureSave): number => refundableCoins(save);

const campaignProgressCounters = (save: AdventureSave): { cleared: number; plays: number } => {
  const clearedSet = new Set<string>(save.clearedLevels ?? []);
  for (const [id, st] of Object.entries(save.stars ?? {})) {
    if (st > 0) clearedSet.add(id);
  }
  const plays = Object.values(save.plays ?? {}).reduce((acc, n) => acc + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0), 0);
  return { cleared: clearedSet.size, plays };
};

export const campTourCoachKeyFor = (save: AdventureSave): string => {
  const { cleared, plays } = campaignProgressCounters(save);
  return `${CAMP_TOUR_COACH_PREFIX}${cleared}:${plays}`;
};

export interface ForcedCampTourStatus {
  shouldForce: boolean;
  reason: 'initial' | 'reforce' | null;
  coins: number;
}

export const getForcedCampTourStatus = (save: AdventureSave): ForcedCampTourStatus => {
  if (!save.workshopUnlocked || totalWorkshopSpend(save) > 0 || save.coins < CAMP_TOUR_MIN_COINS) {
    return { shouldForce: false, reason: null, coins: save.coins };
  }
  let lastCleared = -1;
  let lastPlays = -1;
  for (const key of save.seenCoachMarks ?? []) {
    if (!key.startsWith(CAMP_TOUR_COACH_PREFIX)) continue;
    const raw = key.slice(CAMP_TOUR_COACH_PREFIX.length);
    const [cStr, pStr] = raw.split(':');
    const c = Number(cStr);
    const p = Number(pStr ?? cStr);
    if (Number.isFinite(c) && c > lastCleared) lastCleared = c;
    if (Number.isFinite(p) && p > lastPlays) lastPlays = p;
  }
  if (lastCleared < 0 && lastPlays < 0) {
    return { shouldForce: true, reason: 'initial', coins: save.coins };
  }
  const cur = campaignProgressCounters(save);
  const deltaCleared = cur.cleared - Math.max(0, lastCleared);
  const deltaPlays = cur.plays - Math.max(0, lastPlays);
  if (deltaCleared >= CAMP_TOUR_REFORCE_LEVEL_DELTA || deltaPlays >= CAMP_TOUR_REFORCE_LEVEL_DELTA) {
    return { shouldForce: true, reason: 'reforce', coins: save.coins };
  }
  return { shouldForce: false, reason: null, coins: save.coins };
};

export interface ResultTipAction { label: string; kind: 'open_armory' | 'open_workshop'; payload?: string; }
export interface ResultDiagnostic { text: string; quickAction?: ResultTipAction; }

export const diagnoseResultTip = (level: LevelDef, run: RunState, stars: number, save: AdventureSave, colorblind = false): ResultDiagnostic | null => {
  if (level.rules.sandbox) return null;
  if (!(run.status === 'won' || stars > 0)) {
    const hasTimer = Boolean(level.rules.timer);
    const canAffordWorkshop = canAffordAnyWorkshopPurchase(save);
    const ownedWeaponName = primaryEquippedOwnedWeaponName(run, save, hasTimer);
    const breakdown = run.endReason === 'hearts' ? getHeartLossBreakdown(run) : { entries: [], topKiller: null };
    const topTrap = breakdown.topKiller && (breakdown.topKiller.source === 'time_bomb' || breakdown.topKiller.source === 'snare')
      ? breakdown.topKiller
      : null;

    if (topTrap) {
      return { text: topTrap.tip };
    }
    if (shouldSuggestWorkshopRespec(run, save)) {
      const heartsTxt = run.hearts !== null ? `${run.hearts} ♥` : 'unused Hearts';
      if (hasTimer) {
        return {
          text: `Time ran out with ${heartsTxt} left! Swap Tough Hide → Heavy Hitter or Hourglass in Workshop (100% free refund!).`,
          quickAction: { label: 'Swap in Workshop', kind: 'open_workshop' },
        };
      }
      return {
        text: `Out of matches with ${heartsTxt} left! Swap Tough Hide for Heavy Hitter (+2 damage per match) in Workshop (100% free refund!).`,
        quickAction: { label: 'Swap in Workshop', kind: 'open_workshop' },
      };
    }
    if (diedWithUnusedHints(run)) {
      const h = run.stats.hints;
      return { text: `You had ${h} free ${h === 1 ? 'Hint' : 'Hints'} in the top right — tap 💡 when stuck!` };
    }
    if (run.mistakes > 3) {
      const names = inReadingOrder(level.rules.attributes).map(a => ATTR_TITLE[a]);
      const joined = names.length <= 1 ? (names[0] ?? 'Shape') : `${names.slice(0, -1).join(', ')}, then ${names[names.length - 1]}`;
      return { text: `Check one trait at a time: ${joined}${level.rules.shadingSurge ? ' (plus the Surge trait)' : ''} — all the same or all different!` };
    }
    if (save.workshopUnlocked && totalWorkshopSpend(save) === 0 && canAffordWorkshop) {
      if (hasTimer) {
        return {
          text: `You have ${formatCoins(save.coins)} unspent coins! Visit Camp Workshop to boost your damage & timer (100% free refund anytime).`,
          quickAction: { label: 'Open Workshop', kind: 'open_workshop' },
        };
      }
      return {
        text: ownedWeaponName
          ? `You have ${formatCoins(save.coins)} unspent coins! Boost ${ownedWeaponName} or buy Heavy Hitter (+2 damage per match) in Workshop!`
          : `You have ${formatCoins(save.coins)} unspent coins! Buy Heavy Hitter (+2 damage per match) in Workshop (100% free refund anytime).`,
        quickAction: { label: 'Open Workshop', kind: 'open_workshop' },
      };
    }
    if (hasTimer && isOutOfTimeWithHeartsLeft(run) && run.hearts !== null && run.hearts > 0 && save.workshopUnlocked && canAffordWorkshop) {
      return {
        text: `Time ran out with ${run.hearts} ♥ left! Spend ${formatCoins(save.coins)} coins on Heavy Hitter or Hourglass in the Workshop.`,
        quickAction: { label: 'Open Workshop', kind: 'open_workshop' },
      };
    }
    if (!hasTimer && isOutOfMatchesWithHeartsLeft(run)) {
      const heartsPrefix = run.hearts !== null && run.hearts > 0 ? `Out of matches with ${run.hearts} ♥ left! ` : 'Out of matches! ';
      if (save.workshopUnlocked && canAffordWorkshop) {
        return {
          text: ownedWeaponName
            ? `${heartsPrefix}Boost ${ownedWeaponName} or buy Heavy Hitter (+2 damage per match) in Workshop!`
            : `${heartsPrefix}Buy Heavy Hitter (+2 damage per match) in Workshop so every match hits harder!`,
          quickAction: { label: 'Open Workshop', kind: 'open_workshop' },
        };
      }
      return {
        text: ownedWeaponName
          ? `${heartsPrefix}Aim to trigger ${ownedWeaponName} on every match so each move deals bigger damage!`
          : `${heartsPrefix}Focus on clean combo matches so every move deals bigger damage!`,
      };
    }
    const unlockedEvos = save.unlockedWeaponEvolutions ?? [];
    const evoTaughtStage = worldNumber(level.biome) >= 2 && level.id !== '2-1';
    if (evoTaughtStage && unlockedEvos.length > 0) {
      if (run.weaponEvolutions.length === 0) {
        const evoDef = unlockedEvos
          .map(getWeaponEvolution)
          .find(def => Boolean(def && save.armory.includes(def.weaponId) && (hasTimer || !TIME_THEMED_WEAPON_IDS.has(def.weaponId))));
        if (evoDef) {
          return {
            text: `No Evolution equipped on your belt! Slot ${getArmoryWeapon(evoDef.weaponId)?.name ?? evoDef.weaponId} in Camp to chase its Evolution.`,
            quickAction: { label: 'Tune Evolutions', kind: 'open_armory', payload: evoDef.weaponId },
          };
        }
      }
      if (run.evolutionsTriggered === 0) {
        const t = run.weaponEvolutions.find(
          tr => save.armory.includes(tr.weaponId) && (hasTimer || !TIME_THEMED_WEAPON_IDS.has(tr.weaponId)),
        );
        const evoDef = t ? getWeaponEvolution(t.evoId) : undefined;
        if (t && evoDef) {
          return {
            text: `Chase ${getArmoryWeapon(t.weaponId)?.name ?? t.weaponId}’s goal (${evolutionConditionShort(evoDef, colorblind)}) to ignite ${evoDef.name}, or swap Evolutions at Camp!`,
            quickAction: { label: 'Tune Evolutions', kind: 'open_armory', payload: t.weaponId },
          };
        }
      }
    }
    if (save.workshopUnlocked && canAffordWorkshop) {
      const what = (save.unlockedWeaponEvolutions?.length ?? 0) > 0 && evoTaughtStage ? 'Workshop tuning & Evolution Lab upgrades' : 'Workshop upgrades & weapon tuning';
      return { text: `You have ${formatCoins(save.coins)} coins ready for ${what} (100% free refund anytime).`, quickAction: { label: 'Open Workshop', kind: 'open_workshop' } };
    }
    if (run.parry && run.parry.parries === 0) {
      const meta = formatParryCounterMeta(run.parry.spec.counter, colorblind);
      return {
        text: run.parry.spec.counter.kind === 'any'
          ? `Make any match during ${run.parry.spec.attackName} to Counter (+${PARRY_RULES.anyParryFlat} & ×${PARRY_RULES.anyParryMult}) — Gold Zone hits for +${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult}!`
          : `Counter ${run.parry.spec.attackName} with ${meta.shortLabel} to shatter the strike (+${PARRY_RULES.counterParryFlat} & ×${PARRY_RULES.counterParryMult})!`,
      };
    }
    return { text: 'Take a breath and scan one color or shape first — clean matches build momentum fast!' };
  }
  if (stars === 1 && level.starRule?.kind !== 'accuracy') {
    if (save.armory.includes('rainbow-charm')) {
      return {
        text: run.weapons.some(w => w.id === 'rainbow-charm')
          ? 'Hunt Rainbow Matches (all different colors) so Rainbow Charm supercharges your hits!'
          : 'Equip Rainbow Charm on your Weapon Belt so Rainbow Matches hit much harder!',
      };
    }
    if (save.armory.length > 0) return { text: 'Equip synergistic weapons from your Armory so every match hits harder!' };
  }
  return null;
};

export const resolvePracticeLevel = (level: LevelDef, save: AdventureSave): LevelDef => {
  if (!level.rules.sandbox || level.id !== '1-4D') return level;
  const hasNumber = isLevelCleared(save, '1-5') || save.seenMechanics.includes('attr_number');
  const hasHints = isLevelCleared(save, '2-3') || isLevelCleared(save, '2-4') || save.seenMechanics.includes('hints');
  return {
    ...level,
    rules: { ...level.rules, attributes: hasNumber ? ['shape', 'color', 'number'] : ['shape', 'color'], boardSize: hasNumber ? 12 : 9, startingHints: hasHints ? (level.rules.startingHints ?? 3) : 0 },
  };
};

export const resolvePracticeFeatures = (level: LevelDef, save: AdventureSave): Set<FeatureFlag> | undefined => {
  if (!level.rules.sandbox || level.id !== '1-4D') return undefined;
  const flags = new Set<FeatureFlag>(['hearts', 'gear']);
  if (isLevelCleared(save, '1-6') || save.seenMechanics.includes('rainbow')) flags.add('rainbow');
  if (save.coinsUnlocked) flags.add('coins');
  if (isLevelCleared(save, '2-3') || isLevelCleared(save, '2-4') || save.seenMechanics.includes('hints')) flags.add('hints');
  if ((save.unlockedWeaponEvolutions?.length ?? 0) > 0 || save.seenMechanics.includes('evolutions')) flags.add('evolutions');
  if (isLevelCleared(save, '2-6') || save.seenMechanics.includes('power_cards')) flags.add('power');
  if (save.swapsUnlocked || (save.unlockedSwapLenses?.length ?? 0) > 0 || Boolean(save.activeBlueprintId)) flags.add('swaps');
  return flags;
};

export const companionMapGreeting = (save: AdventureSave, frontier: LevelDef, stars: number): string => {
  const voice = companionVoice(save.selectedFighter);
  const foe = levelFoe(frontier);
  if (readyMapKeys(save).length > 0) return `${voice.hello} You earned a Golden Key! Tap it to free a friend!`;
  const hasClearedAny = (save.clearedLevels?.length ?? 0) > 0 || stars > 0;
  if (!hasClearedAny) return `${voice.hello} ${foe.name} is blocking the road. Let’s go save our friends!`;
  if (frontier.isBoss) return `${foe.name} is next. The big one. Ready, ${voice.petName}?`;
  const frontierKey = mapKeyOnLevel(frontier.id);
  if (frontier.id === '1-4' || (frontier.introduces === 'charm' && save.armory.length < 4)) {
    return frontierKey && !isMapKeyClaimed(save, frontierKey)
      ? `${foe.name} is next — test your new upgrades and win to claim a Golden Key!`
      : `${foe.name} is next — time to try out your upgraded Weapon Belt!`;
  }
  if (!save.seenMechanics.includes(frontier.introduces)) return `${foe.name} is next, with something new: ${MECHANICS[frontier.introduces]?.title ?? 'a surprise'}.`;
  return `${foe.name} is next. Ready when you are, ${voice.petName}!`;
};

export const companionResultsLine = (level: LevelDef, run: RunState, stars: number, coinsUnlocked: boolean, stageStars?: number): string => {
  const voice = companionVoice(run.fighter);
  if (level.rules.sandbox) return `${voice.cheer} The dummy is always here when we want to try a build.`;
  const won = run.status === 'won';
  const close = run.foeHp > 0 && run.foeMaxHp > 0 && run.foeHp / run.foeMaxHp <= 0.25;
  if ((!won || run.endReason === 'survived') && close) return `So close! ${run.foeName} had just ${Math.max(1, Math.ceil(run.foeHp))} Health left.`;
  const maxForLevel = levelMaxStars(level);
  const totalStageStars = Math.max(stars, stageStars ?? stars);
  if (won && maxForLevel > 0 && totalStageStars >= maxForLevel) return voice.win3;
  if (won && (stars > 0 || totalStageStars > 0)) return voice.win2;
  if (won) return voice.win1.replace('{foe}', run.foeName);
  return run.coins > 0 && coinsUnlocked ? `${voice.loss} (We keep the coins we scooped up.)` : voice.loss;
};

const indexAtLeast = (level: LevelDef, targetId: string): boolean => {
  try { return mainIndexOf(level) >= mainIndexOf(getLevel(targetId)); } catch { return true; }
};
export const shouldShowDamageNumbers = (level: LevelDef, save: AdventureSave): boolean => !level.rules.noGear || isLevelCleared(save, level.id);
export const shouldAllowDamageBarInspect = (level: LevelDef, save: AdventureSave): boolean =>
  Boolean(level.rules.sandbox) || indexAtLeast(level, '1-5') || isLevelCleared(save, '1-4');
export const shouldShowPassiveHud = (level: LevelDef, save: AdventureSave): boolean =>
  !level.rules.noGear && (!!level.rules.sandbox || indexAtLeast(level, '1-5') || save.unlockedFighters.length > 1);
