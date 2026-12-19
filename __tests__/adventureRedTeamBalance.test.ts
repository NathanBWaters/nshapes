/**
 * Red-Team / Archetype Synergy Balance Stress Suite.
 *
 * Stress-tests deliberate cross-layer builds (Fighter skill tree + 4-weapon Synergy
 * belt + 4 equipped evolutions) across ALL 6 fighters on:
 *   - All World 2–5 Bosses (`2-10`, `3-10`, `4-11`, `5-5`)
 *   - All World 2–3 Fighter Trials (`2-5C`, `2-8B`, `2-9P`, `3-5P`)
 *   - 5-trait endgame board (`4-11(5T)`)
 * all under high-HP stress scaling (+50% foe HP, 20% faster parry wind-up).
 *
 * Enforces hard guardrails against:
 *   - Turn-0 evolution auto-ignition (`maxSet0Evos === 0`)
 *   - Turn-1 evolution spikes (post-`MIN_EVOLUTION_TARGET = 3`: `maxSet1Evos === 0` across
 *     all World 2–3 Bosses & Trials and all non-burn-cascade shells; `<= 1` global cap)
 *   - Turn-2 evolution cascades (`maxSet2Evos <= 2` on campaign bosses/trials, `<= 3` on 5T)
 *   - 1.5× stress boss/trial blowouts (`< 4.5` avg Sets or `< 4` min Sets)
 *
 * Set RED_TEAM_REPORT=1 to print the full formatted ASCII audit table.
 */
import {
  ARCHETYPE_SHELLS,
  CAMPAIGN_BOSS_SWEEP_LEVELS,
  CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS,
  CAMPAIGN_TRIAL_SWEEP_LEVELS,
  FIVE_TRAIT_ATTRIBUTES,
  RED_TEAM_GUARDRAILS,
  STRESS_ENCOUNTER_MODIFIER,
  auditRedTeam,
  buildCampaignBossTrialSweepCases,
  buildRedTeamLevel,
  getRedTeamShell,
  runRedTeamShell,
  searchRunawayBelt,
  validateRedTeamShell,
  type RedTeamAuditReport,
} from '@/adventure/balance/redTeam';
import { FIGHTERS } from '@/adventure/data/fighters';
import { getLevel } from '@/adventure/data/levels';
import { resolveParrySpec } from '@/adventure/data/parry';

const AUDIT_RUNS = 5;
const WORLD_2_3_LEVELS = new Set<string>(['2-5C', '2-8B', '2-9P', '2-10', '3-5P', '3-10']);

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
      expect(Object.keys(shell.equippedEvolutions).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('includes the exact penguin-prism-battery shell', () => {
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
  });

  it('applies high-HP stress (+50% HP, 20% faster parry wind-up) scaling cleanly via buildRedTeamLevel', () => {
    const base = getLevel('2-9P');
    const originalHp = base.foes[0].hp;
    const scaled = buildRedTeamLevel('2-9P', STRESS_ENCOUNTER_MODIFIER);

    expect(scaled).not.toBe(base);
    expect(base.foes[0].hp).toBe(originalHp);
    expect(scaled.foes[0].hp).toBe(Math.round(originalHp * STRESS_ENCOUNTER_MODIFIER.foeHpScale));
    expect(scaled.foes[0].hp).toBeGreaterThan(originalHp);

    const baseParry = resolveParrySpec(base, base.foes[0]);
    const scaledParry = resolveParrySpec(scaled, scaled.foes[0]);
    expect(baseParry).not.toBeNull();
    expect(scaledParry).not.toBeNull();
    expect(scaledParry!.windupMs).toBe(Math.max(4000, Math.round(baseParry!.windupMs * STRESS_ENCOUNTER_MODIFIER.parryWindupScale)));
  });
});

describe('runRedTeamShell & searchRunawayBelt — 3-trait and 4/5-trait stress coverage', () => {
  it('simulates both 3-trait (2-9P, 2-10, 3-10) and 4/5-trait (4-11 Surge & 5-trait) encounters deterministically', () => {
    const shell = getRedTeamShell('axolotl-tidal-counter')!;

    const std29P = runRedTeamShell(shell, '2-9P', { foeHpScale: 1, runs: 3 });
    const sf29P = runRedTeamShell(shell, '2-9P', { ...STRESS_ENCOUNTER_MODIFIER, runs: 3 });
    const sf29PRepeat = runRedTeamShell(shell, '2-9P', { ...STRESS_ENCOUNTER_MODIFIER, runs: 3 });

    expect(sf29P).toEqual(sf29PRepeat);
    expect(sf29P.traits).toBe(3);
    expect(sf29P.foeHpScale).toBe(1.5);
    expect(std29P.avgDamage).toBeGreaterThan(0);
    expect(sf29P.avgDamage).toBeGreaterThan(0);

    // On a deep endgame boss (`4-11`), 1.5× stress HP demands extra sets and higher total damage than 1.0× HP
    const std411 = runRedTeamShell(shell, '4-11', { foeHpScale: 1, runs: 3 });
    const sf411 = runRedTeamShell(shell, '4-11', { ...STRESS_ENCOUNTER_MODIFIER, runs: 3 });
    expect(sf411.avgDamage).toBeGreaterThan(std411.avgDamage);

    for (const levelId of ['2-10', '3-10', '4-11'] as const) {
      const r = runRedTeamShell(shell, levelId, { ...STRESS_ENCOUNTER_MODIFIER, runs: 2 });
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
      ...STRESS_ENCOUNTER_MODIFIER,
      runs: 2,
      attributes: FIVE_TRAIT_ATTRIBUTES,
      boardSize: 18,
      shadingSurge: false,
    });
    expect(fiveTrait.traits).toBe(5);
    expect(fiveTrait.avgSets).toBeGreaterThan(0);
    expect(fiveTrait.avgDamage).toBeGreaterThan(0);
  });

  it('searchRunawayBelt deterministically discovers valid synergistic belts on 3-trait and 4/5-trait stress levels', () => {
    const res3T = searchRunawayBelt('Emperor Penguin', '2-9P', {
      ...STRESS_ENCOUNTER_MODIFIER,
      maxEvaluations: 15,
      runsPerCandidate: 2,
      finalRuns: 3,
      seed: 17,
    });
    const res3TRepeat = searchRunawayBelt('Emperor Penguin', '2-9P', {
      ...STRESS_ENCOUNTER_MODIFIER,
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
    expect(res3T.metrics.foeHpScale).toBe(1.5);

    const res5T = searchRunawayBelt('Corgi', '4-11', {
      ...STRESS_ENCOUNTER_MODIFIER,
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
  }, 60_000);
});

describe('Hard Red-Team balance guardrails (Campaign Boss & Trial 1.5× Stress Blowout Sweep + 5-trait endgame)', () => {
  let report: RedTeamAuditReport;
  const CASES_PER_SHELL = CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS.length + 1;

  beforeAll(() => {
    const cases = buildCampaignBossTrialSweepCases({ ...STRESS_ENCOUNTER_MODIFIER, includeFiveTrait: true });
    report = auditRedTeam({ cases, runs: AUDIT_RUNS });
  }, 90_000);

  afterAll(() => {
    if (process.env.RED_TEAM_REPORT && report) {
      console.log(`\n${report.summaryTable}\n`);
    }
  });

  it('covers all 6 fighters across all World 2–5 Bosses (2-10, 3-10, 4-11, 5-5), World 2–3 Trials (2-5C, 2-8B, 2-9P, 3-5P), and 4-11(5T)', () => {
    expect(CAMPAIGN_BOSS_SWEEP_LEVELS).toEqual(['2-10', '3-10', '4-11', '5-5']);
    expect(CAMPAIGN_TRIAL_SWEEP_LEVELS).toEqual(['2-5C', '2-8B', '2-9P', '3-5P']);
    expect(report.entries.length).toBe(ARCHETYPE_SHELLS.length * CASES_PER_SHELL);
    expect(report.summaryTable).toContain('penguin-prism-battery');
    expect(report.summaryTable).toContain('5-5');
    expect(report.summaryTable).toContain('2-5C');
    expect(report.summaryTable).toContain('3-5P');
    expect(report.summaryTable).toContain('4-11(5T)');
    expect(report.passed).toBe(true);
  });

  it('Campaign Boss & Trial Starfall +2 Blowout Sweep: zero < 4-Set blowouts, zero Turn-0 evos, zero W2-3 Set-1 evos, bounded Set-2 evos', () => {
    const campaignEntries = report.entries.filter(e => e.label !== '4-11(5T)');
    expect(campaignEntries.length).toBe(ARCHETYPE_SHELLS.length * CAMPAIGN_BOSS_TRIAL_SWEEP_LEVELS.length);

    for (const entry of campaignEntries) {
      const r = entry.result;
      const errors = entry.violations.filter(v => v.severity === 'error');
      expect({
        shell: r.shellId,
        level: entry.label,
        avgSets: r.avgSets,
        minSets: r.minSets,
        s0: r.maxSet0Evos,
        s1: r.maxSet1Evos,
        s2: r.maxSet2Evos,
        errors: errors.map(v => v.message),
      }).toEqual({
        shell: r.shellId,
        level: entry.label,
        avgSets: r.avgSets,
        minSets: r.minSets,
        s0: 0,
        s1: expect.any(Number),
        s2: expect.any(Number),
        errors: [],
      });

      // Turn-0 / Turn-1 / Turn-2 evolution pacing under MIN_EVOLUTION_TARGET = 3
      expect(r.maxSet0Evos).toBe(0);
      if (WORLD_2_3_LEVELS.has(r.levelId) || r.shellId !== 'fox-speed-fire') {
        expect(r.maxSet1Evos).toBe(0);
      } else {
        // Tuned Lv4+ Flint Spark + Amplifier Coil synchronous 4-card burn cascade may ignite Cinder Trail once
        expect(r.maxSet1Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxSet1Evos);
      }
      expect(r.maxSet2Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxCampaignSet2Evos);
      expect(r.avgSet2Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxAvgSet2Evos);

      // No trivial < 4-Set blowout on any winning Boss or Trial run at Starfall +2
      expect(r.isBlowout).toBe(false);
      if (r.winRate >= RED_TEAM_GUARDRAILS.blowoutMinWinRate) {
        expect(r.avgSets).toBeGreaterThanOrEqual(RED_TEAM_GUARDRAILS.minStarfallAvgSets);
        expect(r.minSets).toBeGreaterThanOrEqual(RED_TEAM_GUARDRAILS.minStarfallMinSets);
      }
    }
  });

  it.each(['fox-speed-fire', 'panda-grudge-blast', 'axolotl-tidal-counter'])(
    'non-charging shell %s satisfies all Turn-0/1/2 evo and Starfall +2 blowout guardrails across bosses, trials, and 5-trait',
    shellId => {
      const entries = report.entries.filter(e => e.shell.id === shellId);
      expect(entries.length).toBe(CASES_PER_SHELL);
      for (const entry of entries) {
        const errors = entry.violations.filter(v => v.severity === 'error');
        expect({ shellId, level: entry.label, errors }).toEqual({ shellId, level: entry.label, errors: [] });
        expect(entry.result.maxSet0Evos).toBe(0);
        expect(entry.result.maxSet1Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxSet1Evos);
        expect(entry.result.maxSet2Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxSet2Evos);
        expect(entry.result.isBlowout).toBe(false);
      }
    }
  );

  it.each(['corgi-mega-board', 'tabby-heal-encore'])(
    'external-charge-sensitive shell %s has zero Turn-0/1 auto-ignitions, bounded Set-2 evos, and no Starfall +2 blowouts',
    shellId => {
      const entries = report.entries.filter(e => e.shell.id === shellId);
      expect(entries.length).toBe(CASES_PER_SHELL);
      for (const entry of entries) {
        const errors = entry.violations.filter(v => v.severity === 'error');
        expect({
          shellId,
          level: entry.label,
          maxSet0Evos: entry.result.maxSet0Evos,
          maxSet1Evos: entry.result.maxSet1Evos,
          maxSet2Evos: entry.result.maxSet2Evos,
          avgSets: entry.result.avgSets,
          minSets: entry.result.minSets,
          errors: errors.map(e => e.message),
        }).toEqual({
          shellId,
          level: entry.label,
          maxSet0Evos: 0,
          maxSet1Evos: 0,
          maxSet2Evos: expect.any(Number),
          avgSets: entry.result.avgSets,
          minSets: entry.result.minSets,
          errors: [],
        });
        expect(entry.result.maxSet2Evos).toBeLessThanOrEqual(RED_TEAM_GUARDRAILS.maxCampaignSet2Evos);
        expect(entry.result.isBlowout).toBe(false);
      }
    }
  );

  it('penguin-prism-battery has zero Turn-0/1/2 evos and never blows out 2-9P or any Boss/Trial on Starfall +2', () => {
    const entries = report.entries.filter(e => e.shell.id === 'penguin-prism-battery');
    expect(entries.length).toBe(CASES_PER_SHELL);

    const on29P = entries.find(e => e.result.levelId === '2-9P')!;
    expect(on29P.result.maxSet0Evos).toBe(0);
    expect(on29P.result.maxSet1Evos).toBe(0);
    expect(on29P.result.maxSet2Evos).toBe(0);
    expect(on29P.result.avgSets).toBeGreaterThanOrEqual(RED_TEAM_GUARDRAILS.minStarfallAvgSets);
    expect(on29P.result.minSets).toBeGreaterThanOrEqual(RED_TEAM_GUARDRAILS.minStarfallMinSets);
    expect(on29P.result.isBlowout).toBe(false);

    for (const entry of entries) {
      const errors = entry.violations.filter(v => v.severity === 'error');
      expect({
        level: entry.label,
        maxSet1Evos: entry.result.maxSet1Evos,
        maxSet2Evos: entry.result.maxSet2Evos,
        avgSets: entry.result.avgSets,
        minSets: entry.result.minSets,
        errors: errors.map(e => e.message),
      }).toEqual({
        level: entry.label,
        maxSet1Evos: 0,
        maxSet2Evos: 0,
        avgSets: entry.result.avgSets,
        minSets: entry.result.minSets,
        errors: [],
      });
    }
  });
});
