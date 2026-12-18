import fs from 'fs';
import { getLevel } from '../src/adventure/data/levels';
import { createNewSave } from '../src/adventure/progress';
import { FightRecorder } from '../src/adventure/engine/replay';
import { createRun, runReducer, type RunAction } from '../src/adventure/engine/run';
import { allSets, isRainbowMatch } from '../src/adventure/engine/sets';
import { SPIRE_FIGHT_FEATURES, buildSpireWeaponBuilds } from '../src/spire/engine/bridge';
import type { AdventureSave, LevelDef, RunState } from '../src/adventure/types';
import { FX_BUDGET, FX_TIMING } from '../src/adventure/fx/script';
import {
  analyzeMatchForDirector, DIRECTOR_FX_BUDGET, DIRECTOR_FX_TIMING, type DirectorRenderRequest,
} from '../src/director';

const JARED_FIXTURE_PATH =
  '/Users/nathan/.gemini/antigravity/brain/0bb5bd45-4f0c-46f1-bea5-9429e7d1559c/scratch/jared_second_to_last_replay.json';

function recordDeterministicAdventureFight() {
  const level = getLevel('1-6');
  const equippedEvolutions = {
    'echo-stone': 'echo-stone:lullaby-chime',
    'blast-powder': 'blast-powder:cluster-charge',
    'rainbow-charm': 'rainbow-charm:prism-beam',
  };
  const save: AdventureSave = {
    ...createNewSave(), selectedFighter: 'Axolotl', unlockedFighters: ['Orange Tabby', 'Axolotl'],
    armory: ['echo-stone', 'blast-powder', 'rainbow-charm', 'seeker-lens'],
    charms: ['echo-stone', 'blast-powder', 'rainbow-charm'], equippedEvolutions,
    unlockedWeaponEvolutions: Object.values(equippedEvolutions),
    stars: { '1-1': 3, '1-2': 3, '1-3': 3, '1-4': 3, '1-5': 3 },
  };
  const seed = 424242;
  const recorder = new FightRecorder(seed);
  let state = createRun(level, save, { seed });
  const dispatch = (action: RunAction, picks?: readonly number[]) => {
    recorder.record(action, state, picks ? { pickOffsetsMs: picks } : undefined);
    state = runReducer(state, action);
  };

  let expectedMatches = 0;
  let expectedHints = 0;
  if (state.stats.hints > 0 && state.features.has('hints')) {
    dispatch({ type: 'TICK', ms: 250 });
    dispatch({ type: 'USE_HINT' });
    expectedHints += 1;
  }

  for (let step = 0; step < 60 && state.status === 'playing'; step++) {
    dispatch({ type: 'TICK', ms: 250 });
    dispatch({ type: 'TICK', ms: 250 });
    const sets = allSets(state.board, state.attributes);
    if (sets.length === 0) break;
    const chosen = sets.find(s => isRainbowMatch(s, state.attributes)) ?? sets[0];
    dispatch({ type: 'MATCH', cards: chosen }, [0, 180, 410]);
    expectedMatches += 1;
    if (state.replacing.length > 0) dispatch({ type: 'REPLACE', ids: [...state.replacing] });
    if ((state as RunState).status === 'intermission') dispatch({ type: 'NEXT_WAVE' });
  }

  const won = state.status === 'won';
  const request: DirectorRenderRequest = {
    replayId: 'ADVTEST1', displayName: 'Test Pilot', mode: 'adventure', won, stars: won ? 3 : 0,
    stats: {
      dpm: Math.round(state.totalDamage / Math.max(0.01, state.elapsedMs / 60_000)), clearMs: state.elapsedMs,
      biggestHit: state.biggestHit, totalDamage: state.totalDamage, matches: state.matches,
      mistakes: state.mistakes, stars: won ? 3 : 0, victory: won,
    },
    build: {
      fighter: 'Axolotl', levelId: level.id, levelName: level.name, foeName: state.foeName, foeIcon: state.foeIcon,
      weapons: Object.entries(equippedEvolutions).map(([id, evolutionId]) => ({ id, level: 1, evolutionId })),
    },
    replayBundle: { recordingJson: JSON.stringify(recorder.toJSON()), saveSnapshotJson: JSON.stringify(save), levelSnapshotJson: JSON.stringify(level) },
  };
  return { request, expectedMatches, expectedHints };
}

function recordSyntheticSummitFight(): DirectorRenderRequest {
  const level: LevelDef = {
    id: 'spire-3-25-enc-synth', biome: 'canyon', name: 'Summit Synth Boss', introduces: 'timer', isElite: true,
    rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 120, hearts: 3, startingHints: 3, shadingSurge: true },
    foes: [{ enemy: 'Raging Bear', hp: 500000, taunt: 'Test taunt.' }], challenge: { kind: 'noMistakes' },
    coinMultiplier: 2, difficulty: 4, rewards: { star1: { coins: 0 }, star2: { coins: 100 }, star3: { coins: 100 } },
  };
  const equippedEvolutions: Record<string, string> = {
    'echo-stone': 'echo-stone:lullaby-chime', 'amplifier-coil': 'amplifier-coil:harmonic-overload',
    'temporal-rift': 'temporal-rift:paradox-loop', 'chain-reaction': 'chain-reaction:feedback-loop',
    'seeker-lens': 'seeker-lens:seeker-swarm', 'cascade-core': 'cascade-core:solar-flare-loop',
  };
  const weaponIds = Object.keys(equippedEvolutions);
  const weaponLevels = Object.fromEntries(weaponIds.map(id => [id, 5]));
  const save: AdventureSave = {
    ...createNewSave(), selectedFighter: 'Axolotl', unlockedFighters: ['Axolotl'],
    armory: weaponIds, charms: weaponIds, equippedEvolutions, unlockedWeaponEvolutions: Object.values(equippedEvolutions),
  };

  const seed = 987654;
  const recorder = new FightRecorder(seed);
  let state = createRun(level, save, {
    seed, features: new Set(SPIRE_FIGHT_FEATURES), overrides: { uncappedCharms: true, weaponBuilds: buildSpireWeaponBuilds({ weaponLevels }) },
  });
  const dispatch = (action: RunAction) => { recorder.record(action, state); state = runReducer(state, action); };

  for (let i = 0; i < 6 && state.status === 'playing'; i++) {
    dispatch({ type: 'TICK', ms: 250 });
    dispatch({ type: 'TICK', ms: 250 });
    if (i === 0 && state.stats.hints > 0) dispatch({ type: 'USE_HINT' });
    const sets = allSets(state.board, state.attributes);
    if (sets.length === 0) break;
    dispatch({ type: 'MATCH', cards: sets[0], hinted: i === 0 });
    if (state.replacing.length > 0) dispatch({ type: 'REPLACE', ids: [...state.replacing] });
  }

  const recordedTotal = Math.max(500000, Math.round(state.totalDamage * 10));
  return {
    replayId: 'SUMMIT1', displayName: 'Summit Tester', mode: 'summit', won: true, stars: 3,
    stats: {
      dpm: recordedTotal * 6, clearMs: Math.max(1000, state.elapsedMs), biggestHit: Math.round(state.biggestHit * 10),
      totalDamage: recordedTotal, matches: state.matches, mistakes: 0, stars: 3, victory: true, floorsCleared: 25, act: 3,
    },
    build: {
      fighter: 'Axolotl', levelId: level.id, levelName: level.name, foeName: state.foeName, foeIcon: state.foeIcon,
      weapons: weaponIds.map(id => ({ id, level: 5, evolutionId: equippedEvolutions[id] })),
    },
    recordedMeta: { floor: 25, act: 3, nodeKind: 'elite', spireWeaponLevels: weaponLevels },
    replayBundle: { recordingJson: JSON.stringify(recorder.toJSON()), saveSnapshotJson: JSON.stringify(save), levelSnapshotJson: JSON.stringify(level) },
  };
}

describe('directorAnalyzer (Match Intelligence & Counterfactual Stockfish)', () => {
  it('analyzes a fresh deterministic Adventure fight end-to-end', () => {
    const { request, expectedMatches, expectedHints } = recordDeterministicAdventureFight();
    const dossier = analyzeMatchForDirector(request);

    expect(dossier).toMatchObject({
      replayId: 'ADVTEST1', displayName: 'Test Pilot', mode: 'adventure', fighter: 'Axolotl',
      headlineScaleFactor: 1, manualMatchActions: expectedMatches, hintActions: expectedHints,
    });
    expect(dossier.fighterPassiveName).toContain('Big Scoop');
    expect(dossier.fighterPassivePlain.length).toBeGreaterThan(20);
    expect(dossier.totalDamage).toBeGreaterThan(0);
    expect(dossier.biggestHit).toBeGreaterThan(0);
    expect(dossier.dpm).toBeGreaterThan(0);

    expect(dossier.weapons.length).toBe(3);
    expect(dossier.weapons.every(w => w.plainSummary.length > 10)).toBe(true);
    expect(dossier.buildArchetypeTitle.length).toBeGreaterThan(3);
    expect(dossier.buildThesis.length).toBeGreaterThan(20);

    expect(dossier.signatureMoves.length).toBeGreaterThan(0);
    expect(dossier.signatureMoves.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < dossier.signatureMoves.length; i++) {
      expect(dossier.signatureMoves[i].moveIndex).toBeGreaterThan(dossier.signatureMoves[i - 1].moveIndex);
    }
    const sigIndices = new Set(dossier.signatureMoves.map(m => m.moveIndex));
    expect(sigIndices.has(dossier.peakMoveIndex)).toBe(true);
    expect(sigIndices.has(dossier.clincherMoveIndex)).toBe(true);

    for (const m of dossier.signatureMoves) {
      expect(m.boardBefore.length).toBeGreaterThanOrEqual(6);
      expect(m.chosenSlots).toHaveLength(3);
      expect(m.chosenCards).toHaveLength(3);
      expect(m.pickOffsetsMs).toEqual([0, 180, 410]);
      expect(m.spotTimeMs).toBe(410);
      expect(m.legalSetCount).toBeGreaterThanOrEqual(1);
      expect(m.rankAmongLegalSets).toBeGreaterThanOrEqual(1);
      expect(m.rankAmongLegalSets).toBeLessThanOrEqual(Math.max(1, m.legalSetCount));
      expect(m.bestLegalDamage).toBeGreaterThanOrEqual(m.chosenDamage);
      expect(m.damageRatioVsMedian).toBeGreaterThanOrEqual(0);
      expect(m.traitChecks.length).toBeGreaterThanOrEqual(1);
      for (const v of m.traitChecks.find(t => t.trait === 'shape')?.values ?? []) expect(['Circle', 'Triangle', 'Bolt', 'Wild']).toContain(v);
      for (const v of m.traitChecks.find(t => t.trait === 'color')?.values ?? []) expect(['Orange', 'Blue', 'Purple', 'Wild']).toContain(v);
      expect(m.equationSteps.length).toBeGreaterThanOrEqual(2);
      expect(m.equationSteps[m.equationSteps.length - 1].kind).toBe('total');
      expect(m.cascadeBeats.length).toBeGreaterThanOrEqual(1);
      for (const beat of m.cascadeBeats) { expect(beat.atMs).toBeGreaterThanOrEqual(0); expect(beat.atMs).toBeLessThanOrEqual(650); }
    }

    if (dossier.won) expect(dossier.signatureMoves.find(m => m.moveIndex === dossier.clincherMoveIndex)?.rating).toBe('clincher');
    expect(dossier.damageSeries.length).toBeGreaterThan(0);
    expect(dossier.damageCurve.length).toBeGreaterThan(1);
    for (let i = 1; i < dossier.damageCurve.length; i++) {
      expect(dossier.damageCurve[i].totalCumulative).toBeGreaterThanOrEqual(dossier.damageCurve[i - 1].totalCumulative);
    }
    expect(analyzeMatchForDirector(request)).toEqual(dossier);
  });

  it('hydrates Starfall Summit runs with uncapped 6 Lv5 weapons and reports honest replayed damage without trusting inflated client stats (#70, #99)', () => {
    const request = recordSyntheticSummitFight();
    const dossier = analyzeMatchForDirector(request);
    expect(dossier.mode).toBe('summit');
    expect(dossier.weapons).toHaveLength(6);
    expect(dossier.weapons.every(w => w.level === 5)).toBe(true);
    // #70: Never scale verified replay damage up by untrusted client stats.totalDamage
    expect(dossier.headlineScaleFactor).toBe(1);
    expect(dossier.totalDamage).toBeGreaterThan(0);
    expect(dossier.totalDamage).toBeLessThan(request.stats!.totalDamage);
    expect(dossier.synergyBridges.length).toBeGreaterThan(0);

    // #99: Director FX timing constants stay in lockstep with live FX_BUDGET / FX_TIMING
    expect(DIRECTOR_FX_BUDGET.maxCascadeMs).toBe(FX_BUDGET.maxCascadeMs);
    expect(DIRECTOR_FX_TIMING.gridMs).toBe(FX_TIMING.gridMs);
    expect(DIRECTOR_FX_TIMING.flightMs).toBe(FX_TIMING.flightMs);
    expect(DIRECTOR_FX_TIMING.strikeMs).toBe(FX_TIMING.strikeMs);
    expect(DIRECTOR_FX_TIMING.settleMs).toBe(FX_TIMING.settleMs);
    expect(DIRECTOR_FX_TIMING.maxSteps).toBe(FX_TIMING.maxSteps);
  });

  it('throws cleanly on missing or malformed replay bundles', () => {
    expect(() => analyzeMatchForDirector({ replayBundle: { recordingJson: '{bad json' } })).toThrow(/Invalid DirectorRenderRequest/);
  });

  const maybeDescribeJared = fs.existsSync(JARED_FIXTURE_PATH) ? describe : describe.skip;
  maybeDescribeJared("Jared's Real #1 Global Starfall Summit Floor 97 Fixture", () => {
    it('extracts authentic 71.4T headline stats, Stockfish !! brilliance, Perfect Parry, and Hint-Bounty Echo Loop blueprint', () => {
      const raw = JSON.parse(fs.readFileSync(JARED_FIXTURE_PATH, 'utf8'));
      const t0 = Date.now();
      const dossier = analyzeMatchForDirector({
        replayBundle: raw.replayBundle, replayId: raw.replayId, displayName: raw.displayName, mode: raw.mode,
        stars: raw.stats?.stars, won: raw.stats?.victory, stats: raw.stats, build: raw.build,
        wardrobe: raw.appearance?.wardrobe ?? null, recordedMeta: raw.recordedMeta ?? null,
      });
      const elapsedMs = Date.now() - t0;

      expect(dossier).toMatchObject({
        replayId: '9JYBMKF', displayName: 'Jared', mode: 'summit', fighter: 'Axolotl',
        headlineScaleFactor: 1, manualMatchActions: 29, hintActions: 32, buildArchetypeTitle: 'Hint-Bounty Echo Loop',
      });
      expect(dossier.totalDamage).toBeGreaterThan(0);
      expect(dossier.biggestHit).toBeGreaterThan(0);
      expect(dossier.totalSets).toBeGreaterThan(0);
      expect(dossier.parries).toBeGreaterThanOrEqual(1);
      expect(dossier.perfectParries).toBeGreaterThanOrEqual(1);
      expect(dossier.weapons).toHaveLength(6);
      expect(dossier.weapons.every(w => w.level === 5 && Boolean(w.evolutionName))).toBe(true);
      expect(dossier.synergyBridges.length).toBeGreaterThanOrEqual(4);
      expect(dossier.buildThesis).toContain('Hint');
      expect(dossier.buildThesis).toContain('Echo');

      expect(dossier.signatureMoves.length).toBeGreaterThanOrEqual(6);
      expect(dossier.signatureMoves.length).toBeLessThanOrEqual(8);
      for (let i = 1; i < dossier.signatureMoves.length; i++) {
        expect(dossier.signatureMoves[i].moveIndex).toBeGreaterThan(dossier.signatureMoves[i - 1].moveIndex);
      }

      const m1 = dossier.signatureMoves.find(m => m.moveIndex === 0);
      expect(m1).toBeDefined();
      expect(m1!.equationSteps.some(s => s.label === 'Shading Surge')).toBe(false);

      const parryMove = dossier.signatureMoves.find(m => m.isPerfectParry);
      expect(parryMove).toBeDefined();
      expect(['brilliant', 'clutch']).toContain(parryMove!.rating);
      expect(parryMove!.damageRatioVsMedian).toBeGreaterThan(0.5);
      expect(parryMove!.cascadeBeats.some(b => b.kind === 'parry')).toBe(true);

      const clincher = dossier.signatureMoves.find(m => m.moveIndex === dossier.clincherMoveIndex);
      expect(clincher).toBeDefined();
      expect(clincher!.chosenDamage).toBeGreaterThan(0);
      if (dossier.won) {
        expect(clincher).toMatchObject({ rating: 'clincher', foeHpAfter: 0 });
        expect(clincher!.cascadeBeats.some(b => b.isFinishingBlow)).toBe(true);
      }

      expect(dossier.inflectionPoint).not.toBeNull();
      expect(dossier.inflectionPoint!.tMs).toBeGreaterThan(0);
      expect(dossier.inflectionPoint!.reason.length).toBeGreaterThan(15);
      expect(dossier.damageSeries.length).toBeGreaterThan(3);
      expect(dossier.damageCurve.length).toBeGreaterThan(10);
      expect(elapsedMs).toBeLessThan(15_000);
    });
  });
});
