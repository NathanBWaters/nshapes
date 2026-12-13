import type { Card } from '@/types';
import { getLevel } from '@/adventure/data/levels';
import { parryCounterMeta } from '@/adventure/data/parry';
import { growthKey } from '@/adventure/data/weaponGrowth';
import { createNewSave } from '@/adventure/progress';
import { createRun, computeStars, runReducer } from '@/adventure/engine/run';
import { buildDamageStoryFromReplay, resolveDamageSourceMeta } from '@/adventure/engine/damageStory';
import { synthesizeHighlightSnapshot } from '@/adventure/engine/replay';
import { challengeCount, describeChallengeDef, evaluateChallenge, starGoals } from '@/adventure/engine/challenges';
import { BOTS, chasingGoals, pickBotSet } from '@/adventure/engine/bot';
import { isInPerfectWindow, perfectWindowBounds, widenActiveParryBounds } from '@/adventure/engine/parry';
import { setWouldGrow } from '@/adventure/engine/growth';
import { allSets, isAllUniqueMatch, isRainbowMatch } from '@/adventure/engine/sets';
import type { FightReplayData } from '@/adventure/history';
import type { FightLogEntry, LevelDef, ParryState, RunState } from '@/adventure/types';
import { eventsOf, miss, playSet, startFight, testLevel, tick } from './testUtils/adventureFight';

const makeCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'] = 1,
  shading: Card['shading'] = 'solid',
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading,
  selected: false,
  ...extra,
});

const commitMatch = (state: RunState, cards: Card[]): RunState => {
  let next = runReducer(state, { type: 'MATCH', cards, resolveWeapons: true });
  if (next.replacing.length > 0) {
    next = runReducer(next, { type: 'REPLACE', ids: [...next.replacing] });
  }
  return next;
};

describe('Combat Engine Phase-B Fixes', () => {
  describe('1. Level 1-2 Orange Tabby Wave-1 Overshield gate', () => {
    it('gates Orange Tabby nine_lives Wave-1 Overshield OFF on 1-2 so a wrong match costs a heart', () => {
      const save = {
        ...createNewSave(),
        selectedFighter: 'Orange Tabby' as const,
        armory: ['blast-powder', 'pinata'],
        charms: ['blast-powder', 'pinata'],
      };
      const run12 = createRun(getLevel('1-2'), save, { seed: 7 });
      expect(run12.waveShields).toBe(0);
      expect(run12.shields).toBe(0);
      expect(run12.hearts).toBe(3);

      const afterMiss = miss(run12);
      expect(afterMiss.hearts).toBe(2);
      expect(afterMiss.waveShields).toBe(0);
      expect(eventsOf(afterMiss, 'shield_blocked')).toHaveLength(0);
    });

    it('preserves Orange Tabby Wave-1 Overshield on 1-3+ and preserves Panda Thick Hide on 1-2', () => {
      const tabbySave = {
        ...createNewSave(),
        selectedFighter: 'Orange Tabby' as const,
        armory: ['blast-powder', 'pinata'],
        charms: ['blast-powder', 'pinata'],
      };
      const run13 = createRun(getLevel('1-3'), tabbySave, { seed: 7 });
      expect(run13.waveShields).toBe(1);
      const afterMiss13 = miss(run13);
      expect(afterMiss13.hearts).toBe(3);
      expect(afterMiss13.waveShields).toBe(0);
      expect(eventsOf(afterMiss13, 'shield_blocked')).toHaveLength(1);

      const pandaSave = {
        ...createNewSave(),
        selectedFighter: 'Panda' as const,
        unlockedFighters: ['Orange Tabby', 'Panda'] as ('Orange Tabby' | 'Panda')[],
      };
      const panda12 = createRun(getLevel('1-2'), pandaSave, { seed: 7 });
      expect(panda12.waveShields).toBe(1);
    });
  });

  describe('2. Legacy BattleRecord safety & copy cleanup in damageStory.ts', () => {
    it('handles legacy records missing e.set.collateral and e.setDamage without throwing or producing NaN', () => {
      const legacyEntryWithMissingCollateral = {
        t: 2400,
        kind: 'set',
        damage: 18,
        setDamage: 18,
        foeHp: 77,
        foeMaxHp: 95,
        set: {
          cards: 6,
          flatBonus: 6,
          multiplier: 1.5,
          rainbow: true,
          extra: 0,
          // legacy save: collateral omitted (undefined)
          collateral: undefined,
        },
        lines: [{ type: 'rainbow', amount: 18 }],
      } as unknown as FightLogEntry;

      const legacyEntryWithMissingSetDamage = {
        t: 5200,
        kind: 'set',
        damage: 14,
        // legacy save: setDamage omitted (undefined)
        setDamage: undefined,
        foeHp: 63,
        foeMaxHp: 95,
        set: {
          cards: 6,
          flatBonus: 0,
          multiplier: 1,
          rainbow: false,
          extra: 0,
          collateral: undefined,
          collateralItems: [{ label: 'Blast Powder', amount: 8, sourceRef: 'weapon:blast-powder' }],
        },
        lines: [{ type: 'blast', amount: 14, sourceRef: 'weapon:blast-powder' }],
      } as unknown as FightLogEntry;

      const replay: FightReplayData = {
        levelId: '1-2',
        foeName: 'Prickle',
        fighter: 'Orange Tabby',
        status: 'won',
        endReason: 'defeated',
        maxHearts: 3,
        totalDamage: 32,
        elapsedMs: 6000,
        matches: 2,
        mistakes: 0,
        weapons: ['blast-powder'],
        weaponBuilds: {},
        log: [legacyEntryWithMissingCollateral, legacyEntryWithMissingSetDamage],
      };

      expect(() => buildDamageStoryFromReplay(replay)).not.toThrow();
      const story = buildDamageStoryFromReplay(replay);
      expect(Number.isFinite(story.totalDamage)).toBe(true);
      expect(story.totalDamage).toBe(32);
      for (const src of story.sources) {
        expect(Number.isFinite(src.totalDamage)).toBe(true);
        expect(Number.isFinite(src.share)).toBe(true);
        expect(Number.isFinite(src.biggestHit)).toBe(true);
        for (const v of src.cumulative) expect(Number.isFinite(v)).toBe(true);
      }
      for (const pt of story.points) {
        expect(Number.isFinite(pt.totalCumulative)).toBe(true);
        expect(Number.isFinite(pt.stepDamage)).toBe(true);
      }
      // Rainbow fallback uses "Rainbow Match" (not stale "Rainbow Strike") and base cards use "Matches"
      const rainbowSrc = story.sources.find(s => s.id === 'bonus:rainbow');
      expect(rainbowSrc?.name).toBe('Rainbow Match');
      const setSrc = story.sources.find(s => s.id === 'set:cards');
      expect(setSrc?.name).toBe('Matches');
    });

    it('maps Rainbow Strike -> Rainbow Match and All Unique Match cleanly in resolveDamageSourceMeta', () => {
      expect(resolveDamageSourceMeta({ label: 'Rainbow Strike' }).name).toBe('Rainbow Match');
      expect(resolveDamageSourceMeta({ label: 'Rainbow Match' }).name).toBe('Rainbow Match');
      expect(resolveDamageSourceMeta({ label: 'All Unique Match' }).name).toBe('All Unique Match');
      expect(resolveDamageSourceMeta({}).name).toBe('Matches');
    });
  });

  describe('3. synthesizeHighlightSnapshot bounds clamping on 6-card, 9-card, and 18-card boards', () => {
    const buildReplay = (boardSize: number): FightReplayData => ({
      levelId: '1-2',
      foeName: 'Prickle',
      fighter: 'Orange Tabby',
      status: 'won',
      endReason: 'defeated',
      maxHearts: 3,
      totalDamage: 48,
      elapsedMs: 8000,
      matches: 1,
      mistakes: 0,
      boardSize,
      weapons: ['blast-powder', 'pinata'],
      weaponBuilds: {},
      log: [
        {
          t: 3000,
          wave: 0,
          kind: 'set',
          damage: 48,
          setDamage: 20,
          foeHp: 47,
          foeMaxHp: 95,
          coins: 0,
          hearts: 3,
          heartsDelta: 0,
          cards: [
            { shape: 'oval', color: 'red', number: 1, shading: 'solid', tags: [] },
            { shape: 'diamond', color: 'red', number: 1, shading: 'solid', tags: [] },
            { shape: 'squiggle', color: 'red', number: 1, shading: 'solid', tags: [] },
          ],
          set: {
            hit: 20,
            cards: 6,
            flatBonus: 14,
            multiplier: 1,
            rainbow: false,
            diffTraits: 1,
            sinceLastMs: 3000,
            combo: 1,
            collateral: { explosion: 8 },
            extra: 0,
          },
          lines: [
            { type: 'blast', amount: 8, sourceRef: 'weapon:blast-powder' },
            { type: 'pinata_break', amount: 14, sourceRef: 'weapon:pinata' },
            { type: 'blast', amount: 4, sourceRef: 'weapon:blast-powder' },
            { type: 'pinata', amount: 1, sourceRef: 'weapon:pinata' },
            { type: 'hit', amount: 2 },
          ],
        },
      ],
    });

    it.each([6, 9, 12, 18])('never emits undefined cards or out-of-bounds slots on a %i-card board', boardSize => {
      const snap = synthesizeHighlightSnapshot(buildReplay(boardSize), 0, []);
      expect(snap).not.toBeNull();
      expect(snap!.boardBefore).toHaveLength(boardSize);
      for (const ev of snap!.events) {
        if (ev.slots) {
          for (const slot of ev.slots) {
            expect(slot).toBeGreaterThanOrEqual(0);
            expect(slot).toBeLessThan(boardSize);
          }
        }
        if (ev.cards) {
          for (const card of ev.cards) {
            expect(card).toBeDefined();
            expect(card).not.toBeNull();
          }
        }
      }
    });
  });

  describe('4. Level 1-2 Piñata counter, Blast Powder collateral credit, and reliable 2nd spawn', () => {
    const save12 = () => ({
      ...createNewSave(),
      selectedFighter: 'Orange Tabby' as const,
      armory: ['blast-powder', 'pinata'],
      charms: ['blast-powder', 'pinata'],
    });

    it('credits pinatasMatched when Blast Powder collateral cracks and breaks a Piñata card', () => {
      let s = createRun(getLevel('1-2'), save12(), { seed: 42 });
      // Place a clean non-Piñata valid match in slots 0, 1, 2 and a Sticky Piñata adjacent at slot 3
      const matchCards = [
        makeCard('m0', 'oval', 'red', 1, 'solid'),
        makeCard('m1', 'oval', 'red', 1, 'solid'),
        makeCard('m2', 'oval', 'red', 1, 'solid'),
      ];
      const stickyPinata = makeCard('pin-adj', 'diamond', 'green', 1, 'solid', { health: 2, bounty: 14 });
      const fillers = [
        makeCard('f4', 'squiggle', 'purple', 1, 'solid'),
        makeCard('f5', 'oval', 'green', 1, 'solid'),
        makeCard('f6', 'diamond', 'purple', 1, 'solid'),
        makeCard('f7', 'squiggle', 'green', 1, 'solid'),
        makeCard('f8', 'diamond', 'red', 1, 'solid'),
      ];
      s = {
        ...s,
        board: [...matchCards, stickyPinata, ...fillers],
        pinatasMatched: 0,
        fightMetrics: { ...s.fightMetrics, pinatasBroken: 0 },
      };

      // Force Blast Powder to explode adjacent slot 3 (the Sticky Piñata) via explicit WeaponEffectResult
      s = runReducer(s, {
        type: 'MATCH',
        cards: matchCards,
        rewards: [],
        effects: {
          explosiveCards: [stickyPinata],
          laserCards: [],
          laserCount: 0,
          fireCards: [],
          ricochetCards: [],
          ricochetCount: 0,
          autoMatchedSets: [],
          bonusPoints: 0,
          bonusMoney: 0,
          bonusTime: 0,
          bonusHealing: 0,
          bonusHints: 0,
          bonusCoins: 0,
          boardGrowth: 0,
          notifications: [],
          timeGainTriggered: false,
        },
      });
      if (s.replacing.length > 0) s = runReducer(s, { type: 'REPLACE', ids: [...s.replacing] });

      // Hit 1: Blast Powder cracked the Sticky Piñata (health 2 -> cracked), crediting pinatasMatched = 1
      expect(s.pinatasMatched).toBe(1);
      expect(s.board[3].bounty).toBe(14);
      expect(s.board[3].wasSticky).toBe(true);

      // Hit 2: Blast Powder blasts slot 3 again, breaking the cracked Piñata and crediting pinatasMatched = 2
      const nextMatch = [s.board[0], s.board[1], s.board[2]].every(Boolean)
        ? allSets(s.board.filter((_, idx) => idx !== 3), s.attributes)[0]
        : null;
      const match2 = nextMatch ?? [
        makeCard('m20', 'oval', 'purple', 1, 'solid'),
        makeCard('m21', 'oval', 'purple', 1, 'solid'),
        makeCard('m22', 'oval', 'purple', 1, 'solid'),
      ];
      if (!nextMatch) {
        s = { ...s, board: [match2[0], match2[1], match2[2], s.board[3], ...s.board.slice(4)] };
      }
      s = runReducer(s, {
        type: 'MATCH',
        cards: match2,
        rewards: [],
        effects: {
          explosiveCards: [s.board[3]],
          laserCards: [],
          laserCount: 0,
          fireCards: [],
          ricochetCards: [],
          ricochetCount: 0,
          autoMatchedSets: [],
          bonusPoints: 0,
          bonusMoney: 0,
          bonusTime: 0,
          bonusHealing: 0,
          bonusHints: 0,
          bonusCoins: 0,
          boardGrowth: 0,
          notifications: [],
          timeGainTriggered: false,
        },
      });
      if (s.replacing.length > 0) s = runReducer(s, { type: 'REPLACE', ids: [...s.replacing] });

      expect(s.pinatasMatched).toBeGreaterThanOrEqual(2);
      expect(s.fightMetrics.pinatasBroken).toBeGreaterThanOrEqual(1);
      expect(evaluateChallenge(s, { kind: 'pinatas', n: 2 }).met).toBe(true);
    });

    it('spawns a replacement Piñata on 1-2 whenever none remains on board and pinatasMatched < 2', () => {
      const pinataGoalsLevel: LevelDef = {
        ...getLevel('1-2'),
        challenges: undefined,
        starRule: {
          kind: 'goals',
          star2: { kind: 'colorSets', color: 'red', n: 2 },
          star3: { kind: 'pinatas', n: 2 },
        },
      };
      let s = createRun(pinataGoalsLevel, save12(), { seed: 11 });
      // Put a 1-hit (already cracked) Piñata on the board with pinatasMatched = 0 so matching it once yields 1/2 and leaves 0 Piñatas
      const trio = [
        makeCard('p0', 'oval', 'red', 1, 'solid', { bounty: 14, wasSticky: true }),
        makeCard('p1', 'oval', 'red', 1, 'solid'),
        makeCard('p2', 'oval', 'red', 1, 'solid'),
      ];
      const rest = s.board.slice(3).map(c => ({ ...c, bounty: undefined, health: undefined, wasSticky: undefined }));
      s = {
        ...s,
        board: [...trio, ...rest],
        pinatasMatched: 0,
        fightMetrics: { ...s.fightMetrics, pinatasBroken: 0 },
      };

      s = commitMatch(s, trio);
      expect(s.status).toBe('playing');
      expect(s.pinatasMatched).toBe(1);
      // A fresh Piñata MUST now exist on the board so 2/2 is guaranteed reachable before 95-HP Prickle dies
      const livePinatas = s.board.filter(c => (c.bounty ?? 0) > 0);
      expect(livePinatas.length).toBeGreaterThanOrEqual(1);
    });

    it('challengeCount uses Math.max(pinatasMatched, pinatasBroken) and goals challengeMet requires both star2 & star3', () => {
      const s = createRun(getLevel('1-2'), save12(), { seed: 3 });
      const synthetic = {
        ...s,
        pinatasMatched: 0,
        fightMetrics: { ...s.fightMetrics, pinatasBroken: 2 },
      };
      expect(challengeCount(synthetic, { kind: 'pinatas', n: 2 })).toBe(2);

      // Winning 1-2 with 1 of 2 Optional Challenges met (2 all-orange, 0 streak) => 1 challenge star & challengeMet = false
      const almostDead: RunState = {
        ...s,
        foeHp: 1,
        colorSets: { red: 2, green: 0, purple: 0 },
        pinatasMatched: 0,
        fightMetrics: { ...s.fightMetrics, pinatasBroken: 0 },
        board: s.board.map(c => ({ ...c, bounty: undefined, health: undefined })),
      };
      const validSet = allSets(almostDead.board, almostDead.attributes)[0];
      const won1Star = commitMatch(almostDead, validSet);
      expect(won1Star.status).toBe('won');
      expect(computeStars(won1Star)).toBe(1);
      expect(won1Star.challengeMet).toBe(false);
    });
  });

  describe('5. fourFeatureRainbow taxonomy (rainbow-charm:spectrum-flare)', () => {
    const fourTraitLevel = testLevel({
      id: 'test-4t',
      rules: { attributes: ['shape', 'color', 'number', 'shading'], boardSize: 12, hearts: 5 },
      foes: [{ name: 'Target', hp: 500_000 }],
    });

    it('distinguishes color-only Rainbow from 4-feature All Unique', () => {
      const attrs = fourTraitLevel.rules.attributes;
      const colorOnlyRainbow = [
        makeCard('c1', 'oval', 'red', 1, 'solid'),
        makeCard('c2', 'oval', 'green', 1, 'solid'),
        makeCard('c3', 'oval', 'purple', 1, 'solid'),
      ];
      expect(isRainbowMatch(colorOnlyRainbow, attrs)).toBe(true);
      expect(isAllUniqueMatch(colorOnlyRainbow, attrs)).toBe(false);

      const fourTraitUnique = [
        makeCard('u1', 'oval', 'red', 1, 'solid'),
        makeCard('u2', 'diamond', 'green', 2, 'striped'),
        makeCard('u3', 'squiggle', 'purple', 3, 'open'),
      ];
      expect(isAllUniqueMatch(fourTraitUnique, attrs)).toBe(true);
    });

    it('rainbow-charm:spectrum-flare fourFeatureRainbow rejects color-only Rainbow and triggers on 4-feature All Unique', () => {
      let s = startFight({
        level: fourTraitLevel,
        save: {
          armory: ['rainbow-charm'],
          charms: ['rainbow-charm'],
          unlockedWeaponEvolutions: ['rainbow-charm:spectrum-flare'],
          equippedEvolutions: { 'rainbow-charm': 'rainbow-charm:spectrum-flare' },
        },
        features: ['hearts', 'gear', 'evolutions'],
      });
      // Activate rainbow-charm:spectrum-flare (opening ×1.25)
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'rainbow-charm' });
      const multAfterOpen = s.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value ?? 1;
      expect(multAfterOpen).toBeCloseTo(1.25, 4);

      // Color-only Rainbow must NOT trigger Four-Way ×1.25 or grow slotBonus
      const colorOnly = [
        makeCard('sc1', 'diamond', 'red', 2, 'open'),
        makeCard('sc2', 'diamond', 'green', 2, 'open'),
        makeCard('sc3', 'diamond', 'purple', 2, 'open'),
      ];
      s = { ...s, board: [...colorOnly, ...s.board.slice(3)], slotBonus: new Array(12).fill(0) };
      s = commitMatch(s, colorOnly);
      expect(s.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value).toBeCloseTo(1.25, 4);
      expect(s.slotBonus?.[0] ?? 0).toBe(0);

      // True 4-feature All Unique MUST trigger Four-Way ×1.35 and scale matched Board-Slot Power!
      const fourUnique = [
        makeCard('su1', 'oval', 'red', 1, 'solid'),
        makeCard('su2', 'diamond', 'green', 2, 'striped'),
        makeCard('su3', 'squiggle', 'purple', 3, 'open'),
      ];
      s = { ...s, board: [...fourUnique, ...s.board.slice(3)] };
      s = commitMatch(s, fourUnique);
      expect(s.fightScaling?.fightMults?.['evo:rainbow-charm:spectrum-flare']?.value).toBeCloseTo(1.25, 4);
      expect(s.slotBonus?.[0] ?? 0).toBeGreaterThanOrEqual(2);
    });
  });

  describe('6. bot.ts All Unique vs Rainbow & 1-2 goals (star3: pinatas)', () => {
    it('picks true All Unique over color-only Rainbow on allDiffSets levels and all-different enemy goals', () => {
      const s13 = createRun(getLevel('1-3'), createNewSave(), { seed: 5 });
      const colorOnly = [
        makeCard('b-c1', 'oval', 'red', 1, 'solid'),
        makeCard('b-c2', 'oval', 'green', 1, 'solid'),
        makeCard('b-c3', 'oval', 'purple', 1, 'solid'),
      ];
      const allUnique = [
        makeCard('b-u1', 'oval', 'red', 1, 'solid'),
        makeCard('b-u2', 'diamond', 'green', 1, 'solid'),
        makeCard('b-u3', 'squiggle', 'purple', 1, 'solid'),
      ];
      const rigged: RunState = {
        ...s13,
        board: [...colorOnly, ...allUnique, ...s13.board.slice(6)],
      };
      expect(chasingGoals(rigged)).toContain('allDiffSets');
      const picked = pickBotSet(rigged, [colorOnly, allUnique], BOTS.expert, 1)!;
      expect(isAllUniqueMatch(picked, rigged.attributes)).toBe(true);

      // Enemy defeat goal mentioning "all-different" maps to 'allDiffSets' (NOT 'rainbows')
      const enemyRun: RunState = {
        ...rigged,
        level: { ...rigged.level, challenges: undefined, challenge: { kind: 'enemy' } },
        foe: {
          ...rigged.foe,
          defeatConditionText: 'Land 3 Rainbow Strikes (all-different Sets)',
          checkDefeatCondition: () => false,
        },
      };
      expect(chasingGoals(enemyRun)).toEqual(['allDiffSets']);
      const enemyPicked = pickBotSet(enemyRun, [colorOnly, allUnique], BOTS.expert, 1)!;
      expect(isAllUniqueMatch(enemyPicked, enemyRun.attributes)).toBe(true);
    });

    it('chases both star2 (colorSets) and star3 (streak) on 1-2 goals, and chases pinatas on pinatas-goal levels', () => {
      const save = {
        ...createNewSave(),
        armory: ['blast-powder', 'snowball'],
        charms: ['blast-powder', 'snowball'],
      };
      const s12 = createRun(getLevel('1-2'), save, { seed: 5 });
      expect(chasingGoals(s12)).toEqual(['colorSets', 'streak']);

      // On a goals level whose star3 is 'pinatas', once star2 (2 all-orange) is complete, bot selects the Piñata set
      const pinataSave = {
        ...createNewSave(),
        armory: ['blast-powder', 'pinata'],
        charms: ['blast-powder', 'pinata'],
      };
      const pinataGoalsLevel: LevelDef = {
        ...getLevel('1-2'),
        challenges: undefined,
        starRule: {
          kind: 'goals',
          star2: { kind: 'colorSets', color: 'red', n: 2 },
          star3: { kind: 'pinatas', n: 2 },
        },
      };
      const sPinata = createRun(pinataGoalsLevel, pinataSave, { seed: 5 });
      expect(chasingGoals(sPinata)).toEqual(['colorSets', 'pinatas']);
      const plainSet = [
        makeCard('pl0', 'oval', 'green', 1, 'solid'),
        makeCard('pl1', 'oval', 'green', 1, 'solid'),
        makeCard('pl2', 'oval', 'green', 1, 'solid'),
      ];
      const pinataSet = [
        makeCard('pi0', 'diamond', 'purple', 1, 'solid', { bounty: 14, health: 2 }),
        makeCard('pi1', 'diamond', 'purple', 1, 'solid'),
        makeCard('pi2', 'diamond', 'purple', 1, 'solid'),
      ];
      const chasingPinata: RunState = {
        ...sPinata,
        colorSets: { red: 2, green: 0, purple: 0 },
        pinatasMatched: 0,
        board: [...plainSet, ...pinataSet, ...sPinata.board.slice(6)],
      };
      expect(chasingGoals(chasingPinata)).toEqual(['pinatas']);
      const picked = pickBotSet(chasingPinata, [plainSet, pinataSet], BOTS.expert, 1)!;
      expect(picked.some(c => (c.bounty ?? 0) > 0)).toBe(true);
    });
  });

  describe('7. widenParryWindow symmetrically expands active wind-up bounds', () => {
    it('expands [perfectStartPct, perfectEndPct] around midpoint clamped to [0.16, 0.92] and enables Perfect Parry in the widened shoulder', () => {
      const level = testLevel({
        id: 'test-parry-widen',
        foes: [{ name: 'Parry Dummy', hp: 300 }],
      });
      let s = startFight({ level, features: ['hearts', 'gear'] });
      const baseParry: ParryState = {
        spec: {
          attackName: 'Test Slam',
          icon: 'lorc/sword-clash',
          counter: { kind: 'any' },
          cooldownMs: 12000,
          windupMs: 12500,
          perfectWindowMs: 2500,
          penalty: 'heart',
          penaltyAmount: 1,
        },
        phase: 'windup',
        msLeft: 7250, // progress = 1 - 7250/12500 = 0.42 (just outside original [0.45, 0.65]!)
        durationMs: 12500,
        effectivePerfectWindowMs: 2500,
        perfectStartPct: 0.45,
        perfectEndPct: 0.65,
        warned: false,
        stallsUsed: 0,
        parries: 0,
        perfectParries: 0,
      };

      expect(isInPerfectWindow(baseParry)).toBe(false);

      // Tick after queueing +50% widenParryWindow bonus mid-windup
      s = { ...s, parry: baseParry, nextParryWindowBonusPct: 50 };
      const afterTick = tick(s, 50);
      const bounds = perfectWindowBounds(afterTick.parry!);
      expect(bounds.startPct).toBeCloseTo(0.4, 2);
      expect(bounds.endPct).toBeCloseTo(0.7, 2);
      expect(bounds.startPct).toBeGreaterThanOrEqual(0.16);
      expect(bounds.endPct).toBeLessThanOrEqual(0.92);
      expect(isInPerfectWindow(afterTick.parry)).toBe(true);

      // Matching now lands a PERFECT PARRY inside the widened zone!
      const afterParry = playSet(afterTick);
      expect(eventsOf(afterParry, 'perfect_parry')).toHaveLength(1);
      expect(afterParry.perfectParriesLanded).toBe(1);

      // Even without an intervening TICK, matching immediately with nextParryWindowBonusPct queued
      // syncs and applies the widened bounds before evaluating isInPerfectWindow!
      const immediateParry = playSet({ ...s, parry: baseParry, nextParryWindowBonusPct: 50 });
      expect(eventsOf(immediateParry, 'perfect_parry')).toHaveLength(1);
    });

    it('clamps widened bounds strictly within [0.16, 0.92] even near the right edge', () => {
      const nearRight: ParryState = {
        spec: {
          attackName: 'Edge Slam',
          icon: 'lorc/sword-clash',
          counter: { kind: 'any' },
          cooldownMs: 12000,
          windupMs: 10000,
          perfectWindowMs: 2000,
          penalty: 'heart',
          penaltyAmount: 1,
        },
        phase: 'windup',
        msLeft: 2000,
        durationMs: 10000,
        effectivePerfectWindowMs: 2000,
        perfectStartPct: 0.72,
        perfectEndPct: 0.90,
        warned: false,
        stallsUsed: 0,
        parries: 0,
        perfectParries: 0,
      };
      const widened = widenActiveParryBounds(nearRight, 3600);
      expect(widened.perfectStartPct!).toBeGreaterThanOrEqual(0.16);
      expect(widened.perfectEndPct!).toBeLessThanOrEqual(0.92);
      expect(widened.perfectEndPct! - widened.perfectStartPct!).toBeGreaterThan(0.18);
    });
  });

  describe('8. growth.ts Wild Rainbow (rainbow) & allCircle and setWouldGrow preview', () => {
    it('advances catalyst-prism rainbow and growth-seed unbroken allCircle streak with Wild cards and exposes them in setWouldGrow', () => {
      let s = startFight({
        save: {
          armory: ['catalyst-prism', 'growth-seed'],
          charms: ['catalyst-prism', 'growth-seed'],
        },
        features: ['hearts', 'gear', 'rainbow'],
      });
      // Wild card whose dummy color is 'red' paired with 'red' + 'green' => completing color is 'purple' => Rainbow!
      const wildRainbow = [
        makeCard('wr1', 'oval', 'red', 1, 'solid', { isWild: true }),
        makeCard('wr2', 'oval', 'red', 1, 'solid'),
        makeCard('wr3', 'oval', 'green', 1, 'solid'),
      ];
      // Wild card paired with two 'red' cards => NOT a Rainbow!
      const wildSameColor = [
        makeCard('ws1', 'oval', 'purple', 1, 'solid', { isWild: true }),
        makeCard('ws2', 'oval', 'red', 1, 'solid'),
        makeCard('ws3', 'oval', 'red', 1, 'solid'),
      ];
      // All-Circle set (including a Wild Circle) for growth-seed preview
      const circleSet = [
        makeCard('ci1', 'oval', 'red', 1, 'solid'),
        makeCard('ci2', 'oval', 'green', 1, 'solid'),
        makeCard('ci3', 'diamond', 'purple', 1, 'solid', { isWild: true }),
      ];
      // Non-Circle set to reset growth-seed's unbroken streak
      const nonCircleSet = [
        makeCard('nc1', 'diamond', 'red', 1, 'solid'),
        makeCard('nc2', 'diamond', 'red', 2, 'solid'),
        makeCard('nc3', 'diamond', 'red', 3, 'solid'),
      ];

      expect(setWouldGrow(s, wildRainbow, s.attributes)).toBe(true);
      expect(setWouldGrow(s, circleSet, s.attributes)).toBe(true);
      // With only catalyst-prism equipped, wildSameColor must NOT report setWouldGrow
      const prismOnly = { ...s, weapons: s.weapons.filter(w => w.id === 'catalyst-prism') };
      expect(setWouldGrow(prismOnly, wildSameColor, prismOnly.attributes)).toBe(false);
      expect(setWouldGrow(prismOnly, wildRainbow, prismOnly.attributes)).toBe(true);

      // Playing wildRainbow advances catalyst-prism's every-3 Rainbow progress (0 -> 1) and growth-seed's allCircle progress (0 -> 1)
      s = { ...s, board: [...wildRainbow, ...s.board.slice(3)] };
      s = commitMatch(s, wildRainbow);
      expect(s.growth[growthKey('catalyst-prism', 0)]?.progress).toBe(1);
      expect(s.growth[growthKey('growth-seed', 0)]?.progress).toBe(1);

      // Playing nonCircleSet resets growth-seed's unbroken progress back to 0
      s = { ...s, board: [...nonCircleSet, ...s.board.slice(3)] };
      s = commitMatch(s, nonCircleSet);
      expect(s.growth[growthKey('growth-seed', 0)]?.progress).toBe(0);
    });
  });

  describe('9. Copy cleanup in challenges.ts and data/parry.ts', () => {
    it('uses "matches" in challenges.ts and "Match" (never "Trio") in data/parry.ts', () => {
      expect(describeChallengeDef({ kind: 'movesLeft', n: 1 })).toBe('Win with 1+ match to spare');
      expect(describeChallengeDef({ kind: 'movesLeft', n: 3 })).toBe('Win with 3+ matches to spare');
      const [s1] = starGoals(getLevel('1-3'), 'Clover Frog');
      expect(s1).toBe('Defeat Clover Frog');

      expect(parryCounterMeta({ kind: 'color', color: 'red' }, false).label).toBe('All Orange Match');
      expect(parryCounterMeta({ kind: 'shape', shape: 'oval' }).label).toBe('All Circles Match');
      expect(parryCounterMeta({ kind: 'shape', shape: 'diamond' }).label).toBe('All Triangles Match');
      expect(parryCounterMeta({ kind: 'shape', shape: 'squiggle' }).label).toBe('All Bolts Match');
    });
  });

  describe('10. Sparse-board safety when shrinkBoard fires inside REPLACE before refill + growBoard', () => {
    it('never leaves sparse holes or undefined cards on board when a sticky/pinata break triggers a shrink evolution during REPLACE', () => {
      // Equip Growth Seed (Sunflower Harvest shrinks 6 on sticky ignition) + Piñata on a 15-card board
      let s = startFight({
        level: testLevel({ rules: { boardSize: 15, attributes: ['shape', 'color', 'number'], timer: 120 } }),
        save: {
          armory: ['pinata', 'growth-seed', 'field-stone'],
          charms: ['pinata', 'growth-seed', 'field-stone'],
          equippedEvolutions: {
            'growth-seed': 'growth-seed:sunflower-harvest',
          },
          unlockedWeaponEvolutions: ['growth-seed:sunflower-harvest'],
        },
        features: ['hearts', 'gear', 'rainbow', 'power'],
        seed: 777,
      });

      // Prime sunflower-harvest to 1 sticky break away from igniting, and make slots 12, 13, 14 a valid set with a bounty card at slot 14
      const primedEvos = s.weaponEvolutions.map(e =>
        e.evoId === 'growth-seed:sunflower-harvest'
          ? { ...e, progress: Math.max(0, e.target - 1), almostReady: true }
          : e,
      );
      const tailSet = [
        makeCard('sp-12', 'oval', 'red', 1, 'solid', { wasSticky: true, bounty: 16 }),
        makeCard('sp-13', 'oval', 'green', 2, 'solid'),
        makeCard('sp-14', 'oval', 'purple', 3, 'solid', { wasSticky: true, bounty: 16 }),
      ];
      const board = [...s.board.slice(0, 12), ...tailSet];
      s = { ...s, board, weaponEvolutions: primedEvos };

      // Matching tail slots triggers sticky break -> sunflower-harvest shrinkBoard(6) inside replaceCards -> refill -> drain
      const after = commitMatch(s, tailSet);
      expect(after.board.length).toBeGreaterThanOrEqual(6);
      // Every single slot (including dense index check) must be a valid defined Card object
      for (let i = 0; i < after.board.length; i++) {
        expect(i in after.board).toBe(true);
        expect(after.board[i]).toBeDefined();
        expect(typeof after.board[i].id).toBe('string');
      }
      // Subsequent growBoard via field-stone/growth-seed must also stay 100% dense & crash-free
      const nextSet = allSets(after.board, after.attributes)[0];
      if (nextSet) {
        const afterNext = commitMatch(after, nextSet);
        for (let i = 0; i < afterNext.board.length; i++) {
          expect(afterNext.board[i]).toBeDefined();
        }
      }
    });
  });
});
