/**
 * Red-Team / Archetype Synergy Balance Stress Suite.
 *
 * Stress-tests deliberate cross-layer builds (Fighter skill tree + 4-weapon Synergy
 * belt + 4 equipped evolutions) across ALL 6 fighters on both 3-trait (2-9P, 2-10, 3-10)
 * and 4/5-trait (4-11 Shading Surge & 5-trait endgame) encounters with Starfall Wager +2.
 *
 * Enforces hard guardrails against:
 *   - Turn-0 evolution auto-ignition (before Set 1)
 *   - Turn-1 multi-evolution spikes (>= 3 evolutions ignited on Set 1)
 *   - Starfall Wager (+2) boss/trial blowouts (< 4.5 avg Sets or < 3 min Sets)
 *
 * Set RED_TEAM_REPORT=1 to print the full formatted ASCII audit table.
 */
import {
  ARCHETYPE_SHELLS,
  FIVE_TRAIT_ATTRIBUTES,
  RED_TEAM_GUARDRAILS,
  auditRedTeam,
  buildRedTeamLevel,
  getRedTeamShell,
  resolveAffordableSkillNodes,
  runRedTeamShell,
  searchRunawayBelt,
  validateRedTeamShell,
  type RedTeamAuditReport,
} from '@/adventure/balance/redTeam';
import { FIGHTERS } from '@/adventure/data/fighters';
import { getLevel } from '@/adventure/data/levels';
import { resolveParrySpec } from '@/adventure/data/parry';
import { getCauldronWager } from '@/adventure/data/relief';
import { levelsBefore } from '@/adventure/engine/botBuilds';

const AUDIT_RUNS = 6;
const TARGET_LEVELS = ['2-9P', '2-10', '3-10', '4-11'] as const;

describe('Red-Team archetype shells — data integrity & progression', () => {
  it('covers all 6 fighters with unique, valid synergy shells', () => {
    const ids = ARCHETYPE_SHELLS.map(s => s.id);
    expect(new Set(ids).size).toBe(ARCHETYPE_SHELLS.length);

    const coveredFighters = new Set(ARCHETYPE_SHELLS.map(s => s.fighter));
    for (const fighter of FIGHTERS) {
      expect(coveredFighters.has(fighter.name)).toBe(true);
    }

    for (const shell of ARCHETYPE_SHELLS) {
      expect(validateRedTeamShell(shell)).toEqual([]);
      expect(shell.charms.length).toBeGreaterThanOrEqual(4);
      expect(shell.skillNodes.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('includes the exact penguin-prism-battery shell and keeps all shells affordable by 2-9P', () => {
    const penguin = getRedTeamShell('penguin-prism-battery');
    expect(penguin).toBeDefined();
    expect(penguin!.fighter).toBe('Emperor Penguin');
    expect(penguin!.charms).toEqual(['field-stone', 'rainbow-charm', 'prismatic-ray', 'catalyst-prism']);
    expect(penguin!.equippedEvolutions).toEqual({
      'field-stone': 'field-stone:fertile-expanse',
      'rainbow-charm': 'rainbow-charm:prismatic-apotheosis',
      'prismatic-ray': 'prismatic-ray:sweep-beam',
      'catalyst-prism': 'catalyst-prism:ignition-catalyst',
    });

    const starsBefore29P = levelsBefore(getLevel('2-9P')).length * 3;
    for (const shell of ARCHETYPE_SHELLS) {
      const affordable = resolveAffordableSkillNodes(shell.fighter, shell.skillNodes, starsBefore29P);
      expect(affordable.length).toBe(shell.skillNodes.length);
    }
  });

  it('applies Starfall Cauldron wager (+2) HP and parry wind-up scaling cleanly via getCauldronWager', () => {
    const base = getLevel('2-9P');
    const originalHp = base.foes[0].hp;
    const wager2 = getCauldronWager(2);
    const scaled = buildRedTeamLevel('2-9P', { cauldronWager: 2 });

    expect(scaled).not.toBe(base);
    expect(base.foes[0].hp).toBe(originalHp);
    expect(scaled.foes[0].hp).toBe(Math.round(originalHp * wager2.foeHpScale));
    expect(scaled.foes[0].hp).toBeGreaterThan(originalHp);

    const baseParry = resolveParrySpec(base, base.foes[0]);
    const scaledParry = resolveParrySpec(scaled, scaled.foes[0]);
    expect(baseParry).not.toBeNull();
    expect(scaledParry).not.toBeNull();
    expect(scaledParry!.windupMs).toBe(Math.max(4000, Math.round(baseParry!.windupMs * wager2.parryWindupScale)));
  });
});

describe('runRedTeamShell & searchRunawayBelt — 3-trait and 4/5-trait Starfall +2 coverage', () => {
  it('simulates both 3-trait (2-9P, 2-10, 3-10) and 4/5-trait (4-11 Surge & 5-trait) encounters deterministically', () => {
    const shell = getRedTeamShell('axolotl-hint-oracle')!;

    const std29P = runRedTeamShell(shell, '2-9P', { cauldronWager: 0, runs: 3 });
    const sf29P = runRedTeamShell(shell, '2-9P', { cauldronWager: 2, runs: 3 });
    const sf29PRepeat = runRedTeamShell(shell, '2-9P', { cauldronWager: 2, runs: 3 });

    expect(sf29P).toEqual(sf29PRepeat);
    expect(sf29P.traits).toBe(3);
    expect(sf29P.cauldronWager).toBe(2);
    expect(sf29P.avgDamage).toBeGreaterThan(std29P.avgDamage);

    for (const levelId of ['2-10', '3-10', '4-11'] as const) {
      const r = runRedTeamShell(shell, levelId, { cauldronWager: 2, runs: 2 });
      expect(r.winRate).toBeGreaterThanOrEqual(0);
      expect(r.winRate).toBeLessThanOrEqual(1);
      expect(r.avgSets).toBeGreaterThan(0);
      expect(r.avgElapsedSec).toBeGreaterThan(0);
      expect(r.avgDamage).toBeGreaterThan(0);
      expect(r.avgPeakBaseDamage).toBeGreaterThan(0);
      expect(r.meanBaseDamageShare).toBeGreaterThan(0);
      expect(r.meanBaseDamageShare).toBeLessThanOrEqual(1);
    }

    const fiveTrait = runRedTeamShell(shell, '4-11', {
      cauldronWager: 2,
      runs: 2,
      attributes: FIVE_TRAIT_ATTRIBUTES,
      boardSize: 18,
      shadingSurge: false,
    });
    expect(fiveTrait.traits).toBe(5);
    expect(fiveTrait.avgSets).toBeGreaterThan(0);
    expect(fiveTrait.avgDamage).toBeGreaterThan(0);
  });

  it('searchRunawayBelt deterministically discovers valid synergistic belts on 3-trait and 4/5-trait Starfall +2 levels', () => {
    const res3T = searchRunawayBelt('Emperor Penguin', '2-9P', {
      cauldronWager: 2,
      maxEvaluations: 15,
      runsPerCandidate: 2,
      finalRuns: 3,
      seed: 17,
    });
    const res3TRepeat = searchRunawayBelt('Emperor Penguin', '2-9P', {
      cauldronWager: 2,
      maxEvaluations: 15,
      runsPerCandidate: 2,
      finalRuns: 3,
      seed: 17,
    });

    expect(res3T).toEqual(res3TRepeat);
    expect(res3T.evaluations).toBeGreaterThanOrEqual(2);
    expect(res3T.evaluations).toBeLessThanOrEqual(15);
    expect(validateRedTeamShell(res3T.shell)).toEqual([]);
    expect(res3T.metrics.traits).toBe(3);
    expect(res3T.metrics.cauldronWager).toBe(2);

    const res5T = searchRunawayBelt('Corgi', '4-11', {
      cauldronWager: 2,
      maxEvaluations: 12,
      runsPerCandidate: 2,
      finalRuns: 2,
      seed: 23,
      attributes: FIVE_TRAIT_ATTRIBUTES,
      boardSize: 18,
      shadingSurge: false,
    });
    expect(res5T.evaluations).toBeGreaterThanOrEqual(2);
    expect(res5T.evaluations).toBeLessThanOrEqual(12);
    expect(validateRedTeamShell(res5T.shell)).toEqual([]);
    expect(res5T.metrics.traits).toBe(5);
    expect(res5T.metrics.avgDamage).toBeGreaterThan(0);
  });
});

describe('Hard Red-Team balance guardrails (Starfall Wager +2, 3-trait & 4/5-trait boards)', () => {
  let report: RedTeamAuditReport;

  beforeAll(() => {
    const cases = [
      ...ARCHETYPE_SHELLS.flatMap(shell =>
        TARGET_LEVELS.map(levelId => ({
          shellId: shell.id,
          levelId,
          cauldronWager: 2 as const,
        }))
      ),
      ...ARCHETYPE_SHELLS.map(shell => ({
        shellId: shell.id,
        levelId: '4-11',
        cauldronWager: 2 as const,
        attributes: FIVE_TRAIT_ATTRIBUTES,
        boardSize: 18,
        shadingSurge: false,
        label: '4-11(5T)',
      })),
    ];
    report = auditRedTeam({ cases, runs: AUDIT_RUNS });
  });

  afterAll(() => {
    if (process.env.RED_TEAM_REPORT && report) {
      console.log(`\n${report.summaryTable}\n`);
    }
  });

  it('produces a structured summary table covering all 6 fighters across 3-trait and 5-trait boards', () => {
    expect(report.entries.length).toBe(ARCHETYPE_SHELLS.length * (TARGET_LEVELS.length + 1));
    expect(report.summaryTable).toContain('penguin-prism-battery');
    expect(report.summaryTable).toContain('4-11(5T)');
  });

  it.each(['fox-speed-fire', 'panda-grudge-blast', 'axolotl-hint-oracle'])(
    'non-charging shell %s satisfies all Turn-0/Turn-1 evo and Starfall +2 blowout guardrails',
    shellId => {
      const entries = report.entries.filter(e => e.shell.id === shellId);
      expect(entries.length).toBe(TARGET_LEVELS.length + 1);
      for (const entry of entries) {
        const errors = entry.violations.filter(v => v.severity === 'error');
        expect({ shellId, level: entry.label, errors }).toEqual({ shellId, level: entry.label, errors: [] });
        expect(entry.result.maxSet0Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxSet0Evos);
        expect(entry.result.maxSet1Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxSet1Evos);
        expect(entry.result.isBlowout).toBe(false);
      }
    }
  );

  it.each(['corgi-mega-board', 'tabby-heal-encore'])(
    'external-charge-sensitive shell %s has zero Turn-0 auto-ignitions, < 3 Set-1 evos, and no Starfall +2 blowouts',
    shellId => {
      const entries = report.entries.filter(e => e.shell.id === shellId);
      expect(entries.length).toBe(TARGET_LEVELS.length + 1);
      for (const entry of entries) {
        const errors = entry.violations.filter(v => v.severity === 'error');
        expect({
          shellId,
          level: entry.label,
          maxSet0Evos: entry.result.maxSet0Evos,
          maxSet1Evos: entry.result.maxSet1Evos,
          avgSets: entry.result.avgSets,
          minSets: entry.result.minSets,
          errors: errors.map(e => e.message),
        }).toEqual({
          shellId,
          level: entry.label,
          maxSet0Evos: 0,
          maxSet1Evos: expect.any(Number),
          avgSets: entry.result.avgSets,
          minSets: entry.result.minSets,
          errors: [],
        });
        expect(entry.result.maxSet1Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxSet1Evos);
        expect(entry.result.isBlowout).toBe(false);
      }
    }
  );

  it('penguin-prism-battery has zero Turn-0 evos, < 3 Set-1 evos, and never blows out 2-9P Starfall +2', () => {
    const entries = report.entries.filter(e => e.shell.id === 'penguin-prism-battery');
    expect(entries.length).toBe(TARGET_LEVELS.length + 1);

    const on29P = entries.find(e => e.result.levelId === '2-9P')!;
    expect(on29P.result.maxSet1Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxSet1Evos);
    expect(on29P.result.avgSet1Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxAvgSet1Evos);
    expect(on29P.result.avgSets).toBeGreaterThanOrEqual(RED_TEAM_GUARDRAILS.minStarfallAvgSets);
    expect(on29P.result.minSets).toBeGreaterThanOrEqual(RED_TEAM_GUARDRAILS.minStarfallMinSets);
    expect(on29P.result.isBlowout).toBe(false);

    for (const entry of entries) {
      const errors = entry.violations.filter(v => v.severity === 'error');
      expect({
        level: entry.label,
        maxSet1Evos: entry.result.maxSet1Evos,
        avgSets: entry.result.avgSets,
        minSets: entry.result.minSets,
        errors: errors.map(e => e.message),
      }).toEqual({
        level: entry.label,
        maxSet1Evos: expect.any(Number),
        avgSets: entry.result.avgSets,
        minSets: entry.result.minSets,
        errors: [],
      });
    }
  });
});
