import fs from 'fs';
import { getLevel } from '../src/adventure/data/levels';
import { createNewSave } from '../src/adventure/progress';
import { FightRecorder } from '../src/adventure/engine/replay';
import { createRun, runReducer, type RunAction } from '../src/adventure/engine/run';
import { allSets, isRainbowMatch } from '../src/adventure/engine/sets';
import { SPIRE_FIGHT_FEATURES, buildSpireWeaponBuilds } from '../src/spire/engine/bridge';
import type { AdventureSave, LevelDef, RunState } from '../src/adventure/types';
import {
  analyzeMatchForDirector,
  type DirectorRenderRequest,
  type MatchAnalysisDossier,
} from '../src/director';

const JARED_FIXTURE_PATH =
  '/Users/nathan/.gemini/antigravity/brain/0bb5bd45-4f0c-46f1-bea5-9429e7d1559c/scratch/jared_second_to_last_replay.json';

function recordDeterministicAdventureFight(): {
  request: DirectorRenderRequest;
  expectedMatches: number;
  expectedHints: number;
} {
  const level = getLevel('1-6');
  const base = createNewSave();
  const save: AdventureSave = {
    ...base,
    selectedFighter: 'Axolotl',
    unlockedFighters: ['Orange Tabby', 'Axolotl'],
    armory: ['echo-stone', 'blast-powder', 'rainbow-charm', 'seeker-lens'],
    charms: ['echo-stone', 'blast-powder', 'rainbow-charm'],
    equippedEvolutions: {
      'echo-stone': 'echo-stone:lullaby-chime',
      'blast-powder': 'blast-powder:cluster-charge',
      'rainbow-charm': 'rainbow-charm:prism-beam',
    },
    unlockedWeaponEvolutions: [
      'echo-stone:lullaby-chime',
      'blast-powder:cluster-charge',
      'rainbow-charm:prism-beam',
    ],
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

  // Use one hint early so hintActions is exercised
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

    // Prefer a Rainbow Set when available so Rainbow detection & Stockfish brilliance are exercised
    const chosen = sets.find(s => isRainbowMatch(s, state.attributes)) ?? sets[0];
    dispatch({ type: 'MATCH', cards: chosen }, [0, 180, 410]);
    expectedMatches += 1;

    if (state.replacing.length > 0) {
      dispatch({ type: 'REPLACE', ids: [...state.replacing] });
    }
    if ((state as RunState).status === 'intermission') {
      dispatch({ type: 'NEXT_WAVE' });
    }
  }

  const request: DirectorRenderRequest = {
    replayId: 'ADVTEST1',
    displayName: 'Test Pilot',
    mode: 'adventure',
    won: state.status === 'won',
    stars: state.status === 'won' ? 3 : 0,
    stats: {
      dpm: Math.round(state.totalDamage / Math.max(0.01, state.elapsedMs / 60_000)),
      clearMs: state.elapsedMs,
      biggestHit: state.biggestHit,
      totalDamage: state.totalDamage,
      matches: state.matches,
      mistakes: state.mistakes,
      stars: state.status === 'won' ? 3 : 0,
      victory: state.status === 'won',
    },
    build: {
      fighter: 'Axolotl',
      weapons: [
        { id: 'echo-stone', level: 1, evolutionId: 'echo-stone:lullaby-chime' },
        { id: 'blast-powder', level: 1, evolutionId: 'blast-powder:cluster-charge' },
        { id: 'rainbow-charm', level: 1, evolutionId: 'rainbow-charm:prism-beam' },
      ],
      skillNodes: [],
      levelId: level.id,
      levelName: level.name,
      foeName: state.foeName,
      foeIcon: state.foeIcon,
    },
    replayBundle: {
      recordingJson: JSON.stringify(recorder.toJSON()),
      saveSnapshotJson: JSON.stringify(save),
      levelSnapshotJson: JSON.stringify(level),
    },
  };

  return { request, expectedMatches, expectedHints };
}

function recordSyntheticSummitFight(): DirectorRenderRequest {
  const level: LevelDef = {
    id: 'spire-3-25-enc-synth',
    biome: 'canyon',
    name: 'Summit Synth Boss',
    introduces: 'timer',
    rules: {
      attributes: ['shape', 'color', 'number'],
      boardSize: 12,
      timer: 120,
      hearts: 3,
      startingHints: 3,
      startingGraces: 2,
      shadingSurge: true,
    },
    foes: [{ enemy: 'Raging Bear', hp: 500000, taunt: 'Test taunt.' }],
    challenge: { kind: 'noMistakes' },
    coinMultiplier: 2,
    difficulty: 4,
    rewards: { star1: { coins: 0 }, star2: { coins: 100 }, star3: { coins: 100 } },
    isElite: true,
  };

  const base = createNewSave();
  const weaponLevels: Record<string, number> = {
    'echo-stone': 5,
    'amplifier-coil': 5,
    'temporal-rift': 5,
    'chain-reaction': 5,
    'seeker-lens': 5,
    'cascade-core': 5,
  };
  const save: AdventureSave = {
    ...base,
    selectedFighter: 'Axolotl',
    unlockedFighters: ['Axolotl'],
    activeScalingPassives: { Axolotl: 'axolotl_prophetic_tide' },
    armory: Object.keys(weaponLevels),
    charms: Object.keys(weaponLevels),
    equippedEvolutions: {
      'echo-stone': 'echo-stone:lullaby-chime',
      'amplifier-coil': 'amplifier-coil:harmonic-overload',
      'temporal-rift': 'temporal-rift:paradox-loop',
      'chain-reaction': 'chain-reaction:feedback-loop',
      'seeker-lens': 'seeker-lens:seeker-swarm',
      'cascade-core': 'cascade-core:solar-flare-loop',
    },
    unlockedWeaponEvolutions: [
      'echo-stone:lullaby-chime',
      'amplifier-coil:harmonic-overload',
      'temporal-rift:paradox-loop',
      'chain-reaction:feedback-loop',
      'seeker-lens:seeker-swarm',
      'cascade-core:solar-flare-loop',
    ],
  };

  const seed = 987654;
  const recorder = new FightRecorder(seed);
  let state = createRun(level, save, {
    seed,
    features: new Set(SPIRE_FIGHT_FEATURES),
    overrides: {
      uncappedCharms: true,
      weaponBuilds: buildSpireWeaponBuilds({ weaponLevels }),
      scalingPassive: 'axolotl_prophetic_tide',
    },
  });

  const dispatch = (action: RunAction) => {
    recorder.record(action, state);
    state = runReducer(state, action);
  };

  for (let i = 0; i < 6 && state.status === 'playing'; i++) {
    dispatch({ type: 'TICK', ms: 250 });
    dispatch({ type: 'TICK', ms: 250 });
    if (i === 0 && state.stats.hints > 0) {
      dispatch({ type: 'USE_HINT' });
    }
    const sets = allSets(state.board, state.attributes);
    if (sets.length === 0) break;
    dispatch({ type: 'MATCH', cards: sets[0], hinted: i === 0 });
    if (state.replacing.length > 0) {
      dispatch({ type: 'REPLACE', ids: [...state.replacing] });
    }
  }

  // Simulate historical balance era scaling where official recorded damage was 10× replayed
  const recordedTotal = Math.max(500000, Math.round(state.totalDamage * 10));

  return {
    replayId: 'SUMMIT1',
    displayName: 'Summit Tester',
    mode: 'summit',
    won: true,
    stars: 3,
    stats: {
      dpm: recordedTotal * 6,
      clearMs: Math.max(1000, state.elapsedMs),
      biggestHit: Math.round(state.biggestHit * 10),
      totalDamage: recordedTotal,
      matches: state.matches,
      mistakes: 0,
      stars: 3,
      victory: true,
      floorsCleared: 25,
      act: 3,
    },
    build: {
      fighter: 'Axolotl',
      weapons: Object.entries(weaponLevels).map(([id, level]) => ({
        id,
        level,
        evolutionId: save.equippedEvolutions[id],
      })),
      skillNodes: [],
      levelId: level.id,
      levelName: level.name,
      foeName: state.foeName,
      foeIcon: state.foeIcon,
    },
    recordedMeta: {
      floor: 25,
      act: 3,
      nodeKind: 'elite',
      scalingPassive: 'axolotl_prophetic_tide',
      spireWeaponLevels: weaponLevels,
    },
    replayBundle: {
      recordingJson: JSON.stringify(recorder.toJSON()),
      saveSnapshotJson: JSON.stringify(save),
      levelSnapshotJson: JSON.stringify(level),
    },
  };
}

describe('directorAnalyzer (Match Intelligence & Counterfactual Stockfish)', () => {
  it('analyzes a fresh deterministic Adventure fight end-to-end', () => {
    const { request, expectedMatches, expectedHints } = recordDeterministicAdventureFight();
    const dossier: MatchAnalysisDossier = analyzeMatchForDirector(request);

    expect(dossier.replayId).toBe('ADVTEST1');
    expect(dossier.displayName).toBe('Test Pilot');
    expect(dossier.mode).toBe('adventure');
    expect(dossier.fighter).toBe('Axolotl');
    expect(dossier.fighterPassiveName).toContain('Big Scoop');
    expect(dossier.fighterPassivePlain.length).toBeGreaterThan(20);
    expect(dossier.headlineScaleFactor).toBe(1);
    expect(dossier.manualMatchActions).toBe(expectedMatches);
    expect(dossier.hintActions).toBe(expectedHints);
    expect(dossier.totalDamage).toBeGreaterThan(0);
    expect(dossier.biggestHit).toBeGreaterThan(0);
    expect(dossier.dpm).toBeGreaterThan(0);

    // Build & synergy blueprint
    expect(dossier.weapons.length).toBe(3);
    expect(dossier.weapons.every(w => w.plainSummary.length > 10)).toBe(true);
    expect(dossier.buildArchetypeTitle.length).toBeGreaterThan(3);
    expect(dossier.buildThesis.length).toBeGreaterThan(20);

    // Signature moves are chronological, include peak & clincher, and carry valid Stockfish metrics
    expect(dossier.signatureMoves.length).toBeGreaterThan(0);
    expect(dossier.signatureMoves.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < dossier.signatureMoves.length; i++) {
      expect(dossier.signatureMoves[i].moveIndex).toBeGreaterThan(
        dossier.signatureMoves[i - 1].moveIndex,
      );
    }
    const sigIndices = new Set(dossier.signatureMoves.map(m => m.moveIndex));
    expect(sigIndices.has(dossier.peakMoveIndex)).toBe(true);
    expect(sigIndices.has(dossier.clincherMoveIndex)).toBe(true);

    for (const m of dossier.signatureMoves) {
      expect(m.boardBefore.length).toBeGreaterThanOrEqual(6);
      expect(m.chosenSlots.length).toBe(3);
      expect(m.chosenCards.length).toBe(3);
      expect(m.pickOffsetsMs).toEqual([0, 180, 410]);
      expect(m.spotTimeMs).toBe(410);
      expect(m.legalSetCount).toBeGreaterThanOrEqual(1);
      expect(m.rankAmongLegalSets).toBeGreaterThanOrEqual(1);
      expect(m.rankAmongLegalSets).toBeLessThanOrEqual(Math.max(1, m.legalSetCount));
      expect(m.bestLegalDamage).toBeGreaterThanOrEqual(m.chosenDamage);
      expect(m.damageRatioVsMedian).toBeGreaterThanOrEqual(0);

      // Human-readable trait checks (Circle/Triangle/Bolt, Orange/Blue/Pink; 1-6 starts 1D and escalates)
      expect(m.traitChecks.length).toBeGreaterThanOrEqual(1);
      const shapeCheck = m.traitChecks.find(t => t.trait === 'shape');
      if (shapeCheck) {
        for (const v of shapeCheck.values) {
          expect(['Circle', 'Triangle', 'Bolt', 'Wild']).toContain(v);
        }
      }
      const colorCheck = m.traitChecks.find(t => t.trait === 'color');
      if (colorCheck) {
        for (const v of colorCheck.values) {
          expect(['Orange', 'Blue', 'Pink', 'Wild']).toContain(v);
        }
      }

      // Equation waterfall & FX_BUDGET-compliant cascade beats
      expect(m.equationSteps.length).toBeGreaterThanOrEqual(2);
      expect(m.equationSteps[m.equationSteps.length - 1].kind).toBe('total');
      expect(m.cascadeBeats.length).toBeGreaterThanOrEqual(1);
      for (const beat of m.cascadeBeats) {
        expect(beat.atMs).toBeGreaterThanOrEqual(0);
        expect(beat.atMs).toBeLessThanOrEqual(650);
      }
    }

    if (dossier.won) {
      const clincher = dossier.signatureMoves.find(
        m => m.moveIndex === dossier.clincherMoveIndex,
      );
      expect(clincher?.rating).toBe('clincher');
    }

    // DamageStory series & curve
    expect(dossier.damageSeries.length).toBeGreaterThan(0);
    expect(dossier.damageCurve.length).toBeGreaterThan(1);
    for (let i = 1; i < dossier.damageCurve.length; i++) {
      expect(dossier.damageCurve[i].totalCumulative).toBeGreaterThanOrEqual(
        dossier.damageCurve[i - 1].totalCumulative,
      );
    }

    // 100% deterministic output across repeat invocations
    const secondRun = analyzeMatchForDirector(request);
    expect(secondRun).toEqual(dossier);
  });

  it('hydrates Starfall Summit runs with uncapped 6 Lv5 weapons, scaling passive, and headlineScaleFactor', () => {
    const request = recordSyntheticSummitFight();
    const dossier = analyzeMatchForDirector(request);

    expect(dossier.mode).toBe('summit');
    expect(dossier.weapons.length).toBe(6);
    expect(dossier.weapons.every(w => w.level === 5)).toBe(true);
    expect(dossier.scalingPassiveName).toBe('Oracle Surge');
    expect(dossier.scalingPassivePlain).toContain('Big Scoop');
    expect(dossier.headlineScaleFactor).toBeGreaterThan(5);
    expect(dossier.totalDamage).toBe(request.stats!.totalDamage);
    expect(dossier.synergyBridges.length).toBeGreaterThan(0);

    const clincher = dossier.signatureMoves.find(
      m => m.moveIndex === dossier.clincherMoveIndex,
    );
    expect(clincher).toBeDefined();
    expect(clincher?.rating).toBe('clincher');
    expect(clincher?.foeHpAfter).toBe(0);
  });

  it('throws cleanly on missing or malformed replay bundles', () => {
    expect(() =>
      analyzeMatchForDirector({
        replayBundle: { recordingJson: '{bad json' },
      }),
    ).toThrow(/Invalid DirectorRenderRequest/);
  });

  const maybeDescribeJared = fs.existsSync(JARED_FIXTURE_PATH) ? describe : describe.skip;

  maybeDescribeJared("Jared's Real #1 Global Starfall Summit Floor 97 Fixture", () => {
    it('extracts authentic 71.4T headline stats, Stockfish !! brilliance, Perfect Parry, and Hint-Bounty Echo Loop blueprint', () => {
      const raw = JSON.parse(fs.readFileSync(JARED_FIXTURE_PATH, 'utf8'));
      const t0 = Date.now();
      const dossier = analyzeMatchForDirector({
        replayBundle: raw.replayBundle,
        replayId: raw.replayId,
        displayName: raw.displayName,
        mode: raw.mode,
        stars: raw.stats?.stars,
        won: raw.stats?.victory,
        stats: raw.stats,
        build: raw.build,
        wardrobe: raw.appearance?.wardrobe ?? null,
        recordedMeta: raw.recordedMeta ?? null,
      });
      const elapsedMs = Date.now() - t0;

      // Authentic official leaderboard metadata & headline scale factor
      expect(dossier.replayId).toBe('9JYBMKF');
      expect(dossier.displayName).toBe('Jared');
      expect(dossier.mode).toBe('summit');
      expect(dossier.fighter).toBe('Axolotl');
      expect(dossier.scalingPassiveName).toBe('Oracle Surge');
      expect(dossier.won).toBe(true);
      expect(dossier.totalDamage).toBe(71433833521742);
      expect(dossier.biggestHit).toBe(5283000000000);
      expect(dossier.totalSets).toBe(108);
      expect(dossier.manualMatchActions).toBe(31);
      expect(dossier.hintActions).toBe(32);
      expect(dossier.parries).toBe(1);
      expect(dossier.perfectParries).toBe(1);
      expect(dossier.evolutionsTriggered).toBe(52);
      // Historical pre-dimensions replay now replays 100× higher on 3D boards (~2.8T vs 71.4T recorded -> ~25.5× scale factor)
      expect(dossier.headlineScaleFactor).toBeGreaterThan(10);

      // All 6 Lv5 weapons & evolutions hydrated + Hint-Bounty Echo thesis
      expect(dossier.weapons.length).toBe(6);
      expect(dossier.weapons.every(w => w.level === 5 && Boolean(w.evolutionName))).toBe(true);
      expect(dossier.synergyBridges.length).toBeGreaterThanOrEqual(4);
      expect(dossier.buildArchetypeTitle).toBe('Hint-Bounty Echo Loop');
      expect(dossier.buildThesis).toContain('Oracle Surge');

      // 6-8 chronologically ordered signature moves
      expect(dossier.signatureMoves.length).toBeGreaterThanOrEqual(6);
      expect(dossier.signatureMoves.length).toBeLessThanOrEqual(8);
      for (let i = 1; i < dossier.signatureMoves.length; i++) {
        expect(dossier.signatureMoves[i].moveIndex).toBeGreaterThan(
          dossier.signatureMoves[i - 1].moveIndex,
        );
      }

      // Move 1 (opening Rainbow) should NOT mislabel Oracle Surge as Shading Surge
      const m1 = dossier.signatureMoves.find(m => m.moveIndex === 0);
      expect(m1).toBeDefined();
      expect(m1!.equationSteps.some(s => s.label === 'Shading Surge')).toBe(false);
      expect(m1!.equationSteps.some(s => s.label === 'Oracle Surge')).toBe(true);

      // Move 4 (idx 3): 1/1 heart Perfect Parry of Void Rift -> !! Brilliant Parry
      const m4 = dossier.signatureMoves.find(m => m.moveIndex === 3);
      expect(m4).toBeDefined();
      expect(m4!.isPerfectParry).toBe(true);
      expect(m4!.rating).toBe('brilliant');
      expect(m4!.rankAmongLegalSets).toBe(1);
      expect(m4!.damageRatioVsMedian).toBeGreaterThan(10);
      expect(m4!.cascadeBeats.some(b => b.kind === 'parry')).toBe(true);

      // Final Clincher (idx 30): K.O. drives boss HP cleanly to 0
      const clincher = dossier.signatureMoves.find(
        m => m.moveIndex === dossier.clincherMoveIndex,
      );
      expect(clincher).toBeDefined();
      expect(clincher!.rating).toBe('clincher');
      expect(clincher!.foeHpAfter).toBe(0);
      expect(clincher!.cascadeBeats.some(b => b.isFinishingBlow)).toBe(true);

      // Inflection point & DamageStory curves
      expect(dossier.inflectionPoint).not.toBeNull();
      expect(dossier.inflectionPoint!.tMs).toBeGreaterThan(0);
      expect(dossier.inflectionPoint!.reason.length).toBeGreaterThan(15);
      expect(dossier.damageSeries.length).toBeGreaterThan(3);
      expect(dossier.damageCurve.length).toBeGreaterThan(10);

      // Sanity check runtime stays brisk (generous CI budget for 2-core runners under parallel Jest load)
      expect(elapsedMs).toBeLessThan(15_000);
    });
  });
});
