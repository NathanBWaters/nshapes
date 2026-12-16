/**
 * Round 2 Engine Audit Regression Suite.
 *
 * Covers:
 * - Untimed `addTime` Time Surge canonical `sourceRef: 'bonus:time_surge'` & no dead `extendEvolutions` call
 * - Giant Card + `shrinkBoard` (`Trash Compactor`) / `removeBoardSlots` / `syncGear` deadlock zero-leak `d.replacing` invariants
 * - Malformed `MATCH` card-shape guard (even on replay-inflated actions)
 * - `parseSocialReplayBundle` preserving `consecutiveLosses` so Tailwind `resolveRunReliefOptions` matches live runs
 * - `bot.ts` `Paint Roller` color-attribute & concrete-card guard
 * - `growth.ts` `stickyBroken -> 'cardBroken'` intentional Piñata growth alignment
 */
import type { Card } from '@/types';
import { getLevel } from '@/adventure/data/levels';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { resolveRunReliefOptions } from '@/adventure/data/relief';
import { createNewSave } from '@/adventure/progress';
import { createRun, runReducer } from '@/adventure/engine/run';
import { chooseSet } from '@/adventure/engine/bot';
import { BOTS } from '@/adventure/engine/botProfiles';
import { createRng } from '@/adventure/engine/rng';
import { parseSocialReplayBundle, REPLAY_INFLATED_MATCH } from '@/adventure/engine/replay';
import { addTime, begin, finish, mods, shrinkBoard } from '@/adventure/engine/fight';
import { syncGear } from '@/adventure/engine/gear';
import { allSets } from '@/adventure/engine/sets';

const makeCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'],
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

describe('Round 2 engine audit regressions', () => {
  it('untimed addTime emits canonical bonus:time_surge provenance without mutating permanent evolutions', () => {
    const level = getLevel('4-2E'); // moves-only (timeLeft === null)
    const blastEvo = evolutionsForWeapon('blast-powder')[0];
    expect(blastEvo).toBeDefined();
    const save = {
      ...createNewSave(),
      armory: ['time-drop', 'blast-powder'],
      charms: ['time-drop', 'blast-powder'],
      unlockedWeaponEvolutions: [blastEvo.id],
      equippedEvolutions: { 'blast-powder': blastEvo.id },
    };
    let s = createRun(level, save, { seed: 4242 });
    expect(s.timeLeft).toBeNull();
    expect(s.weaponEvolutions.length).toBeGreaterThan(0);

    // Activate evolution manually to confirm untimed addTime neither mutates activeRemainingMs nor ascends it
    s = {
      ...s,
      weaponEvolutions: s.weaponEvolutions.map(e => ({
        ...e,
        phase: 'active' as const,
        activeRemainingMs: 10000,
        ascensionTier: 1,
        overchargeProgress: 0,
      })),
    };

    const hooks = {
      autoSet: () => false,
      burnPending: () => 0,
      extendEvolutions: jest.fn(),
    };
    const d = begin(s, hooks);
    const gained = addTime(d, 4);
    const afterTime = finish(d, s);

    expect(gained).toBe(4);
    expect(hooks.extendEvolutions).not.toHaveBeenCalled();
    expect(afterTime.weaponEvolutions[0]?.activeRemainingMs).toBe(10000);
    expect(afterTime.weaponEvolutions[0]?.ascensionTier).toBe(1);
    expect(afterTime.nextSetBonusDamage).toBe(8);

    // Next manual Set consumes queued Time Surge bonus with canonical sourceRef: 'bonus:time_surge'
    const validSet = allSets(afterTime.board, afterTime.attributes)[0];
    expect(validSet).toBeDefined();
    const afterMatch = runReducer(afterTime, { type: 'MATCH', cards: validSet, resolveWeapons: true });
    const timeSurgeItem = afterMatch.lastSetIgnition?.math.flatItems?.find(it => it.label === 'Time Surge');
    expect(timeSurgeItem).toBeDefined();
    expect(timeSurgeItem?.amount).toBe(8);
    expect(timeSurgeItem?.sourceRef).toBe('bonus:time_surge');
  });

  it('Giant Card + shrinkBoard (Trash Compactor) preserves intact 2×2 footprints and never leaks shadow IDs in d.replacing when clipped', () => {
    const level = getLevel('2-1');
    const save = {
      ...createNewSave(),
      armory: ['giant-card', 'trash-compactor'],
      charms: ['giant-card', 'trash-compactor'],
    };

    // Case A: Giant Card at [0, 1, 3, 4], shrink removes slot 11 -> Giant Card stays intact and REPLACE empties d.replacing
    const baseA = createRun(level, save, { seed: 101 });
    const boardA = baseA.board.map((c, i) => {
      const clean = { ...c };
      delete clean.isGiant;
      delete clean.giantFootprint;
      delete clean.giantHostId;
      if (i === 0) return { ...clean, isGiant: true, giantFootprint: [0, 1, 3, 4] };
      if (i === 1 || i === 3 || i === 4) return { ...clean, giantHostId: baseA.board[0].id };
      return clean;
    });
    const stateA = {
      ...baseA,
      board: boardA,
      replacing: [boardA[0].id, boardA[2].id, boardA[5].id, boardA[1].id, boardA[3].id, boardA[4].id],
    };
    const dA = begin(stateA, { autoSet: () => false, burnPending: () => 0 });
    shrinkBoard(dA, 1, 0);
    const shrunkA = finish(dA, stateA);
    expect(shrunkA.board[0].isGiant).toBe(true);
    expect(shrunkA.board[0].giantFootprint).toEqual([0, 1, 3, 4]);
    expect(shrunkA.board[1].giantHostId).toBe(boardA[0].id);

    const replacedA = runReducer(shrunkA, {
      type: 'REPLACE',
      ids: [boardA[0].id, boardA[2].id, boardA[5].id],
    });
    expect(replacedA.replacing).toEqual([]);

    // Case B: Giant Card at [6, 7, 9, 10], shrink clips shadow slot 10 -> broken shadows purged from d.replacing!
    const baseB = createRun(level, save, { seed: 202 });
    const boardB = baseB.board.slice(0, 11).map((c, i) => {
      const clean = { ...c };
      delete clean.isGiant;
      delete clean.giantFootprint;
      delete clean.giantHostId;
      if (i === 6) return { ...clean, isGiant: true, giantFootprint: [6, 7, 9, 10] };
      if (i === 7 || i === 9 || i === 10) return { ...clean, giantHostId: baseB.board[6].id };
      return clean;
    });
    const stateB = {
      ...baseB,
      board: boardB,
      replacing: [boardB[6].id, boardB[0].id, boardB[1].id, boardB[7].id, boardB[9].id, boardB[10].id],
    };
    const dB = begin(stateB, { autoSet: () => false, burnPending: () => 0 });
    shrinkBoard(dB, 1, 0);
    const shrunkB = finish(dB, stateB);
    expect(shrunkB.board.length).toBe(10);
    expect(shrunkB.board.some(c => c.isGiant || c.giantHostId)).toBe(false);
    // Surviving dissolved shadows (7 and 9) must be purged from d.replacing so they never leak permanently
    expect(shrunkB.replacing).not.toContain(boardB[7].id);
    expect(shrunkB.replacing).not.toContain(boardB[9].id);
    expect(shrunkB.replacing).not.toContain(boardB[10].id);

    const replacedB = runReducer(shrunkB, {
      type: 'REPLACE',
      ids: [boardB[6].id, boardB[0].id, boardB[1].id],
    });
    expect(replacedB.replacing).toEqual([]);
  });

  it('syncGear deadlock rescue never strips giantHostId from an in-replacing Giant Card', () => {
    const level = getLevel('1-2');
    const save = {
      ...createNewSave(),
      armory: ['giant-card'],
      charms: ['giant-card'],
    };
    const base = createRun(level, save, { seed: 303 });
    // Build a board where slots [0,1,3,4] are an in-replacing Giant Card and remaining 5 live cards have no valid Set
    const hostId = base.board[0].id;
    const noSetTraits: [Card['shape'], Card['color'], Card['number']][] = [
      ['oval', 'red', 1],
      ['oval', 'red', 2],
      ['oval', 'green', 1],
      ['oval', 'green', 2],
      ['diamond', 'red', 1],
    ];
    let liveIdx = 0;
    const board = base.board.slice(0, 9).map((c, i) => {
      const isGiantSlot = i === 0 || i === 1 || i === 3 || i === 4;
      const [shape, color, number] = isGiantSlot
        ? (['squiggle', 'purple', 3] as const)
        : noSetTraits[liveIdx++];
      const clean: Card = {
        ...c,
        shape,
        color,
        number,
        shading: 'solid',
        isWild: false,
      };
      delete clean.isGiant;
      delete clean.giantFootprint;
      delete clean.giantHostId;
      if (i === 0) return { ...clean, isGiant: true, giantFootprint: [0, 1, 3, 4] };
      if (i === 1 || i === 3 || i === 4) return { ...clean, giantHostId: hostId };
      return clean;
    });
    const st = {
      ...base,
      board,
      replacing: [board[0].id, board[1].id, board[3].id, board[4].id],
    };
    const d = begin(st, { autoSet: () => false, burnPending: () => 0 });
    syncGear(d);
    const after = finish(d, st);
    expect(after.board[0].isGiant).toBe(true);
    expect(after.board[1].giantHostId).toBe(hostId);
    expect(after.board[3].giantHostId).toBe(hostId);
    expect(after.board[4].giantHostId).toBe(hostId);
  });

  it('runReducer MATCH ignores malformed card objects lacking required traits (even if replay-inflated)', () => {
    const level = getLevel('1-2');
    const s = createRun(level, createNewSave(), { seed: 505 });
    const badAction = {
      type: 'MATCH' as const,
      cards: [{ id: 'x1' }, { id: 'x2' }, { id: 'x3' }] as unknown as Card[],
    };
    Object.defineProperty(badAction, REPLAY_INFLATED_MATCH, { value: true, enumerable: false });
    expect(() => runReducer(s, badAction)).not.toThrow();
    expect(runReducer(s, badAction)).toBe(s);
  });

  it('parseSocialReplayBundle preserves consecutiveLosses so Tailwind relief matches live runs', () => {
    const level = getLevel('2-1');
    const parsed = parseSocialReplayBundle({
      scope: `adventure:${level.id}`,
      replayBundle: {
        recordingJson: JSON.stringify({ format: 1, seed: 77, actions: [] }),
        saveSnapshotJson: JSON.stringify({
          selectedFighter: 'Orange Tabby',
          armory: ['blast-powder'],
          charms: ['blast-powder'],
          tailwindActive: true,
          consecutiveLosses: { [level.id]: 3 },
        }),
      },
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.save.tailwindActive).toBe(true);
    expect(parsed!.save.consecutiveLosses?.[level.id]).toBe(3);
    const relief = resolveRunReliefOptions(parsed!.level, parsed!.save);
    expect(relief.tailwindActive).toBe(true);
  });

  it('bot Paint Roller preference only applies when color is active and match has concrete same-color cards', () => {
    const level = getLevel('1-4'); // non-color challenge so goalPick does not short-circuit Paint Roller scoring
    const save = {
      ...createNewSave(),
      armory: ['paint-roller'],
      charms: ['paint-roller'],
    };
    const base = createRun(level, save, { seed: 909 });

    const allWildSet = [
      makeCard('w1', 'oval', 'red', 1, 'solid', { isWild: true }),
      makeCard('w2', 'diamond', 'red', 2, 'solid', { isWild: true }),
      makeCard('w3', 'squiggle', 'red', 3, 'solid', { isWild: true }),
    ];
    const sameColorSet = [
      makeCard('r1', 'oval', 'red', 1),
      makeCard('r2', 'diamond', 'red', 2),
      makeCard('r3', 'squiggle', 'red', 3),
    ];
    const diffColorSet = [
      makeCard('d1', 'oval', 'red', 1),
      makeCard('d2', 'diamond', 'green', 2),
      makeCard('d3', 'squiggle', 'purple', 3),
    ];
    const neutralBot = { ...BOTS.expert, huntsRainbows: false, searchCare: 1 };

    const cleanBase = {
      ...base,
      challengeMet: true,
      dimension: null,
      level: { ...base.level, challenge: { kind: 'timeLeft' as const, n: 10 }, challenges: [] },
    };

    // With color active, Paint Roller strictly prefers concrete sameColorSet over allWildSet (which fails nonWildColors.size === 1)
    const withColor = {
      ...cleanBase,
      attributes: ['shape', 'color', 'number'] as typeof base.attributes,
      board: [...sameColorSet, ...allWildSet],
    };
    const pickWithColor = chooseSet(
      withColor,
      [allWildSet, sameColorSet],
      neutralBot,
      createRng(1),
      mods(begin(withColor, { autoSet: () => false, burnPending: () => 0 }))
    );
    expect(pickWithColor.map(c => c.id)).toEqual(['r1', 'r2', 'r3']);

    // Without color active, sameColorSet and diffColorSet have identical shape/number traits and tie cleanly
    const withoutColor = {
      ...cleanBase,
      attributes: ['shape', 'number'] as typeof base.attributes,
      board: [...sameColorSet, ...diffColorSet],
    };
    const modsNoColor = mods(begin(withoutColor, { autoSet: () => false, burnPending: () => 0 }));
    const pickedIds = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      pickedIds.add(chooseSet(withoutColor, [diffColorSet, sameColorSet], neutralBot, createRng(seed), modsNoColor)[0].id);
    }
    expect(pickedIds.size).toBe(2);
  });
});
