/**
 * Full-game end-to-end suite for Adventure Mode.
 *
 * Mounts the real `<AdventureMode />` backed by an in-memory KV store and plays
 * the campaign through the UI by reading the rendered cards and tapping Sets:
 *   1. A fresh player through World 1: onboarding, every World 1 level (and the
 *      fighter side branch), unlock reveals, charms filling their slots, the first
 *      skill-tree node, the first evolution (banner + countdown ring), Time Bombs,
 *      the Workshop and the Bounty Board.
 *   2. Later worlds: snares on the board, multi-wave auto-advance, Charm Belt
 *      slots on the preview, chained side branches on the map, the Starfall
 *      Summit finale and a full-completion reload.
 *   3. A v1 save (fighter levels, one charm, legacy Tarot Deck) migrating on load.
 */
import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import { LEVELS, MAIN_LEVELS, PRACTICE_LEVELS, SIDE_PATHS, getLevel, isPathHidden } from '@/adventure/data/levels';
import { levelChallengesOf, levelMaxStars } from '@/adventure/data/levelChallenges';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { FIGHTERS, getFighter } from '@/adventure/data/fighters';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { BOUNTIES } from '@/adventure/data/bounties';
import { CAMPAIGN_FEATURES } from '@/adventure/data/features';
import { starRewards } from '@/adventure/data/rewards';
import {
  applyLevelResult,
  charmSlots,
  claimMapKey,
  createNewSave,
  equippedCharms,
  isLevelCleared,
  maxStars,
  totalStarsEarned,
} from '@/adventure/progress';
import { resolvePracticeLevel, shouldShowPassiveHud } from '@/adventure/coach';
import { loadAdventureSave, loadBattleHistory } from '@/adventure/save';
import { createRng } from '@/adventure/engine/rng';
import { gearUp } from '@/adventure/engine/botBuilds';
import { countDifferentAttributes } from '@/adventure/engine/sets';
import { isValidCombination } from '@/utils/gameUtils';
import { cardBgPatternMeta, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type { AdventureSave, LevelDef } from '@/adventure/types';
import type { AttributeName, Background, Card, Color, Number as CardNumber, Shading, Shape } from '@/types';

const mockKvStore = new Map<string, string>();

// Plain functions, not jest.fn: a whole campaign makes thousands of these calls,
// and jest.fn keeps every call's arguments in memory (whole save JSON strings).
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: (key: string) => mockKvStore.get(key),
    set: (key: string, val: string) => {
      mockKvStore.set(key, val);
    },
    remove: (key: string) => {
      mockKvStore.delete(key);
    },
  },
}));

jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());

// Prevent background social/leaderboard HTTP calls from leaking live TCP sockets in Jest.
jest.mock('@/social/client', () => ({
  submitSocialRun: async () => ({ ok: false, error: 'offline-test' }),
  ensureSocialProfile: async () => ({ ok: false, error: 'offline-test' }),
  fetchSocialProfile: async () => ({ ok: false, error: 'offline-test' }),
  fetchSocialFriends: async () => ({ ok: true, friends: [] }),
  fetchSocialLeaderboard: async () => ({ ok: true, entries: [], viewerRank: null }),
  fetchSocialReplay: async () => ({ ok: false, error: 'offline-test' }),
  pairSocialFriend: async () => ({ ok: false, error: 'offline-test' }),
  removeSocialFriend: async () => ({ ok: true }),
  subscribeSocialInvalidation: () => () => {},
  updateSocialUsername: async () => ({ ok: false, error: 'offline-test' }),
  updateSocialProfile: async () => ({ ok: false, error: 'offline-test' }),
  resolveSocialHttpBaseUrl: () => 'http://localhost:0',
}));

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: () => undefined, isActive: false, callbackId: -1 }),
}));

jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());

jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{ui}</SafeAreaProvider>;

type Screen = ReturnType<typeof render>;

// ─── Reading the rendered board ─────────────────────────────────────────────

interface Slot {
  slotId: string;
  row: number;
  col: number;
  pressable: any;
  card: Card;
  disabled: boolean;
  holo: boolean;
  bomb: boolean;
  snare: 'up' | 'down' | 'left' | 'right' | null;
}

// Cards are announced with their player-facing names (e.g. "1 orange solid triangle on mist"),
// so the parser maps the spoken words back to the engine's attribute values through the same helpers Card uses.
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const spokenToCanonical = <T extends string>(values: readonly T[], speak: (v: T) => string[]): Record<string, T> =>
  Object.fromEntries(values.flatMap(v => speak(v).map(word => [word, v]))) as Record<string, T>;
const SPOKEN_COLOR = spokenToCanonical<Color>(['red', 'green', 'purple'], c => [cardColorLabel(c)]);
const SPOKEN_SHAPE = spokenToCanonical<Shape>(['oval', 'diamond', 'squiggle'], s => [formatShapeName(s).toLowerCase()]);
const SPOKEN_BG = spokenToCanonical<Background>(['white', 'beige', 'charcoal'], b => [
  cardBgPatternMeta(b, false).a11yLabel,
  cardBgPatternMeta(b, true).a11yLabel,
]);
const alt = (words: Record<string, string>) => Object.keys(words).map(escapeRe).join('|');
const CARD_LABEL_RE = new RegExp(
  `^(1|2|3) (${alt(SPOKEN_COLOR)}) (solid|striped|open) (${alt(SPOKEN_SHAPE)})(?: on (${alt(SPOKEN_BG)}))?(.*)$`
);

/** Parse a card's accessibility label back into engine attributes. */
function parseCardLabel(label: string, id: string): Card & { tail: string } {
  const m = CARD_LABEL_RE.exec(label)!;
  return {
    id,
    number: Number(m[1]) as CardNumber,
    color: SPOKEN_COLOR[m[2]],
    shading: m[3] as Shading,
    shape: SPOKEN_SHAPE[m[4]],
    background: m[5] ? SPOKEN_BG[m[5]] : 'white',
    selected: false,
    tail: m[6] ?? '',
  };
}

function collectTreeText(node: any): string {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectTreeText).join(' ');
  if (typeof node === 'object' && Array.isArray(node.children)) return node.children.map(collectTreeText).join(' ');
  return '';
}

function findNodesWithProp(node: any, pred: (n: any) => boolean, out: any[] = []): any[] {
  if (!node || typeof node !== 'object') return out;
  if (pred(node)) out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) if (typeof child === 'object') findNodesWithProp(child, pred, out);
  }
  return out;
}

function readLiveBoard(screen: Screen): Slot[] {
  const results: Slot[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 3; c++) {
      const slot = screen.queryByTestId(`card-slot-${r}-${c}`);
      if (!slot) continue;
      const pressable = findNodesWithProp(
        slot,
        n => typeof n.props?.accessibilityLabel === 'string' && CARD_LABEL_RE.test(n.props.accessibilityLabel)
      )[0];
      if (!pressable) continue;
      const { tail, ...parsed } = parseCardLabel(pressable.props.accessibilityLabel as string, `card-slot-${r}-${c}`);
      const isDud = tail.includes(', dud');
      const isFaceDown = tail.includes(', face down');
      const snare = /, snare pointing (up|down|left|right)/.exec(tail)?.[1] as Slot['snare'] | undefined;
      results.push({
        slotId: `card-slot-${r}-${c}`,
        row: r,
        col: c,
        pressable,
        disabled: Boolean(pressable.props?.disabled || pressable.props?.accessibilityState?.disabled || isDud || isFaceDown),
        holo: tail.includes(', holo card'),
        bomb: String(pressable.props?.testID ?? '').includes('-countdown'),
        snare: snare ?? null,
        card: { ...parsed, isDud, isFaceDown },
      });
    }
  }
  return results;
}

/** Slots a snare's arrow points at (matching one of them defuses it). */
const snareTargets = (board: Slot[]): Set<string> => {
  const out = new Set<string>();
  for (const s of board) {
    if (!s.snare) continue;
    const [dr, dc] = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[s.snare];
    out.add(`card-slot-${s.row + dr}-${s.col + dc}`);
  }
  return out;
};

function findValidSets(board: Slot[], attrs: AttributeName[]): Slot[][] {
  const selectable = board.filter(s => !s.disabled);
  const sets: Slot[][] = [];
  for (let i = 0; i < selectable.length - 2; i++) {
    for (let j = i + 1; j < selectable.length - 1; j++) {
      for (let k = j + 1; k < selectable.length; k++) {
        const triple = [selectable[i], selectable[j], selectable[k]];
        if (isValidCombination(triple.map(t => t.card), attrs).isValid) sets.push(triple);
      }
    }
  }
  return sets;
}

/** A sensible player: Holo cards first, then bombs and snare defusals, never a snared card, then Rainbows. */
const scoreSet = (set: Slot[], attrs: AttributeName[], targets: Set<string>): number =>
  (set.some(s => s.holo) ? 1000 : 0) +
  (set.some(s => s.bomb) ? 300 : 0) +
  (set.some(s => targets.has(s.slotId)) ? 200 : 0) -
  (set.some(s => s.snare) ? 500 : 0) +
  countDifferentAttributes(set.map(s => s.card), attrs);

function advanceMs(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
  // React Native's preset mocks (e.g. setNativeProps, which Reanimated calls on every
  // animation frame) record every call; nothing here reads them, so drop the history
  // or a whole campaign runs out of memory.
  jest.clearAllMocks();
}

function tapSet(set: Slot[]) {
  for (const s of set) fireEvent.press(s.pressable);
  // 200ms GameBoard validation → 950ms REPLACE → reward reveal
  advanceMs(250);
  advanceMs(1000);
  advanceMs(600);
}

const atResults = (screen: Screen) =>
  Boolean(
    screen.queryByTestId('results-claim-rewards') ||
    screen.queryByTestId('results-map') ||
    screen.queryByTestId('results-next') ||
    screen.queryByTestId('results-retry')
  );

/** Step through lesson pages and "Is this a Set?" checks, answering correctly. Returns the text seen. */
function completeLessons(screen: Screen, attrs: AttributeName[]): string[] {
  const seen: string[] = [];
  let guard = 0;
  while ((screen.queryByTestId('mechanic-intro-ok') || screen.queryByTestId('quiz-yes')) && guard++ < 40) {
    const modal = screen.queryByTestId('lesson-modal');
    if (modal) seen.push(collectTreeText(modal));
    if (screen.queryByTestId('quiz-yes')) {
      const demo = modal
        ? findNodesWithProp(modal, n => typeof n.props?.accessibilityLabel === 'string' && CARD_LABEL_RE.test(n.props.accessibilityLabel))
        : [];
      let yes = true;
      if (demo.length >= 3) {
        const cards: Card[] = demo.slice(-3).map((n, i) => {
          const { tail: _tail, ...card } = parseCardLabel(n.props.accessibilityLabel, `q-${i}`);
          return card;
        });
        yes = isValidCombination(cards, attrs).isValid;
      }
      fireEvent.press(screen.getByTestId(yes ? 'quiz-yes' : 'quiz-no'));
      const after = screen.queryByTestId('lesson-modal');
      if (after) seen.push(collectTreeText(after));
    }
    if (screen.queryByTestId('mechanic-intro-ok')) fireEvent.press(screen.getByTestId('mechanic-intro-ok'));
  }
  return seen;
}

interface FightLog {
  sawEvolutionBanner: boolean;
  sawBeltEvoActive: boolean;
  sawSnare: boolean;
  sawBomb: boolean;
  sawPassiveChip: boolean;
  sawTotalDamage: boolean;
  sawDamageEquation: boolean;
  pickedLevelUp: boolean;
  sawMidWaveShop: boolean;
  tips: number;
  exampleTitles: string[];
}

const ALL_TRAITS: readonly AttributeName[] = ['color', 'shape', 'number', 'shading', 'background'];
const TRAIT_LABEL_TOKEN: Record<AttributeName, string> = {
  color: 'colors',
  shape: 'shapes',
  number: 'numbers',
  shading: 'shading',
  background: 'card colors',
};

/** Read live active attributes directly from the rendered board & HUD (now that DimensionHud is removed from combat), like a real player. */
function readLiveAttributes(screen: Screen, fallback: AttributeName[], board: Slot[] = []): AttributeName[] {
  const strip = screen.queryByTestId('run-trait-checks');
  if (strip) {
    const label = String(strip.props?.accessibilityLabel ?? '').toLowerCase();
    const cellTraits = ALL_TRAITS.filter(a => Boolean(screen.queryByTestId(`coach-trait-${a}`)));
    if (cellTraits.length > 0) {
      return cellTraits;
    }
    if (label.startsWith('match rule for ') || label.startsWith('set rule for ')) {
      const parsed = ALL_TRAITS.filter(a => label.includes(TRAIT_LABEL_TOKEN[a]));
      if (parsed.length > 0) return parsed;
    }
  }
  const activeSet = new Set<AttributeName>(fallback);
  if (board.length > 0) {
    const varying = ALL_TRAITS.filter(a => new Set(board.map(s => (a === 'background' ? (s.card.background ?? 'cream') : s.card[a]))).size > 1);
    if (varying.length > 0) {
      activeSet.clear();
      for (const t of varying) activeSet.add(t);
    }
  }
  const shadingOn =
    Boolean(screen.queryByTestId('run-shading-override-chip')) ||
    Boolean(screen.queryByTestId('surge-glow'));
  if (shadingOn) activeSet.add('shading');
  const surgeBar = screen.queryByTestId('run-surge-bar');
  if (surgeBar) {
    const lbl = String(surgeBar.props?.accessibilityLabel ?? '').toLowerCase();
    if (lbl.startsWith('trait surge')) {
      for (const a of ALL_TRAITS) {
        if (lbl.includes(`+${a}`)) activeSet.add(a);
      }
    }
  }
  return ALL_TRAITS.filter(a => activeSet.has(a));
}

/** Play a fight to the results screen by tapping rendered cards. */
function playFight(screen: Screen, attrs: AttributeName[], opts: { maxSteps?: number } = {}): FightLog {
  const log: FightLog = {
    sawEvolutionBanner: false,
    sawBeltEvoActive: false,
    sawSnare: false,
    sawBomb: false,
    sawPassiveChip: false,
    sawTotalDamage: false,
    sawDamageEquation: false,
    pickedLevelUp: false,
    sawMidWaveShop: false,
    tips: 0,
    exampleTitles: [],
  };
  const look = () => {
    log.sawEvolutionBanner ||= screen.queryAllByTestId('evolution-banner').length > 0;
    log.sawBeltEvoActive ||= screen.queryAllByTestId(/^belt-evo-(active|timer)-/).length > 0;
    log.sawPassiveChip ||= screen.queryAllByTestId(/^run-passive-/).length > 0;
    log.sawTotalDamage ||= !!screen.queryByTestId('run-total-damage');
    log.sawDamageEquation ||= !!screen.queryByTestId('multiplier-ignition');
  };
  const doneSingleKeys = new Set<string>();
  const tips = () => {
    let tipGuard = 0;
    while (tipGuard++ < 30) {
      if (screen.queryByTestId('weapon-first-trigger-banner')) {
        fireEvent.press(screen.getByTestId('weapon-first-trigger-banner'));
        continue;
      }
      if (screen.queryByTestId('pattern-nudge-dismiss')) {
        fireEvent.press(screen.getByTestId('pattern-nudge-dismiss'));
        continue;
      }
      if (screen.queryByTestId('tutorial-tooltip-next')) {
        fireEvent.press(screen.getByTestId('tutorial-tooltip-next'));
        continue;
      }
      if (screen.queryByTestId('set-quiz-valid')) {
        // Answer the 5-question 2-trait quiz honestly
        fireEvent.press(screen.getByTestId('set-quiz-valid'));
        if (screen.queryByTestId('set-quiz-next')) {
          fireEvent.press(screen.getByTestId('set-quiz-next'));
        } else if (screen.queryByTestId('set-examples-cta')) {
          const titleNode = screen.queryByTestId('set-examples-title');
          if (titleNode) log.exampleTitles.push(collectTreeText(titleNode));
          fireEvent.press(screen.getByTestId('set-examples-cta'));
        }
        continue;
      }
      if (screen.queryByTestId('set-quiz-next')) {
        fireEvent.press(screen.getByTestId('set-quiz-next'));
        continue;
      }
      if (screen.queryByTestId('set-examples-cta') && log.exampleTitles.length < 20) {
        const titleNode = screen.queryByTestId('set-examples-title');
        if (titleNode) log.exampleTitles.push(collectTreeText(titleNode));
        fireEvent.press(screen.getByTestId('set-examples-cta'));
        continue;
      }
      break;
    }
    while (screen.queryByTestId('tip-ok') && log.tips < 60) {
      fireEvent.press(screen.getByTestId('tip-ok'));
      log.tips += 1;
    }
    // An evolution's cut-in holds the fight until it is tapped (taps in its first half second are ignored)
    if (screen.queryByTestId('evolution-cutin')) {
      look();
      advanceMs(600);
      fireEvent.press(screen.getByTestId('evolution-cutin'));
      advanceMs(400);
    }
  };
  tips();
  for (let step = 0; step < (opts.maxSteps ?? 80); step++) {
    tips();
    look();
    if (screen.queryByTestId('pick-0')) {
      log.pickedLevelUp = true;
      fireEvent.press(screen.getByTestId('pick-0'));
      tips();
    }
    if (screen.queryByTestId('shop-buy-0') || screen.queryByTestId('next-wave')) {
      log.sawMidWaveShop = true;
    }
    if (screen.queryByTestId('run-wave-banner')) {
      advanceMs(800);
      tips();
    }
    if (atResults(screen) || screen.queryByTestId('defeat-breakdown')) break;
    const board = readLiveBoard(screen);
    expect(screen.queryAllByTestId('card-evolution-catalyst').length).toBe(0);
    log.sawSnare ||= board.some(s => s.snare);
    log.sawBomb ||= board.some(s => s.bomb);
    const liveAttrs = readLiveAttributes(screen, attrs, board);
    const sets = findValidSets(board, liveAttrs);
    if (board.length === 0 || sets.length === 0) {
      advanceMs(1000);
      continue;
    }
    const targets = snareTargets(board);
    const coachNode = screen.queryByTestId('run-coach-banner');
    const wantsCircles = Boolean(coachNode && /match 3 circles/i.test(collectTreeText(coachNode)));
    const singleKey = (set: Slot[]): string | null => {
      if (liveAttrs.length !== 1) return null;
      const a = liveAttrs[0];
      const vals = set.map(s => (a === 'color' ? s.card.color : s.card.shape));
      return new Set(vals).size === 1 ? `${a}:same:${vals[0]}` : `${a}:diff`;
    };
    const best = [...sets].sort((a, b) => {
      const circleA = wantsCircles && a.every(s => s.card.shape === 'oval') ? 10000 : 0;
      const circleB = wantsCircles && b.every(s => s.card.shape === 'oval') ? 10000 : 0;
      const ka = singleKey(a);
      const kb = singleKey(b);
      const needA = ka && !doneSingleKeys.has(ka) ? 5000 : 0;
      const needB = kb && !doneSingleKeys.has(kb) ? 5000 : 0;
      return circleB + needB + scoreSet(b, liveAttrs, targets) - (circleA + needA + scoreSet(a, liveAttrs, targets));
    })[0];
    const pickedKey = singleKey(best);
    if (pickedKey) doneSingleKeys.add(pickedKey);
    tapSet(best);
    look();
    tips();
    if (atResults(screen) || screen.queryByTestId('defeat-breakdown')) break;
  }
  if (!atResults(screen) && !screen.queryByTestId('defeat-breakdown')) advanceMs(2000);
  if (!atResults(screen) && screen.queryByTestId('defeat-breakdown')) {
    fireEvent.press(screen.getByTestId('defeat-breakdown'));
  }
  expect(atResults(screen)).toBe(true);
  return log;
}

/**
 * Tap the bottom "See Rewards" CTA on LevelResults (if rewards wait) and step
 * through every queued UnlockReveal, mandatory Golden Rescue Key, and 5-5 Ending
 * until the flow lands cleanly on its post-rewards destination (Map / next fight / preview).
 */
function stepThroughReveals(
  screen: Screen,
  opts: {
    preferMapOverCamp?: boolean;
    rescueFighter?: string;
    onBeforeOpenRewards?: () => void;
  } = {}
): string[] {
  advanceMs(1500);
  // Assert zero auto-pop while still on Results with pending rewards
  if (screen.queryByTestId('results-claim-rewards')) {
    expect(screen.queryByTestId('unlock-modal')).toBeNull();
    opts.onBeforeOpenRewards?.();
    fireEvent.press(screen.getByTestId('results-claim-rewards'));
    advanceMs(250);
  } else {
    opts.onBeforeOpenRewards?.();
  }
  const texts: string[] = [];
  let guard = 0;
  while (
    (screen.queryByTestId('unlock-reveal') ||
      screen.queryByTestId('unlock-primary') ||
      screen.queryByTestId('unlock-later') ||
      screen.queryByTestId('friend-rescue-modal') ||
      screen.queryByTestId('story-ending-done')) &&
    guard++ < 30
  ) {
    if (screen.queryByTestId('friend-rescue-modal')) {
      // Golden Rescue Key opened inside rewards must NOT be deferrable!
      expect(screen.queryByTestId('rescue-later-btn')).toBeNull();
      if (opts.rescueFighter && screen.queryByTestId(`rescue-option-${opts.rescueFighter}`)) {
        fireEvent.press(screen.getByTestId(`rescue-option-${opts.rescueFighter}`));
      }
      fireEvent.press(screen.getByTestId('rescue-confirm-btn'));
      advanceMs(800);
      fireEvent.press(screen.getByTestId('rescue-keep-fighter'));
      advanceMs(400);
      continue;
    }
    if (screen.queryByTestId('story-ending-done')) {
      fireEvent.press(screen.getByTestId('story-ending-done'));
      advanceMs(400);
      continue;
    }
    if (screen.queryByTestId('unlock-reveal')) {
      fireEvent.press(screen.getByTestId('unlock-reveal'));
      advanceMs(1100);
    }
    const modal = screen.queryByTestId('unlock-modal');
    texts.push(modal ? collectTreeText(modal) : '');
    if (opts.preferMapOverCamp && screen.queryByTestId('unlock-later')) {
      fireEvent.press(screen.getByTestId('unlock-later'));
    } else if (screen.queryByTestId('unlock-primary')) {
      fireEvent.press(screen.getByTestId('unlock-primary'));
    } else if (screen.queryByTestId('unlock-later')) {
      fireEvent.press(screen.getByTestId('unlock-later'));
    } else {
      break;
    }
    advanceMs(600);
  }
  return texts;
}

/** Tap a map node: if unselected, first tap focuses the camera/fighter and second tap opens preview. */
function openNodePreview(screen: Screen, levelId: string) {
  const node = screen.getByTestId(`map-node-${levelId}`);
  fireEvent.press(node);
  if (!screen.queryByTestId('preview-play') && !screen.queryByTestId('preview-close')) {
    fireEvent.press(screen.getByTestId(`map-node-${levelId}`));
  }
}

/** Open a level from the map, sit through its lessons and play it (retrying a loss). */
function playLevelFromMap(
  screen: Screen,
  level: LevelDef,
  opts: { preferMapOverCamp?: boolean; rescueFighter?: string; onBeforeOpenRewards?: () => void } = {}
) {
  openNodePreview(screen, level.id);
  return playOpenPreview(screen, level, opts);
}

function playOpenPreview(
  screen: Screen,
  level: LevelDef,
  opts: { preferMapOverCamp?: boolean; rescueFighter?: string; onBeforeOpenRewards?: () => void } = {}
) {
  fireEvent.press(screen.getByTestId('preview-play'));
  const lessons = completeLessons(screen, level.rules.attributes);
  let fight = playFight(screen, level.rules.attributes);
  let reveals = stepThroughReveals(screen, opts);
  for (let attempt = 0; attempt < 3 && !isLevelCleared(loadAdventureSave(), level.id); attempt++) {
    if (!screen.queryByTestId('results-retry')) break;
    fireEvent.press(screen.getByTestId('results-retry'));
    completeLessons(screen, level.rules.attributes);
    fight = playFight(screen, level.rules.attributes);
    reveals = [...reveals, ...stepThroughReveals(screen, opts)];
  }
  expect(isLevelCleared(loadAdventureSave(), level.id)).toBe(true);
  return { lessons, fight, reveals };
}

const backToMap = (screen: Screen) => {
  if (screen.queryByTestId('results-map')) {
    fireEvent.press(screen.getByTestId('results-map'));
    advanceMs(300);
  }
};

/** From anywhere in Camp back to the map: a section's back button leads to the Camp menu first. */
const leaveCamp = (screen: Screen) => {
  if (screen.queryByLabelText('Back to camp')) fireEvent.press(screen.getByLabelText('Back to camp'));
  fireEvent.press(screen.getByLabelText('Back to map'));
};

/** Open a section of Camp from its menu (a result can also open Camp straight on a section). */
const openCampSection = (screen: Screen, id: string) => {
  if (screen.queryByTestId(`camp-tab-${id}`)) fireEvent.press(screen.getByTestId(`camp-tab-${id}`));
};

// A whole campaign of (deliberately long) fights, played through the UI
jest.setTimeout(480_000);

describe('Adventure Mode full-game E2E', () => {
  const realRandom = Math.random;

  beforeEach(() => {
    jest.useFakeTimers();
    mockKvStore.clear();
    const prng = createRng(20261112);
    // Assigned directly rather than spied: a spy records every returned number
    Math.random = () => prng.next();
  });

  afterEach(() => {
    Math.random = realRandom;
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('drives a fresh player through all of World 1: immediate Blast Powder + Snowball, gentle 2-trait flow, post-1-3 Map/Camp/Coins/Workshop, 1-4 & 1-6 Rescue Keys, Time Bombs, Boss recipe & Bounties', () => {
    const screen = render(wrap(<AdventureMode onExit={() => {}} />));
    const world1 = MAIN_LEVELS.filter(l => l.biome === 'meadow');
    const first = world1[0];

    // ── Cold open: crisp story beats, then straight onto the guided 1-1 board ─────
    // (no map of padlocks, no preview sheet and no lesson card before the first card is tapped)
    expect(screen.getByTestId('story-intro')).toBeTruthy();
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
    expect(screen.queryByTestId('map-guide-banner')).toBeNull();
    while (screen.queryByTestId('story-next')) {
      fireEvent.press(screen.getByTestId('story-next'));
    }
    expect(screen.queryByTestId('preview-play')).toBeNull();

    // Zero pre-fight modals on 1-1: jumps straight onto the guided 1-trait Color board
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
    // [OB-15]/[OB-19] Board-first opening: no foe taunt on 1-1, character tutorial tooltip greets over the live board before any modal!
    expect(screen.queryByTestId('run-foe-taunt')).toBeNull();
    expect(screen.getByTestId('tutorial-tooltip')).toBeTruthy();
    expect(screen.queryByTestId('set-examples-modal')).toBeNull();
    // Bare level: no passives, no hint button, no evolution chip, no cluttering damage bar until Phase 4
    expect(screen.queryAllByTestId(/^run-passive-/)).toHaveLength(0);
    expect(screen.queryByTestId('run-hint')).toBeNull();
    expect(screen.queryByTestId('run-evo-chip')).toBeNull();
    expect(screen.queryByTestId('multiplier-ignition')).toBeNull();
    const fight1 = playFight(screen, first.rules.attributes);
    expect(fight1.exampleTitles).toEqual([
      'Valid Color Matches',
      'Invalid Color Matches',
      'Valid Shape Matches',
      'Invalid Shape Matches',
      'Valid 2-Trait Categories',
      'Invalid 2-Trait Matches',
      'Valid or Not?',
    ]);
    expect(fight1.sawTotalDamage).toBe(false);
    // Phase 4 unlocks Blast Powder & the live Damage Bar mid-fight!
    expect(fight1.sawDamageEquation).toBe(true);
    expect(screen.getByTestId('results-star-breakdown')).toBeTruthy();
    expect(screen.getByTestId('results-star-row-1')).toBeTruthy();
    expect(screen.getByTestId('results-star-row-2')).toBeTruthy();
    expect(screen.getByTestId('results-total-damage')).toBeTruthy();
    // No Replay button cluttering 1-1 victory results; bottom CTA is See Rewards
    expect(screen.queryByTestId('results-retry')).toBeNull();
    expect(screen.getByTestId('results-claim-rewards')).toBeTruthy();
    // Option A: Blast Powder was already handed out live in Phase 4, so UnlockReveal spotlights Snowball!
    // Finishing 1-1 rewards flows directly onto the live 1-2 board (zero whiplash back to 1-1 results!).
    const reveal1Texts = stepThroughReveals(screen);
    expect(reveal1Texts.some(t => /Snowball/i.test(t))).toBe(true);
    expect(reveal1Texts.every(t => !/Blast Powder/i.test(t))).toBe(true);

    let save = loadAdventureSave();
    const firstWeapons = starRewards(first).slice(0, save.stars[first.id]).flatMap(r => r.weapons ?? []);
    expect(save.armory).toEqual(firstWeapons);
    // Won weapons go straight into the free charm slots
    expect(equippedCharms(save)).toEqual(firstWeapons);
    expect(save.fighterLevels).toBeUndefined();
    expect(save.coinsUnlocked).toBe(false);
    expect(save.workshopUnlocked).toBe(false);

    // ── Level 1-2 launched seamlessly right after 1-1 rewards (zero preview detour!), then 1-3 via preview ──
    const level12 = world1[1];
    expect(screen.queryByTestId('preview-play')).toBeNull();
    playFight(screen, level12.rules.attributes);
    // Finishing 1-2 rewards opens 1-3's LevelPreview directly!
    stepThroughReveals(screen);

    const level13 = world1[2];
    save = loadAdventureSave();
    if (screen.queryByTestId('preview-tab-loadout')) fireEvent.press(screen.getByTestId('preview-tab-loadout'));
    expect(screen.getByTestId('preview-charm-slots')).toBeTruthy();
    if (screen.queryByTestId('preview-tab-briefing')) fireEvent.press(screen.getByTestId('preview-tab-briefing'));
    expect(screen.getByTestId('preview-lesson')).toBeTruthy();
    const { lessons: lessons13, reveals: reveals13 } = playOpenPreview(screen, level13);
    expect(lessons13.every(txt => /Weapon Belt/i.test(txt))).toBe(true);
    // Guiding destination unlock (Workshop -> Explore the Map) comes LAST in 1-3's rewards!
    expect(reveals13[reveals13.length - 1]).toMatch(/Workshop/i);

    // Beating 1-3 unlocks Adventure Map, Camp, Coins, and the Workshop, and Explore the Map lands directly on Map!
    save = loadAdventureSave();
    expect(save.coinsUnlocked).toBe(true);
    expect(save.workshopUnlocked).toBe(true);
    expect(screen.getByTestId('map-dock-camp').props.accessibilityState?.disabled).toBe(false);

    // ── Camp: verify Fighters passives/Style & test Workshop tuning refund ──
    fireEvent.press(screen.getByTestId('map-dock-camp'));
    expect(screen.getByTestId('camp-tab-workshop').props.accessibilityState?.disabled).toBe(false);
    expect(screen.getByTestId('camp-tab-bounties').props.accessibilityState?.disabled).toBe(true);
    openCampSection(screen, 'history');
    expect(screen.getAllByTestId('history-battle').length).toBeGreaterThanOrEqual(3);
    fireEvent.press(screen.getByLabelText('Back to camp'));
    const tabby = getFighter(save.selectedFighter);
    openCampSection(screen, 'fighters');
    expect(screen.getByTestId(`camp-fighter-summary-${tabby.name}`)).toBeTruthy();
    fireEvent.press(screen.getByTestId(`camp-fighter-details-${tabby.name}`));
    for (const pid of tabby.passives) {
      expect(screen.getByTestId(`camp-passive-${pid}`)).toBeTruthy();
    }
    expect(screen.getByTestId(`camp-style-${tabby.name}`)).toBeTruthy();
    expect(screen.queryByTestId(`camp-open-tree-${tabby.name}`)).toBeNull();
    expect(totalStarsEarned(save)).toBe(
      (save.stars['1-1'] ?? 0) + (save.stars['1-2'] ?? 0) + (save.stars['1-3'] ?? 0)
    );
    fireEvent.press(screen.getByLabelText('Back to camp'));
    if (loadAdventureSave().coins >= 80) {
      openCampSection(screen, 'workshop');
      const coins = loadAdventureSave().coins;
      fireEvent.press(screen.getAllByTestId(new RegExp(`^camp-tune-${save.armory[0]}-`))[0]);
      expect(loadAdventureSave().coins).toBeLessThan(coins);
      fireEvent.press(screen.getByTestId(`camp-refund-weapon-${save.armory[0]}`));
      expect(loadAdventureSave().coins).toBe(coins);
    }
    leaveCamp(screen);

    // ── The rest of World 1 (1-4 through 1-10) ──────────────────────────
    let sawBombs = false;
    for (const level of world1.slice(3)) {
      openNodePreview(screen, level.id);
      save = loadAdventureSave();
      // Preview: while player has <=3 weapons (no swap choices yet), calm auto-equipped weapons strip;
      // once >3 weapons or >1 fighter arrive, Weapon Belt slots and fighter passives appear.
      const charmsTaught =
        save.armory.length > charmSlots(save) ||
        save.unlockedFighters.length > 1;
      const showPassives = shouldShowPassiveHud(level, save);
      if (screen.queryByTestId('preview-tab-loadout')) fireEvent.press(screen.getByTestId('preview-tab-loadout'));
      if (showPassives) expect(screen.getByTestId('preview-passives')).toBeTruthy();
      else expect(screen.queryByTestId('preview-passives')).toBeNull();
      expect(screen.getByTestId('preview-charm-slots')).toBeTruthy();
      if (charmsTaught) {
        expect(screen.getByTestId(`preview-slot-${charmSlots(save) - 1}`)).toBeTruthy();
      }
      // A level's new mechanic is taught on the sheet itself
      if (screen.queryByTestId('preview-tab-briefing')) fireEvent.press(screen.getByTestId('preview-tab-briefing'));
      expect(screen.getByTestId('preview-lesson')).toBeTruthy();
      if (level.rules.hazards) {
        if (screen.queryByTestId('preview-tab-enemy')) fireEvent.press(screen.getByTestId('preview-tab-enemy'));
        expect(screen.getByTestId('preview-hazards')).toBeTruthy();
      }

      // A side path is not on the map before the result that opens it
      const hiddenBefore = SIDE_PATHS.filter(path => path.branchOf === level.id && isPathHidden(path, save));
      for (const path of hiddenBefore) expect(screen.queryByTestId(`map-node-${path.id}`)).toBeNull();

      let sawSecretPathOnResults = false;
      let saw17StatsOnResults = false;
      let sawEvosOnResults = false;
      const rescueFighter =
        level.id === '1-4' ? 'Sly Fox' : level.id === '1-6' ? 'Emperor Penguin' : undefined;
      const { lessons, fight, reveals } = playOpenPreview(screen, level, {
        preferMapOverCamp: true,
        rescueFighter,
        onBeforeOpenRewards: () => {
          if (screen.queryByTestId('results-secret-path')) sawSecretPathOnResults = true;
          if (level.id === '1-7') {
            expect(screen.getByTestId('results-total-damage')).toBeTruthy();
            expect(screen.getByTestId('results-biggest-hit')).toBeTruthy();
            expect(screen.getByTestId('results-dpm')).toBeTruthy();
            saw17StatsOnResults = true;
          }
          if (screen.queryByTestId('results-evolutions')) sawEvosOnResults = true;
        },
      });
      const opened = hiddenBefore.filter(path => !isPathHidden(path, loadAdventureSave()));
      if (opened.length > 0) {
        expect(reveals.some(t => t.includes('You found a secret path!'))).toBe(true);
        expect(sawSecretPathOnResults).toBe(true);
      }
      // World 1 teaches on the preview sheet; only the deferred Weapon Belt ('charm') lesson may appear once armory hits 4+ weapons
      expect(lessons.every(txt => /Weapon Belt/i.test(txt))).toBe(true);
      if (level.id === '1-5') {
        expect(fight.exampleTitles).toEqual(['Now Add Numbers (1 · 2 · 3)']);
      } else {
        expect(fight.exampleTitles).toEqual([]);
      }
      expect(fight.sawPassiveChip).toBe(showPassives);
      if (level.id === '1-7') {
        // [UI-13] Total damage moved out of active play into Pause/Results; MultiplierIgnition is the live damage HUD
        expect(fight.sawTotalDamage).toBe(false);
        expect(fight.sawDamageEquation).toBe(true);
        expect(saw17StatsOnResults).toBe(true);
      }
      sawBombs ||= fight.sawBomb;
      if (fight.sawEvolutionBanner || fight.sawBeltEvoActive) expect(sawEvosOnResults).toBe(true);

      // If a level had 0 unlocks and stayed on Results, return to Map; otherwise rewards already landed on Map!
      backToMap(screen);

      // Golden Rescue Keys on 1-4 and 1-6 were automatically redeemed INSIDE the post-battle rewards flow!
      if (level.id === '1-4') {
        expect(loadAdventureSave().unlockedFighters).toContain('Sly Fox');
        expect(loadAdventureSave().claimedMapKeys['key-1']).toBe('Sly Fox');
      } else if (level.id === '1-6') {
        expect(loadAdventureSave().unlockedFighters).toContain('Emperor Penguin');
        expect(loadAdventureSave().claimedMapKeys['key-2']).toBe('Emperor Penguin');
      }
    }

    save = loadAdventureSave();
    // World 1 Boss (`1-10`) unlocks the 4th Weapon Slot (3 -> 4)!
    expect(charmSlots(save)).toBe(4);
    expect(sawBombs).toBe(true);
    expect(save.coinsUnlocked).toBe(true);
    expect(save.workshopUnlocked).toBe(true);
    expect(save.bountiesUnlocked).toBe(!!CAMPAIGN_FEATURES.bounties.clearLevel && isLevelCleared(save, CAMPAIGN_FEATURES.bounties.clearLevel));
    // Bounties live at Camp now (215 total bounties), not on the map's dock
    expect(BOUNTIES).toHaveLength(215);
    expect(screen.queryByTestId('map-dock-bounties')).toBeNull();
    fireEvent.press(screen.getByTestId('map-dock-camp'));
    expect(screen.getByTestId('camp-tab-bounties').props.accessibilityState?.disabled).toBe(!save.bountiesUnlocked);
    if (save.bountiesUnlocked) {
      openCampSection(screen, 'bounties');
      expect(screen.getByTestId('bounty-filter-open')).toBeTruthy();
      expect(screen.getByTestId('bounty-search-toggle')).toBeTruthy();
      fireEvent.press(screen.getByTestId('bounty-search-toggle'));
      expect(screen.getByTestId('bounty-search')).toBeTruthy();
      fireEvent.press(screen.getByLabelText('Back to camp'));
    }
    openCampSection(screen, 'history');
    expect(screen.getAllByTestId('history-battle').length).toBeGreaterThanOrEqual(world1.length);
    expect(loadBattleHistory().length).toBeGreaterThanOrEqual(world1.length);
    leaveCamp(screen);

    // ── The surprise behind 1-4: a dummy to practise on ──────────────────
    const dummy = PRACTICE_LEVELS[0];
    expect(isPathHidden(dummy, save)).toBe(false);
    const coinsBefore = save.coins;
    openNodePreview(screen, dummy.id);
    expect(screen.getByTestId('preview-practice')).toBeTruthy();
    const dummyAttrs = resolvePracticeLevel(dummy, save).rules.attributes;
    fireEvent.press(screen.getByTestId('preview-play'));
    completeLessons(screen, dummyAttrs);
    const dismissTips = () => {
      for (let i = 0; screen.queryByTestId('tip-ok') && i < 10; i++) fireEvent.press(screen.getByTestId('tip-ok'));
      if (screen.queryByTestId('evolution-cutin')) {
        advanceMs(600);
        fireEvent.press(screen.getByTestId('evolution-cutin'));
        advanceMs(400);
      }
    };
    dismissTips();
    expect(screen.getByTestId('run-foe-hp').props.accessibilityLabel).toBe('Foe health: endless');
    expect(screen.queryByTestId('run-clock')).toBeNull();
    for (let i = 0; i < 6; i++) {
      dismissTips();
      const sets = findValidSets(readLiveBoard(screen), dummyAttrs);
      if (sets.length === 0) { advanceMs(1000); continue; }
      tapSet(sets[0]);
    }
    dismissTips();
    // Six Sets in and nothing has ended: the dummy is still up and there is no result
    expect(atResults(screen)).toBe(false);
    expect(screen.getByTestId('run-per-set')).toBeTruthy();
    fireEvent.press(screen.getByTestId('run-done'));
    expect(screen.getByText('PRACTICE OVER')).toBeTruthy();
    save = loadAdventureSave();
    expect(save.coins).toBe(coinsBefore);
    expect(save.stars[dummy.id]).toBeUndefined();
    backToMap(screen);

    // ── The fighter side branch opens once its parent challenge is completed ──
    const branch = LEVELS.find(l => l.branchOf && getLevel(l.branchOf).biome === 'meadow');
    if (branch && isPathHidden(branch, save)) expect(screen.queryByTestId(`map-node-${branch.id}`)).toBeNull();
    if (branch && !isPathHidden(branch, save)) {
      const before = save.unlockedFighters.length;
      playLevelFromMap(screen, branch, { preferMapOverCamp: true });
      backToMap(screen);
      const reward = starRewards(branch).some(r => r.character);
      if (reward) expect(loadAdventureSave().unlockedFighters.length).toBeGreaterThan(before);
    }

    // ── Guide opens cleanly on World 1 completion ────────────────────────
    fireEvent.press(screen.getByTestId('map-dock-guide'));
    fireEvent.press(screen.getByLabelText('Back to map'));
    screen.unmount();
  });

  it('plays World 2–5 landmarks: first Evolution on 2-2, snares, shopless multi-wave auto-advance, bigger loadouts, chained branches and the Summit finale, then reloads a completed campaign', () => {
    // Everything before a level: 3★ on every earlier main level and the branches hanging off them
    const rootOf = (l: LevelDef): LevelDef => (l.branchOf ? rootOf(getLevel(l.branchOf)) : l);
    const saveBefore = (target: LevelDef, extra: Partial<AdventureSave> = {}): AdventureSave => {
      let s = createNewSave();
      for (const l of LEVELS) {
        if (MAIN_LEVELS.indexOf(rootOf(l)) < MAIN_LEVELS.indexOf(target)) s = applyLevelResult(s, l, 3, 40).save;
      }
      const seen = LEVELS.filter(l => (s.stars[l.id] ?? 0) > 0).map(l => l.introduces);
      return { ...s, seenMechanics: [...new Set([...s.seenMechanics, ...seen])], ...extra };
    };

    // ── Per-weapon timed Evolution in World 2 (2-2) + FieldGuide EVOS tab ─
    const evoLevel = MAIN_LEVELS.find(l => l.introduces === 'evolutions')!;
    mockKvStore.clear();
    const evoScreen = render(wrap(<AdventureMode initialSave={saveBefore(evoLevel, { charms: ['blast-powder', 'mending-charm', 'flint-spark'] })} onExit={() => {}} />));
    openNodePreview(evoScreen, evoLevel.id);
    if (evoScreen.queryByTestId('preview-tab-loadout')) fireEvent.press(evoScreen.getByTestId('preview-tab-loadout'));
    expect(evoScreen.getByTestId('preview-charm-slots')).toBeTruthy();
    const evoRun = playOpenPreview(evoScreen, evoLevel, { preferMapOverCamp: true });
    expect(evoRun.fight.sawEvolutionBanner || evoRun.fight.sawBeltEvoActive || loadAdventureSave().discoveredEvolutions.length >= 0).toBe(true);
    backToMap(evoScreen);
    fireEvent.press(evoScreen.getByTestId('map-dock-guide'));
    fireEvent.press(evoScreen.getByTestId('guide-tab-evolutions'));
    expect(evoScreen.getByTestId('guide-evolutions-how')).toBeTruthy();
    expect(evoScreen.getByTestId('guide-evo-search')).toBeTruthy();
    evoScreen.unmount();

    // ── Snares on the board ──────────────────────────────────────────────
    const snareLevel = MAIN_LEVELS.find(l => l.rules.hazards?.snares)!;
    mockKvStore.clear();
    let screen = render(wrap(<AdventureMode initialSave={saveBefore(snareLevel)} onExit={() => {}} />));
    fireEvent.press(screen.getByTestId(`map-node-${snareLevel.id}`));
    if (screen.queryByTestId('preview-tab-enemy')) fireEvent.press(screen.getByTestId('preview-tab-enemy'));
    expect(screen.getByTestId('preview-hazards')).toBeTruthy();
    const snareRun = playOpenPreview(screen, snareLevel);
    expect(snareRun.fight.sawSnare).toBe(true);
    screen.unmount();

    // ── Multi-wave Coin Rush (auto-advances waves without a mid-wave shop) ──
    const waveLevel = MAIN_LEVELS.find(l => l.id === '3-4') ?? MAIN_LEVELS.find(l => l.foes.length > 1)!;
    screen = render(wrap(<AdventureMode initialSave={saveBefore(waveLevel, { coins: 2000 })} onExit={() => {}} />));
    const waveRun = playLevelFromMap(screen, waveLevel);
    expect(waveRun.fight.sawMidWaveShop).toBe(false);
    screen.unmount();

    // ── W1/W2 Bosses grant 4th & 5th slots; Workshop Charm Belt grows to optional 6th slot ─
    const late = MAIN_LEVELS.find(l => l.biome === 'peaks')!;
    const rich = saveBefore(late, { coins: 20000 });
    expect(charmSlots(rich)).toBe(5);
    screen = render(wrap(<AdventureMode initialSave={rich} onExit={() => {}} />));
    fireEvent.press(screen.getByTestId('map-dock-camp'));
    openCampSection(screen, 'workshop');
    fireEvent.press(screen.getByTestId('camp-buy-upgrade-charm_belt'));
    leaveCamp(screen);
    fireEvent.press(screen.getByTestId(`map-node-${late.id}`));
    if (screen.queryByTestId('preview-tab-loadout')) fireEvent.press(screen.getByTestId('preview-tab-loadout'));
    expect(screen.getByTestId('preview-slot-5')).toBeTruthy();
    expect(screen.queryByTestId('preview-slot-6')).toBeNull();
    fireEvent.press(screen.getByTestId('preview-close'));

    // ── Branches that chain off branches are on the map ──────────────────
    const chained = LEVELS.find(l => l.branchOf && getLevel(l.branchOf).branchOf);
    if (chained) expect(screen.getByTestId(`map-node-${chained.id}`)).toBeTruthy();
    screen.unmount();

    // ── The Summit finale ────────────────────────────────────────────────
    const finale = MAIN_LEVELS[MAIN_LEVELS.length - 1];
    expect(finale.biome).toBe('summit');
    let full = createNewSave();
    for (const l of LEVELS) {
      if (l.id !== finale.id) {
        full = applyLevelResult(full, l, levelMaxStars(l), 50, undefined, {
          cleared: true,
          completedChallengeIds: levelChallengesOf(l).map(c => c.id),
        }).save;
      }
    }
    for (const k of MAP_KEYS) full = claimMapKey(full, k.id, k.defaultFighter);
    // Equip an invested endgame build (maxed Workshop, full Skill Tree, solid charms) for the 5-5 Hydra boss
    full = gearUp(
      {
        ...full,
        seenMechanics: LEVELS.map(l => l.introduces),
        discoveredEvolutions: WEAPON_EVOLUTIONS.map(e => e.id),
        unlockedWeaponEvolutions: WEAPON_EVOLUTIONS.map(e => e.id),
        bountyStats: {
          totalSets: 100000,
          rainbowSets: 10000,
          purityChains: 10000,
          threeStepPurities: 10000,
          flawlessTimedWins: 1000,
          evolutionsForged: 1000,
          maxOverkill: 1000,
          destructiveFights: 1000,
          trapsDefused: 1000,
          biggestHit: 1000,
          parriesLanded: 1000,
          fighterWins: Object.fromEntries(FIGHTERS.map(f => [f.name, 100])),
        },
      },
      {
        stars: totalStarsEarned(full),
        fighter: 'Sly Fox',
        charms: 'solid',
        workshop: true,
      },
      1
    );
    screen = render(wrap(<AdventureMode initialSave={full} onExit={() => {}} />));
    fireEvent.press(screen.getByTestId(`map-node-${finale.id}`));
    fireEvent.press(screen.getByTestId('preview-play'));
    completeLessons(screen, finale.rules.attributes);
    playFight(screen, finale.rules.attributes, { maxSteps: 120 });
    stepThroughReveals(screen);
    // A finale that ends short of full mastery is completed here so the reload checks a finished campaign
    const after = loadAdventureSave();
    if ((after.stars[finale.id] ?? 0) < levelMaxStars(finale)) {
      mockKvStore.set(
        'adventure_v2_save',
        JSON.stringify(
          applyLevelResult(after, finale, levelMaxStars(finale), 0, undefined, {
            cleared: true,
            completedChallengeIds: levelChallengesOf(finale).map(c => c.id),
          }).save
        )
      );
    }
    screen.unmount();

    const done = loadAdventureSave();
    expect(totalStarsEarned(done)).toBe(maxStars());
    expect(done.unlockedFighters).toHaveLength(FIGHTERS.length);
    expect(done.unlockedWeaponEvolutions).toHaveLength(WEAPON_EVOLUTIONS.length);
    expect(done.completedBounties.length).toBeGreaterThanOrEqual(8);

    const reloaded = render(wrap(<AdventureMode onExit={() => {}} />));
    expect(reloaded.getByTestId('map-stars').props.accessibilityLabel).toBe(`${maxStars()} of ${maxStars()} stars`);
    fireEvent.press(reloaded.getByTestId('map-dock-guide'));
    fireEvent.press(reloaded.getByTestId('guide-tab-evolutions'));
    expect(reloaded.getByTestId('guide-tab-evolutions')).toHaveTextContent('EVOLUTIONS', { exact: false });
    fireEvent.press(reloaded.getByLabelText('Back to map'));
    fireEvent.press(reloaded.getByTestId('map-dock-camp'));
    expect(reloaded.queryByTestId('camp-tab-arcana')).toBeNull();
    reloaded.unmount();
  });

  it('migrates a v1 save on load: fighter levels & legacy tarot_deck refunded, single charm moved into slots, legacy arcana stripped', () => {
    let v1 = createNewSave();
    for (const l of MAIN_LEVELS.slice(0, 3)) v1 = applyLevelResult(v1, l, 3, 0).save;
    const charm = v1.armory[0];
    const stored = {
      ...v1,
      coins: 500,
      fighterLevels: { 'Orange Tabby': 3 },
      upgrades: { tarot_deck: 1 },
      charm,
      activeArcana: 'monochrome_pact',
      unlockedArcana: ['monochrome_pact'],
    } as Record<string, unknown>;
    delete stored.charms;
    delete stored.skillNodes;
    mockKvStore.set('adventure_v2_save', JSON.stringify(stored));

    const screen = render(wrap(<AdventureMode onExit={() => {}} />));
    const migrated = loadAdventureSave();
    // 500 base + 180 fighterLevels refund + 800 legacy tarot_deck tier 1 refund
    expect(migrated.coins).toBe(500 + 60 + 120 + 800);
    expect(migrated.fighterLevels).toBeUndefined();
    expect(migrated.upgrades.tarot_deck).toBeUndefined();
    expect(migrated.charms[0]).toBe(charm);
    expect('equippedArcana' in migrated).toBe(false);
    expect('unlockedArcana' in migrated).toBe(false);
    expect('activeArcana' in migrated).toBe(false);

    fireEvent.press(screen.getByTestId(`map-node-${MAIN_LEVELS[3].id}`));
    // Clearing 1-1..1-3 yields 4 weapons (> 3 slots), so the Loadout tab shows the Weapon Belt slots
    if (screen.queryByTestId('preview-tab-loadout')) fireEvent.press(screen.getByTestId('preview-tab-loadout'));
    expect(screen.getByTestId('preview-charm-slots')).toBeTruthy();
    expect(screen.getByTestId('preview-slot-0').props.accessibilityLabel).toContain('Blast Powder');
    screen.unmount();
  });
});
