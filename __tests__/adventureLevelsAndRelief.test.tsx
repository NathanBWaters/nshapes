import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Card } from '@/types';
import { BIOMES } from '@/adventure/data/biomes';
import { FIGHTERS, FIGHTER_RESCUE_BADGES, ORANGE_TABBY_BASELINE } from '@/adventure/data/fighters';
import { createFoe, foeDisplay } from '@/adventure/data/foes';
import { FINALE_LEVEL_IDS, LEVELS, LONG_ROUNDS, MAX_EXTERNAL_PRESSURES, PRACTICE_LEVELS, externalPressuresOf, getFinaleBossLevel, getLevel, isFinaleLevel } from '@/adventure/data/levels';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { PARRY_RULES, effectiveParryCooldownMs, getParryArchetype, parryCounterMeta, parryPenaltyText, resolveParrySpec, type ParryArchetype } from '@/adventure/data/parry';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import {
  FRIENDLY_TAILWIND, LOSS_STREAK_ASSIST_STEPS, RETREAT_COIN_MIN_SETS, RETREAT_COIN_RETENTION,
  STUCK_NUDGE_LOSS_THRESHOLD, TAILWIND_LOSS_THRESHOLD, TAILWIND_STAR_CAP, applyTailwindStarCap,
  computeHiddenPurseDeposit, computeRetreatCoins, consecutiveLossesFor, isTailwindOffered,
  resolveRunReliefOptions, shouldEnableLossStreakNudge,
} from '@/adventure/data/relief';
import { validateCampaignHpCurve } from '@/adventure/balance/tuner';
import { describeChallenge } from '@/adventure/engine/challenges';
import { createRun } from '@/adventure/engine/run';
import { applyLevelResult, applyRetreatResult, createNewSave, createSaveBefore, setTailwindActive } from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import { battleRecord } from '@/adventure/history';
import { fightEventProps } from '@/analytics/fightEvent';
import LevelPreview from '@/adventure/components/LevelPreview';
import { createEnemy, getEnemyNames } from '@/utils/enemyFactory';
import { createGoldenMole } from '@/utils/enemies/tier1/goldenMole';
import { createSunnyGecko } from '@/utils/enemies/tier1/sunnyGecko';
import { createHydraHead } from '@/utils/enemies/tier4/theHydra';

jest.mock('@/components/fighters', () => {
  const { Text: T } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => <T>{character}</T> };
});
jest.mock('@/components/enemies', () => {
  const { Text: T } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: string | { name: string } }) => <T>{typeof enemy === 'string' ? enemy : enemy.name}</T> };
});
jest.mock('@/components/weapons', () => {
  const { Text: T } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <T>{weapon.name}</T> };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

const noop = () => {};
const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 44, bottom: 34, left: 0, right: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;
const makeBoard = (count = 12): Card[] => Array.from({ length: count }, (_, i) => ({ id: `card-${i}`, shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false }));

describe('[GP-07] 5 Foe Parry Archetypes & v0.1.173 Colorblind Preservation', () => {
  it('registers all 5 archetypes across campaign levels with instant explosive Counter tiers', () => {
    expect([PARRY_RULES.anyParryFlat, PARRY_RULES.counterParryFlat, PARRY_RULES.perfectParryFlat]).toEqual([10, 20, 30]);
    expect([PARRY_RULES.anyParryMult, PARRY_RULES.counterParryMult, PARRY_RULES.perfectParryMult]).toEqual([1.35, 1.65, 2.0]);
    const seen = new Set<ParryArchetype>();
    for (const level of LEVELS) { const a = getParryArchetype(level.id); if (a) seen.add(a); }
    expect(seen).toEqual(new Set<ParryArchetype>(['heavy', 'swarm', 'stalker', 'tactical', 'boss_enrage']));

    const hydraParry = resolveParrySpec(getLevel('5-5'))!;
    expect([hydraParry.bossEnrageDeltaMs, effectiveParryCooldownMs(hydraParry, 0.75), effectiveParryCooldownMs(hydraParry, 0.49)]).toEqual([2000, hydraParry.cooldownMs, hydraParry.cooldownMs - 2000]);
    expect([parryPenaltyText('heart', 2), parryPenaltyText('time', 4)]).toEqual(['Unparried: −2 ♥', 'Unparried: −4s']);
  });

  it('preserves v0.1.173 Circle/Triangle/Bolt × Orange/Blue/Purple colorblind parry meta', () => {
    expect([parryCounterMeta({ kind: 'shape', shape: 'oval' }).label, parryCounterMeta({ kind: 'shape', shape: 'diamond' }).label, parryCounterMeta({ kind: 'shape', shape: 'squiggle' }).label]).toEqual(['All Circles Match', 'All Triangles Match', 'All Bolts Match']);
    expect([parryCounterMeta({ kind: 'color', color: 'red' }, false).label, parryCounterMeta({ kind: 'color', color: 'green' }, false).label, parryCounterMeta({ kind: 'color', color: 'purple' }, false).label]).toEqual(['All Orange Match', 'All Blue Match', 'All Purple Match']);
    expect(parryCounterMeta({ kind: 'color', color: 'red' }, true).label).toContain('(O)');
    expect(parryCounterMeta({ kind: 'color', color: 'green' }, true).label).toContain('(B)');
    expect(parryCounterMeta({ kind: 'color', color: 'purple' }, true).label).toContain('(P)');
  });
});

describe('[GP-09] & [GP-17] Campaign Preservation, Pressure Cap, LONG_ROUNDS & HP Curve', () => {
  it('preserves all 61 campaign levels + 1-4D practice and enforces <= 2 external pressures (3 only on forked finale Overlords)', () => {
    expect(LEVELS).toHaveLength(61);
    expect(PRACTICE_LEVELS.map(l => l.id)).toEqual(['1-4D']);
    expect(MAX_EXTERNAL_PRESSURES).toBe(2);
    for (const level of LEVELS) expect(externalPressuresOf(level).length).toBeLessThanOrEqual(isFinaleLevel(level) ? 3 : MAX_EXTERNAL_PRESSURES);
    for (const finaleId of FINALE_LEVEL_IDS) expect(externalPressuresOf(getLevel(finaleId)).length).toBe(3);
  });

  it('scales LONG_ROUNDS to 2.5x (2x prior 1.25x runtime) with 2x moves on W2+ move levels and maintains a monotonic campaign HP curve', () => {
    expect(LONG_ROUNDS).toEqual({ fromWorldAfter: 'meadow', foeHp: 2.5, timer: 2.5, moves: 2.0 });
    const hpOf = (id: string) => getLevel(id).foes.reduce((s, f) => s + f.hp, 0);
    for (const [id, lo, hi] of [['1-10', 1_500, 6_000], ['2-10', 12_000, 50_000], ['3-10', 30_000, 120_000]] as const) {
      expect(hpOf(id)).toBeGreaterThanOrEqual(lo);
      expect(hpOf(id)).toBeLessThanOrEqual(hi);
    }
    expect(getLevel('4-11').rules.timer).toBeGreaterThanOrEqual(300);
    expect(getLevel('4-11').rules.timer).toBeLessThanOrEqual(400);
    for (const finaleId of FINALE_LEVEL_IDS) {
      expect(getLevel(finaleId).rules.timer).toBeGreaterThanOrEqual(320);
      expect(getLevel(finaleId).rules.timer).toBeLessThanOrEqual(440);
      expect(hpOf(finaleId)).toBeGreaterThanOrEqual(200_000);
    }
    for (const l of LEVELS) {
      if (Number(l.id.split('-')[0]) >= 2 && !l.isBoss && typeof l.rules.timer === 'number') {
        expect(l.rules.timer).toBeGreaterThanOrEqual(160);
        expect(l.rules.timer).toBeLessThanOrEqual(l.branchOf ? 360 : 230);
      }
    }
    expect(getLevel('4-2E').rules.moves).toBe(28);
    expect(validateCampaignHpCurve(LEVELS).violations).toEqual([]);
  });

  it('has ZERO legacy target-score / Achieve minimum copy on any campaign level challenge', () => {
    for (const level of LEVELS) {
      const text = describeChallenge(level).toLowerCase();
      for (const banned of ['target score', 'achieve minimum', 'beat target']) expect(text).not.toContain(banned);
    }
  });

  it('eliminates instantDeath across every registered enemy in favor of telegraphed Heavy Slams', () => {
    const board = makeBoard(12);
    for (const name of getEnemyNames()) {
      const enemy = createEnemy(name);
      enemy.onRoundStart(board);
      expect({ name, instantDeath: enemy.onTick(60000, board).instantDeath }).toEqual({ name, instantDeath: false });
    }
  });
});

describe('[GP-14] Beginner Fighter Buff & Golden Rescue Key #1 Placement', () => {
  it('buffs Orange Tabby baseline tuning and moves key-1 forward to 1-4 <-> 1-5', () => {
    expect([ORANGE_TABBY_BASELINE.wave1PounceShield, ORANGE_TABBY_BASELINE.scrappyBase, PASSIVE_TUNING.scrappy['scrappy.base'], PASSIVE_TUNING.scrappy['scrappy.perHeart'], PASSIVE_TUNING.nine_lives['nineLives.waveShield']]).toEqual([1, 4, 4, 3, 1]);
    expect(FIGHTERS.find(f => f.name === 'Orange Tabby')?.blurb.toLowerCase()).toContain('wave-1 shield');
    expect(Object.keys(FIGHTER_RESCUE_BADGES)).toHaveLength(14);
    expect(MAP_KEYS[0]).toMatchObject({ id: 'key-1', afterLevel: '1-4', beforeLevel: '1-5', location: 'Sunny Meadow Glade' });
  });
});

describe('[GP-16] World 1 Early Foe Flair & Hydra 3-Head Phases', () => {
  it('1-4 Boom Practice uses joyful sparring Flip-Blink (saving Face-Down for W2 Lights Out), while Sunny Gecko unit flips 1 card every 3 Sets', () => {
    expect(getLevel('1-4').foes[0]).toMatchObject({ name: 'Flip-Blink', alienSlug: 'flip-blink' });
    expect(getLevel('1-4').foes[0].enemy).toBeUndefined();
    const gecko = createSunnyGecko(), board = makeBoard(12);
    gecko.onRoundStart(board);
    gecko.onValidMatch(board.slice(0, 3), board);
    gecko.onValidMatch(board.slice(0, 3), board);
    expect(gecko.onTick(500, board).cardModifications).toHaveLength(0);
    gecko.onValidMatch(board.slice(0, 3), board);
    const hop = gecko.onTick(100, board);
    expect(hop.cardModifications).toHaveLength(1);
    expect(hop.cardModifications[0].changes.isFaceDown).toBe(true);
    const hiddenId = hop.cardModifications[0].cardId;
    const withHidden = board.map(c => (c.id === hiddenId ? { ...c, isFaceDown: true } : c));
    expect(gecko.onTick(5000, withHidden).cardsToFlip ?? []).toEqual([]);
    expect(gecko.onValidMatch(withHidden.slice(0, 3), withHidden).cardsToFlip).toContain(hiddenId);
  });

  it('Bling-Digger (1-8) keeps a gleaming +15/+20/+25 Gold card on the board and replaces it once cleared', () => {
    expect(getLevel('1-8').foes[0].enemy).toBe('Bling-Digger');
    const mole = createGoldenMole(), board = makeBoard(12);
    const seq = [0.1, 0.0, 0.5, 0.9];
    let idx = 0;
    const rng = () => seq[idx++ % seq.length];
    const start = mole.onRoundStart(board, rng);
    expect(start.cardModifications).toHaveLength(1);
    expect([15, 20, 25]).toContain(start.cardModifications[0].changes.bonusMoney);
    const goldId = start.cardModifications[0].cardId;
    const goldVal = start.cardModifications[0].changes.bonusMoney!;
    expect(mole.onTick(1000, board.map(c => (c.id === goldId ? { ...c, bonusMoney: goldVal } : c)), rng).cardModifications).toHaveLength(0);
    const respawn = mole.onTick(1000, board.filter(c => c.id !== goldId), rng);
    expect(respawn.cardModifications).toHaveLength(1);
    expect([15, 20, 25]).toContain(respawn.cardModifications[0].changes.bonusMoney);
  });

  it('5-5 builds 3 distinct Nebula Tri-Hydra Head phases while defaulting 5-5 headline to All the Brains', () => {
    expect(getLevel('5-5').foes[0].enemy).toBe('All the Brains');
    const finale = getFinaleBossLevel('nebula-tri-hydra');
    expect(finale.foes).toHaveLength(3);
    expect(finale.foes.every(f => f.enemy === 'Nebula Tri-Hydra')).toBe(true);
    expect(finale.foes.map(f => f.hydraPhase)).toEqual([1, 2, 3]);
    expect(finale.foes.map(f => createFoe(f).foe.description)).toEqual([1, 2, 3].map(n => createHydraHead(n as 1 | 2 | 3).description));
    expect(foeDisplay(finale.foes[0]).name).toBe('Nebula Tri-Hydra');
    expect(foeDisplay(finale.foes[1]).ability).not.toBe(foeDisplay(finale.foes[0]).ability);
  });
});

describe('[GP-18] Softened Star Gates, Friendly Tailwind, Hidden Purse & Retreat Coins', () => {
  it('sets Optional Challenge biome star gates to 0 / 8 / 25 / 58 / 105', () => {
    expect(BIOMES.map(b => b.starGate)).toEqual([0, 8, 25, 58, 105]);
  });

  it('tracks consecutive losses, offers strengthened Friendly Tailwind at >=2 losses, clears Main Objective with 0 Optional Challenge stars, and keeps World 3-5 auto-assist completely off', () => {
    expect([TAILWIND_LOSS_THRESHOLD, TAILWIND_STAR_CAP, STUCK_NUDGE_LOSS_THRESHOLD, LOSS_STREAK_ASSIST_STEPS]).toEqual([2, 0, 3, []]);
    const level32 = getLevel('3-2'), level15 = getLevel('1-5');
    let save = createSaveBefore('3-2');
    expect(isTailwindOffered(level32, save)).toBe(false);

    save = applyLevelResult(save, level32, 0, 10).save;
    expect([consecutiveLossesFor(save, '3-2'), isTailwindOffered(level32, save)]).toEqual([1, false]);
    save = applyLevelResult(save, level32, 0, 10).save;
    expect([consecutiveLossesFor(save, '3-2'), isTailwindOffered(level32, save), shouldEnableLossStreakNudge(level32, save)]).toEqual([2, true, false]);
    save = applyLevelResult(save, level32, 0, 10).save;
    expect([consecutiveLossesFor(save, '3-2'), shouldEnableLossStreakNudge(level32, save), shouldEnableLossStreakNudge(level15, { consecutiveLosses: { '1-5': 4 } })]).toEqual([3, false, false]);

    save = setTailwindActive(save, true);
    const relief = resolveRunReliefOptions(level32, save);
    expect([relief.tailwindActive, relief.extraHearts, relief.timerScale, relief.foeHpScale, relief.parryWindupScale, relief.starCap]).toEqual([true, FRIENDLY_TAILWIND.extraHearts, FRIENDLY_TAILWIND.timerScale, FRIENDLY_TAILWIND.foeHpScale, FRIENDLY_TAILWIND.parryWindupScale, TAILWIND_STAR_CAP]);
    expect([applyTailwindStarCap(3, true), applyTailwindStarCap(3, false)]).toEqual([0, 3]);

    const winRes = applyLevelResult(save, level32, 3, 20, undefined, { tailwindActive: true, cleared: true });
    expect([winRes.tailwindActive, winRes.cleared, winRes.save.stars['3-2'] ?? 0, consecutiveLossesFor(winRes.save, '3-2'), winRes.save.tailwindActive]).toEqual([true, true, 0, 0, false]);
    expect(winRes.save.clearedLevels).toContain('3-2');
  });

  it('banks pre-1-3 defeat coins into hiddenPurse (5-10c) and bursts them open when 1-3 unlocks coins & Workshop', () => {
    expect([computeHiddenPurseDeposit(0, 1), computeHiddenPurseDeposit(10, 0)]).toEqual([5, 10]);
    let save = createSaveBefore('1-3');
    expect([save.coinsUnlocked, save.workshopUnlocked]).toEqual([false, false]);

    const loss1 = applyLevelResult(save, getLevel('1-3'), 0, 0, { ...createRun(getLevel('1-3'), save, { seed: 1 }), matches: 4, foeHp: 20, foeMaxHp: 40 });
    expect(loss1.hiddenPurseDeposited).toBeGreaterThanOrEqual(5);
    expect(loss1.hiddenPurseDeposited).toBeLessThanOrEqual(10);
    save = loss1.save;

    const loss2 = applyLevelResult(save, getLevel('1-3'), 0, 0, { ...createRun(getLevel('1-3'), save, { seed: 2 }), matches: 8, foeHp: 4, foeMaxHp: 40 });
    expect(loss2.hiddenPurseDeposited).toBeGreaterThanOrEqual(5);
    save = loss2.save;
    const banked = save.hiddenPurse ?? 0;
    expect(banked).toBeGreaterThanOrEqual(10);

    const coinsBefore = save.coins;
    const unlockRes = applyLevelResult(save, getLevel('1-3'), 1, 20);
    expect([unlockRes.save.coinsUnlocked, unlockRes.save.workshopUnlocked, unlockRes.hiddenPurseBurst, unlockRes.save.hiddenPurse]).toEqual([true, true, banked, 0]);
    expect(unlockRes.save.coins).toBeGreaterThanOrEqual(coinsBefore + 20 + banked);
  });

  it('retains 50% of earned coins on retreat when >= 5 Sets were found (0% below 5 Sets)', () => {
    expect([RETREAT_COIN_MIN_SETS, RETREAT_COIN_RETENTION, computeRetreatCoins(4, 40, true), computeRetreatCoins(5, 40, true), computeRetreatCoins(6, 40, false)]).toEqual([5, 0.5, 0, 20, 0]);
    const save = { ...createSaveBefore('2-3'), coins: 100 };
    const early = applyRetreatResult(save, getLevel('2-3'), { matches: 4, coins: 40 });
    expect([early.coinsRetained, early.save.coins]).toEqual([0, 100]);
    const deep = applyRetreatResult(save, getLevel('2-3'), { matches: 6, coins: 41 });
    expect([deep.coinsRetained, deep.save.coins]).toEqual([20, 120]);
  });

  it('safely strips retired cauldronWager from legacy saves on hydration and emits clean telemetry', () => {
    const legacyRaw = {
      ...createNewSave(),
      consecutiveLosses: { '3-2': 3, bad: -2 },
      hiddenPurse: 14,
      cauldronWager: 2,
      tailwindActive: true,
    };
    const hydrated = hydrateAdventureSave(legacyRaw)!;
    expect(hydrated).not.toBeNull();
    expect([hydrated.consecutiveLosses, hydrated.hiddenPurse, hydrated.tailwindActive]).toEqual([{ '3-2': 3 }, 14, true]);
    expect('cauldronWager' in hydrated).toBe(false);
    expect(hydrateAdventureSave(hydrated)).toEqual(hydrated);

    const w2Save = { ...createSaveBefore('2-4'), coins: 200 };
    const lvl24 = getLevel('2-4'), run = createRun(lvl24, w2Save, { seed: 42 });
    const props = fightEventProps(lvl24, run, battleRecord(lvl24, run, { at: 1000, stars: 2, coins: 0 }), { save: w2Save, recording: { format: 1 as const, seed: 42, actions: [] } }, { tailwindActive: true });
    expect(props.tailwindActive).toBe(true);
    expect('cauldronWager' in props).toBe(false);
  });

  it('renders Friendly Tailwind toggle and never renders Starfall Cauldron on World 2+ LevelPreview stages', () => {
    const w2Rich = { ...createSaveBefore('2-4'), coins: 500, coinsUnlocked: true };
    const w2View = render(wrap(<LevelPreview level={getLevel('2-4')} save={w2Rich} onClose={noop} onPlay={noop} onSelectFighter={noop} onSelectCharm={noop} onShowMechanic={noop} />));
    expect(w2View.queryByTestId('preview-cauldron')).toBeNull();
    expect(w2View.queryByTestId('preview-wager-1')).toBeNull();
    expect(w2View.queryByTestId('preview-wager-2')).toBeNull();
    w2View.unmount();

    const save = { ...createSaveBefore('3-2'), coins: 200, consecutiveLosses: { '3-2': 3 }, tailwindActive: false };
    const onToggleTailwind = jest.fn();
    const view = render(wrap(<LevelPreview level={getLevel('3-2')} save={save} onClose={noop} onPlay={noop} onSelectFighter={noop} onSelectCharm={noop} onShowMechanic={noop} onToggleTailwind={onToggleTailwind} />));
    expect(view.getByTestId('preview-tailwind-card')).toBeTruthy();
    expect(view.queryByTestId('preview-stuck-nudge')).toBeNull();
    expect(view.queryByTestId('preview-cauldron')).toBeNull();
    fireEvent.press(view.getByTestId('preview-tailwind-toggle'));
    expect(onToggleTailwind).toHaveBeenCalledWith(true);
    view.unmount();

    const freshW3 = { ...createSaveBefore('3-2'), coins: 200, consecutiveLosses: {}, tailwindActive: false };
    const freshView = render(wrap(<LevelPreview level={getLevel('3-2')} save={freshW3} onClose={noop} onPlay={noop} onSelectFighter={noop} onSelectCharm={noop} onShowMechanic={noop} />));
    expect(freshView.queryByTestId('preview-stuck-nudge')).toBeNull();
  });
});
